import * as THREE from '../../vendor/three.module.min.js';
import { OrbitControls } from '../../vendor/OrbitControls.js';
import { createGlobe, surfaceRadius } from './globe.js';
import { cellAt } from '../sim/grid.js';
import { RADIUS_KM } from '../sim/planet.js';

const BG = 0x05070d;
const ATMOSPHERE = {
  uniforms: { color: { value: new THREE.Color(0x6fb0ff) } },
  vertexShader: `varying vec3 vN; varying vec3 vV;
    void main() { vec4 mv = modelViewMatrix * vec4(position, 1.0); vN = normalize(normalMatrix * normal); vV = normalize(-mv.xyz); gl_Position = projectionMatrix * mv; }`,
  fragmentShader: `uniform vec3 color; varying vec3 vN; varying vec3 vV;
    void main() { float f = pow(1.0 - abs(dot(vN, vV)), 3.0); gl_FragColor = vec4(color, f * 0.9); }`,
};

export function createScene(canvas) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  renderer.setClearColor(BG);
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(45, 1, 0.001, 20);
  camera.position.set(0, 0.6, 3);
  const sun = new THREE.DirectionalLight(0xffffff, 2.2);
  sun.position.set(1, 1, 2);
  camera.add(sun); // light follows the camera, so the side you look at is lit
  scene.add(camera, new THREE.AmbientLight(0xffffff, 0.9));

  const water = new THREE.Mesh(new THREE.SphereGeometry(1, 128, 64),
    new THREE.MeshPhongMaterial({ color: 0x1d4f91, transparent: true, opacity: 0.55, shininess: 60, depthWrite: false }));
  const air = new THREE.Mesh(new THREE.SphereGeometry(1.08, 64, 32),
    new THREE.ShaderMaterial({ ...ATMOSPHERE, transparent: true, blending: THREE.AdditiveBlending, side: THREE.BackSide, depthWrite: false }));
  scene.add(water, air);

  const controls = new OrbitControls(camera, canvas);
  Object.assign(controls, { enablePan: false, enableDamping: true, minDistance: surfaceRadius(8000) + 0.01, maxDistance: 4 });
  const altitude = () => camera.position.length() - 1; // above sea level
  const tuneSpeed = () => { const a = Math.min(1, altitude() - (controls.minDistance - 1)); controls.rotateSpeed = Math.max(0.02, a * 0.8); controls.zoomSpeed = Math.max(0.3, a); };

  let grid = null, planet = null, globe = null, lastCell = 0;
  const flashes = [];

  function resize() {
    const w = canvas.clientWidth, h = canvas.clientHeight;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
  }
  addEventListener('resize', resize);
  resize();

  const ray = new THREE.Raycaster(), ndc = new THREE.Vector2();
  function pick(clientX, clientY) {
    if (!grid) return null;
    const rect = canvas.getBoundingClientRect();
    ndc.set(((clientX - rect.left) / rect.width) * 2 - 1, -((clientY - rect.top) / rect.height) * 2 + 1);
    ray.setFromCamera(ndc, camera);
    // Terrain first (mountains stand up to 6% above sea level); water sphere for the sea.
    const hit = ray.intersectObjects([globe.mesh, water], false)[0];
    if (!hit) return null;
    const p = hit.point.normalize();
    return (lastCell = cellAt(grid, p.x, p.y, p.z, lastCell));
  }

  function flash(cell, color, ms, radiusKm = 40) {
    if (!grid) return;
    const n = new THREE.Vector3(grid.pos[3 * cell], grid.pos[3 * cell + 1], grid.pos[3 * cell + 2]);
    const ring = new THREE.Mesh(new THREE.RingGeometry(0.55, 1, 48),
      new THREE.MeshBasicMaterial({ color, transparent: true, side: THREE.DoubleSide, depthTest: false }));
    ring.position.copy(n).multiplyScalar(Math.max(1, surfaceRadius(planet.elevation[cell])) + 0.002);
    ring.lookAt(n.clone().multiplyScalar(2));
    ring.renderOrder = 10;
    scene.add(ring);
    flashes.push({ ring, start: performance.now(), ms, size: Math.max(radiusKm, 15) / RADIUS_KM });
  }

  renderer.setAnimationLoop(() => {
    const now = performance.now();
    for (let i = flashes.length - 1; i >= 0; i--) {
      const f = flashes[i], t = (now - f.start) / f.ms;
      if (t >= 1) { scene.remove(f.ring); f.ring.geometry.dispose(); f.ring.material.dispose(); flashes.splice(i, 1); continue; }
      f.ring.scale.setScalar(f.size * (0.3 + 0.9 * t));
      f.ring.material.opacity = 1 - t;
    }
    tuneSpeed();
    controls.update();
    renderer.render(scene, camera); // shortcut: renders every frame; render on demand if iPad battery drain matters
  });

  return {
    setWorld(g, p) {
      globe?.dispose(); if (globe) scene.remove(globe.mesh);
      grid = g; planet = p; lastCell = 0;
      globe = createGlobe(g, p);
      scene.add(globe.mesh);
    },
    // Keeps the main-thread planet copy in sync and redraws the changed cells.
    updateCells(msg) {
      msg.ids.forEach((id, j) => {
        for (const key of ['elevation', 'biome', 'river', 'temperature', 'rainfall']) planet[key][id] = msg[key][j];
      });
      globe.update(msg);
    },
    canvas,
    pick,
    // Screen position of a cell's surface (client px); stage 2 labels will reuse this.
    project(cell) {
      const r = Math.max(1, surfaceRadius(planet.elevation[cell])), rect = canvas.getBoundingClientRect();
      const v = new THREE.Vector3(grid.pos[3 * cell], grid.pos[3 * cell + 1], grid.pos[3 * cell + 2]).multiplyScalar(r).project(camera);
      return [rect.left + (v.x + 1) / 2 * rect.width, rect.top + (1 - v.y) / 2 * rect.height];
    },
    altitudeKm: () => altitude() * RADIUS_KM,
    flash,
  };
}
