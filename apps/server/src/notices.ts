import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import type { Notice } from '@iter/shared';

const isNotice = (n: Partial<Notice> | null): n is Notice =>
  !!n && Number.isInteger(n.id) && typeof n.at === 'number' && [n.author, n.badge, n.text].every((s) => typeof s === 'string');

/** A missing or unreadable file means an empty board, never a server that will not start. */
export function loadNotices(file: string): Notice[] {
  if (!existsSync(file)) return [];
  try {
    const data: unknown = JSON.parse(readFileSync(file, 'utf8'));
    return Array.isArray(data) ? data.filter(isNotice) : [];
  } catch (e) {
    console.warn(`Ignoring ${file}:`, e);
    return [];
  }
}

/** Written beside the real file and swapped in, so a crash cannot leave half a file. */
export function saveNotices(file: string, notices: Notice[]) {
  try {
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(`${file}.tmp`, JSON.stringify(notices, null, 2));
    renameSync(`${file}.tmp`, file);
  } catch (e) {
    console.warn(`Could not save ${file}:`, e);
  }
}
