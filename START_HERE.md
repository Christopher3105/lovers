# Start here — understand the Lovers website

Lovers is a private website for two accounts. The chat is a single partner-to-partner conversation; it does not have a public people directory or a multi-user contact list. The site uses browser JavaScript, HTML and CSS, and Supabase for authentication, database records, realtime updates and file storage.

## 1. Read the project in this order

1. **`index.html`** — page structure, buttons, forms, panels and the element IDs used by JavaScript.
2. **`config.js`** — Supabase URL, publishable key, bucket names and site labels.
3. **`app.js`** — login, the partner profile, chat messages, attachments, reactions, voice messages, profile settings and notifications.
4. **`features.js`** — Our Corner, calendar, bucket list, gallery, storage, voice library, notes, saved messages, search and export.
5. **`style.css` + `features.css`** — base chat and private-space styling.
6. **`after-hours-v3.css` + `after-hours-polish-v4.css` + `theme.css`** — dashboard layout, scroll behavior and the final dark Our Corner visual theme. `theme.css` is deliberately loaded last so its colors and typography override older style values.
7. **The SQL files and `supabase/migrations/`** — database structure, permissions, data migrations and the message push function.

## 2. How the files work together

```text
index.html
  ├── app.js
  │     ├── reads config.js
  │     ├── shares the Supabase client from supabase-client.js
  │     ├── handles login and the one partner conversation
  │     └── updates chat, realtime state and notifications
  │
  └── features.js
        ├── reuses the same authenticated Supabase client
        ├── reads/writes the private-space tables
        ├── uploads/downloads files through Supabase Storage
        └── updates Our Corner, gallery and the other private pages

CSS files = layout, responsive behavior, scrolling and visual theme
SQL files = database structure, migration history and access rules
icons/    = the valid notification / Apple touch icon
```

A typical action follows this path: a person clicks a control in `index.html`, a listener in `app.js` or `features.js` handles it, JavaScript calls Supabase, RLS policies check access, and the page updates with the result.

## 3. Database: final nine-table model

The website code is written for the consolidated nine-table model **after the database cutover has been completed**:

- `profiles` — account profile details, shared relationship ID and per-device Web Push subscriptions.
- `messages` — chat text/media, sender/receiver, read state and the per-user `saved_by` map.
- `reactions` — emoji reactions attached to messages.
- `custom_stickers` — private sticker paths, owner and collection category.
- `relationship_events` — calendar events and bucket-list entries (`kind = 'event'` or `kind = 'bucket_list'`).
- `relationship_photos` — gallery photos/videos, captions, dates, albums and thumbnail metadata.
- `relationship_photo_albums` — album names, descriptions and creators.
- `relationship_voice_records` — saved voice-library recordings and their `voice_owner` category.
- `relationship_notes` — shared notes.

The consolidation migration moves old data before the old tables are dropped:

| Old table | New location |
|---|---|
| `relationship_members` | `profiles.relationship_id` and the membership helper used by RLS policies |
| `relationship_tasks` | `relationship_events` rows with `kind = 'bucket_list'` |
| `relationship_saved_messages` | `messages.saved_by` |
| `relationship_photo_thumbnails` | thumbnail columns on `relationship_photos` |
| `relationship_web_push_subscriptions` | `profiles.push_subscriptions` |

The application code no longer queries the five old tables directly. Their names remain in migration history because the migration needs them to copy existing data. Do not remove those migration references just because they are absent from the running JavaScript.

## 4. Important database migration warning

- `20261204180000_consolidation_step2_cutover.sql` is intended to copy data and switch RLS/storage policies without dropping the old tables.
- `20261204181000_consolidation_step3_drop_old_tables.sql` is destructive. It drops five old tables and must only be run after the new website has been tested successfully with both accounts and a fresh database backup exists.
- **This ZIP does not include a migration named Step 1.** Step 2 assumes the new columns and `public.is_relationship_member()` helper already exist. Verify those prerequisites in Supabase before running Step 2 or Step 3. Do not guess or run the destructive migration just to reduce the table count.
- The older standalone SQL scripts still contain policies that refer to `relationship_members`. They are historical setup/reference scripts, not scripts to rerun after the cutover.

## 5. SQL file map

- `relationship-space.sql` — legacy bootstrap reference. It includes retired/old table definitions; do not run it against the consolidated database.
- `relationship-tools.sql` — older setup for notes and saved messages; it references the old membership table.
- `gallery-albums.sql` — older album setup; it references the old membership table.
- `gallery-thumbnails-and-storage.sql` — older thumbnail-table setup and storage usage function; thumbnail data is consolidated into `relationship_photos` by the newer cutover.
- `gallery-videos.sql` — gallery video columns/indexes.
- `voice-library-categories.sql` — older voice-category setup; it references the old membership table.
- `supabase/migrations/` — ordered migration history. Do not rewrite or delete historical migrations after they have been applied.
- `supabase/functions/send-chat-push/index.ts` — server-side Web Push delivery. Its private VAPID secret belongs in Supabase Edge Function secrets, never in browser code.

These SQL files are not one combined setup script. Back up first, inspect the live schema and migration history, and apply only the migration that matches the current database state.

## 6. Browser notifications

Lovers uses the browser Web Push API and `service-worker.js` to show new-message notifications when the website tab is closed. Each browser has its own subscription, saved on the user's profile after cutover. To enable it, sign in, turn on **Show new-message notifications** in Settings, save, and allow the browser permission prompt.

See `WEB_PUSH_SETUP.md` for VAPID setup and troubleshooting. Browser and operating-system settings can still delay or suppress notifications.

## 7. Security rules

- `config.js` may contain the Supabase project URL and the **publishable** browser key.
- Never put a Supabase `service_role` key or secret key in browser JavaScript, HTML or CSS.
- Do not weaken RLS to hide an error. Identify the exact table, operation and policy first.
- An UPDATE policy generally needs a matching SELECT policy so the row can be found.
- Use the Supabase Storage API to upload or delete files. Do not edit Supabase's internal `storage.objects` metadata directly.
- Keep real personal content out of test data and public code examples.

## 8. Safe code changes

Start with small changes. Search for every use of an element ID, CSS class, table or column before renaming it. Test both accounts, desktop and mobile. For a database change, back up first, use a clearly named migration and verify the resulting rows and RLS behavior after it runs.
