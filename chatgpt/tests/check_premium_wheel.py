"""Shared vector wheel and fixed pointer, in the real practice pages."""
import os
from pathlib import Path
src=Path(__file__).with_name("check_preview.py").resolve()
ns={"__file__":str(src)}
exec(compile(src.read_text().split("with sync_playwright() as pw:",1)[0],str(src),"exec"),ns)
e=ns["expect"]
root=os.environ.get("HUHPERKS_QA_ARTIFACTS")
if root: Path(root).mkdir(parents=True,exist_ok=True)
with ns["sync_playwright"]() as pw:
    browser=pw.chromium.launch(executable_path=os.environ.get("CHROMIUM_PATH"),args=["--no-sandbox","--disable-gpu"])
    for width in (390,1440):
        page=browser.new_page(viewport={"width":width,"height":920},device_scale_factor=2,is_mobile=width<700,has_touch=width<700)
        page.route(ns["ORIGIN"]+"**",ns["serve"])
        page.goto(ns["ORIGIN"]+"#dashboard/program/wheel/setup")
        page.get_by_role("button",name="Next",exact=True).click()
        frame=page.locator("[data-setup-preview] .hp-premium-wheel-frame")
        rotor=frame.locator("svg")
        e(rotor).to_have_attribute("viewBox","0 0 320 320")
        e(frame.locator(".hp-premium-pointer")).to_be_visible()
        assert rotor.locator("linearGradient").count()>=8
        assert rotor.locator("title").count()==3
        assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
        if root: page.screenshot(path=f"{root}/wheel-editor-{width}.png",full_page=True)
        for i in range(3):
            page.get_by_role("button",name="Add a prize",exact=False).click()
            page.get_by_role("textbox",name=f"Prize {i+4}").fill(f"Artisan limited special {i+1}")
        e(rotor.locator("title")).to_have_count(6)
        e(rotor.locator("title").last).to_have_text("Artisan limited special 3")
        assert frame.evaluate("el=>el.querySelector('svg').contains(el.querySelector('.hp-premium-pointer'))") is False
        # The current title IDs remain local to the rendered rotor.
        assert rotor.evaluate("el=>Array.from(el.querySelectorAll('defs [id]')).every(node=>document.querySelectorAll('#'+node.id).length===1)")
        assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
        page.close()
        print(f"PASS: {width}px @2x, live three/six sectors, fixed marker, labels and no overflow")
