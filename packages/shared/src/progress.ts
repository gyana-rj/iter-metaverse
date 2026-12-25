/** XP for each thing the server sees you do. `race` only counts towards daily challenges, and `fees` pays once in an academic session. */
export const XP = { goal: 20, win: 50, match: 20, lap: 15, best: 30, relic: 5, race: 0, marshmallow: 5, story: 5, light: 40, hunt: 10, fees: 40 } as const;
export type Feat = keyof typeof XP;
/** Earned at most this often a day, however often it is done. */
export const MOST_A_DAY: Partial<Record<Feat, number>> = { marshmallow: 1, story: 1, light: 1, hunt: 3, fees: 1 };
/** A match counts once you have been on the pitch this long. */
export const MATCH_MIN_MS = 60_000;

export const levelOf = (xp: number) => Math.floor(Math.sqrt(xp / 50)) + 1;
/** XP at which a level begins. */
export const levelStart = (level: number) => 50 * (level - 1) ** 2;

export const SLOTS = ['pattern', 'cap', 'scooter', 'celebration', 'name', 'lantern', 'clip', 'shades', 'bindi'] as const;
export type Slot = (typeof SLOTS)[number];
/** What you are wearing: cosmetic ids by slot. */
export type Look = Partial<Record<Slot, string>>;
/** `value` is a colour, or an emote number for celebrations. */
export const COSMETICS: readonly { id: string; slot: Slot; label: string; level: number; value: string; /** Earned by lighting all five lanterns, not by level. */ light?: true; /** Bought at GAYATRI; the id is the item's. */ buy?: true }[] = [
  { id: 'stripes', slot: 'pattern', label: 'Striped hoodie', level: 2, value: '#fffaf0' },
  { id: 'cap-red', slot: 'cap', label: 'Red cap', level: 3, value: '#c23a34' },
  { id: 'scooter-teal', slot: 'scooter', label: 'Teal scooter', level: 4, value: '#1f8f8a' },
  { id: 'dance', slot: 'celebration', label: 'Dance after goals', level: 5, value: '3' },
  { id: 'name-mint', slot: 'name', label: 'Mint name', level: 7, value: '#8ff0c0' },
  { id: 'checks', slot: 'pattern', label: 'Checked hoodie', level: 9, value: '#f2b134' },
  { id: 'scooter-black', slot: 'scooter', label: 'Midnight scooter', level: 11, value: '#20242c' },
  { id: 'cap-gold', slot: 'cap', label: 'Gold cap', level: 14, value: '#e3b23c' },
  { id: 'spin', slot: 'celebration', label: 'Spin after goals', level: 17, value: '4' },
  { id: 'name-gold', slot: 'name', label: 'Gold name', level: 20, value: '#ffd23f' },
  { id: 'lantern-green', slot: 'lantern', label: 'Green lantern', level: 1, value: '#7dff8f', light: true },
  { id: 'clip', slot: 'clip', label: 'Hair clip', level: 1, value: '#f2557f', buy: true },
  { id: 'shades', slot: 'shades', label: 'Sunglasses', level: 1, value: '#14161a', buy: true },
  { id: 'bindi', slot: 'bindi', label: 'Bindi', level: 1, value: '#b3142c', buy: true },
];
export const cosmetic = (look: Look, slot: Slot) => COSMETICS.find((c) => c.slot === slot && c.id === look[slot]);
/** True when every item exists, sits in the right slot and has been unlocked. */
export const canWear = (look: Look, level: number, lights: number, own: readonly string[] = []) => SLOTS.every((s) => { const c = cosmetic(look, s); return look[s] === undefined || (!!c && c.level <= level && (!c.light || lights > 0) && (!c.buy || own.includes(c.id))); });

const DAY_MS = 86_400_000, IST_MS = 5.5 * 3_600_000; // India has no daylight saving
/** Days since 1970 by the calendar in Asia/Kolkata. */
export const istDay = (now: number) => Math.floor((now + IST_MS) / DAY_MS);
/** When such a day begins, in ms since 1970. */
export const istStart = (day: number) => day * DAY_MS - IST_MS;
/** Minutes since midnight in Asia/Kolkata, with fractions. */
export const istMinute = (now: number) => (now - istStart(istDay(now))) / 60_000;
/** Weeks that begin on Monday 00:00 in Asia/Kolkata. 1 January 1970 was a Thursday. */
export const istWeek = (now: number) => Math.floor((istDay(now) + 3) / 7);

export interface Challenge { feat: Feat; need: number; text: string }
const CHALLENGES: readonly Challenge[] = [
  { feat: 'goal', need: 3, text: 'Score 3 goals' }, { feat: 'lap', need: 2, text: 'Finish 2 laps' }, { feat: 'relic', need: 15, text: 'Collect 15 relics' },
  { feat: 'match', need: 2, text: 'Play 2 futsal matches' }, { feat: 'win', need: 1, text: 'Win a futsal match' }, { feat: 'race', need: 1, text: 'Finish a group race' },
  { feat: 'fees', need: 1, text: 'Get a receipt at the Fee Counter in A-Block' },
];
/** Three of them, the same for everyone that day: the 35 possible picks, in a scrambled order. */
export function challengesFor(day: number): Challenge[] {
  const picks: Challenge[][] = [];
  const n = CHALLENGES.length;
  for (let a = 0; a < n; a++) for (let b = a + 1; b < n; b++) for (let c = b + 1; c < n; c++) picks.push([CHALLENGES[a]!, CHALLENGES[b]!, CHALLENGES[c]!]);
  return picks[(day * 11) % picks.length]!;
}

/** Sent only to the player it belongs to. */
export interface Progress {
  xp: number; level: number; goals: number; wins: number; relics: number; bestLap: number | null; look: Look; /** Times they lit all five lanterns. */ lights: number; /** Hunts they got away from. */ hunts: number;
  today: { text: string; done: number; need: number }[];
}
export interface Board {
  laps: { name: string; hostel: string; ms: number }[];
  scorers: { name: string; hostel: string; goals: number }[];
  hostels: { hostel: string; points: number; players: number }[];
  /** Light the Way, alone and with others. */
  solo: { name: string; hostel: string; ms: number }[];
  group: { name: string; hostel: string; ms: number }[];
}
/** Only this many of a hostel's best contributors count, and the total is always divided by it. */
export const LEAGUE_TOP = 5;
