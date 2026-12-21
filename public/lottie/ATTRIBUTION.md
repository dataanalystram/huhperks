# Celebration animations: licences and attribution

The four animations in this folder are free animations from LottieFiles (https://lottiefiles.com/), used under the
**Lottie Simple License (FL 9.13.21)**, https://lottiefiles.com/page/license. That licence allows downloading,
reproducing, modifying, publishing and distributing the files, including for commercial purposes, provided every
distribution carries the same licence. Modified files are derivative works and are distributed under the same licence.
Attribution is not required but is encouraged; we credit every creator here and on the /credits page.

The files here are **modified**: `scripts/lottie-prep.mjs` removed layers we do not use, stripped editor metadata (layer
names) and rounded numbers. Colours are changed at run time to HuhPerks theme tokens (`src/web/lib/lottie-manifest.ts`);
the stored files keep the creators' original colours. All edits were made locally, not with the LottieFiles editor.

| File | Used for | Original | Creator | Changes |
|---|---|---|---|---|
| `stamp-press.json` | Customer card: a stamp was added. Reward moment when the shop picked "Foil stamp". | [violet stamp](https://lottiefiles.com/free-animation/violetstamp-0YqiE6oeX7) | 주현 이 | Removed the speech-bubble layer (and its two precomps) that carried Korean text; metadata stripped. |
| `gift-unlock.json` | Customer card: the reward is ready (every effect except "Quiet gold seal"). | [Gift Box Opening Animation](https://lottiefiles.com/free-animation/gift-box-opening-animation-unvQpnOiEv) | Goodeisgn | Metadata stripped, numbers rounded. |
| `check-success.json` | Owner `/app/reward` preview: the sample reward was redeemed. | [Success Checkmark](https://lottiefiles.com/free-animation/success-checkmark-jN6a1IDXvg) | Pipzen | Metadata stripped, numbers rounded. |
| `confetti-burst.json` | Customer card: added to the reward moment when the shop picked "Arcade Finale". | [Confetti Burst](https://lottiefiles.com/free-animation/confetti-burst-4zag06zOt1) | Ann Sniechowski | Metadata stripped, numbers rounded. |

## Provenance (re-checked 16 Dec 2026)

Each source file was downloaded again by hand, one request per animation page and one per file, exactly the file the
page's own player and Download button use. No bulk collection. Each page showed the animation as a free animation under
the Lottie Simple License, with the creator named above. Re-running `scripts/lottie-prep.mjs` on these sources gives
byte-identical copies of the files in this folder.

| File | Source file (sha256 of the downloaded `.lottie`) | Prep command |
|---|---|---|
| `check-success.json` | `1027118dcc8aa46c42b04c82202c90b7b86a232c1d8bf1d141b60343719c64ad` | `node scripts/lottie-prep.mjs <src>.lottie check-success` |
| `gift-unlock.json` | `d867ceecc3e469a5f222afad6c48d473af8731c908a10cfd00c0450498424bd2` | `node scripts/lottie-prep.mjs <src>.lottie gift-unlock` |
| `stamp-press.json` | `637e4eff540762ec7a71db4a922506fbda9b1af86604a981a0dde408e34e97a8` | `node scripts/lottie-prep.mjs <src>.lottie stamp-press --drop-layer=2 --drop-assets` |
| `confetti-burst.json` | `c77bd4aaa007557384961db4d45267c6fe1520e5de371b04851fca09bbdddc0e` | `node scripts/lottie-prep.mjs <src>.lottie confetti-burst` |

To add or replace an animation: download it by hand from its public page (never with a crawler or a script that walks
the site; the LottieFiles terms forbid automated access), check the page says "Lottie Simple License", add a row to both
tables, and keep this licence text with the files.

## Lottie Simple License (FL 9.13.21)

Copyright © 2021 Design Barn Inc.

Permission is hereby granted, free of charge, to any person obtaining a copy of the public animation files available
for download at the LottieFiles site ("Files") to download, reproduce, modify, publish, distribute, publicly display,
and publicly digitally perform such Files, including for commercial purposes, provided that any display, publication,
performance, or distribution of Files must contain (and be subject to) the same terms and conditions of this license.
Modifications to Files are deemed derivative works and must also be expressly distributed under the same terms and
conditions of this license. You may not purport to impose any additional or different terms or conditions on, or apply
any technical measures that restrict exercise of, the rights granted under this license. This license does not include
the right to collect or compile Files from LottieFiles to replicate or develop a similar or competing service.

Use of Files without attributing the creator(s) of the Files is permitted under this license, though attribution is
strongly encouraged. If attributions are included, such attributions should be visible to the end user.

FILES ARE PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED TO THE
WARRANTIES OF MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. EXCEPT TO THE EXTENT REQUIRED BY
APPLICABLE LAW, IN NO EVENT WILL THE CREATOR(S) OF FILES OR DESIGN BARN, INC. BE LIABLE ON ANY LEGAL THEORY FOR ANY
SPECIAL, INCIDENTAL, CONSEQUENTIAL, PUNITIVE, OR EXEMPLARY DAMAGES ARISING OUT OF THIS LICENSE OR THE USE OF SUCH FILES.

## Player

The animations are drawn by `lottie-web` 5.13.0 (the `lottie_light` SVG build), MIT License, Copyright (c) 2015
Bodymovin. Its licence text ships in `node_modules/lottie-web/LICENSE.md` and is listed in `CREDITS.md`.
