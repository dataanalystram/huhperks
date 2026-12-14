"""Today snapshot: browser verifies numbers, guidance, and responsive fit."""
import os
from pathlib import Path
src = Path(__file__).with_name("check_preview.py")
ns = {"__file__": str(src.resolve())}
exec(compile(src.read_text().split("with sync_playwright() as pw:",1)[0], str(src), "exec"), ns)
with ns["sync_playwright"]() as pw:
    browser = pw.chromium.launch(executable_path=os.environ.get("CHROMIUM_PATH"), args=["--no-sandbox","--disable-gpu"])
    for w,h in [(320,700),(390,844),(1191,854),(1440,900)]:
        page = browser.new_page(viewport={"width":w,"height":h}, reduced_motion="reduce")
        page.route(ns["ORIGIN"]+"**", ns["serve"])
        errors=[]
        page.on("pageerror", lambda e:errors.append(str(e)))
        ns["go"](page,"today")
        snap=page.locator(".desk-today-snapshot")
        expect=ns["expect"]
        expect(snap.get_by_role("heading")).to_have_text("Save your first card")
        expect(snap.get_by_role("link",name="Open the join preview")).to_have_attribute("href","#join-preview")
        assert snap.locator("dd").all_text_contents() == ["0","0","0"]
        page.evaluate("""() => {
           const now=new Date().toISOString();
           localStorage.setItem('huhperks-merchant-v1', JSON.stringify({
             id:'ram', members:{ram:{balance:2,visits:2},maya:{balance:1,visits:1}},sequence:1,
             events:[{id:'maya',type:'redeem',time:now},{id:'ram',type:'stamp',time:now},{id:'ram',type:'stamp',time:now},{id:'ram',type:'stamp',time:now,void:true}], config:{}
           }));
        }""")
        page.reload()
        expect(snap.get_by_role("heading")).to_have_text("Check what changed")
        assert snap.locator("dd").all_text_contents() == ["2","1","1"]
        assert page.evaluate("document.documentElement.scrollWidth <= innerWidth+1"),w
        assert snap.evaluate("el=>el.scrollWidth <= el.clientWidth+1"),w
        snap.get_by_role("link",name="See the numbers").click()
        expect(page.locator('[data-desk-page="numbers"]')).to_be_visible()
        assert not errors, errors
        page.close()
        print(f"PASS Today snapshot {w}×{h}")
