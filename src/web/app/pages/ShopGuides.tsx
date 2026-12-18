import { A } from '../../lib/router';
import { Hero } from '../ui';
import './shop-guides.css';

const guides = [
  ['card', 'Make a card', 'Pick a card, set its reward and preview what customers see when it fills up.', '/app/card'],
  ['poster', 'Put out your join code', 'Make a join sign for the counter. Use the join-page preview to try it without creating a real card.', '/app/poster'],
  ['visit', 'Rehearse a paid visit', 'Practise recording a visit after payment. Joining isn’t a paid visit, even when a welcome bonus is on.', '/app/stamp/rehearsal'],
  ['redeem', 'Check redemption', 'Try the celebration and preview the reward receipt before using it with customers.', '/app/reward/studio'],
] as const;

export function ShopGuidesPage({ videos = false }: { videos?: boolean }) {
  const title = videos ? 'How-to videos' : 'How-to guides';
  return (
    <section className="hp-shop-guides" aria-label={title}>
      <Hero title={title} sub={videos ? 'Try the checkout and reward walkthroughs.' : 'From setting up a card to handing over a reward.'} back={['/app/shop', 'Shop']} navy />
      {videos ? (
        <div className="hp-shop-guides-panel hp-shop-guides-demos">
          <p>Recorded videos aren’t available. These previews are interactive.</p>
          <article className="hp-shop-guides-demo">
            <h2>Play the reward moment</h2>
            <p>Preview the celebration, the swipe and the receipt in Reward Studio.</p>
            <A className="k-btn k-btn--dark" href="/app/reward/studio">Open Reward Studio</A>
          </article>
          <article className="hp-shop-guides-demo">
            <h2>Walk through checkout</h2>
            <p>Run a sample visit from joining to redeeming a reward. It won’t change any customer card.</p>
            <A className="k-btn k-btn--dark" href="/app/stamp/rehearsal">Open interactive walkthrough</A>
          </article>
        </div>
      ) : (
        <ol className="hp-shop-guides-panel hp-shop-guides-steps" aria-label="Getting started">
          {guides.map(([key, heading, body, href], i) => (
            <li key={key}>
              <span className="hp-shop-guide-number" aria-hidden="true">{String(i + 1).padStart(2, '0')}</span>
              <div><h2>{heading}</h2><p>{body}</p><A className="k-btn k-btn--dark" aria-label={`Open step: ${heading}`} href={href}>Open this step</A></div>
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}

export function PhoneSetup() {
  const local = ['localhost', '127.0.0.1', '[::1]'].includes(window.location.hostname);
  return (
    <article className="k-tile hp-phone-setup" id="phone" aria-labelledby="phone-setup-title">
      <h2 id="phone-setup-title" className="k-tile-label">Use it as an app</h2>
      <p>Open your signed-in HuhPerks workspace on your phone, then add a shortcut to your home screen.</p>
      <div className="hp-phone-setup-devices">
        <section aria-labelledby="phone-setup-iphone"><h3 id="phone-setup-iphone">iPhone</h3><ol>
          <li>Open HuhPerks in Safari.</li><li>Tap Share, then Add to Home Screen.</li><li>Tap Add.</li>
        </ol></section>
        <section aria-labelledby="phone-setup-android"><h3 id="phone-setup-android">Android</h3><ol>
          <li>Open HuhPerks in Chrome.</li><li>Open the browser menu, then choose Add to Home screen or Install if shown.</li><li>Confirm on your phone.</li>
        </ol></section>
      </div>
      {local && <p className="k-help">This localhost preview runs on this computer. Use your hosted workspace address to open HuhPerks on another phone.</p>}
      <p className="k-help">This adds a shortcut for the merchant workspace, not a customer Wallet pass.</p>
    </article>
  );
}
