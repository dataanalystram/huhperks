"""Card carousel → Challenge onboarding → both previews → draft save and checkout."""
from pathlib import Path
import os
src=Path(__file__).with_name("check_preview.py")
ns={"__file__":str(src.resolve())}
exec(compile(src.read_text().split("with sync_playwright() as pw:",1)[0],str(src),"exec"),ns)
expect=ns["expect"]
with ns["sync_playwright"]() as pw:
    browser=pw.chromium.launch(executable_path=os.environ.get("CHROMIUM_PATH"),args=["--no-sandbox","--disable-gpu"])
    for width in (320,390,1440):
        page=browser.new_page(viewport={"width":width,"height":920},device_scale_factor=2)
        errors=[];page.on("pageerror",lambda e: errors.append(str(e)))
        page.route(ns["ORIGIN"]+"**",ns["serve"])
        page.goto(ns["ORIGIN"]+"#dashboard/card/kinds")
        scene=page.locator(".studio-kind-scene")
        expect(scene.locator("[data-kind-type]")).to_have_count(9)
        scene.press("ArrowRight")
        expect(page.locator("#studio-kind-name")).to_have_text("Challenge")
        page.get_by_role("button",name="Use this card",exact=True).click()
        setup=page.locator("#programme-setup")
        slider=setup.get_by_role("slider",name="Days in the challenge")
        slider.press("End"); expect(setup.locator("[data-challenge-value]")).to_have_text("42")
        slider.press("Home");expect(page.locator("#programme-balance")).to_have_text("6 / 7")
        for heading,option in (
            ("Reward","A free pastry"),("When a day counts","After 15 minutes"),("Rest days",None),
            ("Closed days","Tue"),("Evening reminder","No reminder"),("Layout",None)
        ):
            setup.get_by_role("button",name="Next: "+heading,exact=True).click()
            expect(setup.locator("[data-setup-panel]:visible")).to_have_count(1)
            if option:setup.get_by_role("button",name=option,exact=True).click()
            if heading=="When a day counts":
                expect(setup.get_by_role("button",name="After 15 minutes",exact=True)).to_have_attribute("aria-pressed","true")
                expect(page.locator("#programme-card-note")).to_contain_text("Counts at 6:20 am")
        expect(setup.get_by_role("heading",name="How are the days drawn?")).to_be_visible()
        expect(setup.locator(".challenge-layout-thumb > svg")).to_have_count(5)
        art=page.locator("[data-setup-preview] .challenge-art")
        for label in ("Calendar","Count","Ring","Stamps","Weeks","Ring"):
            setup.get_by_role("button",name=label,exact=True).click()
            expect(art).to_have_attribute("data-challenge-layout",label.lower())
            expect(art).to_have_attribute("aria-label","Day 6 of 7")
            expect(setup.get_by_role("button",name=label,exact=True)).to_have_attribute("aria-pressed","true")
        page.get_by_role("button",name="Google Wallet",exact=True).click()
        expect(page.locator("[data-setup-preview] [data-device=android]")).to_be_visible()
        page.get_by_role("button",name="Apple Wallet",exact=True).click()
        expect(page.locator("[data-setup-preview] [data-device=apple]")).to_be_visible()
        setup.get_by_role("button",name="Next",exact=True).click()
        setup.get_by_role("button",name="Keep this practice card").click()
        expect(page.locator("#programme-form")).to_be_visible()
        page.reload()
        expect(page.locator("[data-programme-wallet] .challenge-art")).to_have_attribute("data-challenge-layout","ring")
        page.locator('[data-programme-open="6"]').click()
        page.get_by_role("button",name="Calendar",exact=True).click()
        expect(page.locator("[data-programme-wallet] .challenge-art")).to_have_attribute("data-challenge-layout","calendar")
        page.get_by_role("button",name="Discard edits",exact=True).click()
        expect(page.locator("[data-programme-wallet] .challenge-art")).to_have_attribute("data-challenge-layout","ring")
        page.locator("summary").get_by_text("Try sample checkout",exact=True).click()
        act=lambda k:page.locator("[data-programme-action="+k+"]").click()
        act("scan");expect(page.locator("#programme-result")).to_contain_text("15 minutes")
        act("scan");expect(page.locator("#programme-result")).to_contain_text("already")
        act("settle");expect(page.locator("#programme-result")).to_contain_text("Day 1 counted")
        act("time");act("scan");expect(page.locator("#programme-result")).to_contain_text("closed")
        assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
        assert not errors,errors
        print(f"PASS Challenge at {width}px")
