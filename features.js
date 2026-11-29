import { createClient } from 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/+esm';
import { SUPABASE_URL, SUPABASE_KEY, IMAGE_BUCKET, PROFILE_BUCKET } from './config.js';

const BUCKET = 'relationship-gallery';
const MAX_PHOTO_BYTES = 12 * 1024 * 1024;
const MAX_VIDEO_BYTES = 50 * 1024 * 1024;
const GALLERY_PAGE_SIZE = 4;
const $ = (id) => document.getElementById(id);
const sb = window.__loversSupabase || createClient(SUPABASE_URL, SUPABASE_KEY);

const state = {
  user: null,
  page: 'chat',
  month: new Date(new Date().getFullYear(), new Date().getMonth(), 1),
  selectedDate: dateISO(new Date()),
  events: [],
  tasks: [],
  photos: [],
  albums: [],
  selectedAlbumId: null,
  galleryVisibleCount: GALLERY_PAGE_SIZE,
  galleryFilter: 'all',
  galleryImageObserver: null,
  lightboxRequestId: 0,
  loadingStorage: false,
  storageUsage: [],
  thumbnailJob: null,
  editingAlbumId: null,
  editingPhotoId: null,
  voices: [],
  voiceUrls: new Map(),
  names: new Map(),
  milestones: [],
  timelineItems: [],
  ideas: [],
  checkins: [],
  notes: [],
  savedMessages: [],
  searchResults: [],
  searchErrors: [],
  editingNoteId: null,
  selectedIdeaId: null,
  selectedMood: 'good',
  selectedEnergy: 3,
  searchReturnPage: 'home',
  exporting: false,
  channel: null,
  timer: null,
  refreshTimer: null,
  loadingPhotos: false,
  signedUrls: new Map(),
};

const icons = {
  home: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="m3 10 9-7 9 7v10a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z"/></svg>',
  calendar: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="5" width="18" height="16" rx="2"/><path d="M16 3v4M8 3v4M3 10h18"/></svg>',
  gallery: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="3" width="18" height="18" rx="3"/><circle cx="8.5" cy="8.5" r="1.5"/><path d="m21 15-5-5L5 21"/></svg>',
  tasks: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="4" y="3" width="16" height="18" rx="2"/><path d="m8 9 1.5 1.5L12 8M14 9h2M8 16l1.5 1.5L12 15M14 16h2"/></svg>',
  chat: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M20 11.5a7.5 7.5 0 0 1-7.5 7.5H5l-1-4.5A7.5 7.5 0 1 1 20 11.5Z"/><path d="M8 11h8M8 14h5"/></svg>',
  plus: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M12 5v14M5 12h14"/></svg>',
  trash: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M4 7h16M10 11v6M14 11v6M6 7l1 12h10l1-12M9 7V4h6v3"/></svg>',
  edit: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="m14 5 5 5M4 20l4.5-1 10.8-10.8a2.1 2.1 0 0 0-3-3L5.5 16z"/><path d="M13 20h7"/></svg>',
  check: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="m5 12 4 4L19 6"/></svg>',
  left: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m15 18-6-6 6-6"/></svg>',
  right: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m9 18 6-6-6-6"/></svg>',
};

function dateISO(date) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function parseDate(value) {
  const [year, month, day] = String(value).slice(0, 10).split('-').map(Number);
  return new Date(year, month - 1, day);
}

function formatDate(value, options = { day: 'numeric', month: 'long', year: 'numeric' }) {
  return new Intl.DateTimeFormat('en-GB', options).format(parseDate(value));
}

function escapeText(value) {
  return String(value ?? '');
}

function toast(message) {
  const node = $('toast');
  if (!node) return;
  node.textContent = message;
  node.classList.add('show');
  clearTimeout(toast.timeout);
  toast.timeout = setTimeout(() => node.classList.remove('show'), 2600);
}

function setActiveNavigation(page) {
  document.querySelectorAll('[data-space]').forEach((button) => {
    const active = button.dataset.space === page;
    button.classList.toggle('active', active);
    if (active) button.setAttribute('aria-current', 'page');
    else button.removeAttribute('aria-current');
  });
  $('mobile-more-toggle')?.classList.toggle('active', ['voices', 'timeline', 'checkin', 'saved', 'notes', 'export'].includes(page));
}

const pageCopy = {
  home: ['Our little universe', 'A small place for the dates, photos, and ordinary moments you want to keep.'],
  calendar: ['Our calendar', 'Birthdays, anniversaries, and the little dates worth remembering.'],
  gallery: ['Our gallery', 'Your shared photos and videos — private, searchable, and saved with their dates.'],
  voices: ['Voice library', 'Little voice notes and messages, saved with their dates so you can hear them again.'],
  timeline: ['Our timeline', 'A growing story made from your dates, photographs, and little milestones.'],
  checkin: ['Daily check-in', 'A small daily pause to share how today is going.'],
  search: ['Search everything', 'Find messages, photo captions, notes, calendar dates and people.'],
  saved: ['Saved messages', 'Your personal shelf for messages you want to find again.'],
  notes: ['Shared notes', 'A little notebook both of you can read and update.'],
  export: ['Export your data', 'Choose the parts of Lovers you want to keep, and the dates to include.'],
  storage: ['Storage overview', 'See how much space your shared memories use and keep the gallery running smoothly.'],
};

function openGlobalSearch() {
  if (state.page !== 'search') state.searchReturnPage = state.page;
  showPage('search');
  $('global-search-input')?.focus();
}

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
  document.querySelectorAll('.space-view').forEach((view) => {
    view.hidden = view.id !== `space-${page}`;
  });
  $('space-page-title').textContent = pageCopy[page][0];
  $('space-page-subtitle').textContent = pageCopy[page][1];
  setActiveNavigation(page);

  if (page === 'calendar') renderCalendar();
  if (page === 'gallery') loadPhotos();
  if (page === 'voices') loadVoices();
  if (page === 'home') renderHome();
  if (page === 'timeline') loadTimeline();
  if (page === 'checkin') loadCheckins();
  if (page === 'saved') loadSavedMessages();
  if (page === 'notes') loadNotes();
  if (page === 'storage') loadStorageDashboard();
}

function wireNavigation() {
  document.querySelectorAll('[data-space]').forEach((button) => {
    button.addEventListener('click', () => showPage(button.dataset.space));
  });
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
}

async function loadBaseData() {
  const [eventsResult, profilesResult] = await Promise.all([
    sb.from('relationship_events').select('*').order('event_date', { ascending: true }),
    sb.from('profiles').select('id, display_name, username'),
  ]);
  if (eventsResult.error) toast(`Calendar: ${eventsResult.error.message}`);
  else state.events = eventsResult.data || [];
  if (profilesResult.error) toast(`Profiles: ${profilesResult.error.message}`);
  else state.names = new Map((profilesResult.data || []).map((profile) => [profile.id, profile.display_name || profile.username || 'One of you']));
  renderHome();
  renderCalendar();
}

function setupRealtime() {
  if (state.channel) sb.removeChannel(state.channel);
  const channel = sb.channel(`relationship-space-${state.user.id}`);
  for (const table of [
    'relationship_events',
    'relationship_photos',
    'relationship_photo_albums',
    'relationship_timeline_entries',
    'relationship_daily_checkins',
    'relationship_voice_records',
    'relationship_notes',
    'relationship_saved_messages',
  ]) {
    channel.on('postgres_changes', { event: '*', schema: 'public', table }, () => {
      clearTimeout(state.refreshTimer);
      state.refreshTimer = setTimeout(async () => {
        await loadBaseData();
        if (state.page === 'gallery') await loadPhotos();
        if (state.page === 'timeline') await loadTimeline();
        if (state.page === 'checkin') await loadCheckins();
        if (state.page === 'voices') await loadVoices();
        if (state.page === 'notes') await loadNotes();
        if (state.page === 'saved') await loadSavedMessages();
      }, 250);
    });
  }
  channel.subscribe();
  state.channel = channel;
}

async function initialise(user) {
  if (!user || state.user?.id === user.id) return;
  state.user = user;
  await loadBaseData();
  setupRealtime();
  startAnniversaryClock();
  $('gallery-date').value = dateISO(new Date());
  $('voice-date').value = dateISO(new Date());
  $('event-date').value = state.selectedDate;
}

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
  state.editingAlbumId = null;
  state.editingPhotoId = null;
  state.voices = [];
  state.voiceUrls.clear();
  state.milestones = [];
  state.timelineItems = [];
  state.ideas = [];
  state.checkins = [];
  state.notes = [];
  state.savedMessages = [];
  state.editingNoteId = null;
  state.selectedIdeaId = null;
  state.names.clear();
  clearInterval(state.timer);
  clearTimeout(state.refreshTimer);
  $('couple-space').hidden = true;
  $('app').classList.remove('space-open');
  showPage('chat');
}

function startAuth() {
  sb.auth.onAuthStateChange((event, session) => {
    if (event === 'SIGNED_OUT') {
      resetSpace();
      return;
    }
    if (session?.user) setTimeout(() => initialise(session.user), 0);
  });
  sb.auth.getSession().then(({ data, error }) => {
    if (error) return;
    if (data.session?.user) initialise(data.session.user);
  });
}

/* ----------------------------- Anniversary clock ----------------------------- */
function startAnniversaryClock() {
  clearInterval(state.timer);
  const start = new Date(2026, 10, 22, 0, 0, 0);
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

function renderHome() {
  if (!$('upcoming-events')) return;
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const upcoming = state.events
    .map((event) => ({ event, date: nextOccurrence(event, today) }))
    .filter((item) => item.date)
    .sort((a, b) => a.date - b.date)
    .slice(0, 4);

  const list = $('upcoming-events');
  list.replaceChildren();
  if (!upcoming.length) {
    list.append(makeEmpty('No dates yet. Add the first one in your calendar.'));
  } else {
    for (const item of upcoming) {
      const days = Math.round((item.date - today) / 86400000);
      const row = document.createElement('div');
      row.className = 'upcoming-item';
      const bar = document.createElement('i');
      bar.className = 'upcoming-bar';
      bar.style.background = item.event.color;
      const copy = document.createElement('div');
      copy.className = 'upcoming-copy';
      const title = document.createElement('strong');
      title.textContent = item.event.title;
      const date = document.createElement('span');
      date.textContent = formatDate(dateISO(item.date), { day: 'numeric', month: 'short', year: 'numeric' });
      copy.append(title, date);
      const count = document.createElement('span');
      count.className = 'upcoming-count';
      count.textContent = days === 0 ? 'Today' : days === 1 ? 'Tomorrow' : `${days} days`;
      row.append(bar, copy, count);
      list.append(row);
    }
  }

}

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

function eventsOn(date) {
  return state.events.filter((event) => eventOccursOn(event, date));
}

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
    const title = document.createElement('strong');
    title.textContent = event.title;
    const description = document.createElement('small');
    description.textContent = event.repeat_yearly
      ? (event.description ? `${event.description} · Every year` : 'Repeats every year')
      : (event.description || 'Saved memory');
    copy.append(title, description);
    const remove = document.createElement('button');
    remove.type = 'button';
    remove.className = 'calendar-delete';
    remove.setAttribute('aria-label', `Delete ${event.title}`);
    remove.innerHTML = icons.trash;
    remove.addEventListener('click', () => deleteEvent(event));
    row.append(bar, copy, remove);
    list.append(row);
  }
}

async function deleteEvent(event) {
  if (!confirm(`Remove “${event.title}” from the calendar?`)) return;
  const { error } = await sb.from('relationship_events').delete().eq('id', event.id);
  if (error) return toast(`Couldn't remove event: ${error.message}`);
  state.events = state.events.filter((item) => item.id !== event.id);
  renderCalendar();
  renderHome();
  toast('Calendar event removed.');
}

function openEventDialog() {
  $('event-form').reset();
  $('event-date').value = state.selectedDate;
  $('event-color').value = '#ff168f';
  $('event-dialog').showModal();
}

async function saveEvent(event) {
  event.preventDefault();
  const title = $('event-title').value.trim();
  const eventDate = $('event-date').value;
  if (!title || !eventDate || !state.user) return;

  const record = {
    title,
    description: $('event-description').value.trim(),
    event_date: eventDate,
    color: $('event-color').value,
    repeat_yearly: $('event-repeat').checked,
    created_by: state.user.id,
  };
  const { data, error } = await sb.from('relationship_events').insert(record).select().single();
  if (error) return toast(`Couldn't save event: ${error.message}`);
  state.events.push(data);
  state.events.sort((a, b) => a.event_date.localeCompare(b.event_date));
  state.selectedDate = eventDate;
  const date = parseDate(eventDate);
  state.month = new Date(date.getFullYear(), date.getMonth(), 1);
  $('event-dialog').close();
  renderCalendar();
  renderHome();
  toast('Saved to your calendar.');
}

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
  $('calendar-add-event').addEventListener('click', openEventDialog);
  $('home-add-event').addEventListener('click', () => {
    showPage('calendar');
    openEventDialog();
  });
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

function getAudioDuration(file) {
  return new Promise((resolve) => {
    const url = URL.createObjectURL(file);
    const audio = new Audio();
    let settled = false;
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

function formatVoiceDuration(seconds) {
  const total = Math.max(0, Number(seconds) || 0);
  const minutes = Math.floor(total / 60);
  const remaining = total % 60;
  return `${minutes}:${String(remaining).padStart(2, '0')}`;
}

async function loadVoices() {
  if (!state.user) return;
  const { data, error } = await sb.from('relationship_voice_records').select('*')
    .order('voice_date', { ascending: false })
    .order('created_at', { ascending: false })
    .limit(200);
  if (error) {
    toast(`Voice library: ${error.message}`);
    return;
  }

  state.voices = data || [];
  state.voiceUrls.clear();
  if (state.voices.length) {
    const { data: signed, error: signedError } = await sb.storage.from(VOICE_BUCKET)
      .createSignedUrls(state.voices.map((voice) => voice.storage_path), 3600);
    if (signedError) {
      toast(`Couldn't open saved voices: ${signedError.message}`);
    } else {
      for (const item of signed || []) {
        if (item.signedUrl) state.voiceUrls.set(item.path, item.signedUrl);
      }
    }
  }
  populateVoiceYears();
  renderVoices();
}

function populateVoiceYears() {
  const select = $('voice-year');
  const selected = select.value;
  const years = [...new Set(state.voices.map((voice) => Number(voice.voice_date.slice(0, 4))))]
    .sort((a, b) => b - a);
  select.replaceChildren(new Option('All years', ''));
  years.forEach((year) => select.add(new Option(String(year), String(year))));
  if (years.includes(Number(selected))) select.value = selected;
}

function filteredVoices() {
  const query = $('voice-search').value.trim().toLowerCase();
  const year = $('voice-year').value;
  const month = $('voice-month').value;
  return state.voices.filter((voice) =>
    (!query || voice.title.toLowerCase().includes(query) || voice.voice_date.includes(query)) &&
    (!year || voice.voice_date.startsWith(`${year}-`)) &&
    (!month || voice.voice_date.slice(5, 7) === month)
  );
}

function renderVoices() {
  const grid = $('voice-grid');
  if (!grid) return;
  const voices = filteredVoices();
  $('voice-count').textContent = `${voices.length} ${voices.length === 1 ? 'recording' : 'recordings'}`;
  grid.replaceChildren();

  if (!voices.length) {
    grid.append(makeEmpty(state.voices.length
      ? 'No recordings match these filters.'
      : 'Your voice library is waiting for its first recording.'));
    return;
  }

  for (const voice of voices) {
    const card = document.createElement('article');
    card.className = 'voice-library-card';

    const top = document.createElement('div');
    top.className = 'voice-library-top';
    const info = document.createElement('div');
    info.className = 'voice-library-copy';
    const title = document.createElement('strong');
    title.textContent = voice.title;
    const meta = document.createElement('span');
    meta.textContent = `${formatDate(voice.voice_date, { day: 'numeric', month: 'short', year: 'numeric' })} · ${formatVoiceDuration(voice.duration_seconds)} · ${state.names.get(voice.uploaded_by) || 'One of you'}`;
    info.append(title, meta);
    top.append(info);

    if (voice.uploaded_by === state.user.id) {
      const remove = document.createElement('button');
      remove.type = 'button';
      remove.className = 'voice-library-delete';
      remove.setAttribute('aria-label', `Delete ${voice.title}`);
      remove.innerHTML = icons.trash;
      remove.addEventListener('click', () => deleteVoiceRecord(voice));
      top.append(remove);
    }

    const player = document.createElement('audio');
    player.className = 'voice-library-player';
    player.controls = true;
    player.preload = 'none';
    player.src = state.voiceUrls.get(voice.storage_path) || '';
    player.setAttribute('aria-label', `Play ${voice.title}`);

    card.append(top, player);
    grid.append(card);
  }
}

async function deleteVoiceRecord(voice) {
  if (!confirm('Delete this recording from your shared voice library?')) return;
  const { error: rowError } = await sb.from('relationship_voice_records').delete().eq('id', voice.id);
  if (rowError) return toast(`Couldn't remove recording: ${rowError.message}`);
  const { error: fileError } = await sb.storage.from(VOICE_BUCKET).remove([voice.storage_path]);
  state.voices = state.voices.filter((item) => item.id !== voice.id);
  state.voiceUrls.delete(voice.storage_path);
  populateVoiceYears();
  renderVoices();
  if (fileError) toast('The library entry was removed, but its stored audio file could not be cleaned up.');
  else toast('Recording removed from your shared library.');
}

async function uploadVoiceFiles() {
  const input = $('voice-file');
  const files = [...(input.files || [])];
  if (!files.length || !state.user) return;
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
      toast(`${file.name}: use WEBM, OGG, M4A, MP3, AAC, WAV, or FLAC.`);
      continue;
    }
    if (file.size > MAX_LIBRARY_VOICE_BYTES) {
      toast(`${file.name}: maximum size is 20 MB.`);
      continue;
    }

    const duration = await getAudioDuration(file);
    const cleanName = file.name.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ').trim();
    const title = (baseTitle
      ? (files.length > 1 ? `${baseTitle} · ${index + 1}` : baseTitle)
      : cleanName || 'Voice recording').slice(0, 120);
    const path = `${state.user.id}/upload-${crypto.randomUUID()}.${typeInfo.ext}`;

    const { error: uploadError } = await sb.storage.from(VOICE_BUCKET).upload(path, file, {
      contentType: typeInfo.type,
      cacheControl: '3600',
      upsert: false,
    });
    if (uploadError) {
      toast(`Couldn't upload ${file.name}: ${uploadError.message}`);
      continue;
    }

    const { error: rowError } = await sb.from('relationship_voice_records').insert({
      storage_path: path,
      title,
      voice_date: date,
      duration_seconds: duration,
      uploaded_by: state.user.id,
    });
    if (rowError) {
      await sb.storage.from(VOICE_BUCKET).remove([path]);
      toast(`Couldn't save ${file.name}: ${rowError.message}`);
      continue;
    }
    saved += 1;
  }

  input.value = '';
  $('voice-file-count').textContent = 'No recordings selected';
  button.disabled = true;
  button.textContent = 'Save recordings';
  if (saved) {
    $('voice-title').value = '';
    await loadVoices();
    toast(`${saved} ${saved === 1 ? 'recording' : 'recordings'} saved to your shared voice library.`);
  }
}

function wireVoices() {
  $('voice-select').addEventListener('click', () => $('voice-file').click());
  $('voice-file').addEventListener('change', () => {
    const files = [...$('voice-file').files];
    $('voice-file-count').textContent = files.length
      ? `${files.length} ${files.length === 1 ? 'recording selected' : 'recordings selected'}`
      : 'No recordings selected';
    $('voice-upload').disabled = !files.length;
  });
  $('voice-upload').addEventListener('click', uploadVoiceFiles);
  $('voice-search').addEventListener('input', renderVoices);
  $('voice-year').addEventListener('change', renderVoices);
  $('voice-month').addEventListener('change', renderVoices);
}

/* ----------------------------- Shared to-do list ----------------------------- */
function taskNode(task) {
  const row = document.createElement('div');
  row.className = `task-row${task.done ? ' done' : ''}`;
  const check = document.createElement('button');
  check.type = 'button';
  check.className = 'task-check';
  check.setAttribute('aria-label', task.done ? 'Mark as not done' : 'Mark as done');
  check.innerHTML = icons.check;
  check.addEventListener('click', () => toggleTask(task));

  const copy = document.createElement('div');
  const title = document.createElement('div');
  title.className = 'task-row-title';
  title.textContent = task.title;
  const meta = document.createElement('small');
  meta.textContent = `Added ${formatDate(task.created_at.slice(0, 10), { day: 'numeric', month: 'short' })}`;
  copy.append(title, meta);

  const remove = document.createElement('button');
  remove.type = 'button';
  remove.className = 'task-delete';
  remove.setAttribute('aria-label', `Delete ${task.title}`);
  remove.innerHTML = icons.trash;
  remove.addEventListener('click', () => deleteTask(task));
  row.append(check, copy, remove);
  return row;
}

function renderTasks() {
  if (!$('task-list')) return;
  const active = state.tasks.filter((task) => !task.done);
  const completed = state.tasks.filter((task) => task.done);
  $('task-count-all').textContent = String(state.tasks.length);
  $('task-count-open').textContent = String(active.length);
  $('task-count-done').textContent = String(completed.length);
  $('task-list').replaceChildren();
  $('completed-task-list').replaceChildren();

  if (!active.length) $('task-list').append(makeEmpty('Nothing waiting right now. Add a little plan above.'));
  else active.forEach((task) => $('task-list').append(taskNode(task)));

  if (!completed.length) $('completed-task-list').append(makeEmpty('Your finished plans will stay here.'));
  else completed.forEach((task) => $('completed-task-list').append(taskNode(task)));
  renderHome();
}

async function addTask(event) {
  event.preventDefault();
  const input = $('task-title');
  const title = input.value.trim();
  if (!title || !state.user) return;
  const { data, error } = await sb.from('relationship_tasks')
    .insert({ title, created_by: state.user.id })
    .select()
    .single();
  if (error) return toast(`Couldn't add task: ${error.message}`);
  state.tasks.unshift(data);
  input.value = '';
  renderTasks();
  toast('Added to your list.');
}

async function toggleTask(task) {
  const done = !task.done;
  const { data, error } = await sb.from('relationship_tasks')
    .update({ done, completed_at: done ? new Date().toISOString() : null })
    .eq('id', task.id)
    .select()
    .single();
  if (error) return toast(`Couldn't update task: ${error.message}`);
  state.tasks = state.tasks.map((item) => item.id === task.id ? data : item);
  state.tasks.sort((a, b) => Number(a.done) - Number(b.done) || b.created_at.localeCompare(a.created_at));
  renderTasks();
}

async function deleteTask(task) {
  const { error } = await sb.from('relationship_tasks').delete().eq('id', task.id);
  if (error) return toast(`Couldn't delete task: ${error.message}`);
  state.tasks = state.tasks.filter((item) => item.id !== task.id);
  renderTasks();
  toast('Task removed.');
}

function wireTasks() {
  $('task-form').addEventListener('submit', addTask);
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
    return matchesQuery && matchesYear && matchesMonth && matchesType && media.album_id === state.selectedAlbumId;
  });
}

async function loadPhotos() {
  if (!state.user || state.loadingPhotos) return;
  state.loadingPhotos = true;
  const [photosResult, albumsResult, thumbnailsResult] = await Promise.all([
    sb.from('relationship_photos').select('*')
      .order('photo_date', { ascending: false }).order('created_at', { ascending: false }),
    sb.from('relationship_photo_albums').select('*').order('name', { ascending: true }),
    sb.from('relationship_photo_thumbnails').select('photo_id, thumbnail_path'),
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

  const thumbnailMap = new Map((thumbnailsResult.data || []).map((item) => [item.photo_id, item.thumbnail_path]));
  state.photos = (photosResult.data || []).map((photo) => ({
    ...photo,
    thumbnail_path: thumbnailMap.get(photo.id) || null,
  }));
  if (thumbnailsResult.error) toast(`Photo previews: ${thumbnailsResult.error.message}`);
  if (state.selectedAlbumId && !state.albums.some((album) => album.id === state.selectedAlbumId)) state.selectedAlbumId = null;
  state.signedUrls.clear();
  populateGalleryYears();
  if (state.selectedAlbumId) openGalleryAlbum(state.selectedAlbumId);
  else showGalleryAlbumOverview();
}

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

function toggleGalleryUpload(show = true) {
  if (!state.selectedAlbumId) return;
  $('gallery-upload').hidden = !show;
  if (show) $('gallery-date').focus();
}

async function renderGalleryAlbums() {
  const container = $('gallery-albums');
  if (!container) return;
  container.replaceChildren();

  const albums = state.albums.map((album) => ({
    album,
    media: state.photos.filter((item) => item.album_id === album.id),
  }));
  const coverByAlbum = albums.map(({ media }) =>
    media.find((item) => item.thumbnail_path || item.media_type !== 'video') || null
  );
  const paths = [...new Set(coverByAlbum
    .map((item) => item ? (item.thumbnail_path || (item.media_type === 'image' ? item.storage_path : null)) : null)
    .filter(Boolean))];

  let urlMap = new Map();
  if (paths.length) {
    const { data: signed, error } = await sb.storage.from(BUCKET).createSignedUrls(paths, 3600);
    if (!error) urlMap = new Map((signed || []).map((entry) => [entry.path, entry.signedUrl]));
  }

  if (!albums.length) {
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

async function renderGallery() {
  if (!$('gallery-grid')) return;
  state.galleryImageObserver?.disconnect();
  state.galleryImageObserver = null;

  const grid = $('gallery-grid');
  const mediaItems = filteredPhotos();
  const visibleMedia = mediaItems.slice(0, state.galleryVisibleCount);
  const selectedAlbum = state.albums.find((album) => album.id === state.selectedAlbumId);
  const albumMedia = selectedAlbum
    ? state.photos.filter((item) => item.album_id === selectedAlbum.id)
    : [];
  const albumPhotos = albumMedia.filter((item) => item.media_type === 'image');
  const albumVideos = albumMedia.filter((item) => item.media_type === 'video');

  if (selectedAlbum) {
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
    const emptyMessage = selectedAlbum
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
  let urlMap = new Map();
  if (previewPaths.length) {
    const { data: signed, error } = await sb.storage.from(BUCKET).createSignedUrls(previewPaths, 3600);
    if (error) {
      grid.append(makeEmpty('Your memories could not be opened: ' + error.message));
      if (loadMore) loadMore.hidden = true;
      return;
    }
    urlMap = new Map((signed || []).map((item) => [item.path, item.signedUrl]));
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

function openAlbumDialog(album = null) {
  state.editingAlbumId = album?.id || null;
  $('gallery-album-dialog-title').textContent = album ? 'Edit photo album' : 'Create a photo album';
  $('gallery-album-name').value = album?.name || '';
  $('gallery-album-description').value = album?.description || '';
  $('gallery-album-delete').hidden = !album || album.created_by !== state.user?.id;
  $('gallery-album-dialog').showModal();
  $('gallery-album-name').focus();
}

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

function openCaptionEditor(photo) {
  state.editingPhotoId = photo.id;
  $('gallery-caption-input').value = photo.caption || '';
  $('gallery-caption-dialog').showModal();
  $('gallery-caption-input').focus();
}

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
  if (state.page === 'timeline') await loadTimeline();
  toast('Memory caption updated.');
}

function formatGalleryDuration(seconds) {
  const value = Math.max(0, Math.floor(Number(seconds) || 0));
  const hours = Math.floor(value / 3600);
  const minutes = Math.floor((value % 3600) / 60);
  const remainder = value % 60;
  return hours
    ? hours + ':' + String(minutes).padStart(2, '0') + ':' + String(remainder).padStart(2, '0')
    : minutes + ':' + String(remainder).padStart(2, '0');
}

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

  const { data, error } = await sb.storage.from(BUCKET).createSignedUrl(media.storage_path, 3600);
  if (requestId !== state.lightboxRequestId || !$('gallery-lightbox').open) return;
  if (error || !data?.signedUrl) {
    $('gallery-lightbox-caption').textContent = 'This original memory could not be opened.';
    return;
  }

  if (isVideo) {
    video.src = data.signedUrl;
    video.load();
    video.play().catch(() => {});
  } else {
    image.src = data.signedUrl;
  }

  $('gallery-lightbox-caption').textContent = [
    media.caption || (isVideo ? 'A saved video' : 'A saved photo'),
    formatDate(media.photo_date, { day: 'numeric', month: 'long', year: 'numeric' }),
    isVideo ? 'Video · ' + formatGalleryDuration(media.duration_seconds || 0) : 'Photo',
  ].join(' · ');
}

async function deleteGalleryMedia(media) {
  const isVideo = media.media_type === 'video';
  if (!confirm('Delete this ' + (isVideo ? 'video' : 'photo') + ' from your shared gallery?')) return;

  const { data: thumbnail, error: thumbnailQueryError } = await sb.from('relationship_photo_thumbnails')
    .select('thumbnail_path').eq('photo_id', media.id).maybeSingle();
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

function galleryFileKind(file) {
  const extension = (file.name.split('.').pop() || '').toLowerCase();
  const type = (file.type || '').toLowerCase().split(';')[0].trim();
  if (['image/jpeg', 'image/png', 'image/webp', 'image/gif'].includes(type)) return 'image';
  if (type.startsWith('video/') || ['mp4', 'mov', 'm4v', 'webm'].includes(extension)) return 'video';
  return null;
}

function galleryVideoMime(file) {
  const type = (file.type || '').toLowerCase().split(';')[0].trim();
  if (['video/mp4', 'video/webm', 'video/quicktime', 'video/x-m4v'].includes(type)) return type;
  const extension = (file.name.split('.').pop() || '').toLowerCase();
  return ({ mp4: 'video/mp4', mov: 'video/quicktime', m4v: 'video/x-m4v', webm: 'video/webm' })[extension] || 'video/mp4';
}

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

async function waitForVideoEvent(video, eventName, timeoutMs) {
  return new Promise((resolve, reject) => {
    let settled = false;
    const finish = (error) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      video.removeEventListener(eventName, success);
      video.removeEventListener('error', failure);
      if (error) reject(error);
      else resolve();
    };
    const success = () => finish();
    const failure = () => finish(new Error('Video preview could not be decoded.'));
    const timer = setTimeout(() => finish(new Error('Video preview timed out.')), timeoutMs || 8000);
    video.addEventListener(eventName, success, { once: true });
    video.addEventListener('error', failure, { once: true });
  });
}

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

async function uploadPhotos() {
  const input = $('gallery-file');
  const files = [...(input.files || [])];
  if (!files.length || !state.user) return;
  const albumId = state.selectedAlbumId;
  if (!albumId) return toast('Open an album before adding memories.');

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
        const { error: previewRowError } = await sb.from('relationship_photo_thumbnails').insert({
          photo_id: mediaRow.id,
          thumbnail_path: previewPath,
          created_by: state.user.id,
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
  if (saved) {
    $('gallery-caption').value = '';
    $('gallery-upload').hidden = true;
    await loadPhotos();
    toast(saved + (saved === 1 ? ' memory saved in this album.' : ' memories saved in this album.') +
      (failed ? ' ' + failed + ' file(s) could not be saved.' : ''));
  } else {
    button.disabled = false;
    button.textContent = 'Save memories';
    progress.hidden = true;
    status.textContent = failed ? 'Some files could not be saved. Check their formats and sizes, then try again.' : '';
  }
}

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

function formatStorageBytes(bytes) {
  const value = Math.max(0, Number(bytes) || 0);
  if (value < 1024) return `${Math.round(value)} B`;
  if (value < 1024 * 1024) return `${(value / 1024).toFixed(1)} KB`;
  if (value < 1024 * 1024 * 1024) return `${(value / (1024 * 1024)).toFixed(1)} MB`;
  return `${(value / (1024 * 1024 * 1024)).toFixed(2)} GB`;
}

async function loadStorageDashboard() {
  if (!state.user || state.loadingStorage) return;
  state.loadingStorage = true;
  $('storage-updated').textContent = 'Refreshing live project data…';

  const [usageResult, photosResult, videosResult, thumbnailsResult] = await Promise.all([
    sb.rpc('get_lovers_storage_usage'),
    sb.from('relationship_photos').select('id', { count: 'exact', head: true }).eq('media_type', 'image'),
    sb.from('relationship_photos').select('id', { count: 'exact', head: true }).eq('media_type', 'video'),
    sb.from('relationship_photo_thumbnails')
      .select('photo_id, relationship_photos!inner(media_type)', { count: 'exact', head: true })
      .eq('relationship_photos.media_type', 'image'),
  ]);
  state.loadingStorage = false;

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
  $('storage-updated').textContent = 'LIVE PROJECT DATA · UPDATED ' +
    new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

function renderStorageDashboard(rows, photoCount, thumbnailCount, videoCount) {
  const database = rows.find((row) => row.metric_type === 'database') || { bytes: 0 };
  const categories = rows.filter((row) => row.metric_type === 'storage');
  const storageBytes = categories.reduce((total, row) => total + Number(row.bytes || 0), 0);
  const storageFiles = categories.reduce((total, row) => total + Number(row.file_count || 0), 0);
  const dbPercent = Math.min(100, Number(database.bytes || 0) / STORAGE_LIMITS.database * 100);
  const storagePercent = Math.min(100, storageBytes / STORAGE_LIMITS.storage * 100);
  const available = Math.max(0, STORAGE_LIMITS.storage - storageBytes);

  $('storage-total-used').textContent = formatStorageBytes(storageBytes);
  $('storage-total-limit').textContent = 'of ' + formatStorageBytes(STORAGE_LIMITS.storage);
  $('storage-total-available').textContent = formatStorageBytes(available) + ' available';
  $('storage-file-count').textContent = storageFiles.toLocaleString() + ' stored files';
  $('storage-ring-percent').textContent = storagePercent.toFixed(1) + '%';
  $('storage-ring').style.setProperty('--storage-progress', (storagePercent * 3.6) + 'deg');

  $('storage-db-used').textContent = formatStorageBytes(database.bytes);
  $('storage-db-limit').textContent = 'of ' + formatStorageBytes(STORAGE_LIMITS.database);
  $('storage-db-percent').textContent = dbPercent.toFixed(1) + '% used';
  $('storage-db-bar').style.width = dbPercent + '%';
  $('storage-storage-bar').style.width = storagePercent + '%';
  $('storage-storage-percent').textContent = storagePercent.toFixed(1) + '% of file storage used';

  const info = {
    'Gallery media': { source: 'Gallery photos', icon: '▧', description: 'Photos, videos and small previews in your shared albums' },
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

async function optimizeExistingGalleryPhotos() {
  if (!state.user || state.thumbnailJob) return;
  const [photosResult, thumbnailsResult] = await Promise.all([
    sb.from('relationship_photos').select('id, storage_path').eq('media_type', 'image').order('created_at', { ascending: true }),
    sb.from('relationship_photo_thumbnails').select('photo_id'),
  ]);
  if (photosResult.error || thumbnailsResult.error) {
    toast(`Couldn't prepare gallery optimization: ${photosResult.error?.message || thumbnailsResult.error?.message}`);
    return;
  }

  const existing = new Set((thumbnailsResult.data || []).map((item) => item.photo_id));
  const pending = (photosResult.data || []).filter((photo) => !existing.has(photo.id));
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
          const { error: rowError } = await sb.from('relationship_photo_thumbnails').insert({
            photo_id: photo.id, thumbnail_path: previewPath, created_by: state.user.id,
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

/* ----------------------------- Our timeline ----------------------------- */
async function loadTimeline() {
  if (!state.user) return;

  const [milestonesResult, photosResult, thumbnailsResult] = await Promise.all([
    sb.from('relationship_timeline_entries').select('*')
      .order('milestone_date', { ascending: false }).limit(100),
    sb.from('relationship_photos').select('*').eq('media_type', 'image')
      .order('photo_date', { ascending: false }).order('created_at', { ascending: false }).limit(40),
    sb.from('relationship_photo_thumbnails').select('photo_id, thumbnail_path'),
  ]);

  if (milestonesResult.error) {
    toast(`Timeline: ${milestonesResult.error.message}`);
    state.milestones = [];
  } else {
    state.milestones = milestonesResult.data || [];
  }

  if (photosResult.error) {
    toast(`Timeline photos: ${photosResult.error.message}`);
    state.timelineItems = [];
    renderTimeline();
    return;
  }

  const photos = photosResult.data || [];
  const thumbnailMap = new Map((thumbnailsResult.data || []).map((item) => [item.photo_id, item.thumbnail_path]));
  let urlMap = new Map();
  if (photos.length) {
    const previewPaths = photos.map((photo) => thumbnailMap.get(photo.id) || photo.storage_path);
    const { data: signed, error } = await sb.storage.from(BUCKET).createSignedUrls(previewPaths, 3600);
    if (!error) urlMap = new Map((signed || []).map((entry) => [entry.path, entry.signedUrl]));
  }

  const items = [];
  const today = new Date();
  today.setHours(0, 0, 0, 0);

  for (const event of state.events) {
    const date = event.repeat_yearly
      ? nextOccurrence(event, today)
      : parseDate(event.event_date);
    if (!date) continue;
    items.push({
      id: `event:${event.id}`,
      type: 'event',
      date: dateISO(date),
      title: event.title,
      description: event.description || (event.repeat_yearly ? 'A date that comes around every year.' : ''),
      color: event.color || '#1478ff',
      repeat: Boolean(event.repeat_yearly),
      author: 'Shared calendar',
    });
  }

  for (const milestone of state.milestones) {
    items.push({
      id: `milestone:${milestone.id}`,
      type: 'milestone',
      date: milestone.milestone_date,
      title: milestone.title,
      description: milestone.description || '',
      color: milestone.color || '#ff168f',
      author: state.names.get(milestone.created_by) || 'One of you',
      createdBy: milestone.created_by,
    });
  }

  for (const photo of photos) {
    const url = urlMap.get(thumbnailMap.get(photo.id) || photo.storage_path);
    if (!url) continue;
    items.push({
      id: `photo:${photo.id}`,
      type: 'photo',
      date: photo.photo_date,
      title: photo.caption || 'A saved moment',
      description: '',
      color: '#1478ff',
      author: state.names.get(photo.uploaded_by) || 'One of you',
      url,
      photo,
    });
  }

  state.timelineItems = items.sort((a, b) =>
    b.date.localeCompare(a.date) || a.title.localeCompare(b.title)
  );
  renderTimeline();
}

function renderTimeline() {
  const feed = $('timeline-feed');
  if (!feed) return;

  const type = $('timeline-kind')?.value || 'all';
  const year = $('timeline-year')?.value || '';
  const years = [...new Set(state.timelineItems.map((item) => item.date.slice(0, 4)))].sort().reverse();
  const yearSelect = $('timeline-year');
  const previousYear = yearSelect.value;
  yearSelect.replaceChildren(new Option('All years', ''));
  years.forEach((value) => yearSelect.add(new Option(value, value)));
  if (years.includes(previousYear)) yearSelect.value = previousYear;

  const items = state.timelineItems.filter((item) =>
    (type === 'all' || item.type === type) &&
    (!year || item.date.startsWith(`${year}-`))
  );

  $('timeline-count').textContent = `${items.length} ${items.length === 1 ? 'moment' : 'moments'}`;
  feed.replaceChildren();

  if (!items.length) {
    feed.append(makeEmpty('Your story will appear here as you save photos, dates, and milestones.'));
    return;
  }

  for (const item of items) {
    const card = document.createElement('article');
    card.className = `timeline-item timeline-${item.type}`;
    card.style.setProperty('--timeline-color', item.color);

    const marker = document.createElement('span');
    marker.className = 'timeline-marker';
    marker.setAttribute('aria-hidden', 'true');

    const body = document.createElement('div');
    body.className = 'timeline-card';

    const meta = document.createElement('div');
    meta.className = 'timeline-meta';
    const kind = document.createElement('span');
    kind.className = 'timeline-kind';
    kind.textContent = item.type === 'event' ? 'CALENDAR DATE' : item.type === 'photo' ? 'PHOTO MEMORY' : 'MILESTONE';
    const date = document.createElement('time');
    date.dateTime = item.date;
    date.textContent = formatDate(item.date, { day: 'numeric', month: 'long', year: 'numeric' });
    meta.append(kind, date);

    const heading = document.createElement('h3');
    heading.textContent = item.title;
    body.append(meta, heading);

    if (item.type === 'photo' && item.url) {
      const imageButton = document.createElement('button');
      imageButton.type = 'button';
      imageButton.className = 'timeline-photo-button';
      imageButton.setAttribute('aria-label', `Open ${item.title}`);
      const image = new Image();
      image.src = item.url;
      image.alt = item.title;
      image.loading = 'lazy';
      image.decoding = 'async';
      imageButton.append(image);
      imageButton.addEventListener('click', () => openGalleryMedia(item.photo));
      body.append(imageButton);
    }

    if (item.description) {
      const description = document.createElement('p');
      description.textContent = item.description;
      body.append(description);
    }

    const footer = document.createElement('div');
    footer.className = 'timeline-footer';
    const author = document.createElement('span');
    author.textContent = item.repeat ? 'Repeats every year' : item.author;
    footer.append(author);

    if (item.type === 'milestone' && item.createdBy === state.user.id) {
      const remove = document.createElement('button');
      remove.type = 'button';
      remove.className = 'timeline-remove';
      remove.textContent = 'Remove';
      remove.addEventListener('click', () => deleteMilestone(item.id.slice('milestone:'.length)));
      footer.append(remove);
    }
    body.append(footer);
    card.append(marker, body);
    feed.append(card);
  }
}

async function deleteMilestone(id) {
  if (!confirm('Remove this milestone from your shared timeline?')) return;
  const { error } = await sb.from('relationship_timeline_entries').delete().eq('id', id);
  if (error) return toast(`Couldn't remove milestone: ${error.message}`);
  state.milestones = state.milestones.filter((item) => item.id !== id);
  await loadTimeline();
  toast('Milestone removed.');
}

function openMilestoneDialog() {
  $('timeline-form').reset();
  $('milestone-date').value = dateISO(new Date());
  $('milestone-color').value = '#ff168f';
  $('timeline-dialog').showModal();
}

async function saveMilestone(event) {
  event.preventDefault();
  const title = $('milestone-title').value.trim();
  const date = $('milestone-date').value;
  if (!title || !date || !state.user) return;

  const { error } = await sb.from('relationship_timeline_entries').insert({
    title,
    description: $('milestone-description').value.trim(),
    milestone_date: date,
    color: $('milestone-color').value,
    created_by: state.user.id,
  });
  if (error) return toast(`Couldn't save milestone: ${error.message}`);
  $('timeline-dialog').close();
  await loadTimeline();
  toast('Milestone added to your story.');
}

function wireTimeline() {
  $('timeline-add').addEventListener('click', openMilestoneDialog);
  $('timeline-dialog-close').addEventListener('click', () => $('timeline-dialog').close());
  $('timeline-form').addEventListener('submit', saveMilestone);
  $('timeline-kind').addEventListener('change', renderTimeline);
  $('timeline-year').addEventListener('change', renderTimeline);
}

/* ----------------------------- Date night jar ----------------------------- */
async function loadDateIdeas() {
  if (!state.user) return;
  const { data, error } = await sb.from('relationship_date_ideas')
    .select('*').order('category', { ascending: true }).order('created_at', { ascending: false });
  if (error) {
    toast(`Date jar: ${error.message}`);
    return;
  }
  state.ideas = data || [];
  // Always reflect the most recent shared draw, including draws made by the other account.
  const recent = [...state.ideas]
    .filter((idea) => idea.last_picked_at)
    .sort((a, b) => b.last_picked_at.localeCompare(a.last_picked_at))[0];
  state.selectedIdeaId = recent?.id || null;
  renderDateIdeas();
}

function renderDateIdeas() {
  const list = $('date-idea-list');
  if (!list) return;
  list.replaceChildren();

  const selected = state.ideas.find((idea) => idea.id === state.selectedIdeaId) ||
    [...state.ideas].filter((idea) => idea.last_picked_at)
      .sort((a, b) => b.last_picked_at.localeCompare(a.last_picked_at))[0] || null;

  const pickedCard = $('date-picked');
  pickedCard.replaceChildren();
  if (selected) {
    const label = document.createElement('span');
    label.className = 'date-picked-label';
    label.textContent = 'THE JAR PICKED';
    const title = document.createElement('h2');
    title.textContent = selected.title;
    const description = document.createElement('p');
    description.textContent = selected.description || 'A little plan, just waiting to happen.';
    const category = document.createElement('span');
    category.className = 'date-category';
    category.textContent = selected.category;
    pickedCard.append(label, title, description, category);
  } else {
    pickedCard.append(makeEmpty('Add a few ideas, then let the jar surprise you.'));
  }

  $('date-idea-count').textContent = `${state.ideas.length} ${state.ideas.length === 1 ? 'idea' : 'ideas'} in the jar`;

  for (const idea of state.ideas) {
    const row = document.createElement('article');
    row.className = 'date-idea-row';
    const copy = document.createElement('div');
    copy.className = 'date-idea-copy';
    const title = document.createElement('strong');
    title.textContent = idea.title;
    const detail = document.createElement('span');
    detail.textContent = `${idea.category}${idea.last_picked_at ? ` · Picked ${formatDate(idea.last_picked_at.slice(0, 10), { day: 'numeric', month: 'short' })}` : ' · Not picked yet'}`;
    copy.append(title, detail);
    row.append(copy);

    const remove = document.createElement('button');
    remove.type = 'button';
    remove.className = 'date-idea-remove';
    remove.setAttribute('aria-label', `Remove ${idea.title} from the shared jar`);
    remove.title = 'Remove from the shared jar';
    remove.innerHTML = icons.trash;
    remove.addEventListener('click', () => deleteDateIdea(idea.id));
    row.append(remove);
    list.append(row);
  }

  if (!state.ideas.length) list.append(makeEmpty('The jar is empty. Add the first idea.'));
}

async function pickDateIdea() {
  if (!state.ideas.length) return toast('Add an idea to the jar first.');
  const unpicked = state.ideas.filter((idea) => !idea.last_picked_at);
  let pool = unpicked;
  if (!pool.length) {
    const oldestTime = Math.min(...state.ideas.map((idea) => new Date(idea.last_picked_at).getTime()));
    pool = state.ideas.filter((idea) => new Date(idea.last_picked_at).getTime() === oldestTime);
  }

  const selected = pool[Math.floor(Math.random() * pool.length)];
  const pickedAt = new Date().toISOString();
  const { error } = await sb.from('relationship_date_ideas')
    .update({ last_picked_at: pickedAt }).eq('id', selected.id);
  if (error) return toast(`Couldn't draw an idea: ${error.message}`);

  state.ideas = state.ideas.map((idea) =>
    idea.id === selected.id ? { ...idea, last_picked_at: pickedAt } : idea
  );
  state.selectedIdeaId = selected.id;
  renderDateIdeas();
}

async function addDateIdea(event) {
  event.preventDefault();
  const title = $('date-idea-title').value.trim();
  if (!title || !state.user) return;
  const { data, error } = await sb.from('relationship_date_ideas').insert({
    title,
    description: $('date-idea-description').value.trim(),
    category: $('date-idea-category').value,
    created_by: state.user.id,
  }).select().single();

  if (error) {
    const duplicate = /duplicate key/i.test(error.message);
    return toast(duplicate ? 'That idea is already in your jar.' : `Couldn't add idea: ${error.message}`);
  }

  state.ideas.unshift(data);
  state.selectedIdeaId = null;
  $('date-idea-form').reset();
  renderDateIdeas();
  toast('Added to your date jar.');
}

async function deleteDateIdea(id) {
  if (!confirm('Remove this idea from the shared jar?')) return;
  const { error } = await sb.from('relationship_date_ideas').delete().eq('id', id);
  if (error) return toast(`Couldn't remove idea: ${error.message}`);
  state.ideas = state.ideas.filter((idea) => idea.id !== id);
  if (state.selectedIdeaId === id) state.selectedIdeaId = null;
  renderDateIdeas();
}

function wireDateJar() {
  $('date-pick').addEventListener('click', pickDateIdea);
  $('date-idea-form').addEventListener('submit', addDateIdea);
}

/* ----------------------------- Daily check-in ----------------------------- */
const MOODS = {
  great: { emoji: '🌞', label: 'Great' },
  good: { emoji: '😊', label: 'Good' },
  okay: { emoji: '😐', label: 'Okay' },
  tired: { emoji: '😴', label: 'Tired' },
  quiet: { emoji: '🤍', label: 'Need a quiet day' },
};

async function loadCheckins() {
  if (!state.user) return;
  const start = new Date();
  start.setHours(0, 0, 0, 0);
  start.setDate(start.getDate() - 6);
  const today = dateISO(new Date());
  const { data, error } = await sb.from('relationship_daily_checkins').select('*')
    .gte('checkin_date', dateISO(start)).lte('checkin_date', today)
    .order('checkin_date', { ascending: false }).order('updated_at', { ascending: false });
  if (error) {
    toast(`Daily check-in: ${error.message}`);
    return;
  }

  state.checkins = data || [];
  const own = state.checkins.find((entry) => entry.user_id === state.user.id && entry.checkin_date === today);
  const editing = Boolean(document.activeElement?.closest?.('.checkin-hero'));
  if (!editing) {
    state.selectedMood = own?.mood || 'good';
    state.selectedEnergy = own?.energy_level || 3;
    $('checkin-energy').value = String(state.selectedEnergy);
    $('checkin-highlight').value = own?.highlight || '';
    $('checkin-note').value = own?.note || '';
  }
  updateCheckinEnergyLabel();
  $('checkin-date-label').textContent = formatDate(today, { weekday: 'long', day: 'numeric', month: 'long' });
  renderCheckins();
}

function energyLabel(value) {
  return ({1:'Very low',2:'Low',3:'Steady',4:'Good',5:'High'})[Number(value)] || 'Steady';
}
function updateCheckinEnergyLabel() {
  const label=$('checkin-energy-label');
  if(label) label.textContent=energyLabel(state.selectedEnergy);
}
function renderCheckins() {
  const today=dateISO(new Date());
  const todayRows=state.checkins.filter(entry=>entry.checkin_date===today);
  const grid=$('checkin-people'); grid.replaceChildren();
  for(const [userId,name] of state.names.entries()){
    const entry=todayRows.find(item=>item.user_id===userId);
    const card=document.createElement('article'); card.className='checkin-person-card';
    const head=document.createElement('div'); head.className='checkin-person-head';
    const who=document.createElement('strong'); who.textContent=userId===state.user.id?`${name} · You`:name;
    const status=document.createElement('span'); status.className=entry?'checkin-state complete':'checkin-state pending'; status.textContent=entry?'Shared today':'Not yet';
    head.append(who,status); card.append(head);
    if(entry){
      const mood=MOODS[entry.mood]||MOODS.okay;
      const moodNode=document.createElement('div'); moodNode.className='checkin-person-mood'; moodNode.textContent=`${mood.emoji} ${mood.label}`; card.append(moodNode);
      if(entry.energy_level){const energy=document.createElement('div');energy.className='checkin-person-details';energy.textContent=`Energy · ${energyLabel(entry.energy_level)}`;card.append(energy);}
      if(entry.highlight){const highlight=document.createElement('p');highlight.className='checkin-highlight-display';highlight.textContent=`✦ ${entry.highlight}`;card.append(highlight);}
      if(entry.note){const note=document.createElement('p');note.className='checkin-person-note';note.textContent=entry.note;card.append(note);}
      const updated=document.createElement('small');updated.textContent=`Updated ${new Date(entry.updated_at).toLocaleTimeString([], {hour:'2-digit',minute:'2-digit'})}`;card.append(updated);
    }else{
      const pending=document.createElement('p');pending.className='checkin-person-pending';pending.textContent=userId===state.user.id?'Your check-in is ready whenever you are.':'Their check-in will appear here when they share it.';card.append(pending);
    }
    grid.append(card);
  }
  document.querySelectorAll('[data-mood]').forEach(button=>{
    const active=button.dataset.mood===state.selectedMood;button.classList.toggle('selected',active);button.setAttribute('aria-pressed',String(active));
  });
  $('checkin-energy').value=String(state.selectedEnergy);updateCheckinEnergyLabel();
  const history=$('checkin-history');history.replaceChildren();
  const older=state.checkins.filter(entry=>entry.checkin_date!==today);
  if(!older.length){history.append(makeEmpty('Your recent check-ins will collect here day by day.'));}
  else for(const entry of older){
    const row=document.createElement('article');row.className='checkin-history-row';
    const mood=MOODS[entry.mood]||MOODS.okay;
    const title=document.createElement('strong');title.textContent=`${formatDate(entry.checkin_date,{day:'numeric',month:'short'})} · ${state.names.get(entry.user_id)||'One of you'}`;
    const detail=document.createElement('span');const parts=[`${mood.emoji} ${mood.label}`];
    if(entry.energy_level)parts.push(`Energy: ${energyLabel(entry.energy_level)}`);
    if(entry.highlight)parts.push(`✦ ${entry.highlight}`);
    if(entry.note)parts.push(entry.note);
    detail.textContent=parts.join(' · ');row.append(title,detail);history.append(row);
  }
}
async function saveCheckin() {
  if (!state.user) return;
  const today = dateISO(new Date());
  const { data, error } = await sb.from('relationship_daily_checkins').upsert({
    user_id: state.user.id,
    checkin_date: today,
    mood: state.selectedMood,
    energy_level: state.selectedEnergy,
    highlight: $('checkin-highlight').value.trim(),
    note: $('checkin-note').value.trim(),
    updated_at: new Date().toISOString(),
  }, { onConflict: 'user_id,checkin_date' }).select().single();

  if (error) return toast(`Couldn't save check-in: ${error.message}`);
  state.checkins = [
    data,
    ...state.checkins.filter((entry) => !(entry.user_id === data.user_id && entry.checkin_date === data.checkin_date)),
  ];
  renderCheckins();
  toast('Your check-in is shared.');
}

function wireCheckins() {
  document.querySelectorAll('[data-mood]').forEach((button) => {
    button.addEventListener('click', () => {
      state.selectedMood = button.dataset.mood;
      renderCheckins();
    });
  });
  $('checkin-energy').addEventListener('input',()=>{state.selectedEnergy=Number($('checkin-energy').value);updateCheckinEnergyLabel();});
  $('checkin-save').addEventListener('click', saveCheckin);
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

function openNoteEditor(note = null) {
  state.editingNoteId = note?.id || null;
  $('note-dialog-title').textContent = note ? 'Edit shared note' : 'New shared note';
  $('note-title').value = note?.title || '';
  $('note-content').value = note?.content || '';
  $('note-dialog').showModal();
  $('note-title').focus();
}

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

async function deleteNote(id) {
  const note = state.notes.find((item) => item.id === id);
  if (!note || !confirm(`Delete "${note.title}" from the shared notebook?`)) return;
  const { error } = await sb.from('relationship_notes').delete().eq('id', id);
  if (error) return toast(`Couldn't delete note: ${error.message}`);
  state.notes = state.notes.filter((item) => item.id !== id);
  renderNotes();
  toast('Shared note deleted.');
}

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
  const { data: saved, error } = await sb.from('relationship_saved_messages')
    .select('id,message_id,pinned,created_at')
    .order('pinned', { ascending: false })
    .order('created_at', { ascending: false });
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
  const { data: messages, error: messageError } = await sb.from('messages')
    .select('id,sender_id,receiver_id,kind,body,created_at,deleted_at')
    .in('id', saved.map((item) => item.message_id));
  if (messageError) {
    toast(`Saved messages: ${messageError.message}`);
    return;
  }
  const byId = new Map((messages || []).map((item) => [item.id, item]));
  state.savedMessages = saved
    .map((item) => ({ ...item, message: byId.get(item.message_id) }))
    .filter((item) => item.message && !item.message.deleted_at)
    .sort((a, b) => Number(b.pinned) - Number(a.pinned) || b.created_at.localeCompare(a.created_at));
  renderSavedMessages();
}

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

async function toggleSavedPin(saved) {
  const { error } = await sb.from('relationship_saved_messages')
    .update({ pinned: !saved.pinned }).eq('id', saved.id);
  if (error) return toast(`Couldn't update pin: ${error.message}`);
  await loadSavedMessages();
  window.dispatchEvent(new CustomEvent('lovers:saved-changed'));
}

async function removeSavedMessage(saved) {
  const { error } = await sb.from('relationship_saved_messages').delete().eq('id', saved.id);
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
      .ilike('title', pattern).order('event_date', { ascending: false }).limit(8));
    add('date-description', 'calendar', sb.from('relationship_events')
      .select('id,title,description,event_date')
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
      { name: 'profiles', keys: ['id'] },
      { name: 'relationship_members', keys: ['user_id'] },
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
    label: 'Calendar & timeline',
    tables: [
      { name: 'relationship_events', keys: ['id'], dateColumn: 'event_date', dateType: 'date' },
      { name: 'relationship_timeline_entries', keys: ['id'], dateColumn: 'milestone_date', dateType: 'date' },
      { name: 'relationship_date_ideas', keys: ['id'], dateColumn: 'created_at', dateType: 'timestamp' },
      { name: 'relationship_tasks', keys: ['id'], dateColumn: 'created_at', dateType: 'timestamp' },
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
    id: 'checkins',
    label: 'Daily check-ins',
    tables: [
      { name: 'relationship_daily_checkins', keys: ['id'], dateColumn: 'checkin_date', dateType: 'date' },
    ],
    files: [],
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
      { name: 'relationship_saved_messages', keys: ['id'], dateColumn: 'created_at', dateType: 'timestamp' },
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

function exportDateBoundary(value, endOfDay) {
  if (!value) return null;
  const localDateTime = value + (endOfDay ? 'T23:59:59.999' : 'T00:00:00');
  const parsed = new Date(localDateTime);
  if (Number.isNaN(parsed.getTime())) throw new Error('Please choose valid dates.');
  return parsed.toISOString();
}

async function exportTableRows(table, range) {
  const rows = [];
  const pageSize = 500;
  for (let offset = 0; ; offset += pageSize) {
    let query = sb.from(table.name).select('*');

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

function setExportStatus(percent, message) {
  const bar = $('export-progress');
  const status = $('export-status');
  if (bar) {
    bar.hidden = false;
    bar.value = Math.max(0, Math.min(100, percent));
  }
  if (status) status.textContent = message;
}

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

function addExportMediaRequest(list, seen, bucket, rawPath) {
  if (typeof rawPath !== 'string' || !rawPath.trim()) return;
  const path = rawPath.trim().replace(/^\/+/, '');
  if (!path || path.split('/').some((part) => part === '..' || part === '.')) return;
  const key = bucket + '\u0000' + path;
  if (seen.has(key)) return;
  seen.add(key);
  list.push({ bucket, path });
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
      setExportStatus(progress, 'Exporting ' + table.name + '…');
      const rows = await exportTableRows(table, range);
      rowsByTable.set(table.name, rows);
      report.tables[table.name] = rows.length;
      db.file(table.name + '.json', JSON.stringify(rows, null, 2));
    }

    let savedMessageDetails = [];
    if (selectedIds.includes('saved')) {
      setExportStatus(55, 'Collecting the content of your saved messages…');
      savedMessageDetails = await exportSavedMessageDetails(
        rowsByTable.get('relationship_saved_messages') || [], db, report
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
  wireGallery();
  wireVoices();
  wireTimeline();
  wireCheckins();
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
