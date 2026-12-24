import type { Building } from '@iter/shared';
import { LOOKS } from './facades.ts';
import type { Balcony, Parapet, Stair, WindowPart } from './kitPlan.ts';
import type { Finish } from './plaster.ts';

/** How one building mixes the kit: its colours, and which part goes where. */
export interface Design {
  wall: string; trim: string; tower: string; finish: Finish; towerFinish: Finish;
  /** Tint of the panes. White leaves them dark grey. */
  glass: string;
  /** Painted strip along the foot of the wall. */
  dado?: string;
  window: WindowPart; sill: number;
  /** Windows side by side in each bay, how wide a bay is, and which bays have windows. */
  group: 1 | 2 | 3; bay: number; every?: number;
  shade: boolean; ledge: boolean; fins: boolean;
  bars: 'all' | 'ground' | 'none';
  /** Chance of an AC unit under an upper window. */
  ac: number;
  /** 'all' fills every inner bay, 'gallery' joins them up along the front only, 'stagger' is a chequerboard, 'stack' every other column. */
  balcony?: { part: Balcony; pattern: 'all' | 'gallery' | 'stagger' | 'stack'; color?: string };
  towers: 'pair' | 'one' | 'none'; stair: Stair; parapet: Parapet;
}

const PLAIN: Omit<Design, 'wall'> = {
  trim: '#e6e1d5', tower: '#e6e1d5', finish: 'plain', towerFinish: 'plain', glass: '#ffffff',
  window: 'window', sill: 1, group: 1, bay: 3.2, shade: true, ledge: true, fins: false, bars: 'ground', ac: 0.3, towers: 'pair', stair: 'stair', parapet: 'parapet',
};

/** Five hostel types. No photos of the hostels exist, so these are invented; the layout's colours are the starting point. */
const HOSTELS = {
  /** Separate balconies between two gridded stair towers. */
  classic: { bars: 'all', ac: 0.4, balcony: { part: 'balcony', pattern: 'all' } },
  /** Long barred galleries on slim columns, one brick stair tower with a pierced screen, a roof terrace. */
  gallery: { window: 'window', group: 2, bay: 4.4, bars: 'all', ac: 0.25, dado: '#a2553d', tower: '#a2553d', towerFinish: 'brick', balcony: { part: 'balcony_bars', pattern: 'gallery' }, towers: 'one', stair: 'stair_jali', parapet: 'parapet_rail' },
  /** Newer block: ribbon windows, framed balconies stacked in columns, finned glass towers, a sailing roof slab. */
  modern: { group: 3, bay: 4.4, sill: 1.05, shade: false, ledge: false, fins: true, bars: 'none', ac: 0.2, tower: '#5d7286', dado: '#5d7286', balcony: { part: 'balcony_box', pattern: 'stack', color: '#5d7286' }, towers: 'pair', stair: 'stair_fins', parapet: 'parapet_deep' },
  /** Pierced screens on the balconies and the parapet, paired windows, one tall tower with a slit. */
  screened: { group: 2, bay: 4, bars: 'all', ac: 0.25, tower: '#b0577a', dado: '#b0577a', balcony: { part: 'balcony_jali', pattern: 'all' }, towers: 'one', stair: 'stair_slit', parapet: 'parapet_jali' },
  /** Boxed slot windows with tube-railed balconies stepping across like a chequerboard. */
  chequer: { window: 'tall', sill: 0.85, group: 2, bay: 3.4, shade: false, ledge: true, bars: 'none', ac: 0.3, tower: '#f0e8da', balcony: { part: 'balcony_tubes', pattern: 'stagger' }, towers: 'pair', stair: 'stair_slit', parapet: 'parapet' },
} satisfies Record<string, Partial<Design>>;

const DESIGNS: Record<string, Partial<Design>> = {
  'BH-1': HOSTELS.gallery,
  'BH-2': { ...HOSTELS.chequer, wall: '#cf9a72', dado: '#8a5a40' },
  'BH-3': { ...HOSTELS.screened, wall: '#dfe0cf', tower: '#6f8a72', dado: '#6f8a72' },
  'BH-4': HOSTELS.classic,
  'BH-5': { ...HOSTELS.modern, tower: '#7c4a42', dado: '#7c4a42', balcony: { part: 'balcony_box', pattern: 'stack', color: '#c98b52' }, towers: 'one' },
  'BH-6': { ...HOSTELS.chequer, tower: '#7d7390', dado: '#7d7390' },
  'BH-7': HOSTELS.modern,
  'BH-8': { ...HOSTELS.gallery, tower: '#c07f45', dado: '#c07f45' },
  'BH-9': { ...HOSTELS.classic, wall: '#d9b58c', tower: '#9c5f45', balcony: { part: 'balcony_bars', pattern: 'stack' }, towers: 'one', parapet: 'parapet_jali' },
  'BH-10': { ...HOSTELS.gallery, wall: '#e9e7df', tower: '#4f7f8c', dado: '#4f7f8c', towerFinish: 'plain', balcony: { part: 'balcony_tubes', pattern: 'gallery' }, stair: 'stair_fins' },
  'LH-1': HOSTELS.screened,
  'LH-2': { ...HOSTELS.screened, balcony: { part: 'balcony_jali', pattern: 'stagger' }, towers: 'pair' },

  'A-BLOCK': { window: 'punched', sill: 0.75, group: 3, bay: 4.6, shade: false, ledge: false, ac: 0.15, stair: 'stair_fins', trim: '#f3f1ec' },
  'ADMIN BLOCK': { window: 'grid', shade: false, ledge: false, bars: 'none', ac: 0, glass: '#6f86a6', towers: 'none' },
  'DATA SCIENCE': { window: 'grid', shade: false, ledge: true, bars: 'none', ac: 0.2, towers: 'none' },
  'BANSURI GURU AUDITORIUM': { wall: '#7a6466', trim: '#3a4149', finish: 'strips', window: 'grid', every: 3, shade: false, ledge: false, bars: 'none', ac: 0, towers: 'none', parapet: 'parapet' },
  'D-BLOCK': { window: 'tall', sill: 0.85, bay: 2.2, shade: false, bars: 'none', ac: 0.12, tower: '#aab0bd', stair: 'stair_slit' },
  'E-BLOCK': { window: 'tall', sill: 0.85, group: 2, bay: 3.2, shade: false, ledge: false, bars: 'none', ac: 0, trim: '#f0f2f5', towers: 'none' },
  'F-BLOCK': { window: 'grid', fins: true, shade: false, ledge: true, bars: 'none', ac: 0.15 },
  'G-BLOCK': { group: 2, bay: 4.4, bars: 'none', ac: 0.35, stair: 'stair_fins', tower: '#cbb48a', parapet: 'parapet_deep' },
  'S-BLOCK': { sill: 1.2, bay: 3.4, shade: false, ledge: false, bars: 'none', ac: 0, glass: '#8fb4d8', towers: 'none' },
  'CENTRAL LIBRARY': { finish: 'stone', window: 'punched', sill: 0.8, group: 2, bay: 3.6, every: 2, shade: false, ledge: false, bars: 'none', ac: 0, trim: '#e4e5e8', towers: 'none' },
};

/** Buildings added later get a type from their kind, spread by name. */
export function designOf({ label, kind, style }: Pick<Building, 'label' | 'kind' | 'style'>): Design {
  const types = Object.values(HOSTELS), pick = [...label].reduce((n, c) => n + c.charCodeAt(0), 0) % types.length;
  return { ...PLAIN, wall: LOOKS[style].wall, ...(DESIGNS[label] ?? (kind === 'ladies' ? HOSTELS.screened : kind === 'hostel' ? types[pick] : {})) };
}
