"""Browser fixtures: stamp pickers must not also render their hidden state inputs."""
import os
from pathlib import Path
src=Path(__file__).with_name("check_preview.py")
ns={"__file__":str(src.resolve())}
exec(compile(src.read_text().split("with sync_playwright() as pw:",1)[0],str(src),"exec"),ns)
with ns["sync_playwright"]() as pw:
    browser=pw.chromium.launch(executable_path=os.environ.get("CHROMIUM_PATH"),args=["--no-sandbox","--disable-dev-shm-usage","--disable-gpu"])
    expect=ns["expect"]
    for width in (390,1191):
        ctx=browser.new_context(viewport={"width":width,"height":920},is_mobile=width==390,has_touch=width==390,reduced_motion="reduce")
        page=ctx.new_page()
        page.route("**/*",lambda r:ns["serve"](r) if r.request.url.startswith(ns["ORIGIN"]) else r.abort())
        errors=[];page.on("pageerror",lambda e: errors.append(str(e)))
        for route in ("card/design","program/points"):
            page.goto(ns["ORIGIN"]+"#dashboard/"+route)
            if route=="card/design":
                form=page.locator("#desk-card-form")
                form.locator('[data-open-studio-panel="stamp"]').first.click()
                panel=form.locator('[data-studio-panel="stamp"]')
            else:
                form=page.locator("#programme-form")
                form.locator('#programme-tiles button[data-studio-tile="stamp"]').click()
                panel=form.locator('[data-programme-art-panel="stamp"]')
            expect(panel).to_be_visible()
            internal=panel.locator('select:is([name="designBadge"],[name="mark"])')
            expect(internal).to_have_count(2)
            for x in internal.all():
                expect(x).to_be_hidden()
                expect(x).not_to_have_attribute("data-hp-select-enhanced","")
            expect(panel.get_by_role("button",name="Symbol",exact=True)).to_have_count(1)
            expect(panel.get_by_role("button",name="Name initials",exact=True)).to_have_count(1)
            expect(panel.get_by_role("button",name="Shop logo",exact=True)).to_have_count(1)
            expect(panel.get_by_role("button",name="Next stamp template")).to_be_visible()
            panel.get_by_role("button",name="Pizza",exact=True).click()
            expect(internal.filter(visible=False).last).to_have_value("pizza")
            panel.get_by_role("button",name="Name initials",exact=True).click()
            expect(panel.locator('select[name="designBadge"]')).to_have_value("seal")
            panel.get_by_role("button",name="Symbol",exact=True).click()
            expect(panel.locator('select[name="designBadge"]')).to_have_value("symbol")
            expect(panel.get_by_role("button",name="Pizza",exact=True)).to_have_attribute("aria-pressed","true")
            expect(panel.get_by_role("button",name="Selected stamp style:",exact=False)).to_have_count(0)
            expect(panel.get_by_role("button",name="Selected stamp icon:",exact=False)).to_have_count(0)
            panel.get_by_text("Original artwork style").click()
            expect(panel.locator('select[name="look"]')).to_have_attribute("data-hp-select-enhanced","")
        assert not errors,errors
        print(f"{width}px: Stamps and Points have no duplicate choices; buttons update submitted values, and visible artwork dropdown still works",flush=True)
        ctx.close()
