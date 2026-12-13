"""Browser acceptance from carousel through programme settings and sample checkout."""
from pathlib import Path
src=Path(__file__).with_name("check_preview.py")
ns={"__file__":str(src.resolve())}
exec(compile(src.read_text().split("with sync_playwright() as pw:",1)[0],str(src),"exec"),ns)
expect=ns["expect"]
import os
with ns["sync_playwright"]() as pw:
    browser=pw.chromium.launch(executable_path=os.environ.get("CHROMIUM_PATH"),args=["--no-sandbox","--disable-gpu"])
    for width in tuple(int(w) for w in os.environ.get("HUHPERKS_QA_WIDTHS","390,1440").split(",")):
        page=browser.new_page(viewport={"width":width,"height":975},is_mobile=width==390,has_touch=width==390,reduced_motion="reduce")
        errors=[];page.on("pageerror",lambda e: errors.append(str(e)))
        page.set_default_timeout(5000)
        page.route(ns["ORIGIN"]+"**",ns["serve"])
        ns["go"](page,"card")
        page.get_by_role("link",name="Change your card").click()
        page.locator('#studio-overview [data-open-studio-panel=kind]').click()
        for i,k,title,name,new in [
          (4,"prepaid","Prepaid","Minimum top-up (€)","25"),
          (5,"membership","Membership","Price per cycle (€)","35"),
          (6,"pack","Visit pack","Visits in the pack","2"),
          (7,"coupon","Coupon","Discount type","fixed"),
          (2,"points","Points","Points per €1","11"),
          (3,"levels","Levels","Visits to level 2","2"),
          (1,"wheel","Spin to win","Stamps to unlock","4"),
        ]:
            print(f"{width}px: {k}",flush=True)
            page.locator(f'[data-studio-kind-dot="{i}"]').click()
            page.get_by_role("link",name=f"Set up {title} demo").click()
            setup=page.locator("#programme-setup")
            expect(setup.locator("[data-setup-panel]:visible")).to_have_count(1)
            expect(setup.locator("[data-setup-step]")).to_have_text("Step 1 of 3")
            if k=="wheel":
                wheel_choices=setup.get_by_label("Stamps to unlock")
                expect(wheel_choices.locator("option")).to_have_count(9)
                wheel_choices.select_option("12")
                expect(page.locator(".programme-pips span")).to_have_count(12)
                wheel_choices.select_option("4")
            setup.get_by_role("button",name="Next").click()
            expect(setup.locator("[data-setup-step]")).to_have_text("Step 2 of 3")
            if k=="wheel":
                expect(page.get_by_role("heading",name="Prize wheel")).to_be_visible()
                setup.get_by_label("Prize 1").fill("Free mini coffee")
                expect(page.locator("[data-setup-preview]")).to_contain_text("Free mini coffee")
                setup.get_by_label("Prize 1").fill("Free coffee")
            setup.get_by_role("button",name="Back",exact=True).click()
            expect(setup.locator("[data-setup-step]")).to_have_text("Step 1 of 3")
            if k=="wheel":expect(setup.get_by_label("Stamps to unlock")).to_have_value("4")
            setup.get_by_role("button",name="Next").click()
            setup.get_by_role("button",name="Next").click()
            expect(setup.get_by_text("Review your card")).to_be_visible()
            btn=setup.get_by_role("button",name="Keep this practice card")
            if width==390:
                btn.evaluate("(el)=>el.scrollIntoView({block:'center',behavior:'instant'})")
                pos=btn.bounding_box()
                page.touchscreen.tap(pos['x']+pos['width']/2,pos['y']+pos['height']/2)
            else:
                btn.click()
            expect(setup).to_have_count(0)
            wrap=page.locator(f'[data-programme="{k}"]')
            f=wrap.locator("#programme-form")
            expect(wrap).to_be_visible()
            expect(wrap.get_by_text("WHEN TO USE IT")).to_be_visible()
            expect(f.locator("#programme-tiles button")).to_have_count(6)
            expect(wrap.locator('.wallet-apple')).to_be_visible()
            wrap.get_by_role("button",name="Google",exact=True).click()
            expect(wrap.locator('.wallet-google')).to_be_visible()
            wrap.get_by_role("button",name="Apple",exact=True).click()
            expect(wrap.locator('.wallet-apple')).to_be_visible()
            f.get_by_role("button",name="Background").click()
            f.get_by_label("Pattern",exact=True).select_option("grid")
            expect(wrap.locator(".programme-strip")).to_have_attribute("data-pattern","grid")
            f.locator("#programme-back").click()
            result=wrap.locator("#programme-result")
            balance=wrap.locator("#programme-balance")
            def show(x):
                if not f.locator("#programme-tiles").is_visible():
                    f.locator("#programme-back").click()
                f.locator(f'#programme-tiles [data-programme-open="{x}"]').click()
                expect(f.locator(f'[data-programme-panel="{x}"]')).to_be_visible()
                expect(f.locator("[data-programme-panel]:visible")).to_have_count(1)
            def act(code,phrase,ok=True):
                wrap.locator(f'[data-programme-action="{code}"]').click()
                expect(result).to_contain_text(phrase)
                expect(result).to_have_attribute("data-error","false" if ok else "true")
            def amount(value):wrap.locator("#programme-amount").fill(value)
            def jump(value):wrap.locator("#programme-days").fill(value);act("time","Sample day")
            show(0)
            field=f.get_by_label(name,exact=True)
            if k=="coupon":
                field.select_option(new)
                expect(f.get_by_label("Percentage off",exact=True)).to_be_hidden()
                f.get_by_label("Fixed discount (€)",exact=True).fill("12")
            else: field.fill(new)
            if k=="membership":
                show(1);f.get_by_label("Included visits per cycle").fill("2")
                f.get_by_label("Unused visits").select_option("one")
                show(0)
            if k=="points":
                show(1); f.get_by_label("Points needed").fill("10")
                show(0)
            f.get_by_role("button",name="Save demo settings",exact=True).click()
            expect(f.locator("#programme-settings-feedback")).to_have_text("Saved in this browser only.")
            page.reload()
            show(0);expect(field).to_have_value(new)
            f.locator("#programme-back").click()
            expect(wrap.locator(".programme-strip")).to_have_attribute("data-pattern","grid")
            wrap.locator("[data-programme-try]").click()
            expect(wrap.locator("#programme-checkout")).to_have_attribute("open","")
            if k=="prepaid":
                amount("24.99");act("topup","Minimum top-up",False)
                wrap.get_by_role("button",name="Use minimum top-up").click();act("topup","€25.00 paid credit and €2.50 extra")
                expect(balance).to_have_text("€27.50")
                amount("28");act("spend","No credit was deducted",False);expect(balance).to_have_text("€27.50")
                wrap.get_by_role("button",name="Use sample purchase").click();act("spend","New balance €19.50");expect(balance).to_have_text("€19.50")
                show(1);f.get_by_label("Bonus on each top-up (%)").fill("30")
                act("spend","Reset the sample",False);expect(balance).to_have_text("€19.50")
                wrap.get_by_role("button",name="Reset sample").click();expect(balance).to_have_text("€0.00")
            elif k=="membership":
                act("visit","Start a sample membership first",False)
                act("activate","€35.00 per month");act("visit","1 remaining")
                act("renew","1 visit(s) carried")
                for count in (2,1,0):act("visit",f"{count} remaining")
                act("visit","No visits left",False)
            elif k=="pack":
                act("buy","2 visits")
                act("buy","Use the remaining",False)
                act("visit","1 remaining")
                jump("90");act("visit","No visit was deducted",False);expect(balance).to_have_text("Expired")
            elif k=="coupon":
                act("issue","Sample coupon issued")
                amount("9");act("redeem","at least €10",False)
                amount("10");act("redeem","Applied €10.00 discount")
                act("redeem","Already redeemed",False)
                wrap.get_by_role("button",name="Reset sample").click()
                act("issue","Sample coupon issued");jump("14");act("redeem","expired",False)
            elif k=="points":
                act("redeem","Not enough points",False)
                amount("1.99");act("earn","Earned 21 points");expect(balance).to_have_text("21")
                act("redeem","Sample reward redeemed");expect(balance).to_have_text("11")
            elif k=="levels":
                act("visit","Recorded visit 1")
                act("visit","Reached Regular");expect(balance).to_have_text("Regular")
                show(1);f.get_by_label("Visits to level 3").fill("2")
                f.get_by_role("button",name="Save demo settings",exact=True).click()
                expect(f.locator("#programme-settings-feedback")).to_contain_text("must require more visits")
                f.get_by_role("button",name="Discard edits",exact=True).click()
            elif k=="wheel":
                act("reveal","not full",False)
                act("stamp","1 of 4");act("stamp","2 of 4");act("stamp","3 of 4");act("stamp","Ready to reveal")
                act("stamp","already unlocked",False)
                act("reveal","Free coffee");act("reveal","not full",False)
            assert page.evaluate("!localStorage.getItem('huhperks-merchant-v1')")
            assert page.evaluate("!localStorage.getItem('huhperks-demo-v1')")
            assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
            if os.environ.get("HUHPERKS_QA_ARTIFACTS") and k in ("prepaid","membership","wheel"):
                page.evaluate("window.scrollTo(0,0)")
                page.screenshot(path=f"{os.environ['HUHPERKS_QA_ARTIFACTS']}/HuhPerks-{k}-{width}.png",full_page=True)
            page.get_by_role("link",name="All card types",exact=True).click()
            expect(page.locator("#studio-kind-name")).to_have_text("Stamps")
        assert not errors,errors
        print(f"{width}px: all seven carousel links, settings/save/reload, checkout boundaries, card preview and no active card writes",flush=True)
        page.close()
