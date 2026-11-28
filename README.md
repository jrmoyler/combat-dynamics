# Combat Dynamics

Two things on one authority chain:

- **The Arena** (default) — a playable fight against waves: a blade with stance-based combo strings, four firearms, an energy-fed ability kit, slowed-time free-angle cutting, ki/posture breaks with finishers, invulnerable dodges, perfect parries, and a paused tactical layer with surfaces, height and flanks.
- **The Lab** (`?mode=lab`) — the presentation engine: 72 hit-to-effect recipes across 12 families.

Both run on the same chain. A weapon is swept at 30 Hz from its socket pose (or a hitscan ray / area is cast); each verified contact goes to the **Ability Matrix UCSM** exactly once; UCSM commits the damage and statuses; only then does the router turn the committed outcome into presentation cues. Terrain contacts read the live **Biome Triad surface layer**. Nothing in presentation can deal damage.

```
input ─▶ move (authored path) ─▶ host sweep @30 Hz ─▶ UCSM.submit(hit) ─▶ UCSM commits
                                                                          │
         FX director ◀── presentation queue ◀── router (pure) ◀── committed outcome
```

## The Arena

The combat borrows its *feel* from several traditions and keeps them on one rule set (all names, numbers and designs are original to this project):

| Pillar | What it is here | Where |
|---|---|---|
| Fluid traversal + ability kit | sprint, slide, **bullet jump** (Space from a slide), double jump, aim-glide (RMB in the air), four energy abilities, energy/shield/health/ammo drops | `ArenaGame._player/_jump/_ability` |
| Fast, aggressive gunplay | Breaker scattergun (8 pellets, knockback up close), Lancet pulse rifle (headshots ×2.2), Arc caster (chains to nearby foes, storm element), Havoc launcher (fragmenting splash, fire field). Kills by blade refill ammo; finishers drop health | `GUNS`, `ArenaHost.hitscan` |
| Tactical layer | **T** stops time: hover a foe to see health, ki, statuses, the field it stands in, damage range, crit odds (a hidden d20) and *which UCSM reaction your action would set off*; queue up to 3 actions (Shadow Strike, Called Shot, Shove, Channel an element) and execute. Height (+25%), flanks/backstabs (+50%) and surfaces are real in real time too | `previewAction/planAction/executeTactical`, `terrain.js` |
| Stance + stamina | high / mid / low stances (speed vs damage vs ki cost); every action spends **ki**; tap **R** just after a string to recover spent ki (gold = perfect); empty ki leaves you exhausted. Foes have ki too: drain it to **Break** them | `STANCES`, `KI_PULSE`, `ArenaHost._ki` |
| Combo strings | L L L L · L H launcher (hold Space to follow it up) · L L H wheel · H H · sprint + L lunge · air L L · air H **meteor plunge**; strings track a target and close the gap; juggles keep bodies in the air | `COMBOS`, `ARENA_MOVES` |
| Slowed-time cutting | hold **V**: time slows to 0.12, the mouse swipe sets the cut angle, LMB cuts. A cut on a broken or weakened foe **severs** it (two clipped halves); press **E** to seize its core for a full restore | `ArenaGame._cut/_zandatsu`, `GameView._sever` |
| Defence | **F** guard (facing), tap on impact = perfect parry (attacker staggered and ki-drained; a parried bolt flies back); pressing LMB while stepping into an attack deflects; **Q** dodge has invulnerable frames, an early dodge opens slowed time. Red glints are unblockable: dodge them | `ArenaHost._melee`, `_projectileHit` |
| Finishers + style | **E** on a broken foe obliterates it (cinematic, health orbs); a style rank (D → SSS) rewards variety, parries, dodges, reactions and air hits | `_tryFinisher`, `STYLE_RANKS` |

Foes: **Husk** (sword), **Warden** (shield — guard up while it waits, flank it or crush it), **Ravager** (greatblade, super armour, unblockable cleave), **Lancer** (spear lunge), **Marksman** (crossbow from the platforms; its laser warns you; parry the bolt to return it). They share **attack tokens** so at most two swing at you at once while the rest circle. Five authored waves, then endless with scaling health.

Elemental play is UCSM's own: Deluge soaks foes and lays a water field, Tempest Lance's storm then conducts (*Storm Conduction*); reactions that fell bodies kill outright (*Environmental kill*).

Controls are listed on the start screen (Esc pauses). Bridge: `window.combatArena` → `start(wave)`, `game`, `hud()`, `drive(frame, ticks)`, `hold(frame, once)`, `cues()`, `lab()`.

Code: `src/core/game/` (engine-neutral, deterministic, node-tested: `data.js` rules as data, `ArenaHost.js` contact resolution and commit rules on top of `LabHost`, `ArenaGame.js` controller/AI/waves, `terrain.js` platforms), `src/game/` (three.js view, input, HUD).
## Run it

```bash
npm install
npm run dev        # http://127.0.0.1:5173 (arena) · /?mode=lab (lab)
npm test           # 34 node tests: lab chain, determinism, exactly-once, 23 elements, 276 pairs, sources; arena strings, parry, dodge, ki break, finisher, sever, guns, reactions, tactical, tokens, waves
npm run build      # dist/ for Vercel
```

**Vercel:** import the repo; `vercel.json` sets the Vite build (`npm run build` → `dist`). No environment variables.

URL options: `?mode=arena&wave=3` starts the arena at a wave; `?fx=fx:blocks-counters/parry-perfect` opens a recipe in the lab, `&hud=0` hides the interface, `&auto=1` runs the gauntlet.
Bridge: `window.combatLab` → `list()`, `play(id)`, `replay()`, `gauntlet()`, `spar(move)`, `setElement(id)`, `stats()`, `resources()`, `cues()`.

## Lab controls

| Key | Action |
|---|---|
| R, [ , ] | replay, previous, next recipe |
| G | gauntlet (all 72 in order) |
| M | progress matrix |
| 1–6 | free spar: slash, cleave, stab, thrust, lash, palm |
| Space | toggle the red fighter's guard (time it for a perfect parry) |
| drag / wheel | orbit / zoom |

The Imbue menu puts any of the 23 elements on the blue fighter's strikes; UCSM lays that element's status and the hit carries its signature.

## What is in it

| Layer | Files | Notes |
|---|---|---|
| UCSM (vendored, byte-identical) | `src/core/vendor/ability-matrix/` | Ability Matrix `6c0f22f`: `CombatStateManager`, `ontology` (23 ids, Lightning is `storm`), `reactions` (15 authored pairs + rules) |
| Surface state (vendored, byte-identical) | `src/core/vendor/biome-triad/surface-state/` | Biome Triad `6ef756e`: `SurfaceStateManager`, adapter, UCSM bridge |
| Host | `src/core/LabHost.js` | entity ids, move scheduling, swept contact, parry window, projectiles, stances, formations, hit stop as a tick rule |
| Moves and poses | `src/core/moves.js`, `rig.js`, `arsenal.js` | authored grip paths per move; one analytic pose feeds the sweep, the IK and the trail |
| Router | `src/core/router.js` | pure: committed outcome → recipes. No route to UCSM |
| Recipe specs | `src/core/recipes.js` | authored phase timings (the kit left them null) and per-tier budgets |
| Scenarios | `src/core/scenarios.js` | one reproducible scenario per recipe, player-level commands only |
| Renderer | `src/render/` | shared Ability Matrix caster rig (Soldier.glb) with two-bone IK onto the authoritative grip, procedural arena with eight Biome bays, combat grade pass |
| FX | `src/fx/` | pooled particles (10 procedural shapes), rigid debris, procedural decals, swept-edge trails, skinned shells, 23 element signatures, 72 effects |
| Audio | `src/audio/Foley.js` | layered, spatial (HRTF, distance, air absorption, room reverb) synthesis |

Every vendored file and binary asset is pinned with its upstream repo, commit and SHA-256 in `SOURCES.json`; a test fails if any drifts.

## Progress (honest)

`npm run progress` writes `data/progress.json` from what is verified in node.

| State | Count | Meaning |
|---|---|---|
| authored | 72/72 | spec with authored timings + effect implementation |
| integrated | 72/72 | its scenario produces it through sweep → UCSM → router |
| tested | 72/72 | deterministic across runs, no duplicate cues, damage committed once |
| visually-approved | 0/72 | yours to give: the Inspector has a *Mark visually approved* button; *Copy approvals JSON* → `data/approvals.json` |

## Not done yet (do not mark these complete)

- **Arena animation.** Strikes, guards and gun aims are posed from the authored grip paths with IK (as in the lab); slides, dodges, jumps and flips are a lean and a drop on the body pivot over the rig's idle/walk/run clips, not authored clips. Foes share the caster rig with archetype tints and scale.
- **Arena tuning and feel.** Numbers live in `src/core/game/data.js` and were tuned in node simulations and headless captures only, not by playtesting on hardware. Camera collision with walls and bodies is not handled.

- **Babylon.js parity.** Only the Three.js runtime exists. The core (`src/core`) is engine-neutral and the cue stream is the contract, so a Babylon adapter consumes the same cues, but it is not written or verified.
- **Authored binary assets.** Weapons, props and every effect are code-built; there are no exported GLBs, texture sets or recorded audio. Sound is layered synthesis, not recorded Foley. Fighters use the shared Ability Matrix caster rig, not Character Forge bodies or Aetherion canon characters.
- **Arsenal Forge / Character Forge.** Not bound: the lab ships stand-in weapon definitions with the same fields (socket, edge, material, mass), flagged `lab-standin`.
- **Aetherion host and network authority.** `LabHost` stands in for the Aetherion host; binding to the real server is integration work.
- **Hardware budgets.** Nothing has been measured on a Steam Deck or a real GPU; the headless checks run on software rendering.
