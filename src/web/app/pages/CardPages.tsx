/**
 * Card sub-pages: What they earn (/app/programs), When it is full (/app/reward), Join page (/app/join-page), Posters
 * (/app/poster). Each page lives in its own file under ./card/; this module re-exports them so existing imports
 * (AppRoutes.tsx, Card.tsx, tests) keep working.
 */
export { ProgramsPage } from './card/EarnPage';
export { RewardPage, effectName } from './card/RewardPage';
export { JoinPageSettings } from './card/JoinPage';
// Posters and stories moved to ./Poster.tsx (design pass 1, P6).
export { PosterPage } from './Poster';
