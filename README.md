# HyperCycling

_Your bike. Your trainer. Your beat._

**Guided indoor cycling in your browser.** The screen shows how hard to ride, when the next change comes and what to do then, with music if you want it. Free, no account, nothing to install.

**[Open the app](https://hypercycling.app/)** | [User guide](docs/user-guide.md) | [About and FAQ](https://hypercycling.app/about/) | [Polski](README.pl.md)

![Start tab on a computer: today's ride from the plan and the three ways to ride](docs/images/start.jpg)

## Your first ride

1. Open [hypercycling.app](https://hypercycling.app/) on a phone, tablet, computer or TV and choose what you ride.
2. Pick a ride: a **Plan** that leads you week by week, one of over a hundred **Workouts**, or an **Experience** (music, chapters and a 3D world).
3. Press **Ride** and pedal. Effort goes from 1 to 10, so you need no sensors and no numbers of your own.

![A Neon Grid ride: effort, cadence, time left and the next section over a 3D world](docs/images/ride.jpg)

## What works with it

| You have                             | You get                                                       |
| ------------------------------------ | ------------------------------------------------------------- |
| Indoor bike with a resistance knob   | Effort 1-10 and a big command: add resistance, ease off, hold |
| Indoor bike with a power meter       | The same, plus target watts from your FTP                     |
| Smart trainer (Bluetooth FTMS)       | The app sets the resistance for you (ERG)                     |
| Bluetooth heart rate strap, optional | Live heart rate and your zone                                 |

![A ride on a smart trainer: power, cadence and heart rate against their targets](docs/images/ride-trainer.jpg)

Bluetooth needs Chrome or Edge on a computer, Chrome on Android, or the Bluefy browser on an iPhone or iPad. A laptop or TV can show a group of up to 10 riders.

Your data stays on your device: no account, no analytics. See [Privacy](docs/privacy.md).

## Run it locally

You need Node 24 or newer.

```
npm ci
npm start        # builds the app and opens http://127.0.0.1:5175
npm run dev      # development, with hot reload
```

YouTube does not play on `127.0.0.1`. For its music open http://localhost:5175 instead; Spotify needs `127.0.0.1`. See [Spotify setup](docs/spotify-setup.md#running-locally-127001-or-localhost).

## Documentation

- [User guide](docs/user-guide.md), [Importing workouts](docs/importing-workouts.md), [Spotify setup](docs/spotify-setup.md)
- [Contributing](CONTRIBUTING.md), [Architecture](docs/architecture.md), [Experience music](docs/experience-music.md), [Changelog](CHANGELOG.md)

## Licence

[GNU AGPL-3.0-only](LICENSE). If you run a modified version for others over a network, you must offer them its source code under the same licence. The name and logo "HyperCycling" are not covered. Third-party licences are in [Licensing](docs/licensing.md).

HyperCycling distributes no music: YouTube and Spotify play it under their own terms. Playing it for a group may need a licence of your own.
