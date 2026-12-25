import * as THREE from 'three';
import { addMist, air, swap } from './air.ts';

/** Distances from the camera, in metres, over which a level fades in and out. A coarse dot pattern does the fading, so nothing needs sorting. */
export type Band = readonly [inFrom: number, inTo: number, outFrom: number, outTo: number];
export interface Sheets { leaves: THREE.Texture; bark: THREE.Texture; barkNormal: THREE.Texture; far: THREE.Texture }

/**
 * One material for every model of the woods. Its picture position says what a surface is: x from 2 up is bark, below that the leaf sheet.
 * `cracks` adds the bark's relief, `sway` moves with the wind, and `card` is the flat far picture, which always faces the camera.
 */
export function woodsMaterial(sheets: Sheets, { cracks = false, sway = false, card = false }, band: { value: THREE.Vector4 }) {
  const m = new THREE.MeshLambertMaterial({ map: card ? sheets.far : sheets.leaves, vertexColors: true, side: THREE.DoubleSide, alphaTest: 0.4, ...(cracks && { normalMap: sheets.barkNormal, normalScale: new THREE.Vector2(1.5, 1.5) }) });
  m.customProgramCacheKey = () => `woods-${cracks}-${sway}-${card}`;
  m.onBeforeCompile = (shader) => {
    addMist(shader);
    Object.assign(shader.uniforms, { bark: { value: sheets.bark }, band, focus: air.focus, wind: air.time });
    shader.vertexShader = `varying float vAway; uniform float wind;\n${swap(shader.vertexShader, '#include <begin_vertex>', `#include <begin_vertex>
      #ifdef USE_INSTANCING
      vec3 root = instanceMatrix[ 3 ].xyz;
      vAway = distance( cameraPosition.xz, root.xz );
      ${card ? 'vec2 toCamera = normalize( cameraPosition.xz - root.xz );\ntransformed = vec3( toCamera.y * position.x, position.y, - toCamera.x * position.x );' : ''}
      ${sway ? `float high = position.y * position.y * 0.0007;
      transformed.x += sin( wind * 0.9 + root.x * 0.13 + root.z * 0.07 ) * high;
      transformed.z += cos( wind * 0.7 + root.z * 0.11 ) * high;
      if ( uv.x < 1.5 ) transformed += 0.022 * sin( wind * vec3( 2.1, 1.7, 2.4 ) + position.zxy * 3.1 + root.x );` : ''}
      #endif`)}`;
    let f = shader.fragmentShader;
    f = swap(f, '#include <map_fragment>', card ? `
      vec4 texel = texture2D( map, vMapUv );
      vec2 dx = dFdx( vMapUv * 1024.0 ), dy = dFdy( vMapUv * 1024.0 );` : `
      vec4 texel = texture2D( map, vMapUv );
      vec2 dx = dFdx( vMapUv * 1024.0 ), dy = dFdy( vMapUv * 1024.0 );
      vec3 trunk = texture2D( bark, vMapUv ).rgb;
      isBark = step( 1.5, vMapUv.x );
      float bright = dot( trunk, vec3( 0.3, 0.6, 0.1 ) );
      trunk = mix( trunk, vec3( bright ), 0.4 ) * mix( 0.5, 2.9, smoothstep( 0.03, 0.17, bright ) ); // deeper cracks, paler plates
      texel = mix( texel, vec4( trunk, 1.0 ), isBark );`);
    f = swap(f, '#include <color_fragment>', `
      // Leaves thin out in the smaller copies of the picture; this keeps their cover.
      texel.a *= 1.0 + 0.28 * max( 0.0, 0.5 * log2( max( dot( dx, dx ), dot( dy, dy ) ) ) );
      diffuseColor *= texel;
      #include <color_fragment>
      float dots = fract( 52.9829189 * fract( dot( gl_FragCoord.xy, vec2( 0.06711056, 0.00583715 ) ) ) );
      if ( dots < 1.0 - smoothstep( band.x, band.y, vAway ) || dots > 1.0 - smoothstep( band.z, band.w, vAway ) + 0.001 ) discard;
      if ( vViewPosition.z < focus - 0.6 && dots > smoothstep( 0.35, 1.5, length( vViewPosition.xy ) + max( 0.0, vViewPosition.z - focus + 1.6 ) ) ) discard;`);
    // Both sides of a leaf are lit the same, and leaves let some light through.
    f = swap(f, '#include <normal_fragment_begin>', swap(THREE.ShaderChunk.normal_fragment_begin, 'gl_FrontFacing ? 1.0 : - 1.0', '1.0'));
    f = swap(f, '#include <lights_lambert_pars_fragment>', swap(THREE.ShaderChunk.lights_lambert_pars_fragment, 'saturate( dot( geometryNormal, directLight.direction ) )', 'mix( dot( geometryNormal, directLight.direction ) * 0.4 + 0.6, saturate( dot( geometryNormal, directLight.direction ) ), isBark )'));
    if (cracks) f = swap(f, '#include <normal_fragment_maps>', 'vec3 plainNormal = normal;\n#include <normal_fragment_maps>\nnormal = normalize( mix( plainNormal, normal, isBark ) );');
    shader.fragmentShader = `varying float vAway; uniform sampler2D bark; uniform vec4 band; uniform float focus; float isBark = 0.0;\n${f}`;
  };
  return m;
}
