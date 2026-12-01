/*
 * LOVERS — SHARED SUPABASE CLIENT
 *
 * Both app.js and features.js import this module. ES modules are evaluated once
 * per page, so the project uses one Supabase SDK load and one authentication client.
 * If the first CDN is unavailable, the loader tries the alternate CDN automatically.
 */
import { SUPABASE_URL, SUPABASE_KEY } from './config.js';

const isConfigured =
  !SUPABASE_URL.includes('YOUR-PROJECT') &&
  !SUPABASE_KEY.startsWith('YOUR-');

async function importWithTimeout(url, timeoutMs = 5500) {
  let timer;
  try {
    return await Promise.race([
      import(url),
      new Promise((_, reject) => {
        timer = setTimeout(
          () => reject(new Error('Timed out loading Supabase from ' + url)),
          timeoutMs,
        );
      }),
    ]);
  } finally {
    clearTimeout(timer);
  }
}

async function loadCreateClient() {
  const cdns = [
    'https://esm.sh/@supabase/supabase-js@2?bundle',
    'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/+esm',
  ];
  const errors = [];

  for (const url of cdns) {
    try {
      const module = await importWithTimeout(url);
      if (typeof module.createClient !== 'function') {
        throw new Error('The Supabase CDN did not provide createClient.');
      }
      return module.createClient;
    } catch (error) {
      errors.push(error);
      console.warn('Lovers Supabase CDN unavailable; trying the next source:', error);
    }
  }

  const lastError = errors.at(-1);
  throw new Error(
    'Lovers could not download the Supabase library from either source. Check your connection and reload.',
    { cause: lastError },
  );
}

let supabaseClient = null;

if (isConfigured) {
  const createClient = await loadCreateClient();
  supabaseClient = createClient(SUPABASE_URL, SUPABASE_KEY);
}

export { supabaseClient };
