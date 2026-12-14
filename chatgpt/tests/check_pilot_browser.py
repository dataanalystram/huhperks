"""Driven by the localhost fixture bridge in check_pilot_browser.mjs."""
import os
from playwright.sync_api import sync_playwright, expect
with sync_playwright() as pw:
    browser = pw.chromium.launch(executable_path=os.environ.get("CHROMIUM_PATH"), args=["--no-sandbox", "--disable-gpu"])
    a = browser.new_page(viewport={"width":390,"height":820},is_mobile=True,has_touch=True)
    b = browser.new_page(viewport={"width":1280,"height":900})
    errors=[]
    for page in (a,b):
        page.on("pageerror",lambda e: errors.append(str(e)))
    origin=os.environ["HP_TEST_ORIGIN"]
    def go(page):
        page.goto(origin+"/#dashboard/pilot")
        expect(page.locator("#pilot-status")).to_have_text("Shared balance is up to date.")
    def act(page,action):
        page.locator('[data-pilot="'+action+'"]').click()
    go(a)
    act(a,"join")
    expect(a.locator("#pilot-status")).to_have_text("Card saved.")
    act(a,"open")
    expect(a.locator("[data-pilot=stamp]")).to_be_enabled()
    go(b)
    expect(b.locator("[data-pilot=stamp]")).to_be_enabled()
    act(a,"stamp")
    expect(a.locator(".studio-pass .stamp-panel")).to_have_attribute("aria-label","1 of 6 stamps")
    act(b,"stamp")
    expect(b.locator("#pilot-status")).to_contain_text("Nothing extra was added.")
    expect(b.locator(".studio-pass .stamp-panel")).to_have_attribute("aria-label","1 of 6 stamps")
    expect(b.locator(".pilot-events").get_by_text("Paid visit recorded",exact=True)).to_have_count(1)
    expect(b.locator(".pilot-wallet")).to_contain_text("Not connected")
    b.reload()
    expect(b.locator(".studio-pass .stamp-panel")).to_have_attribute("aria-label","1 of 6 stamps")
    assert a.evaluate("document.documentElement.scrollWidth <= innerWidth")
    assert not errors, errors
    if os.environ.get("HP_QA_SHOT"): a.screenshot(path=os.environ["HP_QA_SHOT"],full_page=True)
    print("Two isolated browser sessions: a stale confirmation adds no duplicate; refresh/reload reads the persisted count.")
