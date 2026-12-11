import { useState } from 'react';
import { Button } from '@astryxdesign/core/Button';
import { Heading } from '@astryxdesign/core/Heading';
import { Text } from '@astryxdesign/core/Text';
import { TEMPLATES, type TemplateId } from '../../shared/program';
import { Page } from '../components/chrome';
import { GooglePassPreview, WebStampCard } from '../components/cards';
import { StampGlyph } from '../components/brand';
import { navigate, useTitle } from '../lib/router';
import { freshDraft, loadDraft, saveDraft } from '../lib/draft';

const ORDER: TemplateId[] = ['barber', 'cafe', 'beauty'];

// Screenshots of the real product, captured by the Playwright suite (e2e/flow.spec.ts) at 412 px.
const TILL = [
  { src: '/shots/counter-scan.png', alt: 'Counter screen asking staff to scan the customer card, with a camera view and a code field', caption: 'Scan the card. Scanning only finds it.' },
  { src: '/shots/counter-confirm.png', alt: 'Counter screen showing 0 of 5 stamps and a large Confirm paid visit button', caption: 'Confirm the paid visit. One stamp.' },
  { src: '/shots/counter-done.png', alt: 'Counter screen confirming the visit was recorded and the wallet pass is updating', caption: 'Done. The pass updates on its own.' },
];

export function Landing() {
  useTitle('Stamp cards in Google Wallet');
  const existing = loadDraft();
  const [pick, setPick] = useState<TemplateId>(existing?.program.template ?? 'barber');
  const [stamps, setStamps] = useState(4);
  const p = existing && existing.program.template === pick ? existing.program : TEMPLATES[pick].defaults;

  const start = (t: TemplateId = pick) => {
    const d = existing && existing.program.template === t ? existing : freshDraft(t);
    saveDraft(d);
    navigate('/create/brand');
  };

  return (
    <Page className="hp-landing">
      <section className="hp-hero" aria-labelledby="hero-title">
        <div className="hp-hero-copy">
          <Heading level={1} type="display-1" id="hero-title">
            The stamp card your regulars can't lose.
          </Heading>
          <Text as="p" size="lg" color="secondary">
            Regulars keep it in Google Wallet, and staff stamp it at checkout.
          </Text>
          <div className="hp-hero-cta">
            <Button label="Design your loyalty card" variant="primary" size="lg" onClick={() => start()} />
          </div>
        </div>
        <figure className="hp-hero-stage" aria-label="Live card preview: pick a template and slide to add paid visits">
          <div className="hp-stage-cards">
            <div className="hp-stage-web">
              <WebStampCard program={p} stamps={stamps} />
            </div>
            <div className="hp-stage-pass">
              <GooglePassPreview program={p} stamps={stamps} />
            </div>
          </div>
          <fieldset className="hp-chips">
            <legend className="hp-chips-legend">Start from</legend>
            {ORDER.map((t) => (
              <label key={t} className={`hp-chip${pick === t ? ' is-on' : ''}`}>
                <input type="radio" name="preset" value={t} checked={pick === t} onChange={() => setPick(t)} />
                <span className="hp-chip-glyph" style={{ color: TEMPLATES[t].defaults.accent }}>
                  <StampGlyph icon={TEMPLATES[t].defaults.stampIcon} monogram={TEMPLATES[t].defaults.shopName} size={18} />
                </span>
                {TEMPLATES[t].label}
              </label>
            ))}
          </fieldset>
          <label className="hp-stage-slider">
            <span>Try it: {stamps} paid {stamps === 1 ? 'visit' : 'visits'}</span>
            <input type="range" min={0} max={p.stampsRequired} value={Math.min(stamps, p.stampsRequired)} onChange={(e) => setStamps(Number(e.target.value))} />
          </label>
        </figure>
      </section>

      <section className="hp-band" aria-labelledby="till-title">
        <Heading level={2} id="till-title">
          Three taps at the till
        </Heading>
        <Text as="p" color="secondary" size="lg">
          A trained person does it in under five seconds. We time it for you.
        </Text>
        <ol className="hp-shots">
          {TILL.map((s) => (
            <li key={s.src}>
              <figure>
                <img src={s.src} alt={s.alt} width={412} height={760} loading="lazy" decoding="async" />
                <figcaption>{s.caption}</figcaption>
              </figure>
            </li>
          ))}
        </ol>
      </section>

      <section className="hp-band hp-split" aria-labelledby="phone-title">
        <div>
          <Heading level={2} id="phone-title">
            Nothing to install
          </Heading>
          <Text as="p" color="secondary" size="lg">
            Your counter QR opens your page, with your name first. Android phones save the card to Google Wallet; everyone else keeps a web card. No password, email or phone number. Apple Wallet comes later.
          </Text>
        </div>
        <figure className="hp-split-shot">
          <img src="/shots/customer-join.png" alt="Customer join page for Little Milk Bar, a café, with the reward and a Get my card button" width={412} height={760} loading="lazy" decoding="async" />
        </figure>
      </section>

      <section className="hp-band" aria-labelledby="cards-title">
        <Heading level={2} id="cards-title">
          Three cards to start from
        </Heading>
        <ul className="hp-starts">
          {ORDER.map((t) => (
            <li key={t}>
              <WebStampCard program={TEMPLATES[t].defaults} stamps={Math.floor(TEMPLATES[t].defaults.stampsRequired / 2)} />
              <Button label={`Start with ${TEMPLATES[t].label}`} size="lg" onClick={() => start(t)} />
            </li>
          ))}
        </ul>
      </section>

    </Page>
  );
}
