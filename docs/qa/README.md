# Headless QA captures

Taken with Chromium + SwiftShader (software rendering) on a fixed 60 fps fake clock, so each frame lands at an exact time after the cue. Columns are seconds after the recipe started; rows are recipes.

- `verification-batch.jpg`: finisher, parry-perfect, whip, bolt, blade sweep, dagger, missile, fragment, flesh impact, burning spread (late build).
- `formations-transformation.jpg`, `destruction-reactions.jpg`: earlier full-gauntlet pass; some frames show a hit flash and light levels that were tuned down afterwards.
- `hud-desktop-phone.jpg`: interface at 1440×860 and 390×844.

Soak: all 72 recipes played back to back, then 6 s of idle: 0 live effects, meshes, tweens, particles, debris, decals and trails; scene child count back to its baseline plus the cached weapons; no page errors.

Software rendering proves correctness of what is drawn, not frame rate or GPU-specific shader behaviour.
