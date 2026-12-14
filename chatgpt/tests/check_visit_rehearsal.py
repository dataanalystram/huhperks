"""Private rehearsal through the merchant UI, with no Wallet activity."""
import os
from pathlib import Path
src=Path(__file__).with_name("check_preview.py").resolve()
ns={"__file__":str(src)}
exec(compile(src.read_text().split("with sync_playwright() as pw:",1)[0],str(src),"exec"),ns)
e=ns["expect"]
root=Path(os.environ["HUHPERKS_QA_ARTIFACTS"]) if "HUHPERKS_QA_ARTIFACTS" in os.environ else None
if root: root.mkdir(parents=True,exist_ok=True)
with ns["sync_playwright"]() as pw:
    browser=pw.chromium.launch(executable_path=os.environ.get("CHROMIUM_PATH"),args=["--no-sandbox","--disable-gpu"])
    for width,height in ((320,700),(390,844),(1191,854),(1440,900)):
        p=browser.new_page(viewport={"width":width,"height":height},is_mobile=width<800,has_touch=width<800,reduced_motion="reduce")
        errors=[]; requests=[]
        p.on("pageerror",lambda exc:errors.append(str(exc)))
        p.on("request",lambda req:requests.append(req.url) if req.method!="GET" or "/api/" in req.url else None)
        p.route(ns["ORIGIN"]+"**",ns["serve"])
        # Load the actual Shared checkout route with a synthetic read-only ledger.
        api=ns["ORIGIN"]+"api/pilot-checkout"
        p.route(api,lambda r:r.fulfill(json={"view":{"phase":"active","balance":2,"goal":6,"revision":1,"checkoutId":None,"events":[]}}))
        p.goto(ns["ORIGIN"]+"#dashboard/pilot")
        e(p.locator("#pilot-status")).to_have_text("Shared balance is up to date.")
        pilot=p.locator("[data-desk-page=pilot]")
        def computed(el,prop):
            return el.evaluate("(el,prop)=>getComputedStyle(el).getPropertyValue(prop)",prop)
        pilot_panel=pilot.locator(".pilot-main")
        pilot_rail=pilot.locator(".pilot-card")
        ref={
            "action_width":pilot_panel.bounding_box()["width"],
            "rail_width":pilot_rail.bounding_box()["width"],
            "gap":computed(pilot.locator(".pilot-grid"),"column-gap"),
            "floor":computed(pilot,"background-color"),
            "panel":computed(pilot_panel,"background-color"),
            "radius":computed(pilot_panel,"border-top-left-radius"),
            "title":computed(pilot.locator(".desk-heading h1"),"font-size"),
        }
        requests.clear()
        pilot.get_by_role("link",name="Back to rehearsal").click()
        stage=p.locator(".hp-visit-rehearsal")
        e(stage.get_by_role("heading",name="Rehearse a visit")).to_be_visible()
        action=lambda k:stage.locator(f'[data-rehearse="{k}"]')
        receipt=stage.locator(".rehearsal-receipt")
        bar=stage.get_by_role("progressbar")
        hero=stage.locator(".desk-heading")
        work=stage.locator(".rehearsal-main")
        rail=stage.locator(".rehearsal-view")
        if width>=721:
            a,b,c,d=hero.bounding_box(),work.bounding_box(),rail.bounding_box(),stage.locator(".rehearsal-results").bounding_box()
            assert b["x"]+b["width"] < c["x"] and abs(b["y"]-c["y"]) <= 2
            assert abs(a["x"]-b["x"]) <= 2 and abs(b["x"]-d["x"]) <= 2
            assert abs(c["width"]-ref["rail_width"])<2,(width,c["width"],ref)
            assert abs(b["width"]-ref["action_width"])<2,(width,b["width"],ref)
            e(stage.locator(".rehearsal-grid")).to_have_css("column-gap",ref["gap"])
        else:
            assert work.bounding_box()["y"] < rail.bounding_box()["y"] < receipt.bounding_box()["y"]
        e(p.locator("[data-desk-page=rehearsal]")).to_have_css("background-color",ref["floor"])
        e(work).to_have_css("background-color",ref["panel"])
        e(rail).to_have_css("border-top-left-radius",ref["radius"])
        e(hero.locator("h1")).to_have_css("font-size",ref["title"])
        e(hero).to_contain_text("Learn the checkout on Ram’s sample card, from the first stamp to handing over a reward.")

        e(bar).to_have_attribute("value","0")
        assert int(bar.get_attribute("max"))==6
        if root: p.screenshot(path=str(root/f"visit-start-{width}.png"),full_page=True)
        action("join").click()
        e(receipt).to_contain_text("Saved · Started at zero")
        action("checkout").click()
        e(bar).to_have_attribute("value","0")
        action("cancel").click()
        e(receipt).to_contain_text("Checked · No stamp added")
        e(bar).to_have_attribute("value","0")
        for i in range(1,7):
            action("checkout").click()
            action("stamp").click()
            e(bar).to_have_attribute("value",str(i))
            if i==1:
                action("replay").click()
                e(receipt).to_contain_text("Repeat blocked")
                e(bar).to_have_attribute("value","1")
        e(stage.get_by_text("Reward ready",exact=True).last).to_be_visible()
        e(stage.locator(".rehearsal-view .full-moment")).to_have_count(1)
        action("redeem").click()
        e(receipt).to_contain_text("Redeemed once")
        e(action("redeem")).to_have_count(0)
        if width==1191:
            p.evaluate("window.scrollTo({top:0,behavior:'instant'})")
            for loc in (rail,receipt):
                box=loc.bounding_box()
                assert box["y"]+box["height"]<=height,(box,height)

        if root:
            p.evaluate("document.activeElement?.blur();window.scrollTo(0,0)")
            p.screenshot(path=str(root/f"visit-complete-{width}.png"),full_page=True)
        action("reset").click()
        e(stage.get_by_role("heading",name="Save a customer card")).to_be_visible()
        e(bar).to_have_attribute("value","0")
        assert p.evaluate("document.documentElement.scrollWidth <= innerWidth")
        stage.get_by_role("link",name="Back to card").click()
        e(p.locator("[data-desk-page=card]")).to_be_visible()
        assert not requests,requests
        assert p.evaluate("!localStorage.getItem('huhperks-merchant-v1')")
        assert not errors,errors
        print(f"PASS {width}×{height}: join, cancel, repeat block, six checkouts, one reward, reset, no writes",flush=True)
        p.close()
