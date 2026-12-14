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
        page.context.route(ns["ORIGIN"] + "**", ns["serve"])
        errors = []
        page.on("pageerror", lambda e: errors.append(str(e)))
        page.goto(ns["ORIGIN"] + "#dashboard/card")
        page.locator('[data-hub-tile="join"]').click()
        expect(page.get_by_role("heading", name="The page they join on")).to_be_visible()
        phone = page.locator("[data-join-phone]")
        expect(phone.get_by_role("heading", name="Get your stamp card")).to_be_visible()
        assert page.locator(".join-manager iframe").count() == 0
        default_html = page.locator("[data-join-snippet]").input_value()
        assert "Get your card" in default_html and "join-widget-slot" in default_html
        assert "?src=website#join-preview" in default_html
        for key in ("card", "button", "outline", "banner", "corner"):
            page.locator(f"[data-join-widget={key}]").click()
            expect(page.locator(f"[data-join-widget={key}]")).to_have_attribute("aria-pressed", "true")
            expect(page.locator(f"[data-join-widget-view={key}]")).to_be_visible()
            assert page.evaluate("""() => {
                const expected = new DOMParser().parseFromString(document.querySelector('[data-join-snippet]').value, 'text/html').querySelector('a');
                return expected.outerHTML === document.querySelector('.join-widget-insert > a').outerHTML;
            }""")
        phone.get_by_label("First name").fill("Phone Casey")
        phone.get_by_role("checkbox").check()
        phone.get_by_role("button", name="Get my card").click()
        expect(phone.get_by_role("status")).to_contain_text("Phone Casey")
        expect(phone.get_by_role("heading", name="You’re in, Phone Casey!")).to_be_visible()
        expect(phone.locator('[data-join-wallet-card] [data-device=apple]')).to_be_visible()
        phone.get_by_role("button", name="Preview in Google Wallet").click()
        expect(phone.locator('[data-join-wallet-card] [data-device=android]')).to_be_visible()
        expect(phone.get_by_label("Illustrative QR, not scannable")).to_be_visible()
        expect(phone.locator('.hp-join-wallet-feedback')).to_have_text("Showing Google Wallet preview")
        assert page.evaluate("localStorage.getItem('huhperks-merchant-v1')") is None
        phone.get_by_role("button", name="Try again").click()
        expect(phone.get_by_label("First name")).to_have_value("")
        settings = page.locator("#join-manager-settings")
        settings.get_by_label("Headline").fill("Get your coffee card")
        expect(phone.get_by_role("heading", name="Get your coffee card")).to_be_visible()
        with page.expect_popup() as unsaved:
            page.get_by_role("link", name="Open", exact=True).click()
        expect(unsaved.value.get_by_role("heading", name="Get your stamp card")).to_be_visible()
        unsaved.value.close()
        settings.get_by_role("checkbox", name="Ask for their birthday").uncheck()
        expect(phone.get_by_label("Birthday month", exact=True)).to_have_count(0)
        settings.get_by_role("button", name="Save join page").click()
        expect(settings.locator("[data-join-settings-status]")).to_contain_text("Saved to this browser")
        with page.expect_popup() as saved:
            page.get_by_role("link", name="Open", exact=True).click()
        expect(saved.value.get_by_role("heading", name="Get your coffee card")).to_be_visible()
        expect(saved.value.get_by_label("Birthday month", exact=True)).to_have_count(0)
        saved.value.close()
        settings.get_by_role("checkbox", name="Welcome stamp").check()
        settings.get_by_role("checkbox", name="Ask for their email").check()
        settings.get_by_label("Welcome text").fill("A sample welcome message")
        settings.get_by_label("Opening hours").fill("Mon–Fri, 9am–5pm")
        settings.get_by_label("Instagram").fill("https://example.test/not-instagram")
        settings.get_by_role("button", name="Save join page").click()
        assert not settings.get_by_label("Instagram").evaluate("(el) => el.validity.valid")
        settings.get_by_label("Instagram").fill("https://www.instagram.com/sample_shop/")
        settings.get_by_label("Address").fill("Sample Street, Limerick")
        expect(phone.get_by_text("1 welcome stamp on your first card")).to_be_visible()
        expect(phone.get_by_label("Email")).to_be_visible()
        expect(phone.get_by_text("Mon–Fri, 9am–5pm")).to_be_visible()
        expect(phone.get_by_role("link", name="@sample_shop")).to_have_attribute("href", "https://www.instagram.com/sample_shop/")
        expect(phone.get_by_role("link", name="Sample Street, Limerick")).to_have_attribute("href", "https://www.google.com/maps/search/?api=1&query=Sample%20Street%2C%20Limerick")
        settings.get_by_role("button", name="Save join page").click()
        settings.get_by_label("Headline").fill("Unsaved headline")
        settings.get_by_role("button", name="Discard edits").click()
        expect(phone.get_by_role("heading", name="Get your coffee card")).to_be_visible()
        settings.get_by_label("Headline").fill("")
        settings.get_by_role("checkbox", name="Ask for their birthday").check()
        settings.get_by_role("button", name="Save join page").click()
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
        assert page.evaluate("JSON.parse(localStorage.getItem('huhperks-merchant-v1')).events.length === 0")
        name.fill("Test Casey")
        page.get_by_label("Email").fill("person@example.test")
        submit.click()
        assert not consent.evaluate("(el) => el.validity.valid")
        consent.check()
        month, day = page.get_by_label("Birthday month", exact=True), page.get_by_label("Birthday day", exact=True)
        month.select_option("2")
        expect(day.locator("option")).to_have_count(30)
        submit.click()
        assert not day.evaluate("(el) => el.validity.valid")
        day.select_option("29")
        submit.click()
        status = page.locator(".join-saved [role=status]")
        expect(status).to_contain_text("Test Casey")
        expect(status).to_contain_text("No real account, Wallet pass or stamp")
        expect(page.get_by_role("heading", name="You’re in, Test Casey!")).to_be_visible()
        expect(page.locator('[data-join-wallet-card] [data-device=apple]')).to_be_visible()
        expect(page.locator('[data-join-wallet-card] .wallet-apple-fields')).to_contain_text("Test Casey")
        expect(page.locator('[data-join-wallet-card] .stamp-panel[aria-label="1 of 6 stamps"]')).to_be_visible()
        page.get_by_role("button", name="Preview in Google Wallet").click()
        expect(page.locator('[data-join-wallet-card] [data-device=android]')).to_be_visible()
        expect(page.locator('[data-join-wallet-card] .wallet-google-fields')).to_contain_text("Test Casey")
        page.get_by_role("button", name="Preview in Apple Wallet").click()
        expect(page.locator('[data-join-wallet-card] [data-device=apple]')).to_be_visible()
        assert page.evaluate("""() => {
            const raw=localStorage.getItem('huhperks-merchant-v1'), d=JSON.parse(raw);
            return !raw.includes('Test Casey')&&!raw.includes('person@example.test')&&d.events.length===1&&d.events[0].type==='join'&&d.events[0].welcomeStamp===1&&d.members.ram.balance===1&&d.members.ram.visits===0;
        }""")
        page.get_by_role("button", name="Try again").click()
        expect(name).to_have_value("")
        name.fill("Second Fixture")
        consent.check()
        submit.click()
        assert page.evaluate("""() => {const d=JSON.parse(localStorage.getItem('huhperks-merchant-v1'));return d.events.length===1&&d.members.ram.balance===1;}""")
        page.get_by_role("link", name="Back to Your card").click()
        expect(page.locator('[data-hub-tile="join"]')).to_be_visible()
        assert not errors, errors
        print(f"PASS {width}px: merchant entry, validation, optional birthday, no stored inputs or stamps, idempotent demo join and return.")
        page.close()
