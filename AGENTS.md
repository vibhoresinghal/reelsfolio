# Working on ReelsFolio

The site at vibhoresinghal.com/reelsfolio. Plain HTML, CSS and JavaScript, no build
step. GitHub Pages publishes `main`, so a push to `main` is a release.

- `index.html` holds the page, its styles and most of its script.
- `videos.json` lists the intro video and every reel. The page reads everything from it.
- The videos live in an R2 bucket, served from `video.vibhoresinghal.com`. They are
  not in this repository.
- `ENVIRONMENT_LAB.md` documents the background and its controls.

## Adding or changing a video

Every video must have a cover: a small JPEG of its opening frame, in `assets/posters/`.
The page shows the cover at once and puts the video over it when a frame has loaded,
so a visitor who scrolls sees every reel straight away. Do this every time a video is
added, replaced or removed, without being asked:

1. Upload the video to the R2 bucket and add or edit its entry in `videos.json`
   (`src`, `id`, `bgColor`, and so on). Do not write the `poster` line by hand.
2. Run `node scripts/make-posters.mjs`. It:
   - makes a cover for each video that has none, or whose file has changed since
     its cover was made (it compares the file's ETag with `assets/posters/posters.json`);
   - writes `poster` (or `profilePoster` for the intro) into `videos.json`;
   - keeps the intro cover's preload in the head of `index.html` current;
   - bumps `videos.json?v=` in both places in `index.html` and records the new
     version in `tests/case-popup.test.cjs`.
3. Run the tests (below). `tests/posters.test.cjs` fails if any video lacks a cover.
4. Commit `videos.json`, `index.html`, the test, and everything in `assets/posters/`.

Notes on the script:

- Covers are named after the video file (`Delhi in a lapse.mp4` gives
  `delhi-in-a-lapse.jpg`), so reels sharing one file share one cover.
- A replaced video keeps its URL. The script notices through the ETag; use `--force`
  to remake every cover regardless, and `--check` to only report.
- It needs `ffmpeg`, or macOS with the Xcode command line tools (it then uses
  `scripts/poster-frame.swift` and `sips`). It reads only the start of each video,
  not the whole file.
- A cover is the true opening frame, so that it matches the paused video exactly.
  A video that opens on black gets a black cover; fix that in the video, not the cover.
- Covers stay under about 100 KB. Do not raise `ENCODE_STEPS` or `MAX_BYTES` without
  the user's say-so: covers exist to be fast.

## How loading works

Keep these when changing the page:

- The page appears as soon as the intro's cover has loaded. It must not wait for video data.
- On arrival the intro video has the connection to itself. Reels start loading once
  it has a frame, the visitor scrolls, or six seconds pass (twenty on a slow connection).
- The reel on screen and the one after it buffer ahead while paused. Other reels
  hold only their opening frame. Visitors with Data Saver on get no buffering ahead.
- On a slow connection (Chrome reports 3G or slower) only the reel on screen
  buffers, and the intro's six-second fallback becomes twenty. Safari does not
  report its connection, so it always gets the normal behaviour.
- Videos have no `src` until they are needed; `data-src` carries the address.

## Visitor comments

- `comments.js` and `comments.css` put visitors' comments in the pill column beside each reel, with a composer
  docked at the reel's foot (desktop), and in the project sheet (phones), where they carry on the Highlights
  list in its row style, oldest first; the composer is pinned to the foot of the sheet.
  The sheet opens beside a shrunken video; dragged or scrolled up it rises over the video to 90% of the
  screen, and while the keyboard is up the sheet stays raised with the composer resting on the keys (`fitKeyboard` in `index.html`). Tablets (601–1024px wide, taller than 500px) work like desktop: the reel,
  its buttons and the comments column are centred as one group (TABLET STAGE in `index.html`), the buttons always
  just right of the video; turning comments on slides the reel left, narrowing it only when the window is too narrow. Avatars are 22 coolshapes outlines (MIT, credited in the file) drawn
  in the page's dither, picked by name or by the visitor's analytics id.
- The intro has comments too, under the video id `landing`.
- On desktop and tablets comments start closed: the comments button under the like button shows how many the reel has and
  brings them in, on every reel until pressed again: each reel's comments are already in place and travel with it. Landscape reels have no comments column, so no button.
- The worker (`cloudflare-worker.js`) keeps them in D1, table `comments`. `GET /comments/all` serves every reel's
  visible comments in one request; `POST /comments` posts one, live at once. The worker caps length, refuses
  links and repeats, allows three a minute and twenty a day per address (kept only as a salted hash; set the
  `COMMENT_SALT` secret to change the salt), and quietly drops posts that fill the hidden `website` field.
- Visitors can like a comment: a small heart at the end of its name line, and a ripple of dither that leaves a faint
  glow (`likeable` and `drawBlush` in `comments.js`). `POST /comments/like` sets or clears one like per visitor per
  comment (table `comment_likes`; 40 a minute, 400 a day and 10 on one comment per address), and `/comments/all` carries
  the counts. Which ones this visitor liked is only in their browser (localStorage `reelfolio.comments.likes`).
- The dashboard's Comments tab lists them all and can hide or show one (`/analytics/comments`, token needed).
  Each carries its like count; the tab can order them by most liked, and the Overview's Comments figure shows the total.
- A visitor who signed a visible comment goes by that name in the dashboard (their latest), instead of
  "Guest 12", and can be searched by it. Comments carry the same analytics visitor id as the visits.
- An unnamed visitor is "Guest" and their number in order of arrival: Guest 1 is the first visitor the site had,
  with no upper limit, so the newest guest's number is how many have come. The worker keeps it (table `visitors`,
  given on a visitor's first visit; `numberVisitors` fills in older ones when the dashboard reads) and sends it
  with comments (`guest`), so the site and the dashboard agree. Visits on localhost get no number and show as
  "Local" in the dashboard. To start again from 1, empty `visitors` along with `sessions` and `events`.
- To try it against a worker running on this machine, set localStorage `reelfolio.worker` to its address on
  the local page; the comments script and the dashboard both use it there, and nowhere else.

## Where visitors are

- You can rename a visitor from the pencil beside their name in the visitor panel. The name is kept by the worker
  (table `visitor_labels`, `GET`/`POST /analytics/labels`, token needed), so it shows on every device, and it
  replaces their signed or "Guest N" name everywhere in the dashboard, comments included. Clearing it brings theirs
  back. It never reaches the public site.

- Each visit keeps the country (two letters), region and city Cloudflare reports for the visitor's address
  (`placeOf` in `cloudflare-worker.js`; columns `country`, `region`, `city` in `sessions`). The address itself is
  never kept. Unknown and Tor come through as no country.
- Visits from before 16 Dec 2026 have only the browser's time zone; the dashboard reads a country from it
  (`TZ_COUNTRY` in `analytics-dashboard.js`), never a city.
- The dashboard shows the place on visitor rows and in the visitor panel, and Sources lists visits by country;
  a country opens Visitors filtered to it (`place=` in the address).

## Visitors' machines

- A moment after the page has loaded it gathers what the browser says about the machine (`collectHardware` in
  `index.html`): graphics card, processor cores, memory, screen and pixel density, refresh rate (measured, only
  while the page is on screen) and, from Chrome on Android, the phone's model. It goes to the worker as a second
  `session_start`, which adds it to the visit already recorded (`cleanHardware`; JSON in `sessions.hardware`).
- Browsers differ: Safari names no graphics card or memory, iPhones no model, and memory is rounded and capped.
  The dashboard shows only what was reported, in the visitor panel's details, and tidies graphics card names
  (`gpuName` in `analytics-dashboard.js`). Sources lists visitors by graphics card.
- This makes a visitor's machine more recognisable than before. The site has no consent banner; visitors in
  Europe would need one for it.

## How loading went for each visitor

- The page measures, from opening the link: when it showed itself (`noteLoading('ready')`, where the intro's
  cover goes on screen) and when the first video could play (the first `canplay`). The page load that began the
  visit sends both once, as a follow-up `session_start` (`sendLoading`); the worker keeps the first report in
  `sessions.ready_ms` and `video_ms`.
- Each time the loading ring is shown while a visitor watches, `endWait` sends a `video_wait` event with how long it
  stayed (`waitMs`), counted from when the video stalled.
- The visitor panel shows them as two tiles in the visit's grid (`loadingTiles` in `analytics-dashboard.js`): Ready in,
  on a scale from fast to slow (2.5 s and 4 s, Google's thresholds), and Waiting, with the visit drawn as a line and
  each wait marked where it fell. Each wait is also a step in the visit journey. Visits from before 18 Dec 2026 say
  "Not recorded".

## Notifications on your phone

- The bell in the dashboard's header switches the device it is on for notifications: new comments (sent the moment
  one is posted, after the visitor has their answer) and likes on reels and comments (gathered every ten minutes by
  the worker's cron, `[triggers]` in `wrangler.toml`, `notifyLikes`). Local visits' likes are left out.
- `analytics-sw.js` is the dashboard's service worker. Its scope is `analytics.html` alone, it handles no requests,
  and it only shows the notifications and opens the dashboard where they point.
  Its status-bar icon follows the kind: `assets/notify-comment.png` for a comment, `assets/notify-like.png` for
  likes, the dashboard's bars (`assets/analytics-badge.png`) for the test. They are white on clear, as Android needs.
  Notifications carry no picture of their own (`icon`): Android credits them to the main site's installed app,
  whose icon already leads each one in the shade.
- The worker keeps devices in `push_subscriptions` (at most ten) and sends Web Push itself (VAPID signing and
  RFC 8291 encryption, no library). The VAPID keys are made on first use and kept in `push_state`; there is no
  secret to set. A device the push service reports gone (404, 410) is forgotten.
- Android: Chrome, with the dashboard installed or not. iPhone: only once added to the Home Screen (iOS 16.4+).
- `tests/comments-worker.test.cjs` decrypts what the worker sends and checks the signature, as a browser would.

## The dashboard's dither

- The phone bar's icons are solid shapes filled with an ordered dither that thickens downwards, their details
  solid with a clear gap cut round them (in `analytics.html`; styles beside `.px-icon` in `analytics-site.css`).
- `analytics-dither.js` carries that dither into the dashboard: the chart's unpicked days, the empty part of
  each bar's track, the commenters' initials and the stat tiles. It draws each element's dots as an SVG at its
  exact size and redraws on resize, a new pick and a theme switch. The colours are set in `analytics-site.css`
  (`--dither-color`); the list of places and their densities is `RULES` in the script.

## Checks

- Tests: `for f in tests/*.cjs; do node "$f"; done`. All eleven files should pass.
  `tests/analytics-worker.test.cjs` needs Python 3 for its SQLite checks; `tests/comments-worker.test.cjs`
  uses Node's built-in SQLite (Node 22.5 or later).
- Look at the page: `python3 -m http.server 8765 --bind 127.0.0.1`, then open
  http://127.0.0.1:8765. This server does not compress files, so throttled timings
  read slower than the live site.
- When a CSS or script file changes, bump its `?v=` in `index.html`.
