import * as THREE from 'three';
import * as SkeletonUtils from 'three/addons/utils/SkeletonUtils.js';
import { poseAt, reactionOffset, REACTIONS } from '../core/rig.js';
import { MOVES } from '../core/moves.js';
import { buildWeapon } from './Weapons.js';

/**
 * A fighter on screen: the shared Ability Matrix caster rig (Soldier.glb),
 * driven by the host's analytic pose.
 *
 * The weapon is placed exactly at the authoritative grip and blade axis; the
 * arm is then solved onto it with two-bone IK, the torso twists with the
 * move, and hit reactions lean, slide, launch and floor the body from the
 * same curves the host used for its hit zones. What you see is what was
 * swept.
 */
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const tmpQ = new THREE.Quaternion(), tmpQ2 = new THREE.Quaternion(), tmpM = new THREE.Matrix4();
const UP = V(0, 1, 0);
/** Where the off hand supports each arena firearm (metres along the barrel). */
const GUN_GRIP = { breaker: 0.34, lancet: 0.36, arc: 0.26, havoc: 0.4 };

function bone(root, name) {
  return root.getObjectByName(`mixamorig${name}`) ?? root.getObjectByName(`mixamorig:${name}`);
}

/** Rotate a bone so its world-space direction `from` turns into `to`, keeping the result local. */
function rotateWorld(b, from, to, weight = 1) {
  if (from.lengthSq() < 1e-8 || to.lengthSq() < 1e-8) return;
  tmpQ.setFromUnitVectors(from.clone().normalize(), to.clone().normalize());
  if (weight < 1) tmpQ.slerp(tmpQ2.identity(), 1 - weight);
  applyWorldDelta(b, tmpQ);
}

function applyWorldDelta(b, q) {
  b.updateMatrixWorld(true);
  const world = new THREE.Quaternion();
  b.getWorldQuaternion(world);
  world.premultiply(q);
  const parentWorld = new THREE.Quaternion();
  b.parent.getWorldQuaternion(parentWorld);
  b.quaternion.copy(parentWorld.invert().multiply(world));
  b.updateMatrixWorld(true);
}

const wp = (o) => o.getWorldPosition(new THREE.Vector3());

function solveTwoBone(upper, lower, end, target, pole) {
  const a = wp(upper), b = wp(lower), c = wp(end);
  const lab = a.distanceTo(b), lbc = b.distanceTo(c);
  const toT = target.clone().sub(a);
  const dist = THREE.MathUtils.clamp(toT.length(), 0.05, (lab + lbc) * 0.999);
  const dir = toT.normalize();
  const poleDir = pole.clone().sub(a);
  poleDir.sub(dir.clone().multiplyScalar(poleDir.dot(dir))).normalize();
  const cosA = THREE.MathUtils.clamp((lab * lab + dist * dist - lbc * lbc) / (2 * lab * dist), -1, 1);
  const elbow = a.clone().addScaledVector(dir, cosA * lab).addScaledVector(poleDir, Math.sqrt(1 - cosA * cosA) * lab);
  rotateWorld(upper, b.clone().sub(a), elbow.clone().sub(a));
  const b2 = wp(lower), c2 = wp(end);
  rotateWorld(lower, c2.clone().sub(b2), a.clone().addScaledVector(dir, dist).sub(b2));
}

export class Fighter {
  static async prepare(gltf) {
    Fighter.source = gltf;
  }

  constructor(scene, id, team) {
    this.id = id;
    this.team = team;
    this.group = new THREE.Group();
    this.body = new THREE.Group(); // pivot for knockdown / launch spin, at the feet
    this.group.add(this.body);
    const src = Fighter.source;
    this.model = SkeletonUtils.clone(src.scene);
    this.body.add(this.model);
    this.materials = [];
    this.model.traverse((o) => {
      if (o.isMesh) {
        o.castShadow = true; o.receiveShadow = true; o.frustumCulled = false;
        o.material = o.material.clone();
        o.material.envMapIntensity = 0.9;
        if (/visor/i.test(o.material.name)) {
          o.material.emissive = new THREE.Color(team === 'blue' ? 0x3fb6ff : 0xff6a2a);
          o.material.emissiveIntensity = 2.2;
        } else {
          // team read: the vanguard plate shifts cool steel-blue for blue, oxblood-copper for red
          o.material.color = team === 'blue' ? new THREE.Color(0.44, 0.58, 0.95) : new THREE.Color(0.86, 0.47, 0.38);
        }
        o.material.userData.baseEmissive = o.material.emissive.clone();
        o.material.userData.baseEmissiveIntensity = o.material.emissiveIntensity;
        this.materials.push(o.material);
      }
    });
    this.bones = {
      hips: bone(this.model, 'Hips'), spine: bone(this.model, 'Spine'), spine1: bone(this.model, 'Spine1'), spine2: bone(this.model, 'Spine2'), head: bone(this.model, 'Head'),
      rArm: bone(this.model, 'RightArm'), rFore: bone(this.model, 'RightForeArm'), rHand: bone(this.model, 'RightHand'), rMid: bone(this.model, 'RightHandMiddle1'),
      lArm: bone(this.model, 'LeftArm'), lFore: bone(this.model, 'LeftForeArm'), lHand: bone(this.model, 'LeftHand'), lMid: bone(this.model, 'LeftHandMiddle1'),
      lToe: bone(this.model, 'LeftToeBase'), lFoot: bone(this.model, 'LeftFoot')
    };
    // Face +Z: measure the rig's forward from the foot to the toe once.
    this.model.updateMatrixWorld(true);
    const fwd = wp(this.bones.lToe).sub(wp(this.bones.lFoot)); fwd.y = 0; fwd.normalize();
    this.model.rotation.y = Math.atan2(-fwd.x, fwd.z) + this.model.rotation.y;
    this.mixer = new THREE.AnimationMixer(this.model);
    const clip = (n) => src.animations.find((a) => a.name === n);
    this.actions = { idle: this.mixer.clipAction(clip('Idle')), walk: this.mixer.clipAction(clip('Walk')), run: this.mixer.clipAction(clip('Run')) };
    for (const a of Object.values(this.actions)) { a.play(); a.setEffectiveWeight(0); }
    this.actions.idle.setEffectiveWeight(1);
    this.weaponKey = null;
    this.weapon = null;
    this.shield = null;
    this.flash = 0;
    this.roll = new THREE.Vector3(1, 0, 0);
    scene.add(this.group);
    this.scene = scene;
    this.fingerDir = V(0, -1, 0);
  }

  /** Weapons are built once per fighter and swapped by visibility (no per-swap GPU uploads). */
  _arm(key) {
    this._armory ??= new Map();
    if (!this._armory.has(key)) { const w = buildWeapon(key); w.visible = false; this.scene.add(w); this._armory.set(key, w); }
    return this._armory.get(key);
  }

  setWeapon(key) {
    if (this.weaponKey === key) return;
    if (this.weapon) this.weapon.visible = false;
    this.weaponKey = key;
    this.weapon = this._arm(key);
    this.weapon.visible = true;
  }

  setShield(on) {
    if (!!this.shield === on) return;
    if (on) { this.shield = this._arm('shield'); this.shield.visible = true; }
    else { this.shield.visible = false; this.shield = null; }
  }

  hitFlash(amount = 1) { this.flash = Math.max(this.flash, amount); }

  /** Arena archetype read: a plate colour and a visor glow. */
  setTint(rgb, visor = null) {
    for (const m of this.materials) {
      if (/visor/i.test(m.name)) { if (visor) { m.emissive.setRGB(...visor); m.userData.baseEmissive = m.emissive.clone(); } }
      else m.color.setRGB(...rgb);
    }
  }

  /** Pose the character from the host state at a fractional tick. */
  update(f, tick, dt, { alive = true } = {}) {
    this.group.visible = true;
    this.setWeapon(f.weapon);
    this.setShield(f.offhand === 'shield');
    const pose = poseAt(f, tick);
    const r = pose.reaction;
    // root
    this.group.position.set(f.root[0] + pose.offset[0], f.root[1] ?? 0, f.root[2] + pose.offset[2]);
    this.group.rotation.y = f.yaw;
    if ((f.scale ?? 1) !== this.group.scale.x) this.group.scale.setScalar(f.scale ?? 1);
    // base locomotion: idle → walk → run by ground speed (the lab's scripted walk counts as a walk)
    const speed = f.moveSpeed ?? (f.walk ? 1.6 : 0);
    const wRun = THREE.MathUtils.clamp((speed - 3.2) / 2.5, 0, 1), wWalkT = THREE.MathUtils.clamp(speed / 1.4, 0, 1) * (1 - wRun);
    const k = Math.min(1, dt * 8);
    const blend = (a, goal) => a.setEffectiveWeight(a.getEffectiveWeight() + (goal - a.getEffectiveWeight()) * k);
    blend(this.actions.run, wRun); blend(this.actions.walk, wWalkT); blend(this.actions.idle, 1 - wRun - wWalkT);
    this.actions.run.timeScale = THREE.MathUtils.clamp(speed / 5.5, 0.8, 1.5);
    this.mixer.update(dt);
    // knockdown pivots at the feet; a launch lifts and tumbles
    const dirW = f.reaction ? V(f.reaction.dir[0], 0, f.reaction.dir[2]) : V(0, 0, 1);
    const dirLocal = dirW.clone().applyAxisAngle(UP, -f.yaw);
    const fallAxis = new THREE.Vector3().crossVectors(UP, dirLocal).normalize();
    let down = r.down;
    if (!alive && (!f.reaction || REACTIONS[f.reaction.kind]?.down)) down = f.reaction ? Math.max(down, (tick - f.reaction.startTick) > 10 ? 1 : down) : 1;
    this._down = down;
    this.body.position.set(0, r.dy, 0);
    this.body.quaternion.setFromAxisAngle(fallAxis.lengthSq() > 0 ? fallAxis : V(1, 0, 0), down * 1.42 + (f.reaction?.kind === 'air-juggle' ? Math.min(1, r.dy) * 0.9 : 0));
    // arena traversal poses (slide, dodge, airborne): a lean and a drop on the body pivot
    const pk = f.posture ?? null;
    this._posture ??= { slide: 0, dodge: 0, air: 0, dir: V(0, 0, 1) };
    const PS = this._posture, pk2 = Math.min(1, dt * 14);
    for (const key of ['slide', 'dodge', 'air']) PS[key] += ((pk?.kind === key ? 1 : 0) - PS[key]) * pk2;
    if (pk?.dir) PS.dir.set(pk.dir[0], 0, pk.dir[2]).applyAxisAngle(UP, -f.yaw);
    if (PS.slide + PS.dodge + PS.air > 0.01 && down < 0.05) {
      const axis = new THREE.Vector3().crossVectors(UP, PS.dir).normalize();
      if (axis.lengthSq() > 0) {
        tmpQ.setFromAxisAngle(axis, -PS.slide * 0.75 + PS.dodge * 0.55 + PS.air * 0.12);
        this.body.quaternion.premultiply(tmpQ);
      }
      this.body.position.y += -PS.slide * 0.42 - PS.dodge * 0.28;
    }
    this.group.updateMatrixWorld(true);
    const B = this.bones;
    // torso: twist with the move, lean with the hit
    const twist = pose.twist ?? 0;
    if (twist) { tmpQ.setFromAxisAngle(UP, twist * 0.5); applyWorldDelta(B.spine1, tmpQ); tmpQ.setFromAxisAngle(UP, twist * 0.5); applyWorldDelta(B.spine2, tmpQ); }
    if (Math.abs(r.lean) > 1e-3) {
      const axis = new THREE.Vector3().crossVectors(UP, dirW).normalize();
      tmpQ.setFromAxisAngle(axis, r.lean * 0.55); applyWorldDelta(B.spine, tmpQ);
      tmpQ.setFromAxisAngle(axis, r.lean * 0.35); applyWorldDelta(B.spine2, tmpQ);
      tmpQ.setFromAxisAngle(axis, r.lean * 0.4); applyWorldDelta(B.head, tmpQ);
    }
    // guard/attack crouch: drop the hips a little while committed
    const committed = f.action ? Math.sin(Math.PI * Math.min(1, pose.u * 1.15)) : f.guard ? 0.6 : 0;
    this.model.position.y = -committed * 0.05 * (this.model.scale.y > 0 ? 1 : 0);

    // weapon at the authoritative grip
    const hand = V(...pose.hand), dir = V(...pose.dir);
    if (down > 0.05 || r.dy > 0.01) {
      // a floored or airborne body carries the weapon with it: follow the hand bone instead
      this.group.updateMatrixWorld(true);
      const hb = wp(B.rHand), mid = wp(B.rMid);
      const fdir = mid.clone().sub(hb).normalize();
      const fore = hb.clone().sub(wp(B.rFore)).normalize();
      this._placeWeapon(hb.clone().addScaledVector(fdir, 0.08), fore, fdir, null, tick);
      this.placeShield(pose);
    } else {
      this.placeShield(pose);
      this._solveRightArm(hand, dir, f);
      this._placeWeapon(hand, dir, null, f, tick);
      this._solveLeftArm(f, pose);
    }
    // hit flash on the body (rim-white, short)
    this.flash = Math.max(0, this.flash - dt * 7);
    for (const m of this.materials) {
      if (m.userData.baseEmissive) {
        // a short warm rim-lift, not a white-out: the silhouette must stay readable on the hit frame
        m.emissive.copy(m.userData.baseEmissive).lerp(new THREE.Color(1, 0.86, 0.72), Math.min(1, this.flash) * 0.3);
        m.emissiveIntensity = m.userData.baseEmissiveIntensity + this.flash * 0.25;
      }
    }
    return pose;
  }

  _solveRightArm(hand, dir, f) {
    const B = this.bones;
    const target = hand.clone().addScaledVector(this.fingerDir, -0.075);
    const right = V(-1, 0, 0).applyAxisAngle(UP, f.yaw);
    const pole = wp(B.rArm).addScaledVector(right, 0.35).add(V(0, -0.6, 0)).addScaledVector(V(0, 0, -1).applyAxisAngle(UP, f.yaw), 0.25);
    solveTwoBone(B.rArm, B.rFore, B.rHand, target, pole);
    // wrist: fingers wrap the grip, perpendicular to the blade, following the forearm
    const fore = wp(B.rHand).sub(wp(B.rFore)).normalize();
    const fingers = fore.clone().sub(dir.clone().multiplyScalar(fore.dot(dir)));
    if (fingers.lengthSq() < 1e-4) fingers.copy(V(0, -1, 0));
    fingers.normalize();
    rotateWorld(B.rHand, wp(B.rMid).sub(wp(B.rHand)), fingers);
    this.fingerDir.lerp(fingers, 0.5).normalize();
  }

  _solveLeftArm(f, pose) {
    const B = this.bones;
    const w = f.weapon;
    let target = null;
    if (this.shield && this._shieldPos) target = this._shieldPos.clone().addScaledVector(this._shieldNormal, -0.08);
    else if (w === 'greatblade' || w === 'spear' || w === 'crossbow') target = V(...pose.hand).addScaledVector(V(...pose.dir), w === 'spear' ? -0.42 : w === 'crossbow' ? 0.28 : -0.16);
    else if (GUN_GRIP[w] !== undefined && f.aim) target = V(...pose.hand).addScaledVector(V(...pose.dir), GUN_GRIP[w]);
    if (!target) return;
    const left = V(1, 0, 0).applyAxisAngle(UP, f.yaw);
    const pole = wp(B.lArm).addScaledVector(left, 0.35).add(V(0, -0.6, 0));
    solveTwoBone(B.lArm, B.lFore, B.lHand, target, pole);
  }

  _placeWeapon(hand, dir, fingers, f, tick) {
    const w = this.weapon;
    if (!w) return;
    w.position.copy(hand);
    // roll: the edge leads into the swing
    if (f?.action) {
      const ahead = poseAt(f, tick + 0.5);
      const v = V(...ahead.tip).sub(V(...poseAt(f, tick).tip));
      v.sub(dir.clone().multiplyScalar(v.dot(dir)));
      if (v.lengthSq() > 1e-6) this.roll.lerp(v.normalize(), 0.6).normalize();
    }
    // a raised firearm keeps its top up: roll from the barrel and world up
    if (f?.aim) { const r = new THREE.Vector3().crossVectors(dir, UP); if (r.lengthSq() > 1e-6) this.roll.copy(r.normalize()); }
    const yAxis = dir.clone().normalize();
    const xAxis = this.roll.clone().sub(yAxis.clone().multiplyScalar(this.roll.dot(yAxis)));
    if (xAxis.lengthSq() < 1e-6) xAxis.set(1, 0, 0).sub(yAxis.clone().multiplyScalar(yAxis.x));
    xAxis.normalize();
    const zAxis = new THREE.Vector3().crossVectors(xAxis, yAxis).normalize();
    tmpM.makeBasis(xAxis, yAxis, zAxis);
    w.quaternion.setFromRotationMatrix(tmpM);
    w.updateMatrixWorld(true);
    w.userData.update?.(f, tick);
  }

  placeShield(pose) {
    if (!this.shield || !pose.shield) return;
    const c = V(...pose.shield.center), n = V(...pose.shield.normal);
    this._shieldPos = c; this._shieldNormal = n;
    this.shield.position.copy(c);
    tmpM.lookAt(c.clone().add(n), c, UP);
    this.shield.quaternion.setFromRotationMatrix(tmpM);
  }

  dispose() {
    this.scene.remove(this.group);
    for (const w of this._armory?.values() ?? []) {
      this.scene.remove(w);
      w.traverse((o) => { o.geometry?.dispose?.(); if (o.material && !o.material.isShaderMaterial) o.material.dispose?.(); });
    }
    this._armory?.clear();
  }
}

/** Expose the move table to the weapon trail builder. */
export { MOVES, reactionOffset };
