"""Private customer join flow at phone and desktop sizes.
Run: CHROMIUM_PATH=/path/to/chromium python tests/check_join_preview.py
"""
import os
from pathlib import Path

src = Path(__file__).with_name("check_preview.py").resolve()
ns = {"__file__": str(src)}
exec(compile(src.read_text().split("with sync_playwright() as pw:", 1)[0], str(src), "exec"), ns)
expect = ns["expect"]

with ns["sync_playwright"]() as pw:
    browser = pw.chromium.launch(executable_path=os.environ.get("CHROMIUM_PATH"), args=["--no-sandbox", "--disable-gpu"])
    for width in (320, 390, 1440):
        page = browser.new_page(viewport={"width": width, "height": 920}, is_mobile=width < 800, has_touch=width < 800)
        page.route(ns["ORIGIN"] + "**", ns["serve"])
        errors = []
        page.on("pageerror", lambda e: errors.append(str(e)))
        page.goto(ns["ORIGIN"] + "#dashboard/card")
        page.locator('[data-hub-tile="join"]').click()
        expect(page.get_by_role("heading", name="The page they join on")).to_be_visible()
        expect(page.locator("iframe[title='Customer join page preview']")).to_be_visible()
        default_html = page.locator("[data-join-snippet]").input_value()
        assert "●●○○○✦" in default_html
        for key in ("button", "outline", "banner", "corner"):
            page.locator(f"[data-join-widget={key}]").click()
            expect(page.locator(f"[data-join-widget={key}]")).to_have_attribute("aria-pressed", "true")
            expect(page.locator(f"[data-join-widget-view={key}]")).to_be_visible()
            assert page.locator("[data-join-snippet]").input_value() != default_html
        with page.expect_popup() as opened:
            page.get_by_role("link", name="Open", exact=True).click()
        page = opened.value
        expect(page.get_by_role("heading", name="Get your stamp card")).to_be_visible()
        assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
        shell = page.locator(".join-preview-shell").bounding_box()
        assert shell["width"] <= 450 and shell["x"] >= 15
        name = page.get_by_label("First name")
        consent = page.get_by_role("checkbox")
        submit = page.get_by_role("button", name="Get my card")
        submit.click()
        assert not name.evaluate("(el) => el.validity.valid")
        assert page.evaluate("localStorage.getItem('huhperks-merchant-v1')") is None
        name.fill("Test Casey")
        submit.click()
        assert not consent.evaluate("(el) => el.validity.valid")
        consent.check()
        month, day = page.get_by_label("Birthday month"), page.get_by_label("Birthday day")
        month.select_option("2")
        expect(day.locator("option")).to_have_count(30)
        submit.click()
        assert not day.evaluate("(el) => el.validity.valid")
        day.select_option("29")
        submit.click()
        status = page.locator(".join-saved [role=status]")
        expect(status).to_contain_text("Test Casey")
        expect(status).to_contain_text("No real account, Wallet pass or stamp")
        assert page.evaluate("""() => {
            const raw=localStorage.getItem('huhperks-merchant-v1'), d=JSON.parse(raw);
            return !raw.includes('Test Casey')&&d.events.length===1&&d.events[0].type==='join'&&d.members.ram.balance===0;
        }""")
        page.get_by_role("button", name="Try again").click()
        expect(name).to_have_value("")
        name.fill("Second Fixture")
        consent.check()
        submit.click()
        assert page.evaluate("JSON.parse(localStorage.getItem('huhperks-merchant-v1')).events.length") == 1
        page.get_by_role("link", name="Back to Your card").click()
        expect(page.locator('[data-hub-tile="join"]')).to_be_visible()
        assert not errors, errors
        print(f"PASS {width}px: merchant entry, validation, optional birthday, no stored inputs or stamps, idempotent demo join and return.")
        page.close()
