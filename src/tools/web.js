'use strict';

async function webFetch({ url } = {}) {
  if (!url) return { success: false, output: 'url requerida' };
  try {
    const res = await fetch(url, {
      headers: { 'User-Agent': 'Mozilla/5.0 (Linux; Android 14) CellClaw/1.0' },
      signal: AbortSignal.timeout(12000),
    });
    if (!res.ok) return { success: false, output: `HTTP ${res.status}: ${res.statusText}` };

    const ct = res.headers.get('content-type') || '';
    if (ct.includes('application/json')) {
      const json = await res.json();
      return { success: true, output: JSON.stringify(json, null, 2).slice(0, 4000) };
    }
    const text = await res.text();
    // Strip HTML for readability
    const clean = text
      .replace(/<script[\s\S]*?<\/script>/gi, '')
      .replace(/<style[\s\S]*?<\/style>/gi, '')
      .replace(/<[^>]+>/g, ' ')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 4000);
    return { success: true, output: clean };
  } catch (e) {
    return { success: false, output: e.message };
  }
}

async function webSearch({ query } = {}) {
  if (!query) return { success: false, output: 'query requerida' };
  try {
    const url = `https://api.duckduckgo.com/?q=${encodeURIComponent(query)}&format=json&no_html=1&skip_disambig=1`;
    const res = await fetch(url, { signal: AbortSignal.timeout(12000) });
    const data = await res.json();

    const lines = [];
    if (data.Answer)       lines.push(`✅ Respuesta directa: ${data.Answer}`);
    if (data.AbstractText) lines.push(`📖 ${data.AbstractText}`);
    if (data.AbstractURL)  lines.push(`🔗 Fuente: ${data.AbstractURL}`);

    (data.RelatedTopics || []).slice(0, 5).forEach(t => {
      if (t.Text) lines.push(`• ${t.Text}`);
    });

    if (lines.length === 0) {
      return { success: true, output: `No se encontró una respuesta directa para "${query}". Intenta con webFetch y la URL de un sitio relevante.` };
    }
    return { success: true, output: lines.join('\n') };
  } catch (e) {
    return { success: false, output: e.message };
  }
}

module.exports = { webFetch, webSearch };
