# User guide

Find what you want to do. Everything works on a computer, a TV, a tablet and a phone, except where it says so.

- [Start riding](#start-riding): first ride, plan, workouts, Experience, group
- [Connect devices](#connect-devices): trainer, heart rate strap, FTP
- [During the ride](#during-the-ride): screen, keys, ending
- [Music](#music)
- [Make your own workout](#make-your-own-workout)
- [Your data and the app](#your-data-and-the-app): history, backup, offline, problems

## Start riding

![Start tab on a phone](images/start-phone.jpg)

### Take the first ride

1. Open https://hypercycling.app/ and choose **what you ride**: an indoor bike with a knob, a bike with a power meter or a smart trainer. The app may then ask for your FTP or offer to connect the trainer; you can skip both. Change the bike later at the top of **Start**.
2. Pick a ride from **Start**, **Workouts**, **Experience** or **Plan**.
3. Press **Ride**. A countdown starts; **Start now** skips it and **Cancel** goes back. If something is missing, the app says what, and **Start anyway** goes on without it.

**Ride** is split in two: the button starts at once, and the gear beside it (**Ride settings**) opens **Before the ride**, with three buttons over **Ride**: **Sound** (music, coach voice, sounds, on-screen cues), **Screen** (layout, block axis, background) and **Devices** (heart rate strap, trainer, who is riding). The app remembers your choices for each bike. **Tabata finisher** adds 8 × (20 s hard, 10 s easy) to this ride only, before the cool-down; it is off each time, and classes led by music, Experiences and FTP tests do not offer it. The bike itself is picked at the top of **Start**. Defaults are in **Settings → Screen**.

![Before the ride](images/before-ride.jpg)

**Settings** are in five groups: **Profile** (you, FTP, zones), **Equipment** (bike, trainer, strap), **Sound**, **Screen** and **App** (language, data, install).

### Follow a plan

Open **Plan** and answer two questions (how much time you have for a ride and what you want): the app recommends one ready plan, and **All plans** below lists them all: Back to Form, Build Form, Keep Fit and Quick Boost. Or build your own with **Plan wizard**. Today's ride then waits on **Start**.

- Tap a day in the week to see its ride. **Swap** offers an alternative, and a missed ride can still be made up.
- A session is ticked off by itself when you ride at least 80 % of it. From 2 minutes up you can switch **Count toward plan** yourself.
- **Leave plan** keeps your history and the sessions you have done.

### Ride a single workout

Open **Workouts**, filter or search, tap a workout for its preview and press **Ride**.

![Workouts on a phone held sideways](images/workouts-phone-sideways.jpg)

### Ride an Experience

An Experience is a class-style ride with songs, chapters, move calls and a 3D world. There are two worlds: **Neon Grid** (30 and 45 minutes, and a lighter 45) and **Desert** (30 and 52 minutes).

Open one in the **Experience** tab and choose the length. **The whole script** lists every song and effort. **Check the music**, in the ride settings, tests before the ride which songs play on your device. On a weak device choose **Quality: Light**, or **Lite** for a plain screen.

![Experience tab](images/experience.jpg)

### Ride as a group

Use a laptop or a TV. In **Before the ride**, open **Devices** and pick up to 10 riders under **Who is riding?**; each gets targets from their own FTP. The ride waits until you press Start. The **Top bar** layout is a strip for the whole room, with the riders under it. A smart trainer is for one rider.

## Connect devices

Bluetooth works in Chrome or Edge on a computer and in Chrome on Android. On an iPhone or iPad, open the app in the free Bluefy browser.

### Connect a smart trainer

1. Turn the trainer on, pedal for a moment and close other apps that may hold it. It must support Bluetooth FTMS.
2. Press **Connect trainer** in **Settings → Equipment** or **Before the ride**.
3. The first time, run **Test the trainer (1 min)**.

The app sets the watts (ERG) from the FTP of the rider picked for the ride; **−5%** and **+5%** adjust them. When you stop pedalling for about 10 seconds the ride pauses, and it goes on when you pedal again. If the signal is lost, choose **Reconnect** or **Ride without the trainer**.

![A ride on a smart trainer: power and cadence with their targets](images/ride-trainer.jpg)

### Connect a heart rate strap

Wear it, then press **Connect strap** in the same places. For zones, enter your max heart rate under **Profile**.

### Set or test your FTP

FTP is the power you can hold for about an hour. You need it only for watts. Enter it under **Profile**, or use the **FTP test guide** there:

| Test                     | What to note                          | FTP                            |
| ------------------------ | ------------------------------------- | ------------------------------ |
| Ramp test (about 35 min) | best 1-minute power                   | 75 % of it                     |
| 20-minute test           | average power of the 20 minutes       | 95 % of it                     |
| 2 x 8-minute test        | average power of each 8-minute effort | 90 % of the average of the two |

On a smart trainer, the measured part of the 20-minute and 2 x 8 tests has no ERG: you set the resistance yourself.

## During the ride

Short sounds mark the countdown, a harder or easier section and the finish.

![Ride screen on a phone](images/ride-phone.jpg)

The screen shows the effort (1-10), cadence, the time left, the next section and a chart of the ride. On a knob bike, **Turn up**, **Ease off** and **Hold** tell you what to do. Watts appear only on bikes that measure them.

The control bar hides after a few seconds; tap or move the mouse to bring it back. It holds **Pause**, **Next** (and **Prev** where there is room), the same **Sound**, **Screen** and **Devices** as before the ride, and **End**. What you change there works at once: **Sound** has mute, the next song, the music player, coach voice, sounds and cues; **Screen** has the layout, block axis, background and full screen; **Devices** connects a strap or a trainer.

Effort and cadence share one tile. To go back to the previous ride screen, open the app once with `?tabliczka=0` in the address; `?tabliczka=1` brings the new one back.

| Key          | Action                                        |
| ------------ | --------------------------------------------- |
| Space        | start, pause, resume                          |
| Left / Right | previous / next block                         |
| Up / Down    | harder / easier on a smart trainer (also + -) |
| N            | next song                                     |
| M            | mute sounds and music                         |
| H            | next layout                                   |
| G            | show or hide the riders                       |
| F            | full screen                                   |
| ?            | show the shortcuts                            |
| Esc          | end the workout (asks first)                  |

### The coach voice

**Coach voice** is on by default; switch it off or change it in **Settings → Sound**. It stays quiet when **Sounds** or **Coach cues** are off. A synthetic voice, female or male, says what is coming. It speaks of the bigger changes only (small one-level steps are just shown) and does not repeat a line soon; the wording of a moment changes from one time to the next. **Commands and tips** adds a few short tips; in calm stretches a longer line may take the place of one. When the target cadence changes by 15 rpm or more, it may also count in the new pace for about 8 seconds ("one, two, one, two"), at most once in 3.5 minutes and never in an Experience. In a **Tabata finisher** it calls every round, halfway, the last one and the end.

### End and save a ride

Press **End** in the control bar (or Esc), then **End and see summary** or **Leave without saving**. The summary has your time and, with sensors, power, cadence and heart rate. **Download FIT file** gives you a file for other training apps.

If the ride was interrupted, the app offers **Resume**, **End and save** or **Discard** when you open it again.

## Music

Music is on by default: the app picks songs that fit the tempo of the ride from a catalogue of 264 songs and plays them from YouTube. The app contains links only, no audio. If a song cannot play, the ride goes on.

- **Choose the kind of music, or turn it off:** **Sound** in **Before the ride**: **Automatic**, **Genres** or **Off**.
- **Change single songs:** **See and change songs** in the same place. **Replace** one, **Lock** the ones you like, **Shuffle** the rest.
- **Add your own songs:** the **Music** screen, **Add song**: a YouTube link, a title and the tempo in BPM. On a phone, open **Music** from **Profile**.
- **Use Spotify:** needs Premium and a short setup, see [Spotify setup](spotify-setup.md). It plays songs you match or pin yourself.
- **See what is playing:** tap the title during a ride to open the song on YouTube.
- **Show or hide the YouTube player:** **Settings → Sound**, or **Sound** during a ride. It is shown on a computer and hidden on a phone or tablet at first. YouTube's terms ask for a visible player, so hiding it is your own choice and responsibility.

HyperCycling is for personal use. Playing music for a group may need a licence for your venue.

## Make your own workout

Press **Create workout** in **Workouts**. To change a built-in workout, open it in the editor and press **Duplicate to edit**.

1. Start from **Ready sets** (warm-up, threshold, Tabata and more): change a few numbers, then add the set or build a whole workout around it. Or add a **Block**, **Series** or **Ramp**. A new block goes after the selected one, or before the cool-down when nothing is selected.
2. Pick a block to change its time, cadence and effort, to copy, move or delete it. **Position, cue, song** opens the rest. On a phone this panel comes up from the bottom; on a computer it is beside the list, and the edges of a bar in the chart can be dragged too.
3. On a computer **Table** shows every number at once, % FTP included. Move with the arrows and Enter. Both views edit the same workout, so switching changes nothing. A number with ≈ is calculated from the one you typed. **Hands** says where to hold the bar (1 the middle, 2 the sides, 3 the far ends); leave it on Auto and the app picks it from the block. On an indoor bike with a knob the ride screen shows it as a small handlebar; Settings, Equipment, More turns it off.
4. When the length of a pinned song is known, **Fit block to song** makes the block exactly as long. Nothing changes its length without that click.
5. Press **Save**. The workout is under **Mine**.

Next to the total time is the planned **Load**: one hour at your FTP is 100.

To use a `.zwo`, `.erg` or `.mrc` file, press **Import file** in **Workouts**; see [Importing workouts](importing-workouts.md).

![Editor](images/editor.jpg)

## Your data and the app

- **See or delete past rides:** **Profile**, **Ride history**. Tap a ride for its details.
- **Back up or move to another device:** **Settings → App → Export data**, then **Import data** on the other one. Import replaces everything there. The file holds health data, so keep it private; Spotify tokens and API keys are left out.
- **Erase everything:** **Settings → App → Clear all data**. It asks twice.
- **Install the app:** **Settings → App**. On an iPhone or iPad: Share in Safari, then **Add to Home Screen**.
- **Ride offline:** open the app once with a connection. Music still needs the internet.
- **Change language (English or Polish):** **Settings → App**.
- **Change the watts of each effort level:** the zones in **Settings → Profile**.
- **Try everything without a bike:** **Settings → App → Test mode** opens a separate demo profile with a simulated trainer and strap. Your own data stays untouched.
- **Report a problem:** turn on **Diagnostics** in **Settings → App**, copy the report and open an [issue](https://github.com/Edios/HyperCycling/issues).

The web version keeps data in your browser only. The version you [run locally](../README.md#run-it-locally) keeps it in `data/hypercycling.db`, with a copy in `data/backups/` before each import (the 10 newest).
