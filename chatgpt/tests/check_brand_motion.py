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

def verify_hd(path):
    with Image.open(path) as gif:
        assert gif.format == 'GIF'
        assert gif.size == (1280,1156)
        assert gif.n_frames == 31 and 'loop' not in gif.info
        first = gif.convert('RGBA')
        assert first.getpixel((0,0))[3] == 0
        assert first.getbbox() is not None
        gif.seek(13)
        middle=gif.convert('RGBA')
        assert middle.getpixel((0,0))[3] == 0
        assert ImageChops.difference(first,middle).getbbox(alpha_only=False)
        gif.seek(30)
        assert not ImageChops.difference(first,gif.convert('RGBA')).getbbox(alpha_only=False)

with ns['sync_playwright']() as pw:
    browser = pw.chromium.launch(executable_path=os.environ.get('CHROMIUM_PATH'), args=['--no-sandbox', '--disable-gpu'])
    expect = ns['expect']
    for width, pref in ((320,'reduce'),(390,'no-preference'),(1191,'no-preference'),(1440,'reduce')):
        ctx = browser.new_context(viewport={'width':width,'height':854}, reduced_motion=pref)
        page = ctx.new_page()
        page.route(origin+'**', ns['serve'])
        requests=[];errors=[]
        page.on('request',lambda r:requests.append(r.url))
        page.on('pageerror',lambda e:errors.append(str(e)))
        ctx.add_init_script("""if(!localStorage.getItem('huhperks-demo-v1'))
            localStorage.setItem('huhperks-demo-v1', JSON.stringify({
                version:2,tpl:'barber',shop:'Form & Fringe',done:true,mark:'heart',count:6
            }));""")
        def go_icon(kind):
            ns['go'](page,'today')
            expect(page.locator('.hp-brand-art-frame svg')).to_have_attribute('data-brand-art',kind)
            expect(page.locator('.hp-brand-art-frame')).to_have_attribute('data-skate-icon',kind)
            assert page.locator('.hp-brand-art-frame img').count()==0
        go_icon('heart')
        frame=page.locator('.hp-brand-art-frame')
        char=frame.locator('.arc-character')
        replay=page.get_by_role('button',name='Replay Heart skate')
        if pref=='no-preference':
            expect(replay).to_be_visible()
            replay.click()
            expect(frame).to_have_attribute('data-skating','true')
            page.wait_for_function("""() => {
              const x=document.querySelector('.hp-brand-art-frame .arc-character').transform.baseVal.getItem(0).matrix.e;
              return Math.abs(x)>14;
            }""")
            page.emulate_media(media='print')
            expect(frame).not_to_have_attribute('data-skating','true')
            expect(replay).to_be_hidden()
            page.emulate_media(media='screen')
        else:
            expect(replay).to_be_hidden()
            expect(frame).not_to_have_attribute('data-skating','true')
        assert not any('/brand-motion/' in url or 'gifenc-vendor.js' in url for url in requests)
        if width==1191:
            motion=page.evaluate("""() => {
                const svg=document.querySelector('[data-skate-icon] svg').cloneNode(true);
                const f=svg.querySelector('.arc-character'), fx=svg.querySelector('.hp-skate-streak');
                const watch=fx.querySelector('[data-skate-lane="7"]');
                const data=[.31,.33,.41,.49].map(t=>{
                    hpSkateDraw(f,fx,t);
                    return [watch.transform.baseVal.getItem(0).matrix.e,
                        +watch.getAttribute('opacity'),f.getAttribute('transform')];
                });
                hpSkateDraw(f,fx,.73);const lands=+fx.querySelector('[data-skate-burst]').getAttribute('opacity');
                hpSkateDraw(f,fx,1);return {data,lands,rest:fx.getAttribute('opacity')};
            }""")
            x=[row[0] for row in motion['data']]
            assert x==sorted(x,reverse=True) and len(set(x))==4
            assert all(row[1]>.6 for row in motion['data'])
            assert motion['data'][0][2]==motion['data'][1][2],motion
            assert motion['lands']>.4 and motion['rest']=='0'
        if width in (320,1191):
            with page.expect_download(timeout=60000) as download:
                page.get_by_role('button',name='Download Heart HD GIF').click()
            assert download.value.suggested_filename=='heart-skate-hd.gif'
            verify_hd(download.value.path())
            if width==1191 and (qa:=os.environ.get('HP_SKATE_ARTIFACT')):
                download.value.save_as(qa)
        page.goto(origin+'#dashboard/card/design')
        form=page.locator('#desk-card-form')
        form.locator('[data-open-studio-panel="identity"]').first.click()
        form.get_by_label('Brand artwork',exact=True).select_option('cafe')
        form.get_by_role('button',name='Save practice card').click()
        expect(form.locator('#studio-save-status')).to_contain_text('Saved')
        go_icon('cafe');page.reload();go_icon('cafe')
        if width==390:
            with page.expect_download(timeout=60000) as download:
                page.get_by_role('button',name='Download Coffee cup HD GIF').click()
            verify_hd(download.value.path())
        page.get_by_role('link',name='Printable sign').first.click()
        expect(page.locator('.desk-poster svg.counter-arcade-drawing')).to_have_attribute('data-brand-art','cafe')
        expect(frame).to_have_count(0)
        assert not errors,errors
        print(f'{width}px / {pref}: vector preview, selected art, HD exports, replay and static print',flush=True)
        ctx.close()
    page=browser.new_page(viewport={'width':1191,'height':854},reduced_motion='reduce')
    page.route(origin+'**',ns['serve'])
    ns['go'](page,'today')
    # Exercise the shared encoder path for every themed icon when running release QA.
    if os.environ.get('HP_SKATE_ALL'):
        import base64, tempfile
        for kind in art:
            binary=page.evaluate("""async kind=>{
                const holder=document.createElement('div');holder.hidden=true;
                holder.innerHTML=shopArcadeArt({logoMark:kind});
                document.body.append(holder);
                try {
                   const svg=holder.firstElementChild;hpSkatePrepare(svg);
                   const blob=await hpSkateMakeGif(svg);
                   return await new Promise(resolve=>{const r=new FileReader();r.onload=()=>resolve(r.result.split(',')[1]);r.readAsDataURL(blob);});
                } finally {holder.remove();}
            }""",kind)
            with tempfile.NamedTemporaryFile(suffix='.gif') as out:
                out.write(base64.b64decode(binary));out.flush();verify_hd(out.name)
            print(f'HD art verified: {kind}',flush=True)
    browser.close()
