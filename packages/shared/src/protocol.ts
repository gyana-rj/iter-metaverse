import { z } from 'zod';
import type { BusNo, BusRow, Seated } from './bus.ts';
import { CAMP_ACTS, type CampDeed, type CampState } from './camp.ts';
import { PASS_REASONS, type Pass, type PassReason } from './gate.ts';
import { POWER_ACTS, type Danger, type Power } from './guardian.ts';
import type { FeeLines } from './hall.ts';
import type { ClockState } from './schedule.ts';
import { SLOTS, type Board, type Look, type Progress } from './progress.ts';
import { ITEM_IDS, type Goods, type IceRow, type ItemId, type Wallet } from './trade.ts';
import type { ShopId } from './shops.ts';
import type { HUNTERS, HunterRow, LightState, Scare, WildRow } from './wild.ts';

export const WALK_SPEED = 5.5;
export const SPRINT_SPEED = 11;
/** Highest legal feet position: top garden terrace plus a jump. */
export const MAX_Y = 3.2;
export const TICK_HZ = 20;
export const PICKUP_RADIUS = 2;
export const RELICS_LIVE = 12;
export const MAX_TEXT = 140;

export const HOODIE_COLORS = ['#e4572e', '#2e86ab', '#f2b134', '#3a7d44', '#7b4fa3', '#d1495b', '#1f2a44', '#e8e4da'] as const;
export const HAIR_STYLES = ['short', 'wavy', 'long'] as const;
/** Natural tones, light to deep. */
export const SKIN_TONES = ['#e6b48a', '#d9a274', '#bd8459', '#9c6340', '#74442c', '#4f2d1f'] as const;
export const HOSTELS = ['Day Scholar', 'BH-1', 'BH-2', 'BH-3', 'BH-4', 'BH-5', 'BH-6', 'BH-7', 'BH-8', 'BH-9', 'BH-10', 'LH-1', 'LH-2'] as const;
export const BRANCHES = ['CSE', 'CSIT', 'CS-AI', 'CS-DS', 'ECE', 'EEE', 'EE', 'ME', 'CE', 'MCA', 'MBA'] as const;
export const YEARS = ['26', '27', '28', '29', '30'] as const;
export const RELIC_KINDS = ['Chai Cup', 'Lab Record', 'ID Card', 'Attendance Sheet', 'Canteen Token'] as const;
export const ANIM = { idle: 0, walk: 1, run: 2, jump: 3 } as const;
export const EMOTES = { 1: 'Wave', 2: 'Cheer', 3: 'Dance' } as const;
export const ADMIN_ACTS = ['delete', 'mute', 'unmute', 'kick', 'ban'] as const;
/** The three moves Dance becomes at a camp party. 4 is the spin after a goal. */
export const PARTY_MOVES = [5, 6, 7] as const;
export type EmoteId = keyof typeof EMOTES | (typeof PARTY_MOVES)[number];

/** Drops control and invisible direction-changing characters, and collapses whitespace. */
export const cleanText = (s: string) => s.replace(/\s+/g, ' ').replace(/[\p{Cc}\p{Cf}]/gu, '').trim();
const text = (max: number) => z.string().max(max * 4).transform(cleanText).pipe(z.string().min(1).max(max));
const num = z.number(); // zod 4 rejects NaN and Infinity here

export const ProfileSchema = z.object({
  name: text(20),
  badge: z.string().regex(/^[A-Z-]{2,6} '\d\d$/),
  hostel: z.enum(HOSTELS),
  color: z.enum(HOODIE_COLORS),
  // Defaults, because profiles saved before these existed do not have them.
  hair: z.enum(HAIR_STYLES).default('short'),
  skin: z.enum(SKIN_TONES).default('#bd8459'),
});
export type Profile = z.infer<typeof ProfileSchema>;

export const ClientMessage = z.discriminatedUnion('t', [
  ProfileSchema.extend({ t: z.literal('join'), room: z.string().regex(/^[a-z0-9-]{1,24}$/).default('campus'), token: z.string().regex(/^[0-9a-f]{32}$/).optional() }),
  // `seq` echoes the last `correct` we applied, so the server can ignore moves sent before it.
  z.object({ t: z.literal('move'), seq: z.int(), x: num, y: num, z: num, yaw: num, anim: z.int().min(0).max(3) }),
  z.object({ t: z.literal('emote'), id: z.literal([1, 2, 3, 5, 6, 7]) }),
  z.object({ t: z.literal('chat'), text: text(MAX_TEXT), /** Only for the people round the fire. */ camp: z.boolean().default(false) }),
  z.object({ t: z.literal('teleport'), zoneId: z.string().max(40) }),
  z.object({ t: z.literal('gate'), card: z.enum(['college', 'visitor']), reason: z.enum(Object.keys(PASS_REASONS) as [PassReason, ...PassReason[]]).optional() }), // shown to a guard at the Main Gate
  z.object({ t: z.literal('fees'), act: z.enum(['slip', 'join', 'leave', 'pay']) }), // at the Fee Counter in A-Block
  z.object({ t: z.literal('card') }), // hold up my card for the people around me
  z.object({ t: z.literal('buy'), item: z.enum(ITEM_IDS), /** The words on a poster. */ text: text(MAX_TEXT).optional() }), // at that item's shop
  z.object({ t: z.literal('goods'), act: z.enum(['bite', 'away', 'down']) }), // what I hold: eat a piece, put it away, or put the ice down
  z.object({ t: z.literal('hold'), item: z.enum(ITEM_IDS) }), // out of my bag
  z.object({ t: z.literal('take'), id: z.int() }), // one momo from a friend's plate
  z.object({ t: z.literal('notice'), text: text(MAX_TEXT) }),
  z.object({ t: z.literal('bus'), act: z.enum(['sit', 'off']), bus: z.literal([0, 1]).default(0), seat: z.int().min(0).max(27).default(0) }), // take a seat, another one, or get off
  z.object({ t: z.literal('rush:start') }),
  z.object({ t: z.literal('futsal:join') }),
  z.object({ t: z.literal('kick'), power: num.min(0).max(1) }),
  z.object({ t: z.literal('ride'), on: z.boolean() }),
  z.object({ t: z.literal('lantern'), on: z.boolean() }),
  z.object({ t: z.literal('calm'), on: z.boolean() }), // calm mode in the woods: no scares
  z.object({ t: z.literal('busy'), on: z.boolean() }), // in a menu, typing or looking at another tab: nothing hunts them
  z.object({ t: z.literal('gaze'), yaw: num }), // where the camera points, only sent in the woods
  z.object({ t: z.literal('race') }), // opens a lobby at the start line, or joins it
  z.object({ t: z.literal('look'), look: z.partialRecord(z.enum(SLOTS), z.string().max(20)) }),
  // By player id. Both are private to the sender: the other person is never told.
  z.object({ t: z.literal('mute'), id: z.int(), on: z.boolean() }),
  z.object({ t: z.literal('report'), id: z.int() }),
  z.object({ t: z.literal('admin:login'), key: z.string().min(1).max(200) }),
  // The key is only ever sent in this message. The answer holds a pass that logs this browser in again.
  z.object({ t: z.literal('owner:login'), key: z.string().min(1).max(200) }),
  z.object({ t: z.literal('owner:pass'), pass: z.string().max(100) }),
  z.object({ t: z.literal('owner:out') }),
  z.object({ t: z.literal('owner:look'), on: z.boolean() }), // off: a normal student, without any powers
  z.object({ t: z.literal('power'), act: z.enum(POWER_ACTS), /** Whom to go to. */ id: z.int().optional() }),
  z.object({ t: z.literal('announce'), text: text(MAX_TEXT) }),
  z.object({ t: z.literal('invited'), yes: z.boolean() }), // the answer to the Guardian's call
  // `id` is a notice for 'delete' and a player for everything else.
  z.object({ t: z.literal('admin'), act: z.enum(ADMIN_ACTS), id: z.int() }),
  z.object({ t: z.literal('camp'), act: z.enum(CAMP_ACTS), n: z.int().min(0).max(11).default(0) }),
  // Asking again while in voice brings fresh addresses.
  z.object({ t: z.literal('voice'), on: z.boolean() }),
  // One step of setting up a call, passed on to one person in voice. Never any sound.
  z.object({
    t: z.literal('signal'), to: z.int(),
    sdp: z.object({ type: z.enum(['offer', 'answer']), sdp: z.string().max(7000) }).optional(),
    ice: z.array(z.object({ candidate: z.string().max(400), sdpMid: z.string().max(20).nullable(), sdpMLineIndex: z.int().min(0).max(9).nullable() })).max(12).optional(),
  }),
  z.object({ t: z.literal('ping'), ts: num }),
  /** Another hour for everyone on this server, to try things out. Only a server started for development listens. */
  z.object({ t: z.literal('clock'), minute: z.number().min(0).lt(1440).optional(), speed: z.number().min(1).max(3600).optional() }),
]);
export type ClientMessage = z.input<typeof ClientMessage>;

export interface PlayerInfo extends Profile { id: number; x: number; y: number; z: number; yaw: number; anim: number; riding: boolean; level: number; look: Look; /** The day (istDay) on which they lit all five lanterns, for the word beside the name. */ survivor?: number; /** In The Woods. Someone in the other place has no position here: x, y and z are 0. */ woods: boolean; lantern: boolean; /** Shown at the gate today. Without one they may not leave the yard. */ pass?: Pass; /** Has a receipt from the Fee Counter for this academic session. */ fees?: true; /** In their hands, from one of the shops. */ goods?: Goods; /** The owner of the game, in their Guardian look. */ guardian?: true }
export interface IceServer { urls: string[]; username: string; credential: string }
export type Signal = Pick<Extract<z.output<typeof ClientMessage>, { t: 'signal' }>, 'sdp' | 'ice'>;
export interface Notice { id: number; author: string; badge: string; text: string; at: number; /** Printed at GAYATRI. */ poster?: true }
/** What admins see when a player is reported. `chat` is oldest first. */
export interface Report { id: number; at: number; playerId: number; name: string; by: string; room: string; chat: { name: string; text: string }[]; /** What the server already did about it. */ note?: string }
export interface Relic { id: number; kind: number; x: number; z: number }
export interface Score { id: number; name: string; score: number }
export interface RushState {
  phase: 'idle' | 'countdown' | 'running' | 'podium';
  /** Time left in this phase. Relative, so client clocks do not matter. */
  remainMs: number;
  relics: Relic[];
  /** Sorted best first. During `podium` this is the final top 5. */
  scores: Score[];
}
export type Team = 0 | 1;
export type FutsalPhase = 'warmup' | 'countdown' | 'playing' | 'golden' | 'goal' | 'result';
/** Bots have negative ids. */
export interface FutsalSlot { id: number; name: string; team: Team }
export interface FutsalState { phase: FutsalPhase; remainMs: number; score: [number, number]; slots: FutsalSlot[]; ball: Vec3 }
/** People playing right now, by fast travel zone id. */
export type Counts = Record<'futsal' | 'race-start', number>;
export type Vec3 = [x: number, y: number, z: number];
export type SnapRow = [id: number, x: number, y: number, z: number, yaw: number, anim: number, riding?: 0 | 1];

export type GhostPoint = [x: number, z: number, yaw: number];
/** A lap and its path, one point every GHOST_STEP seconds. */
export interface LapRecord { name: string; ms: number; ghost: GhostPoint[] }
/** `next` counts gates passed; `ms` is null until the finish. */
export interface Racer { id: number; name: string; next: number; ms: number | null }
export interface RaceState { phase: 'idle' | 'lobby' | 'countdown' | 'running' | 'podium'; remainMs: number; /** Best placed first. */ racers: Racer[] }

/** Errors after which the client goes back to the join screen and does not reconnect by itself. */
export const GOODBYE = ['full', 'replaced', 'name', 'kicked', 'banned'] as const;

export type ServerMessage =
  | { t: 'welcome'; id: number; room: string; players: PlayerInfo[]; notices: Notice[]; rush: RushState; race: RaceState; record: LapRecord | null; board: Board; progress: Progress | null; counts: Counts; clock: ClockState }
  /** The time again, now and then. */
  | { t: 'clock'; clock: ClockState }
  | { t: 'joined'; player: PlayerInfo }
  | { t: 'left'; id: number }
  | { t: 'snap'; time: number; rows: SnapRow[] }
  | { t: 'correct'; seq: number; x: number; y: number; z: number; yaw: number }
  /** A guard looks at someone's card, lets them in, or they hold it up for friends. */
  | { t: 'gate'; id: number; e: 'check' | 'in' | 'show'; pass: Pass }
  /** The lines at the Fee Counter, for people near it. */
  | ({ t: 'fees' } & FeeLines)
  /** What happened to your own slip. `cut` sent you to the back; `late` and `gone` lost you your place. */
  | { t: 'fee'; e: 'slip' | 'joined' | 'stamping' | 'receipt' | 'cut' | 'late' | 'gone' | 'visitor' | 'no-slip' | 'full' }
  | { t: 'paid'; id: number }
  | ({ t: 'wallet' } & Wallet)
  | { t: 'goods'; id: number; goods: Goods | null }
  /** Someone ate a piece of it. */
  | { t: 'bite'; id: number; item: ItemId }
  /** The players in a shop's line, first the one being served, whose order is ready in `ms`. */
  | { t: 'counter'; shop: ShopId; line: [id: number, item: ItemId][]; ms: number }
  /** Every block of ice on campus. */
  | { t: 'ice'; blocks: IceRow[] }
  /** Where the college buses are: a few times a second while one drives. */
  | { t: 'bus'; rows: BusRow[] }
  /** Every player who sits in one. */
  | { t: 'seats'; rows: Seated[] }
  | { t: 'horn'; bus: BusNo }
  /** Your bus leaves the map: you are about to stand at the Main Gate. */
  | { t: 'edge' }
  | { t: 'place'; id: number; woods: boolean }
  | { t: 'lantern'; id: number; on: boolean }
  /** Where the animals are, and the Watcher for those who may see it. */
  | { t: 'wild'; rows: WildRow[]; watcher: [x: number, z: number, yaw: number] | null; hunter: HunterRow | null }
  /** A howl far away, the moment it runs at you, or that you got away. */
  | { t: 'hunt'; e: 'howl'; x: number; z: number }
  | { t: 'hunt'; e: 'chase'; by: (typeof HUNTERS)[number] }
  | { t: 'hunt'; e: 'survived' }
  | { t: 'scare'; kind: Scare; x: number; z: number }
  | { t: 'hush'; ms: number }
  | { t: 'woken' }
  | { t: 'light'; light: LightState }
  /** Standing still at an old lantern: time left until it burns, or 0 when that stops. */
  | { t: 'lighting'; ms: number }
  | { t: 'survivor'; id: number; day: number }
  | { t: 'emote'; id: number; emote: EmoteId }
  | { t: 'chat'; id: number; name: string; text: string; camp: boolean; guardian?: true }
  | { t: 'notices'; notices: Notice[] }
  | { t: 'rush'; rush: RushState }
  | { t: 'rush:pickup'; relicId: number; playerId: number; relic: Relic; scores: Score[] }
  | { t: 'futsal'; futsal: FutsalState }
  | { t: 'futsal:snap'; time: number; ball: Vec3; bots: SnapRow[] }
  | { t: 'futsal:goal'; id: number; name: string; team: Team; own: boolean }
  | { t: 'futsal:kick'; id: number }
  | { t: 'ride'; on: boolean }
  | { t: 'lap'; event: 'start' | 'gate' | 'finish' | 'void'; next: number; ms: number; message?: string }
  | { t: 'race'; race: RaceState }
  | { t: 'record'; record: LapRecord }
  | { t: 'progress'; progress: Progress }
  | { t: 'counts'; counts: Counts }
  | { t: 'board'; board: Board }
  | { t: 'level'; id: number; level: number }
  | { t: 'look'; id: number; look: Look }
  /** Everyone here you have muted for yourself. */
  | { t: 'muted'; ids: number[] }
  | { t: 'camp'; camp: CampState }
  | { t: 'deed'; id: number; what: CampDeed; n: number }
  /** You are in voice. With `relay`, connect only through these servers, so that nobody learns anybody's address. */
  | { t: 'voice'; servers: IceServer[]; relay: boolean }
  | ({ t: 'signal'; from: number } & Signal)
  | { t: 'info'; message: string }
  /** Someone put the Guardian look on or took it off. */
  | { t: 'guardian'; id: number; on: boolean }
  /** Only to the owner: logged in or out, in which look, and a pass to keep for the next visit. */
  | { t: 'owner'; on: boolean; look: boolean; pass?: string; message?: string }
  /** Only to the Guardian: time until each power is back, people saved so far, and whether today's momos are still to give. */
  | { t: 'powers'; ready: Record<Power, number>; saved: number; momos: boolean }
  /** Only to the Guardian: everyone who is being hunted now. */
  | { t: 'danger'; list: Danger[] }
  /** The staff hit the ground, or a circle of light burns around them for `ms`; 0 ends it. */
  | { t: 'strike'; id: number; x: number; z: number }
  | { t: 'glow'; id: number; ms: number }
  /** Caught, with the Guardian near enough to help; 0 when that is over. */
  | { t: 'pinned'; id: number; ms: number }
  | { t: 'saved'; id: number; by: number; /** They were on the ground. */ up: boolean }
  | { t: 'announce'; name: string; text: string }
  | { t: 'invite'; name: string; woods: boolean; ms: number }
  | { t: 'fireworks'; seed: number }
  /** Admins only: the whole list after logging in, then new reports one at a time. */
  | { t: 'reports'; reports: Report[]; all: boolean }
  /** The codes in GOODBYE end the visit. */
  | { t: 'error'; code: 'rate' | 'gate' | 'invalid' | 'locked' | 'words' | 'silenced' | 'denied' | 'voice' | (typeof GOODBYE)[number]; message: string }
  | { t: 'pong'; ts: number };
