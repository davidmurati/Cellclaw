'use strict';

const { execSync } = require('child_process');

// PATH completo: Termux + Android system binaries
const FULL_PATH = [
  process.env.PATH || '',
  '/data/data/com.termux/files/usr/bin',
  '/data/data/com.termux/files/home/bin',
  '/system/bin',
  '/system/xbin',
  '/vendor/bin',
].join(':');

/**
 * Execute a shell command and return { success, output }
 */
function exec({ command, timeout = 15000, cwd } = {}) {
  if (!command) return { success: false, output: 'Comando vacío' };

  try {
    const out = execSync(command, {
      timeout,
      cwd: cwd || process.env.HOME || '/data/data/com.termux/files/home',
      encoding: 'utf8',
      stdio: ['pipe', 'pipe', 'pipe'],
      shell: '/data/data/com.termux/files/usr/bin/bash',
      env: {
        ...process.env,
        PATH: FULL_PATH,
        HOME: process.env.HOME || '/data/data/com.termux/files/home',
        TERM: process.env.TERM || 'xterm-256color',
      },
    });
    const trimmed = out.trim();
    return { success: true, output: trimmed || '(sin salida)' };
  } catch (err) {
    const msg = (err.stderr || err.message || 'Error desconocido').trim();
    if (err.signal === 'SIGTERM') {
      return { success: false, output: `Timeout (${timeout}ms): ${command}` };
    }
    return { success: false, output: msg.slice(0, 500) };
  }
}

module.exports = { exec };
