# Design reference log (one page)

Rule for everything below: **inspiration only**. No competitor art, copy, layout tracing, scraping or code copying. HuhPerks layouts, illustrations, copy and code are original. Full research notes: `docs/references/`.

| Source | What we looked at | What we took (as an idea) | Licence / credit | Used in code? |
|---|---|---|---|---|
| **the reference app** — https://reference-app.example/ (+ `/signup`, app screens, signed-in read-only), 11 Dec 2026 | Card-maker-before-signup on the landing, live Wallet pass preview, "n to go" counter, staff "Stamp a card" tool, counter kit | Build-the-card-before-registering flow; preview states (new / in progress / reward ready); plain "x of N" language | Proprietary — nothing copied | No |
| **meta/astryx** — `@astryxdesign/core`, `theme-neutral`, `cli` 0.7.23 | Design system, templates, tokens | Whole component layer + custom `huhperks` theme | MIT — credit in README/AGENTS.md | **Yes** (dependency) |
| **21st.dev** (browsed signed out) — template picker: Origin UI *Radio Group card-with-icon* https://21st.dev/@originui/components/radio-group/card-with-icon (MIT, dep `@radix-ui/react-radio-group`); *Comparing Radio Cards* https://21st.dev/@dhxwhy/components/comparing-radio-cards (MIT, no deps) | Card-style radio picker | Selected-card emphasis pattern for the 3 templates | MIT | No code copied (built with Astryx) |
| 21st.dev — stepper: *Animated Progress Stepper* https://21st.dev/@shadcnspace/components/stepper-03 (MIT, deps `motion`, `lucide-react`); *Wizard Steps* https://21st.dev/@ddoemonn/components/wizard-steps (MIT, dep `motion`) | Step rail with clickable progress | "Card setup progress" rail (no animation library added) | MIT | No |
| 21st.dev — dialog: *Dotted Dialog* https://21st.dev/@serafimcloud/components/dotted-dialog (MIT, Radix); *Avara Modal* https://21st.dev/@algorizetech/components/avara-modal (MIT, no deps) | Accessible confirm dialogs | Confirm-before-undo/redeem/delete pattern | MIT | No (Astryx AlertDialog) |
| 21st.dev — forms: *Edit Profile Form* https://21st.dev/@shadcnspace/components/forms-01 (MIT); *HeroUI Color Picker* https://21st.dev/@hero_ui/components/heroui-color-picker (MIT, deps `@heroui/react`) | Field grouping, swatch + hex colour input | Swatches + hex field for accent | MIT | No |
| 21st.dev — dashboards: *Corbel* https://21st.dev/@codeandchill/components/corbel-sales-dashboard (MIT); *GeoSales* https://21st.dev/@wrapcoders/components/geosales-order-dashboard (MIT) | Compact KPI rows | Rejected giant KPI cards; dense rows instead | MIT | No |
| **nutlope/hallmark** @ `04977e1` | Slop tiers, `sloplint` | Audit gate on built pages (comment header in `src/web/styles.css`) | MIT | Audit tool only |
| **heydamir/unslop** @ `896748a` (Damir Sokolovsky) | Ordered de-slop passes (spacing → colour → icons → copy → type → layout → details → visuals → motion) | Review checklist | **CC BY 4.0** — credit: "unslop by Damir Sokolovsky, https://github.com/heydamir/unslop, CC BY 4.0" (required if its text is reproduced) | Checklist only |
| **lucasmarkes/hairline** @ `034f4bf` | Isometric line figures | Considered for one empty state; **not added** (no dependency) | MIT | No |
| vercel-labs/web-interface-guidelines | Interface checklist | Focus, hit areas, reduced motion | MIT | Checklist only |
| Google "Add to Google Wallet" button | Official badge | Used unmodified per Google brand rules (`public/brand/google-wallet/SOURCE.md`) | Google brand guidelines | Yes (asset) |

If any 21st.dev code is later pasted in, add the component URL, author and licence text next to the file and in this table, and list any new dependency in `docs/FREE-PLAN-AND-COSTS.md`/supply-chain review.

**12 Dec 2026:** the 21st.dev BeUI *File Upload* and *Onboarding Form* components are not used (Ram's instruction). Credits for everything that is used: `CREDITS.md` and `/credits` in the app.
