"""Today GIF acceptance: local synthetic data only. Install Pillow and Playwright."""
from hashlib import sha256
from pathlib import Path
import json
import os
import re
import subprocess

from PIL import Image, ImageChops

fixture = Path(__file__).with_name('check_preview.py')
ns = {'__file__': str(fixture.resolve())}
exec(compile(fixture.read_text().split('with sync_playwright() as pw:', 1)[0], str(fixture), 'exec'), ns)
dist, origin = ns['DIST'], ns['ORIGIN']
root = dist.parent
svg = json.loads(subprocess.check_output(['node', str(root / 'scripts/export-brand-vectors.mjs')]))
art = dict(svg['art'])
paths = sorted((dist / 'assets/brand-motion').glob('*.gif'))
assert {p.stem for p in paths} == art.keys()
assert len({sha256(p.read_bytes()).digest() for p in paths}) == len(art)
assert sum(p.stat().st_size for p in paths) <= 1_100_000
for path in paths:
    with Image.open(path) as gif:
        assert gif.n_frames >= 8 and gif.format == 'GIF'
        assert 'loop' not in gif.info
        first = gif.convert('RGBA')
        assert first.getpixel((0, 0))[3] == 0
        base = Image.new('RGBA', first.size, (66, 46, 213, 255))
        first = Image.alpha_composite(base, first)
        visible = lambda: Image.alpha_composite(base, gif.convert('RGBA'))
        duration = gif.info['duration']
        for i in range(1, gif.n_frames):
            gif.seek(i)
            duration += gif.info['duration']
            if i == gif.n_frames // 2:
                diff = ImageChops.difference(first, visible()).getbbox(alpha_only=False)
                assert diff is not None
        assert not ImageChops.difference(first, visible()).getbbox(alpha_only=False)
        assert 1_000 <= duration <= 2_500
print(f'{len(paths)} unique GIFs, {sum(p.stat().st_size for p in paths):,} bytes. Verified transparency, motion, and single playback.')

with ns['sync_playwright']() as pw:
    browser = pw.chromium.launch(executable_path=os.environ.get('CHROMIUM_PATH'), args=['--no-sandbox', '--disable-gpu'])
    expect = ns['expect']
    for width, pref in ((320, 'reduce'), (390, 'no-preference'), (1191, 'no-preference'), (1440, 'reduce')):
        ctx = browser.new_context(viewport={'width': width, 'height': 850}, reduced_motion=pref)
        page = ctx.new_page()
        page.route(origin+'**', ns['serve'])
        requests = []
        errors = []
        page.on('request', lambda req: requests.append(req.url) if '/brand-motion/' in req.url else None)
        page.on('pageerror', lambda err: errors.append(str(err)))
        ctx.add_init_script("""if(!localStorage.getItem('huhperks-demo-v1'))
            localStorage.setItem('huhperks-demo-v1', JSON.stringify({
                version:2,tpl:'barber',shop:'Form & Fringe',done:true,mark:'heart',count:6
            }));""")
        motion = page.locator('.hp-brand-art-frame .hp-brand-gif')
        still = page.locator('.arcade-cover svg.counter-arcade-drawing')
        replay = page.get_by_role('button', name='Replay Heart artwork')
        def check(kind):
            ns['go'](page, 'today')
            expect(still).to_have_attribute('data-brand-art', kind)
            if pref == 'no-preference':
                expect(motion).to_be_visible()
                expect(motion).to_have_attribute('src', re.compile(f'/brand-motion/{kind}\\.gif'))
            else:
                expect(still).to_be_visible()
                expect(motion).to_have_count(0)
        check('heart')
        download = page.get_by_role('link', name='Download Heart GIF')
        with page.expect_download() as save:
            download.click()
        assert save.value.suggested_filename == 'heart.gif'
        assert save.value.path().read_bytes() == (dist/'assets/brand-motion/heart.gif').read_bytes()
        if pref == 'no-preference':
            replay.click()
            expect(motion).to_have_attribute('src', re.compile(r'/heart\.gif\?play='))
            page.emulate_media(media='print')
            expect(still).to_be_visible()
            expect(motion).to_be_hidden()
            page.emulate_media(media='screen')
        else:
            expect(replay).to_have_count(0)
            assert all(url.endswith('heart.gif') for url in requests) and len(requests) <= 1
        page.goto(origin+'#dashboard/card/design')
        form=page.locator('#desk-card-form')
        form.locator('[data-open-studio-panel="identity"]').first.click()
        form.get_by_label('Brand artwork', exact=True).select_option('cafe')
        form.get_by_role('button', name='Save practice card').click()
        expect(form.locator('#studio-save-status')).to_contain_text('Saved')
        check('cafe')
        page.reload()
        check('cafe')
        page.get_by_role('link', name='Printable sign').first.click()
        expect(page.locator('.desk-poster svg.counter-arcade-drawing')).to_have_attribute('data-brand-art', 'cafe')
        expect(motion).to_have_count(0)
        assert not errors, errors
        print(f'{width}px / {pref}: selection, save/reload, correct GIF download, replay or reduced motion and static print')
        ctx.close()
    browser.close()
