/**
 * Arena height field: the duel floor at y = 0 and a few raised stone
 * platforms set between the terrain bays. High ground is real: it changes
 * where you stand, what you can see over, and how hard you hit.
 */
import { BAY_ANGLE, ARENA_RADIUS } from '../arena.js';

const r = 8.1;
const at = (k, h, w = 2.4, d = 2.4) => {
  const a = k * BAY_ANGLE;
  return { id: `plat:${k}`, x: Math.sin(a) * r, z: Math.cos(a) * r, yaw: a, w, d, h };
};

/** Oriented boxes (centre x/z, yaw, half-sizes) standing on the floor. */
export const PLATFORMS = Object.freeze([at(1, 1.1), at(3, 1.7, 2.8, 2.2), at(5, 1.1), at(7, 2.3, 2.2, 2.2)].map((p) => Object.freeze(p)));

export const ARENA_LIMIT = ARENA_RADIUS + 0.6;

function local(p, x, z) {
  const dx = x - p.x, dz = z - p.z, c = Math.cos(-p.yaw), s = Math.sin(-p.yaw);
  return [dx * c + dz * s, -dx * s + dz * c];
}

/** The platform under (x, z), or null. `pad` grows the footprint. */
export function platformAt(x, z, pad = 0) {
  for (const p of PLATFORMS) {
    const [lx, lz] = local(p, x, z);
    if (Math.abs(lx) <= p.w / 2 + pad && Math.abs(lz) <= p.d / 2 + pad) return p;
  }
  return null;
}

/** Floor height at (x, z). */
export function groundAt(x, z) {
  return platformAt(x, z)?.h ?? 0;
}

/**
 * Keep a body standing at height `y` out of any platform taller than it can
 * step onto. Returns the corrected [x, z].
 */
export function collide(x, z, y, radius = 0.4, step = 0.35) {
  for (const p of PLATFORMS) {
    if (y >= p.h - step) continue;
    const [lx, lz] = local(p, x, z);
    const hx = p.w / 2 + radius, hz = p.d / 2 + radius;
    if (Math.abs(lx) >= hx || Math.abs(lz) >= hz) continue;
    // push out along the shallowest axis
    const px = hx - Math.abs(lx), pz = hz - Math.abs(lz);
    let nx = lx, nz = lz;
    if (px < pz) nx = Math.sign(lx || 1) * hx; else nz = Math.sign(lz || 1) * hz;
    const c = Math.cos(p.yaw), s = Math.sin(p.yaw);
    x = p.x + nx * c + nz * s; z = p.z - nx * s + nz * c;
  }
  const d = Math.hypot(x, z);
  if (d > ARENA_LIMIT) { x *= ARENA_LIMIT / d; z *= ARENA_LIMIT / d; }
  return [x, z];
}

/** Ray (origin o, unit dir d) against the platforms; returns the nearest distance or Infinity. */
export function rayPlatforms(o, d, maxT = 100) {
  let best = maxT;
  for (const p of PLATFORMS) {
    const c = Math.cos(-p.yaw), s = Math.sin(-p.yaw);
    const ox = (o[0] - p.x) * c + (o[2] - p.z) * s, oz = -(o[0] - p.x) * s + (o[2] - p.z) * c;
    const dx = d[0] * c + d[2] * s, dz = -d[0] * s + d[2] * c;
    const lo = [-p.w / 2, 0, -p.d / 2], hi = [p.w / 2, p.h, p.d / 2];
    const oo = [ox, o[1], oz], dd = [dx, d[1], dz];
    let t0 = 0, t1 = best;
    let hit = true;
    for (let i = 0; i < 3; i++) {
      if (Math.abs(dd[i]) < 1e-9) { if (oo[i] < lo[i] || oo[i] > hi[i]) { hit = false; break; } continue; }
      let a = (lo[i] - oo[i]) / dd[i], b = (hi[i] - oo[i]) / dd[i];
      if (a > b) [a, b] = [b, a];
      t0 = Math.max(t0, a); t1 = Math.min(t1, b);
      if (t0 > t1) { hit = false; break; }
    }
    if (hit && t0 < best) best = t0;
  }
  return best;
}
