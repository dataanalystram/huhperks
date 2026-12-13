# Animated counter artwork

Today uses the same saved art selection as the printable sign, including **Match card stamp** and separately selected brand artwork. Stock icons show a short, transparent GIF once when the tile enters view. **Replay** plays it again; **GIF** downloads the matching file. The still vector remains underneath and is used instead for printing, reduced motion, or a failed image load. Uploaded shop logos stay still and are not processed into GIFs or sent elsewhere.

The 22 stock GIFs are generated from HuhPerks’ existing vector artwork, not independent copies of the artwork. Update them after changing the stock artwork:

```sh
python scripts/build-brand-motion.py
CHROMIUM_PATH=/path/to/chromium python tests/check_brand_motion.py
```

The renderer uses Node.js, Inkscape and Pillow. It has no network dependencies at runtime and reads no customer data. GIFs play once, at 208 × 188 pixels, to keep the private site bundle small; printing uses the original scalable vector. The build already includes the checked-in GIF files, so Inkscape and Pillow are not needed to deploy them.
