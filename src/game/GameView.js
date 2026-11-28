import * as THREE from 'three';
import * as SkeletonUtils from 'three/addons/utils/SkeletonUtils.js';
import { ArenaGame } from '../core/game/ArenaGame.js';
import { TICK_RATE } from '../core/rig.js';
import { PLATFORMS } from '../core/game/terrain.js';
import { ARCHETYPES } from '../core/game/data.js';
import { Fighter } from '../render/Fighter.js';
import { RegionOverlay } from '../render/RegionOverlay.js';
import { P } from '../fx/Particles.js';
import { flareAt, ringAt } from '../fx/effects/common.js';

/**
 * The arena on screen. Owns an ArenaGame, steps it at 30 Hz from the input
 * frames, plays the host's routed cues through the FX director (the same 72
 * recipes as the lab) and turns the controller's notifications into the
 * arena-only presentation: tracers, muzzle flashes, telegraph glints, the
 * blade-mode cutting plane, severed halves, pickups, platforms and the
 * timing of slowed time. It implements the view API the FX director reads
 * (`host`, `fighterView`, `renderTick`, `slowMo`, `timeScale`).
 */
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const PICK_COLOR = { health: [0.5, 3.2, 0.9], energy: [0.7, 1.4, 4.2], shield: [2.4, 2.9, 3.6], ammo: [3.6, 2.0, 0.45] };
const GUN_SOUND = { breaker: 'gun-breaker', lancet: 'gun-lancet', arc: 'gun-arc', havoc: 'gun-havoc' };
const GUN_FLASH = { breaker: [4, 2.6, 1.2], lancet: [2.4, 3.4, 4.6], arc: [2.4, 3, 5], havoc: [4.4, 2.4, 0.8] };

export class GameView {
  constructor({ scene, fx, cam, arena, audio, input, hud, renderer }) {
    Object.assign(this, { scene, fx, cam, arena, audio, input, hud, renderer });
    this.fighters = new Map();
    this.timeScale = 1;
    this._slow = null;
    this.regions = new RegionOverlay(scene, fx);
    this.group = new THREE.Group();
    this.group.visible = false;
    scene.add(this.group);
    this._buildPlatforms();
    this.pickMeshes = new Map();
    this.aims = new Map();
    this.halves = [];
    this.prev = new Map();
    this.cueLog = [];
    this.active = false;
    renderer.localClippingEnabled = true;
  }

  /* ---------------- FX-director view API ---------------- */
  get host() { return this.game.host; }
  fighterView(id) { return this.fighters.get(id); }
  renderTick() { return this.game.host.tick - 1 + this.game.host.alpha; }
  slowMo(scale, seconds) { this._slow = { scale, t: 0, seconds }; }

  /* ---------------- lifecycle ---------------- */

  start({ wave = 0 } = {}) {
    this.stop(true);
    this.fx.clear();
    this.regions.clear();
    this.game = new ArenaGame({ hitStop: this.fx.settings.hitStop, startWave: wave });
    this.fx.view = this;
    this.group.visible = true;
    this.active = true;
    this.timeScale = 1; this._slow = null;
    this._sync();
    const pv = this.fighters.get('player');
    this.cam.setFollow(() => this._camTarget());
    if (this.cam.follow) this.cam.follow.yaw = Math.PI; // behind the player, looking at the arena centre
    void pv;
    this.input.enabled = true;
    this.hud.bind(this);
    this.arena.syncSurface(this.game.host.surface);
  }

  stop(keepCam = false) {
    for (const v of this.fighters.values()) v.dispose();
    this.fighters.clear();
    for (const m of this.pickMeshes.values()) this.group.remove(m);
    this.pickMeshes.clear();
    for (const h of this.halves) this._disposeHalf(h);
    this.halves = [];
    if (this.cutGuide) { this.cutGuide.visible = false; }
    this.regions.clear();
    this.active = false;
    this.group.visible = false;
    if (!keepCam) { this.cam.setFollow(null); this.input.enabled = false; this.input.release(); }
    this.fx.desat(0); this.fx.letterbox(0);
  }

  _buildPlatforms() {
    const stone = new THREE.MeshStandardMaterial({ color: 0x77716a, roughness: 0.82, metalness: 0.02 });
    const trim = new THREE.MeshStandardMaterial({ color: 0x3c3935, roughness: 0.6, metalness: 0.3 });
    const glow = new THREE.MeshBasicMaterial({ color: new THREE.Color(1.8, 1.25, 0.6) });
    for (const p of PLATFORMS) {
      const g = new THREE.Group();
      const box = new THREE.Mesh(new THREE.BoxGeometry(p.w, p.h, p.d), stone);
      box.position.y = p.h / 2; box.castShadow = box.receiveShadow = true; g.add(box);
      const lip = new THREE.Mesh(new THREE.BoxGeometry(p.w + 0.08, 0.07, p.d + 0.08), trim);
      lip.position.y = p.h - 0.03; lip.castShadow = true; g.add(lip);
      for (const s of [-1, 1]) { const rune = new THREE.Mesh(new THREE.BoxGeometry(p.w * 0.6, 0.025, 0.02), glow); rune.position.set(0, p.h * 0.55, s * (p.d / 2 + 0.006)); g.add(rune); }
      g.position.set(p.x, 0, p.z); g.rotation.y = p.yaw;
      this.group.add(g);
    }
  }

  _camTarget() {
    const g = this.game, f = g.player, P = g.p;
    const pos = this._interp(f);
    const fin = P.finisher;
    return { pos, aim: (P.aiming && P.mode === 'gun') || P.blade, dist: P.blade ? 2.6 : fin ? 3.4 : P.sprinting ? 4.9 : 4.4, fov: P.sprinting ? 6 : P.slide ? 9 : g.p.flowUntil >= g.tick ? -4 : 0, roll: P.slide ? 0.035 : 0 };
  }

  _interp(f) {
    const prev = this.prev.get(f.id) ?? f.root;
    const a = Math.min(1, this.game.host.alpha);
    const d = Math.hypot(prev[0] - f.root[0], prev[1] - f.root[1], prev[2] - f.root[2]);
    if (d > 2) return [...f.root];
    return [prev[0] + (f.root[0] - prev[0]) * a, prev[1] + (f.root[1] - prev[1]) * a, prev[2] + (f.root[2] - prev[2]) * a];
  }

  _sync() {
    const H = this.game.host;
    for (const [id, v] of this.fighters) if (!H.fighters.has(id)) { v.dispose(); this.fighters.delete(id); }
    for (const f of H.fighters.values()) {
      if (this.fighters.has(f.id)) continue;
      const v = new Fighter(this.scene, f.id, f.teamId);
      if (f.id === 'player') v.setTint([0.82, 0.86, 0.96], [0.4, 1.6, 2.4]);
      else if (f.arch) v.setTint(ARCHETYPES[f.arch].tint, f.arch === 'ravager' ? [3, 0.25, 0.1] : [2.2, 0.5, 0.15]);
      this.fighters.set(f.id, v);
    }
  }

  /* ---------------- time ---------------- */

  _scale(realDt) {
    const g = this.game;
    if (this._slow) {
      this._slow.t += realDt;
      const s = this._slow;
      const k = s.t < s.seconds ? s.scale : Math.min(1, s.scale + (s.t - s.seconds) * 3);
      if (k >= 1) this._slow = null;
      this._slowK = k;
    } else this._slowK = 1;
    let k = this._slowK;
    if (g.tactical.planning) return 0;
    if (g.p.blade) k = Math.min(k, 0.14);
    if (g.tactical.executing) k = Math.min(k, 0.55);
    if (g.p.finisher) k = Math.min(k, 0.6);
    if (g.p.flowUntil >= g.tick) k = Math.min(k, 0.38);
    if (this.fx.settings.reducedMotion) k = Math.max(k, g.p.blade ? 0.14 : 0.6);
    if (this.paused) return 0;
    return k;
  }

  update(realDt) {
    if (!this.active) return;
    const g = this.game, H = g.host;
    this.timeScale = this._scale(realDt);
    H.listener = this.cam.camera.position.toArray();
    const dt = Math.min(0.1, realDt) * this.timeScale;
    H._acc += dt;
    const step = 1 / TICK_RATE;
    let guard = 0;
    while (H._acc >= step && guard++ < 6) {
      H._acc -= step;
      for (const f of H.fighters.values()) this.prev.set(f.id, [...f.root]);
      g.step(this.input.frame());
      this._sync();
      for (const cue of H.presentation.drain()) { this.fx.play(cue); this.cueLog.push(cue.presetId); if (this.cueLog.length > 80) this.cueLog.shift(); }
      for (const ev of g.drainEvents()) this._event(ev);
    }
    if (guard >= 6) H._acc = 0;
    if (g.tactical.planning) { for (const ev of g.drainEvents()) this._event(ev); }
    this._pose(realDt);
    this._pickups(realDt);
    this._live(realDt);
    this.regions.update(H, realDt);
    if ((this._frame = (this._frame ?? 0) + 1) % 5 === 0) this.arena.syncSurface(H.surface);
    this.hud.update(realDt);
  }

  _pose(realDt) {
    const g = this.game, H = g.host, tick = this.renderTick(), P = g.p;
    const dt = Math.min(0.05, realDt) * this.timeScale;
    for (const f of H.fighters.values()) {
      const v = this.fighters.get(f.id);
      if (!v) continue;
      const alive = H.ucsm.entities.get(f.id)?.alive !== false;
      if (g.severed.has(f.id)) { v.group.visible = false; if (v.weapon) v.weapon.visible = false; if (v.shield) v.shield.visible = false; continue; }
      if (f.id === 'player') f.posture = P.slide ? { kind: 'slide', dir: [P.vel[0], 0, P.vel[2]] } : P.dodge ? { kind: 'dodge', dir: P.dodge.dir } : !P.grounded ? { kind: 'air', dir: [Math.sin(f.yaw), 0, Math.cos(f.yaw)] } : null;
      const real = f.root;
      f.root = this._interp(f);
      v.update(f, tick, dt, { alive });
      f.root = real;
      const st = g.foes.get(f.id);
      if (st?.deadAt != null) { const k = Math.max(0, (H.tick - st.deadAt) / TICK_RATE - 2.2); v.group.position.y -= k * 0.5; if (v.weapon) v.weapon.visible = k < 0.4; }
      if (f.id === 'player' && v.weapon?.userData.hamon) v.weapon.userData.hamon.color.setRGB(...(P.severUntil >= g.tick ? [3.2, 0.9, 4.6] : P.blade ? [2.4, 3.6, 5] : [0.96, 1.36, 1.6]));
    }
  }

  /* ---------------- per-frame live visuals ---------------- */

  _live(realDt) {
    const g = this.game, H = g.host, P = g.p, fx = this.fx;
    // marksman aim lasers
    for (const [id, a] of this.aims) {
      a.t += realDt * this.timeScale;
      const v = this.fighters.get(id), f = H.fighters.get(id);
      const pl = this.fighters.get('player');
      if (!v || !f || !pl || a.t > a.dur || H.ucsm.entities.get(id)?.alive === false || f.reaction) { this.group.remove(a.mesh); a.mesh.geometry.dispose(); a.mesh.material.dispose(); this.aims.delete(id); continue; }
      const from = v.weapon ? v.weapon.localToWorld(V(0, 0.6, 0)) : V(...f.root).add(V(0, 1.4, 0));
      const to = pl.bones.spine2.getWorldPosition(V());
      placeBeam(a.mesh, from, to, 0.006 + 0.01 * (a.t / a.dur));
      a.mesh.material.opacity = 0.25 + 0.6 * (a.t / a.dur);
    }
    // blade mode: a cutting guide in front of the player
    if (P.blade) {
      if (!this.cutGuide) {
        const m = new THREE.Mesh(new THREE.PlaneGeometry(3.4, 0.012), new THREE.MeshBasicMaterial({ color: new THREE.Color(1.4, 2.4, 3.6), transparent: true, opacity: 0.7, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }));
        this.cutGuide = m; this.group.add(m);
      }
      const f = g.player;
      const fw = V(Math.sin(f.yaw), 0, Math.cos(f.yaw));
      this.cutGuide.visible = true;
      this.cutGuide.position.copy(V(...this._interp(f)).add(V(0, 1.15, 0)).addScaledVector(fw, 1.3));
      this.cutGuide.rotation.set(0, f.yaw + Math.PI, 0);
      this.cutGuide.rotateZ(-P.cutAngle);
      this.cutGuide.material.opacity = 0.45 + 0.25 * Math.sin(performance.now() * 0.012);
      fx.desat(0.55);
    } else if (this.cutGuide?.visible) { this.cutGuide.visible = false; if (!g.tactical.planning) fx.desat(0); }
    // severed halves drift apart in slowed time
    const dt = realDt * Math.max(0.25, this.timeScale);
    this.halves = this.halves.filter((h) => {
      h.t += dt;
      for (const s of h.parts) {
        s.vel.y -= 9 * dt;
        s.obj.position.addScaledVector(s.vel, dt);
        if (s.obj.position.y < s.floor) { s.obj.position.y = s.floor; s.vel.multiplyScalar(0.4); s.vel.y = Math.abs(s.vel.y) * 0.2; s.spin *= 0.5; }
        s.obj.rotateOnWorldAxis(s.axis, s.spin * dt);
        s.obj.updateMatrixWorld(true);
        const M = s.obj.matrixWorld.clone().multiply(s.inv0);
        s.plane.copy(s.plane0).applyMatrix4(M);
      }
      if (h.core) { h.core.material.opacity = g.p.core?.targetId === h.id ? 0.9 + 0.1 * Math.sin(h.t * 20) : Math.max(0, h.core.material.opacity - dt * 3); h.core.scale.setScalar(0.12 + 0.03 * Math.sin(h.t * 14)); }
      if (h.t > 3.2) { this._disposeHalf(h); return false; }
      return true;
    });
    // tactical: grey the world while you plan
    if (g.tactical.planning) fx.desat(0.8);
  }

  _pickups(realDt) {
    const live = new Set();
    for (const k of this.game.pickups) {
      live.add(k.id);
      let m = this.pickMeshes.get(k.id);
      if (!m) {
        m = new THREE.Mesh(new THREE.OctahedronGeometry(k.kind === 'ammo' ? 0.08 : 0.1, 0), new THREE.MeshBasicMaterial({ color: new THREE.Color(...PICK_COLOR[k.kind]) }));
        this.group.add(m); this.pickMeshes.set(k.id, m);
      }
      m.position.set(...k.pos);
      m.rotation.y += realDt * 4; m.rotation.x += realDt * 2.5;
      if ((this._frame ?? 0) % 3 === 0) this.fx.emit({ type: P.GLOW, pos: k.pos, dir: [0, 1, 0], spread: 1, speed: [0, 0.2], life: [0.2, 0.35], size: [0.05, 0.08], sizeEnd: 0.2, color: PICK_COLOR[k.kind], alpha: 0.6, count: 1 });
    }
    for (const [id, m] of this.pickMeshes) if (!live.has(id)) { this.group.remove(m); m.geometry.dispose(); m.material.dispose(); this.pickMeshes.delete(id); }
  }

  /* ---------------- controller notifications ---------------- */

  _event(ev) {
    const g = this.game, fx = this.fx, H = g.host;
    const sound = (n, pos, o = {}) => fx.sound(n, { pos: pos ?? g.player.root, ...o });
    this.hud.event(ev);
    switch (ev.kind) {
      case 'shot': {
        const col = GUN_FLASH[ev.gun] ?? [3, 3, 3];
        flareAt(fx, ev.muzzle, { color: col, size: ev.gun === 'havoc' ? 0.9 : 0.55, dur: 0.05, spikes: 6 });
        fx.light(ev.muzzle, col, ev.gun === 'breaker' ? 9 : 5, 0.07, 5);
        for (const e of ev.ends) this._tracer(ev.muzzle, e, ev.gun === 'arc' ? [1.6, 2.2, 5] : col, ev.gun === 'breaker' ? 0.05 : 0.08, ev.gun === 'arc' ? 0.016 : 0.008, ev.gun === 'arc');
        fx.emit({ type: P.SPARK, pos: ev.muzzle, dir: norm(sub(ev.ends[0], ev.muzzle)), spread: 0.25, speed: [4, 9], life: [0.05, 0.12], size: 0.012, stretch: 6, color: col, count: ev.gun === 'breaker' ? 10 : 3 });
        sound(GUN_SOUND[ev.gun] ?? 'gun-lancet', ev.muzzle);
        if (ev.gun === 'breaker' || ev.gun === 'havoc') { fx.kick(norm(sub(ev.muzzle, ev.ends[0])), 0.012); fx.punch(-1.4); }
        break;
      }
      case 'chain': for (const to of ev.to) this._tracer(ev.from, to, [1.8, 2.4, 5], 0.12, 0.02, true); break;
      case 'damage': {
        const v = this.fighters.get(ev.targetId);
        v?.hitFlash(ev.killed ? 1.4 : ev.amount > 0 ? 0.7 : 0.3);
        if (ev.targetId === 'player' && ev.amount > 0) { fx.danger(1); setTimeout(() => fx.danger(0), 120); fx.kick([0, 0, 0.6], 0.01); }
        break;
      }
      case 'tell': {
        const col = ev.unblockable ? [5, 0.45, 0.2] : [4, 3.2, 0.9];
        flareAt(fx, ev.position, { color: col, size: ev.unblockable ? 1.3 : 0.8, dur: 0.3, spikes: 4, sharp: 40, stretch: 4 });
        if (ev.unblockable) sound('telegraph', ev.position, { dur: ev.windup / TICK_RATE });
        else sound('chime', ev.position);
        break;
      }
      case 'aim': {
        const m = new THREE.Mesh(new THREE.CylinderGeometry(1, 1, 1, 6, 1, true), new THREE.MeshBasicMaterial({ color: new THREE.Color(5, 0.3, 0.15), transparent: true, opacity: 0.3, blending: THREE.AdditiveBlending, depthWrite: false }));
        this.group.add(m);
        this.aims.set(ev.id, { mesh: m, t: 0, dur: ev.ticks / TICK_RATE });
        break;
      }
      case 'dodge': sound('whoosh', ev.position, { energy: 0.8 }); fx.emit({ blend: 'alpha', type: P.DUST, pos: [ev.position[0], ev.position[1] + 0.05, ev.position[2]], dir: [0, 1, 0], spread: 0.9, speed: [0.4, 1.4], life: [0.3, 0.6], size: [0.1, 0.2], sizeEnd: 2.4, color: [0.6, 0.56, 0.5], alpha: 0.3, count: 8, drag: 2 }); break;
      case 'flow': {
        fx.slowMo(0.35, 0.9); fx.chroma(0.6); fx.flash([0.5, 0.8, 1.4], 0.25, 6);
        ringAt(fx, [ev.position[0], g.player.root[1] + 0.05, ev.position[2]], { color: [1.4, 2.4, 4], radius: 3, dur: 0.5, width: 0.05 });
        sound('slowmo');
        break;
      }
      case 'bullet-jump': sound('launch', ev.position); fx.wave([ev.position[0], ev.position[1] + 0.8, ev.position[2]], 0.01, { life: 0.35 }); ringAt(fx, [ev.position[0], ev.position[1] + 0.05, ev.position[2]], { color: [1.2, 1.8, 2.6], radius: 1.4, dur: 0.3, width: 0.06 }); break;
      case 'double-jump': ringAt(fx, [ev.position[0], ev.position[1] + 0.1, ev.position[2]], { color: [1.2, 1.8, 2.6], radius: 0.9, dur: 0.25, width: 0.06 }); sound('whoosh', ev.position, { energy: 0.5 }); break;
      case 'slide': sound('step', ev.position, { energy: 1.6 }); break;
      case 'plunge': {
        fx.shake([0, -1, 0], 0.09); fx.wave([ev.position[0], ev.position[1] + 0.2, ev.position[2]], 0.025, { life: 0.6 });
        ringAt(fx, [ev.position[0], ev.position[1] + 0.05, ev.position[2]], { color: [3, 2, 1.2], radius: 3, dur: 0.45, width: 0.12 });
        sound('impact-far', ev.position);
        break;
      }
      case 'ki-pulse': {
        const p = g.player.root;
        ringAt(fx, [p[0], p[1] + 0.04, p[2]], { color: ev.perfect ? [4, 3.4, 1.4] : [1.6, 2.4, 3.4], radius: ev.perfect ? 1.8 : 1.2, dur: 0.35, width: 0.07 });
        fx.emit({ type: P.MOTE, pos: [p[0], p[1] + 1, p[2]], dir: [0, 1, 0], spread: 1, speed: [0.5, 1.6], life: [0.3, 0.6], size: [0.03, 0.06], color: ev.perfect ? [4, 3.4, 1.4] : [1.6, 2.4, 3.4], count: ev.perfect ? 26 : 12 });
        sound(ev.perfect ? 'parry-perfect' : 'chime', p);
        break;
      }
      case 'stance': sound('whoosh', g.player.root, { energy: 0.4 }); break;
      case 'cut': {
        const m = new THREE.Mesh(new THREE.PlaneGeometry(4, 0.05), new THREE.MeshBasicMaterial({ color: new THREE.Color(3, 4, 5.2), transparent: true, opacity: 1, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }));
        const fw = V(Math.sin(ev.yaw), 0, Math.cos(ev.yaw));
        m.position.copy(V(...ev.origin)).addScaledVector(fw, 1.4);
        m.rotation.set(0, ev.yaw + Math.PI, 0); m.rotateZ(-ev.angle);
        fx.timed(m, 0.22, (mm, u) => { mm.material.opacity = 1 - u; mm.scale.set(1 + u * 0.3, 1 + u * 6, 1); });
        sound('whoosh', ev.origin, { energy: 1.4 });
        break;
      }
      case 'sever': this._sever(ev); break;
      case 'zandatsu': {
        const p = g.player.root;
        fx.flash([0.6, 1.4, 2.4], 0.6, 5); fx.chroma(1);
        fx.emit({ type: P.MOTE, pos: ev.position, dir: norm(sub([p[0], p[1] + 1.2, p[2]], ev.position)), spread: 0.4, speed: [4, 9], life: [0.2, 0.4], size: [0.04, 0.08], color: [1.4, 3, 4.4], count: 40 });
        ringAt(fx, [p[0], p[1] + 0.05, p[2]], { color: [1.4, 3, 4.4], radius: 2.6, dur: 0.6, width: 0.08 });
        sound('overload', p);
        break;
      }
      case 'blade-on': sound('slowmo'); fx.chroma(0.4); break;
      case 'finisher-start': this.cam.focus([ev.position[0], ev.position[1] + 1.2, ev.position[2]], { hold: 1.0 }); fx.letterbox(1); sound('finisher', ev.position); break;
      case 'finisher-end': fx.letterbox(0); break;
      case 'finisher': fx.flash([1.6, 0.6, 0.3], 0.4, 6); fx.shake([0, -1, 0], 0.08); break;
      case 'broken': flareAt(fx, ev.position, { color: [5, 3.8, 1.2], size: 1.4, dur: 0.35, spikes: 6 }); sound('guard-crush', ev.position); break;
      case 'exhausted': fx.flash([1, 0.3, 0.2], 0.3, 4); sound('heavy-recoil', ev.position); break;
      case 'reflect': flareAt(fx, ev.position, { color: [4, 4, 4.4], size: 1, dur: 0.12 }); break;
      case 'ability': {
        const st = fx.style(ev.element ?? 'force');
        if (ev.ability === 'rend') { fx.shake([0, -1, 0], 0.1); fx.wave([ev.position[0], ev.position[1] + 0.3, ev.position[2]], 0.03, { life: 0.7 }); ringAt(fx, [ev.position[0], ev.position[1] + 0.05, ev.position[2]], { color: st.core, radius: 4.2, dur: 0.55, width: 0.14 }); sound('impact-far', ev.position); fx.shards({ kind: 'stone', pos: [ev.position[0], ev.position[1] + 0.05, ev.position[2]], count: 16, dir: [0, 1, 0], spread: 0.9, speed: [3, 7] }); }
        else if (ev.ability === 'tempest') { fx.flash([0.6, 0.8, 1.6], 0.35, 8); this._bolt([ev.position[0], 9, ev.position[2]], ev.position); sound('zap', ev.position); }
        else if (ev.ability === 'deluge') { fx.emit({ type: P.DROP, pos: [ev.position[0], ev.position[1] + 3.2, ev.position[2]], dir: [0, -1, 0], spread: 0.8, speed: [2, 5], life: [0.4, 0.7], size: [0.02, 0.04], color: st.core, count: 60 }); sound('hiss', ev.position); }
        else if (ev.ability === 'sever') { fx.flash([1.2, 0.4, 1.8], 0.5, 4); fx.chroma(0.8); sound('overload', ev.position); }
        else if (ev.ability === 'channel') { ringAt(fx, [ev.position[0], ev.position[1] + 0.05, ev.position[2]], { color: st.core, radius: 2.6, dur: 0.5, width: 0.1 }); }
        break;
      }
      case 'blink': {
        const a = V(...ev.from).add(V(0, 1.1, 0)), b = V(...ev.to).add(V(0, 1.1, 0));
        for (let i = 0; i <= 10; i++) { const p = a.clone().lerp(b, i / 10); fx.emit({ type: P.MOTE, pos: p.toArray(), dir: [0, 1, 0], spread: 1, speed: [0.2, 0.8], life: [0.2, 0.5], size: [0.03, 0.06], color: [1.6, 0.8, 2.8], count: 3 }); }
        sound('glitch', ev.to);
        break;
      }
      case 'tactical-on': this.input.release(); this.input.tacticalMode = true; sound('slowmo'); break;
      case 'tactical-off': case 'tactical-done': this.input.tacticalMode = false; fx.desat(0); break;
      case 'tactical-exec': this.input.tacticalMode = false; fx.desat(0); this.hud.lock(); break;
      case 'pickup': sound('chime', ev.position, { element: ev.item === 'health' ? null : 'void' }); break;
      case 'reload': sound('reload', g.player.root); break;
      case 'empty': sound('empty', g.player.root); break;
      case 'kill': if (ev.tag === 'reaction') fx.flash([1.4, 1.1, 0.4], 0.2, 6); break;
      case 'wave': sound('telegraph', g.player.root, { dur: 0.9 }); break;
      case 'despawn': this.aims.delete(ev.id); break;
      case 'player-dead': fx.slowMo(0.25, 1.6); fx.desat(0.7); this.input.release(); break;
      default: break;
    }
    void H;
  }

  _tracer(from, to, color, dur, width, jag = false) {
    const pts = [V(...from)];
    const end = V(...to);
    if (jag) {
      const n = 6;
      for (let i = 1; i < n; i++) { const p = V(...from).lerp(end, i / n); p.add(V((Math.random() - 0.5) * 0.25, (Math.random() - 0.5) * 0.25, (Math.random() - 0.5) * 0.25)); pts.push(p); }
    }
    pts.push(end);
    for (let i = 0; i < pts.length - 1; i++) {
      const m = new THREE.Mesh(new THREE.CylinderGeometry(1, 1, 1, 5, 1, true), new THREE.MeshBasicMaterial({ color: new THREE.Color(...color), transparent: true, opacity: 1, blending: THREE.AdditiveBlending, depthWrite: false }));
      placeBeam(m, pts[i], pts[i + 1], width);
      this.fx.timed(m, dur, (mm, u) => { mm.material.opacity = 1 - u; });
    }
  }

  _bolt(from, to) { this._tracer(from, to, [2.6, 3.2, 6], 0.18, 0.04, true); this._tracer(from, to, [2, 2.6, 5], 0.12, 0.02, true); }

  /** A severed foe: two clipped copies of the body in its last pose drift apart along the cut. */
  _sever(ev) {
    const v = this.fighters.get(ev.targetId);
    const f = this.game.host.fighters.get(ev.targetId);
    if (!v || !f || !ev.plane) return;
    v.group.updateMatrixWorld(true);
    const n = V(...ev.plane.normal).normalize();
    const pt = v.bones.spine2.getWorldPosition(V());
    const plane0 = new THREE.Plane().setFromNormalAndCoplanarPoint(n, pt);
    const parts = [];
    for (const side of [1, -1]) {
      const obj = SkeletonUtils.clone(v.model);
      const plane = side > 0 ? plane0.clone() : plane0.clone().negate();
      const plane0s = plane.clone();
      obj.traverse((o) => { if (o.isMesh) { o.material = o.material.clone(); o.material.clippingPlanes = [plane]; o.material.clipShadows = true; o.material.side = THREE.DoubleSide; o.material.emissive?.setRGB(side > 0 ? 0.6 : 0.4, 0.2, 0.1); o.castShadow = true; o.frustumCulled = false; } });
      // place the copy exactly where the original stands
      const holder = new THREE.Group();
      v.model.parent.matrixWorld.decompose(holder.position, holder.quaternion, holder.scale);
      holder.add(obj);
      this.group.add(holder);
      holder.updateMatrixWorld(true);
      const inv0 = holder.matrixWorld.clone().invert();
      const axis = V().crossVectors(n, V(0, 1, 0)); if (axis.lengthSq() < 1e-4) axis.set(1, 0, 0); axis.normalize();
      parts.push({ obj: holder, plane, plane0: plane0s, inv0, vel: n.clone().multiplyScalar(side * 1.6).add(V(0, side > 0 ? 1.8 : 0.4, 0)), axis, spin: side * 1.4, floor: f.root[1] });
    }
    const core = new THREE.Mesh(new THREE.SphereGeometry(1, 16, 12), new THREE.MeshBasicMaterial({ color: new THREE.Color(1.2, 3.2, 5), transparent: true, opacity: 0.95, blending: THREE.AdditiveBlending, depthWrite: false }));
    core.position.copy(pt); core.scale.setScalar(0.12);
    this.group.add(core);
    this.halves.push({ id: ev.targetId, parts, core, t: 0 });
    this.fx.emit({ type: P.SPARK, pos: pt.toArray(), dir: n.toArray(), spread: 1.2, speed: [3, 8], life: [0.2, 0.5], size: 0.015, stretch: 8, color: [4, 3, 2], count: 40 });
    this.fx.emit({ type: P.DROP, pos: pt.toArray(), dir: [0, 1, 0], spread: 1, speed: [1, 3], life: [0.4, 0.8], size: [0.02, 0.04], color: [0.5, 0.02, 0.02], count: 30 });
    this.fx.flash([2, 2.4, 3], 0.4, 7);
    this.fx.sound('shatter', { pos: pt.toArray() });
    for (const w of [v.weapon, v.shield]) if (w) w.visible = false;
  }

  _disposeHalf(h) {
    for (const s of h.parts) { this.group.remove(s.obj); s.obj.traverse((o) => { if (o.isMesh) o.material.dispose(); }); }
    if (h.core) { this.group.remove(h.core); h.core.geometry.dispose(); h.core.material.dispose(); }
  }

  /** Screen-space helpers for the HUD. */
  project(pos) {
    const v = V(...pos).project(this.cam.camera);
    return { x: (v.x * 0.5 + 0.5) * innerWidth, y: (-v.y * 0.5 + 0.5) * innerHeight, visible: v.z < 1 && v.z > -1 };
  }
}

function sub(a, b) { return [a[0] - b[0], a[1] - b[1], a[2] - b[2]]; }
function norm(a) { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; }

function placeBeam(m, a, b, width) {
  const d = b.clone().sub(a), l = d.length();
  m.position.copy(a).addScaledVector(d, 0.5);
  m.scale.set(width, Math.max(0.001, l), width);
  m.quaternion.setFromUnitVectors(V(0, 1, 0), d.normalize());
}
