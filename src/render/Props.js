import * as THREE from 'three';

/**
 * Lab props (the destructible targets). Built in code to the dimensions the
 * host uses for their collision capsule.
 */
function fluteColumn(r, h) {
  const pts = [];
  for (let i = 0; i <= 12; i++) { const y = (i / 12) * h; const bulge = 1 + 0.04 * Math.sin((i / 12) * Math.PI); pts.push(new THREE.Vector2(r * bulge, y)); }
  const g = new THREE.LatheGeometry(pts, 40);
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), z = p.getZ(i), y = p.getY(i);
    const a = Math.atan2(z, x);
    const flute = 1 - 0.05 * Math.pow(Math.abs(Math.cos(a * 8)), 6);
    const wear = 1 + 0.02 * Math.sin(a * 13 + y * 7) * Math.sin(y * 3.1);
    p.setXYZ(i, x * flute * wear, y, z * flute * wear);
  }
  g.computeVertexNormals();
  return g;
}

export class PropView {
  constructor(scene, prop) {
    this.scene = scene; this.prop = prop;
    this.group = new THREE.Group();
    this.group.position.set(...prop.position);
    const k = prop.kind;
    if (k === 'pillar') {
      const stone = new THREE.MeshStandardMaterial({ color: 0x8b857b, roughness: 0.82 });
      const col = new THREE.Mesh(fluteColumn(prop.radius * 0.92, prop.height - 0.3), stone); col.position.y = 0.15; this.group.add(col);
      for (const y of [0, prop.height - 0.15]) { const b = new THREE.Mesh(new THREE.CylinderGeometry(prop.radius * 1.2, prop.radius * 1.25, 0.15, 32), stone); b.position.y = y + 0.075; this.group.add(b); }
      this.mats = [stone];
    } else if (k === 'post') {
      const wood = new THREE.MeshStandardMaterial({ color: 0x7a5232, roughness: 0.75 });
      wood.onBeforeCompile = (sh) => {
        sh.uniforms.uChar = this.charU = { value: 0 }; sh.uniforms.uT = this.charT = { value: 0 };
        sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vO;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvO = position;');
        sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nuniform float uChar, uT; varying vec3 vO;\nfloat hh(vec2 p){return fract(sin(dot(p,vec2(41.3,289.1)))*43758.5);}')
          .replace('#include <map_fragment>', `#include <map_fragment>
            float grain = 0.75 + 0.25 * sin(vO.y * 60.0 + sin(atan(vO.z, vO.x) * 3.0) * 4.0);
            diffuseColor.rgb *= grain;
            float ch = smoothstep(0.0, 1.0, uChar * (1.2 - abs(vO.y - 1.1) * 0.4));
            float cracks = step(0.72, hh(floor(vec2(atan(vO.z, vO.x) * 6.0, vO.y * 14.0))));
            diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.03, 0.025, 0.02), ch);`)
          .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
            totalEmissiveRadiance += vec3(2.2, 0.6, 0.1) * ch * cracks * (0.6 + 0.4 * sin(uT * 7.0 + vO.y * 20.0)) * exp(-uT * 0.25);`);
      };
      const post = new THREE.Mesh(new THREE.CylinderGeometry(prop.radius, prop.radius * 1.08, prop.height, 20, 8), wood); post.position.y = prop.height / 2; this.group.add(post);
      const ring = new THREE.MeshStandardMaterial({ color: 0x3a3a3e, metalness: 0.9, roughness: 0.4 });
      for (const y of [0.35, prop.height - 0.3]) { const r = new THREE.Mesh(new THREE.TorusGeometry(prop.radius * 1.05, 0.015, 6, 24), ring); r.rotation.x = Math.PI / 2; r.position.y = y; this.group.add(r); }
      this.mats = [wood];
    } else if (k === 'cluster') {
      const mat = new THREE.MeshPhysicalMaterial({ color: 0xc8d8ff, roughness: 0.04, transmission: 0.7, thickness: 0.35, ior: 1.6, emissive: new THREE.Color(0.25, 0.32, 0.8), emissiveIntensity: 0.5, flatShading: true });
      let s = 3; const r = () => ((s = (s * 16807) % 2147483647) / 2147483647);
      for (let i = 0; i < 9; i++) {
        const h = 0.4 + r() * (prop.height - 0.4);
        const g = new THREE.CylinderGeometry(0.0, 0.07 + r() * 0.05, h, 6); g.translate(0, h / 2, 0);
        const m = new THREE.Mesh(g, mat);
        m.rotation.set((r() - 0.5) * 0.7, r() * 6, (r() - 0.5) * 0.7);
        m.position.set((r() - 0.5) * 0.25, 0, (r() - 0.5) * 0.25);
        m.castShadow = true;
        this.group.add(m);
      }
      const glow = new THREE.PointLight(0x7aa0ff, 3, 2.5, 2); glow.position.y = 0.6; this.group.add(glow);
      this.mats = [mat];
    } else if (k === 'wall') {
      const brick = new THREE.MeshStandardMaterial({ color: 0x75695d, roughness: 0.9 });
      for (let row = 0; row < 6; row++) for (let i = 0; i < 4; i++) {
        const b = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.4, 0.4), brick);
        b.position.set((i - 1.5) * 0.41 + (row % 2) * 0.2 - 0.1, 0.21 + row * 0.42, 0);
        b.castShadow = b.receiveShadow = true;
        this.group.add(b);
      }
      this.mats = [brick];
    }
    this.group.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
    scene.add(this.group);
  }

  break() { this.group.visible = false; }
  setChar(k, t) { if (this.charU) { this.charU.value = k; this.charT.value = t; } }
  dispose() { this.scene.remove(this.group); this.group.traverse((o) => { o.geometry?.dispose?.(); o.material?.dispose?.(); }); }
}
