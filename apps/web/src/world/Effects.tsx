import { Bloom, EffectComposer, LUT, N8AO, SMAA, ToneMapping, Vignette } from '@react-three/postprocessing';
import { ToneMappingMode } from 'postprocessing';
import { lut } from './grading.ts';

/** High preset only. Loaded on demand, so phones never download it. `msaa` is off on machines that cannot afford it together with ambient occlusion. */
export default function Effects({ msaa }: { msaa: boolean }) {
  return (
    <EffectComposer multisampling={msaa ? 4 : 0}>
      <N8AO halfRes aoRadius={1.8} distanceFalloff={1} intensity={2.2} quality="low" />
      {/* Sunlit white walls reach about 1.3, so only light fittings and relics get past this. */}
      <Bloom mipmapBlur luminanceThreshold={1.6} luminanceSmoothing={0.2} intensity={0.55} radius={0.7} />
      <ToneMapping mode={ToneMappingMode.ACES_FILMIC} />
      <LUT lut={lut} />
      <Vignette offset={0.25} darkness={0.42} />
      {msaa ? <></> : <SMAA />}
    </EffectComposer>
  );
}
