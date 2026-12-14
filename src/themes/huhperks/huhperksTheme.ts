/**
 * HuhPerks theme: warm paper + ink, one "stamp" accent. Extends Astryx neutral (Figtree, OFL).
 * Merchant brand colours are applied only inside card previews and the merchant's own pages,
 * never to HuhPerks chrome.
 */
import { defineTheme } from '@astryxdesign/core/theme';
import { neutralTheme } from '@astryxdesign/theme-neutral/built';

export const huhperksTheme = defineTheme({
  name: 'huhperks',
  extends: neutralTheme,
  tokens: {
    '--color-accent': ['#1E1A16', '#F3EEE5'],
    '--color-on-accent': ['#FBF8F2', '#1E1A16'],
    '--color-text-accent': ['#B4412A', '#F08A6C'],
    '--color-background-body': ['#F4EFE6', '#151311'],
    '--color-background-surface': ['#FBF8F2', '#1E1B18'],
    '--color-background-card': ['#FFFDF9', '#24201C'],
    '--color-background-muted': ['#ECE5D8', '#2B2621'],
    '--color-text-primary': ['#1E1A16', '#F3EEE5'],
    '--color-text-secondary': ['#5E554B', '#B9AFA2'],
    '--color-border': ['#DDD3C3', '#3A342D'],
    '--color-border-emphasized': ['#B9AC98', '#5A5147'],
    '--radius-element': '10px',
    '--radius-container': '16px',
  },
});
