// Author: Ram (HuhPerks by Huhbyte), HuhPerks Celebration Studio pack. HP: FLASH_GAP_S, fireworkTimes, defaultParticleCap added.
export type Effect = 'fireworks'|'confetti'|'gold-rain'|'streamers'|'magic-stars'|'balloons'|'petals'|'shooting-stars'|'hearts'|'bubbles'|'coins'|'butterflies'|'aurora'|'light-burst'|'snow'|'shamrocks'|'pumpkins'|'ghosts'|'ripple'|'stamp'|'grand';
export interface CelebrationOptions {brand?:string;accent?:string;colors?:string[];duration?:number;intensity?:'low'|'medium'|'high';maxParticles?:number;zIndex?:number;haptic?:boolean}
export const EFFECTS: readonly Effect[];
export function palette(brand?:string,accent?:string,extra?:string[]):string[];
export function seasonalEffect(date?:Date):Effect|null;
export function milestoneEffect(stage:string):Effect;
export function createCelebration(host:HTMLElement,defaults?:CelebrationOptions):{play(effect?:Effect,options?:CelebrationOptions):Promise<{status:string}>;stop(reason?:string):void;destroy():void};
export const FLASH_GAP_S: number;
export function fireworkTimes(duration?: number): number[];
export function defaultParticleCap(nav?: { hardwareConcurrency?: number; deviceMemory?: number }): number;
export function rocketTarget(i: number): number;
export function rocketClimb(i: number): number;
