# BirdFeedr

Making all your live-stream CRT dreams come true, one bird cam at a time.

A coworker and I spent a season watching the DC Bald Eagle cam. I loved having it on in the background and glancing over to see what the eagles were up to. So I made a little CRT monitor wall to keep more animal cams from around the world on in the background. Bald eagles, tropical feeders, manatees. Whatever's on.

![BirdFeedr's green CRT monitor wall showing four bird cameras in a two-by-two grid](docs/birdfeedr-monitor-wall.png)

The screenshot shows streams from Friends of Big Bear Valley and Cornell Lab Bird Cams.

## At the controls

- **Start the whole wall.** Hit **PLAY ALL** to start every feed at once. Streams start muted.
- **Listen in on hover.** With **HOVER AUDIO** on, move over a feed to hear it and move away to mute it again. Each tile also has its own mute button.
- **Dial in the CRT look.** Choose green phosphor, black and white, or color, adjust the intensity, and switch between fit and fill. The controls fade when you leave the wall alone.
- **Set up your wall.** Run 2, 4, 8, or 16 feeds. Pick a camera for any tile, hit **SWAP** for a random one, or go fullscreen when something good happens.
- **Make your own lineup.** Load a built-in library, add individual YouTube feeds, or import and export custom libraries as JSON.

## Run locally

Because YouTube embeds often fail under `file://`, use a local server:

```bash
python3 -m http.server 8000
```

Then open `http://localhost:8000` and select **PLAY ALL**.

## Files

- `index.html` – main markup
- `css/style.css` – styles
- `js/app.js` – app logic
- `libraries.json` – built-in libraries (named)

## Built-in libraries

Edit `libraries.json` to add or rename built-in libraries. The app will always keep a single localStorage library; loading a built-in library overwrites that local library.

If you already have an older copy of a built-in library saved, open **LIBRARY**, select the updated library, and choose **LOAD**. Export your current list first if you want to keep edits to it.

## Notes

- If a stream goes offline or blocks embedding, try **SWAP** for another camera or **OPEN YT** to check it on YouTube.
- The chicken library contains recorded replays. Live feeds in the other libraries may go offline or move to new YouTube URLs.
