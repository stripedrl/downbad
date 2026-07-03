/* DOWN BAD — Anthropic Messages API client (browser-direct, streaming) */

const DB_API = {
  ENDPOINT: 'https://api.anthropic.com/v1/messages',

  /**
   * Stream a completion. Calls onText(delta) as prose arrives.
   * Resolves { text, stopReason, stopSequence }.
   */
  async stream({ apiKey, model, system, messages, maxTokens = 5000, stopSequences = [], onText = null }) {
    const body = {
      model,
      max_tokens: maxTokens,
      system,
      messages,
      // Claude 4.6+/5 models run adaptive thinking by default, which silently
      // consumes the max_tokens budget before any prose appears — keep it off.
      thinking: { type: 'disabled' },
      stream: true,
    };
    if (stopSequences.length) body.stop_sequences = stopSequences;

    let resp;
    for (let attempt = 0; ; attempt++) {
      resp = await fetch(this.ENDPOINT, {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          'x-api-key': apiKey,
          'anthropic-version': '2023-06-01',
          'anthropic-dangerous-direct-browser-access': 'true',
        },
        body: JSON.stringify(body),
      });
      if (resp.ok) break;
      const errText = await resp.text().catch(() => '');
      const retriable = resp.status === 429 || resp.status === 529 || resp.status >= 500;
      if (retriable && attempt < 2) {
        await new Promise(r => setTimeout(r, 1500 * (attempt + 1)));
        continue;
      }
      throw new Error(this._friendlyError(resp.status, errText));
    }

    const reader = resp.body.getReader();
    const decoder = new TextDecoder();
    let buf = '';
    let text = '';
    let stopReason = null;
    let stopSequence = null;

    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      buf += decoder.decode(value, { stream: true });
      const lines = buf.split('\n');
      buf = lines.pop(); // keep incomplete line
      for (const line of lines) {
        if (!line.startsWith('data:')) continue;
        const payload = line.slice(5).trim();
        if (!payload || payload === '[DONE]') continue;
        let ev;
        try { ev = JSON.parse(payload); } catch { continue; }
        if (ev.type === 'content_block_delta' && ev.delta && ev.delta.type === 'text_delta') {
          text += ev.delta.text;
          if (onText) onText(ev.delta.text);
        } else if (ev.type === 'message_delta' && ev.delta) {
          stopReason = ev.delta.stop_reason || stopReason;
          stopSequence = ev.delta.stop_sequence || stopSequence;
        } else if (ev.type === 'error') {
          throw new Error('API stream error: ' + (ev.error && ev.error.message || 'unknown'));
        }
      }
    }
    return { text, stopReason, stopSequence };
  },

  /** Non-UI streaming call that just returns full text (used for the story bible). */
  async complete(opts) {
    const { text } = await this.stream(opts);
    return text;
  },

  _friendlyError(status, body) {
    let detail = '';
    try { detail = JSON.parse(body).error.message; } catch { detail = body.slice(0, 200); }
    if (status === 401) return 'Your API key was rejected. Check it in Settings (console.anthropic.com → API keys).';
    if (status === 400 && /credit/i.test(detail)) return 'Your Anthropic account is out of credit. Top up at console.anthropic.com.';
    if (status === 429) return 'Rate limited by the API. Wait a few seconds and try again.';
    if (status === 529) return 'Anthropic is overloaded right now. Try again in a moment.';
    return `API error ${status}: ${detail}`;
  },
};
