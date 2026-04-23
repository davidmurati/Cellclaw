'use strict';

const path = require('path');
const { buildSystemPrompt, loadSkills } = require('./prompts');
const tools = require('../tools/index');

const OPENROUTER_URL = 'https://openrouter.ai/api/v1/chat/completions';

// Límites de iteraciones
const MAX_ITERATIONS     = 25;  // Máximo absoluto (nunca se supera)
const SOFT_LIMIT         = 12;  // A partir de aquí, se le avisa al LLM que debe concluir
const LOOP_THRESHOLD     = 3;   // Si la misma herramienta se repite N veces seguidas → bucle

class AgentRuntime {
  constructor(config, memory) {
    this.config    = config;
    this.memory    = memory;
    this.skillsDir = path.join(__dirname, '../../skills');
  }

  /**
   * Process a user message and return the agent's final text response.
   * @param {string} text      - User message
   * @param {string} sessionId - Unique session identifier (Telegram chat ID)
   * @param {Function} [onThink] - Optional callback called with each tool name being used
   */
  async processMessage(text, sessionId, onThink) {
    const skills     = loadSkills(this.skillsDir);
    const systemMsg  = buildSystemPrompt(this.config, skills);
    const history    = this.memory.getHistory(sessionId);

    const messages = [
      { role: 'system', content: systemMsg },
      ...history,
      { role: 'user', content: text },
    ];

    // Persist user message
    this.memory.addMessage(sessionId, { role: 'user', content: text });

    let finalText = null;
    let iteration = 0;
    const recentTools = []; // Para detectar bucles

    while (iteration < MAX_ITERATIONS) {
      iteration++;

      // ── Aviso de soft limit ──────────────────────────────────
      if (iteration === SOFT_LIMIT) {
        messages.push({
          role: 'system',
          content: `⚠️ Llevas ${iteration} pasos. Intenta concluir la tarea y dar una respuesta final. Si necesitas más pasos, continúa pero sé eficiente.`,
        });
      }

      // ── Call LLM ──────────────────────────────────────────────
      let response;
      try {
        response = await this._callOpenRouter(messages);
      } catch (e) {
        console.error(`[Runtime] LLM error (iter ${iteration}):`, e.message);
        return `❌ Error del LLM: ${e.message}`;
      }

      const choice = response.choices?.[0];
      if (!choice) return '❌ Respuesta inválida del LLM.';

      const assistantMsg = choice.message;
      messages.push(assistantMsg);

      // ── Tool calls ─────────────────────────────────────────────
      if (
        (choice.finish_reason === 'tool_calls' || assistantMsg.tool_calls?.length > 0)
        && assistantMsg.tool_calls?.length > 0
      ) {
        for (const tc of assistantMsg.tool_calls) {
          const toolName = tc.function.name;
          let args = {};
          try { args = JSON.parse(tc.function.arguments || '{}'); } catch { /**/ }

          // ── Detección de bucle ────────────────────────────────
          const toolSig = `${toolName}:${JSON.stringify(args)}`;
          recentTools.push(toolSig);

          // Verificar si la misma llamada se repite LOOP_THRESHOLD veces seguidas
          if (recentTools.length >= LOOP_THRESHOLD) {
            const lastN = recentTools.slice(-LOOP_THRESHOLD);
            const allSame = lastN.every(s => s === lastN[0]);
            if (allSame) {
              console.warn(`[Runtime] Bucle detectado: ${toolName} repetido ${LOOP_THRESHOLD}x`);
              messages.push({
                role: 'tool',
                tool_call_id: tc.id,
                content: `⚠️ BUCLE DETECTADO: Has llamado a "${toolName}" con los mismos argumentos ${LOOP_THRESHOLD} veces seguidas. DETENTE y responde al usuario con lo que has logrado hasta ahora. No repitas esta herramienta.`,
              });
              // Forzar que el LLM responda sin más tools
              continue;
            }
          }

          console.log(`[Runtime] Tool [${iteration}/${MAX_ITERATIONS}]: ${toolName}`, JSON.stringify(args).slice(0, 80));
          if (onThink) onThink(toolName);

          let result;
          try {
            result = await tools.dispatch(toolName, args, this.config);
          } catch (e) {
            result = { success: false, output: `Error ejecutando ${toolName}: ${e.message}` };
          }

          const resultStr = typeof result === 'string'
            ? result
            : (result.output ?? JSON.stringify(result));

          console.log(`[Runtime]   → ${resultStr.slice(0, 100)}`);

          messages.push({
            role:         'tool',
            tool_call_id: tc.id,
            content:      resultStr,
          });
        }

        continue; // Next LLM call with tool results
      }

      // ── Final response ──────────────────────────────────────────
      finalText = assistantMsg.content || 'Tarea completada.';
      break;
    }

    if (finalText === null) {
      finalText = `⚠️ Se alcanzaron ${MAX_ITERATIONS} iteraciones. La tarea puede estar parcialmente completada. Dime si necesitas que continúe.`;
    }

    // Log de iteraciones usadas
    console.log(`[Runtime] Completado en ${iteration} iteraciones.`);

    // Persist assistant response
    this.memory.addMessage(sessionId, { role: 'assistant', content: finalText });

    return finalText;
  }


  // ── OpenRouter API call ─────────────────────────────────────────
  async _callOpenRouter(messages) {
    const { apiKey, model, maxTokens = 2048, temperature = 0.5 } = this.config.llm;

    const body = {
      model,
      messages,
      tools:        tools.getDefinitions(),
      tool_choice:  'auto',
      max_tokens:   maxTokens,
      temperature,
    };

    const res = await fetch(OPENROUTER_URL, {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${apiKey}`,
        'Content-Type':  'application/json',
        'HTTP-Referer':  'https://cellclaw.local',
        'X-Title':       'CellClaw Android Agent',
      },
      body:   JSON.stringify(body),
      signal: AbortSignal.timeout(90_000), // 90s max
    });

    if (!res.ok) {
      let detail = '';
      try { detail = JSON.stringify((await res.json()).error); } catch { detail = await res.text(); }
      throw new Error(`OpenRouter ${res.status}: ${detail.slice(0, 300)}`);
    }

    return res.json();
  }
}

module.exports = { AgentRuntime };
