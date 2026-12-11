# Fourth Visit — UX research (read-only) — 11 Dec 2026

## PHASE A — signed out

### Screen: Home / marketing landing
- URL: https://fourthvisit.com/
- Title: "Fourth Visit: the stamp card in Apple Wallet and Google Wallet"
- Nav: logo -> /, How it works (#), Make your card (#), Card types (#), Pricing (#), FAQ (#), **Sign in** -> /login, **Start free** -> /signup, "Open menu" button (collapsed, mobile/menu toggle)
- Hero: eyebrow "Stamp cards for Apple Wallet and Google Wallet"; H1 "Turn now and then into again and again."; subcopy; CTAs **Start free** (/signup) + **See how it works** (#); trust bullets "100 stamps free / No card needed / Ready in minutes"; secondary link "We'll design your card for free" -> /design
- Hero visual: phone illustration of a Wallet pass ("Northside Coffee STAMPS 4/8 … Reward A free flat white … TO GO 4 to go … MEMBER Ana R. Q7K2ZD") animating into Wallet app.
- Section "A loyalty pass that brings them back" — 5-item tablist (buttons: Loyalty stamp card, Lock screen messages, Nearby reminders, More Google reviews, Bring a friend) each switching an illustrative image + "n of 5" counter + heading + copy.
- Section "How it works" — 4 numbered steps: Scan or tap / Join / Save / Come back.
- **Card maker** (id design-title, "Your shop, on their phone."), copy: "Say what you sell and pick a color. The card on the right is the one your customers will carry."
  - Field "What do you sell?" (text input, prefilled "Café") + Examples chips: Café, Barber, Bakery, Nails, Lashes, Gym, Florist, Pet grooming
  - Field "Shop name" (prefilled "Northside Coffee")
  - "Card color" radio group: Black (selected), Navy, Plum, Forest, Brick, Sand, Blush, Sage
  - Field "The reward" (prefilled "A free coffee") + text "after 8 stamps"
  - Live preview = a Wallet-style pass: shop name, "Stamps 3/8", stamp graphic, 8 clickable slot buttons ("Slot 1 filled" … "Slot 8"), Reward, "To go 5 to go", Member "Ana R.", code "Q7K2ZD"
  - Button "Add a stamp" + counter "3 of 8"
  - CTA link **"Start with this card"** -> /signup (with query params) and reassurance line "You can add your logo next."
- Section "Eight kinds of card": carousel with Previous/Next card type buttons (Prev disabled at start), 8 cards: Stamps, Spin to win, Points, Levels, Prepaid, Membership, Visit pack, Coupon — each a Wallet pass mock + "n of 8"; link **Compare all eight cards** -> /cards
- Section "The dashboard": 4 demo KPI tiles (New regulars 38, Brought back $4,860, Visits 1,214, Rewards 96) with caption "Example numbers for a demo shop over 30 days. Yours fill in from your first stamp."
- Section "The counter kit": Counter poster / Tap stand / Counter station photos; "Order a tap stand" -> mailto:hello@fourthvisit.com
- Section Pricing: "One plan. Everything in it." $29 a month; Start free -> /signup; "Your first 100 stamps are free, with no card needed…"; 10 included bullets; note "Prices are in US dollars. Dodo Payments handles the payment and any sales tax or VAT."
- Section FAQ: 8 <details> disclosure triangles (first expanded).
- Final CTA: Start free (/signup), See pricing (/pricing).
- Footer: Product links (How it works, Make your card, Card types, Pricing, FAQ, All features -> /features), Account links, etc.
### Phase A — card maker interaction test (desktop ~1280px viewport)
Screen: "Make your card" card maker, in-page section id `design-title` on https://fourthvisit.com/ (no dedicated URL; nav link scrolls to it)

Observed behaviour (all reversible, nothing submitted):
- Example chips are **preset packs**, not just labels. Clicking **Barber** rewrote *three* inputs at once: What do you sell? → "Barber", Shop name → "Fade & Co Barbers", The reward → "A free haircut", AND changed the stamp-card icon (coffee cup → scissors), the accent colour (lime → pink) and the stamp total (8 → 10), with "after 10 stamps" updating beside the reward field.
- **Card color** is a single-select radio row of 8 named swatches (Black, Navy, Plum, Forest, Brick, Sand, Blush, Sage); selected swatch shows a tick. Changing it recolours the pass background and label colours live.
- Free typing in **Shop name** ("Huh Coffee House") and **The reward** ("A free espresso and a pastry") streams straight into the preview pass.
- **Add a stamp** increments the stamp count in preview (3→4→5…) and the "n of 8" caption; the **8/10 slot circles are individually clickable buttons** ("Slot 6" → "Slot 6 filled") — clicking a slot fills it. Filling is one-way in the UI: no un-fill control was found.
- "To go" recomputes automatically (5 to go → 4 to go).
- Preview pass is a faithful Apple Wallet pass: logo tile with initials, shop name, STAMPS n/m, stamp circles, REWARD / TO GO / MEMBER fields, member name "Ana R.", and a QR code with a rotating code label (Q7K2ZD).
- Only CTA in the maker: **Start with this card** → https://fourthvisit.com/signup (link carries query params; full query string truncated in the accessibility tree, so the exact parameter names are **unverified**), plus reassurance microcopy "You can add your logo next."
- Card-type carousel ("Eight kinds of card"): Previous/Next are circular black arrow buttons scrolling a horizontal snap strip of 8 pass mocks; Previous is disabled at the first card and enables after Next is pressed; each card keeps its own "n OF 8" counter. Link **Compare all eight cards** → /cards.
- "What your card does" is a 5-tab horizontal snap carousel (Stamp card / Messages / Nearby / Google reviews / Bring a friend); clicking a tab label scrolls that panel to centre, underlines the tab, dims the off-centre panels, and swaps a phone mock (lock-screen notifications, map with geofence, Google review sheet, invite-link back of card).
- FAQ uses native `<details>` disclosure triangles; multiple answers can be open at once; + rotates to ×. Answers reveal real detail, e.g. rotating 20-second stamp codes, one stamp per visit, and regional pricing (₹999/month or ₹9,999/year in India).
### Phase A — /signup wizard (signed out, desktop width)
URL: https://fourthvisit.com/signup — title "Make your loyalty card · Fourth Visit". One-page wizard, **no URL change between steps** (single route, step state in memory). Persistent right-hand **live "Your card" preview** on every step. Back button top-left on every step after the first.

Steps walked (all reversible, nothing submitted):
1. **WHICH CARD DO YOU WANT?** — 3-D coverflow carousel of the 8 card types; buttons "Card before" / "Choose this card" (green) / "Next card"; caption names type + one-line description; footer "Already have a card with us? Sign in" → /login. *No form at all on step 1.*
2. **What kind of place do you run?** ("Your card changes to match.") — vertical scroll-wheel `list box` picker, 11 options (Barber, Hair salon, Nails, Beauty or lashes, Café, Bakery, …, Florist, Pet groomer, Something else) + a contextual stock photo. Selecting **Nails** re-parameterised the card: 6 stamps, reward "A free gel upgrade", blush palette, nail-polish stamp icon.
3. **What is it called?** — Business name input with a *contextual placeholder* ("Lumen Nails" for Nails); **Next is disabled until it is filled**; typed name appears instantly in the preview header.
4. **What should the card do for you?** — 6 outcome-framed buttons (Bring customers back more often / Get them to spend more each visit / Sell visit packs upfront / Reward my best customers / Get new customers through their friends / Fill my quiet days); tapping one advances with no Next button.
5. **How many stamps fill the card?** — slider 4–12 with big numeric readout and *adaptive advice copy* ("A short card. Good when people come every few weeks." → at 10: "A long card. Good when people come every few days."); preview re-lays the stamp grid and recomputes "to go".
6. **What do they get when it's full?** — 3 suggested reward buttons + "Or write your own" field; subtitle echoes the chosen stamp count and says "You can change it later."
7. **A small gift on the way?** — Yes/No; **Yes reveals** "What is the gift?" (placeholder "A free top coat") + "At which stamp?" slider (2–9) reading "5 of 10, the middle"; preview jumps to the milestone stamp and shows a gift badge.
8. **Make it look like yours.** — Colour radio row (same 8 palettes) + optional logo upload ("A PNG or JPG. It goes on every stamp. You can add it later too.").
9. **Where is Lumen Nails?** (interpolates the business name into the heading) — address combo box, placeholder "Start typing the street or shop name"; typing shows no autocomplete list but reveals reassurance line "Saved as you typed it. You set its point on the map later, under Locations." and **Skip this** button. Preview swaps to a lock-screen proximity mock.
10. **What should it say when they walk by?** — 4 tone options (Changes with their card / An invitation / A reminder / Write my own); Write my own reveals a field with counter "120 letters left. iPhones show your words; Google Wallet shows its own." Final CTA **Make my card**.
11. **Designing your card…** — animated progress screen; checklist ticks off the chosen settings one by one ("Forest, from edge to edge", "Lumen Nails", "10 stamps, with a gift at stamp 5", "A free gel upgrade", "The code your staff scan") while the card draws itself; resolves to **"Here it is."**
12. **Your card is ready. Where should we keep it?** — **the registration gate, at the very end**: Your email / Your name / Choose a password (min 8) + **Save my card**, plus "By creating an account you agree to the terms of service and privacy policy. Your first 100 stamps are free, and no bank card is needed." Preview card stays on screen. **NOT submitted — account not created.** No Google/Apple sign-up button here, only email+password.

Friction / notes: no step counter or progress bar anywhere; no URL per step so a refresh likely restarts the wizard (**unverified**); email/password only, no SSO; the wizard never asks for a card type that fits the chosen goal (goal step does not visibly change the card); long reward strings clip in the pass.


---

# PHASE B — signed in (read-only)

**Sign-in:** https://fourthvisit.com/login — split-screen (left marketing panel, right form), email + password fields, "Forgot" link, "Make your card" link to /signup, **no Google/Apple SSO on sign-in**. Filled via saved secret. Submit → redirect to **https://fourthvisit.com/app**. No MFA, no "welcome" interstitial, no onboarding re-tour for an existing account. Account name shown as "ram".

## Persistent app chrome (all /app/* screens)
- Top nav (desktop, ~6 items): **ram** (logo/home → /app), Today /app, Customers /app/customers, Messages /app/campaigns, Card /app/card, Shop /app/shop. Active item underlined.
- Bright accent button top-right: **Stamp a card** → /app/staff? no → **/app/stamp** (staff stamping tool, in main nav for the owner).
- Sticky mobile FAB "Stamp a card" (link present in tree at all widths).
- No settings/billing item in nav — discoverability of Settings/Billing depends on Shop/account pages (checked later).

## /app — "Dashboard" (Today)
Bento grid, all tiles are links:
- Greeting "Good afternoon, ram" (time-of-day greeting).
- Live activity line: "ram prasad got stamp 2 of 8" (most recent event, no empty state seen since account has data).
- Giant **join QR** tile with **Share it** (button label changes to **"Link copied"**, a status node appears — inline clipboard feedback, no toast) and **Print it** → /app/poster.
- "In today 1" tile → /app/customers.
- Card mock tile → /app/card.
- "7 days / 2" mini sparkline tile → /app/numbers.
- "Stamp a card" tile → /app/stamp.
Friction: no obvious Settings/Account entry point from the dashboard.

## /app/card — "Your card" (hub)
Header states real usage: "1 person has it, 1 in their Wallet." (live distribution stat). Tiles → /app/card/design ("Change your card"), /app/programs ("What they earn": 8 stamps then a free coffee), /app/reward ("When it is full": "Lena, you did it!"), /app/join-page (shows join link fourthvisit.com/j/ram), /app/poster. Each tile is a plain-language question/answer rather than a settings label.

## /app/card/design — "Change your card"
Sticky **live preview on the left**, scrolling setting tiles on the right (inverse of signup, same components).
- **"Show it in" toggle: Apple Wallet / Google Wallet** — one control swaps the entire mock between an iPhone/Apple-Wallet pass and an Android/Google-Wallet pass (own pass layout, own fonts, "Stamps: 3/8", member name "Lena M.", member ID Q7K2ZD, clickable stamp slots).
- Tiles: Kind of card (Stamps), Stamps (8), Reward, Gift on the way (None), Colours, Background, Stamp, Name and logo.
- Deep links: `?part=colours|background|stamp|name` open that section with a heading and **Done** / **"Next: …"** chain, so each editor is a focused overlay-like step rather than one giant form.
- Colours: 8 preset pairs, separate **Card** and **Stamps** swatch rows, a **"+" custom ColorWell** per row, note "Your dashboard takes them too" (brand colour propagates to the app itself).
- Background: choice of **A photo / A pattern**; 6 patterns (Plain, Rings, Grid, Halftone, Pinstripe, Contours); **Watermark** checkbox.
- Stamp: **Your logo / Name seal / Symbol** + 12 symbols.
- Name and logo: name field, Add your logo, "A plain background is removed for you" (auto cut-out), Done only (no Next).
- Screenshots taken per part. **Only navigation clicked; Done never pressed, so nothing saved.** Left via Back.

## /app/programs — "What they earn"
Earn-model chooser + rules, all as large tappable option cards; right-hand **"WHAT CUSTOMERS SEE"** black panel restates rules in customer words ("1 stamp per visit", "8 stamps for a free coffee", "Shown on the back of every card").
- How customers earn stamps: **Per visit / Per item (+1, +2, +3) / Per amount spent** — each card names example business types ("Coffee shops, bakeries, barbers", "Bubble tea, juice bars, car washes", "Restaurants, salons, shops").
- **Cooldown between stamps** stepper (hours, default 4) → live heading "A second stamp within 4 hours" + who may override: **A manager or the owner** vs **Anyone at the counter** (explains staff-fetch flow and counter-tablet behaviour).
- **Double stamp days** — 7 day buttons (Sun–Sat).
- **VIP levels** switch (off) — "Regulars move up to Silver and Gold by visits, each with a perk."
- **Prepaid passes** — "Add a pass" button + empty state "No passes yet."
- **Save programs** button (NOT clicked). Footer link **Next → When it is full** (/app/reward). Copy style: "You can change it any time."

## /app/reward — "When it is full" (reward moment)
- **Effect** radios: Confetti / Stamp rain / Fireworks / Sparkle / Burst, each with one-line description; "Plays when the last stamp lands."
- Headline field (default "{name}, you did it!"), Message textarea with **59/200 counter**, **Placeholders** chips that insert on click ({name}, {visits}, {reward}).
- **Thank-you stamps** stepper (bonus stamps on next card).
- **Save reward moment** (not clicked) + **Play the moment** preview button; note "Customers swipe to redeem it at the counter."
- Right side: phone-frame preview of a full pass ("Reward ready", 8/8, REWARD A free coffee, READY 1 reward, MEMBER Lena, Q7K2ZD, QR) + honest label "The preview uses a sample customer called Lena."

## /app/join-page — "The page they join on"
- Join link field (**fourthvisit.com/j/ram**), **Copy link**, **Open** link.
- Headline, Welcome text (53/200), and switches: **Welcome stamp** (on), **Ask for their birthday** (on), **Ask for their email** (off, "Lets them get their card back on a new phone").
- Optional Opening hours / Instagram / Address fields; **Save join page** (not clicked).
- Live phone preview of the public join page, with caption "Customers see changes after you save."

## Public customer join page — https://fourthvisit.com/j/ram (viewed, not submitted)
Dark full-bleed page: shop seal + name, H1 "Get your stamp card", welcome line, card with **First name**, **Birthday** month/day selects (labelled "Optional, for a bonus stamp"), **privacy checkbox** ("ram may keep these details and my visits to run my card. I can delete it at any time." + Privacy link), green **Get my card** CTA, then "Then add it to your phone's Wallet. No app needed." and "Stamp card by Fourth Visit" attribution. Form not submitted (would create a customer/card).

## /app/poster — "Posters and stories"
- **Format** (A4 / A5 / Table tent) and **Style** (Your card / Paper / Bold) toggles re-render a large live poster preview (size, colours, QR) instantly; tested A4 and Table tent+Bold, then restored to A5 / Your card.
- Headline + "Line under it" fields; **Print or save as PDF** (not clicked).
- Footer of poster: "No app needed · Apple Wallet and Google Wallet · fourthvisit.com/j/ram".
- **Instagram story** tile: Download the story image (image endpoint), **Copy story link**, tracked link `?src=story`.
- **"Where customers come from"** table: From / Scans / Joined / Rate (Direct link, 2, 1, 50%) — attribution built into the asset page.

## /app/stamp — "Stamp a card" (staff tool, in main nav)
- Huge accent **"Scan a card"** tile ("It stamps as soon as it reads the code") — camera scanner (not started; would request camera permission).
- **Find a customer** search + result rows ("ram prasad · 3 h ago · 2 of 8 stamps").
- **Today at the counter**: Visits / New cards / Rewards given + event feed with pill tags: Review, Your message, Stamp, Added to Wallet, New card.
- Note: the sticky "Stamp a card" FAB is absent on this screen (no self-link).

## /app/customers — list, and /app/customers/<id> — detail
- List: heading counts customers ("1 customer"), **Download the list** (CSV endpoint), search "by name, WhatsApp number, email or card number", filter buttons **Everyone / Here today / Coming back**, rows with visits, "today", estimated € and a mini stamp sparkline. Disclaimer: "The money is an estimate: €12 a visit, plus passes bought."
- Detail: header "2 visits. Last here today."; live pass mock ("2/8", "6 to go", reward slot); KPI tiles Visits / Rewards used / Spent with you; **Give a stamp** + **+2 / +3** buttons (not clicked); **What happened** timeline (Left a review… / Got your message / Got a stamp by <staff email> / Added to Wallet / Joined); facts panel Joined, Birthday, **Card is in: Google Wallet**, Card number; last message sent quoted; destructive **Delete this card** link (not clicked).

## /app/campaigns — "Messages" ("Say it on their lock screen")
- Composer: audience chips **Everyone / Reward waiting / Slipping away / More** (More expands: New, Regulars, Close to a reward, One stamp away, No visit in 14/30/60/90 days, Birthday this month, each with counts); message textarea; template links **Rainy day / Something new / We miss you**; **Send to 1 person** (disabled until text — becomes enabled and names the audience size), **Add an offer**, **Send it later**, **Save it**.
- Right: iPhone **lock-screen preview** showing time 9:41 and the notification rendering live as the message is typed. Template click fills text and updates preview instantly. Nothing sent; message cleared afterwards.
- **Sent for you** (automatic): "When someone slips away" switch + message field; "On their birthday" switch + message + Bonus stamps stepper; **Never too much** guardrails — Quiet from/until hour selects, "Most messages a week, per person" (One, the best / Two / Three).
- **Sent** history: message text, "3 h ago to everyone", "1 got it / 0 came in".

## /app/numbers — "Your numbers" (analytics)
- Period links 7/30/90 days (URL params) + **Download** (CSV endpoint).
- KPI bento: New regulars ("Came for the fourth time"), Brought back € ("after a message"), Come again %, People who came, with "more than before" comparisons.
- "Visits a week" bar chart — each bar is a button with an accessible value ("Week of Dec 4: 2 visits, 0 after a message"); caption mirrors the hovered/selected bar.
- "Your customers" segmented bar + legend links to filtered customer lists (Regulars / Coming back / New / Slipping away / Gone quiet).
- "What brings money in" bars; "Each visit counts as €12. **Change it**" → /app/settings.

## /app/shop — hub for everything else (this is where settings live)
Tiles: Shop details, Reviews (5.0), Posters and stories, **Counter tablet** (/app/station, "Customers stamp their own card"), **Bring a friend** (/app/friends, On), **Team** (/app/team, "1 can stamp"), **Locations** (/app/locations), **Your account** (/app/account), **Plan & billing** (/app/billing, "Free, 1 of 100 stamps used").
Plus PWA install banner "Put Fourth Visit on your phone — It opens straight to the scanner. Nothing to download." with **Install the app** / **Hide this**; "Signed in as ram prasad somaraju." + **Sign out** link.

## /app/settings — "Shop details"
Join link field with warning "Changing it breaks posters you already printed."; Address / Opening hours / Instagram / Website; **Money and time**: Average spend per visit stepper (12, "Used to estimate revenue"), Currency (EUR), Time zone (Europe/Dublin, "Automatic messages go out at 10 am here"); **Save settings** (not clicked); **Your data** CSV downloads; **Use it as an app** iPhone/Android install instructions.

## /app/billing — "Plan & billing" (viewed only)
"Payments and sales tax are handled by Dodo Payments." Usage-led free tier headline: **"99 free stamps left"** + "The first 100 are free. Subscribe to keep stamping after that." One plan card: **$29 / month**, "Everything included. Cancel any time.", 10 bullet features (Apple Wallet and Google Wallet card; all eight card types: stamps, spin to win, points, levels, prepaid, membership, visit packs, coupons; colours/logo/photo; unlimited customers/stamps/locations; counter station with a login for every staff member; a lock screen note on every stamp; campaigns/offers with groups, scheduling, quiet hours; win-back, birthday rewards, bring-a-friend; poster/table tent/Instagram story; analytics incl. which poster brought people in). CTA **Subscribe for $29 a month** (NOT clicked — would start a paid subscription). No plan selector, no tier comparison, no annual toggle.

## /app/account — "Your account"
"Signed in as ram prasad somaraju (somarajuramprasadie@gmail.com)." Change-your-password form (current + new, "At least 8 characters", disabled until valid, note "This signs you out on your other devices"). **"Where you are signed in"** device list: "Linux · Chrome — This device — Signed in 3 min ago", "Android · Chrome — Signed in 3 h ago — **Sign out**" (remote sign-out). Sign-out link also on /app/shop. No email-change/delete-account on this screen.

## /app/team — "Team"
Members list with role pill (Owner) and last-active. Invite form: Name, Email, Password ("Set a password for them to sign in with" — no email invite flow), Role toggle Staff/Manager, **Add to team** (NOT clicked). **"Who can do what" permission matrix** (Owner / Manager / Staff × Stamp and find customers, Redeem rewards & sell passes, Bonus stamps & revenue, Card/messages/team, Plan and billing) using ✓ / "-" / "per person". "Stamps this month" per-staff bars (anti-abuse visibility).

## /app/station — "Counter tablet" (kiosk mode)
Set-up steps (sign in on tablet → open page → tap **Use this device** → add to home screen), link **See it** → public /station; "No one can cheat" trust panel (code changes every 20 seconds so a photo stops working; one stamp a visit; every stamp kept with who gave it and when); **Use this device** makes the device a stamp-only terminal and signs the owner out of it (NOT clicked).
Public kiosk view https://fourthvisit.com/station: dark, two QR panels — "Scan for your stamp" (customers with a card) and "New here? Scan to get your card… No app. It goes straight into Apple Wallet or Google Wallet." Buttons **Scan Wallet cards**, **Exit**.

## /app/friends — "Bring a friend"
KPIs Took the invite / Came in / Spent with you / **"A new customer costs: 2 stamps"** (reframes the giveaway as CAC). Controls: on/off switch, "Extra stamps each" stepper, "Most rewards per customer" select (3–100), example invite link `fourthvisit.com/j/ram?ref=LENA42`, empty state "Customers who bring friends show up here."

## /app/feedback — "Reviews"
Private-first framing: "Customers rate their visit from their card. Only you see it, so you can put things right before a public review." KPIs Out of five (5.0, From one review), To answer (0, "You answered them all"), Asked for Google, You answer in ("None yet"). Filters To answer/All; review rows link to the customer, with **Answer** and **Put it back** actions (not clicked). Google-review opt-in switch (off), "After how many visits" stepper, Review link field with instructions to copy from Google Business Profile; Save disabled.

## /app/locations
"One card works in all your shops. Phones show it when a customer walks by." Location card with per-location KPIs (Visits 30 days, New cards, Come back), Name/Address, **Map point** field + **"I am here"** geolocate button ("or paste it from Google Maps"), **Lock screen message** ("Shown on iPhones near this shop. Leave it empty for an automatic one.") and an "On the lock screen" 9:41 preview. Warning chips "No address yet" / "No map point". **Add a location**, **Save locations** (disabled until change; not clicked).

## Wallet/pass delivery summary (Phase B)
- Customer gets card via public join page → "Then add it to your phone's Wallet. No app needed."
- Merchant-side **"Show it in" Apple Wallet / Google Wallet** toggle in card design renders each platform's real pass design.
- Customer detail records **which wallet holds the card** ("Card is in: Google Wallet"); analytics reports "% in a Wallet".
- Pass content seen in previews: brand name, card title, stamp progress (n/8), reward line, member name/ID, rotating QR, reward "READY" state, gift/milestone slot.

## Notes on states / friction
- Empty states are copy-written, not generic: "No passes yet.", "Customers who bring friends show up here.", "None yet / Once you answer one", "No address yet", "Add your address and hours."
- Save buttons are explicit per screen (Save programs, Save reward moment, Save join page, Save settings, Save locations, Save, Save it) — no global autosave, and long forms rely on the user finding the right save button at the bottom of a tile.
- Settings/Billing are not in the top nav; they are found only through the Shop hub, and "Settings" is labelled "Shop details" (easy to miss).
- destructive actions ("Delete this card", "Sign out") are plain text links, not styled danger buttons.
- No loading/skeleton states observed on these screens; pages rendered complete on navigation. No onboarding tour shown for the existing account.
- Not performed (would commit something): Subscribe for $29 a month, Add to team, Send to 1 person, Give a stamp, Save* buttons, Delete this card, Use this device, Get my card (public join), Install the app, Print or save as PDF.

## image_url from the result
- https://fourthvisit.com/_next/image?url=%2Fbrand%2Ficon-192.png&w=128&q=75&dpl=dpl_HEtUwZvdMnbYauX4mgrE2VuK8TFN

## Pages from the result
- url: https://fourthvisit.com/app
- url: https://fourthvisit.com/app/card
- url: https://fourthvisit.com/app/programs
- url: https://fourthvisit.com/app/reward
- url: https://fourthvisit.com/app/join-page
- url: https://fourthvisit.com/app/poster
- url: https://fourthvisit.com/app/stamp
- url: https://fourthvisit.com/app/campaigns
- url: https://fourthvisit.com/app/numbers
- url: https://fourthvisit.com/app/shop
- url: https://fourthvisit.com/app/settings
- url: https://fourthvisit.com/app/team
- url: https://fourthvisit.com/app/friends
- url: https://fourthvisit.com/app/feedback
- url: https://fourthvisit.com/app/locations
- url: https://fourthvisit.com/app/account
- url: https://fourthvisit.com/app/billing
