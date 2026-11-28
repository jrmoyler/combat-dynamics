// Writes data/progress.json from what is actually verified in node.
// authored: an authored spec and an effect implementation exist.
// integrated: its scenario produces it through sweep → UCSM → router.
// tested: integrated, deterministic across two runs, no duplicate cue ids.
// visually-approved: only from data/approvals.json (a human decision; code never sets it).
import fs from 'node:fs';
import { LabHost } from '../src/core/LabHost.js';
import { SCENARIOS, runScenario } from '../src/core/scenarios.js';
import { RECIPE_SPECS } from '../src/core/recipes.js';
const recipes = JSON.parse(fs.readFileSync('data/effect-recipes.72.json'));
const fxSrc = fs.readdirSync('src/fx/effects').map((f) => fs.readFileSync(`src/fx/effects/${f}`, 'utf8')).join('\n');
const approvals = fs.existsSync('data/approvals.json') ? JSON.parse(fs.readFileSync('data/approvals.json')) : {};
const ser = (c) => c.map((x) => `${x.tick}|${x.eventId}`).join(',');
const rows = recipes.map((r) => {
  const s = SCENARIOS.find((x) => x.id === r.id);
  const a = s ? runScenario(new LabHost(), s) : [];
  const b = s ? runScenario(new LabHost(), s) : [];
  const integrated = a.some((c) => c.presetId === r.id);
  const authored = !!RECIPE_SPECS[r.id] && fxSrc.includes(`'${r.id.split('/')[1]}'`) || fxSrc.includes(`'${r.id}'`);
  return { id: r.id, family: r.family, authored, integrated, tested: integrated && ser(a) === ser(b) && new Set(a.map((c) => c.eventId)).size === a.length, visuallyApproved: approvals[r.id] === true, cuesInScenario: a.length };
});
fs.writeFileSync('data/progress.json', JSON.stringify({ schema: 'combat-dynamics/progress@1', generated: new Date().toISOString(), rows }, null, 1) + '\n');
const n = (k) => rows.filter((x) => x[k]).length;
console.log(`authored ${n('authored')}/72, integrated ${n('integrated')}/72, tested ${n('tested')}/72, visually-approved ${n('visuallyApproved')}/72`);
