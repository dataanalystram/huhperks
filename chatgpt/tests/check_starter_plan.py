"""Browser fixtures for the no-charge Ireland Starter preview."""
import os
from pathlib import Path
src=Path(__file__).with_name("check_preview.py")
ns={"__file__":str(src.resolve())}
exec(compile(src.read_text().split("with sync_playwright() as pw:",1)[0],str(src),"exec"),ns)
with ns["sync_playwright"]() as pw:
    browser=pw.chromium.launch(executable_path=os.environ.get("CHROMIUM_PATH"),args=["--no-sandbox","--disable-gpu"])
    for width,height in [(320,700),(390,844),(1191,854),(1440,900)]:
        page=browser.new_page(viewport={"width":width,"height":height},reduced_motion="reduce")
        sent=[];errors=[]
        page.on("pageerror",lambda e:errors.append(str(e)))
        def route(r):
            if r.request.method!="GET" or not r.request.url.startswith(ns["ORIGIN"]) or "/api/" in r.request.url:
                sent.append((r.request.method,r.request.url));return r.abort()
            return ns["serve"](r)
        page.route("**/*",route)
        ns["go"](page,"today")
        meter=page.locator("[data-starter-usage]")
        expect=ns["expect"]
        expect(meter).to_contain_text("0 of 100 practice visits")
        vals=page.evaluate("""() => {
            const now=new Date().toISOString();
            const seeds=[{type:'join',id:'ram',time:now,welcomeStamp:1},{type:'bonus',id:'ram',time:now},
                {type:'stamp',id:'ram',time:now,serial:300,quantity:3,void:true},
                {type:'stamp',id:'ram',time:now,serial:400},{type:'void',id:'ram',time:now,serial:400},
                {type:'stamp',id:'ram',time:now,serial:1},{type:'checkout',id:'ram',time:now,serial:14}];
            const events=Array.from({length:94},(_,i)=>({type:'stamp',id:'ram',time:now,serial:i+1,quantity:i===0?3:1})).concat(seeds);
            localStorage.setItem('huhperks-merchant-v1',JSON.stringify({id:'ram',members:{ram:{visits:94,balance:2,cycle:1,redeemed:false}},sequence:501,events,config:{}}));
            return [hpStarterUsage({events}).visits,hpStarterUsage({events:[{type:'stamp'}]}).visits];
        }""")
        assert vals==[94,1], vals
        page.reload()
        expect(meter).to_have_attribute("data-usage-state","near")
        expect(meter).to_contain_text("6 included practice visits remaining")
        expect(meter.locator("progress")).to_have_attribute("value","94")
        assert page.evaluate("document.documentElement.scrollWidth <= innerWidth+1"),width
        meter.get_by_role("link",name="See plans").click()
        expect(page.get_by_role("heading",name="Plan & billing")).to_be_visible()
        expect(page.locator(".hp-plan-studio")).to_contain_text("€29")
        heading=page.get_by_role("heading",name="Unlimited",exact=True)
        expect(heading).to_have_css("color","rgb(247, 249, 238)")
        expect(heading.locator("..")).to_have_css("background-color","rgb(23, 38, 61)")
        expect(page.get_by_role("heading",name="Starter",exact=True)).to_have_css("color","rgb(23, 38, 61)")
        expect(page.locator(".hp-starter-plan-head")).to_have_css("background-color","rgba(0, 0, 0, 0)")
        expect(page.locator(".hp-plan-studio")).to_contain_text("€0 charged")
        expect(meter).to_contain_text("94 of 100")
        page.get_by_text("What counts towards Starter?",exact=True).click()
        rules=page.get_by_text("One confirmed paid checkout",exact=False)
        expect(rules).to_be_visible()
        expect(rules).to_have_css("color","rgb(52, 68, 92)")
        expect(page.locator(".hp-allowance-ticket .hp-starter-meter-label b")).to_have_text("94")
        assert page.evaluate("document.documentElement.scrollWidth <= innerWidth+1"),width
        assert page.locator(".hp-plan-studio form").count()==0
        page.evaluate("""() => {
            const d=JSON.parse(localStorage.getItem('huhperks-merchant-v1'));
            const at=new Date().toISOString();
            for(let i=95;i<=102;i++)d.events.push({type:'stamp',id:'ram',time:at,serial:i});
            localStorage.setItem('huhperks-merchant-v1',JSON.stringify(d));
        }""")
        page.reload()
        expect(meter).to_contain_text("102 of 100 practice visits")
        expect(meter).to_have_attribute("data-usage-state","full")
        expect(meter.locator("progress")).to_have_attribute("value","100")
        expect(meter).to_contain_text("Practice continues with no charge")
        page.get_by_role("link",name="Try the counter").click()
        expect(page.locator('[data-desk-page="counter"]')).to_be_visible()
        if width==1191:
            page.goto(ns["ORIGIN"]+"#dashboard/customer/ram")
            page.get_by_role("button",name="Review 3 stamps").click()
            page.get_by_role("button",name="Cancel",exact=True).click()
            page.goto(ns["ORIGIN"]+"#dashboard/today")
            expect(meter).to_contain_text("102 of 100")
            page.goto(ns["ORIGIN"]+"#dashboard/customer/ram")
            page.get_by_role("button",name="Review 2 stamps").click()
            page.get_by_role("button",name="Confirm paid visit").click()
            page.goto(ns["ORIGIN"]+"#dashboard/today")
            expect(meter).to_contain_text("103 of 100")
            page.get_by_role("link",name="Open counter",exact=True).click()
            page.get_by_role("button",name="Undo last stamp").click()
            page.goto(ns["ORIGIN"]+"#dashboard/today")
            expect(meter).to_contain_text("102 of 100")
        assert not errors,errors
        assert not sent,sent
        page.close()
        print(f"PASS Starter and Plan & billing: {width}×{height}",flush=True)
