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

/**
 * Combat Dynamics Lab — entry point.
 * Bridge: window.combatLab (list, play, replay, gauntlet, spar, clear, settings, stats, resources).
 * URL: ?fx=<recipe id>&hud=0&auto=1 (auto runs the gauntlet).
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
  window.__debug = { R, fx, lab, arena, cam };

  const first = params.get('fx') ?? 'fx:contact-impact/steel-clash';
  ui.select(first, { play: true });
  if (params.get('hud') === '0') document.body.classList.add('hud-off');
  if (params.get('auto') === '1') ui.bridge.gauntlet();
  cam.frame(lab.scenario?.frame ?? 'duel', { snap: true });

  const clock = new THREE.Timer();
  let t = 0, frames = 0, fpsT = 0, fps = 0;
  function frame() {
    clock.update(); const dt = Math.min(0.1, clock.getDelta());
    t += dt; frames++; fpsT += dt;
    if (fpsT > 0.5) { fps = frames / fpsT; frames = 0; fpsT = 0; }
    lab.update(dt);
    lab.host.listener = R.camera.position.toArray();
    fx.update(dt);
    cam.update(dt);
    arena.update(t);
    audio.setListener(R.camera);
    R.render(t);
    ui.tick(dt, fps);
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);
  document.getElementById('loading').classList.add('done');
  window.__labReady = true;
}

boot().catch((e) => {
  console.error(e);
  msg(`Could not start the lab: ${e.message}`);
});
