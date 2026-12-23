import { ZONES, type Zone } from './campusLayout.ts';
import { PITCH, fromPitch } from './pitch.ts';

const [fx, fz] = fromPitch(0, PITCH.d / 2 - 3);
/** Everywhere fast travel can go: the map's own zones plus the places games start. */
export const TRAVEL: readonly Zone[] = [
  ...ZONES.filter((z) => z.travel),
  { id: 'futsal', label: 'FUTSAL', x: fx, z: fz, yaw: PITCH.yaw, markerHeight: 9, travel: true },
];
