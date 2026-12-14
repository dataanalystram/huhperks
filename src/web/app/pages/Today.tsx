/** Today: greeting + latest event, the join QR, who is in today, the card, 7-day visits, Stamp a card. */
import { useState } from 'react';
import { A } from '../../lib/router';
import { useShop, useShopZone } from '../shell';
import { Coin, Icon, initials, plural, useApi } from '../ui';
import { Pass, MiniQr } from '../pass';

interface TodayData {
  inToday: number;
  inTodayPeople: { id: string; name: string | null; tail: string }[];
  last7: { day: number; visits: number }[];
  visits7: number;
  latest: { kind: string; created_at: number; first_name: string | null; tail: string; meta_json: string } | null;
}

function greeting(tz: string, d = new Date()) {
  const h = Number(new Intl.DateTimeFormat('en-GB', { timeZone: tz, hour: 'numeric', hour12: false }).format(d)) % 24;
  return h < 12 ? 'Good morning' : h < 18 ? 'Good afternoon' : 'Good evening';
}

function latestLine(l: TodayData['latest'], reward: string): string {
  if (!l) return 'Your first customer shows up here.';
  const who = l.first_name ?? `Card …${l.tail}`;
  switch (l.kind) {
    case 'join': return l.first_name ? `${l.first_name} got your card.` : `A new customer got your card (…${l.tail}).`;
    case 'stamp': return `${who} got a stamp.`;
    case 'redeem': return `${who} got ${reward.charAt(0).toLowerCase() + reward.slice(1)}.`;
    case 'prize': return `${who} won a prize.`;
    default: return `${who} came in.`;
  }
}

export function TodayPage() {
  const { tid, program, role, shopName } = useShop();
  const tz = useShopZone();
  const { data } = useApi<TodayData>(`/api/t/${tid}/today`);
  const [copied, setCopied] = useState(false);
  const rev = program!.revision!;
  const joinUrl = program!.joinUrl;
  const max = Math.max(1, ...(data?.last7.map((d) => d.visits) ?? [1]));
  const share = async () => {
    try {
      if (navigator.share && matchMedia('(pointer: coarse)').matches) await navigator.share({ title: shopName, url: joinUrl });
      else await navigator.clipboard.writeText(joinUrl);
      setCopied(true);
      setTimeout(() => setCopied(false), 2400);
    } catch {
      /* user cancelled share */
    }
  };
  return (
    <section className="k-today" aria-labelledby="today-title">
      <article className="k-tile k-tile--dark k-today-hero">
        <h1 id="today-title" className="k-today-h">{greeting(tz)}, {shopName}</h1>
        <p className="k-tile-sub">{latestLine(data?.latest ?? null, rev.rewardText)}</p>
        <Coin symbol={<path d="M4 8h13v6a5 5 0 0 1-5 5H9a5 5 0 0 1-5-5V8ZM17 9h2a2 2 0 1 1 0 4h-2" />} />
      </article>

      <article className="k-tile k-tile--dark k-today-qr">
        <button type="button" className="k-today-qrbtn" onClick={share} aria-label="The code customers scan to get your card. Share it, print it or open it">
          <MiniQr value={joinUrl} size={200} />
        </button>
        <h2 className="k-today-qrh">Scan for our card</h2>
        <span role="status" className="k-sr">{copied ? 'Join link copied' : ''}</span>
        <span className="k-actions">
          <button type="button" className="k-btn k-btn--lime" onClick={share}>
            <Icon name="share" size={18} /> {copied ? 'Link copied' : 'Share it'}
          </button>
          <A className="k-btn k-btn--dark" style={{ background: 'var(--k-dark-2)' }} href="/app/poster">
            <Icon name="print" size={18} /> Print it
          </A>
        </span>
      </article>

      <article className="k-tile k-tile--lime k-today-in">
        <span className="k-tile-label">In today</span>
        <span className="k-num">{data?.inToday ?? '–'}</span>
        <span className="k-tile-foot k-actions">
          {(data?.inTodayPeople ?? []).slice(0, 4).map((p) => (
            <span key={p.id} className="k-avatar" style={{ background: 'var(--k-dark)', color: 'var(--k-lime)' }} title={p.name ?? `Card ${p.tail}`}>{initials(p.name ?? p.tail)}</span>
          ))}
          <A className="k-link" href="/app/customers?status=today" aria-label={`${data?.inToday ?? 0} in today. See who`}>See who</A>
        </span>
      </article>

      <A className="k-tile k-tile--dark k-today-card" href={role !== 'staff' ? '/app/card' : '/app/stamp'} aria-label="Your card">
        <span className="k-today-mini">
          <Pass kind={rev.kind} config={rev.config} design={rev.design} shopName={shopName} logoUrl={rev.logoUrl} member="Lena M." />
        </span>
      </A>

      <A className="k-tile k-today-week" href={role !== 'staff' ? '/app/numbers' : '/app/customers'} aria-label={`${plural(data?.visits7 ?? 0, 'visit')} in the last seven days. See all your numbers`}>
        <span className="k-tile-label">7 days</span>
        <span className="k-num">{data?.visits7 ?? '–'}</span>
        <span className="k-weekbars k-tile-foot" aria-hidden="true">
          {(data?.last7 ?? Array.from({ length: 7 }, (_, i) => ({ visits: 0, day: Date.now() - (6 - i) * 86400000 }))).map((d, i, all) => (
            <span key={i} className="k-weekbar" data-zero={d.visits === 0} data-today={i === all.length - 1}>
              <b>{d.visits || ''}</b>
              <i style={{ height: `${d.visits ? Math.max(14, (d.visits / max) * 100) : 4}%` }} />
              <small>{new Intl.DateTimeFormat('en-IE', { weekday: 'narrow', timeZone: tz }).format(new Date(d.day))}</small>
            </span>
          ))}
        </span>
        {data && data.visits7 === 0 && <span className="k-help">No visits in the last seven days yet.</span>}
      </A>

      <A className="k-tile k-tile--lime k-today-stamp" href="/app/stamp">
        <span className="k-scanicon"><Icon name="scan" size={30} /></span>
        <span className="k-tile-label k-tile-foot" style={{ fontSize: '1.4rem', fontWeight: 900 }}>Stamp a card</span>
      </A>
    </section>
  );
}
