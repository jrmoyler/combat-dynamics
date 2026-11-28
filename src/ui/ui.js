import recipes from '../../data/effect-recipes.72.json';
import progress from '../../data/progress.json';
import { RECIPE_SPECS, PHASES } from '../core/recipes.js';
import { SCENARIO_BY_ID } from '../core/scenarios.js';
import { FAMILIES } from '../core/PresentationQueue.js';
import { ELEMENT_STYLE } from '../fx/elements.js';
import { ELEMENT_IDS } from '../core/vendor/ability-matrix/combat/ucsm/ontology.js';

const $ = (s) => document.querySelector(s);
const el = (tag, attrs = {}, ...kids) => { const e = document.createElement(tag); for (const [k, v] of Object.entries(attrs)) { if (k === 'class') e.className = v; else if (k.startsWith('on')) e.addEventListener(k.slice(2), v); else e.setAttribute(k, v); } for (const c of kids) e.append(c); return e; };
const title = (s) => s.replace(/-/g, ' ').replace(/\b\w/g, (m) => m.toUpperCase());
const PHASE_COLOR = { anticipation: '#7c8ba3', onset: '#e9b75b', impact: '#ff8a4c', decay: '#6fa8ff', cleanup: '#3d4a60' };

export function buildUI({ lab, fx, cam, audio, R }) {
  const ids = recipes.map((r) => r.id);
  const played = new Set();
  let current = ids[0];
  let gauntlet = null;
  const approvals = (() => { try { return JSON.parse(localStorage.getItem('cdl:approvals') ?? '{}'); } catch { return {}; } })();
  const prog = Object.fromEntries(progress.rows.map((r) => [r.id, r]));

  /* ---------- library ---------- */
  $('#count').textContent = `${ids.length}`;
  const nav = $('#families');
  const buttons = new Map();
  for (const fam of FAMILIES) {
    const d = el('details', { class: 'family', ...(fam === 'contact-impact' ? { open: '' } : {}) }, el('summary', {}, title(fam), ''));
    for (const r of recipes.filter((x) => x.family === fam)) {
      const b = el('button', { class: 'recipe', 'data-id': r.id, onclick: () => select(r.id, { play: true }) }, el('span', {}, title(r.name)), el('span', { class: 'tag' }, `${(RECIPE_SPECS[r.id].duration).toFixed(2)}s`));
      buttons.set(r.id, b);
      d.append(b);
    }
    nav.append(d);
  }
  $('#search').addEventListener('input', (e) => {
    const q = e.target.value.trim().toLowerCase();
    for (const [id, b] of buttons) b.hidden = q && !id.toLowerCase().includes(q);
    for (const d of nav.querySelectorAll('details')) { if (q) d.open = true; }
  });

  /* ---------- element ---------- */
  const elSel = $('#element');
  elSel.append(el('option', { value: 'force' }, 'Physical (force)'));
  for (const e of ELEMENT_IDS) if (e !== 'force') elSel.append(el('option', { value: e }, ELEMENT_STYLE[e].label));
  elSel.addEventListener('change', () => { lab.element = elSel.value; replay(); });

  /* ---------- inspector ---------- */
  function renderCard(id) {
    const s = RECIPE_SPECS[id], sc = SCENARIO_BY_ID[id], p = prog[id];
    const total = s.duration;
    const bar = el('div', { class: 'phases', id: 'phasebar', role: 'img', 'aria-label': 'Authored phase timings' });
    for (const ph of PHASES) { const d = s.timing[ph]; if (d <= 0) continue; const sp = el('span', { 'data-phase': ph, title: `${ph} ${d.toFixed(3)} s`, style: `width:${(d / total) * 100}%;background:${PHASE_COLOR[ph]}` }, d / total > 0.12 ? ph : ''); bar.append(sp); }
    const yes = (b) => (b ? 'yes' : 'no');
    const approve = el('button', { onclick: () => { approvals[id] = !approvals[id]; localStorage.setItem('cdl:approvals', JSON.stringify(approvals)); renderCard(id); } }, approvals[id] ? 'Approved by you · undo' : 'Mark visually approved');
    $('#card').replaceChildren(
      el('h4', {}, title(s.name)),
      el('div', { class: 'id' }, id),
      bar,
      el('dl', {},
        el('dt', {}, 'Family'), el('dd', {}, title(s.family)),
        el('dt', {}, 'Duration'), el('dd', {}, `${total.toFixed(3)} s (${Math.round(total * 30)} ticks)`),
        el('dt', {}, 'Budget'), el('dd', {}, `fast ${s.budget.fast} · balanced ${s.budget.balanced} · ultra ${s.budget.ultra}`),
        el('dt', {}, 'Scenario'), el('dd', {}, `${sc.ticks} ticks · ${sc.frame}`),
        el('dt', {}, 'Integrated'), el('dd', {}, `${yes(p?.integrated)} (sweep → UCSM → router)`),
        el('dt', {}, 'Tested'), el('dd', {}, `${yes(p?.tested)} (deterministic, exactly once)`),
        el('dt', {}, 'Visual'), el('dd', {}, approvals[id] ? 'approved in this browser' : 'awaiting your review')
      ),
      el('div', { style: 'margin-top:8px' }, approve)
    );
  }

  const chain = $('#chain');
  let lastLog = 0;
  function renderChain() {
    const h = lab.host;
    if (h.log.length === lastLog && !h.ucsm.rejected.length) return;
    lastLog = h.log.length;
    const items = [];
    for (const e of h.log.slice(-14)) {
      const where = e.kind === 'melee' || e.kind === 'projectile-impact' ? `${e.resolution ?? 'hit'}${e.damage !== undefined && e.damage !== null ? ` · UCSM committed ${(+e.damage).toFixed(1)} dmg` : ''}` : e.kind;
      items.push(el('li', { class: e.damage !== undefined && e.damage !== null ? 'ucsm' : '' }, `t${e.tick} ${where}`));
      if (e.presets.length) items.push(el('li', { class: 'cue' }, `   → ${e.presets.map((p) => p.split('/')[1]).join(', ')}`));
    }
    for (const r of h.ucsm.rejected.slice(-3)) items.push(el('li', { class: 'refused' }, `UCSM refused ${r.eventId.slice(0, 32)}: ${r.reason}`));
    chain.replaceChildren(...items);
    chain.scrollTop = chain.scrollHeight;
  }

  /* ---------- transport ---------- */
  function select(id, { play = false } = {}) {
    if (!RECIPE_SPECS[id]) return false;
    current = id;
    for (const [k, b] of buttons) b.classList.toggle('active', k === id);
    const b = buttons.get(id);
    b?.closest('details')?.setAttribute('open', '');
    b?.scrollIntoView({ block: 'nearest' });
    renderCard(id);
    lastLog = -1;
    if (play) { lab.play(id); played.add(id); b?.classList.add('played'); }
    if (!document.body.classList.contains('mode-arena')) history.replaceState(null, '', `?fx=${encodeURIComponent(id)}${document.body.classList.contains('hud-off') ? '&hud=0' : ''}`);
    return true;
  }
  const replay = () => select(current, { play: true });
  const step = (d) => select(ids[(ids.indexOf(current) + d + ids.length) % ids.length], { play: true });
  $('#replay').onclick = replay;
  $('#prev').onclick = () => step(-1);
  $('#next').onclick = () => step(1);
  $('#gauntlet').onclick = () => (gauntlet ? stopGauntlet() : startGauntlet());
  function startGauntlet(from = 0) { gauntlet = { i: from, wait: 0 }; $('#gauntlet').textContent = 'Stop gauntlet'; select(ids[from], { play: true }); }
  function stopGauntlet() { gauntlet = null; $('#gauntlet').innerHTML = 'Gauntlet <kbd>G</kbd>'; }

  /* ---------- spar ---------- */
  for (const b of document.querySelectorAll('[data-spar]')) b.onclick = () => spar(b.dataset.spar);
  function spar(action) {
    if (lab.scenario || !lab.host.fighters.has(lab.A)) lab.spar();
    stopGauntlet();
    if (action === 'guard') { const f = lab.host.fighters.get(lab.B); f.guard ? lab.host.dropGuard(lab.B) : lab.host.guard(lab.B, 'sword'); return; }
    lab.host.attack(lab.A, action, { element: lab.element });
  }

  /* ---------- settings ---------- */
  const bind = (sel, out, fn, fmt = (v) => `${Math.round(v * 100)}%`) => { const i = $(sel); const o = $(out); const go = () => { o.textContent = fmt(+i.value); fn(+i.value); }; i.addEventListener('input', go); go(); };
  bind('#shake', '#shakeOut', (v) => { fx.settings.shake = v; cam.settings.shake = v; });
  bind('#flash', '#flashOut', (v) => { fx.settings.flash = v; });
  bind('#vol', '#volOut', (v) => audio.setVolume(v));
  $('#hitstop').onchange = (e) => { fx.settings.hitStop = e.target.checked; lab.host.hitStop = e.target.checked; };
  const reduced = $('#reduced');
  reduced.checked = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const applyReduced = () => { fx.settings.reducedMotion = cam.settings.reducedMotion = reduced.checked; };
  reduced.onchange = applyReduced; applyReduced();
  $('#quality').value = R.quality;
  $('#quality').onchange = (e) => { R.setQuality(e.target.value); fx.particles.scale = e.target.value === 'fast' ? 0.55 : e.target.value === 'ultra' ? 1.25 : 1; };
  const soundBtn = $('#sound');
  soundBtn.onclick = () => { audio.unlock(); audio.enabled = !audio.enabled || !soundBtn.dataset.on; soundBtn.dataset.on = audio.enabled ? '1' : ''; soundBtn.textContent = audio.enabled ? 'Sound on' : 'Sound off'; if (audio.enabled) replay(); };
  audio.enabled = false;

  /* ---------- panels ---------- */
  for (const b of document.querySelectorAll('[data-toggle]')) b.onclick = () => {
    const id = b.dataset.toggle, p = document.getElementById(id);
    const small = innerWidth <= 900;
    if (small) { document.body.classList.toggle('show-inspector', id === 'inspector' && !document.body.classList.contains('show-inspector')); p.classList.toggle('collapsed'); return; }
    p.classList.toggle('collapsed');
    document.body.classList.toggle(id === 'library' ? 'left-collapsed' : 'right-collapsed', p.classList.contains('collapsed'));
  };
  if (innerWidth <= 900) { $('#library').classList.add('collapsed'); $('#inspector').classList.add('collapsed'); }

  /* ---------- matrix ---------- */
  function openMatrix() {
    const t = $('#matrixTable');
    const head = el('tr', {}, ...['Recipe', 'Family', 'Authored', 'Integrated', 'Tested', 'Visually approved', 'Played here'].map((h) => el('th', {}, h)));
    const rows = recipes.map((r) => { const p = prog[r.id]; const c = (v) => el('td', { class: v ? 'y' : 'n' }, v ? 'yes' : 'no'); return el('tr', {}, el('td', {}, title(r.name)), el('td', {}, title(r.family)), c(p?.authored), c(p?.integrated), c(p?.tested), c(!!approvals[r.id]), c(played.has(r.id))); });
    t.replaceChildren(el('thead', {}, head), el('tbody', {}, ...rows));
    const n = (k) => progress.rows.filter((x) => x[k]).length;
    $('#matrixNote').textContent = `Engine chain verified in node: authored ${n('authored')}/72 · integrated ${n('integrated')}/72 · tested ${n('tested')}/72. Visual approval is yours to give: ${Object.values(approvals).filter(Boolean).length}/72 approved in this browser. Nothing here is marked complete on code alone.`;
    $('#matrixOverlay').hidden = false;
  }
  $('#matrix').onclick = openMatrix;
  $('#matrixClose').onclick = () => { $('#matrixOverlay').hidden = true; };
  $('#exportApprovals').onclick = () => navigator.clipboard?.writeText(JSON.stringify(approvals, null, 2));

  /* ---------- keys ---------- */
  addEventListener('keydown', (e) => {
    if (e.target.matches('input, select, textarea') || document.body.classList.contains('mode-arena')) return;
    const k = e.key.toLowerCase();
    if (k === 'r') replay();
    else if (k === '[') step(-1);
    else if (k === ']') step(1);
    else if (k === 'g') $('#gauntlet').click();
    else if (k === 'm') ($('#matrixOverlay').hidden ? openMatrix() : ($('#matrixOverlay').hidden = true));
    else if (k === 'escape') $('#matrixOverlay').hidden = true;
    else if ('123456'.includes(k) && k) spar(['slash', 'heavy', 'stab', 'thrust', 'lash', 'palm'][+k - 1]);
    else if (k === ' ') { e.preventDefault(); spar('guard'); }
  });

  /* ---------- per frame ---------- */
  let statT = 0;
  function tick(dt, fps) {
    statT += dt;
    if (gauntlet && !lab.running) {
      gauntlet.wait += dt;
      if (gauntlet.wait > 1.1) { gauntlet.i++; gauntlet.wait = 0; if (gauntlet.i >= ids.length) stopGauntlet(); else select(ids[gauntlet.i], { play: true }); }
    }
    if (statT > 0.25) {
      statT = 0;
      renderChain();
      const r = fx.resources();
      $('#stats').textContent = `${fps.toFixed(0)} fps · tick ${lab.host.tick} · particles ${r.particles} · debris ${r.debris} · decals ${r.decals} · fx ${r.instances} · cues ${lab.host.stats.cues} · UCSM events ${lab.host.ucsm.stats.events}`;
      const inst = fx.instances.find((i) => i.cue.presetId === current);
      for (const sp of document.querySelectorAll('#phasebar span')) sp.classList.toggle('now', !!inst && inst.phase === sp.dataset.phase);
    }
  }

  const bridge = {
    list: () => [...ids],
    play: (id) => select(id, { play: true }),
    replay, next: () => step(1), prev: () => step(-1),
    gauntlet: () => startGauntlet(0), stopGauntlet,
    spar, clear: () => fx.clear(),
    setElement: (e) => { elSel.value = e; lab.element = e; },
    settings: fx.settings,
    get current() { return current; },
    get running() { return lab.running; },
    stats: () => ({ ...lab.host.stats, ucsm: { ...lab.host.ucsm.stats }, fx: { ...fx.stats } }),
    resources: () => fx.resources(),
    cues: () => lab.cueLog.map((c) => c.presetId)
  };
  return { select, tick, bridge };
}
