"""Simulated camera stream, real QR image decode; no physical camera or live Wallet."""
import mimetypes,os
from pathlib import Path
from urllib.parse import urlparse
from playwright.sync_api import sync_playwright,expect
ROOT=Path(__file__).resolve().parents[1]/"dist"
ORIGIN="http://localhost:8765/"
def serve(route):
    endpoint=urlparse(route.request.url)
    path=ROOT/(endpoint.path.lstrip("/") or "index.html")
    if not route.request.url.startswith(ORIGIN) or not path.is_relative_to(ROOT) or not path.is_file():
        return route.abort()
    return route.fulfill(body=path.read_bytes(),content_type=mimetypes.guess_type(path)[0] or "application/octet-stream")

FIXTURE="""() => {
 window.hpCameraFixture={state:'blank', tracks:[],calls:0};
 Object.defineProperty(navigator.mediaDevices,'getUserMedia',{configurable:true,value:async (options)=>{
  if(options.audio!==false)throw Error('Unexpected microphone use');
  const f=window.hpCameraFixture;f.calls++;
  if(f.state==='denied')throw new DOMException('Denied','NotAllowedError');
  if(f.state==='waiting')await new Promise(r=>f.resolve=r);
  const c=document.createElement('canvas');document.body.append(c);c.style.position='fixed';c.style.left='-1000px';c.width=c.height=480;const g=c.getContext('2d');
  f.paint=(mode)=>{
   const model=qrcode(0,'Q');model.addData(mode==='good'?hpPracticeUrl('counter'):'https://example.invalid/#dashboard/counter/scan/HP-TEST-RAM');model.make();
   const n=model.getModuleCount(),size=Math.floor(440/(n+8)),left=Math.floor((480-n*size)/2);
   g.fillStyle='white';g.fillRect(0,0,480,480);
   if(mode==='blank')return;
   g.fillStyle='black';for(let y=0;y<n;y++)for(let x=0;x<n;x++)if(model.isDark(y,x))g.fillRect(left+x*size,left+y*size,size,size);f.tracks.at(-1)?.requestFrame();
  };
  f.paint(f.state);const stream=c.captureStream(12),track=stream.getVideoTracks()[0];f.tracks.push(track);return stream;
 }});
}"""
with sync_playwright() as pw:
    browser=pw.chromium.launch(executable_path=os.environ.get("CHROMIUM_PATH"),args=["--no-sandbox","--disable-gpu"])
    for width in (390,1440):
        page=browser.new_page(viewport={"width":width,"height":920},is_mobile=width<760,has_touch=width<760)
        page.add_init_script("("+FIXTURE+")()")
        page.route("**/*",serve)
        page.goto(ORIGIN+"#dashboard/counter")
        def scanner():
            page.get_by_role("button",name="Scan a card",exact=False).click()
            return page.get_by_role("dialog")
        dialog=scanner()
        assert page.evaluate("hpCameraFixture.calls")==0
        dialog.get_by_role("button",name="Enable camera").click()
        expect(dialog.get_by_role("button",name="Stop camera")).to_be_enabled()
        page.evaluate("hpCameraFixture.paint('bad')")
        page.wait_for_function("document.querySelector('video').videoWidth > 0")
        expect(dialog.get_by_text("That QR is not a HuhPerks practice card.",exact=False)).to_be_visible()
        page.evaluate("hpCameraFixture.paint('good')")
        expect(dialog).to_be_hidden()
        expect(page.locator(".counter-controls h2")).to_have_text("Ram")
        expect(page.locator(".desk-notice")).to_contain_text("No stamp was added")
        expect(page.locator(".hp-ops-till-stats>div").first.locator("dd")).to_have_text("0")
        assert page.evaluate("hpCameraFixture.tracks.at(-1).readyState")== "ended"
        page.evaluate("hpCameraFixture.state='denied'")
        dialog=scanner()
        dialog.get_by_role("button",name="Enable camera").click()
        expect(dialog.get_by_text("Camera access was blocked.",exact=False)).to_be_visible()
        dialog.get_by_label("Card number").fill("hp-test-ram")
        dialog.get_by_role("button",name="Find card").click()
        expect(dialog).to_be_hidden()
        page.evaluate("hpCameraFixture.state='waiting'")
        dialog=scanner()
        dialog.get_by_role("button",name="Enable camera").click()
        dialog.get_by_role("button",name="Cancel").click()
        page.evaluate("hpCameraFixture.resolve()")
        page.wait_for_function("hpCameraFixture.tracks.length===2 && hpCameraFixture.tracks.at(-1).readyState==='ended'")
        page.evaluate("hpCameraFixture.state='blank'")
        dialog=scanner()
        dialog.get_by_role("button",name="Enable camera").click()
        expect(dialog.get_by_role("button",name="Stop camera")).to_be_enabled()
        page.goto(ORIGIN+"#dashboard/customers")
        page.wait_for_function("hpCameraFixture.tracks.at(-1).readyState==='ended'")
        page.goto(ORIGIN+"#dashboard/counter")
        page.evaluate("Object.defineProperty(navigator,'mediaDevices',{value:undefined})")
        dialog=scanner()
        dialog.get_by_role("button",name="Enable camera").click()
        expect(dialog.get_by_text("Camera access is not available",exact=False)).to_be_visible()
        print(f"{width}px: real frame decode, foreign QR blocked, no stamp, denial/manual, late permission cleanup, route cleanup and unavailable PASS")
