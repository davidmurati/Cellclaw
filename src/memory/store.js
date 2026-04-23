'use strict';

const fs   = require('fs');
const path = require('path');

class MemoryStore {
  constructor(config) {
    this.maxHistory   = config.memory?.maxHistory || 20;
    this.persistPath  = config.memory?.persistPath;
    this.sessions     = {};    // { chatId: [ {role, content}, ... ] }
    this._dirty       = false;
    this.load();

    // Auto-save every 60 seconds
    setInterval(() => { if (this._dirty) this.save(); }, 60_000);
  }

  load() {
    const file = path.join(this.persistPath, 'sessions.json');
    if (!fs.existsSync(file)) return;
    try {
      this.sessions = JSON.parse(fs.readFileSync(file, 'utf8'));
      const count = Object.keys(this.sessions).length;
      if (count > 0) console.log(`📚 Memoria: ${count} sesiones cargadas`);
    } catch (e) {
      console.warn('⚠️  No se pudo cargar la memoria:', e.message);
      this.sessions = {};
    }
  }

  save() {
    const file = path.join(this.persistPath, 'sessions.json');
    try {
      fs.writeFileSync(file, JSON.stringify(this.sessions, null, 2));
      this._dirty = false;
    } catch (e) {
      console.error('⚠️  Error guardando memoria:', e.message);
    }
  }

  /** Returns last N user+assistant messages for building LLM context */
  getHistory(sessionId) {
    const session = this.sessions[sessionId] || [];
    // Filter to only user/assistant (exclude raw tool messages for history)
    const filtered = session.filter(m => m.role === 'user' || m.role === 'assistant');
    // Return last maxHistory pairs
    return filtered.slice(-(this.maxHistory * 2));
  }

  /** Push a single message (any role) into session */
  addMessage(sessionId, message) {
    if (!this.sessions[sessionId]) this.sessions[sessionId] = [];
    this.sessions[sessionId].push(message);
    this._dirty = true;
    // Trim old entries to avoid unbounded growth
    const max = this.maxHistory * 6; // 6x because we store tool calls too
    if (this.sessions[sessionId].length > max) {
      this.sessions[sessionId] = this.sessions[sessionId].slice(-max);
    }
  }

  clearSession(sessionId) {
    delete this.sessions[sessionId];
    this._dirty = true;
    this.save();
  }

  stats() {
    return {
      sessions: Object.keys(this.sessions).length,
      totalMessages: Object.values(this.sessions).reduce((a, s) => a + s.length, 0),
    };
  }
}

module.exports = { MemoryStore };
