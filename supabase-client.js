/*
 * LOVERS — SHARED SUPABASE CLIENT
 *
 * The SDK is bundled into supabase-sdk.js and served by this same website.
 * No CDN request is needed to start the app.
 */
import { createClient } from './supabase-sdk.js?v=2.120.0';
import { SUPABASE_URL, SUPABASE_KEY } from './config.js';

const isConfigured =
  !SUPABASE_URL.includes('YOUR-PROJECT') &&
  !SUPABASE_KEY.startsWith('YOUR-');

export const supabaseClient = isConfigured
  ? createClient(SUPABASE_URL, SUPABASE_KEY)
  : null;
