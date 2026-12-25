import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';

/** A missing or unreadable file means an empty list, never a server that will not start. */
export function loadList<T>(file: string, isItem: (x: unknown) => x is T): T[] {
  if (!existsSync(file)) return [];
  try {
    const data: unknown = JSON.parse(readFileSync(file, 'utf8'));
    return Array.isArray(data) ? data.filter(isItem) : [];
  } catch (e) {
    console.warn(`Ignoring ${file}:`, e);
    return [];
  }
}

/** Written beside the real file and swapped in, so a crash cannot leave half a file. */
export function saveList(file: string, list: unknown[]) {
  try {
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(`${file}.tmp`, JSON.stringify(list, null, 2));
    renameSync(`${file}.tmp`, file);
  } catch (e) {
    console.warn(`Could not save ${file}:`, e);
  }
}
