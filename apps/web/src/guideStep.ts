type Ids = readonly { id: number }[];
interface Where { guide: number | null; riding: boolean; myId: number; futsal: { slots: Ids }; race: { racers: Ids } }

/** The guide step to show right now. Null once the guide is over, and during a match, a ride or a race; the step itself stays in the store. */
export function guideStep(s: Where): number | null {
  const mine = (list: Ids) => list.some((p) => p.id === s.myId);
  return s.riding || mine(s.futsal.slots) || mine(s.race.racers) ? null : s.guide;
}
