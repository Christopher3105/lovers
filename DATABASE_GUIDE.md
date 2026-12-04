# Database guide — Lovers

This guide describes the database model expected by the current website code **after the consolidation cutover**. It is based on the repository's JavaScript and migration files; it does not verify the live Supabase database state.

## Final application tables: nine

| Table | What it stores | Consolidation notes |
|---|---|---|
| `profiles` | Username, display name, bio, avatar/song paths, presence timestamp, relationship membership and Web Push subscriptions. | Membership is represented through `relationship_id`; push subscriptions are stored in `push_subscriptions`. |
| `messages` | Text, image, sticker and audio messages, sender/receiver, reply and read state. | Per-user saved/pinned state is stored in the `saved_by` JSON map. |
| `reactions` | Emoji reactions to messages. | Connects a message and a profile. |
| `custom_stickers` | Sticker file paths, owner and category (`husband`, `wife`, `us` or `other`). | Files remain in Supabase Storage. |
| `relationship_events` | Calendar events and bucket-list entries. | `kind = 'event'` is a calendar event; `kind = 'bucket_list'` is a bucket-list item. |
| `relationship_photos` | Gallery images/videos, storage path, caption, date, uploader and album. | Preview paths and preview metadata are stored directly on the photo row. |
| `relationship_photo_albums` | Album name, description and creator. | Groups rows in `relationship_photos`. |
| `relationship_voice_records` | Saved voice-library file path, title, duration, date and `voice_owner`. | `voice_owner` is a library category such as `husband` or `princess`. |
| `relationship_notes` | Shared note title and content with editor information. | Created/updated by profiles. |

## Old tables consolidated by the cutover

The app's runtime JavaScript does not query these old tables. The migration keeps them temporarily so it can copy their data, then Step 3 removes them:

| Old table | Data destination | Step 3 action |
|---|---|---|
| `relationship_members` | `profiles.relationship_id` | Dropped |
| `relationship_saved_messages` | `messages.saved_by` | Dropped |
| `relationship_tasks` | `relationship_events` (`kind = 'bucket_list'`) | Dropped |
| `relationship_photo_thumbnails` | thumbnail columns on `relationship_photos` | Dropped |
| `relationship_web_push_subscriptions` | `profiles.push_subscriptions` | Dropped |

These other features were also retired earlier and must not be recreated: `relationship_timeline_entries`, `relationship_date_ideas` and `relationship_daily_checkins`. The older `relationship_push_tokens` table was replaced by the Web Push subscription flow and has a migration that drops it.

## Migration safety

1. Back up the database before changing tables or policies.
2. `20261204180000_consolidation_step2_cutover.sql` is a non-destructive data/policy cutover. It reads the five old tables and writes data into the consolidated tables/columns.
3. `20261204181000_consolidation_step3_drop_old_tables.sql` is destructive. It drops those five old tables without `CASCADE`, and should only be run after both accounts have tested the new website successfully.
4. The ZIP does not contain a Step 1 migration. Step 2 assumes the prerequisite columns and the `public.is_relationship_member()` function already exist. Verify those objects in the live Supabase project before applying Step 2. Do not run Step 3 unless Step 2 succeeded, the two accounts were tested, and a fresh backup is available.
5. Do not delete or rewrite historical migrations that have already been applied. Migration files are an ordered record of how the schema reached its current state.

## SQL setup/reference files

| File | Purpose | Important note |
|---|---|---|
| `relationship-space.sql` | Historical bootstrap for the earlier schema. | Contains old and retired table definitions. Do not run it against the consolidated database. |
| `relationship-tools.sql` | Older notes/saved-message setup. | References `relationship_members` and `relationship_saved_messages`; not for rerunning after cutover. |
| `gallery-albums.sql` | Album setup. | Its older RLS policies reference `relationship_members`; not for rerunning after cutover. |
| `gallery-thumbnails-and-storage.sql` | Older thumbnail table and storage-usage setup. | Thumbnail table is consolidated into `relationship_photos` by the cutover. |
| `gallery-videos.sql` | Video-related columns and indexes. | Check the live columns before applying. |
| `voice-library-categories.sql` | Older voice category setup. | Its older policies reference `relationship_members`; not for rerunning after cutover. |
| `supabase/migrations/` | Ordered migration history. | Apply only migrations that are not already recorded as applied. |

The setup/reference scripts overlap and are not a single SQL script. Do not paste them all into the SQL Editor in random order.

## Security and storage

- Keep Row Level Security enabled on application tables exposed through the Data API.
- Review SELECT, INSERT, UPDATE and DELETE policies separately. An UPDATE policy may need a matching SELECT policy.
- The membership helper and the profiles' relationship ID must identify only the two accounts in the private space.
- Store actual media bytes in Supabase Storage; application rows hold file paths and metadata. Use the Storage API rather than editing `storage.objects` directly.
- Never place a service-role key or Edge Function secret in the browser. The site may expose only the publishable/anon key.
