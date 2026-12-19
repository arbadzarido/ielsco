# IELSco information architecture and experience redesign (19 Dec 2026)

Project: PRJ-0042 IELSco & Elco AI Product Transformation. Status markers: **[Finding]** research or audit fact,
**[Decision]** what we built, **[Hypothesis]** expected effect to be measured, **[Not done]** open work.

## 1. Product UX audit (production, fork main 820fafc)

**[Finding] Navigation**
- The sidebar had 6 sections, 4 of them accordions, with 21 leaf destinations. Members had to open groups to find anything.
- "Opportunities" appeared twice: as a Circle under Community and as the opportunity board under Discover. Two different things shared one name.
- Circles, channels and opportunity categories looked alike:
  - The Circle "Opportunities & Global Programs" had channels named like opportunity categories (Internships & Jobs, Scholarships & Fellowships).
  - The sidebar listed each Circle as if it were a page of its own.
- Programmes were split across sections: GIF was a top-level item, Step Up sat under Discover, and IELS Circle sat under Events.
- People had two implementations: `/dashboard/people` (legacy directory) and `/dashboard/connect/discover` (Connect).

**[Finding] Layout**
- The desktop sidebar floated 16px inside the viewport and was 288px wide. Content started at 352px.
- Every page was capped at `.iels-page` 80rem. The root font is 75%, so 1rem is 12px and the cap was 960px. On a 1920px screen that left about 600px of empty space.
- Each page then stacked a 36–48px H1, a description paragraph and bordered cards. A landing-page footer appeared inside the app.
- The Circle page in the founder's screenshot showed the result: a narrow column of stacked boxes and a mostly empty right side.

**[Finding] Profiles**
- Clicking a post author opened `/dashboard/connect/people/[id]`. That page used `connect_person`, which returns nothing unless the author opted into Discover (40 of 178 profiles) or is connected to the viewer.
- Most authors therefore showed "This member isn't available". The friction came from the data rule, not the UI.

**[Finding] Mobile**
- The dock was Home · Community · Discover (centre) · Events · More.
- "Discover" mixed courses, Step Up, opportunities, stories and materials.
- People and Inbox were hidden inside More. There was no inbox shortcut.

## 2. Benchmark research

These are desk research findings: vendor documentation, public help pages and product knowledge. No live user testing was done.

| Product | Pattern | Why it works | IELSco verdict |
|---|---|---|---|
| Discord | Narrow app rail, then a contextual channel list for the current server, then the content, then a member panel. Clicking a name or avatar opens a profile popout. Channels are always shown as `# name`. | The global and contextual levels are separate. A user always knows which server they are in, and `#` signals a channel at a glance. The popout makes identity one click away. User feedback complained when the popout hid roles and join date ([Discord community posts](https://support.discord.com/hc/en-us/community/posts/24401675784215-New-Profile-Display-Complaint)). | **Adopt:** the contextual community rail, `#` channels and click-for-profile. **Reject:** the server-per-community model (too many levels for IELSco's scale). |
| Circle.so | Spaces grouped into space groups in the sidebar. Version 3.0 moved top-level links into a header and simplified the sidebar. Circle warns that clever names create friction ([Circle blog](https://circle.so/blog/community-structure-mistake)). | Plain names, and the sidebar holds only spaces. | **Adopt:** plain names ("Applications & Advice", not "Opportunities"), grouping (Open spaces vs Programme spaces). |
| Mighty Networks | Global features (Feed, Members, Events) sit at the top of the left menu. Spaces below combine chat, feed, courses and events. Members see only the spaces they can access ([docs](https://docs.mightynetworks.com/for-hosts/setting-up-your-network/what-are-global-features)). | One navigation tree for learning and community. Access-gated spaces stay hidden. | **Adopt:** programme spaces gated by enrolment (already built in Phase 3), and the global feed above spaces. |
| LinkedIn | Five areas on mobile: feed, network, post, notifications, jobs. The desktop top bar has about seven areas, including Jobs. A profile is one tap from any name. | Jobs is a primary destination because it brings people back. Profiles are always reachable. | **Adopt:** Opportunities as a primary, prominent destination; profiles one tap from any name. |
| Instagram | Five dock tabs, with the profile avatar as the last tab. Messages live in the top bar. | The avatar tab makes "me" obvious, and the inbox stays reachable without taking a tab. | **Adopt:** the avatar "You" tab and an inbox in the phone top bar. |
| Slack | A collapsible sidebar with sections and unread bolding. A workspace switcher sits apart from channels. | Density and unread cues. | **Adopt:** a collapsible sidebar and unread counts on channels. |
| Coursera / Duolingo-style EdTech | "My learning" is separate from the catalogue. The home screen shows the next action. | The next step is clear. | **Adopt:** Learn split into My learning and Courses; Home shows what's next. |

## 3. Information architecture **[Decision]**

IELSco is one account (Elco-Pass) with five jobs: learn, find opportunities, belong to a community, meet people, and take part in programmes and events. Each job gets exactly one home.

| Primary destination | What it is for | Contextual tabs (inside the page, not in the sidebar) |
|---|---|---|
| Home | What's next for me | — |
| Learn | Improve English and skills | My learning · Courses · Materials · Stories · Practise with Elco ↗ |
| Opportunities | Find, save and track opportunities | Browse · My tracker · Jobs abroad |
| Community | Discussions in spaces and channels | A Discord-style rail: Feed, Mentions, spaces → `#channels`, programme spaces, Browse spaces |
| People | Meet and message members | Discover · Connections · Requests · Inbox · My Elco-Pass |
| Events | Live sessions | IELS Circle · IELSco Events · Member rooms |
| Programmes | Cohort programmes you apply to | GIF · Step Up |

The changes this makes:
- No accordions in the sidebar: 7 flat items instead of 21 nested leaves.
- Circles leave the sidebar and live in the Community rail.
- "Opportunities" means listings only. Discussion about applying happens in the Circle now named "Applications & Advice".
- Channels are always shown as `# slug`, so they never look like categories.
- `/dashboard/people` (legacy) stays routed under People.
- Account pages stay in the profile menu.

## 4. Desktop navigation and layout **[Decision]**

- **Sidebar:**
  - Docked full height at 264px, keeping the Elco AppShell visual language (item styles, profile card, Elco card).
  - Collapsible to a 76px icon rail. The choice is remembered on the device.
  - Community defaults to the rail on screens narrower than 1536px, so its channel rail has room, unless the member pinned the sidebar open.
- **Content:**
  - Content offset follows the sidebar width through a CSS variable.
  - `.iels-page` widened to 100rem (1200px); `--wide` to 140rem.
  - The app footer was removed: the app is not a landing page.
- **Workspace header:** every workspace except Home and Community shows a compact sticky header with the section name and its contextual tabs. Secondary navigation is in context, not in the sidebar.
- **Community:**
  - A full-height three-column workspace: the rail (spaces and `#channels` with unread counts), the content, and a context panel (about the space, new opportunities, Discord) from 1280px.
  - No page H1 stack.

## 5. Mobile navigation **[Decision]**

- **Dock:** Home · Community · **Opportunities (centre, emphasised)** · Learn · **You** (avatar).
- **[Hypothesis]** Opportunities is the strongest reason to return: new listings and deadlines. The centre slot should raise opportunity views per weekly active member.
- **Top bar:** logo, search, and Inbox with an unread badge (Instagram pattern), so People stays one tap away without a tab.
- **"You" sheet:** profile and Elco-Pass at the top, then People, Events and Programmes as full rows, then account settings, language and sign out.
- **Community on phones:** a space switcher plus a horizontal `#channel` bar replace the rail. Profile previews open as a bottom sheet.

## 6. Community **[Decision]**

- **Spaces:**
  - Global Growth, Applications & Advice (renamed from "Opportunities & Global Programs") and Cross-Cultural Connections.
  - Programme spaces (Phase 3) appear in their own "Programme spaces" group, only to members.
- **Purpose line:** each space shows what it is for, its member count, and whether it is open or a programme space.
- **Opportunity listings vs discussions:** listings stay in Opportunities. Posts link to them, and the preview card shows the live listing.

## 7. Public profile and Elco-Pass **[Decision]**

- **One click:** a name or avatar anywhere (posts, replies, chat, mentions, member lists) opens a profile popover on desktop or a bottom sheet on phones. It shows:
  - name, avatar, member since, community roles and badges (as the member chose to show them);
  - Elco-Pass fields (bio, languages, interests, goals) only when the member is discoverable or connected;
  - actions: View profile, Connect / Message.
- **Data:** the new `member_preview()` RPC (migration 20270119000000).
  - Every member with an Elco-Pass has a basic community card.
  - The full Passport card follows the existing discoverable-or-connected rule.
  - Blocked pairs and signed-out visitors get nothing.
- **Profile page:** members who aren't discoverable now get a basic public profile instead of "not available".

## 8. User journeys **[Decision]**

1. **New visitor:** the public site → /opportunities (no sign-in needed) → an opportunity page ("Discuss with the community") → sign in → back to the same page.
2. **New member:**
   1. Home shows the next steps: Elco-Pass, first space, first opportunity.
   2. The Elco-Pass makes the member findable.
   3. The Community rail shows open spaces to join by posting.
   4. People → Discover finds members.
3. **Community member:** Community → Feed or a `#channel` → reply or react → click a name to see the profile → Connect. They come back through Mentions, alerts and unread counts.
4. **Learner:** Learn → Courses → enrol → My learning → materials and sessions. Classmates are in the Elcourse programme space.
5. **Opportunity seeker:** Opportunities → Browse → open a listing → Save → My tracker → Discuss → apply on the official page → share progress.
6. **Programme participant:** Programmes → GIF or Step Up workspace → the programme space in Community → Events.

## 9. Business objectives and success metrics

**[Finding] Baselines, 21 Nov – 18 Dec 2026** (production database, aggregates only):
- 168 sign-ups. Of the 157 who joined before 12 Dec, **6 (3.8%)** set up an Elco-Pass within 7 days. 41 Elco-Passes exist in total.
- **0** community posts, chat messages or reactions in the 4 weeks. One post exists in total (29 Oct).
- **21** connection requests sent.
- **0** opportunities saved to the tracker, and 0 bookmarks.

The bottleneck is activation, not navigation. **[Decision]** Home now opens with a Get started checklist of 5 steps (Elco-Pass, say hello in a space, track an opportunity, connect, join a speaking session), each checked from the member's own records.

**[Not done]** Client events (`nav_click`, `sidebar_toggled`, `member_card_opened`) are in the code but switched off in production: `NEXT_PUBLIC_ANALYTICS_ENABLED` is not set, and custom events need a paid Vercel plan. That is a Founder decision. Database metrics below can be re-measured on 16 Jan 2027 (4 weeks after release).

| Objective | Metric | Hypothesis |
|---|---|---|
| Activation | % of new sign-ups who complete an Elco-Pass within 7 days | Profile previews make a Passport visible and valuable, so completion rises |
| Engagement | Weekly members who post, reply or react | The rail and unread counts raise returns to Community |
| Networking | Profile previews opened per weekly active member; connection requests sent | Previews in one click raise requests |
| Opportunity discovery | Opportunity detail views and saves per weekly active member (phones) | The centre tab raises views |
| Retention | Week-4 return rate of new members | — |
| Cross-sell | Clicks on "Practise with Elco" from Learn and opportunities; Elco upgrades from IELSco referrals | — |

Feature priority:
- **Essential:** Home, Opportunities, Community, Learn, profiles.
- **Supporting:** People and Inbox, Events, Programmes.
- **Hidden until needed:** Quick Match (feature flag), legacy People directory.

## 10. Implementation status

See section 11 (QA) for what was verified. **[Not done]**:
- A Home page redesign beyond the new width and shell.
- Visual refresh of every page body (each page keeps its own content components).
- Search across the whole app (the Company OS has one; the member app does not).
