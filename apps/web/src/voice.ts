import type { ServerMessage, Signal } from '@iter/shared';
import { audioContext, unlockAudio } from './audio.ts';
import { bus, duck } from './camp/sound.ts';
import { type Body, me, remotes, send } from './net.ts';
import { get, set, toast } from './store.ts';

/** One other person in the call. */
interface Peer {
  pc: RTCPeerConnection; element: HTMLAudioElement;
  source?: MediaStreamAudioSourceNode; gain?: GainNode; place?: PannerNode; meter?: AnalyserNode;
  /** Addresses that came before the call did. */ early: RTCIceCandidateInit[];
  /** Addresses of ours, sent a few at a time. */ mine: NonNullable<Signal['ice']>; timer?: ReturnType<typeof setTimeout>;
  tries: number; loudAt: number;
  /** Steps of one call happen one after the other. */ work: Promise<void>;
}
const peers = new Map<number, Peer>();
let mic: MediaStream | undefined, ownMeter: AnalyserNode | undefined, ownSource: MediaStreamAudioSourceNode | undefined, ownLoudAt = 0;
let config: RTCConfiguration = {}, clock: ReturnType<typeof setInterval> | undefined, held = false, listed = false, asked = 0;
const RETRIES = 3, LOUD = 0.012, HOLD_MS = 350;
const update = (v: Partial<ReturnType<typeof get>['voice']>) => set({ voice: { ...get().voice, ...v } });

/** Asks for the microphone, then for a place. Only ever called from a tap. */
export async function joinVoice() {
  if (mic || get().voice.asking) return;
  unlockAudio();
  if (!navigator.mediaDevices) return toast('Voice needs a secure address (https)');
  const mine = ++asked;
  update({ asking: true });
  try {
    const stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true } });
    // They walked away, or left, while the browser was asking.
    if (mine !== asked || !get().atCamp) return stream.getTracks().forEach((t) => t.stop());
    mic = stream;
    const track = stream.getAudioTracks()[0]!;
    track.enabled = false;
    track.onended = () => { leaveVoice(); toast('The microphone was disconnected'); };
    const ctx = audioContext()!;
    ownSource = ctx.createMediaStreamSource(stream);
    ownSource.connect((ownMeter = ctx.createAnalyser()));
    send({ t: 'voice', on: true });
  } catch (e) {
    toast((e as Error).name === 'NotAllowedError' ? 'The browser is not allowed to use the microphone. You can change that beside the address.' : 'No microphone was found');
  } finally {
    if (mine === asked) update({ asking: false });
  }
}

/** Hangs up on everyone and lets go of the microphone. */
export function leaveVoice() {
  asked++;
  if (mic) send({ t: 'voice', on: false });
  mic?.getTracks().forEach((t) => { t.onended = null; t.stop(); });
  ownSource?.disconnect();
  mic = ownMeter = ownSource = undefined;
  held = listed = false;
  for (const id of [...peers.keys()]) hangUp(id);
  clearInterval(clock);
  clock = undefined;
  duck.on = false;
  update({ on: false, asking: false, live: false, speaking: [] });
}

/** Push to talk. */
export function talk(on: boolean) { held = on; setLive(); }
export function setAlways(on: boolean) { update({ always: on }); setLive(); }
function setLive() {
  const { voice, muted } = get(), live = voice.on && !muted && (voice.always || held), track = mic?.getAudioTracks()[0];
  if (track) track.enabled = live;
  if (live !== voice.live) update({ live });
}

export function heardVoice(m: Extract<ServerMessage, { t: 'voice' }>) {
  if (!mic) return send({ t: 'voice', on: false });
  config = { iceServers: m.servers, iceTransportPolicy: m.relay ? 'relay' : 'all' };
  // Asked again after a call broke: the same people, with addresses that work.
  for (const p of peers.values()) p.pc.setConfiguration(config);
  if (get().voice.on) return;
  update({ on: true });
  setLive();
  clock = setInterval(listenIn, 100);
}
/** Refused, or taken out. */
export const voiceRefused = () => { if (mic) leaveVoice(); };

/** The list of who is in voice changed: call the new ones, hang up on the others. */
export function voiceList(ids: number[] | null) {
  const { myId, voice } = get(), mine = !!ids?.includes(myId);
  if (!voice.on) return;
  if (!mine) { if (listed) { leaveVoice(); toast('You left voice'); } return; }
  listed = true;
  for (const id of peers.keys()) if (!ids!.includes(id)) hangUp(id);
  // Both sides see the same list, so one rule decides who calls whom.
  for (const id of ids!) if (id !== myId && !peers.has(id)) { const p = connect(id); if (myId > id) call(id, p); }
}

function connect(id: number): Peer {
  const pc = new RTCPeerConnection(config), p: Peer = { pc, element: new Audio(), early: [], mine: [], tries: 0, loudAt: 0, work: Promise.resolve() };
  peers.set(id, p);
  pc.onicecandidate = ({ candidate: c }) => {
    if (c?.candidate) p.mine.push({ candidate: c.candidate, sdpMid: c.sdpMid, sdpMLineIndex: c.sdpMLineIndex });
    p.timer ??= setTimeout(() => { p.timer = undefined; while (p.mine.length) send({ t: 'signal', to: id, ice: p.mine.splice(0, 12) }); }, 80);
  };
  pc.ontrack = ({ track }) => {
    const stream = new MediaStream([track]), ctx = audioContext()!;
    // Chrome gives a stream to Web Audio only while an element plays it too, and that one stays silent.
    p.element.srcObject = stream;
    p.element.muted = true;
    void p.element.play().catch(() => undefined);
    p.source = ctx.createMediaStreamSource(stream);
    p.gain = ctx.createGain();
    p.meter = ctx.createAnalyser();
    // Softer with distance than the fire is, so that the far side of the circle can still be understood.
    p.place = new PannerNode(ctx, { panningModel: 'HRTF', distanceModel: 'exponential', refDistance: 4, rolloffFactor: 1.4 });
    p.source.connect(p.gain).connect(p.place).connect(bus(ctx, 'voices'));
    p.gain.connect(p.meter);
    listenIn();
  };
  pc.onconnectionstatechange = () => {
    if (pc.connectionState === 'connected') p.tries = 0;
    if (pc.connectionState !== 'failed' || get().myId < id || p.tries++ >= RETRIES) return;
    send({ t: 'voice', on: true }); // fresh addresses, then the same call again
    setTimeout(() => { if (peers.get(id) === p) { pc.restartIce(); call(id, p); } }, 700 * p.tries);
  };
  return p;
}
function step(p: Peer, f: () => Promise<void>) {
  p.work = p.work.then(f).catch((e: unknown) => { if (p.pc.signalingState !== 'closed') console.warn('voice', (e as Error).message); });
}
const addMic = (p: Peer) => { const t = mic?.getAudioTracks()[0]; if (t && !p.pc.getSenders().some((s) => s.track)) p.pc.addTrack(t, mic!); };
const answerWith = async (id: number, { pc }: Peer) => {
  await pc.setLocalDescription();
  const { type, sdp } = pc.localDescription!;
  if (type === 'offer' || type === 'answer') send({ t: 'signal', to: id, sdp: { type, sdp } });
};
const call = (id: number, p: Peer) => step(p, async () => { addMic(p); await answerWith(id, p); });

export function heardSignal({ from, sdp, ice }: Extract<ServerMessage, { t: 'signal' }>) {
  const p = peers.get(from);
  if (!p) return;
  step(p, async () => {
    if (sdp) {
      if (sdp.type === 'offer' && get().myId > from) return; // calling is up to us
      await p.pc.setRemoteDescription(sdp);
      if (sdp.type === 'offer') { addMic(p); await answerWith(from, p); }
      for (const c of p.early.splice(0)) await p.pc.addIceCandidate(c);
    }
    for (const c of ice ?? []) if (p.pc.remoteDescription) await p.pc.addIceCandidate(c); else p.early.push(c);
  });
}

function hangUp(id: number) {
  const p = peers.get(id);
  if (!p) return;
  peers.delete(id);
  clearTimeout(p.timer);
  p.pc.onconnectionstatechange = null;
  p.pc.close();
  p.element.srcObject = null;
  for (const n of [p.source, p.gain, p.place]) n?.disconnect();
}

const samples = new Float32Array(1024);
function level(meter: AnalyserNode) {
  meter.getFloatTimeDomainData(samples);
  let sum = 0;
  for (const s of samples) sum += s * s;
  return Math.sqrt(sum / samples.length);
}
/** Ten times a second: puts each voice where its speaker is, and notices who is speaking. */
function listenIn() {
  const s = get(), now = performance.now(), speaking: number[] = [];
  const say = (id: number, b: Body) => { speaking.push(id); b.talk = { from: b.talk && b.talk.to > now ? b.talk.from : now, to: now + 500 }; };
  for (const [id, p] of peers) {
    const b = remotes.get(id);
    if (!p.gain || !p.place || !p.meter || !b) continue;
    const off = s.muteList.includes(id);
    // Muted for me: nothing of it is played, measured or mixed.
    p.gain.gain.value = off ? 0 : s.volumes[id] ?? 1;
    for (const { track } of p.pc.getReceivers()) if (track.enabled === off) track.enabled = !off;
    p.place.positionX.value = b.x;
    p.place.positionY.value = b.y + (b.seat === undefined ? 1.6 : 1.2);
    p.place.positionZ.value = b.z;
    if (!off && level(p.meter) > LOUD) p.loudAt = now;
    if (!off && now - p.loudAt < HOLD_MS) say(id, b);
  }
  if (s.voice.live && ownMeter && level(ownMeter) > LOUD) ownLoudAt = now;
  if (s.voice.live && now - ownLoudAt < HOLD_MS) say(s.myId, me);
  duck.on = speaking.length > 0;
  setLive(); // the Sound switch also closes the microphone
  if (speaking.join() !== s.voice.speaking.join()) update({ speaking });
}
/** For tests: what has arrived from each person. */
export const calls = () => Promise.all([...peers].map(async ([id, p]) => {
  const stats = [...(await p.pc.getStats()).values()] as { type: string; kind?: string; bytesReceived?: number; totalAudioEnergy?: number }[], sound = stats.find((r) => r.type === 'inbound-rtp' && r.kind === 'audio');
  return { id, state: p.pc.connectionState, bytes: sound?.bytesReceived ?? 0, energy: sound?.totalAudioEnergy ?? 0, level: p.meter ? level(p.meter) : 0 };
}));
