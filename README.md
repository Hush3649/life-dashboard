# Life dashboard

An installable web app that keeps working offline and syncs between devices. This repository holds code only: no personal data, and no secrets.

- **App:** Preact and TypeScript, hosted on GitHub Pages (pushed to `main`, published by `.github/workflows/deploy.yml`).
- **Data:** every device keeps a full copy in IndexedDB. Supabase holds the synced copy, behind sign-in and row-level security (`supabase/migrations`). Only one account can exist.
- **Live connections** (Google Calendar, Garmin, Monzo, smart meter): `supabase/functions/links` brings data in every 15 minutes (`<SyncLine service="monzo" />` shows that on a page, with an update button) and writes rows to `records`. It is deployed with "verify JWT" off, because it checks each caller itself. Keys are typed into the Connections page and kept in `private.links`, which no browser can read. They never go in this repository or back to the web page.

## Run it

```
npm install
npm run dev          # local only, no account needed
npm test             # logic
node tests/browser/smoke.mjs                    # the whole app in Chrome, desktop and phone
node tests/browser/home.mjs                     # home cards, dragging, pictures, right-click menus
node tests/browser/everyday.mjs                 # the one box, sorting thoughts, Home in tabs, the short sidebar, a phone's first screen
node tests/browser/sidebar.mjs                  # own sections, archive, sidebar size and reset
node tests/browser/home-pages.mjs               # countdowns, wishlist, maintenance, recipes, shopping
node tests/browser/renewals.mjs                 # renewals: MOT, insurance, passport
node tests/browser/joined-up.mjs                # tasks on Home, today's three, goals that fill by themselves, offers
node tests/browser/goals-areas.mjs              # goals, bucket list, not to do, life areas
node tests/browser/money-goals.mjs              # Money goals in Finance, tabs on Big goals
node tests/browser/island.mjs                   # the island, areas on other pages, To do by area
node tests/browser/paths.mjs                    # milestones inside milestones, moving tasks, stickies and pins
node tests/browser/fitness.mjs                  # fitness and sleep
node tests/browser/evening.mjs                  # the evening look back, notes that mention a goal
node tests/browser/compare.mjs                  # comparing runs, lifts and months, strength beside a running plan
node tests/browser/research.mjs                 # research space
node tests/browser/finance.mjs                  # finance and subscriptions
node tests/browser/house.mjs                    # smart home, against a pretend Smart Life
node tests/browser/departures.mjs               # departures, against pretend bus and train services
node tests/browser/mind.mjs                     # notes, lists and bookmarks
node tests/browser/second-brain.mjs             # tags, extra sections, post-its, important notes
node tests/browser/shelves.mjs                  # books, films and music, with the databases stood in for
node tests/browser/links.mjs                    # connections, and what they bring in
node tests/browser/briefing.mjs                   # weather and the morning briefing, against a pretend forecast
node tests/browser/player.mjs                   # laptop media; PWSH=<pwsh> also runs the real helper
node tests/browser/orb.mjs                      # the desktop orb: setting it up, filing what it sends
node tests/browser/capture.mjs                  # quick capture, typed and shared
node tests/browser/cat.mjs                      # the cat: coats, roaming, giving room, being carried
node tests/browser/review.mjs                   # the weekly review
node tests/browser/habits.mjs                   # habits and keeping up
node tests/browser/tv.mjs                       # the television page, and the code that lets it in
node tests/browser/sync.mjs                     # two devices, offline edits, remote sign-out
supabase/tests/run.sh                           # database rules, in a throwaway Postgres (not as root)
```

## Smart home

`src/pages/house` asks the server function `supabase/functions/smart-home`, which talks to Smart Life (Tuya's personal key) and Alexa routines (Voice Monkey). Deploy the function with "verify JWT" on. The keys are pasted into the page once, checked, and kept in `private.connection_keys`, which no browser can read. The Smart Life key is a trial service: if it ends, only this page is affected.

TP-Link plugs (Kasa and Tapo) come through TP-Link's own cloud, the way its phone apps do it (`tplink.ts`). TP-Link does not support this, so it may stop. The function needs a row in `private.connection_keys` called `tplink-apps`, `{"kasa":[id,secret],"tapo":[id,secret]}`, which must not go in the repository; without it this part is off. The password is used once and not kept.

## Departures

`src/pages/departures` asks `supabase/functions/departures` (deploy with "verify JWT" on), only while someone is looking. Trains come from National Rail's free Live Departure Board on the Rail Data Marketplace; buses, and trams where it has them, from City of Edinburgh Council's free Bus Tracker API ([guide](https://www.edinburghtraveltracker.com/resources/docs/open_api_guide.pdf)). Each needs a key, typed into the page and kept in `private.connection_keys` as `national-rail` and `edinburgh-bus`. Both credits at the foot of the page are required. `stations.json` is cut down from [uk-railway-stations](https://github.com/davwheat/uk-railway-stations) and stays under the ODbL.

## Energy

`src/pages/energy` shows what the smart meter measured beside what was paid to the supplier. `bright.ts` in the links function reads Bright (Hildebrand's free app for any UK supplier), which [documents this for individuals](https://docs.glowmarkt.com/GlowmarktAPIDataRetrievalDocumentationIndividualUserForBright.pdf). There is no key, so the Bright email and password are kept in `private.links`. Readings are late and can have gaps: `slots` says how many of a day's 48 half-hours have arrived, and only whole days count towards averages.

## Fitness comparisons and plans

`src/pages/fitness/compare.ts` has the sums, with no storage in it, and `against.tsx` shows them.

- **A run against others:** earlier runs within a fifth of its distance, at most five. Reasons are only offered from what is logged (sleep, training before it, weight, effort, rest, weather, treadmill or outdoors) and are worded as clues. Climb is shown and never given as a reason, because the watch takes it from GPS. To add a reason, push a `Clue` in `against()`.
- **A month against another:** four whole weeks against the four before, 12 weeks back or 52 weeks back. To add a measure, add an entry in `measures()`; it must return null when there is too little to go on.
- **Running fitness** is heartbeats a kilometre. It stands in for VO2 max, which Garmin does not share on this route.
- **Past weather** (`air.ts`) asks Open-Meteo about the town chosen for the forecast and the day. It never sends the route.
- **Strength beside a running plan** is a second plan, so changing either one leaves the other alone. What a week suggests is in `tipsFor` in `plan.ts`, and nothing changes until it is accepted.

## Weather and morning briefing

Two home page cards with no page of their own, listed in `src/pages/home/builtin.ts`. `src/weather` gets the forecast from Open-Meteo (free for personal use, no key, credit link required) straight from the browser; only the chosen town's position is sent, and the last forecast is kept on the device. `src/briefing` reads everything from other pages' `dates`. A calendar event counts as a shift when it was added from the card or its title says so (`soundsLikeShift`). Training plans keep night shifts and the day each one finishes free (`src/pages/fitness/nights.ts`).

## What joins the pages up

- **Today's three** (`src/today`) are not records. A task or milestone is one of them while its `top` is that day. Draw them anywhere with `<TodayThree day={day} />`; `topFor(day)` lists them.
- **Goals that fill by themselves.** A goal or milestone can have a `measure`: a pot, a savings goal, a training plan, a fitness goal, a habit, workouts a week or protein. `src/pages/goals/measure.ts` works it out each time, and `progress()` and `part()` use it in place of ticks. To add a kind, give `Measure` and `reading()` a case.
- **Goals on other pages.** `goalsFor(page)` in `src/pages/goals/Glance.tsx` lists the open goals a page should show: those of the life area it belongs to, and those it fills. `<GoalsHere page="fitness" />` draws them. Finance reads `moneyGoals()` in `life-goals.ts`; a goal with `saving` set and that `fin-goal` are one thing, so draw it once.
- **Everyday XP** (`src/pages/goals/everyday.ts`) is one `xp:day:<day>` record, worked out again for the last week, so nothing has to award it.
- **Offers** (`src/offers`) say what an empty page could be filled with. Nothing is added without a tap, and a no is kept in the `offersOff` setting.
- **Sleep.** Hours typed before the watch sent any give way to it. Hours changed after it did are marked `fixed` and stay (`20270102080000_sleep_from_watch.sql`).

## On a television

`tv.html` and `src/tv` are a second, much smaller page at `/tv`, for a television's web browser (Silk on a Fire Stick, or the app below). Everything is sized from the screen and buttons are big enough for a pointer moved with a remote, because Silk keeps the arrow keys for its pointer and passes on only Play/Pause. Where the arrows do arrive, `arrows.ts` moves the highlight.

The right side is a board of cards. `layout.ts` lists them and holds everything that can be chosen: which cards, their order and size, text size, columns, the view behind them and the dim hours. `pack` turns that into pages. It can be changed on the television (Arrange) or under Settings (`src/pages/preferences/ArrangeTv.tsx`), and is kept with the television on the server. To add a card, give it a line in `CARDS`, a body in `cards.tsx` and a line in `has` there; cards with nothing to show are left out. Sizes on the board are in `--u`, not `rem`, so that the text size works. The views of Edinburgh are in `src/art/edinburgh`, with credits. `Cat.tsx` lets the cat climb whatever is on the board; his tree is drawn by `tools/cat/tree.mjs`.

A television is never signed in. It makes a long random key, shows six digits for ten minutes, and reads nothing until a signed-in device approves them under Settings (`tv_ask`, `tv_approve`, `tv_read` in `supabase/migrations`, latest in `20270101100000_tv_layout.sql`). Then it can read only the parts that were ticked, and only the fields listed in `private.tv_fields()`, for 30 days. The one thing it can write is its own arrangement (`tv_layout`), and it keeps no records on itself. What it may show can be changed from a signed-in device without a new code (`tv_arrange`). To let it show something new, add the kind and its fields there in a new migration, and the part to `src/tv/parts.ts`. Money, notes and the diary are left out on purpose.

`android/` is the Fire Stick app, `public/tv.apk`: one screen that shows `/tv`, keeps the television awake, and gives that page one extra object, `LifeBox`, which lists the installed apps, opens one, and says whether to open at start-up (`src/tv/box.ts`). Opening by itself works up to Fire OS 7. From Android 10 on it would need the permission to draw over other apps, which is left out on purpose because Amazon may stop a sideloaded app that asks for it. A change to the page needs no new app. To change the app itself, raise `versionCode` in the manifest and run `android/build.sh`, which says what it needs. It must be signed with the same key each time; the key is not in this repository. It installs on Fire OS, not on Vega OS sticks.

## Laptop media

`src/player`: the "Now playing" home card, and connecting a laptop on the Connections page. A web page cannot see other programs, so `public/laptop-media.ps1` runs on the laptop and uses Windows' own media controls (`GlobalSystemMediaTransportControlsSessionManager`), which covers Spotify, browsers and most players without an account at any of them. It needs only the Windows PowerShell 5.1 that comes with Windows; keep the file plain ASCII. The helper has a random key, tied to the owner by a six-digit code (`player_ask`, `player_approve`, `player_beat` in `supabase/migrations/20270101110000_player.sql`). The key can only say what is playing, list the programs it may open, and collect button presses. Besides that list the server holds the present moment only, and clears it when the laptop goes quiet and the dashboard next looks. The helper looks for presses every 1.5 seconds while somebody is watching the card and every 5 otherwise. An installed helper does not update itself: after changing the script it has to be downloaded and run again, which keeps the connection.

The helper also opens programs. It lists the shortcuts (`.lnk`, `.url`) in one folder on the laptop, "Life dashboard programs", and opens one when `player_press('open', name)` asks (`20270101220000_player_open.sql`). Only the person at the laptop decides what is in the folder: the server refuses names that are not listed, and the helper compares the name with the files that are there and never makes a path from it. Keep both checks.

## Desktop orb

`public/desktop-orb.ps1` is a glass globe on the Windows desktop: a click opens the dashboard, a right click opens a panel to write notes, tasks, diary lines and shopping, and to see what is on. `src/orb` sets it up (Connections page), files what arrives and writes the summary it shows. It is joined by a one-time link instead of a code (`orb_invite`, `orb_join` in `supabase/migrations/20270102081000_orb.sql`). Its key can read that summary and leave things in a tray, and nothing else: it never touches `records`. After each sync a signed-in dashboard takes what is in the tray, saves it through the pages' own functions, and only then says it is filed, so nothing is lost or filed twice. Ticks name a page, a day and a record, and run that page's own `toggle`.

The script compiles nothing, because Smart App Control may stop that: it is XAML and Windows PowerShell 5.1, and borrows the few window calls it needs from Windows Forms. Keep it plain ASCII. Negan is called through his own helper on 127.0.0.1:47315, with `hello`, `out` and `home`. An installed orb does not update itself; it says which version it is with a `desk|v|n` tick, kept as the `deskReady` setting.

`src/orb/desk.ts` has the cards that stand on the desktop: Diary, Quick notes, Today, Tasks, Shopping, or any page with dates or things to list. Which ones is the `desk` setting, what they show travels in the summary, and what is written or changed on them comes back as ordinary items and `desk|on|…` or `desk|off|…` ticks. While the dashboard is the front window the orb looks for a new summary every five seconds, otherwise every ten minutes. `tests/desktop/orb.mjs` and `orb-setup.mjs` try it on a real Windows desktop, through `.github/workflows/desktop-orb.yml`.

## Quick links

`src/shell/links.ts` decides what a link may open: web pages, the programs in `PROGRAMS` (only those kinds of link, so add to the list rather than loosen it), or a shortcut on the laptop. Logos are an uploaded picture, a mark from `src/art/logos.ts` (made by `tools/logos/make.mjs`), the site's own icon asked of the site itself, or a letter.

## Quick capture

`src/capture`: one box for a thought, at the top of Home (`Think.tsx`) and opened by the button at the top, Alt+N, the app icon's menu or Android's share menu (`share_target` in the manifest, which opens `./?title=&text=&url=`). Saving asks nothing. The thought is a quick note with `sort: true`, and waits in a pile on Home, in the inbox and in the weekly review (`Pile.tsx`) until it is made a task, a plan (a goal), a diary line or a note. `sort.ts` does that: the note always stays with its words as written, and `made` says what it became. "File it now" in the box is the other way, for one that is wanted somewhere straight away. `guess.ts` suggests where it belongs, `file.ts` saves it with that page's own `add` function. Open it from anywhere with `openCapture(text)`. Nothing is saved until Save is pressed, because any web page can link to that address.

## The cat

`src/creature`: `acts.ts` lists what it does, `moves.ts` how each pose moves (which drawings, how long, and what it passes through between two poses), `Creature.tsx` moves it about, `state.ts` holds stages, poses and coats. Its pictures are drawn by `node tools/cat/draw.mjs src/art/cat`; a new coat is an entry in `COATS` there and in `state.ts`, a new drawing one in `MORE` there and `FRAMES` in `moves.ts`, in the same order. Mark anything it must never cover with `data-keep-clear`.

**On the Windows desktop.** A page cannot draw outside its window, so `public/desktop-cat.ps1` draws him there: a script for the Windows PowerShell 5.1 that comes with Windows, with its C# inside (C# 5, plain ASCII). While the mouse holds him outside the window, `desktop.ts` tells the helper, which shows him under the pointer. Dropped over the dashboard's window, he goes back in. The helper listens on 127.0.0.1:47315 and answers only the dashboard's own origin. It gets his pictures, movements and acts from the page, so changes to those need no new helper. After changing the script itself, raise `v` in it and `NEWEST` in `desktop.ts`: an installed helper does not update itself. He moves icons through the desktop's own `IFolderView2`, positions only, two at most, and puts back those nobody has touched since. `tests/desktop/run.mjs` tries all of this on a real Windows desktop, through `.github/workflows/desktop-cat.yml`.

## The look

Dark glass over a blurred night photo. Only the map, the rooms and the cat are pixel art; everything else is smooth.

- Cards: `.card` is the glass. Put `<Photo of="city" />` first inside one for a picture that fades out under the writing (`top` fades downwards). Photos are in `src/art/photo`; credit new ones in `CREDITS.md` there and use only free licences.
- `PageHead` shows the page's own symbol, colour and photo, which are set in `src/core/looks.ts`.
- Icons: `<Icon of="wallet" />`, names in `src/core/icons.tsx` (Lucide). `<Tile icon="wallet" tint="var(--green)" />` puts one on a soft square.
- Colours: `--blue --green --teal --yellow --orange --red --pink --purple --grey`, `--good --warn --bad`, `--accent` for the one main action. Surfaces: `--glass` for cards, `--raised` for fields and tracks, `--panel` for anything that must not be see-through, `--line` for hairlines.
- Shapes: `--radius` for controls, `--radius-card` for cards, `--radius-small` for small marks. Progress is `<span class="progress"><i style="width:40%" /></span>`, tinted with `--tint`. Big numbers are `.figure`, small labels above them `.eyebrow`.
- The app's icon is a red heart: `public/heart.svg` for browser tabs, `heart-192.png` and `heart-512.png` for installed apps. Give a changed icon a new file name, or installed copies may keep the old one.
- Nights: `src/core/nights.ts` lists them, and `night()` is the one on show; "Match the weather" takes it from the forecast (`src/weather/outside.tsx`). A new one needs its colours in `theme.css`, `MOOD` in `pages/home/island.ts`, `MOODS` in `pages/house/scene.ts`, `MOOD` in `tools/street/draw.mjs` (run it to draw the street), its weather in `pages/home/alive.ts`, a swatch in `pages.css` and a `back-<id>.webp`.
- No square meters, hard borders, dashed boxes or coloured stripes down one side.

## Home and menus

- `src/pages/home`: `cards.tsx` says what can be a card (built-in ones in `builtin.ts`, page widgets, sidebar sections, pinned things), `layout.ts` packs them into columns, `Grid.tsx` moves them. A widget that returns nothing is hidden, unless the card was added by hand: then a plain card for that page shows.
- Home has three shapes (`homeShape()`). In tabs (`homeTabbed`, the usual way) `tabs.ts` says what the tabs are and which one a card belongs in until it is moved (`usualTab`), `Tabs.tsx` draws them, and a computer offers to move what does not fit on the screen. Widths, heights and columns there are kept in `inTab`.
- Home in sections (`homeParts`) gives each sidebar section its own `Grid`; `partOf` says which one a card is in and `spans` lets small sections share a row. Widths, heights and columns chosen there are kept in `inPart`, apart from those of the one board. `spots()` always gives the ones in use, so save through `saveSpots`, `savePart` or `changeCard`.
- Each thing once (`homeOnce`): what the briefing shows is in `saidAlready()` (`once.ts`). Leave those ids out of any other card that lists tasks or dates.
- The `homeScale` setting, and `scale` on one card, size cards as a whole with CSS `zoom` (computers only), so build cards at normal size. A card can be half a column wide (`layout.ts` counts in half columns) or given a height by hand, where it scrolls inside itself. Every look is in the card's `HomeSpot` and can be reset.
- Views: list more ways of showing a card in `views` (on the page for its `widget`, or on a `HomeCard`), and read the chosen one in the card with `useCardView()`. "Just the heading" comes by itself, and so does "List" for pages with records or dates.
- Any other page can be shown smaller, bigger or as a list (`pageScale`, `pageList`, `Sizes.tsx`). `getBoundingClientRect` gives screen pixels there; divide by `currentCSSZoom` before writing them back into a style.
- `happening.ts` says what is in the calendar today, for the line under the greeting.
- Right click: give a row its own menu with `openMenu(e, items, title)`. Anything without one gets the page's menu from `src/shell/Menus.tsx`. Mark rows with `id="rec-<id>"` or `data-rec="<id>"`, and choices added once with `menuExtras` show up on all of them.
- Pictures: `<Photo>` and home cards can be changed or removed by right click. Choices are `card-picture` records, uploads are ordinary files.
- Names: Everything on show can be renamed. An ordinary record gets `renameItem(value, save)` in its menu. Things that come with the app, such as pages, sidebar sections and home cards, get `renameNamed(what, first)`, kept as `name` records (`src/core/names.ts`). A page's `title` and `groupName(id)` already give the chosen name. Put a widget's heading in `<CardName>` so renaming its card works.
- Anything that can be added can also be edited and deleted, entries in a history included. Names from a bank or a smart home service are never overwritten, because each refresh writes them again: the chosen name sits beside them (`fin-shop`, `called`, `labels`, `place`).
- Sidebar: short (`sidebarShape`, a line for each section with one open at a time, then starred and lately used pages) or one long list. Lately used pages (`recent` in `core/nav.ts`) stay on the device.
- Sidebar: sections, their order and what is in them are settings (`layout`, `sections`, `sectionsOff`). `currentLayout()` is what shows, `fullLayout()` also has what is archived: change the order with that one. A tab is a page id or `rec:<record id>`, so check `getPage(tab)`. Steps that can be undone are in `src/shell/sections.ts`.
- Archive: `archive(id, along)` in `core/store.ts` hides a record everywhere by treating it as deleted, marked `_archived` so that it is never cleared away. Any row with `data-rec` offers it if its kind is in `src/archive/menu.ts` or says `archive: true`. An archived page drops out of `allPages()`, so its dates, reminders and cards go quiet; `everyPage()` still has it.
- `data-out="<card id>"` inside the sidebar lets a thing be dragged onto the home page.

## Sections on a page

Give a page with more than one part to it `<Parts page="finance:overview" list={[{ id, title, el }]} />` (`src/core/Parts.tsx`). Its heading then shows Arrange, and each part can be moved, folded and hidden, kept in the `pageParts` setting. Add `head: true` to show the title with a line beside it, and leave it out when the card inside has a heading. Keep the `id`s: saved choices use them. New parts go after the one they follow in the list. Figures that matter most stay above, outside `Parts`. Finance's `.stats` is the strip for those.

Finance holds one pay period up to another in `finance/compare.ts`: a running period is cut at the same day on both sides, and days from before the payments start are missing, never zero. `finance/split.ts` shares money between a buffer, debts, goals and savings. The split in use is a setting (`fin('split')`), counted in every forecast, and each amount ticked off as moved is a `fin-move`.

Payments nobody has given a category (`unsorted()` in `finance/sums.ts`) are asked about once for each shop on the Spending tab. Moves between a person's own pots are behind a button in the list of payments, never in what was spent.

## Trackers, questions in search, and long lists

**Trackers** (`src/pages/trackers`) keeps whatever a person wants to write down: a number, a yes or no, a score, money or words. A `tracker` says what it is and a `tracker-entry` is one answer on one day. With `adds` on, a day's entries are added up; otherwise the latest counts. A day with nothing written down is a gap, never a zero. Each tracker can have a card on Home and a daily question, and can be saved as a spreadsheet.

**Questions in search.** `src/core/ask.ts` reads which days a question names and which words are left. A page answers for its own records with `answers` in its `definePage`, returning nothing when the question is not for it; `src/shell/Search.tsx` adds dates from every page ("when is the MOT", "what is due this week"). Each answer says what it was worked out from. Typing a tracker's name and a value ("mood 4") writes it down.

**Long lists** are one surface with lines between the rows (`rows` in settings: Compact or Roomy). The **Inbox** shows what has not been read first. What was unread on arrival stays where it is until the page is opened again. In **Keeping up**, a bar's colour means how it is going, not which page it came from.

## Add a page

Make `src/pages/<id>/index.tsx` that default-exports `definePage({...})`. Nothing else needs editing, so pages can be built side by side. `src/core/registry.ts` documents every option and `src/pages/todo` is a full example.

| You give | You get |
| --- | --- |
| `id`, `title`, `icon` (a name from `icons.tsx`), `group`, `component` | A tab that can be starred, dragged, pinned and searched |
| `kinds` | Your records in search and recently deleted |
| `dates(from, to)` | Entries on the calendar and home page, and inbox reminders when `remind` is set |
| `notices()` | Inbox lines that are not simply "a date is near" |
| `checkins()` | Daily question cards on the home page; `save` writes the answer to your records |
| `widget` | A card on the home page |
| `homeCards()` | More home page cards, one for each thing pinned there |
| `quickAdd`, `addOnDay` | "Add ..." in search and in the calendar's day panel |

Rules that keep it working:

1. Save with `collection<T>('my-kind')` from `core/store.ts`: `all`, `get`, `add`, `patch`, `remove`. Saving, sync, undo and backup come with it. One record per thing, never one big list in a record: the later edit of a record wins.
2. Read `collection.all` or a signal while drawing and the page redraws itself.
3. Delete with `remove` and offer undo with `toastDeleted`. Use `purge` only for "delete forever".
4. Dates are `YYYY-MM-DD` strings through `core/dates.ts`. Never use `toISOString` for a day. Repeats use `Repeat` and `occurrences`.
5. Draggable lists keep an `order` number: `useSortable`, `reorder`, `nextOrder`.
6. Pictures and attachments: `addFile` returns an id to keep; show it with `<FileImage>`.
7. Say what happened with `emit('activity', { type: 'page.thing' })`. The creature and XP listen.
8. Handle `route.value.focus`: it is the record to show when someone arrives from search or the inbox.
9. Use the parts in `core/ui.tsx` (`Dialog`, `confirmBox`, `openMenu`, `toast`, `Field`) and colours from `styles/theme.css` only. Browser `alert` and `confirm` are not used.
10. Open addresses people typed through `safeUrl`.
11. New embeds or outside hosts need adding to the security policy in `index.html`. Spotify and YouTube (`youtube-nocookie.com`) are already there.

**Areas and the island.** A life area is the one place things belong together. `src/pages/areas/due.ts` says what is in it: tasks and goals through `areaAt(id)`, and what its pages have due. A page belongs to one area: `pages` on the area once chosen, a guess from the area's icon until then (`USUAL`). Its `dates` then count towards that area with nothing more to do. `openArea.value = id` opens an area's panel over any page. The island (`src/pages/home/island.ts`) is drawn in the browser, one building per area, and grows with them. An area's icon picks its building; a new icon needs a `place` in `areas/icons.ts`, and a size and a drawing in `island.ts`. Lights are on where something is due. To do's "Everything" view (`todo/everything.ts`) lists what other pages keep without copying it.

**The living island.** `island.ts` paints what stands still, once. `alive.ts` draws what moves over it, eleven times a second and only while it is on screen: the sea, smoke, the ferry, the lighthouse, the weather. `people.ts` is how the people look and spend their time, and `folk.ts` is what each stands for, read from other pages: fisherman (money put by), runner (training), postie (thoughts to sort), builder (the first open goal, a floor for each milestone), gardener (habits; a garden grows beside a place as things are finished there), keeper (goals reached; fireworks on the day). They never nag. Now and then one of them feeds or strokes the cat (`care` on the bus). `Living.tsx` puts it on the page, on the island and on the street. With reduced motion it is one still picture.

**Paths and pins.** A goal has a main path and any others (`goal-path`). A `milestone` sits on a path or, with `parent`, inside another milestone. Tasks are always `todo` records: `at` is the goal, path, milestone or area they belong to, so they show in To do and on the calendar too. `placeOf(id)` in `src/pages/goals/data.ts` says where an id points. `src/pins` hangs stickies (`quick-note`), checklists (`list`) and reminders (`reminder`) on any record through their `on`, and pins any record to the top of a page or to Home. Give a row `id="rec-<id>"` or `data-rec="<id>"` and its right-click menu gets those choices; `<ClipChips id />` shows what hangs on it.

**Notes as a second brain.** A `note` or `quick-note` has `tags`: ids of any record, `page:<id>`, or `#word`; a #word written in the text counts too, and a word that is the name of an area, goal or page points at it. `notesAbout(id)` in `src/pages/notes/tags.ts` gives the notes on anything, with an area including its goals. `<TaggedNotes id />` shows them, and every page shows those tagged `page:<its id>` at its foot. `SECTIONS` in `notes/data.ts` are the ready-made sections anyone can add to one note or to the format; their ids must never change.

Older notes that only mention a goal or an area are offered under `<TaggedNotes>`: `mentionsOf(id)` looks for every telling word of its name (`PLAIN` lists the words that tell nothing). "Add here" tags the note; "Not about this" puts the id in the note's `not`.

**The evening look back.** `src/today/EveningCard.tsx` is on Home from six in the evening until it is finished (`eveningDone`) or the day ends. It lists what was done (`didOn`), adds a line to the day's diary, and picks tomorrow's first task by giving it tomorrow as its `top`, so it leads Today's three in the morning.

A note kept in a life area (`area-note`) is listed with the others under All, tagged with its area, and opens in the area.

**Post-its and important things.** Both are pins (`src/pins/Float.tsx`), on the made-up pages `screen` and `important`, so any record can be one. A post-it's place is a share of the free space, which keeps it on screen at any size. The paper look and the colours are in `src/pins/paper.tsx`: a sticky keeps its colour in `tint` (a name from `PAPERS` or any `#rrggbb`), and anything else on the screen keeps one with its place.

**Tasks in a note.** The `tasks` section (`src/pages/notes/DayTasks.tsx`) shows real To do tasks for the note's day, and nothing about them is stored in the note. Today's three is drawn above them, and they leave those out. It took the place of "Top three": a saved format that still has that one gets the tasks instead, and words written in it stay in their note.

**Books, films and music.** The shelves sit inside Lists (`src/pages/lists/shelves`). One `media` record is one title, however many copies are owned: `formats` lists them and an empty list means not owned. `find.ts` asks Open Library, MusicBrainz with the Cover Art Archive, and Wikipedia, straight from the browser, with no keys and at most about one request a second. Only the words searched for are sent.

**Habits.** `src/pages/habits/data.ts`. A `habit-mark` is one habit on one day, with the id `habit-mark:<habit>:<day>`, so a tick made in a note, on Home or on the page is the same record. Draw a day's ticks anywhere with `<HabitTicks day />`. Automatic ticks (a run, a diary entry, a task for a goal) are never stored: `autoDays` works them out from the other pages' records, and a mark made by hand wins. To add a new kind, extend `Auto`, `autoDays`, `autoText` and the editor. `keeping.ts` measures everything kept up week by week, habits or not: add a line with `add(...)` in `allTracks`.

Kind names in use: `goal-path`, `reminder`, `pin`, `todo`, `todo-list`, `event`, `quick-note`, `quick-link`, `file`, `setting`, `name`, `card-picture`, `checkin`, `notice-state`, `countdown`, `wish`, `maintenance`, `maintenance-log`, `renewal`, `recipe`, `shopping-item`, `goal`, `milestone`, `quest`, `xp`, `bucket-item`, `not-todo`, `not-todo-slip`, `area`, `area-note`, `area-file`, `area-pulse`, `note`, `note-format`, `list`, `list-item`, `media`, `media-shelf`, `bookmark`, `bookmark-folder`, `fit-workout`, `fit-food`, `fit-weight`, `fit-steps`, `fit-sleep`, `fit-goal`, `fit-plan`, `fit-session`, `fit-target`, `fit-burn`, `fit-track`, `fit-profile`, `research-project`, `research-block`, `subscription`, `fin-account`, `fin-transaction`, `fin-shop`, `fin-category`, `fin-income`, `fin-goal`, `fin-goal-entry`, `fin-move`, `fin-debt`, `fin-debt-payment`, `fin-planned`, `fin-scenario`, `fin-dismissed`, `fin-setting`, `house-device`, `house-scene`, `house-routine`, `house-link`, `google-event`, `link-status`, `travel-stop`, `energy-day`, `review`, `priority`, `habit`, `habit-mark`, `keeping`.
