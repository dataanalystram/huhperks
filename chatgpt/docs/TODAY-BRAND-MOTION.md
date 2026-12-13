# Animated counter artwork

Today follows the saved artwork choice, including **Match card stamp** and separately selected brand artwork. Each of the 22 stock drawings now skates as a scalable vector, not an upscaled GIF. The fast one-shot push, ollie, landing and speed trails start when the tile enters view. **Replay skate** repeats it. The art rests at the original pose afterwards. Reduced-motion mode skips playback; print uses a still. Uploaded logos stay static and are never exported or sent elsewhere.

**Download HD GIF** generates a 1,280 × 1,156 transparent, 31-frame version of that same animation. It uses the current selected drawing and finishes within the browser, without uploading it or adding 22 large binaries to the page. The encoder is loaded only upon export. Its MIT license and version are in `GIFENC-LICENSE.txt` and the vendored filename's import tag. The original smaller stock GIF URLs remain unchanged for backwards compatibility.

```sh
CHROMIUM_PATH=/path/to/chromium python tests/check_brand_motion.py
CHROMIUM_PATH=/path/to/chromium HP_SKATE_ALL=1 python tests/check_brand_motion.py
```

The existing small asset generation can still be reproduced with `python scripts/build-brand-motion.py` (Node.js, Inkscape and Pillow).
