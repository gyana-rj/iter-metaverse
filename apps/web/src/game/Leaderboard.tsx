import { LEADERBOARD } from '@iter/shared';
import { useEffect, useMemo } from 'react';
import { lapTime } from '../laps.ts';
import { useStore } from '../store.ts';
import { canvasTexture } from '../world/labels.ts';
import { Kiosk } from './Noticeboard.tsx';

const FONT = '"Avenir Next", "Segoe UI", sans-serif';

/** Stand beside the noticeboard with the top four of each ranking. */
export function Leaderboard() {
  const board = useStore((s) => s.board);
  const map = useMemo(() => canvasTexture(768, 400, (c) => {
    c.fillStyle = '#14213a';
    c.fillRect(0, 0, 768, 400);
    const lists = [
      { title: 'Fastest laps', rows: board.laps.map((r) => [r.name, lapTime(r.ms)]) },
      { title: 'Top scorers', rows: board.scorers.map((r) => [r.name, String(r.goals)]) },
      { title: 'Hostels', rows: board.hostels.map((r) => [r.hostel, r.points.toFixed(1)]) },
    ];
    lists.forEach(({ title, rows }, i) => {
      const x = 16 + i * 250;
      c.fillStyle = '#f2b134';
      c.font = `600 28px ${FONT}`;
      c.fillText(title, x, 48);
      c.fillStyle = '#efe9dc';
      if (!rows.length) { c.font = `500 22px ${FONT}`; c.fillText('Nobody yet', x, 100); }
      rows.slice(0, 4).forEach(([name, value], n) => {
        c.font = `600 24px ${FONT}`;
        c.fillText(`${n + 1}. ${name}`, x, 106 + n * 72, 232);
        c.font = `500 22px ${FONT}`;
        c.fillText(value!, x + 28, 134 + n * 72, 200);
      });
    });
  }), [board]);
  useEffect(() => () => map.dispose(), [map]);
  return <Kiosk at={LEADERBOARD} title="LEADERBOARD" bg="#2c7a35" map={map} />;
}
