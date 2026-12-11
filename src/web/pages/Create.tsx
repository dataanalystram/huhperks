import { useMemo, useState, type ChangeEvent } from 'react';
import { Button } from '@astryxdesign/core/Button';
import { Heading } from '@astryxdesign/core/Heading';
import { Text } from '@astryxdesign/core/Text';
import { TextInput } from '@astryxdesign/core/TextInput';
import { TextArea } from '@astryxdesign/core/TextArea';
import { SegmentedControl, SegmentedControlItem } from '@astryxdesign/core/SegmentedControl';
import { Stepper, Step } from '@astryxdesign/core/Stepper';
import { Banner } from '@astryxdesign/core/Banner';
import { STAMP_ICONS, TEMPLATES, validateProgram, type ProgramInput, type TemplateId } from '../../shared/program';
import { MAX_STAMPS, MIN_STAMPS } from '../../shared/rules';
import { Page } from '../components/chrome';
import { ApplePassPreview, GooglePassPreview, WebStampCard, inkFor, stampsFor, type PreviewState } from '../components/cards';
import { ICON_LABEL, StampGlyph } from '../components/brand';
import { navigate, useTitle } from '../lib/router';
import { freshDraft, MAX_LOGO_DATAURL, useDraft, type Draft } from '../lib/draft';
import { Launch } from './Launch';

export const STEPS = [
  { slug: '', label: 'Template' },
  { slug: 'brand', label: 'Brand' },
  { slug: 'reward', label: 'Reward' },
  { slug: 'launch', label: 'Save & launch' },
] as const;

export function Create({ step }: { step: string }) {
  const idx = Math.max(0, STEPS.findIndex((s) => s.slug === step));
  useTitle(`${STEPS[idx]!.label}, step ${idx + 1} of 4`);
  const [draft, update, saved] = useDraft();
  const [preview, setPreview] = useState<PreviewState>('progress');
  const [kind, setKind] = useState<'web' | 'google' | 'apple'>('google');
  const errors = useMemo(() => {
    const r = validateProgram(draft.program);
    return r.ok ? [] : r.errors;
  }, [draft.program]);
  const err = (f: keyof ProgramInput) => errors.find((e) => e.field === f)?.message;
  const set = <K extends keyof ProgramInput>(k: K, v: ProgramInput[K]) => update((d) => ({ ...d, program: { ...d.program, [k]: v } }));
  const go = (i: number) => navigate(`/create${STEPS[i]!.slug ? `/${STEPS[i]!.slug}` : ''}`);
  const stepFields: (keyof ProgramInput)[][] = [['template'], ['shopName', 'accent', 'stampIcon'], ['stampsRequired', 'rewardText', 'rewardTerms', 'bookingUrl'], []];
  const stepOk = (i: number) => !errors.some((e) => stepFields[i]!.includes(e.field));
  const stamps = stampsFor(preview, draft.program.stampsRequired);

  return (
    <Page>
      <div className="hp-builder">
        <div className="hp-builder-form">
          <p className="hp-stepcount" aria-live="polite">
            Step {idx + 1} of 4 <span className={saved ? 'hp-saved' : 'hp-saving'}>{saved ? 'Draft saved on this device' : 'Saving…'}</span>
          </p>
          <Stepper activeStep={idx} label="Card setup progress" onStepClick={(i) => (i <= idx || STEPS.slice(0, i).every((_, j) => stepOk(j)) ? go(i) : undefined)} density="compact">
            {STEPS.map((s, i) => (
              <Step key={s.slug} step={i} label={s.label} />
            ))}
          </Stepper>

          {idx === 0 && <TemplateStep draft={draft} onPick={(t) => update((d) => ({ ...freshDraft(t), saveKey: d.saveKey }))} />}
          {idx === 1 && <BrandStep draft={draft} set={set} update={update} err={err} />}
          {idx === 2 && <RewardStep draft={draft} set={set} err={err} />}
          {idx === 3 && <Launch draft={draft} update={update} errors={errors} />}

          {idx < 3 && (
            <div className="hp-stepnav">
              {idx > 0 && <Button label={`Back: ${STEPS[idx - 1]!.label}`} variant="ghost" onClick={() => go(idx - 1)} />}
              <Button label={`Next: ${STEPS[idx + 1]!.label}`} variant="primary" isDisabled={!stepOk(idx)} onClick={() => go(idx + 1)} />
            </div>
          )}
        </div>

        <aside className="hp-builder-preview" aria-label="Live preview">
          <div className="hp-preview-controls">
            <SegmentedControl label="Preview" value={kind} onChange={(v) => setKind(v as typeof kind)}>
              <SegmentedControlItem value="google" label="Google Wallet" />
              <SegmentedControlItem value="web" label="Web card" />
              <SegmentedControlItem value="apple" label="Apple (preview)" />
            </SegmentedControl>
            <SegmentedControl label="Card state" value={preview} onChange={(v) => setPreview(v as PreviewState)}>
              <SegmentedControlItem value="empty" label="New" />
              <SegmentedControlItem value="progress" label="In progress" />
              <SegmentedControlItem value="ready" label="Reward ready" />
            </SegmentedControl>
          </div>
          <div className="hp-preview-stage">
            {kind === 'google' && <GooglePassPreview program={draft.program} stamps={stamps} logoUrl={draft.logoDataUrl} />}
            {kind === 'web' && <WebStampCard program={draft.program} stamps={stamps} logoUrl={draft.logoDataUrl} />}
            {kind === 'apple' && <ApplePassPreview program={draft.program} stamps={stamps} />}
          </div>
          <Text size="sm" color="secondary">
            Previews are mockups. Real device screenshots live in the launch checklist once your card is saved.
          </Text>
        </aside>
      </div>
    </Page>
  );
}

function TemplateStep({ draft, onPick }: { draft: Draft; onPick: (t: TemplateId) => void }) {
  return (
    <section aria-labelledby="tpl-title" className="hp-step">
      <Heading level={2} id="tpl-title">
        Start from a card that fits your shop
      </Heading>
      <Text as="p" color="secondary">
        Each one is complete and fully editable. Switching keeps nothing from the old one, so pick first, then tweak.
      </Text>
      <div className="hp-templates" role="radiogroup" aria-label="Templates">
        {(Object.keys(TEMPLATES) as TemplateId[]).map((t) => {
          const def = TEMPLATES[t];
          const on = draft.program.template === t;
          return (
            <button key={t} type="button" role="radio" aria-checked={on} className={`hp-tpl${on ? ' is-on' : ''}`} onClick={() => onPick(t)}>
              <span className="hp-tpl-art">
                <WebStampCard program={def.defaults} stamps={Math.floor(def.defaults.stampsRequired / 2)} />
              </span>
              <span className="hp-tpl-meta">
                <strong>{def.label}</strong>
                <span>{def.blurb}</span>
                <span className="hp-tpl-reward">
                  Reward: {def.defaults.rewardText} after {def.defaults.stampsRequired} paid visits
                </span>
              </span>
            </button>
          );
        })}
      </div>
    </section>
  );
}

function BrandStep({ draft, set, update, err }: { draft: Draft; set: <K extends keyof ProgramInput>(k: K, v: ProgramInput[K]) => void; update: (fn: (d: Draft) => Draft) => void; err: (f: keyof ProgramInput) => string | undefined }) {
  const [logoError, setLogoError] = useState<string | null>(null);
  const [dragging, setDragging] = useState(false);
  const onLogo = (e: ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0];
    e.target.value = '';
    if (f) takeLogo(f);
  };
  const takeLogo = (f: File) => {
    if (!/^image\/(png|jpeg|webp)$/.test(f.type)) return setLogoError('Use a PNG, JPEG or WebP image.');
    if (f.size > 256 * 1024) return setLogoError('Logo must be 256 KB or smaller.');
    const r = new FileReader();
    r.onload = () => {
      const url = String(r.result);
      if (url.length > MAX_LOGO_DATAURL) return setLogoError('Logo is too large.');
      const img = new Image();
      img.onload = () => {
        if (img.width < 64 || img.height < 64 || img.width > 2048 || img.height > 2048) return setLogoError('Logo must be 64–2048 pixels on each side.');
        setLogoError(null);
        update((d) => ({ ...d, logoDataUrl: url }));
      };
      img.onerror = () => setLogoError('That file is not a readable image.');
      img.src = url;
    };
    r.readAsDataURL(f);
  };
  return (
    <section aria-labelledby="brand-title" className="hp-step">
      <Heading level={2} id="brand-title">
        Make it look like your shop
      </Heading>
      <TextInput label="Shop name" value={draft.program.shopName} onChange={(v) => set('shopName', v)} status={err('shopName') ? { type: 'error', message: err('shopName') } : undefined} autoComplete="organization" />
      <div className="hp-field">
        <span className="hp-label" id="logo-label">
          Logo <span className="hp-optional">optional</span>
        </span>
        <div
          className="hp-drop"
          data-dragging={dragging || undefined}
          onDragOver={(e) => {
            e.preventDefault();
            setDragging(true);
          }}
          onDragLeave={() => setDragging(false)}
          onDrop={(e) => {
            e.preventDefault();
            setDragging(false);
            const f = e.dataTransfer.files?.[0];
            if (f) takeLogo(f);
          }}
        >
          {draft.logoDataUrl ? <img src={draft.logoDataUrl} alt="Your logo" className="hp-logo-thumb" /> : <span className="hp-logo-thumb hp-logo-thumb--empty" aria-hidden="true" />}
          <div className="hp-drop-copy">
            <label className="hp-upload-btn">
              <input id="logo" type="file" accept="image/png,image/jpeg,image/webp" onChange={onLogo} className="hp-sr" aria-labelledby="logo-label logo-btn" aria-describedby="logo-help" />
              <span id="logo-btn">{draft.logoDataUrl ? 'Replace logo' : 'Upload logo'}</span>
            </label>
            <span className="hp-drop-hint" aria-hidden="true">
              or drop an image here
            </span>
          </div>
          {draft.logoDataUrl && <Button label="Remove logo" variant="ghost" size="sm" onClick={() => update((d) => ({ ...d, logoDataUrl: null }))} />}
        </div>
        <Text size="sm" color="secondary" id="logo-help">
          Square PNG, JPEG or WebP, up to 256 KB. Without a logo we use your stamp icon.
        </Text>
        {logoError && (
          <Text size="sm" color="accent" role="alert">
            {logoError}
          </Text>
        )}
      </div>
      <div className="hp-field">
        <label className="hp-label" htmlFor="accent">
          Card colour
        </label>
        <div className="hp-colour-row">
          <input id="accent" type="color" value={draft.program.accent} onChange={(e) => set('accent', e.target.value.toUpperCase())} aria-describedby="accent-hex" />
          <TextInput label="Hex code" isLabelHidden value={draft.program.accent} onChange={(v) => set('accent', v.startsWith('#') ? v.toUpperCase() : `#${v.toUpperCase()}`)} width={130} status={err('accent') ? { type: 'error', message: err('accent') } : undefined} />
          <span id="accent-hex" className="hp-sr">
            Colour as a hex code, for example #A9412C
          </span>
          {['#A9412C', '#2F6B4F', '#8E3B5E', '#24476B', '#1E1A16', '#B88A2C'].map((c) => (
            <button key={c} type="button" className={`hp-swatch${draft.program.accent === c ? ' is-on' : ''}`} style={{ background: c }} aria-label={`Use ${c}`} aria-pressed={draft.program.accent === c} onClick={() => set('accent', c)} />
          ))}
        </div>
      </div>
      {inkFor(draft.program.accent).ratio < 4.5 && (
        <Banner status="warning" title="Text on this colour will be hard to read" description="Google Wallet puts white or dark text on your colour. Pick a deeper or lighter shade so your shop name stays readable." />
      )}
      <fieldset className="hp-field hp-icons">
        <legend className="hp-label">Stamp icon</legend>
        {STAMP_ICONS.map((i) => (
          <label key={i} className={`hp-iconpick${draft.program.stampIcon === i ? ' is-on' : ''}`}>
            <input type="radio" name="stampIcon" value={i} checked={draft.program.stampIcon === i} onChange={() => set('stampIcon', i)} />
            <span style={{ color: draft.program.accent }}>
              <StampGlyph icon={i} monogram={draft.program.shopName} size={26} />
            </span>
            <span className="hp-iconpick-label">{ICON_LABEL[i]}</span>
          </label>
        ))}
      </fieldset>
    </section>
  );
}

function RewardStep({ draft, set, err }: { draft: Draft; set: <K extends keyof ProgramInput>(k: K, v: ProgramInput[K]) => void; err: (f: keyof ProgramInput) => string | undefined }) {
  const n = draft.program.stampsRequired;
  return (
    <section aria-labelledby="reward-title" className="hp-step">
      <Heading level={2} id="reward-title">
        What do they earn, and when?
      </Heading>
      <div className="hp-field">
        <label className="hp-label" htmlFor="visits">
          Paid visits to earn the reward
        </label>
        <div className="hp-visits">
          <Button label="One fewer" isIconOnly icon={<span aria-hidden="true">−</span>} isDisabled={n <= MIN_STAMPS} onClick={() => set('stampsRequired', n - 1)} />
          <input id="visits" type="number" inputMode="numeric" min={MIN_STAMPS} max={MAX_STAMPS} value={n} onChange={(e) => set('stampsRequired', Math.round(Number(e.target.value) || MIN_STAMPS))} className="hp-visits-input" />
          <Button label="One more" isIconOnly icon={<span aria-hidden="true">+</span>} isDisabled={n >= MAX_STAMPS} onClick={() => set('stampsRequired', n + 1)} />
          <Text size="sm" color="secondary">
            One stamp per paid visit, confirmed by staff. {MIN_STAMPS}–{MAX_STAMPS}.
          </Text>
        </div>
        {err('stampsRequired') && (
          <Text size="sm" color="accent" role="alert">
            {err('stampsRequired')}
          </Text>
        )}
      </div>
      <TextInput label="Reward" description="Say exactly what they get." value={draft.program.rewardText} onChange={(v) => set('rewardText', v)} status={err('rewardText') ? { type: 'error', message: err('rewardText') } : undefined} />
      <TextArea label="Reward terms" description="Shown on the join page and the pass." value={draft.program.rewardTerms} onChange={(v) => set('rewardTerms', v)} status={err('rewardTerms') ? { type: 'error', message: err('rewardTerms') } : undefined} />
      <TextInput
        label="Booking link"
        isOptional
        type="url"
        description="Optional. Opens from the customer's card. We count taps, not bookings."
        placeholder="https://"
        value={draft.program.bookingUrl ?? ''}
        onChange={(v) => set('bookingUrl', v || null)}
        status={err('bookingUrl') ? { type: 'error', message: err('bookingUrl') } : undefined}
      />
      <Banner status="info" title="Changing the rule later is safe" description="Customers keep every stamp they've earned. A new number only changes when the next reward is ready." />
    </section>
  );
}
