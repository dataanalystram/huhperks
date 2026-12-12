import assert from 'node:assert/strict';
import { stampStrip, coffeeBadge, artworkPatch } from './render.mjs';

for (let earned = 0; earned <= 9; earned++) {
  const svg = stampStrip(earned);
  assert.match(svg, /width="1032" height="352"/);
  assert.match(svg, /data-linework="rings"/);
  assert.equal((svg.match(/data-slot=/g) || []).length, 9);
  assert.equal((svg.match(/data-state="filled"/g) || []).length, earned);
}
const background = (svg) => svg.slice(svg.indexOf('<rect'), svg.indexOf('<g data-slot'));
assert.equal(background(stampStrip(1)), background(stampStrip(2)));
assert.match(coffeeBadge(), /width="660" height="660"/);
assert.throws(() => stampStrip(10));
assert.throws(() => stampStrip(1.5));
const patch = artworkPatch('https://assets.example.com/themes/v1/huhperks-rings-02.png', 2);
assert.deepEqual(Object.keys(patch), ['heroImage']);
assert.equal(patch.heroImage.contentDescription.defaultValue.value, '2 of 9 coffee stamps');
assert.throws(() => artworkPatch('https://assets.example.com/huhperks-rings-03.png', 2));
assert.throws(() => artworkPatch('http://assets.example.com/huhperks-rings-02.png', 2));
assert.throws(() => artworkPatch('https://assets.example.com/huhperks-rings-02.png?member=abc', 2));
console.log('PASS: shared background, all ten balances, badge, and an artwork-only PATCH payload.');
