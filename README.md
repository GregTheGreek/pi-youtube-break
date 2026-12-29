# YouTube Break for Pi Roam

Watch a video while your agent works. When Pi replies, the player disappears. Open a thread that’s still working and the video picks up where you left off.

[![Watch the 19-second demo: move, resize, switch threads and resume](https://raw.githubusercontent.com/GregTheGreek/pi-youtube-break/main/.github/preview.jpg)](https://github.com/GregTheGreek/pi-youtube-break/releases/download/v0.3.0/youtube-break.mp4)

[Watch the 19-second demo](https://github.com/GregTheGreek/pi-youtube-break/releases/download/v0.3.0/youtube-break.mp4) · [Release notes](https://github.com/GregTheGreek/pi-youtube-break/releases/latest)

## Install

In Pi Roam, go to **Plugins → Add plugin** and paste `git:github.com/GregTheGreek/pi-youtube-break@v0.3.0`, or run:

```sh
pi-roam plugin install git:github.com/GregTheGreek/pi-youtube-break@v0.3.0
```

Reload the page once so the browser receives the new frame policy. The plugin works with the default Coding interface and Amp. You don't need an npm account.

## Turn playback on or off

Use the **YouTube Break** switch below Search in the Coding sidebar or phone drawer. It’s on by default. Switching it off closes the player immediately and prevents playback across all your threads, without stopping the agent. Switching it back on resumes playback if the current thread is working. **Preferences → Appearance → YouTube Break** controls the same setting.

## Player controls

After half a second of foreground work, a floating YouTube player appears. Drag the title bar to move it and either lower corner to resize it. The size and placement persist in this browser. A smaller viewport temporarily limits the size. Double-click a corner or press Enter on it to restore the default layout. Switching directly between working threads keeps the same player running. **Next video** skips ahead. **×** removes it without interrupting the agent. Switching to an idle thread, hiding the browser tab or finishing work removes the player. The next run resumes the last video at the saved second.

Playback starts at 25% volume. The video, position, volume, mute and playback speed are stored per person in this browser, not in your conversations. If the browser blocks autoplay with sound, the player tries muted playback without saving that as your choice.

## Privacy

The starter queue rotates through three public space videos. No Google sign-in or personal YouTube queue is used. Playback loads YouTube's privacy-enhanced embed directly in the browser with an origin-only referrer, not your thread URL, messages or project details. Browser autoplay or tracking protections may require pressing Play.

## Development

Node 26.15.1+, Pi Roam 1.12. Run `npm ci --ignore-scripts`, `npm run check` and `npm test`. Set `CHROMIUM_BIN` to your Chromium-based browser if necessary. The tests use a disposable Pi and block YouTube requests.
