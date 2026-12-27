# Privacy

HyperCycling keeps your data on your device. This page says what stays there and what leaves it.

## What stays on your device

Workouts, plans, history, settings, FTP, max heart rate and zones, and any API keys you enter are stored only in your browser (IndexedDB, and localStorage for small items), or, in the local build, in a file on your computer. You can export it in Settings, Data (the file includes your ride recordings with heart rate, so keep it private), and remove all of it there with **Clear all data**.

- No accounts and no sign-in to HyperCycling.
- No analytics, advertising or tracking scripts.
- No server of ours receives your data.
- Your heart rate and FTP are never sent anywhere, and the app does not log them.

## External services

Music is on by default and plays from YouTube, so a ride with music contacts YouTube. Set **Music** to **Off** before a ride to avoid it. The other services are contacted only after you connect them, turn them on, add a key or paste a Spotify link.

| Service    | When                                                                                                                     | What it receives                                                                                                                                                                                                                                              |
| ---------- | ------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| YouTube    | Music or a video background plays from YouTube, you play a song preview, press **Check the music** or add a YouTube link | The video ID and your IP address, through an embedded YouTube player and YouTube's oEmbed service. Google may set its own cookies. Tapping a song title opens YouTube; for a Spotify song that is a search by artist and title.                               |
| Spotify    | You connect Spotify, or add a Spotify link (its title is looked up)                                                      | Sign-in with your own Client ID (PKCE), playback commands, song searches and track links, your IP address, and (read only) your playlists when you import one. Tokens stay on your device and are left out of exports. See [Spotify setup](spotify-setup.md). |
| Deezer     | You turned it on in **Settings → Sound and music** and look up a tempo                                                   | The artist and title you typed or imported, and your IP address.                                                                                                                                                                                              |
| GetSongBPM | You added your own API key and look up a tempo                                                                           | The artist and title you typed or imported, or a tempo you search by, your key and your IP address. Data: [GetSongBPM](https://getsongbpm.com).                                                                                                               |

The song library you import (title, artist, Spotify track ID and tempo) stays on this device. Its tempos are looked up only after you press the button. No audio is stored or sent.

YouTube playback is under the [YouTube Terms of Service](https://www.youtube.com/t/terms) and the [Google Privacy Policy](https://policies.google.com/privacy). The other services have their own privacy policies.

The website is hosted on GitHub Pages, so GitHub sees the usual request data, such as your IP address, under its [privacy statement](https://docs.github.com/en/site-policy/privacy-policies/github-general-privacy-statement).

## Questions

Open an issue at https://github.com/Edios/HyperCycling/issues.
