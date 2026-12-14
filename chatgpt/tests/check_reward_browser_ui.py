"""Private /reward acceptance. All Wallet and rehearsal responses are fixtures."""
import os
from pathlib import Path
from urllib.parse import urlparse
src=Path(__file__).with_name("check_preview.py").resolve()
ns={"__file__":str(src)}
exec(compile(src.read_text().split("with sync_playwright() as pw:",1)[0],str(src),"exec"),ns)
DIST,ORIGIN,expect,serve,sync_playwright=(ns[k] for k in ("DIST","ORIGIN","expect","serve","sync_playwright"))

config = {"shop":"Flat Out Coffee","reward":"Free regular coffee","effect":"finale","headline":"{name}, you made it!","message":"Nine visits. The next coffee is on us.","bonus":1}
artifacts=os.environ.get("HUHPERKS_QA_ARTIFACTS")
if artifacts:
    Path(artifacts).mkdir(parents=True,exist_ok=True)

with sync_playwright() as pw:
    browser=pw.chromium.launch(executable_path=os.environ.get("CHROMIUM_PATH"),args=["--no-sandbox","--disable-gpu"])
    for width,motion in [(320,"reduce"),(390,"no-preference"),(1440,"no-preference")]:
        page=browser.new_page(viewport={"width":width,"height":920},reduced_motion=motion,is_mobile=width<800,has_touch=width<800)
        page.set_default_timeout(6000)
        effects=[]; errors=[]; live_status={"status":"earning","balance":2}
        run={"status":"not_started","config":config.copy()}
        def fake(route):
            request=route.request; path=urlparse(request.url).path
            if path=="/reward":
                return route.fulfill(status=200,content_type="text/html",body=(DIST/"index.html").read_bytes())
            if path=="/api/wallet-test":
                assert request.post_data_json["action"]=="wallet_reward_state"
                return route.fulfill(json=live_status)
            if path=="/api/reward-browser":
                if request.method=="POST":
                    data=request.post_data_json; effects.append(data["action"])
                    if data["action"]=="begin":
                        run.update(status="ready",ticket="practice-ticket")
                    elif data["action"]=="redeem":
                        assert data["ticket"]=="practice-ticket"
                        run.update(status="redeemed",redeemedAt="2026-12-13T08:30:00Z")
                    else:
                        raise AssertionError(data)
                return route.fulfill(json=run)
            return serve(route)
        page.route(ORIGIN+"**",fake)
        page.on("pageerror",lambda e: errors.append(str(e)))
        page.goto(ORIGIN+"reward")
        expect(page.get_by_role("heading",name="Your stamp card")).to_be_visible()
        expect(page.locator(".hp-red-pips [data-stamped]")).to_have_count(2)
        assert not page.locator(".hp-red-celebration").count()
        page.get_by_role("button",name="Try a full-card rehearsal").click()
        expect(page.get_by_role("heading",name="Ram, you made it!")).to_be_visible()
        expect(page.locator(".hp-red-celebration")).to_have_attribute("data-playing",str(motion!="reduce").lower())
        assert not (page.evaluate("document.documentElement.scrollWidth > innerWidth"))
        if artifacts: page.screenshot(path=f"{artifacts}/reward-{width}.png",full_page=True,animations="disabled")
        slider=page.get_by_role("slider",name="Swipe to confirm test redemption")
        slider.scroll_into_view_if_needed(); rect=slider.bounding_box()
        start=rect["x"]+20; end=rect["x"]+rect["width"]-5; y=rect["y"]+25
        page.mouse.click(end,y)
        expect(slider).to_have_value("0")
        assert effects==["begin"]
        if width<800:
            cdp=page.context.new_cdp_session(page)
            def touch(what,x=None):
                cdp.send("Input.dispatchTouchEvent",{"type":what,"touchPoints":[] if x is None else [{"x":x,"y":y}]})
            touch("touchStart",start); touch("touchMove",end); touch("touchCancel")
            expect(slider).to_have_value("0")
            assert effects==["begin"]
            touch("touchStart",start); touch("touchMove",(start+end)/2); touch("touchEnd")
            expect(slider).to_have_value("0")
            touch("touchStart",start); touch("touchMove",end)
            assert effects==["begin"]
            touch("touchEnd")
        else:
            page.mouse.move(start,y);page.mouse.down();page.mouse.move((start+end)/2,y,steps=6);page.mouse.up()
            expect(slider).to_have_value("0")
            slider.press("Enter")
        expect(page.locator(".hp-red-receipt")).to_contain_text("Reward redeemed")
        expect(page.locator(".hp-red-receipt")).to_contain_text("1 bonus stamp")
        assert effects==["begin","redeem"]
        page.reload()
        expect(page.locator(".hp-red-receipt")).to_be_visible()
        expect(page.get_by_role("slider")).to_have_count(0)
        assert effects==["begin","redeem"]
        if artifacts: page.screenshot(path=f"{artifacts}/receipt-{width}.png",full_page=True,animations="disabled")
        live_status.update(status="ready_blocked",balance=9)
        run["config"]["effect"]="foil"
        page.goto(ORIGIN+"reward")
        expect(page.locator(".hp-red-claim")).to_contain_text("counter confirmation is not connected")
        expect(page.locator(".hp-red-art .reward-ticket-card")).to_be_visible()
        expect(page.get_by_role("slider")).to_have_count(0)
        expect(page.get_by_role("button",name="Confirm at the test counter")).to_have_count(0)
        assert not errors,errors
        print(f"PASS /reward at {width}px ({motion}): verified fixture earning, preview, rejected partial/cancelled swipe, one receipt across reload, blocked Wallet and no simulated live write.",flush=True)
        page.close()
