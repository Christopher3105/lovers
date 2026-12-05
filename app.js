import { supabaseClient as sb } from './supabase-client.js';
import { IMAGE_BUCKET, PROFILE_BUCKET } from './config.js';

(() => {
  'use strict';

  // Use the same production Supabase client as the original Lovers application.

  const START_DATE = new Date(2026, 10, 22, 0, 0, 0);
  const $ = (selector, root = document) => root.querySelector(selector);
  const $$ = (selector, root = document) => [...root.querySelectorAll(selector)];
  const escapeHTML = (value = '') => String(value).replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[char]));
  const localISO = date => `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
  const prettyDate = value => new Date(`${value}T12:00:00`).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });
  const shortDate = value => new Date(`${value}T12:00:00`).toLocaleDateString(undefined, { day: 'numeric', month: 'short' });
  const uid = () => (crypto.randomUUID ? crypto.randomUUID() : `${Date.now()}-${Math.random().toString(16).slice(2)}`);
  const nowTime = () => new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  const getPreference = key => { try { return localStorage.getItem(key); } catch { return null; } };
  const setPreference = (key, value) => { try { localStorage.setItem(key, value); } catch { /* browser storage may be disabled */ } };

  const emptyState = () => ({
    profile: { name: 'You', partner: 'My Partner', bio: '', notifications: false },
    events: [], bucket: [], albums: [], photos: [], messages: [], voices: [], stickers: [], notes: [], saved: [], savedMessageRows: [], messageCount: 0,
    partnerProfile: null, user: null,
  });
  let state = emptyState();
  let currentPage = 'home';
  let currentMonth = new Date(new Date().getFullYear(), new Date().getMonth(), 1);
  let selectedDate = localISO(new Date());
  let activeAlbumId = null;
  let activeStickerCategory = 'all';
  let galleryFilter = 'all';
  let pendingFiles = [];
  let pendingPhotoSource = null;
  let pendingVoiceFile = null;
  let pendingStickerFile = null;
  let toastTimer;
  const objectUrls = new Map();
  const signedUrls = new Map();
  let galleryObserver = null;
  const remoteState = { events: new Map(), bucket: new Map(), albums: new Map(), notes: new Map() };
  let saveQueue = Promise.resolve();
  let realtimeChannel = null;
  let sessionUser = null;
  let partnerId = null;
  let currentSession = null;
  let isLoading = false;
  let chatHasMore = false;
  let chatLoadingOlder = false;
  const BUCKET_GALLERY = 'relationship-gallery';
  const BUCKET_VOICE = 'relationship-voice';
  const BUCKET_CHAT = IMAGE_BUCKET;
  const BUCKET_PROFILE = PROFILE_BUCKET;

  const WEB_PUSH_APPLICATION_SERVER_KEY = 'BAmJbNeppk4w_3WpAsT5NNKZ5BKciVsv7CdM5RrQFoICL6EVKkkFcGZeIfR7zXfR_D-5wZGcqPNl_wy_jMuroLQ';
  const serviceWorkerReady = ('serviceWorker' in navigator)
    ? navigator.serviceWorker.register(new URL('./service-worker.js?v=20261205-zip-ui-port1', import.meta.url), {
        scope: new URL('./', import.meta.url).pathname, updateViaCache: 'none',
      }).then(() => navigator.serviceWorker.ready).catch(error => {
        console.warn('Lovers service worker could not be registered:', error); return null;
      })
    : Promise.resolve(null);
  function webPushKeyBytes(base64) {
    const padding = '='.repeat((4 - base64.length % 4) % 4);
    const raw = atob((base64 + padding).replace(/-/g, '+').replace(/_/g, '/'));
    return Uint8Array.from(raw, char => char.charCodeAt(0));
  }
  async function registerWebPushNotifications(requestPermission = false) {
    if (!sessionUser?.id) return false;
    if (!('serviceWorker' in navigator) || !('PushManager' in window) || !('Notification' in window)) {
      showToast('This browser does not support background notifications.'); return false;
    }
    let permission = Notification.permission;
    if (permission === 'default' && requestPermission) permission = await Notification.requestPermission();
    if (permission !== 'granted') { showToast('Allow notifications for Lovers in your browser settings.'); return false; }
    try {
      const registration = await serviceWorkerReady;
      if (!registration?.pushManager) throw new Error('Background notifications are unavailable. Reload Lovers and try again.');
      let subscription = await registration.pushManager.getSubscription();
      if (!subscription) subscription = await registration.pushManager.subscribe({
        userVisibleOnly: true, applicationServerKey: webPushKeyBytes(WEB_PUSH_APPLICATION_SERVER_KEY),
      });
      const payload = subscription.toJSON();
      if (!payload?.endpoint || !payload.keys?.p256dh || !payload.keys?.auth) throw new Error('The browser returned an incomplete notification subscription.');
      const { error } = await sb.rpc('register_push_subscription', { p_subscription: payload });
      if (error) throw error;
      setPreference('lovers:push-enabled', 'on');
      state.profile.notifications = true;
      return true;
    } catch (error) {
      console.warn('Lovers Web Push registration failed:', error);
      showToast('Could not enable notifications: ' + (error?.message || 'Please try again.'));
      return false;
    }
  }
  async function disableWebPushNotifications() {
    setPreference('lovers:push-enabled', 'off');
    state.profile.notifications = false;
    try {
      const registration = await serviceWorkerReady;
      const subscription = await registration?.pushManager?.getSubscription();
      if (!subscription) return;
      const { error } = await sb.rpc('remove_push_subscription', { p_endpoint: subscription.endpoint });
      if (error) { console.warn('Could not remove server-side notification subscription:', error); return; }
      await subscription.unsubscribe();
    } catch (error) { console.warn('Could not disable Lovers notifications:', error); }
  }

  function snapshotMap(items) { return new Map(items.map(item => [String(item.id), JSON.stringify(item)])); }
  function syncTable(table, items, oldMap, mapper, keyKind = null) {
    const current = new Map(items.map(item => [String(item.id), item]));
    const jobs = [];
    for (const [id] of oldMap) if (!current.has(id)) {
      let q = sb.from(table).delete().eq('id', id);
      if (keyKind) q = q.eq('kind', keyKind);
      jobs.push(q.then(({error}) => { if (error) throw error; }));
    }
    for (const [id, item] of current) {
      const payload = mapper(item);
      if (!oldMap.has(id)) jobs.push(sb.from(table).insert(payload).then(({error}) => { if (error) throw error; }));
      else if (oldMap.get(id) !== JSON.stringify(item)) {
        let q = sb.from(table).update(payload).eq('id', id);
        if (keyKind) q = q.eq('kind', keyKind);
        jobs.push(q.then(({error}) => { if (error) throw error; }));
      }
    }
    return Promise.all(jobs).then(() => { oldMap.clear(); for (const [id,item] of current) oldMap.set(id, JSON.stringify(item)); });
  }
  function saveState() {
    saveQueue = saveQueue.then(async () => {
      if (!sessionUser || !sb) return;
      try {
        await Promise.all([
          syncTable('relationship_events', state.events, remoteState.events, item => ({ id:item.id, kind:'event', title:item.title, description:item.description || '', event_date:item.date, color:item.color === 'pink' ? '#ff2e9a' : '#2f6bff', repeat_yearly:Boolean(item.repeat), created_by:item.createdBy || sessionUser.id }), 'event'),
          syncTable('relationship_events', state.bucket, remoteState.bucket, item => ({ id:item.id, kind:'bucket_list', title:item.title, done:Boolean(item.done), completed_at:item.done ? new Date().toISOString() : null, created_by:item.createdBy || sessionUser.id }), 'bucket_list'),
          syncTable('relationship_photo_albums', state.albums, remoteState.albums, item => ({ id:item.id, name:item.name, description:item.description || '', created_by:item.createdBy || sessionUser.id })),
          syncTable('relationship_notes', state.notes, remoteState.notes, item => ({ id:item.id, title:item.title, content:item.content || '', updated_by:sessionUser.id, created_by:item.createdBy || sessionUser.id, updated_at:new Date().toISOString() })),
        ]);
      } catch (error) {
        console.error('Lovers could not save the shared changes:', error);
        showToast('Some changes could not be saved: ' + (error.message || 'Please try again.'));
      }
    });
    return saveQueue;
  }

  function parseMediaRef(value) {
    if (!value) return null;
    const split = String(value).indexOf('|');
    if (split < 0) return { bucket: BUCKET_GALLERY, path: String(value) };
    return { bucket: String(value).slice(0, split), path: String(value).slice(split + 1) };
  }
  async function getMediaURL(mediaId) {
    const ref = parseMediaRef(mediaId);
    if (!ref) return '';
    const key = ref.bucket + ':' + ref.path;
    const cached = signedUrls.get(key);
    if (cached && cached.expiresAt > Date.now() + 30000) return cached.url;
    const { data, error } = await sb.storage.from(ref.bucket).createSignedUrl(ref.path, 3600);
    if (error) { console.warn('Could not sign media URL:', error); return ''; }
    signedUrls.set(key, { url:data.signedUrl, expiresAt:Date.now() + 3300000 });
    return data.signedUrl;
  }
  async function getMediaBlob(mediaId) {
    const ref = parseMediaRef(mediaId);
    if (!ref) return null;
    const { data, error } = await sb.storage.from(ref.bucket).download(ref.path);
    if (error) { console.warn('Could not download stored media:', error); return null; }
    return data;
  }
  async function removeMedia(mediaId) {
    const ref = parseMediaRef(mediaId);
    if (!ref) return;
    await sb.storage.from(ref.bucket).remove([ref.path]);
    const key = ref.bucket + ':' + ref.path;
    signedUrls.delete(key);
    if (objectUrls.has(mediaId)) { URL.revokeObjectURL(objectUrls.get(mediaId)); objectUrls.delete(mediaId); }
  }

  async function createGalleryPreview(file, mediaType) {
    let objectUrl = null;
    try {
      let source;
      let durationSeconds = 0;
      if (mediaType === 'video') {
        objectUrl = URL.createObjectURL(file);
        const video = document.createElement('video');
        video.muted = true; video.playsInline = true; video.preload = 'metadata'; video.src = objectUrl;
        await new Promise((resolve, reject) => {
          const timer = setTimeout(() => reject(new Error('Video preview timed out.')), 8000);
          video.addEventListener('loadedmetadata', () => { clearTimeout(timer); resolve(); }, { once: true });
          video.addEventListener('error', () => { clearTimeout(timer); reject(new Error('Video preview could not be read.')); }, { once: true });
          video.load();
        });
        durationSeconds = Number.isFinite(video.duration) ? Math.max(0, Math.round(video.duration)) : 0;
        if (video.duration > 0.2) {
          await new Promise(resolve => {
            const timer = setTimeout(resolve, 2500);
            video.addEventListener('seeked', () => { clearTimeout(timer); resolve(); }, { once: true });
            try { video.currentTime = Math.min(0.6, video.duration / 2); } catch { clearTimeout(timer); resolve(); }
          });
        }
        source = video;
      } else {
        source = await createImageBitmap(file);
      }
      const width = source.videoWidth || source.width || 1;
      const height = source.videoHeight || source.height || 1;
      const scale = Math.min(1, 520 / Math.max(width, height));
      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.round(width * scale));
      canvas.height = Math.max(1, Math.round(height * scale));
      const context = canvas.getContext('2d');
      if (!context) return { blob: null, durationSeconds };
      context.drawImage(source, 0, 0, canvas.width, canvas.height);
      const blob = await new Promise(resolve => canvas.toBlob(resolve, 'image/webp', 0.78));
      if (source && typeof source.close === 'function') source.close();
      return { blob: blob?.type === 'image/webp' ? blob : null, durationSeconds };
    } catch (error) {
      console.warn('Lovers could not create a gallery preview:', error);
      return { blob: null, durationSeconds: 0 };
    } finally {
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    }
  }

  const pageMeta = {
    home: ['A LITTLE PLACE FOR US', 'Our corner'], chat: ['JUST BETWEEN YOU TWO', 'Private chat'], gallery: ['A HOME FOR YOUR MEMORIES', 'Gallery'],
    calendar: ['THE IMPORTANT DAYS', 'Calendar'], bucket: ['SOMEDAY, TOGETHER', 'Bucket list'], voices: ['THE SOUNDS YOU WANT TO KEEP', 'Voice library'],
    stickers: ['A LITTLE EXTRA PERSONALITY', 'Stickers'], saved: ['KEEP THE ONES THAT MATTER', 'Saved messages'], notes: ['THOUGHTS AND LITTLE DETAILS', 'Shared notes'],
    storage: ['KEEP IT LIGHT', 'Storage'], export: ['A COPY OF YOUR LITTLE WORLD', 'Export backup']
  };

  function showToast(message) {
    const toast = $('#toast');
    toast.textContent = message;
    toast.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => toast.classList.remove('show'), 2300);
  }

  function navigate(page) {
    if (!pageMeta[page]) return;
    currentPage = page;
    if (page !== 'gallery' && galleryObserver) { galleryObserver.disconnect(); galleryObserver = null; }
    $$('.page').forEach(section => section.classList.toggle('active', section.dataset.page === page));
    $$('.nav-item, .mobile-bottom-nav button').forEach(button => button.classList.toggle('active', button.dataset.nav === page));
    $('#page-eyebrow').textContent = pageMeta[page][0];
    $('#page-title').textContent = pageMeta[page][1];
    $('#sidebar')?.classList.remove('open');
    $('.sidebar').classList.remove('open');
    $('#mobile-more-sheet').hidden = true;
    if (page === 'chat') $('#chat-message-input').focus({ preventScroll: true });
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  function modal(title, body, eyebrow = 'A LITTLE DETAIL') {
    $('#modal-title').textContent = title;
    $('#modal-eyebrow').textContent = eyebrow;
    $('#modal-body').innerHTML = body;
    $('#modal-backdrop').hidden = false;
    document.body.classList.add('modal-open');
    setTimeout(() => $('#modal-body input:not([type=hidden]), #modal-body textarea, #modal-body select')?.focus(), 20);
  }
  function closeModal() {
    $('#modal-backdrop').hidden = true;
    $('#modal-body').innerHTML = '';
    document.body.classList.remove('modal-open');
    pendingFiles = [];
    pendingPhotoSource = null;
    pendingVoiceFile = null;
    pendingStickerFile = null;
  }

  function updateTimer() {
    const now = new Date();
    let total = Math.max(0, Math.floor((now - START_DATE) / 1000));
    const days = Math.floor(total / 86400); total %= 86400;
    const hours = Math.floor(total / 3600); total %= 3600;
    const minutes = Math.floor(total / 60); const seconds = total % 60;
    $('#timer-days').textContent = String(days);
    $('#timer-hours').textContent = String(hours).padStart(2, '0');
    $('#timer-minutes').textContent = String(minutes).padStart(2, '0');
    $('#timer-seconds').textContent = String(seconds).padStart(2, '0');
  }

  function getEventsForDate(dateKey) {
    const [year, month, day] = dateKey.split('-').map(Number);
    return state.events.filter(event => {
      if (event.date === dateKey) return true;
      if (!event.repeat) return false;
      const eventDate = new Date(`${event.date}T12:00:00`);
      return eventDate.getMonth() + 1 === month && eventDate.getDate() === day && year >= eventDate.getFullYear();
    });
  }

  function renderHome() {
    const today = new Date();
    $('#today-label').textContent = today.toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
    const next = [...state.events].map(event => {
      let date = new Date(`${event.date}T12:00:00`);
      if (event.repeat && date < today) {
        date = new Date(today.getFullYear(), date.getMonth(), date.getDate(), 12);
        if (date < today) date.setFullYear(date.getFullYear() + 1);
      }
      return { ...event, nextDate: date };
    }).filter(event => event.nextDate >= new Date(today.getFullYear(), today.getMonth(), today.getDate())).sort((a,b)=>a.nextDate-b.nextDate).slice(0,3);
    $('#upcoming-events').innerHTML = next.length ? next.map(event => `<div class="upcoming-item"><div class="date-badge ${event.color === 'pink' ? 'pink' : ''}"><strong>${event.nextDate.getDate()}</strong><small>${event.nextDate.toLocaleDateString(undefined,{month:'short'})}</small></div><div><strong>${escapeHTML(event.title)}</strong><small>${event.nextDate.toLocaleDateString(undefined,{weekday:'long',year:'numeric'})}</small></div></div>`).join('') : '<p class="muted small">No dates coming up yet.</p>';
    const open = state.bucket.filter(item => !item.done).slice(0,3);
    $('#home-bucket-list').innerHTML = open.map(item => `<div class="bucket-preview-item"><input class="bucket-check" type="checkbox" data-bucket-check="${item.id}"><span><strong>${escapeHTML(item.title)}</strong><small>A little plan for another day</small></span></div>`).join('') || '<p class="muted small">Your list is all caught up.</p>';
    $('#stat-photos').textContent = String(state.photos.length || 0);
    $('#stat-messages').textContent = Number(state.messageCount || state.messages.length).toLocaleString();
    $('#stat-voices').textContent = state.voices.length;
    $('#stat-events').textContent = state.events.length;
    const totalPhotos = state.photos.length;
  }

  function renderCalendar() {
    const year = currentMonth.getFullYear(), month = currentMonth.getMonth();
    $('#calendar-month').textContent = currentMonth.toLocaleDateString(undefined, { month: 'long', year: 'numeric' });
    const firstDay = new Date(year, month, 1);
    const mondayOffset = (firstDay.getDay() + 6) % 7;
    const start = new Date(year, month, 1 - mondayOffset);
    const todayKey = localISO(new Date());
    const days = [];
    for (let i = 0; i < 42; i++) {
      const date = new Date(start); date.setDate(start.getDate() + i);
      const key = localISO(date);
      const events = getEventsForDate(key);
      days.push(`<button class="calendar-day ${date.getMonth() !== month ? 'outside' : ''} ${key === selectedDate ? 'selected' : ''} ${key === todayKey ? 'today' : ''}" data-calendar-date="${key}"><span class="day-number">${date.getDate()}</span><span class="day-dots">${events.slice(0,3).map(event => `<i class="${event.color === 'pink' ? 'pink' : ''}"></i>`).join('')}</span></button>`);
    }
    $('#calendar-days').innerHTML = days.join('');
    renderSelectedDay();
  }

  function renderSelectedDay() {
    const date = new Date(`${selectedDate}T12:00:00`);
    $('#selected-date-title').textContent = date.toLocaleDateString(undefined, { day: 'numeric', month: 'long' });
    $('#selected-date-subtitle').textContent = date.toLocaleDateString(undefined, { weekday: 'long', year: 'numeric' });
    const events = getEventsForDate(selectedDate);
    $('#calendar-event-list').innerHTML = events.length ? events.map(event => `<div class="event-card"><span class="event-stripe ${event.color === 'pink' ? 'pink' : ''}"></span><div><strong>${escapeHTML(event.title)}</strong><small>${escapeHTML(event.description || 'A date to remember')}${event.repeat ? ' · Every year' : ''}</small></div><button class="event-delete" data-delete-event="${event.id}" title="Remove event">×</button></div>`).join('') : '<p class="muted small">Nothing planned for this day. Leave room for a surprise.</p>';
  }

  function renderBucket() {
    const open = state.bucket.filter(item => !item.done);
    const done = state.bucket.filter(item => item.done);
    $('#bucket-open-label').textContent = `${open.length} ideas`;
    $('#bucket-complete-label').textContent = `${done.length} memories`;
    $('#bucket-done-count').textContent = done.length;
    $('#bucket-total-count').textContent = state.bucket.length;
    $('#bucket-progress-fill').style.width = `${state.bucket.length ? done.length / state.bucket.length * 100 : 0}%`;
    $('#bucket-progress-caption').textContent = done.length ? 'Look at all the things you have done.' : 'One little thing at a time.';
    const makeRow = item => `<div class="bucket-row ${item.done ? 'completed' : ''}"><input type="checkbox" data-bucket-check="${item.id}" ${item.done ? 'checked' : ''} aria-label="Mark ${escapeHTML(item.title)} complete"><span>${escapeHTML(item.title)}</span><small>${item.done ? 'Done together' : 'One day'}</small><button class="row-delete" data-delete-bucket="${item.id}" aria-label="Delete idea">×</button></div>`;
    $('#bucket-open-list').innerHTML = open.map(makeRow).join('') || '<p class="muted small">Nothing on the list. Add a new idea whenever one comes up.</p>';
    $('#bucket-complete-list').innerHTML = done.map(makeRow).join('') || '<p class="muted small">The first memory is waiting to happen.</p>';
  }

  function albumCoverClass(album) { return `cover-${album.cover || 'new'}`; }
  function renderGallery() {
    $('#gallery-total-label').textContent = `${state.albums.length} albums · ${state.photos.length} memories`;
    const filteredAlbums = state.albums.filter(album => galleryFilter !== 'recent' || state.photos.some(photo => photo.albumId === album.id));
    $('#album-grid').innerHTML = filteredAlbums.map(album => {
      const count = state.photos.filter(photo => photo.albumId === album.id).length;
      return `<article class="album-card" data-open-album="${album.id}" tabindex="0" role="button"><div class="album-cover ${albumCoverClass(album)}"><span class="cover-mark">${album.cover === 'trips' ? '⌁' : album.cover === 'birthdays' ? '✦' : '♡'}</span></div><div class="album-content"><strong>${escapeHTML(album.name)}</strong><p>${escapeHTML(album.description || 'A collection of memories')}</p><div class="album-meta"><span>${count} ${count === 1 ? 'memory' : 'memories'}</span><span>${shortDate(album.created)}</span></div></div></article>`;
    }).join('') || '<p class="muted small">Create your first album to get started.</p>';
    if (activeAlbumId) renderAlbumDetail();
  }

  async function renderAlbumDetail() {
    const album = state.albums.find(item => item.id === activeAlbumId);
    if (!album) { activeAlbumId = null; $('#gallery-album-view').hidden = false; $('#gallery-detail-view').hidden = true; return; }
    $('#gallery-album-view').hidden = true;
    $('#gallery-detail-view').hidden = false;
    $('#gallery-heading').textContent = 'Our gallery';
    $('#gallery-subtitle').textContent = 'A small collection of moments, easy to revisit.';
    $('#album-detail-title').textContent = album.name;
    $('#album-detail-description').textContent = album.description || `${state.photos.filter(p=>p.albumId===album.id).length} memories`;
    const photos = state.photos.filter(photo => photo.albumId === album.id).sort((a,b)=>b.date.localeCompare(a.date));
    $('#edit-album').hidden = album.createdBy !== sessionUser?.id;
    $('#photo-grid').innerHTML = photos.map(photo => `<article class="photo-card" data-open-photo="${photo.id}" tabindex="0"><div class="photo-art tone-${photo.tone || 1}" id="photo-art-${photo.id}"><span>${photo.mediaType === 'video' ? '▶' : '✦'}</span></div><div class="photo-card-info"><span>${escapeHTML(photo.caption || shortDate(photo.date))}</span>${photo.uploadedBy === sessionUser?.id ? `<button data-delete-photo="${photo.id}" title="Remove memory">×</button>` : ''}</div></article>`).join('');
    $('#empty-album').hidden = photos.length > 0;
    $('#photo-grid').hidden = photos.length === 0;
    galleryObserver?.disconnect();
    galleryObserver = null;
    const loadPreview = async (photo, art) => {
      // Prefer the lightweight thumbnail for album grids; full media opens only on demand.
      const previewRef = photo.thumbnailPath ? BUCKET_GALLERY + '|' + photo.thumbnailPath : photo.mediaId;
      const url = await getMediaURL(previewRef);
      if (!url || !art?.isConnected) return;
      if (photo.mediaType === 'video') art.innerHTML = `<img src="${url}" alt="Video preview" loading="lazy"><span>▶</span>`;
      else art.innerHTML = `<img src="${url}" alt="${escapeHTML(photo.caption)}" loading="lazy"><span class="photo-image-glow"></span>`;
    };
    if ('IntersectionObserver' in window) {
      galleryObserver = new IntersectionObserver(entries => {
        for (const entry of entries) {
          if (!entry.isIntersecting) continue;
          const photo = photos.find(item => item.id === entry.target.dataset.photoId);
          galleryObserver?.unobserve(entry.target);
          if (photo) loadPreview(photo, entry.target);
        }
      }, { root: null, rootMargin: '320px 0px' });
      photos.filter(photo => photo.mediaId).forEach(photo => {
        const art = $(`#photo-art-${CSS.escape(photo.id)}`);
        if (art) { art.dataset.photoId = photo.id; galleryObserver.observe(art); }
      });
    } else {
      for (const photo of photos.filter(item => item.mediaId)) {
        const art = $(`#photo-art-${CSS.escape(photo.id)}`);
        await loadPreview(photo, art);
      }
    }
  }

  function renderVoices() {
    const groups = { husband: state.voices.filter(v=>v.owner==='husband'), princess: state.voices.filter(v=>v.owner==='princess'), unassigned: state.voices.filter(v=>!v.owner) };
    $('#husband-voice-count').textContent = groups.husband.length;
    $('#princess-voice-count').textContent = groups.princess.length;
    $('#voice-storage-count').textContent = `${state.voices.length} items`;
    $('#unassigned-panel').hidden = !groups.unassigned.length;
    const renderItem = voice => `<div class="voice-item"><button class="voice-play" data-play-voice="${voice.id}" aria-label="Play recording">▶</button><div class="voice-item-copy"><strong>${escapeHTML(voice.title)}</strong><small>${prettyDate(voice.date)} · ${escapeHTML(voice.duration || 'Audio file')}</small></div><div class="voice-actions"><button data-change-voice="${voice.id}" title="Change collection">↔</button>${voice.uploadedBy === sessionUser?.id ? `<button data-delete-voice="${voice.id}" title="Delete recording">×</button>` : ''}</div></div>`;
    $('#husband-voice-list').innerHTML = groups.husband.map(renderItem).join('') || '<p class="muted small">No recordings in this collection yet.</p>';
    $('#princess-voice-list').innerHTML = groups.princess.map(renderItem).join('') || '<p class="muted small">No recordings in this collection yet.</p>';
    $('#unassigned-voice-list').innerHTML = groups.unassigned.map(renderItem).join('');
  }

  function renderStickers() {
    const items = state.stickers.filter(sticker => activeStickerCategory === 'all' || sticker.category === activeStickerCategory);
    const label = { husband: 'The husband', wife: 'The wife', us: 'Us', other: 'Other' };
    $('#sticker-grid').innerHTML = items.map(sticker => `<article class="sticker-card"><div class="sticker-art" id="sticker-art-${sticker.id}">${sticker.emoji || '✦'}</div><small>${escapeHTML(sticker.label)} · ${label[sticker.category] || 'Other'}</small>${sticker.ownerId === sessionUser?.id ? `<button data-edit-sticker="${sticker.id}">Move</button><button data-delete-sticker="${sticker.id}">Remove</button>` : ''}</article>`).join('') || '<div class="empty-state"><div class="empty-icon">✳</div><strong>No stickers in this section</strong><p>Add a sticker and choose its collection.</p></div>';
    state.stickers.filter(s=>s.mediaId).forEach(async sticker => {
      const url = await getMediaURL(sticker.mediaId);
      const art = $(`#sticker-art-${CSS.escape(sticker.id)}`);
      if (url && art) art.innerHTML = `<img src="${url}" alt="${escapeHTML(sticker.label)}" loading="lazy">`;
    });
  }

  function renderChat(filter = '') {
    const messages = state.messages.filter(message => !filter || (message.body || '').toLowerCase().includes(filter.toLowerCase()));
    $('#chat-messages').innerHTML = `<div class="chat-day-label">Today · just now</div>` + messages.map(message => {
      const mine = message.sender === 'me';
      const media = message.kind === 'image' ? `<div class="chat-image-preview" data-message-image="${message.id}" role="img" aria-label="Shared image preview">▧</div>` : message.kind === 'audio' ? `<div class="chat-audio-preview" data-message-audio="${message.id}"><span>♫</span><small>Audio message</small></div>` : message.kind === 'sticker' ? `<div class="chat-image-preview sticker-message-image" data-message-sticker="${message.id}">✳</div>` : '';
      const noText = message.kind === 'image' || message.kind === 'audio' || message.kind === 'sticker';
      return `<div class="chat-message ${mine ? 'mine' : ''}"><div class="chat-bubble">${media}${noText ? '' : escapeHTML(message.body)}</div><div class="chat-meta"><span>${message.time || ''}</span>${message.reaction ? `<span>${escapeHTML(message.reaction)}</span>` : ''}<button data-react-message="${message.id}">React</button><button data-save-message="${message.id}">${state.saved.includes(message.id) ? 'Saved ✓' : 'Save ♡'}</button>${message.kind === 'image' ? `<button data-save-image="${message.id}">Save to album</button>` : ''}${message.kind === 'audio' ? `<button data-save-voice-message="${message.id}">Save to voice library</button>` : ''}${mine ? `<button data-unsend-chat="${message.id}">···</button>` : ''}</div></div>`;
    }).join('') || '<p class="muted small">No matching messages.</p>';
    const container = $('#chat-messages');
    container.scrollTop = container.scrollHeight;
    messages.filter(message => (message.kind === 'image' || message.kind === 'audio') && message.mediaId || message.kind === 'sticker').forEach(async message => {
      if (message.kind === 'sticker') {
        const target = $(`[data-message-sticker="${CSS.escape(message.id)}"]`);
        const stickerPath = (message.body || '').startsWith('up:') ? message.body.slice(3) : '';
        const url = stickerPath ? await getMediaURL(BUCKET_PROFILE + '|' + stickerPath) : '';
        if (url && target) target.innerHTML = `<img src="${url}" alt="Shared sticker" loading="lazy" style="max-width:120px;max-height:120px">`;
      } else if (message.kind === 'image') {
        const url = await getMediaURL(message.mediaId);
        const target = $(`[data-message-image="${CSS.escape(message.id)}"]`);
        if (url && target) target.innerHTML = `<img src="${url}" alt="Shared photo" loading="lazy">`;
      } else {
        const url = await getMediaURL(message.mediaId);
        const target = $(`[data-message-audio="${CSS.escape(message.id)}"]`);
        if (url && target) target.innerHTML = `<audio controls preload="none" src="${url}"></audio>`;
      }
    });
  }

  function renderSaved() {
    const messages = state.savedMessageRows;
    $('#saved-count').textContent = `${messages.length} saved`;
    $('#saved-empty').hidden = messages.length > 0;
    $('#saved-list').innerHTML = messages.map(message => `<article class="saved-card"><span class="saved-heart">♡</span><div class="saved-copy"><p>${message.kind === 'image' ? 'A shared photo' : message.kind === 'sticker' ? 'A shared sticker' : message.kind === 'audio' ? 'A voice message' : escapeHTML(message.body)}</p><small>${message.sender === 'me' ? 'You' : 'My Partner'} · ${message.date || 'Today'} at ${message.time || ''}</small></div><div class="saved-card-actions"><button data-toggle-pin="${message.id}" title="Toggle pin">${message.pinned ? 'Pinned' : 'Pin'}</button><button data-unsave-message="${message.id}" title="Remove saved message">×</button></div></article>`).join('');
  }

  function renderNotes() {
    $('#notes-empty').hidden = state.notes.length > 0;
    $('#notes-grid').innerHTML = state.notes.map(note => `<article class="note-card"><h3>${escapeHTML(note.title)}</h3><p>${escapeHTML(note.content)}</p><div class="note-card-footer"><span>Updated ${shortDate(note.updated)}</span><button data-edit-note="${note.id}">Edit ↗</button></div></article>`).join('');
  }

  function renderAll() {
    renderHome(); renderCalendar(); renderBucket(); renderGallery(); renderVoices(); renderStickers(); renderChat(); renderSaved(); renderNotes();
    $('#profile-mini-name')?.replaceChildren();
  }

  function openEventForm() {
    modal('Add a date to remember', `<form class="modal-form" id="event-form"><label class="form-field"><span>Event name</span><input name="title" maxlength="100" required placeholder="Give this day a name"></label><label class="form-field"><span>Date</span><input name="date" type="date" required value="${selectedDate}"></label><label class="form-field"><span>A note (optional)</span><textarea name="description" maxlength="500" placeholder="Why is this day special?"></textarea></label><div class="form-inline"><label class="color-choice"><input type="radio" name="color" value="blue" checked> Blue</label><label class="color-choice"><input type="radio" name="color" value="pink"> Pink</label><label><input type="checkbox" name="repeat"> Repeat every year</label></div><div class="modal-actions"><button class="secondary-button" type="button" data-modal-cancel>Cancel</button><button class="primary-button" type="submit">Save date</button></div></form>`);
    $('#event-form').addEventListener('submit', event => {
      event.preventDefault(); const data = new FormData(event.currentTarget);
      state.events.push({ id: uid(), title: data.get('title').trim(), description: data.get('description').trim(), date: data.get('date'), color: data.get('color'), repeat: data.has('repeat') });
      saveState(); closeModal(); renderCalendar(); renderHome(); showToast('Date added to your calendar.');
    });
  }

  function openBucketForm() {
    modal('Add a little plan', `<form class="modal-form" id="bucket-form"><label class="form-field"><span>What would you like to do?</span><input name="title" required maxlength="160" placeholder="A little adventure, a small plan…"></label><div class="modal-actions"><button class="secondary-button" type="button" data-modal-cancel>Cancel</button><button class="primary-button" type="submit">Add to list</button></div></form>`);
    $('#bucket-form').addEventListener('submit', event => { event.preventDefault(); const title = new FormData(event.currentTarget).get('title').trim(); if (!title) return; state.bucket.unshift({ id: uid(), title, done: false }); saveState(); closeModal(); renderBucket(); renderHome(); showToast('Added to your bucket list.'); });
  }

  function openAlbumForm(album = null, afterSave = null) {
    const isEdit = Boolean(album);
    modal(isEdit ? 'Edit album' : 'Create a photo album', `<form class="modal-form" id="album-form"><label class="form-field"><span>Album name</span><input name="name" maxlength="80" required value="${escapeHTML(album?.name || '')}" placeholder="e.g. Little trips, birthdays…"></label><label class="form-field"><span>Description (optional)</span><textarea name="description" maxlength="240" placeholder="What moments belong here?">${escapeHTML(album?.description || '')}</textarea></label><div class="modal-actions">${isEdit ? '<button class="secondary-button" type="button" id="delete-album-from-form">Delete album</button>' : ''}<span style="flex:1"></span><button class="secondary-button" type="button" data-modal-cancel>Cancel</button><button class="primary-button" type="submit">${isEdit ? 'Save changes' : 'Create album'}</button></div></form>`);
    $('#album-form').addEventListener('submit', async event => {
      event.preventDefault(); const data = new FormData(event.currentTarget); const name = data.get('name').trim();
      if (!name) return;
      let createdAlbum = null;
      if (isEdit) { album.name = name; album.description = data.get('description').trim(); }
      else { createdAlbum = { id: uid(), name, description: data.get('description').trim(), cover: 'new', created: localISO(new Date()) }; state.albums.push(createdAlbum); }
      await saveState(); closeModal(); renderGallery(); if (activeAlbumId) renderAlbumDetail(); showToast(isEdit ? 'Album updated.' : 'Album created.');
      if (createdAlbum && afterSave) afterSave(createdAlbum);
    });
    if (isEdit) $('#delete-album-from-form').addEventListener('click', async () => {
      if (!confirm(`Delete “${album.name}”? Photos inside it will be moved to the first remaining album.`)) return;
      const fallback = state.albums.find(item => item.id !== album.id);
      const movedPhotos=state.photos.filter(p=>p.albumId===album.id); for(const photo of movedPhotos){const {error}=await sb.from('relationship_photos').update({album_id:fallback?.id||null}).eq('id',photo.id);if(error){showToast('Could not move a photo before deleting this album: '+error.message);return;}photo.albumId=fallback?.id||null;}
      state.albums = state.albums.filter(item => item.id !== album.id);
      activeAlbumId = null; await saveState(); closeModal(); renderGallery(); showToast('Album deleted.');
    });
  }

  function chooseAlbumForChatImage(message) {
    if (!state.albums.length) { openAlbumForm(null, () => chooseAlbumForChatImage(message)); return; }
    const options = state.albums.map((album, index) => `<label class="album-choice"><input type="radio" name="albumId" value="${album.id}" ${index === 0 ? 'checked' : ''}><span><strong>${escapeHTML(album.name)}</strong><small>${state.photos.filter(p=>p.albumId===album.id).length} memories</small></span></label>`).join('');
    modal('Save this picture to…', `<form class="modal-form" id="choose-chat-image-form"><p class="modal-hint">Choose an album before saving this picture from your chat.</p><div class="album-choice-list">${options}</div><button class="text-link" type="button" id="create-album-from-chat">＋ Create a new album</button><div class="modal-actions"><button class="secondary-button" type="button" data-modal-cancel>Cancel</button><button class="primary-button" type="submit">Save to album</button></div></form>`, 'GALLERY');
    $('#choose-chat-image-form').addEventListener('submit', async event => {
      event.preventDefault(); const albumId = new FormData(event.currentTarget).get('albumId');
      if (!albumId) return;
      const blob=await getMediaBlob(message.mediaId); if(!blob){showToast('Could not access the chat photo.');return;}
      const path=sessionUser.id+'/saved-chat-'+uid()+'.jpg';
      const {error:uploadError}=await sb.storage.from(BUCKET_GALLERY).upload(path,blob,{contentType:blob.type||'image/jpeg',cacheControl:'31536000',upsert:false});
      if(uploadError){showToast('Could not copy photo to the gallery: '+uploadError.message);return;}
      const {data,error}=await sb.from('relationship_photos').insert({storage_path:path,caption:message.body||'Saved from chat',photo_date:localISO(new Date()),uploaded_by:sessionUser.id,album_id:albumId,media_type:'image',source_message_id:message.dbId}).select('*').single();
      if(error){await sb.storage.from(BUCKET_GALLERY).remove([path]);showToast('Could not save photo: '+error.message);return;}
      state.photos.push({id:data.id,albumId:data.album_id,caption:data.caption,date:data.photo_date,tone:2,mediaId:BUCKET_GALLERY+'|'+path,storagePath:path,mediaType:'image',sourceMessageId:message.dbId});
      closeModal(); renderGallery(); renderHome(); showToast('Picture saved to your chosen album.');
    });
    $('#create-album-from-chat').addEventListener('click', () => { closeModal(); openAlbumForm(null, () => chooseAlbumForChatImage(message)); });
  }

  function chooseAlbumForPhotos(files, source = 'upload') {
    pendingFiles = [...files]; pendingPhotoSource = source;
    if (!pendingFiles.length) return;
    if (!state.albums.length) { const keep = pendingFiles.slice(); openAlbumForm(null, () => chooseAlbumForPhotos(keep, source)); return; }
    const options = state.albums.map((album, index) => `<label class="album-choice"><input type="radio" name="albumId" value="${album.id}" ${index === 0 ? 'checked' : ''}><span><strong>${escapeHTML(album.name)}</strong><small>${state.photos.filter(p=>p.albumId===album.id).length} memories</small></span></label>`).join('');
    modal('Choose an album first', `<form class="modal-form" id="choose-album-form"><p class="modal-hint">Your ${pendingFiles.length} selected ${pendingFiles.length===1?'file':'files'} will only be added after you choose where they belong.</p><div class="album-choice-list">${options}</div><label class="form-field"><span>Memory date</span><input name="memoryDate" type="date" required value="${localISO(new Date())}"></label><button class="text-link" type="button" id="create-album-from-picker">＋ Create a new album</button><div class="modal-actions"><button class="secondary-button" type="button" data-modal-cancel>Cancel</button><button class="primary-button" type="submit">Save to album</button></div></form>`, 'GALLERY');
    $('#choose-album-form').addEventListener('submit', async event => {
      event.preventDefault(); const formData = new FormData(event.currentTarget); const albumId = formData.get('albumId'); const memoryDate = formData.get('memoryDate') || localISO(new Date());
      if (!albumId) return;
      const selectedFiles = pendingFiles.slice(); closeModal();
      let savedCount = 0;
      for (const file of selectedFiles) {
        const mediaType = file.type.startsWith('video/') ? 'video' : 'image';
        const maxBytes = mediaType === 'video' ? 50 * 1024 * 1024 : 12 * 1024 * 1024;
        if ((!file.type.startsWith('image/') && mediaType === 'image') || file.size > maxBytes) {
          showToast(file.name + ': unsupported file or size limit exceeded.');
          continue;
        }
        const ext = (file.name.split('.').pop() || (mediaType === 'video' ? 'mp4' : 'jpg')).toLowerCase().replace(/[^a-z0-9]/g, '');
        const path = sessionUser.id + '/memory-' + uid() + '.' + ext;
        const { error: uploadError } = await sb.storage.from(BUCKET_GALLERY).upload(path, file, {
          contentType: file.type || (mediaType === 'video' ? 'video/mp4' : 'image/jpeg'), cacheControl: '31536000', upsert: false,
        });
        if (uploadError) { showToast('Upload failed for ' + file.name + ': ' + uploadError.message); continue; }
        let thumbnailPath = null;
        const preview = await createGalleryPreview(file, mediaType);
        if (preview.blob?.size) {
          const candidatePath = sessionUser.id + '/_thumbnails/' + uid() + '.webp';
          const { error: thumbError } = await sb.storage.from(BUCKET_GALLERY).upload(candidatePath, preview.blob, {
            contentType: 'image/webp', cacheControl: '31536000', upsert: false,
          });
          if (thumbError) console.warn('Gallery preview upload failed; original media is still saved:', thumbError.message);
          else thumbnailPath = candidatePath;
        }
        const { data, error } = await sb.from('relationship_photos').insert({
          storage_path: path, thumbnail_path: thumbnailPath, thumbnail_created_by: thumbnailPath ? sessionUser.id : null,
          thumbnail_created_at: thumbnailPath ? new Date().toISOString() : null,
          caption: file.name.replace(/\.[^.]+$/, '').slice(0, 180), photo_date: memoryDate,
          uploaded_by: sessionUser.id, album_id: albumId, media_type: mediaType, duration_seconds: preview.durationSeconds || 0,
        }).select('*').single();
        if (error) {
          await sb.storage.from(BUCKET_GALLERY).remove([path]);
          if (thumbnailPath) await sb.storage.from(BUCKET_GALLERY).remove([thumbnailPath]);
          showToast('Could not save ' + file.name + ': ' + error.message); continue;
        }
        state.photos.push({ id: data.id, albumId: data.album_id, caption: data.caption, date: data.photo_date,
          mediaType: data.media_type, mediaId: BUCKET_GALLERY + '|' + data.storage_path, storagePath: data.storage_path,
          thumbnailPath: data.thumbnail_path, size: file.size, tone: 1 });
        savedCount++;
      }
      renderGallery(); if (activeAlbumId) renderAlbumDetail(); renderHome(); showToast(`${savedCount} ${savedCount===1?'memory':'memories'} saved to your album.`);
    });
    $('#create-album-from-picker').addEventListener('click', () => {
      const keep = pendingFiles.slice(); closeModal(); openAlbumForm(null, album => chooseAlbumForPhotos(keep, source));
    });
  }

  function openVoiceOwnerModal(file, existingVoice = null) {
    pendingVoiceFile = file || null;
    const selected = existingVoice?.owner || 'husband';
    modal(existingVoice ? 'Move this recording' : 'Save this voice to…', `<form class="modal-form" id="voice-owner-form"><p class="modal-hint">Choose which collection this recording belongs to.</p><label class="form-field"><span>Voice collection</span><select name="owner" required><option value="husband" ${selected==='husband'?'selected':''}>Voices by husband</option><option value="princess" ${selected==='princess'?'selected':''}>Voices by princess</option></select></label><label class="form-field"><span>Recording date</span><input name="voiceDate" type="date" required value="${existingVoice?.date || localISO(new Date())}"></label><div class="modal-actions"><button class="secondary-button" type="button" data-modal-cancel>Cancel</button><button class="primary-button" type="submit">${existingVoice?'Move recording':'Save voice'}</button></div></form>`);
    $('#voice-owner-form').addEventListener('submit', async event => {
      event.preventDefault();
      const formData = new FormData(event.currentTarget);
      const owner = formData.get('owner');
      const voiceDate = formData.get('voiceDate') || localISO(new Date());
      if (existingVoice) {
        const { data, error } = await sb.from('relationship_voice_records').update({ voice_owner: owner, voice_date: voiceDate }).eq('id', existingVoice.id).select('*').single();
        if (error) { showToast('Could not move recording: ' + error.message); return; }
        existingVoice.owner = data.voice_owner;
        existingVoice.date = data.voice_date;
      } else if (file) {
        if (file.size > 20 * 1024 * 1024) { showToast('Voice file must be 20 MB or smaller.'); return; }
        const ext = (file.name.split('.').pop() || 'webm').toLowerCase().replace(/[^a-z0-9]/g, '');
        const path = sessionUser.id + '/voice-' + uid() + '.' + ext;
        const { error: uploadError } = await sb.storage.from(BUCKET_VOICE).upload(path, file, { contentType: file.type || 'audio/webm', cacheControl: '31536000', upsert: false });
        if (uploadError) { showToast('Voice upload failed: ' + uploadError.message); return; }
        const { data, error } = await sb.from('relationship_voice_records').insert({
          storage_path: path, title: file.name.replace(/\.[^.]+$/, '').slice(0, 120) || 'Untitled recording',
          voice_date: voiceDate, voice_owner: owner, uploaded_by: sessionUser.id, duration_seconds: 0,
        }).select('*').single();
        if (error) { await sb.storage.from(BUCKET_VOICE).remove([path]); showToast('Could not save voice: ' + error.message); return; }
        state.voices.push({ id: data.id, title: data.title, date: data.voice_date, owner: data.voice_owner,
          duration: 'Audio file', mediaId: BUCKET_VOICE + '|' + data.storage_path, storagePath: data.storage_path });
      }
      closeModal(); renderVoices(); showToast(existingVoice ? 'Recording collection updated.' : 'Voice saved to your library.');
    });
  }

  function openStickerCategoryModal(file, existingSticker = null) {
    if (file && file.size > 10 * 1024 * 1024) { showToast('Sticker files must be 10 MB or smaller.'); return; }
    pendingStickerFile = file || null;
    const categories = ['husband','wife','us','other'];
    const currentCategory = existingSticker?.category || 'other';
    const options = categories.map(category => `<option value="${category}" ${currentCategory===category?'selected':''}>${category==='husband'?'The husband':category==='wife'?'The wife':category==='us'?'Us':'Other'}</option>`).join('');
    modal(existingSticker ? 'Move this sticker' : 'Add a sticker', `<form class="modal-form" id="sticker-form"><label class="form-field"><span>Collection</span><select name="category">${options}</select></label><div class="modal-actions"><button class="secondary-button" type="button" data-modal-cancel>Cancel</button><button class="primary-button" type="submit">${existingSticker?'Save collection':'Add sticker'}</button></div></form>`);
    $('#sticker-form').addEventListener('submit', async event => {
      event.preventDefault(); const category = new FormData(event.currentTarget).get('category');
      if (existingSticker) {
        const { data, error } = await sb.from('custom_stickers').update({category}).eq('id', Number(existingSticker.id)).select('*').single();
        if (error) { showToast('Could not move sticker: ' + error.message); return; }
        existingSticker.category = data.category;
        closeModal(); renderStickers(); showToast('Sticker collection updated.'); return;
      }
      if (!file) return;
      const ext=(file.name.split('.').pop()||'png').toLowerCase().replace(/[^a-z0-9]/g,''); const path=sessionUser.id+'/sticker-'+uid()+'.'+ext;
      const {error:uploadError}=await sb.storage.from(BUCKET_PROFILE).upload(path,file,{contentType:file.type||'image/png',cacheControl:'31536000',upsert:false});
      if(uploadError){showToast('Sticker upload failed: '+uploadError.message);return;}
      const {data:row,error}=await sb.from('custom_stickers').insert({owner_id:sessionUser.id,path,category}).select('*').single();
      if(error){await sb.storage.from(BUCKET_PROFILE).remove([path]);showToast('Could not save sticker: '+error.message);return;}
      state.stickers.push({id:String(row.id),path:row.path,mediaId:BUCKET_PROFILE+'|'+row.path,label:'Sticker',category:row.category});
      closeModal(); renderStickers(); showToast('Sticker added to your collection.');
    });
  }

  function openNoteForm(note = null) {
    modal(note ? 'Edit shared note' : 'New shared note', `<form class="modal-form" id="note-form"><label class="form-field"><span>Title</span><input name="title" maxlength="120" required value="${escapeHTML(note?.title || '')}" placeholder="Give this note a name"></label><label class="form-field"><span>Note</span><textarea name="content" maxlength="12000" rows="6" placeholder="Write your plans, ideas or anything you want to keep…">${escapeHTML(note?.content || '')}</textarea></label><div class="modal-actions">${note ? '<button class="secondary-button" id="delete-note" type="button">Delete</button>' : ''}<span style="flex:1"></span><button class="secondary-button" type="button" data-modal-cancel>Cancel</button><button class="primary-button" type="submit">Save note</button></div></form>`);
    $('#note-form').addEventListener('submit', event => {
      event.preventDefault(); const data = new FormData(event.currentTarget);
      if (note) { note.title = data.get('title').trim(); note.content = data.get('content'); note.updated = localISO(new Date()); }
      else state.notes.unshift({ id: uid(), title: data.get('title').trim(), content: data.get('content'), updated: localISO(new Date()) });
      saveState(); closeModal(); renderNotes(); showToast('Note saved.');
    });
    if (note) $('#delete-note').addEventListener('click', () => { state.notes = state.notes.filter(item=>item.id!==note.id); saveState(); closeModal(); renderNotes(); showToast('Note removed.'); });
  }

  function openSettings() {
    modal('Your profile', `<form class="modal-form" id="settings-form"><label class="form-field"><span>Your display name</span><input name="name" maxlength="40" value="${escapeHTML(state.profile.name)}"></label><label class="form-field"><span>Partner display name</span><input name="partner" maxlength="40" value="${escapeHTML(state.profile.partner)}" disabled></label><label class="form-field"><span>About your space</span><textarea name="bio" maxlength="160">${escapeHTML(state.profile.bio)}</textarea></label><div class="form-inline"><label><input type="checkbox" name="notifications" ${getPreference('lovers:push-enabled')==='on' && ('Notification' in window) && Notification.permission==='granted'?'checked':''}> Enable notifications on this device</label></div><div class="modal-actions"><button class="secondary-button" type="button" id="profile-sign-out">Sign out</button><span style="flex:1"></span><button class="secondary-button" type="button" data-modal-cancel>Cancel</button><button class="primary-button" type="submit">Save changes</button></div></form>`);
    $('#settings-form').elements.notifications.addEventListener('change', async event => {
      const checkbox = event.currentTarget;
      if (checkbox.checked) { const enabled = await registerWebPushNotifications(true); if (!enabled) checkbox.checked = false; }
      else await disableWebPushNotifications();
    });
    $('#settings-form').addEventListener('submit', event => {
      event.preventDefault(); const data = new FormData(event.currentTarget);
      state.profile.name = data.get('name').trim() || 'You'; state.profile.bio = data.get('bio').trim(); state.profile.notifications = getPreference('lovers:push-enabled') === 'on';
      sb.from('profiles').update({display_name:state.profile.name,bio:state.profile.bio}).eq('id',sessionUser.id).then(({error})=>{if(error)showToast('Profile update failed: '+error.message);}); closeModal(); $$('.profile-mini-copy strong').forEach(node=>node.textContent=state.profile.name); $('.profile-mini-copy small').textContent='Your profile'; $$('.avatar-blue').forEach(node=>node.textContent=(state.profile.name||'Y').trim().charAt(0).toUpperCase()); $('.top-avatar .avatar')?.replaceChildren(document.createTextNode((state.profile.name||'Y').trim().charAt(0).toUpperCase())); showToast('Profile updated.');
    });
    $('#profile-sign-out')?.addEventListener('click',async()=>{closeModal();await sb.auth.signOut();});
  }

  async function toggleSaveMessage(id) {
    const message=state.messages.find(m=>m.id===String(id)); if(!message?.dbId)return;
    const saved=state.saved.includes(String(id));
    const {error}=await sb.rpc('set_message_saved',{p_message_id:message.dbId,p_saved:!saved,p_pinned:message.pinned||false});
    if(error){showToast('Could not update saved message: '+error.message);return;}
    if(saved)state.saved=state.saved.filter(item=>item!==String(id));else state.saved.unshift(String(id));
    message.saved=!saved;
    if (saved) state.savedMessageRows=state.savedMessageRows.filter(item=>item.id!==String(id));
    else if (!state.savedMessageRows.some(item=>item.id===String(id))) state.savedMessageRows.unshift(message);
    renderChat($('#chat-filter').value); renderSaved(); showToast(!saved?'Message saved.':'Message removed from saved.');
  }

  function openSearch() {
    $('#search-overlay').hidden = false; $('#global-search-input').value = ''; $('#search-results').innerHTML = '<p class="muted small">Start typing to search your shared space.</p>';
    setTimeout(() => $('#global-search-input').focus(), 20);
  }
  function searchAll(value) {
    const q = value.trim().toLowerCase();
    if (!q) { $('#search-results').innerHTML = '<p class="muted small">Start typing to search your shared space.</p>'; return; }
    const results = [];
    state.messages.filter(item=>(item.body||'').toLowerCase().includes(q)).forEach(item=>results.push({ title: item.kind==='image'?'A shared photo':item.body, detail: `Message · ${item.date} ${item.time}`, page:'chat' }));
    state.photos.filter(item=>(item.caption||'').toLowerCase().includes(q)).forEach(item=>results.push({ title:item.caption||'A photo', detail:`Gallery · ${prettyDate(item.date)}`, page:'gallery', albumId:item.albumId }));
    state.notes.filter(item=>(item.title+' '+item.content).toLowerCase().includes(q)).forEach(item=>results.push({ title:item.title, detail:'Shared note', page:'notes' }));
    state.events.filter(item=>(item.title+' '+item.description).toLowerCase().includes(q)).forEach(item=>results.push({ title:item.title, detail:`Calendar · ${prettyDate(item.date)}`, page:'calendar' }));
    state.bucket.filter(item=>item.title.toLowerCase().includes(q)).forEach(item=>results.push({ title:item.title, detail:'Bucket list', page:'bucket' }));
    $('#search-results').innerHTML = results.length ? results.slice(0,12).map((result,index)=>`<button class="search-result" data-search-result="${index}"><strong>${escapeHTML(result.title)}</strong><small>${escapeHTML(result.detail)}</small></button>`).join('') : '<p class="muted small">No matches found. Try another word.</p>';
    $('#search-results').dataset.results = JSON.stringify(results.slice(0,12));
  }

  function crc32(bytes) {
    let crc = -1;
    for (const byte of bytes) {
      crc ^= byte;
      for (let k=0;k<8;k++) crc = (crc >>> 1) ^ (0xedb88320 & -(crc & 1));
    }
    return (crc ^ -1) >>> 0;
  }
  function zipFiles(files) {
    const encoder = new TextEncoder();
    const chunks = []; const central = []; let offset = 0;
    const u16 = n => [n & 255, (n >>> 8) & 255];
    const u32 = n => [n & 255, (n >>> 8) & 255, (n >>> 16) & 255, (n >>> 24) & 255];
    for (const file of files) {
      const name = encoder.encode(file.name);
      const data = file.data instanceof Uint8Array ? file.data : encoder.encode(String(file.data));
      const crc = crc32(data); const local = new Uint8Array([
        0x50,0x4b,0x03,0x04, 20,0, 0,0, 0,0, 0,0, 0,0,
        ...u32(crc), ...u32(data.length), ...u32(data.length), ...u16(name.length), 0,0,
        ...name, ...data
      ]);
      chunks.push(local);
      const header = new Uint8Array([
        0x50,0x4b,0x01,0x02, 20,0, 20,0, 0,0, 0,0, 0,0, 0,0,
        ...u32(crc), ...u32(data.length), ...u32(data.length), ...u16(name.length), 0,0, 0,0, 0,0, 0,0,
        ...u32(0), ...u32(offset), ...name
      ]);
      central.push(header); offset += local.length;
    }
    const centralSize = central.reduce((sum, part)=>sum+part.length,0);
    const end = new Uint8Array([0x50,0x4b,0x05,0x06, 0,0, 0,0, ...u16(files.length), ...u16(files.length), ...u32(centralSize), ...u32(offset), 0,0]);
    return new Blob([...chunks, ...central, end], { type: 'application/zip' });
  }
  async function createExport(event) {
    event.preventDefault();
    const selected = $$('input[name="export"]:checked').map(input=>input.value);
    if (!selected.length) { showToast('Choose at least one section to export.'); return; }
    const from = $('#export-from').value, to = $('#export-to').value;
    if (from && to && from > to) { showToast('The start date must be before the end date.'); return; }
    const within = date => (!from || date >= from) && (!to || date <= to);
    const data = { exportedAt: new Date().toISOString(), format: 'Lovers shared-space backup', profile: state.profile };
    if (selected.includes('messages')) { data.messages = state.messages; data.saved = state.savedMessageRows; }
    if (selected.includes('gallery')) { data.albums = state.albums; data.photos = state.photos.filter(item=>within(item.date)); }
    if (selected.includes('calendar')) data.events = state.events.filter(item=>within(item.date));
    if (selected.includes('voices')) data.voices = state.voices.filter(item=>within(item.date));
    if (selected.includes('notes')) data.notes = state.notes.filter(item=>within(item.updated));
    if (selected.includes('stickers')) { data.stickers = state.stickers; data.bucket = state.bucket; }
    const zip = zipFiles([{ name: 'lovers-backup.json', data: JSON.stringify(data, null, 2) }]);
    const url = URL.createObjectURL(zip); const link = document.createElement('a'); link.href = url; link.download = `lovers-backup-${localISO(new Date())}.zip`; link.click();
    setTimeout(()=>URL.revokeObjectURL(url), 1500);
    $('#export-status').textContent = 'Your ZIP archive has been created.'; showToast('Backup ZIP created in your browser.');
  }

  // Event delegation keeps the app lean: one listener handles each interaction family.
  document.addEventListener('click', async event => {
    const nav = event.target.closest('[data-nav]');
    if (nav) { event.preventDefault(); navigate(nav.dataset.nav); return; }
    if (event.target.closest('[data-modal-cancel]')) { closeModal(); return; }
    if (event.target.id === 'modal-close' || event.target.id === 'modal-backdrop') { if (event.target.id === 'modal-backdrop' || event.target.id === 'modal-close') closeModal(); return; }
    if (event.target.closest('#open-settings, #open-settings-top')) { openSettings(); return; }
    if (event.target.closest('#open-search')) { openSearch(); return; }
    if (event.target.closest('#close-search')) { $('#search-overlay').hidden = true; return; }
    if (event.target.closest('#mobile-menu')) { $('.sidebar').classList.toggle('open'); return; }
    if (event.target.closest('#mobile-more')) { $('#mobile-more-sheet').hidden = !$('#mobile-more-sheet').hidden; return; }
    if (event.target.closest('#add-event')) { openEventForm(); return; }
    if (event.target.closest('#add-bucket')) { openBucketForm(); return; }
    if (event.target.closest('#create-album')) { openAlbumForm(); return; }
    if (event.target.closest('#edit-album')) { const album=state.albums.find(item=>item.id===activeAlbumId); if(album) openAlbumForm(album); return; }
    if (event.target.closest('#upload-photo, #empty-upload')) { $('#gallery-file-input').click(); return; }
    if (event.target.closest('#gallery-back')) { activeAlbumId=null; $('#gallery-album-view').hidden=false; $('#gallery-detail-view').hidden=true; $('#gallery-heading').textContent='Our gallery'; $('#gallery-subtitle').textContent='Organised into albums, so the good moments are easy to find.'; return; }
    if (event.target.closest('#upload-voice')) { $('#voice-file-input').click(); return; }
    if (event.target.closest('#add-sticker')) { $('#sticker-file-input').click(); return; }
    if (event.target.closest('#add-note')) { openNoteForm(); return; }
    if (event.target.closest('#refresh-storage')) { const {data,error}=await sb.rpc('get_lovers_storage_usage'); if(error)showToast('Storage could not refresh: '+error.message); else {updateStorageMeter(data||[]);showToast('Storage updated.');} return; }
    if (event.target.closest('#send-message')) { sendMessage(); return; }
    if (event.target.closest('#chat-photo-button')) { $('#chat-image-input').click(); return; }
    if (event.target.closest('#chat-audio-button')) { $('#chat-audio-input').click(); return; }
    if (event.target.closest('#chat-sticker-button')) { openChatStickerPicker(); return; }
    if (event.target.closest('#chat-info')) { showToast('Your messages are shared securely between your two accounts.'); return; }
    const monthChange = event.target.closest('#month-prev, #month-next');
    if (monthChange) { currentMonth.setMonth(currentMonth.getMonth() + (monthChange.id === 'month-prev' ? -1 : 1)); renderCalendar(); return; }
    if (event.target.closest('#month-today')) { const today=new Date(); currentMonth=new Date(today.getFullYear(),today.getMonth(),1); selectedDate=localISO(today); renderCalendar(); return; }
    const dateButton = event.target.closest('[data-calendar-date]');
    if (dateButton) { selectedDate=dateButton.dataset.calendarDate; const d=new Date(`${selectedDate}T12:00:00`); if(d.getMonth()!==currentMonth.getMonth()) currentMonth=new Date(d.getFullYear(),d.getMonth(),1); renderCalendar(); return; }
    const delEvent = event.target.closest('[data-delete-event]');
    if (delEvent) { const ev=getEventsForDate(selectedDate).find(item=>item.id===delEvent.dataset.deleteEvent); if(ev && confirm(`Remove “${ev.title}” from the calendar?`)) { state.events=state.events.filter(item=>item.id!==ev.id); saveState(); renderCalendar(); renderHome(); } return; }
    const bucketCheck = event.target.closest('[data-bucket-check]');
    if (bucketCheck) { const item=state.bucket.find(v=>v.id===bucketCheck.dataset.bucketCheck); if(item) { item.done=bucketCheck.checked; saveState(); renderBucket(); renderHome(); } return; }
    const bucketDelete = event.target.closest('[data-delete-bucket]');
    if (bucketDelete) { state.bucket=state.bucket.filter(item=>item.id!==bucketDelete.dataset.deleteBucket); saveState(); renderBucket(); renderHome(); return; }
    const openAlbum = event.target.closest('[data-open-album]');
    if (openAlbum) { activeAlbumId=openAlbum.dataset.openAlbum; renderAlbumDetail(); return; }
    const photoDelete = event.target.closest('[data-delete-photo]');
    if (photoDelete) { event.stopPropagation(); const photo=state.photos.find(item=>item.id===photoDelete.dataset.deletePhoto); if(photo && confirm('Remove this memory from the shared gallery?')) { const {error}=await sb.from('relationship_photos').delete().eq('id',photo.id); if(error){showToast('Could not delete memory: '+error.message);return;} state.photos=state.photos.filter(item=>item.id!==photo.id); if(photo.storagePath)await sb.storage.from(BUCKET_GALLERY).remove([photo.storagePath]); if(photo.thumbnailPath)await sb.storage.from(BUCKET_GALLERY).remove([photo.thumbnailPath]); renderGallery(); renderHome(); } return; }
    const openPhoto = event.target.closest('[data-open-photo]');
    if (openPhoto && !event.target.closest('[data-delete-photo]')) { const photo=state.photos.find(item=>item.id===openPhoto.dataset.openPhoto); if(photo) openPhotoPreview(photo); return; }
    const playVoice = event.target.closest('[data-play-voice]');
    if (playVoice) { const voice=state.voices.find(item=>item.id===playVoice.dataset.playVoice); if(voice) playVoiceItem(voice); return; }
    const changeVoice = event.target.closest('[data-change-voice]');
    if (changeVoice) { const voice=state.voices.find(item=>item.id===changeVoice.dataset.changeVoice); if(voice) openVoiceOwnerModal(null,voice); return; }
    const deleteVoice = event.target.closest('[data-delete-voice]');
    if (deleteVoice) { const voice=state.voices.find(item=>item.id===deleteVoice.dataset.deleteVoice); if(voice && confirm(`Remove “${voice.title}” from the library?`)) { const {error}=await sb.from('relationship_voice_records').delete().eq('id',voice.id);if(error){showToast('Could not delete recording: '+error.message);return;}state.voices=state.voices.filter(item=>item.id!==voice.id);if(voice.storagePath)await sb.storage.from(BUCKET_VOICE).remove([voice.storagePath]);renderVoices(); } return; }
    const stickerTab = event.target.closest('[data-sticker-category]');
    if (stickerTab) { activeStickerCategory=stickerTab.dataset.stickerCategory; $$('#sticker-tabs .filter-chip').forEach(b=>b.classList.toggle('active',b===stickerTab)); renderStickers(); return; }
    const stickerEdit = event.target.closest('[data-edit-sticker]');
    if (stickerEdit) { const sticker=state.stickers.find(item=>item.id===stickerEdit.dataset.editSticker); if(sticker) openStickerCategoryModal(null,sticker); return; }
    const stickerDelete = event.target.closest('[data-delete-sticker]');
    if (stickerDelete) { const sticker=state.stickers.find(item=>item.id===stickerDelete.dataset.deleteSticker); if(sticker && confirm('Remove this sticker?')) { const {count,error:checkError}=await sb.from('messages').select('id',{count:'exact',head:true}).eq('kind','sticker').eq('body','up:'+sticker.path);if(checkError){showToast('Could not check sticker history: '+checkError.message);return;}const {error}=await sb.from('custom_stickers').delete().eq('id',Number(sticker.id)).eq('owner_id',sessionUser.id);if(error){showToast('Could not remove sticker: '+error.message);return;}state.stickers=state.stickers.filter(item=>item.id!==sticker.id);if(!count)await sb.storage.from(BUCKET_PROFILE).remove([sticker.path]);renderStickers(); } return; }
    const editCaption = event.target.closest('[data-edit-photo-caption]');
    if (editCaption) { const photo=state.photos.find(item=>item.id===editCaption.dataset.editPhotoCaption); if(photo) openPhotoCaptionForm(photo); return; }
    const reactMessage = event.target.closest('[data-react-message]');
    if (reactMessage) { openReactionPicker(reactMessage.dataset.reactMessage); return; }
    const reactEmoji = event.target.closest('[data-react-emoji]');
    if (reactEmoji) { const msg=state.messages.find(item=>item.id===reactEmoji.dataset.reactTarget); if(msg) { const {error}=await sb.from('reactions').upsert({message_id:msg.dbId,user_id:sessionUser.id,emoji:reactEmoji.dataset.reactEmoji},{onConflict:'message_id,user_id'}); if(error)showToast('Could not save reaction: '+error.message); else {msg.reaction=reactEmoji.dataset.reactEmoji;closeModal();renderChat($('#chat-filter').value);} } return; }
    const unsendChat = event.target.closest('[data-unsend-chat]');
    if (unsendChat) { const msg=state.messages.find(item=>item.id===unsendChat.dataset.unsendChat); if(msg && msg.sender==='me' && confirm('Remove this message from chat?')) { if(msg.saved){const savedResult=await sb.rpc('set_message_saved',{p_message_id:msg.dbId,p_saved:false,p_pinned:false});if(savedResult.error){showToast('Could not remove saved state: '+savedResult.error.message);return;}} const {error}=await sb.rpc('unsend_message',{msg_id:msg.dbId}); if(error)showToast('Could not remove message: '+error.message); else {state.messages=state.messages.filter(item=>item.id!==msg.id);state.saved=state.saved.filter(id=>id!==msg.id);state.savedMessageRows=state.savedMessageRows.filter(item=>item.id!==msg.id);renderChat($('#chat-filter').value);renderSaved();} } return; }
    const saveMessage = event.target.closest('[data-save-message]');
    if (saveMessage) { toggleSaveMessage(saveMessage.dataset.saveMessage); return; }
    const saveImage = event.target.closest('[data-save-image]');
    if (saveImage) { const msg=state.messages.find(item=>item.id===saveImage.dataset.saveImage); if(msg) chooseAlbumForChatImage(msg); return; }
    const saveVoiceMessage = event.target.closest('[data-save-voice-message]');
    if (saveVoiceMessage) { const msg=state.messages.find(item=>item.id===saveVoiceMessage.dataset.saveVoiceMessage); if(msg?.mediaId) { const blob=await getMediaBlob(msg.mediaId); if(blob) openVoiceOwnerModal(new File([blob], msg.body || 'Chat voice message', {type:blob.type || 'audio/webm'})); else showToast('Audio file is not available.'); } return; }
    const togglePin = event.target.closest('[data-toggle-pin]');
    if (togglePin) { const msg=state.messages.find(item=>item.id===togglePin.dataset.togglePin)||state.savedMessageRows.find(item=>item.id===togglePin.dataset.togglePin); if(msg) { const {error}=await sb.rpc('set_message_saved',{p_message_id:msg.dbId,p_saved:true,p_pinned:!msg.pinned}); if(error)showToast('Could not change pin: '+error.message);else{msg.pinned=!msg.pinned;renderSaved();} } return; }
    const unsave = event.target.closest('[data-unsave-message]');
    if (unsave) { const msg=state.messages.find(item=>item.id===unsave.dataset.unsaveMessage)||state.savedMessageRows.find(item=>item.id===unsave.dataset.unsaveMessage); if(msg){const {error}=await sb.rpc('set_message_saved',{p_message_id:msg.dbId,p_saved:false,p_pinned:false});if(error)showToast('Could not remove saved message: '+error.message);else{state.saved=state.saved.filter(id=>id!==msg.id);state.savedMessageRows=state.savedMessageRows.filter(item=>item.id!==msg.id);msg.saved=false;msg.pinned=false;renderSaved();renderChat($('#chat-filter').value);}} return; }
    const editNote = event.target.closest('[data-edit-note]');
    if (editNote) { const note=state.notes.find(item=>item.id===editNote.dataset.editNote); if(note) openNoteForm(note); return; }
    const searchResult = event.target.closest('[data-search-result]');
    if (searchResult) { const results=JSON.parse($('#search-results').dataset.results||'[]'); const result=results[Number(searchResult.dataset.searchResult)]; if(result) { $('#search-overlay').hidden=true; navigate(result.page); if(result.albumId) { activeAlbumId=result.albumId; renderAlbumDetail(); } } return; }
    const searchBackdrop = event.target.closest('#search-overlay');
    if (searchBackdrop && event.target.id==='search-overlay') { $('#search-overlay').hidden=true; return; }
    const filter = event.target.closest('[data-gallery-filter]');
    if (filter) { galleryFilter=filter.dataset.galleryFilter; $$('.gallery-filter .filter-chip').forEach(b=>b.classList.toggle('active',b===filter)); renderGallery(); return; }
    const chatSticker = event.target.closest('[data-chat-sticker]');
    if (chatSticker) { const sticker=state.stickers.find(item=>item.id===chatSticker.dataset.chatSticker); if(sticker) { const {data,error}=await sb.from('messages').insert({sender_id:sessionUser.id,receiver_id:partnerId,kind:'sticker',body:'up:'+sticker.path}).select('*').single();if(error)showToast('Sticker not sent: '+error.message);else{state.messages.push(toUiMessage(data));closeModal();renderChat();showToast('Sticker sent.');} } return; }
  });

  function openPhotoCaptionForm(photo) {
    modal('Edit memory details', `<form class="modal-form" id="photo-caption-form"><label class="form-field"><span>Caption</span><input name="caption" maxlength="180" value="${escapeHTML(photo.caption || '')}" placeholder="A little note about this memory"></label><label class="form-field"><span>Memory date</span><input name="photoDate" type="date" required value="${photo.date}"></label><div class="modal-actions"><button class="secondary-button" type="button" data-modal-cancel>Cancel</button><button class="primary-button" type="submit">Save changes</button></div></form>`);
    $('#photo-caption-form').addEventListener('submit', async event => {
      event.preventDefault(); const dataForm = new FormData(event.currentTarget);
      const caption = String(dataForm.get('caption') || '').trim(); const photoDate = String(dataForm.get('photoDate') || '');
      const {data,error}=await sb.from('relationship_photos').update({caption,photo_date:photoDate}).eq('id',photo.id).select('*').single();
      if(error){showToast('Could not update memory: '+error.message);return;}
      photo.caption=data.caption; photo.date=data.photo_date; closeModal(); renderAlbumDetail(); renderHome(); showToast('Memory updated.');
    });
  }

  function openReactionPicker(messageId) {
    const choices = ['♡','♥','😂','🥹','😍','✨','😘','🌷','💗','🤍','🔥','👏'];
    modal('Choose a reaction', `<div class="reaction-grid">${choices.map(emoji=>`<button type="button" data-react-emoji="${emoji}" data-react-target="${messageId}">${emoji}</button>`).join('')}</div><div class="modal-actions"><button class="secondary-button" type="button" data-modal-cancel>Close</button></div>`);
  }

  async function openPhotoPreview(photo) {
    const mediaUrl = photo.mediaId ? await getMediaURL(photo.mediaId) : '';
    modal(photo.caption || 'A little memory', `<div class="photo-preview-large">${mediaUrl ? (photo.mediaType==='video' ? `<video controls src="${mediaUrl}" style="width:100%;max-height:55vh;border-radius:12px"></video>` : `<img src="${mediaUrl}" alt="${escapeHTML(photo.caption)}" style="width:100%;max-height:55vh;object-fit:contain;border-radius:12px">`) : `<div class="photo-art tone-${photo.tone||1}" style="height:220px;border-radius:12px"><span>✦</span></div>`}</div><p class="muted small" style="margin:10px 0 0">${prettyDate(photo.date)} · ${escapeHTML(state.albums.find(a=>a.id===photo.albumId)?.name||'Gallery')}</p><div class="modal-actions">${photo.uploadedBy === sessionUser?.id ? `<button class="secondary-button" type="button" data-edit-photo-caption="${photo.id}">Edit caption</button>` : ''}<button class="secondary-button" type="button" data-modal-cancel>Close</button></div>`);
  }

  async function playVoiceItem(voice) {
    if (!voice.mediaId) { showToast('This recording does not have an audio file attached.'); return; }
    const url=await getMediaURL(voice.mediaId); if(!url) { showToast('The audio file is not available in this browser.'); return; }
    modal(voice.title, `<audio controls autoplay src="${url}" style="width:100%"></audio><p class="muted small">${prettyDate(voice.date)} · ${voice.owner==='husband'?'Voices by husband':'Voices by princess'}</p><div class="modal-actions"><button class="secondary-button" type="button" data-modal-cancel>Close</button></div>`);
  }

  function openChatStickerPicker() {
    const stickers=state.stickers;
    modal('Choose a sticker', `<div class="chat-sticker-picker">${stickers.map(sticker=>`<button type="button" class="sticker-card" data-chat-sticker="${sticker.id}"><div class="sticker-art">${sticker.emoji||'✦'}</div><small>${escapeHTML(sticker.label)}</small></button>`).join('') || '<p class="muted small">Add a sticker in the Stickers section first.</p>'}</div><div class="modal-actions"><button class="secondary-button" type="button" data-modal-cancel>Close</button></div>`);
    stickers.filter(s=>s.mediaId).forEach(async sticker=>{ const url=await getMediaURL(sticker.mediaId); const button=$(`[data-chat-sticker="${CSS.escape(sticker.id)}"] .sticker-art`); if(url&&button) button.innerHTML=`<img src="${url}" alt="${escapeHTML(sticker.label)}" style="max-width:100%;max-height:100%">`; });
  }

  async function sendMessage() {
    const input=$('#chat-message-input'); const body=input.value.trim();
    if(!body || !sessionUser || !partnerId)return;
    const button=$('#send-message');button.disabled=true;
    const {data,error}=await sb.from('messages').insert({sender_id:sessionUser.id,receiver_id:partnerId,kind:'text',body}).select('*').single();
    button.disabled=false;
    if(error){showToast('Message not sent: '+error.message);return;}
    state.messages.push(toUiMessage(data)); input.value=''; renderChat(); renderHome();
  }

  $('#gallery-file-input').addEventListener('change', event => { const files=[...event.target.files]; event.target.value=''; if(files.length) chooseAlbumForPhotos(files); });
  $('#voice-file-input').addEventListener('change', event => { const file=event.target.files?.[0]; event.target.value=''; if(file) openVoiceOwnerModal(file); });
  $('#sticker-file-input').addEventListener('change', event => { const file=event.target.files?.[0]; event.target.value=''; if(file) openStickerCategoryModal(file); });
  $('#chat-image-input').addEventListener('change', async event => { const file=event.target.files?.[0]; event.target.value=''; if(!file||!sessionUser||!partnerId)return; if(!file.type.startsWith('image/')||file.size>12*1024*1024){showToast('Choose an image no larger than 12 MB.');return;} const path=sessionUser.id+'/chat-'+uid()+'.'+((file.name.split('.').pop()||'jpg').toLowerCase().replace(/[^a-z0-9]/g,'')||'jpg'); const {error:uploadError}=await sb.storage.from(BUCKET_CHAT).upload(path,file,{contentType:file.type||'image/jpeg',cacheControl:'3600',upsert:false}); if(uploadError){showToast('Image upload failed: '+uploadError.message);return;} const {data,error}=await sb.from('messages').insert({sender_id:sessionUser.id,receiver_id:partnerId,kind:'image',body:file.name,image_path:path}).select('*').single(); if(error){await sb.storage.from(BUCKET_CHAT).remove([path]);showToast('Image message failed: '+error.message);return;} state.messages.push(toUiMessage(data));renderChat();showToast('Photo sent.'); });
  $('#chat-audio-input').addEventListener('change', async event => { const file=event.target.files?.[0]; event.target.value=''; if(!file||!sessionUser||!partnerId)return; if(!file.type.startsWith('audio/')||file.size>20*1024*1024){showToast('Choose an audio file no larger than 20 MB.');return;} const ext=(file.name.split('.').pop()||'webm').toLowerCase().replace(/[^a-z0-9]/g,'');const path=sessionUser.id+'/voice-'+uid()+'.'+ext;const {error:uploadError}=await sb.storage.from(BUCKET_CHAT).upload(path,file,{contentType:file.type||'audio/webm',cacheControl:'3600',upsert:false});if(uploadError){showToast('Audio upload failed: '+uploadError.message);return;}const {data,error}=await sb.from('messages').insert({sender_id:sessionUser.id,receiver_id:partnerId,kind:'audio',body:file.name,image_path:path}).select('*').single();if(error){await sb.storage.from(BUCKET_CHAT).remove([path]);showToast('Audio message failed: '+error.message);return;}state.messages.push(toUiMessage(data));renderChat();showToast('Voice message sent.'); });
  $('#chat-message-input').addEventListener('keydown', event => { if(event.key==='Enter') { event.preventDefault(); sendMessage(); } });
  $('#chat-filter').addEventListener('input', event => renderChat(event.target.value));
  $('#global-search-input').addEventListener('input', event => searchAll(event.target.value));
  $('#export-form').addEventListener('submit', createExport);
  $('#select-all-export').addEventListener('click', () => { const inputs=$$('input[name="export"]'); const all=inputs.every(input=>input.checked); inputs.forEach(input=>input.checked=!all); $('#select-all-export').textContent=all?'Select all':'Clear selection'; });
  $('#modal-close').addEventListener('click', closeModal);
  $('#modal-backdrop').addEventListener('click', event => { if(event.target.id==='modal-backdrop') closeModal(); });
  $('#open-search').addEventListener('keydown', event => { if(event.key==='Enter') openSearch(); });
  document.addEventListener('keydown', event => { if(event.key==='Escape') { if(!$('#search-overlay').hidden) $('#search-overlay').hidden=true; else if(!$('#modal-backdrop').hidden) closeModal(); else $('.sidebar').classList.remove('open'); } if((event.metaKey||event.ctrlKey)&&event.key.toLowerCase()==='k') { event.preventDefault(); openSearch(); } });

  function formatVoiceDuration(seconds) {
    const value = Number(seconds || 0);
    if (!Number.isFinite(value) || value <= 0) return 'Audio file';
    return Math.floor(value / 60) + ':' + String(Math.floor(value % 60)).padStart(2, '0');
  }
  function toUiMessage(row, reactionRows = []) {
    const sender = row.sender_id === sessionUser?.id ? 'me' : 'partner';
    const ownSave = row.saved_by?.[sessionUser?.id] || null;
    const reaction = reactionRows.find(r => r.user_id !== sessionUser?.id)?.emoji || reactionRows[0]?.emoji || '';
    const ref = row.image_path ? (row.kind === 'audio' ? BUCKET_CHAT : BUCKET_CHAT) + '|' + row.image_path : null;
    return { id:String(row.id), dbId:row.id, sender, kind:row.kind, body:row.body || '', time:new Date(row.created_at).toLocaleTimeString([], {hour:'2-digit',minute:'2-digit'}), date:new Date(row.created_at).toLocaleDateString(), reaction, mediaId:ref, pinned:Boolean(ownSave?.pinned), saved:Boolean(ownSave), raw:row };
  }
  async function loadAllData(user) {
    if (!user || isLoading) return;
    isLoading = true;
    try {
      const { data: me, error: meError } = await sb.from('profiles').select('*').eq('id', user.id).maybeSingle();
      if (meError || !me) throw meError || new Error('This account does not have a Lovers profile yet.');
      state.user = user; sessionUser = user;
      state.profile.name = me.display_name || me.username || 'You';
      state.profile.bio = me.bio || '';
      state.profile.partner = 'My Partner';
      if (!me.relationship_id) throw new Error('This account is not linked to a shared Lovers space.');
      const { data: peers, error: peerError } = await sb.from('profiles').select('*').eq('relationship_id', me.relationship_id).neq('id', user.id).limit(2);
      if (peerError) throw peerError;
      if (!peers?.length || peers.length > 1) throw new Error('Could not identify exactly one partner account in this shared space.');
      const partner = peers[0]; partnerId = partner.id; state.partnerProfile = partner; state.profile.partner = partner.display_name || partner.username || 'My Partner';
      const queries = await Promise.all([
        sb.from('relationship_events').select('*').eq('kind','event').order('event_date',{ascending:true}),
        sb.from('relationship_events').select('*').eq('kind','bucket_list').order('created_at',{ascending:false}),
        sb.from('relationship_photo_albums').select('*').order('created_at',{ascending:false}),
        sb.from('relationship_photos').select('*').order('photo_date',{ascending:false}).order('created_at',{ascending:false}),
        sb.from('relationship_voice_records').select('*').order('voice_date',{ascending:false}).order('created_at',{ascending:false}).limit(300),
        sb.from('custom_stickers').select('*').order('id',{ascending:false}).limit(300),
        sb.from('relationship_notes').select('*').order('updated_at',{ascending:false}),
        sb.from('messages').select('*').or(`and(sender_id.eq.${user.id},receiver_id.eq.${partner.id}),and(sender_id.eq.${partner.id},receiver_id.eq.${user.id})`).is('deleted_at',null).order('id',{ascending:false}).limit(500),
        sb.from('messages').select('*').contains('saved_by',{[user.id]:{}}).is('deleted_at',null).order('id',{ascending:false}).limit(500),
        sb.rpc('get_lovers_storage_usage'),
        sb.from('messages').select('id',{count:'exact',head:true}).or(`and(sender_id.eq.${user.id},receiver_id.eq.${partner.id}),and(sender_id.eq.${partner.id},receiver_id.eq.${user.id})`).is('deleted_at',null),
      ]);
      const [events,bucket,albums,photos,voices,stickers,notes,messages,savedMessages,usage,messageCount] = queries;
      for (const [label,result] of [['Calendar',events],['Bucket list',bucket],['Albums',albums],['Gallery',photos],['Voice library',voices],['Stickers',stickers],['Notes',notes],['Chat',messages],['Saved messages',savedMessages]]) if (result.error) throw new Error(label + ': ' + result.error.message);
      state.events = (events.data||[]).filter(r=>r.event_date).map(r=>({id:r.id,title:r.title,description:r.description,date:r.event_date,color:['#ff2e9a','#ff2a9d','#e99ac0'].includes((r.color||'').toLowerCase())?'pink':'blue',repeat:Boolean(r.repeat_yearly),createdBy:r.created_by}));
      state.bucket = (bucket.data||[]).map(r=>({id:r.id,title:r.title,done:Boolean(r.done),createdBy:r.created_by}));
      state.albums = (albums.data||[]).map(r=>({id:r.id,name:r.name,description:r.description,cover:'new',created:r.created_at?.slice(0,10)||localISO(new Date()),createdBy:r.created_by}));
      state.photos = (photos.data||[]).map(r=>({id:r.id,albumId:r.album_id,caption:r.caption,date:r.photo_date,mediaType:r.media_type||'image',mediaId:BUCKET_GALLERY+'|'+r.storage_path,storagePath:r.storage_path,thumbnailPath:r.thumbnail_path,size:0,sourceMessageId:r.source_message_id,uploadedBy:r.uploaded_by}));
      state.voices = (voices.data||[]).map(r=>({id:r.id,title:r.title,date:r.voice_date,owner:r.voice_owner,duration:formatVoiceDuration(r.duration_seconds),mediaId:BUCKET_VOICE+'|'+r.storage_path,storagePath:r.storage_path,uploadedBy:r.uploaded_by}));
      state.stickers = (stickers.data||[]).map(r=>({id:String(r.id),path:r.path,label:'Sticker',category:r.category||'other',mediaId:BUCKET_PROFILE+'|'+r.path,ownerId:r.owner_id}));
      state.notes = (notes.data||[]).map(r=>({id:r.id,title:r.title,content:r.content,updated:r.updated_at?.slice(0,10)||localISO(new Date()),createdBy:r.created_by}));
      const combinedMessages = [...(messages.data||[]), ...(savedMessages.data||[])];
      const messageIds=[...new Set(combinedMessages.map(m=>m.id))];
      let reactionRows=[];
      if(messageIds.length){const rr=await sb.from('reactions').select('message_id,user_id,emoji').in('message_id',messageIds); if(!rr.error) reactionRows=rr.data||[];}
      state.messages=(messages.data||[]).slice().reverse().map(r=>toUiMessage(r,reactionRows.filter(x=>x.message_id===r.id)));
      state.savedMessageRows=(savedMessages.data||[]).map(r=>toUiMessage(r,reactionRows.filter(x=>x.message_id===r.id)));
      state.messageCount=messageCount.count ?? state.messages.length;
      sb.from('messages').update({read_at:new Date().toISOString()}).eq('receiver_id',user.id).eq('sender_id',partner.id).is('read_at',null).is('deleted_at',null).then(({error})=>{if(error)console.warn('Could not mark incoming messages read:',error.message);});
      chatHasMore=(messages.data||[]).length===500;
      state.saved=state.savedMessageRows.map(m=>m.id);
      remoteState.events.clear(); state.events.forEach(i=>remoteState.events.set(String(i.id),JSON.stringify(i)));
      remoteState.bucket.clear(); state.bucket.forEach(i=>remoteState.bucket.set(String(i.id),JSON.stringify(i)));
      remoteState.albums.clear(); state.albums.forEach(i=>remoteState.albums.set(String(i.id),JSON.stringify(i)));
      remoteState.notes.clear(); state.notes.forEach(i=>remoteState.notes.set(String(i.id),JSON.stringify(i)));
      renderAll(); updateStorageMeter(usage.data||[]); updateTimer();
      if (getPreference('lovers:push-enabled') === 'on' && 'Notification' in window && Notification.permission === 'granted') registerWebPushNotifications(false);
      $('.profile-mini-copy strong').textContent=state.profile.name;
      $('.profile-mini-copy small').textContent='Your profile';
      $('.profile-mini .avatar').textContent=(state.profile.name||'Y').charAt(0).toUpperCase();
      $('.top-avatar .avatar').textContent=(state.profile.name||'Y').charAt(0).toUpperCase();
      $('.conversation-card strong').textContent=state.profile.partner;
      $('.chat-conversation-head strong').textContent=state.profile.partner;
      $('.conversation-card .avatar').textContent=(state.profile.partner||'P').charAt(0).toUpperCase();
      $('.chat-conversation-head .avatar').textContent=(state.profile.partner||'P').charAt(0).toUpperCase();
      $('#app-shell').hidden=false; $('#login-screen').hidden=true;
      if (realtimeChannel) await sb.removeChannel(realtimeChannel);
      realtimeChannel=sb.channel('zip-ui-'+user.id)
        .on('postgres_changes',{event:'*',schema:'public',table:'messages'},payload=>{ if ([payload.new?.sender_id,payload.new?.receiver_id,payload.old?.sender_id,payload.old?.receiver_id].includes(user.id) || [payload.new?.sender_id,payload.new?.receiver_id,payload.old?.sender_id,payload.old?.receiver_id].includes(partner.id)) reloadAfterRealtime(); })
        .on('postgres_changes',{event:'*',schema:'public',table:'reactions'},()=>reloadAfterRealtime())
        .on('postgres_changes',{event:'*',schema:'public',table:'relationship_events'},()=>reloadAfterRealtime())
        .on('postgres_changes',{event:'*',schema:'public',table:'relationship_photos'},()=>reloadAfterRealtime())
        .on('postgres_changes',{event:'*',schema:'public',table:'relationship_photo_albums'},()=>reloadAfterRealtime())
        .on('postgres_changes',{event:'*',schema:'public',table:'relationship_voice_records'},()=>reloadAfterRealtime())
        .on('postgres_changes',{event:'*',schema:'public',table:'relationship_notes'},()=>reloadAfterRealtime())
        .on('postgres_changes',{event:'*',schema:'public',table:'custom_stickers'},()=>reloadAfterRealtime())
        .subscribe();
    } catch(error) {
      console.error('Lovers could not initialise the shared space:',error);
      $('#login-error').textContent=error?.message||'Could not load your shared space.';
      $('#login-screen').hidden=false; $('#app-shell').hidden=true;
    } finally { isLoading=false; }
  }

  async function loadOlderMessages() {
    if (!chatHasMore || chatLoadingOlder || !partnerId || !sessionUser || !state.messages.length) return;
    const first=state.messages[0]; if(!first?.dbId)return;
    const box=$('#chat-messages'); const oldHeight=box.scrollHeight; const oldTop=box.scrollTop;
    chatLoadingOlder=true;
    const {data,error}=await sb.from('messages').select('*')
      .or(`and(sender_id.eq.${sessionUser.id},receiver_id.eq.${partnerId}),and(sender_id.eq.${partnerId},receiver_id.eq.${sessionUser.id})`)
      .is('deleted_at',null).lt('id',first.dbId).order('id',{ascending:false}).limit(200);
    if(error){showToast('Could not load older messages: '+error.message);chatLoadingOlder=false;return;}
    const rows=(data||[]).reverse();
    chatHasMore=rows.length===200;
    if(rows.length){const ids=rows.map(r=>r.id);const rr=await sb.from('reactions').select('message_id,user_id,emoji').in('message_id',ids);const reacts=rr.data||[];state.messages=[...rows.map(r=>toUiMessage(r,reacts.filter(x=>x.message_id===r.id))),...state.messages];renderChat($('#chat-filter').value);box.scrollTop=box.scrollHeight-oldHeight+oldTop;}
    chatLoadingOlder=false;
  }
  $('#chat-messages').addEventListener('scroll',()=>{if($('#chat-messages').scrollTop<45)loadOlderMessages();},{passive:true});

  let reloadTimer=null;
  function reloadAfterRealtime(){ clearTimeout(reloadTimer); reloadTimer=setTimeout(()=>{ if(sessionUser) loadAllData(sessionUser); },450); }
  function showLogin(message='') { $('#login-screen').hidden=false; $('#app-shell').hidden=true; $('#login-error').textContent=message; }
  $('#login-form').addEventListener('submit',async event=>{
    event.preventDefault(); const email=$('#login-email').value.trim().toLowerCase(); const password=$('#login-password').value;
    if(!email||!password){showLogin('Enter your email address and password.');return;}
    const button=$('#login-submit'); button.disabled=true; button.textContent='Logging in…'; $('#login-error').textContent='';
    try{const {data,error}=await sb.auth.signInWithPassword({email,password});if(error)throw error;$('#login-password').value='';await loadAllData(data.user);}
    catch(error){showLogin('Could not sign in: '+(error.message||'Please try again.'));}
    finally{button.disabled=false;button.textContent='Log in';}
  });
  if (!sb) { showLogin('Supabase is not configured. Check config.js before using Lovers.'); return; }
  sb.auth.onAuthStateChange((event,session)=>{
    if(event==='SIGNED_OUT'){sessionUser=null;partnerId=null;state=emptyState();galleryObserver?.disconnect();galleryObserver=null;signedUrls.clear();for(const url of objectUrls.values())URL.revokeObjectURL(url);objectUrls.clear();if(realtimeChannel)sb.removeChannel(realtimeChannel);realtimeChannel=null;showLogin();}
    else if(event==='SIGNED_IN' && session?.user){currentSession=session;setTimeout(()=>loadAllData(session.user),0);}
  });
  (async()=>{const {data,error}=await sb.auth.getSession();if(error){showLogin(error.message);return;}if(data.session){currentSession=data.session;await loadAllData(data.session.user);}else showLogin();})();

  function updateStorageMeter(rows=[]) {
    const storageRows=(rows||[]).filter(row=>row.metric_type==='storage');
    const used=storageRows.reduce((sum,row)=>sum+Number(row.bytes||0),0);
    const limit=1024*1024*1024;
    const percent=Math.min(100,Math.round(used/limit*100));
    const label=used<1024*1024?`${(used/1024).toFixed(1)} KB`:used<1024*1024*1024?`${(used/1024/1024).toFixed(1)} MB`:`${(used/1024/1024/1024).toFixed(2)} GB`;
    const formatCount = value => `${Number(value||0).toLocaleString()} ${Number(value||0)===1?'item':'items'}`;
    const photoCount = state.photos.filter(item=>item.mediaType!=='video').length;
    const videoCount = state.photos.filter(item=>item.mediaType==='video').length;
    $('#storage-percent').textContent=`${percent}%`; $('#storage-used').textContent=label; $('#storage-bar').style.width=`${percent}%`;
    $('#big-storage-percent').textContent=`${percent}%`; $('#big-storage-used').innerHTML=`${escapeHTML(label)} <small>of 1 GB</small>`;
    $('#storage-ring').style.background=`conic-gradient(var(--blue) ${percent}%, #eef0f7 0)`;
    $('#big-storage-ring').style.background=`conic-gradient(var(--blue) ${percent}%, #eef0f7 0)`;
    $('#storage-photo-count').textContent=formatCount(photoCount);
    $('#storage-video-count').textContent=formatCount(videoCount);
    $('#voice-storage-count').textContent=formatCount(state.voices.length);
    const galleryBytes=storageRows.filter(row=>['Gallery photos','Gallery previews'].includes(row.category)).reduce((n,row)=>n+Number(row.bytes||0),0);
    const voiceBytes=storageRows.filter(row=>row.category==='Voice recordings').reduce((n,row)=>n+Number(row.bytes||0),0);
    const totalBytes=Math.max(1,used);
    const galleryCount=Math.max(1,photoCount+videoCount);
    const photosBytes=galleryBytes*photoCount/galleryCount;
    const videosBytes=galleryBytes*videoCount/galleryCount;
    const percentOfTotal=value=>Math.max(0,Math.min(100,Math.round(value/totalBytes*100)));
    const photoTrack=$('#storage-photos-bar'); const videoTrack=$('#storage-video-bar'); const voiceTrack=$('#storage-other-bar');
    if(photoTrack) photoTrack.style.width=`${percentOfTotal(photosBytes)}%`;
    if(videoTrack) videoTrack.style.width=`${percentOfTotal(videosBytes)}%`;
    if(voiceTrack) voiceTrack.style.width=`${percentOfTotal(voiceBytes)}%`;
    $('#storage-note').textContent='Live usage from your shared Supabase buckets. The 1 GB file-storage allowance is shown here; database usage is separate.';
  }
  updateTimer(); setInterval(updateTimer,1000);
})();
