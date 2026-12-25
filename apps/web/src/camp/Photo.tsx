import { useFrame } from '@react-three/fiber';
import { useRef } from 'react';
import * as THREE from 'three';
import { CAMP, atCamp } from '@iter/shared';
import { sfx } from '../audio.ts';
import { me } from '../net.ts';
import { get, set, isDark } from '../store.ts';
import { LENS, photoIn } from './state.ts';

const W = 1600, H = 900;

/** Takes the group photo when its time comes: everyone at the camp draws the same view and keeps their own copy. */
export function PhotoBooth() {
  const due = useRef(false);
  useFrame(({ gl, scene, size }) => {
    const left = photoIn();
    if (left > 0) { if (!due.current) sfx.photo(); due.current = true; }
    if (left > 60 || !due.current) return;
    due.current = false;
    if (!atCamp(me) || !get().woods) return;
    const camera = new THREE.PerspectiveCamera(58, W / H, 0.1, 300);
    camera.position.set(LENS.x, LENS.y, LENS.z);
    camera.lookAt(CAMP.x + 0.35, CAMP.y + 0.72, CAMP.z + 0.35);
    camera.updateMatrixWorld();
    // Name tags carry their own mark; speech and reactions never belong in a photo.
    const signs: THREE.Object3D[] = [];
    scene.traverseVisible((x) => { if ((x as THREE.Sprite).isSprite) signs.push(x); });
    const tags = signs.filter((s) => s.name === 'nameplate'), was = tags.map((s) => [s.scale.clone(), s.position.y] as const);
    // Every name the same small size, whoever sits closest.
    scene.traverse((x) => { if (x.name === 'nameplate' && !tags.includes(x) && x.parent!.position.y > -50 && atCamp(x.parent!.position)) { tags.push(x); signs.push(x); was.push([x.scale.clone(), x.position.y]); } });
    for (const s of tags) {
      const h = (s.parent!.position.distanceTo(camera.position) * 2 * Math.tan(THREE.MathUtils.degToRad(29)) * 30) / H;
      s.scale.set((h * s.scale.x) / s.scale.y, h, 1);
      s.position.y = s.userData.foot;
    }
    const ratio = gl.getPixelRatio(), shot = (named: boolean) => {
      for (const s of signs) s.visible = named && s.name === 'nameplate';
      gl.setRenderTarget(null);
      gl.render(scene, camera);
      const c = document.createElement('canvas');
      c.width = W;
      c.height = H;
      c.getContext('2d')!.drawImage(gl.domElement, 0, 0);
      return c.toDataURL('image/jpeg', 0.92);
    };
    const bright = gl.toneMappingExposure;
    gl.toneMappingExposure = bright * (isDark(get()) ? 1.3 : 1.1); // the ones in front sit with the fire behind them
    gl.setPixelRatio(1);
    gl.setSize(W, H, false);
    const photo = { plain: shot(false), named: shot(true) };
    for (const s of signs) s.visible = true;
    tags.forEach((s, i) => { s.scale.copy(was[i]![0]); s.position.y = was[i]![1]; });
    gl.toneMappingExposure = bright;
    gl.setPixelRatio(ratio);
    gl.setSize(size.width, size.height, false);
    sfx.shutter();
    set({ photo, modal: 'photo' });
  });
  return null;
}
