"""Private poster editor: layout, QR targets, print geometry, PNG and anonymous counts."""
import os,mimetypes,tempfile,subprocess,re,base64
from pathlib import Path
from urllib.parse import urlparse
from playwright.sync_api import sync_playwright,expect
ROOT=Path(__file__).resolve().parents[1]/'dist'
SITE='https://huhperks-arcade-demo.somarajulaxmanprasad.chatgpt.site'
def serve(route):
    path=ROOT/(urlparse(route.request.url).path.lstrip('/') or 'index.html')
    if not path.is_relative_to(ROOT) or not path.is_file():return route.fulfill(status=404,body='Not found')
    route.fulfill(body=path.read_bytes(),content_type=mimetypes.guess_type(path)[0] or 'application/octet-stream')
with sync_playwright() as pw:
    browser=pw.chromium.launch(executable_path=os.environ.get('CHROMIUM_PATH'),args=['--no-sandbox','--disable-gpu'])
    with tempfile.TemporaryDirectory() as tmp:
      for width,height in [(320,700),(390,844),(1191,854),(1440,900)]:
        ctx=browser.new_context(viewport={'width':width,'height':height},is_mobile=width<500,has_touch=width<500,accept_downloads=True)
        ctx.route(SITE+'/**',serve)
        p=ctx.new_page();errors=[];p.on('pageerror',lambda e: errors.append(str(e)))
        p.add_init_script('window.print=()=>window.hpPosterPrintRequested=(window.hpPosterPrintRequested||0)+1;')
        p.goto(SITE+'/#dashboard/poster')
        expect(p.get_by_role('heading',name='Posters and stories')).to_be_visible()
        def sheet():return p.locator('.hp-poster-sheet:not(.hp-poster-fold-back)')
        expect(sheet()).to_have_attribute('data-size','a5')
        QR=sheet().get_by_role('img',name=re.compile('QR code'))
        expect(QR).to_be_visible()
        payload=QR.evaluate("""async el=>{
          await el.decode();
          const c=document.createElement('canvas');c.width=c.height=720;
          const g=c.getContext('2d');g.imageSmoothingEnabled=false;g.drawImage(el,0,0,720,720);
          return jsQR(g.getImageData(0,0,720,720).data,720,720)?.data
        }""")
        assert payload==SITE+'/?src=poster#join-preview',payload
        for style,label in [('paper','Paper'),('bold','Bold'),('brand','Your card')]:
            p.get_by_role('button',name=label,exact=True).click()
            expect(sheet()).to_have_attribute('data-style',style)
        p.get_by_label('Headline',exact=True).fill('See you for coffee')
        p.get_by_label('Line under it',exact=True).fill('Scan this private test sign.')
        expect(sheet().get_by_role('heading')).to_have_text('See you for coffee')
        expect(sheet()).to_contain_text('Scan this private test sign.')
        p.get_by_role('button',name='Table tent',exact=True).click()
        expect(p.locator('.hp-poster-fold-back')).to_be_hidden()
        p.reload()
        expect(sheet()).to_have_attribute('data-size','tent')
        expect(p.get_by_label('Headline',exact=True)).to_have_value('See you for coffee')
        p.get_by_role('button',name='Print or save as PDF').click()
        assert p.evaluate('window.hpPosterPrintRequested')==1
        assert p.evaluate('document.documentElement.scrollWidth <= innerWidth')
        if width==1191:
            from pypdf import PdfReader
            for label,mm in [('A4',(210,297)),('A5',(148,210)),('Table tent',(210,297))]:
                p.get_by_role('button',name=label,exact=True).click()
                p.emulate_media(media='print')
                expect(p.get_by_role('heading',name='Posters and stories')).to_be_hidden()
                if label=='Table tent': expect(p.locator('.hp-poster-fold-back')).to_be_visible()
                data=p.pdf(prefer_css_page_size=True,print_background=True)
                from io import BytesIO
                pages=PdfReader(BytesIO(data)).pages
                assert len(pages)==1,(label,len(pages))
                size=[float(pages[0].mediabox.width),float(pages[0].mediabox.height)]
                assert all(abs(m-x*25.4/72)<1.6 for m,x in zip(mm,size)),(label,size)
                assert 'See you for coffee' in pages[0].extract_text()
                if label=='Table tent': assert pages[0].extract_text().count('See you for coffee')==2
                p.emulate_media(media='screen')
            with p.expect_download() as downloaded:p.get_by_role('button',name='Download story image').click()
            file=downloaded.value.path()
            data=Path(file).read_bytes()
            assert data[:8]==b'\x89PNG\r\n\x1a\n'
            assert [int.from_bytes(data[i:i+4],'big') for i in (16,20)]==[1080,1920]
            png=base64.b64encode(data).decode()
            actual=p.evaluate("""async png=>{
                const im=new Image();im.src='data:image/png;base64,'+png;await im.decode();
                const c=document.createElement('canvas');c.width=c.height=472;
                const g=c.getContext('2d');g.drawImage(im,304,1120,472,472,0,0,472,472);
                return jsQR(g.getImageData(0,0,472,472).data,472,472)?.data
            }""",png)
            assert actual==SITE+'/?src=story#join-preview',actual
            ctx.grant_permissions(['clipboard-read','clipboard-write'])
            p.get_by_role('button',name='Copy story link').click()
            expect(p.locator('[data-poster-story-feedback]')).to_have_text('Story link copied.')
            assert p.evaluate('navigator.clipboard.readText()')==actual
            p.goto(payload)
            p.get_by_label('First name',exact=True).fill('Poster test')
            p.get_by_role('checkbox',name=re.compile('This is a practice card')).check()
            p.get_by_role('button',name='Get my card').click()
            expect(p.get_by_role('heading',name=re.compile('You.re in'))).to_be_visible()
            p.goto(actual)
            p.goto(SITE+'/#dashboard/poster')
            rows=p.get_by_role('table').get_by_role('row')
            assert rows.filter(has_text='Counter poster').get_by_role('cell').all_text_contents()==['1','1','100%']
            assert rows.filter(has_text='Instagram story').get_by_role('cell').all_text_contents()==['1','0','0%']
            assert 'Poster test' not in p.evaluate("localStorage.getItem('huhperks-practice-join-sources-v1')")
        assert not errors,errors
        print(f'PASS Posters and Stories at {width}×{height}',flush=True)
        ctx.close()
