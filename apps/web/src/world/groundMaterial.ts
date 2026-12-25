import * as THREE from 'three';
import { addBakedLight } from './bakedLight.ts';
import { ORIGIN, SIZE } from './groundMap.ts';
import { levelled, metresPerTile, scan, scanNormals } from './textures.ts';

const col = (c: string) => new THREE.Color(c);
/** What each surface adds to the shared ground shader. `m` is the ground map: r wear, g patches, b shade. */
const KINDS = {
  // Two scales of the same scan, turned against each other, hide the tile. About 15% is dry or bare, mostly along paths and roads.
  grass: { scan: 'grass', tint: '#66823f', body: `
    vec3 a = tint * mix( detail( p ), detail( turn * p * 0.43 ), 0.45 );
    vec3 straw = strawTint * dry( p );
    float ragged = ( lum( dry( p * 0.31 ) ) - 1.0 ) * 0.55 + ( lum( dry( p ) ) - 1.0 ) * 0.25;
    a = mix( a, straw, smoothstep( 0.62, 0.86, m.g + m.r * 0.75 + ragged * 0.5 - lush ) * 0.7 );
    vec3 earth = earthTint * dry( p * 0.8 );
    a = mix( a, earth, smoothstep( 0.34, 0.75, m.r + ragged - lush ) * 0.8 );` },
  road: { scan: 'concrete', tint: '#a9a196', body: `
    vec3 a = tint * mix( detail( p ), detail( turn * p * 0.37 ), 0.4 );
    // Slabs were poured on different days; joints are thin and half filled with dust.
    vec2 slab = vec2( vGroundUv.x * 2.0, vGroundUv.y );
    a *= 0.95 + 0.1 * fract( sin( dot( floor( slab ), vec2( 12.9, 78.2 ) ) ) * 43758.5 );
    vec2 edge = abs( fract( slab - 0.5 ) - 0.5 ) * vec2( 2.2, 4.4 ), wide = fwidth( slab ) * vec2( 2.2, 4.4 );
    float joint = max( 1.0 - smoothstep( 0.012, 0.03 + wide.x, edge.x ), 1.0 - smoothstep( 0.012, 0.03 + wide.y, edge.y ) );
    a *= 1.0 - joint * 0.34 * ( 1.0 - smoothstep( 0.04, 0.25, max( wide.x, wide.y ) ) );
    float ragged = ( lum( dry( p * 0.31 ) ) - 1.0 ) * 0.4;
    a = mix( a, earthTint * dry( p * 0.8 ), smoothstep( 0.22, 0.75, m.r + ragged ) * 0.6 );` },
  paver: { scan: 'paver', tint: '#a88a78', body: `
    vec3 a = mix( tint, greyTint, smoothstep( 0.4, 0.6, m.g ) ) * mix( vec3( 1.0 ), detail( p ), 0.8 );
    float ragged = ( lum( dry( p * 0.31 ) ) - 1.0 ) * 0.5;
    a = mix( a, earthTint * dry( p * 0.8 ), smoothstep( 0.35, 0.95, m.r + ragged ) * 0.55 );` },
} as const;
export type GroundKind = keyof typeof KINDS;

/**
 * A standard material coloured in world metres, so pieces that meet always line up.
 * `lush` holds back the dry patches; `tint` recolours the surface.
 */
export function groundMaterial(kind: GroundKind, map: THREE.Texture, high: boolean, { tint, lush = 0 }: { tint?: string; lush?: number } = {}) {
  const look = KINDS[kind], own = scan(look.scan), normals = high ? scanNormals(look.scan) : null;
  const m = new THREE.MeshStandardMaterial({ roughness: 0.95 });
  m.customProgramCacheKey = () => `ground-${kind}-${high}`;
  m.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, {
      own: { value: own }, straw: { value: scan('dry') }, groundMap: { value: map }, ...(normals && { ownNormals: { value: normals } }),
      ownLevel: { value: levelled(look.scan) }, strawLevel: { value: levelled('dry') },
      origin: { value: ORIGIN }, size: { value: SIZE }, lush: { value: lush },
      tint: { value: col(tint ?? look.tint) }, greyTint: { value: col('#9b958c') }, strawTint: { value: col('#a3946a') }, earthTint: { value: col('#a58c6c') },
    });
    shader.vertexShader = `varying vec2 vGround;\nvarying vec2 vGroundUv;\n${shader.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
      vGround = ( modelMatrix * vec4( transformed, 1.0 ) ).xz;
      vGroundUv = uv;`)}`;
    shader.fragmentShader = `
      varying vec2 vGround; varying vec2 vGroundUv;
      uniform sampler2D own; uniform sampler2D straw; uniform sampler2D groundMap; ${normals ? 'uniform sampler2D ownNormals;' : ''}
      uniform vec3 ownLevel; uniform vec3 strawLevel; uniform vec3 tint; uniform vec3 greyTint; uniform vec3 strawTint; uniform vec3 earthTint;
      uniform vec2 origin; uniform vec2 size; uniform float lush;
      const mat2 turn = mat2( 0.8, -0.6, 0.6, 0.8 );
      vec3 detail( vec2 p ) { return texture2D( own, p * vec2( 1.0, -1.0 ) / ${metresPerTile(look.scan).toFixed(2)} ).rgb * ownLevel; }
      vec3 dry( vec2 p ) { return texture2D( straw, p / ${metresPerTile('dry').toFixed(2)} ).rgb * strawLevel; }
      float lum( vec3 c ) { return dot( c, vec3( 0.3, 0.6, 0.1 ) ); }
      ${shader.fragmentShader.replace('#include <map_fragment>', `
        vec2 p = vGround;
        vec2 onMap = ( p - origin ) / size, inside = step( vec2( 0.0 ), onMap ) * step( onMap, vec2( 1.0 ) );
        vec3 m = texture2D( groundMap, onMap ).rgb;
        m.rb *= inside.x * inside.y; // only the soft patches repeat beyond the campus wall
        ${look.body}
        diffuseColor.rgb = a * ( 0.84 + 0.32 * m.g ) * ( 1.0 - 0.5 * m.b * ( 1.0 - isBaked ) ); // painted shade, where no light is baked`)
        // The ground lies flat, so the scan's normals only need turning into the camera's space.
        .replace('#include <normal_fragment_maps>', normals ? `
        vec3 bump = texture2D( ownNormals, vGround * vec2( 1.0, -1.0 ) / ${metresPerTile(look.scan).toFixed(2)} ).xyz * 2.0 - 1.0;
        normal = normalize( ( viewMatrix * vec4( bump.x * 0.7, bump.z, -bump.y * 0.7, 0.0 ) ).xyz );` : '')}`;
    addBakedLight(shader, 'ground');
  };
  return m;
}
