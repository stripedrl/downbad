# DOWN BAD — roguelike AI dating sim: engine spec

An interactive anime rom-com novel. Every run generates a brand-new story (~15 chapters ×
~2,500 words) with multiple love interests. Objective: get one of them to fall for you and
become your girlfriend by the finale. Victory unlocks endless mode (relationship slice-of-life).

## Architecture

Static site (GitHub Pages). Browser calls the Anthropic Messages API directly
(`anthropic-dangerous-direct-browser-access: true`). API key entered by the player, stored in
`localStorage` only. Default model `claude-sonnet-5`, selectable.

Files:
- `index.html` — app shell (title screen, reader, modals)
- `css/style.css` — mobile-first reading UI, mood theming
- `js/api.js` — streaming Anthropic client (SSE over fetch)
- `js/prompts.js` — GM system prompt, story-bible prompt, seed randomization tables
- `js/engine.js` — run state, context assembly, tag parser, dice, saves
- `js/ui.js` — rendering, stat screen, interactions
- `js/main.js` — wiring

## Run lifecycle

1. **Seed** (client): randomly roll setting flavor, trope mix, 3–4 love-interest archetypes,
   player situation, opening hook from `SEED_TABLES`. Player picks 1 starting stat specialization
   (+3) and gets small random spread on the rest.
2. **Story bible** (one API call, non-streaming, pure JSON out): title, premise, setting,
   player role, love interests (name, archetype, personality, hook, secret, initial affinity),
   rivals/foils, 15-beat arc outline, tone notes.
3. **Chapters** (streamed segments): the GM writes prose and pauses at interaction points.
   Client handles the interaction, resolves dice, sends the outcome back; GM continues.
   Chapter ends with a cliffhanger + self-summary.
4. **Finale** (~ch 15): confession/decision opportunity → victory (`RUN_END victory`) or
   heartbreak (`RUN_END heartbreak`). Victory → endless mode (ongoing relationship chapters).

## Stats & dice

Seven stats, 0–10: charisma, attractiveness, popularity, athleticism, wealth, intimidation, humor.
Choice resolution: `d20 + floor(stat/2)` vs difficulty DC (client-side roll):
- ≥ DC+5 → CRIT, ≥ DC → SUCCESS, ≥ DC−4 → MIXED, else → FAIL.
Result is reported to the GM, which writes the consequences. Typed dialogue is judged by the GM
itself (it may award stat/affinity via tags). Affinity per love interest 0–100.

## Streaming tag protocol (GM output)

The GM writes plain prose. Control tags each sit on **their own line**, single-line JSON:

- `@@MOOD {"mood":"<key>"}@@` — set scene mood. Keys: `dawn day classroom sunset night rain
  festival romance tension melancholy hype`.
- `@@STAT {"stat":"humor","delta":1,"reason":"…"}@@` — stat point award (toast + stat screen).
- `@@AFFINITY {"name":"Yuki","delta":4,"reason":"…"}@@` — affinity change (hearts UI).
- `@@CHOICE {"prompt":"…","options":[{"text":"…","stat":"athleticism","dc":13}, …]}@@` —
  multiple-choice action beat (2–4 options; `stat` may be `"none"` for pure story forks).
- `@@INPUT {"prompt":"…"}@@` — free-typed dialogue moment.
- `@@CHAPTER_END {"chapter":3,"cliffhanger":"…","summary":"…","teaser":"…"}@@`
- `@@RUN_END {"result":"victory"|"heartbreak","girlfriend":"…","epilogue":"…"}@@`

After `@@CHOICE` or `@@INPUT` the GM writes `@@AWAIT@@` — registered as a stop sequence, so
generation halts until the player acts. Client then appends a user message like:
`[SYSTEM: Player chose "…". Roll: 14+3 (athleticism 7) = 17 vs DC 13 → SUCCESS. Continue.]`
or `[SYSTEM: Player says: "…". Judge it in character and continue.]`

## Context assembly per call

- system: GM prompt + story bible + arc outline + stats/affinities + summaries of all
  finished chapters (from `CHAPTER_END.summary`).
- messages: current chapter only — alternating assistant prose segments / user interaction results.
  Keeps token use flat (~10–15k in) regardless of run length.

## Saves

Runs serialized to `localStorage` (`downbad.runs`): bible, summaries, current chapter transcript,
stats, affinities, mood, mode. Title screen lists runs (title, chapter, girl leads). Export/import
JSON. PWA manifest so it installs to the phone home screen.
