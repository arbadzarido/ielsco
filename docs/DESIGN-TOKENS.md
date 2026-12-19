# IELSco design tokens

There is one palette for three surfaces. Use the shared class strings below instead of writing new colours, radii or buttons. The motion rules are in `docs/MOTION-SYSTEM.md`.

## Where they live

| Surface | File | Notes |
|---|---|---|
| Public site (www.ielsco.com) | `src/components/site/ui.ts` | `container`, `section`, `eyebrow`, `h1`–`h3`, `lead`, `body`, `btnPrimary/Accent/Secondary`, `card`, `cardLink`, `pill`, `fieldInput`, `fieldLabel`, `siteRoot` (heading font) |
| Member dashboard (/dashboard) | `src/components/dashboard/ui.ts` | `btnPrimary/Secondary/Link`, `card`, `cardInteractive`, `cardGloss`, `inputClass`, `labelClass`, `tag`, `ACCENTS` (teal, coral, violet, amber, navy, green) |
| Company OS (os.ielsco.com) | `src/components/os/ui.tsx` | denser: `panel`, `btn`, `btnPrimary/Ghost/Danger`, `input`, `Badge` tones, `PageTitle`, `Section`, `RowList`, `Sheet`, `Stat`, `Tabs` |
| CSS variables | `src/app/globals.css` | `--iels-*` colours, `--motion-*` timings and easings |

## Colour

| Role | Value |
|---|---|
| Text and primary actions (navy) | `#2F4157` (headings `#1A2534`) |
| Accent (muted teal) | `#577E90` |
| Brand highlight (coral), sparingly | `#E56668` |
| Borders | `#E3E7ED` (dashboard), `#E6E9EE` (site, OS) |
| Subtle fill | `#F7F8FA` / `#F6F8FB` |
| Status tones (OS `Badge`) | green `#22663F` on `#E7F4EC`, amber `#865400` on `#FCF1DC`, red `#A12D2F` on `#FCE9E9`, blue, violet, teal |

Secondary text is navy at reduced opacity (`text-[#2F4157]/60–80`), never a new grey.

## Shape and type

- **Radii:** buttons and pills `rounded-full`; dashboard cards `rounded-2xl`; site cards `rounded-[20px]`; OS panels `rounded-xl`.
- **Body text:** 16 px minimum on the site and the dashboard, 14 px in the dense OS tables.
- **Headings:** the heading font comes through `siteRoot` (site) and the dashboard layout.
- **Focus:** every interactive element uses `focusRing`.

## Feedback: sound, motion and celebration

- **Motion:** use the `motion-*` classes and `src/lib/motion.ts` tokens. Animate transform and opacity only.
- **Calm mode:** decorative animation stops under `prefers-reduced-motion`, and also under the member's own calm mode, `html[data-motion="reduced"]`. Members set it in Settings → Sound & motion; it is stored by `src/lib/feedback/preferences.ts`.
- **Sound:** `play(cue)` from `src/lib/feedback/sound.ts`. Cues are `tap`, `xp`, `streak`, `achievement` and `level`. Sound is off until the member turns it on, and it is quiet and synthesised (no audio files).
- **Elco:** use `ElcoActor` / `ElcoActorLazy` with an act (`celebrate`, `nod`, `wave`, …) for reactions. Elco, the robot, is the shared mascot; the owl is retired.
- **Progress:** XP, streaks and achievements are computed by the server only (`supabase/migrations/20270112000000_progress_xp_streaks.sql`). UI shows them through `progress_summary()` and must never compute or write them.
