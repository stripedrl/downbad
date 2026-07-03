/* DOWN BAD — UI layer: rendering, dock, modals, toasts */

const DB_UI = {
  els: {},
  curP: null, curText: null,

  init() {
    const ids = ['screen-title','screen-seed','screen-loading','screen-reader','story','dock-writing',
      'dock-choice','dock-input','dock-next','input-prompt','player-input','btn-send','reader-title',
      'reader-chapter','run-list','seed-cards','spec-picker','loading-msg','toasts','stats-body','girls-body'];
    for (const id of ids) this.els[id] = document.getElementById(id);
  },

  /* ---------- screens ---------- */
  show(id) {
    document.querySelectorAll('.screen').forEach(s => s.classList.remove('active'));
    document.getElementById(id).classList.add('active');
    window.scrollTo(0, 0);
  },

  esc(s) {
    return String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  },
  fmt(s) { // escaped text with *italics* / **bold**
    return this.esc(s).replace(/\*\*(.+?)\*\*/g, '<b>$1</b>').replace(/\*(.+?)\*/g, '<em>$1</em>');
  },

  /* ---------- toasts ---------- */
  toast(html, cls = '', ms = 3600) {
    const t = document.createElement('div');
    t.className = 'toast ' + cls;
    t.innerHTML = html;
    this.els.toasts.appendChild(t);
    setTimeout(() => t.remove(), ms + 500);
  },

  /* ---------- title screen ---------- */
  renderRunList() {
    const list = this.els['run-list'];
    list.innerHTML = '';
    for (const r of DB_ENGINE.allRuns()) {
      const lead = Object.entries(r.affinities || {}).sort((a, b) => b[1] - a[1])[0];
      const status = r.mode === 'ended'
        ? (r.result === 'victory' ? `💍 together with ${r.girlfriend}` : '💔 heartbreak')
        : r.mode === 'endless' ? `♾ endless · dating ${r.girlfriend}` : `chapter ${r.chapter}`;
      const card = document.createElement('div');
      card.className = 'run-card' + (r.mode === 'ended' ? ' ended' : '');
      card.innerHTML = `
        <div class="rc-main">
          <div class="rc-title">${this.esc(r.title)}</div>
          <div class="rc-sub">${status}${lead ? ` · ♥ ${this.esc(lead[0])} ${lead[1]}` : ''}</div>
        </div>
        <button class="rc-del" title="Delete">✕</button>`;
      card.querySelector('.rc-del').addEventListener('click', (e) => {
        e.stopPropagation();
        if (confirm(`Delete "${r.title}"? This story will be gone forever.`)) {
          DB_ENGINE.deleteRun(r.id);
          this.renderRunList();
        }
      });
      card.addEventListener('click', () => DB_MAIN.resumeRun(r.id));
      list.appendChild(card);
    }
  },

  /* ---------- seed screen ---------- */
  renderSeed(seed) {
    const L = e => typeof e === 'string' ? e : `${e.name} — ${e.flavor || e.desc || ''}`;
    const chipify = arr => arr.map(x => {
      const name = typeof x === 'string' ? x.split(' — ')[0] : x.name;
      return `<span class="chip">${this.esc(name)}</span>`;
    }).join('');
    this.els['seed-cards'].innerHTML = `
      <div class="seed-card"><div class="sc-label">📍 the stage</div><div class="sc-body">${this.esc(L(seed.setting))}</div></div>
      <div class="seed-card"><div class="sc-label">🎬 the vibes</div><div class="sc-body">${chipify(seed.tropes)}</div></div>
      <div class="seed-card"><div class="sc-label">💘 the girls</div><div class="sc-body">${chipify(seed.archetypes)}</div></div>
      <div class="seed-card"><div class="sc-label">🫵 you</div><div class="sc-body">${this.esc(L(seed.playerSituation))}</div></div>
      <div class="seed-card"><div class="sc-label">⚡ how it starts</div><div class="sc-body">${this.esc(L(seed.openingHook))}</div></div>`;
    const picker = this.els['spec-picker'];
    picker.innerHTML = '';
    for (const s of DB_STATS) {
      const b = document.createElement('button');
      b.className = 'spec-btn';
      b.textContent = s;
      b.addEventListener('click', () => {
        picker.querySelectorAll('.spec-btn').forEach(x => x.classList.remove('sel'));
        b.classList.add('sel');
        DB_MAIN.specialization = s;
        document.getElementById('btn-begin').disabled = false;
      });
      picker.appendChild(b);
    }
  },

  /* ---------- loading ---------- */
  _loadTimer: null,
  startLoading() {
    this.show('screen-loading');
    const msgs = ['casting your love interests…', 'writing their secrets…', 'plotting fifteen chapters of chaos…',
      'hiding a twist in chapter nine…', 'sharpening the banter…', 'setting the stage…', 'someone is already down bad…'];
    let i = 0;
    this.els['loading-msg'].textContent = msgs[0];
    this._loadTimer = setInterval(() => {
      i = (i + 1) % msgs.length;
      this.els['loading-msg'].textContent = msgs[i];
    }, 2600);
  },
  stopLoading() { clearInterval(this._loadTimer); },

  /* ---------- reader ---------- */
  enterReader() {
    const r = DB_ENGINE.run;
    this.els['reader-title'].textContent = r.title;
    this.updateChapterLabel();
    document.body.dataset.mood = r.mood || 'night';
    this.els.story.innerHTML = '';
    this.curP = null;
    for (const ch of r.chapters) { this.addChapterHeading(ch.n); this.renderBlocks(ch.blocks); }
    this.addChapterHeading(r.chapter);
    this.renderBlocks(r.blocks);
    this.show('screen-reader');
    this.clearDock();
    this.scrollBottom(true);
  },

  updateChapterLabel() {
    const r = DB_ENGINE.run;
    this.els['reader-chapter'].textContent = r.mode === 'endless' ? `endless · chapter ${r.chapter}` : `chapter ${r.chapter}`;
  },

  addChapterHeading(n) {
    const h = document.createElement('div');
    h.className = 'ch-heading';
    h.textContent = `Chapter ${n}`;
    this.els.story.appendChild(h);
  },

  renderBlocks(blocks) {
    for (const b of blocks) {
      if (b.t === 'prose') {
        for (const line of b.text.split('\n')) {
          if (!line.trim()) continue;
          const p = document.createElement('p');
          p.innerHTML = this.fmt(line);
          p.style.animation = 'none';
          this.els.story.appendChild(p);
        }
      } else if (b.t === 'stat') {
        this.addEvt(`<span class="evt-big">▲ ${this.esc(b.data.stat)} +${b.data.delta}</span><div class="evt-sub">${this.esc(b.data.reason || '')}</div>`, 'evt-stat');
      } else if (b.t === 'affinity') {
        const sign = b.data.delta >= 0 ? '+' : '';
        this.addEvt(`<span class="evt-big">${b.data.delta >= 0 ? '💗' : '💔'} ${this.esc(b.data.name)} ${sign}${b.data.delta}</span><div class="evt-sub">${this.esc(b.data.reason || '')}</div>`, 'evt-affinity');
      } else if (b.t === 'choice' && b.res) {
        this.addRollEvt(b.res);
      } else if (b.t === 'input' && b.res) {
        this.addEvt(`“${this.esc(b.res.said)}” —you`, 'evt-said');
      } else if (b.t === 'chapterEnd') {
        this.addChapterEndCard(b.data);
      } else if (b.t === 'runEnd') {
        this.addRunEndCard(b.data);
      }
    }
    this.curP = null;
  },

  addEvt(html, cls) {
    const d = document.createElement('div');
    d.className = 'evt ' + cls;
    d.innerHTML = html;
    this.els.story.appendChild(d);
    this.curP = null;
    this.scrollBottom();
  },

  addRollEvt(res) {
    if (res.tier) {
      const tierKey = res.tier.split(' ')[0];
      this.addEvt(
        `<span class="evt-big">🎲 ${this.esc(res.choice)}</span>` +
        `<div class="evt-sub">d20: ${res.roll} + ${res.mod} (${this.esc(res.stat)}) = <b>${res.total}</b> vs DC ${res.dc} → <b class="tier-${tierKey}">${res.tier}</b></div>`,
        'evt-roll');
    } else {
      this.addEvt(`<span class="evt-big">▸ ${this.esc(res.choice)}</span>`, 'evt-roll');
    }
  },

  addChapterEndCard(data) {
    const d = document.createElement('div');
    d.className = 'chapter-end-card';
    d.innerHTML = `<div class="cec-label">end of chapter ${data.chapter || ''}</div>` +
      (data.teaser ? `<p class="cec-teaser">next: ${this.fmt(String(data.teaser).replace(/^next:\s*/i, ''))}</p>` : '');
    this.els.story.appendChild(d);
    this.curP = null;
    this.scrollBottom();
  },

  addRunEndCard(data) {
    const d = document.createElement('div');
    const win = data.result === 'victory';
    d.className = 'runend-card ' + (win ? 'victory' : 'heartbreak');
    d.innerHTML = win
      ? `<h2>💘 SHE SAID YES</h2><p>${this.esc(data.girlfriend || '')} is your girlfriend now. You absolute legend.</p>` +
        (data.epilogue ? `<p>${this.fmt(data.epilogue)}</p>` : '')
      : `<h2>💔 HEARTBREAK</h2>` + (data.epilogue ? `<p>${this.fmt(data.epilogue)}</p>` : '<p>Not every story gets a happy ending. The next one might.</p>');
    this.els.story.appendChild(d);
    this.curP = null;
    this.scrollBottom();
  },

  /* ---------- streaming prose ---------- */
  onStreamStart() {
    this.clearDock();
    this.els['dock-writing'].classList.remove('hidden');
  },

  onProse(t) {
    const parts = t.split('\n');
    for (let i = 0; i < parts.length; i++) {
      if (i > 0) this._parBreak();
      if (parts[i]) this._append(parts[i]);
    }
    this.scrollBottom();
  },
  _append(s) {
    if (!this.curP) {
      this.curP = document.createElement('p');
      this.curText = document.createTextNode('');
      this.curP.appendChild(this.curText);
      this.els.story.appendChild(this.curP);
    }
    this.curText.data += s;
  },
  _parBreak() {
    if (this.curP) {
      if (!this.curP.textContent.trim()) this.curP.remove();
      else this.curP.innerHTML = this.fmt(this.curP.textContent);
      this.curP = null;
    }
  },

  _userScrolledUp: false,
  scrollBottom(force = false) {
    const s = this.els.story;
    if (force || !this._userScrolledUp) s.scrollTop = s.scrollHeight;
  },
  watchScroll() {
    this.els.story.addEventListener('scroll', () => {
      const s = this.els.story;
      this._userScrolledUp = s.scrollHeight - s.scrollTop - s.clientHeight > 160;
    }, { passive: true });
  },

  /* ---------- engine callbacks ---------- */
  onMood(mood) { document.body.dataset.mood = mood; },

  onStat(data, newVal) {
    this._parBreak();
    this.addEvt(`<span class="evt-big">▲ ${this.esc(data.stat)} +${data.delta}</span><div class="evt-sub">${this.esc(data.reason || '')}</div>`, 'evt-stat');
    this.toast(`▲ ${this.esc(data.stat).toUpperCase()} +${data.delta} → ${newVal}`);
  },

  onAffinity(data, newVal) {
    this._parBreak();
    const sign = data.delta >= 0 ? '+' : '';
    this.addEvt(`<span class="evt-big">${data.delta >= 0 ? '💗' : '💔'} ${this.esc(data.name)} ${sign}${data.delta}</span><div class="evt-sub">${this.esc(data.reason || '')}</div>`, 'evt-affinity');
    this.toast(`${data.delta >= 0 ? '💗' : '💔'} ${this.esc(data.name)} ${sign}${data.delta} → ${newVal}`, 'pink');
  },

  onInteraction(inter) {
    this._parBreak();
    this.clearDock();
    if (inter.type === 'choice') {
      const dock = this.els['dock-choice'];
      dock.innerHTML = inter.data.prompt ? `<div class="choice-prompt">${this.esc(inter.data.prompt)}</div>` : '';
      inter.data.options.forEach((opt, i) => {
        const b = document.createElement('button');
        b.className = 'choice-btn';
        const ch = DB_ENGINE.chance(opt);
        const oddsCls = ch === null ? '' : ch >= 65 ? 'good' : ch >= 40 ? 'mid' : 'bad';
        b.innerHTML = `<span class="cb-text">${this.esc(opt.text)}</span>` +
          (ch === null ? '' : `<span class="cb-odds ${oddsCls}">${this.esc(opt.stat)} · ${ch}%</span>`);
        b.addEventListener('click', () => { this.clearDock(); DB_ENGINE.resolveInteraction({ index: i }); });
        dock.appendChild(b);
      });
      dock.classList.remove('hidden');
    } else {
      this.els['input-prompt'].textContent = inter.data.prompt || 'What do you say?';
      this.els['player-input'].value = '';
      this.els['dock-input'].classList.remove('hidden');
      if (window.innerWidth > 760) this.els['player-input'].focus();
    }
    this.scrollBottom();
  },

  onInteractionResolved(res) {
    this.clearDock();
    if (res.said !== undefined) this.addEvt(`“${this.esc(res.said)}” —you`, 'evt-said');
    else this.addRollEvt(res);
  },

  onChapterEnd(data) {
    this._parBreak();
    this.clearDock();
    this.addChapterEndCard(data);
    this.dockNext(`Chapter ${DB_ENGINE.run.chapter + 1} ▸`, () => DB_ENGINE.nextChapter());
  },

  onChapterStart(n) {
    this.updateChapterLabel();
    this.addChapterHeading(n);
    this.scrollBottom(true);
  },

  onRunEnd(data) {
    this._parBreak();
    this.clearDock();
    this.addRunEndCard(data);
    if (data.result === 'victory') {
      this.dockNext('♾ Keep the story going', () => DB_ENGINE.enterEndless(), 'Back to title', () => DB_MAIN.goHome());
    } else {
      this.dockNext('▸ New story', () => DB_MAIN.newRun(), 'Back to title', () => DB_MAIN.goHome());
    }
  },

  onError(msg, retryMsg) {
    this._parBreak();
    this.clearDock();
    this.toast(this.esc(msg), 'err', 7000);
    this.dockNext('↻ Retry', () => DB_ENGINE._advance(retryMsg));
  },

  onStall() {
    this.clearDock();
    this.dockNext('Continue ▸', () => DB_ENGINE._advance('[SYSTEM: Continue the chapter.]'));
  },

  dockNext(label, cb, label2, cb2) {
    const d = this.els['dock-next'];
    d.innerHTML = '';
    const b = document.createElement('button');
    b.className = 'btn btn-primary';
    b.textContent = label;
    b.addEventListener('click', () => { this.clearDock(); cb(); });
    d.appendChild(b);
    if (label2) {
      const b2 = document.createElement('button');
      b2.className = 'btn btn-ghost';
      b2.textContent = label2;
      b2.addEventListener('click', () => { this.clearDock(); cb2(); });
      d.appendChild(b2);
    }
    d.classList.remove('hidden');
  },

  clearDock() {
    for (const id of ['dock-writing', 'dock-choice', 'dock-input', 'dock-next']) this.els[id].classList.add('hidden');
  },

  /* ---------- modals ---------- */
  openModal(id) { document.getElementById(id).classList.remove('hidden'); },
  closeModal(id) { document.getElementById(id).classList.add('hidden'); },

  renderStats() {
    const r = DB_ENGINE.run;
    if (!r) return;
    const total = DB_STATS.reduce((a, s) => a + r.stats[s], 0);
    let html = `<div class="sys-note" style="margin:0 0 1em">${this.esc(r.bible.playerRole?.name || 'You')} · LV ${Math.floor(total / 5)}</div>`;
    for (const s of DB_STATS) {
      const v = r.stats[s];
      html += `<div class="sys-row">
        <div class="sr-top"><span>${s}${s === r.specialization ? ' ★' : ''}</span><span class="sr-val">${v} / 10</span></div>
        <div class="sr-bar"><div class="sr-fill" style="width:${v * 10}%"></div></div></div>`;
    }
    html += `<div class="sys-note">★ your specialization · points are earned through play</div>`;
    this.els['stats-body'].innerHTML = html;
    this.openModal('modal-stats');
  },

  renderGirls() {
    const r = DB_ENGINE.run;
    if (!r) return;
    let html = '';
    const sorted = [...r.bible.loveInterests].sort((a, b) => (r.affinities[b.name] || 0) - (r.affinities[a.name] || 0));
    for (const li of sorted) {
      const v = r.affinities[li.name] || 0;
      const hearts = v >= 75 ? '💖' : v >= 50 ? '💗' : v >= 25 ? '💓' : '🤍';
      html += `<div class="sys-row">
        <div class="sr-top"><span>${hearts} ${this.esc(li.name)} <span class="girl-arch">· ${this.esc(li.archetype || '')}</span></span><span class="sr-val">${v}</span></div>
        <div class="sr-bar"><div class="sr-fill" style="width:${v}%"></div></div></div>`;
    }
    html += `<div class="sys-note">75+ opens the door to a confession…</div>`;
    this.els['girls-body'].innerHTML = html;
    this.openModal('modal-girls');
  },
};
