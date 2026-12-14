"""Exercise the private tablet display, real QR decode and second-context verifier."""
import os
from datetime import datetime, timezone
from pathlib import Path
src=Path(__file__).with_name("check_preview.py")
ns={"__file__":str(src.resolve())}
exec(compile(src.read_text().split("with sync_playwright() as pw:",1)[0],str(src),"exec"),ns)
origin=ns["ORIGIN"]
at=lambda sec:datetime.fromtimestamp(1800000000+sec,tz=timezone.utc)
canonical="https://huhperks-arcade-demo.somarajulaxmanprasad.chatgpt.site/"
expect=ns["expect"]
with ns["sync_playwright"]() as pw:
    browser=pw.chromium.launch(executable_path=os.environ.get("CHROMIUM_PATH"),args=["--no-sandbox","--disable-gpu"])
    for w,h in [(320,700),(390,844),(1191,854),(1440,900)]:
        context=browser.new_context(viewport={"width":w,"height":h},reduced_motion="reduce")
        phone=browser.new_context(viewport={"width":390,"height":844},reduced_motion="reduce")
        context.route(origin+"**",ns["serve"]);phone.route(origin+"**",ns["serve"])
        p=context.new_page();reader=phone.new_page();errors=[]
        p.on("pageerror",lambda e:errors.append(str(e)));reader.on("pageerror",lambda e:errors.append(str(e)))
        p.clock.install(time=at(2));reader.clock.install(time=at(2))
        p.goto(origin+"#dashboard/shop/tablet")
        panel=p.locator("[data-hp-tablet-sim]")
        expect(panel.get_by_text("Screen standby")).to_be_visible()
        assert p.evaluate("document.documentElement.scrollWidth <= innerWidth+1"),w
        start=panel.get_by_role("button",name="Start practice display")
        start.focus();p.keyboard.press("Enter")
        expect(panel.get_by_text("New QR in 18s")).to_be_visible()
        qr=panel.locator("[data-hp-tablet-qr]")
        def decode():
            return qr.evaluate("""async img=>{
                await img.decode();const c=document.createElement('canvas');
                c.width=c.height=540;const x=c.getContext('2d');x.imageSmoothingEnabled=false;
                x.drawImage(img,0,0,540,540);return jsQR(x.getImageData(0,0,540,540).data,540,540)?.data;
            }""")
        first=decode()
        assert first.startswith(canonical+"#station/check-in/"),first
        old=first.split("#",1)[1]
        expect(panel.get_by_role("link",name="Test this practice QR in a new tab")).to_have_attribute("href","#"+old)
        reader.goto(origin+"#"+old)
        expect(reader.get_by_role("heading",name="Practice code scanned")).to_be_visible()
        assert reader.evaluate("localStorage.getItem('huhperks-merchant-v1')") is None
        p.clock.run_for(20000);reader.clock.run_for(20000)
        second=decode()
        assert second!=first,(first,second)
        reader.reload()
        expect(reader.get_by_role("heading",name="This code has expired")).to_be_visible()
        reader.goto(origin+"#"+second.split("#",1)[1])
        expect(reader.get_by_role("heading",name="Practice code scanned")).to_be_visible()
        panel.get_by_role("button",name="Stop practice display").click()
        expect(qr).to_be_hidden()
        p.clock.run_for(20200);expect(qr).to_be_hidden()
        p.get_by_role("checkbox",name="Rotate practice code every 20 seconds").uncheck()
        p.get_by_role("textbox",name="Tablet name").fill("Side counter")
        p.get_by_role("button",name="Save tablet settings").click()
        p.reload()
        expect(panel.get_by_text("Side counter")).to_be_visible()
        panel.get_by_role("button",name="Start practice display").click()
        expect(panel.get_by_text("Fixed QR · No countdown")).to_be_visible()
        fixed=decode()
        assert fixed==canonical+"#station/check-in/fixed",fixed
        p.clock.run_for(25000);assert decode()==fixed
        expect(panel.locator("progress")).to_be_hidden()
        p.locator("[data-hp-tablet-toggle]").click()
        p.locator("[data-hp-tablet-toggle]").click()
        assert decode()==fixed
        reader.goto(origin+"#station/check-in/fixed")
        expect(reader.get_by_role("heading",name="Fixed practice code scanned")).to_be_visible()
        reader.goto(origin+"#station/check-in/a-typo")
        expect(reader.get_by_role("heading",name="That code isn’t valid")).to_be_visible()
        assert reader.evaluate("localStorage.getItem('huhperks-merchant-v1')") is None
        assert p.evaluate("document.documentElement.scrollWidth<=innerWidth+1"),w
        assert not errors,errors
        print(f"PASS tablet QR, 20-second rotation, expiry, fixed save/reload and no stamps: {w}×{h}")
        context.close();phone.close()
