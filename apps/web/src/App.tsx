import { PerformanceMonitor } from '@react-three/drei';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { Suspense, lazy, useEffect, useState } from 'react';
import { ACESFilmicToneMapping, SRGBColorSpace } from 'three';
import { Buses } from './bus/Buses.tsx';
import { Crowd } from './crowd/Crowd.tsx';
import { Futsal } from './game/Futsal.tsx';
import { Leaderboard } from './game/Leaderboard.tsx';
import { Noticeboard } from './game/Noticeboard.tsx';
import { FeeHall } from './fees/Hall.tsx';
import { Cards } from './gate/Cards.tsx';
import { MainGate } from './gate/MainGate.tsx';
import { Pointer } from './game/Pointer.tsx';
import { Racing } from './game/Racing.tsx';
import { Relics } from './game/Relics.tsx';
import { Powers } from './guardian/Powers.tsx';
import { Hud } from './hud/Hud.tsx';
import { JoinModal } from './hud/JoinModal.tsx';
import { listenKeyboard } from './input.ts';
import { me } from './net.ts';
import { LocalPlayer, RemotePlayers } from './players/Players.tsx';
import { Shops } from './shops/Shops.tsx';
import { SlowPhone, Stats, showStats } from './speed.tsx';
import { useStore } from './store.ts';
import { FogFade, WoodsPlace } from './woods/Entrance.tsx';
import { Buildings } from './world/Buildings.tsx';
import { Courts } from './world/Courts.tsx';
import { Foliage } from './world/Foliage.tsx';
import { Ground } from './world/Ground.tsx';
import { BackGate, Garden, Gate } from './world/Landmarks.tsx';
import { Lighting } from './world/Lighting.tsx';
import { Markers } from './world/Markers.tsx';
import { Outside } from './world/Outside.tsx';
import { Props } from './world/Props.tsx';
import { Scatter } from './world/Scatter.tsx';
import { graphicsReady } from './world/textures.ts';

const Effects = lazy(() => import('./world/Effects.tsx'));

/** Dev only: lets the browser console (and scripts/shots.mjs) read draw calls and player position, step frames, or pin the camera with `view = [x, y, z, lookX, lookY, lookZ]`. */
const debug: { gl?: unknown; scene?: unknown; advance?: unknown; camera?: unknown; me: typeof me; view?: [number, number, number, number, number, number] } = { me };
function Debug() {
  const { gl, scene, advance, camera } = useThree();
  useEffect(() => { Object.assign(window, { __iter: Object.assign(debug, { gl, scene, advance, camera }) }); }, [gl, scene, advance, camera]);
  useFrame(({ camera }) => {
    if (!debug.view) return;
    const [x, y, z, lx, ly, lz] = debug.view;
    camera.position.set(x, y, z);
    camera.lookAt(lx, ly, lz);
  }, -0.5);
  return null;
}

export function App() {
  const quality = useStore((s) => s.quality), high = quality === 'high', woods = useStore((s) => s.woods);
  const [msaa, setMsaa] = useState(true);
  // A machine that had to give up multisampling cannot hold more than one pixel per point either.
  const max = Math.min(devicePixelRatio, quality === 'low' ? 0.75 : high && !msaa ? 1 : 1.5), min = Math.min(max, quality === 'low' ? 0.5 : 0.75);
  const [dpr, setDpr] = useState(max);
  useEffect(listenKeyboard, []);
  return (
    <main className="relative h-full">
      <Canvas onCreated={({ gl }) => graphicsReady(gl)} shadows="percentage" dpr={Math.min(dpr, max)} camera={{ fov: 55, near: 0.3, far: 900 }} gl={{ powerPreference: 'high-performance', toneMapping: ACESFilmicToneMapping, outputColorSpace: SRGBColorSpace }}>
        {/* Too slow: first trade multisampling for cheaper edge smoothing, then lower the resolution. */}
        <PerformanceMonitor key={`${quality}${high && msaa}`} factor={1} step={0.2} iterations={6} bounds={(hz) => (hz > 100 ? [55, 90] : [47, 58])}
          onDecline={() => high && setMsaa(false)}
          onChange={({ factor }) => { if (!high || !msaa) setDpr(Math.round((min + (max - min) * factor) * 4) / 4); }} />
        {!woods && <Lighting />}
        {/* Hidden and not unmounted, so coming back is instant. */}
        <group visible={!woods}>
          <Ground />
          <Buildings />
          <Courts />
          <Gate />
          <BackGate />
          <Garden />
          <Props />
          <Foliage />
          <Outside />
          {quality !== 'low' && <Scatter />}
          <Markers />
          <FeeHall />
          <Shops />
          <Noticeboard />
          <Leaderboard />
          <Relics />
          <Futsal />
          <Racing />
          <MainGate />
          <Buses />
          <Crowd />
        </group>
        <WoodsPlace />
        <Powers />
        <Pointer />
        <LocalPlayer />
        <RemotePlayers />
        <Cards />
        {high && <Suspense><Effects msaa={msaa} /></Suspense>}
        <SlowPhone />
        {showStats && <Stats />}
        {import.meta.env.DEV && <Debug />}
      </Canvas>
      <FogFade />
      <Hud />
      <JoinModal />
    </main>
  );
}
