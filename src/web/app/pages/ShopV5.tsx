/**
 * v5 Shop details panels: counter cooldown (D2), own photos (D5, EU D1), close the shop (export first), and the
 * account panels: recovery codes (password reset without email) and delete my account.
 */
import { useEffect, useState } from 'react';
import { api } from '../../lib/api';
import { navigate } from '../../lib/router';
import { useSession } from '../../lib/session';
import { useShop } from '../shell';
import { Field, Status, Switch, useApi, useConfirm, useSaver } from '../ui';
import { UI } from '../../../shared/ui-ids';
import { COOLDOWN_MAX_MINUTES, cooldownLabel, effectiveCooldownMinutes } from '../../../shared/schemas/v5';
import { shrinkImage } from '../../lib/image';

export function CounterCooldownPanel({ earnHours }: { earnHours: number | null }) {
  const { tid, settings, setSettings } = useShop();
  const current = effectiveCooldownMinutes(settings?.counter ?? null, earnHours === null ? null : { cooldownHours: earnHours });
  const [on, setOn] = useState(current > 0);
  const [unit, setUnit] = useState<'minutes' | 'hours'>(current > 0 && current % 60 === 0 ? 'hours' : current > 0 ? 'minutes' : 'hours');
  const [amount, setAmount] = useState(current > 0 ? (current % 60 === 0 ? current / 60 : current) : 4);
  const saver = useSaver();
  const minutes = on ? (unit === 'hours' ? amount * 60 : amount) : 0;
  const bad = on && (!Number.isInteger(amount) || amount < 1 || minutes > COOLDOWN_MAX_MINUTES);
  const save = () => saver.run(async () => {
    const r = await api<{ value: { cooldownMinutes: number | null } }>('PUT', `/api/t/${tid}/settings/counter`, { value: { cooldownMinutes: minutes } });
    setSettings({ ...settings!, counter: r.value });
  }, minutes ? `Saved. Staff wait ${cooldownLabel(minutes)} before stamping the same card again.` : 'Saved. No wait between stamps.');
  return (
    <article className="k-tile" id="counter" aria-labelledby="cool-h" data-hp-section="counter">
      <h2 id="cool-h" className="k-tile-label">Wait between stamps</h2>
      <p className="k-help">Stops a card being stamped twice by mistake. It never blocks you: the owner and managers can always stamp again, and it is noted in your activity. A retried checkout is never counted twice, whatever you choose here.</p>
      <span data-hp-id={UI.settings.counter.off}>
        <Switch checked={on} onChange={setOn} label="Wait between stamps" sub={on ? `Now: ${cooldownLabel(minutes) || 'set a time'}` : 'Off: every scan can be stamped'} />
      </span>
      {on && (
        <span className="k-grid2">
          <Field label="How long">
            <input className="k-input" data-hp-id={UI.settings.counter.amount} type="number" inputMode="numeric" min={1} max={unit === 'hours' ? 168 : COOLDOWN_MAX_MINUTES} value={amount} onChange={(e) => setAmount(Math.floor(Number(e.target.value)))} aria-invalid={bad || undefined} />
          </Field>
          <Field label="Unit">
            <select className="k-select" data-hp-id={UI.settings.counter.unit} value={unit} onChange={(e) => setUnit(e.target.value as 'minutes' | 'hours')}>
              <option value="minutes">Minutes</option>
              <option value="hours">Hours</option>
            </select>
          </Field>
        </span>
      )}
      {bad && <p className="k-help" role="alert">Choose between 1 minute and 7 days.</p>}
      <span className="k-actions">
        <button type="button" className="k-btn k-btn--lime" data-hp-id={UI.settings.counter.save} disabled={saver.busy || bad} onClick={save}>Save the wait</button>
        <Status text={saver.status?.text ?? null} error={saver.status?.error} />
      </span>
    </article>
  );
}

export function PhotosPanel() {
  const { tid } = useShop();
  const list = useApi<{ media: { id: string; byteLength: number; width: number; height: number }[] }>(`/api/t/${tid}/media`);
  const saver = useSaver();
  const [thumbs, setThumbs] = useState<Record<string, string>>({});
  useEffect(() => {
    let alive = true;
    const urls: string[] = [];
    (async () => {
      for (const m of list.data?.media ?? []) {
        const r = await fetch(`/api/t/${tid}/media/${m.id}`, { credentials: 'same-origin' });
        if (!r.ok || !alive) continue;
        const u = URL.createObjectURL(await r.blob());
        urls.push(u);
        setThumbs((t) => ({ ...t, [m.id]: u }));
      }
    })();
    return () => { alive = false; urls.forEach((u) => URL.revokeObjectURL(u)); };
  }, [list.data, tid]);
  const upload = (f: File) => saver.run(async () => {
    const small = await shrinkImage(f);
    const r = await fetch(`/api/t/${tid}/media?purpose=photo`, { method: 'POST', credentials: 'same-origin', headers: { 'content-type': small.type }, body: small });
    if (!r.ok) throw new Error(((await r.json().catch(() => null)) as { error?: { message?: string } } | null)?.error?.message ?? 'Upload failed');
    list.reload();
  }, 'Photo saved.');
  return (
    <article className="k-tile" id="photos" aria-labelledby="ph-h" data-hp-section="photos">
      <h2 id="ph-h" className="k-tile-label">Your photos</h2>
      <p className="k-help">Photos are made smaller on this device (200 KB at most) and kept with your shop's data in the EU. Only you and your team can see them here.</p>
      <label className="k-btn k-btn--dark" style={{ alignSelf: 'flex-start' }}>
        Add a photo
        <input type="file" accept="image/png,image/jpeg,image/webp" data-hp-id={UI.settings.photos.upload} className="k-visually-hidden" style={{ position: 'absolute', width: 1, height: 1, opacity: 0 }} onChange={(e) => { const f = e.target.files?.[0]; if (f) void upload(f); e.target.value = ''; }} />
      </label>
      <Status text={saver.status?.text ?? null} error={saver.status?.error} />
      <ul className="k-photo-grid" aria-label="Your photos" style={{ display: 'flex', flexWrap: 'wrap', gap: 'var(--k-gap, 12px)', listStyle: 'none', padding: 0 }}>
        {(list.data?.media ?? []).map((m) => (
          <li key={m.id}>{thumbs[m.id] ? <img src={thumbs[m.id]} alt={`Photo ${m.width} by ${m.height}`} width={96} height={Math.round((96 * m.height) / m.width)} style={{ borderRadius: 8, objectFit: 'cover' }} /> : <span className="k-muted">Loading…</span>}</li>
        ))}
      </ul>
    </article>
  );
}

export function CloseShopPanel() {
  const { tid } = useShop();
  const st = useApi<{ shopName: string; exportedRecently: boolean; purgeAfterDays: number }>(`/api/t/${tid}/shop/close`);
  const [name, setName] = useState('');
  const saver = useSaver();
  const confirm = useConfirm();
  const { setMe } = useSession();
  const shopName = st.data?.shopName ?? '';
  const close = async () => {
    if (!(await confirm.ask('Close this shop?', `Staff lose access, the join link stops and cards stop updating. Personal data is removed after ${st.data?.purgeAfterDays ?? 30} days.`, 'Close the shop'))) return;
    await saver.run(async () => {
      await api('POST', `/api/t/${tid}/shop/close`, { confirmName: name.trim() });
      const me = await api<{ user: never; shops: never[] }>('GET', '/api/auth/me');
      setMe(me);
      navigate('/app');
    }, 'Shop closed.');
  };
  return (
    <article className="k-tile" id="close" aria-labelledby="close-h" data-hp-section="close">
      <h2 id="close-h" className="k-tile-label">Close the shop</h2>
      <p className="k-help">First download everything. Then type the shop name to close it. Closing cannot be undone.</p>
      <span className="k-actions">
        <a className="k-link" data-hp-id={UI.settings.close.exportJson} href={`/api/t/${tid}/export`} download onClick={() => setTimeout(() => st.reload(), 1500)}>Download everything (JSON)</a>
        <span className="k-muted">{st.data?.exportedRecently ? 'Downloaded in the last 24 hours.' : 'Not downloaded in the last 24 hours.'}</span>
      </span>
      <Field label={`Type "${shopName}" to confirm`}>
        <input className="k-input" data-hp-id={UI.settings.close.confirmName} value={name} onChange={(e) => setName(e.target.value)} autoComplete="off" />
      </Field>
      <span className="k-actions">
        <button type="button" className="k-btn k-btn--danger" data-hp-id={UI.settings.close.button} disabled={!st.data?.exportedRecently || name.trim() !== shopName || saver.busy} onClick={() => void close()}>Close the shop</button>
        <Status text={saver.status?.text ?? null} error={saver.status?.error} />
      </span>
      {confirm.node}
    </article>
  );
}

export function RecoveryAndDeletePanels() {
  const { setMe } = useSession();
  const [cur, setCur] = useState('');
  const [codes, setCodes] = useState<string[] | null>(null);
  const [delPw, setDelPw] = useState('');
  const saver = useSaver();
  const del = useSaver();
  return (
    <>
      <article className="k-tile k-span-6" aria-labelledby="rc-h" data-hp-section="recovery">
        <h2 id="rc-h" className="k-tile-label">Recovery codes</h2>
        <p className="k-help">If you forget your password, one of these codes lets you set a new one at the sign-in page (Forgot password). Each code works once. Making new codes cancels the old ones. Keep them somewhere safe, not in this browser.</p>
        <form className="k-stack-col" onSubmit={(e) => { e.preventDefault(); void saver.run(async () => { const r = await api<{ codes: string[] }>('POST', '/api/auth/recovery-codes', { current: cur }); setCodes(r.codes); setCur(''); }, 'New codes made. Write them down now; they are not shown again.'); }}>
          <Field label="Current password"><input className="k-input" type="password" autoComplete="current-password" required value={cur} onChange={(e) => setCur(e.target.value)} /></Field>
          <span className="k-actions"><button type="submit" className="k-btn k-btn--dark" data-hp-id={UI.account.recovery.make} disabled={!cur || saver.busy}>Make recovery codes</button><Status text={saver.status?.text ?? null} error={saver.status?.error} /></span>
        </form>
        {codes && <ol className="k-codes" aria-label="Your recovery codes" style={{ fontFamily: 'ui-monospace, monospace' }}>{codes.map((c) => <li key={c}>{c}</li>)}</ol>}
      </article>
      <article className="k-tile k-span-6" aria-labelledby="del-h" data-hp-section="delete-account">
        <h2 id="del-h" className="k-tile-label">Delete my account</h2>
        <p className="k-help">Removes your sign-in and takes you off every shop team. If you own a shop, close the shop first (Shop details, Close the shop).</p>
        <form className="k-stack-col" onSubmit={(e) => { e.preventDefault(); void del.run(async () => { await api('POST', '/api/auth/account/delete', { current: delPw }); setMe({ user: null, shops: [] }); navigate('/'); }, 'Account deleted.'); }}>
          <Field label="Current password"><input className="k-input" type="password" autoComplete="current-password" required value={delPw} onChange={(e) => setDelPw(e.target.value)} /></Field>
          <span className="k-actions"><button type="submit" className="k-btn k-btn--danger" data-hp-id={UI.account.delete.button} disabled={!delPw || del.busy}>Delete my account</button><Status text={del.status?.text ?? null} error={del.status?.error} /></span>
        </form>
      </article>
    </>
  );
}
