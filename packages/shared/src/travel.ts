import { ZONES, type Zone } from './campusLayout.ts';
import { START } from './course.ts';
import { PITCH, fromPitch } from './pitch.ts';
import { BACK_GATE_STOP } from './woods.ts';

const [fx, fz] = fromPitch(0, PITCH.d / 2 - 3);
/** Everywhere fast travel can go: the map's own zones plus the places games start. */
export const TRAVEL: readonly Zone[] = [
  ...ZONES.filter((z) => z.travel),
  { id: 'futsal', label: 'FUTSAL', x: fx, z: fz, yaw: PITCH.yaw, markerHeight: 9, travel: true },
  { id: 'race-start', label: 'RACE START', ...START, yaw: START.yaw + Math.PI, markerHeight: 9, travel: true }, // zones face back at the visitor
  { id: 'back-gate', label: 'BACK GATE', ...BACK_GATE_STOP, markerHeight: 9, travel: true },
];
