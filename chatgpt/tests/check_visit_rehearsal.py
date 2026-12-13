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
        p.goto(ns["ORIGIN"]+"#dashboard/rehearsal")
        stage=p.locator(".hp-visit-rehearsal")
        e(stage.get_by_role("heading",name="Rehearse a visit")).to_be_visible()
        action=lambda k:stage.locator(f'[data-rehearse="{k}"]')
        receipt=stage.locator(".rehearsal-receipt")
        bar=stage.get_by_role("progressbar")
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
        if root:
            p.evaluate("document.activeElement?.blur();window.scrollTo(0,0)")
            p.screenshot(path=str(root/f"visit-complete-{width}.png"),full_page=True)
        action("reset").click()
        e(stage.get_by_role("heading",name="Save a customer card")).to_be_visible()
        e(bar).to_have_attribute("value","0")
        assert p.evaluate("document.documentElement.scrollWidth <= innerWidth")
        assert not requests,requests
        assert p.evaluate("!localStorage.getItem('huhperks-merchant-v1')")
        assert not errors,errors
        print(f"PASS {width}×{height}: join, cancel, repeat block, six checkouts, one reward, reset, no writes",flush=True)
        p.close()
