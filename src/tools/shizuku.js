'use strict';

/**
 * shizuku.js — Gestión de Shizuku desde Node.js
 * Provee: detección, activación, rutas de rish y herramientas privilegiadas.
 */

const { exec } = require('./exec');
const os   = require('os');
const path = require('path');
const fs   = require('fs');

// ── Rutas de rish según versión de Android ────────────────────────
// Android 14+: rish NO puede estar en /sdcard, debe estar en datos de Termux
const RISH_PATHS = [
  path.join(os.homedir(), 'bin', 'rish'),
  '/data/data/com.termux/files/home/bin/rish',
  '/data/data/com.termux/files/usr/bin/rish',
  '/data/local/tmp/rish',
];

const SHIZUKU_START_SCRIPT = '/sdcard/Android/data/moe.shizuku.privileged.api/files/start.sh';
const SHIZUKU_APK_URL      = 'https://github.com/RikkaApps/Shizuku/releases/download/v13.6.0/shizuku-v13.6.0.r1086.2650830c-release.apk';

// ── Caché de estado ───────────────────────────────────────────────
let _rishPath  = null;
let _rishReady = null;

// ──────────────────────────────────────────────────────────────────
// Detección
// ──────────────────────────────────────────────────────────────────

/** Devuelve la ruta del binario rish si está disponible, o null */
function findRish() {
  if (_rishPath !== null) return _rishPath;

  // 1. Buscar en paths conocidos
  for (const p of RISH_PATHS) {
    if (fs.existsSync(p)) {
      _rishPath = p;
      return p;
    }
  }

  // 2. which
  const w = exec({ command: 'which rish 2>/dev/null', timeout: 3000 });
  if (w.success && w.output.trim().includes('/')) {
    _rishPath = w.output.trim();
    return _rishPath;
  }

  _rishPath = null;
  return null;
}

/** Devuelve true si rish ejecuta comandos correctamente */
function isRishWorking() {
  if (_rishReady !== null) return _rishReady;
  const rish = findRish();
  if (!rish) { _rishReady = false; return false; }

  const r = exec({ command: `"${rish}" -c "echo rish_ok"`, timeout: 5000 });
  _rishReady = r.success && r.output.includes('rish_ok');
  return _rishReady;
}

/** Resetea la caché de detección (para forzar re-chequeo tras setup) */
function resetCache() {
  _rishPath  = null;
  _rishReady = null;
  // También resetea el caché de android.js
  try { require('./android').resetRootCache(); } catch { /**/ }
}

/** Estado completo de Shizuku */
function shizukuStatus() {
  const rish    = findRish();
  const working = rish ? isRishWorking() : false;

  // Verificar si la app Shizuku está instalada
  const installed = exec({
    command: 'pm list packages moe.shizuku.privileged.api 2>/dev/null',
    timeout: 5000,
  });
  const isInstalled = installed.success &&
    installed.output.includes('moe.shizuku.privileged.api');

  // Verificar si el servidor está corriendo (dumpsys)
  let serverRunning = false;
  if (working) {
    const check = exec({
      command: `"${rish}" -c "id"`,
      timeout: 5000,
    });
    serverRunning = check.success;
  }

  return {
    success: true,
    output: [
      `📱 App instalada   : ${isInstalled ? '✅ Sí' : '❌ No'}`,
      `🔑 rish encontrado : ${rish ? `✅ ${rish}` : '❌ No encontrado'}`,
      `⚙️  Servidor activo : ${serverRunning ? '✅ Corriendo' : '❌ Parado'}`,
      `🔓 Privilegios     : ${serverRunning ? '✅ Disponibles' : '⚠️  No disponibles'}`,
    ].join('\n'),
    data: { isInstalled, rishPath: rish, serverRunning, working },
  };
}

// ──────────────────────────────────────────────────────────────────
// Ejecución privilegiada
// ──────────────────────────────────────────────────────────────────

/**
 * Ejecuta un comando ADB/shell con privilegios Shizuku (rish).
 * Fallback a exec normal si rish no está disponible.
 */
function runPrivileged(cmd, timeout = 20000) {
  const rish = findRish();
  if (rish && isRishWorking()) {
    const safe = cmd.replace(/"/g, '\\"');
    return exec({ command: `"${rish}" -c "${safe}"`, timeout });
  }
  // Fallback: intentar con android.js runRoot (su / sin privs)
  try {
    const { runRoot } = require('./android');
    return runRoot(cmd);
  } catch {
    return exec({ command: cmd, timeout });
  }
}

// ──────────────────────────────────────────────────────────────────
// Herramientas del agente
// ──────────────────────────────────────────────────────────────────

/** Instala un APK */
function installApk({ path: apkPath, replace = true }) {
  if (!apkPath) return { success: false, output: 'Falta la ruta del APK' };
  if (!fs.existsSync(apkPath)) return { success: false, output: `No existe el archivo: ${apkPath}` };
  const flag = replace ? '-r' : '';
  return runPrivileged(`pm install ${flag} "${apkPath}"`, 60000);
}

/** Desinstala una app */
function uninstallApp({ package: pkg, keepData = false }) {
  if (!pkg) return { success: false, output: 'Falta el nombre del paquete' };
  const flag = keepData ? '-k' : '';
  return runPrivileged(`pm uninstall ${flag} ${pkg}`, 30000);
}

/** Limpia caché/datos de una app */
function clearAppCache({ package: pkg }) {
  if (!pkg) return { success: false, output: 'Falta el nombre del paquete' };
  return runPrivileged(`pm clear ${pkg}`);
}

/** Habilita o deshabilita una app */
function setAppEnabled({ package: pkg, enabled }) {
  if (!pkg) return { success: false, output: 'Falta el nombre del paquete' };
  return runPrivileged(enabled ? `pm enable ${pkg}` : `pm disable-user --user 0 ${pkg}`);
}

/** Concede o revoca un permiso a una app */
function setPermission({ package: pkg, permission, grant }) {
  if (!pkg || !permission) return { success: false, output: 'Faltan paquete o permiso' };
  const cmd = grant
    ? `pm grant ${pkg} ${permission}`
    : `pm revoke ${pkg} ${permission}`;
  return runPrivileged(cmd);
}

/** Activa o desactiva WiFi */
function setWifi({ enabled }) {
  const val = enabled ? 'enable' : 'disable';
  return runPrivileged(`svc wifi ${val}`);
}

/** Activa o desactiva Bluetooth */
function setBluetooth({ enabled }) {
  const val = enabled ? '1' : '0';
  return runPrivileged(`settings put global bluetooth_on ${val}`);
}

/** Activa o desactiva datos móviles */
function setMobileData({ enabled }) {
  const val = enabled ? 'enable' : 'disable';
  return runPrivileged(`svc data ${val}`);
}

/** Activa o desactiva Modo Avión */
function setAirplaneMode({ enabled }) {
  const val = enabled ? '1' : '0';
  const r = runPrivileged(`settings put global airplane_mode_on ${val}`);
  if (r.success) {
    runPrivileged(`am broadcast -a android.intent.action.AIRPLANE_MODE --ez state ${enabled}`);
  }
  return r;
}

/** Info de red WiFi */
function getWifiInfo() {
  return runPrivileged("dumpsys wifi | grep -E '(mWifiInfo|SSID|BSSID|rssi|linkspeed)' | head -20");
}

/** Información del sistema Android */
function getSystemInfo() {
  const cmds = [
    'getprop ro.product.model',
    'getprop ro.build.version.release',
    'wm size',
    'wm density',
    'free -h 2>/dev/null | head -2',
  ];
  const results = cmds.map(c => {
    const r = runPrivileged(c);
    return r.success ? r.output.trim() : `(error: ${c})`;
  });
  return {
    success: true,
    output: [
      `📱 Modelo    : ${results[0]}`,
      `🤖 Android   : ${results[1]}`,
      `📐 Pantalla  : ${results[2]}`,
      `🔍 Densidad  : ${results[3]}`,
      `💾 Memoria   : ${results[4]}`,
    ].join('\n'),
  };
}

/** Fuerza cierre de una app */
function forceStop({ package: pkg }) {
  return runPrivileged(`am force-stop ${pkg}`);
}

/** Ejecuta un comando ADB arbitrario (para uso avanzado del agente) */
function adbShell({ command }) {
  if (!command) return { success: false, output: 'Falta el comando' };
  return runPrivileged(command, 30000);
}

// ──────────────────────────────────────────────────────────────────
// Activación de Shizuku desde Node.js (usado por claw shizuku-start)
// ──────────────────────────────────────────────────────────────────

/** Intenta arrancar el servidor Shizuku via ADB loopback o root */
function startShizukuServer() {
  // Intentar con adb directo si está disponible
  const adbCheck = exec({ command: 'which adb 2>/dev/null', timeout: 3000 });
  if (adbCheck.success && adbCheck.output.includes('/')) {
    const r = exec({
      command: `adb shell sh "${SHIZUKU_START_SCRIPT}" 2>/dev/null`,
      timeout: 15000,
    });
    if (r.success) {
      resetCache();
      return { success: true, output: '✅ Servidor Shizuku iniciado vía ADB.' };
    }
  }

  // Intentar con root (su)
  const suCheck = exec({ command: 'su -c echo ok 2>/dev/null', timeout: 5000 });
  if (suCheck.success && suCheck.output.includes('ok')) {
    const r = exec({
      command: `su -c "sh ${SHIZUKU_START_SCRIPT}"`,
      timeout: 15000,
    });
    if (r.success) {
      resetCache();
      return { success: true, output: '✅ Servidor Shizuku iniciado vía Root.' };
    }
  }

  return {
    success: false,
    output: [
      '❌ No se pudo iniciar el servidor de Shizuku automáticamente.',
      '',
      'Opciones:',
      '  1. Abre la app Shizuku y pulsa "Iniciar" manualmente.',
      '  2. Conecta ADB: ejecuta "claw shizuku-setup" para el asistente guiado.',
      '  3. Si tienes root: "su -c sh ' + SHIZUKU_START_SCRIPT + '"',
    ].join('\n'),
  };
}

module.exports = {
  findRish,
  isRishWorking,
  resetCache,
  shizukuStatus,
  runPrivileged,
  // Herramientas del agente
  installApk,
  uninstallApp,
  clearAppCache,
  setAppEnabled,
  setPermission,
  setWifi,
  setBluetooth,
  setMobileData,
  setAirplaneMode,
  getWifiInfo,
  getSystemInfo,
  forceStop,
  adbShell,
  startShizukuServer,
  // Constantes útiles
  SHIZUKU_APK_URL,
};
