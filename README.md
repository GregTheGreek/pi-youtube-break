# YouTube Break

Watch a video while your agent works. When Pi replies, the player disappears. Open a thread that’s still working and the video picks up where you left off.

[![YouTube Break demo: the player closes when Pi replies and resumes in another active thread](.github/demo.webp)](https://github.com/GregTheGreek/pi-youtube-break/releases/download/v0.3.0/youtube-break.mp4)

[Download the 19-second MP4](https://github.com/GregTheGreek/pi-youtube-break/releases/download/v0.3.0/youtube-break.mp4) · [Release notes](https://github.com/GregTheGreek/pi-youtube-break/releases/latest)

## Install

For the **playlist library** described below, install the development branch. Pasted links work without a Google account. The optional Google sign-in has been tested with a simulated account only.

```sh
pi-roam plugin install git:github.com/GregTheGreek/pi-youtube-break@main
```

For the **stable release** (v0.3.0, without the library), go to **Plugins → Add plugin** and paste `git:github.com/GregTheGreek/pi-youtube-break@v0.3.0`, or run:

```sh
pi-roam plugin install git:github.com/GregTheGreek/pi-youtube-break@v0.3.0
```

Reload the page once so the browser receives the new frame policy. The plugin works with the default Coding interface and Amp. You don't need an npm account.

## Turn playback on or off

Use the **YouTube Break** switch below Search in the Coding sidebar or phone drawer. It’s on by default. Switching it off closes the player immediately and prevents playback across all your threads, without stopping the agent. Switching it back on resumes playback if the current thread is working. **Preferences → Appearance → YouTube Break** controls the same setting.

## Library (0.4.0)

Open the **playlist icon** beside the sidebar switch. Pick a queue while idle or working. Playback starts only when the switch is on and the current thread is working.

### Add links without signing in

1. Choose **Add playlist**. Paste a public or unlisted YouTube playlist URL, a single video link, or up to 100 video URLs (one per line).
2. Give it a name if you like, then press **Save and use**. No Google Cloud setup, API key, or account is required.
3. Click a saved row to use it again. The pencil lets you rename or remove it. The names and YouTube IDs you add are saved only in this browser, separately from any connected account.

A watch URL with a playlist ID selects that playlist. Use a plain video link to add just the video. YouTube handles linked playlists inside its embedded player, including **Next video** and **Shuffle**. The plugin resumes the last playing item and position when you return to a working chat. Private or embedding-restricted content may not play.

The public starter playlist and account library also let you choose an individual video or **Use playlist**. **More** loads another page. For these queues **Shuffle** randomizes the loaded batch without repeating a video until the batch is exhausted.

### Connect a YouTube account (optional)

The Pi host needs a Google **Desktop app** OAuth client, not an API key, web client or service account. Configure one per Pi, not per user:

1. In a dedicated Google Cloud project, enable the [YouTube Data API v3](https://console.cloud.google.com/apis/library/youtube.googleapis.com).
2. Configure [Google Auth Platform](https://console.cloud.google.com/auth/overview). Choose your audience, add the `https://www.googleapis.com/auth/youtube.readonly` scope under **Data Access**, and add your account under **Audience → Test users** if using External / Testing. Google normally expires these test grants after seven days. A public OAuth app needs its own production consent and verification review.
3. Under [Clients](https://console.cloud.google.com/auth/clients), create **Desktop app**, download the JSON and save it on the machine running Pi as `~/.config/pi/youtube-break/client.json` with owner-only permissions. Alternatively set `PI_YOUTUBE_CLIENT_FILE` in the Pi server environment. Do not commit it or paste it into chat.
4. Open Pi **on the same computer** via its `http://localhost` or `http://127.0.0.1` address. Open the library and press **Try again** if it was already open, then **Connect YouTube**. Approve read-only access in the Google tab and return to Pi. The callback listens only on loopback during sign-in. A remote browser cannot start a desktop sign-in.

The library lists playlists owned by your connected YouTube channel, including private playlists, and **Liked Videos**. It filters private, unavailable and non-embeddable videos. Some videos may still have age, location or playback restrictions. Connecting doesn't sign the player itself into YouTube. YouTube's Home feed, Watch Later and watch history are not available through these APIs.

To unlink, open the library, select **Disconnect** and confirm. This clears your connection on this Pi and requests revocation at Google. If revocation fails, [remove access in Google permissions](https://myaccount.google.com/permissions). Disconnect before uninstalling: turning off playback or disabling the plugin is not the same as unlinking an account.

## Player controls

After half a second of foreground work, a floating YouTube player appears. Drag the title bar to move it and either lower corner to resize it. The size and placement persist in this browser. A smaller viewport temporarily limits the size. Double-click a corner or press Enter on it to restore the default layout. Switching directly between working threads keeps the same player running. **Next video** skips ahead. **×** removes it without interrupting the agent. Switching to an idle thread, hiding the browser tab or finishing work removes the player. The next run resumes the last video at the saved second.

Playback starts at 25% volume. The video, position, volume, mute and playback speed are stored per person in this browser, not in your conversations. If the browser blocks autoplay with sound, the player tries muted playback without saving that as your choice.

## Privacy

The starter queue rotates through three public space videos. With an account connected, the Pi server uses the YouTube Data API only to read your playlists, likes and video availability for browsing and advancing the queue. Refresh credentials are stored per person in Pi's encrypted vault; access tokens stay in server memory. No Google tokens are sent to the player, the conversation or an agent. Only connect on a Pi whose host and plugins you trust.

The plugin doesn't save a catalog of your library. A personal bookmark (playlist ID, video ID, position, connection identifier and selection time) is kept in this browser for up to seven days of use. A disconnect or expired bookmark resets it to the starter queue when the plugin next runs. Removing the connection does not change anything in your YouTube library. To clear browser-local preferences and bookmarks immediately, clear site data for this Pi.

Playback loads YouTube's privacy-enhanced embed directly in the browser with an origin-only referrer, not your thread URL, messages or project details. Browser autoplay or tracking protections may require pressing Play.

This plugin uses YouTube API Services. By using it you agree to the [YouTube Terms of Service](https://www.youtube.com/t/terms). See also the [Google Privacy Policy](https://policies.google.com/privacy) and [Google permissions](https://myaccount.google.com/permissions).

## Development

Node 26.15.1+, Pi Roam 1.12. Run `npm ci --ignore-scripts`, `npm run check` and `npm test`. Set `CHROMIUM_BIN` to your Chromium-based browser if necessary. The tests use a disposable Pi and block YouTube requests.
