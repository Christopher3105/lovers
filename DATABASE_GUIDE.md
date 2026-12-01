# Database guide — Lovers

This file describes the live application tables reported by the connected Supabase project on 2026-11-30. It is a learning guide, not a SQL migration.

## Current public tables

| Table | What it stores | Main relationship |
|---|---|---|
| `profiles` | Username, display name, bio, avatar/song paths, presence timestamp and each account's saved quick-reaction emojis. | One profile is linked to one `auth.users` account. |
| `relationship_members` | Which accounts belong to the shared private space. | Each row points to a profile. |
| `messages` | Text, image, sticker and audio messages, sender, receiver, reply and read state. | Sender and receiver point to profiles; replies point to another message. |
| `reactions` | Emoji reactions to messages. | Connects a message and a profile. |
| `custom_stickers` | Sticker file paths and owner. | Owner points to a profile. |
| `relationship_events` | Calendar event title, description, date and color. | Creator points to a profile. |
| `relationship_tasks` | Shared task title, completion state and dates. | Creator points to a profile. |
| `relationship_photos` | Gallery image/video path, caption, date, uploader and album. | Can link to an album or the source chat message. |
| `relationship_photo_albums` | Album name, description and creator. | Creator points to a profile. |
| `relationship_photo_thumbnails` | Preview path for a gallery photo. | One thumbnail record points to a gallery photo. |
| `relationship_voice_records` | Saved voice-library file path, title, duration, date and `voice_owner` (`husband` or `princess`). | Uploader points to a profile; it may link to a source message. Older rows can have `voice_owner = NULL` until assigned in the library. |
| `relationship_notes` | Shared note title and content with editor information. | Created/updated by profiles. |
| `relationship_saved_messages` | Which messages a user saved and whether they are pinned. | Connects a profile and a message. |

## Retired tables

The following tables were deleted from the live database:

- `relationship_timeline_entries`
- `relationship_date_ideas`
- `relationship_daily_checkins`

Their old export entries were removed from `features.js`. They must not be reintroduced by a new setup script.

## Why the gallery has more than one table

The actual file bytes are stored in Supabase Storage. `relationship_photos` stores the information needed to show the item in the gallery. `relationship_photo_albums` groups those rows. `relationship_photo_thumbnails` stores the path of a smaller preview so the gallery can load a lightweight image first.

Do not delete the thumbnail table just because it is not visible as a separate page. It is part of the gallery's loading strategy.

## Existing SQL files

| File | Purpose | Important note |
|---|---|---|
| `relationship-space.sql` | Historical setup for the shared space. | Legacy only. It includes retired table definitions; do not run it on the current database. |
| `relationship-tools.sql` | Shared notes and saved messages. | The current database already contains both tables. |
| `20261130193000_add_saved_reaction_preferences.sql` | Adds the per-profile `reaction_emojis` preference (1–5 emoji choices). | Applied to the current database; it reuses the existing profile self-update policy. |
| `20261130195000_limit_saved_reactions_to_five.sql` | Historical migration that trimmed saved quick reactions to five. | Superseded by the removal migration below; do not edit historical migrations. |
| `20261201090000_remove_saved_reaction_preferences.sql` | Removes the per-profile quick-reaction preference column and expands the message-reaction emoji length check. | Apply after the updated app is deployed; preserves rows in `public.reactions`. |
| `gallery-albums.sql` | Albums and the photo-to-album link. | Already applied to the current project. |
| `gallery-thumbnails-and-storage.sql` | Thumbnail records and storage usage function. | Already applied to the current project. |
| `gallery-videos.sql` | Video fields and related index for gallery media. | Already applied to the current project. |
| `voice-library-categories.sql` | Adds the husband/princess category and member update permission for saved voice records. | Already applied to the current project; existing voice files are preserved. |

The files are kept as setup/reference material. Some SQL blocks overlap. Do not combine and execute all files as a fresh migration on the current database.

## Safe change checklist

1. Make a fresh database backup before changing a live table.
2. Search the JavaScript for every use of a table or column before renaming it.
3. Keep RLS enabled on tables exposed through the Data API.
4. Review SELECT, INSERT, UPDATE and DELETE policies separately.
5. For Storage, use the Storage API to upload or delete files. Do not edit the internal `storage.objects` metadata directly.
6. Test the feature in both browsers/devices and verify the database result.

## What the live database is not

This guide does not include message contents, profile details, emails, passwords, media bytes or other user records. It describes the table structure and relationships only.
