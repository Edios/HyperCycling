# Spotify setup

Optional: YouTube plays music with no setup. With Spotify, HyperCycling controls the Spotify app on one of your devices; it plays no audio itself.

You need **Spotify Premium**, the Spotify app open on a device (start any song once, then pause it) and your own free Spotify developer app.

## 1. Create a Spotify app

1. In the [Developer Dashboard](https://developer.spotify.com/dashboard) press **Create app**. Any name works.
2. Under **Redirect URIs** add the address where you open HyperCycling, exactly as written, with the trailing slash:

   | Where you run HyperCycling     | Redirect URI                |
   | ------------------------------ | --------------------------- |
   | hypercycling.app               | `https://hypercycling.app/` |
   | On your computer (`npm start`) | `http://127.0.0.1:5175/`    |

3. Tick **Web API**.
4. Open **User Management** and add the email of your Spotify account.
5. Copy the **Client ID** from the app's settings. There is no client secret to store (PKCE login).

## 2. Connect

1. In HyperCycling open **Settings → Sound and music** and paste the Client ID.
2. Press **Connect Spotify** and approve access.
3. Optional: pick a **Playback device**. Automatic uses the active one.

The app asks to read and control playback and to read your private and collaborative playlists. The playlists are read only when you import one into the song library, and only those you own or collaborate on; nothing is written to them. Tokens stay on your device and are left out of exports.

## Running locally: 127.0.0.1 or localhost

Spotify accepts only `127.0.0.1`; YouTube videos play only on `localhost`. On hypercycling.app both work. The two local addresses do not share browser storage. If you changed the port (`PORT=...`), use that port in the redirect URI.

## Troubleshooting

| Message                              | What to do                                                                     |
| ------------------------------------ | ------------------------------------------------------------------------------ |
| Spotify has no active device         | Open Spotify on a phone or computer and start any song.                        |
| Spotify needs a Premium account      | Free accounts cannot be controlled.                                            |
| Spotify is not connected             | Connect again in **Settings → Sound and music**.                               |
| Access was not granted               | Try **Connect Spotify** again.                                                 |
| INVALID_CLIENT: Invalid redirect URI | Compare the URI in the dashboard with the table above, with port and last `/`. |
| Region not verified                  | Spotify did not say whether the song plays in your country. Try it first.      |

Music problems never pause the workout.
