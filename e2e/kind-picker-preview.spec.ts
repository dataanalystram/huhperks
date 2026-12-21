import { expect,test } from '@playwright/test';
import { seedShop,signIn } from './v2-seed';

const kinds = [
  ['stamps','Stamps'],['challenge','Challenge'],['spin','Spin to win'],['points','Points'],['levels','Levels'],
  ['prepaid','Prepaid'],['membership','Membership'],['visit_pack','Visit pack'],['coupon','Coupon'],
] as const;
const normalise = (s:string) => s.trim().replace(/\s*\/\s*/g,'/');

test('Original carousel shows the correct previews for all nine card kinds',async ({page,context}, info)=>{
  test.setTimeout(120_000);
  await page.emulateMedia({reducedMotion:'reduce'});
  if(info.project.name==='iphone') await page.setViewportSize({width:320,height:700});
  const shop = await seedShop({ customers: [{ name: 'Actual Test Member', visits: 1 }] });
  const memberCalls: string[] = [];
  page.on('request', request => { if (/\/members(?:\?|$)/.test(request.url())) memberCalls.push(request.url()); });
  await shop.api.call('PUT',`/api/t/${shop.tid}/settings/money`,{value:{currency:'GBP'}});
  await signIn(context,shop.api);
  const base=`/api/t/${shop.tid}/program`, original=(await shop.api.call('GET',base)).program.revision.id;
  const gallery=page.getByRole('region',{name:'Card type carousel'});
  const mid=gallery.locator('button.studio-kind-pass[data-position="0"]');
  const scene=gallery.locator('.studio-kind-scene');
  await page.goto('/app/card/design/kind');
  await expect(gallery.getByRole('group',{name:'Wallet preview'})).toHaveCount(0);
  await gallery.getByRole('button',{name:'Preview Stamps',exact:true}).press('ArrowRight');
  await expect(mid).toHaveAttribute('aria-label','Preview Challenge');
  await expect(mid).toBeFocused();
  for(const [kind,name] of kinds){
    await gallery.getByRole('button',{name:name+' card',exact:true}).click();
    const face=mid.locator('.kind-pass-face');
    await expect(mid).toHaveAttribute('aria-label','Preview '+name);
    await expect(face.locator('.kind-demo-code svg')).toHaveCount(1);
    expect(await page.evaluate(()=>document.documentElement.scrollWidth-innerWidth)).toBeLessThanOrEqual(1);
    await expect.poll(async ()=>{
      const f=await face.boundingBox(), s=await scene.boundingBox();
      return Boolean(f && s && f.x >= s.x-1 && f.y >= s.y-1 && f.x+f.width <= s.x+s.width+1 && f.y+f.height <= s.y+s.height+1 && Math.abs(f.width / f.height - .747) < .02);
    }).toBe(true);
    const usesHeadline = ['levels','prepaid','membership'].includes(kind);
    const thumbnail=normalise(await face.locator(usesHeadline?'[data-kind-balance]':'.kind-pass-head > span:last-child b').innerText());
    await expect(face.locator('.kind-art-values > span:last-child strong')).toHaveText('Aoife Murphy');
    await expect(face).not.toContainText('Actual Test Member');
    if (usesHeadline) {
      await expect(face.locator('.kind-pass-head > span:last-child b')).toHaveCount(0);
      await expect(face.locator('.kind-member-motif')).toHaveCount(0);
      await expect(face.locator('.hp-preview-meter')).toHaveCount(kind==='prepaid'?0:1);
    }
    const layout = await face.evaluate(el=>{
      const details=el.querySelector('.kind-art-values')!.getBoundingClientRect();
      const perk=el.querySelector('.kind-art-values > span:first-child')!.getBoundingClientRect();
      const member=el.querySelector('.kind-art-values > span:last-child')!.getBoundingClientRect();
      const qr=el.querySelector('.kind-demo-code')!.getBoundingClientRect();
      return { clear: details.bottom <= qr.top+1, priority: perk.width > member.width };
    });
    expect(layout).toEqual({clear:true,priority:true});
    if(kind==='points') {
      await expect(face.locator('.kind-art-values')).toContainText('Next reward');
      await expect(face.locator('.kind-points-balance')).toHaveText('35 points');
      await expect(face.locator('.kind-points-caption')).toHaveText('15 to A free coffee');
      await expect(face.locator('.kind-points-track')).toHaveCSS('--kind-points-progress','23.33%');
      await expect(face.locator('.kind-points-mark')).toHaveCount(2);
      await expect(face.locator('[data-points-cost="50"]')).toHaveCSS('--kind-points-stop','33.33%');
      await expect(face.locator('.kind-member-motif')).toHaveCount(0);
      const track=face.locator('.kind-points-track');
      expect(await track.evaluate(el=>el.getBoundingClientRect().bottom
        < el.closest('.kind-pass-face')!.querySelector('.kind-art-values')!.getBoundingClientRect().top)).toBe(true);
    } else {
      await expect(face.locator('.kind-points-track')).toHaveCount(0);
    }
    if(kind==='levels') await expect(face.locator('.kind-art-values')).toContainText('Your perk');
    if(kind==='prepaid') expect(thumbnail).toMatch(/^£/);
    if(kind==='membership') await expect(face.locator('.kind-art-values')).toContainText(/Renews\s*\d+ /i);
    if(kind==='visit_pack') await expect(face.locator('.kind-art-values')).toContainText(/Valid until\s*\d+ /i);
    if(kind==='coupon') {
      await expect(face.locator('.kind-member-signal')).toContainText(/20% off your next visit/i);
      await expect(face.locator('.kind-art-values')).toContainText('Valid until');
      await expect(face.locator('.kind-coupon-strip .kind-points-caption')).toContainText(/Show this card by \d+ \w+/);
    }
    if(info.project.name==='desktop' && ['coupon','visit_pack','points','levels'].includes(kind)) {
      await scene.screenshot({path:info.outputPath(kind+'.png')});
    }
    await gallery.getByRole('button',{name:kind==='stamps'?'Keep this card':'Use this card',exact:true}).click();
    await expect(page).toHaveURL(new RegExp(`/app/card/setup/${kind}/`));
    const editor=page.getByRole('complementary',{name:'Live preview'});
    for(const wallet of ['Apple','Google']){
      await editor.getByRole('button',{name:wallet+' Wallet',exact:true}).click();
      const f=editor.locator('.studio-wallet-preview');
      await expect(f).toHaveAttribute('data-device',wallet==='Apple'?'apple':'android');
      const score=f.locator(kind==='stamps'?'.studio-score':'#programme-balance');
      await expect(f.getByText('Aoife Murphy',{exact:true})).toBeAttached();
      await expect(f).not.toContainText('Actual Test Member');
      await expect(f).not.toContainText(shop.members[0]!.code);
      if(usesHeadline) {
        await expect(f.locator('.programme-ledger #programme-balance')).toHaveCount(1);
        await expect(f.locator('.studio-pass-head .studio-balance')).toHaveCount(0);
        await expect(f.locator('.programme-ledger .hp-preview-meter')).toHaveCount(kind==='prepaid'?0:1);
        await expect(f.locator('#programme-card-note dd').last()).toHaveText('Aoife Murphy');
      }
      const compare=thumbnail;
      await expect.poll(async()=>normalise(await score.innerText())).toBe(compare);
    }
    await page.goto('/app/card/design/kind');
  }
  expect(memberCalls).toEqual([]);
  const actual = await shop.api.call('POST', '/api/public/card', { cardToken: shop.members[0]!.token });
  expect(actual.card.firstName).toBe('Actual Test Member');
  const after=(await shop.api.call('GET',base)).program.revision;
  expect(after.id).toBe(original);
  expect(after.kind).toBe('stamps');
});

test('A saved coupon uses its full offer and actual validity in the original face',async ({page,context})=>{
  const offer='20% off breakfast before 11 am';
  const shop=await seedShop({kind:'coupon',config:{offer,days:null,smallPrint:'Weekdays only'}});
  await signIn(context,shop.api);
  await page.goto('/app/card/design/kind');
  const face=page.locator('button.studio-kind-pass[data-position="0"] .kind-pass-face');
  await expect(face.locator('.kind-member-signal b')).toHaveText(offer);
  await expect(face.locator('.kind-art-values')).toContainText('No end date');
  await expect(face).not.toContainText('31 Jan');
  await page.getByRole('button',{name:'Keep this card',exact:true}).click();
  await expect(page.getByRole('textbox',{name:'Or write your own',exact:true})).toHaveValue(offer);
});

test('Challenge Ring keeps timing outside the artwork and text clear of the ring', async ({page,context}) => {
  for (const delay of [0,60]) {
    const shop = await seedShop({kind:'challenge',config:{layout:'ring',days:30,reward:'Ｗ'.repeat(39),countAfterMinutes:delay}});
    await signIn(context,shop.api);
    await page.goto('/app/card/design/kind');
    const card = page.locator('.studio-kind-pass[data-position="0"] .kind-pass-face');
    const ring = card.locator('svg.challenge-art[data-challenge-layout="ring"]');
    await expect(ring).toBeVisible();
    await page.evaluate(() => document.fonts.ready.then(() => undefined));
    const gap = await ring.evaluate(svg => {
      const firstMark = Math.min(...Array.from(svg.querySelectorAll('rect[data-day]'), el => el.getBoundingClientRect().left));
      const lastText = Math.max(...Array.from(svg.querySelectorAll('text[x="23"], text[x="25"]'), el => el.getBoundingClientRect().right));
      return firstMark - lastText;
    });
    expect(gap).toBeGreaterThan(3);
    await expect(ring).not.toContainText(/counts at|sample scan/i);
    await expect(ring).toContainText('Day 12');
    await expect(card.locator('.kind-art-values > span:first-child')).toContainText(delay === 0 ? 'Counts at the scan' : 'Counts at 7:05 am');
  }
});
