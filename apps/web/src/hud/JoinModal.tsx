import { BRANCHES, HAIR_STYLES, HOODIE_COLORS, HOSTELS, SKIN_TONES, YEARS, type Profile, cleanText } from '@iter/shared';
import { type FormEvent, useState } from 'react';
import { unlockAudio } from '../audio.ts';
import { connect } from '../net.ts';
import { guideSeen } from './Guide.tsx';
import { StudentPreview } from './StudentPreview.tsx';
import { set, useStore } from '../store.ts';

const COLOR_NAMES = ['Orange', 'Blue', 'Marigold', 'Green', 'Purple', 'Rose', 'Navy', 'Cream'];
const HAIR_NAMES = { short: 'Short', wavy: 'Wavy', long: 'Long, tied back' }, SKIN_NAMES = ['Light', 'Light medium', 'Medium', 'Medium deep', 'Deep', 'Very deep'];
/** A saved choice, or the default if the profile is older than the choice. */
const pick = <T extends string>(options: readonly T[], value: unknown, fallback: T) => options.find((o) => o === value) ?? fallback;
const KEY = 'iter-profile';
function saved(): Partial<Profile> {
  try {
    return JSON.parse(localStorage.getItem(KEY) ?? '{}') as Partial<Profile>;
  } catch {
    return {};
  }
}

export function OsmCredit() {
  return <a className="underline opacity-70 hover:opacity-100" href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">Map data © OpenStreetMap contributors</a>;
}

function Swatches<T extends string>({ name, legend, options, labels, value, onChange }: { name: string; legend: string; options: readonly T[]; labels: readonly string[]; value: T; onChange: (v: T) => void }) {
  return (
    <fieldset>
      <legend>{legend}</legend>
      <div className="mt-1.5 flex flex-wrap gap-1.5">
        {options.map((c, i) => (
          <label key={c} className="relative cursor-pointer">
            <input type="radio" name={name} className="peer sr-only" checked={value === c} onChange={() => onChange(c)} aria-label={labels[i]} />
            <span className="block size-8 rounded-full border-2 border-transparent ring-stone peer-checked:ring-2 peer-focus-visible:ring-4" style={{ background: c }} />
          </label>
        ))}
      </div>
    </fieldset>
  );
}

export function JoinModal() {
  const profile = useStore((s) => s.profile);
  const [old] = useState(saved);
  const [name, setName] = useState(old.name ?? '');
  const [branch, setBranch] = useState(old.badge?.split(' ')[0] ?? 'CSE');
  const [year, setYear] = useState(old.badge?.slice(-2) ?? '27');
  const [hostel, setHostel] = useState<Profile['hostel']>(old.hostel ?? 'Day Scholar');
  const [color, setColor] = useState<Profile['color']>(old.color ?? HOODIE_COLORS[0]);
  const [hair, setHair] = useState(pick(HAIR_STYLES, old.hair, 'short'));
  const [skin, setSkin] = useState(pick(SKIN_TONES, old.skin, '#bd8459'));
  if (profile) return null;
  const submit = (e: FormEvent) => {
    e.preventDefault();
    const p: Profile = { name: cleanText(name), badge: `${branch} '${year}`, hostel, color, hair, skin };
    if (!p.name) return;
    localStorage.setItem(KEY, JSON.stringify(p));
    unlockAudio();
    (document.activeElement as HTMLElement | null)?.blur();
    if (!guideSeen()) set({ guide: 0 });
    connect(p);
  };
  return (
    <div className="absolute inset-0 z-30 grid place-items-center overflow-y-auto p-4">
      <form onSubmit={submit} className="glass w-full max-w-md rounded-2xl p-6 shadow-2xl">
        <h1 className="text-2xl font-semibold">ITER Campus</h1>
        <p className="mt-1 text-sm opacity-80">Walk around Siksha 'O' Anusandhan with everyone who is online.</p>
        <p className="mt-1 text-xs opacity-80">Student project, not an official ITER or SOA website.</p>
        <label className="mt-5 block text-sm">
          Display name
          <input className="field mt-1" value={name} onChange={(e) => setName(e.target.value)} maxLength={20} required autoComplete="nickname" />
        </label>
        <div className="mt-3 grid grid-cols-[1fr_5.5rem_1.3fr] gap-3 text-sm">
          <label>Branch
            <select className="field mt-1" value={branch} onChange={(e) => setBranch(e.target.value)}>{BRANCHES.map((b) => <option key={b}>{b}</option>)}</select>
          </label>
          <label>Year
            <select className="field mt-1" value={year} onChange={(e) => setYear(e.target.value)}>{YEARS.map((y) => <option key={y} value={y}>'{y}</option>)}</select>
          </label>
          <label>Hostel
            <select className="field mt-1" value={hostel} onChange={(e) => setHostel(e.target.value as Profile['hostel'])}>{HOSTELS.map((h) => <option key={h}>{h}</option>)}</select>
          </label>
        </div>
        <div className="mt-4 grid grid-cols-[8.5rem_1fr] gap-4 text-sm">
          <StudentPreview color={color} hair={hair} skin={skin} />
          <div className="space-y-3">
            <Swatches name="color" legend="Hoodie colour" options={HOODIE_COLORS} labels={COLOR_NAMES} value={color} onChange={setColor} />
            <Swatches name="skin" legend="Skin tone" options={SKIN_TONES} labels={SKIN_NAMES} value={skin} onChange={setSkin} />
            <label className="block">Hair
              <select className="field mt-1" value={hair} onChange={(e) => setHair(e.target.value as Profile['hair'])}>{HAIR_STYLES.map((h) => <option key={h} value={h}>{HAIR_NAMES[h]}</option>)}</select>
            </label>
          </div>
        </div>
        <button className="btn-main mt-6 w-full" disabled={!cleanText(name)}>Enter campus</button>
        <p className="mt-4 text-center text-xs"><OsmCredit /></p>
      </form>
    </div>
  );
}
