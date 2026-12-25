import type { Profile } from '@iter/shared';
import { Canvas, useFrame } from '@react-three/fiber';
import { useMemo } from 'react';
import type { Body } from '../net.ts';
import { Student } from '../players/Avatar.tsx';

const SPIN = 0.7; // radians a second

const standing = (yaw: number): Body => ({ x: 0, y: 0, z: 0, yaw, anim: 0, emote: 0, emoteUntil: 0, kickAt: -Infinity, levelAt: -Infinity, riding: false, lantern: false });

function Turntable({ color, hair, skin }: Pick<Profile, 'color' | 'hair' | 'skin'>) {
  const body = useMemo(() => standing(0.4), []);
  const outfit = useMemo(() => ({ id: 0, look: {}, color, hair, skin }), [color, hair, skin]);
  useFrame((_, dt) => { body.yaw += Math.min(dt, 0.1) * SPIN; }, -1);
  return <Student outfit={outfit} body={body} />;
}

/** The student you are about to be, turning slowly. */
export function StudentPreview(props: Pick<Profile, 'color' | 'hair' | 'skin'>) {
  return (
    <div className="h-56 overflow-hidden rounded-xl bg-white/10" role="img" aria-label="Preview of your student">
      <Canvas dpr={[1, 2]} camera={{ fov: 28, position: [0, 1.15, 4.1] }} onCreated={({ camera }) => camera.lookAt(0, 0.86, 0)}>
        <hemisphereLight args={['#dfe9f5', '#8b7d68', 1.6]} />
        <directionalLight position={[-2, 3, 3]} intensity={2.6} color="#ffe2bd" />
        <Turntable {...props} />
      </Canvas>
    </div>
  );
}

/** The same student's head and shoulders, for an ID card. */
export function Portrait({ color, hair, skin }: Pick<Profile, 'color' | 'hair' | 'skin'>) {
  const body = useMemo(() => standing(0), []), outfit = useMemo(() => ({ id: 0, look: {}, color, hair, skin }), [color, hair, skin]);
  return (
    <div className="h-28 overflow-hidden rounded-md bg-[#c9d6e6]" role="img" aria-label="Picture of the student">
      <Canvas dpr={[1, 2]} camera={{ fov: 20, position: [0, 1.52, 1.75] }} onCreated={({ camera }) => camera.lookAt(0, 1.5, 0)}>
        <hemisphereLight args={['#ffffff', '#a89a86', 2]} />
        <directionalLight position={[-1, 2, 3]} intensity={1.8} />
        <Student outfit={outfit} body={body} />
      </Canvas>
    </div>
  );
}
