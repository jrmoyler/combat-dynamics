import * as THREE from 'three';
import { LabHost } from '../core/LabHost.js';
import { SCENARIO_BY_ID, FIGHTER_IDS } from '../core/scenarios.js';
import { TICK_RATE } from '../core/rig.js';
import { Fighter } from './Fighter.js';
import { PropView } from './Props.js';
import { RegionOverlay } from './RegionOverlay.js';

/**
 * Glue between the host and the screen. Owns the host, the fighter and prop
 * views, the time scale, and the scenario runner. Cues flow one way:
 * host → presentation queue → FX director.
 */
export class LabView {
  constructor({ scene, fx, cam, arena }) {
    this.scene = scene; this.fx = fx; this.cam = cam; this.arena = arena;
    this.fighters = new Map();
    this.props = new Map();
    this.timeScale = 1;
    this._slow = null;
    this.A = FIGHTER_IDS.A; this.B = FIGHTER_IDS.B;
    this.element = 'force';
    this.cueLog = [];
    this.onCue = null;
    this.scenario = null;
    this.regions = new RegionOverlay(scene, fx);
    this.newHost();
  }

  newHost() {
    this.host = new LabHost({ hitStop: this.fx.settings.hitStop });
    this.host.onCue((cue) => {
      this.cueLog.push(cue);
      if (this.cueLog.length > 120) this.cueLog.shift();
      this.onCue?.(cue);
    });
  }

  fighterView(id) { return this.fighters.get(id); }
  propView(id) { return this.props.get(id); }
  renderTick() { return this.host.tick - 1 + this.host.alpha; }

  slowMo(scale, seconds) { this._slow = { scale, t: 0, seconds }; }

  /** Load a scenario by recipe id and run it from tick 0. */
  play(id, { frame = true } = {}) {
    const s = SCENARIO_BY_ID[id];
    if (!s) return false;
    this.fx.clear();
    this.regions.clear();
    this.newHost();
    s.setup(this.host);
    for (const f of this.host.fighters.values()) if (f.teamId === 'blue' && this.element !== 'force') f.element = this.element;
    this._sync();
    this.scenario = s;
    this.scenarioEnd = s.ticks;
    this.timeScale = 1; this._slow = null;
    if (frame && !this.cam.userMoved) this.cam.frame(s.frame);
    else if (frame) this.cam.frame(s.frame);
    this.arena.syncSurface(this.host.surface);
    return true;
  }

  /** Free spar: the duel pair, no script; the UI drives commands. */
  spar() {
    this.fx.clear();
    this.newHost();
    this.host.addFighter({ id: this.A, teamId: 'blue', root: [0, 0, -0.78], yaw: 0, element: this.element });
    this.host.addFighter({ id: this.B, teamId: 'red', root: [0, 0, 0.78], yaw: Math.PI, offhand: null });
    this.scenario = null;
    this._sync();
    this.cam.frame('duel');
  }

  _sync() {
    for (const [id, v] of this.fighters) if (!this.host.fighters.has(id)) { v.dispose(); this.fighters.delete(id); }
    for (const f of this.host.fighters.values()) if (!this.fighters.has(f.id)) this.fighters.set(f.id, new Fighter(this.scene, f.id, f.teamId));
    for (const v of this.props.values()) v.dispose();
    this.props.clear();
    for (const p of this.host.props.values()) this.props.set(p.id, new PropView(this.scene, p));
  }

  get running() { return !!this.scenario && this.host.tick < this.scenarioEnd; }

  update(realDt) {
    if (this._slow) {
      this._slow.t += realDt;
      const s = this._slow, k = s.t < s.seconds ? s.scale : Math.min(1, s.scale + (s.t - s.seconds) * 3);
      this.timeScale = k;
      if (k >= 1) { this._slow = null; this.timeScale = 1; }
    }
    const dt = Math.min(0.1, realDt) * this.timeScale;
    // fixed ticks, with the scenario's commands issued on their exact ticks
    this.host._acc += dt;
    const step = 1 / TICK_RATE;
    let guard = 0;
    while (this.host._acc >= step && guard++ < 6) {
      this.host._acc -= step;
      this.scenario?.at[this.host.tick]?.(this.host);
      this.host.advance();
      for (const cue of this.host.presentation.drain()) this.fx.play(cue);
    }
    if (guard >= 6) this.host._acc = 0;
    // pose everyone from the host
    const tick = this.renderTick();
    for (const f of this.host.fighters.values()) {
      const v = this.fighters.get(f.id);
      if (!v) continue;
      const alive = this.host.ucsm.entities.get(f.id)?.alive !== false;
      v.update(f, tick, Math.min(0.05, realDt) * this.timeScale, { alive });
    }
    this.regions.update(this.host, realDt);
    if ((this._frame = (this._frame ?? 0) + 1) % 5 === 0) this.arena.syncSurface(this.host.surface);
  }
}
