# Motion system (Elco AI × IELSco)

One motion vocabulary for both products. Elco AI and IELSco share the same timings, easing, class names and component
names, so moving between them feels like one family; each keeps its own colours and character (Elco's mascot, IELSco's
editorial calm). Elco: `frontend/src/lib/motion.js`, `frontend/src/components/motion/`, `frontend/src/index.css`.
IELSco: `src/lib/motion.ts`, `src/components/motion/`, `src/app/globals.css`, with a copy of this document.

## 1. Audit (14 Dec 2026)

**What was already there (Elco).** A motion vocabulary in `lib/motion.js` + `index.css`: ease-out `cubic-bezier(.2,.7,.2,1)`,
`fadeUp`/`stagger`, scroll reveals, chat bubbles sliding in from their side, a three-dot typing indicator, `answer-pop` /
`answer-nudge` quiz feedback, skeletons and the staged `ElcoLoader`, `press` dip on primary buttons, the ElcoActor mascot
(poses, gestures, reaction table, mobile header badge), the Play arena (crowd canvas, countdown, urgency) and a learner
"Reduce motion" setting on top of `prefers-reduced-motion`. framer-motion is installed but unused (CSS-first).

**What was already there (IELSco).** framer-motion 12 (used on a handful of event and planner pages), `react-countup` on two
public pages, the shared skeleton/loader port from Elco, the Elco mascot idle motion, and shadcn-style tokens. The core
dashboard button tokens (`components/dashboard/ui.ts`, used in ~180 files) had colour transitions only, and
`components/ui/button.tsx` scaled up on hover (jumpy, `transition-all`).

**Friction points, by impact**
1. Elco chat always scrolled to the newest message, pulling learners away from what they were rereading (scroll-jacking);
   Group Roleplay did the same.
2. IELSco buttons and OS controls gave no press feedback; tabs jumped between states; page changes inside the dashboard and
   Company OS swapped content with no transition.
3. Progress bars animated `width` (layout work) or not at all; numbers (XP, streaks, OS stats) appeared without motion.
4. Elco entrances ran 420–500 ms with 60–100 ms stagger: slower than the new contract.
5. Exams: decorative motion could run inside timed sections (placement test, TOEFL/IELTS/TOEIC attempts).
6. Copy actions had ad-hoc "Copied" states; failed sign-ins showed an error with no cue near the form.
7. Empty states and skeleton→content swaps appeared abruptly.

## 2. The contract

| Token | CSS variable | Value | Use |
| --- | --- | --- | --- |
| fast | `--motion-fast` | 160 ms | press dip, toggles |
| base | `--motion-base` | 220 ms | hover, tab indicator, icons settling, content swap |
| section | `--motion-section` | 300 ms | entrances, page/step changes |
| exit | `--motion-exit` | 160 ms | always faster than the entrance; eases in |
| count | `--motion-count` | 700 ms | rolling numbers, progress fill (600 ms) |
| ease-out | `--motion-ease-out` | `cubic-bezier(0.2, 0.7, 0.2, 1)` | every entrance |
| ease-in | `--motion-ease-in` | `cubic-bezier(0.4, 0, 1, 1)` | exits |
| spring | `--motion-spring` | `cubic-bezier(0.34, 1.25, 0.64, 1)` (JS: stiffness 420, damping 34) | success pops; never on text |
| stagger | `--motion-stagger` | 40 ms, capped at the 8th item | lists and grids |

Rules: transform and opacity only; nothing delays content or the next action; no looping shakes; reduced motion (device
setting, and Elco's own setting) turns every one of these off; timed exam sections opt out completely (`.exam-calm`).

## 3. Primitives (same names in both products)

| Component / class | What it does |
| --- | --- |
| `.motion-press` (Elco: `.press`) | 0.97 dip on press, colour/border eases |
| `.motion-enter` + `--i` | rise 10 px + fade, staggered by index; `.motion-exit` fades out faster |
| `.motion-swap` | content replacing its skeleton: fade only |
| `.motion-lift` | clickable cards lift 2 px on pointer hover, dip on press |
| `.motion-pop`, `.motion-celebrate` | icons settling in; Elco completion moment |
| `.motion-step-next/prev` (Elco) | direction-aware question changes |
| `.motion-field` (IELSco) | field border/ring eases; `:user-invalid` turns coral |
| `<RollingNumber value>` | counts to the value, final value reserves the width (no layout shift), one text node |
| `<AnimatedProgress value max label>` | `role=progressbar`, grows from 0, eases with `scaleX` |
| `<TabIndicator containerRef activeKey variant>` | pill or line that slides to the active tab / route |
| `<CopyButton text>` | Copy → Copied (check pops), announced politely; failure nudges |
| `<ActionButton status>` + `useActionStatus()` | loading (spinner, aria-busy, no double submit) → success → error (nudge) |
| `shake(el)` / `useShake()` | one 320 ms nudge for invalid input or a failed action |
| `useEnterOnChange(ref, key)` (IELSco) | content rises in on route change inside a persistent shell, without remounting |

## 4. Where it is applied

**Elco AI**
- Chat (Elco Chat and Group Roleplay): follows new messages only while the reader is at the bottom or has just sent;
  otherwise a "New reply" pill offers the jump. Send button shows sending (spinner) → ready; the pending message shows
  "Sending…"; a failed send nudges the composer. Messages enter in 220–260 ms.
- AI Call (live and push-to-talk): status labels crossfade between states.
- Practice/quiz: animated progress, questions slide in from the direction you moved, a completion moment (Elco rises and
  settles) with the first-try score rolling up.
- Placement test and running exam attempts: `.exam-calm` (no decorative motion while timed). Placement results: level bars
  grow, percentages roll.
- Learn tabs (pill) and exam section tabs (line) slide; Dashboard XP, streak, core done, active days roll; rank, plan,
  lessons-mastered, onboarding and exam-accuracy bars animate with `AnimatedProgress`.
- Challenge link: `CopyButton`. Empty states rise in.
- Timings tightened: entrances 300 ms (was 420–500), stagger 40 ms (was 60–100), chat bubbles 220–260 ms (was 360).

**IELSco**
- Buttons: `btnPrimary`/`btnSecondary` (dashboard), OS `btn`/`btnPrimary`/`btnGhost`/`btnDanger`, auth buttons and
  `components/ui/button.tsx` all press with `.motion-press` (the hover zoom is gone).
- Navigation: dashboard and Company OS page content rises in on every route change (sidebar untouched, per the AppShell
  rule); Explore and Events tabs get a sliding line indicator.
- Loading: dashboard pages fade from skeleton to content.
- Cards: home image cards and linked OS stat tiles lift; every `<details>` accordion body rises in when opened.
- Forms: fields ease focus and turn coral when invalid after interaction; auth errors nudge once.
- Metrics: OS `Stat` tiles roll any numeric value (every OS dashboard); Elco practice count on the member dashboard rolls.
- Empty states (dashboard and OS) rise in.

## 5. Not done yet (next candidates)
- Route-level skeleton fades for public IELSco pages; framer-motion pages (planner, GIF) could adopt `transitions`/`variants`.
- More numbers: IELSco Passport stamps, GIF report counters; Elco Progress page charts.
- Visual regression baseline (screenshots per breakpoint) in CI.
