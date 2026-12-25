import assert from 'node:assert/strict';
import { test } from 'node:test';
import { between, clockText, dayPlan, istDay, istMinute, istStart, lampsLit, sunAt } from '../src/index.ts';

const at = (iso: string) => Date.parse(`${iso}+05:30`), up = (now: number) => (Math.asin(sunAt(now).y) * 180) / Math.PI;

test('the clock reads the hour in India, across midnight', () => {
  assert.deepEqual(clockText(at('2026-12-25T13:05:59')), { day: 'Friday', time: '1:05 PM IST' });
  assert.deepEqual(clockText(at('2026-12-25T23:59:59')), { day: 'Friday', time: '11:59 PM IST' });
  assert.deepEqual(clockText(at('2026-12-26T00:00:00')), { day: 'Saturday', time: '12:00 AM IST' });
  assert.equal(clockText(at('2026-12-26T12:00:00')).time, '12:00 PM IST');
  assert.equal(istMinute(at('2026-12-26T00:00:00')), 0);
  assert.equal(istStart(istDay(at('2026-12-25T18:00:00'))), at('2026-12-25T00:00:00'));
});

test('the sun stands where it does over Bhubaneswar', () => {
  // Noon heights are 90 - latitude + declination.
  for (const [day, height, z] of [['2026-12-21', 46.3, 1], ['2026-03-20', 69.6, 1], ['2026-06-21', 86.9, -1]] as const) {
    const now = at(`${day}T00:00:00`), { sunrise, noon, sunset } = dayPlan(istDay(now)), t = (m: number) => now + m * 60_000;
    assert.ok(Math.abs(up(t(noon)) - height) < 0.4, `${day}: ${up(t(noon))}`);
    assert.equal(Math.sign(sunAt(t(noon)).z), z, 'south of us, but north in midsummer');
    assert.ok(Math.abs(sunAt(t(noon)).x) < 0.02);
    for (const m of [sunrise, sunset]) assert.ok(Math.abs(up(t(m)) + 0.833) < 0.15, `${day}: ${up(t(m))}`);
    assert.ok(sunAt(t(sunrise)).x > 0.8 && sunAt(t(sunset)).x < -0.8, 'up in the east, down in the west');
  }
});

test('every minute of the year has its place, and nothing jumps', () => {
  for (let day = 20_500; day < 20_866; day += 7) {
    const plan = dayPlan(day);
    assert.ok(plan.parts.every((p, i) => !i || p.at > plan.parts[i - 1]!.at));
    let was = '', order = '';
    for (let m = 0; m < 1440; m++) {
      const { from, to, f } = between(plan, m);
      assert.ok(f >= 0 && f <= 1);
      if (from + to !== was) order += `${from} `;
      was = from + to;
    }
    assert.equal(order, 'night night dawn morning noon afternoon golden dusk night ');
  }
});

test('lamps burn from sunset to sunrise, midnight included', () => {
  const lit = (t: string) => lampsLit(at(`2026-12-25T${t}`));
  assert.deepEqual(['00:00:00', '06:00:00', '07:00:00', '13:00:00', '17:00:00', '17:30:00', '23:59:59'].map(lit), [true, true, false, false, false, true, true]);
});
