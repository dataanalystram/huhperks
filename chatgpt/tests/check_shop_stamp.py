"""Isolated browser verification for navigation-only Shop stamp motion."""
import os
from pathlib import Path
src=Path(__file__).with_name("check_merchant_operations.py")
ns={"__file__":str(src.resolve())}
exec(compile(src.read_text().split("with sync_playwright() as pw:",1)[0],str(src),"exec"),ns)
origin,serve,expect=ns["ORIGIN"],ns["serve"],ns["expect"]
with ns["sync_playwright"]() as pw:
    browser=pw.chromium.launch(executable_path=os.environ.get("CHROMIUM_PATH"),args=["--no-sandbox","--disable-dev-shm-usage","--disable-gpu"])
    for width,motion in ((390,"no-preference"),(1440,"no-preference"),(390,"reduce")):
        ctx=browser.new_context(viewport={"width":width,"height":920},is_mobile=width==390,has_touch=width==390,reduced_motion=motion)
        page=ctx.new_page()
        page.route("**/*",lambda r:serve(r) if r.request.url.startswith(origin) else r.abort())
        errors=[]
        page.on("pageerror",lambda e: errors.append(str(e)))
        page.goto(origin+"#dashboard/shop")
        overview=page.locator(".hp-shop-overview")
        expect(overview).to_have_attribute("data-shop-enter","")
        mark=overview.locator('[data-shop-tile="details"] .hp-shop-brand-mark')
        assert mark.evaluate("el=>getComputedStyle(el).animationName") == ("hp-shop-ink-stamp" if motion=="no-preference" else "none")
        details=overview.locator('[data-shop-tile="details"]')
        if width==390:details.tap()
        else:details.click()
        panel=page.locator('[data-shop-page="details"]')
        expect(panel).to_have_attribute("data-shop-enter","")
        hero=panel.locator(".hp-shop-hero")
        expect(hero.get_by_role("heading",name="Shop details")).to_be_visible()
        assert hero.evaluate("el=>getComputedStyle(el).overflow")=="hidden"
        assert hero.locator(".hp-shop-brand-mark").evaluate("el=>getComputedStyle(el).animationName") == ("hp-shop-ink-stamp" if motion=="no-preference" else "none")
        panel.get_by_role("button",name="Save settings",exact=True).click()
        expect(panel).not_to_have_attribute("data-shop-enter","")
        assert hero.locator(".hp-shop-brand-mark").evaluate("el=>getComputedStyle(el).animationName")=="none"
        assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
        panel.get_by_role("link",name="Back to Your shop").click()
        expect(overview).to_have_attribute("data-shop-enter","")
        overview.locator('[data-shop-tile="locations"]').click()
        expect(page.locator('[data-shop-page="locations"]')).to_have_attribute("data-shop-enter","")
        page.goto(origin+"#dashboard/customers")
        expect(page.get_by_role("heading",name="Customers",exact=True)).to_be_visible()
        page.goto(origin+"#dashboard/shop/locations")
        expect(page.locator('[data-shop-page="locations"]')).to_have_attribute("data-shop-enter","")
        assert not errors,errors
        print(f"{width}px {motion}: hero/overview stamp, real route transitions, same-route save without replay, no horizontal overflow",flush=True)
        ctx.close()
