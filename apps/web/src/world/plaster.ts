import * as THREE from 'three';
import { addBakedLight } from './bakedLight.ts';
import { FLOOR } from './facades.ts';
import { levelled, metresPerTile, scan, scanNormals } from './textures.ts';

/** How a wall is clad. `plain` render has a ledge at every floor and streaks below it; `stained` has none, so its streaks run all the way. */
export const FINISH = { plain: 0, stone: 1, brick: 2, panels: 3, stained: 4, strips: 5 } as const;
export type Finish = keyof typeof FINISH;
/** Every geometry drawn with `plasterMaterial` needs this. */
export function finish<G extends THREE.BufferGeometry>(g: G, kind: Finish = 'plain'): G {
  g.setAttribute('finish', new THREE.BufferAttribute(new Float32Array(g.getAttribute('position').count).fill(FINISH[kind]), 1));
  return g;
}

/** Plaster measured in world metres, with splashed earth at the foot of the wall and faint streaks under every ledge. For geometry baked into world space, with `lightUvs`. */
export function plasterMaterial(high: boolean) {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.93 });
  m.customProgramCacheKey = () => `kit-plaster-${high}`;
  if (high) {
    m.normalMap = scanNormals('plaster');
    m.normalScale.set(0.5, 0.5);
  }
  m.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, { plaster: { value: scan('plaster') }, level: { value: levelled('plaster') }, earth: { value: new THREE.Color('#8f7657') } });
    const tile = metresPerTile('plaster').toFixed(2);
    shader.vertexShader = `attribute float finish; varying float vFinish; varying vec3 vPlace; varying float vUpright; varying vec2 vMetres;\n${shader.vertexShader
      .replace('#include <uv_vertex>', `#include <uv_vertex>
      vUpright = 1.0 - abs( normal.y );
      vMetres = vUpright > 0.3 ? vec2( dot( position.xz, normalize( vec2( normal.z, -normal.x ) ) ), position.y ) : position.xz;${high ? `\nvNormalMapUv = vMetres / ${tile};` : ''}`)
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvPlace = position; vFinish = finish;')}`;
    shader.fragmentShader = `varying float vFinish; varying vec3 vPlace; varying float vUpright; varying vec2 vMetres; uniform sampler2D plaster; uniform vec3 level; uniform vec3 earth;
      // Joints of a course of blocks, \`size\` metres each: a dark line with the light catching its lower lip. They fade before they alias.
      float joints( vec2 size, float stagger, float width ) {
        vec2 q = vMetres / size;
        q.x += stagger * floor( q.y );
        vec2 d = fract( q ) * size, w = fwidth( vMetres );
        float show = 1.0 - smoothstep( 0.15, 0.6, max( w.x / size.x, w.y / size.y ) );
        float line = max( 1.0 - smoothstep( width, width + w.y, d.y ), 1.0 - smoothstep( width, width + w.x, d.x ) );
        float lip = 1.0 - smoothstep( width, width + w.y, size.y - d.y );
        return 1.0 + show * ( 0.07 * lip - 0.38 * line );
      }\n${shader.fragmentShader.replace('#include <color_fragment>', `#include <color_fragment>
      vec2 q = vMetres / ${tile};
      vec3 grain = texture2D( plaster, q ).rgb * level, broad = texture2D( plaster, q.yx * 0.17 ).rgb * level;
      diffuseColor.rgb *= mix( vec3( 1.0 ), grain, 0.5 ) * mix( vec3( 1.0 ), broad, 0.35 );
      float patchy = broad.g - 1.0, streak = texture2D( plaster, vec2( vMetres.x * 0.9, vMetres.y * 0.045 ) ).g * level.g - 1.0;
      float below = fract( vPlace.y / ${FLOOR.toFixed(1)} + 0.02 ); // 1 just under a ledge
      float drip = vFinish > 0.5 ? 0.3 + patchy : smoothstep( 0.55, 1.0, below );
      diffuseColor.rgb *= 1.0 - vUpright * drip * clamp( 0.05 + streak * 0.8, 0.0, 0.15 );
      if ( vUpright > 0.3 ) {
        if ( vFinish > 0.5 && vFinish < 1.5 ) diffuseColor.rgb *= joints( vec2( 1.9, 0.3 ), 0.37, 0.016 );
        else if ( vFinish > 1.5 && vFinish < 2.5 ) diffuseColor.rgb *= joints( vec2( 0.9, 0.3 ), 0.5, 0.014 );
        else if ( vFinish > 2.5 && vFinish < 3.5 ) diffuseColor.rgb *= joints( vec2( 3.2, 3.6 ), 0.0, 0.03 );
        else if ( vFinish > 4.5 ) diffuseColor.rgb *= joints( vec2( 3.6, 0.16 ), 0.5, 0.014 );
      }
      diffuseColor.rgb = mix( diffuseColor.rgb, earth, vUpright * 0.25 * smoothstep( 0.75, 0.0, vPlace.y + patchy * 1.6 ) );`)}`;
    addBakedLight(shader, 'wall');
  };
  return m;
}
