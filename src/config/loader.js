'use strict';

const fs   = require('fs');
const path = require('path');
const os   = require('os');

function resolvePath(p) {
  if (!p) return null;
  if (p.startsWith('~/')) return path.join(os.homedir(), p.slice(2));
  return p;
}

function loadConfig() {
  // Priority: CELLCLAW_HOME env var → ~/.cellclaw/ → ./cellclaw.json (dev mode)
  const candidates = [
    process.env.CELLCLAW_HOME
      ? path.join(process.env.CELLCLAW_HOME, 'cellclaw.json')
      : null,
    path.join(os.homedir(), '.cellclaw', 'cellclaw.json'),
    path.join(process.cwd(), 'cellclaw.json'),
  ].filter(Boolean);

  let raw = null;
  for (const p of candidates) {
    if (fs.existsSync(p)) {
      raw = p;
      break;
    }
  }

  if (!raw) {
    console.error('');
    console.error('❌ No se encontró cellclaw.json.');
    console.error('   Ejecuta setup.sh primero:  bash setup.sh');
    console.error('');
    process.exit(1);
  }

  let config;
  try {
    config = JSON.parse(fs.readFileSync(raw, 'utf8'));
  } catch (e) {
    console.error(`❌ Error leyendo ${raw}: ${e.message}`);
    process.exit(1);
  }

  // Resolve paths
  config.workspace = resolvePath(config.workspace) || path.join(os.homedir(), '.cellclaw', 'workspace');
  if (config.memory) {
    config.memory.persistPath = resolvePath(config.memory.persistPath)
      || path.join(os.homedir(), '.cellclaw', 'history');
  } else {
    config.memory = { maxHistory: 20, persistPath: path.join(os.homedir(), '.cellclaw', 'history') };
  }

  // Ensure dirs exist
  fs.mkdirSync(config.workspace, { recursive: true });
  fs.mkdirSync(config.memory.persistPath, { recursive: true });

  // Validate required fields
  if (!config.llm?.apiKey) {
    console.error('❌ Falta llm.apiKey en cellclaw.json');
    process.exit(1);
  }
  if (!config.telegram?.token) {
    console.error('❌ Falta telegram.token en cellclaw.json');
    process.exit(1);
  }

  console.log(`📄 Config cargada desde: ${raw}`);
  return config;
}

module.exports = { loadConfig, resolvePath };
