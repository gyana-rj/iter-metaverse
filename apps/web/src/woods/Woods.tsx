import { useGLTF } from '@react-three/drei';
import { type ReactNode, Suspense, useEffect } from 'react';
import { get, set, toast, isDark, useStore } from '../store.ts';
import { ModelBoundary } from '../world/HeroGate.tsx';
import { picture } from './air.ts';
import { Air, Fireflies, Needles, Sheets } from './Air.tsx';
import { Heaven, Ridges } from './Far.tsx';
import { Flora, URL, loadSheets } from './Flora.tsx';
import { Campsite, Firelight } from '../camp/Campsite.tsx';
import { Beasts } from './Beasts.tsx';
import { Hunters } from './Hunters.tsx';
import { Lanterns } from './Lanterns.tsx';
import { OldLanterns } from './OldLanterns.tsx';
import { Scares } from './Scares.tsx';
import { Terrain } from './Terrain.tsx';

/** The trees are only ever made in Blender, so without them there is still ground, path and fog, and a word about it. */
function Bare() {
  const woods = useStore((s) => s.woods);
  useEffect(() => {
    if (!woods) return;
    set({ woodsReady: true });
    toast('The trees could not be loaded. Check your connection and reload the page to see them.', 7000);
  }, [woods]);
  return null;
}
const Try = ({ fallback = null, children }: { fallback?: ReactNode; children: ReactNode }) => <ModelBoundary fallback={fallback}><Suspense fallback={null}>{children}</Suspense></ModelBoundary>;

/** Someone who arrived without passing the gate is asked here; until they answer, nothing scary happens. */
function Ask() {
  useEffect(() => { if (!get().courage && !get().owner?.look && get().modal === 'none') set({ modal: 'gate' }); }, []);
  return null;
}

/** Everything of The Woods. Loaded on demand; only drawn while you are there. */
export default function Woods() {
  const woods = useStore((s) => s.woods), scary = useStore((s) => s.courage === 'scary'), quality = useStore((s) => s.quality), evening = useStore(isDark), low = quality === 'low';
  useEffect(() => {
    useGLTF.preload(URL, false, false);
    loadSheets().catch(() => {});
    picture('woods-ridge').catch(() => {});
  }, []);
  return (
    <group visible={woods}>
      <Terrain />
      <Try fallback={<Bare />}><Flora /></Try>
      {woods && <>
        <Ask />
        <Air />
        <Heaven />
        <Try><Ridges /></Try>
        <Try><Lanterns /></Try>
        <Try><OldLanterns /></Try>
        <Try><Beasts /></Try>
        {scary && <Try><Hunters /></Try>}
        <Try><Scares /></Try>
        <Firelight />
        <Try><Campsite /></Try>
        {!low && <Sheets count={quality === 'high' ? 30 : 12} />}
        {!low && <Needles />}
        {evening && <Fireflies />}
      </>}
    </group>
  );
}
