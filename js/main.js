/* DOWN BAD — app wiring */

const DB_MAIN = {
  specialization: null,
  _seed: null,

  init() {
    DB_UI.init();
    DB_UI.watchScroll();
    DB_ENGINE.ui = DB_UI;

    // title screen
    document.getElementById('btn-new-run').addEventListener('click', () => this.newRun());
    document.getElementById('btn-settings').addEventListener('click', () => this.openSettings());

    // seed screen
    document.getElementById('btn-reroll').addEventListener('click', () => {
      this._seed = DB_ENGINE.rollSeed();
      this.specialization = null;
      document.getElementById('btn-begin').disabled = true;
      DB_UI.renderSeed(this._seed);
    });
    document.getElementById('btn-begin').addEventListener('click', () => this.beginRun());
    document.getElementById('btn-seed-back').addEventListener('click', () => this.goHome());

    // reader
    document.getElementById('btn-home').addEventListener('click', () => this.goHome());
    document.getElementById('btn-stats').addEventListener('click', () => DB_UI.renderStats());
    document.getElementById('btn-girls').addEventListener('click', () => DB_UI.renderGirls());

    // typed dialogue
    const sendInput = () => {
      const ta = document.getElementById('player-input');
      const text = ta.value.trim();
      if (!text || !DB_ENGINE.run || !DB_ENGINE.run.pending) return;
      DB_ENGINE.resolveInteraction({ text });
    };
    document.getElementById('btn-send').addEventListener('click', sendInput);
    document.getElementById('player-input').addEventListener('keydown', (e) => {
      if (e.key === 'Enter' && !e.shiftKey && window.innerWidth > 760) { e.preventDefault(); sendInput(); }
    });

    // modals
    document.querySelectorAll('.modal-close').forEach(b =>
      b.addEventListener('click', () => DB_UI.closeModal(b.dataset.close)));
    document.querySelectorAll('.modal').forEach(m =>
      m.addEventListener('click', (e) => { if (e.target === m) m.classList.add('hidden'); }));

    // settings
    document.getElementById('btn-save-settings').addEventListener('click', () => {
      const s = DB_ENGINE.settings();
      s.apiKey = document.getElementById('set-key').value.trim();
      s.model = document.getElementById('set-model').value;
      DB_ENGINE.saveSettings(s);
      DB_UI.closeModal('modal-settings');
      DB_UI.toast('settings saved ✓');
    });
    document.getElementById('btn-export').addEventListener('click', () => this.exportSaves());
    document.getElementById('btn-import').addEventListener('click', () => document.getElementById('import-file').click());
    document.getElementById('import-file').addEventListener('change', (e) => this.importSaves(e));

    DB_UI.renderRunList();
    DB_UI.show('screen-title');
  },

  needKey() {
    if (DB_ENGINE.apiKey()) return false;
    this.openSettings();
    DB_UI.toast('add your Anthropic API key first ✎', 'err', 5000);
    return true;
  },

  openSettings() {
    document.getElementById('set-key').value = DB_ENGINE.apiKey();
    document.getElementById('set-model').value = DB_ENGINE.model();
    DB_UI.openModal('modal-settings');
  },

  newRun() {
    if (this.needKey()) return;
    this._seed = DB_ENGINE.rollSeed();
    this.specialization = null;
    document.getElementById('btn-begin').disabled = true;
    DB_UI.renderSeed(this._seed);
    DB_UI.show('screen-seed');
  },

  async beginRun() {
    if (this.needKey() || !this._seed || !this.specialization) return;
    DB_UI.startLoading();
    try {
      await DB_ENGINE.startRun(this._seed, this.specialization);
    } catch (e) {
      DB_UI.stopLoading();
      DB_UI.show('screen-seed');
      DB_UI.toast(DB_UI.esc(e.message), 'err', 8000);
      return;
    }
    DB_UI.stopLoading();
    document.body.dataset.mood = 'day';
    DB_UI.enterReader();
    DB_ENGINE.beginChapter();
  },

  resumeRun(id) {
    if (this.needKey()) return;
    const r = DB_ENGINE.loadRun(id);
    if (!r) return;
    DB_UI.enterReader();
    // restore whatever state the run was left in
    const last = r.blocks[r.blocks.length - 1];
    if (r.pending) {
      DB_UI.onInteraction(r.pending);
    } else if (last && last.t === 'runEnd') {
      if (r.result === 'victory' && r.mode !== 'ended') {
        DB_UI.dockNext('♾ Keep the story going', () => DB_ENGINE.enterEndless(), 'Back to title', () => this.goHome());
      } else {
        DB_UI.dockNext('▸ New story', () => this.newRun(), 'Back to title', () => this.goHome());
      }
    } else if (last && last.t === 'chapterEnd') {
      DB_UI.dockNext(`Chapter ${r.chapter + 1} ▸`, () => DB_ENGINE.nextChapter());
    } else if (r.transcript.length === 0) {
      DB_ENGINE.beginChapter();
    } else {
      DB_UI.dockNext('Continue ▸', () => DB_ENGINE._advance('[SYSTEM: Continue the chapter from where it stopped.]'));
    }
  },

  goHome() {
    if (DB_ENGINE.busy) { DB_UI.toast('still writing — one sec', '', 2000); return; }
    DB_ENGINE.persist();
    DB_UI.renderRunList();
    DB_UI.show('screen-title');
  },

  exportSaves() {
    const blob = new Blob([JSON.stringify({
      settings: { model: DB_ENGINE.model() }, // never export the API key
      runs: DB_ENGINE.allRuns(),
    }, null, 1)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = 'downbad-saves.json';
    a.click();
    URL.revokeObjectURL(a.href);
  },

  importSaves(e) {
    const file = e.target.files[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const data = JSON.parse(reader.result);
        if (!Array.isArray(data.runs)) throw new Error('bad file');
        const existing = DB_ENGINE.allRuns();
        const ids = new Set(existing.map(r => r.id));
        const merged = [...data.runs.filter(r => !ids.has(r.id)), ...existing];
        localStorage.setItem('downbad.runs', JSON.stringify(merged.slice(0, 20)));
        DB_UI.renderRunList();
        DB_UI.toast('saves imported ✓');
      } catch {
        DB_UI.toast('could not read that file', 'err');
      }
    };
    reader.readAsText(file);
    e.target.value = '';
  },
};

document.addEventListener('DOMContentLoaded', () => DB_MAIN.init());
