"""Browser acceptance for the buildless Sites preview.
Run with: CHROMIUM_PATH=/path/to/chromium python tests/check_preview.py
Install Playwright + Chromium locally if not already available.
"""
import base64
import mimetypes
import os
from pathlib import Path
from urllib.parse import urlparse
from playwright.sync_api import sync_playwright, expect

DIST = Path(__file__).resolve().parents[1] / "dist"
ORIGIN = "http://huhperks.test/"
TABS = ("today", "counter", "customers", "messages", "card", "numbers", "shop", "poster", "rehearsal")
LOGO = base64.b64decode("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAACklEQVR4nGNgAAIAAAUAAen63NgAAAAASUVORK5CYII=")
ARTIFACTS = os.environ.get("HUHPERKS_QA_ARTIFACTS")

def serve(route):
    path = DIST / (urlparse(route.request.url).path.lstrip("/") or "index.html")
    if not path.is_relative_to(DIST) or not path.is_file():
        return route.fulfill(status=404, body="Not found")
    route.fulfill(body=path.read_bytes(), content_type=mimetypes.guess_type(path)[0] or "application/octet-stream")

def go(page, tab):
    page.goto(ORIGIN + "#dashboard/" + tab)
    expect(page.locator(f'[data-desk-page="{tab}"]')).to_be_visible()

def status(page, kind, n, total):
    art=page.locator("#studio-frame .stamp-panel")
    def tap(k): page.locator(f'#studio-frame [data-studio-slot="{k}"]').click()
    label=f"{n} of {total} stamps"
    if art.get_attribute("aria-label")!=label:
        if n>0:
            tap(n)
        else:
            tap(1)
            if art.get_attribute("aria-label")!=label:
                tap(1)
    expect(art).to_have_attribute("aria-label",label)
    expect(page.locator("#studio-frame [data-state=filled]")).to_have_count(n)
    expect(page.locator("#studio-frame [data-slot]")).to_have_count(total)
    expect(page.locator(".studio-reward")).to_have_attribute("data-ready", str(kind == "full").lower())

def rehearse(page, total):
    expect(page.locator('[data-desk-page="rehearsal"]')).to_be_visible()
    controls = page.locator(".rehearsal-controls")
    receipt = page.locator(".rehearsal-receipt")
    art = page.locator(".rehearsal-view .stamp-panel")
    def act(name):
        controls.locator("[data-rehearse=" + name + "]").click()
    def balance(n):
        expect(art).to_have_attribute("aria-label", f"{n} of {total} stamps")
        expect(art.locator("[data-state=filled]")).to_have_count(n)
    balance(0)
    act("join")
    balance(0)
    act("checkout")
    balance(0)
    act("cancel")
    balance(0)
    expect(controls.locator("[data-rehearse=stamp]")).to_have_count(0)
    for n in range(1, total + 1):
        act("checkout")
        balance(n - 1)
        act("stamp")
        balance(n)
        expect(controls.locator("[data-rehearse=stamp]")).to_have_count(0)
        if n == 1:
            act("replay")
            balance(1)
            expect(receipt).to_contain_text("Repeat blocked")
    expect(receipt).to_contain_text("Ready to redeem")
    act("redeem")
    expect(receipt).to_contain_text("Redeemed once")
    expect(controls.locator("[data-rehearse=redeem]")).to_have_count(0)
    expect(page.locator(".rehearsal-steps [data-done=true]")).to_have_count(4)
    if ARTIFACTS and page.viewport_size["width"] in (390, 1440):
        page.screenshot(path=f"{ARTIFACTS}/rehearsal-{page.viewport_size['width']}.png", full_page=True)
    act("reset")
    balance(0)
    expect(receipt).to_contain_text("Not checked in this run.")

with sync_playwright() as pw:
    browser = pw.chromium.launch(executable_path=os.environ.get("CHROMIUM_PATH"), args=["--no-sandbox", "--disable-gpu"])
    for width in tuple(int(w) for w in os.environ.get("HUHPERKS_QA_WIDTHS","320,390,430,1440").split(",")):
        phone = width < 800
        page = browser.new_page(viewport={"width": width, "height": 900}, is_mobile=phone, has_touch=phone, reduced_motion="reduce")
        page.route(ORIGIN + "**", serve)
        errors = []
        page.on("pageerror", lambda e: errors.append(str(e)))
        if width == 390:
            go(page, "today")
            page.get_by_role("link", name="Start a rehearsal").click()
            rehearse(page, 6)
        go(page, "card")
        page.get_by_role("link", name="Change your card").click()
        expect(page.locator("#desk-card-form")).to_be_visible()
        assert page.evaluate("localStorage.getItem('huhperks-merchant-v1')") is None
        art=page.locator("#studio-frame .stamp-panel")
        expect(page.locator(".desk-mobile-studio").get_by_role("button",name="Jade CRT")).to_have_count(0)
        expect(page.locator(".desk-mobile-studio").get_by_role("button",name="Empty")).to_have_count(0)
        expect(art).to_have_attribute("aria-label","3 of 6 stamps")
        for platform in ("android", "apple"):
            page.locator('[data-card-preview="' + platform + '"]').click()
            expect(page.locator(".studio-phone")).to_have_attribute("data-device", platform)
            scan, grid = page.locator(".studio-scan"), page.locator("#studio-frame .stamp-panel")
            expect(scan).to_contain_text("NOT SCANNABLE")
            assert (scan.bounding_box()["y"] < grid.bounding_box()["y"]) == (platform == "android")
            score = page.locator("#studio-frame .studio-balance")
            expect(score).to_contain_text("Stamps")
            assert score.bounding_box()["y"] < grid.bounding_box()["y"]
            fields = page.locator(".wallet-google-fields" if platform == "android" else ".wallet-apple-fields")
            expect(fields).to_contain_text("Sample member")
            if platform == "android":
                expect(fields.locator("dt")).to_have_text(["Member name", "Member ID", "Reward", "To go"])
                assert scan.bounding_box()["y"] < score.bounding_box()["y"] < fields.bounding_box()["y"]
            else:
                assert grid.bounding_box()["y"] < fields.bounding_box()["y"] < scan.bounding_box()["y"]
            if ARTIFACTS and width in (390,1440):
                page.evaluate("window.scrollTo(0,0)")
                page.screenshot(path=f"{ARTIFACTS}/customer-{platform}-{width}.png")
            for phase, n in (("new", 0), ("sample", 3), ("full", 6), ("new", 0)):
                status(page, phase, n, 6)
            status(page, "sample", 3, 6)
        assert page.evaluate("localStorage.getItem('huhperks-merchant-v1')") is None
        form = page.locator("#desk-card-form")
        overview=form.locator("#studio-overview")
        def panel(key):
            if form.get_attribute("data-studio-view")==key:
                return
            if form.get_attribute("data-studio-view")!="overview":
                form.get_by_role("button", name="Done", exact=True).click()
            overview.locator(f'[data-open-studio-panel="{key}"]').click()
            expect(form.locator("[data-studio-panel]:visible")).to_have_count(1)
            expect(form.locator(f'[data-studio-panel="{key}"]')).to_be_visible()
            expect(overview).to_be_hidden()
            if key=="kind": expect(page.locator("#studio-frame")).to_be_hidden()
            else: expect(page.locator("#studio-frame")).to_be_visible()
        expect(overview.get_by_role("button")).to_have_count(8)
        expect(form.locator("[data-studio-panel]:visible")).to_have_count(0)
        if ARTIFACTS and width in (390,1440):
            page.evaluate("window.scrollTo(0,0)")
            page.screenshot(path=f"{ARTIFACTS}/bento-{width}.png")
        panel("kind")
        picker=form.get_by_role("region",name="Card type carousel")
        expect(picker.locator("#studio-kind-name")).to_have_text("Stamps")
        expect(picker.locator('[data-position="0"]')).to_have_attribute("data-kind-type","stamps")
        if ARTIFACTS and width in (390,1440):
            page.evaluate("window.scrollTo(0,0)")
            page.screenshot(path=f"{ARTIFACTS}/kind-carousel-{width}.png")
        order=("Spin to win","Points","Levels","Prepaid","Membership","Visit pack","Coupon","Stamps")
        for choice in order:
            picker.get_by_role("button",name="Next card type",exact=True).click()
            expect(picker.locator("#studio-kind-name")).to_have_text(choice)
            expect(picker.locator("#studio-kind-state")).to_have_text("Your card now" if choice=="Stamps" else "Design preview")
        picker.get_by_role("button",name="Previous card type",exact=True).click()
        expect(picker.locator("#studio-kind-name")).to_have_text("Coupon")
        picker.get_by_role("button",name="Keep using stamps",exact=True).click()
        expect(overview).to_be_visible()
        assert page.evaluate("localStorage.getItem('huhperks-merchant-v1')") is None
        panel("count")
        expect(form.get_by_label("Stamps to earn it")).to_be_visible()
        form.get_by_label("Stamps to earn it").fill("7")
        panel("gift")
        expect(form.locator('[data-studio-panel="gift"]')).to_contain_text("No additional gift")
        panel("count")
        expect(form.get_by_label("Stamps to earn it")).to_have_value("7")
        form.get_by_role("button",name="Discard edits").click()
        expect(form.get_by_label("Stamps to earn it")).to_have_value("6")
        panel("reward")
        expect(art).to_have_attribute("aria-label","5 of 6 stamps")
        expect(form.locator("#studio-reward-milestone")).to_have_text("6 stamps unlock this reward.")
        form.get_by_role("button",name="Free pastry",exact=True).click()
        expect(form.locator("#studio-reward-customer")).to_have_text("Free pastry")
        expect(page.locator(".studio-reward strong")).to_have_text("Free pastry")
        form.get_by_role("button",name="Preview a full card").click()
        expect(art).to_have_attribute("aria-label","6 of 6 stamps")
        form.get_by_role("textbox",name="Or write your own",exact=True).fill("")
        panel("stamp")
        form.get_by_role("button",name="Save practice card").click()
        expect(form.get_by_role("textbox",name="Or write your own",exact=True)).to_be_focused()
        form.get_by_role("button",name="Discard edits").click()
        if width in (320,430,1440):
            panel("background")
            form.get_by_role("button",name="Circuit Tracks",exact=True).click()
            expect(art.locator("[data-linework]")).to_have_attribute("data-linework","maze")
            panel("colours")
            form.get_by_label("Card colour").fill("#165444")
            expect(art.locator("rect").first).to_have_attribute("fill","#165444")
            if width==1440:
                form.get_by_role("button",name="Espresso",exact=True).click()
                expect(art.locator("rect").first).to_have_attribute("fill","#241713")
                expect(art.locator("[data-linework]")).to_have_attribute("stroke","#b37742")
                expect(form.get_by_label("Custom stamp colour",exact=True)).to_have_value("#ffc849")
            if ARTIFACTS and width==1440:
                page.evaluate("window.scrollTo(0,0)")
                page.screenshot(path=f"{ARTIFACTS}/pattern-editor-desktop.png")
            form.get_by_role("button",name="Discard edits").click()
            expect(art.locator("[data-linework]")).to_have_attribute("data-linework","rings")
        if width == 390:
            panel("background")
            patterns = form.get_by_role("group", name="Background style")
            for mode in ("plain","rings","contour","maze","ribbon","pinstripe","grid","dots"):
                patterns.locator(f'[data-design-mode="{mode}"]').click()
                expect(art.locator("[data-linework]")).to_have_attribute("data-linework",mode)
                expect(art.locator("[data-artwork-photo]")).to_have_count(0)
            status(page,"sample",3,6)
            paths=art.locator("[data-linework]")
            fill=art.locator("[data-state=filled] circle").first
            panel("colours")
            form.get_by_label("Use custom stamp colour").uncheck()
            form.get_by_label("Match line colour to stamp colour").check()
            form.locator('[data-studio-color="#2edaff"]').click()
            expect(paths).to_have_attribute("stroke","#2edaff")
            expect(fill).to_have_attribute("fill","#2edaff")
            form.get_by_label("Match line colour to stamp colour").uncheck()
            form.get_by_label("Line colour",exact=True).fill("#dcff50")
            expect(paths).to_have_attribute("stroke","#dcff50")
            expect(fill).to_have_attribute("fill","#2edaff")
            form.get_by_label("Card colour").fill("#27192b")
            expect(art.locator("rect").first).to_have_attribute("fill","#27192b")
            expect(page.locator(".studio-wallet-preview")).to_have_css("background-color","rgb(39, 25, 43)")
            panel("stamp")
            form.get_by_role("button",name="Name initials",exact=True).click()
            expect(art.locator("[data-state=filled] text").first).to_have_text("FO")
            form.get_by_role("button", name="Save practice card").click()
            page.reload()
            expect(paths).to_have_attribute("data-linework","dots")
            expect(paths).to_have_attribute("stroke","#dcff50")
            if ARTIFACTS:
                page.screenshot(path=f"{ARTIFACTS}/pattern-editor-mobile.png")
            panel("background")
            form.get_by_role("button",name="Photo or gallery",exact=True).click()
            expect(patterns).to_be_hidden()
            expect(art.locator("[data-artwork-photo]")).to_have_attribute("href","assets/card-backgrounds/12.webp")
            expect(form.get_by_label("Gallery image").locator("option")).to_have_count(20)
            form.get_by_label("Gallery image").select_option("15")
            expect(art.locator("[data-artwork-photo]")).to_have_attribute("href","assets/card-backgrounds/15.webp")
            form.locator("#studio-photo-upload").set_input_files({"name":"test.png","mimeType":"image/png","buffer":LOGO})
            expect(art.locator("[data-artwork-photo]")).to_have_attribute("href",__import__("re").compile(r"^data:image/webp"))
            form.get_by_role("button",name="Remove my photo").click()
            expect(art.locator("[data-artwork-photo]")).to_have_attribute("href","assets/card-backgrounds/15.webp")
            form.get_by_role("button",name="Discard edits").click()
            expect(paths).to_have_attribute("data-linework","dots")
            if not patterns.is_visible():
                form.get_by_role("button",name="Pattern",exact=True).click()
            patterns.locator('[data-design-mode="legacy"]').click()
            panel("stamp")
            form.get_by_role("button",name="Symbol",exact=True).click()
        if phone:
            page.get_by_role("button", name="Edit design").click()
            expect(form.locator("h2")).to_be_focused()
            page.get_by_role("button", name="See preview").click()
            expect(page.locator("#studio-frame")).to_be_focused()
        panel("identity")
        form.get_by_label("Name on the card").fill("Corner Cup")
        panel("reward")
        form.get_by_role("textbox",name="Or write your own",exact=True).fill("Coffee on us")
        panel("count")
        form.get_by_label("Stamps to earn it").fill("2")
        panel("background")
        form.get_by_role("button",name="Original artwork",exact=True).click()
        panel("colours")
        custom=form.get_by_label("Use custom stamp colour")
        if custom.is_checked():
            custom.uncheck()
        panel("stamp")
        form.get_by_text("Original artwork style",exact=True).click()
        form.get_by_label("Artwork",exact=True).select_option("titanium")
        panel("colours")
        coral = form.locator('[data-studio-color="#ff776c"]')
        coral.click()
        expect(coral).to_have_attribute("aria-pressed", "true")
        expect(form.get_by_label("Accent colour")).to_have_value("#ff776c")
        panel("stamp")
        form.get_by_role("button",name="Lightning",exact=True).click()
        status(page, "sample", 1, 2)
        panel("reward")
        expect(form.get_by_role("textbox",name="Or write your own",exact=True)).to_have_value("Coffee on us")
        expect(page.locator(".studio-pass-head strong")).to_have_text("Corner Cup")
        expect(page.locator(".studio-pass .stamp-panel image")).to_have_count(1)
        if width == 390:
            panel("identity")
            form.locator("#studio-logo-upload").set_input_files({"name":"test.png","mimeType":"image/png","buffer":LOGO})
            expect(page.locator(".studio-logo img")).to_be_visible()
            assert page.locator(".studio-logo img").evaluate("img=>img.complete&&img.naturalWidth===1")
        form.get_by_role("button", name="Save practice card").click()
        expect(page.locator("#studio-save-status")).to_contain_text("Saved")
        panel("reward")
        form.get_by_role("textbox",name="Or write your own",exact=True).fill("Unsaved text")
        form.get_by_role("button", name="Discard edits").click()
        expect(page.locator(".studio-reward strong")).to_have_text("Coffee on us")
        page.reload()
        expect(page.locator(".studio-pass-head strong")).to_have_text("Corner Cup")
        expect(page.locator(".studio-logo img")).to_have_count(0)
        expect(page.locator(".studio-reward strong")).to_have_text("Coffee on us")
        status(page, "full", 2, 2)
        if ARTIFACTS and width in (390,1440):
            page.screenshot(path=f"{ARTIFACTS}/studio-{width}.png", full_page=True)
        page.get_by_role("link", name="Rehearse a full visit").click()
        rehearse(page, 2)
        assert page.evaluate("localStorage.getItem('huhperks-merchant-v1')") is None
        go(page, "numbers")
        expect(page.locator(".desk-metric").filter(has=page.get_by_text("Paid visits", exact=True)).locator("strong")).to_have_text("0")
        go(page, "card")
        page.get_by_role("link", name="The page they join on").click()
        expect(page.locator(".join-preview-shell h1")).to_have_text("Corner Cup")
        expect(page.locator(".join-preview-shell")).to_contain_text("Coffee on us after 2 paid visits.")
        page.locator("#join-preview-save").click()
        expect(page.locator(".join-preview-shell [role=status]")).to_contain_text("no stamp was awarded")
        go(page, "counter")
        page.locator("[data-desk-action=join]").click()
        for checkout in range(2):
            page.locator("[data-desk-action=checkout]").click()
            page.locator("[data-desk-action=stamp]").click()
            expect(page.locator(".counter-controls h3")).to_have_text(f"{checkout+1} / 2 stamps")
            if checkout == 0:
                expect(page.locator("[data-desk-action=stamp]")).to_be_disabled()
        page.locator("[data-desk-action=redeem]").click()
        expect(page.locator(".desk-notice")).to_contain_text("redeemed once")
        expect(page.locator("[data-desk-action=redeem]")).to_have_count(0)
        page.locator("[data-desk-action=cycle]").click()
        expect(page.locator(".counter-controls h3")).to_have_text("0 / 2 stamps")
        go(page, "customers")
        page.locator("[data-customer-fixtures]").click()
        expect(page.locator(".customer-rows>li")).to_have_count(25)
        page.locator('[data-customer-page="1"]').click()
        expect(page.locator(".customer-pagination")).to_contain_text("26–50")
        page.locator("#desk-search").fill("HP-1000")
        expect(page.locator(".customer-rows>li")).to_have_count(1)
        go(page, "messages")
        page.locator("[data-desk-message=winback]").click()
        expect(page.locator("#desk-lock-text")).to_contain_text("Fancy another visit")
        page.get_by_role("button",name="Save draft").click()
        page.reload()
        expect(page.locator("#desk-message-form textarea")).to_have_value("Fancy another visit? Your stamp card is ready when you are.")
        go(page, "shop")
        page.locator("select[name=region]").select_option("gb")
        page.get_by_role("button",name="Save shop details").click()
        page.reload()
        expect(page.locator("select[name=region]")).to_have_value("gb")
        go(page, "poster")
        page.locator("[data-poster-format=tent]").click()
        expect(page.locator("[data-poster-format=tent]")).to_have_attribute("aria-pressed","true")
        expect(page.locator(".desk-qr-real").first).to_be_visible()
        for tab in TABS:
            go(page, tab)
            assert page.evaluate("document.documentElement.scrollWidth <= innerWidth"), (width, tab)
        assert not errors, errors
        print(f"{width}px: 2 platform previews × 3 states, design/save/reload, join, checkout/reward, customers, messages, shop, poster and isolated rehearsal")
        page.close()
