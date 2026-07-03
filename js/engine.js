/* DOWN BAD — game engine: run state, seeds, dice, streaming tag protocol, saves */

const DB_STATS = ['charisma', 'attractiveness', 'popularity', 'athleticism', 'wealth', 'intimidation', 'humor'];

const DB_ENGINE = {
  run: null,            // active run object
  busy: false,          // a stream is in flight
  ui: null,             // set by main.js — UI callback surface

  /* ---------------- settings ---------------- */

  settings() {
    try { return JSON.parse(localStorage.getItem('downbad.settings')) || {}; } catch { return {}; }
  },
  saveSettings(s) { localStorage.setItem('downbad.settings', JSON.stringify(s)); },
  model() { return this.settings().model || 'claude-sonnet-5'; },
  apiKey() { return this.settings().apiKey || ''; },

  /* ---------------- saves ---------------- */

  allRuns() {
    try { return JSON.parse(localStorage.getItem('downbad.runs')) || []; } catch { return []; }
  },
  persist() {
    if (!this.run) return;
    const runs = this.allRuns().filter(r => r.id !== this.run.id);
    runs.unshift(this.run);
    try {
      localStorage.setItem('downbad.runs', JSON.stringify(runs.slice(0, 20)));
    } catch (e) {
      // storage full — drop oldest archived chapters' prose but keep summaries
      const victim = runs[runs.length - 1];
      if (victim && victim.chapters) victim.chapters = [];
      try { localStorage.setItem('downbad.runs', JSON.stringify(runs.slice(0, 10))); } catch {}
    }
  },
  deleteRun(id) {
    localStorage.setItem('downbad.runs', JSON.stringify(this.allRuns().filter(r => r.id !== id)));
  },
  loadRun(id) {
    this.run = this.allRuns().find(r => r.id === id) || null;
    return this.run;
  },

  /* ---------------- seeding a new run ---------------- */

  rollSeed() {
    const T = DB_PROMPTS.SEED_TABLES;
    const pickN = (arr, n) => {
      const pool = [...arr], out = [];
      while (out.length < n && pool.length) out.push(pool.splice(Math.floor(Math.random() * pool.length), 1)[0]);
      return out;
    };
    return {
      setting: pickN(T.settings, 1)[0],
      tropes: pickN(T.tropes, 2 + Math.floor(Math.random() * 2)),
      archetypes: pickN(T.archetypes, 3 + Math.floor(Math.random() * 2)),
      playerSituation: pickN(T.playerSituations, 1)[0],
      openingHook: pickN(T.openingHooks, 1)[0],
      complications: pickN(T.complications, 2),
    };
  },

  rollStats(specialization) {
    const stats = {};
    for (const s of DB_STATS) stats[s] = 1 + Math.floor(Math.random() * 3); // 1-3
    if (stats[specialization] !== undefined) stats[specialization] = Math.min(10, stats[specialization] + 3);
    return stats;
  },

  /* ---------------- run lifecycle ---------------- */

  async startRun(seed, specialization) {
    const seedText = [
      `Setting: ${this._label(seed.setting)}`,
      `Tropes to weave in: ${seed.tropes.map(t => this._label(t)).join(' | ')}`,
      `Love interest archetypes: ${seed.archetypes.map(a => this._label(a)).join(' | ')}`,
      `The player's situation: ${this._label(seed.playerSituation)}`,
      `Opening hook for chapter 1: ${this._label(seed.openingHook)}`,
      `Wildcard complications to plant: ${seed.complications.map(c => this._label(c)).join(' | ')}`,
      `The player's starting specialization stat: ${specialization}`,
    ].join('\n');

    const raw = await DB_API.complete({
      apiKey: this.apiKey(), model: this.model(),
      system: DB_PROMPTS.BIBLE_SYSTEM,
      messages: [{ role: 'user', content: `Generate the story bible for this run:\n\n${seedText}` }],
      maxTokens: 4000, temperature: 1.0,
    });
    const bible = this._extractJSON(raw);
    if (!bible || !bible.loveInterests) throw new Error('Story generation returned an unreadable bible. Try again.');

    const affinities = {};
    for (const li of bible.loveInterests) affinities[li.name] = li.initialAffinity || 15;

    this.run = {
      id: 'run_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6),
      createdAt: new Date().toISOString(),
      title: bible.title || 'Untitled Story',
      seed, bible,
      stats: this.rollStats(specialization),
      specialization,
      affinities,
      chapter: 1,
      mode: 'story',          // story | endless | ended
      result: null, girlfriend: null,
      summaries: [],          // [{chapter, summary}]
      transcript: [],         // current-chapter API messages
      blocks: [],             // current-chapter render blocks
      chapters: [],           // archived [{n, blocks}]
      pending: null,          // pending interaction {type, data}
      mood: 'day',
    };
    this.persist();
    return this.run;
  },

  _label(entry) { return typeof entry === 'string' ? entry : `${entry.name} — ${entry.flavor || entry.desc || ''}`; },

  _extractJSON(text) {
    const m = text.match(/\{[\s\S]*\}/);
    if (!m) return null;
    try { return JSON.parse(m[0]); } catch { return null; }
  },

  /* ---------------- system prompt assembly ---------------- */

  buildSystem() {
    const r = this.run;
    const affinityLines = Object.entries(r.affinities).map(([n, v]) => `${n}: ${v}/100`).join(', ');
    const statLines = DB_STATS.map(s => `${s} ${r.stats[s]}`).join(', ');
    const summaryText = r.summaries.length
      ? r.summaries.map(s => `Ch.${s.chapter}: ${s.summary}`).join('\n')
      : '(none yet — this is the beginning)';
    const progress = [
      `Current chapter: ${r.chapter}${r.mode === 'story' ? ' of ~15' : ''}`,
      `Mode: ${r.mode === 'endless' ? `ENDLESS — the player is now dating ${r.girlfriend}. Ongoing relationship chapters.` : 'STORY — working toward the confession finale.'}`,
      `Player stats (0-10): ${statLines}`,
      `Affinity: ${affinityLines}`,
      `Previous chapter summaries:\n${summaryText}`,
    ].join('\n');
    return DB_PROMPTS.GM_SYSTEM
      .replace('{{BIBLE}}', JSON.stringify(r.bible, null, 1))
      .replace('{{PROGRESS}}', progress);
  },

  /* ---------------- story streaming ---------------- */

  async beginChapter() {
    const n = this.run.chapter;
    const msg = n === 1
      ? '[SYSTEM: Begin chapter 1. Open with a hook.]'
      : `[SYSTEM: Begin chapter ${n}. Pick up from the cliffhanger.]`;
    await this._advance(msg);
  },

  /** Player answers a pending interaction. */
  async resolveInteraction(payload) {
    const p = this.run.pending;
    if (!p) return;
    let msg, resolution;
    if (p.type === 'choice') {
      const opt = p.data.options[payload.index];
      if (!opt.stat || opt.stat === 'none') {
        resolution = { choice: opt.text, tier: null };
        msg = `[SYSTEM: Player chose: "${opt.text}". Continue the scene.]`;
      } else {
        const roll = 1 + Math.floor(Math.random() * 20);
        const mod = Math.floor((this.run.stats[opt.stat] || 0) / 2);
        const total = roll + mod;
        const dc = opt.dc || 12;
        const tier = total >= dc + 5 ? 'CRITICAL SUCCESS' : total >= dc ? 'SUCCESS' : total >= dc - 4 ? 'MIXED' : 'FAILURE';
        resolution = { choice: opt.text, roll, mod, total, dc, stat: opt.stat, tier };
        msg = `[SYSTEM: Player chose: "${opt.text}". ${opt.stat} check — rolled ${roll} + ${mod} (${opt.stat} ${this.run.stats[opt.stat]}) = ${total} vs DC ${dc} → ${tier}. Write the outcome; make it matter.]`;
      }
    } else { // input
      resolution = { said: payload.text };
      msg = `[SYSTEM: The player says: "${payload.text}" — react in character, judge how it lands given who they are and their stats, and continue.]`;
    }
    // mark the interaction block resolved for re-render
    const blk = this.run.blocks[this.run.blocks.length - 1];
    if (blk && (blk.t === 'choice' || blk.t === 'input')) blk.res = resolution;
    this.run.pending = null;
    if (this.ui) this.ui.onInteractionResolved(resolution);
    await this._advance(msg);
  },

  async nextChapter() {
    // archive finished chapter
    this.run.chapters.push({ n: this.run.chapter, blocks: this.run.blocks });
    this.run.chapter += 1;
    this.run.blocks = [];
    this.run.transcript = [];
    this.persist();
    if (this.ui) this.ui.onChapterStart(this.run.chapter);
    await this.beginChapter();
  },

  async enterEndless() {
    this.run.mode = 'endless';
    await this.nextChapter();
  },

  /** Core loop: send a user message, stream the reply, parse tags. */
  async _advance(userMsg, _depth = 0) {
    if (this.busy) return;
    this.busy = true;
    const r = this.run;
    r.transcript.push({ role: 'user', content: userMsg });
    if (this.ui) this.ui.onStreamStart();

    const parser = this._makeParser();
    let result;
    try {
      result = await DB_API.stream({
        apiKey: this.apiKey(), model: this.model(),
        system: this.buildSystem(),
        messages: r.transcript,
        maxTokens: 5000,
        stopSequences: ['@@AWAIT@@'],
        onText: d => parser.push(d),
      });
    } catch (e) {
      r.transcript.pop(); // let the player retry cleanly
      this.busy = false;
      if (this.ui) this.ui.onError(e.message, userMsg);
      return;
    }
    parser.flush();
    r.transcript.push({ role: 'assistant', content: result.text.trimEnd() || '…' });
    this.busy = false;

    const st = parser.state;
    if (st.runEnd) {
      r.result = st.runEnd.result;
      r.girlfriend = st.runEnd.girlfriend || null;
      if (r.result !== 'victory') r.mode = 'ended';
      this.persist();
      if (this.ui) this.ui.onRunEnd(st.runEnd);
      return;
    }
    if (st.chapterEnd) {
      r.summaries.push({ chapter: r.chapter, summary: st.chapterEnd.summary || '' });
      r.pending = null;
      this.persist();
      if (this.ui) this.ui.onChapterEnd(st.chapterEnd);
      return;
    }
    if (st.interaction) {
      r.pending = st.interaction;
      this.persist();
      if (this.ui) this.ui.onInteraction(st.interaction);
      return;
    }
    // no control tag — hit max_tokens or the model just stopped
    this.persist();
    if (result.stopReason === 'max_tokens' && _depth < 2) {
      await this._advance('[SYSTEM: Continue exactly where you left off, mid-scene.]', _depth + 1);
    } else if (_depth < 1) {
      await this._advance('[SYSTEM: Continue the chapter. Remember the tag protocol — pause at interactions with @@AWAIT@@ and close the chapter with @@CHAPTER_END.]', _depth + 1);
    } else if (this.ui) {
      this.ui.onStall();
    }
  },

  /* ---------------- streaming tag parser ----------------
     Prose characters flow to the UI immediately; any line that begins
     with '@' is withheld until complete, then classified as tag or prose. */

  _makeParser() {
    const self = this;
    const state = { interaction: null, chapterEnd: null, runEnd: null };
    let line = '';      // current (possibly withheld) line
    let holding = false;

    const emitProse = (text) => {
      if (!text) return;
      let blk = self.run.blocks[self.run.blocks.length - 1];
      if (!blk || blk.t !== 'prose') { blk = { t: 'prose', text: '' }; self.run.blocks.push(blk); }
      blk.text += text;
      if (self.ui) self.ui.onProse(text);
    };

    const handleTag = (name, json) => {
      let data = {};
      if (json) { try { data = JSON.parse(json); } catch { return; } }
      const r = self.run;
      switch (name) {
        case 'MOOD':
          r.mood = data.mood || r.mood;
          if (self.ui) self.ui.onMood(r.mood);
          break;
        case 'STAT': {
          const s = (data.stat || '').toLowerCase();
          if (DB_STATS.includes(s)) {
            r.stats[s] = Math.max(0, Math.min(10, r.stats[s] + (data.delta || 0)));
            r.blocks.push({ t: 'stat', data });
            if (self.ui) self.ui.onStat(data, r.stats[s]);
          }
          break;
        }
        case 'AFFINITY': {
          if (data.name && r.affinities[data.name] !== undefined) {
            r.affinities[data.name] = Math.max(0, Math.min(100, r.affinities[data.name] + (data.delta || 0)));
            r.blocks.push({ t: 'affinity', data });
            if (self.ui) self.ui.onAffinity(data, r.affinities[data.name]);
          }
          break;
        }
        case 'CHOICE':
          if (data.options && data.options.length) {
            state.interaction = { type: 'choice', data };
            r.blocks.push({ t: 'choice', data, res: null });
          }
          break;
        case 'INPUT':
          state.interaction = { type: 'input', data };
          r.blocks.push({ t: 'input', data, res: null });
          break;
        case 'CHAPTER_END':
          state.chapterEnd = data;
          r.blocks.push({ t: 'chapterEnd', data });
          break;
        case 'RUN_END':
          state.runEnd = data;
          r.blocks.push({ t: 'runEnd', data });
          break;
      }
    };

    const completeLine = () => {
      const m = line.trim().match(/^@@([A-Z_]+)\s*(\{.*\})?\s*@@$/);
      if (m) handleTag(m[1], m[2]);
      else emitProse(line + '\n');
      line = ''; holding = false;
    };

    return {
      state,
      push(delta) {
        for (const ch of delta) {
          if (ch === '\n') {
            if (holding) completeLine();
            else { emitProse('\n'); line = ''; }
            continue;
          }
          if (line === '' && ch === '@') holding = true;
          line += ch;
          if (!holding) { emitProse(ch); }
        }
      },
      flush() {
        if (holding && line) completeLine();
        line = '';
      },
    };
  },

  /** Success chance for a choice option given current stats (for the UI). */
  chance(opt) {
    if (!opt.stat || opt.stat === 'none') return null;
    const mod = Math.floor((this.run.stats[opt.stat] || 0) / 2);
    const dc = opt.dc || 12;
    const wins = 21 - (dc - mod); // rolls that meet DC
    return Math.max(5, Math.min(95, Math.round((wins / 20) * 100)));
  },
};
