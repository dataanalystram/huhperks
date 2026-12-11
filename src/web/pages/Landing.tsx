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

export function Landing() {
  useTitle('Stamp cards in Google Wallet');
  const existing = loadDraft();
  const [pick, setPick] = useState<TemplateId>(existing?.program.template ?? 'barber');
  const [stamps, setStamps] = useState(4);
  const p = existing && existing.program.template === pick ? existing.program : TEMPLATES[pick].defaults;

  const start = () => {
    const d = existing && existing.program.template === pick ? existing : freshDraft(pick);
    saveDraft(d);
    navigate('/create/brand');
  };

  return (
    <Page>
      <section className="hp-hero" aria-labelledby="hero-title">
        <div className="hp-hero-copy">
          <p className="hp-eyebrow">For independent shops in Ireland</p>
          <Heading level={1} type="display-1" id="hero-title">
            The stamp card your regulars can't lose.
          </Heading>
          <Text as="p" size="lg" color="secondary">
            Customers scan your counter QR and keep the card in Google Wallet. Your staff confirm a paid visit, the stamp lands on their phone. No app to install, no paper to forget.
          </Text>
          <fieldset className="hp-chips" aria-label="Try a starting point">
            <legend className="hp-sr">Try a starting point</legend>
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
          <div className="hp-hero-cta">
            <Button label="Design your loyalty card" variant="primary" size="lg" onClick={start} />
            <Text size="sm" color="secondary">
              Free while we pilot. No sign-in until you save.
            </Text>
          </div>
        </div>
        <div className="hp-hero-stage" aria-label="Live example">
          <div className="hp-stage-web">
            <WebStampCard program={p} stamps={stamps} />
          </div>
          <div className="hp-stage-pass">
            <GooglePassPreview program={p} stamps={stamps} />
          </div>
          <label className="hp-stage-slider">
            <span>Paid visits so far: {stamps}</span>
            <input type="range" min={0} max={p.stampsRequired} value={Math.min(stamps, p.stampsRequired)} onChange={(e) => setStamps(Number(e.target.value))} />
          </label>
        </div>
      </section>

      <section className="hp-how" aria-labelledby="how-title">
        <Heading level={2} id="how-title">
          How a visit works
        </Heading>
        <ol className="hp-how-list">
          <li>
            <strong>Customer scans your counter QR.</strong> They see your name and reward first, then add the card to Google Wallet. No password, email or phone number.
          </li>
          <li>
            <strong>Staff scan their card at checkout.</strong> Scanning only finds the card. A stamp is added when staff press “Confirm paid visit”.
          </li>
          <li>
            <strong>The pass updates itself.</strong> Same pass, new balance. When the card is full, staff redeem the reward once and it's logged.
          </li>
        </ol>
      </section>

      <section className="hp-honest" aria-labelledby="today-title">
        <Heading level={2} id="today-title">
          What works today
        </Heading>
        <ul>
          <li>Google Wallet on Android, and a web card for everyone else.</li>
          <li>Apple Wallet is designed, not switched on yet. We'll say so on the card, not pretend.</li>
          <li>One reward rule per shop: a set number of paid visits earns one reward. No points, no stored value.</li>
        </ul>
      </section>
    </Page>
  );
}
