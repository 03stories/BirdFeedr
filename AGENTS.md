# AGENTS.md

## Repo context
Single-page web app (HTML/CSS/vanilla JS) with no build step.

## Guidelines
- Prefer small, targeted edits; keep the UI/CRT aesthetic consistent.
- Keep file structure simple: `index.html`, `css/`, `js/`, `libraries.json`.
- Avoid introducing frameworks or bundlers unless explicitly requested.
- Preserve current behaviors: grid fills viewport, UI auto-fades, hover-to-unmute, random SWAP.

## Conventions
- Use plain ES2015+ JavaScript, no transpilation.
- Keep CSS in `css/style.css` and JS in `js/app.js`.
- Built-in libraries live in `libraries.json`; localStorage is the single source of user edits.

## Testing
- Manual: run a local server and verify video grid, library modal, swap/select, hover audio, and UI fade.
