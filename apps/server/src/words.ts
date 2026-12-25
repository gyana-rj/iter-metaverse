import { readFileSync } from 'node:fs';

/** Symbols and digits that stand in for letters. 1 is tried as both i and l. */
const SYMBOLS: Record<string, string> = { '@': 'a', $: 's', '!': 'i', '|': 'i', '+': 't' };
const DIGITS: Record<string, string> = { 0: 'o', 3: 'e', 4: 'a', 5: 's', 6: 'g', 7: 't', 8: 'b', 9: 'g' };
/** Cyrillic and Greek letters that look Latin. */
const LOOKALIKE: Record<string, string> = { а: 'a', е: 'e', о: 'o', р: 'p', с: 'c', у: 'y', х: 'x', і: 'i', к: 'k', т: 't', м: 'm', н: 'h', α: 'a', ο: 'o', ι: 'i', υ: 'u', κ: 'k' };

// Accents go, but Hindi and Odia vowel signs are marks too and have to stay.
const plain = (s: string) => s.normalize('NFKC').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f\p{Cf}]/gu, '').replace(/[а-яіα-ω]/g, (c) => LOOKALIKE[c] ?? c);
/** The text as only letters and single characters of space, which keeps the patterns simple: with Unicode classes in them they took two seconds to compile. */
function readings(text: string): string[] {
  const raw = plain(text);
  const swapped = (one: string) => raw.replace(/[@$!|+]/g, (c) => SYMBOLS[c]!)
    // "g4nd" is a trick, but "room 455" is a room.
    .replace(/[\p{L}\p{M}\p{N}]+/gu, (w) => (/\p{L}/u.test(w) ? w.replace(/\d/g, (d) => (d === '1' ? one : DIGITS[d] ?? d)) : w));
  return [raw, swapped('i'), swapped('l')].map((r) => ` ${r.replace(/[^\p{L}\p{M}]/gu, ' ')} `);
}

/** `word` alone, `word*` also at the start of longer words, `*word*` anywhere. Repeated letters and letters with gaps between them count too. */
function pattern(entry: string): string {
  const open = entry.startsWith('*'), more = entry.endsWith('*'), word = plain(entry.replace(/^\*|\*$/g, ''));
  const runs = [...word.matchAll(/(.)\1*/gsu)].map(([run, c]) => (c === ' ' ? ' +' : `${c}{${[...run].length},}`));
  const letters = [...word.replace(/ /g, '')], ways = [runs.join('')];
  // Short words only when every letter stands alone, or "Block G and H" would be a swear word.
  if (letters.length >= 4) ways.push(letters.join(' +'));
  if (letters.length >= 7) ways.push(runs.join(' *'));
  return `${open ? '' : '(?<= )'}(?:${ways.join('|')})${more ? '' : '(?= )'}`;
}

/** Reads the word list (see words.txt for its format) and returns a check for a piece of text. */
export function wordFilter(list: string) {
  const lines = list.split('\n').map((l) => l.trim()).filter((l) => l && !l.startsWith('#'));
  const make = (words: string[]) => words.length ? new RegExp(words.map(pattern).join('|'), 'u') : /(?!)/;
  const always = make(lines.filter((l) => !l.startsWith('~'))), notNames = make(lines.filter((l) => l.startsWith('~')).map((l) => l.slice(1)));
  return (text: string, isName = false) => readings(text).some((r) => always.test(r) || (!isName && notNames.test(r)));
}
export const isAbusive = wordFilter(readFileSync(new URL('../words.txt', import.meta.url), 'utf8'));
