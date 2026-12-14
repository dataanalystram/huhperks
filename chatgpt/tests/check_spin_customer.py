"""Private Spin customer handoff fixture; no requests to real services."""
import os
from pathlib import Path
src=Path(__file__).with_name("check_preview.py").resolve()
ns={"__file__":str(src)}
exec(compile(src.read_text().split("with sync_playwright() as pw:",1)[0],str(src),"exec"),ns)
e=ns["expect"]
artifacts=os.environ.get("HUHPERKS_QA_ARTIFACTS")
if artifacts: Path(artifacts).mkdir(parents=True,exist_ok=True)
with ns["sync_playwright"]() as pw:
    browser=pw.chromium.launch(executable_path=os.environ.get("CHROMIUM_PATH"),args=["--no-sandbox","--disable-gpu"])
    for width,motion in ((320,"reduce"),(390,"no-preference"),(1440,"no-preference")):
        page=browser.new_page(viewport={"width":width,"height":920},reduced_motion=motion,is_mobile=width<800,has_touch=width<800)
        page.add_init_script("crypto.getRandomValues = (out) => {out[0]=0;return out;}")
        errors=[]; requests=[]
        page.on("pageerror",lambda exc: errors.append(str(exc)))
        page.on("request",lambda req: requests.append(req.url))
        page.route(ns["ORIGIN"]+"**",ns["serve"])
        page.goto(ns["ORIGIN"]+"#spin-rehearsal")
        e(page.get_by_text("7 / 8 stamps")).to_be_visible()
        e(page.get_by_role("button",name="Spin the wheel")).to_have_count(0)
        page.get_by_role("button",name="Add one practice stamp").click()
        e(page.get_by_text("0 / 8 stamps")).to_be_visible()
        e(page.get_by_text("1 spin ready")).to_be_visible()
        e(page.get_by_text("Show this card at the counter. Staff start the spin.")).to_be_visible()
        e(page.get_by_role("region",name="Spin wheel").get_by_role("button",name="Spin the wheel")).to_have_count(0)
        if artifacts: page.screenshot(path=f"{artifacts}/spin-ready-{width}.png",full_page=True,animations="disabled")
        page.get_by_role("button",name="Not now, show my card").click()
        e(page.get_by_role("region",name="Spin wheel")).to_have_count(0)
        page.get_by_role("button",name="See the unlock again").click()
        e(page.get_by_role("heading",name="One spin is ready")).to_be_visible()
        page.reload()
        e(page.get_by_text("1 spin ready")).to_be_visible()
        page.get_by_role("button",name="Spin the wheel").click()
        e(page.get_by_role("heading",name="Ram won Free coffee")).to_be_visible(timeout=5000)
        e(page.get_by_text("1 spin ready")).to_have_count(0)
        e(page.get_by_role("button",name="Spin the wheel")).to_have_count(0)
        assert page.locator(".hp-spin-disc").evaluate("el=>el.style.transform") == "rotate(270deg)"
        expected=page.evaluate("JSON.parse(localStorage.getItem('huhperks.spin-rehearsal.v1'))")
        assert expected["result"]==0 and expected["ready"] is False
        if artifacts: page.screenshot(path=f"{artifacts}/spin-result-{width}.png",full_page=True,animations="disabled")
        page.get_by_role("button",name="Done").click()
        e(page.get_by_text("Last spin:")).to_contain_text("Free coffee")
        page.reload()
        e(page.get_by_role("heading",name="Ram won Free coffee")).to_be_visible()
        assert page.evaluate("JSON.parse(localStorage.getItem('huhperks.spin-rehearsal.v1'))")==expected
        assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
        page.get_by_role("button",name="Start a fresh rehearsal").click()
        e(page.get_by_text("7 / 8 stamps")).to_be_visible()
        page.evaluate("""() => localStorage.setItem('huhperks-programme-draft-v1:wheel',JSON.stringify({target:'5',prizes:[{name:'Iced tea',frequency:'very'},{name:'Scone',frequency:'rarely'}]}))""")
        page.reload()
        e(page.get_by_text("4 / 5 stamps")).to_be_visible()
        page.get_by_role("button",name="Add one practice stamp").click()
        e(page.get_by_role("img",name="Wheel with 2 weighted prizes")).to_be_visible()
        e(page.locator(".hp-spin-disc")).to_contain_text("Iced tea")
        page.get_by_role("button",name="Spin the wheel").click()
        e(page.get_by_role("heading",name="Ram won Iced tea")).to_be_visible(timeout=5000)
        assert all("/api/" not in url for url in requests),requests
        assert not errors,errors
        print(f"PASS {width}px {motion}: 8th-stamp unlock, separate staff draw, stable result, named/weighted saved draft, no API calls",flush=True)
        page.close()
