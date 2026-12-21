# HuhPerks editor design: Reward first, one system across pages

**Goal:** Make the merchant editors feel like one product. Borrow the reference editor's information hierarchy and compact controls, not its branding or artwork. Start with the two marked areas on /app/reward; do not redesign Today or bring back preview controls on the Join page. This is a plan, not an app change.

## Findings from the local editor

- Celebration presents five equally prominent modes, but “Mode”, “Auto” and “Surprise me” don't explain the choice. Auto and Surprise still display selectable effect tiles; clicking one silently switches the saved mode to My pick. Seasonal uses the chosen effect as a fallback outside special dates.
- The Reward phone footer mixes a locally styled native select with a shared editor button. Replay currently switches to Celebration regardless of the selected screen. Keep the two actions distinct in naming and in layout.
- The merchant app already has a Figtree brand stack. The mismatch is also a type-scale and component issue: Reward uses smaller section titles and help than Join, Programs defines its own weights and sizes, and the Reward select has hardcoded type and colour. The device mockup can retain its platform-like typography; do not force merchant styles inside customer or Wallet previews.

## 1. Establish shared editor controls

- Start from `src/web/app/pages/card/editor-actions.css`. Define semantic tokens for ink, subtle text, surface, border, selected, focus and primary action. Reuse Astryx tokens where appropriate, with HuhPerks accents. Scope to editor chrome first, not the global app shell.
- Set one Figtree type scale: page title 28–36px bold, section title 20px bold, body/field text 16px, labels/actions 14px semibold, help 14px normal. Use 1.45–1.5 body line height and 1.2–1.25 for headings. Use 8/12/16/24px spacing and one input/button radius. Start with these values and compare the screens together before freezing them.
- Use near-black on light surfaces, restrained lavender for selection, and lime for the page's main Save/Publish action. Contextual actions such as playback remain neutral. Selected state needs a visible marker in addition to colour. Keep focus outlines, readable disabled labels, and 44px touch targets.
- Share the visual styles for a field, select, button, disclosure and status. Reuse the existing components where possible; don't add another UI library. Use sentence case and action-based labels; state what a choice changes in one line.

## 2. Pilot: Celebration in When it's full

Files: `src/web/app/pages/card/RewardPage.tsx`, `reward/EffectGallery.tsx`, `reward/reward-page.css`.

- Replace the five wide pills with one field labelled “How it plays”. Keep all five stored values: My pick → “Use one effect”; Auto → “Confetti or seasonal”; Surprise me → “Vary the effect”; Seasonal → “Seasonal effects”; None → “No celebration”. Add one plain sentence under the selected option explaining its result.
- With Use one effect, show four popular effects and one “Browse all effects” disclosure. With Seasonal effects, label the same picker “Effect on ordinary days”. With automatic or varied modes, don't show a selectable gallery that changes the mode without saying so. With No celebration, show a short explanation and no motion controls. Keep the previous effect in the draft when the gallery is hidden. Keep “Motion and vibration” collapsed by default where applicable.
- Maintain saved presets, mode values, fallback, duration, intensity, haptics, and existing render behaviour. Selecting or previewing an effect must not publish the reward. Use the existing data IDs where practical; update tests when the interaction intentionally changes.

## 3. Pilot: phone preview controls

Files: `src/web/app/pages/card/reward/RewardPreview.tsx`, `reward/reward-page.css`, `editor-actions.css`.

- Under the phone, use one quiet panel labelled “Preview” with a small “Sample” status. Keep a native “Preview screen” select with shared form styling, same height/radius/type as the secondary playback action. The select uses the remaining width; stack these controls before long labels clip.
- Label the existing playback action “Play celebration”, since it opens that stage and plays the animation, even if a different screen is selected. If no celebration is configured, omit playback. Keep sample-screen names short but specific; only offer relevant states for a given card and redemption setting.
- Keep Apple/Google choices in Reward only when “Wallet pass” is selected. Neither belongs on the Join editor. Preview interactions must not save, publish, message customers, or affect real rewards.

## 4. Roll out without replacing working layouts

1. **Reward:** test the two pilots together in one local review, then apply the same typography and controls to Words, Redemption and Personalise the reward.
2. **Join:** apply shared typography and action states to `JoinPage.tsx` / `join-editor.css`. Keep the single interactive phone, existing Open beside Copy link, and all five website styles.
3. **What they earn:** apply the same typography and controls to `EarnPage.tsx` / `programs.css`. Keep programme-specific rules, customer summary and saves unchanged; don't show stamp settings as Challenge rules.
4. **Card designer:** migrate repeated editor controls in Card / ProgramSetup and their styles after the first three match. Keep the compact pass sizing, all nine card kinds and their own data. Do not modify Today, printed QR, customer CardFace, native Wallet assets or backend in this pass.

## Acceptance checks before each local handoff

- Add focused cases to `e2e/reward-studio.spec.ts`: assert every Celebration mode is available and round-trips through save/reopen, the seasonal fallback is editable, hidden controls don't reset it, and preview/playback don't write or publish. Verify no prize ticket before the swipe/wheel finishes. Exercise reward-ready and spin flows, including counter-only and customer swipe.
- Verify selected, hover, keyboard focus, disabled and error states. Normal text contrast at least 4.5:1; control boundaries and focus indicators at least 3:1. Test reduced motion, select keyboard operation, touch and longer labels. Check 1108×771 (the marked viewport), 390px, 320px and 200% zoom. No horizontal scroll, clipped dropdown label, or action hidden behind the preview.
- Run relevant Join, phone and Programs regressions as each adopts the shared styles. Compare the same headings, buttons and helper text on Reward, Join and What they earn side by side. Browser comparison and file review are separate from physical Wallet testing.
- Build and verify the actual localhost route after approval of the implementation. Test writes in an isolated database, not the Gym shop. No production publish, GitHub push or deployment.
