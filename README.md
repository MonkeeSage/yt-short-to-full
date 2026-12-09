# yt-short-to-full

A userscript that opens YouTube Shorts on the regular watch page, so
`youtube.com/shorts/<ID>` becomes `youtube.com/watch?v=<ID>`. You get the
normal player, with seeking, speed controls, captions and so on.

## Install

1. Install a userscript manager such as
   [Tampermonkey](https://www.tampermonkey.net/) (Chrome, Firefox, Edge,
   Safari, Opera). [Violentmonkey](https://violentmonkey.github.io/) also
   works.
2. Open the script's raw URL:

   ```text
   https://github.com/MonkeeSage/yt-short-to-full/raw/main/yt-short-to-full.user.js
   ```

   Tampermonkey detects the `.user.js` file and shows an install page.
3. Click **Install**.

### Manual install

1. Open the Tampermonkey dashboard and click the **+** (Create a new script)
   tab.
2. Delete the template, then paste in the contents of
   [`yt-short-to-full.user.js`](yt-short-to-full.user.js).
3. Save with **Ctrl+S** (or **Cmd+S** on macOS).

> [!NOTE]
> In Chromium-based browsers (Chrome 138+, Edge), userscripts only run if
> you turn on **Allow User Scripts** on Tampermonkey's extension details page
> (`chrome://extensions` → Tampermonkey → Details). On older versions, turn
> on **Developer mode** on `chrome://extensions` instead.

## What it does

- **Opening a Shorts URL directly** (a pasted link, a new tab, a middle-click):
  it replaces the page with the watch URL before the page loads, so the Shorts
  URL doesn't stay in your back history.
- **Left-clicking a Shorts link on YouTube:** it goes straight to the watch
  page, skipping the Shorts player.
- **Other moves into Shorts inside YouTube** (swipes, back/forward): it
  redirects those too.

It keeps extra query parameters such as `t=`, and it runs on `www.`, `m.` and
bare `youtube.com`.

## When YouTube forces the Shorts page

Since December 2026, YouTube's servers redirect `/watch?v=<ID>` back to
`/shorts/<ID>` for some signed-in accounts. Signed out, the watch page still
works. A script can't get around this redirect, and the embed player
(`/embed/<ID>`) fails with "Error 153" when opened directly.

The script detects this: if a redirect comes straight back to the same Short,
it stops redirecting in that browser for 12 hours, then tries again in case
YouTube reverts the change. While you're on the Shorts page it adds a control
bar along the bottom of the video, shown while the pointer is over it:

- play/pause
- a seek bar with the current time and duration
- playback speed, 0.25x to 3x, remembered for later Shorts
- **Full**: fullscreen with the browser's own video controls

## Uninstall

Open the Tampermonkey dashboard and delete **YouTube Shorts → Regular Watch
Page**, or turn it off there.
