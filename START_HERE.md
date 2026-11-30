# Start here — understand the Lovers website

This guide is for learning the project. The code is written in browser JavaScript, HTML and CSS and connects to Supabase for login, database records, realtime updates and file storage.

## 1. Read the project in this order

1. **`index.html`** — the page structure. It contains the buttons, forms, panels and element IDs used by JavaScript.
2. **`config.js`** — project settings such as the Supabase URL, publishable key, bucket names and app labels.
3. **`app.js`** — login, profiles, contacts, conversations, messages, attachments, reactions and voice messages.
4. **`features.js`** — the pages outside the chat: home, calendar, tasks, gallery, storage, voice library, notes, saved messages, search and export.
5. **`style.css`** — the chat design and mobile layout.
6. **`features.css`** — the design for the private-space pages.
7. **The SQL files** — how database tables, indexes, permissions and Storage policies were created.

The two JavaScript files now include plain-language comments above named functions and reusable arrow-function helpers. Start with the comment, then read the function body from top to bottom. Anonymous event callbacks are explained by the section around them.

## 2. How the files work together

```text
index.html
  ├── loads app.js
  │     ├── reads config.js
  │     ├── signs the user in with Supabase Auth
  │     ├── reads/writes public database tables
  │     └── updates the chat interface
  │
  └── loads features.js
        ├── reuses the authenticated Supabase client from app.js
        ├── reads/writes private-space tables
        ├── uploads/downloads files through Supabase Storage
        └── updates the private-space interface

style.css + features.css = how the interface looks
SQL files                = the database structure and access rules
icons/ + stickers/       = images used by the website
```

A typical action follows this path:

1. A person clicks a button in `index.html`.
2. A listener registered in `app.js` or `features.js` handles the click.
3. The JavaScript checks the input and calls Supabase.
4. Supabase checks the table permissions and its Row Level Security (RLS) policies.
5. The JavaScript updates the page with the result. Realtime subscriptions can notify the other signed-in device.

## 3. Useful JavaScript words

| Word | Meaning |
|---|---|
| `const` | Creates a variable that cannot be reassigned. |
| `async` | Marks a function that can wait for an asynchronous operation. |
| `await` | Waits for an asynchronous result, such as a database request. |
| `return` | Sends a result back to the code that called the function. |
| `if` | Runs code only when a condition is true. |
| `for` | Repeats code for a list or a number of steps. |
| `try / catch` | Handles an error without letting it unexpectedly stop the whole operation. |
| `supabase.from('table')` | Selects a Supabase table for a query. |
| `.select()` | Reads rows. |
| `.insert()` | Adds rows. |
| `.update()` | Changes rows. |
| `.delete()` | Removes rows. |
| `.eq('column', value)` | Filters rows where a column equals a value. |
| `.storage.from('bucket')` | Selects a Supabase Storage bucket for file operations. |

## 4. Database records and files are different

- **Database tables** store structured information such as message text, dates, captions, user IDs and file paths.
- **Supabase Storage** stores the actual photo, video, voice or profile file.
- A row in a media table usually contains a path that points to the actual file in Storage.

Do not manually insert, update or delete rows in Supabase's internal `storage` schema. Upload, move and delete files through the Supabase Storage API. The Storage tables are metadata, not the actual file store.

## 5. Current live database tables

The current public schema contains 13 application tables:

- `profiles` — profile details connected to Supabase Auth.
- `relationship_members` — the two accounts allowed into the shared private space.
- `messages` — chat messages and their media references.
- `reactions` — emoji reactions attached to messages.
- `custom_stickers` — sticker paths added by the members.
- `relationship_events` — dates and events shown in the calendar.
- `relationship_tasks` — shared tasks.
- `relationship_photos` — gallery image/video metadata, captions, dates and album links.
- `relationship_photo_albums` — gallery album names and descriptions.
- `relationship_photo_thumbnails` — paths to smaller gallery previews.
- `relationship_voice_records` — saved voice-library recordings.
- `relationship_notes` — shared notes.
- `relationship_saved_messages` — messages saved or pinned by a member.

The tables use Row Level Security. Read the policies before changing access rules. A table being reachable through the API does not mean every user should be allowed to read or edit every row.

## 6. Retired features

These tables were removed from the live database and from the website's export selection:

- `relationship_timeline_entries`
- `relationship_date_ideas`
- `relationship_daily_checkins`

Do not recreate them. The older `relationship-space.sql` file is kept as a historical bootstrap reference and still contains SQL for those retired features. **Do not run that entire legacy file against the current project.** It can recreate retired tables and contains old setup steps.

## 7. SQL file map

- `relationship-space.sql` — older, historical bootstrap script; not a current migration.
- `relationship-tools.sql` — SQL for shared notes and saved-message tools. The live project already has these tables.
- `gallery-albums.sql` — album table, album relationship and album policies.
- `gallery-thumbnails-and-storage.sql` — thumbnail metadata, access policies and storage-usage SQL function.
- `gallery-videos.sql` — video-related columns and indexes for the gallery.

These are setup/history scripts, not a single script to run on an already working database. They overlap in places. Do not paste all of them into the SQL Editor in random order. Back up the project first and check which objects already exist.

## 8. Install Lovers on Android

Lovers is prepared as an installable **Progressive Web App (PWA)**. It opens in its own app window and uses the icon declared in `manifest.webmanifest`.

1. Open `https://christopher3105.github.io/lovers/` in Chrome on Android.
2. Sign in.
3. Open Chrome's three-dot menu and choose **Install app** (the wording can vary; some phones show **Add to Home screen**).
4. Confirm the installation and open Lovers from the new home-screen icon.

This installs the website as an app-like experience. It is not yet a separately signed APK or a Play Store release.

### Notification status

The site now registers `service-worker.js` and uses persistent service-worker notifications when the page is running in the background. The service worker also has a handler for incoming Web Push messages.

**Notifications while Lovers is fully closed are not finished yet.** That requires the app to create and save a Push subscription for each device, plus a secure server-side sender (for example, a Supabase Edge Function connected to a push service). The service worker alone cannot invent or send new messages to a closed app.

On Android, allow notifications for the site in Chrome and enable the notification option in Lovers settings. If you reinstall the app later, check the permission again.

## 9. Security rules to remember

- `config.js` may contain the Supabase project URL and the **publishable** browser key.
- Never place a Supabase `service_role` key or secret key in browser JavaScript, HTML or CSS.
- Do not weaken RLS just to make an error disappear. Find the exact table and operation first.
- An UPDATE policy needs a matching SELECT policy so the row can be found.
- Storage access is controlled by policies on `storage.objects`; use the Storage API for file operations.
- Keep real personal content out of test data and public code examples.

## 10. How to learn safely

Start with small changes. Read one function, identify its input, its Supabase call (if any), and the part of the page it updates. Change one thing at a time and test on both PC and phone. Avoid renaming table columns, element IDs or CSS classes without searching all files for their existing uses.

For database changes, make a backup first and use a clearly named SQL migration. Afterward, verify the table structure and test the relevant website feature on both devices.
