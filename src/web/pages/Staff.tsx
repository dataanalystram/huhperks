// Counter screen: Scan -> Confirm paid visit -> Done. Scanning only FINDS a card; it never awards.
import { useCallback, useEffect, useRef, useState } from 'react';
import { Button } from '@astryxdesign/core/Button';
import { Heading } from '@astryxdesign/core/Heading';
import { Text } from '@astryxdesign/core/Text';
import { TextInput } from '@astryxdesign/core/TextInput';
import { Banner } from '@astryxdesign/core/Banner';
import { AlertDialog } from '@astryxdesign/core/AlertDialog';
import { StatusDot } from '@astryxdesign/core/StatusDot';
import type { CardView } from '../../shared/rules';
import { Page } from '../components/chrome';
import { AuthPanel } from '../components/AuthPanel';
import { api, ApiFailure, newKey } from '../lib/api';
import { useSession } from '../lib/session';
import { useTitle } from '../lib/router';

interface Member {
  id: string;
  memberCode: string;
  stamps: number;
  view: CardView;
  walletSync: 'synced' | 'pending';
  lastVisit: { id: string; created_at: number; status: string } | null;
}

type Phase = { k: 'scan' } | { k: 'confirm'; m: Member; checkoutRef: string; t0: number; method: 'camera' | 'manual' } | { k: 'done'; m: Member; visitId: string | null; kind: 'visit' | 'redeem'; ms: number; duplicate: boolean; text: string };

declare global {
  interface Window {
    BarcodeDetector?: new (o: { formats: string[] }) => { detect: (s: CanvasImageSource) => Promise<{ rawValue: string }[]> };
  }
}

export function StaffPage() {
  useTitle('Counter');
  const { me, loading, refresh } = useSession();
  const shop = me?.shops[0];
  const [phase, setPhase] = useState<Phase>({ k: 'scan' });
  const [error, setError] = useState<string | null>(null);

  if (loading) return <Page narrow>Loading…</Page>;
  if (!me?.user) {
    return (
      <Page narrow>
        <Heading level={1}>Counter sign-in</Heading>
        <AuthPanel initialMode="signin" intro="Staff and owners sign in here. New staff: open the invite link the owner sent you." onDone={() => void refresh()} />
      </Page>
    );
  }
  if (!shop) {
    return (
      <Page narrow>
        <Banner status="info" title="No shop yet" description="Ask the shop owner for a staff invite link, or design your own card first." />
      </Page>
    );
  }
  const tid = shop.tenantId;

  const lookup = async (raw: string, method: 'camera' | 'manual') => {
    setError(null);
    const t0 = performance.now();
    try {
      const r = await api<{ member: Member }>('POST', `/api/t/${tid}/lookup`, { code: raw });
      setPhase({ k: 'confirm', m: r.member, checkoutRef: newKey('chk'), t0, method });
    } catch (e) {
      setError(e instanceof ApiFailure && e.status === 404 ? 'No card with that code at this shop. Check the code, or ask the customer to open their card.' : (e as Error).message);
    }
  };

  return (
    <Page narrow>
      <div className="hp-counter">
        <p className="hp-counter-shop">
          {shop.name}, signed in as {shop.role === 'owner' ? 'owner' : 'staff'}
        </p>
        {phase.k === 'scan' && <ScanStep onCode={lookup} error={error} />}
        {phase.k === 'confirm' && <ConfirmStep tid={tid} phase={phase} onDone={setPhase} onCancel={() => setPhase({ k: 'scan' })} />}
        {phase.k === 'done' && <DoneStep tid={tid} phase={phase} role={shop.role} onNext={() => setPhase({ k: 'scan' })} onUndone={(m) => setPhase({ ...phase, m, text: 'Visit undone. No stamp on this card for this checkout.', visitId: null })} />}
      </div>
    </Page>
  );
}

function ScanStep({ onCode, error }: { onCode: (code: string, method: 'camera' | 'manual') => void; error: string | null }) {
  const video = useRef<HTMLVideoElement>(null);
  const [cam, setCam] = useState<'idle' | 'starting' | 'on' | 'denied' | 'unsupported' | 'error'>('idle');
  const [manual, setManual] = useState('');
  const stop = useRef<() => void>(() => undefined);

  const start = useCallback(async () => {
    if (!window.BarcodeDetector || !navigator.mediaDevices?.getUserMedia) return setCam('unsupported');
    setCam('starting');
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' }, audio: false });
      const v = video.current!;
      v.srcObject = stream;
      await v.play();
      setCam('on');
      const det = new window.BarcodeDetector({ formats: ['qr_code'] });
      let live = true;
      stop.current = () => {
        live = false;
        stream.getTracks().forEach((t) => t.stop());
      };
      const tick = async () => {
        if (!live) return;
        try {
          const codes = await det.detect(v);
          const hit = codes.map((c) => c.rawValue.trim().toUpperCase()).find((c) => /^HP[A-Z0-9]{10}$/.test(c));
          if (hit) {
            stop.current();
            navigator.vibrate?.(30);
            return onCode(hit, 'camera');
          }
        } catch {
          /* frame not ready */
        }
        setTimeout(() => void tick(), 120);
      };
      void tick();
    } catch (e) {
      setCam((e as DOMException).name === 'NotAllowedError' ? 'denied' : 'error');
    }
  }, [onCode]);
  useEffect(() => () => stop.current(), []);

  return (
    <section aria-labelledby="scan-title" className="hp-scan">
      <Heading level={1} id="scan-title">
        Scan the customer's card
      </Heading>
      <div className="hp-camera" data-state={cam}>
        <video ref={video} muted playsInline aria-label="Camera view" />
        {cam !== 'on' && (
          <div className="hp-camera-msg">
            {cam === 'idle' && <Button label="Start camera" variant="primary" size="lg" onClick={() => void start()} />}
            {cam === 'starting' && <Text>Starting camera…</Text>}
            {cam === 'denied' && <Text>Camera permission was refused. Type the code below, or allow the camera in your browser settings.</Text>}
            {cam === 'unsupported' && <Text>This browser can't scan codes. Type the code under the QR on the customer's card.</Text>}
            {cam === 'error' && <Text>The camera didn't start. Type the code below.</Text>}
          </div>
        )}
      </div>
      <form
        className="hp-manual"
        onSubmit={(e) => {
          e.preventDefault();
          if (manual.trim()) onCode(manual, 'manual');
        }}
      >
        <TextInput label="Or type the card code" description="12 characters under the QR, starting HP." value={manual} onChange={(v) => setManual(v.toUpperCase())} autoCapitalize="characters" hasAutoCorrect={false} autoComplete="off" enterKeyHint="go" />
        <Button type="submit" label="Find card" isDisabled={manual.replace(/\s/g, '').length < 12} />
      </form>
      {error && <Banner status="error" title="Card not found" description={error} />}
    </section>
  );
}

function ConfirmStep({ tid, phase, onDone, onCancel }: { tid: string; phase: Extract<Phase, { k: 'confirm' }>; onDone: (p: Phase) => void; onCancel: () => void }) {
  const { m } = phase;
  const [receipt, setReceipt] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [askRedeem, setAskRedeem] = useState(false);
  const [redeemKey] = useState(() => newKey('red'));
  const confirmRef = useRef<HTMLButtonElement>(null);
  useEffect(() => confirmRef.current?.focus(), []);

  const confirm = async () => {
    setBusy(true);
    setError(null);
    const ref = receipt.trim() ? `rcpt-${receipt.trim().replace(/[^A-Za-z0-9_.:-]/g, '')}` : phase.checkoutRef;
    try {
      const ms = Math.round(performance.now() - phase.t0);
      const r = await api<{ visit: { id: string }; duplicate: boolean; member: Member }>('POST', `/api/t/${tid}/visits`, { memberId: m.id, checkoutRef: ref, timing: { msScanToConfirm: ms, method: phase.method } }, { idempotencyKey: `${ref}-visit` });
      onDone({ k: 'done', m: { ...m, ...r.member }, visitId: r.visit.id, kind: 'visit', ms, duplicate: r.duplicate, text: r.duplicate ? 'This checkout was already stamped. No extra stamp added.' : 'Paid visit recorded.' });
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  const redeem = async () => {
    setError(null);
    try {
      const r = await api<{ member: Member; redemption: { rewardText: string } }>('POST', `/api/t/${tid}/redemptions`, { memberId: m.id, redemptionRef: redeemKey }, { idempotencyKey: `${redeemKey}-r` });
      setAskRedeem(false);
      onDone({ k: 'done', m: { ...m, ...r.member }, visitId: null, kind: 'redeem', ms: Math.round(performance.now() - phase.t0), duplicate: false, text: `Reward redeemed: ${r.redemption.rewardText}. Logged.` });
    } catch (e) {
      setAskRedeem(false);
      setError((e as Error).message);
    }
  };
  return (
    <section aria-labelledby="confirm-title" className="hp-confirm">
      <p className="hp-mono hp-cardcode">Card ending {m.memberCode.slice(-4)}</p>
      <Heading level={1} id="confirm-title">
        {m.view.label}
      </Heading>
      <MiniStamps filled={m.view.filled} required={m.view.required} adding={m.view.state !== 'reward_ready'} />
      {m.view.state === 'reward_ready' && <Banner status="success" title="Reward ready" description="Redeem it now if the customer wants it. It can only be redeemed once." />}
      <button ref={confirmRef} type="button" className="hp-bigbtn" onClick={() => void confirm()} disabled={busy} aria-busy={busy}>
        {busy ? 'Recording…' : 'Confirm paid visit'}
        <small>Adds 1 stamp</small>
      </button>
      <details className="hp-terms">
        <summary>Add a receipt number (optional)</summary>
        <TextInput label="Receipt or till number" description="Stops the same receipt being stamped twice." value={receipt} onChange={setReceipt} />
      </details>
      {m.view.state === 'reward_ready' && <Button label="Redeem reward" variant="secondary" size="lg" onClick={() => setAskRedeem(true)} />}
      <Button label="Cancel — no stamp" variant="ghost" onClick={onCancel} />
      {error && <Banner status="error" title="Not recorded" description={`${error} Nothing was added. You can try again safely.`} />}
      <AlertDialog isOpen={askRedeem} onOpenChange={setAskRedeem} title="Redeem the reward?" description="This uses the full card once and is logged with your name." actionLabel="Redeem now" onAction={redeem} />
    </section>
  );
}

function DoneStep({ tid, phase, role, onNext, onUndone }: { tid: string; phase: Extract<Phase, { k: 'done' }>; role: string; onNext: () => void; onUndone: (m: Member) => void }) {
  const [sync, setSync] = useState(phase.m.walletSync);
  const [askUndo, setAskUndo] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const nextRef = useRef<HTMLButtonElement>(null);
  useEffect(() => nextRef.current?.focus(), []);
  useEffect(() => {
    if (sync === 'synced') return;
    let n = 0;
    const iv = setInterval(async () => {
      n++;
      try {
        const r = await api<{ member: Member }>('POST', `/api/t/${tid}/lookup`, { code: phase.m.memberCode });
        setSync(r.member.walletSync);
        if (r.member.walletSync === 'synced' || n > 5) clearInterval(iv);
      } catch {
        clearInterval(iv);
      }
    }, 1500);
    return () => clearInterval(iv);
  }, [sync, tid, phase.m.memberCode]);
  return (
    <section aria-labelledby="done-title" className="hp-done">
      <p className={`hp-done-tick${phase.visitId === null && phase.kind === 'visit' ? ' is-undone' : ''}`} aria-hidden="true">
        {phase.visitId === null && phase.kind === 'visit' ? '↺' : '✓'}
      </p>
      <Heading level={1} id="done-title">
        {phase.text}
      </Heading>
      <Text as="p" size="lg">
        The card ending {phase.m.memberCode.slice(-4)} now shows <strong>{phase.m.view.label}</strong>.
      </Text>
      <p className="hp-syncline" role="status">
        <StatusDot variant={sync === 'synced' ? 'success' : 'warning'} label={sync === 'synced' ? 'Wallet updated' : 'Wallet updating'} isPulsing={sync !== 'synced'} />
        {sync === 'synced' ? 'Wallet pass updated' : 'Recorded here. Wallet pass updating — it retries on its own.'}
      </p>
      <Text size="sm" color="secondary">
        Checkout took {(phase.ms / 1000).toFixed(1)} s.
      </Text>
      <Button ref={nextRef} label="Next customer" variant="primary" size="lg" onClick={onNext} />
      {phase.kind === 'visit' && phase.visitId && !phase.duplicate && <Button label="Undo this visit" variant="destructive" onClick={() => setAskUndo(true)} />}
      {error && <Banner status="error" title="Undo failed" description={error} />}
      <AlertDialog
        isOpen={askUndo}
        onOpenChange={setAskUndo}
        title="Undo this visit?"
        description={role === 'owner' ? 'Removes the stamp from this checkout. Logged.' : 'Removes the stamp. Staff can undo within 30 minutes. Logged with your name.'}
        actionLabel="Undo visit"
        actionVariant="destructive"
        onAction={async () => {
          setError(null);
          try {
            const r = await api<{ member: Member }>('POST', `/api/t/${tid}/visits/${phase.visitId}/reverse`, { reason: 'Undone at counter' });
            onUndone({ ...phase.m, ...r.member });
          } catch (e) {
            setError((e as Error).message);
          } finally {
            setAskUndo(false);
          }
        }}
      />
    </section>
  );
}

/** Small visual of the card: filled stamps, and the slot this paid visit will fill. Decorative; the heading says it in words. */
function MiniStamps({ filled, required, adding }: { filled: number; required: number; adding: boolean }) {
  return (
    <ol className="hp-ministamps" aria-hidden="true" style={{ ['--n' as string]: Math.min(required, 10) }}>
      {Array.from({ length: required }, (_, i) => (
        <li key={i} className={i < filled ? 'is-on' : adding && i === filled ? 'is-next' : undefined} />
      ))}
    </ol>
  );
}
