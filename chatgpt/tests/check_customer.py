"""Browser acceptance for the fictional customer detail and its practice counter."""
import mimetypes, os
from pathlib import Path
from urllib.parse import urlparse
from playwright.sync_api import sync_playwright,expect
ROOT=Path(__file__).resolve().parents[1]/"dist"
ORIGIN="http://localhost:8765/"
def serve(route):
    path=ROOT/(urlparse(route.request.url).path.lstrip("/") or "index.html")
    if not path.is_relative_to(ROOT) or not path.is_file():
        return route.fulfill(status=404,body="Not found")
    route.fulfill(body=path.read_bytes(),content_type=mimetypes.guess_type(path)[0] or "application/octet-stream")

with sync_playwright() as pw:
    browser=pw.chromium.launch(executable_path=os.environ.get("CHROMIUM_PATH"),args=["--no-sandbox","--disable-gpu"])
    for width in (320,390,430,768,1191,1440):
        phone=width<760
        ctx=browser.new_context(viewport={"width":width,"height":920},is_mobile=phone,has_touch=phone,reduced_motion="reduce")
        if not phone: ctx.grant_permissions(["clipboard-read","clipboard-write"])
        page=ctx.new_page()
        page.route(ORIGIN+"**",serve)
        errors=[]
        page.on("pageerror",lambda e: errors.append(str(e)))
        page.goto(ORIGIN+"#dashboard/customers")
        page.get_by_role("button",name="Open Maya’s example").click()
        expect(page.get_by_role("heading",name="Maya C.")).to_be_visible()
        for text in ("Google Wallet preview","18 May","€9.00","2 of 6 stamps"):
            expect(page.get_by_text(text,exact=True).first).to_be_visible()
        if not phone:
            page.get_by_role("button",name="Copy",exact=True).click()
            expect(page.get_by_role("button",name="Copied",exact=True)).to_be_visible()
            assert page.evaluate("navigator.clipboard.readText()")=="HP-0248"
        assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
        assert page.locator(".hp-ops-profile").bounding_box()["width"] >= width * 0.90
        tiles=[tile.bounding_box() for tile in page.locator("[data-profile-kpi]").all()]
        assert len(tiles)==3 and len({round(tile["y"]) for tile in tiles})==1
        pass_box=page.locator(".profile-pass").bounding_box()
        details_box=page.locator(".profile-details").bounding_box()
        assert pass_box["width"] >= (width * .80 if phone else width * .32)
        assert (details_box["y"] > pass_box["y"] if phone else details_box["x"] > pass_box["x"])
        assert page.locator(".profile-history .desk-filter").evaluate("(el) => el.scrollWidth <= el.clientWidth")
        page.locator("[data-profile-kpi][data-profile-filter=visits]").click()
        expect(page.locator("#profile-activity li")).to_have_count(2)
        expect(page.get_by_role("group",name="Filter customer activity").get_by_role("button",name="Visits")).to_have_attribute("aria-pressed","true")
        page.locator("[data-profile-kpi][data-profile-filter=rewards]").click()
        expect(page.locator("#profile-activity")).to_contain_text("No reward activity")
        page.locator("[data-profile-kpi][data-profile-filter=purchases]").click()
        expect(page.locator("#profile-activity").get_by_text("€4.50",exact=False)).to_have_count(2)
        page.get_by_role("button",name="View card",exact=True).click()
        expect(page.get_by_role("dialog")).to_contain_text("No live Wallet pass")
        page.keyboard.press("Escape")
        expect(page.get_by_role("dialog")).not_to_be_visible()
        page.get_by_role("button",name="Review 3 stamps").click()
        expect(page.get_by_role("dialog")).to_contain_text("2 of 6 → 5 of 6")
        page.get_by_role("button",name="Cancel",exact=True).click()
        expect(page.get_by_text("2 of 6 stamps",exact=True).first).to_be_visible()
        page.get_by_role("button",name="Review 2 stamps").click()
        page.get_by_label("Purchase amount",exact=False).fill("6.25")
        page.get_by_role("button",name="Confirm paid visit").click()
        expect(page.get_by_text("4 of 6 stamps",exact=True).first).to_be_visible()
        expect(page.locator(".profile-kpis")).to_contain_text("€15.25")
        expect(page.get_by_role("button",name="Review 3 stamps")).to_be_disabled()
        page.reload()
        expect(page.get_by_text("4 of 6 stamps",exact=True).first).to_be_visible()
        expect(page.locator(".profile-kpis")).to_contain_text("€15.25")
        # Undo from the original counter must reverse the entire bonus and purchase.
        page.get_by_role("link",name="Open counter",exact=True).click()
        page.get_by_role("button",name="Undo last stamp").click()
        expect(page.get_by_role("heading",name="2 / 6 stamps",exact=True)).to_be_visible()
        page.goto(ORIGIN+"#dashboard/customer/maya")
        expect(page.locator(".profile-kpis")).to_contain_text("€9.00")
        expect(page.locator("#profile-activity")).to_contain_text("Stamp correction")
        if os.environ.get("HP_QA_DIR") and width in (390,1191,1440):
            page.screenshot(path=f"{os.environ['HP_QA_DIR']}/customer-{width}.png",full_page=True)
        for n in (3,1):
            page.get_by_role("button",name="Review "+str(n)+(" stamp" if n==1 else " stamps")).click()
            page.get_by_role("button",name="Confirm paid visit").click()
        expect(page.get_by_text("6 of 6 stamps",exact=True).first).to_be_visible()
        page.get_by_role("button",name="Redeem reward").click()
        page.get_by_role("button",name="Confirm redemption").click()
        expect(page.get_by_role("button",name="Redeem reward")).to_have_count(0)
        page.locator("[data-profile-kpi][data-profile-filter=rewards]").click()
        expect(page.locator("#profile-activity")).to_contain_text("Reward redeemed")
        page.get_by_role("button",name="Delete card",exact=True).click()
        page.get_by_role("button",name="Cancel",exact=True).click()
        expect(page.get_by_role("heading",name="Maya C.")).to_be_visible()
        page.get_by_role("button",name="Delete card",exact=True).click()
        page.get_by_role("button",name="Delete practice card",exact=True).click()
        expect(page.get_by_role("heading",name="Customers",exact=True)).to_be_visible()
        expect(page.get_by_role("link",name="Maya C.",exact=True)).to_have_count(0)
        page.reload()
        expect(page.get_by_role("link",name="Maya C.",exact=True)).to_have_count(0)
        page.goto(ORIGIN+"#dashboard/customer/maya")
        expect(page.get_by_role("heading",name="Card not found")).to_be_visible()
        assert not errors,errors
        print(f"{width}px: profile, filters, stamp review/cancel/confirm, purchase total, reload, counter undo, and verified deletion")
        ctx.close()
