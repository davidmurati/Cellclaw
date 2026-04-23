'use strict';

const { loadConfig } = require('./src/config/loader');
const { TelegramChannel } = require('./src/channels/telegram');
const { AgentRuntime } = require('./src/agent/runtime');
const { MemoryStore } = require('./src/memory/store');

async function main() {
  console.log('');
  console.log('🦞  CellClaw v1.0.0 — Agente Android');
  console.log('─────────────────────────────────────');

  const config = loadConfig();
  const memory = new MemoryStore(config);
  const runtime = new AgentRuntime(config, memory);
  const telegram = new TelegramChannel(config, runtime);

  await telegram.start();

  console.log('✅ CellClaw corriendo.');
  console.log(`🤖 Modelo: ${config.llm.model}`);
  console.log(`📱 Esperando mensajes en Telegram...`);
  console.log('');

  // Graceful shutdown
  const shutdown = async (signal) => {
    console.log(`\n⚡ ${signal} recibido. Cerrando...`);
    await telegram.stop();
    memory.save();
    process.exit(0);
  };

  process.on('SIGTERM', () => shutdown('SIGTERM'));
  process.on('SIGINT',  () => shutdown('SIGINT'));

  process.on('uncaughtException', (err) => {
    console.error('❌ Error no capturado:', err.message);
    console.error(err.stack);
  });

  process.on('unhandledRejection', (reason) => {
    console.error('❌ Promesa rechazada:', reason);
  });
}

main().catch(err => {
  console.error('❌ Error fatal al iniciar:', err.message);
  process.exit(1);
});
