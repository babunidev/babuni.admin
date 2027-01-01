# Babuni Admin — Development Journal

## 2027-01-01 — Finishing the security review

I asked for the open points of my security review to be finished properly, without losing any history and without publishing details that could endanger how I run my projects. Claude Code (Claude Opus 5.6) checked each point in the code first. The desktop program now keeps its session to itself, important actions are written to a private log, a timeout can no longer undo a permanent ban by accident, and my server details moved from the code into private files on my PC. The one-time server scripts have one safe way to run. Claude Code also repaired two browser checks that had been failing on GitHub for weeks because they described an older version of the app. **Verification:** 202/202 unit tests, 18/18 integration tests, all four browser suites (6, 8, 1 and 4) and 7/7 PostgreSQL tests against throwaway fixtures; typecheck, lint and build. The desktop program was started in an empty test profile: its window worked, and requests from outside it were refused. No live server was contacted.

## 2026-12-27 — Keep the local administration boundary secure

Protecting my running projects matters more to me than hiding ordinary public information. ChatGPT (GPT-6.2) strengthened the desktop gateway's static file boundary and the local service's handling of incoming JSON, preserving the existing operator workflow and authorization checks. Regression tests cover the changed behavior; CI and a later desktop update remain separate. No live administrative operation was performed.
## 2026-12-25 — Both keys at login

After the button for the missing deployment key, I asked for the login autostart to load that key too, so I would not need the button after every login. Claude Code (Claude Opus 5.6) extended the helper: it loads my server key first and the website key second, and cancelling one still loads the other. **Verification:** 185/185 tests and lint with fake keys. Installing the new version is my own command, and the first real login with it is still to come.

## 2026-12-25 — A button for the missing key

I opened Statistics and got a red message instead of numbers. The website deployment key was not loaded in my SSH agent; only my server key was. I asked for a button that loads it. Claude Code (Claude Opus 5.6) added **Load deployment key…** under that message: my desktop asks for the passphrase in its own password window, and then the numbers are read again. The admin never sees the passphrase. **Verification:** 183/183 tests, typecheck and lint; the button checked in a browser with mock data. The function behind it loaded my real key and the live report was read afterwards. Pressing the button in the desktop program itself is still to be tried.

## 2026-12-15 — My session groups

I work with several Claude Code sessions per project at once, so I asked for groups of them that open together from the admin. Claude Code (Claude Opus 5.5) added a **Claude Sessions** page: it shows every saved session with its name, title and project, which ones are open, and which are about to be cleaned up. I put sessions into named groups, and **Open group** opens one Konsole window with a tab per session, each resuming its session in its project folder and staying open as a shell afterwards. Already open sessions are skipped. **Verification:** 178/178 tests, lint and typecheck; opened a mock group in Konsole and checked the tab names and folders. While I was working in Analubia, I asked Claude to test elsewhere; one stray screenshot of my browser was deleted and the rest of the testing used the babuni.admin folder.

## 2026-12-15 — Its own program

Opening the admin in a browser tab never felt right, so I asked for Babuni Admin to become its own program. Claude Code (Claude Opus 5.5) wrapped it in Electron: it now opens from the KDE menu in its own window with the stone B from my logo as its icon, starts its local service itself and stops it when I close the window. After a `git pull` it rebuilds itself on the next start. The service and every safety check are unchanged; a small loopback server inside the app now does the job the Vite dev server did. **Verification:** 173/173 tests, lint and typecheck; started from the menu entry, second launch focused the window, closing stopped everything. Screenshot from an empty test setup: `2026-12-15-desktop-app-window.png`. Next on the list: Claude Code session groups that open from the admin.

## 2026-12-14 — Statistics in the admin

With the website side of visitor statistics done, I asked for the admin to show it. Claude Code (Claude Opus 5.5) added a **Statistics** tab to the babuni.dev workspace: page views for today, the week, the month and all time, a daily chart, and which projects, sections and readers people open. The numbers come from one read-only command on the server that I install once; it hands over only daily totals, never anything about a single visitor. The tab also shows whether collection is really running: the collector, the Nginx address, whether the live site sends anything, and how this admin builds the site. Turning statistics on is one saved setting that every publish from the admin uses. Claude found that the daily GitHub publish still builds with statistics off and would switch counting off again; that is mine to decide. **Verification:** 169/169 tests, lint and build; checked against a database written by the website's own collector. Screenshots from test data: `2026-12-14-statistics-dashboard.png`, `2026-12-14-statistics-not-set-up.png`. Not live yet: the report command still has to be installed on the server.

Later the same evening, after checking the site on my phone and approving the privacy text in About, I approved counting. Claude Code, working in the babuni.dev session, installed the report command on the server; I typed my server password into a desktop password box. The tab then answered "NOT_FOUND", because my running admin was older than its new code, so at my request Claude Code restarted the admin and saved the build setting with statistics on. The daily GitHub publish now builds with statistics on too, so it no longer switches counting off. The report showed the collector running, the live release sending events, and the first page view and reader opening counted.

## 2026-12-14 — Seeing interest in the portfolio

To understand which creative work visitors explore, I asked for simple visit and navigation counts without individual tracking. ChatGPT (GPT-6.2) prepared the website implementation on main and recorded a developer brief for the local Babuni Dev workspace. Publication remains my choice through Babuni Admin; the dashboard, collector setup and live verification are still pending.

## 2026-12-04 — Charges back without waiting for 03:00

Morkahja's racial and role skills are becoming permanent, with charges that refill at 03:00. To test that and to help a stuck player, I asked for buttons that refill them now, for one avatar or for everyone. The game does the refilling itself; Claude Code (Claude Opus 5.5) built the buttons that ask it to. On the live server they go through one fixed command that runs as the game's own user, so the game's admin key never leaves the server. Locally, the admin gives the game a fresh key each time it starts it. Every press is written to a small action log. **Verification:** 159/159 tests, lint and build. On my local game a spent skill came back to its level, and "all" refilled 51 avatars. It isn't live yet: the game release and a one-time server setup come first.

## 2026-12-04 — A backup in one click

I wanted to download a copy of the Morkahja database from the admin with one click, and to be reminded once a week. My administrator database role is deliberately too narrow to dump everything, so Claude Code (Claude Opus 5.5) did not widen it. Instead it wrote a one-time server setup that I run with sudo: one fixed dump command with an authorization limited to it. The admin calls that command over SSH and hands the file to my browser's downloads. It also remembers when I last did it, and a reminder appears on the Morkahja pages after seven days. **Verification:** 152/152 tests, lint and build. In the browser with test data, the reminder appeared and the download arrived. The same evening I asked Claude to finish the server side: it opened a password prompt on my desktop, ran the setup, and checked that nothing beyond that one command opened up.

## 2026-12-03 — Social in the editor

Morkahja got a sixth encounter family today, Social, and a new kind of item and skill for music, Performance. Claude Code (Claude Opus 5.5) added both to the encounter editor: "6 — Social" in the type list, and one Social group of solution types holding Speechcraft, Inspiration and Performance, so I find them together.

## 2026-11-26 — Not on Fyrskar's ID

When Morkahja's lands became their own expansions, Fyrskar Mountains got the ID 1010, and my "Add expansion" form always started at 1010, switched on and priced. One unchanged save would have turned Fyrskar on with made-up prices. Claude Code (Claude Opus 5.5) noticed it while checking the new catalog and made the form start switched off on the next free ID. **Verification:** 146/146 tests and the build; the form not opened in the browser.

## 2026-11-22 — One missed push, stuck forever

Saving Tidal Strike told me nothing reached GitHub because MorkahjaWebApp had "my own commits" waiting. They weren't mine: one earlier save's push had failed, and from then on every save mistook that leftover Admin commit for my unpublished work and held back, piling up more. Claude Code (Claude Opus 5.5) taught the save to tell its own earlier commits from mine and push them along with the next save, while anything I committed by hand still stops the push. **Verification:** 146/146 tests, lint and build; not yet seen live.

## 2026-11-21 — A soft goodbye

The popup now arrived gently but vanished the instant I closed it, and the Close button gave no sign it had been pressed. Claude Code (Claude Opus 5.5) made the popup fade out the way it fades in, and the button press in under my click.

![The save card fading out after Close](https://www.babuni.dev/screenshots/arcanitebrothers/2026-11-21/babuni-admin-save-progress-closing.webp)

## 2026-11-21 — Done, done, done

Seeing the steps was good, but they popped. I wanted the popup to fade in, and the checks to arrive softly and in order, even when several finish at the same moment. Claude Code (Claude Opus 5.5) made the popup and its steps fade in and each check grow in with a soft green ring, one after another from the top.

![Checks arriving one after another](https://www.babuni.dev/screenshots/arcanitebrothers/2026-11-21/babuni-admin-save-progress-checking-off.webp) ![A later moment of the same save](https://www.babuni.dev/screenshots/arcanitebrothers/2026-11-21/babuni-admin-save-progress-checking-off-3.webp)

## 2026-11-21 — Watching the save happen

When I pressed Save I waited in front of nothing until the whole result popped up at once. I wanted to see the process: the card with every step right away, an hourglass on the step in progress, and each one turning green as it finishes, so it checks them off one after another and I close it when it's done. Claude Code (Claude Opus 5.5) made the local service report each step as it finishes and the popup tick them off live.

![The save card with every step as soon as Save is pressed](https://www.babuni.dev/screenshots/arcanitebrothers/2026-11-21/babuni-admin-save-progress-started.webp) ![Halfway: the first steps checked off](https://www.babuni.dev/screenshots/arcanitebrothers/2026-11-21/babuni-admin-save-progress-halfway.webp) ![All done](https://www.babuni.dev/screenshots/arcanitebrothers/2026-11-21/babuni-admin-save-progress-done.webp)
## 2026-11-21 — Choosing is not saving

Picking a new picture in the Content editor saved it everywhere at once, to the live game, my local game and GitHub, before I had even decided. I asked for it to wait for Save. Claude Code (Claude Opus 5.5) changed every editor so a chosen image only shows as a preview until I press Save, and then the image and the record go out together with one result popup.

![A new picture chosen but not saved yet](https://www.babuni.dev/screenshots/arcanitebrothers/2026-11-21/image-chosen-not-yet-saved.webp)

## 2026-11-21 — One game, one place

I replaced the picture for Open Lock in the admin tool, and the local game kept showing the old one. The tool had been committing my saves in a second copy of the game, `Morkahja-content-commits`, on its own branch, and pushing to GitHub from there, so my own game folder never saw them. I never wanted that: the game lives in MorkahjaWebApp, on main, and a save should reach my local game, GitHub and the live game. Claude Code (Claude Opus 5.5) changed the save to commit straight in MorkahjaWebApp on main and push from there, without ever pushing my own unpublished commits or touching my uncommitted edits, and removed the side checkout and every old branch, here and on GitHub. **Verification:** the save's tests cover each case (6/6), the full suite 143/143. Not yet tried from the running tool.

## 2026-11-21 — One button for the local game

When I work on Morkahja I keep restarting the game's local server and client by hand in a terminal. I asked for a button instead of the text under the Overview heading: Start when nothing runs, Restart when it does. Claude Code (Claude Opus 5.5) added it. It only stops game processes from the Morkahja checkout and logs the output to a file.

## 2026-11-21 — A quiet start

Every time I started Babuni Admin, the window filled with `curl` connection failures and a Vite warning about file extensions, and I wondered what was wrong. Nothing was: the curl lines were my launcher asking whether the server was up yet, and the warning was Vite announcing a future change. Claude Code (Claude Opus 5.5) added the `.ts` extensions Vite asked for and made the launcher's waiting silent.

## 2026-11-21 — Editing everything, not only encounters

I opened a solution in Morkahja's Content tab and found no way to edit it. Encounters had an Edit button, but solutions, expansions, frames and portraits didn't. Their editor was a form far down the page that I hadn't noticed. Claude Code (Claude Opus 5.5) gave every detail panel an Edit button and every tab an Add button, both opening the same side editor as the encounters. It also added the three solution fields the old form had left out.

![A solution's details with the new Edit button](https://www.babuni.dev/screenshots/arcanitebrothers/2026-11-21/solution-detail-edit-button.webp) ![Editing a solution](https://www.babuni.dev/screenshots/arcanitebrothers/2026-11-21/solution-editor.webp)

## 2026-11-20 — babuni.dev wasn't forgotten

The Project Manager said babuni.dev had waited longest, seven days, although I had worked on it all day. Claude Code (Claude Opus 5.5) found that babuni.dev writes its newest changelog entries one heading level deeper, under "Unreleased", and the reader skipped them. It now reads those too, so babuni.dev shows its real last day of work.

## 2026-11-19 — What I open stays in sight

When I scrolled down the Project Manager list and clicked a project, its content opened at the top of the page, and I had to scroll all the way back up to read it. I asked for the content to open where I am and follow me as I scroll. Claude Code (Claude Opus 5.5) made the detail panel stay in view beside the list, and on the phone the page now jumps down to the project I tapped.

![A project opened from far down the list stays in view](https://www.babuni.dev/screenshots/arcanitebrothers/2026-11-19/project-manager-scrolled.webp) ![The same on a phone](https://www.babuni.dev/screenshots/arcanitebrothers/2026-11-19/project-manager-scrolled-phone.webp)

## 2026-11-19 — Tabs on top, places on the left

The Project Manager button at the bottom of the sidebar felt right, so I wanted every workspace reached the same way. Now the left side holds Project Manager, babuni.dev and Morkahja as buttons, so I can jump between them in one click, and the pages of a workspace (Overview, Moderation, Content, Settings) are tabs across the top, where the "Realm Console" title used to be. Claude Code (Claude Opus 5.5) made the change, kept Morkahja's connection badges and clock in the top bar, and moved the browser tests from the old dropdown to the new buttons.

![The babuni.dev workspace with tabs on top and places on the left](https://www.babuni.dev/screenshots/arcanitebrothers/2026-11-19/workspace-tabs-babuni-dev.webp) ![Morkahja's Moderation tab with sample players, not live accounts](https://www.babuni.dev/screenshots/arcanitebrothers/2026-11-19/workspace-tabs-morkahja.webp) ![The workspace tabs on a phone](https://www.babuni.dev/screenshots/arcanitebrothers/2026-11-19/workspace-tabs-phone.webp)

## 2026-11-19 — One place for all my projects

With more than forty projects on the website, I sometimes lose track of which one needs me. I wanted a place above the workspaces, reachable from the bottom of the sidebar, that lists every project on the website, shows the recent commits and the latest changelog entry of each, and lets me open the roadmap, devlog and other documents right there. I also wanted the project that has waited longest to stand out and ask for a revision. Claude Code (Claude Opus 5.5) built the Projects page. It reads the website's own project list and asks GitHub for every repository in one request. While building it, AI noticed that a documentation commit on 2026-11-18 had touched many repositories at once, which would have made almost every project look freshly worked on. So the waiting time comes from each project's latest dated changelog entry, and the last commit only counts when there is no changelog. On the first real read, WorkThatGodBod came up as the project asking for revision, last worked on 2026-10-26.

![The Project Manager above the workspaces, with sample projects](https://www.babuni.dev/screenshots/arcanitebrothers/2026-11-19/projects-overview.webp) ![The Project Manager on a phone](https://www.babuni.dev/screenshots/arcanitebrothers/2026-11-19/projects-overview-phone.webp)

## 2026-11-19 — Knowing when the admin is gone

Closing the terminal left the admin page open in the browser, looking as if it still worked. Only when a save or a check failed did I find out the local server was gone. Now a red strip across the top says that Babuni Admin is offline and that I should start it again, and it goes away by itself once the server is back. AI wrote the banner on 2026-11-15; the tool and model for that work were not recorded. I tried it in the running app and it works. Claude Code (Claude Opus 5.5) wrote this documentation and committed the change.

## 2026-11-16 — Where the pictures really live

I ran the server check and pasted the result. Saving content was fine: the game has the admin routes and the key. Pictures were not. Players get them from a release folder that is replaced on every release and that my login cannot write, and the folder the admin was reading was an old copy. AI (Claude Code, Claude Opus 5.5) proposed a separate uploads folder that I own, which Nginx looks in before the release, and wrote a one-time setup I run with sudo. It changes one Nginx block, keeps a backup and only reloads if the configuration test passes.

## 2026-11-16 — Seeing what a save did

A save in Content gave me one short line at the bottom of the page, and I could never tell what had actually happened: whether the game had the change, whether it was on GitHub. I asked for a popup in the middle of the screen that tells me, as the person making the content, what was done, and that I can click away. I also wanted full control over the content: new encounters with their own pictures, replacing pictures, and the same for solutions and the rest. AI (Claude Code, Claude Opus 5.5) built the popup and made pictures upload through the same administrator connection. After each upload it downloads the picture from the public game address to prove players get it, then commits it to the game repository. It also opened up the expansion, frame and portrait editors. I decided against a backup copy on the server for every save. This is my own tool, we are early in development, and GitHub already keeps every version.

![The save result for an encounter: live game and GitHub, sample data](https://www.babuni.dev/screenshots/arcanitebrothers/2026-11-16/save-result-popup-encounter.webp) ![A save where GitHub failed, shown step by step](https://www.babuni.dev/screenshots/arcanitebrothers/2026-11-16/save-result-popup-github-failed.webp) ![The save result for a new encounter image](https://www.babuni.dev/screenshots/arcanitebrothers/2026-11-16/save-result-popup-image-upload.webp) ![The save result at phone width](https://www.babuni.dev/screenshots/arcanitebrothers/2026-11-16/save-result-popup-phone-width.webp)

## 2026-11-14 — A save that reaches GitHub

Saving an encounter updated the live game and stopped there. The older admin commits, titled `Admin: update encounter …`, used to land in the Morkahja project on this PC. Every content save needed to become a commit on GitHub as well. AI (Cursor, Grok 4.7) wired that onto the save that already reaches the live catalog. The commit uses a second checkout of `babunidev/Morkahja` that stays on main, because the working folder is on another branch with unfinished changes.

## 2026-11-14 — Moderation that stays on

Moderation stopped working whenever I started the admin with a plain `npm run dev`. AI found that it depended on a variable I had to type on every start, and nothing set it for me. Since this is my own tool on my own PC, I asked for moderation to always be on. AI made the launcher switch it on itself, while the service still checks for it, so other ways of starting the service stay closed.

## 2026-11-12 — Seeing that it's working

A repository check takes a minute or two and a publish several minutes, and the page barely changed while they ran. It was hard to tell a running check from a stuck one. I asked for a visible working state. AI added a thin gold light that sweeps along the top of the busy panel and a small turning ring beside the status text, in the admin's own colours, with button labels that say what is happening.

![A running repository check with its working animation](https://www.babuni.dev/screenshots/arcanitebrothers/2026-11-12/babuni-dev-working-animation.webp)

## 2026-11-12 — A publish that wasn't running

When I opened the admin after a day away, the Overview said another publish was running, though I hadn't published anything. AI traced it to the page mounting twice in development: both copies started the same check, so the second was turned away by the first one's lock. Now a second request waits for the check that is already running and shares its result. A real publish still blocks a new check.

## 2026-11-10 — Reading the change before publishing it

The publish panel told me which documents had changed, but not what had changed in them. Now each listed document opens a diff of the website's version against the repository's version, so I can read the actual change before clicking **Publish everything**. AI tied it to the documents the last check listed, so the page never fetches anything else. The first real comparison showed exactly the paragraph rewritten in my admin's journal and Eldgrim's new journal entries.

## 2026-11-10 — Clearing out old releases

One-click publishing made new releases cheap, and every one of them stays on the server. AI added a small panel under the publish panel: a check lists the old releases and the space they take, and one button removes them. The live release, the one I would roll back to and the newest five always stay. The first check against the real server found ten removable releases worth about 156 MB, plus eight folders from older deployment experiments that it leaves alone. By the time I clicked, another publish had pushed one more release out of the newest five, so the button removed eleven, about 175 MB. The site kept answering on the same release, and a second check found nothing left to remove.

## 2026-11-10 — One server login fewer

The game workspace had carried an old, limited server profile since before the single administrator connection replaced it. I removed it with the Connection page's retirement button, and AI confirmed from the local profile list that only the administrator and the two website profiles remain.

## 2026-11-10 — One button instead of three steps

The first Repositories page worked, but using it meant clicking Check on every step and confirming each one. That is a lot of ceremony for a tool only I use. What I actually want is to open the workspace and see at a glance whether something is waiting, then publish with a single click. AI moved the checks onto the Babuni Dev Overview: it now asks the live site which version it runs, compares that with the website repository, and asks GitHub about every connected repository when the page opens. One **Publish everything** button does the rest. Removed documents still show in red before I click, and the publish stops by itself if the repository is not in a state it can safely push from. The first check found my admin's own new documents waiting, and listed six GitHub repositories that are not on the website yet.

When I started the app, the panel said publishing was waiting, which confused me at first. AI traced it to another session that was halfway through adding new repositories to the website in the babuni.dev folder. Its unfinished document list would have been committed and pushed on its own by the new button, so AI changed the button to pause and explain instead whenever that list holds someone else's uncommitted changes.

Once that work was committed, the panel showed my admin's documents and the newly connected eldgrim waiting. One click on **Publish everything** pulled them, pushed the snapshot and published the site; a few minutes later the panel said everything was live, with the previous release kept for rollback.

![The babuni.dev workspace: changes waiting to be published, with one Publish everything button](https://www.babuni.dev/screenshots/arcanitebrothers/2026-11-10/screenshot-20261110-040056.webp) ![Changes from two connected repositories waiting](https://www.babuni.dev/screenshots/arcanitebrothers/2026-11-10/screenshot-20261110-051936.webp) ![Everything is live after one click](https://www.babuni.dev/screenshots/arcanitebrothers/2026-11-10/screenshot-20261110-052031.webp)

## 2026-11-10 — Bringing the other repositories along

Publishing from the admin tool covered only the website's own documents. Changes in the other 36 repositories still needed three terminal steps: pull them into the website's pinned snapshot, commit and push that file, then build and publish the site. The babuni.dev side had just prepared those tools along with a briefing for this application, and I asked AI to connect them next. The new Repositories page runs the three steps in order, each with a check and a confirmation, and the local service refuses a write that skips its check, a removal I have not confirmed, or a publish of a commit I have not seen in a dry run. Only the snapshot file is ever committed. A dry run against the real site built cleanly and found nothing to publish; the first real write and publish through the page are still ahead.

## 2026-11-09 — Publishing from the admin tool

The journal on my website could finally be updated without a rebuild, but only through a terminal script. At my direction, AI wired that script into the local service behind a fixed list of standard document names and added a Documents page under Babuni Dev, with a check, a confirmation and a publish button. Publishing a changelog entry through the page was the first real use: the live release changed, the previous one stayed in place for rollback, and an unrelated project page kept answering. Editing still happens by committing in the checkout; an editor inside the tool and documents from the other repositories are still ahead.

## 2026-11-08 — One branch again

Weeks of short-lived branches had left 28 stale ones next to the real work. Following AI's checks, I merged the two open pull requests that carried the unified tool, closed three superseded ones and deleted the rest, after comparing each branch with its pull request instead of trusting Git's own history. Only `main` remains. The Babuni Dev connection had passed on my desktop just before (GitHub, HTTPS and release staging over SSH), and a failing login test that depended on my desktop's SSH helper was fixed along the way.

## 2026-11-07 — Separating the website connection from game moderation

The first live check of my portfolio administrator found GitHub and the public website available, but SSH was blocked by a setting meant to authorize Morkahja moderation. That dependency did not belong in the website connection. AI adjusted the new probe to verify the existing trusted VPS host directly and use the dedicated website deployment key, leaving the game's moderation gate intact. The interface also explains connection states in ordinary language; whether the SSH check succeeds on my computer still needs to be observed.

## 2026-11-07 — One connection that already knows my server

Seeing separate GitHub and website setup buttons made the portfolio connection feel like another account-management exercise, even though my admin workbench already knows the VPS and the operator who uses it. At my direction, AI replaced those cards with a single Babuni Dev administrator panel, deriving the server host from my existing approved administrator connection while using the dedicated website deployment key for a fixed SSH staging-access check and checking GitHub independently through the desktop login. The older Morkahja Overview-only profile can now be retired explicitly, leaving the one administrator connection in place. The server check only reads the deployed website directory; real publication and the local SSH acceptance check are not yet completed.


## 2026-11-07 — Keeping the workbench whole

Switching from work on Morkahja to my portfolio was supposed to change the development focus, not replace the tool we had already built. Instead, the first Babuni Dev connection experiment was placed on a separate branch based on older code; running it brought back the outdated Connections interface and hid the newer game administration features. After I pointed that out, AI returned to the advanced codebase and added the read-only GitHub and website checks there, keeping the existing single administrator connection and Morkahja workspace. Both workspaces now belong to the same source version; live portfolio publication and local acceptance are still ahead.


## 2026-11-06 — Keeping the pictures nearby

The image reader finally displayed real artwork, but switching between Content tabs still forced fresh downloads from my server, sometimes taking long enough to interrupt ordinary editing. A small memory cache turned out to be the wrong approach: only a handful of thumbnails survived navigation, and none survived a restart. At my direction, AI implemented a persistent local image cache that fills for the whole Morkahja workspace and checks for changed files instead of downloading them again. Automated tests cover persistence and incremental updates; the first real-server cache sync remains to be verified.


## 2026-11-06 — Connecting the missing pictures

Content records finally loaded from my server, but their images were absent. Local checks confirmed that the files exist under `/var/www/morkahja` and can be read using the already configured SSH account; the earlier proposed public hostname did not resolve. Rather than introducing another connection, AI added a small image reader to the existing administrator SSH workflow and updated the image views to request only visible pictures. The change is committed and covered by automated tests, but real-server image display still needs checking before I call it finished.


## 2026-11-06 — Content connection error

After the Overview loaded real statistics through the single administrator profile, the Content page instead returned `REMOTE_CONTENT_FAILED`. Inspection revealed an AI implementation mistake: the unified Content configuration called a helper without importing it. AI corrected the import and added a regression check. The actual remote catalog has not been verified yet.


## 2026-11-06 — Simplifying the way I connect

The real Moderation table finally loaded 62 accounts from my Morkahja database. That confirmed the administrator path works, but I still had to choose the same connection on every page. For a tool used by one person, that was needless repetition. After I asked for a single **Connection** tab, AI changed the interface so Overview, Moderation and Content automatically use the administrator configuration. The older read-only profile stays available as an archived migration detail, while the connection page now contains the relevant settings and diagnostic checks. Live content edits and Babuni Dev publishing still need separate verification.

## 2026-11-06 — Returning to one administrator connection

The first connection migration split my administration tool into separate accounts for reading, moderating and editing content. That was more complex than the project needed: this is my own workbench, and one authenticated administrator should reach all existing features. After I rejected the multi-user setup, AI revised the implementation so Overview, Moderation and Content share one administrator profile, pinned SSH identity and stored database password. Fixed operations, rollback and content backups remain; the old read-only Overview path survives only for migration. No new credentials were installed or live data changed, and remote image handling still needs work.

## 2026-11-06 — Returning to Moderation and Content

With the restricted Overview working, the more useful goal is getting my existing player management and game-content editors back onto the live server. Source review exposed that they still follow older connection paths, separate from the new read-only tunnel. AI removed the misleading mock fallback, labeled the old sources and added visible content-read errors. The next implementation created a separate moderation SSH profile and connected the existing list, detail, timeout, ban and unban actions to a narrowly scoped local service adapter. Its role and transaction safeguards have synthetic tests, but no privileged live role has been deployed or exercised. AI also prepared a separate SSH content path for my five existing catalog editors, keeping a version check and backup before remote JSON replacement. Images remain outside that initial transport, and nothing was changed on the game server.

The next read-side pass focused on what the player list and side panel actually reveal. AI corrected the list to use current avatar progression, separated each connection's cached details, distinguished connection errors from missing players, and added fixture coverage for achievements, currency, unlocks and encounter history. Player inspection can now be authorized with a distinct SELECT-only role; write permissions remain a later, separate decision. The proposed role setup is committed as a reviewable SQL file, not applied. To make testing practical, AI added a metadata-only deployed-schema check, a private configuration helper that copies the working Overview settings without credentials, and executable Nobara/server instructions. Actual live account inspection still depends on the separate operator-managed database login.

## 2026-11-06 — Seeing the new totals in my local Overview

After the feature branch was synchronized and the private metric approval enabled, my Nobara screenshot showed all four new Overview totals: 75 earned achievements, 52 players with achievements, 10 dice unlocks and 6 expansion unlocks. The original activity counters and player preview were still present, and the interface reported a successful refresh with SSH disconnected. AI reviewed the screenshot and recorded this success-path observation; unavailable states and interrupted connections still need separate live exercises.

## 2026-11-05 — Verifying the new cards against regressions

The new Overview fields initially broke an older PostgreSQL fixture that expected only the four original counts. After the CI failure identified that mismatch, AI updated the test to preserve the four new nullable fields and check their unavailable state without separate authorization. The next CI run passed its five jobs, including disposable PostgreSQL tests, browser checks, build and lint; my live Nobara display still needs its own confirmation.

## 2026-11-05 — Bringing the verified totals into the Overview

After checking the running backend's expansion catalog, I approved and applied the prepared database view. Its first restricted read returned 75 achievement unlocks across 52 players, with 10 dice and 6 expansion unlocks; every quality counter was zero. With that boundary verified, I asked AI to connect the four totals to my local Overview. AI added the fixed aggregate query, explicit field approval, unavailable states and fixtures; the live Nobara display still needs verification.


## 2026-11-05 — Checking the real expansion list before installing new counters

The prepared achievements and unlock totals were ready in source, but they still depended on expansion identifiers from the game repository rather than a verified deployed catalog. To avoid introducing incorrect counts into my live Overview, AI prepared a narrowly scoped read-only JSON audit helper and synthetic tests. It reports only the IDs and their active states, refusing malformed or unexpected entries. The next step still needs to happen on my game server: verify its actual catalog and explicitly review the proposed SQL before any database view is created.


## 2026-11-05 — Preparing the first additional Overview counters

After defining what the new statistics should mean, the first implementation step focused on achievements and permanent unlock ownership. My requirement remains that Babuni Admin must only receive aggregate figures, not underlying player records. AI prepared a separate owner-controlled PostgreSQL view and synthetic tests, designed to count earned achievements and non-default dice and expansion unlocks while treating malformed stored data as unavailable instead of zero. The client catalog provided candidate expansion IDs, but the server's deployed catalog still needs checking. Nothing has been changed on the live database and no new UI statistic is displayed yet.



## 2026-11-05 — Defining the numbers before displaying them

The real database and its restricted read-only role were now checked, so the remaining work in this first milestone was deciding what each new Overview number should actually mean. Rather than count an eight-hour session as a person currently online or assume an open room still has players in it, AI compared the game’s heartbeat, room, achievement and unlock code and drafted precise counting rules. A two-minute activity window was proposed from the game's 45-second heartbeat, alongside separate counts for unlocked achievements, current gems and non-default ownership. The definitions remain proposals for my approval and further verification; no database view or dashboard card was added.


## 2026-11-05 — Confirming the dashboard's restricted database role

After inspecting the live schema, the remaining question was whether the dashboard login could inherit wider rights or create objects. From my Ubuntu server, I ran another read-only PostgreSQL check and supplied its results for AI to review. The probe account had no additional role memberships, elevated role attributes or CREATE permission in the tested database and schemas. AI added this verification to the development records while leaving the permissions themselves untouched. Choosing reliable definitions for online players, rooms, achievements and other statistics is still ahead.


## 2026-11-05 — Checking the database before adding statistics

The first read-only dashboard was working, but new figures would require understanding what actually exists in the live database. After copying the prepared metadata script to my Ubuntu server, I ran its read-only PostgreSQL audit and shared the output with AI for interpretation. Six game tables and the two restricted views were present; the dashboard's database role could select the views but not the underlying game tables. The expected purchase tables were absent from the audited public schema, so purchase statistics cannot be assumed. AI recorded the findings without touching game data or permissions, leaving role-membership checks and precise metric definitions for the next step.


## 2026-11-05 — Bringing the roadmap up to date

The requested SSH-agent check on my Nobara desktop returned `SSH_LOGIN_IDENTITY_READY` and the expected public-key fingerprint. Earlier live tests had also shown all four player-preview pages working, game activity changing the session/event totals, and a recovered Overview populated under my remembered connection after the service was restarted. AI reconciled those observations with older unchecked roadmap items instead of treating the same tasks as unfinished. The post-login output is operator-reported evidence, not an independently observed logout sequence; controlled connection failure tests and the live schema audit remain open.


## 2026-11-05 — Finding the source of future Overview counters

With the secure dashboard now reading real player information, more interesting figures could be added: actual online presence, open rooms, achievements, gems, dice, expansions and purchases. A review of Morkahja's code showed that these are separate kinds of information, not interchangeable counts. AI traced their storage models and prepared a metadata-only SQL audit to compare the source definitions with the real database. The new counters remain unimplemented until the live schema is confirmed and restricted aggregate views are approved.


## 2026-11-05 — Preparing SSH access for the next login

The automatic Overview failure was traced to the desktop SSH agent having no identities loaded. After adding the approved key and restarting the old application process, my live Morkahja figures returned. To avoid manually repeating that step after each computer login, AI prepared an optional per-user loader that relies on the existing agent and graphical passphrase prompt. Isolated tests passed, but its first real Nobara login is not yet verified.


## 2026-11-05 — A remembered connection that could not reconnect

After switching to a remembered overview, my next local screenshot showed `SSH_SESSION_FAILED` where the live figures should have appeared. The stored profile had been restored, but the SSH process exited before its temporary database tunnel became ready. Since the code discarded SSH's diagnostic output, there was no reliable way to know whether the server, key, authentication or forward caused the exit. AI added tightly limited error classification and a fake-SSH regression test, keeping the raw output private and all existing trust checks unchanged. Identifying the actual failure on my PC remains the next verification step.


## 2026-11-05 — Making the admin look like one Babuni project

Although the application had grown beyond Morkahja, its browser tab still called it Morkahja Admin and the shared interface had no matching icon. For consistency with the Babuni Dev website, I chose its existing favicon as the mark for Babuni Admin too. AI reused the original WebP asset without changing its artwork, corrected the browser title and added the icon beside the shared sidebar name, with a browser regression test for both workspaces. Morkahja remains the name of its game workspace; no game data or connection behavior changed.


## 2026-11-04 — Turning the working data check into a proper overview

With the player list now navigating through every page and back, the real game test confirmed that active-session and recent-event counts respond to play. Returning to the site still required choosing the connection and clicking two separate buttons, which made the otherwise useful overview unnecessarily awkward. My direction was to remember the selection, load both panels together on opening the page, put connection controls below the information, and distinguish **Overview** from **Moderation**. AI changed the UI and combined the two fixed database reads into one temporary read-only SSH request. Extra counters remain a separate data-definition decision, since a session is not a room and the game exposes no approved aggregate view yet for gems, achievements or unlock transactions. The new remembered-selection behavior still needs a real desktop check.


## 2026-11-04 — Seeing Morkahja data through the finished read-only path

After the restricted views and adapter were in place, the first successful snapshots appeared in my local Morkahja dashboard. The overview showed 62 players, 90 avatars, no active sessions and no events in the preceding 24 hours; the separate player preview displayed names, avatar counts and last-played dates. The interface also reported that SSH disconnected after each request. With the requested overview and preview now working against the live database, the remaining checks are page navigation, reconciling the zero activity counts with gameplay and testing failures without leaving a connection open.


## 2026-11-04 — Reading through restricted views instead of sensitive tables

The first live dashboard query exposed an important permission boundary: the database role could connect safely but had no reason to read entire player or session tables. On my Ubuntu server, I followed the proposed restricted-view approach and verified that the new views could be read while the underlying sensitive tables stayed inaccessible. AI then changed the dashboard adapter to query only those views, reinforced the role checks and added disposable PostgreSQL tests. The database-side permission checks succeeded; the browser's first successful live snapshot still needs verification.


## 2026-11-04 — Diagnosing the first read-only database failure

The first attempt to load real Morkahja dashboard information returned only `REMOTE_READ_FAILED`. My earlier SSH/database health probe had worked, so this could be a table-permission or schema problem rather than a failed login, but the screenshot alone could not establish which. AI revised the read adapter to translate PostgreSQL error codes into safe categories and added a disposable test for a reader lacking SELECT grants. No new permissions were granted or live data modified; identifying the actual error remains the next verification step.

## 2026-11-04 — Making the first database information useful without changing anything

With the Morkahja SSH/database health probe finally succeeding on my PC, the next step was to see actual information safely. My requirement was a small database overview and a paginated player list, with no secrets, session cleanup or administrative writes. AI built a separate, manually loaded dashboard and fixed read-only SQL behind an additional owner-controlled permission; the original admin screens were left untouched because their older data path includes maintenance actions. Disposable PostgreSQL and service fixtures exercised the new boundary, while live player-data verification remains separate from the successful SSH health check.


## 2026-11-04 — Finding the first real SSH startup fault

While testing the connection, I encountered a tunnel startup error. AI traced it to `PermitTTY`, a server setting incorrectly passed to the SSH client, and removed it while preserving `-T`. A new offline test using real OpenSSH fails before the correction and passes afterward; build and lint also passed. Verification on my desktop remains pending.

## 2026-11-04 — Building a connection that stays closed by default

After confirming the local host-key check, the next problem was verifying a real SSH/PostgreSQL path without turning the admin into a permanently connected or write-capable service. AI added a separate, operator-controlled health probe: my PC must explicitly approve the host and fingerprint, an SSH identity and a dedicated database role before it can run. The probe opens a temporary, private Unix-socket tunnel for a fixed read-only privilege check and then closes it. Disposable SSH and PostgreSQL fixtures exercise the implementation; my live Morkahja server remains untouched, and none of the editing tools gains remote authority.

## 2026-11-04 — Checking a host key without reaching the server

After verifying the local credential store on Nobara, my next priority was Morkahja's SSH connection. Rather than opening a tunnel immediately, I asked AI to build a local trust check that rejects missing or unsafe host-key entries while keeping network access disabled. The result allows a profile to report whether a privately maintained known-host record exists, but it deliberately cannot claim the actual remote server was verified or that live game data is accessible. An initial integration-test attempt to delete the disposable SSH profile without an available keyring was correctly refused; the test was corrected without weakening that fail-closed behavior.


## 2026-11-04 — Confirming the lock and recovery cycle

After the isolated unavailable-bus check, the last desktop test was to lock KDE Wallet itself. Using the read-only diagnostic, I observed the default collection, keyring health and unused credential all report `locked`; following an unlock, those statuses returned to `unlocked`, `available` and `missing`. AI recorded the terminal evidence and closed the keyring verification checklist. This establishes desktop lock detection and status recovery, not authorization for live Morkahja operations.

## 2026-11-04 — Verifying the unavailable-bus case on Nobara

With the earlier unlocked keyring test working, I ran the new diagnostics on my actual desktop. The default collection reported unlocked and available, with the synthetic unused profile correctly missing; an isolated child process then confirmed that an unreachable D-Bus address fails closed without changing existing credentials. AI documented the observed output separately from the fixture tests. The real locked-collection case remains untested, and live Morkahja operations are still blocked.

## 2026-11-04 — Checking failure without touching existing keys

After a successful credential round trip on my Nobara desktop, the remaining keyring question concerned what happens when access is locked or unavailable. AI added a read-only collection-status check and a separate process-isolated bus-failure test, along with stricter path checks for the older Morkahja asset server. The automated fixtures can exercise denied operations, but my actual locked-keyring behavior still needs observation on the PC. Live project editing remains outside the tested security boundary.


## 2026-11-04 — The desktop keyring works

With the synthetic keyring checks already passing in CI, the remaining question was whether the same storage flow worked in my actual Nobara session. After pulling the latest code, I ran `npm run keyring:verify` locally and received successful confirmation of temporary credential storage, retrieval and cleanup. The report establishes an unlocked desktop keyring round trip, not locked-keyring behavior or any working remote connection; no existing SSH keys were used.

## 2026-11-04 — Making connections deliberate

Once the local Morkahja file checks worked, I wanted profile editing, explicit connection controls and stronger permissions before anything reached a remote project. AI added project-scoped adapter rules, guarded profile edits and manual read-only local Connect, Disconnect and Reconnect actions. New session checks protect the development UI's connection proxy, while disposable service and browser tests examine the workflow. Remote adapters remain disabled, and my actual desktop keyring still needs a synthetic round-trip verification.


## 2026-11-04 — Checking credentials and connection status without exposing either

The first inspection of my Morkahja files found a case-sensitive mismatch: the real portrait dataset used `Avatar`, but the inspector expected `Portraits`. Once the local correction showed the correct portrait count, the next concern was making connection status and credential handling more dependable. AI added a terminal-only Linux keyring adapter, specific directory and JSON error codes, and timestamps that distinguish full, partial and failed read-only checks. Synthetic keyring and filesystem tests exercise the new paths; my real desktop keyring, SSH connections and live remote services have not yet been verified.


## 2026-11-04 — Checking the first connection without opening a remote one

After confirming the Connections screen could save and remove a profile on my PC, the next task was to give it a proper local service instead of keeping profile operations inside Vite. AI added a second loopback-bound process with a temporary per-run service key and a small proxy from the development UI. Its first check only confirms that a selected local directory exists, without writing to it or reaching Morkahja's server. Remote connections and credential storage remain future work; they were deliberately not introduced as part of this first transport boundary.

## 2026-11-04 — The first local connections screen

With the local-only architecture settled, I wanted the administration tool to begin recognizing distinct projects without prematurely reaching the actual servers. AI implemented a shared Connections screen and a small registry that saves non-secret connection descriptions on my PC. A profile can be created or removed, but stays explicitly disconnected; no SSH, GitHub or database access is attempted yet. Fixture tests cover persistence and rejection of credential-like configuration. This first slice still uses the Vite development server and needs a separate local service before real privileged connections can be enabled.

## 2026-11-04 — Keeping the administration tool at home

The earlier roadmap could be read as a plan to host an administration backend somewhere on the internet. That was not what I wanted: Babuni Admin belongs on my own PC, with connections going *out* to the projects that need maintaining. After confirming that the updated application built, passed its local tests and opened in the browser, I clarified this boundary before moving into Phase 2.

AI revised the concept, architecture and roadmap around permanent local-only operation, and prepared a shared connection-manager design covering profiles, credentials, connection states and project-specific adapters. This work is documentation and design; no remote service, credential manager or connection interface was built or tested in this step.

## 2026-11-03 — Hardening the old tools without touching the live game

The next set of concerns came from what the earlier tests could not prove: PostgreSQL really deleting sessions safely, the editors really saving through their forms, and game files surviving interrupted writes. To tackle them without risking anyone's account or content, I asked AI to work with a disposable database and isolated copies of the Morkahja assets, while also addressing the npm audit findings.

AI put the changes on a review branch, added real PostgreSQL integration tests and changed moderation to use transactions. The tests deliberately made session deletion fail and verified that the player's previous state was preserved. Temporary files and retained backups replaced direct content overwrites. For the editors, small snapshots from the Morkahja repository let Chromium exercise all five forms, PNG-to-WebP conversion and a real legacy WebP image. The first runs exposed test setup and selector issues, which AI corrected before the full suite passed.

Compatible dependency updates removed all high-severity findings and all npm production-scope findings; twelve moderate tooling reports still remain. Browser-visible database credentials and client API-token handling were removed, and local development endpoints gained explicit opt-ins and request guards. The [passing CI run](https://github.com/babunidev/babuni.admin/actions/runs/41659550592) verifies 37 tests, but none of this is a substitute for production authentication or a full recovery policy. Those limits remain visible in [the hardening report](PHASE1_HARDENING_2026-11-03.md).

## 2026-11-03 — Looking beyond the green tests

With the structural milestone verified, the dependency installer was still reporting 23 vulnerabilities. A passing build could not answer how serious they were or which ones mattered for this administration tool, so I wanted the packages audited before changing versions. AI added a nonmutating audit to GitHub Actions and compared the full dependency tree against npm's production classification. Six affected packages appeared in the latter, including Vite and React Router.

The distinction matters: the tool is not a public web application yet, but Vite currently hosts local administrative endpoints capable of changing game data. That makes its development-server advisories more relevant than many conventional build-tool warnings. AI documented the package inventory, available fixes and the complicated ESLint compatibility cluster. No packages were updated during this audit; the next work remains the careful remediation and regression testing of those changes. [Audit evidence](https://github.com/babunidev/babuni.admin/actions/runs/41654264717) · [Findings](DEPENDENCY_AUDIT_2026-11-03.md).

## 2026-11-03 — Closing the first structural milestone

With the workspace migration, direct-import cleanup and isolated tests in place, I wanted a final check of what could actually be considered finished. AI reviewed the current repository, the latest successful build and test logs, and the remaining administrative boundaries. All 23 automated tests passed, alongside the build and lint checks, so the initial modular restructuring and mock-based verification can be recorded as complete.

That result does not make the old Morkahja tools production-safe. The review found that development middleware can still write without an application-level authorization layer, PostgreSQL moderation and session revocation are not transactional, and game files are overwritten without recovery guarantees. Real database workflows, the full editor interface and dependency advisories remain open. Rather than calling Phase 1 fully verified, I am retaining those limitations as explicit work before a secure administration backend can be deployed. The findings are recorded in [the Phase 1 review](PHASE1_VERIFICATION.md), supported by [CI run 41645348546](https://github.com/babunidev/babuni.admin/actions/runs/41645348546).

## 2026-11-03 — Testing the work behind the buttons

After the browser checks confirmed that navigation and the mock player table rendered, I wanted evidence that Morkahja's administrative actions also handled failures sensibly. AI built an isolated HTTP test harness around the existing local middleware, using temporary game files and injected player records instead of touching the actual database or game installation. The checks exercise moderation, the five content record types, WebP uploads and simulated failures.

Early attempts revealed that the testing router was returning HTML instead of API responses; switching to a dedicated fixture server corrected that. The first meaningful failures then exposed unsafe image filenames and acceptance of a negative portrait ID. AI tightened validation and changed client mutation handling so explicit failures cannot be shown as successes. [CI run 41644848938](https://github.com/babunidev/babuni.admin/actions/runs/41644848938) passed nine integration tests alongside the previous nine source checks, five browser checks, build and lint. The actual PostgreSQL queries, session revocation, and interactive editor forms still need separate verification before production use.

## 2026-11-03 — Testing what the browser actually displays

The earlier checks had covered the TypeScript code and mock-data functions, but not whether the workspace selector really behaved as intended on screen. With that interface now available locally, I asked AI to add automated browser checks for the actual pages and navigation. AI created a Chromium test suite against a production preview forced into mock mode, covering Babuni Dev, the original Morkahja routes, workspace switching, browser history and the mobile sidebar.

The first attempt needed adjustments to the test setup and Ubuntu runner. When Chromium finally exercised the interface, four tests passed but the mobile sidebar failed: its close button shifted the menu offscreen without making it truly hidden to accessibility checks. AI corrected the responsive visibility classes rather than weakening that assertion. [CI run 41639215405](https://github.com/babunidev/babuni.admin/actions/runs/41639215405) then passed all five browser scenarios, all nine existing tests, the build and lint. The work verifies rendered navigation and mock data only; it does not validate player moderation, game-file writes or production authentication.

## 2026-11-03 — Retiring the temporary bridges

Moving the components into their own workspaces had left temporary exports behind so existing imports would continue working. With the layout and workspace switcher now in place, I wanted to finish that transitional work instead of carrying two paths to every feature. AI traced the old imports through the Morkahja pages, components, services and PostgreSQL adapter, redirected them to their real locations, and removed 33 redundant compatibility files. The underlying shared type definitions and HTTP service stayed where they belonged.

A new regression check now guards against importing missing modules or restoring the retired shim directories. [GitHub Actions run 41565792784](https://github.com/babunidev/babuni.admin/actions/runs/41565792784) passed the build, lint and all nine tests for source commit `3786028`. The cleanup is complete at source level; full browser navigation, privileged Morkahja operations and production access remain unverified.

## 2026-11-03 — First local view of Babuni Dev

After pulling the updated repository to my computer, I launched the development server and opened the new Babuni Dev workspace in the browser. The workspace selector, dedicated header, overview navigation and informational placeholder all appeared as expected. The screenshot below records that first visible check; it was provided by me and added to the repository by AI as a reduced, cropped WebP for documentation.

![Babuni Dev workspace open in the local administration interface](screenshots/babuni-dev-workspace-2026-11-03.webp)

This verifies the appearance of one local page, not successful navigation back to Morkahja, full browser interaction tests, access controls or content publishing.

## 2026-11-03 — Moving between workspaces

With the shared shell in place, the next step was to make the two project areas navigable without disturbing the Morkahja tools. At my direction, AI added a workspace selector to the sidebar, separated the navigation links by project, and gave Babuni Dev an overview page. The selection follows the URL, so direct links and browser history can identify the same workspace. Morkahja retains its established routes and server-status header; the Babuni Dev view explicitly says its content editor and publishing features are not available yet.

AI also added two regression checks for the workspace resolution and routing structure. [GitHub Actions run 41563642755](https://github.com/babunidev/babuni.admin/actions/runs/41563642755) passed TypeScript/Vite, ESLint and all eight tests for source commit `4f9b2ed`. These results verify the code and source contracts, not user-driven browser navigation, server authorization or production publishing. No live website or game data was changed.

## 2026-11-03 — Separating the interface from the game

A shared administration application needs boundaries that reflect what belongs to one project and what can be used by all of them. With Morkahja's domain already grouped together, I directed the next change toward the layout, reusable controls and navigation. AI moved the active layout, sidebar and UI state into `src/app/`, placed common tables, badges, headers, connection notices and formatting into `src/shared/`, and kept Morkahja's navigation entries and server-status display with the game workspace. Its existing routes and visible labels were deliberately preserved rather than presenting unfinished multi-project switching as available.

The first GitHub Actions build identified an incorrect transitional sidebar export. AI corrected that path and added a regression check for the separation. [CI run 41563231632](https://github.com/babunidev/babuni.admin/actions/runs/41563231632) passed TypeScript/Vite, ESLint and all six tests at commit `3fd29b1`. Compatibility exports still connect older imports, and the new structure has not been verified through rendered-screen, live moderation or filesystem integration tests.

## 2026-11-03 — Protecting the existing Morkahja behavior

With the TypeScript build and lint checks working, I wanted some protection against changing the existing Morkahja features while Babuni Admin grows into a multi-project tool. AI introduced a small regression suite for player ordering, encounter drafts and relationships, in-memory moderation and the established routes. The tests deliberately use local fixtures rather than connecting to player accounts or changing game files.

The first CI runs revealed test-loader issues rather than application failures. AI corrected the loader to use the project's declared TypeScript dependency and fixed its relative-import handling. [Run 41552579859](https://github.com/babunidev/babuni.admin/actions/runs/41552579859) then passed all five tests, the build and lint for commit `ba014ea`. This is the first automated regression baseline; full rendered-screen interaction, remote services and privileged writes remain outside its coverage.

## 2026-11-03 — Checking the code rules after the move

After confirming TypeScript could build the reorganized application, I wanted its lint checks addressed as well. AI added ESLint to the GitHub Actions workflow and the first run identified twelve errors. Ten came from the temporary re-export files kept for compatibility, while two concerned content-tab state and a mock-data variable. Rather than disable linting across the project, AI marked the specific compatibility exports, adjusted the tab selection to derive its active value from the route without synchronously setting state in an effect, and corrected the declaration. A newly unused effect import also had to be removed after the first retest.

[GitHub Actions run 41552146789](https://github.com/babunidev/babuni.admin/actions/runs/41552146789) passed dependency installation, the TypeScript/Vite build and ESLint for commit `72a3169`. This confirms the source checks, not the actual behavior of the Morkahja screens or privileged operations. The compatibility files and separate browser regression work remain.

The administration workbench began with Morkahja, but the growing collection of projects has made a wider structure useful. These entries tell the story from my perspective: what I wanted, what I decided, what AI implemented, and what evidence exists. Earlier source-only history is retained below rather than silently presented as a personal recollection.

## 2026-11-03 — Checking that the reorganized project still builds

After the Morkahja files had been moved into their workspace, the next important question was whether the application could still compile. At my request, AI added a GitHub Actions build workflow because the isolated local environment could not reach GitHub or the npm registry. The first CI run installed dependencies but TypeScript rejected four `../types` imports in moved Morkahja components and services. Those paths still assumed their old directories.

AI corrected the four imports on `main` and checked the resulting workflow. [GitHub Actions run 41551602985](https://github.com/babunidev/babuni.admin/actions/runs/41551602985) completed successfully: `npm ci`, `tsc -b` and `vite build` all passed. This verifies compilation and production bundling for commit `b2062fe`, not browser behavior, moderation operations, deployment or lint quality. The dependency installer also reported 23 security advisories (1 low, 14 moderate, 8 high); those require a separate dependency audit rather than an automatic breaking upgrade.

## 2026-11-03 — A shared home for administration

Managing Morkahja gave the admin tool its original purpose: player activity, moderation and game content in one interface. With babuni.dev now needing a simpler way to maintain its project documentation, I wanted to expand that tool instead of creating another separate administrator. Morkahja would become one workspace, Babuni Dev another, and future projects could have their own spaces when needed.

The assistant reviewed the existing React and Vite code and recommended keeping the frontend while separating project-specific features from the application shell. It identified a more serious boundary beneath the interface: privileged database and filesystem operations still depend on local development middleware, and browser-visible environment variables are unsuitable for credentials. A separate authenticated production API was proposed, not implemented or approved as a particular framework.

## 2026-11-03 — Giving Morkahja its own workspace

Once the direction was clear, I authorized changes to the existing repository and explained that a local backup was available. The assistant first moved the Morkahja pages, then their domain types, helpers, editor components and services into `src/features/morkahja/`. Empty areas for Babuni Dev, the shared application layer and future shell organization were also established.

Temporary re-export files preserve older import paths while the migration continues. This is useful transitional architecture rather than a second copy of the original logic. GitHub commits confirm the refactor was written, and targeted import-path checks found no missing local references in the files examined. A complete build, lint pass, browser regression, player-database test or live content-editing test was **not** run, so the reorganization cannot yet be called runtime-verified.

## 2026-11-03 — Planning editing without rebuilding the portfolio

The development journal on the public portfolio illustrated why content publishing deserves its own workbench: GitHub text could be corrected while the VPS still served an older build. The approach I want is to select a particular project module, pull its latest document, edit or review it, and publish only the content that changed. That should work for AI-assisted revisions as well, without giving agents unrestricted file or production access.

The assistant proposed keeping GitHub as the authoritative record and adding a content-publishing service that updates module metadata and search-readable pages together. The first proposed milestone is refreshing one Development Journal source file without rebuilding the entire Astro website. No editor, publishing API, automation or live-site change was implemented in this planning session.

## Earlier development history

The previous journal recorded the Morkahja-specific origin, early dashboard work, content editing, repository publication and October audits. Those historical entries follow below as originally documented; their older third-person voice and labels are archival material, not the standard for new Babuni Admin entries.


**Creator and creative director:** Babuni.dev  
**Retrospective recorded:** 2026-10-26, based on the GitHub tree, source files, initial README and historical commit diffs. This is not a raw personal chat transcript.

## Why build the backstage of a game?

Morkahja Admin is not the world that players explore. It is the creator's backstage instrument for keeping that world running and changing it. It aims to make administrative tasks—seeing active players, following activity, handling moderation and shaping encounters—possible from one deliberate interface.

The repository's original editor rules describe the aesthetic and coding discipline: **dark, minimal, atmospheric**, use strict TypeScript, favor simple reusable React components, separate APIs from UI and let the backend be authoritative. That document is valuable creative evidence. It gives an admin tool an identity without turning everyday operator work into spectacle.

This description is grounded in public source and instructions; the current audit has not recovered every private planning discussion about Morkahja, the Arcanite Brothers name, or the intended long-term hosting.

## May 23, 2026 — from blank repository to recognizable admin shell

On **2026-05-23**, the initial substantive commit `097a7be` (“initial admin dashboard scaffold”) established a React/TypeScript/Vite application with dark styling, navigation, reusable tables, metric cards and mock state. Its README clearly said that the tool still used **mock data only** and the backend connection remained to be made.

The initial route structure included typical administration placeholders such as logs, reports and world state. That is a normal scaffold shape but not, by itself, a fully operational game-control system. The code offered a visual direction and component boundaries before the true domain flows were connected.

The choice to use a local browser rather than a public-facing game page matters. The creator's project was not trying to create another destination for players; it was trying to create a tool for running and developing the existing game. Source evidence supports that product distinction, even without a recorded meeting where the idea was first articulated.

## May 24 — the content pipeline becomes a real editor

The next dated substantial commit, **`25c5604` on 2026-05-24**, had the message “Add content management, encounter editing, and dev port 5180.” The diff was broad: game-specific TypeScript types, content APIs, edit/detail panels, external asset paths, Vite middleware and PostgreSQL access replaced the earlier generic placeholder-heavy structure.

Now a creator could browse and compose **encounters**, relate them to **solutions**, inspect **expansion** contexts, and manage **avatar frames and portraits**. An editor displays real data identifiers such as encounter ID and solution choices instead of only synthetic cards. The JSON files remain in the separate MorkahjaWebApp game directory, so the admin project reads and changes assets **outside its own repository**. That external dependency is a major architectural fact to preserve in a future portfolio entry.

The same development phase introduced an operational layer: online players, player details, recent activity and moderation actions. The local PostgreSQL code can change ban/timeout flags, revoke sessions and clear sanctions. That is more than a mock UI. It is also more responsibility than a theme or prototype. Real use needs explicit operator security controls and an audit trail, which were not demonstrated by the Git history inspected here.

Several decisions are visible in implementation but not in recovered dialogue: Vite's dev server binds loopback; a proxy can attach a server-side admin key to requests; a local-content middleware reads/writes game JSON and images; and a local PostgreSQL route supports inspection and moderation. These are practical development choices. The exact motivation for each, and whether alternative architectures were debated, should not be invented.

## Where simplicity meets a hard trust boundary

The concept of an easily operated local workbench is useful, but a privileged administration tool has risks that an ordinary portfolio site does not. The code's current database connection setting is called `VITE_DATABASE_URL`, and the frontend checks it through `import.meta.env`. The same Vite naming convention makes `VITE_` values browser-accessible, which is inappropriate for a real database connection string containing credentials.

Similarly, the local Vite middleware can accept write requests for player moderation and game files. The source has no independent operator-auth check at those route handlers. The server currently binds to loopback, but “local” is a network topology choice, **not authorization**, and the content middleware mounts independently of the UI's `VITE_USE_LOCAL_CONTENT` toggle. Upload filenames and byte limits need hardening.

This audit does **not** establish a security exploit, leaked credential, or actual player harm. It records the observed boundary and the work needed before trusting a live deployment. That is part of the project history rather than an embarrassment to hide: as an experiment acquires real administrative power, responsible development has to change.

The original mock scaffold still matters, too. The live-data adapters may return sample players during development database errors, and the UI displays an explicit sample-data banner. That helps continue interface work while disconnected, but it also means the operator needs an unmistakable understanding of when records are fiction.

## The visual result

The current shell retains a muted-fantasy aesthetic. Black/slate surfaces carry fog and parchment text with bronze/gold actions; a subtle grain gives the interface texture. Reusable tables, dialogs and right-hand detail/editor panels keep the tool organized. The UI is not simply decorative: showing player status, errors and explicit confirmation before a timeout/ban is part of making serious actions readable.

Some old prototype routes did not survive the May 24 refocus. The current four screens—Dashboard, Players, Content, Settings—tell a truer story than presenting the first scaffold's imagined logs/reports/world-state sections as finished work.

## October 26 — making the work legible and attributable

On **2026-10-26**, commits `169a1af` and `99cdd36` added Babuni.dev credit in docs/package metadata, followed by `93d0360` and `c9fc2b7` establishing a minimal documentation structure and README links. The present session expands that foundation into a detailed record of product purpose, actual source paths, modes, editor behavior, trust boundaries and open verification.

**Human contribution:** the creator's project purpose, original design/coding constraints and authority over changes. **AI contribution in this documentation session:** inspection of Git/source, synthesis, analysis of modes and risks, Markdown writing and commit/verification. The available Git record does not establish who authored each May line or which AI suggestions were accepted then; this record does not invent those discussions.

**What happened in this session:** docs were rewritten and committed. **What did not happen:** no `npm install`, build, lint, browser execution, live database query, moderation action, content write, server deployment or access-control change.

## What the next development chapter should answer

Before Morkahja Admin is connected to sensitive live data as a trusted production console, how will secrets be isolated from the browser? Which backend enforces authorization? How will moderation decisions be audited and rolled back? How will content changes be reviewed and versioned across repositories? These are design and engineering questions for Babuni.dev to decide, not silent decisions made by the assistant.

The portfolio can eventually show that the creation of a game includes its production tools, the experiments that got them working, the risks recognized along the way and the collaboration methods that made later changes reviewable.

## 2026-10-28 — Audit #38: review without rewriting the past

This checkpoint encountered a project whose documentation had already been meaningfully reconstructed two days earlier. The original audit had recorded the May 23 mock-dashboard scaffold, the May 24 expansion into player and content operations, and the uncomfortable boundary between a visually useful local workbench and a truly secure administrative interface. Repeating that narrative as if it were newly discovered would obscure rather than enrich the development record.

Instead, the follow-up read the current package and Vite configuration. The app still declares a `0.0.0` package version and scripts for development, build, lint and preview, but no dedicated test command. Its local-content middleware is registered in the Vite plugins regardless of a UI-level content toggle; the database middleware is conditionally registered when a database URL exists. That is relevant source evidence, not a demonstrated security breach or proof of current deployment.

**Babuni.dev direction:** Continue the numbered documentation audits while preserving creative decisions and Git evidence. **AI contribution:** Verify the existing narrative against selected configuration and append a limited checkpoint rather than manufacture fresh history. **Verification:** Static GitHub file inspection only. **Unchanged:** Code, external game content, credentials and all live player records.

## 2026-10-31 — Review before public visibility

Babuni.dev requested review of the actual private repository and its documentation before publication. AI inspected fetched Git history, documentation coverage and publication boundaries. The publication record separates source visibility from deployment, licensing and media redistribution; detailed private findings remain outside the portfolio. No build, gameplay, live account or database test was performed.

## 2026-10-31 — Publication direction and author clarification

**Babuni.dev direction and decision:** Babuni.dev decided to make the actual project repository publicly accessible, with the intention of developing it openly rather than maintaining a separate public documentation edition. GitHub visibility was verified as public on 31 October 2026.

Public source availability does not authorize public deployment of privileged development endpoints, production credentials or live player records.

**AI contribution:** Recorded the author’s decision and clarification, separately from observed GitHub visibility. Earlier documentation-only publication was considered and is superseded as the intended long-term source. No root license was selected by this update; public visibility, open-source reuse permissions, media rights and production readiness are separate matters. No runtime testing or behavior change is claimed.

## 2026-11-13 — Giving the repository clear permissions

Public source alone did not explain what others could reuse, so I approved MIT for the local administrative software. AI assistance added the license and brought the project notes into agreement, without changing how the application runs. Other people's content retains its own terms.
