# Lovers — Local design preview

This is a separate, local-only design prototype inspired by the current Lovers website.

## Run it

1. Unzip the folder somewhere on your computer.
2. Double-click `run-local.bat` on Windows, or open `index.html` directly in a modern browser.
3. The page opens as a demo. There is no sign-in and no connection to your GitHub repository or Supabase project.

For the most reliable local file uploads, use `run-local.bat`. It starts Python's built-in web server on `http://localhost:8765`.

## What is included

- Our corner dashboard and relationship timer (starting 22 November 2026)
- Private chat preview: send text, attach images/audio, react to and save messages, and save a chat picture to a chosen album
- Gallery with albums, image/video uploads, album selection before saving, album editing and photo-caption editing
- Calendar with recurring dates, blue/pink event colours and add/remove controls
- Shared bucket list
- Voice library with a choice of collection on every upload and the ability to change it later
- Sticker collections: husband, wife, us and other
- Saved messages, shared notes, global search, storage overview and ZIP export
- Responsive desktop and mobile layouts

## Data and safety

All demo records are examples stored in this browser. Text and metadata use `localStorage`; uploaded files use IndexedDB. The demo does not call Supabase, does not read your real messages or photos, and does not change GitHub. Clearing the site's browser data resets the local preview. The export contains preview metadata; it is not a production backup of your Supabase storage.

## Design approach

The prototype uses plain HTML, CSS and JavaScript, no framework, no external font or icon library, no remote images and no build process. This makes it quick to open and easy to inspect. It is a visual/functionality preview, not yet a replacement for the production authentication, realtime, Row Level Security, push notifications or cloud storage features.
