# People Notes

A small, private phone app for remembering what people told you, so you can ask about it next time you meet.

- Jot a quick line after meeting someone, e.g. `Priya – kid starting school, training for a half marathon`. The app works out who it's about from the name at the start (or lets you pick).
- Open a person to see everything you noted, newest first.
- Works offline. All data stays on the device; nothing is sent to a server.
- Back up to a file and restore it on a new phone.

## How it's built

Plain HTML, CSS and JavaScript modules, with no build step and no dependencies at runtime. It is a Progressive Web App: add it to the iPhone home screen from Safari and it opens full screen like an app.

| File | Purpose |
| --- | --- |
| `index.html` | Page shell, strict Content Security Policy |
| `js/app.js` | Screens and user interactions (hash-based routes: `#/`, `#/p/<id>`, `#/backup`) |
| `js/parse.js` | Works out which person a free-form note is about |
| `js/data.js` | Pure data helpers: notes, sorting, search, backup format, reminders |
| `js/store.js` | Saves the data in IndexedDB on the device |
| `sw.js` | Service worker that caches the app for offline use |
| `scripts/make-icons.py` | Draws the app icons (needs Pillow) |

### Data

Everything is one record in IndexedDB: `{ people: [{id, name, createdAt}], notes: [{id, personId, text, createdAt, updatedAt}], lastBackupAt }`. Backups are the same data as JSON with `format: "people-notes-backup"` and `version: 1`.

On iPhone, Safari may clear website data that hasn't been used for a while, but not for apps added to the home screen. The app also asks for persistent storage and reminds the user to back up.

## Running locally

```sh
npm start      # serves on http://localhost:8080
npm test       # unit tests for note parsing and data helpers (Node 20+)
```

## Releasing a change

Bump `VERSION` in `sw.js` whenever any file changes, so installed copies fetch the update. GitHub Pages deploys from the `main` branch root.
