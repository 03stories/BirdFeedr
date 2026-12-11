# BirdFeedr

A CRT-styled bird cam monitor wall with a stream library, swap controls, and hover-to-unmute.

![BirdFeedr's green CRT monitor wall showing four bird cameras in a two-by-two grid](docs/birdfeedr-monitor-wall.png)

The screenshot shows streams from Friends of Big Bear Valley and Cornell Lab Bird Cams.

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

- Some YouTube live streams block embedding. Use SWAP or OPEN YT.
- The chicken library contains recorded replays. Live feeds in the other libraries may go offline or move to new YouTube URLs.
