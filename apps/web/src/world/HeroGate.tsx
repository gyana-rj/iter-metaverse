import { useGLTF } from '@react-three/drei';
import { useFrame } from '@react-three/fiber';
import { Component, type ReactNode, Suspense } from 'react';
import type { Mesh, MeshStandardMaterial } from 'three';
import { useStore } from '../store.ts';
import { LAMP_GLOW } from './facades.ts';

/** Built by assets/blender/main_gate.py, one mesh per material. */
const URL = `${import.meta.env.BASE_URL}models/main-gate.glb`;

const GLASS_REFLECTION = 1.7; // other materials ignore it: they have no map of their own
/** Emissive colour, then strength by day and in the evening. */
const GLOW: Record<string, readonly [string, number, number]> = {
  gate_glass: ['#2f6fd0', 0, 0.35],
  gate_light: ['#ffc67a', 0.4, LAMP_GLOW],
};

export function HeroGate() {
  const evening = useStore((s) => s.evening);
  const { nodes } = useGLTF(URL, false, false); // no Draco or Meshopt: drei would fetch the decoder from a CDN
  const glass = (nodes.gate_glass as Mesh).material as MeshStandardMaterial;
  // The scene dims its reflections for walls and grass. Holding the map itself lets the glass show them in full.
  useFrame(({ scene }) => { glass.envMap = scene.environment; });
  return Object.values(nodes).filter((n): n is Mesh => 'isMesh' in n).map((m) => {
    const [emissive, day, dusk] = GLOW[m.name] ?? ['#000000', 0, 0];
    return (
      <mesh key={m.name} geometry={m.geometry} castShadow receiveShadow>
        <primitive object={m.material} attach="material" emissive={emissive} emissiveIntensity={evening ? dusk : day} envMapIntensity={GLASS_REFLECTION} />
      </mesh>
    );
  });
}

/** Shows `fallback` if the model cannot be loaded. */
export class ModelBoundary extends Component<{ fallback: ReactNode; children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  render() { return this.state.failed ? this.props.fallback : this.props.children; }
}

/** Shows `plain` until the model has loaded, and for good if it cannot. */
export const Loaded = ({ plain, children }: { plain: ReactNode; children: ReactNode }) => <ModelBoundary fallback={plain}><Suspense fallback={plain}>{children}</Suspense></ModelBoundary>;
