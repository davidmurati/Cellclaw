'use strict';

const { exec } = require('./exec');

let _execMode = null; // 'companion' | 'rish' | 'su' | 'adb' | 'direct'

function detectMode() {
  if (_execMode !== null) return _execMode;

  // 0. Companion App (Accessibility Service) — Más rápido y directo, sin root/adb
  const ping = exec({ command: 'curl -s -m 1 http://127.0.0.1:8080/ping', timeout: 2000 });
  if (ping.success && ping.output.includes('ok')) {
    _execMode = 'companion';
    console.log('🔧 Modo: Companion App (Accessibility Service)');
    return _execMode;
  }

  // 1. Shizuku (rish)
  const rish = exec({ command: 'rish -c "echo rish_ok" 2>/dev/null', timeout: 4000 });
  if (rish.success && rish.output.includes('rish_ok')) {
    _execMode = 'rish';
    console.log('🔧 Modo: Shizuku (rish)');
    return _execMode;
  }

  // 2. Root (su)
  const su = exec({ command: 'su -c "echo root_ok" 2>/dev/null', timeout: 4000 });
  if (su.success && su.output.includes('root_ok')) {
    _execMode = 'su';
    console.log('🔧 Modo: Root (su)');
    return _execMode;
  }

  // 3. ADB conectado (loopback)
  const adb = exec({ command: 'adb shell echo adb_ok 2>/dev/null', timeout: 5000 });
  if (adb.success && adb.output.includes('adb_ok')) {
    _execMode = 'adb';
    console.log('🔧 Modo: ADB shell');
    return _execMode;
  }

  // 4. Directo (limitado, pero am/pm pueden funcionar)
  _execMode = 'direct';
  console.log('🔧 Modo: Directo (limitado)');
  return _execMode;
}

function checkRootMode() { return detectMode(); }
function resetRootCache() { _execMode = null; }

/**
 * Ejecuta un comando Android con el nivel más alto de privilegios disponible.
 */
function runAndroid(cmd, timeout = 20000) {
  const mode = detectMode();

  if (mode === 'rish') {
    const safe = cmd.replace(/"/g, '\\"');
    return exec({ command: `rish -c "${safe}"`, timeout });
  }

  if (mode === 'su') {
    const safe = cmd.replace(/"/g, '\\"');
    return exec({ command: `su -c "${safe}"`, timeout });
  }

  if (mode === 'adb') {
    // adb shell escapa diferente
    const safe = cmd.replace(/"/g, '\\"');
    return exec({ command: `adb shell "${safe}"`, timeout });
  }

  // Directo — funciona para am, pm pero NO para input, screencap
  return exec({ command: cmd, timeout });
}

/** Alias para compatibilidad con shizuku.js */
function runRoot(cmd) {
  return runAndroid(cmd);
}

// ── Intento auto-conexión ADB ────────────────────────────────────
/**
 * Intenta conectar ADB loopback automáticamente.
 * Retorna true si ya está conectado o si logra conectarse.
 */
function tryAutoAdb() {
  // Ya conectado?
  const check = exec({ command: 'adb shell echo ok 2>/dev/null', timeout: 5000 });
  if (check.success && check.output.includes('ok')) return true;

  // Intentar conectar al puerto 5555 (default)
  exec({ command: 'adb connect localhost:5555 2>/dev/null', timeout: 5000 });
  const recheck = exec({ command: 'adb shell echo ok 2>/dev/null', timeout: 5000 });
  if (recheck.success && recheck.output.includes('ok')) {
    _execMode = 'adb';
    console.log('🔧 ADB auto-conectado a localhost:5555');
    return true;
  }

  return false;
}

// ── Screen capture ───────────────────────────────────────────────
function screenshot({ path: savePath = '/sdcard/cellclaw_shot.png' } = {}) {
  const r = runAndroid(`screencap -p ${savePath}`);
  if (!r.success) {
    return {
      success: false,
      output: '❌ screencap falló. Necesitas ADB conectado.\n' +
        'Ejecuta en Termux: claw adb-setup\n' +
        'O conecta por USB y ejecuta: adb tcpip 5555'
    };
  }
  exec({ command: `cp ${savePath} ~/.cellclaw/workspace/last_screenshot.png` });
  return { success: true, output: `📷 Screenshot guardado en ${savePath}` };
}

// ── UI Dump ─────────────────────────────────────────────────────
function uiDump({ path: savePath = '/sdcard/cellclaw_ui.xml' } = {}) {
  // Companion App Fast Path (10ms)
  if (detectMode() === 'companion') {
    const r = exec({ command: 'curl -s -m 5 http://127.0.0.1:8080/dump', timeout: 6000 });
    if (r.success && r.output.startsWith('[')) {
      try {
        const nodes = JSON.parse(r.output);
        if (nodes.length === 0) return { success: true, output: 'No se encontraron elementos con texto en la pantalla actual.' };
        
        const summary = nodes.slice(0, 40).map(n =>
          `[${n.clickable ? '🖱️' : '📄'}] "${n.text}" → tap(${n.center.x}, ${n.center.y})`
        ).join('\n');
        return { success: true, output: summary };
      } catch(e) {}
    }
  }

  const r = runAndroid(`uiautomator dump ${savePath}`);
  if (!r.success) {
    return {
      success: false,
      output: '❌ uiautomator falló. Instala Companion App o conecta ADB.'
    };
  }

  const xmlR = exec({ command: `cat ${savePath}` });
  if (!xmlR.success) return { success: true, output: 'UI dump guardado pero no se pudo leer.' };

  const nodes = [];
  const re = /text="([^"]*)"[^>]*bounds="\[(\d+),(\d+)\]\[(\d+),(\d+)\]"[^>]*clickable="(true|false)"/g;
  let m;
  while ((m = re.exec(xmlR.output)) !== null) {
    const text = m[1].trim();
    if (!text) continue;
    const cx = Math.floor((parseInt(m[2]) + parseInt(m[4])) / 2);
    const cy = Math.floor((parseInt(m[3]) + parseInt(m[5])) / 2);
    nodes.push({ text, center: { x: cx, y: cy }, clickable: m[6] === 'true' });
  }

  if (nodes.length === 0) return { success: true, output: 'No se encontraron elementos con texto en la pantalla actual.' };

  const summary = nodes.slice(0, 40).map(n =>
    `[${n.clickable ? '🖱️' : '📄'}] "${n.text}" → tap(${n.center.x}, ${n.center.y})`
  ).join('\n');

  return { success: true, output: summary };
}

// ── Touch input ──────────────────────────────────────────────────
function postCompanion(data) {
  const safeJson = JSON.stringify(data).replace(/'/g, "'\\''");
  return exec({ command: `curl -s -X POST -d 'postData=${safeJson}' http://127.0.0.1:8080/action`, timeout: 3000 });
}

// ── Touch input ──────────────────────────────────────────────────
function tap({ x, y }) {
  if (detectMode() === 'companion') {
    const r = postCompanion({ type: 'tap', x: Math.round(x), y: Math.round(y) });
    if (r.success && r.output.includes('true')) return { success: true, output: `✅ Tap en ${x}, ${y}` };
  }
  return runAndroid(`input tap ${Math.round(x)} ${Math.round(y)}`);
}

function swipe({ x1, y1, x2, y2, duration = 300 }) {
  if (detectMode() === 'companion') {
    const r = postCompanion({ type: 'swipe', x1: Math.round(x1), y1: Math.round(y1), x2: Math.round(x2), y2: Math.round(y2), duration });
    if (r.success && r.output.includes('true')) return { success: true, output: `✅ Swipe ejecutado` };
  }
  return runAndroid(`input swipe ${Math.round(x1)} ${Math.round(y1)} ${Math.round(x2)} ${Math.round(y2)} ${duration}`);
}

function longPress({ x, y, duration = 1000 }) {
  return swipe({ x1: x, y1: y, x2: x, y2: y, duration });
}

// ── Text input ───────────────────────────────────────────────────
function typeText({ text }) {
  const safe = String(text).replace(/'/g, "\\'").replace(/ /g, '%s');
  return runAndroid(`input text '${safe}'`);
}

// ── Hardware keys ────────────────────────────────────────────────
const KEY_CODES = {
  back: 4, home: 3, enter: 66, recent: 187, delete: 67,
  space: 62, volume_up: 24, volume_down: 25, power: 26,
  tab: 61, escape: 111, menu: 82
};
function keyEvent({ key }) {
  const mode = detectMode();
  const lowerKey = String(key).toLowerCase();
  
  if (mode === 'companion') {
    if (lowerKey === 'back' || lowerKey === '4') {
      postCompanion({ type: 'back' });
      return { success: true, output: '✅ Back presionado' };
    }
    if (lowerKey === 'home' || lowerKey === '3') {
      postCompanion({ type: 'home' });
      return { success: true, output: '✅ Home presionado' };
    }
  }

  const code = KEY_CODES[lowerKey] ?? parseInt(key);
  if (isNaN(code)) return { success: false, output: `Tecla desconocida: ${key}` };
  return runAndroid(`input keyevent ${code}`);
}

// ── App management ────────────────────────────────────────────────
function openApp({ package: pkg, background = false }) {
  const base = pkg.split('/')[0];
  const windowFlag = background ? '--windowingMode 3' : ''; // 3 es Pantalla Dividida

  // Si pide background, probar primero con 'am start' que soporta la bandera de pantalla dividida
  if (background) {
    let bgRes = runAndroid(`am start ${windowFlag} -n ${pkg} 2>&1`);
    if (!bgRes.success || bgRes.output.includes('Error')) {
      bgRes = runAndroid(`am start ${windowFlag} -a android.intent.action.MAIN -c android.intent.category.LAUNCHER ${base} 2>&1`);
    }
    if (bgRes.success && !bgRes.output.includes('Error')) return { success: true, output: `✅ App ${base} abierta en modo ventana flotante/dividida.` };
  }

  // Método 1: monkey (el más confiable sin permisos especiales en pantalla completa)
  let r = runAndroid(`monkey -p ${base} -c android.intent.category.LAUNCHER 1 2>&1`);
  if (r.success && !r.output.includes('No activities')) return { success: true, output: `✅ App ${base} abierta` };

  // Método 2: am start con componente
  if (pkg.includes('/')) {
    r = runAndroid(`am start -n ${pkg} 2>&1`);
    if (r.success) return r;
  }

  // Método 3: am start genérico
  r = runAndroid(`am start -a android.intent.action.MAIN -c android.intent.category.LAUNCHER ${base} 2>&1`);
  return r;
}

function openUrl({ url }) {
  return runAndroid(`am start -a android.intent.action.VIEW -d '${url}'`);
}

function openDialer({ number }) {
  return runAndroid(`am start -a android.intent.action.DIAL -d 'tel:${number}'`);
}

function callNumber({ number }) {
  return runAndroid(`am start -a android.intent.action.CALL -d 'tel:${number}'`);
}

function listApps({ type = 'user' } = {}) {
  const flag = type === 'user' ? '-3' : type === 'system' ? '-s' : '';
  return runAndroid(`pm list packages ${flag} 2>/dev/null | sed 's/package://' | sort`);
}

function stopApp({ package: pkg }) {
  return runAndroid(`am force-stop ${pkg}`);
}

function getScreen() {
  const r = runAndroid('dumpsys activity 2>/dev/null | grep mCurrentFocus');
  if (r.success) return r;
  return runAndroid('dumpsys window 2>/dev/null | grep mCurrentFocus');
}

// ── Sensors & data (Termux API — no necesitan privilegios) ────────
function contacts({ query = '' } = {}) {
  const r = exec({ command: 'termux-contact-list', timeout: 15000 });
  if (!r.success) return r;
  if (!query) return r;
  try {
    const list = JSON.parse(r.output);
    const q = query.toLowerCase();
    const found = list.filter(c => (c.name || '').toLowerCase().includes(q));
    return { success: true, output: found.length ? JSON.stringify(found, null, 2) : `No se encontró contacto con "${query}"` };
  } catch {
    return r;
  }
}

function smsList({ limit = 10, type = 'inbox' } = {}) {
  return exec({ command: `termux-sms-list -l ${limit} -t ${type}`, timeout: 15000 });
}

function sendSms({ number, message }) {
  const safeMsg = String(message).replace(/"/g, '\\"');
  return exec({ command: `termux-sms-send -n "${number}" "${safeMsg}"`, timeout: 30000 });
}

function getLocation() {
  return exec({ command: 'termux-location -p gps', timeout: 30000 });
}

function getBatteryStatus() {
  return exec({ command: 'termux-battery-status' });
}

function getWifiInfo() {
  return exec({ command: 'termux-wifi-connectioninfo' });
}

// ── Multimedia & system ───────────────────────────────────────────
function speak({ text, lang = 'es-ES', rate = 1.0 } = {}) {
  const safeText = String(text).replace(/"/g, '\\"');
  return exec({ command: `termux-tts-speak -l ${lang} -r ${rate} "${safeText}"`, timeout: 20000 });
}

function vibrate({ duration = 500 } = {}) {
  return exec({ command: `termux-vibrate -d ${duration}` });
}

function sendNotification({ title, content, id = 1 } = {}) {
  const t = String(title).replace(/"/g, '\\"');
  const c = String(content).replace(/"/g, '\\"');
  return exec({ command: `termux-notification --id ${id} --title "${t}" --content "${c}"` });
}

function cameraPhoto({ path: savePath = '/sdcard/cellclaw_photo.jpg', camera = 0 } = {}) {
  return exec({ command: `termux-camera-photo -c ${camera} ${savePath}`, timeout: 15000 });
}

function setVolume({ level, stream = 'music' } = {}) {
  const streamMap = { music: 3, ring: 2, call: 0, alarm: 4, notification: 5 };
  return runAndroid(`media volume --stream ${streamMap[stream] ?? 3} --set ${level}`);
}

function setBrightness({ level } = {}) {
  return runAndroid(`settings put system screen_brightness ${Math.min(255, Math.max(0, level))}`);
}

function screenSize() {
  return runAndroid('wm size');
}

module.exports = {
  checkRootMode, resetRootCache, runRoot, runAndroid, tryAutoAdb,
  screenshot, uiDump,
  tap, swipe, longPress, typeText, keyEvent,
  openApp, openUrl, openDialer, callNumber,
  listApps, stopApp, getScreen, screenSize,
  contacts, smsList, sendSms,
  getLocation, getBatteryStatus, getWifiInfo,
  speak, vibrate, sendNotification, cameraPhoto,
  setVolume, setBrightness,
};
