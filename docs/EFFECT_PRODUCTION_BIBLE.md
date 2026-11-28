# Combat Dynamics Lab production bible

72 distinct *candidate effect recipes* spanning 12 effect families are specified in `data/effect-recipes.72.json`. Every recipe requires a unique authored visual/audio asset set, measured timings and a test clip. Recipe descriptions are engineering briefs, not generated VFX or audio assets.

## Runtime
- Render effects only after the host/UCSM produces an authorized `Cue`; a candidate collision is insufficient for health loss.
- Explicit effect phase controller (anticipation, onset, impact, decay, cleanup); particle emitters must be pooled and disposed after removal.
- Material and hit response determined by force, angle, energy, surface data, weapon family and bone/socket at time of contact.
- Include actual weapon velocity-driven ribbons; collision follows source transforms, never arbitrary particle trajectories.
- Author unique element signatures, and pair effects from Ability Matrix `reactions.js`: 15 authored pairs initially, then capability-based and generic fallbacks. Do not pretend every pair is a bespoke VFX.
- Counter windows are driven by combat simulation state; telegraph length and parry frame window must match authoritative ticks.
- Screen shake, flashes, hit stop and rumble have intensity/accessibility controls; never block visual targeting or desynchronize gameplay.
- Sound includes layered contact Foley, low/high frequency content, reverb send, dry/wet variance and distance falloff. Placeholder oscillator tones do not qualify as final sound.

## Asset acceptance
For each recipe: source file(s), engine-neutral effect preset, live Three.js preview, live Babylon.js preview, synchronized on-frame screenshots, overdraw/GPU cost, total instances, audio clip attribution, collision tests, pooling tests. Fail on clipping, unbounded blending or unreadable silhouettes. Only track as finished after 2-sided tests.

## Production delegation
Agent A: physical contacts and sweeps; B: shader/ribbon authoring; C: particle/decal banks; D: audio Foley; E: hit feedback and character reactions; F: terrain responses; G: engine parity/hardware metrics; final coding agent integrates cue protocol and verifies UCSM exactly once.
