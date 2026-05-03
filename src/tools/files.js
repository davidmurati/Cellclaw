'use strict';

const fs   = require('fs');
const path = require('path');
const os   = require('os');

function resolveSafe(filePath, workspace) {
  let resolved;
  if (filePath.startsWith('~/')) {
    resolved = path.join(os.homedir(), filePath.slice(2));
  } else if (path.isAbsolute(filePath)) {
    resolved = filePath;
  } else {
    resolved = path.join(workspace || os.homedir(), filePath);
  }
  return resolved;
}

function readFile({ path: filePath, workspace } = {}) {
  if (!filePath) return { success: false, output: 'path requerido' };
  try {
    const p = resolveSafe(filePath, workspace);
    if (!fs.existsSync(p)) return { success: false, output: `Archivo no encontrado: ${p}` };
    const stat = fs.statSync(p);
    if (stat.size > 150_000) return { success: false, output: `Archivo demasiado grande (${stat.size} bytes). Máximo: 150KB` };
    return { success: true, output: fs.readFileSync(p, 'utf8') };
  } catch (e) {
    return { success: false, output: e.message };
  }
}

function writeFile({ path: filePath, content, workspace } = {}) {
  if (!filePath) return { success: false, output: 'path requerido' };
  try {
    const p = resolveSafe(filePath, workspace);
    fs.mkdirSync(path.dirname(p), { recursive: true });
    fs.writeFileSync(p, String(content), 'utf8');
    return { success: true, output: `✅ Guardado en ${p}` };
  } catch (e) {
    return { success: false, output: e.message };
  }
}

function appendFile({ path: filePath, content, workspace } = {}) {
  if (!filePath) return { success: false, output: 'path requerido' };
  try {
    const p = resolveSafe(filePath, workspace);
    fs.mkdirSync(path.dirname(p), { recursive: true });
    fs.appendFileSync(p, String(content) + '\n', 'utf8');
    return { success: true, output: `✅ Añadido en ${p}` };
  } catch (e) {
    return { success: false, output: e.message };
  }
}

function listFiles({ path: dirPath, workspace } = {}) {
  try {
    const p = resolveSafe(dirPath || '.', workspace);
    if (!fs.existsSync(p)) return { success: false, output: `Directorio no encontrado: ${p}` };
    const stat = fs.statSync(p);
    if (!stat.isDirectory()) return { success: false, output: `No es un directorio: ${p}` };
    const items = fs.readdirSync(p).map(name => {
      const full = path.join(p, name);
      const s = fs.statSync(full);
      return `${s.isDirectory() ? '📁' : '📄'} ${name}${s.isFile() ? ` (${s.size}B)` : ''}`;
    });
    return { success: true, output: items.join('\n') || '(directorio vacío)' };
  } catch (e) {
    return { success: false, output: e.message };
  }
}

module.exports = { readFile, writeFile, appendFile, listFiles };
