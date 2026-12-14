"""Private Messages: reference layout and browser-local workflow regression."""
import os
from pathlib import Path
src=Path(__file__).with_name("check_preview.py").resolve()
ns={"__file__":str(src)}
exec(compile(src.read_text().split("with sync_playwright() as pw:",1)[0],str(src),"exec"),ns)
e=ns["expect"]
ns["ORIGIN"]="https://huhperks.test/"
artifacts=os.environ.get("HUHPERKS_QA_ARTIFACTS")
if artifacts: Path(artifacts).mkdir(parents=True,exist_ok=True)
with ns["sync_playwright"]() as pw:
    browser=pw.chromium.launch(executable_path=os.environ.get("CHROMIUM_PATH"),args=["--no-sandbox","--disable-gpu"])
    for width,height in ((320,700),(390,844),(1191,854),(1440,900)):
        page=browser.new_page(viewport={"width":width,"height":height},is_mobile=width<800,has_touch=width<800)
        errors=[];nondoc=[]
        page.on("pageerror",lambda exc:errors.append(str(exc)))
        page.on("request",lambda req:nondoc.append(req.url) if req.method!="GET" or "/api/" in req.url else None)
        page.route(ns["ORIGIN"]+"**",ns["serve"])
        page.goto(ns["ORIGIN"]+"#dashboard/messages")
        e(page.get_by_role("heading",name="New message")).to_be_visible()
        msg=page.locator("#hp-campaign-form")
        e(msg.locator('.hp-compose-practice')).to_have_text('Practice only')
        e(msg.locator('.hp-compose-extras')).to_be_hidden()
        e(page.locator('#hp-compose-recipients')).to_have_text('3 recipients')
        e(page.locator('#hp-compose-length')).to_have_text('0 / 180')
        birthday=page.locator("[data-hp-auto=birthday]")
        limits=page.locator(".hp-message-limits")
        if width>=701:
            composer=msg.bounding_box()
            lock=page.locator(".hp-campaign-phone").bounding_box()
            note=page.locator(".hp-campaign-phone .desk-lock>section").bounding_box()
            action=msg.get_by_role("button",name="Queue test only").bounding_box()
            assert abs(composer["height"]-lock["height"])<=5,(composer,lock)
            assert note["y"]+note["height"]<=height and action["y"]+action["height"]<=height,(note,action)
            start_size=lock["height"]
            msg.get_by_role("button",name="Schedule").click()
            assert page.locator(".hp-campaign-phone").bounding_box()["height"]==start_size
            msg.get_by_role("button",name="Schedule").click()
        e(page.locator("[data-hp-audience=all] span")).to_have_text("3")
        tiles=page.locator(".hp-message-auto")
        assert tiles.count()==3
        boxes=[tiles.nth(i).bounding_box() for i in range(3)]
        assert (len({int(b["y"]) for b in boxes})==1)==(width>=850),boxes
        page.get_by_role("button",name="Not seen in a month").click()
        e(page.locator("#hp-campaign-aud")).to_contain_text("1 opted-in fictional members · 1 opted-out excluded")
        page.get_by_role("button",name="Welcome",exact=True).click()
        e(page.locator("#hp-campaign-title")).to_have_text("Glad you joined")
        msg.get_by_role("button",name="Add an offer").click()
        e(msg.get_by_label("Offer expiry (optional)")).to_be_visible()
        msg.get_by_role("button",name="Remove offer",exact=True).click()
        msg.get_by_role("button",name="Schedule").click()
        e(msg.get_by_label("Scheduled time")).to_be_visible()
        e(msg.locator("input[name=delivery]")).to_have_value("later")
        e(page.locator('#hp-compose-preview-time')).to_have_text('Scheduled')
        e(msg.get_by_label("Simulate delivery")).to_have_count(0)
        msg.get_by_role("button",name="Schedule").click()
        e(page.locator('#hp-compose-preview-time')).to_have_text('now')
        birthday.get_by_role("checkbox").check()
        birthday.get_by_label("Message").fill("A birthday coffee for you, Ram.")
        birthday.get_by_label("Bonus stamps").fill("2")
        birthday.get_by_role("button",name="Save automation draft").click()
        e(birthday.get_by_role("status")).to_contain_text("No message is scheduled")
        limits.get_by_label("Quiet from").fill("20:00")
        weekly=limits.locator("select[name=weekly]")
        weekly.select_option("2",force=True)
        limits.get_by_role("button",name="Save limits").click()
        e(limits.get_by_role("status")).to_contain_text("Limits saved for practice")
        page.reload()
        e(birthday.get_by_role("checkbox")).to_be_checked()
        e(birthday.get_by_label("Bonus stamps")).to_have_value("2")
        e(birthday.get_by_label("Message")).to_have_value("A birthday coffee for you, Ram.")
        e(limits.get_by_label("Quiet from")).to_have_value("20:00")
        e(weekly).to_have_value("2")
        birthday.get_by_role("button",name="Load in composer").click()
        e(page.locator("#hp-campaign-text")).to_have_text("A birthday coffee for you, Ram.")
        msg.get_by_role("button",name="Queue test only").click()
        e(page.locator(".hp-campaign-history")).to_contain_text("A birthday coffee for you, Ram.")
        assert not errors,errors
        assert not nondoc,nondoc
        assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
        if artifacts:
            page.evaluate("document.activeElement?.blur(); window.scrollTo(0,0)")
            page.screenshot(path=f"{artifacts}/messages-{width}.png",full_page=True,animations="disabled")
        if width==1191:
            if not msg.get_by_label("Title",exact=True).is_visible():
                msg.get_by_role("button",name="Edit title" if msg.get_by_role("button",name="Edit title").is_visible() else "Add title").click()
            msg.get_by_label("Title",exact=True).fill("Tuesday sample offer")
            msg.get_by_role("textbox",name="Message",exact=True).fill("An extra practice note.")
            msg.get_by_role("button",name="Schedule").click()
            future=page.evaluate("() => {let d=new Date();d.setDate(d.getDate()+2);d.setHours(12,0,0,0);d=new Date(d-d.getTimezoneOffset()*60000);return d.toISOString().slice(0,16)}")
            msg.get_by_label("Scheduled time").fill(future)
            msg.get_by_role("button",name="Queue scheduled test").click()
            row=page.locator(".hp-campaign-history").get_by_role("listitem").filter(has_text="Tuesday sample offer")
            e(row.locator(".hp-wallet-history-state")).to_have_text("Scheduled")
            e(page.locator("#hp-campaign-feedback")).to_contain_text("Nothing was sent")
            assert not nondoc,nondoc
        print(f"PASS {width}px: responsive panels, audience, preview, offer/schedule, birthday save/reload, quiet limits, practice queue without network",flush=True)
        page.close()
