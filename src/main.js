import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { Renderer } from './render/Renderer.js';
import { Arena } from './render/Arena.js';
import { CameraRig } from './render/CameraRig.js';
import { Fighter } from './render/Fighter.js';
import { LabView } from './render/LabView.js';
import { FxDirector } from './fx/FxDirector.js';
import { Foley } from './audio/Foley.js';
import { buildUI } from './ui/ui.js';
import { GameView } from './game/GameView.js';
import { Input } from './game/Input.js';
import { Hud } from './game/Hud.js';

/**
 * Combat Dynamics — entry point. Two modes share one renderer, arena, FX
 * director and audio:
 *  - Arena (default): the playable fight (src/game, src/core/game).
 *  - Lab (?mode=lab, or any ?fx=…): the 72-recipe presentation lab.
 * Bridges: window.combatLab (lab), window.combatArena (arena).
 * URL: ?fx=<recipe id>&hud=0&auto=1 (lab); ?mode=arena&wave=N (arena).
 */
const params = new URLSearchParams(location.search);
const canvas = document.getElementById('stage');
const R = new Renderer(canvas, { quality: params.get('quality') ?? 'balanced' });
const arena = new Arena(R.renderer, R.scene);
const cam = new CameraRig(R.camera, canvas);
const audio = new Foley();
const fx = new FxDirector({ scene: R.scene, camera: R.camera, cameraRig: cam, grade: R.grade, audio, view: null });
const msg = (t) => { const el = document.getElementById('loadMsg'); if (el) el.textContent = t; };

async function boot() {
  msg('Loading the shared caster rig…');
  const gltf = await new GLTFLoader().loadAsync('./models/Soldier.glb');
  await Fighter.prepare(gltf);
  msg('Lighting the arena…');
  try { await arena.loadEnvironment('./hdri/spruit_sunrise.hdr'); } catch (e) { console.warn('environment map failed, continuing without IBL', e); }
  const lab = new LabView({ scene: R.scene, fx, cam, arena });
  fx.view = lab;
  const ui = buildUI({ lab, fx, cam, audio, R });
  window.combatLab = ui.bridge;

  const input = new Input(canvas, cam);
  let game = null;
  const hud = new Hud(document.getElementById('arenaHud'), { onExit: () => setMode('lab') });
  game = new GameView({ scene: R.scene, fx, cam, arena, audio, input, hud, renderer: R.renderer });
  input.onLockChange = (locked) => { if (!locked) hud.pointerLost(); };
  document.addEventListener('pointerlockchange', () => input.onLockChange?.(document.pointerLockElement === canvas));
  window.__debug = { R, fx, lab, arena, cam, game };

  let mode = null;
  function setMode(next) {
    if (next === mode) return;
    mode = next;
    document.body.classList.toggle('mode-arena', next === 'arena');
    if (next === 'arena') {
      for (const v of lab.fighters.values()) v.group.visible = false;
      for (const v of lab.props.values()) v.group && (v.group.visible = false);
      lab.regions.clear();
      audio.unlock(); audio.enabled = true;
      game.start({ wave: Math.max(0, (+params.get('wave') || 1) - 1) });
    } else {
      game.stop();
      hud.unbind();
      fx.clear();
      fx.view = lab;
      cam.frame('duel', { snap: true });
      ui.select(ui.bridge.current ?? 'fx:contact-impact/steel-clash', { play: true });
    }
  }
  document.getElementById('toArena').onclick = () => setMode('arena');

  window.combatArena = {
    start: (wave = 1) => { setMode('arena'); game.start({ wave: wave - 1 }); hud.screen(null); game.paused = false; },
    lab: () => setMode('lab'),
    get game() { return game.game; },
    hud: () => game.game?.hud(),
    cues: () => [...game.cueLog],
    resources: () => fx.resources(),
    /** Drive the arena without a mouse: feed one input frame per tick for `ticks` ticks. */
    drive(frame, ticks = 1) { for (let i = 0; i < ticks; i++) { game.game.step(frame); for (const c of game.game.host.presentation.drain()) fx.play(c); for (const ev of game.game.drainEvents()) game._event(ev); } },
    unpause: () => { hud.screen(null); game.paused = false; },
    /** Hold scripted input on every live tick (`null` clears); `once` adds edges to the next tick only. */
    hold: (frame, once = null) => { input.inject = frame; input.injectOnce = once; }
  };

  const wantLab = params.get('mode') === 'lab' || params.has('fx') || params.get('auto') === '1';
  if (wantLab) {
    const first = params.get('fx') ?? 'fx:contact-impact/steel-clash';
    setMode('lab');
    ui.select(first, { play: true });
    if (params.get('hud') === '0') document.body.classList.add('hud-off');
    if (params.get('auto') === '1') ui.bridge.gauntlet();
    cam.frame(lab.scenario?.frame ?? 'duel', { snap: true });
  } else setMode('arena');

  const clock = new THREE.Timer();
  let t = 0, frames = 0, fpsT = 0, fps = 0;
  function frame() {
    clock.update(); const dt = Math.min(0.1, clock.getDelta());
    t += dt; frames++; fpsT += dt;
    if (fpsT > 0.5) { fps = frames / fpsT; frames = 0; fpsT = 0; }
    if (mode === 'arena') game.update(dt);
    else { lab.update(dt); lab.host.listener = R.camera.position.toArray(); }
    fx.update(dt);
    cam.update(dt);
    arena.update(t);
    audio.setListener(R.camera);
    R.render(t);
    if (mode !== 'arena') ui.tick(dt, fps);
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);
  document.getElementById('loading').classList.add('done');
  window.__labReady = true;
}

boot().catch((e) => {
  console.error(e);
  msg(`Could not start: ${e.message}`);
});
