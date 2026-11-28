import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { WEAPONS } from '../core/arsenal.js';
import { MOVES } from '../core/moves.js';

/** 0..1: how committed the whip is to its strike line right now (1 through the active window). */
function MOVES_ACTIVE(f, tick) {
  const m = MOVES[f.action.move];
  const rel = tick - f.action.startTick;
  if (rel < m.windup * 0.6 || rel > m.windup + m.active + 3) return 0.15;
  return 1;
}

/**
 * Code-built lab weapons (Arsenal Forge stand-ins). Origin at the grip, +Y
 * along the blade, edge plane on X. Lengths come from core/arsenal.js so the
 * drawn edge and the swept edge are the same metres.
 */
const steel = () => new THREE.MeshPhysicalMaterial({ color: 0xc7cbd1, metalness: 1, roughness: 0.2, clearcoat: 0.3, clearcoatRoughness: 0.25 });
const darkSteel = () => new THREE.MeshStandardMaterial({ color: 0x3a3d42, metalness: 1, roughness: 0.38 });
const brass = () => new THREE.MeshStandardMaterial({ color: 0xb08a4a, metalness: 1, roughness: 0.32 });
const leather = () => new THREE.MeshStandardMaterial({ color: 0x2b1b12, roughness: 0.78 });
const ash = () => new THREE.MeshStandardMaterial({ color: 0x6a4a2c, roughness: 0.62 });

/** Faceted blade: diamond section, ogive point, crisp facets (each face its own strip). */
function bladeGeometry({ y0, y1, width, thick, point = 0.16, sides = 4, taper = 0.25 }) {
  const N = 24;
  const sec = (t) => {
    const y = y0 + (y1 - y0) * t;
    const pt = THREE.MathUtils.clamp((t - (1 - point)) / point, 0, 1);
    const w = width * (1 - taper * t) * Math.sqrt(Math.max(0, 1 - pt * pt));
    const h = thick * (1 - taper * 0.6 * t) * (1 - pt * 0.85);
    return sides === 3
      ? [[0, y, h * 1.4], [w * 0.87, y, -h * 0.7], [-w * 0.87, y, -h * 0.7]]
      : [[w, y, 0], [0, y, h], [-w, y, 0], [0, y, -h]];
  };
  const pos = [];
  for (let i = 0; i < N; i++) {
    const a = sec(i / N), b = sec((i + 1) / N);
    for (let k = 0; k < a.length; k++) {
      const k2 = (k + 1) % a.length;
      pos.push(...a[k], ...b[k], ...b[k2], ...a[k], ...b[k2], ...a[k2]);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.computeVertexNormals();
  return g;
}

/** Leather-wrapped grip: a cylinder with a helical rib. */
function gripGeometry(r, len, y) {
  const g = new THREE.CylinderGeometry(r, r * 1.08, len, 14, 24);
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), yy = p.getY(i), z = p.getZ(i);
    const a = Math.atan2(z, x);
    const rib = 1 + 0.12 * Math.max(0, Math.sin(a * 2 + yy * 110));
    p.setXYZ(i, x * rib, yy, z * rib);
  }
  g.translate(0, y, 0);
  g.computeVertexNormals();
  return g;
}

function mesh(geo, mat) { const m = new THREE.Mesh(geo, mat); m.castShadow = true; return m; }

const BUILDERS = {
  sword() {
    const g = new THREE.Group(), W = WEAPONS.sword;
    g.add(mesh(bladeGeometry({ y0: 0.12, y1: W.length, width: 0.026, thick: 0.0055, point: 0.14, taper: 0.35 }), steel()));
    const guard = mesh(new RoundedBoxGeometry(0.21, 0.022, 0.03, 2, 0.008), darkSteel()); guard.position.y = 0.11; g.add(guard);
    g.add(mesh(gripGeometry(0.014, 0.17, 0.02), leather()));
    const pommel = mesh(new THREE.SphereGeometry(0.024, 16, 10), brass()); pommel.scale.set(1, 0.75, 0.65); pommel.position.y = -0.075; g.add(pommel);
    return g;
  },
  greatblade() {
    const g = new THREE.Group(), W = WEAPONS.greatblade;
    g.add(mesh(bladeGeometry({ y0: 0.2, y1: W.length, width: 0.042, thick: 0.007, point: 0.12, taper: 0.3 }), steel()));
    const ric = mesh(new RoundedBoxGeometry(0.05, 0.1, 0.014, 2, 0.004), darkSteel()); ric.position.y = 0.2; g.add(ric);
    const guard = mesh(new RoundedBoxGeometry(0.34, 0.03, 0.04, 2, 0.01), darkSteel()); guard.position.y = 0.14; g.add(guard);
    for (const s of [-1, 1]) { const lug = mesh(new THREE.SphereGeometry(0.02, 12, 8), brass()); lug.position.set(s * 0.17, 0.14, 0); g.add(lug); }
    g.add(mesh(gripGeometry(0.016, 0.34, -0.03), leather()));
    const pommel = mesh(new THREE.OctahedronGeometry(0.035, 0), brass()); pommel.scale.set(1, 1.3, 0.7); pommel.position.y = -0.23; g.add(pommel);
    return g;
  },
  dagger() {
    const g = new THREE.Group(), W = WEAPONS.dagger;
    g.add(mesh(bladeGeometry({ y0: 0.07, y1: W.length, width: 0.015, thick: 0.007, point: 0.3, sides: 3, taper: 0.4 }), steel()));
    const disc = mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.008, 24), darkSteel()); disc.position.y = 0.065; g.add(disc);
    g.add(mesh(gripGeometry(0.012, 0.1, 0.01), leather()));
    const p = mesh(new THREE.CylinderGeometry(0.028, 0.028, 0.01, 24), darkSteel()); p.position.y = -0.045; g.add(p);
    return g;
  },
  spear() {
    const g = new THREE.Group(), W = WEAPONS.spear;
    const shaft = mesh(new THREE.CylinderGeometry(0.017, 0.019, W.edge[0] + W.tail, 12), ash()); shaft.position.y = (W.edge[0] - W.tail) / 2; g.add(shaft);
    g.add(mesh(bladeGeometry({ y0: W.edge[0], y1: W.length, width: 0.045, thick: 0.008, point: 0.45, taper: 0.1 }), steel()));
    const socket = mesh(new THREE.CylinderGeometry(0.02, 0.024, 0.09, 12), darkSteel()); socket.position.y = W.edge[0] - 0.02; g.add(socket);
    for (const s of [-1, 1]) { const lug = mesh(new RoundedBoxGeometry(0.06, 0.016, 0.01, 1, 0.004), darkSteel()); lug.position.set(s * 0.035, W.edge[0] + 0.02, 0); lug.rotation.z = s * 0.5; g.add(lug); }
    const butt = mesh(new THREE.ConeGeometry(0.02, 0.06, 10), darkSteel()); butt.rotation.x = Math.PI; butt.position.y = -W.tail - 0.02; g.add(butt);
    return g;
  },
  whip() {
    const g = new THREE.Group(), W = WEAPONS.whip;
    g.add(mesh(gripGeometry(0.016, 0.22, 0.02), leather()));
    const cap = mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.03, 12), brass()); cap.position.y = 0.14; g.add(cap);
    // chain: verlet links in world space, drawn as an instanced mesh of oval links
    const n = W.links, seg = (W.length - 0.15) / n;
    const link = new THREE.TorusGeometry(0.028, 0.0075, 6, 12); link.scale(0.75, 1.45, 1);
    const chain = new THREE.InstancedMesh(link, new THREE.MeshStandardMaterial({ color: 0x8a8e96, metalness: 1, roughness: 0.3 }), n);
    chain.castShadow = true; chain.frustumCulled = false;
    g.add(chain);
    const pts = Array.from({ length: n + 1 }, (_, i) => new THREE.Vector3(0, 0.15 + i * seg, 0));
    const prev = pts.map((p) => p.clone());
    let inited = false;
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), s = new THREE.Vector3(1, 1, 1), up = new THREE.Vector3(0, 1, 0);
    g.userData.update = (f, tick) => {
      const commit = f?.action ? MOVES_ACTIVE(f, tick) : 0;
      g.updateMatrixWorld(true);
      const root = new THREE.Vector3(0, 0.15, 0).applyMatrix4(g.matrixWorld);
      const axis = new THREE.Vector3(0, 1, 0).applyQuaternion(g.quaternion);
      if (!inited) { pts.forEach((p, i) => p.copy(root).addScaledVector(axis, i * seg)); prev.forEach((p, i) => p.copy(pts[i])); inited = true; }
      for (let i = 1; i <= n; i++) {
        const p = pts[i], v = p.clone().sub(prev[i]).multiplyScalar(0.92);
        prev[i].copy(p); p.add(v); p.y -= 0.004;
        // the authority draws the whip straight along the blade axis: pull each link toward it
        const target = root.clone().addScaledVector(axis, i * seg);
        p.lerp(target, (0.03 + 0.2 * commit) * (i / n));
        if (p.y < 0.01) p.y = 0.01;
      }
      for (let it = 0; it < 3; it++) {
        pts[0].copy(root);
        for (let i = 0; i < n; i++) {
          const a = pts[i], b = pts[i + 1], d = b.clone().sub(a), l = d.length() || 1e-6, c = (l - seg) / l;
          if (i === 0) b.addScaledVector(d, -c); else { a.addScaledVector(d, c * 0.5); b.addScaledVector(d, -c * 0.5); }
        }
      }
      const inv = g.matrixWorld.clone().invert();
      for (let i = 0; i < n; i++) {
        const a = pts[i].clone().applyMatrix4(inv), b = pts[i + 1].clone().applyMatrix4(inv);
        const mid = a.clone().add(b).multiplyScalar(0.5), d = b.clone().sub(a).normalize();
        q.setFromUnitVectors(up, d);
        if (i % 2) q.multiply(new THREE.Quaternion().setFromAxisAngle(up, Math.PI / 2));
        m.compose(mid, q, s);
        chain.setMatrixAt(i, m);
      }
      chain.instanceMatrix.needsUpdate = true;
      g.userData.chainWorld = pts;
    };
    return g;
  },
  gauntlet() {
    const g = new THREE.Group();
    const plate = darkSteel();
    for (let i = 0; i < 4; i++) { const k = mesh(new RoundedBoxGeometry(0.028, 0.03, 0.03, 2, 0.008), plate); k.position.set(-0.042 + i * 0.028, 0.06, 0.01); g.add(k); }
    const back = mesh(new RoundedBoxGeometry(0.11, 0.09, 0.04, 2, 0.012), plate); back.position.set(0, 0.0, 0.02); g.add(back);
    const cuff = mesh(new THREE.CylinderGeometry(0.05, 0.055, 0.1, 16, 1, true), plate); cuff.position.y = -0.09; g.add(cuff);
    const core = mesh(new THREE.SphereGeometry(0.018, 16, 12), new THREE.MeshBasicMaterial({ color: new THREE.Color(0.5, 0.85, 1).multiplyScalar(6) })); core.position.set(0, 0.0, 0.045); g.add(core);
    return g;
  },
  shield() {
    const g = new THREE.Group();
    const r = WEAPONS.shield.radius;
    const s = new THREE.Shape();
    s.moveTo(-r * 0.92, r * 0.7); s.lineTo(r * 0.92, r * 0.7);
    s.bezierCurveTo(r * 0.95, -r * 0.1, r * 0.55, -r * 0.75, 0, -r * 1.05);
    s.bezierCurveTo(-r * 0.55, -r * 0.75, -r * 0.95, -r * 0.1, -r * 0.92, r * 0.7);
    const face = new THREE.ExtrudeGeometry(s, { depth: 0.03, bevelEnabled: true, bevelSize: 0.012, bevelThickness: 0.01, bevelSegments: 3, curveSegments: 24 });
    face.translate(0, 0, -0.03);
    const wood = new THREE.MeshStandardMaterial({ color: 0x5b2a1e, roughness: 0.55, metalness: 0.05 });
    g.add(mesh(face, wood));
    const rimPts = s.getSpacedPoints(80).map((p) => new THREE.Vector3(p.x, p.y, 0.012));
    const rim = mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(rimPts, true), 120, 0.011, 6, true), darkSteel()); g.add(rim);
    const boss = mesh(new THREE.SphereGeometry(0.06, 24, 12, 0, Math.PI * 2, 0, Math.PI / 2), steel()); boss.rotation.x = Math.PI / 2; boss.position.z = 0.01; g.add(boss);
    // a painted chevron: the warden's mark (original, not canon heraldry)
    const ch = new THREE.Shape(); ch.moveTo(-r * 0.7, r * 0.2); ch.lineTo(0, -r * 0.35); ch.lineTo(r * 0.7, r * 0.2); ch.lineTo(r * 0.7, r * 0.38); ch.lineTo(0, -r * 0.17); ch.lineTo(-r * 0.7, r * 0.38);
    const chev = mesh(new THREE.ShapeGeometry(ch), new THREE.MeshStandardMaterial({ color: 0xc9a24f, roughness: 0.4, metalness: 0.6 })); chev.position.z = 0.023; g.add(chev);
    return g;
  },
  katana() {
    const g = new THREE.Group(), W = WEAPONS.katana;
    const blade = mesh(bladeGeometry({ y0: 0.22, y1: W.length, width: 0.017, thick: 0.0062, point: 0.09, sides: 3, taper: 0.18 }), steel());
    blade.rotation.y = Math.PI / 2; g.add(blade);
    const hamon = new THREE.Mesh(bladeGeometry({ y0: 0.24, y1: W.length - 0.02, width: 0.0045, thick: 0.0066, point: 0.05, sides: 3, taper: 0.2 }), new THREE.MeshBasicMaterial({ color: new THREE.Color(0.6, 0.85, 1.0).multiplyScalar(1.6), toneMapped: true }));
    hamon.rotation.y = Math.PI / 2; hamon.position.x = 0.008; g.add(hamon);
    g.userData.hamon = hamon.material;
    const tsuba = mesh(new THREE.CylinderGeometry(0.038, 0.038, 0.008, 8), darkSteel()); tsuba.position.y = 0.205; g.add(tsuba);
    const habaki = mesh(new RoundedBoxGeometry(0.022, 0.03, 0.012, 1, 0.003), brass()); habaki.position.y = 0.23; g.add(habaki);
    const wrap = new THREE.MeshStandardMaterial({ color: 0x1b1d24, roughness: 0.85 });
    g.add(mesh(gripGeometry(0.0145, 0.25, 0.075), wrap));
    const kashira = mesh(new THREE.CylinderGeometry(0.016, 0.014, 0.022, 10), darkSteel()); kashira.position.y = -0.06; g.add(kashira);
    return g;
  },
  breaker() { return gunBody({ len: 0.78, bore: 0.026, barrels: 2, stock: 0.26, accent: 0xff7a3c, drum: false }); },
  lancet() { return gunBody({ len: 0.86, bore: 0.012, barrels: 1, stock: 0.3, accent: 0x6fd0ff, scope: true }); },
  arc() { return gunBody({ len: 0.64, bore: 0.03, barrels: 1, stock: 0.12, accent: 0x9ab8ff, coils: true }); },
  havoc() { return gunBody({ len: 0.95, bore: 0.055, barrels: 1, stock: 0.18, accent: 0xffb14a, drum: true }); },
  crossbow() {
    const g = new THREE.Group();
    const stock = mesh(new RoundedBoxGeometry(0.05, 0.7, 0.06, 2, 0.015), ash()); stock.position.y = 0.2; g.add(stock);
    const prod = mesh(new THREE.TorusGeometry(0.32, 0.014, 8, 32, Math.PI * 0.8), darkSteel()); prod.rotation.z = Math.PI * 0.6; prod.position.y = 0.48; g.add(prod);
    return g;
  }
};

/**
 * Arena firearms: one parametric body (barrel along +Y from the grip, like a
 * blade, so the rig's hand/axis pose aims it). Original silhouettes.
 */
function gunBody({ len, bore, barrels = 1, stock = 0.25, accent = 0xffffff, scope = false, coils = false, drum = false }) {
  const g = new THREE.Group();
  const body = darkSteel(), trim = steel();
  const glow = new THREE.MeshBasicMaterial({ color: new THREE.Color(accent).multiplyScalar(3) });
  const receiver = mesh(new RoundedBoxGeometry(0.06, len * 0.42, 0.09, 2, 0.012), body); receiver.position.set(0, len * 0.16, 0.02); g.add(receiver);
  for (let i = 0; i < barrels; i++) {
    const b = mesh(new THREE.CylinderGeometry(bore, bore * 1.05, len * 0.62, 14), trim);
    b.position.set((i - (barrels - 1) / 2) * bore * 2.1, len * 0.62, 0.045); g.add(b);
  }
  const muzzle = mesh(new THREE.CylinderGeometry(bore * barrels * 1.3, bore * barrels * 1.3, 0.03, 16), body); muzzle.position.set(0, len * 0.92, 0.045); g.add(muzzle);
  const grip = mesh(new RoundedBoxGeometry(0.034, 0.11, 0.045, 2, 0.01), leather()); grip.position.set(0, -0.02, -0.03); grip.rotation.x = 0.35; g.add(grip);
  const butt = mesh(new RoundedBoxGeometry(0.045, stock, 0.075, 2, 0.012), body); butt.position.set(0, -stock / 2 - 0.02, 0.03); g.add(butt);
  const strip = mesh(new THREE.BoxGeometry(0.008, len * 0.38, 0.012), glow); strip.position.set(0.032, len * 0.18, 0.04); g.add(strip);
  if (scope) { const sc = mesh(new THREE.CylinderGeometry(0.018, 0.018, 0.16, 12), body); sc.position.set(0, len * 0.3, 0.1); g.add(sc); const lens = mesh(new THREE.CircleGeometry(0.016, 16), glow); lens.position.set(0, len * 0.3 + 0.081, 0.1); lens.rotation.x = -Math.PI / 2; g.add(lens); }
  if (coils) for (let i = 0; i < 3; i++) { const c = mesh(new THREE.TorusGeometry(bore * 1.5, 0.006, 6, 18), glow); c.position.set(0, len * (0.45 + i * 0.13), 0.045); c.rotation.x = Math.PI / 2; g.add(c); }
  if (drum) { const d = mesh(new THREE.CylinderGeometry(0.06, 0.06, 0.07, 16), body); d.rotation.z = Math.PI / 2; d.position.set(0, len * 0.2, -0.02); g.add(d); }
  g.userData.glow = glow;
  return g;
}

export function buildWeapon(key) {
  const g = (BUILDERS[key] ?? BUILDERS.sword)();
  g.name = `weapon:${key}`;
  g.userData.key = key;
  g.userData.def = WEAPONS[key];
  return g;
}
