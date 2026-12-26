import { BARRIER, type Doing, type Group, type Person, BUS, busPeople, fromBus, groundAt, inFeeHall, toBus, isBlocked, peopleIn } from '@iter/shared';
import { useFrame, useThree } from '@react-three/fiber';
import { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { buses, onRoad } from '../bus/state.ts';
import { campusNow } from '../clock.ts';
import { type Body, angleDelta, bubble, me, remotes } from '../net.ts';
import { Bubble } from '../players/Avatar.tsx';
import { useKit } from '../players/model.ts';
import { type Pose, mix } from '../players/pose.ts';
import { prepare } from '../world/prepare.ts';
import { get, useStore } from '../store.ts';
import { Troupe } from './figures.ts';
import { type ClipId, clipFor, clipOf, phaseOf } from './poses.ts';
import { SHARE, governor } from './share.ts';
import { chatter } from './sound.ts';
import { crowd, groupsNow } from './state.ts';
import { LINES } from './talk.ts';

const MOST = 110, SEEN = 220, ROOM = 0.95, SPEAKERS = [-5001, -5002], FADE = 0.3;
/** How many are posed afresh every frame, and within how many metres. */
const NEAR = { high: [14, 20], balanced: [7, 13], low: [4, 8] } as const;

const CHATTY: ReadonlySet<Doing> = new Set(['talk', 'sit-talk', 'listen', 'eat', 'sit', 'sit-eat']);

/** What this device adds to where the plan puts someone: small steps aside, a turn that takes time, one pose running into the next. */
interface Own { x: number; y: number; z: number; ox: number; oz: number; yaw: number; clip: ClipId; from?: Pose; pose?: Pose; since: number; seen: number }

/** Feet on the floor, or on the ground in front of what they sit on. */
function floor(p: Person, x: number, z: number, y: number) {
  if (p.floor !== undefined) return p.floor;
  return p.seat ? groundAt(x + Math.sin(p.yaw) * 0.62, z + Math.cos(p.yaw) * 0.62, 0) : groundAt(x, z, y);
}

/** The students who are not players: see crowd.ts in the shared package for where they are and when. */
export function Crowd() {
  const kit = useKit(), quality = useStore((s) => s.quality), { gl, scene, camera } = useThree();
  const troupe = useMemo(() => new Troupe(kit, NEAR[quality][0], MOST, quality === 'low'), [kit, quality]);
  useEffect(() => () => troupe.dispose(), [troupe]);
  useEffect(() => { for (const m of [troupe.near.mesh, troupe.far.mesh]) { m.castShadow = true; m.receiveShadow = quality !== 'low'; void prepare(gl, m, camera, scene); } }, [troupe, quality, gl, camera, scene]);
  const govern = useMemo(() => governor(get().touch ? 30 : 60), []);
  const all = useRef<Person[]>([]), own = useMemo(() => new Map<number, Own>(), []), chosen = useMemo(() => new Map<number, boolean>(), []);
  const groups = useRef<{ list: Group[]; at: number }>({ list: [], at: -Infinity }), was = useRef<{ quality: string; now: number }>({ quality: '', now: 0 });
  const eye = useMemo(() => ({ frustum: new THREE.Frustum(), m: new THREE.Matrix4(), ball: new THREE.Sphere(new THREE.Vector3(), 1.6) }), []);
  const mouths = useMemo(() => SPEAKERS.map((id): { id: number; who: number; until: number; body: Body } => ({ id, who: 0, until: 0, body: { x: 0, y: -100, z: 0, yaw: 0, anim: 0, emote: 0, emoteUntil: 0, kickAt: -Infinity, levelAt: -Infinity, riding: false, lantern: false } })), []);
  const tick = useRef({ sound: 0, talk: 0 });

  useFrame(({ camera }, dtRaw) => {
    const now = campusNow(), t = performance.now(), dt = Math.min(dtRaw, 0.1);
    troupe.begin();
    crowd.atGate = false;
    if (now === undefined || get().woods) { troupe.done(); if (t > tick.current.sound) { tick.current.sound = t + 400; chatter(0); } for (const m of mouths) m.body.y = -100; return; }
    if (t - groups.current.at > 250) groups.current = { list: groupsNow(now), at: t };
    const people = all.current, planned = peopleIn(groups.current.list, now, people), waves = (x: number, z: number) => !me.bus && Math.hypot(x - me.x, z - me.z) < 22 || Math.hypot(x - BARRIER.x, z - BARRIER.z) < 14, n = busPeople(now, buses, people, planned, waves), share = (crowd.share = SHARE[quality] * govern(dtRaw));
    // Another preset or another hour changes the whole picture anyway.
    if (was.current.quality !== quality || Math.abs(now - was.current.now) > 60_000) { chosen.clear(); own.clear(); }
    was.current = { quality, now };
    camera.updateMatrixWorld();
    eye.frustum.setFromProjectionMatrix(eye.m.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
    const cx = camera.position.x, cz = camera.position.z, inView = (x: number, y: number, z: number, r: number) => { eye.ball.center.set(x, y + 0.9, z); eye.ball.radius = r; return eye.frustum.intersectsSphere(eye.ball); };

    // Somebody in view stays, and nobody comes into being in view: only whole groups that cannot be seen change.
    const seen = new Set<number>();
    for (let i = 0; i < n; i++) { const p = people[i]!; if (Math.hypot(p.x - cx, p.z - cz) < SEEN && inView(p.x, 0, p.z, 1.2)) seen.add(p.group); }
    const list: { id: number; rank: number }[] = [...groups.current.list];
    for (let i = planned; i < n; i++) list.push({ id: people[i]!.group, rank: people[i]!.rank });
    for (const g of list) { const want = g.rank < share, had = chosen.get(g.id); if (had === undefined || (had !== want && !seen.has(g.id))) chosen.set(g.id, want); }
    if (chosen.size > 200) { const live = new Set(list.map((g) => g.id)); for (const id of chosen.keys()) if (!live.has(id)) chosen.delete(id); }

    const shown: { p: Person; o: Own; d: number }[] = [];
    let around = 0;
    for (let i = 0; i < n; i++) {
      const p = people[i]!;
      if (!chosen.get(p.group)) continue;
      const d = Math.hypot(p.x - cx, p.z - cz), clip = clipFor(p, p.look);
      let o = own.get(p.id);
      if (!o) own.set(p.id, (o = { x: p.x, y: p.floor ?? groundAt(p.x, p.z, 0.6), z: p.z, ox: 0, oz: 0, yaw: p.yaw, clip, since: -Infinity, seen: t }));
      if (o.clip !== clip) { if (o.pose) o.from = o.pose; o.clip = clip; o.since = t; }
      o.seen = t;
      o.yaw += angleDelta(o.yaw, p.yaw) * (1 - Math.exp(-8 * dt));
      if (Math.hypot(p.x - me.x, p.z - me.z) < 35) around++;
      if (Math.abs(p.x + 23.5) < 5 && Math.abs(p.z + 101.9) < 5) crowd.atGate = true;
      shown.push({ p, o, d });
    }
    shown.sort((a, b) => a.d - b.d);
    const players = [me, ...remotes.values()];
    shown.forEach(({ p, o, d }, i) => {
      let px = 0, pz = 0;
      if (d < 30 && !p.seat && p.floor === undefined) {
        const x = p.x + o.ox, z = p.z + o.oz, away = (qx: number, qz: number, room: number, k: number) => {
          const dx = x - qx, dz = z - qz, e = Math.hypot(dx, dz);
          if (e >= room) return;
          // Straight ahead of them: to their left, as on a road.
          const ahead = e < 0.05 || (p.speed > 0 && (dx * Math.sin(p.yaw) + dz * Math.cos(p.yaw)) / e < -0.75), f = ((room - e) / room) * k;
          px += (ahead ? Math.cos(p.yaw) : dx / e) * f;
          pz += (ahead ? -Math.sin(p.yaw) : dz / e) * f;
        };
        for (const q of players) if (Math.abs(q.y - o.y) < 1.5) away(q.x, q.z, q.riding ? 1.6 : ROOM, 1.7);
        for (let j = 0; j < shown.length && shown[j]!.d < d + 1; j++) { const q = shown[j]!; if (q.p.group !== p.group && !q.p.seat) away(q.p.x + q.o.ox, q.p.z + q.o.oz, 0.6, 0.6); }
        const l = Math.hypot(px, pz);
        if (l > 1) { px /= l; pz /= l; }
        if (l && isBlocked(p.x + px, p.z + pz, o.y, 0.25)) px = pz = 0;
      }
      // Everybody makes way for a bus on the road, to the side they are on.
      if (!p.seat && p.floor === undefined) for (const b of buses) if (onRoad(b)) {
        const { ahead, left } = toBus(b.pose, p.x, p.z), room = BUS.half + 0.9;
        if (Math.abs(left) > room || ahead < -BUS.tail - 1 || ahead > BUS.nose + 7) continue;
        for (const side of left < 0 ? [-1, 1] : [1, -1]) { const q = fromBus(b.pose, ahead, side * room); if (isBlocked(q.x, q.z, o.y, 0.2)) continue; px = q.x - p.x; pz = q.z - p.z; break; }
      }
      const k = 1 - Math.exp(-(px || pz ? 7 : p.floor === undefined ? 2.5 : 30) * dt);
      o.ox += (px - o.ox) * k;
      o.oz += (pz - o.oz) * k;
      const x = p.x + o.ox, z = p.z + o.oz;
      if (o.x !== x || o.z !== z || p.seat) { const y = floor(p, x, z, o.y); o.y += (y - o.y) * (1 - Math.exp(-14 * dt)); o.x = x; o.z = z; }
      if (d > SEEN || Math.hypot(d, camera.position.y - o.y - 1.4) < (me.bus ? 0.42 : 0.9) || !inView(x, o.y, z, d < 25 ? 3.5 : 1.6)) { o.pose = undefined; return; }
      const phase = phaseOf(p, o.clip, now), [most, reach] = NEAR[quality];
      if (d < reach && troupe.near.mesh.count < most && i < most * 3) {
        const pose = clipOf(o.clip).pose(phase), f = (t - o.since) / 1000 / FADE;
        o.pose = o.from && f < 1 ? mix(o.from, pose, f * f * (3 - 2 * f)) : pose;
        troupe.addNear(p.look, x, o.y, z, o.yaw, o.clip, o.pose, (t / 1000 + (p.id % 97) * 1.1) % 4.1 < 0.13);
      } else { o.pose = undefined; troupe.addFar(p.look, x, o.y, z, o.yaw, o.clip, phase); }
    });
    troupe.done();
    if (own.size > 160) for (const [id, o] of own) if (o.seen < t - 3000) own.delete(id);
    Object.assign(crowd, { out: n, shown: shown.length, near: troupe.near.mesh.count });

    if (t > tick.current.sound) { tick.current.sound = t + 400; chatter(inFeeHall(me.x, me.z) ? around * 0.25 : around); }
    for (const m of mouths) {
      const o = own.get(m.who);
      if (t < m.until && o && o.seen === t) Object.assign(m.body, { x: o.x, y: o.y - (o.clip.startsWith('sit') ? 0.45 : 0), z: o.z });
      else m.body.y = -100;
    }
    if (t > tick.current.talk) {
      tick.current.talk = t + 2600;
      // By the campus clock, so that friends standing together hear about the same.
      const beat = Math.floor(now / 2600), free = mouths.find((m) => t > m.until), who = shown.filter(({ p, o, d }) => d < 13 && CHATTY.has(p.doing) && inView(o.x, o.y, o.z, 0.2) && !mouths.some((m) => m.who === p.id && t < m.until + 9000));
      if (free && who.length && beat % 3) {
        const s = who[beat % who.length]!;
        Object.assign(free, { who: s.p.id, until: t + 5200 });
        bubble(free.id, LINES[(beat * 7 + s.p.id) % LINES.length]!);
      }
    }
  });
  return <>
    <primitive object={troupe.near.mesh} /><primitive object={troupe.far.mesh} />
    {mouths.map((m) => <Bubble key={m.id} id={m.id} body={m.body} />)}
  </>;
}
