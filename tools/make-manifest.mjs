// Writes SOURCES.json: every vendored file and binary asset with its upstream repo, commit, path and SHA-256.
import fs from 'node:fs';
import crypto from 'node:crypto';
const sha = (p) => crypto.createHash('sha256').update(fs.readFileSync(p)).digest('hex');
const AM = { repo: 'jrmoyler/Ability-Matrix', commit: '6c0f22f', license: 'MIT (packs/sandbox/LICENSE)' };
const BT = { repo: 'jrmoyler/biome-triad', commit: '6ef756e', license: 'see upstream' };
const entries = [
  ...['ontology.js', 'reactions.js', 'CombatStateManager.js'].map((f) => ({ ...AM, upstream: `packs/sandbox/src/combat/ucsm/${f}`, local: `src/core/vendor/ability-matrix/combat/ucsm/${f}`, role: 'UCSM (combat authority)' })),
  { ...AM, upstream: 'packs/sandbox/src/abilities/expansion-2026/ImpactForce.js', local: 'src/core/vendor/ability-matrix/abilities/expansion-2026/ImpactForce.js', role: 'UCSM dependency' },
  ...['SurfaceStateManager.mjs', 'biome-adapter.mjs', 'materials.mjs', 'ucsm-bridge.mjs', 'index.mjs'].map((f) => ({ ...BT, upstream: `extensions/surface-state/src/${f}`, local: `src/core/vendor/biome-triad/surface-state/${f}`, role: 'Biome surface state' })),
  { ...AM, upstream: 'packs/sandbox/public/models/Soldier.glb', local: 'public/models/Soldier.glb', role: 'shared caster rig (three.js examples Soldier.glb, as used by Ability Matrix)', license: 'three.js examples asset (MIT repo); Mixamo-derived rig' },
  { ...AM, upstream: 'packs/sandbox/public/hdri/spruit_sunrise.hdr', local: 'public/hdri/spruit_sunrise.hdr', role: 'IBL probe (Poly Haven, CC0)', license: 'CC0' }
];
for (const e of entries) e.sha256 = sha(e.local);
fs.writeFileSync('SOURCES.json', JSON.stringify({ schema: 'combat-dynamics/sources@1', generated: new Date().toISOString().slice(0, 10), entries }, null, 2) + '\n');
console.log(`SOURCES.json: ${entries.length} entries`);
