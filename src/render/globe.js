import * as THREE from '../../vendor/three.module.min.js';
import { BIOMES } from '../sim/biomes.js';
import { RADIUS_KM } from '../sim/planet.js';

export const ELEV_EXAGGERATION = 10;
const RIVER = new THREE.Color(0x3a7bd5), tmp = new THREE.Color();
export const surfaceRadius = (elevM) => 1 + elevM * ELEV_EXAGGERATION / (RADIUS_KM * 1000);

// One vertex per cell: position displaced by elevation, colour from biome (rivers tinted blue).
export function createGlobe(grid, planet) {
  const { count, pos, tris } = grid;
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(3 * count), 3));
  geo.setAttribute('color', new THREE.BufferAttribute(new Float32Array(3 * count), 3));
  geo.setIndex(new THREE.BufferAttribute(tris, 1));
  const P = geo.attributes.position, C = geo.attributes.color;

  const write = (i, elev, biome, river) => {
    const r = elev >= 0 ? Math.max(surfaceRadius(elev), 1.001) : Math.min(surfaceRadius(elev), 0.998); // keep clear of the faceted water sphere
    P.setXYZ(i, pos[3 * i] * r, pos[3 * i + 1] * r, pos[3 * i + 2] * r);
    tmp.setHex(BIOMES[biome].color);
    if (river) tmp.lerp(RIVER, 0.6);
    C.setXYZ(i, tmp.r, tmp.g, tmp.b);
  };
  for (let i = 0; i < count; i++) write(i, planet.elevation[i], planet.biome[i], planet.river[i]);
  geo.computeVertexNormals();
  geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(), surfaceRadius(8000) + 0.01); // fixed: edits can raise peaks up to 8000 m

  const mesh = new THREE.Mesh(geo, new THREE.MeshLambertMaterial({ vertexColors: true }));
  return {
    mesh,
    // msg: a worker 'cells' message (values are for msg.ids, in order).
    update(msg) {
      msg.ids.forEach((id, j) => write(id, msg.elevation[j], msg.biome[j], msg.river[j]));
      P.needsUpdate = true; C.needsUpdate = true;
      geo.computeVertexNormals(); // shortcut: recomputes all normals per edit (~ms at 41k cells); go incremental if k=128 edits stutter
    },
    dispose() { geo.dispose(); mesh.material.dispose(); },
  };
}
