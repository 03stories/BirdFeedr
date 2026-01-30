# BirdFeedr

A CRT-styled bird cam monitor wall with a stream library, swap controls, and hover-to-unmute.

## Run locally

Because YouTube embeds often fail under `file://`, use a local server:

```bash
python3 -m http.server 8000
```

Then open `http://localhost:8000`.

## Files

- `index.html` – main markup
- `css/style.css` – styles
- `js/app.js` – app logic
- `libraries.json` – built-in libraries (named)

## Built-in libraries

Edit `libraries.json` to add or rename built-in libraries. The app will always keep a single localStorage library; loading a built-in library overwrites that local library.

## Notes

- Some YouTube live streams block embedding. Use SWAP or OPEN YT.
