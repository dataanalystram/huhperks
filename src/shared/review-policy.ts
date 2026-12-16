/**
 * ROADMAP-2 Phase 1 (16 Dec 2026): when a customer's card may show the shop's Google review link and ask.
 *
 * Google Business Profile rules forbid "selectively soliciting positive reviews" (asking only happy customers) and any
 * incentive for a review. So the decision depends only on the shop's switch, its https review link and the visit
 * count. It never takes a rating, and nothing in the product rewards a review (the review_request automation refuses
 * bonus stamps, see routes/v2.ts and services/auto-run.ts).
 */
export interface ReviewAskSettings { askGoogle: boolean; afterVisits: number; googleLink: string }

export function googleAskDue(rv: ReviewAskSettings, visits: number): boolean {
  return rv.askGoogle && /^https:\/\//.test(rv.googleLink) && visits >= rv.afterVisits;
}
