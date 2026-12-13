"""Start from the private shared checkout route using a simulated 20-entry API."""
import mimetypes,os
from pathlib import Path
from urllib.parse import urlparse
from playwright.sync_api import sync_playwright,expect
ROOT=Path(__file__).resolve().parents[1]/"dist"
ORIGIN="http://localhost:8765/"
data=dict(phase="active",balance=1,goal=6,revision=20,checkoutId=None,
          events=[dict(action="open" if i%2 else "cancel",stampCount=i%6) for i in range(20)])
def serve(route):
    url=route.request.url
    if not url.startswith(ORIGIN):
        return route.abort()
    pathname=urlparse(url).path
    if pathname=="/api/pilot-checkout":
        if route.request.method=="POST":
            assert route.request.post_data_json["action"]=="open"
            data.update(phase="checkout", revision=21, checkoutId="sample-open")
        return route.fulfill(json={"view":data})
    path=ROOT/(pathname.lstrip("/") or "index.html")
    if not path.is_relative_to(ROOT) or not path.is_file():
        return route.abort()
    return route.fulfill(body=path.read_bytes(),content_type=mimetypes.guess_type(path)[0] or "application/octet-stream")

with sync_playwright() as pw:
    browser=pw.chromium.launch(executable_path=os.environ.get("CHROMIUM_PATH"),args=["--no-sandbox","--disable-gpu"])
    for width in (320,390,1440):
        data.update(phase="active", revision=20, checkoutId=None)
        page=browser.new_page(viewport={"width":width,"height":920},is_mobile=width<760,has_touch=width<760)
        page.route("**/*",serve)
        errors=[]
        page.on("pageerror",lambda e: errors.append(str(e)))
        page.goto(ORIGIN+"#dashboard/pilot")
        expect(page.locator("#pilot-status")).to_have_text("Shared balance is up to date.")
        expect(page.locator(".pilot-wallet")).to_contain_text("Not connected")
        expect(page.locator(".pilot-wallet")).to_contain_text("ledger only")
        nav=page.get_by_role("navigation",name="Ledger history pages")
        range_=page.locator("#pilot-history-range")
        events=page.locator("#pilot-events")
        expect(nav.get_by_role("button",name="Newer")).to_be_disabled()
        expect(range_).to_have_text("1–5 of 20")
        expect(events.locator("li")).to_have_count(5)
        for start,end in ((6,10),(11,15),(16,20)):
            nav.get_by_role("button",name="Older").click()
            expect(range_).to_have_text(f"{start}–{end} of 20")
            expect(events).to_have_attribute("start",str(start))
            assert events.locator("li").count()==5
        expect(nav.get_by_role("button",name="Older")).to_be_disabled()
        expect(range_).to_be_focused()
        page.get_by_role("button",name="Refresh balance").click()
        expect(page.locator("#pilot-status")).to_have_text("Shared balance is up to date.")
        expect(range_).to_have_text("16–20 of 20")
        nav.get_by_role("button",name="Newer").click()
        expect(range_).to_have_text("11–15 of 20")
        page.get_by_role("button",name="Open checkout").click()
        expect(range_).to_have_text("1–5 of 20")
        expect(page.get_by_role("button",name="Confirm paid visit")).to_be_enabled()
        assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
        assert not errors,errors
        print(f"{width}px: five retained entries per page, paging bounds/focus, refresh preserves page, write resets to latest, Wallet copy and no overflow")
        page.close()
