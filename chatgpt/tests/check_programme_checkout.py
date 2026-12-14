"""Private programme checkout: status, positive and blocked actions, history, and reset."""
from pathlib import Path
import os
src=Path(__file__).with_name('check_preview.py').resolve()
ns={'__file__':str(src)}
exec(compile(src.read_text().split('with sync_playwright() as pw:',1)[0],str(src),'exec'),ns)
expect=ns['expect']
origin=ns['ORIGIN']
with ns['sync_playwright']() as pw:
    browser=pw.chromium.launch(executable_path=os.environ.get('CHROMIUM_PATH'),args=['--no-sandbox','--disable-gpu'])
    for width,height in ((320,700),(390,844),(1191,854),(1440,900)):
        p=browser.new_page(viewport={'width':width,'height':height},is_mobile=width<500,has_touch=width<500,reduced_motion='reduce')
        errors=[];writes=[]
        p.on('pageerror',lambda e: errors.append(str(e)))
        p.on('request',lambda r: writes.append(r.url) if r.method!='GET' or '/api/' in r.url else None)
        p.route(origin+'**',ns['serve'])
        for kind,initial in (('points','0'),('prepaid','€0.00'),('membership','Not started'),('pack','Not issued'),
            ('coupon','Not issued'),('levels','Starter'),('challenge','0 / 30'),('wheel','0 / 6')):
            p.goto(origin+'#dashboard/program/'+kind)
            p.locator('[data-programme-try]').click()
            box=p.get_by_role('region',name='Sample checkout')
            expect(box).to_be_visible()
            balance=box.locator('[data-checkout-value]')
            result=box.locator('#programme-result')
            receipt=box.locator('[data-checkout-receipt-label]')
            log=box.locator('[data-checkout-history]')
            expect(balance).to_have_text(initial)
            expect(p.locator('#programme-balance')).to_have_text(initial)
            expect(log).to_be_hidden()
            def act(a): box.locator('[data-programme-action='+a+']').click()
            def verify(a,value,msg,blocked=False):
                act(a)
                expect(balance).to_have_text(value)
                expect(result).to_contain_text(msg)
                expect(receipt).to_have_text('Not applied' if blocked else 'Latest result')
            if kind=='points':
                verify('redeem','0','Not enough points',True)
                for i in range(1,7): verify('earn',str(125*i),'Earned 125 points')
                expect(log).not_to_have_attribute('open','')
                log.locator('summary').click()
                expect(log.locator('li')).to_have_count(1)
                expect(log.locator('li')).to_contain_text('×6')
                verify('redeem','550','Free coffee')
            elif kind=='prepaid':
                verify('spend','€0.00','Not enough balance',True)
                verify('topup','€22.00','€20.00 paid credit')
                box.locator('[data-programme-preset=sale]').click()
                verify('spend','€14.00','New balance €14.00')
                expect(box.locator('[data-checkout-title]')).to_have_text('Paid credit €14.00')
                expect(box.locator('[data-checkout-description]')).to_have_text('Bonus credit €0.00')
            elif kind=='membership':
                verify('visit','Not started','Start a sample membership',True)
                verify('activate','4','Membership started')
                verify('visit','3','One visit used')
                verify('renew','4','renewed')
            elif kind=='pack':
                verify('buy','10','pack issued')
                verify('visit','9','9 remaining')
                box.locator('#programme-days').fill('90')
                verify('time','Expired','expired')
                verify('visit','Expired','No visit was deducted',True)
            elif kind=='coupon':
                verify('issue','Ready','coupon issued')
                box.locator('#programme-amount').fill('5')
                verify('redeem','Ready','at least €10',True)
                box.locator('#programme-amount').fill('20')
                verify('redeem','Redeemed','€16.00')
                verify('redeem','Redeemed','No discount applied',True)
            elif kind=='levels':
                for i in range(1,9):act('visit')
                expect(balance).to_have_text('VIP')
                log.locator('summary').click()
                expect(log.locator('li')).to_have_count(5)
                log.get_by_role('button',name='Older').click()
                expect(log.locator('[data-checkout-history-page]')).to_have_text('Page 2 of 2')
                expect(log.locator('li')).to_have_count(3)
            elif kind=='challenge':
                verify('scan','0 / 30','counts after 60')
                verify('scan','0 / 30','already has',True)
                verify('settle','1 / 30','Day 1 counted')
                verify('time','1 / 30','Sample day 2')
            elif kind=='wheel':
                verify('reveal','0 / 6','not full',True)
                for i in range(1,7):act('stamp')
                expect(box.locator('.is-checkout-next')).to_have_attribute('data-programme-action','reveal')
                verify('reveal','0 / 6','No prize was issued')
            expect(p.locator('#programme-balance')).to_be_visible()
            assert p.evaluate('document.documentElement.scrollWidth <= innerWidth'),(width,kind)
            box.get_by_role('button',name='Reset sample').click()
            expect(balance).to_have_text(initial)
            expect(p.locator('#programme-balance')).to_have_text(initial)
            expect(log).to_be_hidden()
            expect(box.locator('[data-checkout-receipt-label]')).to_have_text('Ready to try')
        # Reproduce the annotated Points-per-visit state through the setup flow.
        p.goto(origin+'#dashboard/program/points/setup')
        p.get_by_role('button',name='The same every visit').click()
        setup=p.locator('#programme-setup')
        setup.get_by_role('button',name='Next: Rewards',exact=True).click()
        setup.get_by_role('button',name='Next: Review',exact=True).click()
        setup.get_by_role('button',name='Keep this practice card').click()
        p.locator('[data-programme-try]').click()
        box=p.get_by_role('region',name='Sample checkout')
        expect(box.get_by_label('Sample spend (€)')).to_be_hidden()
        for i in range(15):box.get_by_role('button',name='Record sample paid visit').click()
        expect(box.locator('[data-checkout-value]')).to_have_text('150')
        expect(box.locator('[data-checkout-description]')).to_have_text('50 points to go')
        box.locator('[data-checkout-history] summary').click()
        expect(box.locator('#programme-history li')).to_have_count(1)
        expect(box.locator('#programme-history li')).to_contain_text('×15')
        expect(p.locator('#programme-balance')).to_have_text('150')
        assert not errors,errors
        assert not writes,writes
        print(f'PASS {width}×{height}: eight sample checkouts; balance, guardrails, history, reset, no writes',flush=True)
        p.close()
