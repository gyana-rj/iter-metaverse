import { useEffect, useState } from 'react';

/** How far the picture is moved, in CSS pixels, so that its middle shows in the space a phone's keyboard and the chat leave free. */
export const shift = { x: 0, y: 0 };

/** Height of the part of the screen that a keyboard does not cover. */
export function useVisibleHeight() {
  const now = () => Math.round(window.visualViewport?.height ?? window.innerHeight), [h, setH] = useState(now);
  useEffect(() => {
    const v = window.visualViewport, on = () => setH(now());
    v?.addEventListener('resize', on);
    return () => v?.removeEventListener('resize', on);
  }, []);
  return h;
}
/** The middle of what is left beside the chat (phone held sideways) or under it, against the middle of the screen. */
export const middle = (w: number, h: number, visible: number, chat: { right: number; bottom: number }) =>
  (w > h ? { x: (chat.right + w) / 2 - w / 2, y: visible / 2 - h / 2 } : { x: 0, y: (chat.bottom + visible) / 2 - h / 2 });
