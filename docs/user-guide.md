# User guide

HyperCycling runs indoor-bike workouts on a screen in front of your bike: the effort to ride, cadence, time left and the next section, with optional beeps, coach cues and music. No sensors are needed: ride by an effort from 1 to 10 and, if you know your FTP, get target watts. A Bluetooth smart trainer (ERG) and a heart rate strap are supported when you have them.

Two ways to run it, same app:

- **Browser**: https://hypercycling.app/. Data lives in the browser (IndexedDB); use Settings, Data to export it. You can install it as an app; once loaded, rides work offline.
- **Local**: `npm start` opens `http://127.0.0.1:5175`. Data lives in `data/hypercycling.db`, with a backup before each import.

It works on a computer, a TV, a tablet and a phone (upright or sideways).

![Start tab](images/guide/start.jpg)

## The app

Five tabs: **Start**, **Workouts**, **Experience**, **Plan** and **Me** (a sidebar on a computer, a bottom bar on a phone). In a window at least 761 px wide and 600 px tall the sidebar also lists **Music** and **Editor**; otherwise open Music from **Me** and the editor from **Workouts**. The top bar holds the logo, which goes to Start. When you come back within 30 minutes, the app opens on the tab you left.

On your first visit the app asks only one thing: **what you ride** (see [Your bike and devices](#your-bike-and-devices)), then a trainer to connect or your FTP if that bike needs them.

**Start** has your bike at the top (tap it to change it), today's ride from your plan with **Ride** and **Ride settings**, the three ways to ride, what is new in Experience and your rides this month.

**Plan** is the guided way, step by step to your goal. Build a plan with the wizard (**Build my plan**) or choose a ready one: Back to Form, Build Form, Keep Fit, Quick Boost. The wizard asks for:

- session length (stretches warm-up, cool-down and repeats),
- difficulty: easier -5 %, standard, harder +5 %,
- sessions per week: Progres + Freestyle, 2 x Progres, or a third, optional easy ride at the length of your sessions (it never holds the plan up),
- start week and your FTP (skipped for a bike without watts).

The Plan tab shows the week as a calendar: tap a day to see its ride (**Ride**, **Swap** for an alternative), a missed ride you can still make up, or a rest day. The week ring counts rides and minutes; **Week details** show the week's goal, the hardest ride and the next week. After a ride you choose whether it counts toward the plan. **Leave plan**, under the list of weeks, stops it being your active plan after a confirmation: your ride history and the sessions already ticked off stay, and you can start it again.

![Plan tab](images/guide/plan.jpg)

**Workouts** is the library of single workouts, with filters (Easy start, up to 30 min, HIIT, Zone 2, Climbs, Tests, Music, Cadence coach, Mine) and search. With no filter the list is grouped. Tap a workout for its preview and **Ride**; **Create workout** and **Import file** are here too.

![Workouts](images/guide/freestyle.jpg)

**Me** is your profile: FTP, weight and max heart rate (the only place to change them), your month, ride history and the people you ride with, plus the way to **Bike and devices**, **Music**, **Settings**, **How it works** and **What's new**. Click a ride in the history for its details; **Delete ride** there removes it with its recording, after a confirmation, and opens the plan session it had ticked off again, unless another ride of the same workout covers it.

![Profile](images/guide/profile.jpg)

### FTP test guide

The FTP test guide is in **Me**, below your FTP, weight and max heart rate. FTP is the power you can hold for about an hour. Pick a test, ride it (**Start this test**), enter the measured power, and the calculator saves your FTP for the rider marked "me".

| Test                     | What to note                          | FTP                            |
| ------------------------ | ------------------------------------- | ------------------------------ |
| Ramp test (about 35 min) | best 1-minute power                   | 75 % of it                     |
| 20-minute test           | average power of the 20 minutes       | 95 % of it                     |
| 2 x 8-minute test        | average power of each 8-minute effort | 90 % of the average of the two |

On a smart trainer the measured part of the 20-minute and 2 x 8 tests rides without ERG: there is no power target and you set the resistance yourself with **−** and **+** or your gears. The warm-up, the rest and the whole ramp test stay in ERG.

## Experience

An **Experience** is a ready-made ride: a class-style workout (song by song, with a cue for every resistance step and move calls), a world and music. The **Experience** tab shows a door for each world. Open one: the chapters pass by with their songs, and you can choose the length (**The whole script** lists every song, effort and coach cue). The door opens on the newest ride you have not completed yet. **Ride** starts the countdown, or opens the ride setup if something is still missing; **Ride settings** always opens the setup. The pictures move on devices that draw them with ease; **Motion** turns that off, and so do reduced motion, data saver and a low battery.

Three rides are included: **Neon Grid 45**, a lighter **Neon Grid 45** and **Neon Grid 30**. The grid brightens with every chapter (Grid Wake, Light Lanes, Arches, Surge, Summit Scan, Overdrive, Afterglow); the scene only changes at song boundaries, never into a sprint or the hardest effort. The music comes from YouTube or Spotify: **Check the music** before the ride shows which songs can play, and you can pick your own for a slot. The summary lists the chapters you rode and **Ride again** reopens the same Experience.

![Experience tab](images/guide/experience.jpg)

![Neon Grid 45 ride](images/guide/experience-ride.jpg)

## Your bike and devices

You choose your bike first (on your first visit; later at the top of **Start**, in **Before the ride** or under **Settings → Devices**): an **indoor bike with a manual knob**, an **indoor bike with a power meter** or a **smart trainer**. The app then shows only what fits it, and remembers your last ride's choices for each bike.

- **Knob.** Effort is the shared 1-10 scale and you decide where "hard" is on your own knob. At each change a big command says what to do: **Add resistance**, **Ease off** or **Hold**. Watts and % FTP appear only on bikes that measure power.
- **Power meter.** The same, with target watts from each rider's FTP.
- **Smart trainer.** Connect it over Bluetooth (FTMS) and the app sets the watts in **ERG** mode; **±5 %** nudges the target for the rest of the ride. A smart trainer is a solo ride. The watts come from the FTP of the rider picked under **Who is riding?**, not of the one marked "me". With nobody picked it is "me"; without that, the ride lets you choose the rider (or an FTP to start with) on the spot. If a trainer joins a group ride, it follows the first rider; the ride names them and lets you switch before the start or on a pause. **Test the trainer (1 min)** checks the connection. When the trainer is not connected, a line above Start says so, with **Connect**; you can still start and set the resistance yourself. When **Ride** stops before the ride because something is missing, the screen says what the ride will lack, and **Start anyway** goes on without it. You can connect the trainer during the ride too: press **Connect** on the message shown at the start and on every pause, or open **Quick settings**. The app then takes over the resistance.
- **Heart rate strap.** Connect it over Bluetooth for live heart rate and your zone.

Bluetooth works in Chrome or Edge on a computer and in Chrome on Android. iPhone and iPad browsers cannot use Bluetooth: open HyperCycling in the free Bluefy browser there.

## Before the ride

![Before the ride](images/guide/setup.jpg)

**Before the ride** shows the workout, **Who is riding?**, your bike and the devices, and a bar with **Music**, the **layout** and **Ride settings**, and **Start**. **Ride** on the Start screen skips this screen when nothing is missing. On a phone the tab bar stays at the bottom and the back arrow in the top bar returns to where you came from.

- **Who is riding?** Up to 10 riders, or add one on the spot. Target watts come from each rider's FTP. A phone and a smart trainer ride solo: one rider, no group panel. **Show riders** adds each rider's targets on a laptop or TV.
- **Music**: on by default, with songs matched to the ride by tempo. The **Music** button opens a short sheet: **Automatic**, **Genres** (pick the kinds yourself) or **Off**, and **See and change songs**. Offline, or when the app is opened from an IP address (YouTube does not play there), nothing is matched until you ask.
- **Layout**: **Classic** (tiles), **Cockpit**, **Column**, **Top bar** (one big tile for a room on a TV; formerly Focus) or the experimental **Bottom bar**. On a phone held sideways, Experience rides open in **Cockpit** and World rides in **Column**; held upright, both open in **Top bar**. A layout you picked is kept; upright, Cockpit and Column become the upright board. Effort and cadence always share one tile. The previous ride screen is still there: open the app once with `?tabliczka=0` in the address (`?tabliczka=1` brings the new one back).
- **Ride settings**: background (_Basic_, _World_, a 3D scene that needs WebGL, or a _YouTube video_; if a video cannot be embedded, Basic is used), beeps and coach cues.

Choices here apply to that ride only; defaults are in Settings.

## During a workout

![Ride screen](images/guide/ride.jpg)

**Start** goes straight into a countdown, 3 seconds on a phone and 10 on a big screen: **Start now** skips it, **Cancel** returns to Before the ride and saves nothing. A group (more than one rider) waits in a waiting room instead and starts at once with its own Start. The screen shows the effort ring (1-10 with its label, target watts and the time in range on a bike with watts), cadence (a ring that pulses once per pedal turn at the target cadence), heart rate, time left in the section, the next section and a chart of the blocks. On a phone the chart follows the ride; the axis switch keeps the whole ride in view. The first song loads during the countdown; if it is not ready, the ride waits for it at most 5 more seconds (**Loading music…**), then starts and the song joins in.

![Ride on a phone](images/guide/ride-phone.jpg)

| Key                | Action                                          |
| ------------------ | ----------------------------------------------- |
| Space              | start, pause, resume                            |
| Left / Right arrow | previous / next block                           |
| N                  | next song                                       |
| Up / Down arrow    | smart trainer load up / down (also + and -)     |
| G                  | show or hide the players list                   |
| H                  | next layout                                     |
| F                  | fullscreen                                      |
| M                  | mute beeps and music                            |
| ?                  | show the list of shortcuts                      |
| Esc                | close quick settings, or ask to end the workout |

The control bar hides after a few idle seconds. It repeats the main keys, plus **Quick settings** (background, layout, beeps, cues, music player) and **Menu**. The title of the playing song is a link: it opens the song on YouTube in a new tab (a search for it when it plays from Spotify). With a measured cadence (a smart trainer), a solo ride pauses when you stop pedalling for about 10 seconds and goes on when you pedal again; short sprints never pause. If the trainer connection is lost and the app gives up, **Reconnect** retries without leaving the ride. **Ride without the trainer** (or simply resuming) goes on with effort 1-10 and no more automatic pauses; the trainer takes over again when its signal is back. To reconnect later, pause the ride and press **Reconnect**.

**Ending**: Menu or Esc offers _End and see summary_, _Leave without saving_ or _Cancel_. If the tab closes or the device sleeps mid-ride, the next start offers **Resume** or **Discard**. If a screen breaks, you get a **Something went wrong** screen instead of a blank page, with **Refresh** and **Go to Start**; during a ride the ride is paused and saved first, and **Refresh and resume the ride** brings it back.

The **summary** shows the time ridden (blocks you skipped do not count), how much of it was in the target range, power, cadence and heart rate, and **Download FIT file** (it opens in most training apps and sites). **How hard was it?** takes one optional tap, from Very easy to All out; the answer is stored with the ride and shown in its details in the history. **Done** returns to the tab the ride started from; **Ride again** starts it once more. After an FTP test it proposes a new FTP for the rider who rode it; when the 20-minute or 2 x 8 test was recorded with power, the average is filled in for you and you can change it. A plan session is ticked off by itself when you rode at least 80 % of its time; from 2 minutes up you can switch **Count toward plan** yourself. If the ride could not be saved, the summary says so and offers **Try again**; the ride is kept on the device and the app tries again the next time it opens.

![Summary](images/guide/summary.jpg)

## Settings

- **Devices**: your bike, the trainer and the heart rate strap, the trainer test.
- **Sound and music**: beeps, coach cues, the coach voice (off by default; a female or male synthetic voice that announces changes, with its own volume; the recordings are downloaded when you turn it on and then work offline), the music source (YouTube or Spotify, see [Spotify setup](spotify-setup.md)), the music player.
- **Ride screen**: default layout and background, World quality, effects; heart-rate zones (10 effort levels, each with a %FTP from 20 to 200 and a colour; **Restore defaults** resets).
- **General**: language and the Basic theme (dark or light).
- **Data**: export, import, storage location, recent YouTube links, **Clear all data**.
- **About**: version, licence, privacy; diagnostics for troubleshooting and test mode (below).

Your FTP, weight and max heart rate are under **Me**.

### Test mode

**Settings → About → Test mode** is for checking every way of riding in about an hour, for example after an update. On this device the app switches to a separate demo profile (its own database and storage: your workouts, rides, songs and settings stay untouched), a simulated smart trainer and heart rate strap stand in for Bluetooth, and a yellow **TEST** tab on the right edge switches the ride clock between **×10** and **×1**, also during a ride. The **Scenarios** page prepares one ride per tap (room solo on a phone, a group of three on a TV with Focus, smart trainer in ERG, Experience Neon Grid, a YouTube background, a workout with matched music, your own songs, the cadence coach) and opens Before the ride; press Start there. Each scenario has a short checklist (✓ works, ✗ does not, a note), which you can download or copy as Markdown. At ×10 only the ride clock is fast: music, video and the recorded ride keep real time. **Turn test mode off** brings back your own profile.

### Data export and import

**Export data** downloads one JSON file with workouts, players, plans, history, the recordings of your rides (power, cadence, heart rate) and settings (Spotify tokens excluded). It holds health data, so keep it private. **Import data** replaces everything with the file's contents, after validation: a file that is not an app export, has a different version or invalid data changes nothing and shows the reason. A file from an older version has no ride recordings; the ones on the device then stay. The local build backs up the database to `data/backups/` first (10 newest kept).

In the browser version the data is only in that browser. After a ride the app asks the browser not to clear it by itself, and the Data section says whether it agreed. When five rides have no copy yet, the summary offers **Save a copy** (the same file as Export data); **Not now** waits for five more.

### Clear all data

**Settings → Data → Clear all data** removes everything the app has stored on this device and starts over: rides and ride recordings, the plan and its progress, your workouts, songs and ratings, players, FTP, settings and music sign-ins. It asks twice and offers an export first. The local build also backs the database up to `data/backups/` first. In test mode only the demo profile is cleared.

## Editor and importing

**Create workout** in Workouts opens the editor. Built-in workouts are read-only: **Duplicate to edit**.

![Editor](images/guide/editor.jpg)

- Add blocks from the palette (warm-up, steady, intervals N x, ramp, cool-down) by click or drag.
- Drag a block's right edge to change its time (15 s steps, Shift for 5 s), its top edge to change effort.
- The inspector sets effort or exact %FTP, time, cadence, seated or standing, an on-screen command and repeats.
- Name, tags, undo and redo, then **Save**.

For `.zwo`, `.erg`, `.mrc` files use **Import file** in Workouts: see [Importing workouts](importing-workouts.md).

## Music

![Music tab](images/guide/music.jpg)

The **Music** screen keeps your taste (the kinds of music the app picks from) and **My music**, your own songs. The same settings are used by **Match music** and by **Genres** before a ride.

Pin music to blocks in the editor (a Spotify or YouTube link, optionally with a start time). A **fallback playlist** plays when a block has no track. They play when music is on.

- **Spotify**: plays through the Spotify app on your device; needs Premium and an active device. See [Spotify setup](spotify-setup.md).
- **YouTube**: no sign-in, but the video must allow embedding.

**Match music** picks songs for a workout from a built-in catalog of 264 songs (links only: no audio is bundled). Open it from a workout's preview (Workouts) or from the music row of the ride setup. Step 1: the kinds of music and **No gaps** or **Short gaps ok**. Step 2: the songs for each stretch of the ride, each with its tempo (a song ridden 1:1, one beat per pedal turn, or 4× is marked; 2×, two beats per turn, is the usual), a 15-second preview, **Replace** for one song, **Lock** to keep a stretch when you **Shuffle**. Step 3: **To the ride** opens the setup with the songs on it. The match is saved on this device, one per workout, and found again the next time you open the ride setup, where you can **Change** or **Remove** it. If the workout changed since (another length, effort or cadence), the setup says so and offers **Match again**. The saved matches are part of the backup (Settings → Data); a backup made by an older version has none and leaves yours as they are.

**See and change songs** (from the **Music** sheet) opens the songs of this ride at once: **Replace**, **Lock**, **Shuffle** or add **My songs**, then **Done**. Songs you replaced or locked stay yours: if the ride changes, or you choose other music, the app asks before it matches new ones.

**My songs** (step 1 of Match music, or under the songs of a ride): add a song of your own with its YouTube link, a title and its tempo in BPM (typed by you: nothing is looked up online); the energy (1 calm to 5 peak) and the length are optional (without a length it counts as 3:30). With **Use my songs** on, your songs join the catalog whatever the kind and play where their tempo fits the cadence, the same rule as the catalog songs (a tempo of twice the cadence or the cadence itself). They are kept on this device and in the backup. **How many of my songs** sets how often your songs win where their tempo fits: **Few**, **Half and half** (the default) or **Mostly mine**; each song still plays at most once in a ride. The choice is remembered on this device.

**Music player**: YouTube asks apps to show its player (at least 200 × 200 px, with the song title). It is shown during a ride and in the song preview on a computer, and hidden by default on a phone or tablet. Show or hide it with its own button, with the **Music player** switch in the quick settings during a ride, or under Settings → Sound and music; hiding it is your own choice and your own responsibility under YouTube's terms, and the music still plays. The choice is remembered on this device.

**During a ride** there are no music buttons: only the title and the artist, which open the song on YouTube in a new tab. **M** mutes everything. If the browser holds the music back, the ride says so and your next tap starts it.

A track that cannot play gives one warning; the workout carries on. A YouTube _track_ (audio) is not the YouTube _background_ (video).
