import { CAMP, CAMP_ITEMS, CLEARING, LOOP, MEADOW, PINE_HALL, STREAM, TRAILS, TREES, WATER_WIDTH, lineDistance, smooth, woodsHeight } from '@iter/shared';
import { useEffect, useMemo } from 'react';
import * as THREE from 'three';
import { levelled, metresPerTile, scan } from '../world/textures.ts';
import { MIST_FRAGMENT, MIST_PARS, MIST_VERTEX, addMist, air, mistUniforms, swap } from './air.ts';

const CX = 2000, EDGE = 156, MAP = 1024, AREA = 48, PER_M = MAP / (EDGE * 2);

/** Path in red and tree shade in blue, painted once. */
function groundMap() {
  const el = document.createElement('canvas');
  el.width = el.height = MAP;
  const c = el.getContext('2d')!;
  c.fillStyle = '#000';
  c.fillRect(0, 0, MAP, MAP);
  c.setTransform(PER_M, 0, 0, PER_M, (EDGE - CX) * PER_M, EDGE * PER_M);
  c.globalCompositeOperation = 'lighter';
  c.lineCap = c.lineJoin = 'round';
  for (const [width, red] of [[4, 40], [3.3, 60], [2.7, 70], [2, 85]] as const) for (const line of [LOOP, ...TRAILS]) {
    c.beginPath();
    line.forEach(([x, z]) => c.lineTo(x, z));
    c.lineWidth = width;
    c.strokeStyle = `rgb(${red},0,0)`;
    c.stroke();
  }
  // The ground of the camp is worn bare in the middle and ragged at the edge.
  const worn = c.createRadialGradient(CAMP.x, CAMP.z, 1.5, CAMP.x, CAMP.z, 6.2);
  worn.addColorStop(0, 'rgb(190,0,0)');
  worn.addColorStop(0.45, 'rgb(150,0,0)');
  worn.addColorStop(1, 'rgb(0,0,0)');
  c.fillStyle = worn;
  c.fillRect(CAMP.x - 6.5, CAMP.z - 6.5, 13, 13);
  const blob = document.createElement('canvas');
  blob.width = blob.height = 32;
  const b = blob.getContext('2d')!, g = b.createRadialGradient(16, 16, 0, 16, 16, 16);
  g.addColorStop(0, 'rgba(0,0,255,0.75)');
  g.addColorStop(0.35, 'rgba(0,0,255,0.35)');
  g.addColorStop(1, 'rgba(0,0,255,0)');
  b.fillStyle = g;
  b.fillRect(0, 0, 32, 32);
  for (const t of TREES) { const r = (t.kind === 'spruce' ? 3.1 : t.kind === 'giant' ? 7 : 1.7) * t.scale + t.r; c.drawImage(blob, t.x - r, t.z - r, r * 2, r * 2); }
  for (const { model, dx, dz } of CAMP_ITEMS) { const r = model.startsWith('tent') ? 2 : model === 'bench' ? 0.9 : 0.6; if (model !== 'rug') c.drawImage(blob, CAMP.x + dx - r, CAMP.z + dz - r, r * 2, r * 2); }
  const map = new THREE.CanvasTexture(el);
  map.flipY = false;
  map.anisotropy = 4;
  return map;
}

/** Fine squares where people walk, wide ones on the hills around. `aGround` is how much meadow, needles and wet bank there is. */
function terrain() {
  const line: number[] = [];
  for (let u = -EDGE; u < -96; u += 6) line.push(u);
  for (let u = -96; u <= 96; u += 1.5) line.push(u);
  for (let u = 102; u <= EDGE; u += 6) line.push(u);
  const n = line.length, at = new Float32Array(n * n * 3), kind = new Float32Array(n * n * 3), areas = new Map<number, number[]>();
  line.forEach((v, j) => line.forEach((u, i) => {
    const x = CX + u, k = (j * n + i) * 3;
    at.set([x, woodsHeight(x, v), v], k);
    const clear = Math.max(1 - smooth(14, 22, Math.hypot(x - MEADOW.x, v - MEADOW.z)), 0.6 * (1 - smooth(11, 20, Math.hypot(x - CLEARING.x, v - CLEARING.z))));
    kind.set([clear, 1 - smooth(0.82, 1.12, Math.hypot((x - PINE_HALL.x) / PINE_HALL.rx, (v - PINE_HALL.z) / PINE_HALL.rz)), 1 - smooth(2.2, 4.6, lineDistance(x, v, STREAM))], k);
    if (i && j) { const a = j * n + i, area = Math.floor((u + EDGE) / AREA) * 99 + Math.floor((v + EDGE) / AREA); if (!areas.has(area)) areas.set(area, []); areas.get(area)!.push(a - n - 1, a - 1, a, a - n - 1, a, a - n); }
  }));
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(at, 3));
  g.setAttribute('aGround', new THREE.BufferAttribute(kind, 3));
  g.setIndex([...areas.values()].flat());
  g.computeVertexNormals();
  // Areas share the points but are drawn one by one, so those off screen are skipped.
  return [...areas.values()].map((index) => {
    const part = new THREE.BufferGeometry(), box = new THREE.Box3(), p = new THREE.Vector3();
    for (const [name, a] of Object.entries(g.attributes)) part.setAttribute(name, a);
    part.setIndex(index);
    for (const i of index) box.expandByPoint(p.fromArray(at, i * 3));
    part.boundingSphere = box.getBoundingSphere(new THREE.Sphere());
    return part;
  });
}

function groundMaterial(map: THREE.Texture) {
  const m = new THREE.MeshLambertMaterial(), col = (c: string) => ({ value: new THREE.Color(c) });
  m.onBeforeCompile = (shader) => {
    addMist(shader);
    Object.assign(shader.uniforms, {
      groundMap: { value: map }, grass: { value: scan('grass') }, dry: { value: scan('dry') }, grassLevel: { value: levelled('grass') }, dryLevel: { value: levelled('dry') },
      litter: col('#4d432f'), moss: col('#47522c'), needles: col('#5f4b36'), meadow: col('#6b6a33'), sand: col('#6d6148'), mud: col('#4a463a'), night: air.night,
    });
    shader.vertexShader = `attribute vec3 aGround; varying vec3 vGround; varying vec2 vPlace;\n${swap(shader.vertexShader, '#include <begin_vertex>', '#include <begin_vertex>\nvGround = aGround;\nvPlace = position.xz;')}`;
    shader.fragmentShader = `varying vec3 vGround; varying vec2 vPlace; uniform sampler2D groundMap; uniform sampler2D grass; uniform sampler2D dry; uniform float night;
      uniform vec3 grassLevel; uniform vec3 dryLevel; uniform vec3 litter; uniform vec3 moss; uniform vec3 needles; uniform vec3 meadow; uniform vec3 sand; uniform vec3 mud;
      const mat2 turn = mat2( 0.8, -0.6, 0.6, 0.8 );\n${swap(swap(shader.fragmentShader, '#include <map_fragment>', `
      vec2 p = vPlace - vec2( ${CX}.0, 0.0 );
      vec3 m = texture2D( groundMap, p / ${EDGE * 2}.0 + 0.5 ).rgb;
      vec3 g1 = texture2D( grass, p / ${metresPerTile('grass').toFixed(2)} ).rgb * grassLevel, d1 = texture2D( dry, p / ${metresPerTile('dry').toFixed(2)} ).rgb * dryLevel, d2 = texture2D( dry, turn * p * 0.17 ).rgb * dryLevel;
      float rag = ( dot( d2, vec3( 0.33 ) ) - 1.0 ) * 0.55 + ( dot( d1, vec3( 0.33 ) ) - 1.0 ) * 0.3;
      vec3 a = mix( litter, moss, smoothstep( -0.05, 0.14, rag ) ) * mix( g1, d1, 0.45 );
      a = mix( a, needles * mix( g1, d1, 0.35 ) * ( 1.0 + rag ), vGround.y );
      a = mix( a, meadow * mix( g1, vec3( 1.0 ), 0.25 ) * ( 1.0 + 0.6 * rag ), vGround.x );
      a = mix( a, mud * d1, vGround.z );
      float trod = smoothstep( 0.4, 0.86, m.r + rag * 0.95 );
      a = mix( a, sand * mix( d1, vec3( 1.0 ), 0.2 ) * ( 1.0 + 0.5 * rag ), trod );
      diffuseColor.rgb = a * ( 1.0 - 0.62 * m.b * ( 1.0 - 0.5 * trod ) );`),
      // At night the path keeps a faint light of its own, so it can be followed on a dim screen.
      '#include <emissivemap_fragment>', 'totalEmissiveRadiance += night * trod * vec3( 0.010, 0.0125, 0.0135 ) * ( 0.7 + 0.6 * g1.r );')}`;
  };
  return m;
}

/** The stream: a ribbon that mirrors the fog, with ripples running down it. */
function water() {
  const at: number[] = [], uv: number[] = [], index: number[] = [];
  let along = 0;
  STREAM.forEach(([x, z], i) => {
    const [ax, az] = STREAM[Math.max(0, i - 1)]!, [bx, bz] = STREAM[Math.min(STREAM.length - 1, i + 1)]!, l = Math.hypot(bx - ax, bz - az) || 1, w = (WATER_WIDTH / 2 + 1) * smooth(-3, 6, i), y = woodsHeight(x, z) + 0.45;
    if (i) along += Math.hypot(x - STREAM[i - 1]![0], z - STREAM[i - 1]![1]);
    for (const s of [-1, 1]) { at.push(x - ((bz - az) / l) * w * s, y, z + ((bx - ax) / l) * w * s); uv.push(s, along); }
    if (i) { const k = i * 2; index.push(k - 2, k - 1, k, k - 1, k + 1, k); }
  });
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(at, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(index);
  const m = new THREE.ShaderMaterial({
    fog: true, transparent: true, side: THREE.DoubleSide, depthWrite: false,
    uniforms: { ...THREE.UniformsUtils.clone(THREE.UniformsLib.fog), ...mistUniforms, night: air.night },
    vertexShader: `varying vec2 vUv; varying vec3 vMist;\n#include <fog_pars_vertex>\nvoid main() { vUv = uv; vec4 mvPosition = modelViewMatrix * vec4( position, 1.0 ); gl_Position = projectionMatrix * mvPosition;\n${MIST_VERTEX}\n}`,
    fragmentShader: `varying vec2 vUv; ${MIST_PARS} uniform float night;\n#include <fog_pars_fragment>
      void main() {
        vec2 q = vec2( vUv.x * 2.6, vUv.y );
        float t = mistTime;
        float r = sin( q.y * 2.3 - t * 2.1 + sin( q.x * 2.7 + t * 0.6 ) * 1.6 ) * sin( q.x * 4.1 + sin( q.y * 0.9 - t * 0.8 ) * 2.0 ) + 0.6 * sin( q.y * 5.7 - t * 3.4 + q.x * 3.0 ) * sin( q.x * 7.0 - q.y * 1.3 );
        vec3 way = normalize( cameraPosition - vMist );
        float shine = pow( 1.0 - clamp( way.y + r * 0.05, 0.0, 1.0 ), 2.6 );
        gl_FragColor = vec4( mix( vec3( 0.022, 0.026, 0.02 ), vec3( 0.003, 0.004, 0.005 ), night ), 1.0 );
        #include <colorspace_fragment>
        gl_FragColor.rgb = mix( gl_FragColor.rgb, fogColor * mix( 1.08, 0.94, night ), clamp( shine * 0.85 + smoothstep( 0.55, 1.25, r ) * 0.5, 0.0, 0.96 ) );
        ${MIST_FRAGMENT}
        gl_FragColor.a = 0.9;
      }`,
  });
  return { g, m };
}

/** Ground, path and stream. These are made here, not in Blender, and stay if the models cannot load. */
export function Terrain() {
  const made = useMemo(() => { const map = groundMap(); return { map, ground: terrain(), earth: groundMaterial(map), stream: water() }; }, []);
  useEffect(() => () => { made.map.dispose(); made.ground.forEach((g) => g.dispose()); made.earth.dispose(); made.stream.g.dispose(); made.stream.m.dispose(); }, [made]);
  return (
    <>
      {/* Ground, hills and sky come after the trees, because most of them are hidden. */}
      {made.ground.map((g, i) => <mesh key={i} geometry={g} material={made.earth} renderOrder={1} />)}
      <mesh geometry={made.stream.g} material={made.stream.m} renderOrder={4} />
    </>
  );
}
