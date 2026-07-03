# 💘 DOWN BAD

*An endless anime rom-com where **you're** the protagonist.*

A roguelike AI dating sim. Every run generates a brand-new interactive novel — ~15 chapters of
anime rom-com (Kaguya-sama / Horimiya energy) written live by Claude as you play. Type what you
say at the big moments, make stat-weighted choices when it counts, and try to get one of this
run's love interests to fall for you by the finale. Win, and the story keeps going in endless mode.

## Play

1. Open the site (or `index.html` locally).
2. Settings ⚙ → paste an Anthropic API key from [console.anthropic.com](https://console.anthropic.com)
   (stored only in your browser; a full run costs roughly $1–2 on Sonnet).
3. **New Story** → see tonight's rolled ingredients → pick your specialization stat → begin.

On a phone, use your browser's **Add to Home Screen** for a fullscreen app feel.

## How it works

- `js/prompts.js` — the narrative engine: game-master system prompt, story-bible generator,
  and the roguelike seed tables (settings, tropes, love-interest archetypes, hooks).
- `js/engine.js` — run state, d20 stat checks, the streaming tag protocol parser, saves.
- `js/api.js` — direct browser → Anthropic Messages API streaming client.
- `js/ui.js` / `js/main.js` / `css/style.css` — mobile-first reader UI, mood-reactive theming,
  Solo Leveling-style status window.
- `docs/SPEC.md` — full engine spec (tag protocol, context assembly, lifecycle).

Saves live in `localStorage` (export/import available in Settings). No server, no accounts —
the only network traffic is your browser talking to Anthropic.
