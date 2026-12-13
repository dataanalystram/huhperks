"""Browser fixtures for remaining merchant tabs. No external traffic or customer data."""
import os
from pathlib import Path
src=Path(__file__).with_name("check_merchant_operations.py")
ns={"__file__":str(src.resolve())}
exec(compile(src.read_text().split("with sync_playwright() as pw:",1)[0],str(src),"exec"),ns)
origin,serve,expect=ns["ORIGIN"],ns["serve"],ns["expect"]
with ns["sync_playwright"]() as pw:
    browser=pw.chromium.launch(executable_path=os.environ.get("CHROMIUM_PATH"),args=["--no-sandbox","--disable-dev-shm-usage","--disable-gpu"])
    for width in (390,1440):
        ctx=browser.new_context(viewport={"width":width,"height":920},is_mobile=width==390,has_touch=width==390,reduced_motion="reduce")
        page=ctx.new_page()
        page.route("**/*",lambda r:serve(r) if r.request.url.startswith(origin) else r.abort())
        errors=[]
        page.on("pageerror",lambda e: errors.append(str(e)))
        page.goto(origin+"#dashboard/messages")
        expect(page.get_by_role("heading",name="Say it on their lock screen",exact=True)).to_be_visible()
        page.get_by_role("button",name="Welcome",exact=True).click()
        msg=page.locator("#hp-campaign-form")
        expect(msg.get_by_label("Title")).to_have_value("Glad you joined")
        msg.get_by_role("button",name="Not seen in a month").click()
        expect(msg.locator("#hp-campaign-aud")).to_contain_text("1 opted-in")
        msg.get_by_role("textbox",name="Message",exact=True).fill("New Friday treats")
        expect(page.locator("#hp-campaign-text")).to_have_text("New Friday treats")
        msg.get_by_role("button",name="Save draft").click()
        expect(msg.get_by_role("status")).to_contain_text("Draft saved")
        page.reload()
        expect(msg.get_by_role("textbox",name="Message",exact=True)).to_have_value("New Friday treats")
        msg.get_by_role("button",name="Queue test only").click()
        expect(page.locator(".hp-campaign-history")).to_contain_text("SIMULATION ONLY")
        expect(page.locator(".hp-campaign-history")).to_contain_text("No native Wallet message or push is sent")
        assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
        page.goto(origin+"#dashboard/shop")
        for slug in ("details","reviews","posters","tablet","referrals","team","locations","account","guides","videos"):
            page.locator(f'[data-shop-tile="{slug}"]').click()
            if slug=="posters":
                expect(page.locator('.hp-poster-studio')).to_be_visible()
                assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
                page.locator('.hp-poster-studio').get_by_role('link',name='‹ Shop').click()
                continue
            panel=page.locator(f'[data-shop-page="{slug}"]')
            expect(panel).to_be_visible()
            if slug=="referrals":
                panel.get_by_role("checkbox",name="Enable practice referrals").press("Space")
                panel.locator("select[name=bonus]").select_option("1")
                panel.get_by_role("button",name="Save referral settings").click()
                panel.get_by_role("button",name="Create practice invite").click()
                panel.get_by_role("button",name="Join as sample friend").click()
                expect(panel.locator("#hp-ref-feedback")).to_contain_text("No bonus")
                panel.get_by_role("button",name="Confirm sample paid purchase").click()
                expect(panel.locator("#hp-ref-feedback")).to_contain_text("one practice stamp each")
                panel.get_by_role("button",name="Test duplicate purchase").click()
                expect(panel.locator("#hp-ref-feedback")).to_contain_text("already")
            assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
            panel.get_by_role("link",name="Back to Your shop").click()
        assert not errors,errors
        print(f"{width}px: Messages audience, draft/reload and queue; all ten non-billing Shop panels, referral first visit and duplicate protection PASS",flush=True)
        ctx.close()
