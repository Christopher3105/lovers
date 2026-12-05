/*
 * BEGINNER GUIDE — PRIVATE SPACE MODULE
 * This file powers the private-space pages: home, calendar, tasks, gallery, storage, voice library, notes, saved messages, search and data export.
 * Start at initialise(). The module shares the authenticated Supabase client created by app.js. Each page follows a read → prepare data → render → handle actions pattern.
 * Gallery image/video objects live in Supabase Storage; the database keeps their paths and descriptive information. Do not edit Supabase's internal storage tables directly.
 */

import { supabaseClient as sb } from './supabase-client.js';
import { SUPABASE_URL, SUPABASE_KEY, IMAGE_BUCKET, PROFILE_BUCKET } from './config.js';

const BUCKET = 'relationship-gallery';
const MAX_PHOTO_BYTES = 12 * 1024 * 1024;
const MAX_VIDEO_BYTES = 50 * 1024 * 1024;
const GALLERY_PAGE_SIZE = 4;
const UNASSIGNED_ALBUM_ID = '__unassigned__';
const STORAGE_LIMITS = {
  storage: 1024 * 1024 * 1024,
  database: 500 * 1024 * 1024,
};
const SIGNED_URL_BATCH_SIZE = 4;
/**
 * Purpose: Finds one page element using its CSS selector.
 * @param {*} id - Input used by this function.
 */
const $ = (id) => document.getElementById(id);
// Reuse the one Supabase client instance shared with app.js.

const state = {
  user: null,
  page: 'chat',
  month: new Date(new Date().getFullYear(), new Date().getMonth(), 1),
  selectedDate: dateISO(new Date()),
  events: [],
  editingEventId: null, // ID of the calendar event currently being edited.
  tasks: [],
  photos: [],
  albums: [],
  selectedAlbumId: null,
  galleryVisibleCount: GALLERY_PAGE_SIZE,
  galleryFilter: 'all',
  galleryImageObserver: null,
  lightboxRequestId: 0,
  loadingStorage: false,
  loadingHomeStats: false,
  homeStatsRefreshTimer: null,
  storageUsage: [],
  thumbnailJob: null,
  editingAlbumId: null,
  editingPhotoId: null,
  voices: [],
  voiceUrls: new Map(),
  voiceObserver: null,
  names: new Map(),
  notes: [],
  savedMessages: [],
  searchResults: [],
  searchErrors: [],
  editingNoteId: null,
  searchReturnPage: 'home',
  exporting: false,
  channel: null,
  timer: null,
  refreshTimer: null,
  loadingPhotos: false,
  signedUrls: new Map(),
  stickerItems: [],
  stickerFilter: 'all',
  stickerUrls: new Map(),
  pendingStickerFile: null,
  stickerUploading: false,
  stickerPageWired: false,
};

const icons = {
  trash: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M4 7h16M10 11v6M14 11v6M6 7l1 12h10l1-12M9 7V4h6v3"/></svg>',
  edit: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="m14 5 5 5M4 20l4.5-1 10.8-10.8a2.1 2.1 0 0 0-3-3L5.5 16z"/><path d="M13 20h7"/></svg>',
  check: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="m5 12 4 4L19 6"/></svg>',
};

/**
 * Purpose: Handles the date iso operation. Read the steps in the function body to see how the operation is performed.
 * @param {*} date - Input used by this function.
 */
function dateISO(date) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

/**
 * Purpose: Converts a date value into a consistent JavaScript date representation.
 * @param {*} value - Input used by this function.
 */
function parseDate(value) {
  const [year, month, day] = String(value).slice(0, 10).split('-').map(Number);
  return new Date(year, month - 1, day);
}

/**
 * Purpose: Formats a date for display in the interface.
 * @param {*} value - Input used by this function.
 */
function formatDate(value, options = { day: 'numeric', month: 'long', year: 'numeric' }) {
  return new Intl.DateTimeFormat('en-GB', options).format(parseDate(value));
}

/**
 * Purpose: Handles the escape text operation. Read the steps in the function body to see how the operation is performed.
 * @param {*} value - Input used by this function.
 */
function escapeText(value) {
  return String(value ?? '');
}

/**
 * Purpose: Handles the toast operation. Read the steps in the function body to see how the operation is performed.
 * @param {*} message - Input used by this function.
 */
function toast(message) {
  const node = $('toast');
  if (!node) return;
  node.textContent = message;
  node.classList.add('show');
  clearTimeout(toast.timeout);
  toast.timeout = setTimeout(() => node.classList.remove('show'), 2600);
}


/**
 * Purpose: Handles the wait for storage operation. Read the steps in the function body to see how the operation is performed.
 * @param {*} ms - Input used by this function.
 */
function waitForStorage(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}
/**
 * Purpose: Checks whether temporary storage error meets the required condition.
 * @param {*} error - Input used by this function.
 */
function isTemporaryStorageError(error) {
  const status = Number(error?.statusCode || error?.status || 0);
  return status === 429 || status >= 500 ||
    /\\b429\\b|rate.?limit|too many requests|temporar|internal server/i.test(error?.message || '');
}
/**
 * Purpose: Handles the get signed url map operation. Read the steps in the function body to see how the operation is performed.
 * @param {*} bucketName - Input used by this function.
 * @param {*} paths - Input used by this function.
 */
async function getSignedUrlMap(bucketName, paths, expiresIn = 3600) {
  const uniquePaths = [...new Set((paths || []).filter(Boolean))];
  const urlMap = new Map();
  const missing = [];
  const now = Date.now();
  for (const path of uniquePaths) {
    const key = bucketName + ':' + path;
    const cached = state.signedUrls.get(key);
    if (cached && cached.expiresAt > now + 30000) urlMap.set(path, cached.url);
    else {
      state.signedUrls.delete(key);
      missing.push(path);
    }
  }
  const retryDelays = [300, 800, 1600];
  let lastError = null;
  for (let index = 0; index < missing.length; index += SIGNED_URL_BATCH_SIZE) {
    const batch = missing.slice(index, index + SIGNED_URL_BATCH_SIZE);
    let result = null;
    for (let attempt = 0; attempt <= retryDelays.length; attempt += 1) {
      try {
        result = await sb.storage.from(bucketName).createSignedUrls(batch, expiresIn);
      } catch (error) {
        result = { data: null, error };
      }
      if (!result.error) break;
      lastError = result.error;
      if (!isTemporaryStorageError(result.error) || attempt === retryDelays.length) break;
      await waitForStorage(retryDelays[attempt]);
    }
    if (!result?.error) {
      for (const item of result.data || []) {
        if (!item?.path || !item?.signedUrl) continue;
        urlMap.set(item.path, item.signedUrl);
        state.signedUrls.set(bucketName + ':' + item.path, {
          url: item.signedUrl,
          expiresAt: Date.now() + expiresIn * 1000 - 60000,
        });
      }
    } else console.warn('Storage signed URL batch failed:', bucketName, result.error);
    if (index + SIGNED_URL_BATCH_SIZE < missing.length) await waitForStorage(120);
  }
  return { urlMap, error: lastError };
}

/**
 * Purpose: Sets or marks active navigation in the application state or database.
 * @param {*} page - Input used by this function.
 */
function setActiveNavigation(page) {
  document.querySelectorAll('[data-space]').forEach((button) => {
    const active = button.dataset.space === page;
    button.classList.toggle('active', active);
    if (active) button.setAttribute('aria-current', 'page');
    else button.removeAttribute('aria-current');
  });
  $('mobile-more-toggle')?.classList.toggle('active', ['voices', 'bucket', 'calendar', 'storage', 'saved', 'notes', 'export', 'stickers'].includes(page));
}

const pageCopy = {
  home: ['Our Corner', 'Your calendar, shared storage, and memories together in one place.'],
  calendar: ['Our calendar', 'Birthdays, anniversaries, and the little dates worth remembering.'],
  bucket: ['Shared Bucket List', 'A shared list of things you would like to do, and the memories you have already ticked off.'],
  gallery: ['Our gallery', 'Your shared photos and videos — private, searchable, and saved with their dates.'],
  voices: ['Voice library', 'Two collections for the voices you want to keep: husband and princess.'],
  stickers: ['Our stickers', 'Your shared sticker collections, ready to use in chat.'],
  search: ['Search everything', 'Find messages, photo captions, notes, calendar dates and people.'],
  saved: ['Saved messages', 'Your personal shelf for messages you want to find again.'],
  notes: ['Shared notes', 'A little notebook both of you can read and update.'],
  export: ['Export your data', 'Choose the parts of Lovers you want to keep, and the dates to include.'],
  storage: ['Storage overview', 'See how much space your shared memories use and keep the gallery running smoothly.'],
};

/**
 * Purpose: Opens or displays the global search view and prepares the data it needs.
 */
function openGlobalSearch() {
  if (state.page !== 'search') state.searchReturnPage = state.page;
  showPage('search');
  $('global-search-input')?.focus();
}

/**
 * Purpose: Opens or displays the page view and prepares the data it needs.
 * @param {*} page - Input used by this function.
 */
function showPage(page) {
  const menu = $('mobile-more-menu');
  if (menu) menu.hidden = true;
  $('mobile-more-toggle')?.setAttribute('aria-expanded', 'false');
  if (page === 'chat') {
    state.page = 'chat';
    $('app').classList.remove('space-open');
    $('couple-space').hidden = true;
    if (matchMedia('(max-width: 760px)').matches) $('app').classList.add('chat-open');
    else $('app').classList.remove('chat-open');
    setActiveNavigation('chat');
    return;
  }

  if (!pageCopy[page]) return;
  state.page = page;
  $('app').classList.remove('chat-open');
  $('app').classList.add('space-open');
  $('couple-space').hidden = false;
  document.querySelectorAll('.space-body > .space-view').forEach((view) => {
    view.hidden = view.id !== `space-${page}`;
  });
  $('space-page-title').textContent = pageCopy[page][0];
  $('space-page-subtitle').textContent = pageCopy[page][1];
  setActiveNavigation(page);

  if (page === 'calendar') renderCalendar();
  if (page === 'bucket') loadTasks();
  if (page === 'gallery') loadPhotos();
  if (page === 'voices') loadVoices();
  if (page === 'stickers') loadStickerPage();
  if (page === 'home') {
    renderHome();
    loadHomeStats();
    loadStorageDashboard();
    loadTasks();
  }
  if (page === 'saved') loadSavedMessages();
  if (page === 'notes') loadNotes();
  if (page === 'storage') loadStorageDashboard();
}

/**
 * Purpose: Connects the navigation controls or events to their handlers.
 */
function wireNavigation() {
  document.querySelectorAll('[data-space]').forEach((button) => {
    button.addEventListener('click', () => showPage(button.dataset.space));
  });
  $('space-profile-open')?.addEventListener('click', () => $('settings-btn')?.click());
  $('global-search-open')?.addEventListener('click', openGlobalSearch);
  $('chat-search-open')?.addEventListener('click', openGlobalSearch);
  $('global-search-close')?.addEventListener('click', () => showPage(state.searchReturnPage || 'home'));
  $('mobile-more-toggle')?.addEventListener('click', () => {
    const menu = $('mobile-more-menu');
    menu.hidden = !menu.hidden;
    $('mobile-more-toggle').setAttribute('aria-expanded', String(!menu.hidden));
  });
  document.addEventListener('pointerdown', (event) => {
    const menu = $('mobile-more-menu');
    const toggle = $('mobile-more-toggle');
    if (menu && !menu.hidden && !menu.contains(event.target) && !toggle?.contains(event.target)) {
      menu.hidden = true;
      toggle?.setAttribute('aria-expanded', 'false');
    }
  });
  wireStickerPage();
}

/**
 * Purpose: Loads the shared sticker collection from Supabase for the dedicated Stickers page.
 */
async function loadStickerPage() {
  if (!state.user) return;
  const status = $('stickers-page-status');
  if (status) status.textContent = 'Loading your shared stickers…';
  const { data, error } = await sb.from('custom_stickers')
    .select('id,owner_id,path,category,created_at')
    .order('id', { ascending: false })
    .limit(300);
  if (error) {
    if (status) status.textContent = 'Your stickers could not be loaded. Please try again.';
    toast('Stickers: ' + error.message);
    return;
  }
  state.stickerItems = data || [];
  renderStickerPage();
}

function wireStickerPage() {
  if (state.stickerPageWired) return;
  $('stickers-add')?.addEventListener('click', () => $('stickers-file-input')?.click());
  $('stickers-file-input')?.addEventListener('change', (event) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    if (!/^image\/(png|jpeg|gif|webp)$/i.test(file.type)) {
      toast('Choose a PNG, JPG, GIF or WEBP image.');
      return;
    }
    if (file.size > 10 * 1024 * 1024) {
      toast('That picture is too big for a sticker (10 MB maximum).');
      return;
    }
    state.pendingStickerFile = file;
    $('sticker-upload-file-name').textContent = file.name;
    $('sticker-upload-category').value = state.stickerFilter === 'all' ? '' : state.stickerFilter;
    const dialog = $('sticker-upload-dialog');
    if (dialog && !dialog.open) dialog.showModal();
  });
  $('sticker-upload-cancel')?.addEventListener('click', () => $('sticker-upload-dialog')?.close());
  $('sticker-upload-dialog')?.addEventListener('close', () => {
    state.pendingStickerFile = null;
    $('sticker-upload-form')?.reset();
  });
  $('sticker-upload-form')?.addEventListener('submit', uploadStickerFromPage);
  $('stickers-category-tabs')?.addEventListener('click', (event) => {
    const button = event.target.closest('[data-sticker-filter]');
    if (!button) return;
    state.stickerFilter = button.dataset.stickerFilter;
    renderStickerPage();
  });
  $('stickers-page-grid')?.addEventListener('click', (event) => {
    const addButton = event.target.closest('[data-empty-sticker-add]');
    if (addButton) {
      $('stickers-file-input')?.click();
      return;
    }
    const button = event.target.closest('[data-remove-sticker]');
    if (!button) return;
    const item = state.stickerItems.find((sticker) => String(sticker.id) === button.dataset.removeSticker);
    if (item) removeStickerFromPage(item);
  });
  state.stickerPageWired = true;
}

async function stickerPageSignedUrl(path) {
  const cached = state.stickerUrls.get(path);
  if (cached && cached.expiresAt > Date.now() + 60000) return cached.url;
  const { data, error } = await sb.storage.from(PROFILE_BUCKET).createSignedUrl(path, 3600);
  if (error) throw error;
  state.stickerUrls.set(path, { url: data.signedUrl, expiresAt: Date.now() + 3300000 });
  return data.signedUrl;
}

function renderStickerPage() {
  const categories = [
    { id: 'all', label: 'All' },
    { id: 'husband', label: 'The husband' },
    { id: 'wife', label: 'The wife' },
    { id: 'us', label: 'Us' },
    { id: 'other', label: 'Other' },
  ];
  const tabs = $('stickers-category-tabs');
  const grid = $('stickers-page-grid');
  const status = $('stickers-page-status');
  if (!tabs || !grid) return;
  tabs.innerHTML = categories.map((category) => {
    const count = category.id === 'all'
      ? state.stickerItems.length
      : state.stickerItems.filter((item) => (item.category || 'husband') === category.id).length;
    return '<button type="button" class="sticker-page-tab' + (state.stickerFilter === category.id ? ' active' : '') + '" data-sticker-filter="' + category.id + '" aria-pressed="' + (state.stickerFilter === category.id) + '">' + category.label + '<span>' + count + '</span></button>';
  }).join('');
  const visible = state.stickerItems.filter((item) => state.stickerFilter === 'all' || (item.category || 'husband') === state.stickerFilter);
  if (status) status.textContent = visible.length + (visible.length === 1 ? ' sticker in this collection' : ' stickers in this collection');
  if (!visible.length) {
    grid.innerHTML = '<div class="sticker-page-empty"><span>✳</span><strong>No stickers in this collection yet</strong><p>Add a sticker and choose where it belongs. You will both be able to use it in chat.</p><button class="space-button secondary" type="button" data-empty-sticker-add>＋ Add a sticker</button></div>';
    return;
  }
  grid.innerHTML = visible.map((item) => {
    const category = categories.find((entry) => entry.id === (item.category || 'husband'));
    const ownerLabel = item.owner_id === state.user?.id ? 'Added by you' : 'Added by your partner';
    const remove = item.owner_id === state.user?.id
      ? '<button type="button" class="sticker-page-remove" data-remove-sticker="' + item.id + '">Remove</button>'
      : '';
    return '<article class="sticker-page-card"><div class="sticker-page-art"><img id="sticker-page-image-' + item.id + '" alt="Saved sticker" loading="lazy"></div><div class="sticker-page-card-copy"><strong>' + (category?.label || 'Other') + '</strong><small>' + ownerLabel + '</small></div>' + remove + '</article>';
  }).join('');
  for (const item of visible) {
    const image = $('sticker-page-image-' + item.id);
    if (!image) continue;
    stickerPageSignedUrl(item.path).then((url) => {
      if (image.isConnected) image.src = url;
    }).catch(() => {
      if (image.isConnected) {
        image.hidden = true;
        image.parentElement?.classList.add('sticker-page-art-missing');
      }
    });
  }
}

async function prepareStickerPageFile(file) {
  if (file.type === 'image/gif' && file.size <= 3 * 1024 * 1024) {
    return { blob: file, ext: 'gif', type: 'image/gif' };
  }
  if (typeof createImageBitmap !== 'function') {
    const ext = file.type === 'image/jpeg' ? 'jpg' : file.type.split('/')[1];
    return { blob: file, ext, type: file.type };
  }
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, 512 / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(bitmap.width * scale));
  canvas.height = Math.max(1, Math.round(bitmap.height * scale));
  canvas.getContext('2d').drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close?.();
  const toBlob = (type, quality) => new Promise((resolve) => canvas.toBlob(resolve, type, quality));
  let blob = await toBlob('image/webp', 0.9);
  if (!blob || blob.type !== 'image/webp') blob = await toBlob('image/png');
  if (!blob) throw new Error('The image could not be prepared.');
  return { blob, ext: blob.type === 'image/webp' ? 'webp' : 'png', type: blob.type };
}

async function uploadStickerFromPage(event) {
  event.preventDefault();
  if (state.stickerUploading || !state.user || !state.pendingStickerFile) return;
  const category = $('sticker-upload-category')?.value;
  if (!['husband', 'wife', 'us', 'other'].includes(category)) {
    toast('Choose a sticker collection first.');
    return;
  }
  state.stickerUploading = true;
  const submit = $('sticker-upload-submit');
  if (submit) { submit.disabled = true; submit.textContent = 'Saving…'; }
  let uploadedPath = null;
  try {
    const prepared = await prepareStickerPageFile(state.pendingStickerFile);
    uploadedPath = state.user.id + '/sticker-' + crypto.randomUUID() + '.' + prepared.ext;
    const { error: uploadError } = await sb.storage.from(PROFILE_BUCKET).upload(
      uploadedPath, prepared.blob, { contentType: prepared.type, cacheControl: '31536000', upsert: false }
    );
    if (uploadError) throw uploadError;
    const { data, error } = await sb.from('custom_stickers')
      .insert({ owner_id: state.user.id, path: uploadedPath, category })
      .select('id,owner_id,path,category,created_at').single();
    if (error) throw error;
    state.stickerItems.unshift(data);
    state.pendingStickerFile = null;
    $('sticker-upload-dialog')?.close();
    state.stickerFilter = category;
    renderStickerPage();
    toast('Sticker added. You both can use it in chat.');
  } catch (error) {
    if (uploadedPath) await sb.storage.from(PROFILE_BUCKET).remove([uploadedPath]).catch(() => {});
    toast('Could not add sticker: ' + (error?.message || 'Please try again.'));
  } finally {
    state.stickerUploading = false;
    if (submit) { submit.disabled = false; submit.textContent = 'Save sticker'; }
  }
}

async function removeStickerFromPage(sticker) {
  if (sticker.owner_id !== state.user?.id) return;
  if (!confirm('Remove this sticker from your shared collections?')) return;
  const { count: messageCount, error: referenceError } = await sb.from('messages')
    .select('id', { count: 'exact', head: true })
    .eq('kind', 'sticker')
    .eq('body', 'up:' + sticker.path);
  if (referenceError) {
    toast('Could not check sticker history: ' + referenceError.message);
    return;
  }
  const { error } = await sb.from('custom_stickers').delete().eq('id', sticker.id).eq('owner_id', state.user.id);
  if (error) {
    toast('Could not remove sticker: ' + error.message);
    return;
  }
  state.stickerItems = state.stickerItems.filter((item) => item.id !== sticker.id);
  state.stickerUrls.delete(sticker.path);
  let storageError = null;
  if (!messageCount) {
    const result = await sb.storage.from(PROFILE_BUCKET).remove([sticker.path]);
    storageError = result.error;
  }
  renderStickerPage();
  toast(messageCount
    ? 'Sticker removed from the collection. Old chat messages keep their image.'
    : storageError ? 'Sticker removed, but its stored image could not be cleaned up.' : 'Sticker removed.');
}

/**
 * Purpose: Loads the shared data needed before the private-space pages can render.
 */
async function loadBaseData() {
  const [eventsResult, profilesResult] = await Promise.all([
    sb.from('relationship_events').select('*').eq('kind', 'event').order('event_date', { ascending: true }),
    sb.from('profiles').select('id, display_name, username'),
  ]);
  if (eventsResult.error) toast(`Calendar: ${eventsResult.error.message}`);
  else state.events = eventsResult.data || [];
  if (profilesResult.error) toast(`Profiles: ${profilesResult.error.message}`);
  else state.names = new Map((profilesResult.data || []).map((profile) => [profile.id, profile.display_name || profile.username || 'One of you']));
  renderHome();
  renderCalendar();
}

/**
 * Purpose: Subscribes to database changes so other devices can see updates.
 */
function setupRealtime() {
  if (state.channel) sb.removeChannel(state.channel);
  const channel = sb.channel(`relationship-space-${state.user.id}`);
  for (const table of [
    'relationship_events', // calendar events and bucket-list items (kind column)
    'relationship_photos',
    'relationship_photo_albums',
    'relationship_voice_records',
    'relationship_notes',
  ]) {
    channel.on('postgres_changes', { event: '*', schema: 'public', table }, () => {
      clearTimeout(state.refreshTimer);
      state.refreshTimer = setTimeout(async () => {
        await loadBaseData();
        if (state.page === 'home') {
          await loadHomeStats();
          await loadTasks();
        }
        if (state.page === 'bucket') await loadTasks();
        if (state.page === 'gallery') await loadPhotos();
        if (state.page === 'voices') await loadVoices();
        if (state.page === 'notes') await loadNotes();
        if (state.page === 'saved') await loadSavedMessages();
        if (state.page === 'stickers') await loadStickerPage();
      }, 250);
    });
  }
  // Saved messages live in messages.saved_by; refresh the Saved page when one changes.
  channel.on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'messages' }, () => {
    if (state.page !== 'saved') return;
    clearTimeout(state.savedRefreshTimer);
    state.savedRefreshTimer = setTimeout(() => loadSavedMessages(), 250);
  });
  // Read receipts do not change either shared total. Refresh the dashboard only
  // for a new message or an unsent message, and batch rapid activity together.
  const scheduleHomeStatsRefresh = () => {
    if (state.page !== 'home' || document.visibilityState !== 'visible') return;
    clearTimeout(state.homeStatsRefreshTimer);
    state.homeStatsRefreshTimer = setTimeout(() => {
      if (state.page === 'home' && document.visibilityState === 'visible') {
        loadHomeStats();
      }
    }, 1200);
  };

  channel
    .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'messages' },
      scheduleHomeStatsRefresh)
    .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'messages' },
      (payload) => {
        if (payload.new?.deleted_at) scheduleHomeStatsRefresh();
      });
  channel.subscribe();
  state.channel = channel;
}

/**
 * Purpose: Initializes the private-space module and its starting page.
 * @param {*} user - Input used by this function.
 */
async function initialise(user) {
  if (!user || state.user?.id === user.id) return;
  state.user = user;
  await loadBaseData();
  setupRealtime();
  startAnniversaryClock();
  $('gallery-date').value = dateISO(new Date());
  $('voice-date').value = dateISO(new Date());
  $('event-date').value = state.selectedDate;

  // Open the ZIP's Our Corner dashboard after Supabase data is ready.
  showPage('home');
}

/**
 * Purpose: Handles the reset space operation. Read the steps in the function body to see how the operation is performed.
 */
function resetSpace() {
  if (state.channel) sb.removeChannel(state.channel);
  state.channel = null;
  state.user = null;
  state.events = [];
  state.tasks = [];
  state.photos = [];
  state.albums = [];
  state.selectedAlbumId = null;
  state.galleryImageObserver?.disconnect();
  state.galleryImageObserver = null;
  state.galleryVisibleCount = GALLERY_PAGE_SIZE;
  if (state.thumbnailJob) state.thumbnailJob.cancelled = true;
  state.thumbnailJob = null;
  state.storageUsage = [];
  state.signedUrls.clear();
  state.editingAlbumId = null;
  state.editingPhotoId = null;
  state.voices = [];
  state.voiceObserver?.disconnect();
  state.voiceObserver = null;
  state.voiceUrls.clear();
  state.notes = [];
  state.savedMessages = [];
  state.stickerItems = [];
  state.stickerUrls.clear();
  state.pendingStickerFile = null;
  state.editingNoteId = null;
  state.names.clear();
  clearInterval(state.timer);
  clearTimeout(state.refreshTimer);
  clearTimeout(state.homeStatsRefreshTimer);
  $('couple-space').hidden = true;
  $('app').classList.remove('space-open');
  showPage('chat');
}

/**
 * Purpose: Starts or enables auth.
 */
let authStarted = false;
function startAuth() {
  if (authStarted || !sb) return;
  authStarted = true;

  // INITIAL_SESSION supplies the restored session; app.js already owns the
  // client and checks its session, so do not create a second client or call getSession again.
  sb.auth.onAuthStateChange((event, session) => {
    if (event === 'SIGNED_OUT') {
      resetSpace();
      return;
    }
    if (session?.user) setTimeout(() => initialise(session.user), 0);
  });
}

/* ----------------------------- Anniversary clock ----------------------------- */
function startAnniversaryClock() {
  clearInterval(state.timer);
  const start = new Date(2026, 10, 22, 0, 0, 0);
  /**
   * Purpose: Handles the update operation. Read the steps in the function body to see how the operation is performed.
   */
  const update = () => {
    const now = new Date();
    if (now < start) {
      $('timer-years').textContent = '0';
      $('timer-days').textContent = '0';
      $('timer-hours').textContent = '0';
      $('timer-minutes').textContent = '0';
      $('timer-seconds').textContent = '0';
      return;
    }

    let years = now.getFullYear() - start.getFullYear();
    let anchor = new Date(start.getFullYear() + years, start.getMonth(), start.getDate());
    if (now < anchor) {
      years -= 1;
      anchor = new Date(start.getFullYear() + years, start.getMonth(), start.getDate());
    }
    let remaining = Math.floor((now - anchor) / 1000);
    const days = Math.floor(remaining / 86400);
    remaining -= days * 86400;
    const hours = Math.floor(remaining / 3600);
    remaining -= hours * 3600;
    const minutes = Math.floor(remaining / 60);
    const seconds = remaining - minutes * 60;

    $('timer-years').textContent = String(years);
    $('timer-days').textContent = String(days);
    $('timer-hours').textContent = String(hours).padStart(2, '0');
    $('timer-minutes').textContent = String(minutes).padStart(2, '0');
    $('timer-seconds').textContent = String(seconds).padStart(2, '0');
  };
  update();
  state.timer = setInterval(update, 1000);
}

/* ----------------------------- Home dashboard ----------------------------- */
function nextOccurrence(event, today) {
  const [year, month, day] = event.event_date.slice(0, 10).split('-').map(Number);
  let date = new Date(year, month - 1, day);
  if (event.repeat_yearly) {
    date = new Date(today.getFullYear(), month - 1, day);
    if (date < today) date = new Date(today.getFullYear() + 1, month - 1, day);
  }
  if (date < today) return null;
  return date;
}

/**
 * Purpose: Builds or updates the home interface using the latest data.
 */
function renderHome() {
  renderCalendar();
  renderHomeUpcomingEvents();
  renderHomeBucketPreview();
  const dateLabel = $('home-current-date');
  if (dateLabel) {
    dateLabel.textContent = new Intl.DateTimeFormat('en-US', {
      weekday: 'long', month: 'long', day: 'numeric', year: 'numeric',
    }).format(new Date());
  }
  const profileName = $('me-name')?.textContent?.trim();
  const profileInitial = $('space-profile-initial');
  if (profileInitial) profileInitial.textContent = profileName ? profileName.charAt(0).toUpperCase() : 'Y';
}

function renderHomeUpcomingEvents() {
  const list = $('home-upcoming-events');
  if (!list) return;
  list.replaceChildren();
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const upcoming = state.events
    .map((event) => ({ event, date: nextOccurrence(event, today) }))
    .filter((item) => item.date)
    .sort((a, b) => a.date - b.date)
    .slice(0, 4);

  if (!upcoming.length) {
    list.append(makeEmpty('No dates saved yet. Add a birthday or a day worth remembering.'));
    return;
  }

  for (const item of upcoming) {
    const row = document.createElement('button');
    row.type = 'button';
    row.className = 'home-date-item';
    const badge = document.createElement('span');
    badge.className = 'home-date-badge' + (item.event.color === '#ff2e9a' || item.event.color === 'pink' ? ' pink' : '');
    const day = document.createElement('strong');
    day.textContent = String(item.date.getDate());
    const month = document.createElement('span');
    month.textContent = new Intl.DateTimeFormat('en-US', { month: 'short' }).format(item.date);
    badge.append(day, month);

    const copy = document.createElement('span');
    copy.className = 'home-date-copy';
    const title = document.createElement('strong');
    title.textContent = item.event.title || 'A special date';
    const description = document.createElement('small');
    description.textContent = item.event.description || (item.event.repeat_yearly ? 'Every year' : formatDate(dateISO(item.date)));
    copy.append(title, description);
    row.append(badge, copy);
    row.addEventListener('click', () => {
      state.selectedDate = dateISO(item.date);
      state.month = new Date(item.date.getFullYear(), item.date.getMonth(), 1);
      showPage('calendar');
      renderCalendar();
    });
    list.append(row);
  }
}

function renderHomeBucketPreview() {
  const list = $('home-bucket-preview');
  if (!list) return;
  list.replaceChildren();
  const active = state.tasks.filter((task) => !task.done).slice(0, 3);
  if (!active.length) {
    list.append(makeEmpty(state.tasks.length ? 'You have finished everything on your list.' : 'Your shared ideas will appear here.'));
    return;
  }
  for (const task of active) {
    const row = document.createElement('div');
    row.className = 'home-task-preview-item';
    const toggle = document.createElement('button');
    toggle.type = 'button';
    toggle.className = 'home-task-toggle';
    toggle.setAttribute('aria-label', 'Mark ' + task.title + ' as done');
    toggle.setAttribute('aria-pressed', 'false');
    toggle.innerHTML = icons.check;
    toggle.addEventListener('click', () => toggleTask(task));
    const copy = document.createElement('span');
    copy.className = 'home-task-preview-copy';
    const title = document.createElement('strong');
    title.textContent = task.title;
    const note = document.createElement('small');
    note.textContent = 'A little plan for another day';
    copy.append(title, note);
    row.append(toggle, copy);
    list.append(row);
  }
}


/**
 * Purpose: Loads home stats from Supabase or the current application state.
 */
async function loadHomeStats() {
  if (!state.user || state.loadingHomeStats) return;
  state.loadingHomeStats = true;
  const status = $('home-stats-updated');
  if (status) status.textContent = 'Updating shared totals…';
  try {
    const [messagesResult, chatMediaResult, galleryResult, voiceResult] = await Promise.all([
      sb.from('messages').select('id', { count: 'exact', head: true }).is('deleted_at', null),
      sb.from('messages').select('id').not('image_path', 'is', null).is('deleted_at', null),
      sb.from('relationship_photos').select('id,source_message_id'),
      sb.from('relationship_voice_records').select('id,source_message_id'),
    ]);
    const failure = messagesResult.error || chatMediaResult.error || galleryResult.error || voiceResult.error;
    if (failure) throw failure;
    const mediaKeys = new Set();
    for (const item of chatMediaResult.data || []) mediaKeys.add('message:' + item.id);
    for (const item of galleryResult.data || []) {
      mediaKeys.add(item.source_message_id ? 'message:' + item.source_message_id : 'gallery:' + item.id);
    }
    for (const item of voiceResult.data || []) {
      mediaKeys.add(item.source_message_id ? 'message:' + item.source_message_id : 'voice:' + item.id);
    }
    $('home-message-count').textContent = Number(messagesResult.count || 0).toLocaleString();
    $('home-media-count').textContent = mediaKeys.size.toLocaleString();
    $('home-voice-count').textContent = (voiceResult.data || []).length.toLocaleString();
    $('home-dates-count').textContent = state.events.length.toLocaleString();
    if (status) status.textContent = 'Live shared totals · UPDATED ' +
      new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  } catch (error) {
    $('home-message-count').textContent = '—';
    $('home-media-count').textContent = '—';
    if (status) status.textContent = 'Shared totals could not be loaded.';
    console.warn('Our Corner stats:', error);
  } finally {
    state.loadingHomeStats = false;
  }
}

/**
 * Purpose: Creates the empty structure or resource used by the interface.
 * @param {*} message - Input used by this function.
 */
function makeEmpty(message) {
  const node = document.createElement('div');
  node.className = 'space-empty';
  node.textContent = message;
  return node;
}

/* ----------------------------- Calendar ----------------------------- */
function eventOccursOn(event, date) {
  const [year, month, day] = event.event_date.slice(0, 10).split('-').map(Number);
  if (event.repeat_yearly) return date.getMonth() + 1 === month && date.getDate() === day;
  return dateISO(date) === event.event_date.slice(0, 10);
}

/**
 * Purpose: Handles the events on operation. Read the steps in the function body to see how the operation is performed.
 * @param {*} date - Input used by this function.
 */
function eventsOn(date) {
  return state.events.filter((event) => eventOccursOn(event, date));
}

/**
 * Purpose: Builds or updates the calendar interface using the latest data.
 */
function renderCalendar() {
  if (!$('calendar-days')) return;
  const year = state.month.getFullYear();
  const month = state.month.getMonth();
  $('calendar-month-label').textContent = new Intl.DateTimeFormat('en-US', { month: 'long', year: 'numeric' }).format(state.month);

  const first = new Date(year, month, 1);
  const startOffset = first.getDay();
  const daysInMonth = new Date(year, month + 1, 0).getDate();
  const cells = Math.ceil((startOffset + daysInMonth) / 7) * 7;
  const today = dateISO(new Date());
  const grid = $('calendar-days');
  grid.replaceChildren();

  for (let i = 0; i < cells; i++) {
    const date = new Date(year, month, i - startOffset + 1);
    const iso = dateISO(date);
    const dayEvents = eventsOn(date);
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'calendar-day';
    if (date.getMonth() !== month) button.classList.add('outside');
    if (iso === today) button.classList.add('today');
    if (iso === state.selectedDate) button.classList.add('selected');
    button.setAttribute('aria-label', `${formatDate(iso)}${dayEvents.length ? `, ${dayEvents.length} event(s)` : ''}`);

    const number = document.createElement('span');
    number.className = 'calendar-day-number';
    number.textContent = String(date.getDate());
    button.append(number);

    if (dayEvents.length) {
      const eventWrap = document.createElement('span');
      eventWrap.className = 'calendar-day-events';

      dayEvents.slice(0, 2).forEach((event) => {
        const chip = document.createElement('span');
        chip.className = 'calendar-day-event';
        chip.style.setProperty('--event-color', event.color);
        chip.textContent = event.title;
        chip.title = event.repeat_yearly ? `${event.title} · Every year` : event.title;
        eventWrap.append(chip);
      });

      if (dayEvents.length > 2) {
        const more = document.createElement('span');
        more.className = 'calendar-day-more';
        more.textContent = `+${dayEvents.length - 2} more`;
        eventWrap.append(more);
      }
      button.append(eventWrap);
    }
    button.addEventListener('click', () => {
      state.selectedDate = iso;
      if (date.getMonth() !== month || date.getFullYear() !== year) {
        state.month = new Date(date.getFullYear(), date.getMonth(), 1);
      }
      renderCalendar();
    });
    grid.append(button);
  }
  renderSelectedDate();
}

/**
 * Purpose: Builds or updates the selected date interface using the latest data.
 */
function renderSelectedDate() {
  const date = parseDate(state.selectedDate);
  $('calendar-selected-date').textContent = formatDate(state.selectedDate, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
  const list = $('calendar-event-list');
  list.replaceChildren();
  const events = eventsOn(date);
  if (!events.length) {
    list.append(makeEmpty('Nothing saved for this day yet.'));
    return;
  }

  for (const event of events) {
    const row = document.createElement('div');
    row.className = 'calendar-event';

    const bar = document.createElement('i');
    bar.className = 'calendar-event-color';
    bar.style.background = event.color;

    const copy = document.createElement('div');
    copy.className = 'calendar-event-copy';
    const title = document.createElement('strong');
    title.textContent = event.title;
    const description = document.createElement('small');
    description.textContent = event.repeat_yearly
      ? (event.description ? event.description + ' · Every year' : 'Repeats every year')
      : (event.description || 'Saved memory');
    copy.append(title, description);

    // Keep editing and deleting actions attached to the selected event.
    const actions = document.createElement('div');
    actions.className = 'calendar-event-actions';

    const edit = document.createElement('button');
    edit.type = 'button';
    edit.className = 'calendar-edit';
    edit.setAttribute('aria-label', 'Edit ' + event.title);
    edit.title = 'Edit event';
    edit.innerHTML = icons.edit;
    edit.addEventListener('click', () => openEventDialog(event));

    const remove = document.createElement('button');
    remove.type = 'button';
    remove.className = 'calendar-delete';
    remove.setAttribute('aria-label', 'Delete ' + event.title);
    remove.title = 'Delete event';
    remove.innerHTML = icons.trash;
    remove.addEventListener('click', () => deleteEvent(event));

    actions.append(edit, remove);
    row.append(bar, copy, actions);
    list.append(row);
  }
}

/**
 * Purpose: Deletes or removes the selected event.
 * @param {*} event - Input used by this function.
 */
async function deleteEvent(event) {
  if (!confirm(`Remove “${event.title}” from the calendar?`)) return;
  const { error } = await sb.from('relationship_events').delete().eq('id', event.id);
  if (error) return toast(`Couldn't remove event: ${error.message}`);
  state.events = state.events.filter((item) => item.id !== event.id);
  renderCalendar();
  renderHome();
  toast('Calendar event removed.');
}

/**
 * Purpose: Opens or displays the event dialog view and prepares the data it needs.
 */
function openEventDialog(eventToEdit = null) {
  $('event-form').reset();

  // A null event starts a new entry; an existing event loads its saved values.
  state.editingEventId = eventToEdit ? eventToEdit.id : null;
  $('event-date').value = eventToEdit ? eventToEdit.event_date : state.selectedDate;
  $('event-title').value = eventToEdit ? eventToEdit.title : '';
  $('event-description').value = eventToEdit ? (eventToEdit.description || '') : '';
  $('event-color').value = eventToEdit ? eventToEdit.color : '#ff2e9a';
  $('event-repeat').checked = eventToEdit ? Boolean(eventToEdit.repeat_yearly) : false;

  $('event-dialog').querySelector('h2').textContent = eventToEdit ? 'Edit this date' : 'Add a date to remember';
  $('event-form').querySelector('button[type="submit"]').textContent = eventToEdit ? 'Save changes' : 'Save date';
  $('event-dialog').showModal();
}

/**
 * Purpose: Validates and saves a new event or updates the selected existing event.
 * @param {*} event - Form submit event.
 */
async function saveEvent(event) {
  event.preventDefault();
  const title = $('event-title').value.trim();
  const eventDate = $('event-date').value;
  if (!title || !eventDate || !state.user) return;

  const editingId = state.editingEventId;
  const fields = {
    title,
    description: $('event-description').value.trim(),
    event_date: eventDate,
    color: $('event-color').value === '#2f6bff' ? '#2f6bff' : '#ff2e9a',
    repeat_yearly: $('event-repeat').checked,
  };

  // Reuse the existing Supabase table and update the event by its ID.
  const request = editingId
    ? sb.from('relationship_events').update(fields).eq('id', editingId)
    : sb.from('relationship_events').insert({ ...fields, kind: 'event', created_by: state.user.id });
  const { data, error } = await request.select().single();
  if (error) return toast("Couldn't save event: " + error.message);

  if (editingId) {
    state.events = state.events.map((item) => item.id === editingId ? data : item);
  } else {
    state.events.push(data);
  }

  state.events.sort((a, b) => a.event_date.localeCompare(b.event_date));
  state.editingEventId = null;
  state.selectedDate = eventDate;
  const date = parseDate(eventDate);
  state.month = new Date(date.getFullYear(), date.getMonth(), 1);
  $('event-dialog').close();
  renderCalendar();
  renderHome();
  toast(editingId ? 'Calendar event updated.' : 'Saved to your calendar.');
}

/**
 * Purpose: Connects the calendar controls or events to their handlers.
 */
function wireCalendar() {
  $('calendar-prev').addEventListener('click', () => {
    state.month = new Date(state.month.getFullYear(), state.month.getMonth() - 1, 1);
    state.selectedDate = dateISO(state.month);
    renderCalendar();
  });
  $('calendar-next').addEventListener('click', () => {
    state.month = new Date(state.month.getFullYear(), state.month.getMonth() + 1, 1);
    state.selectedDate = dateISO(state.month);
    renderCalendar();
  });
  $('calendar-today').addEventListener('click', () => {
    state.month = new Date(new Date().getFullYear(), new Date().getMonth(), 1);
    state.selectedDate = dateISO(new Date());
    renderCalendar();
  });
  $('calendar-add-event').addEventListener('click', () => openEventDialog());
  $('home-add-event')?.addEventListener('click', () => openEventDialog());
  $('event-close').addEventListener('click', () => $('event-dialog').close());
  $('event-form').addEventListener('submit', saveEvent);
}


/* ----------------------------- Private voice library ----------------------------- */
const VOICE_BUCKET = 'relationship-voice';
const MAX_LIBRARY_VOICE_BYTES = 20 * 1024 * 1024;
const VOICE_MIMES = {
  'audio/webm': 'webm',
  'audio/ogg': 'ogg',
  'audio/mp4': 'm4a',
  'audio/mpeg': 'mp3',
  'audio/aac': 'aac',
  'audio/x-m4a': 'm4a',
  'audio/wav': 'wav',
  'audio/x-wav': 'wav',
  'audio/flac': 'flac',
};

/**
 * Purpose: Handles the voice file type operation. Read the steps in the function body to see how the operation is performed.
 * @param {*} file - Input used by this function.
 */
function voiceFileType(file) {
  const type = (file.type || '').split(';')[0].trim().toLowerCase();
  if (VOICE_MIMES[type]) return { type, ext: VOICE_MIMES[type] };
  const ext = (file.name.split('.').pop() || '').toLowerCase();
  const byExt = {
    webm: ['audio/webm','webm'], ogg: ['audio/ogg','ogg'], opus: ['audio/ogg','ogg'],
    m4a: ['audio/mp4','m4a'], mp4: ['audio/mp4','mp4'], mp3: ['audio/mpeg','mp3'],
    aac: ['audio/aac','aac'], wav: ['audio/wav','wav'], flac: ['audio/flac','flac'],
  };
  const result = byExt[ext];
  return result ? { type: result[0], ext: result[1] } : null;
}

/**
 * Purpose: Handles the get audio duration operation. Read the steps in the function body to see how the operation is performed.
 * @param {*} file - Input used by this function.
 */
function getAudioDuration(file) {
  return new Promise((resolve) => {
    const url = URL.createObjectURL(file);
    const audio = new Audio();
    let settled = false;
    /**
     * Purpose: Handles the finish operation. Read the steps in the function body to see how the operation is performed.
     * @param {*} duration - Input used by this function.
     */
    const finish = (duration) => {
      if (settled) return;
      settled = true;
      URL.revokeObjectURL(url);
      resolve(Number.isFinite(duration) ? Math.max(0, Math.round(duration)) : 0);
    };
    audio.preload = 'metadata';
    audio.addEventListener('loadedmetadata', () => finish(audio.duration), { once: true });
    audio.addEventListener('error', () => finish(0), { once: true });
    audio.src = url;
  });
}

/**
 * Purpose: Converts voice duration into a format suitable for display or storage.
 * @param {*} seconds - Input used by this function.
 */
function formatVoiceDuration(seconds) {
  const total = Math.max(0, Number(seconds) || 0);
  const minutes = Math.floor(total / 60);
  const remaining = total % 60;
  return `${minutes}:${String(remaining).padStart(2, '0')}`;
}

/**
 * Purpose: Loads voices from Supabase or the current application state.
 */
async function loadVoices() {
  if (!state.user) return;
  const { data, error } = await sb.from('relationship_voice_records').select('*')
    .order('voice_date', { ascending: false })
    .order('created_at', { ascending: false })
    .limit(200);
  if (error) {
    toast('Voice library: ' + error.message);
    return;
  }

  state.voices = data || [];
  state.voiceObserver?.disconnect();
  state.voiceObserver = null;
  state.voiceUrls.clear();

  // Keep audio files lazy-loaded so a large library stays quick to open.
  populateVoiceYears();
  renderVoices();
}

/**
 * Rebuilds the year filter from the recordings currently saved.
 */
function populateVoiceYears() {
  const select = $('voice-year');
  if (!select) return;
  const selected = select.value;
  const years = [...new Set(state.voices.map((voice) => Number(voice.voice_date.slice(0, 4))))]
    .sort((a, b) => b - a);
  select.replaceChildren(new Option('All years', ''));
  years.forEach((year) => select.add(new Option(String(year), String(year))));
  if (years.includes(Number(selected))) select.value = selected;
}

/**
 * Applies the shared search, year and month filters before splitting recordings by owner.
 */
function filteredVoices() {
  const query = $('voice-search').value.trim().toLowerCase();
  const year = $('voice-year').value;
  const month = $('voice-month').value;
  return state.voices.filter((voice) =>
    (!query || voice.title.toLowerCase().includes(query) || voice.voice_date.includes(query)) &&
    (!year || voice.voice_date.startsWith(year + '-')) &&
    (!month || voice.voice_date.slice(5, 7) === month)
  );
}

/**
 * Saves edited voice information. The actual audio file is never uploaded again.
 */
async function updateVoiceRecord(voice, changes, saveButton) {
  if (!changes.title || changes.title.length > 120) {
    toast('Give the recording a title between 1 and 120 characters.');
    return;
  }
  if (!changes.voice_date) {
    toast('Choose a recording date.');
    return;
  }
  if (!['husband', 'princess'].includes(changes.voice_owner)) {
    toast('Choose which voice library this recording belongs to.');
    return;
  }

  const originalText = saveButton.textContent;
  saveButton.disabled = true;
  saveButton.textContent = 'Saving…';

  const { data, error } = await sb.from('relationship_voice_records')
    .update({
      title: changes.title,
      voice_date: changes.voice_date,
      voice_owner: changes.voice_owner,
    })
    .eq('id', voice.id)
    .select('id')
    .maybeSingle();

  saveButton.disabled = false;
  saveButton.textContent = originalText;

  if (error) {
    toast('Could not update this recording: ' + error.message);
    return;
  }
  if (!data) {
    toast('This recording was not updated. Refresh the library and try again.');
    return;
  }

  state.voices = state.voices.map((item) => item.id === voice.id
    ? { ...item, ...changes }
    : item);
  populateVoiceYears();
  renderVoices();
  toast('Recording updated.');
}

/**
 * Renders the husband and princess collections, plus a temporary area for older
 * recordings that have not been assigned to either collection yet.
 */
function renderVoices() {
  const grids = {
    husband: $('voice-grid-husband'),
    princess: $('voice-grid-princess'),
    unassigned: $('voice-grid-unassigned'),
  };
  if (!grids.husband || !grids.princess || !grids.unassigned) return;

  state.voiceObserver?.disconnect();
  state.voiceObserver = null;

  const loadPlayerUrls = async (players) => {
    const pending = players.filter((player) =>
      player.isConnected &&
      !player.src &&
      !player.dataset.urlLoading &&
      player.dataset.storagePath
    );
    if (!pending.length) return;

    pending.forEach((player) => { player.dataset.urlLoading = 'true'; });
    const paths = pending.map((player) => player.dataset.storagePath);
    try {
      const { urlMap, error } = await getSignedUrlMap(VOICE_BUCKET, paths, 3600);
      for (const player of pending) {
        const path = player.dataset.storagePath;
        const url = urlMap.get(path);
        delete player.dataset.urlLoading;
        if (url) {
          state.voiceUrls.set(path, url);
          if (player.isConnected) player.src = url;
        }
      }
      if (error && !urlMap.size) {
        toast("Couldn't prepare voice playback. Check your connection and open the library again.");
      }
    } catch (error) {
      pending.forEach((player) => { delete player.dataset.urlLoading; });
      console.warn('Voice playback links could not be prepared:', error);
      toast("Couldn't prepare voice playback. Check your connection and try again.");
    }
  };

  const voices = filteredVoices();
  const countText = voices.length + (voices.length === 1 ? ' recording' : ' recordings');
  $('voice-count').textContent = countText;

  const groups = [
    {
      key: 'husband',
      grid: grids.husband,
      count: $('voice-husband-count'),
      empty: state.voices.length ? 'Nothing in this collection matches the filters.' : 'No recordings yet.',
    },
    {
      key: 'princess',
      grid: grids.princess,
      count: $('voice-princess-count'),
      empty: state.voices.length ? 'Nothing in this collection matches the filters.' : 'No recordings yet.',
    },
    {
      key: 'unassigned',
      grid: grids.unassigned,
      count: null,
      empty: 'No older recordings need a category.',
    },
  ];

  const makeField = (labelText, control) => {
    const label = document.createElement('label');
    label.className = 'space-field';
    label.append(document.createTextNode(labelText), control);
    return label;
  };

  for (const group of groups) {
    const groupVoices = voices.filter((voice) =>
      (voice.voice_owner || 'unassigned') === group.key
    );
    group.grid.replaceChildren();

    if (group.count) {
      group.count.textContent = groupVoices.length +
        (groupVoices.length === 1 ? ' recording' : ' recordings');
    }

    if (!groupVoices.length) {
      group.grid.append(makeEmpty(group.empty));
      continue;
    }

    for (const voice of groupVoices) {
      const card = document.createElement('article');
      card.className = 'voice-library-card';

      const top = document.createElement('div');
      top.className = 'voice-library-top';

      const info = document.createElement('div');
      info.className = 'voice-library-copy';
      const title = document.createElement('strong');
      title.textContent = voice.title;
      const meta = document.createElement('span');
      meta.textContent =
        formatDate(voice.voice_date, { day: 'numeric', month: 'short', year: 'numeric' }) +
        ' · ' + formatVoiceDuration(voice.duration_seconds) +
        ' · ' + (state.names.get(voice.uploaded_by) || 'One of you');
      info.append(title, meta);

      const actions = document.createElement('div');
      actions.className = 'voice-library-actions';

      const editToggle = document.createElement('button');
      editToggle.type = 'button';
      editToggle.className = 'voice-library-edit-toggle';
      editToggle.textContent = 'Edit';
      editToggle.setAttribute('aria-label', 'Edit ' + voice.title);
      editToggle.setAttribute('aria-expanded', 'false');

      const editForm = document.createElement('form');
      editForm.className = 'voice-library-edit-form';
      editForm.hidden = true;

      const titleInput = document.createElement('input');
      titleInput.type = 'text';
      titleInput.maxLength = 120;
      titleInput.required = true;
      titleInput.value = voice.title;

      const dateInput = document.createElement('input');
      dateInput.type = 'date';
      dateInput.required = true;
      dateInput.value = voice.voice_date;

      const ownerSelect = document.createElement('select');
      ownerSelect.required = true;
      ownerSelect.add(new Option('Choose a library', ''));
      ownerSelect.add(new Option('Voices by husband', 'husband'));
      ownerSelect.add(new Option('Voices by princess', 'princess'));
      ownerSelect.value = voice.voice_owner || '';

      editForm.append(
        makeField('Recording title', titleInput),
        makeField('Recording date', dateInput),
        makeField('Voice collection', ownerSelect)
      );

      const editActions = document.createElement('div');
      editActions.className = 'voice-library-edit-actions';
      const saveButton = document.createElement('button');
      saveButton.type = 'submit';
      saveButton.className = 'space-button';
      saveButton.textContent = 'Save changes';
      const cancelButton = document.createElement('button');
      cancelButton.type = 'button';
      cancelButton.className = 'space-button ghost';
      cancelButton.textContent = 'Cancel';
      editActions.append(saveButton, cancelButton);
      editForm.append(editActions);

      editToggle.addEventListener('click', () => {
        const opening = editForm.hidden;
        editForm.hidden = !opening;
        editToggle.setAttribute('aria-expanded', String(opening));
        if (opening) titleInput.focus();
      });
      cancelButton.addEventListener('click', () => {
        editForm.hidden = true;
        editToggle.setAttribute('aria-expanded', 'false');
      });
      editForm.addEventListener('submit', async (event) => {
        event.preventDefault();
        await updateVoiceRecord(voice, {
          title: titleInput.value.trim(),
          voice_date: dateInput.value,
          voice_owner: ownerSelect.value,
        }, saveButton);
      });

      actions.append(editToggle);
      if (voice.uploaded_by === state.user.id) {
        const remove = document.createElement('button');
        remove.type = 'button';
        remove.className = 'voice-library-delete';
        remove.setAttribute('aria-label', 'Delete ' + voice.title);
        remove.innerHTML = icons.trash;
        remove.addEventListener('click', () => deleteVoiceRecord(voice));
        actions.append(remove);
      }
      top.append(info, actions);

      const player = document.createElement('audio');
      player.className = 'voice-library-player';
      player.controls = true;
      player.preload = 'none';
      player.dataset.storagePath = voice.storage_path;
      const cachedVoiceUrl = state.voiceUrls.get(voice.storage_path);
      if (cachedVoiceUrl) player.src = cachedVoiceUrl;
      player.setAttribute('aria-label', 'Play ' + voice.title);

      card.append(top, editForm, player);
      group.grid.append(card);

      if (!player.src) {
        if (!state.voiceObserver && 'IntersectionObserver' in window) {
          state.voiceObserver = new IntersectionObserver((entries, observer) => {
            const players = [];
            for (const entry of entries) {
              if (!entry.isIntersecting) continue;
              const audio = entry.target.querySelector('.voice-library-player');
              if (audio && !audio.src) players.push(audio);
              observer.unobserve(entry.target);
            }
            loadPlayerUrls(players);
          }, {
            root: $('couple-space'),
            rootMargin: '320px 0px',
            threshold: 0.01,
          });
        }

        if (state.voiceObserver) state.voiceObserver.observe(card);
        else loadPlayerUrls([player]);
      }
    }
  }

  const unassignedSection = $('voice-unassigned-section');
  if (unassignedSection) {
    unassignedSection.hidden = !state.voices.some((voice) => !voice.voice_owner);
  }
}

/**
 * Deletes a recording from the shared library and removes its stored audio file.
 */
async function deleteVoiceRecord(voice) {
  if (!confirm('Delete this recording from your shared voice library?')) return;
  const { error: rowError } = await sb.from('relationship_voice_records').delete().eq('id', voice.id);
  if (rowError) return toast("Couldn't remove recording: " + rowError.message);
  const { error: fileError } = await sb.storage.from(VOICE_BUCKET).remove([voice.storage_path]);
  state.voices = state.voices.filter((item) => item.id !== voice.id);
  state.voiceUrls.delete(voice.storage_path);
  populateVoiceYears();
  renderVoices();
  if (fileError) toast('The library entry was removed, but its stored audio file could not be cleaned up.');
  else toast('Recording removed from your shared library.');
}

/**
 * Enables upload only after both a file and a voice collection have been selected.
 */
function updateVoiceUploadState() {
  const input = $('voice-file');
  const owner = $('voice-owner').value;
  const button = $('voice-upload');
  const note = $('voice-file-count');
  const files = [...(input.files || [])];
  const validOwner = ['husband', 'princess'].includes(owner);

  button.disabled = !files.length || !validOwner;
  if (!files.length) {
    note.textContent = 'No recordings selected';
  } else if (!validOwner) {
    note.textContent = files.length + (files.length === 1 ? ' recording selected · choose a collection' : ' recordings selected · choose a collection');
  } else {
    note.textContent = files.length + (files.length === 1 ? ' recording selected' : ' recordings selected');
  }
}

/**
 * Uploads audio files into the collection selected for this upload.
 */
async function uploadVoiceFiles() {
  const input = $('voice-file');
  const files = [...(input.files || [])];
  if (!files.length || !state.user) return;

  const voiceOwner = $('voice-owner').value;
  if (!['husband', 'princess'].includes(voiceOwner)) {
    toast('Choose whether this belongs in Voices by husband or Voices by princess.');
    return;
  }

  const date = $('voice-date').value || dateISO(new Date());
  const baseTitle = $('voice-title').value.trim();
  const button = $('voice-upload');
  button.disabled = true;
  button.textContent = 'Saving…';
  let saved = 0;

  for (let index = 0; index < files.length; index++) {
    const file = files[index];
    const typeInfo = voiceFileType(file);
    if (!typeInfo) {
      toast(file.name + ': use WEBM, OGG, M4A, MP3, AAC, WAV, or FLAC.');
      continue;
    }
    if (file.size > MAX_LIBRARY_VOICE_BYTES) {
      toast(file.name + ': maximum size is 20 MB.');
      continue;
    }

    const duration = await getAudioDuration(file);
    const cleanName = file.name.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ').trim();
    const title = (baseTitle
      ? (files.length > 1 ? baseTitle + ' · ' + (index + 1) : baseTitle)
      : cleanName || 'Voice recording').slice(0, 120);
    const path = state.user.id + '/upload-' + crypto.randomUUID() + '.' + typeInfo.ext;

    const { error: uploadError } = await sb.storage.from(VOICE_BUCKET).upload(path, file, {
      contentType: typeInfo.type,
      cacheControl: '3600',
      upsert: false,
    });
    if (uploadError) {
      toast("Couldn't upload " + file.name + ': ' + uploadError.message);
      continue;
    }

    const { error: rowError } = await sb.from('relationship_voice_records').insert({
      storage_path: path,
      title,
      voice_date: date,
      voice_owner: voiceOwner,
      duration_seconds: duration,
      uploaded_by: state.user.id,
    });
    if (rowError) {
      await sb.storage.from(VOICE_BUCKET).remove([path]);
      toast("Couldn't save " + file.name + ': ' + rowError.message);
      continue;
    }
    saved += 1;
  }

  input.value = '';
  $('voice-owner').value = '';
  button.textContent = 'Save recordings';
  updateVoiceUploadState();

  if (saved) {
    $('voice-title').value = '';
    await loadVoices();
    const collectionName = voiceOwner === 'husband' ? 'Voices by husband' : 'Voices by princess';
    toast(saved + (saved === 1 ? ' recording saved to ' : ' recordings saved to ') + collectionName + '.');
  }
}

/**
 * Connects the voice-library upload and filter controls.
 */
function wireVoices() {
  $('voice-select').addEventListener('click', () => $('voice-file').click());
  $('voice-file').addEventListener('change', updateVoiceUploadState);
  $('voice-owner').addEventListener('change', updateVoiceUploadState);
  $('voice-upload').addEventListener('click', uploadVoiceFiles);
  $('voice-search').addEventListener('input', renderVoices);
  $('voice-year').addEventListener('change', renderVoices);
  $('voice-month').addEventListener('change', renderVoices);
  updateVoiceUploadState();
}

/* ----------------------------- Shared Bucket List ----------------------------- */
async function loadTasks() {
  if (!state.user) return;
  const { data, error } = await sb.from('relationship_events')
    .select('*')
    .eq('kind', 'bucket_list')
    .order('done', { ascending: true })
    .order('created_at', { ascending: false });
  if (error) {
    toast(`Bucket List: ${error.message}`);
    return;
  }
  state.tasks = data || [];
  renderTasks();
  renderHomeBucketPreview();
}

/**
 * Purpose: Handles the task node operation. Read the steps in the function body to see how the operation is performed.
 * @param {*} task - Input used by this function.
 */
function taskNode(task) {
  const row = document.createElement('div');
  row.className = `task-row${task.done ? ' done' : ''}`;

  const check = document.createElement('button');
  check.type = 'button';
  check.className = 'task-check';
  check.setAttribute('aria-label', task.done ? 'Mark as not done' : 'Mark as done');
  check.setAttribute('aria-pressed', String(Boolean(task.done)));
  check.innerHTML = icons.check;
  check.addEventListener('click', () => toggleTask(task));

  const copy = document.createElement('div');
  copy.className = 'bucket-item-copy';
  const title = document.createElement('div');
  title.className = 'task-row-title';
  title.textContent = task.title;
  const meta = document.createElement('small');
  const addedDate = formatDate(task.created_at.slice(0, 10), { day: 'numeric', month: 'short', year: 'numeric' });
  const completedDate = task.completed_at
    ? ' · Completed ' + formatDate(task.completed_at.slice(0, 10), { day: 'numeric', month: 'short' })
    : '';
  meta.textContent = 'Added ' + addedDate + completedDate;
  copy.append(title, meta);

  const remove = document.createElement('button');
  remove.type = 'button';
  remove.className = 'task-delete';
  remove.setAttribute('aria-label', 'Remove ' + task.title);
  remove.title = 'Remove item';
  remove.innerHTML = icons.trash;
  remove.addEventListener('click', () => deleteTask(task));
  row.append(check, copy, remove);
  return row;
}

/**
 * Purpose: Builds or updates the tasks interface using the latest data.
 */
function renderTasks() {
  const activeList = $('bucket-active-list');
  const completedList = $('bucket-completed-list');
  if (!activeList || !completedList) return;

  const active = state.tasks.filter((task) => !task.done);
  const completed = state.tasks.filter((task) => task.done);
  const total = state.tasks.length;
  const percent = total ? Math.round(completed.length / total * 100) : 0;

  $('bucket-count-open').textContent = active.length.toLocaleString();
  $('bucket-count-done').textContent = completed.length.toLocaleString();
  $('bucket-total').textContent = total + (total === 1 ? ' thing on your list' : ' things on your list');
  $('bucket-progress-label').textContent = percent + '% complete';
  $('bucket-progress-note').textContent = completed.length + ' of ' + total + ' completed';
  $('bucket-progress-fill').style.width = percent + '%';
  $('bucket-progress').setAttribute('aria-valuenow', String(percent));

  activeList.replaceChildren();
  completedList.replaceChildren();
  if (!active.length) activeList.append(makeEmpty(
    total ? 'Everything on your list is done. Nice work.' : 'Your list is waiting for its first idea.'
  ));
  else active.forEach((task) => activeList.append(taskNode(task)));

  if (!completed.length) completedList.append(makeEmpty('Completed items will collect here.'));
  else completed.forEach((task) => completedList.append(taskNode(task)));
  renderHomeBucketPreview();
}

/**
 * Purpose: Handles the add task operation. Read the steps in the function body to see how the operation is performed.
 * @param {*} event - Input used by this function.
 */
async function addTask(event) {
  event.preventDefault();
  const input = $('bucket-title');
  const title = input.value.trim();
  if (!title || !state.user) return;

  const { data, error } = await sb.from('relationship_events')
    .insert({ kind: 'bucket_list', title, created_by: state.user.id })
    .select()
    .single();
  if (error) return toast(`Couldn't add item: ${error.message}`);

  state.tasks = [data, ...state.tasks];
  state.tasks.sort((a, b) => Number(a.done) - Number(b.done) || b.created_at.localeCompare(a.created_at));
  input.value = '';
  renderTasks();
  toast('Added to your shared list.');
}

/**
 * Purpose: Changes the task between its available states.
 * @param {*} task - Input used by this function.
 */
async function toggleTask(task) {
  const done = !task.done;
  const { data, error } = await sb.from('relationship_events')
    .update({ done, completed_at: done ? new Date().toISOString() : null })
    .eq('id', task.id)
    .eq('kind', 'bucket_list')
    .select()
    .single();
  if (error) return toast(`Couldn't update item: ${error.message}`);

  state.tasks = state.tasks.map((item) => item.id === task.id ? data : item);
  state.tasks.sort((a, b) => Number(a.done) - Number(b.done) || b.created_at.localeCompare(a.created_at));
  renderTasks();
}

/**
 * Purpose: Deletes or removes the selected task.
 * @param {*} task - Input used by this function.
 */
async function deleteTask(task) {
  if (!confirm('Remove "' + task.title + '" from the shared list?')) return;
  const { error } = await sb.from('relationship_events').delete().eq('id', task.id).eq('kind', 'bucket_list');
  if (error) return toast(`Couldn't remove item: ${error.message}`);
  state.tasks = state.tasks.filter((item) => item.id !== task.id);
  renderTasks();
  toast('Item removed from the shared list.');
}

/**
 * Purpose: Connects the tasks controls or events to their handlers.
 */
function wireTasks() {
  $('bucket-form')?.addEventListener('submit', addTask);
}

/* ----------------------------- Private photo gallery ----------------------------- */
function populateGalleryYears() {
  const select = $('gallery-year');
  const selected = select.value;
  const years = [...new Set(state.photos.map((photo) => Number(photo.photo_date.slice(0, 4))))].sort((a, b) => b - a);
  select.replaceChildren(new Option('All years', ''));
  for (const year of years) select.add(new Option(String(year), String(year)));
  if (years.includes(Number(selected))) select.value = selected;
}

/**
 * Purpose: Handles the filtered photos operation. Read the steps in the function body to see how the operation is performed.
 */
function filteredPhotos() {
  if (!state.selectedAlbumId) return [];
  const query = $('gallery-search').value.trim().toLowerCase();
  const year = $('gallery-year').value;
  const month = $('gallery-month').value;
  return state.photos.filter((media) => {
    const matchesQuery = !query || (media.caption || '').toLowerCase().includes(query) || media.photo_date.includes(query);
    const matchesYear = !year || media.photo_date.startsWith(year + '-');
    const matchesMonth = !month || media.photo_date.slice(5, 7) === month;
    const matchesType = state.galleryFilter === 'all' || media.media_type === state.galleryFilter;
    const matchesAlbum = state.selectedAlbumId === UNASSIGNED_ALBUM_ID
      ? !media.album_id
      : media.album_id === state.selectedAlbumId;
    return matchesQuery && matchesYear && matchesMonth && matchesType && matchesAlbum;
  });
}

/**
 * Purpose: Loads gallery photo and video metadata from Supabase.
 */
async function loadPhotos() {
  if (!state.user || state.loadingPhotos) return;
  state.loadingPhotos = true;
  const [photosResult, albumsResult] = await Promise.all([
    sb.from('relationship_photos').select('*')
      .order('photo_date', { ascending: false }).order('created_at', { ascending: false }),
    sb.from('relationship_photo_albums').select('*').order('name', { ascending: true }),
  ]);
  state.loadingPhotos = false;
  if (photosResult.error) {
    toast(`Couldn't load gallery: ${photosResult.error.message}`);
    return;
  }
  if (albumsResult.error) {
    state.albums = [];
    toast(`Couldn't load photo albums: ${albumsResult.error.message}`);
  } else state.albums = albumsResult.data || [];

  // thumbnail_path now lives directly on relationship_photos.
  state.photos = photosResult.data || [];
  if (state.selectedAlbumId && state.selectedAlbumId !== UNASSIGNED_ALBUM_ID &&
      !state.albums.some((album) => album.id === state.selectedAlbumId)) state.selectedAlbumId = null;
  populateGalleryYears();
  if (state.selectedAlbumId === UNASSIGNED_ALBUM_ID) openUnassignedGallery();
  else if (state.selectedAlbumId) openGalleryAlbum(state.selectedAlbumId);
  else showGalleryAlbumOverview();
}

/**
 * Purpose: Opens or displays the gallery album overview view and prepares the data it needs.
 */
function showGalleryAlbumOverview() {
  state.galleryImageObserver?.disconnect();
  state.galleryImageObserver = null;
  state.selectedAlbumId = null;
  $('gallery-album-overview').hidden = false;
  $('gallery-album-detail').hidden = true;
  $('gallery-upload').hidden = true;
  $('gallery-file').value = '';
  $('gallery-file-count').textContent = 'No files selected';
  $('gallery-file-queue').replaceChildren();
  $('gallery-file-queue').hidden = true;
  $('gallery-upload-submit').disabled = true;
  $('gallery-upload-submit').textContent = 'Save memories';
  renderGalleryAlbums();
}

/**
 * Purpose: Opens or displays the gallery album view and prepares the data it needs.
 * @param {*} albumId - Input used by this function.
 */
function openGalleryAlbum(albumId) {
  const album = state.albums.find((item) => item.id === albumId);
  if (!album) return showGalleryAlbumOverview();
  state.selectedAlbumId = album.id;
  state.galleryVisibleCount = GALLERY_PAGE_SIZE;
  state.galleryImageObserver?.disconnect();
  state.galleryImageObserver = null;
  $('gallery-album-overview').hidden = true;
  $('gallery-album-detail').hidden = false;
  $('gallery-upload').hidden = true;
  $('gallery-add-photos').hidden = false;
  $('gallery-detail-title').textContent = album.name;
  $('gallery-detail-description').textContent = album.description || 'A little collection of moments, kept together.';
  $('gallery-detail-edit').hidden = album.created_by !== state.user?.id;
  state.galleryFilter = 'all';
  document.querySelectorAll('[data-gallery-filter]').forEach((button) => {
    const active = button.dataset.galleryFilter === 'all';
    button.classList.toggle('active', active);
    button.setAttribute('aria-pressed', String(active));
  });
  $('gallery-search').value = '';
  $('gallery-year').value = '';
  $('gallery-month').value = '';
  renderGallery();
}

/**
 * Opens the virtual folder containing photos and videos that have no album yet.
 */
function openUnassignedGallery() {
  state.selectedAlbumId = UNASSIGNED_ALBUM_ID;
  state.galleryVisibleCount = GALLERY_PAGE_SIZE;
  state.galleryImageObserver?.disconnect();
  state.galleryImageObserver = null;
  $('gallery-album-overview').hidden = true;
  $('gallery-album-detail').hidden = false;
  $('gallery-upload').hidden = true;
  $('gallery-detail-title').textContent = 'Unsorted memories';
  $('gallery-detail-description').textContent = 'These memories have not been placed in an album yet. Choose an album below to organize each one.';
  $('gallery-detail-edit').hidden = true;
  $('gallery-add-photos').hidden = true;
  state.galleryFilter = 'all';
  document.querySelectorAll('[data-gallery-filter]').forEach((button) => {
    const active = button.dataset.galleryFilter === 'all';
    button.classList.toggle('active', active);
    button.setAttribute('aria-pressed', String(active));
  });
  $('gallery-search').value = '';
  $('gallery-year').value = '';
  $('gallery-month').value = '';
  renderGallery();
}

/**
 * Purpose: Changes the gallery upload between its available states.
 */
function toggleGalleryUpload(show = true) {
  if (!state.selectedAlbumId || state.selectedAlbumId === UNASSIGNED_ALBUM_ID) return;
  $('gallery-upload').hidden = !show;
  if (show) $('gallery-date').focus();
}

/**
 * Displays old gallery entries that were saved before an album was selected.
 * They stay available here until someone moves them into a real album.
 */
function renderUnassignedAlbumCard(container, media) {
  if (!media.length) return;

  const photos = media.filter((item) => item.media_type === 'image');
  const videos = media.filter((item) => item.media_type === 'video');
  const card = document.createElement('article');
  card.className = 'gallery-album-card gallery-album-unsorted-card';

  const open = document.createElement('button');
  open.type = 'button';
  open.className = 'gallery-album-pick';
  open.setAttribute('aria-label', 'Open unsorted memories');

  const cover = document.createElement('span');
  cover.className = 'gallery-album-cover';
  const placeholder = document.createElement('span');
  placeholder.className = 'gallery-album-cover-placeholder';
  placeholder.innerHTML = '<span class="album-vinyl-disc"></span><span class="album-cover-star">✳</span>';
  cover.append(placeholder);

  const label = document.createElement('span');
  label.className = 'gallery-album-kicker';
  label.textContent = 'NEEDS A PLACE';
  const title = document.createElement('strong');
  title.className = 'gallery-album-title';
  title.textContent = 'Unsorted memories';
  const meta = document.createElement('small');
  meta.className = 'gallery-album-meta';
  meta.textContent = media.length + ' MEMORIES  ·  ' + photos.length + ' PHOTOS  ·  ' + videos.length + ' VIDEOS';
  const note = document.createElement('span');
  note.className = 'gallery-album-description';
  note.textContent = 'Choose an album for these saved memories.';
  const enter = document.createElement('span');
  enter.className = 'gallery-album-enter';
  enter.textContent = 'ORGANIZE MEMORIES  ↗';

  open.append(cover, label, title, meta, note, enter);
  open.addEventListener('click', openUnassignedGallery);
  card.append(open);
  container.append(card);
}

/**
 * Purpose: Builds or updates the gallery albums interface using the latest data.
 */
async function renderGalleryAlbums() {
  const container = $('gallery-albums');
  if (!container) return;
  container.replaceChildren();

  const albums = state.albums.map((album) => ({
    album,
    media: state.photos.filter((item) => item.album_id === album.id),
  }));
  const unassignedMedia = state.photos.filter((item) => !item.album_id);
  renderUnassignedAlbumCard(container, unassignedMedia);
  const coverByAlbum = albums.map(({ media }) =>
    media.find((item) => item.thumbnail_path || item.media_type !== 'video') || null
  );
  const paths = [...new Set(coverByAlbum
    .map((item) => item ? (item.thumbnail_path || (item.media_type === 'image' ? item.storage_path : null)) : null)
    .filter(Boolean))];

  const { urlMap } = await getSignedUrlMap(BUCKET, paths, 3600);

  if (!albums.length && !unassignedMedia.length) {
    const empty = document.createElement('div');
    empty.className = 'gallery-album-empty-card';
    empty.innerHTML = '<span class="gallery-album-empty-mark">✳</span><strong>Your memory story starts here.</strong><p>Create your first album, then add photos or videos from any date.</p>';
    container.append(empty);
    return;
  }

  for (let index = 0; index < albums.length; index += 1) {
    const { album, media } = albums[index];
    const photos = media.filter((item) => item.media_type === 'image');
    const videos = media.filter((item) => item.media_type === 'video');
    const dateCount = new Set(media.map((item) => item.photo_date)).size;
    const card = document.createElement('article');
    card.className = 'gallery-album-card';

    const open = document.createElement('button');
    open.type = 'button';
    open.className = 'gallery-album-pick';
    open.setAttribute('aria-label', 'Open album ' + album.name);

    const cover = document.createElement('span');
    cover.className = 'gallery-album-cover';
    const coverMedia = coverByAlbum[index];
    const coverPath = coverMedia
      ? (coverMedia.thumbnail_path || (coverMedia.media_type === 'image' ? coverMedia.storage_path : null))
      : null;
    const coverUrl = coverPath ? urlMap.get(coverPath) : null;
    if (coverUrl) {
      const image = new Image();
      image.src = coverUrl;
      image.alt = '';
      image.loading = 'lazy';
      image.decoding = 'async';
      image.className = 'gallery-album-cover-photo cover-photo-1';
      cover.append(image);
    } else {
      const placeholder = document.createElement('span');
      placeholder.className = 'gallery-album-cover-placeholder';
      placeholder.innerHTML = '<span class="album-vinyl-disc"></span><span class="album-cover-star">✳</span>';
      cover.append(placeholder);
    }
    if (coverMedia?.media_type === 'video') {
      const videoMark = document.createElement('span');
      videoMark.className = 'gallery-album-cover-video-mark';
      videoMark.textContent = '▶';
      cover.append(videoMark);
    }

    const label = document.createElement('span');
    label.className = 'gallery-album-kicker';
    label.textContent = 'SIDE A · ALBUM ' + String(index + 1).padStart(2, '0');
    const title = document.createElement('strong');
    title.className = 'gallery-album-title';
    title.textContent = album.name;
    const meta = document.createElement('small');
    meta.className = 'gallery-album-meta';
    meta.textContent = media.length + ' MEMORIES  ·  ' + photos.length + ' PHOTOS  ·  ' + videos.length + ' VIDEOS';
    const note = document.createElement('span');
    note.className = 'gallery-album-description';
    note.textContent = album.description || 'A little collection of moments.';
    const enter = document.createElement('span');
    enter.className = 'gallery-album-enter';
    enter.textContent = 'OPEN ALBUM  ↗';

    open.append(cover, label, title, meta, note, enter);
    open.addEventListener('click', () => openGalleryAlbum(album.id));
    card.append(open);

    if (album.created_by === state.user?.id) {
      const edit = document.createElement('button');
      edit.type = 'button';
      edit.className = 'gallery-album-edit';
      edit.title = 'Edit album';
      edit.setAttribute('aria-label', 'Edit album ' + album.name);
      edit.innerHTML = icons.edit;
      edit.addEventListener('click', () => openAlbumDialog(album));
      card.append(edit);
    }
    container.append(card);
  }
}

/**
 * Purpose: Builds the gallery view from the media records currently loaded.
 */
async function renderGallery() {
  if (!$('gallery-grid')) return;
  state.galleryImageObserver?.disconnect();
  state.galleryImageObserver = null;

  const grid = $('gallery-grid');
  const mediaItems = filteredPhotos();
  const visibleMedia = mediaItems.slice(0, state.galleryVisibleCount);
  const selectedAlbum = state.albums.find((album) => album.id === state.selectedAlbumId);
  const viewingUnassigned = state.selectedAlbumId === UNASSIGNED_ALBUM_ID;
  const albumMedia = selectedAlbum
    ? state.photos.filter((item) => item.album_id === selectedAlbum.id)
    : viewingUnassigned
      ? state.photos.filter((item) => !item.album_id)
      : [];
  const albumPhotos = albumMedia.filter((item) => item.media_type === 'image');
  const albumVideos = albumMedia.filter((item) => item.media_type === 'video');
  const hasGalleryFolder = Boolean(selectedAlbum) || viewingUnassigned;

  if (hasGalleryFolder) {
    $('gallery-detail-count').textContent =
      albumMedia.length + ' MEMORIES  ·  ' + albumPhotos.length + ' PHOTOS  ·  ' +
      albumVideos.length + ' VIDEOS  ·  ' + new Set(albumMedia.map((item) => item.photo_date)).size + ' DAYS';
  }
  $('gallery-count').textContent = mediaItems.length + (mediaItems.length === 1 ? ' memory' : ' memories');
  $('gallery-loaded-count').textContent = mediaItems.length
    ? 'SHOWING ' + visibleMedia.length + ' OF ' + mediaItems.length + ' MEMORIES'
    : 'NO MEMORIES TO SHOW';

  grid.replaceChildren();
  const loadMore = $('gallery-load-more');
  if (!mediaItems.length) {
    const emptyMessage = viewingUnassigned
      ? 'All saved memories have been placed in albums.'
      : selectedAlbum
        ? (state.galleryFilter === 'video'
          ? 'No videos in this album yet. Add a video to keep a little moment here.'
          : state.galleryFilter === 'image'
            ? 'No photos in this album yet. Add a photo to keep a little moment here.'
            : 'This album is ready for its first memory.')
        : 'Your gallery is waiting for its first memory.';
    grid.append(makeEmpty(emptyMessage));
    if (loadMore) loadMore.hidden = true;
    return;
  }

  const previewPaths = [...new Set(visibleMedia
    .map((item) => item.thumbnail_path || (item.media_type === 'image' ? item.storage_path : null))
    .filter(Boolean))];
  const { urlMap, error: signError } = await getSignedUrlMap(BUCKET, previewPaths, 3600);
  if (signError && !urlMap.size) {
    grid.append(makeEmpty('Your memories could not be opened right now. Please refresh and try again.'));
    if (loadMore) loadMore.hidden = true;
    return;
  }

  let imageObserver = null;
  if ('IntersectionObserver' in window) {
    imageObserver = new IntersectionObserver((entries, observer) => {
      for (const entry of entries) {
        if (!entry.isIntersecting) continue;
        const image = entry.target;
        const source = image.dataset.src;
        if (source) {
          image.src = source;
          image.removeAttribute('data-src');
        }
        observer.unobserve(image);
      }
    }, { rootMargin: '500px 0px', threshold: 0.01 });
    state.galleryImageObserver = imageObserver;
  }

  for (const media of visibleMedia) {
    const isVideo = media.media_type === 'video';
    const previewPath = media.thumbnail_path || (!isVideo ? media.storage_path : null);
    const previewUrl = previewPath ? urlMap.get(previewPath) : null;
    const card = document.createElement('article');
    card.className = 'gallery-item' + (isVideo ? ' gallery-video-item' : '');

    const open = document.createElement('button');
    open.type = 'button';
    open.className = 'gallery-photo-button';
    open.setAttribute('aria-label', 'Open ' + (isVideo ? 'video' : 'photo') + ' from ' + formatDate(media.photo_date));

    if (previewUrl) {
      const image = new Image();
      image.alt = media.caption || (isVideo ? 'Video memory poster' : 'Photo from ' + formatDate(media.photo_date));
      image.loading = 'lazy';
      image.decoding = 'async';
      image.dataset.src = previewUrl;
      image.className = 'gallery-photo-image';
      if (imageObserver) imageObserver.observe(image);
      else image.src = previewUrl;
      open.append(image);
    } else {
      const placeholder = document.createElement('span');
      placeholder.className = isVideo ? 'gallery-video-placeholder' : 'gallery-photo-placeholder';
      placeholder.innerHTML = isVideo ? '<span aria-hidden="true">▶</span><small>VIDEO MEMORY</small>' : '<span aria-hidden="true">✳</span>';
      open.append(placeholder);
    }

    if (isVideo) {
      const playMark = document.createElement('span');
      playMark.className = 'gallery-video-play-mark';
      playMark.textContent = '▶';
      open.append(playMark);
      const duration = document.createElement('span');
      duration.className = 'gallery-video-duration';
      duration.textContent = formatGalleryDuration(media.duration_seconds || 0);
      open.append(duration);
    }
    open.addEventListener('click', () => openGalleryMedia(media));

    const meta = document.createElement('div');
    meta.className = 'gallery-photo-meta';
    const copy = document.createElement('div');
    copy.className = 'gallery-photo-copy';
    const caption = document.createElement('strong');
    caption.textContent = media.caption || (isVideo ? 'A saved video' : 'A saved photo');
    const detail = document.createElement('span');
    const albumName = state.albums.find((album) => album.id === media.album_id)?.name;
    detail.textContent = [
      formatDate(media.photo_date, { day: 'numeric', month: 'short', year: 'numeric' }),
      state.names.get(media.uploaded_by) || 'One of you',
      isVideo ? 'Video · ' + formatGalleryDuration(media.duration_seconds || 0) : 'Photo',
      albumName ? 'Album: ' + albumName : '',
    ].filter(Boolean).join(' · ');
    copy.append(caption, detail);
    meta.append(copy);

    if (media.uploaded_by === state.user.id) {
      const actions = document.createElement('div');
      actions.className = 'gallery-photo-actions';
      const edit = document.createElement('button');
      edit.type = 'button';
      edit.className = 'gallery-edit';
      edit.setAttribute('aria-label', 'Edit memory caption');
      edit.title = 'Edit caption';
      edit.innerHTML = icons.edit;
      edit.addEventListener('click', () => openCaptionEditor(media));

      const albumSelect = document.createElement('select');
      albumSelect.className = 'gallery-item-album-select';
      albumSelect.setAttribute('aria-label', 'Move memory to an album');
      albumSelect.title = 'Move memory to an album';
      albumSelect.add(new Option('Choose an album', ''));
      for (const album of state.albums) albumSelect.add(new Option(album.name, album.id));
      albumSelect.value = media.album_id || '';
      albumSelect.addEventListener('change', () => movePhotoToAlbum(media, albumSelect.value));

      const remove = document.createElement('button');
      remove.type = 'button';
      remove.className = 'gallery-remove';
      remove.setAttribute('aria-label', 'Delete this memory');
      remove.title = 'Delete memory';
      remove.innerHTML = icons.trash;
      remove.addEventListener('click', () => deleteGalleryMedia(media));
      actions.append(edit, albumSelect, remove);
      meta.append(actions);
    }
    card.append(open, meta);
    grid.append(card);
  }

  const remaining = mediaItems.length - visibleMedia.length;
  if (loadMore) {
    loadMore.hidden = remaining <= 0;
    loadMore.textContent = remaining > 0
      ? 'LOAD ' + Math.min(GALLERY_PAGE_SIZE, remaining) + ' MORE MEMORIES'
      : 'ALL MEMORIES LOADED';
    loadMore.setAttribute('aria-label', remaining > 0
      ? 'Load ' + Math.min(GALLERY_PAGE_SIZE, remaining) + ' more memories'
      : 'All memories loaded');
  }
}

/**
 * Purpose: Opens or displays the album dialog view and prepares the data it needs.
 */
function openAlbumDialog(album = null) {
  state.editingAlbumId = album?.id || null;
  $('gallery-album-dialog-title').textContent = album ? 'Edit photo album' : 'Create a photo album';
  $('gallery-album-name').value = album?.name || '';
  $('gallery-album-description').value = album?.description || '';
  $('gallery-album-delete').hidden = !album || album.created_by !== state.user?.id;
  $('gallery-album-dialog').showModal();
  $('gallery-album-name').focus();
}

/**
 * Purpose: Validates and saves the album data.
 * @param {*} event - Input used by this function.
 */
async function saveAlbum(event) {
  event.preventDefault();
  if (!state.user) return;
  const name = $('gallery-album-name').value.trim();
  const description = $('gallery-album-description').value.trim();
  if (!name) return $('gallery-album-name').focus();

  const wasEditing = Boolean(state.editingAlbumId);
  let result;
  if (wasEditing) {
    result = await sb.from('relationship_photo_albums')
      .update({ name, description })
      .eq('id', state.editingAlbumId)
      .select('*')
      .single();
  } else {
    result = await sb.from('relationship_photo_albums')
      .insert({ name, description, created_by: state.user.id })
      .select('*')
      .single();
  }
  if (result.error) {
    toast(`Couldn't save album: ${result.error.message}`);
    return;
  }

  const album = result.data;
  state.selectedAlbumId = album.id;
  $('gallery-album-dialog').close();
  await loadPhotos();
  toast(wasEditing ? 'Album updated.' : 'Album created. Add photos whenever you like.');
}

/**
 * Purpose: Deletes or removes the selected album.
 */
async function deleteAlbum() {
  const album = state.albums.find((item) => item.id === state.editingAlbumId);
  if (!album || album.created_by !== state.user?.id) return;
  const albumPhotos = state.photos.filter((photo) => photo.album_id === album.id);
  if (albumPhotos.length) {
    toast('Move or delete the photos in this album before deleting it.');
    return;
  }
  const confirmed = confirm(`Delete the empty album “${album.name}”?`);
  if (!confirmed) return;

  const { error } = await sb.from('relationship_photo_albums').delete().eq('id', album.id);
  if (error) {
    toast(`Couldn't delete album: ${error.message}`);
    return;
  }
  if (state.selectedAlbumId === album.id) state.selectedAlbumId = null;
  $('gallery-album-dialog').close();
  await loadPhotos();
  toast('Album deleted. Its photos are still in your gallery.');
}

/**
 * Purpose: Moves the interface to photo to album.
 * @param {*} photo - Input used by this function.
 * @param {*} albumId - Input used by this function.
 */
async function movePhotoToAlbum(photo, albumId) {
  const { data, error } = await sb.from('relationship_photos')
    .update({ album_id: albumId || null })
    .eq('id', photo.id)
    .select('*')
    .single();
  if (error) {
    toast(`Couldn't move memory: ${error.message}`);
    await renderGallery();
    return;
  }
  state.photos = state.photos.map((item) => item.id === photo.id ? { ...data, thumbnail_path: item.thumbnail_path } : item);
  await renderGallery();
  toast('Memory moved to another album.');
}

/**
 * Purpose: Builds or updates the selected photo queue interface using the latest data.
 */
function renderSelectedPhotoQueue() {
  const files = [...($('gallery-file').files || [])];
  const queue = $('gallery-file-queue');
  queue.replaceChildren();
  if (!files.length) {
    queue.hidden = true;
    return;
  }

  const title = document.createElement('p');
  title.className = 'gallery-file-queue-title';
  title.textContent = 'Set a date for each memory. The default date above is copied to every row; change any row to give it a different date.';
  queue.append(title);

  const defaultDate = $('gallery-date').value || dateISO(new Date());
  files.forEach((file, index) => {
    const row = document.createElement('label');
    row.className = 'gallery-file-queue-row';
    const name = document.createElement('span');
    const kind = galleryFileKind(file);
    name.textContent = (kind === 'video' ? '▶ ' : '▧ ') + file.name;
    const date = document.createElement('input');
    date.type = 'date';
    date.className = 'gallery-file-date';
    date.dataset.photoDate = 'true';
    date.value = defaultDate;
    date.required = true;
    date.setAttribute('aria-label', 'Date for ' + file.name);
    row.append(name, date);
    queue.append(row);
  });
  queue.hidden = false;
}

/**
 * Purpose: Opens or displays the caption editor view and prepares the data it needs.
 * @param {*} photo - Input used by this function.
 */
function openCaptionEditor(photo) {
  state.editingPhotoId = photo.id;
  $('gallery-caption-input').value = photo.caption || '';
  $('gallery-caption-dialog').showModal();
  $('gallery-caption-input').focus();
}

/**
 * Purpose: Validates and saves the photo caption data.
 * @param {*} event - Input used by this function.
 */
async function savePhotoCaption(event) {
  event.preventDefault();
  if (!state.editingPhotoId) return;
  const caption = $('gallery-caption-input').value.trim();
  const photoId = state.editingPhotoId;
  const { data, error } = await sb.from('relationship_photos')
    .update({ caption })
    .eq('id', photoId)
    .select()
    .single();

  if (error) {
    toast(`Couldn't update caption: ${error.message}`);
    return;
  }

  state.photos = state.photos.map((photo) => photo.id === photoId ? { ...data, thumbnail_path: photo.thumbnail_path } : photo);
  state.editingPhotoId = null;
  $('gallery-caption-dialog').close();
  populateGalleryYears();
  renderGallery();

  toast('Memory caption updated.');
}

/**
 * Purpose: Converts gallery duration into a format suitable for display or storage.
 * @param {*} seconds - Input used by this function.
 */
function formatGalleryDuration(seconds) {
  const value = Math.max(0, Math.floor(Number(seconds) || 0));
  const hours = Math.floor(value / 3600);
  const minutes = Math.floor((value % 3600) / 60);
  const remainder = value % 60;
  return hours
    ? hours + ':' + String(minutes).padStart(2, '0') + ':' + String(remainder).padStart(2, '0')
    : minutes + ':' + String(remainder).padStart(2, '0');
}

/**
 * Purpose: Opens or displays the gallery media view and prepares the data it needs.
 * @param {*} media - Input used by this function.
 */
async function openGalleryMedia(media) {
  const requestId = ++state.lightboxRequestId;
  const image = $('gallery-lightbox-image');
  const video = $('gallery-lightbox-video');
  const isVideo = media.media_type === 'video';

  image.removeAttribute('src');
  image.hidden = isVideo;
  image.alt = media.caption || 'A saved gallery photo';
  video.pause();
  video.removeAttribute('src');
  video.hidden = !isVideo;
  video.load();

  $('gallery-lightbox-caption').textContent = [
    media.caption || (isVideo ? 'A saved video' : 'A saved photo'),
    formatDate(media.photo_date, { day: 'numeric', month: 'long', year: 'numeric' }),
    'Loading original…',
  ].join(' · ');
  $('gallery-lightbox').showModal();

  const { urlMap, error } = await getSignedUrlMap(BUCKET, [media.storage_path], 3600);
  const signedUrl = urlMap.get(media.storage_path);
  if (requestId !== state.lightboxRequestId || !$('gallery-lightbox').open) return;
  if (error || !signedUrl) {
    $('gallery-lightbox-caption').textContent = 'This original memory could not be opened right now. Please try again.';
    return;
  }

  if (isVideo) {
    video.src = signedUrl;
    video.load();
    video.play().catch(() => {});
  } else {
    image.src = signedUrl;
  }

  $('gallery-lightbox-caption').textContent = [
    media.caption || (isVideo ? 'A saved video' : 'A saved photo'),
    formatDate(media.photo_date, { day: 'numeric', month: 'long', year: 'numeric' }),
    isVideo ? 'Video · ' + formatGalleryDuration(media.duration_seconds || 0) : 'Photo',
  ].join(' · ');
}

/**
 * Purpose: Deletes or removes the selected gallery media.
 * @param {*} media - Input used by this function.
 */
async function deleteGalleryMedia(media) {
  const isVideo = media.media_type === 'video';
  if (!confirm('Delete this ' + (isVideo ? 'video' : 'photo') + ' from your shared gallery?')) return;

  const { data: thumbnail, error: thumbnailQueryError } = await sb.from('relationship_photos')
    .select('thumbnail_path').eq('id', media.id).maybeSingle();
  if (thumbnailQueryError) return toast('Could not check memory preview: ' + thumbnailQueryError.message);

  const pathsToRemove = [media.storage_path, thumbnail?.thumbnail_path].filter(Boolean);
  const { error: storageError } = await sb.storage.from(BUCKET).remove(pathsToRemove);
  if (storageError) return toast('Could not remove memory file: ' + storageError.message);

  const { error } = await sb.from('relationship_photos').delete().eq('id', media.id);
  if (error) return toast('File removed, but its gallery entry could not be deleted: ' + error.message);

  state.photos = state.photos.filter((item) => item.id !== media.id);
  populateGalleryYears();
  renderGallery();
  toast(isVideo ? 'Video deleted.' : 'Photo deleted.');
}

/**
 * Purpose: Handles the gallery file kind operation. Read the steps in the function body to see how the operation is performed.
 * @param {*} file - Input used by this function.
 */
function galleryFileKind(file) {
  const extension = (file.name.split('.').pop() || '').toLowerCase();
  const type = (file.type || '').toLowerCase().split(';')[0].trim();
  if (['image/jpeg', 'image/png', 'image/webp', 'image/gif'].includes(type)) return 'image';
  if (type.startsWith('video/') || ['mp4', 'mov', 'm4v', 'webm'].includes(extension)) return 'video';
  return null;
}

/**
 * Purpose: Handles the gallery video mime operation. Read the steps in the function body to see how the operation is performed.
 * @param {*} file - Input used by this function.
 */
function galleryVideoMime(file) {
  const type = (file.type || '').toLowerCase().split(';')[0].trim();
  if (['video/mp4', 'video/webm', 'video/quicktime', 'video/x-m4v'].includes(type)) return type;
  const extension = (file.name.split('.').pop() || '').toLowerCase();
  return ({ mp4: 'video/mp4', mov: 'video/quicktime', m4v: 'video/x-m4v', webm: 'video/webm' })[extension] || 'video/mp4';
}

/**
 * Purpose: Uploads or sends the gallery object and handles the result.
 * @param {*} path - Input used by this function.
 * @param {*} file - Input used by this function.
 * @param {*} contentType - Input used by this function.
 * @param {*} onProgress - Input used by this function.
 */
async function uploadGalleryObject(path, file, contentType, onProgress) {
  if (file.size <= 6 * 1024 * 1024) {
    const { error } = await sb.storage.from(BUCKET).upload(path, file, {
      cacheControl: '31536000',
      contentType,
      upsert: false,
    });
    if (error) throw error;
    if (onProgress) onProgress(100);
    return;
  }

  const { data: authData, error: authError } = await sb.auth.getSession();
  const accessToken = authData?.session?.access_token;
  if (authError || !accessToken) throw new Error('Your session expired. Please sign in again.');

  const projectMatch = SUPABASE_URL.match(/^https:\/\/([^.]+)\.supabase\.co/);
  const endpoint = projectMatch
    ? 'https://' + projectMatch[1] + '.storage.supabase.co/storage/v1/upload/resumable'
    : SUPABASE_URL.replace(/\/$/, '') + '/storage/v1/upload/resumable';

  const { Upload } = await import('https://esm.sh/tus-js-client@4.3.1');
  await new Promise((resolve, reject) => {
    const upload = new Upload(file, {
      endpoint,
      retryDelays: [0, 3000, 5000, 10000, 20000],
      headers: {
        authorization: 'Bearer ' + accessToken,
        apikey: SUPABASE_KEY,
      },
      metadata: {
        bucketName: BUCKET,
        objectName: path,
        contentType,
        cacheControl: '31536000',
      },
      uploadDataDuringCreation: true,
      removeFingerprintOnSuccess: true,
      chunkSize: 6 * 1024 * 1024,
      onProgress: (bytesUploaded, bytesTotal) => {
        if (onProgress) onProgress(Math.round(bytesUploaded / Math.max(1, bytesTotal) * 100));
      },
      onError: reject,
      onSuccess: resolve,
    });
    upload.start();
  });
}

/**
 * Purpose: Handles the wait for video event operation. Read the steps in the function body to see how the operation is performed.
 * @param {*} video - Input used by this function.
 * @param {*} eventName - Input used by this function.
 * @param {*} timeoutMs - Input used by this function.
 */
async function waitForVideoEvent(video, eventName, timeoutMs) {
  return new Promise((resolve, reject) => {
    let settled = false;
    /**
     * Purpose: Handles the finish operation. Read the steps in the function body to see how the operation is performed.
     * @param {*} error - Input used by this function.
     */
    const finish = (error) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      video.removeEventListener(eventName, success);
      video.removeEventListener('error', failure);
      if (error) reject(error);
      else resolve();
    };
    /**
     * Purpose: Handles the success operation. Read the steps in the function body to see how the operation is performed.
     */
    const success = () => finish();
    /**
     * Purpose: Handles the failure operation. Read the steps in the function body to see how the operation is performed.
     */
    const failure = () => finish(new Error('Video preview could not be decoded.'));
    const timer = setTimeout(() => finish(new Error('Video preview timed out.')), timeoutMs || 8000);
    video.addEventListener(eventName, success, { once: true });
    video.addEventListener('error', failure, { once: true });
  });
}

/**
 * Purpose: Creates the video thumbnail structure or resource used by the interface.
 * @param {*} file - Input used by this function.
 */
async function createVideoThumbnail(file) {
  const video = document.createElement('video');
  const objectUrl = URL.createObjectURL(file);
  try {
    video.muted = true;
    video.playsInline = true;
    video.preload = 'metadata';
    video.src = objectUrl;
    video.load();
    await waitForVideoEvent(video, 'loadedmetadata', 10000);

    const durationSeconds = Number.isFinite(video.duration) ? Math.max(0, Math.round(video.duration)) : 0;
    if (video.duration > 0.2) {
      const seeked = waitForVideoEvent(video, 'seeked', 5000).catch(() => {});
      video.currentTime = Math.min(0.6, video.duration / 2);
      await seeked;
    }
    if (video.readyState < 2) await waitForVideoEvent(video, 'loadeddata', 5000);

    const sourceWidth = video.videoWidth || 640;
    const sourceHeight = video.videoHeight || 360;
    const scale = Math.min(1, 520 / Math.max(sourceWidth, sourceHeight));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(sourceWidth * scale));
    canvas.height = Math.max(1, Math.round(sourceHeight * scale));
    const context = canvas.getContext('2d');
    if (!context) return { blob: null, durationSeconds };
    context.drawImage(video, 0, 0, canvas.width, canvas.height);
    const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/webp', 0.68));
    return { blob, durationSeconds };
  } catch {
    return { blob: null, durationSeconds: 0 };
  } finally {
    video.pause();
    video.removeAttribute('src');
    video.load();
    URL.revokeObjectURL(objectUrl);
  }
}

/**
 * Purpose: Handles the optimize gallery image operation. Read the steps in the function body to see how the operation is performed.
 * @param {*} file - Input used by this function.
 */
async function optimizeGalleryImage(file) {
  // Keep animated GIFs intact; canvas conversion would remove their animation.
  if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) return file;
  if (typeof createImageBitmap !== 'function') return file;
  let bitmap;
  try {
    bitmap = await createImageBitmap(file);
    const longestSide = Math.max(bitmap.width, bitmap.height);
    if (longestSide <= 1800 && file.size <= 450 * 1024) return file;
    const scale = Math.min(1, 1800 / longestSide);
    const width = Math.max(1, Math.round(bitmap.width * scale));
    const height = Math.max(1, Math.round(bitmap.height * scale));
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const context = canvas.getContext('2d', { alpha: true });
    if (!context) return file;
    context.drawImage(bitmap, 0, 0, width, height);
    const optimized = await new Promise((resolve) => canvas.toBlob(resolve, 'image/webp', 0.82));
    if (!optimized || optimized.size >= file.size * 0.92) return file;
    const baseName = file.name.replace(/\.[^.]+$/, '') || 'photo';
    return new File([optimized], baseName + '.webp', {
      type: 'image/webp',
      lastModified: file.lastModified,
    });
  } catch {
    return file;
  } finally {
    bitmap?.close?.();
  }
}

/**
 * Purpose: Creates the gallery thumbnail structure or resource used by the interface.
 * @param {*} fileOrBlob - Input used by this function.
 */
async function createGalleryThumbnail(fileOrBlob) {
  if (typeof createImageBitmap !== 'function') return null;
  let bitmap;
  try {
    bitmap = await createImageBitmap(fileOrBlob);
    const maxSide = 520;
    const scale = Math.min(1, maxSide / Math.max(bitmap.width, bitmap.height));
    const width = Math.max(1, Math.round(bitmap.width * scale));
    const height = Math.max(1, Math.round(bitmap.height * scale));
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const context = canvas.getContext('2d', { alpha: true });
    if (!context) return null;
    context.drawImage(bitmap, 0, 0, width, height);
    return await new Promise((resolve) => canvas.toBlob(resolve, 'image/webp', 0.68));
  } catch {
    return null;
  } finally {
    bitmap?.close?.();
  }
}

/**
 * Purpose: Uploads gallery media and saves the corresponding metadata.
 */
async function uploadPhotos() {
  const input = $('gallery-file');
  const files = [...(input.files || [])];
  if (!files.length || !state.user) return;
  const albumId = state.selectedAlbumId;
  if (!albumId || albumId === UNASSIGNED_ALBUM_ID) return toast('Open an album before adding memories.');

  const caption = $('gallery-caption').value.trim();
  const defaultDate = $('gallery-date').value || dateISO(new Date());
  const dates = [...$('gallery-file-queue').querySelectorAll('input[data-photo-date]')];
  const button = $('gallery-upload-submit');
  const progress = $('gallery-upload-progress');
  const status = $('gallery-upload-status');
  button.disabled = true;
  button.textContent = 'Saving…';
  progress.hidden = false;
  progress.value = 0;
  let saved = 0;
  let failed = 0;

  for (let index = 0; index < files.length; index += 1) {
    const file = files[index];
    const kind = galleryFileKind(file);
    const memoryDate = dates[index]?.value || defaultDate;
    if (!kind) {
      failed += 1;
      toast(file.name + ': choose a JPG, PNG, WEBP, GIF, MP4, MOV, M4V, or WEBM file.');
      continue;
    }
    const maxBytes = kind === 'video' ? MAX_VIDEO_BYTES : MAX_PHOTO_BYTES;
    if (file.size > maxBytes) {
      failed += 1;
      toast(file.name + ': maximum size is ' + (kind === 'video' ? '50 MB' : '12 MB') + '.');
      continue;
    }

    const unique = globalThis.crypto?.randomUUID?.() || (Date.now() + '-' + Math.random().toString(16).slice(2));
    let uploadFile = file;
    let contentType = file.type || 'image/jpeg';
    let durationSeconds = null;
    let videoPreview = null;

    if (kind === 'image') {
      uploadFile = await optimizeGalleryImage(file);
      contentType = uploadFile.type || file.type;
      status.textContent = 'Preparing photo ' + (index + 1) + ' of ' + files.length + '…';
    } else {
      contentType = galleryVideoMime(file);
      status.textContent = 'Preparing video preview ' + (index + 1) + ' of ' + files.length + '…';
      videoPreview = await createVideoThumbnail(file);
      durationSeconds = videoPreview?.durationSeconds || 0;
    }

    const extension = kind === 'video'
      ? (contentType === 'video/quicktime' ? 'mov' : contentType === 'video/x-m4v' ? 'm4v' : contentType === 'video/webm' ? 'webm' : 'mp4')
      : (uploadFile.name.split('.').pop() || 'jpg').toLowerCase().replace(/[^a-z0-9]/g, '');
    const path = state.user.id + '/' + unique + '.' + extension;

    try {
      status.textContent = 'Uploading ' + (kind === 'video' ? 'video' : 'photo') + ' ' + (index + 1) + ' of ' + files.length + '…';
      await uploadGalleryObject(path, uploadFile, contentType, (percent) => {
        status.textContent = 'Uploading ' + (kind === 'video' ? 'video' : 'photo') + ' ' +
          (index + 1) + ' of ' + files.length + ' · ' + percent + '%';
        progress.value = Math.round(((index + percent / 100) / files.length) * 100);
      });
    } catch (uploadError) {
      failed += 1;
      toast('Could not upload ' + file.name + ': ' + (uploadError.message || 'Upload failed.'));
      continue;
    }

    const { data: mediaRow, error: rowError } = await sb.from('relationship_photos').insert({
      storage_path: path,
      caption,
      photo_date: memoryDate,
      uploaded_by: state.user.id,
      album_id: albumId,
      media_type: kind,
      duration_seconds: durationSeconds,
    }).select('id').single();

    if (rowError) {
      await sb.storage.from(BUCKET).remove([path]);
      failed += 1;
      toast('Could not save ' + file.name + ': ' + rowError.message);
      continue;
    }

    const previewBlob = kind === 'video'
      ? videoPreview?.blob
      : await createGalleryThumbnail(uploadFile);
    if (previewBlob?.size) {
      const previewPath = state.user.id + '/_thumbnails/' + mediaRow.id + '-' + unique + '.webp';
      const { error: previewUploadError } = await sb.storage.from(BUCKET).upload(previewPath, previewBlob, {
        cacheControl: '31536000',
        contentType: 'image/webp',
        upsert: false,
      });
      if (!previewUploadError) {
        const { error: previewRowError } = await sb.rpc('set_photo_thumbnail', {
          p_photo_id: mediaRow.id,
          p_path: previewPath,
        });
        if (previewRowError) {
          await sb.storage.from(BUCKET).remove([previewPath]);
          toast('Memory saved, but its preview could not be registered: ' + previewRowError.message);
        }
      } else {
        toast('Memory saved, but its preview upload was skipped: ' + previewUploadError.message);
      }
    }

    saved += 1;
  }

  input.value = '';
  $('gallery-file-count').textContent = 'No files selected';
  $('gallery-file-queue').replaceChildren();
  $('gallery-file-queue').hidden = true;
  progress.hidden = true;
  status.textContent = '';
  button.disabled = true;
  button.textContent = 'Save memories';
  if (saved) {
    $('gallery-caption').value = '';
    $('gallery-upload').hidden = true;
    await loadPhotos();
    toast(saved + (saved === 1 ? ' memory saved in this album.' : ' memories saved in this album.') +
      (failed ? ' ' + failed + ' file(s) could not be saved.' : ''));
  } else {
    progress.hidden = true;
    status.textContent = failed ? 'Some files could not be saved. Check their formats and sizes, then try again.' : '';
  }
}

/**
 * Purpose: Connects the gallery controls or events to their handlers.
 */
function wireGallery() {
  $('gallery-album-create').addEventListener('click', () => openAlbumDialog());
  $('gallery-back-to-albums').addEventListener('click', showGalleryAlbumOverview);
  $('gallery-detail-edit').addEventListener('click', () => {
    const album = state.albums.find((item) => item.id === state.selectedAlbumId);
    if (album) openAlbumDialog(album);
  });
  $('gallery-add-photos').addEventListener('click', () => toggleGalleryUpload(true));
  $('gallery-upload-cancel').addEventListener('click', () => toggleGalleryUpload(false));
  $('gallery-select').addEventListener('click', () => $('gallery-file').click());
  $('gallery-file').addEventListener('change', () => {
    const files = [...$('gallery-file').files];
    const images = files.filter((file) => galleryFileKind(file) === 'image').length;
    const videos = files.filter((file) => galleryFileKind(file) === 'video').length;
    $('gallery-file-count').textContent = files.length
      ? files.length + ' selected · ' + images + ' photos · ' + videos + ' videos'
      : 'No files selected';
    $('gallery-upload-submit').disabled = !files.length;
    renderSelectedPhotoQueue();
  });
  $('gallery-date').addEventListener('change', () => {
    const date = $('gallery-date').value || dateISO(new Date());
    $('gallery-file-queue').querySelectorAll('.gallery-file-date').forEach((input) => { input.value = date; });
  });
  $('gallery-upload-submit').addEventListener('click', uploadPhotos);
  $('gallery-album-form').addEventListener('submit', saveAlbum);
  $('gallery-album-cancel').addEventListener('click', () => $('gallery-album-dialog').close());
  $('gallery-album-delete').addEventListener('click', deleteAlbum);
  $('gallery-album-dialog').addEventListener('close', () => { state.editingAlbumId = null; });
  $('gallery-caption-form').addEventListener('submit', savePhotoCaption);
  $('gallery-caption-cancel').addEventListener('click', () => {
    state.editingPhotoId = null;
    $('gallery-caption-dialog').close();
  });
  $('gallery-caption-dialog').addEventListener('close', () => { state.editingPhotoId = null; });

  document.querySelectorAll('[data-gallery-filter]').forEach((button) => {
    button.addEventListener('click', () => {
      state.galleryFilter = button.dataset.galleryFilter || 'all';
      state.galleryVisibleCount = GALLERY_PAGE_SIZE;
      document.querySelectorAll('[data-gallery-filter]').forEach((item) => {
        const active = item === button;
        item.classList.toggle('active', active);
        item.setAttribute('aria-pressed', String(active));
      });
      renderGallery();
    });
  });

  /**
   * Purpose: Handles the restart gallery batch operation. Read the steps in the function body to see how the operation is performed.
   */
  const restartGalleryBatch = () => {
    state.galleryVisibleCount = GALLERY_PAGE_SIZE;
    renderGallery();
  };
  $('gallery-search').addEventListener('input', restartGalleryBatch);
  $('gallery-year').addEventListener('change', restartGalleryBatch);
  $('gallery-month').addEventListener('change', restartGalleryBatch);
  $('gallery-load-more').addEventListener('click', () => {
    state.galleryVisibleCount += GALLERY_PAGE_SIZE;
    renderGallery();
  });
  $('gallery-lightbox-close').addEventListener('click', () => $('gallery-lightbox').close());
  $('gallery-lightbox').addEventListener('click', (event) => {
    if (event.target === $('gallery-lightbox')) $('gallery-lightbox').close();
  });
  $('gallery-lightbox').addEventListener('close', () => {
    state.lightboxRequestId += 1;
    const video = $('gallery-lightbox-video');
    video.pause();
    video.removeAttribute('src');
    video.load();
    video.hidden = true;
    $('gallery-lightbox-image').removeAttribute('src');
    $('gallery-lightbox-image').hidden = false;
  });
}

/**
 * Purpose: Converts storage bytes into a format suitable for display or storage.
 * @param {*} bytes - Input used by this function.
 */
function formatStorageBytes(bytes) {
  const value = Math.max(0, Number(bytes) || 0);
  if (value < 1024) return `${Math.round(value)} B`;
  if (value < 1024 * 1024) return `${(value / 1024).toFixed(1)} KB`;
  if (value < 1024 * 1024 * 1024) return `${(value / (1024 * 1024)).toFixed(1)} MB`;
  return `${(value / (1024 * 1024 * 1024)).toFixed(2)} GB`;
}

/**
 * Purpose: Reads storage usage information for the storage dashboard.
 */
async function loadStorageDashboard() {
  if (!state.user || state.loadingStorage) return;
  state.loadingStorage = true;
  $('storage-updated').textContent = 'Refreshing live project data…';
  try {
    const [usageResult, photosResult, videosResult, thumbnailsResult] = await Promise.all([
      sb.rpc('get_lovers_storage_usage'),
      sb.from('relationship_photos').select('id', { count: 'exact', head: true }).eq('media_type', 'image'),
      sb.from('relationship_photos').select('id', { count: 'exact', head: true }).eq('media_type', 'video'),
      sb.from('relationship_photos')
        .select('id', { count: 'exact', head: true })
        .eq('media_type', 'image')
        .not('thumbnail_path', 'is', null),
    ]);

    if (usageResult.error) {
      $('storage-updated').textContent = 'Usage data could not be loaded.';
      toast('Storage dashboard: ' + usageResult.error.message);
      return;
    }
    if (photosResult.error || videosResult.error || thumbnailsResult.error) {
      $('storage-updated').textContent = 'Storage loaded with incomplete media counts.';
      toast('Some gallery counts could not be loaded.');
    }

    state.storageUsage = usageResult.data || [];
    renderStorageDashboard(
      state.storageUsage,
      photosResult.count || 0,
      thumbnailsResult.count || 0,
      videosResult.count || 0
    );
    const hasDatabaseMetric = state.storageUsage.some((row) => row.metric_type === 'database');
    $('storage-updated').textContent = hasDatabaseMetric
      ? 'LIVE PROJECT DATA · UPDATED ' + new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
      : 'Storage loaded · database usage unavailable';
  } catch (error) {
    $('storage-updated').textContent = 'Usage data could not be loaded.';
    toast('Storage dashboard: ' + (error?.message || 'Please try refreshing.'));
  } finally {
    state.loadingStorage = false;
  }
}

/**
 * Purpose: Displays the storage usage information in the dashboard.
 * @param {*} rows - Input used by this function.
 * @param {*} photoCount - Input used by this function.
 * @param {*} thumbnailCount - Input used by this function.
 * @param {*} videoCount - Input used by this function.
 */
function renderStorageDashboard(rows, photoCount, thumbnailCount, videoCount) {
  const metrics = Array.isArray(rows) ? rows : [];
  const database = metrics.find((row) => row.metric_type === 'database');
  const categories = metrics.filter((row) => row.metric_type === 'storage');
  const storageBytes = categories.reduce((total, row) => total + Number(row.bytes || 0), 0);
  const storageFiles = categories.reduce((total, row) => total + Number(row.file_count || 0), 0);
  const databaseBytes = Number(database?.bytes || 0);
  const dbPercent = Math.min(100, databaseBytes / STORAGE_LIMITS.database * 100);
  const storagePercent = Math.min(100, storageBytes / STORAGE_LIMITS.storage * 100);
  const available = Math.max(0, STORAGE_LIMITS.storage - storageBytes);

  $('storage-total-used').textContent = formatStorageBytes(storageBytes);
  $('storage-total-limit').textContent = 'of ' + formatStorageBytes(STORAGE_LIMITS.storage);
  $('storage-total-available').textContent = formatStorageBytes(available) + ' available';
  $('storage-file-count').textContent = storageFiles.toLocaleString() + ' stored files';
  $('storage-ring-percent').textContent = storagePercent.toFixed(1) + '%';
  $('storage-ring').style.setProperty('--storage-progress', (storagePercent * 3.6) + 'deg');
  $('storage-ring').setAttribute('aria-valuenow', storagePercent.toFixed(1));
  $('storage-ring').setAttribute('aria-valuetext', `${storagePercent.toFixed(1)}% of shared file storage used`);
  const homeStorageBar = $('home-storage-bar');
  if (homeStorageBar) homeStorageBar.style.width = storagePercent + '%';

  $('storage-db-used').textContent = database ? formatStorageBytes(databaseBytes) : 'Unavailable';
  $('storage-db-limit').textContent = 'of ' + formatStorageBytes(STORAGE_LIMITS.database);
  $('storage-db-percent').textContent = database ? dbPercent.toFixed(1) + '% used' : 'Database usage unavailable';
  $('storage-db-bar').style.width = dbPercent + '%';

  const info = {
    'Gallery media': { source: 'Gallery photos', icon: '▧', description: 'Full-size photos and videos in your shared albums' },
    'Gallery previews': { source: 'Gallery previews', icon: '◫', description: 'Small versions that keep album browsing light' },
    'Chat images': { source: 'Chat images', icon: '▣', description: 'Pictures shared in conversations' },
    'Profile media': { source: 'Profile media', icon: '◎', description: 'Avatars, covers and profile audio' },
    'Voice recordings': { source: 'Voice recordings', icon: '♫', description: 'Saved voice recordings' },
  };
  const list = $('storage-category-list');
  list.replaceChildren();
  for (const category of Object.keys(info)) {
    const descriptor = info[category];
    const row = categories.find((item) => item.category === descriptor.source) || { bytes: 0, file_count: 0 };
    const card = document.createElement('article');
    card.className = 'storage-category-card';

    const icon = document.createElement('span');
    icon.className = 'storage-category-icon';
    icon.textContent = descriptor.icon;

    const details = document.createElement('div');
    details.className = 'storage-category-copy';
    const title = document.createElement('strong');
    title.textContent = category;
    const note = document.createElement('small');
    note.textContent = descriptor.description;
    details.append(title, note);

    const numbers = document.createElement('div');
    numbers.className = 'storage-category-numbers';
    const size = document.createElement('strong');
    size.textContent = formatStorageBytes(row.bytes);
    const count = document.createElement('small');
    count.textContent = Number(row.file_count || 0).toLocaleString() + ' files';
    numbers.append(size, count);

    const bar = document.createElement('span');
    bar.className = 'storage-category-bar';
    const fill = document.createElement('i');
    fill.style.width = storageBytes ? Math.min(100, Number(row.bytes || 0) / storageBytes * 100) + '%' : '0%';
    bar.append(fill);
    card.append(icon, details, numbers, bar);
    list.append(card);
  }

  const ready = Math.min(photoCount, thumbnailCount);
  const pending = Math.max(0, photoCount - ready);
  $('storage-photo-count').textContent = photoCount.toLocaleString() + ' photos';
  $('storage-video-count').textContent = videoCount.toLocaleString() + ' videos';
  $('storage-preview-count').textContent = ready.toLocaleString() + ' / ' + photoCount.toLocaleString() + ' previews ready';
  $('storage-pending-count').textContent = pending
    ? pending.toLocaleString() + ' photos still need previews'
    : 'All photo previews are ready';
  $('storage-optimize-button').disabled = pending === 0 || Boolean(state.thumbnailJob);
  $('storage-optimize-button').textContent = pending
    ? 'GENERATE ' + pending.toLocaleString() + ' IMAGE PREVIEWS'
    : 'ALL PHOTO PREVIEWS READY';
}

/**
 * Purpose: Handles the optimize existing gallery photos operation. Read the steps in the function body to see how the operation is performed.
 */
async function optimizeExistingGalleryPhotos() {
  if (!state.user || state.thumbnailJob) return;
  const photosResult = await sb.from('relationship_photos')
    .select('id, storage_path, thumbnail_path').eq('media_type', 'image').order('created_at', { ascending: true });
  if (photosResult.error) {
    toast(`Couldn't prepare gallery optimization: ${photosResult.error.message}`);
    return;
  }

  const pending = (photosResult.data || []).filter((photo) => !photo.thumbnail_path);
  if (!pending.length) {
    toast('All gallery photos already have lightweight previews.');
    await loadStorageDashboard();
    return;
  }

  const job = { cancelled: false };
  state.thumbnailJob = job;
  $('storage-optimize-button').disabled = true;
  $('storage-stop-optimization').hidden = false;
  $('storage-optimization-progress').hidden = false;
  $('storage-optimization-progress').value = 0;

  let completed = 0;
  let failed = 0;
  for (let index = 0; index < pending.length; index += 1) {
    if (job.cancelled) break;
    const photo = pending[index];
    $('storage-optimization-status').textContent = `Preparing preview ${index + 1} of ${pending.length}…`;

    const { data: original, error: downloadError } = await sb.storage.from(BUCKET).download(photo.storage_path);
    if (downloadError || !original) {
      failed += 1;
    } else {
      const previewBlob = await createGalleryThumbnail(original);
      if (!previewBlob?.size) {
        failed += 1;
      } else {
        const random = globalThis.crypto?.randomUUID?.() || `${Date.now()}-${Math.random().toString(16).slice(2)}`;
        const previewPath = `${state.user.id}/_thumbnails/${photo.id}-${random}.webp`;
        const { error: uploadError } = await sb.storage.from(BUCKET).upload(previewPath, previewBlob, {
          cacheControl: '31536000', contentType: 'image/webp', upsert: false,
        });
        if (uploadError) {
          failed += 1;
        } else {
          const { error: rowError } = await sb.rpc('set_photo_thumbnail', {
            p_photo_id: photo.id, p_path: previewPath,
          });
          if (rowError) {
            await sb.storage.from(BUCKET).remove([previewPath]);
            failed += 1;
          } else {
            completed += 1;
          }
        }
      }
    }

    $('storage-optimization-progress').value = Math.round((index + 1) / pending.length * 100);
    $('storage-optimization-status').textContent =
      `${index + 1} of ${pending.length} checked · ${completed} ready · ${failed} skipped`;
    await new Promise((resolve) => setTimeout(resolve, 0));
  }

  const wasCancelled = job.cancelled;
  state.thumbnailJob = null;
  $('storage-stop-optimization').hidden = true;
  $('storage-optimize-button').disabled = false;
  await loadStorageDashboard();
  if (state.page === 'gallery') await loadPhotos();

  $('storage-optimization-status').textContent = wasCancelled
    ? `Paused · ${completed} previews created. Your originals are untouched.`
    : `Finished · ${completed} previews created, ${failed} skipped. Your originals are untouched.`;
  toast(wasCancelled ? 'Gallery preview generation paused.' : 'Gallery previews generated.');
}

/**
 * Purpose: Connects the storage dashboard controls or events to their handlers.
 */
function wireStorageDashboard() {
  $('storage-refresh')?.addEventListener('click', loadStorageDashboard);
  $('storage-optimize-button')?.addEventListener('click', optimizeExistingGalleryPhotos);
  $('storage-stop-optimization')?.addEventListener('click', () => {
    if (state.thumbnailJob) {
      state.thumbnailJob.cancelled = true;
      $('storage-optimization-status').textContent = 'Pausing after the current photo…';
    }
  });
}

/* ----------------------------- Shared notes ----------------------------- */
async function loadNotes() {
  if (!state.user) return;
  const { data, error } = await sb.from('relationship_notes').select('*')
    .order('updated_at', { ascending: false });
  if (error) {
    toast(`Shared notes: ${error.message}`);
    return;
  }
  state.notes = data || [];
  renderNotes();
}

/**
 * Purpose: Displays the shared notes list.
 */
function renderNotes() {
  const list = $('notes-list');
  if (!list) return;
  list.replaceChildren();
  if (!state.notes.length) {
    list.append(makeEmpty('Your shared notebook is empty. Add your first note.'));
    return;
  }

  for (const note of state.notes) {
    const card = document.createElement('article');
    card.className = 'shared-note-card';
    const head = document.createElement('div');
    head.className = 'shared-note-head';
    const copy = document.createElement('div');
    copy.className = 'shared-note-copy';
    const title = document.createElement('h3');
    title.textContent = note.title;
    const meta = document.createElement('span');
    meta.className = 'shared-note-meta';
    const editorName = state.names.get(note.updated_by) || 'One of you';
    const updated = new Date(note.updated_at).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' });
    meta.textContent = `Updated by ${editorName} · ${updated}`;
    copy.append(title, meta);
    const actions = document.createElement('div');
    actions.className = 'shared-note-actions';
    const edit = document.createElement('button');
    edit.type = 'button';
    edit.className = 'space-button secondary';
    edit.textContent = 'Edit';
    edit.addEventListener('click', () => openNoteEditor(note));
    const remove = document.createElement('button');
    remove.type = 'button';
    remove.className = 'space-button danger';
    remove.textContent = 'Delete';
    remove.addEventListener('click', () => deleteNote(note.id));
    actions.append(edit, remove);
    head.append(copy, actions);
    const content = document.createElement('p');
    content.className = 'shared-note-content';
    content.textContent = note.content || 'This note is empty.';
    card.append(head, content);
    list.append(card);
  }
}

/**
 * Purpose: Opens or displays the note editor view and prepares the data it needs.
 */
function openNoteEditor(note = null) {
  state.editingNoteId = note?.id || null;
  $('note-dialog-title').textContent = note ? 'Edit shared note' : 'New shared note';
  $('note-title').value = note?.title || '';
  $('note-content').value = note?.content || '';
  $('note-dialog').showModal();
  $('note-title').focus();
}

/**
 * Purpose: Validates and saves the note data.
 * @param {*} event - Input used by this function.
 */
async function saveNote(event) {
  event.preventDefault();
  if (!state.user) return;
  const title = $('note-title').value.trim();
  const content = $('note-content').value;
  if (!title) return;
  const now = new Date().toISOString();
  const payload = { title, content, updated_by: state.user.id, updated_at: now };

  let result;
  if (state.editingNoteId) {
    result = await sb.from('relationship_notes').update(payload)
      .eq('id', state.editingNoteId).select().single();
  } else {
    result = await sb.from('relationship_notes').insert({
      ...payload,
      created_by: state.user.id,
      created_at: now,
    }).select().single();
  }
  if (result.error) {
    toast(`Couldn't save note: ${result.error.message}`);
    return;
  }
  const note = result.data;
  state.notes = [note, ...state.notes.filter((item) => item.id !== note.id)]
    .sort((a, b) => b.updated_at.localeCompare(a.updated_at));
  $('note-dialog').close();
  state.editingNoteId = null;
  renderNotes();
  toast('Shared note saved.');
}

/**
 * Purpose: Deletes or removes the selected note.
 * @param {*} id - Input used by this function.
 */
async function deleteNote(id) {
  const note = state.notes.find((item) => item.id === id);
  if (!note || !confirm(`Delete "${note.title}" from the shared notebook?`)) return;
  const { error } = await sb.from('relationship_notes').delete().eq('id', id);
  if (error) return toast(`Couldn't delete note: ${error.message}`);
  state.notes = state.notes.filter((item) => item.id !== id);
  renderNotes();
  toast('Shared note deleted.');
}

/**
 * Purpose: Connects the notes controls or events to their handlers.
 */
function wireNotes() {
  $('note-add').addEventListener('click', () => openNoteEditor());
  $('note-form').addEventListener('submit', saveNote);
  $('note-cancel').addEventListener('click', () => $('note-dialog').close());
  $('note-dialog').addEventListener('close', () => { state.editingNoteId = null; });
}

/* ----------------------------- Saved messages ----------------------------- */
async function loadSavedMessages() {
  if (!state.user) return;
  $('saved-message-count').textContent = 'Loading saved messages…';
  // Saved messages are stored per user inside messages.saved_by.
  const me = state.user.id;
  const { data: savedMessages, error } = await sb.from('messages')
    .select('id,sender_id,receiver_id,kind,body,created_at,deleted_at,saved_by')
    .contains('saved_by', { [me]: {} });
  const saved = (savedMessages || []).map((msg) => ({
    id: msg.id,
    message_id: msg.id,
    pinned: Boolean(msg.saved_by?.[me]?.pinned),
    created_at: msg.saved_by?.[me]?.saved_at || msg.created_at,
    message: msg,
  }));
  if (error) {
    $('saved-message-count').textContent = 'Saved messages could not be loaded.';
    toast(`Saved messages: ${error.message}`);
    return;
  }
  if (!saved?.length) {
    state.savedMessages = [];
    renderSavedMessages();
    return;
  }
  state.savedMessages = saved
    .filter((item) => item.message && !item.message.deleted_at)
    .sort((a, b) => Number(b.pinned) - Number(a.pinned) || b.created_at.localeCompare(a.created_at));
  renderSavedMessages();
}

/**
 * Purpose: Displays saved messages and their pin state.
 */
function renderSavedMessages() {
  const list = $('saved-message-list');
  if (!list) return;
  list.replaceChildren();
  const totalPinned = state.savedMessages.filter((item) => item.pinned).length;
  $('saved-message-count').textContent = `${state.savedMessages.length} saved · ${totalPinned} pinned`;
  if (!state.savedMessages.length) {
    list.append(makeEmpty('Nothing saved yet. Open a message menu and choose Save message.'));
    return;
  }

  for (const saved of state.savedMessages) {
    const m = saved.message;
    const peerId = m.sender_id === state.user.id ? m.receiver_id : m.sender_id;
    const senderName = state.names.get(m.sender_id) || 'One of you';
    const card = document.createElement('article');
    card.className = 'saved-message-card';
    const top = document.createElement('div');
    top.className = 'saved-message-top';
    const copy = document.createElement('div');
    copy.className = 'saved-message-copy';
    const label = document.createElement('span');
    label.className = 'saved-message-label';
    label.textContent = saved.pinned ? 'Pinned message' : 'Saved message';
    const title = document.createElement('strong');
    title.textContent = `${senderName} · ${new Date(m.created_at).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' })}`;
    const detail = document.createElement('p');
    detail.textContent = m.kind === 'text' ? (m.body || '') :
      m.kind === 'image' ? '📷 Photo message' :
      m.kind === 'audio' ? '🎙 Voice message' : 'Sticker message';
    copy.append(label, title, detail);
    const actions = document.createElement('div');
    actions.className = 'saved-message-actions';
    const open = document.createElement('button');
    open.type = 'button';
    open.className = 'space-button secondary';
    open.textContent = 'Open in chat';
    open.addEventListener('click', () => window.dispatchEvent(new CustomEvent('lovers:open-message', {
      detail: { messageId: m.id, peerId },
    })));
    const pin = document.createElement('button');
    pin.type = 'button';
    pin.className = 'space-button ghost';
    pin.textContent = saved.pinned ? 'Unpin' : 'Pin';
    pin.addEventListener('click', () => toggleSavedPin(saved));
    const remove = document.createElement('button');
    remove.type = 'button';
    remove.className = 'space-button danger';
    remove.textContent = 'Remove';
    remove.addEventListener('click', () => removeSavedMessage(saved));
    actions.append(open, pin, remove);
    top.append(copy, actions);
    card.append(top);
    list.append(card);
  }
}

/**
 * Purpose: Changes the saved pin between its available states.
 * @param {*} saved - Input used by this function.
 */
async function toggleSavedPin(saved) {
  const { error } = await sb.rpc('set_message_saved', {
    p_message_id: saved.message_id, p_saved: true, p_pinned: !saved.pinned,
  });
  if (error) return toast(`Couldn't update pin: ${error.message}`);
  await loadSavedMessages();
  window.dispatchEvent(new CustomEvent('lovers:saved-changed'));
}

/**
 * Purpose: Deletes or removes the selected saved message.
 * @param {*} saved - Input used by this function.
 */
async function removeSavedMessage(saved) {
  const { error } = await sb.rpc('set_message_saved', {
    p_message_id: saved.message_id, p_saved: false, p_pinned: false,
  });
  if (error) return toast(`Couldn't remove saved message: ${error.message}`);
  state.savedMessages = state.savedMessages.filter((item) => item.id !== saved.id);
  renderSavedMessages();
  window.dispatchEvent(new CustomEvent('lovers:saved-changed'));
}

/* ----------------------------- Global search ----------------------------- */
async function runGlobalSearch(event) {
  event?.preventDefault();
  if (!state.user) return;
  const term = $('global-search-input').value.trim().slice(0, 100);
  const kind = $('global-search-kind').value;
  const resultsNode = $('global-search-results');
  resultsNode.replaceChildren();
  if (!term) {
    $('global-search-count').textContent = 'Type something to search.';
    return;
  }

  $('global-search-count').textContent = 'Searching…';
  const pattern = `%${term}%`;
  const jobs = [];
  /**
   * Purpose: Handles the add operation. Read the steps in the function body to see how the operation is performed.
   * @param {*} type - Input used by this function.
   * @param {*} table - Input used by this function.
   * @param {*} query - Input used by this function.
   */
  const add = (type, table, query) => jobs.push(
    query.then(({ data, error }) => {
      if (error) throw new Error(`${table}: ${error.message}`);
      (data || []).forEach((row) => state.searchResults.push({ type, row }));
    }).catch((error) => state.searchErrors.push(error.message))
  );
  state.searchResults = [];
  state.searchErrors = [];

  if (kind === 'all' || kind === 'messages') {
    add('message', 'messages', sb.from('messages')
      .select('id,sender_id,receiver_id,kind,body,created_at')
      .is('deleted_at', null).ilike('body', pattern)
      .order('created_at', { ascending: false }).limit(12));
  }
  if (kind === 'all' || kind === 'people') {
    add('profile', 'profiles', sb.from('profiles')
      .select('id,display_name,username')
      .neq('id', state.user.id).ilike('display_name', pattern)
      .order('display_name', { ascending: true }).limit(10));
    add('profile', 'profiles', sb.from('profiles')
      .select('id,display_name,username')
      .neq('id', state.user.id).ilike('username', pattern)
      .order('username', { ascending: true }).limit(10));
  }
  if (kind === 'all' || kind === 'photos') {
    add('photo', 'photos', sb.from('relationship_photos')
      .select('id,caption,photo_date,uploaded_by')
      .ilike('caption', pattern).order('photo_date', { ascending: false }).limit(8));
  }
  if (kind === 'all' || kind === 'notes') {
    add('note-title', 'notes', sb.from('relationship_notes')
      .select('id,title,content,updated_at,updated_by')
      .ilike('title', pattern).order('updated_at', { ascending: false }).limit(8));
    add('note-content', 'notes', sb.from('relationship_notes')
      .select('id,title,content,updated_at,updated_by')
      .ilike('content', pattern).order('updated_at', { ascending: false }).limit(8));
  }
  if (kind === 'all' || kind === 'dates') {
    add('date-title', 'calendar', sb.from('relationship_events')
      .select('id,title,description,event_date')
      .eq('kind', 'event')
      .ilike('title', pattern).order('event_date', { ascending: false }).limit(8));
    add('date-description', 'calendar', sb.from('relationship_events')
      .select('id,title,description,event_date')
      .eq('kind', 'event')
      .ilike('description', pattern).order('event_date', { ascending: false }).limit(8));
  }

  await Promise.all(jobs);
  const unique = new Map();
  for (const result of state.searchResults) {
    const id = result.row.id;
    const key = `${result.type.startsWith('note') ? 'note' : result.type.startsWith('date') ? 'date' : result.type}:${id}`;
    if (!unique.has(key)) unique.set(key, result);
  }
  state.searchResults = [...unique.values()];
  renderGlobalSearch(term);
}

/**
 * Purpose: Builds or updates the global search interface using the latest data.
 * @param {*} term - Input used by this function.
 */
function renderGlobalSearch(term) {
  const list = $('global-search-results');
  list.replaceChildren();
  $('global-search-count').textContent = `${state.searchResults.length} result${state.searchResults.length === 1 ? '' : 's'} for “${term}”`;
  if (!state.searchResults.length) {
    list.append(makeEmpty(state.searchErrors.length
      ? 'Some sections could not be searched. Check the notification above.'
      : 'No matches found. Try another word or category.'));
    return;
  }

  const labels = {
    message: 'MESSAGE',
    photo: 'PHOTO CAPTION',
    'note-title': 'SHARED NOTE',
    'note-content': 'SHARED NOTE',
    'date-title': 'CALENDAR DATE',
    'date-description': 'CALENDAR DATE',
    profile: 'PERSON',
  };
  /**
   * Purpose: Handles the detail for operation. Read the steps in the function body to see how the operation is performed.
   * @param {*} type - Input used by this function.
   * @param {*} row - Input used by this function.
   */
  const detailFor = (type, row) => {
    if (type === 'message') return row.kind === 'text' ? row.body : row.kind === 'image' ? 'Photo message' : row.kind === 'audio' ? 'Voice message' : 'Sticker message';
    if (type === 'photo') return row.caption || 'Saved photo';
    if (type === 'profile') return `@${row.username || ''}`;
    if (type.startsWith('note')) return row.content || 'Shared note';
    if (type.startsWith('date')) return row.description || 'Calendar date';
    return row.title;
  };

  for (const result of state.searchResults) {
    const { type, row } = result;
    const card = document.createElement('article');
    card.className = 'tool-result';
    const copy = document.createElement('div');
    copy.className = 'tool-result-copy';
    const label = document.createElement('span');
    label.className = 'tool-result-kind';
    label.textContent = labels[type] || type.toUpperCase();
    const title = document.createElement('strong');
    title.textContent = type === 'message'
      ? (row.kind === 'text' ? (row.body || 'Message').slice(0, 100) : detailFor(type, row))
      : type === 'photo' ? (row.caption || 'Saved photo')
      : type.startsWith('note') ? row.title
      : type.startsWith('date') ? row.title
      : type === 'profile' ? (row.display_name || row.username || 'Person')
      : row.title;
    const detail = document.createElement('p');
    detail.textContent = type === 'message' ? `${state.names.get(row.sender_id) || 'One of you'} · ${new Date(row.created_at).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' })}`
      : type === 'photo' ? formatDate(row.photo_date)
      : type.startsWith('note') ? `Updated ${new Date(row.updated_at).toLocaleDateString()}`
      : type.startsWith('date') ? formatDate(row.event_date)
      : type === 'profile' ? `@${row.username || ''}`
      : '';
    const meta = document.createElement('small');
    meta.textContent = detailFor(type, row).slice(0, 220);
    copy.append(label, title, detail, meta);
    const open = document.createElement('button');
    open.type = 'button';
    open.className = 'space-button secondary';
    open.textContent = 'Open';
    open.addEventListener('click', () => {
      if (type === 'message') {
        const peerId = row.sender_id === state.user.id ? row.receiver_id : row.sender_id;
        window.dispatchEvent(new CustomEvent('lovers:open-message', { detail: { messageId: row.id, peerId } }));
      } else if (type === 'photo') showPage('gallery');
      else if (type.startsWith('note')) showPage('notes');
      else if (type.startsWith('date')) showPage('calendar');
      else if (type === 'profile') window.dispatchEvent(new CustomEvent('lovers:open-conversation', { detail: { peerId: row.id } }));
      else showPage('tasks');
    });
    card.append(copy, open);
    list.append(card);
  }
  if (state.searchErrors.length) {
    const warning = document.createElement('p');
    warning.className = 'space-muted';
    warning.textContent = `Some sections were not searched: ${[...new Set(state.searchErrors)].join(' · ')}`;
    list.append(warning);
  }
}

/**
 * Purpose: Connects the search controls or events to their handlers.
 */
function wireSearch() {
  $('global-search-form').addEventListener('submit', runGlobalSearch);
  $('global-search-clear').addEventListener('click', () => {
    $('global-search-input').value = '';
    $('global-search-results').replaceChildren();
    $('global-search-count').textContent = 'Search results will appear here.';
    $('global-search-input').focus();
  });
}

/* ----------------------------- Private data export ----------------------------- */
const EXPORT_CATEGORIES = [
  {
    id: 'account',
    label: 'Account & profiles',
    tables: [
      // push_subscriptions holds private device keys, so it is deliberately not exported.
      { name: 'profiles', keys: ['id'], columns: 'id,username,display_name,bio,avatar_path,song_path,song_title,last_seen,created_at,relationship_id,member_since' },
    ],
    files: [{ table: 'profiles', bucket: PROFILE_BUCKET, columns: ['avatar_path', 'song_path'] }],
  },
  {
    id: 'chat',
    label: 'Chats & messages',
    tables: [
      { name: 'messages', keys: ['id'], dateColumn: 'created_at', dateType: 'timestamp' },
      { name: 'reactions', keys: ['message_id', 'user_id'], dateColumn: 'created_at', dateType: 'timestamp' },
    ],
    files: [{ table: 'messages', bucket: IMAGE_BUCKET, columns: ['image_path'] }],
  },
  {
    id: 'calendar',
    label: 'Calendar & Bucket List',
    tables: [
      { name: 'relationship_events', label: 'relationship_events', filter: { kind: 'event' }, keys: ['id'], dateColumn: 'event_date', dateType: 'date' },
      { name: 'relationship_events', label: 'bucket_list', filter: { kind: 'bucket_list' }, keys: ['id'], dateColumn: 'created_at', dateType: 'timestamp' },
    ],
    files: [],
  },
  {
    id: 'gallery',
    label: 'Memory gallery',
    tables: [
      { name: 'relationship_photo_albums', keys: ['id'] },
      { name: 'relationship_photos', keys: ['id'], dateColumn: 'photo_date', dateType: 'date' },
    ],
    files: [{ table: 'relationship_photos', bucket: BUCKET, columns: ['storage_path'] }],
  },
  {
    id: 'voice',
    label: 'Voice library',
    tables: [
      { name: 'relationship_voice_records', keys: ['id'], dateColumn: 'voice_date', dateType: 'date' },
    ],
    files: [{ table: 'relationship_voice_records', bucket: 'relationship-voice', columns: ['storage_path'] }],
  },
  {
    id: 'notes',
    label: 'Shared notes',
    tables: [
      { name: 'relationship_notes', keys: ['id'], dateColumn: 'created_at', dateType: 'timestamp' },
    ],
    files: [],
  },
  {
    id: 'saved',
    label: 'Saved messages',
    tables: [
      { name: 'messages', label: 'saved_messages', savedOnly: true, keys: ['id'] },
    ],
    files: [],
  },
  {
    id: 'stickers',
    label: 'Custom stickers',
    tables: [
      { name: 'custom_stickers', keys: ['id'], dateColumn: 'created_at', dateType: 'timestamp' },
    ],
    files: [{ table: 'custom_stickers', bucket: PROFILE_BUCKET, columns: ['path'] }],
  },
];

/**
 * Purpose: Handles the export date boundary operation. Read the steps in the function body to see how the operation is performed.
 * @param {*} value - Input used by this function.
 * @param {*} endOfDay - Input used by this function.
 */
function exportDateBoundary(value, endOfDay) {
  if (!value) return null;
  const localDateTime = value + (endOfDay ? 'T23:59:59.999' : 'T00:00:00');
  const parsed = new Date(localDateTime);
  if (Number.isNaN(parsed.getTime())) throw new Error('Please choose valid dates.');
  return parsed.toISOString();
}

/**
 * Purpose: Handles the export table rows operation. Read the steps in the function body to see how the operation is performed.
 * @param {*} table - Input used by this function.
 * @param {*} range - Input used by this function.
 */
async function exportTableRows(table, range) {
  if (table.savedOnly) return exportMySavedMessageRows(range);
  const rows = [];
  const pageSize = 500;
  for (let offset = 0; ; offset += pageSize) {
    let query = sb.from(table.name).select(table.columns || '*');
    for (const [column, value] of Object.entries(table.filter || {})) query = query.eq(column, value);

    if (table.dateColumn && range.from) {
      const fromValue = table.dateType === 'date' ? range.from : exportDateBoundary(range.from, false);
      query = query.gte(table.dateColumn, fromValue);
    }
    if (table.dateColumn && range.to) {
      const toValue = table.dateType === 'date' ? range.to : exportDateBoundary(range.to, true);
      query = query.lte(table.dateColumn, toValue);
    }

    for (const key of table.keys) query = query.order(key, { ascending: true });
    const { data, error } = await query.range(offset, offset + pageSize - 1);
    if (error) throw new Error(table.name + ': ' + error.message);
    rows.push(...(data || []));
    if (!data || data.length < pageSize) break;
  }
  return rows;
}

/**
 * Purpose: Sets or marks export status in the application state or database.
 * @param {*} percent - Input used by this function.
 * @param {*} message - Input used by this function.
 */
function setExportStatus(percent, message) {
  const bar = $('export-progress');
  const status = $('export-status');
  if (bar) {
    bar.hidden = false;
    bar.value = Math.max(0, Math.min(100, percent));
  }
  if (status) status.textContent = message;
}

/**
 * Purpose: Updates or synchronizes export selection with the latest state.
 */
function refreshExportSelection() {
  const choices = [...document.querySelectorAll('input[name="export-category"]')];
  const selected = choices.filter((choice) => choice.checked).length;
  const selectAll = $('export-select-all');
  if (selectAll) {
    selectAll.checked = selected === choices.length;
    selectAll.indeterminate = selected > 0 && selected < choices.length;
  }
  const count = $('export-selection-count');
  if (count) count.textContent = selected + ' section' + (selected === 1 ? '' : 's') + ' selected';
}

/**
 * Purpose: Handles the add export media request operation. Read the steps in the function body to see how the operation is performed.
 * @param {*} list - Input used by this function.
 * @param {*} seen - Input used by this function.
 * @param {*} bucket - Input used by this function.
 * @param {*} rawPath - Input used by this function.
 */
function addExportMediaRequest(list, seen, bucket, rawPath) {
  if (typeof rawPath !== 'string' || !rawPath.trim()) return;
  const path = rawPath.trim().replace(/^\/+/, '');
  if (!path || path.split('/').some((part) => part === '..' || part === '.')) return;
  const key = bucket + '\u0000' + path;
  if (seen.has(key)) return;
  seen.add(key);
  list.push({ bucket, path });
}

/**
 * Purpose: Handles the export saved message details operation. Read the steps in the function body to see how the operation is performed.
 * @param {*} savedRows - Input used by this function.
 * @param {*} db - Input used by this function.
 * @param {*} report - Input used by this function.
 */
/** Saved messages for the signed-in user only, read from messages.saved_by. */
async function exportMySavedMessageRows(range) {
  const me = state.user.id;
  const rows = [];
  const pageSize = 500;
  for (let offset = 0; ; offset += pageSize) {
    const { data, error } = await sb.from('messages').select('id,saved_by')
      .contains('saved_by', { [me]: {} }).order('id', { ascending: true }).range(offset, offset + pageSize - 1);
    if (error) throw new Error('saved_messages: ' + error.message);
    for (const row of data || []) {
      const entry = row.saved_by?.[me] || {};
      rows.push({ message_id: row.id, pinned: Boolean(entry.pinned), created_at: entry.saved_at || null });
    }
    if (!data || data.length < pageSize) break;
  }
  const from = range?.from ? exportDateBoundary(range.from, false) : null;
  const to = range?.to ? exportDateBoundary(range.to, true) : null;
  return rows.filter((row) => (!from || !row.created_at || row.created_at >= from) && (!to || !row.created_at || row.created_at <= to));
}

async function exportSavedMessageDetails(savedRows, db, report) {
  const ids = [...new Set((savedRows || []).map((row) => row.message_id).filter((id) => id !== null && id !== undefined))];
  const details = [];
  for (let offset = 0; offset < ids.length; offset += 200) {
    const batch = ids.slice(offset, offset + 200);
    const { data, error } = await sb.from('messages').select('*').in('id', batch);
    if (error) throw new Error('Saved message details: ' + error.message);
    details.push(...(data || []));
  }
  db.file('saved-message-details.json', JSON.stringify(details, null, 2));
  report.tables['saved-message-details'] = details.length;
  return details;
}

/**
 * Purpose: Builds and downloads the selected data export.
 * @param {*} event - Input used by this function.
 */
async function downloadLoversExport(event) {
  event?.preventDefault();
  if (state.exporting || !state.user) return;

  const selectedIds = [...document.querySelectorAll('input[name="export-category"]:checked')].map((box) => box.value);
  const selected = EXPORT_CATEGORIES.filter((category) => selectedIds.includes(category.id));
  const from = $('export-from')?.value || '';
  const to = $('export-to')?.value || '';

  if (!selected.length) {
    setExportStatus(0, 'Choose at least one section to export.');
    return;
  }
  if (from && to && from > to) {
    setExportStatus(0, 'The From date must be the same as or earlier than the To date.');
    return;
  }

  state.exporting = true;
  const button = $('export-data-btn');
  if (button) {
    button.disabled = true;
    button.textContent = 'Preparing your ZIP…';
  }
  if ($('export-progress')) $('export-progress').value = 0;
  setExportStatus(1, 'Preparing your private export on this device…');

  try {
    const loaded = await import('https://cdn.jsdelivr.net/npm/jszip@3.10.1/+esm');
    const JSZip = loaded.default || loaded;
    const zip = new JSZip();
    const db = zip.folder('database');
    const range = { from: from || null, to: to || null };
    const report = {
      exportedAt: new Date().toISOString(),
      requestedBy: state.user.id,
      categories: selected.map((category) => category.label),
      dateRange: range,
      tables: {},
      files: 0,
      filesByBucket: {},
      warnings: [],
    };

    const { data: authData, error: authError } = await sb.auth.getUser();
    if (authError) report.warnings.push('Account details: ' + authError.message);
    if (selectedIds.includes('account')) {
      const currentUser = authData?.user ? {
        id: authData.user.id,
        email: authData.user.email || null,
        created_at: authData.user.created_at || null,
        last_sign_in_at: authData.user.last_sign_in_at || null,
      } : { id: state.user.id };
      zip.folder('account').file('current-user.json', JSON.stringify(currentUser, null, 2));
    }

    const rowsByTable = new Map();
    const tablePlans = selected.flatMap((category) => category.tables);
    for (let index = 0; index < tablePlans.length; index += 1) {
      const table = tablePlans[index];
      const progress = 4 + Math.round(((index + 1) / Math.max(1, tablePlans.length)) * 48);
      const label = table.label || table.name;
      setExportStatus(progress, 'Exporting ' + label + '…');
      const rows = await exportTableRows(table, range);
      rowsByTable.set(label, rows);
      report.tables[label] = rows.length;
      db.file(label + '.json', JSON.stringify(rows, null, 2));
    }

    let savedMessageDetails = [];
    if (selectedIds.includes('saved')) {
      setExportStatus(55, 'Collecting the content of your saved messages…');
      savedMessageDetails = await exportSavedMessageDetails(
        rowsByTable.get('saved_messages') || [], db, report
      );
    }

    const mediaRequests = [];
    const mediaSeen = new Set();
    for (const category of selected) {
      for (const fileGroup of category.files) {
        const rows = rowsByTable.get(fileGroup.table) || [];
        for (const row of rows) {
          for (const column of fileGroup.columns) {
            addExportMediaRequest(mediaRequests, mediaSeen, fileGroup.bucket, row[column]);
          }
        }
      }
    }
    // Saved messages remain useful on their own, so include their linked image/audio attachments too.
    for (const message of savedMessageDetails) {
      addExportMediaRequest(mediaRequests, mediaSeen, IMAGE_BUCKET, message.image_path);
    }

    for (let index = 0; index < mediaRequests.length; index += 1) {
      const item = mediaRequests[index];
      setExportStatus(
        58 + Math.round(((index + 1) / Math.max(1, mediaRequests.length)) * 22),
        'Adding selected files… ' + (index + 1) + ' of ' + mediaRequests.length
      );
      const { data: blob, error } = await sb.storage.from(item.bucket).download(item.path);
      if (error) {
        report.warnings.push('File ' + item.bucket + '/' + item.path + ': ' + error.message);
        continue;
      }
      zip.file('media/' + item.bucket + '/' + item.path, blob);
      report.files += 1;
      report.filesByBucket[item.bucket] = (report.filesByBucket[item.bucket] || 0) + 1;
    }

    const dateLabel = (range.from || 'Any date') + ' to ' + (range.to || 'Any date');
    zip.file('README-EXPORT.txt', [
      'LOVERS DATA EXPORT',
      'Exported: ' + report.exportedAt,
      'Requested by user ID: ' + report.requestedBy,
      'Selected sections: ' + report.categories.join(', '),
      'Date range: ' + dateLabel,
      '',
      'DATABASE TABLES',
      ...Object.entries(report.tables).map(([name, count]) => '- ' + name + ': ' + count + ' records'),
      '',
      'PRIVATE MEDIA FILES: ' + report.files,
      '',
      'IMPORTANT',
      '- This is a personal data export, not a full Supabase project clone.',
      '- It does not contain passwords, password hashes, API keys or project secrets.',
      '- Only records allowed by the signed-in account are exported.',
      '- The date range includes both selected dates; each section uses its own record date.',
      '- Files linked to selected records are included in the media folder.',
      '- Current profile information and its linked profile media are included whenever Account & profiles is selected.',
      '- Any unreadable or missing files are listed in the export manifest.',
      '- Keep this ZIP private because it may contain conversation history and personal media.',
      '',
      'WARNINGS',
      ...(report.warnings.length ? report.warnings.map((warning) => '- ' + warning) : ['- None reported.']),
    ].join('\n'));
    zip.file('export-manifest.json', JSON.stringify(report, null, 2));

    setExportStatus(82, 'Compressing your selected data…');
    const blob = await zip.generateAsync(
      { type: 'blob', compression: 'DEFLATE', compressionOptions: { level: 3 } },
      (meta) => setExportStatus(82 + Math.round(meta.percent * 0.18), 'Building ZIP… ' + Math.round(meta.percent) + '%')
    );
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = 'Lovers-Export-' + (range.from || 'all-dates') + '-to-' + (range.to || 'all-dates') +
      '-' + new Date().toISOString().slice(0, 10) + '.zip';
    document.body.append(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 60000);

    setExportStatus(
      100,
      'Ready · ' + Object.values(report.tables).reduce((sum, count) => sum + count, 0) +
        ' records · ' + report.files + ' files. Check your Downloads folder.'
    );
  } catch (error) {
    setExportStatus(0, 'Export failed: ' + (error.message || 'Unknown error') + '. No data was deleted.');
  } finally {
    state.exporting = false;
    if (button) {
      button.disabled = false;
      button.textContent = 'Create ZIP archive';
    }
  }
}

/**
 * Purpose: Connects the data export controls or events to their handlers.
 */
function wireDataExport() {
  $('export-form')?.addEventListener('submit', downloadLoversExport);
  $('export-select-all')?.addEventListener('change', (event) => {
    document.querySelectorAll('input[name="export-category"]').forEach((box) => {
      box.checked = event.target.checked;
    });
    refreshExportSelection();
  });
  document.querySelectorAll('input[name="export-category"]').forEach((box) => {
    box.addEventListener('change', refreshExportSelection);
  });
  refreshExportSelection();
}

/* ----------------------------- Startup ----------------------------- */
function wireAll() {
  wireNavigation();
  wireCalendar();
  wireTasks();
  wireGallery();
  wireVoices();
  wireNotes();
  wireSearch();
  wireDataExport();
  wireStorageDashboard();
  window.addEventListener('lovers:show-chat', () => showPage('chat'));
  window.addEventListener('lovers:saved-changed', () => {
    if (state.page === 'saved') loadSavedMessages();
  });
  window.addEventListener('lovers:show-saved', () => showPage('saved'));
}

wireAll();
startAuth();

