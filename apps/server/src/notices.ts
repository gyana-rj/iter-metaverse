import type { Notice } from '@iter/shared';
import { loadList, saveList } from './listFile.ts';

const isNotice = (x: unknown): x is Notice => {
  const n = x as Partial<Notice> | null;
  return !!n && Number.isInteger(n.id) && typeof n.at === 'number' && [n.author, n.badge, n.text].every((s) => typeof s === 'string');
};
export const loadNotices = (file: string) => loadList(file, isNotice);
export const saveNotices = (file: string, notices: Notice[]) => saveList(file, notices);
