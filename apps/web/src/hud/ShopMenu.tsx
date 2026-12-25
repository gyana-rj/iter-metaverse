import { DAILY_COINS, HOURS, ITEMS, ITEM_IDS, MAX_TEXT, PRETEND, SHOPS, hourText, itemOf, shopOf } from '@iter/shared';
import { useEffect, useState } from 'react';
import { send } from '../net.ts';
import { keepPrint, printed, shopHere, useOpen } from '../shops/state.ts';
import { set, useStore } from '../store.ts';
import { BusSeats } from './Bus.tsx';
import { Receipt } from './FeeSlip.tsx';
import { useSeconds } from './Hud.tsx';
import { IdCard } from './IdCard.tsx';
import { Dialog } from './Modals.tsx';

/** A shop's menu: what there is, and what it costs in pretend coins. */
function ShopMenu() {
  const [id] = useState(() => shopHere() ?? 'dahi'), shop = shopOf(id), open = useOpen(id), { coins, own } = useStore((s) => s.wallet), message = useStore((s) => s.toast);
  const paid = useStore((s) => !!s.players.find((p) => p.id === s.myId)?.fees), photo = useStore((s) => !!s.photo), [text, setText] = useState('');
  const why: Partial<Record<keyof typeof ITEMS, string | false>> = { 'print-fee': !paid && 'Needs a receipt from the Fee Counter', 'print-photo': !photo && 'Take a group photo at the camp first' };
  const buy = (item: keyof typeof ITEMS) => { if (item === 'print-photo') keepPrint(); send({ t: 'buy', item, ...(item === 'poster' && { text }) }); };
  return (
    <Dialog title={shop.name} wide>
      <p className="flex justify-between text-sm"><span>{open ? `Open until ${hourText(HOURS[id][1])}` : <b>Closed. Opens at {hourText(HOURS[id][0])}</b>}</span><b className="tabular-nums">{coins} coins</b></p>
      <ul className="mt-2 space-y-1.5 text-sm short:grid short:grid-cols-2 short:gap-1.5 short:space-y-0">
        {ITEM_IDS.filter((i) => itemOf(i).shop === id).map((i) => {
          const { label, price, kind } = itemOf(i), have = own.includes(i) && i !== 'print-photo', no = why[i];
          return (
            <li key={i} className={`rounded-lg bg-stone/10 p-2 pl-3 ${i === 'poster' ? 'short:col-span-2' : ''}`}>
              <div className="flex items-center gap-2">
                <span className="min-w-0 flex-1">{label}{no && !have && <span className="block text-xs opacity-75">{no}</span>}</span>
                {have ? (kind === 'keep' ? <button className="btn !py-1.5" onClick={() => { send({ t: 'hold', item: i }); set({ modal: 'none' }); }}>Hold it</button> : <span className="px-2 opacity-75">Yours</span>)
                  : <button className="btn-main !px-3 !py-1.5 tabular-nums" disabled={!open || !!no || coins < price || (i === 'poster' && !text.trim())} aria-label={`Buy ${label} for ${price} coins`} onClick={() => buy(i)}>{price} coins</button>}
              </div>
              {i === 'poster' && <input className="field mt-1.5" aria-label="Words on the poster" placeholder="Words on the poster" maxLength={MAX_TEXT} value={text} onChange={(e) => setText(e.target.value)} />}
            </li>
          );
        })}
      </ul>
      <p role="status" className="min-h-5 pt-1 text-sm text-marigold">{message}</p>
      <p className="text-xs opacity-75">{PRETEND} You get {DAILY_COINS} every day and a few for daily challenges.</p>
    </Dialog>
  );
}

/** The printed thing in my hand, up close. */
function Paper() {
  const me = useStore((s) => s.players.find((p) => p.id === s.myId)), item = me?.goods?.item, photo = item === 'print-photo' ? printed() : null;
  if (!me || !item) return null;
  return (
    <Dialog title={itemOf(item).label}>
      {item === 'print-id' && me.pass && <IdCard info={me} pass={me.pass} />}
      {item === 'print-fee' && <Receipt paid info={me} />}
      {item === 'print-photo' && (photo ? <img src={photo} alt="Everyone at the camp" className="w-full rounded-lg border-8 border-stone" /> : <p className="text-sm">The picture is on the device you printed it from.</p>)}
    </Dialog>
  );
}

/** Beside the other boxes in Modals.tsx. */
export function ShopModals() {
  const modal = useStore((s) => s.modal);
  return modal === 'bus' ? <BusSeats /> : modal === 'shop' ? <ShopMenu /> : modal === 'paper' ? <Paper /> : null;
}

export const Coins = () => <span className="whitespace-nowrap tabular-nums">{useStore((s) => s.wallet.coins)} coins</span>;

/** My order: how many are before me, or how long it still takes. */
export function OrderStatus() {
  const myId = useStore((s) => s.myId), shop = useStore((s) => SHOPS.find((q) => s.counters[q.id]?.line.some(([id]) => id === s.myId))?.id), at = useStore((s) => shop && s.counters[shop]);
  const n = at ? at.line.findIndex(([id]) => id === myId) : -1, left = useSeconds(at ? at.ready : 0, n === 0), [, again] = useState(0);
  useEffect(() => again((k) => k + 1), [n]);
  if (!at || !shop || n < 0) return null;
  const text = n ? `${shopOf(shop).name}: ${n} ahead of you` : `${itemOf(at.line[0]![1]).making}${left ? `: ${left}` : ''}`;
  return <p role="status" className="glass absolute top-3 left-1/2 z-10 -translate-x-1/2 px-3 py-1.5 text-sm font-semibold whitespace-nowrap short:top-2">{text}</p>;
}
