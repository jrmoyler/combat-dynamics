/**
 * Authored melee moves. Engine-neutral: each move is a keyed path for the
 * weapon hand (grip point) and the blade axis, in fighter-local space, plus
 * a root lunge and a torso twist. The host sweeps the blade along this path
 * at 30 Hz for authoritative contact; the renderer solves IK so the
 * character's hand lands exactly on the same path. One source of truth: the
 * trail you see is the sweep that hit.
 *
 * Local frame: origin between the feet, +Y up, +Z forward. The fighter's
 * right side is -X, so authoring goes through L(right, up, forward).
 * Phase ticks are at the 30 Hz UCSM rate.
 */
const L = (r, u, f) => [-r, u, f];

const move = (m) => {
  const total = m.windup + m.active + m.recovery;
  const wrap = (k) => k.map(([t, v]) => [t, Array.isArray(v) ? v : [v]]);
  return Object.freeze({ ...m, lunge: wrap(m.lunge), twist: wrap(m.twist), total, activeStart: m.windup / total, activeEnd: (m.windup + m.active) / total });
};

export const MOVES = Object.freeze({
  slash: move({
    id: 'slash', label: 'Rising cross-slash', weapon: 'sword', kind: 'edged', windup: 9, active: 5, recovery: 13,
    damage: 6, impulse: 5, trail: 'fx:weapon-trails/blade-sweep',
    hand: [[0, L(0.22, 1.08, 0.28)], [0.3, L(0.5, 1.52, -0.08)], [0.34, L(0.52, 1.45, 0.12)], [0.43, L(0.08, 1.28, 0.56)], [0.52, L(-0.38, 1.18, 0.38)], [0.7, L(-0.2, 1.12, 0.3)], [1, L(0.22, 1.08, 0.28)]],
    blade: [[0, [0.1, 0.78, 0.62]], [0.3, [-0.55, 0.62, -0.56]], [0.34, [-0.88, 0.2, 0.42]], [0.43, [0.02, 0.04, 1]], [0.52, [0.86, -0.06, 0.5]], [0.7, [0.5, 0.5, 0.7]], [1, [0.1, 0.78, 0.62]]],
    lunge: [[0, 0], [0.34, -0.04], [0.45, 0.16], [0.7, 0.12], [1, 0]], twist: [[0, 0], [0.32, 0.55], [0.45, -0.1], [0.55, -0.45], [1, 0]]
  }),
  heavy: move({
    id: 'heavy', label: 'Overhead cleave', weapon: 'greatblade', kind: 'heavy', windup: 16, active: 5, recovery: 18,
    damage: 10, impulse: 14, trail: 'fx:weapon-trails/greatblade-arc',
    hand: [[0, L(0.25, 1.05, 0.3)], [0.36, L(0.14, 1.98, -0.24)], [0.41, L(0.1, 1.9, 0.1)], [0.47, L(0.04, 1.35, 0.52)], [0.54, L(-0.02, 0.72, 0.6)], [0.75, L(0.05, 0.85, 0.5)], [1, L(0.25, 1.05, 0.3)]],
    blade: [[0, [0.15, 0.8, 0.58]], [0.36, [-0.05, 0.42, -0.9]], [0.41, [0, 0.96, 0.28]], [0.47, [0, 0.25, 0.97]], [0.54, [0, -0.62, 0.78]], [0.75, [0, -0.4, 0.9]], [1, [0.15, 0.8, 0.58]]],
    lunge: [[0, 0], [0.36, -0.12], [0.5, 0.32], [0.75, 0.28], [1, 0]], twist: [[0, 0], [0.36, 0.25], [0.5, -0.05], [1, 0]]
  }),
  stab: move({
    id: 'stab', label: 'Rondel stab', weapon: 'dagger', kind: 'piercing', windup: 4, active: 3, recovery: 8,
    damage: 4, impulse: 3, trail: 'fx:weapon-trails/dagger-streak',
    hand: [[0, L(0.24, 1.15, 0.25)], [0.27, L(0.32, 1.28, -0.12)], [0.36, L(0.16, 1.32, 0.42)], [0.47, L(0.05, 1.34, 0.86)], [0.7, L(0.12, 1.25, 0.5)], [1, L(0.24, 1.15, 0.25)]],
    blade: [[0, [0, 0.3, 0.95]], [0.27, [0.1, 0.1, 0.99]], [0.47, [0.02, 0.02, 1]], [1, [0, 0.3, 0.95]]],
    lunge: [[0, 0], [0.27, -0.05], [0.47, 0.42], [0.8, 0.2], [1, 0]], twist: [[0, 0], [0.27, 0.3], [0.47, -0.25], [1, 0]]
  }),
  thrust: move({
    id: 'thrust', label: 'Partisan thrust', weapon: 'spear', kind: 'piercing', windup: 10, active: 4, recovery: 14,
    damage: 7, impulse: 8, trail: 'fx:weapon-trails/polearm-thrust',
    hand: [[0, L(0.2, 1.1, 0.15)], [0.36, L(0.25, 1.18, -0.3)], [0.42, L(0.15, 1.22, 0.1)], [0.5, L(0.06, 1.28, 0.62)], [0.72, L(0.12, 1.2, 0.3)], [1, L(0.2, 1.1, 0.15)]],
    blade: [[0, [0, 0.15, 0.99]], [0.36, [0.05, 0.08, 1]], [0.5, [0, 0.03, 1]], [1, [0, 0.15, 0.99]]],
    lunge: [[0, 0], [0.36, -0.1], [0.5, 0.36], [0.8, 0.2], [1, 0]], twist: [[0, 0], [0.36, 0.35], [0.5, -0.2], [1, 0]]
  }),
  lash: move({
    id: 'lash', label: 'Chain lash', weapon: 'whip', kind: 'flexible', windup: 11, active: 6, recovery: 14,
    damage: 5, impulse: 6, trail: 'fx:weapon-trails/whip-ribbon',
    hand: [[0, L(0.25, 1.1, 0.25)], [0.3, L(0.45, 1.75, -0.2)], [0.36, L(0.35, 1.7, 0.1)], [0.46, L(0.0, 1.35, 0.5)], [0.56, L(-0.25, 1.05, 0.35)], [1, L(0.25, 1.1, 0.25)]],
    blade: [[0, [0.1, -0.9, 0.3]], [0.3, [-0.3, 0.5, -0.8]], [0.36, [-0.2, 0.9, 0.2]], [0.46, [0.02, 0.0, 1]], [0.56, [0.6, -0.4, 0.6]], [1, [0.1, -0.9, 0.3]]],
    lunge: [[0, 0], [0.46, 0.1], [1, 0]], twist: [[0, 0], [0.3, 0.6], [0.5, -0.3], [1, 0]]
  }),
  palm: move({
    id: 'palm', label: 'Kinetic palm', weapon: 'gauntlet', kind: 'kinetic', windup: 7, active: 4, recovery: 12,
    damage: 7, impulse: 18, trail: 'fx:weapon-trails/kinetic-trail',
    hand: [[0, L(0.22, 1.1, 0.25)], [0.3, L(0.32, 1.2, -0.25)], [0.4, L(0.18, 1.3, 0.5)], [0.48, L(0.05, 1.32, 0.95)], [0.7, L(0.12, 1.25, 0.55)], [1, L(0.22, 1.1, 0.25)]],
    blade: [[0, [0, 0, 1]], [1, [0, 0, 1]]],
    lunge: [[0, 0], [0.3, -0.15], [0.48, 0.62], [0.8, 0.45], [1, 0]], twist: [[0, 0], [0.3, 0.5], [0.48, -0.35], [1, 0]]
  })
});

export const MOVE_IDS = Object.freeze(Object.keys(MOVES));

/** Guard poses: a held, non-attacking hand/blade position. */
export const GUARDS = Object.freeze({
  sword: { hand: L(-0.1, 1.15, 0.5), blade: [0, 0.7, 0.2] },
  shield: { hand: L(-0.04, 1.22, 0.4), blade: [0, 0, 1] },
  idle: { hand: L(0.22, 1.08, 0.28), blade: [0.1, 0.78, 0.62] }
});
