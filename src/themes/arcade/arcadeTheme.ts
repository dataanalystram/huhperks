/**
 * HuhPerks Arcade theme (v2): dark violet-black "deck" for the merchant app, lime + ink accents,
 * Figtree with self-hosted 800/900 + italics for display. Light values are the studio paper used by
 * card editing surfaces. Extends Astryx neutral.
 */
import { defineTheme } from '@astryxdesign/core/theme';
import { neutralTheme } from '@astryxdesign/theme-neutral/built';

export const arcadeTheme = defineTheme({
  name: 'arcade',
  extends: neutralTheme,
  tokens: {
    '--color-accent': ['#191a18', '#d8f746'],
    '--color-on-accent': ['#f7f9f4', '#19152a'],
    '--color-text-accent': ['#432bde', '#d8f746'],
    '--color-background-body': ['#f8f4ed', '#121117'],
    '--color-background-surface': ['#fefbf9', '#1d1b27'],
    '--color-background-card': ['#fffefa', '#25213a'],
    '--color-background-muted': ['#f2eee3', '#191724'],
    '--color-background-popover': ['#fffefa', '#25213a'],
    '--color-text-primary': ['#191a18', '#f6f2fd'],
    '--color-text-secondary': ['#4f574b', '#c9c1d9'],
    '--color-border': ['#e2dcd2', '#464058'],
    '--color-border-emphasized': ['#bbbdb0', '#6a6280'],
    '--radius-element': '10px',
    '--radius-container': '14px',
  },
});
