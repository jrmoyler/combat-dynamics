# Combat Dynamics Lab

The presentation engine for the Collective libraries: 72 hit-to-effect recipes across 12 families, driven by a real authority chain. A weapon is swept at 30 Hz from its socket pose; each verified contact goes to the **Ability Matrix UCSM** exactly once; UCSM commits the damage and statuses; only then does the router turn the committed outcome into presentation cues. Terrain contacts read the live **Biome Triad surface layer**. Nothing in presentation can deal damage.

```
input ─▶ move (authored path) ─▶ host sweep @30 Hz ─▶ UCSM.submit(hit) ─▶ UCSM commits
                                                                          │
         FX director ◀── presentation queue ◀── router (pure) ◀── committed outcome
```

## Run it

```bash
npm install
npm run dev        # http://127.0.0.1:5173
npm test           # 18 node tests: chain, determinism, exactly-once, 23 elements, 276 pairs, sources
npm run build      # dist/ for Vercel
```

**Vercel:** import the repo; `vercel.json` sets the Vite build (`npm run build` → `dist`). No environment variables.

URL options: `?fx=fx:blocks-counters/parry-perfect` opens a recipe, `&hud=0` hides the interface, `&auto=1` runs the gauntlet.
Bridge: `window.combatLab` → `list()`, `play(id)`, `replay()`, `gauntlet()`, `spar(move)`, `setElement(id)`, `stats()`, `resources()`, `cues()`.

## Controls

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

- **Babylon.js parity.** Only the Three.js runtime exists. The core (`src/core`) is engine-neutral and the cue stream is the contract, so a Babylon adapter consumes the same cues, but it is not written or verified.
- **Authored binary assets.** Weapons, props and every effect are code-built; there are no exported GLBs, texture sets or recorded audio. Sound is layered synthesis, not recorded Foley. Fighters use the shared Ability Matrix caster rig, not Character Forge bodies or Aetherion canon characters.
- **Arsenal Forge / Character Forge.** Not bound: the lab ships stand-in weapon definitions with the same fields (socket, edge, material, mass), flagged `lab-standin`.
- **Aetherion host and network authority.** `LabHost` stands in for the Aetherion host; binding to the real server is integration work.
- **Hardware budgets.** Nothing has been measured on a Steam Deck or a real GPU; the headless checks run on software rendering.
