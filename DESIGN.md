# Student Recruit 360 design brief: how every screen must look, move and feel

The owner's standing instruction (20 Nov 2026). Every change to a page, a card, a window or a style follows this file. CLAUDE.md
points here, so every session reads it before front-end work. The front end is the product. Student Recruit 360 is treated as an Apple product:
premium, calm, quiet and exact. The measure is apple.com itself, not "inspired by" it.

## The Mock Team's Chrome look (the owner, 3 Dec 2026), now every team's (4 Dec 2026)

The owner approved the "Chrome style" design for the Mock Team (canvas "Mock Team view, Chrome style design") and asked that
every corner of the Mock Team's pages use it. The same day the owner approved the same look for the **Application Team** (canvas
"Application Team view, Chrome style design"): one menu, one student card, one All Students and one Universities for both teams,
drawn by the same rules, so there is no difference between them. The same day the owner approved it for **every branch** (canvas
"Branch view, Chrome style design"): Today, Dashboard and the shared pages, with the same menu. On 4 Dec 2026 the owner approved it for
**Admin** (canvas "Admin view, Chrome style design", answer 22) and asked for it for **the Manager and the Follow-up Team** too, the
design approved by the same review method (answer 23: every page, window, side panel and menu checked in light and dark against the
same part on Admin's pages for the Manager, and on the Application and Mock Teams' pages for the Follow-up Team). A person in more
than one team gets it as well. So **every account is in the Chrome look**; the Apple values of section 2 are only the source the
Chrome look is built from. **The layout stays as approved; only the look changes**, to the look of Google
Chrome's own pages (Google's Material design). For every account, on every page they open (Today, Bookings, Dashboard, All Students,
Partners, Events and marketing, Universities, a University, Interview guidelines, the student card, the account pages, Users,
Activity, every window and message), this replaces the Apple values of section 2:

| What | The Chrome look |
|---|---|
| Fonts | Google Sans for titles, the menu, tabs, buttons and table heads; Roboto for reading text (both SIL Open Font License, served from `shared/fonts/`) |
| Weights | titles 400; emphasis 500 (Apple's 600 to 800 become 500); no negative letter spacing; labels in sentence case, not capitals |
| Colours | frame and page #f8fafd, cards and windows #fff, tints #f0f4f9, controls #e9eef6; words #1f1f1f, second words #444746; hairlines #e1e3e1, #c4c7c5; fields #747775; Google blue #0b57d0 (pressed #0842a0), chosen #d3e3fd with #041e49; Google's red, orange, yellow, green, purple for meanings |
| Shapes | cards 12px corners with Google's first shadow and no outline; windows 28px; fields 8px; buttons and chips stay pills |
| Menu | the approved canvas look (answer 43, 6 Dec 2026, `HAND9`): a grey column #f4f5f7 (dark #1c1d20) with a hairline on its right, IBM Plex Sans 14px (`shared/fonts/`, SIL Open Font License), 40px rows with 10px corners, the chosen page #e4e7ec (dark #33363b) and semi-bold; the canvas's mark at the top (answer 45: a 32px green square with SR and the name; folded, the square alone), then Search (opens the quick search, Ctrl K); Admin's pages under a small-capitals heading; the account (green initials circle) at the bottom under one hairline, and "Fold the menu" (an outlined button, double arrow) below it; the menu alone drawn at 100% (232px open, 72px folded) while the page is at 80%; the icons of the menu canvas (a house for Today, four squares for Dashboard, two people for All Students, a ticked circle for Partners, a loudspeaker for Events and marketing, a cap for Universities, a page for Interview guidelines, one person for Users, a pulse for Activity; a calendar for Bookings); the words in a row take the row's 14px (never the page's 15px), the same for every team, drawn in `shared/header.js` |
| Partners | the approved canvas look (answer 55, 6 Dec 2026, `HAND10`): IBM Plex Sans on a white page at full width; the title Partners (26px semi-bold) with the chosen list's own line under it and a green #166534 Add button; one row under it: the switch (Universities, B2B partners, Agents, Apply through) as a grey segmented control #f0f2f5 at the left, the outlined search at the right; the list in one outlined box (#e7e9ee, 12px corners): status chips and the count in its top bar, a #fafbfc heading row, 56px rows, square green initials, dot labels, outlined Edit, Past partners closed at the bottom of the box; the side panel white with each section outlined under a grey strip, Save green, Stop working with red. Light only (answer 44). Answer 72 (10 Dec 2026): an opened partner shows, in the same sections and in this order, its logo and Website, About, How to submit, Campuses (a B2B partner's Offices), Current intakes, then Contacts and Agreements (`partner-panel.js`, `/api/partner-profile`; the known partners' marks, websites and About in `partner-brands.js`) |
| Text fields | 8px corners; a field inside a box of its own (the Universities search, a search pill, a cell on the sheet) keeps that box and shows no second line inside it; the 2px blue ring goes on the box when typing |
| Tabs | underlined: a 3px blue line under the chosen tab |
| Choices of one from a few | Material segmented buttons (outlined, the chosen one pale blue); filters are 32px filter chips |
| Buttons | main: filled blue; others: outlined, words in blue; 40px pills in Google Sans 500 |
| Messages and tooltips | Chrome's snackbar and tooltip (#303030, 4px corners for a message) with light words |
| Behind a window | a neutral scrim (black at the old strength), never a tinted one |
| Chosen item in a list | pale blue #d3e3fd with #041e49 words (a section of All filters, a University in Interview guidelines, the All filters button) |
| Dark mode | Google's dark theme, as before (dark.css); dark.css's bright blue becomes Chrome's dark blues for every Chrome-look account: the main button #a8c7fa with #062e6f words (hover #b8d3fb), other blue fills #004a77, blue words and lines #a8c7fa; scrims black |

How it is built, so no corner is ever left in the old look: `shared/chrome.css` is **generated** by `node scripts/build-chrome.js`
from every style file (the same list as dark.css) and is never edited by hand. It writes every rule again under `html.app-chrome`
with its colours, fonts, weights, corners and shadows moved to the values above, then adds a short hand-written part (menu, tabs,
segmented buttons, filter chips, windows, snackbar) in the script itself. For the dark look it also reads dark.css (built in memory,
so the two scripts can run in either order) and moves its bright blue to Chrome's dark blues, for every Chrome-look account (with Google's dark pairs for words that were too
faint in dark.css: the red counts, the event menu's dots, an empty filter choice, a task's age, a tab's count, the tick on Your
email). `shared/header.js` adds the sheet and the class for every account: the Mock Team (`NiecApple.on('mock')`), the Application Team
(`NiecApple.on()`) and a branch (`NiecApple.on('branch')`, and `'today'` on its Today page, which also keeps the Application Team's
touches there), Admin (`'admin'`), the Manager (`'manager'`), the Follow-up Team (`'follow'`) and a person in more than one team
(`'all'`). Those last four have none of the team touches (`app-only`), so the Apple look's touches for `html:not(.app-only)` reach
them; the rules written in Admin's review that put those right hang on `html:is(.app-admin, .app-manager, .app-follow, .app-all)`
(the `OFFICE` selector in the script), so the Manager's Today, Dashboard, All Students, Partners and Events are drawn exactly as
Admin's. The Follow-up Team's own All Students (`followup.html`, its own style block) has its own hand-written part (`HAND7`): its
panels, view tabs, interest chips, search and initials drawn as the same parts of the Application and Mock Teams' Today. The
same part has the Today of a person in more than one team (`app-all`): its Today and Later tabs (the count plain, the red dot just
after it), its filter chips and search, the open and close arrow of each task (dark grey on no tint, a soft tint under the pointer)
and the opened task's details (one flat tinted part, no frame and no hairlines), as the teams' Today. In `header.js` the sheet and
`app-chrome` are added for every kind with no exception, and the kinds the browser remembers are one list (`KINDS`).
Version 1.6 (`HAND8`): the Partners pages are a compact Material list (`partners-list.js`): a pill search on the control tint, the
Today filter chips for the statuses, one white card (the dark card #292a2d in dark) holding a table with hairline rows and a soft
tint under the pointer, a round pale blue initials mark (a logo keeps its white tile), and the details in a modal side sheet from the
right (the frame colour, #202124 in dark, 16px corners on the open side, a scrim). The Data readings line on Universities is a quiet
text button with a green or red dot.
**After every change to a style file run `node scripts/build-dark.js` and `node scripts/build-chrome.js`**;
`test/chrome-css-sync.test.js` fails until it has been run. The student's booking page (`/book/...`) and the login page are not a
team's own view and keep their look.

## All Students' own look (the owner, 6 Dec 2026)

Approved on the design canvas "Simple card, every stage" (row "Your choice: one intake picker with + beside it", and the numbers of
"Show numbers pressed" without the "Also" lines). On All Students only, for every team that opens it; the menu and every other page
keep the Chrome look.

- **Type and colours:** IBM Plex Sans (self-hosted, `shared/fonts/ibm-plex-sans-*.woff2`, OFL); ink #16181d, mute #69707c, lines #e7e9ee,
  green #14532d (button #166534, pale #e6f2ea), red #b42318, on a white main area. Dark mode has its own colours in the same file.
- **The top:** "All Students" with "<intake> · N students" under it; Export Excel and Add student on the right. One row under it: the
  intake picker (the chosen intake and its number of students; the list opens with Find an intake, newest first, a tick on the chosen
  one, ⋮ for Admin and the Manager) and + (add an intake) beside it; Search, Source and Show numbers on the right. No Hide button.
- **The list** sits in its own framed box. Its bar shows "N students", or while something narrows the list one green pill saying what
  (with Clear all filters), then Colour rows, Delete rows, Undo and Redo.
- **Show numbers** (Admin, the Manager, a branch): a green Total students box (with Head office, Branches and Agents), then a box for
  each with Application Stage, Mock Stage, Payment Stage, CAS Stage, Visa Lodge and Visa Issued; each box switches to its sources
  (the head office: each source with its details; Branches: each branch; Agents: each agent). The office is read from the Student
  Source. A number filters the list; pressed again, every student shows. The Application and Mock Teams keep their own four numbers.
- **The menu is folded each time a page opens** (every page, every team), and nothing about it is remembered.
- **The code:** `student-details/all-students.css`. It is not in `scripts/build-dark.js`'s list (so chrome.css does not recolour it);
  every rule carries five id tests (`:root:not(#as0)…:not(#as4) #main`), one more weight than chrome.css. Rules that hide a button for
  some people (style.css) are repeated at the end of the file with that weight. `test/all-students-design.test.js` checks these.

## The Universities pages' green look (the owner, 6 Dec 2026)

The Universities list and one university's page are drawn as approved on the design canvas ("Universities", artboards U1 to U8):
IBM Plex Sans (`shared/fonts/plex-sans-*.woff2`, SIL Open Font License), white ground, green actions (#166534; #3fa36a in dark),
light grey lines, amber and red only for closing dates, blue only for the "Pathway college" tag. The menu and every other page keep
the Chrome look. A university's page keeps its cover pictures (slideshow, dots, pause), logo, campus video and gallery, facts strip,
About, Entry requirements, Courses (Share and Shortlist side by side) and Deadlines, and is 1080px wide as drawn.

The look lives in one hand-written sheet, `student-details/universities-green.css`, linked last on `universities.html` and
`university.html` (both have `<body id="uvBody">`). It is not generated and not in build-dark.js or build-chrome.js: dark mode is in
the same sheet under `html[data-theme="dark"]`. chrome.css reaches four ids with `!important`, so every rule here starts with
`#uvBody` six times and every declaration ends in `!important` (custom properties and `@font-face` excepted);
`test/universities-green.test.js` checks this. Search results are always one column (`#cards.cards:has(> .is-board)`), and a
search builds only the course rows it shows ("Show all" builds the rest).

Universities or Courses (11 Dec 2026, the owner: "make it strong"): a grey segmented control at the left of the bar above the cards
(`#usBar .us-view`, as Partners' switch); Courses draws every course of the intake as the search's rows, three per university, nearest
apply-by first. Under a course's name, its entry requirement in short (`.cr-entry`, IELTS and the academic line) and, for Admin and the
Manager, a small grey "Via ..." label (`.cr-route`); a course with no date says "Open · no deadline given" in green. Tuition fee,
Scholarship and Apply by sit with the quick lists. Coverage (Admin and the Manager) is a quiet word beside Data readings that opens a
window with two hairline tables (`.cv-table`), a figure to look at in amber.

## 0. The prompt (paste this whenever you ask for front-end work)

> You are Apple's own design and web engineering team (the designer, the front-end engineer and the person who signs it off).
> Build this screen of Student Recruit 360, a premium product, as Apple would ship it on apple.com: calm, quiet, exact, expensive-feeling.
> Read CLAUDE.md and DESIGN.md first and follow them to the letter, especially section 2 (the measured Apple values).
> - Colour: black #000 and one dark grey #333 for text (the owner's "Strong contrast", 21 Nov 2026); blue (#0071e3 buttons, #0050aa links) only for the one main
>   action, links and "where you are now". No gradients, no coloured icons, no coloured panels, no glow. A colour appears only
>   when it means something (an orange dot for missing, green for done, red for an error).
> - Type: Apple's scale (17px body, line height 1.47, letter spacing -0.022em; headings weight 600 with tighter spacing). Sharp
>   and large; never thin, never pale.
> - Space: generous. Sections separated by space and a hairline, never by boxes inside boxes.
> - Motion: short and quiet: hovers and presses on Apple's timings (colour 0.32s, background 0.1s, curve cubic-bezier(.4, 0, .6, 1));
>   things that appear glide in over 0.5s on cubic-bezier(.16, 1, .3, 1) (the curve of the award-winning sites).
>   No bounce, no confetti, no pop-ups or notifications that the person did not ask for, nothing that follows the mouse, nothing
>   sticky that slides in.
> - Every action still answers: a button says what it is doing (Saving..., then Saved with a tick), a mistake shows a short red
>   line and a gentle shake of the field.
> - Never a second copy of a feature that already exists on the page.
> Check it in a real browser at 1440px and 1280px next to apple.com, click everything, look for any overlap, cut text or console
> error on every page you touched, then have an independent reviewer score it against apple.com (9/10 or more on every screen)
> before you hand it back. Follow CLAUDE.md for the 🔴 CSS marks, the log and the reply.

## 1. The feeling

- **Calm and premium at rest, precise in use.** A page is quiet: lots of space, black text on soft grey and off-white, one blue.
  When someone acts, the page answers at once and quietly (a colour change, a word, a tick), never with a show.
- **Confidence comes from restraint.** Fewer colours, fewer borders, fewer words, fewer effects. What remains is placed exactly.
- **The details people feel without noticing** (they decide whether something feels premium):
  - text that is large, dark and tightly set, with even spacing everywhere
  - one grey only for secondary words, so the eye knows what is less important
  - buttons that react in a tenth of a second (a slow button feels cheap)
  - everything lined up on the same edges; the same gap used again and again
  - nothing moves unless the person did something; nothing blinks, pulses, shines or follows the mouse
  - no surprise windows or notifications; the person is never interrupted
  - hairlines instead of boxes; one level of panels, never a box inside a box inside a box
  - the same control always looks the same on every page

## 2. Fixed values (measured on apple.com, 20 Nov 2026)

| What | Apple's value | In Student Recruit 360 |
|---|---|---|
| Body text | 17px, line height 25px (1.47), letter spacing -0.374px (-0.022em), weight 400 | the same |
| Small text and labels | 14px, line height 20px, letter spacing -0.224px (-0.016em) | the same |
| Headings | weight 600; 40px (line 44px), 28px (line 32px), 21px (line 25px); 80px hero with -0.015em | page and card titles 40px, section titles 21 to 24px |
| Text colours | #1d1d1f; secondary #6e6e73 | Strong contrast (the owner, 21 Nov 2026): #000; secondary #333, nothing lighter; reading text weight 600 |
| Links | #0066cc | the same |
| Main button | #0071e3, white 17px words, pill (980px radius), 44px tall, about 22px each side | the same |
| Other buttons | grey pill (#e8e8ed, hover #dcdce2) with black words; or a blue outline pill | grey pill |
| Page and panels | page #f5f5f7, tiles white with 18 to 28px corners, no border, no shadow | Strong contrast: page #e6e6e6, side menu #ececec, panels #f3f3f3, boxes and buttons #f7f7f7 (never pure white), lines #b8b8b8, #9a9a9a and #6f6f6f for fields |
| Rules | hairlines | 1px #e8e8ed |
| Top bar | 44px, rgba(245, 245, 247, .8) with saturate(180%) blur(20px) | the menu keeps its own place; nothing extra sticks to the top |
| Text rendering | antialiased | antialiased, optimizeLegibility |
| Colour change on hover | 0.32s cubic-bezier(.4, 0, .6, 1) | the same |
| Background change on hover or press | 0.1s linear | the same; a pressed button dims to 85% |
| Items appearing (menus) | opacity and 8 to 12px movement, 0.24 to 0.32s, 80ms apart | 0.5s on the ease-out-expo glide (section 2a), 8px, 40ms apart |
| Tile hover | a slight scale over 0.3s cubic-bezier(0, 0, .5, 1) | only on picture tiles; never on text panels |
| Page change | none (the new page simply appears) | a 0.2s fade |
| Bounce, glow, confetti, light under the mouse | none | none |

- **Light and Dark mode** (the owner, 25 Nov 2026: a choice in the account menu, remembered in the browser). The light look is the one
  written by hand; `shared/dark.css` is generated from it by `node scripts/build-dark.js` and is never edited by hand (and every team's `shared/chrome.css` by `node scripts/build-chrome.js`, see "The Mock Team's Chrome look"). Run the script
  after every change to a style file (it also writes the fingerprints of apple.css and dark.css into `shared/header.js`);
  `test/dark-css-sync.test.js` fails until it has been run. No other themes. **One font**, the system font (SF Pro on Apple), Inter
  elsewhere (`--font`). No serif.
- **Easy on older eyes:** large type, 44px targets for main actions, contrast passing WCAG AA, motion never in the way of reading.
- Only the consultancy's logo (menu, login). Its name is a stored setting, never written into code.
- **Never a second copy of a feature that already exists on the page.** Make the existing control better instead.
- Pictures: never black, white, blank, blurry, a poster, a banner with text, a ceremony, or a logo used as a photo; never the same
  picture twice on a page; a picture that fails is removed gracefully.
- Fewer words: titles, numbers and short labels.
- **Desktop and laptop first** (until the owner asks for phones). Phone styles already in the code stay as they are.
- **Text size, Medium for everyone (the owner, 23 Nov 2026).** On a laptop or desktop every page is drawn at **Medium** (`html[data-size="medium"]`, CSS `zoom: .8`).
  There is no Text size choice in the account menu any more.
  Pages inside the card drawer are not zoomed twice (`data-size="framed"`). Because of the zoom: place any menu or popup with
  `sr360Pos` (`shared/ui.js`), never with raw `getBoundingClientRect` or `innerWidth`; write a full-height size as
  `calc(100vh / var(--sr360-z, 1))` or with `inset`, never plain `100vh`.
- **Beyond Apple: Nike's type, Dior's restraint (the owner, 21 Nov 2026).** Text that people read in a medium weight (500; long
  reading text 450; since 21 Nov 2026 600, see Strong contrast below) in a deep near-black (now #000), which stays crisp on a modest laptop screen; big confident titles (the student's name
  42px, section titles 24px, weight 650, tight letter spacing); labels of sections and days in small spaced capitals (12px, weight 600,
  0.08em, grey); few words: a detail is a label and its value, an empty one says just "Add"; details laid out as a spec sheet, two to a
  line. Warmth from the logo's blue, softly: a light tint behind a monogram and the stage, a very light wash behind the profile bar;
  never more colours.
- **Solid, not floating (the owner, 21 Nov 2026: "a hard rock, not a river").** Screens of record (the student card first) are
  solid panels and tables: a firm 1px grey border, a grey title bar, label and value in table rows, and no fading, sliding or rising
  in. Every change says who saved it and when. A partner is named by its name only, never "Direct" or "B2B".
- **Strong contrast (the owner, 21 Nov 2026, option H from the colour preview, for tired eyes, a modest laptop screen and Night
  light):** page #e6e6e6, side menu and the student card's Profile column #ececec, panels #f3f3f3, boxes and buttons #f7f7f7, never
  pure white; text #000 in a semi-bold weight (600), titles 700, grey words #333; lines #b8b8b8 and #9a9a9a, field borders #6f6f6f;
  links #0050aa; the blue buttons stay #0071e3. This replaces the earlier near-black #111 / #1d1d1f and grey #6e6e73 values above. Screens of work are flat: surfaces meet edge to edge with hairlines, not
  cards floating with margins on every side.

## 1b. The Student Recruit 360 colours

The full table of the accepted colours (page, panels, text, buttons, status and the ten chart colours) is in CLAUDE.md, "The Student Recruit 360
colours". It is the one source; this file and the code follow it. The Dashboard is in colour (the owner, 21 Nov 2026: "the dashboard
can be much more colourful than black and white"); every other page is black, grey and one blue.

## 1a. The owner's direction for screens of work (21 Nov 2026)

- **A portal, not a brochure.** Use the whole width; one bar across the top, the profile on the left, the work on the right (as
  ApplyBoard, Adventus and Route2Uni do). No card inside a card, no wide empty margins; panels with a hairline and 18 to 24px inside.
- **Interactive, not just numbers and words.** What can be changed is changed where it is shown (press, type, Enter); what is
  missing is an empty box waiting; a press does the next useful thing (open the next missing detail, record the offer, start a note).
- **Colour only from the brand, and little of it.** The consultancy's blue and orange (from its logo) and Apple's action blue: blue for
  actions, links and "where the student is now", orange for what is missing; everything else near-black, grey and off-white. Like
  Apple giving Mac and iPhone their own colour, a page may lean on one brand colour, never on many.
- **Motion that helps:** the line of steps draws, entries rise in as they come into view, a tab slides from the side chosen, a saved
  detail shows a tick. No drifting colour, tilting tiles or bouncing.

## 2a. What the owner's award-winning reference sites teach (studied 20 Nov 2026)

The owner sent Awwwards winners as references: Lusion, KPR, Mana, Mammut, Wix Studio, Synchronized, Noomo, Rouser, The Year of
Greta, 5S, Amanda Braga, Cappen (and Ed, Superhero Cheesecake, Plink, Autumn, Chungi Yoo, Prometheus Fuels, which did not open
from the cloud). Measured in a browser:
- **One font family, one or two weights.** Every one of them. Character comes from size and space, not from many styles.
- **Almost no colour in text:** black or white (Lusion, Cappen, KPR, Mammut); one accent at most (KPR's lime, Rouser's yellow).
- **The glide:** things appear on an ease-out-expo curve, a fast start and a long soft stop, over 0.5 to 0.9s
  (Lusion `cubic-bezier(.4, 0, .1, 1)`, Mammut `cubic-bezier(.19, 1, .22, 1)`, 5S `cubic-bezier(.075, .82, .165, 1)`,
  Cappen `cubic-bezier(.25, 1, .5, 1)`). This is what makes them feel smooth and expensive. Student Recruit 360 uses `cubic-bezier(.16, 1, .3, 1)`
  over 0.5s for things that appear, and Apple's 0.1 to 0.32s for hovers and presses.
- **Small, exact hover reactions:** an arrow nudges, a line grows, a colour changes; never a big jump.
- **Lots of space and a strict grid;** text set large and quiet.
- What Student Recruit 360 does **not** take: 3D scenes, loaders, illustration overload, scroll shows. They are for marketing pages; Student Recruit 360 is a tool
  people work in all day, and must stay fast and calm.

## 3. The motion kit (use it; do not reinvent it)

`shared/motion.js` is loaded on every page by `header.js`. Its styles are the "Student Recruit 360 motion kit" section of `shared/theme.css`,
set to Apple's timings above.

| Piece | How to use it | What it does |
|---|---|---|
| Rise in | `Motion.reveal(container, '.selector')` | the elements fade in and rise 8px with the glide (0.5s), 40ms apart, each once |
| Count up | `Motion.countUp(el, number, { format })` | a number counts up; the final text is always exact |
| Celebrate | `Motion.celebrate(x, y, big)` | confetti; only where the owner asked for it (finishing work on Today), never on opening a page |
| Progress ring | `Motion.ring(done, total, { size, stroke, label })` | an SVG ring that fills |
| Press | automatic (CSS) on buttons, pills, tabs | quick colour change, a slight dim while pressed |
| Page change | automatic (CSS view transitions) | a 0.2s fade |
| Less motion | `Motion.reduced()` | true when the person asked for less motion, and in automated tests |

- Animate only `transform` and `opacity`. Nothing moves for a reader who asked for less motion.
- Automated tests see final values at once (the kit skips motion when `navigator.webdriver` is set).
- New pieces join the kit when a second page needs them (for example the loading outline or the Saving, Saved button of the
  student card).

## 4. A checklist for every screen

1. **First look:** is it calm? One blue, black and grey text, space, hairlines. Would it sit on apple.com without looking out of
   place?
2. **Every action answers, quietly:** a press changes colour at once; a save says Saving..., then Saved with a tick; an error shows a
   short red line and the field shakes gently.
3. **Nothing the person did not ask for:** no pop-ups on opening, no notifications, no confetti, no sticky bars, no pulsing.
4. **Loading and empty:** a grey outline shaped like the content while loading; when empty, a grey symbol, one line and the next step.
5. **Keyboard:** Ctrl/Cmd+K is the existing quick search (never a second one); Escape closes; a page's own keys are listed under `?`.
6. **Nothing breaks:** no console errors, no layout jump, no overlap, no cut text, no sideways scrolling, on every page touched.
7. **Accessible:** focus rings, `aria` labels on icon buttons, anything that moves on its own can be paused and stops off screen.
8. **One page frame (version 1.3):** the page title is 34px, weight 600, line 40px (30px on a phone), set once in apple.css; the
   page's main "+ Add" button (`.btn-primary` in `.p-head` or `.page-head`) sits on the title line on a laptop. Two widths only:
   1200px for Admin pages of cards (Dashboard, Partners, Events, Users, Activity) and the full width for tables (All Students,
   Universities, Bookings, Incentive).
9. **One stat tile:** white card, grey 13px label, a near-black weight 600 value in equal-width digits; colour only in a small dot
   before the label or in a change chip, never a coloured bar or a coloured box.

## 5. How to work (every front-end change)

1. Read CLAUDE.md and this file. Work on the latest `master`.
2. Look at apple.com (it is allowed in this project's cloud environment) and measure what you are matching.
3. Write a short plan for the screen (what it shows first, how it answers, what is removed), then build all of it.
4. Check it in a real browser at 1440px and 1280px: click every control, open every window, no console errors, and walk every page
   for overlaps and cut text.
5. **Run an independent reviewer agent** as a strict Apple judge, comparing with apple.com. Fix everything below 9 and review again
   until every screen scores 9 or more.
6. Run `npm test` (all of it) before pushing.
7. Follow CLAUDE.md: mark every CSS change with the 🔴 comment, log it in CSS-CHANGES.md, start the reply with the 🔴 CSS CHANGED
   list, no em or en dashes, demo data is called made up.

## 6. Pages so far

| Page | Done | Still to come |
|---|---|---|
| Student card | the Ledger design (the owner, 21 Nov 2026, chosen from three: closest to Route2Uni): solid off-white panels with a firm grey border and a grey title bar on a grey page; a top panel (name, intake, stage, Call, WhatsApp, Email, Assign a task, the progress line); the Profile as a two-column table with one Edit profile window and "Last saved ... by ..."; Student source; Next step, Applications, open tasks and a Timeline table (When, What, What happened, By, a "..." menu) that shows every event; nothing on the card moves; its own stylesheet `student-details/student-card.css` | the other pages follow once the owner approves |
| Universities (list and one university) | the Ledger look (the owner, 21 Nov 2026), only the look: firm borders, 10px corners, still cards, a solid days-left label, grey title bars on entry requirements, the facts as one strip, fee and scholarship side by side on every course card; `student-details/universities.css`. Version 1.6 (4 Dec 2026): the intake question as three large tiles (the suggested one with a blue 2px ring), "Intake: ..." as a pill at the page top; the courses as compact rows like a Material table (`course-rows.js`: hairlines between rows, the column names once in the toolbar, Closed and Closing soon as small tonal labels, Share and Shortlist as outlined pills side by side), the toolbar sticky under the jump bar; the list measures itself (a container query), so the same rows fit a university's page, the full-width course search and a phone (each row folded into short lines) | |
| Windows, Today, Dashboard, All Students, the Universities finder | the same solid look (the owner, 21 Nov 2026), only the look; the block at the end of `shared/theme.css` | the other pages next |
| Every page | the kit at Apple's timings: quick colour on press, 0.2s page fade, no mouse light, no spring | each page brought to the calm system, one at a time |
| Today | the greeting, a progress ring of the day, counting numbers, rising rows, confetti for finished tasks | the greeting shine and the confetti to be checked against the calm rule with the owner |
| Universities (university pages) | cover slideshow with pause, gallery fades, rising cards, counting amounts | moving to the calm system |

## The Simple card (the open student card, approved 6 Dec 2026)
- One file, `student-details/simple-card.css`, loaded last on `student.html`. It is not built into chrome.css or dark.css. Every rule
  hangs on `#view#view#view#view#view.nc` (five ids): the Chrome look's strongest rules carry four, so the card always wins.
- Built and checked for the owner's laptop (1366 x 768, CLAUDE.md "The screen we build for"), at browser zoom 67% to 150% with nothing
  spilling sideways. The card is not zoomed by `fitCard`; it lays itself out by width.
- Tasks on the card fold their updates (`taskCard(..., { fold: true })` in portal-ui.js): the last update in grey and "N updates · Reply";
  Today and every other list keep the open writing box as before.
- Printing hides every button, word action, the note box and the filter chips; the tab strip stays inside A4.
- **One window look (7 Dec 2026):** the card's window lines (`html body.nc-page dialog.p-dialog...` in simple-card.css) are copied by
  `scripts/build-chrome.js` (CARD_WINDOWS) into chrome.css for every other page of the Mock and Application Teams, so Today's and
  Bookings' windows are the card's. Change a window line in simple-card.css, then run build-chrome.js (`test/mock-deep.test.js`).

## A partner's commission structure, read in seconds (the owner, 11 Dec 2026)
- Where: a partner's side panel, "Commission structure by intake" (answers 42, 72, 74, 75 keep their layout and workflow). Code:
  `details()` in `student-details/commission-structure-page.js`; styles: the last block of `scripts/chrome-commission.js`.
- The question it answers: "what do we earn for this university, this level, this intake". The intake switch picks the intake; the
  sticky bar under it holds the search (every word must match, UG / PG / IFP / IY1 understood), the Level (with counts; a rate for
  "All levels" shows under every level) and By university (the PDF's order) or By level (universities A to Z).
- A rate is drawn by what it is: a percentage plain, a fixed amount with a small FIXED tag (and its currency sign), tiers as a ladder
  of "N-M students" and the rate, anything else as written; the commission as written is always kept in `.cs-com-text` (screen
  readers, tests). Figures right-aligned, tabular, semi-bold green #14532d; notes grey 12px under the level.
- Above the table: a glance line of grey chips (the range of rates and of fixed amounts, how many are tiered) and, when 60% of the
  rates or more carry the same note, that note once ("On every rate ...").
- Sticky: the tools bar, then the column names, then the band of the university being read (only that band sticks; a band reaching
  it takes its place). Measured in the page (`--cs-top`, `--cs-th`), so it holds at every zoom. The side panel (`.bp-sheet`) clips
  (overflow: clip), so nothing inside it can scroll it away from its header and foot.
- Display only: nothing stored changes; Partners stays Admin's and the Manager's (answer 72). `test/partners-commission-view.test.js`.

## Partners, the professional redesign: A2 the list, B one partner as a page (answer 87, 11 Dec 2026)
- Approved on the canvas "Partners, a professional redesign" (boards A2 and B). Styles: `scripts/chrome-partners-ab.js` (joined
  after the commission look by `scripts/build-chrome.js`); code: `partners-overview.js` (the top), `partners-list.js` (rows, the page,
  its tabs and the address), `direct-page.js` and `b2b-page.js` (what each kind shows); server: `/api/partners-glance` and
  `/api/partner-students/:kind/:id` (`partners-glance.js`), Admin and the Manager only.
- A2 (Universities, B2B partners, Agents): a #f7f8fa page; the intake in small capitals over "Partners" (30px semi-bold); at the
  right a switch of the intake sheets (at most four around the season worked now, which it opens on) and the green Add; one white
  box of four figures (Active partners, Students placed, Visas in green, To complete in amber) and beside it "Students by university
  partner" (the three busiest, the rest as "Others (n)" in pale green); underlined tabs with their counts and the search on one line;
  the list in one white box with 16px corners: Partner (40px logo or initials, name, green active dot or a small status, the place),
  Students (18px, of the intake chosen), Students to visa (an 8px bar and "1 visa of 13 · 10 offers"), To complete (amber words),
  Apply (one link: Portal or Email). The status chips and Past partners stay in the box. No login on the list.
- B: a row opens the partner in place of the list (`?partner=ID`, `&tab=...`; the browser's Back goes back), under "Partners / its
  list": a white header (64px logo, 28px name, status and kind pills, a line, Open portal or Write email in green, Website, Edit) with
  its numbers under a hairline; tabs Overview, Commission, Students, Contacts and login, Agreement; beside them How to apply, To
  complete (each with Add or Upload) and Stop working with in red (Delete only for one added by mistake). Every part keeps its own
  Edit (answer 75); the edit form opens in the same place. Laptop and light only; checked at 1366, 910 and 2040 wide.
