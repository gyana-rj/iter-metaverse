import * as THREE from 'three';
import { box, merge, tint } from './geo.ts';

/** EV scooter facing +z, on its wheels at y = 0. `body` colours the panels. */
export const scooterGeometry = (body = '#f2f4f3') => merge([
  ...[-0.55, 0.55].map((z) => tint(new THREE.CylinderGeometry(0.22, 0.22, 0.12, 12).rotateZ(Math.PI / 2).translate(0, 0.22, z), '#1d2024')),
  tint(box(0.3, 0.12, 0.8, 0, 0.34, 0.05), '#e9eceb'), tint(box(0.32, 0.42, 0.6, 0, 0.58, -0.4), body), tint(box(0.33, 0.12, 0.6, 0, 0.6, -0.4), '#3a943c'),
  tint(box(0.28, 0.1, 0.72, 0, 0.84, -0.36), '#23262b'), tint(box(0.34, 0.75, 0.12).rotateX(-0.2).translate(0, 0.72, 0.42), body), tint(box(0.66, 0.06, 0.06, 0, 1.08, 0.36), '#23262b'),
]);
