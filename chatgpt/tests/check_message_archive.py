"""Message archive: empty, populated and withdrawal states on phones and desktop."""
from pathlib import Path
import os
src=Path(__file__).with_name("check_preview.py").resolve()
ns={"__file__":str(src)}
exec(compile(src.read_text().split("with sync_playwright() as pw:",1)[0],str(src),"exec"),ns)
e=ns["expect"]
artifacts=os.environ.get("HUHPERKS_QA_ARTIFACTS")
if artifacts: Path(artifacts).mkdir(parents=True,exist_ok=True)
ns["ORIGIN"]="https://huhperks.test/"
with ns["sync_playwright"]() as pw:
    browser=pw.chromium.launch(executable_path=os.environ.get("CHROMIUM_PATH"),args=["--no-sandbox","--disable-gpu"])
    for width in (320,390,1191,1440):
        page=browser.new_page(viewport={"width":width,"height":854},is_mobile=width<800,has_touch=width<800)
        errors=[]; requests=[]
        page.on("pageerror",lambda exc:errors.append(str(exc)))
        page.on("request",lambda req:requests.append(req.url) if req.method!="GET" or "/api/" in req.url else None)
        page.route(ns["ORIGIN"]+"**",ns["serve"])
        page.goto(ns["ORIGIN"]+"#dashboard/messages")
        archive=page.locator(".hp-campaign-history")
        e(archive.get_by_role("heading",name="No practice messages yet")).to_be_visible()
        wallet=archive.locator(".hp-wallet-policy")
        assert not wallet.evaluate("(el)=>el.open")
        wallet.locator("summary").click()
        e(wallet.get_by_text("No native Wallet message",exact=False)).to_be_visible()
        archive.get_by_role("link",name="Back to composer").click()
        e(page.locator("#hp-campaign-form textarea[name=text]")).to_be_focused()
        assert page.url.endswith("#dashboard/messages")
        page.evaluate("""() => { const t=Date.now(), d=86400000;
          const row=(id,offset,expires,withdrawnAt)=>({id,title:id,text:'Drop by any time.',people:['Ram'],count:1,
          stamp:t-10*d,eligibleAt:t+offset*d,expiresAt:t+expires*d,withdrawnAt});
          localStorage.setItem('hp:merchant-messages:v1',JSON.stringify({queue:[
          row('Next week',3,10), row('Come today',-.1,6), row('Older promotion',-1,4),
          row('Old offer',-9,-2),row('Withdrawn offer',-4,2,t-3*d)]})); }""")
        page.reload()
        e(archive.locator("dd")).to_have_text(["5","1","1"])
        e(archive.locator(".hp-wallet-history-state")).to_have_text(["Scheduled","Current","Replaced","Expired","Withdrawn"])
        if artifacts: archive.screenshot(path=f"{artifacts}/message-history-{width}.png",animations="disabled")
        assert archive.locator('time[datetime]').count()==11
        archive.get_by_role("link",name="Open customer view").click()
        e(page.locator("[data-hp-current]")).to_contain_text("Come today")
        page.get_by_role("link",name="Back to practice Messages").click()
        archive.get_by_role("listitem").filter(has_text="Come today").get_by_role("button",name="Hide from customer view").click()
        e(archive.get_by_role("status")).to_be_focused()
        e(archive.get_by_role("status")).to_contain_text("history entry stays")
        e(archive.locator("dd")).to_have_text(["5","0","1"])
        e(archive.get_by_role("listitem").filter(has_text="Come today").locator(".hp-wallet-history-state")).to_have_text("Withdrawn")
        archive.get_by_role("link",name="Open customer view").click()
        e(page.locator("[data-hp-current]")).to_have_text("No current updates.")
        page.get_by_role("link",name="Back to practice Messages").click()
        assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
        assert not errors,errors
        assert not requests,requests
        print(f"PASS {width}: empty state, focus, dates and status counts, withdrawal, no revival or live writes")
        page.close()
