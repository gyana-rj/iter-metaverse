import { CHORDS, KICK_CHARGE, REACTIONS, atCamp, freeSeat, WOODPILE, inYard, nearFire, nearSpot, atBarrier, LEADERBOARD, NOTICEBOARD, atStart, canMount, onPitch, type EmoteId } from '@iter/shared';
import { talk } from './voice.ts';
import { beside } from './camp/state.ts';
import { busActions } from './bus/ride.ts';
import { doCamp, emote, kick, me, playChord, remotes, send, tellBusy, toggleLantern } from './net.ts';
import { askFees, feeActions } from './fees/state.ts';
import { guardianKey } from './guardian/state.ts';
import { lookAtCard, shown } from './gate/state.ts';
import { shopActions, takeOne } from './shops/state.ts';
import { type Action, get, set } from './store.ts';

/** Read by the local player each frame; written by the keyboard and the touch controls. */
export const input = { x: 0, y: 0, sprint: false, jump: false };
export const stick = { x: 0, y: 0 };
/** When the kick was pressed; 0 while it is not held. */
export const charge = { at: 0 };
export const chargePower = () => (charge.at ? Math.min(1, (performance.now() - charge.at) / KICK_CHARGE) : 0);
const keys = new Set<string>();

const typing = () => /^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement?.tagName ?? '');
const paused = () => typing() || get().modal !== 'none' || get().status !== 'online';
const axis = (pos: string[], neg: string[]) => Number(pos.some((k) => keys.has(k))) - Number(neg.some((k) => keys.has(k)));

export function readInput() {
  if (paused()) {
    keys.clear();
    charge.at = 0;
    Object.assign(input, { x: 0, y: 0, sprint: false, jump: false });
    return input;
  }
  input.x = axis(['KeyD', 'ArrowRight'], ['KeyA', 'ArrowLeft']) + stick.x;
  input.y = axis(['KeyW', 'ArrowUp'], ['KeyS', 'ArrowDown']) + stick.y;
  input.sprint = keys.has('ShiftLeft') || keys.has('ShiftRight') || Math.hypot(stick.x, stick.y) > 0.92;
  if (keys.has('Space')) input.jump = true;
  if (get().onPitch) input.jump = false; // Space kicks here
  return input;
}

export const inMatch = (s = get()) => s.futsal.slots.some((p) => p.id === s.myId);
export function pressKick() {
  if (!charge.at && get().onPitch && inMatch()) charge.at = performance.now();
}
export function releaseKick() {
  if (charge.at) kick(chargePower());
  charge.at = 0;
}

/** Everything that depends on where you stand: a key on desktop, a button on touch. */
export const ACTIONS: Record<Action, { key: string; label: string; run: () => void }> = {
  futsal: { key: 'E', label: 'Join match', run: () => send({ t: 'futsal:join' }) },
  ride: { key: 'E', label: 'Ride scooter', run: () => send({ t: 'ride', on: true }) },
  dismount: { key: 'E', label: 'Get off', run: () => send({ t: 'ride', on: false }) },
  race: { key: 'R', label: 'Group race', run: () => send({ t: 'race' }) },
  // The label says which ghost you have now; pressing swaps it.
  'ghost-mine': { key: 'G', label: 'Ghost: my best', run: () => set({ ghost: 'record' }) },
  'ghost-record': { key: 'G', label: 'Ghost: record', run: () => set({ ghost: 'mine' }) },
  ranks: { key: 'E', label: 'Leaderboard', run: () => set({ modal: 'ranks' }) },
  board: { key: 'E', label: 'Read notices', run: () => set({ modal: 'notices' }) },
  log: { key: 'E', label: 'Take a log', run: () => doCamp('log') },
  feed: { key: 'E', label: 'Add the log', run: () => doCamp('feed') },
  sit: { key: 'E', label: 'Sit', run: () => doCamp('sit', Math.max(0, freeSeat(me, get().camp.seats))) },
  camp: { key: 'E', label: 'Things to do', run: () => set({ modal: 'camp' }) },
  agree: { key: 'R', label: 'I agree', run: () => doCamp('agree') },
  over: { key: 'E', label: 'Hold over the fire', run: () => doCamp('over') },
  out: { key: 'E', label: 'Pull it out', run: () => doCamp('out') },
  eat: { key: 'R', label: 'Eat', run: () => doCamp('eat') },
  sip: { key: 'E', label: 'Sip', run: () => doCamp('sip') },
  cheers: { key: 'R', label: 'Cheers', run: () => doCamp('cheers') },
  strum: { key: 'E', label: 'Strum', run: () => playChord(get().chord) },
  pass: { key: 'G', label: 'Pass it on', run: () => doCamp('pass') },
  down: { key: 'F', label: 'Put down', run: () => doCamp('down') },
  end: { key: 'E', label: 'End the story', run: () => doCamp('down') },
  brand: { key: 'G', label: 'Take a torch', run: () => doCamp('brand') },
  douse: { key: 'F', label: 'Put out the torch', run: () => doCamp('brand') },
  gasp: { key: 'E', label: 'Gasp', run: () => react('Gasp') },
  laugh: { key: 'R', label: 'Laugh', run: () => react('Laugh') },
  clap: { key: 'G', label: 'Clap', run: () => react('Clap') },
  'show-pass': { key: 'E', label: 'Show ID or gate pass', run: () => set({ modal: 'pass' }) },
  'see-card': { key: 'C', label: 'Look at the ID card', run: lookAtCard },
  slip: { key: 'E', label: 'Take a fee slip', run: () => askFees('slip') },
  queue: { key: 'E', label: 'Join a line', run: () => askFees('join') },
  pay: { key: 'E', label: 'Give the slip to the clerk', run: () => askFees('pay') },
  unqueue: { key: 'F', label: 'Leave the line', run: () => askFees('leave') },
  'bus-on': { key: 'E', label: 'Board the bus', run: () => set({ modal: 'bus' }) },
  'bus-off': { key: 'E', label: 'Get off the bus', run: () => send({ t: 'bus', act: 'off' }) },
  'bus-seat': { key: 'R', label: 'Change seat', run: () => set({ modal: 'bus' }) },
  shop: { key: 'E', label: 'Shop menu', run: () => set({ modal: 'shop' }) },
  bite: { key: 'E', label: 'Eat one', run: () => send({ t: 'goods', act: 'bite' }) },
  take: { key: 'R', label: 'Take a momo', run: takeOne },
  read: { key: 'R', label: 'Look at it', run: () => set({ modal: 'paper' }) },
  away: { key: 'F', label: 'Put it away', run: () => send({ t: 'goods', act: 'away' }) },
  'ice-down': { key: 'F', label: 'Put the ice down', run: () => send({ t: 'goods', act: 'down' }) },
  lantern: { key: 'F', label: 'Lantern', run: toggleLantern },
};
const react = (name: string) => doCamp('react', REACTIONS.findIndex((r) => r.name === name));
/** What you can do on your seat: never more than three things at once. */
function seatActions(s = get()): Action[] {
  const vote: Action[] = s.camp.vote && !s.camp.vote.ids.includes(s.myId) ? ['agree'] : [];
  if (me.held === 'torch') return ['end'];
  if (s.camp.story) return ['gasp', 'laugh', 'clap'];
  const free = beside(me.seat!).some((id) => !remotes.get(id)?.held);
  if (me.held === 'stick') return me.item?.over ? ['out'] : ['over', 'eat', free ? 'pass' : 'down'];
  if (me.held === 'cup') return ['sip', 'cheers', free ? 'pass' : 'down'];
  if (me.held === 'guitar') return free ? ['strum', 'pass', 'down'] : ['strum', 'down'];
  return ['camp', ...vote];
}
/** Called every frame; only touches the store when something changed. */
export function updateActions() {
  tellBusy(paused());
  const s = get(), pitch = onPitch(me.x, me.z), start = atStart(me.x, me.z);
  if (pitch !== s.onPitch || start !== s.atStart) set({ onPitch: pitch, atStart: start });
  if (me.bus) { const list = busActions(); if (list.join() !== s.actions.join()) set({ actions: list }); return; }
  const list: Action[] = me.seat !== undefined ? seatActions(s) : s.woods && !me.held ? ['lantern'] : [];
  if (me.seat === undefined && s.woods && !me.held && atCamp(me)) {
    if (!nearSpot(me, WOODPILE) && freeSeat(me, s.camp.seats) >= 0) list.push('sit');
    if (s.camp.vote && !s.camp.vote.ids.includes(s.myId)) list.push('agree');
  }
  if (s.woods && me.seat === undefined && !me.held && nearSpot(me, WOODPILE)) list.push('log');
  if (me.held === 'log' && nearFire(me)) list.push('feed');
  if (s.woods && me.seat === undefined && !me.held && nearFire(me)) list.push('brand');
  if (me.held === 'brand') list.push('douse');
  if (!me.cleared && !s.woods && atBarrier(me) && !(me.card && me.card.to > performance.now())) list.push('show-pass');
  if (shown() !== undefined) list.push('see-card');
  list.push(...feeActions(), ...shopActions(), ...busActions());
  const racing = s.race.racers.some((r) => r.id === s.myId);
  const toBoard = Math.hypot(me.x - NOTICEBOARD.x, me.z - NOTICEBOARD.z), toRanks = Math.hypot(me.x - LEADERBOARD.x, me.z - LEADERBOARD.z);
  if (me.riding) list.push('dismount');
  else if (pitch && !inMatch()) list.push('futsal');
  else if (Math.min(toBoard, toRanks) < 4.5) list.push(toRanks < toBoard ? 'ranks' : 'board');
  else if (canMount(me.x, me.z) || (s.owner?.look && me.cleared && !s.woods && inYard(me.x, me.z))) list.push('ride');
  if (start && !racing && (s.race.phase === 'idle' || s.race.phase === 'lobby')) list.push('race');
  if (start && me.riding && s.best && s.record) list.push(`ghost-${s.ghost}`);
  const near = s.woods && atCamp(me);
  if (near !== s.atCamp) set({ atCamp: near });
  if (list.join() !== s.actions.join()) set({ actions: list });
}
const act = (code: string) => get().actions.map((a) => ACTIONS[a]).find((a) => `Key${a.key}` === code)?.run();

export function listenKeyboard() {
  const down = (e: KeyboardEvent) => {
    if (e.code === 'Escape') {
      set({ modal: 'none' });
      (document.activeElement as HTMLElement | null)?.blur();
      return;
    }
    if (paused() || e.metaKey || e.ctrlKey || e.altKey) return;
    if (e.code === 'Enter' && document.activeElement?.tagName !== 'BUTTON') {
      e.preventDefault();
      window.dispatchEvent(new Event('focus-chat'));
      return;
    }
    if (e.code.startsWith('Arrow') || e.code === 'Space') {
      e.preventDefault();
      // Otherwise Space would re-press the last clicked HUD button.
      (document.activeElement as HTMLElement | null)?.blur();
    }
    keys.add(e.code);
    if (e.repeat) return;
    const n = Number(/^Digit([1-6])$/.exec(e.code)?.[1]);
    if (me.held === 'guitar' && n <= CHORDS.length) playChord(n - 1);
    else if (n <= 3) emote(n as EmoteId);
    if (e.code === 'Space') pressKick();
    act(e.code);
    guardianKey(e.code, true, get().actions.some((a) => `Key${ACTIONS[a].key}` === e.code));
    if (e.code === 'KeyV') talk(true);
    if (e.code === 'KeyL') set({ modal: 'ranks' });
  };
  const up = (e: KeyboardEvent) => {
    keys.delete(e.code);
    if (e.code === 'Space') releaseKick();
    guardianKey(e.code, false, false);
    if (e.code === 'KeyV') talk(false);
  };
  const clear = () => { keys.clear(); talk(false); }, hidden = () => { if (document.hidden) tellBusy(true); }; // shown again, updateActions says so
  window.addEventListener('keydown', down);
  window.addEventListener('keyup', up);
  window.addEventListener('blur', clear);
  document.addEventListener('visibilitychange', hidden);
  return () => {
    window.removeEventListener('keydown', down);
    window.removeEventListener('keyup', up);
    window.removeEventListener('blur', clear);
    document.removeEventListener('visibilitychange', hidden);
  };
}
