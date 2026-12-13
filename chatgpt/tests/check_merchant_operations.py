"""Private Counter/Customers/Numbers interaction test. No network is used."""
import mimetypes, os
from pathlib import Path
from urllib.parse import urlparse
from playwright.sync_api import sync_playwright,expect
ROOT=Path(__file__).resolve().parents[1]/"dist"
ORIGIN="http://localhost:8765/"
QA=Path(os.environ["HP_QA_DIR"]) if os.environ.get("HP_QA_DIR") else None
if QA: QA.mkdir(parents=True,exist_ok=True)
def serve(route):
    path=ROOT/(urlparse(route.request.url).path.lstrip("/") or "index.html")
    if not path.is_relative_to(ROOT) or not path.is_file():
        return route.fulfill(status=404,body="Not found")
    return route.fulfill(body=path.read_bytes(),content_type=mimetypes.guess_type(path)[0] or "application/octet-stream")

with sync_playwright() as pw:
    browser=pw.chromium.launch(executable_path=os.environ.get("CHROMIUM_PATH"),args=["--no-sandbox","--disable-dev-shm-usage","--disable-gpu"])
    for width in (320,390,1440):
        ctx=browser.new_context(viewport={"width":width,"height":920},is_mobile=width<760,has_touch=width<760,reduced_motion="reduce")
        page=ctx.new_page()
        page.route("**/*",lambda r:serve(r) if r.request.url.startswith(ORIGIN) else r.abort())
        errors=[]
        page.on("pageerror",lambda e: errors.append(str(e)))
        page.goto(ORIGIN+"#dashboard/counter/scan/HP-TEST-RAM")
        expect(page.locator(".counter-controls h2")).to_have_text("Ram")
        expect(page.locator(".counter-controls h3")).to_have_text("0 / 6 stamps")
        expect(page.get_by_role("button",name="Scan a card",exact=False)).to_be_visible()
        if QA and width in (390,1440): page.screenshot(path=str(QA/f"counter-{width}.png"),full_page=True)
        page.get_by_role("button",name="Scan a card",exact=False).click()
        dialog=page.get_by_role("dialog")
        dialog.get_by_label("Card number").fill("BAD-NUMBER")
        dialog.get_by_role("button",name="Find card").click()
        expect(dialog.get_by_role("status")).to_contain_text("No practice card")
        dialog.get_by_label("Card number").fill("hp-test-ram")
        dialog.get_by_role("button",name="Find card").click()
        expect(page.locator(".desk-notice")).to_contain_text("No stamp was added")
        expect(page.locator(".counter-controls h3")).to_have_text("0 / 6 stamps")
        page.get_by_role("searchbox",name="Find a customer").fill("HP-TEST-RAM")
        expect(page.locator("#hp-ops-counter-members button")).to_have_count(1)
        page.get_by_role("button",name="Open checkout",exact=True).click()
        expect(page.locator(".counter-controls h3")).to_have_text("0 / 6 stamps")
        page.get_by_role("button",name="Confirm paid visit",exact=True).click()
        expect(page.locator(".counter-controls h3")).to_have_text("1 / 6 stamps")
        expect(page.locator(".hp-ops-till-stats>div").first.locator("dd")).to_have_text("1")
        expect(page.locator('[data-desk-action="stamp"]')).to_be_disabled()
        page.get_by_role("button",name="Undo last stamp",exact=True).click()
        expect(page.locator(".counter-controls h3")).to_have_text("0 / 6 stamps")
        expect(page.locator(".hp-ops-till-stats>div").first.locator("dd")).to_have_text("0")
        assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
        page.goto(ORIGIN+"#dashboard/customers")
        expect(page.get_by_role("heading",name="Customers",exact=True)).to_be_visible()
        page.locator("#desk-search").fill("HP-TEST-RAM")
        expect(page.locator(".customer-rows>li")).to_have_count(1)
        with page.expect_download() as downloaded:
            page.get_by_role("button",name="Download the list",exact=True).click()
        assert "HP-TEST-RAM" in downloaded.value.path().read_text()
        if QA and width in (390,1440): page.screenshot(path=str(QA/f"customers-{width}.png"),full_page=True)
        page.locator(".hp-ops-directory-main").click()
        expect(page.get_by_role("heading",name="Ram",exact=True)).to_be_visible()
        expect(page.get_by_label("Card number")).to_have_value("HP-TEST-RAM")
        page.get_by_role("button",name="Review 3 stamps").click()
        expect(page.get_by_role("dialog")).to_contain_text("0 of 6 → 3 of 6")
        page.get_by_label("Purchase amount",exact=False).fill("12.34")
        page.get_by_role("button",name="Confirm paid visit").click()
        expect(page.get_by_text("3 of 6 stamps",exact=True).first).to_be_visible()
        expect(page.locator(".profile-kpis")).to_contain_text("€12.34")
        assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
        page.goto(ORIGIN+"#dashboard/numbers")
        expect(page.get_by_role("heading",name="Your numbers")).to_be_visible()
        page.get_by_role("button",name="7 days",exact=True).click()
        expect(page.get_by_role("button",name="7 days",exact=True)).to_have_attribute("aria-pressed","true")
        expect(page.locator(".hp-ops-visit-total strong")).to_have_text("1")
        expect(page.get_by_text("€12.34",exact=True)).to_be_visible()
        if QA and width in (390,1440): page.screenshot(path=str(QA/f"numbers-{width}.png"),full_page=True)
        with page.expect_download() as downloaded:
            page.get_by_role("button",name="Download",exact=True).click()
        assert "1234" in downloaded.value.path().read_text() and "7-days" in downloaded.value.suggested_filename
        page.get_by_role("link",name="New 1",exact=True).click()
        expect(page.locator('[data-desk-filter="new"]')).to_have_attribute("aria-pressed","true")
        page.locator("[data-customer-fixtures]").click()
        expect(page.locator(".customer-rows>li")).to_have_count(25)
        page.locator('[data-customer-page="1"]').click()
        expect(page.locator(".customer-pagination")).to_contain_text("26–50")
        page.locator("#desk-search").fill("HP-1000")
        expect(page.locator(".customer-rows>li")).to_have_count(1)
        page.locator("[data-customer-fixtures]").click()
        page.goto(ORIGIN+"#dashboard/numbers")
        expect(page.locator(".hp-ops-visit-total strong")).to_have_text("1")
        assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
        assert not errors,errors
        print(f"{width}px: private scan, paid-visit/undo, search/CSV, customer action, period/CSV and isolated sample pagination PASS")
        ctx.close()
