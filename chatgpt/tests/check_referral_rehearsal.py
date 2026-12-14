"""Private referral rehearsal browser test. No live requests or transactions."""
import os
from pathlib import Path
from urllib.parse import urlparse

src = Path(__file__).with_name("check_merchant_operations.py")
ns = {"__file__": str(src.resolve())}
exec(compile(src.read_text().split("with sync_playwright() as pw:", 1)[0], str(src), "exec"), ns)
origin, serve, expect = ns["ORIGIN"], ns["serve"], ns["expect"]
QA = Path(os.environ["HP_QA_DIR"]) if os.environ.get("HP_QA_DIR") else None
if QA:
    QA.mkdir(parents=True, exist_ok=True)

CONTRAST = """(el,bg) => {
 const rgb=s=>s.match(/[\\d.]+/g).slice(0,3).map(Number);
 const l=c=>rgb(c).map(n=>n/255).map(v=>v<=.04045?v/12.92:((v+.055)/1.055)**2.4)
   .reduce((a,v,i)=>a+v*[.2126,.7152,.0722][i],0);
 const a=l(getComputedStyle(el).color),b=l(getComputedStyle(bg ? el.closest(bg) : el).backgroundColor);
 return (Math.max(a,b)+.05)/(Math.min(a,b)+.05);
}"""
route = origin + "#dashboard/shop/referrals"
with ns["sync_playwright"]() as pw:
    browser = pw.chromium.launch(executable_path=os.environ.get("CHROMIUM_PATH"), args=["--no-sandbox","--disable-dev-shm-usage","--disable-gpu"])
    for w,h in [(320,700),(390,844),(1191,854),(1440,900)]:
        ctx = browser.new_context(viewport={"width":w,"height":h}, reduced_motion="reduce")
        ctx.grant_permissions(["clipboard-read", "clipboard-write"])
        page = ctx.new_page()
        forbidden, errors = [], []
        def intercept(req):
            if not req.request.url.startswith(origin) or req.request.method != "GET" or "/api/" in req.request.url:
                forbidden.append((req.request.method, req.request.url))
                return req.abort()
            return serve(req)
        ctx.route("**/*",intercept)
        page.on("pageerror",lambda e: errors.append(str(e)))
        page.goto(route)
        panel = page.locator(".hp-ref-studio")
        expect(panel.get_by_text("Enable practice referrals and save a one-stamp bonus to begin.", exact=True)).to_be_visible()
        page.get_by_role("checkbox",name="Enable practice referrals").press("Space")
        page.locator("select[name=bonus]").select_option("1")
        page.get_by_role("button",name="Save referral settings").click()
        panel.get_by_role("button",name="Create practice invite").press("Enter")
        expect(panel.locator("[aria-current=step]")).to_contain_text("Friend joins")
        expect(panel.get_by_text("Confirm a paid purchase once the sample friend has joined.",exact=True)).to_be_visible()
        assert panel.get_by_role("button",name="Confirm sample paid purchase").count()==0
        qr=panel.get_by_alt_text("Private practice referral QR")
        assert qr.bounding_box()["width"]>=170
        qr_value=qr.evaluate("""async el=>{
          await el.decode();const c=document.createElement('canvas');c.width=c.height=720;
          const g=c.getContext('2d');g.drawImage(el,0,0,720,720);
          return jsQR(g.getImageData(0,0,720,720).data,720,720)?.data;
        }""")
        open_invite=panel.get_by_role("link",name="Open practice invite")
        href=open_invite.evaluate("el=>el.href")
        assert qr_value.startswith("https://huhperks-arcade-demo.somarajulaxmanprasad.chatgpt.site/")
        assert urlparse(qr_value).fragment == urlparse(href).fragment
        panel.get_by_role("button",name="Copy practice link").click()
        expect(panel.locator("#hp-ref-feedback")).to_contain_text("copied")
        assert page.evaluate("navigator.clipboard.readText()")==href
        for selector,bg in [(".hp-ref-workflow h2",".hp-ref-studio"),(".hp-ref-workflow p",".hp-ref-studio"),(".hp-ref-pass h3",".hp-ref-pass"),(".hp-ref-pass p",".hp-ref-pass"),(".hp-ref-primary",None),(".hp-ref-secondary",None),(".hp-ref-pass-btn",None)]:
            for el in panel.locator(selector).all():
                if el.is_visible():
                    assert el.evaluate(CONTRAST,bg)>=4.5, (w,selector,el.evaluate(CONTRAST,bg))
        assert page.evaluate("document.documentElement.scrollWidth <= innerWidth+1")
        if QA: panel.screenshot(path=str(QA/f"referral-{w}.png"))
        page.reload()
        expect(panel.locator("[aria-current=step]")).to_contain_text("Friend joins")
        other=browser.new_context()
        other.route("**/*",intercept)
        stranger=other.new_page()
        stranger.goto(href)
        expect(stranger.get_by_text("This invitation is not available in this browser.",exact=False)).to_be_visible()
        assert stranger.get_by_role("button",name="Join as sample friend").count()==0
        other.close()
        open_invite.click()
        guest=page.locator("[data-hp-ref-guest]")
        expect(guest.get_by_role("heading",name="invites a friend",exact=False)).to_be_visible()
        guest.get_by_role("button",name="Join as sample friend").press("Enter")
        expect(guest.locator("#hp-ref-feedback")).to_contain_text("No bonus")
        guest.get_by_role("link",name="Back to referral rehearsal").click()
        expect(panel.locator("[aria-current=step]")).to_contain_text("First paid visit")
        expect(panel.locator(".hp-ref-count strong")).to_have_text("0 of 5")
        confirm=panel.get_by_role("button",name="Confirm sample paid purchase")
        assert confirm.evaluate(CONTRAST,None)>=4.5
        confirm.press("Enter")
        expect(panel.locator("#hp-ref-feedback")).to_contain_text("one practice stamp each")
        expect(panel.locator(".hp-ref-count strong")).to_have_text("1 of 5")
        page.reload()
        expect(panel.locator(".hp-ref-count strong")).to_have_text("1 of 5")
        panel.get_by_role("button",name="Test duplicate purchase").click()
        expect(panel.locator("#hp-ref-feedback")).to_contain_text("already")
        expect(panel.locator(".hp-ref-count strong")).to_have_text("1 of 5")
        panel.get_by_role("button",name="Clear practice invite").click()
        expect(panel.get_by_role("button",name="Create practice invite")).to_be_focused()
        expect(panel.locator(".hp-ref-count strong")).to_have_text("1 of 5")
        page.goto(href)
        expect(page.get_by_text("This invitation is not available in this browser.",exact=False)).to_be_visible()
        assert not errors,errors
        assert not forbidden,forbidden
        print(f"PASS referral rehearsal {w}x{h}: contrast, QR, copy, guest join, persistent rewards, duplicate protection and clear",flush=True)
        ctx.close()
