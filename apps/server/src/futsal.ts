import {
  BALL_RADIUS, GOAL, KICK_COOLDOWN, KICK_REACH, PITCH, PLAYER_RADIUS, dirToPitch, dirToWorld, fromPitch, onPitch, toPitch,
  type FutsalPhase, type FutsalSlot, type FutsalState, type SnapRow, type Team,
} from '@iter/shared';

export const FUTSAL_TIMINGS = { warmup: 1_500, countdown: 3_000, playing: 180_000, golden: 60_000, goal: 2_000, result: 8_000, away: 5_000 };
export const TARGET_GOALS = 5;
export const TEAM_SIZE = 5;
export const TEAM_MIN = 2;
export const BALL = { maxSpeed: 22, drag: 0.55, friction: 0.7, gravity: 14, bounce: 0.6, wall: 0.72 };
export const BOT = { speed: 4.2, reactionMs: 350, kickEveryMs: 1_100, aimError: 0.55, power: 0.35 };
const SUBSTEPS = 3, DT = 1 / 60;
const BOT_NAMES = ['Bot Chintu', 'Bot Pinky', 'Bot Guddu', 'Bot Mithu'];
const POST = 0.06, STRIDE = 0.1; // metres the ball may travel between checks: less than a post is wide
const clamp = (v: number, m: number) => Math.max(-m, Math.min(m, v));

/** What the match needs to know about someone on campus. */
export interface Walker { id: number; name: string; x: number; y: number; z: number; yaw: number }
interface Member extends FutsalSlot { u: number; v: number; h: number; vu: number; vv: number; yaw: number; kickedAt: number; awaySince: number; ms: number; seen: boolean }
export type FutsalEvent =
  | { e: 'goal'; id: number; name: string; team: Team; own: boolean }
  | { e: 'kick'; id: number }
  | { e: 'end'; winner: Team | null; players: { id: number; team: Team; ms: number }[] };

/** Bounces a circle at (a, b) moving (va, vb) off a round post; null when they do not touch. */
function offPost(a: number, b: number, va: number, vb: number, pa: number, pb: number) {
  const da = a - pa, db = b - pb, d = Math.hypot(da, db), reach = BALL_RADIUS + POST;
  if (d >= reach || d === 0) return null;
  const na = da / d, nb = db / d, into = Math.min(0, va * na + vb * nb) * (1 + BALL.wall);
  return [pa + na * reach, pb + nb * reach, va - into * na, vb - into * nb] as const;
}

/** warmup -> countdown -> playing (or golden goal) -> result -> countdown. Runs in pitch coordinates; time is passed in. */
export class FutsalMatch {
  phase: FutsalPhase = 'warmup';
  score: [number, number] = [0, 0];
  /** u along the pitch, v across it, h is the height of its lowest point. */
  ball = { u: 0, v: 0, h: 0, vu: 0, vv: 0, vh: 0 };
  members = new Map<number, Member>();
  private endsAt = 0;
  /** Play time left while a goal is celebrated. */
  private paused = 0;
  private lastTouch = 0;
  /** Ball u after the last check, so a ball walked over the line counts too. */
  private lastU = 0;
  private last = 0;
  private changed = false;
  private events: FutsalEvent[] = [];
  /** Where the ball was, so bots see it late. */
  private seen: { at: number; u: number; v: number }[] = [];
  private timings: typeof FUTSAL_TIMINGS;
  private rnd: () => number;

  constructor(timings = FUTSAL_TIMINGS, rnd = Math.random) {
    this.timings = timings;
    this.rnd = rnd;
  }

  get humans() { return [...this.members.values()].filter((m) => m.id > 0); }
  private live() { return this.phase === 'playing' || this.phase === 'golden'; }

  join(p: Walker, now: number): boolean {
    if (this.members.has(p.id) || !onPitch(p.x, p.z)) return false;
    const size = (t: Team) => this.humans.filter((m) => m.team === t).length;
    const team: Team = size(1) < size(0) ? 1 : 0;
    if (size(team) >= TEAM_SIZE) return false;
    if (!this.humans.length) {
      this.reset();
      this.enter('warmup', now);
    }
    this.add(p.id, p.name, team, ...toPitch(p.x, p.z));
    this.fillBots();
    return true;
  }

  leave(id: number): boolean {
    if (id < 0 || !this.members.delete(id)) return false;
    this.fillBots();
    if (!this.humans.length) {
      this.members.clear();
      this.reset();
      this.phase = 'warmup';
    }
    return true;
  }

  /** `power` is 0 to 1. The ball leaves along the way the player faces. */
  kick(id: number, power: number, now: number): boolean {
    const m = this.members.get(id), b = this.ball;
    if (!m || !this.live() || now - m.kickedAt < KICK_COOLDOWN) return false;
    if (Math.hypot(b.u - m.u, b.v - m.v) > KICK_REACH || b.h - m.h > 1.5) return false;
    const [u, v] = dirToPitch(Math.sin(m.yaw), Math.cos(m.yaw)), speed = 7 + 15 * power;
    m.kickedAt = now;
    this.lastTouch = id;
    Object.assign(b, { vu: u * speed, vv: v * speed, vh: power > 0.5 ? (power - 0.5) * 8 : 0 });
    this.events.push({ e: 'kick', id });
    return true;
  }

  /** Advances one server tick. `changed` means the state is worth sending. */
  tick(now: number, walkers: ReadonlyMap<number, Walker>): { changed: boolean; events: FutsalEvent[] } {
    const dt = Math.min(0.2, (now - this.last) / 1000);
    this.last = now;
    if (this.humans.length) {
      const before = new Map([...this.members.values()].map((m) => [m.id, [m.u, m.v]]));
      this.follow(now, dt, walkers);
      this.clock(now);
      if (this.live() || this.phase === 'goal') {
        this.seen.push({ at: now, u: this.ball.u, v: this.ball.v });
        while (this.seen.length > 1 && this.seen[1]!.at <= now - BOT.reactionMs) this.seen.shift();
        for (const m of this.members.values()) if (m.id < 0) this.think(m, now, dt);
        for (let i = 1; i <= SUBSTEPS; i++) {
          this.touch(before, i / SUBSTEPS, now);
          this.step(DT, now);
        }
      }
    }
    const out = { changed: this.changed, events: this.events };
    this.changed = false;
    this.events = [];
    return out;
  }

  state(now: number): FutsalState {
    return {
      phase: this.phase, remainMs: this.phase === 'goal' ? this.paused : Math.max(0, this.endsAt - now), score: [...this.score],
      slots: [...this.members.values()].map(({ id, name, team }) => ({ id, name, team })), ball: this.ballAt(),
    };
  }

  ballAt(): [number, number, number] {
    const [x, z] = fromPitch(this.ball.u, this.ball.v);
    return [x, this.ball.h, z];
  }

  bots(): SnapRow[] {
    return [...this.members.values()].filter((m) => m.id < 0).map((m) => {
      const [x, z] = fromPitch(m.u, m.v), speed = Math.hypot(m.vu, m.vv);
      return [m.id, x, 0, z, m.yaw, speed > 0.5 ? 1 : 0];
    });
  }

  private add(id: number, name: string, team: Team, u: number, v: number) {
    this.members.set(id, { id, name, team, u, v, h: 0, vu: 0, vv: 0, yaw: 0, kickedAt: -Infinity, awaySince: 0, ms: 0, seen: false });
  }

  private fillBots() {
    this.changed = true;
    for (const team of [0, 1] as const) {
      const side = [...this.members.values()].filter((m) => m.team === team), bots = side.filter((m) => m.id < 0);
      const want = Math.max(0, TEAM_MIN - (side.length - bots.length));
      for (const b of bots.slice(want)) this.members.delete(b.id);
      for (let n = bots.length; n < want; n++) {
        const i = [0, 1, 2, 3].find((k) => !this.members.has(-1 - k))!;
        this.add(-1 - i, BOT_NAMES[i]!, team, (team ? 1 : -1) * (4 + n * 4), n ? 2 : -2);
      }
    }
  }

  private enter(phase: FutsalPhase, now: number, ms = this.timings[phase]) {
    this.phase = phase;
    this.endsAt = now + ms;
    this.changed = true;
  }
  private centre() {
    Object.assign(this.ball, { u: 0, v: 0, h: 0, vu: 0, vv: 0, vh: 0 });
    this.lastTouch = this.lastU = 0;
    this.seen = [];
  }
  private reset() {
    this.centre();
    this.score = [0, 0];
    this.changed = true;
    for (const m of this.members.values()) m.ms = 0;
  }

  private clock(now: number) {
    if (now < this.endsAt) return;
    if (this.phase === 'warmup' || this.phase === 'result') {
      this.reset();
      this.enter('countdown', now);
    } else if (this.phase === 'countdown') this.enter('playing', now);
    else if (this.phase === 'goal') {
      this.centre();
      this.enter('playing', now, this.paused);
    } else if (this.phase === 'playing' && this.score[0] === this.score[1]) this.enter('golden', now);
    else this.finish(now);
  }

  private finish(now: number) {
    const [a, b] = this.score, winner = a === b ? null : a > b ? 0 : 1;
    this.events.push({ e: 'end', winner, players: this.humans.map(({ id, team, ms }) => ({ id, team, ms })) });
    this.enter('result', now);
  }

  /** Copies positions the server has already checked, and frees the slots of people who walked off. */
  private follow(now: number, dt: number, walkers: ReadonlyMap<number, Walker>) {
    for (const m of this.humans) {
      const w = walkers.get(m.id);
      if (!w) { this.leave(m.id); continue; }
      const [u, v] = toPitch(w.x, w.z);
      if (dt > 0 && m.seen) Object.assign(m, { vu: (u - m.u) / dt, vv: (v - m.v) / dt });
      Object.assign(m, { u, v, h: w.y, yaw: w.yaw, seen: true });
      if (onPitch(w.x, w.z)) {
        m.awaySince = 0;
        if (this.phase !== 'warmup' && this.phase !== 'result') m.ms += dt * 1000;
      } else if (!m.awaySince) m.awaySince = now;
      else if (now - m.awaySince > this.timings.away) this.leave(m.id);
    }
  }

  private think(m: Member, now: number, dt: number) {
    const ball = this.seen[0]!, side = m.team ? -1 : 1; // the way this team attacks
    const mates = [...this.members.values()].filter((o) => o.id < 0 && o.team === m.team);
    const near = (o: Member) => Math.hypot(o.u - ball.u, o.v - ball.v);
    const chasing = mates.every((o) => o === m || near(o) > near(m) || (near(o) === near(m) && o.id < m.id));
    let tu = (ball.u - side * GOAL.line) * 0.5, tv = ball.v * 0.5;
    if (chasing) {
      // Get goal-side of the ball first, stepping around it rather than through it.
      const behind = (ball.u - m.u) * side > 0.2;
      tu = ball.u - side * (behind ? 0.3 : 1.2);
      tv = ball.v + (behind ? 0 : ball.v > 0 ? -1.2 : 1.2);
      if (behind && this.live() && now - m.kickedAt > BOT.kickEveryMs && Math.hypot(this.ball.u - m.u, this.ball.v - m.v) < 1) {
        // From beside the goal, cut the ball back instead of shooting along the line.
        const wide = this.ball.u * side > GOAL.line - 2 && Math.abs(this.ball.v) > GOAL.width / 2;
        const aim = Math.atan2(-this.ball.v, side * (GOAL.line - (wide ? 5 : 0)) - this.ball.u) + (this.rnd() - 0.5) * 2 * BOT.aimError;
        const [x, z] = dirToWorld(Math.cos(aim), Math.sin(aim));
        m.yaw = Math.atan2(x, z);
        this.kick(m.id, BOT.power * (0.5 + this.rnd()), now);
      }
    }
    const du = tu - m.u, dv = tv - m.v, d = Math.hypot(du, dv), speed = d < 0.25 ? 0 : Math.min(BOT.speed, d * 4);
    m.vu = d ? (du / d) * speed : 0;
    m.vv = d ? (dv / d) * speed : 0;
    m.u = clamp(m.u + m.vu * dt, PITCH.w / 2 - PLAYER_RADIUS);
    m.v = clamp(m.v + m.vv * dt, PITCH.d / 2 - PLAYER_RADIUS);
    if (speed > 0.3) {
      const [x, z] = dirToWorld(m.vu, m.vv);
      m.yaw = Math.atan2(x, z);
    }
  }

  /** Running into the ball carries it along. `k` is how far through the tick we are. */
  private touch(before: Map<number, number[]>, k: number, now: number) {
    const b = this.ball, reach = PLAYER_RADIUS + BALL_RADIUS;
    for (const m of this.members.values()) {
      if (now - m.kickedAt < KICK_COOLDOWN) continue; // the ball leaves past the kicker's own legs
      const [u0, v0] = before.get(m.id) ?? [m.u, m.v], pu = u0! + (m.u - u0!) * k, pv = v0! + (m.v - v0!) * k;
      let du = b.u - pu, dv = b.v - pv, d = Math.hypot(du, dv);
      if (d >= reach || Math.abs(b.h - m.h) > 1.2) continue;
      if (d < 1e-6) [du, dv, d] = [1, 0, 1];
      const nu = du / d, nv = dv / d, closing = (m.vu - b.vu) * nu + (m.vv - b.vv) * nv;
      b.u = pu + nu * reach;
      b.v = pv + nv * reach;
      if (closing <= 0) continue;
      this.lastTouch = m.id;
      // Half a push along the contact, half "stays at my feet", so dribbling is easy.
      b.vu = (b.vu + closing * nu + m.vu * 1.15) / 2;
      b.vv = (b.vv + closing * nv + m.vv * 1.15) / 2;
    }
  }

  /** One fixed physics step, split so the ball never moves further than STRIDE between checks. */
  step(dt: number, now: number) {
    const b = this.ball, fast = Math.hypot(b.vu, b.vv);
    if (fast > BALL.maxSpeed) { b.vu *= BALL.maxSpeed / fast; b.vv *= BALL.maxSpeed / fast; }
    const speed = Math.min(fast, BALL.maxSpeed);
    if (b.h <= 0.01 && speed > 0) {
      const slower = Math.max(0, speed * (1 - BALL.drag * dt) - BALL.friction * dt) / speed;
      b.vu *= slower;
      b.vv *= slower;
    }
    if (b.h > 0 || b.vh > 0) b.vh -= BALL.gravity * dt;
    const n = Math.max(1, Math.ceil((Math.hypot(b.vu, b.vv, b.vh) * dt) / STRIDE)), s = dt / n;
    const maxU = PITCH.w / 2 - BALL_RADIUS, maxV = PITCH.d / 2 - BALL_RADIUS;
    for (let i = 0; i < n; i++) {
      const from = Math.abs(this.lastU);
      b.u += b.vu * s;
      b.v += b.vv * s;
      b.h += b.vh * s;
      if (b.h <= 0) {
        b.h = 0;
        b.vh = b.vh < -1 ? -b.vh * BALL.bounce : 0;
      }
      if (Math.abs(b.u) > maxU) { b.u = clamp(b.u, maxU); b.vu *= -BALL.wall; }
      if (Math.abs(b.v) > maxV) { b.v = clamp(b.v, maxV); b.vv *= -BALL.wall; }
      const end = Math.sign(b.u) * GOAL.line;
      for (const post of [-GOAL.width / 2, GOAL.width / 2]) {
        const hit = b.h < GOAL.height && offPost(b.u, b.v, b.vu, b.vv, end, post);
        if (hit) [b.u, b.v, b.vu, b.vv] = hit;
      }
      const bar = Math.abs(b.v) < GOAL.width / 2 && offPost(b.u, b.h + BALL_RADIUS, b.vu, b.vh, end, GOAL.height);
      if (bar) { b.u = bar[0]; b.h = Math.max(0, bar[1] - BALL_RADIUS); b.vu = bar[2]; b.vh = bar[3]; }
      // Only a ball crossing outwards, between the posts and under the bar, is a goal.
      if (this.live() && from < GOAL.line && Math.abs(b.u) >= GOAL.line && Math.abs(b.v) < GOAL.width / 2 && b.h + BALL_RADIUS < GOAL.height) this.goal(b.u > 0 ? 0 : 1, now);
      this.lastU = b.u;
    }
    // A post or the bar can turn lift into speed.
    const after = Math.hypot(b.vu, b.vv);
    if (after > BALL.maxSpeed) { b.vu *= BALL.maxSpeed / after; b.vv *= BALL.maxSpeed / after; }
  }

  private goal(team: Team, now: number) {
    this.score[team]++;
    const by = this.members.get(this.lastTouch);
    this.events.push({ e: 'goal', id: by?.id ?? 0, name: by?.name ?? 'Nobody', team, own: !!by && by.team !== team });
    if (this.phase === 'golden' || this.score[team] >= TARGET_GOALS) return this.finish(now);
    this.paused = Math.max(0, this.endsAt - now);
    this.enter('goal', now);
  }
}
