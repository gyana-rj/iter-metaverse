import { ANIM, CARRY_SPEED, GUARD, HUT, OPEN_LEAF, fromBackGate, PITCH, SPRINT_SPEED, STEP_HEIGHT, WALK_SPEED, WOODS_SPRINT, WOODS_WALK, YARD, drive, groundAt, hitsCeiling, inFeeHall, inWoods, isBlocked, moveWithCollision, woodsHeight } from '@iter/shared';
import { useFrame, useThree } from '@react-three/fiber';
import { useEffect, useRef } from 'react';
import * as THREE from 'three';
import { eyeAt, seatPlace } from '../bus/state.ts';
import { selfWalk } from '../fees/self.ts';
import { powersOn } from '../guardian/state.ts';
import { readInput, updateActions } from '../input.ts';
import { shift } from '../hud/keyboard.ts';
import { angleDelta, doCamp, interpolateRemotes, me, remotes, send, sendMove } from '../net.ts';
import { get, set, useStore } from '../store.ts';
import { Avatar } from './Avatar.tsx';

const GRAVITY = 22, JUMP = 7.4, SEND_EVERY = 1 / 20;
const cam = { bus: 0, dist: 8, shown: 8, lift: 0, sit: 0, upAt: 0, x: 0, y: 0 };
/** In the woods the camera looks straight through trunks (they turn see-through), so only the ground and the hut are in its way. */
const blocksCamera = (x: number, y: number, z: number) => (inWoods(x)
  ? y < woodsHeight(x, z) + 0.35 || (y < woodsHeight(x, z) + 4.2 && Math.abs(x - HUT.x) < HUT.w / 2 + 0.6 && Math.abs(z - HUT.z) < HUT.d / 2 + 0.6)
  : isBlocked(x, z, y - STEP_HEIGHT, 0.25) || hitsCeiling(x, z, y));

/** Drag to orbit, wheel or pinch to zoom. */
function useOrbit() {
  const el = useThree((s) => s.gl.domElement);
  useEffect(() => {
    const active = new Map<number, { x: number; y: number }>();
    const gap = () => { const [a, b] = [...active.values()]; return a && b ? Math.hypot(a.x - b.x, a.y - b.y) : 0; };
    const zoom = (f: number) => { cam.dist = Math.max(2.5, Math.min(22, cam.dist * f)); };
    const down = (e: PointerEvent) => {
      (document.activeElement as HTMLElement | null)?.blur();
      el.setPointerCapture(e.pointerId);
      active.set(e.pointerId, { x: e.clientX, y: e.clientY });
    };
    const move = (e: PointerEvent) => {
      const p = active.get(e.pointerId);
      if (!p) return;
      const before = gap(), dx = e.clientX - p.x, dy = e.clientY - p.y;
      Object.assign(p, { x: e.clientX, y: e.clientY });
      if (active.size > 1) return zoom(before / (gap() || before));
      me.camYaw -= dx * 0.006;
      me.camPitch = Math.max(-0.12, Math.min(1.35, me.camPitch + dy * 0.005));
    };
    const up = (e: PointerEvent) => active.delete(e.pointerId);
    const wheel = (e: WheelEvent) => { e.preventDefault(); zoom(Math.exp(e.deltaY * 0.0012)); };
    el.addEventListener('pointerdown', down);
    el.addEventListener('pointermove', move);
    el.addEventListener('pointerup', up);
    el.addEventListener('pointercancel', up);
    el.addEventListener('wheel', wheel, { passive: false });
    return () => {
      el.removeEventListener('pointerdown', down);
      el.removeEventListener('pointermove', move);
      el.removeEventListener('pointerup', up);
      el.removeEventListener('pointercancel', up);
      el.removeEventListener('wheel', wheel);
    };
  }, [el]);
}

/** Nobody walks into The Woods before they have said whether they want to be scared. */
function askAtGate(fromX: number, fromZ: number) {
  if (get().courage || get().owner?.look || inWoods(me.x)) return; // nothing hunts the Guardian
  const { out, along } = fromBackGate(me.x, me.z);
  if (Math.abs(out) > 2.2 || Math.abs(along - OPEN_LEAF.s) > 1.9) return;
  Object.assign(me, { x: fromX, z: fromZ });
  if (get().modal === 'none') set({ modal: 'gate' });
}

function stepLocal(dt: number) {
  const inp = readInput();
  if (me.bus) { // the bus carries me, and what I look at turns with it
    const { yaw } = seatPlace(me.bus);
    if (cam.bus) me.camYaw += angleDelta(cam.bus, yaw);
    cam.bus = yaw || 1e-9;
    inp.jump = false;
    Object.assign(me, seatPlace(me.bus), { anim: ANIM.idle, vy: 0, speed: 0 });
    return;
  }
  cam.bus = 0;
  const { race, myId } = get();
  if (race.phase === 'countdown' && race.racers.some((r) => r.id === myId)) Object.assign(inp, { x: 0, y: 0, jump: false }); // held on the grid
  const mag = me.riding ? 0 : Math.min(1, Math.hypot(inp.x, inp.y));
  if (me.seat !== undefined) { // the server stands you up; until then you stay put
    if ((mag > 0.1 || inp.jump) && performance.now() - cam.upAt > 400) { cam.upAt = performance.now(); doCamp('stand'); }
    inp.jump = false;
    me.anim = ANIM.idle;
    return;
  }
  if (performance.now() < (me.pinnedUntil ?? 0)) { // held on the ground until it is over
    inp.jump = false;
    Object.assign(me, { anim: ANIM.idle, vy: 0, y: groundAt(me.x, me.z, me.y) });
    return;
  }
  const strong = !inWoods(me.x) && powersOn();
  const loaded = me.goods?.item === 'block';
  if (loaded) Object.assign(inp, { sprint: false, jump: false }); // both arms are full
  const ground = groundAt(me.x, me.z, me.y);
  let grounded = me.y <= ground + 0.001 && me.vy <= 0;
  if (inp.jump && grounded && !me.riding) {
    me.vy = strong ? GUARD.jump : JUMP;
    grounded = false;
  }
  inp.jump = false;
  if (me.riding) {
    drive(me, inp.y, Math.max(-1, Math.min(1, inp.x)), dt);
    // Settle in behind the scooter; dragging still lets you look around.
    if (Math.abs(me.speed) > 1) me.camYaw += angleDelta(me.camYaw, me.yaw + Math.PI) * (1 - Math.exp(-3.5 * dt));
  }
  if (mag > 0.1) {
    const speed = (loaded ? CARRY_SPEED * 0.95 : inWoods(me.x) ? (inp.sprint ? WOODS_SPRINT : WOODS_WALK) : inp.sprint ? SPRINT_SPEED * (strong ? GUARD.run : 1) : WALK_SPEED) * mag;
    const len = Math.hypot(inp.x, inp.y), s = Math.sin(me.camYaw), c = Math.cos(me.camYaw);
    const dx = (-s * inp.y + c * inp.x) / len, dz = (-c * inp.y - s * inp.x) / len;
    const { x, z } = me;
    moveWithCollision(me, dx * speed * dt, dz * speed * dt);
    askAtGate(x, z);
    // The server's rule, so that nobody is pulled back: without a card you stay on the road outside.
    if (!me.cleared) Object.assign(me, { x: Math.min(me.x, YARD.east - 0.3), z: Math.min(me.z, YARD.north - 0.3) });
    me.yaw = Math.atan2(dx, dz);
    me.emote = 0;
  }
  const led = !me.riding && selfWalk(dt, mag > 0.1);
  const floor = groundAt(me.x, me.z, me.y);
  if (grounded && Math.abs(me.y - floor) <= STEP_HEIGHT) me.y = floor;
  else {
    me.vy -= GRAVITY * dt;
    me.y += me.vy * dt;
    if (me.y <= floor) {
      me.y = floor;
      me.vy = 0;
    }
  }
  const air = me.y > floor + 0.05 && !me.riding;
  me.anim = air ? ANIM.jump : led || performance.now() < me.ledUntil ? ANIM.walk : mag > 0.1 ? (inp.sprint ? ANIM.run : ANIM.walk) : ANIM.idle;
}

export function LocalPlayer() {
  useOrbit();
  const mine = useStore((s) => s.players.find((p) => p.id === s.myId)), online = useStore((s) => s.status === 'online');
  const aboard = useStore((s) => s.seats.some(([id]) => id === s.myId)); // from my seat I see the bus and not myself
  const since = useRef(0), looks = useRef(0), look = useRef(new THREE.Vector3());

  useFrame(({ camera, clock, size }, dtRaw) => {
    const dt = Math.min(dtRaw, 0.1);
    if (!online) {
      // Slow flyover behind the join screen.
      const a = clock.elapsedTime * 0.05 + 2.4;
      camera.position.set(25 + Math.sin(a) * 105, 48, 5 + Math.cos(a) * 105);
      camera.lookAt(25, 0, 5);
      return;
    }
    stepLocal(dt);
    since.current += dt;
    if (since.current >= SEND_EVERY) {
      since.current %= SEND_EVERY;
      sendMove();
      // Nothing may appear or move where you are looking, so the server has to know where that is.
      if (inWoods(me.x) && ++looks.current % 4 === 0) send({ t: 'gaze', yaw: Math.atan2(-Math.sin(me.camYaw), -Math.cos(me.camYaw)) });
    }
    updateActions();
    const near = Math.hypot(me.x - PITCH.x, me.z - PITCH.z) < 24;
    if (near !== get().nearMatch) set({ nearMatch: near });
    // On the pitch the camera sits higher and further back, so the ball at your feet stays in view.
    cam.lift += (Number(get().onPitch) - cam.lift) * (1 - Math.exp(-3 * dt));
    cam.sit += (Number(me.seat !== undefined) - cam.sit) * (1 - Math.exp(-3 * dt));
    const pitch = Math.min(1.35, me.camPitch + 0.24 * cam.lift), dist = cam.dist * (inWoods(me.x) ? 0.62 : 1) + 2 * cam.lift; // closer under the trees
    // From a seat you look at the circle and not at yourself.
    const cx = me.x + Math.sin(me.yaw) * 1.5 * cam.sit, cz = me.z + Math.cos(me.yaw) * 1.5 * cam.sit;

    // Pull the camera in when a wall is between it and the player.
    const hx = Math.sin(me.camYaw) * Math.cos(pitch), hy = Math.sin(pitch), hz = Math.cos(me.camYaw) * Math.cos(pitch);
    const ty = me.y + 1.6 - 0.65 * cam.sit;
    const indoors = inFeeHall(me.x, me.z), stepBack = indoors ? 0.1 : 0.3;
    let free = indoors ? 0.3 : 1.2;
    while (free < dist && !blocksCamera(cx + hx * free, ty + hy * free, cz + hz * free)) free += stepBack;
    if (indoors) free = Math.max(0.1, free - stepBack); // the last spot that was clear: in a room the wall itself would show
    free = Math.min(free, dist);
    cam.shown = free < cam.shown ? free : cam.shown + (free - cam.shown) * (1 - Math.exp(-6 * dt));
    const px = cx + hx * cam.shown, pz = cz + hz * cam.shown;
    camera.position.set(px, Math.max(inWoods(px) ? woodsHeight(px, pz) + 0.3 : 0.3, ty + hy * cam.shown), pz);
    camera.lookAt(look.current.set(cx, ty, cz));
    if (me.bus) { const e = eyeAt(me.bus); camera.position.set(e.x, e.y, e.z); camera.lookAt(e.x - hx, e.y - hy, e.z - hz); }
    // While a phone's keyboard is up, the middle of the picture moves to where it can be seen.
    cam.x += (shift.x - cam.x) * (1 - Math.exp(-10 * dt));
    cam.y += (shift.y - cam.y) * (1 - Math.exp(-10 * dt));
    const view = camera as THREE.PerspectiveCamera;
    if (Math.hypot(cam.x, cam.y) > 0.5) view.setViewOffset(size.width, size.height, -cam.x, -cam.y, size.width, size.height);
    else if (view.view?.enabled) view.clearViewOffset();
  }, -1);

  return online && mine && !aboard ? <Avatar info={mine} body={me} /> : null;
}

export function RemotePlayers() {
  const players = useStore((s) => s.players), myId = useStore((s) => s.myId), woods = useStore((s) => s.woods);
  useFrame(interpolateRemotes, -1);
  return players.map((p) => {
    const body = remotes.get(p.id);
    return p.id === myId || !body || p.woods !== woods ? null : <Avatar key={p.id} info={p} body={body} />;
  });
}
