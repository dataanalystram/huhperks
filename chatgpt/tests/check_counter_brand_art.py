"""Browser fixtures for separately saved counter artwork and loyalty stamp selection."""
import os,re
from pathlib import Path
src=Path(__file__).with_name("check_preview.py")
ns={"__file__":str(src.resolve())}
exec(compile(src.read_text().split("with sync_playwright() as pw:",1)[0],str(src),"exec"),ns)
with ns["sync_playwright"]() as pw:
    browser=pw.chromium.launch(executable_path=os.environ.get("CHROMIUM_PATH"),args=["--no-sandbox","--disable-dev-shm-usage","--disable-gpu"])
    expect=ns["expect"]
    for width in (390,1440):
        ctx=browser.new_context(viewport={"width":width,"height":920},is_mobile=width==390,has_touch=width==390,reduced_motion="reduce")
        page=ctx.new_page()
        page.route("**/*",lambda r:ns["serve"](r) if r.request.url.startswith(ns["ORIGIN"]) else r.abort())
        errors=[];page.on("pageerror",lambda e: errors.append(str(e)))
        page.goto(ns["ORIGIN"]+"#dashboard/card/design")
        form=page.locator("#desk-card-form")
        form.locator('[data-open-studio-panel="identity"]').first.click()
        pick=form.get_by_label("Brand artwork",exact=True)
        expect(pick).to_have_value("business")
        art=form.locator('#studio-brand-artwork svg')
        gallery={}
        opt=pick.locator("option").evaluate_all("(elements)=>elements.map(x=>x.value)")
        for k in opt:
            if k in ("business","upload"): continue
            pick.select_option(k)
            expect(art).to_have_attribute("data-brand-art",k)
            gallery[k]=art.inner_html()
        assert len(gallery)==22 and len(set(gallery.values()))==22
        stamp=form.locator('select[name="mark"]')
        before=stamp.input_value()
        pick.select_option("pet")
        expect(stamp).to_have_value(before)
        form.get_by_role("button",name="Save practice card").click()
        expect(page.locator("#studio-save-status")).to_contain_text("Saved")
        ns["go"](page,"today")
        expect(page.locator(".arcade-ticket .counter-arcade-drawing")).to_have_attribute("data-brand-art","pet")
        page.reload()
        expect(page.locator(".arcade-ticket .counter-arcade-drawing")).to_have_attribute("data-brand-art","pet")
        page.get_by_role("link",name="Printable sign").first.click()
        expect(page.locator(".desk-poster svg.counter-arcade-drawing")).to_have_attribute("data-brand-art","pet")
        assert page.locator(".desk-poster svg.counter-arcade-drawing").bounding_box()["height"]>60
        page.goto(ns["ORIGIN"]+"#dashboard/card/design")
        form.locator('[data-open-studio-panel="identity"]').first.click()
        form.locator("#studio-logo-upload").set_input_files({"name":"brand.png","mimeType":"image/png","buffer":ns["LOGO"]})
        expect(pick).to_have_value("upload")
        expect(art.locator("[data-brand-upload]")).to_have_attribute("href",re.compile(r"^data:image/(png|webp);base64,"))
        form.get_by_role("button",name="Save practice card").click()
        expect(page.locator("#studio-save-status")).to_contain_text("Saved")
        ns["go"](page,"today")
        expect(page.locator(".arcade-ticket svg[data-brand-art=upload] image")).to_be_visible()
        page.reload()
        expect(page.locator(".arcade-ticket svg[data-brand-art=upload] image")).to_be_visible()
        page.get_by_role("link",name="Printable sign").first.click()
        expect(page.locator(".desk-poster svg[data-brand-art=upload] image")).to_be_visible()
        page.goto(ns["ORIGIN"]+"#dashboard/card/design")
        form.locator('[data-open-studio-panel="identity"]').first.click()
        pick.select_option("camera")
        form.get_by_role("button",name="Save practice card").click()
        expect(page.locator("#studio-save-status")).to_contain_text("Saved")
        expect(stamp).to_have_value(before)
        ns["go"](page,"today")
        expect(page.locator(".arcade-ticket .counter-arcade-drawing")).to_have_attribute("data-brand-art","camera")
        page.goto(ns["ORIGIN"]+"#dashboard/card/design")
        form.locator('[data-open-studio-panel="identity"]').first.click()
        pick.select_option("upload")
        expect(art.locator("[data-brand-upload]")).to_have_count(1)
        assert not errors,errors
        print(f"{width}px: 22 different illustrations; stock and uploaded artwork saves, reloads and prints independently of the stamp",flush=True)
        ctx.close()
