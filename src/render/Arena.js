import * as THREE from 'three';
import { HDRLoader } from 'three/addons/loaders/HDRLoader.js';
import { BAYS, DUEL_RADIUS, ARENA_RADIUS, BAY_ANGLE } from '../core/arena.js';

/**
 * The lab floor. One shader draws the stone duel floor and the eight terrain
 * bays procedurally, and reads a live state texture mirrored from the Biome
 * Triad surface layer: wetness darkens and glosses, snow and ice frost,
 * scorch chars, trampling flattens. Nothing on the floor is a painted fake of
 * the surface state: if the layer says it is wet, it looks wet.
 */
const GRID = 32;            // texels across the state window
const EXTENT = ARENA_RADIUS * 2;

const FLOOR_CHUNK = /* glsl */`
uniform sampler2D uState; uniform float uTime; uniform float uBayAngle; uniform float uDuel;
varying vec3 vWorld;
float h21(vec2 p){ p = fract(p*vec2(123.34,456.21)); p += dot(p,p+45.32); return fract(p.x*p.y); }
float vnoise(vec2 p){ vec2 i=floor(p), f=fract(p); vec2 u=f*f*(3.0-2.0*f);
  return mix(mix(h21(i),h21(i+vec2(1,0)),u.x), mix(h21(i+vec2(0,1)),h21(i+vec2(1,1)),u.x), u.y); }
float fbm(vec2 p){ float a=0.5, s=0.0; for(int i=0;i<5;i++){ s+=a*vnoise(p); p=p*2.03+vec2(1.7,9.2); a*=0.5; } return s; }
vec2 voro(vec2 p){ vec2 i=floor(p), f=fract(p); float d1=8.0, d2=8.0;
  for(int y=-1;y<=1;y++) for(int x=-1;x<=1;x++){ vec2 g=vec2(x,y); vec2 o=vec2(h21(i+g), h21(i+g+7.1)); float d=length(g+o-f); if(d<d1){d2=d1;d1=d;} else if(d<d2) d2=d; }
  return vec2(d1, d2-d1); }
// bay index from the floor position (matches core/arena.js)
int bayAt(vec2 p){ float r=length(p); if(r<uDuel) return -1; float a=atan(p.x,p.y); if(a<0.0) a+=6.2831853; return int(floor(a/uBayAngle)); }
void floorSurface(vec2 p, out vec3 alb, out float rough, out vec2 slope, out float metal){
  int bay = bayAt(p); float r = length(p); metal = 0.0; slope = vec2(0.0);
  if (bay < 0) {
    // flagstones: offset voronoi slabs, worn edges, a brass inlay ring
    vec2 v = voro(p*0.62); float grout = smoothstep(0.0, 0.028, v.y);
    float slab = h21(floor(p*0.62+0.5));
    float tone = 0.15 + 0.05*slab + 0.06*fbm(p*2.2) + 0.03*fbm(p*11.0);
    alb = vec3(tone*0.95, tone*0.93, tone*0.9) * mix(0.55, 1.0, grout) * (0.9 + 0.1*smoothstep(0.0, 0.25, v.y));
    rough = mix(0.95, 0.68 + 0.22*fbm(p*7.0), grout); slope = vec2(fbm(p*6.0)-0.5, fbm(p*6.0+3.3)-0.5)*0.35;
    float ring = smoothstep(0.035, 0.0, abs(r - (uDuel - 0.12))) + smoothstep(0.02,0.0, abs(r - 1.6))*0.6;
    alb = mix(alb, vec3(0.62,0.45,0.22), ring); metal = ring; rough = mix(rough, 0.32, ring);
    return;
  }
  float n = fbm(p*1.3), fine = vnoise(p*40.0);
  if (bay == 0) { // sand: wind ripples
    float rip = sin(dot(p, vec2(0.6,0.8))*7.0 + n*6.0)*0.5+0.5;
    alb = vec3(0.46,0.37,0.25)*(0.82+0.18*rip)*(0.92+0.08*fine); rough = 0.93; slope = vec2(0.6,0.8)*cos(dot(p,vec2(0.6,0.8))*7.0+n*6.0)*0.25;
  } else if (bay == 1) { // packed snow
    alb = vec3(0.42,0.45,0.5)*(0.88+0.12*n); rough = 0.85; slope = vec2(n-0.5, fbm(p*2.0+4.0)-0.5)*0.3;
  } else if (bay == 2) { // shallow water over pebbles
    vec2 w = vec2(sin(p.x*2.1+uTime*1.3+n*3.0), cos(p.y*2.4-uTime*1.1+n*2.0));
    alb = vec3(0.03,0.07,0.09) + vec3(0.06,0.05,0.04)*voro(p*4.0).x; rough = 0.14; slope = w*0.06;
  } else if (bay == 3) { // black ice with trapped cracks
    vec2 v = voro(p*1.1); float crack = smoothstep(0.012, 0.0, v.y) * (0.4 + 0.6*fbm(p*5.0));
    alb = mix(vec3(0.04,0.07,0.1), vec3(0.4,0.55,0.65), crack*0.35 + n*0.06); rough = 0.18 + crack*0.4;
  } else if (bay == 4) { // soil
    alb = vec3(0.2,0.14,0.09)*(0.75+0.35*n)*(0.9+0.1*fine); rough = 0.95; slope = vec2(n-0.5, fbm(p*3.0)-0.5)*0.5;
  } else if (bay == 5) { // ash bed with cooling embers
    alb = vec3(0.16,0.155,0.15)*(0.7+0.4*n); rough = 0.98;
    float ember = smoothstep(0.985, 1.0, vnoise(p*14.0)) * (0.5+0.5*sin(uTime*2.0+h21(floor(p*14.0))*20.0));
    alb += vec3(1.6,0.45,0.08)*ember*0.6;
  } else if (bay == 6) { // dry grass ground
    alb = mix(vec3(0.26,0.25,0.1), vec3(0.42,0.36,0.16), n)*(0.85+0.15*fine); rough = 0.9;
  } else { // timber deck: planks along the bay's axis
    float ang = (float(bay)+0.5)*uBayAngle; vec2 ax = vec2(sin(ang), cos(ang)); vec2 tg = vec2(ax.y, -ax.x);
    float u = dot(p, tg)*4.0; float plank = floor(u); float seam = smoothstep(0.0, 0.05, fract(u)) * smoothstep(1.0, 0.95, fract(u));
    float grain = fbm(vec2(dot(p,ax)*1.5 + plank*13.0, fract(u)*3.0));
    alb = vec3(0.36,0.23,0.13)*(0.65+0.5*grain)*(0.85+0.15*h21(vec2(plank)))*mix(0.4,1.0,seam); rough = 0.72;
  }
  // curbs between bays
  float a = atan(p.x,p.y); if (a<0.0) a+=6.2831853; float m = mod(a, uBayAngle); float curb = smoothstep(0.05/r, 0.0, min(m, uBayAngle-m));
  alb = mix(alb, vec3(0.3,0.3,0.31), curb); rough = mix(rough, 0.8, curb);
}
`;

export class Arena {
  constructor(renderer, scene) {
    this.scene = scene;
    this.renderer = renderer;
    this.stateData = new Uint8Array(GRID * GRID * 4);
    this.stateTex = new THREE.DataTexture(this.stateData, GRID, GRID, THREE.RGBAFormat);
    this.stateTex.magFilter = this.stateTex.minFilter = THREE.LinearFilter;
    this.stateTex.needsUpdate = true;
    this._buildLights();
    this._buildFloor();
    this._buildHall();
    this._buildGrass();
  }

  async loadEnvironment(url) {
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    const hdr = await new HDRLoader().loadAsync(url);
    const env = pmrem.fromEquirectangular(hdr).texture;
    hdr.dispose(); pmrem.dispose();
    this.scene.environment = env;
    this.scene.environmentIntensity = 0.3;
    return env;
  }

  _buildLights() {
    const s = this.scene;
    s.background = new THREE.Color(0x07090c);
    // a dim graded sky dome: slate at the horizon, near black overhead, so silhouettes read against it
    const dome = new THREE.Mesh(new THREE.SphereGeometry(60, 32, 16), new THREE.ShaderMaterial({
      side: THREE.BackSide, depthWrite: false, fog: false,
      vertexShader: 'varying vec3 vD; void main(){ vD = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
      fragmentShader: 'varying vec3 vD; void main(){ float h = clamp(vD.y, -0.2, 1.0); vec3 c = mix(vec3(0.075,0.085,0.1), vec3(0.012,0.014,0.02), smoothstep(-0.02, 0.45, h)); c += vec3(0.09,0.05,0.025) * exp(-abs(h - 0.02) * 18.0) * 0.6; gl_FragColor = vec4(c, 1.0); }'
    }));
    dome.renderOrder = -10;
    s.add(dome);
    s.fog = new THREE.FogExp2(0x07090c, 0.034);
    const hemi = new THREE.HemisphereLight(0x8fa6c4, 0x1b1410, 0.22);
    s.add(hemi);
    const key = new THREE.DirectionalLight(0xffe3c2, 1.9);
    key.position.set(-6, 11, -4);
    key.castShadow = true;
    key.shadow.mapSize.set(2048, 2048);
    const c = key.shadow.camera; c.left = c.bottom = -9; c.right = c.top = 9; c.near = 2; c.far = 30;
    key.shadow.bias = -0.0004; key.shadow.normalBias = 0.02;
    s.add(key);
    this.key = key;
    const rim = new THREE.SpotLight(0x7fb4ff, 34, 30, 0.6, 0.6, 1.6);
    rim.position.set(7, 6, 8); rim.target.position.set(0, 1, 0);
    s.add(rim, rim.target);
    const fill = new THREE.PointLight(0xffb27a, 6, 14, 2);
    fill.position.set(0, 3.2, -5);
    s.add(fill);
  }

  _buildFloor() {
    const geo = new THREE.CircleGeometry(ARENA_RADIUS + 0.6, 160, 0, Math.PI * 2);
    geo.rotateX(-Math.PI / 2);
    const mat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.8, metalness: 0 });
    const uniforms = { uState: { value: this.stateTex }, uTime: { value: 0 }, uBayAngle: { value: BAY_ANGLE }, uDuel: { value: DUEL_RADIUS }, uExtent: { value: EXTENT } };
    mat.onBeforeCompile = (sh) => {
      Object.assign(sh.uniforms, uniforms);
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vWorld;')
        .replace('#include <worldpos_vertex>', '#include <worldpos_vertex>\nvWorld = (modelMatrix * vec4(transformed,1.0)).xyz;');
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nuniform float uExtent;\n' + FLOOR_CHUNK)
        .replace('#include <map_fragment>', `
          vec3 alb; float rgh; vec2 slope; float mtl; floorSurface(vWorld.xz, alb, rgh, slope, mtl);
          vec4 st = texture2D(uState, vWorld.xz / uExtent + 0.5);
          float wet = st.r, frost = st.g, char = st.b, worn = st.a;
          alb *= mix(1.0, 0.55, wet);                           // water darkens porous ground
          alb = mix(alb, vec3(0.82,0.88,0.95), frost*0.85);    // frost / snow cover
          alb = mix(alb, vec3(0.035,0.03,0.028), char);        // scorch
          alb *= 1.0 - worn*0.18;
          diffuseColor.rgb *= alb;`)
        .replace('#include <roughnessmap_fragment>', `float roughnessFactor = max(0.14, mix(rgh, 0.16, wet*0.9)); roughnessFactor = mix(roughnessFactor, 0.35, frost*0.5); roughnessFactor = mix(roughnessFactor, 1.0, char*0.7);`)
        .replace('#include <metalnessmap_fragment>', 'float metalnessFactor = mtl;')
        .replace('#include <normal_fragment_maps>', `
          vec3 tb = normalize(cross(normal, vec3(0.0,0.0,1.0))); vec3 bt = normalize(cross(normal, tb));
          normal = normalize(normal + (tb * slope.x + bt * slope.y) * (1.0 - wet*0.7));`)
        // glossy water and ice must not turn a grazing sun or rim light into a bloom bomb
        .replace('#include <aomap_fragment>', `#include <aomap_fragment>
          reflectedLight.indirectSpecular = min(reflectedLight.indirectSpecular, vec3(0.35));
          reflectedLight.directSpecular = min(reflectedLight.directSpecular, vec3(0.45));`);
    };
    this.floorUniforms = uniforms;
    const floor = new THREE.Mesh(geo, mat);
    floor.receiveShadow = true;
    this.scene.add(floor);
    this.floor = floor;
  }

  _buildHall() {
    // A low perimeter wall with recessed light strips; the lab reads as a place, not a void.
    const wallMat = new THREE.MeshStandardMaterial({ color: 0x1a1d22, roughness: 0.6, metalness: 0.35 });
    const ring = new THREE.Mesh(new THREE.CylinderGeometry(ARENA_RADIUS + 0.9, ARENA_RADIUS + 0.9, 1.1, 128, 1, true), wallMat);
    ring.position.y = 0.55; ring.material.side = THREE.BackSide;
    this.scene.add(ring);
    const cap = new THREE.Mesh(new THREE.RingGeometry(ARENA_RADIUS + 0.6, ARENA_RADIUS + 0.95, 128), new THREE.MeshStandardMaterial({ color: 0x2a2e35, roughness: 0.5, metalness: 0.6 }));
    cap.rotation.x = -Math.PI / 2; cap.position.y = 1.1;
    this.scene.add(cap);
    const strip = new THREE.Mesh(new THREE.TorusGeometry(ARENA_RADIUS + 0.85, 0.018, 6, 256), new THREE.MeshBasicMaterial({ color: new THREE.Color(0.9, 0.62, 0.3).multiplyScalar(3) }));
    strip.rotation.x = Math.PI / 2; strip.position.y = 0.92;
    this.scene.add(strip);
    // Bay plinths: a small engraved marker per bay, readable from the duel floor.
    const plinthMat = new THREE.MeshStandardMaterial({ color: 0x2b2f36, roughness: 0.45, metalness: 0.7 });
    BAYS.forEach((b, i) => {
      const a = (i + 0.5) * BAY_ANGLE;
      const m = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.06, 0.18), plinthMat);
      m.position.set(Math.sin(a) * (DUEL_RADIUS + 0.35), 0.03, Math.cos(a) * (DUEL_RADIUS + 0.35));
      m.rotation.y = a;
      m.receiveShadow = true;
      this.scene.add(m);
    });
    // Columns outside the ring give parallax and catch the rim light.
    const colGeo = new THREE.CylinderGeometry(0.32, 0.38, 9, 18);
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2 + 0.13;
      const c = new THREE.Mesh(colGeo, wallMat);
      c.position.set(Math.sin(a) * (ARENA_RADIUS + 3.2), 4.5, Math.cos(a) * (ARENA_RADIUS + 3.2));
      this.scene.add(c);
    }
  }

  _buildGrass() {
    // Real blades in the grass bay (instanced), so burning-spread has something to burn.
    const i = BAYS.findIndex((b) => b.id === 'grass');
    const blade = new THREE.PlaneGeometry(0.035, 0.32, 1, 3);
    blade.translate(0, 0.16, 0);
    const pos = blade.attributes.position;
    for (let k = 0; k < pos.count; k++) { const y = pos.getY(k); pos.setX(k, pos.getX(k) * (1 - y / 0.34)); }
    const mat = new THREE.MeshStandardMaterial({ color: 0x8a7a3a, roughness: 0.8, side: THREE.DoubleSide });
    mat.onBeforeCompile = (sh) => {
      sh.uniforms.uTime = this.floorUniforms.uTime; sh.uniforms.uState = this.floorUniforms.uState; sh.uniforms.uExtent = this.floorUniforms.uExtent;
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nuniform float uTime; uniform sampler2D uState; uniform float uExtent; varying float vChar; varying float vH;')
        .replace('#include <begin_vertex>', `#include <begin_vertex>
          vec4 wp = instanceMatrix * vec4(0.0,0.0,0.0,1.0);
          vec4 st = texture2D(uState, wp.xz / uExtent + 0.5);
          float burnt = st.b; vChar = burnt; vH = position.y / 0.32;
          transformed.y *= 1.0 - burnt*0.75 - st.a*0.5;
          transformed.x += sin(uTime*1.7 + wp.x*1.3 + wp.z) * 0.04 * vH * vH;`);
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vChar; varying float vH;')
        .replace('#include <map_fragment>', '#include <map_fragment>\n diffuseColor.rgb = mix(diffuseColor.rgb * (0.45 + 0.7*vH), vec3(0.04,0.035,0.03), vChar);');
    };
    const N = 5200;
    const mesh = new THREE.InstancedMesh(blade, mat, N);
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), s = new THREE.Vector3();
    let n = 0, seed = 7;
    const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    while (n < N) {
      const r = DUEL_RADIUS + 0.4 + rnd() * (ARENA_RADIUS - DUEL_RADIUS - 0.6);
      const a = (i + 0.06 + rnd() * 0.88) * BAY_ANGLE;
      q.setFromEuler(new THREE.Euler((rnd() - 0.5) * 0.4, rnd() * Math.PI, (rnd() - 0.5) * 0.4));
      s.set(1, 0.6 + rnd() * 0.9, 1);
      m.compose(new THREE.Vector3(Math.sin(a) * r, 0, Math.cos(a) * r), q, s);
      mesh.setMatrixAt(n++, m);
    }
    mesh.receiveShadow = true;
    this.scene.add(mesh);
  }

  /** Mirror the Biome Triad surface cells into the floor state texture. */
  syncSurface(surface) {
    const d = this.stateData;
    const a = surface.ambient;
    for (let y = 0; y < GRID; y++) {
      for (let x = 0; x < GRID; x++) {
        const wx = (x + 0.5) / GRID * EXTENT - EXTENT / 2, wz = (y + 0.5) / GRID * EXTENT - EXTENT / 2;
        const c = surface.peek(wx, wz) ?? a;
        const i = (y * GRID + x) * 4;
        d[i] = Math.min(255, c.wetness * 255);
        d[i + 1] = Math.min(255, Math.max(c.snow * 0.8, c.ice) * 255 * (c.material === 'snow' || c.material === 'ice' ? 0.2 : 1));
        d[i + 2] = Math.min(255, Math.max(c.scorch, c.burn * 0.8) * 255);
        d[i + 3] = Math.min(255, (1 - c.integrity) * 255);
      }
    }
    this.stateTex.needsUpdate = true;
  }

  update(time) { this.floorUniforms.uTime.value = time; }
}
