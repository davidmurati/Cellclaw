'use strict';

const TelegramBot = require('node-telegram-bot-api');
const { loadConfig } = require('../config/loader');

class TelegramChannel {
  constructor(config, runtime) {
    this.config  = config;
    this.runtime = runtime;
    this.bot     = null;
    this.allowed = new Set((config.telegram.allowFrom || []).map(String));
  }

  async start() {
    const token = this.config.telegram.token;
    if (!token) throw new Error('Telegram token no configurado');

    this.bot = new TelegramBot(token, { polling: true });

    this.bot.on('message', async (msg) => {
      const chatId = String(msg.chat.id);
      const text   = (msg.text || '').trim();

      // ── Seguridad ─────────────────────────────────────────────────
      if (!this.allowed.has(chatId)) {
        console.warn(`[Telegram] Rechazado: ${chatId}`);
        await this.bot.sendMessage(chatId, '❌ No estás autorizado.');
        return;
      }

      if (!text) {
        await this.bot.sendMessage(chatId, '⚠️ Solo puedo procesar texto por ahora.');
        return;
      }

      // ── Comandos del sistema ──────────────────────────────────────
      if (text.startsWith('/')) {
        await this._handleCommand(chatId, text);
        return;
      }

      // ── Procesamiento normal ──────────────────────────────────────
      console.log(`[Telegram] Msg de ${chatId}: ${text.slice(0, 80)}`);

      this.bot.sendChatAction(chatId, 'typing').catch(() => {});
      const typingInterval = setInterval(() => {
        this.bot.sendChatAction(chatId, 'typing').catch(() => {});
      }, 5000);

      try {
        const response = await this.runtime.processMessage(text, chatId, (toolName) => {
          console.log(`[Telegram] Usando herramienta: ${toolName}`);
        });

        clearInterval(typingInterval);
        await this._sendLong(chatId, response);

      } catch (err) {
        clearInterval(typingInterval);
        console.error('[Telegram] Error:', err);
        await this.bot.sendMessage(chatId, `❌ Error interno: ${err.message}`);
      }
    });

    this.bot.on('polling_error', (err) => {
      console.error('[Telegram] Polling error:', err.message);
    });
  }

  // ── Manejador de comandos del sistema ──────────────────────────────
  async _handleCommand(chatId, text) {
    const [cmd, ...args] = text.split(' ');
    const arg = args.join(' ').trim();

    switch (cmd.toLowerCase()) {

      // ── /start ───────────────────────────────────────────────────
      case '/start':
        await this.bot.sendMessage(chatId,
          `🦞 *CellClaw — Agente Android*\n\n` +
          `Estoy corriendo y listo para recibir órdenes.\n\n` +
          `Modelo actual: \`${this.config.llm.model}\`\n\n` +
          `Escribe /ayuda para ver los comandos disponibles.`,
          { parse_mode: 'Markdown' }
        );
        break;

      // ── /ayuda ───────────────────────────────────────────────────
      case '/ayuda':
      case '/help':
        await this.bot.sendMessage(chatId,
          `🦞 *Comandos de CellClaw*\n\n` +
          `*Información*\n` +
          `/start — Saludo e info del agente\n` +
          `/status — Estado actual del agente\n` +
          `/modelo — Ver modelo LLM actual\n\n` +
          `*Configuración en caliente*\n` +
          `/setmodel <nombre> — Cambia el modelo LLM\n` +
          `/setkey <api-key> — Cambia la API Key\n` +
          `/modelos — Lista de modelos populares\n` +
          `/reload — Recarga la configuración del disco\n\n` +
          `*Memoria*\n` +
          `/clearmemory — Borra el historial de esta sesión\n\n` +
          `Cualquier otro texto es enviado directamente al agente IA.`,
          { parse_mode: 'Markdown' }
        );
        break;

      // ── /status ──────────────────────────────────────────────────
      case '/status': {
        const mem = this.runtime.memory.getHistory(chatId);
        const uptime = process.uptime();
        const uptimeStr = this._formatUptime(uptime);
        await this.bot.sendMessage(chatId,
          `📊 *Estado de CellClaw*\n\n` +
          `🤖 Modelo: \`${this.config.llm.model}\`\n` +
          `⏱ Uptime: ${uptimeStr}\n` +
          `💬 Mensajes en sesión: ${mem.length}\n` +
          `🧠 Max historial: ${this.config.memory?.maxHistory || 30}\n` +
          `🔑 API Key: \`${this.config.llm.apiKey.slice(0, 10)}***\``,
          { parse_mode: 'Markdown' }
        );
        break;
      }

      // ── /modelo ──────────────────────────────────────────────────
      case '/modelo':
        await this.bot.sendMessage(chatId,
          `🤖 Modelo actual: \`${this.config.llm.model}\`\n\nUsa /setmodel <nombre> para cambiarlo.`,
          { parse_mode: 'Markdown' }
        );
        break;

      // ── /modelos ─────────────────────────────────────────────────
      case '/modelos':
        await this.bot.sendMessage(chatId,
          `📋 *Modelos populares de OpenRouter*\n\n` +
          `🆓 *Gratuitos:*\n` +
          `\`deepseek/deepseek-chat\`\n` +
          `\`deepseek/deepseek-r1\`\n` +
          `\`google/gemini-2.0-flash-exp\`\n` +
          `\`meta-llama/llama-3.3-70b-instruct\`\n\n` +
          `💎 *De pago:*\n` +
          `\`anthropic/claude-3.5-sonnet\`\n` +
          `\`anthropic/claude-3-haiku\`\n` +
          `\`openai/gpt-4o-mini\`\n` +
          `\`openai/gpt-4o\`\n\n` +
          `Usa: /setmodel deepseek/deepseek-r1`,
          { parse_mode: 'Markdown' }
        );
        break;

      // ── /setmodel <modelo> ────────────────────────────────────────
      case '/setmodel': {
        if (!arg) {
          await this.bot.sendMessage(chatId,
            '⚠️ Uso: `/setmodel deepseek/deepseek-chat`\n\nVer lista con /modelos',
            { parse_mode: 'Markdown' }
          );
          break;
        }
        const oldModel = this.config.llm.model;
        // Cambio en caliente — afecta el proceso sin reiniciar
        this.config.llm.model = arg;
        this.runtime.config.llm.model = arg;
        // Persistir en disco
        const saved = await this._saveConfig();
        if (saved) {
          await this.bot.sendMessage(chatId,
            `✅ Modelo cambiado:\n\`${oldModel}\` → \`${arg}\`\n\n_El cambio es inmediato, no se necesita reiniciar._`,
            { parse_mode: 'Markdown' }
          );
        } else {
          await this.bot.sendMessage(chatId,
            `⚠️ Modelo cambiado en memoria: \`${arg}\`\nPero no se pudo guardar en disco.`,
            { parse_mode: 'Markdown' }
          );
        }
        break;
      }

      // ── /setkey <key> ─────────────────────────────────────────────
      case '/setkey': {
        if (!arg || arg.length < 10) {
          await this.bot.sendMessage(chatId,
            '⚠️ Uso: `/setkey sk-or-v1-tu-nueva-key`',
            { parse_mode: 'Markdown' }
          );
          break;
        }
        this.config.llm.apiKey = arg;
        this.runtime.config.llm.apiKey = arg;
        const saved = await this._saveConfig();
        // Borramos el mensaje del historial de Telegram por seguridad
        try {
          await this.bot.deleteMessage(chatId, String(msg?.message_id));
        } catch { /* no crítico */ }
        await this.bot.sendMessage(chatId,
          `✅ API Key actualizada: \`${arg.slice(0, 10)}***\`\n_Cambio inmediato — no se necesita reiniciar._` +
          (saved ? '' : '\n⚠️ No se pudo guardar en disco.'),
          { parse_mode: 'Markdown' }
        );
        break;
      }

      // ── /reload ───────────────────────────────────────────────────
      case '/reload': {
        try {
          const newConfig = loadConfig();
          // Actualizar solo los campos seguros de recargar en caliente
          this.config.llm       = newConfig.llm;
          this.config.memory    = newConfig.memory;
          this.config.workspace = newConfig.workspace;
          this.runtime.config   = this.config;
          await this.bot.sendMessage(chatId,
            `♻️ Configuración recargada desde disco.\n\nModelo activo: \`${this.config.llm.model}\``,
            { parse_mode: 'Markdown' }
          );
        } catch (e) {
          await this.bot.sendMessage(chatId, `❌ Error al recargar config: ${e.message}`);
        }
        break;
      }

      // ── /clearmemory ─────────────────────────────────────────────
      case '/clearmemory':
        this.runtime.memory.clearSession(chatId);
        await this.bot.sendMessage(chatId, '🧹 Historial de conversación borrado.');
        break;

      // ── Comando desconocido ───────────────────────────────────────
      default:
        await this.bot.sendMessage(chatId,
          `❓ Comando desconocido: \`${cmd}\`\nUsa /ayuda para ver los comandos disponibles.`,
          { parse_mode: 'Markdown' }
        );
    }
  }

  // ── Guarda config en disco ─────────────────────────────────────────
  async _saveConfig() {
    try {
      const fs   = require('fs');
      const os   = require('os');
      const path = require('path');
      const confPath = process.env.CELLCLAW_HOME
        ? path.join(process.env.CELLCLAW_HOME, 'cellclaw.json')
        : path.join(os.homedir(), '.cellclaw', 'cellclaw.json');

      // Leer config actual del disco para no pisar otros campos
      let diskConf = {};
      if (fs.existsSync(confPath)) {
        diskConf = JSON.parse(fs.readFileSync(confPath, 'utf8'));
      }
      diskConf.llm    = this.config.llm;
      diskConf.memory = this.config.memory;
      fs.writeFileSync(confPath, JSON.stringify(diskConf, null, 2), 'utf8');
      return true;
    } catch (e) {
      console.error('[Telegram] No se pudo guardar config:', e.message);
      return false;
    }
  }

  // ── Enviar mensajes largos en chunks ──────────────────────────────
  async _sendLong(chatId, text) {
    const chunkSize = 4000;
    for (let i = 0; i < text.length; i += chunkSize) {
      await this.bot.sendMessage(chatId, text.slice(i, i + chunkSize));
    }
  }

  // ── Formatea segundos a "Xh Ym Zs" ──────────────────────────────
  _formatUptime(seconds) {
    const h = Math.floor(seconds / 3600);
    const m = Math.floor((seconds % 3600) / 60);
    const s = Math.floor(seconds % 60);
    return [h && `${h}h`, m && `${m}m`, `${s}s`].filter(Boolean).join(' ');
  }

  async stop() {
    if (this.bot) {
      await this.bot.stopPolling();
      console.log('[Telegram] Polling detenido.');
    }
  }
}

module.exports = { TelegramChannel };
