"""Your card > celebration chooser > persisted checkout effect > one redemption."""
import os
from pathlib import Path
src=Path(__file__).with_name("check_preview.py").resolve()
ns={"__file__":str(src)}
exec(compile(src.read_text().split("with sync_playwright() as pw:",1)[0],str(src),"exec"),ns)
expect=ns["expect"]
key="huhperks-full-card-v1"
with ns["sync_playwright"]() as pw:
    browser=pw.chromium.launch(executable_path=os.environ.get("CHROMIUM_PATH"),args=["--no-sandbox","--disable-gpu"])
    for width,motion in [(320,"reduce"),(390,"no-preference"),(1440,"no-preference")]:
        page=browser.new_page(viewport={"width":width,"height":920},reduced_motion=motion,is_mobile=width<800,has_touch=width<800)
        page.set_default_timeout(5000)
        page.route(ns["ORIGIN"]+"**",ns["serve"])
        errors=[];page.on("pageerror",lambda e: errors.append(str(e)))
        ns["go"](page,"today")
        page.locator('a[href="#dashboard/card"]:visible').first.click()
        expect(page.locator(".card-hub h1")).to_have_text("Your card")
        expect(page.locator(".card-hub-actions a")).to_have_count(5)
        for k,expected in [("design","#desk-card-form"),("earn",'fieldset[data-studio-panel=reward]'),("join",".join-preview-shell"),("print",".desk-qr-real")]:
            page.locator(f'[data-hub-tile={k}]').click()
            expect(page.locator(expected).first).to_be_visible()
            ns["go"](page,"card")
        page.locator('[data-hub-tile=full]').click()
        expect(page.locator(".full-studio h1")).to_have_text("When it is full")
        page.locator('[data-celebration-choice=foil]').click()
        screen=page.locator(".reward-ticket-screen")
        expect(screen).to_have_attribute("data-ticket-stage","reveal")
        expect(screen.locator(".reward-art-after .stamp-panel")).to_have_attribute("aria-label","6 of 6 stamps")
        expect(screen.locator(".reward-art-before")).to_have_count(int(motion!="reduce"))
        slider=screen.get_by_role("slider")
        slider.scroll_into_view_if_needed()
        box=slider.bounding_box();x=box["x"]+23;y=box["y"]+box["height"]/2
        end=box["x"]+box["width"]-18
        # A tap at the end must not shortcut the gesture.
        page.mouse.click(end,y)
        expect(slider).to_have_value("0")
        # A short gesture returns the thumb to zero without redeeming.
        page.mouse.move(x,y);page.mouse.down();page.mouse.move(x+(end-x)*.44,y,steps=6);page.mouse.up()
        expect(slider).to_have_value("0")
        if width<800:
            cdp=page.context.new_cdp_session(page)
            def touch(what,xx=None):
                cdp.send("Input.dispatchTouchEvent",{"type":what,"touchPoints":[] if xx is None else [{"x":xx,"y":y}]})
            touch("touchStart",x);touch("touchMove",end)
            expect(screen).to_have_attribute("data-ticket-stage","reveal")
            touch("touchCancel")
            expect(slider).to_have_value("0")
            touch("touchStart",x)
            for k in range(1,9):touch("touchMove",x+(end-x)*k/8)
            expect(screen).to_have_attribute("data-ticket-stage","reveal")
            touch("touchEnd")
        else:
            page.mouse.move(x,y);page.mouse.down();page.mouse.move(end,y,steps=8)
            expect(screen).to_have_attribute("data-ticket-stage","reveal")
            page.mouse.up()
        expect(screen).to_have_attribute("data-ticket-stage","redeemed")
        expect(screen.locator(".reward-ticket-receipt")).to_contain_text("Free regular coffee")
        expect(screen.get_by_role("slider")).to_have_count(0)
        expect(screen.locator(".reward-ticket-receipt")).to_have_count(1)
        page.get_by_role("button",name="Done",exact=True).click()
        assert page.evaluate("!localStorage.getItem('huhperks-merchant-v1')")
        print(f"{width}px: foil, end tap blocked, partial reset, full {'touch' if width<800 else 'pointer'} swipe and receipt",flush=True)
        for choice in ("confetti","rain","fireworks","sparkle","burst"):
            b=page.locator(f'[data-celebration-choice={choice}]')
            b.click()
            expect(b).to_have_attribute("aria-pressed","true")
            expect(page.locator("#full-effect .full-moment")).to_have_attribute("data-celebration",choice)
            assert page.evaluate("(k)=>localStorage.getItem(k)",key) is None
        page.locator(".full-more summary").click()
        page.locator('[data-celebration-choice=quiet]').click()
        expect(page.locator("#full-effect .full-moment")).to_have_attribute("data-playing","false")
        page.locator('[data-celebration-choice=arcade]').click()
        page.locator("#reward-headline").fill("{name}, nice work!")
        page.locator("#reward-message").fill("Claim ")
        page.locator('[data-reward-token=reward]').click()
        page.locator('#reward-headline').focus()
        expect(page.locator("#reward-message")).to_have_value("Claim {reward}")
        expect(page.locator("#reward-length")).to_have_text("14/200")
        page.locator('[data-reward-bonus="1"]').click()
        page.get_by_role("button",name="Play the moment").click()
        expect(page.locator("#full-effect h2")).to_have_text("Ram, nice work!")
        expect(page.locator("#full-effect")).to_contain_text("Claim Free regular coffee")
        mask=page.locator(".reward-phone-moment .full-moment-effects i").first
        assert mask.is_visible() == (motion!="reduce")
        page.get_by_role("slider",name="Swipe to redeem, or press Enter").press("Enter")
        expect(page.locator("#full-effect h2")).to_have_text("Redeemed")
        expect(page.locator("#full-effect")).to_contain_text("+1 stamp on your next card")
        expect(page.locator("#reward-swipe-input")).to_have_count(0)
        page.get_by_role("button",name="Done",exact=True).click()
        expect(page.locator("#full-effect h2")).to_have_count(0)
        assert page.evaluate("!localStorage.getItem('huhperks-merchant-v1')")
        page.get_by_role("button",name="Save reward moment").click()
        expect(page.locator("#celebration-feedback")).to_contain_text("Reward moment saved")
        page.reload()
        expect(page.locator('[data-celebration-choice=arcade]')).to_have_attribute("aria-pressed","true")
        expect(page.locator("#reward-bonus")).to_have_text("1")
        expect(page.locator("#reward-headline")).to_have_value("{name}, nice work!")
        frame=page.locator(".reward-phone")
        apple_size=frame.evaluate("(e)=>[e.offsetWidth,e.offsetHeight]")
        page.locator('[data-celebration-wallet=android]').click()
        expect(page.locator("#full-wallet-frame .wallet-google")).to_be_visible()
        assert frame.evaluate("(e)=>[e.offsetWidth,e.offsetHeight]")==apple_size
        assert page.locator(".full-wallet-screen").evaluate("(e)=>getComputedStyle(e).overflowY")=="auto"
        assert page.locator(".full-wallet-screen").evaluate("(e)=>e.offsetWidth>=e.closest('.reward-phone').clientWidth-1")
        assert page.locator(".full-wallet-screen").evaluate("(e)=>{const a=e.querySelector('.studio-scan'),b=e.querySelector('.stamp-panel');return a.getBoundingClientRect().top<b.getBoundingClientRect().top}")
        page.locator('[data-celebration-wallet=apple]').click()
        expect(page.locator("#full-wallet-frame .wallet-apple")).to_be_visible()
        assert frame.evaluate("(e)=>[e.offsetWidth,e.offsetHeight]")==apple_size
        assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
        page.get_by_role("link",name="Try in rehearsal").click()
        page.locator('[data-rehearse=join]').click()
        for stamp in range(6):
            page.locator('[data-rehearse=checkout]').click()
            page.locator('[data-rehearse=stamp]').click()
            expect(page.locator('.rehearsal-view .full-moment')).to_have_count(int(stamp==5))
        expect(page.locator('.rehearsal-view .full-moment')).to_have_attribute("data-celebration","arcade")
        expect(page.locator('.rehearsal-view .full-moment')).to_contain_text("Ram, nice work!")
        expect(page.locator('.rehearsal-view .full-moment')).to_have_attribute("data-playing",str(motion!="reduce").lower())
        page.locator('[data-rehearse=redeem]').click()
        expect(page.locator('.rehearsal-view .full-moment')).to_have_count(0)
        expect(page.locator('[data-rehearse=redeem]')).to_have_count(0)
        assert page.evaluate("!localStorage.getItem('huhperks-merchant-v1')")
        ns["go"](page,"counter")
        page.goto(ns['ORIGIN']+'/#dashboard/counter/scan/HP-TEST-RAM')
        expect(page.locator('.counter-controls h3')).to_have_text('0 / 6 stamps')
        for _ in range(6):
            page.locator('[data-desk-action=checkout]').click()
            page.locator('[data-desk-action=stamp]').click()
        page.locator('[data-desk-action=redeem]').click()
        expect(page.locator('[data-desk-action=redeem]')).to_have_count(0)
        page.locator('[data-desk-action=cycle]').click()
        expect(page.locator(".counter-controls h3")).to_have_text("1 / 6 stamps")
        data=page.evaluate("JSON.parse(localStorage.getItem('huhperks-merchant-v1'))")
        assert data["members"][data["id"]]["visits"]==6
        assert sum(x["type"]=="redeem" for x in data["events"])==1
        assert not errors,errors
        print(f"{width}px: five effects plus extras, copy, sample swipe, save/reload, real practice redemption and one bonus stamp",flush=True)
        page.close()
