import type { ReactNode, Ref } from 'react';
import { useShop } from '../shell';
import { SYMBOLS } from '../pass';
import { BackLink } from '../ui';
import './merchant-banner.css';

/** Shared merchant page heading for Shop details and card sharing. No preview or settings writes. */
export function MerchantBanner({ title, sub, back = ['/app/shop', 'Shop'], hpId = 'shop.detail.header', id, headingRef }: {
  title: string;
  sub: ReactNode;
  back?: readonly [href: string, label: string];
  hpId?: string;
  id?: string;
  headingRef?: Ref<HTMLHeadingElement>;
}) {
  const { program } = useShop();
  const revision = program?.revision;
  return (
    <header className="k-hero hp-shop-heading" data-merchant-banner data-hp-id={hpId}>
      <div className="hp-shop-heading__content">
        <BackLink href={back[0]} label={back[1]} />
        <h1 id={id} ref={headingRef} tabIndex={headingRef ? -1 : undefined}>{title}</h1>
        <p>{sub}</p>
      </div>
      <span className="k-coin hp-shop-medal" aria-hidden="true">
        <span className="hp-shop-medal__face">
          {revision?.logoUrl ? <img alt="" src={revision.logoUrl} />
            : <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.65" strokeLinecap="round" strokeLinejoin="round">{SYMBOLS[revision?.design.symbol ?? 'bag']}</svg>}
        </span>
      </span>
    </header>
  );
}
