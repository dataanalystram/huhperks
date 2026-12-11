# 21st.dev component research (signed out) — loyalty-card builder design reference

Site browse path used: https://21st.dev/ → /community/components → category pages (/community/components/s/<slug>) → component pages (/@<author>/components/<slug>).

## (2) Multi-step stepper / wizard

### Animated Progress Stepper — ShadcnSpace
- URL: https://21st.dev/@shadcnspace/components/stepper-03
- Name on page: "Animated Progress Stepper"; library ShadcnSpace; by ShadcnSpace (@shadcnspace)
- Page description: "A multi-step progress indicator with a spring-animated progress line, a traveling dot, a pulsing active step badge, and icon-to-checkmark morphing for guided workflows like onboarding or checkout."
- Dependencies (as shown): motion, lucide-react
- Tags: Stepper, Progress, Multi Step, Wizard, Onboarding
- Source: shadcnspace.com/r/stepper-03.json
- License: MIT License (links to shadcnspace.com/license)
- Published: 9/21/2026 · ~163 bookmarks on listing card

### Wizard Steps — interior.dev
- URL: https://21st.dev/@ddoemonn/components/wizard-steps
- Name on page: "Wizard Steps"; library interior.dev; by Özer (@ddoemonn)
- Page description: "An animated multi-step wizard with a clickable progress rail, direction-aware panel transitions, keyboard navigation, and a completion state."
- Dependencies (as shown): motion
- Tags: Wizard, Stepper, Multi Step, Onboarding, Progress
- Source: interior.dev/docs/wizard-steps
- License: MIT License
- Published: 7/31/2026 · ~125 bookmarks on listing card

## (3) Accessible dialog / modal

### Dotted Dialog — Serafim
- URL: https://21st.dev/@serafimcloud/components/dotted-dialog
- Name on page: "Dotted Dialog"; by Serafim (@serafimcloud)
- Page description: "A customized dialog component based on shadcn/ui Dialog with a dotted background pattern inspired by Motion.dev website. Features: dotted background pattern with blur effect, dark/light theme support, fully accessible (based on Radix UI), smooth animations for open and close states, responsive design, includes all standard dialog components (header, footer, title, description)."
- Dependencies (as shown): @radix-ui/react-icons, @radix-ui/react-dialog
- Tags: Modal
- Source: motion.dev/
- License: MIT License
- Published: 1/6/2025

### Modal (Avara UI) — algorizetech
- URL: https://21st.dev/@algorizetech/components/avara-modal
- Name on page: "Modal"; by algorizetech (@algorizetech)
- Page description: "A composable overlay handling the portal, backdrop, scroll lock, Escape and backdrop dismissal, with no preset layout of its own. Use it when you hold the open state and want the panel to render your own markup. From Avara UI (avaraui.com), MIT licensed."
- Dependencies: none listed (component is dependency-free; inlined spring/WAAPI animation helpers)
- Tags: Modal, Overlay, React, Tailwind
- Source: avaraui.com/docs/nextjs/modal
- License: MIT License
- Published: 12/8/2026

Other modal candidates seen on /community/components/s/modal: Input Modal (Spectrum UI), Table With Dialog (Ruixen UI, no deps/license shown on page), Modal Card, Cookies (PrebuiltUI), Center Morph Modal (beUi), Warp Dialog (Molecule UI), Team Invite (HextaUI), Responsive Modal (Spectrum UI), Dialog (Efferd), Modal (SmoothUI, @educalvolpz — deps motion/usehooks-ts/lucide-react, no license section on page).
## (1) Template / card picker

### Radio Group (card with icon) — Origin UI
- URL: https://21st.dev/@originui/components/radio-group/card-with-icon
- Name on page: "Radio Group"; library Origin UI; by Origin UI (@originui)
- Page description: "Enhanced shadcn/ui radio group" (card-style selectable options with icon)
- Dependencies (as shown): @radix-ui/react-radio-group
- Source: 21st.dev/originui/radio-group
- License: MIT License
- Published: 2/11/2025 · ~54 bookmarks on listing card

### Comparing Radio Cards – Plan Picker that Shows the Difference from Your Selection — DHxWhy
- URL: https://21st.dev/@dhxwhy/components/comparing-radio-cards
- Name on page: "Comparing Radio Cards – Plan Picker that Shows the Difference from Your Selection"; by DHxWhy (@dhxwhy)
- Page description: "Comparing Radio Cards for React and Tailwind CSS (shadcn/ui): plan cards in a radio group where the selected card lifts forward and the others show their difference from it as chips (+$12/mo, +200 GB)… On a new pick the ring slides over, the detail unfolds and chips roll to the new baseline. Real radio inputs, controlled or uncontrolled value… light and dark, instant under reduced motion. Requires React only, with no animation library."
- Dependencies: none listed ("Requires React only, with no animation library")
- Tags: Radio Group, Pricing, Form, Card, Selection
- Source: ccgather.com (utm link)
- License: MIT License
- Published: 11/8/2026 · ~32 bookmarks

Other picker candidates seen: Radio Group With Plan Cards (https://21st.dev/@shadcnspace/components/radio-group-with-plan-cards, deps lucide-react, source shadcnspace.com/r/forms… radio-group.json, no License section shown, published 3/5/2026); Pricing Plan Radio Cards (https://21st.dev/@sean0205/components/c-radio-group-17); Icon Card Radio Group (https://21st.dev/@sean0205/components/c-radio-group-11); Radio Group cards (https://21st.dev/@anubra266/components/radio-group/radio-group-cards); Payment Method Card Checkbox (https://21st.dev/@cnippet-dev/components/v-checkbox-6, 142 saves); CardStack (https://21st.dev/@ruixen.ui/components/card-stack, 4.1k); Card Fan Carousel (https://21st.dev/@aayush-duhan/components/card-fan-carousel, 4.4k).

## (4) Form with inputs / colour picker / file upload

### Edit Profile Form — ShadcnSpace
- URL: https://21st.dev/@shadcnspace/components/forms-01
- Name on page: "Edit Profile Form"; library ShadcnSpace; by ShadcnSpace (@shadcnspace)
- Page description: "A profile editing form card with avatar preview, personal detail inputs, and privacy/hire-me toggles for SaaS account settings."
- Dependencies: none listed in Dependencies (shadcn/ui-style card + inputs)
- Tags: Form, Profile, Settings, Account, Card
- Source: shadcnspace.com/r/forms-01.json
- License: MIT License
- Published: 9/3/2026

### HeroUI Color Picker — Hero UI
- URL: https://21st.dev/@hero_ui/components/heroui-color-picker
- Name on page: "HeroUI Color Picker"; by Hero Ui (@hero_ui)
- Page description: "HeroUI v3 ColorPicker is a trigger + popover color picker that composes a swatch trigger with an interactive picker surface — color area, sliders, fields and swatch presets — for selecting a color in any format. Built on the real @heroui/react package with @heroui/styles, it supports controlled and uncontrolled value, editable channel fields, hue/alpha sliders, and preset swatches. A thin re-export of the upstream component so consumers install and render the genuine HeroUI primitive."
- Dependencies (as shown): @heroui/react, @heroui/styles
- Tags: Color Picker, Picker, Input, Slider, Popover
- Source: heroui.com/docs/react/components/color-picker
- License: MIT License
- Published: 6/1/2026 · ~116 bookmarks

Upload/picker additions:
- BeUI File Upload — https://21st.dev/@starc007/components/be-ui-file-upload — by Saurabh (@starc007), library beUi; deps clsx, motion, lucide-react, tailwind-merge; source beui.dev/components/blocks/file-upload; no License section shown on page; published 6/25/2026; ~325 bookmarks.
- Color Picker (Wensity) — https://21st.dev/@wensity/components/color-picker — "A color picker popover with a saturation canvas, hue and alpha sliders, a screen eyedropper and HEX, RGB and HSL inputs. Great for theme editors and design tools."; deps clsx, @base-ui/react, tailwind-merge, @tabler/icons-react; License MIT; published 9/25/2026; ~135 bookmarks.
- Onboarding Form — https://21st.dev/@ravikatiyar162/components/onboarding-form — animated glassmorphism onboarding form with avatar upload and display name; deps lucide-react, framer-motion; no License section shown; published 10/15/2025; ~744 bookmarks.
- UseImageUpload (Origin UI) — https://21st.dev/@originui/components/use-image-upload (972 bookmarks).

## (5) Compact admin dashboard

### Corbel — Sales Analytics Dashboard — Code And Chill
- URL: https://21st.dev/@codeandchill/components/corbel-sales-dashboard
- Name on page: "Corbel — Sales Analytics Dashboard"; library Dashboards; by Code And Chill (@codeandchill)
- Page description: "Clickable sales dashboard for an online and in-store shop: revenue, goal gauge, visit heatmap, orders and live Settings with palettes. Full Corbel app: codeandchill.store/templates/corbel"
- Dependencies (as shown): motion, lucide-react
- Tags: Analytics, Chart, Dashboard, Sale
- License: MIT License
- Published: 11/26/2026 · ~1.1k bookmarks

### GeoSales Order Dashboard — WRAPCODERS
- URL: https://21st.dev/@wrapcoders/components/geosales-order-dashboard
- Name on page: "GeoSales Order Dashboard"; library Components (wrapcoders); by WRAPCODERS (@wrapcoders)
- Page description: "Dark acrylic logistics orders dashboard with filter tabs, status indicators, and sleek navigation dock."
- Dependencies (as shown): clsx, lucide-react, tailwind-merge
- Tags: Dashboard, Order, SaaS, Table
- License: MIT License
- Published: 11/22/2026

Other dashboard candidates: Creator Dashboard (https://21st.dev/@aashirzayd/components/creator-dashboard, MIT, no deps listed, 309 saves); Fernly — Project Management Dashboard with Kanban (https://21st.dev/@codeandchill/components/fernly-project-dashboard, 1.0k); Dashboard with Collapsible Sidebar (https://21st.dev/@uniquesonu/components/dashboard-with-collapsible-sidebar, 2.7k); Halden — CRM Dashboard with Sales Pipeline (https://21st.dev/@codeandchill/components/halden-sales-crm); Client Management CRM Hub (https://21st.dev/@wrapcoders/components/client-management-hub).

Note: 21st.dev component pages show a "Dependencies" section (npm links), Tags, Source, License (sometimes absent) and Published date; site search is /community/components?q=<terms>. Site was browsed signed out; no sign-in attempted.

## image_url from the result
- Dotted Dialog: https://cdn.21st.dev/cdn-cgi/image/fit=scale-down,width=3840,quality=75,format=webp/https://cdn.21st.dev/user_2nElBLvklOKlAURm6W1PTu6yYFh/dotted-dialog/default/preview.png
- Corbel — Sales Analytics Dashboard: https://cdn.21st.dev/cdn-cgi/image/fit=scale-down,width=3840,quality=75,format=webp/https://cdn.21st.dev/user_3Me5K7hJYFk6bdafD6KUNANiRie/corbel-sales-dashboard/default/preview.1796739677657.webp
- GeoSales Order Dashboard: https://cdn.21st.dev/cdn-cgi/image/fit=scale-down,width=3840,quality=75,format=webp/https://cdn.21st.dev/wrapcoders/geosales-order-dashboard/default/preview.1795942476396-56a2a929-3dbe-45b4-a5ce-a8ea205bad2e.png
- Edit Profile Form: https://cdn.21st.dev/cdn-cgi/image/fit=scale-down,width=3840,quality=75,format=webp/https://cdn.21st.dev/shadcnspace/forms-01/default/preview.1788468013192-932beaaa-b15f-4747-8b83-164fce6f97c0.png
- HeroUI Color Picker: https://cdn.21st.dev/cdn-cgi/image/fit=scale-down,width=3840,quality=75,format=webp/https://cdn.21st.dev/larsen66/heroui-color-picker/default/preview.1782934716287.png
- Animated Progress Stepper: https://cdn.21st.dev/cdn-cgi/image/fit=scale-down,width=3840,quality=75,format=webp/https://cdn.21st.dev/shadcnspace/stepper-03/default/preview.1789988031503-2964cec8-4bb2-4737-b3a5-6b3490cc0c94.png
- Wizard Steps: https://cdn.21st.dev/cdn-cgi/image/fit=scale-down,width=3840,quality=75,format=webp/https://cdn.21st.dev/ddoemonn/wizard-steps/default/preview.1785481100595-bd34f56b-c117-4c3f-850c-17f9fe106632.png
- Comparing Radio Cards – Plan Picker that Shows the Difference from Your Selection: https://cdn.21st.dev/cdn-cgi/image/fit=scale-down,width=3840,quality=75,format=webp/https://cdn.21st.dev/user_35e5ygDqQuDYzujLgyG9331zPPO/comparing-radio-cards/default/preview.1794235309746.webp
- Radio Group: https://cdn.21st.dev/cdn-cgi/image/fit=scale-down,width=3840,quality=75,format=webp/https://cdn.21st.dev/user_originui/radio-group/card-with-icon/preview.png?v=1
- Creator Dashboard: https://cdn.21st.dev/cdn-cgi/image/fit=scale-down,width=3840,quality=75,format=webp/https://cdn.21st.dev/aashirzayd/creator-dashboard/default/preview.1795286257258-641e7880-28cf-410a-a883-06e91e98e233.png
- Fernly — Project Management Dashboard with Kanban: https://cdn.21st.dev/cdn-cgi/image/fit=scale-down,width=3840,quality=75,format=webp/https://cdn.21st.dev/codeandchill/fernly-project-dashboard/default/preview.1796058981077-dd8f5e50-60a4-4e07-8324-c6456430fc82.png
- Dashboard with Collapsible Sidebar: https://cdn.21st.dev/cdn-cgi/image/fit=scale-down,width=3840,quality=75,format=webp/https://cdn.21st.dev/user_2uOpchRdPn3LCzVSbgJCGyLpamB/dashboard-with-collapsible-sidebar/default/preview.1787178158518.png
- BeUI File Upload: https://cdn.21st.dev/cdn-cgi/image/fit=scale-down,width=3840,quality=75,format=webp/https://cdn.21st.dev/larsen66/be-ui-file-upload/default/preview.1782392967903.png
- Color Picker: https://cdn.21st.dev/cdn-cgi/image/fit=scale-down,width=3840,quality=75,format=webp/https://cdn.21st.dev/wensity/color-picker/default/preview.1790303018770-02921d4d-3e97-4db2-9f78-2e33fc1c4fde.png
- Onboarding Form (avatar upload + display name): https://cdn.21st.dev/cdn-cgi/image/fit=scale-down,width=3840,quality=75,format=webp/https://cdn.21st.dev/ravikatiyar162/onboarding-form/default/preview.1760504439549.png

## Pages from the result
- Modal (SmoothUI) (url): https://21st.dev/@educalvolpz/components/modal
- Table With Dialog (url): https://21st.dev/@ruixen.ui/components/table-with-dialog
