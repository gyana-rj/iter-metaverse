import { type CrowdLook, HAIR_STYLES, WEAR } from '@iter/shared';
import * as THREE from 'three';
import { type Kit, REGIONS, trinkets } from '../players/model.ts';
import type { Pose } from '../players/pose.ts';
import { Rig } from '../players/rig.ts';
import { box, merge, tint } from '../world/geo.ts';
import { CLIPS, type ClipId, clipOf } from './poses.ts';

/**
 * Everyone in the crowd is drawn with one geometry that holds every haircut, bag and book at once: a number per student says which parts of it they wear.
 * Their joints come from a texture with one pose in each row, so hundreds of poses cost nothing to keep and one draw call shows them all.
 */
const PART = { always: 0, hair: 1, hairCap: 4, cap: 7, stripes: 8, checks: 9, bag: 10, specs: 11, kurta: 12, books: 13, phone: 14, plate: 15 } as const;
const CLOTH = ['#e4572e', '#1a55a8', '#2f6b4f', '#f2b134', '#7a3e8e', '#d9d4c7', '#23262d', '#c43d5a', '#4f9bb5', '#8d6a4a', '#9fb84a', '#eec3b0', '#5a6272', '#b4531f', '#33457a', '#efeee8'];
const JEANS = ['#46597f', '#23252b', '#6b86ad', '#8a7a5c', '#5b5f66', '#3a4a3a', '#c9bfa8'], SKIN = ['#8d5b3e', '#a9714b', '#c08a5f', '#74482f', '#d3a074', '#5e3a26'], BAG = ['#2a3040', '#7a2f2b', '#38604a', '#8a6b3a', '#54565e', '#3b4f86'];

const JOINTS = 25;
/** Three texels to a joint: the first three rows of its matrix. */
class Poses {
  data: Float32Array<ArrayBuffer>;
  texture: THREE.DataTexture;
  constructor(rows: number) {
    this.data = new Float32Array(rows * JOINTS * 12);
    this.texture = new THREE.DataTexture(this.data, JOINTS * 3, rows, THREE.RGBAFormat, THREE.FloatType);
  }
  put(row: number, m: Float32Array) {
    const d = this.data;
    for (let j = 0, o = row * JOINTS * 12; j < JOINTS; j++) for (let r = 0; r < 3; r++) for (let c = 0; c < 4; c++) d[o++] = m[j * 16 + c * 4 + r]!;
  }
}
function matrices(rig: Rig, pose: Pose, blink = false) {
  rig.pose(pose, false, 0, 0, blink);
  rig.root.updateMatrixWorld(true);
  rig.skeleton.update();
  return rig.skeleton.boneMatrices as Float32Array;
}

/** Turns something held in a pose into a part that follows the hand's joint. */
function held(kit: Kit, rig: Rig, clip: ClipId, at: number, hand: 'hand_l' | 'hand_r', geometry: THREE.BufferGeometry, off: readonly [number, number, number], turn: readonly [number, number, number] = [0, 0, 0]) {
  const j = kit.bones.findIndex((b) => b.name === hand), m = new THREE.Matrix4().fromArray(matrices(rig, clipOf(clip).pose(at)), j * 16), p = new THREE.Vector3().setFromMatrixPosition(rig.skeleton.bones[j]!.matrixWorld);
  const place = new THREE.Matrix4().compose(p.add(new THREE.Vector3(...off)), new THREE.Quaternion().setFromEuler(new THREE.Euler(...turn)), new THREE.Vector3(1, 1, 1));
  return { geometry: geometry.applyMatrix4(m.invert().multiply(place)), joint: j };
}
/** A long shirt: cloth that hangs from the hips and follows both legs. */
function kurta(kit: Kit) {
  const n = 12, rows = [[0.965, 0.182, 0.146, 0], [0.76, 0.196, 0.166, 0.45], [0.55, 0.212, 0.186, 0.72]] as const, pos: number[] = [], joint: number[] = [], weight: number[] = [], index: number[] = [], at = (name: string) => kit.bones.findIndex((b) => b.name === name), [hips, l, r] = ['hips', 'upper_leg_l', 'upper_leg_r'].map(at) as [number, number, number];
  rows.forEach(([y, a, b, leg], row) => { for (let i = 0; i < n; i++) { const t = (i / n) * Math.PI * 2, x = Math.cos(t) * a, left = THREE.MathUtils.clamp(x / 0.12 + 0.5, 0, 1); pos.push(x, y, Math.sin(t) * b); joint.push(hips, l, r, 0); weight.push(1 - leg, leg * left, leg * (1 - left), 0); if (row) { const p = (row - 1) * n + i, q = (row - 1) * n + ((i + 1) % n); index.push(p, q, p + n, q, q + n, p + n); } } });
  const g = new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)).setIndex(index);
  g.computeVertexNormals();
  return { g, joint, weight };
}

function build(kit: Kit, rig: Rig, far: boolean): THREE.BufferGeometry {
  const pos: number[] = [], nor: number[] = [], col: number[] = [], joint: number[] = [], weight: number[] = [], kind: number[] = [], index: number[] = [], cloth = REGIONS.indexOf('cloth');
  const add = (name: string, part: number) => {
    for (const { geometry: g, joints, weights } of kit.pieces[far ? `${name}_far` : name]!) {
      const [p, n, c, region] = ['position', 'normal', 'color', '_region'].map((a) => g.getAttribute(a)) as [THREE.BufferAttribute, THREE.BufferAttribute, THREE.BufferAttribute, THREE.BufferAttribute], v = kind.length;
      for (let i = 0; i < p.count; i++) {
        const y = p.getY(i), r = Math.round(region.getX(i));
        pos.push(p.getX(i), y, p.getZ(i)); nor.push(n.getX(i), n.getY(i), n.getZ(i));
        for (let k = 0; k < 4; k++) { joint.push(joints(i, k)); weight.push(weights(i, k)); }
        // The backpack is modelled as one with the body: it is what is navy blue on the chest.
        const bag = part === 0 && r === 0 && y > 0.85 && y < 1.46 && c.getZ(i) > c.getX(i) * 1.3, light = bag ? c.getZ(i) / 0.05 : 1;
        col.push(...(bag ? [light, light, light] : [c.getX(i), c.getY(i), c.getZ(i)]));
        kind.push((bag ? 15 : r) + 16 * (bag ? PART.bag : part));
      }
      for (let i = 0; i < g.index!.count; i++) index.push(g.index!.getX(i) + v);
    }
  };
  /** Something plain that follows one joint, or several. */
  const plain = (g: THREE.BufferGeometry, part: number, region: number, at: (i: number) => readonly [number[], number[]]) => {
    const p = g.getAttribute('position'), n = g.getAttribute('normal'), c = g.getAttribute('color'), v = kind.length;
    for (let i = 0; i < p.count; i++) { const [j, w] = at(i); pos.push(p.getX(i), p.getY(i), p.getZ(i)); nor.push(n.getX(i), n.getY(i), n.getZ(i)); col.push(...(c ? [c.getX(i), c.getY(i), c.getZ(i)] : [0.95, 0.95, 0.95])); joint.push(...j); weight.push(...w); kind.push(region + 16 * part); }
    for (let i = 0; i < (g.index?.count ?? p.count); i++) index.push((g.index ? g.index.getX(i) : i) + v);
  };
  const one = (j: number) => () => [[j, 0, 0, 0], [1, 0, 0, 0]] as [number[], number[]];
  add('student', 0);
  HAIR_STYLES.forEach((h, i) => { add(`hair_${h}`, PART.hair + i); if (h !== 'long') add(`hair_${h}_cap`, PART.hairCap + i); });
  add('cap', PART.cap); add('stripes', PART.stripes); add('checks', PART.checks);
  if (!far) add('specs', PART.specs);
  const k = kurta(kit);
  plain(k.g, PART.kurta, cloth, (i) => [k.joint.slice(i * 4, i * 4 + 4), k.weight.slice(i * 4, i * 4 + 4)]);
  const books = held(kit, rig, 'stand-book', 0, 'hand_l', merge([tint(box(0.21, 0.27, 0.035), '#b4291f'), tint(box(0.2, 0.26, 0.03, 0.005, 0.01, 0.033), '#2f6fb5')]), [-0.03, 0.02, 0.055], [-0.15, 0.25, 0.12]);
  plain(books.geometry, PART.books, 0, one(books.joint));
  const phone = held(kit, rig, 'phone', 0, 'hand_r', merge([tint(box(0.072, 0.145, 0.009), '#15171c'), tint(new THREE.PlaneGeometry(0.062, 0.128).rotateY(Math.PI).translate(0, 0, -0.0052), '#a8d2f0')]), [0.02, 0.07, 0.055], [0.75, 0, 0]);
  plain(phone.geometry, PART.phone, 0, one(phone.joint));
  const food = held(kit, rig, 'plate', 0, 'hand_r', merge([tint(new THREE.CylinderGeometry(0.112, 0.08, 0.016, far ? 8 : 14), '#e9e6da'), ...[0, 2.1, 4.2].map((a) => tint(new THREE.SphereGeometry(0.036, far ? 5 : 9, far ? 3 : 6).scale(1, 0.75, 1).translate(Math.cos(a) * 0.05, 0.026, Math.sin(a) * 0.05), a ? '#d79a45' : '#b8562c'))]), [0, 0.035, 0.1]);
  plain(food.geometry, PART.plate, 0, one(food.joint));
  const g = new THREE.InstancedBufferGeometry(), f = (a: number[], n: number) => new THREE.Float32BufferAttribute(a, n);
  g.setIndex(index);
  g.setAttribute('position', f(pos, 3)).setAttribute('normal', f(nor, 3)).setAttribute('color', f(col, 3)).setAttribute('aWeight', f(weight, 4)).setAttribute('aKind', f(kind, 1));
  g.setAttribute('aJoint', new THREE.BufferAttribute(new Uint8Array(joint), 4));
  return g;
}

const PARS = /* glsl */ `
uniform highp sampler2D uPoses;
attribute vec4 aJoint; attribute vec4 aWeight; attribute float aKind;
attribute vec4 aPose; // two rows, how far between them, and what they wear
attribute vec4 aCloth; attribute vec4 aSkin; attribute vec4 aJeans; attribute vec4 aBag;
mat4 crowdJoint( int row, int j ) {
  vec4 a = texelFetch( uPoses, ivec2( j * 3, row ), 0 ), b = texelFetch( uPoses, ivec2( j * 3 + 1, row ), 0 ), c = texelFetch( uPoses, ivec2( j * 3 + 2, row ), 0 );
  return mat4( a.x, b.x, c.x, 0.0, a.y, b.y, c.y, 0.0, a.z, b.z, c.z, 0.0, a.w, b.w, c.w, 1.0 );
}
mat4 crowdPose( int row ) {
  mat4 m = aWeight.x * crowdJoint( row, int( aJoint.x + 0.5 ) );
  if ( aWeight.y > 0.02 ) m += aWeight.y * crowdJoint( row, int( aJoint.y + 0.5 ) );
  if ( aWeight.z > 0.02 ) m += aWeight.z * crowdJoint( row, int( aJoint.z + 0.5 ) );
  return m / m[ 3 ][ 3 ];
}`;
const SKINNED = /* glsl */ `
  float crowdPart = floor( aKind / 16.0 + 0.01 ), crowdRegion = aKind - 16.0 * crowdPart;
  mat4 crowdM = crowdPose( int( aPose.x + 0.5 ) );
  if ( aPose.z > 0.0 ) crowdM = crowdM * ( 1.0 - aPose.z ) + crowdPose( int( aPose.y + 0.5 ) ) * aPose.z;
  float crowdWorn = crowdPart < 0.5 ? 1.0 : mod( floor( aPose.w / exp2( crowdPart ) + 0.001 ), 2.0 );`;
const PLACED = /* glsl */ `
  // Heads differ a little in size, about the neck.
  vec3 crowdAt = position; if ( crowdAt.y > 1.47 ) crowdAt = vec3( 0.0, 1.47, 0.0 ) + ( crowdAt - vec3( 0.0, 1.47, 0.0 ) ) * vec3( 0.9 + aSkin.a * 0.2, 1.0, 1.0 );
  vec3 transformed = crowdWorn * ( crowdM * vec4( crowdAt, 1.0 ) ).xyz;`;
function patch(material: THREE.Material, poses: THREE.Texture, colour: boolean) {
  material.onBeforeCompile = (s) => {
    s.uniforms.uPoses = { value: poses };
    const swap = (from: string, to: string) => { if (!s.vertexShader.includes(from)) throw new Error(`three.js has no ${from} here`); s.vertexShader = s.vertexShader.replace(from, to); };
    swap('#include <common>', `#include <common>\n${PARS}`);
    if (colour) {
      swap('#include <beginnormal_vertex>', `vec3 objectNormal = mat3( crowdM ) * normal;`);
      swap('#include <begin_vertex>', PLACED);
      swap('#include <color_vertex>', `#include <color_vertex>
${SKINNED}
  float r = floor( crowdRegion + 0.5 );
  vColor.rgb = color * ( r == 1.0 ? aCloth.rgb : r == 2.0 ? aSkin.rgb : r == 3.0 ? aJeans.rgb : r == 4.0 ? aBag.rgb * 1.6 : r == 5.0 ? vec3( 0.86, 0.83, 0.75 ) : r == 7.0 ? vec3( 0.014, 0.009, 0.007 ) : r == 8.0 ? aSkin.rgb * 0.45 : r == 15.0 ? aBag.rgb : vec3( 1.0 ) );`);
    } else swap('#include <begin_vertex>', `${SKINNED}\n${PLACED}`);
  };
  material.customProgramCacheKey = () => `crowd ${colour}`;
  return material;
}

const c = new THREE.Color(), o = new THREE.Object3D();
const bytes = (list: readonly string[]) => list.map((s) => { c.set(s); return [c.r, c.g, c.b].map((v) => Math.round(v * 255)); });
const CLOTH_B = bytes(CLOTH), JEANS_B = bytes(JEANS), SKIN_B = bytes(SKIN), BAG_B = bytes(BAG);

/** Up to `most` students in one draw call, refilled every frame. */
export class Figures {
  mesh: THREE.InstancedMesh;
  private pose: THREE.InstancedBufferAttribute;
  private tints: THREE.InstancedBufferAttribute[];
  constructor(geometry: THREE.BufferGeometry, poses: THREE.Texture, most: number) {
    const g = geometry.clone();
    g.setAttribute('aPose', (this.pose = new THREE.InstancedBufferAttribute(new Float32Array(most * 4), 4)));
    this.tints = ['aCloth', 'aSkin', 'aJeans', 'aBag'].map((n) => { const a = new THREE.InstancedBufferAttribute(new Uint8Array(most * 4), 4, true); g.setAttribute(n, a); return a; });
    this.mesh = new THREE.InstancedMesh(g, patch(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85 }), poses, true), most);
    this.mesh.customDepthMaterial = patch(new THREE.MeshDepthMaterial(), poses, false);
    this.mesh.frustumCulled = false; // whoever cannot be seen is left out one by one
    for (const a of [this.pose, this.mesh.instanceMatrix, ...this.tints]) a.setUsage(THREE.DynamicDrawUsage);
    this.mesh.count = 0;
  }
  add(look: CrowdLook, x: number, y: number, z: number, yaw: number, rowA: number, rowB: number, mix: number, clip: ClipId) {
    const n = this.mesh.count, { wear } = look, cap = wear & WEAR.cap, bit = (p: number, on: unknown) => (on ? 2 ** p : 0), at = n * 4;
    if (n >= this.mesh.instanceMatrix.count) return;
    this.mesh.count++;
    o.position.set(x, y, z);
    o.rotation.y = yaw;
    o.scale.set(look.tall * look.wide, look.tall, look.tall * look.wide);
    o.updateMatrix();
    this.mesh.setMatrixAt(n, o.matrix);
    const worn = 2 ** ((cap ? PART.hairCap : PART.hair) + look.hair) + bit(PART.cap, cap) + bit(PART.stripes, wear & WEAR.stripes) + bit(PART.checks, wear & WEAR.checks) + bit(PART.bag, wear & WEAR.bag) + bit(PART.specs, wear & WEAR.specs) + bit(PART.kurta, wear & WEAR.kurta)
      + bit(PART.books, clip.endsWith('book')) + bit(PART.phone, clip.endsWith('phone')) + bit(PART.plate, clip.endsWith('plate') || clip.endsWith('eat'));
    this.pose.setXYZW(n, rowA, rowB, mix, worn);
    const [cloth, skin, jeans, bag] = this.tints as unknown as [THREE.BufferAttribute, THREE.BufferAttribute, THREE.BufferAttribute, THREE.BufferAttribute];
    (cloth.array as Uint8Array).set(CLOTH_B[look.cloth]!, at);
    (skin.array as Uint8Array).set([...SKIN_B[look.skin]!, Math.round((look.head - 0.9) * 5 * 255)], at);
    (jeans.array as Uint8Array).set(JEANS_B[look.jeans]!, at);
    (bag.array as Uint8Array).set(BAG_B[look.bag]!, at);
  }
  done() {
    this.mesh.visible = this.mesh.count > 0;
    for (const a of [this.pose, this.mesh.instanceMatrix, ...this.tints]) { a.clearUpdateRanges(); a.addUpdateRange(0, this.mesh.count * a.itemSize); a.needsUpdate = true; }
  }
  dispose() { this.mesh.geometry.dispose(); (this.mesh.material as THREE.Material).dispose(); this.mesh.customDepthMaterial!.dispose(); this.mesh.dispose(); }
}

/** The nearby students, each posed afresh every frame, and the rest, who take the nearest of the poses made here beforehand. */
export class Troupe {
  near: Figures;
  far: Figures;
  private live: Poses;
  private baked: Poses;
  private first = {} as Record<ClipId, number>;
  private rig: Rig;
  constructor(kit: Kit, near: number, far: number, plain: boolean) {
    trinkets(kit);
    this.rig = new Rig(kit);
    let rows = 0;
    for (const id of Object.keys(CLIPS) as ClipId[]) { this.first[id] = rows; rows += clipOf(id).frames; }
    this.baked = new Poses(rows);
    for (const id of Object.keys(CLIPS) as ClipId[]) { const { frames, pose } = clipOf(id); for (let i = 0; i < frames; i++) this.baked.put(this.first[id] + i, matrices(this.rig, pose(i / frames))); }
    this.baked.texture.needsUpdate = true;
    this.live = new Poses(near);
    const g = build(kit, this.rig, true), fine = plain ? g : build(kit, this.rig, false);
    this.near = new Figures(fine, this.live.texture, near);
    this.far = new Figures(g, this.baked.texture, far);
  }
  begin() { this.near.mesh.count = this.far.mesh.count = 0; }
  addFar(look: CrowdLook, x: number, y: number, z: number, yaw: number, clip: ClipId, k: number) {
    const { frames } = clipOf(clip), f = k * frames, i = Math.floor(f) % frames, a = this.first[clip];
    this.far.add(look, x, y, z, yaw, a + i, a + ((i + 1) % frames), f - Math.floor(f), clip);
  }
  addNear(look: CrowdLook, x: number, y: number, z: number, yaw: number, clip: ClipId, pose: Pose, blink: boolean) {
    const row = this.near.mesh.count;
    this.live.put(row, matrices(this.rig, pose, blink));
    this.near.add(look, x, y, z, yaw, row, row, 0, clip);
  }
  done() {
    this.near.done();
    this.far.done();
    if (this.near.mesh.count) this.live.texture.needsUpdate = true;
  }
  dispose() { this.near.dispose(); this.far.dispose(); this.live.texture.dispose(); this.baked.texture.dispose(); this.rig.skeleton.dispose(); }
}
