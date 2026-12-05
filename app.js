(() => {
  'use strict';

  const STORAGE_KEY = 'lovers.local.preview.v1';
  const START_DATE = new Date(2026, 10, 22, 0, 0, 0);
  const $ = (selector, root = document) => root.querySelector(selector);
  const $$ = (selector, root = document) => [...root.querySelectorAll(selector)];
  const escapeHTML = (value = '') => String(value).replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[char]));
  const localISO = date => `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
  const prettyDate = value => new Date(`${value}T12:00:00`).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });
  const shortDate = value => new Date(`${value}T12:00:00`).toLocaleDateString(undefined, { day: 'numeric', month: 'short' });
  const uid = () => (crypto.randomUUID ? crypto.randomUUID() : `${Date.now()}-${Math.random().toString(16).slice(2)}`);
  const nowTime = () => new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });

  const seed = {
    profile: { name: 'You', partner: 'My Partner', bio: 'A little space for the two of us.', notifications: false },
    events: [
      { id: 'e-husband', title: "My husband's birthday", description: 'A day that is all about him.', date: '2027-03-05', color: 'blue', repeat: true },
      { id: 'e-princess', title: "My princess's birthday", description: 'A day worth making extra special.', date: '2027-03-19', color: 'pink', repeat: true },
      { id: 'e-trip', title: 'Our little trip', description: 'A day out together.', date: '2026-12-12', color: 'blue', repeat: false },
      { id: 'e-movie', title: 'Movie night', description: 'Snacks, blankets and a film.', date: '2026-12-21', color: 'pink', repeat: false }
    ],
    bucket: [
      { id: 'b1', title: 'Watch the sunrise together', done: false },
      { id: 'b2', title: 'Make a little photo wall', done: false },
      { id: 'b3', title: 'Visit a quiet bookshop', done: false },
      { id: 'b4', title: 'Cook something new together', done: false },
      { id: 'b5', title: 'Take our first little trip', done: true },
      { id: 'b6', title: 'Have a movie night at home', done: true }
    ],
    albums: [
      { id: 'a-everyday', name: 'Everyday moments', description: 'The small things that make a day.', cover: 'everyday', created: '2026-11-22' },
      { id: 'a-trips', name: 'Little trips', description: 'Places we went and views we loved.', cover: 'trips', created: '2026-11-25' },
      { id: 'a-birthdays', name: 'Birthdays', description: 'A few extra-special days.', cover: 'birthdays', created: '2026-11-30' }
    ],
    photos: [
      { id: 'p1', albumId: 'a-everyday', caption: 'A calm afternoon', date: '2026-11-24', tone: 1, demo: true },
      { id: 'p2', albumId: 'a-everyday', caption: 'A favourite little corner', date: '2026-11-26', tone: 2, demo: true },
      { id: 'p3', albumId: 'a-everyday', caption: 'Just another good day', date: '2026-11-29', tone: 3, demo: true },
      { id: 'p4', albumId: 'a-trips', caption: 'Somewhere new', date: '2026-11-27', tone: 2, demo: true },
      { id: 'p5', albumId: 'a-trips', caption: 'The view was worth it', date: '2026-11-28', tone: 1, demo: true },
      { id: 'p6', albumId: 'a-birthdays', caption: 'A little celebration', date: '2026-11-30', tone: 3, demo: true }
    ],
    messages: [
      { id: 'm1', sender: 'partner', kind: 'text', body: 'I found a little place we should visit next time. 🌷', time: '10:14', date: 'Today', reaction: '' },
      { id: 'm2', sender: 'me', kind: 'text', body: 'Adding it to our list already.', time: '10:16', date: 'Today', reaction: '♡' },
      { id: 'm3', sender: 'partner', kind: 'text', body: 'Deal. We should keep a whole day free for it.', time: '10:18', date: 'Today', reaction: '' },
      { id: 'm4', sender: 'me', kind: 'image', body: 'A little memory from our day out', time: '10:21', date: 'Today', reaction: '' },
      { id: 'm5', sender: 'partner', kind: 'text', body: 'This one is staying in my favourites. 💗', time: '10:22', date: 'Today', reaction: '' }
    ],
    voices: [
      { id: 'v1', title: 'A little hello', date: '2026-11-25', owner: 'husband', duration: '0:14', demo: true },
      { id: 'v2', title: 'Before you sleep', date: '2026-11-29', owner: 'princess', duration: '0:21', demo: true }
    ],
    stickers: [
      { id: 's1', label: 'A tiny heart', category: 'us', emoji: '♡', demo: true },
      { id: 's2', label: 'Little star', category: 'other', emoji: '✦', demo: true }
    ],
    notes: [
      { id: 'n1', title: 'Places to visit', content: 'That little bookshop\nA quiet café by the sea\nSomewhere with a lovely view', updated: '2026-12-02' },
      { id: 'n2', title: 'A few things to remember', content: 'Keep a day free for our next trip.\nTake the camera.\nChoose a new playlist.', updated: '2026-12-01' }
    ],
    saved: ['m2', 'm5']
  };

  function loadState() {
    try {
      const stored = localStorage.getItem(STORAGE_KEY);
      if (!stored) return structuredClone(seed);
      const parsed = JSON.parse(stored);
      return { ...structuredClone(seed), ...parsed,
        profile: { ...seed.profile, ...(parsed.profile || {}) },
        events: Array.isArray(parsed.events) ? parsed.events : structuredClone(seed.events),
        bucket: Array.isArray(parsed.bucket) ? parsed.bucket : structuredClone(seed.bucket),
        albums: Array.isArray(parsed.albums) ? parsed.albums : structuredClone(seed.albums),
        photos: Array.isArray(parsed.photos) ? parsed.photos : structuredClone(seed.photos),
        messages: Array.isArray(parsed.messages) ? parsed.messages : structuredClone(seed.messages),
        voices: Array.isArray(parsed.voices) ? parsed.voices : structuredClone(seed.voices),
        stickers: Array.isArray(parsed.stickers) ? parsed.stickers : structuredClone(seed.stickers),
        notes: Array.isArray(parsed.notes) ? parsed.notes : structuredClone(seed.notes),
        saved: Array.isArray(parsed.saved) ? parsed.saved : structuredClone(seed.saved)
      };
    } catch (error) {
      console.warn('Could not read preview data; starting fresh.', error);
      return structuredClone(seed);
    }
  }

  let state = loadState();
  let currentPage = 'home';
  let currentMonth = new Date(2026, 11, 1);
  let selectedDate = '2026-12-04';
  let activeAlbumId = null;
  let activeStickerCategory = 'all';
  let galleryFilter = 'all';
  let pendingFiles = [];
  let pendingPhotoSource = null;
  let pendingVoiceFile = null;
  let pendingStickerFile = null;
  let toastTimer;
  let objectUrls = new Map();

  function saveState() {
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(state)); }
    catch (error) { showToast('Local storage is full. Remove a large preview item and try again.'); console.warn(error); }
  }

  // Store real uploads in IndexedDB so the small metadata record stays out of localStorage.
  const mediaDB = (() => {
    if (!('indexedDB' in window)) return Promise.resolve(null);
    return new Promise(resolve => {
      const request = indexedDB.open('lovers-preview-media', 1);
      request.onupgradeneeded = () => request.result.createObjectStore('files');
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => resolve(null);
    });
  })();
  async function putMedia(id, blob) {
    const db = await mediaDB;
    if (!db) return false;
    return new Promise(resolve => {
      const tx = db.transaction('files', 'readwrite');
      tx.objectStore('files').put(blob, id);
      tx.oncomplete = () => resolve(true);
      tx.onerror = () => resolve(false);
    });
  }
  async function getMediaURL(id) {
    if (objectUrls.has(id)) return objectUrls.get(id);
    const db = await mediaDB;
    if (!db) return '';
    return new Promise(resolve => {
      const request = db.transaction('files', 'readonly').objectStore('files').get(id);
      request.onsuccess = () => {
        if (!request.result) return resolve('');
        const url = URL.createObjectURL(request.result);
        objectUrls.set(id, url);
        resolve(url);
      };
      request.onerror = () => resolve('');
    });
  }
  async function getMediaBlob(id) {
    const db = await mediaDB;
    if (!db) return null;
    return new Promise(resolve => {
      const request = db.transaction('files', 'readonly').objectStore('files').get(id);
      request.onsuccess = () => resolve(request.result || null);
      request.onerror = () => resolve(null);
    });
  }
  async function removeMedia(id) {
    const db = await mediaDB;
    if (db) db.transaction('files', 'readwrite').objectStore('files').delete(id);
    if (objectUrls.has(id)) { URL.revokeObjectURL(objectUrls.get(id)); objectUrls.delete(id); }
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
    $('#stat-messages').textContent = state.messages.length.toLocaleString();
    $('#stat-voices').textContent = state.voices.length;
    $('#stat-events').textContent = state.events.length;
    const totalPhotos = state.photos.length;
    $('#storage-file-count')?.replaceChildren();
    $('#storage-used').textContent = '2.4 GB';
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
    $('#photo-grid').innerHTML = photos.map(photo => `<article class="photo-card" data-open-photo="${photo.id}" tabindex="0"><div class="photo-art tone-${photo.tone || 1}" id="photo-art-${photo.id}"><span>${photo.mediaType === 'video' ? '▶' : '✦'}</span></div><div class="photo-card-info"><span>${escapeHTML(photo.caption || shortDate(photo.date))}</span><button data-delete-photo="${photo.id}" title="Remove memory">×</button></div></article>`).join('');
    $('#empty-album').hidden = photos.length > 0;
    $('#photo-grid').hidden = photos.length === 0;
    for (const photo of photos.filter(p => p.mediaId)) {
      const url = await getMediaURL(photo.mediaId);
      const art = $(`#photo-art-${CSS.escape(photo.id)}`);
      if (url && art) {
        if (photo.mediaType === 'video') art.innerHTML = `<video src="${url}" muted playsinline preload="metadata"></video><span>▶</span>`;
        else art.innerHTML = `<img src="${url}" alt="${escapeHTML(photo.caption)}" loading="lazy"><span class="photo-image-glow"></span>`;
      }
    }
  }

  function renderVoices() {
    const groups = { husband: state.voices.filter(v=>v.owner==='husband'), princess: state.voices.filter(v=>v.owner==='princess'), unassigned: state.voices.filter(v=>!v.owner) };
    $('#husband-voice-count').textContent = groups.husband.length;
    $('#princess-voice-count').textContent = groups.princess.length;
    $('#voice-storage-count').textContent = `${state.voices.length} items`;
    $('#unassigned-panel').hidden = !groups.unassigned.length;
    const renderItem = voice => `<div class="voice-item"><button class="voice-play" data-play-voice="${voice.id}" aria-label="Play recording">▶</button><div class="voice-item-copy"><strong>${escapeHTML(voice.title)}</strong><small>${prettyDate(voice.date)} · ${escapeHTML(voice.duration || 'Audio file')}</small></div><div class="voice-actions"><button data-change-voice="${voice.id}" title="Change collection">↔</button><button data-delete-voice="${voice.id}" title="Delete recording">×</button></div></div>`;
    $('#husband-voice-list').innerHTML = groups.husband.map(renderItem).join('') || '<p class="muted small">No recordings in this collection yet.</p>';
    $('#princess-voice-list').innerHTML = groups.princess.map(renderItem).join('') || '<p class="muted small">No recordings in this collection yet.</p>';
    $('#unassigned-voice-list').innerHTML = groups.unassigned.map(renderItem).join('');
  }

  function renderStickers() {
    const items = state.stickers.filter(sticker => activeStickerCategory === 'all' || sticker.category === activeStickerCategory);
    const label = { husband: 'The husband', wife: 'The wife', us: 'Us', other: 'Other' };
    $('#sticker-grid').innerHTML = items.map(sticker => `<article class="sticker-card"><div class="sticker-art" id="sticker-art-${sticker.id}">${sticker.emoji || '✦'}</div><small>${escapeHTML(sticker.label)} · ${label[sticker.category] || 'Other'}</small><button data-delete-sticker="${sticker.id}">Remove</button></article>`).join('') || '<div class="empty-state"><div class="empty-icon">✳</div><strong>No stickers in this section</strong><p>Add a sticker and choose its collection.</p></div>';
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
      const media = message.kind === 'image' ? `<div class="chat-image-preview" data-message-image="${message.id}" role="img" aria-label="Shared image preview">▧</div>` : message.kind === 'audio' ? `<div class="chat-audio-preview" data-message-audio="${message.id}"><span>♫</span><small>Audio message</small></div>` : '';
      const noText = message.kind === 'image' || message.kind === 'audio';
      return `<div class="chat-message ${mine ? 'mine' : ''}"><div class="chat-bubble">${media}${noText ? '' : escapeHTML(message.body)}</div><div class="chat-meta"><span>${message.time || ''}</span>${message.reaction ? `<span>${escapeHTML(message.reaction)}</span>` : ''}<button data-react-message="${message.id}">React</button><button data-save-message="${message.id}">${state.saved.includes(message.id) ? 'Saved ✓' : 'Save ♡'}</button>${message.kind === 'image' ? `<button data-save-image="${message.id}">Save to album</button>` : ''}${message.kind === 'audio' ? `<button data-save-voice-message="${message.id}">Save to voice library</button>` : ''}<button data-unsend-chat="${message.id}">···</button></div></div>`;
    }).join('') || '<p class="muted small">No matching messages.</p>';
    const container = $('#chat-messages');
    container.scrollTop = container.scrollHeight;
    messages.filter(message => (message.kind === 'image' || message.kind === 'audio') && message.mediaId).forEach(async message => {
      const url = await getMediaURL(message.mediaId);
      if (message.kind === 'image') {
        const target = $(`[data-message-image="${CSS.escape(message.id)}"]`);
        if (url && target) target.innerHTML = `<img src="${url}" alt="Shared photo" loading="lazy">`;
      } else {
        const target = $(`[data-message-audio="${CSS.escape(message.id)}"]`);
        if (url && target) target.innerHTML = `<audio controls preload="none" src="${url}"></audio>`;
      }
    });
  }

  function renderSaved() {
    const messages = state.saved.map(id=>state.messages.find(m=>m.id===id)).filter(Boolean);
    $('#saved-count').textContent = `${messages.length} saved`;
    $('#saved-empty').hidden = messages.length > 0;
    $('#saved-list').innerHTML = messages.map(message => `<article class="saved-card"><span class="saved-heart">♡</span><div class="saved-copy"><p>${message.kind === 'image' ? 'A shared photo' : escapeHTML(message.body)}</p><small>${message.sender === 'me' ? 'You' : 'My Partner'} · ${message.date || 'Today'} at ${message.time || ''}</small></div><div class="saved-card-actions"><button data-toggle-pin="${message.id}" title="Toggle pin">${message.pinned ? 'Pinned' : 'Pin'}</button><button data-unsave-message="${message.id}" title="Remove saved message">×</button></div></article>`).join('');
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
    $('#album-form').addEventListener('submit', event => {
      event.preventDefault(); const data = new FormData(event.currentTarget); const name = data.get('name').trim();
      if (!name) return;
      let createdAlbum = null;
      if (isEdit) { album.name = name; album.description = data.get('description').trim(); }
      else { createdAlbum = { id: uid(), name, description: data.get('description').trim(), cover: 'new', created: localISO(new Date()) }; state.albums.push(createdAlbum); }
      saveState(); closeModal(); renderGallery(); if (activeAlbumId) renderAlbumDetail(); showToast(isEdit ? 'Album updated.' : 'Album created.');
      if (createdAlbum && afterSave) afterSave(createdAlbum);
    });
    if (isEdit) $('#delete-album-from-form').addEventListener('click', () => {
      if (!confirm(`Delete “${album.name}”? Photos inside it will be moved to the first remaining album.`)) return;
      const fallback = state.albums.find(item => item.id !== album.id);
      state.photos.filter(p=>p.albumId===album.id).forEach(p=>p.albumId = fallback?.id || null);
      state.albums = state.albums.filter(item => item.id !== album.id);
      activeAlbumId = null; saveState(); closeModal(); renderGallery(); showToast('Album deleted.');
    });
  }

  function chooseAlbumForChatImage(message) {
    if (!state.albums.length) { openAlbumForm(null, () => chooseAlbumForChatImage(message)); return; }
    const options = state.albums.map((album, index) => `<label class="album-choice"><input type="radio" name="albumId" value="${album.id}" ${index === 0 ? 'checked' : ''}><span><strong>${escapeHTML(album.name)}</strong><small>${state.photos.filter(p=>p.albumId===album.id).length} memories</small></span></label>`).join('');
    modal('Save this picture to…', `<form class="modal-form" id="choose-chat-image-form"><p class="modal-hint">Choose an album before saving this picture from your chat.</p><div class="album-choice-list">${options}</div><button class="text-link" type="button" id="create-album-from-chat">＋ Create a new album</button><div class="modal-actions"><button class="secondary-button" type="button" data-modal-cancel>Cancel</button><button class="primary-button" type="submit">Save to album</button></div></form>`, 'GALLERY');
    $('#choose-chat-image-form').addEventListener('submit', event => {
      event.preventDefault(); const albumId = new FormData(event.currentTarget).get('albumId');
      if (!albumId) return;
      const sourcePhoto = { id: uid(), albumId, caption: message.body || 'Saved from chat', date: localISO(new Date()), tone: 2, demo: !message.mediaId, mediaId: message.mediaId || undefined, mediaType: 'image', sourceMessageId: message.id };
      state.photos.push(sourcePhoto); saveState(); closeModal(); renderGallery(); renderHome(); showToast('Picture saved to your chosen album.');
    });
    $('#create-album-from-chat').addEventListener('click', () => { closeModal(); openAlbumForm(null, () => chooseAlbumForChatImage(message)); });
  }

  function chooseAlbumForPhotos(files, source = 'upload') {
    pendingFiles = [...files]; pendingPhotoSource = source;
    if (!pendingFiles.length) return;
    if (!state.albums.length) { openAlbumForm(null, album => chooseAlbumForPhotos(pendingFiles, source)); return; }
    const options = state.albums.map((album, index) => `<label class="album-choice"><input type="radio" name="albumId" value="${album.id}" ${index === 0 ? 'checked' : ''}><span><strong>${escapeHTML(album.name)}</strong><small>${state.photos.filter(p=>p.albumId===album.id).length} memories</small></span></label>`).join('');
    modal('Choose an album first', `<form class="modal-form" id="choose-album-form"><p class="modal-hint">Your ${pendingFiles.length} selected ${pendingFiles.length===1?'file':'files'} will only be added after you choose where they belong.</p><div class="album-choice-list">${options}</div><button class="text-link" type="button" id="create-album-from-picker">＋ Create a new album</button><div class="modal-actions"><button class="secondary-button" type="button" data-modal-cancel>Cancel</button><button class="primary-button" type="submit">Save to album</button></div></form>`, 'GALLERY');
    $('#choose-album-form').addEventListener('submit', async event => {
      event.preventDefault(); const albumId = new FormData(event.currentTarget).get('albumId');
      if (!albumId) return;
      const selectedFiles = pendingFiles.slice(); closeModal();
      for (const file of selectedFiles) {
        const id = uid(); const mediaId = `media-${id}`; await putMedia(mediaId, file);
        state.photos.push({ id, albumId, caption: file.name.replace(/\.[^.]+$/, '').slice(0,180), date: localISO(new Date()), mediaType: file.type.startsWith('video/') ? 'video' : 'image', mediaId, size: file.size, tone: 1, demo: false });
      }
      saveState(); renderGallery(); if (activeAlbumId) renderAlbumDetail(); renderHome(); showToast(`${selectedFiles.length} ${selectedFiles.length===1?'memory':'memories'} saved to your album.`);
    });
    $('#create-album-from-picker').addEventListener('click', () => {
      const keep = pendingFiles.slice(); closeModal(); openAlbumForm(null, album => chooseAlbumForPhotos(keep, source));
    });
  }

  function openVoiceOwnerModal(file, existingVoice = null) {
    pendingVoiceFile = file || null;
    const selected = existingVoice?.owner || 'husband';
    modal(existingVoice ? 'Move this recording' : 'Save this voice to…', `<form class="modal-form" id="voice-owner-form"><p class="modal-hint">Choose which collection this recording belongs to.</p><label class="form-field"><span>Voice collection</span><select name="owner" required><option value="husband" ${selected==='husband'?'selected':''}>Voices by husband</option><option value="princess" ${selected==='princess'?'selected':''}>Voices by princess</option></select></label><div class="modal-actions"><button class="secondary-button" type="button" data-modal-cancel>Cancel</button><button class="primary-button" type="submit">${existingVoice?'Move recording':'Save voice'}</button></div></form>`);
    $('#voice-owner-form').addEventListener('submit', async event => {
      event.preventDefault(); const owner = new FormData(event.currentTarget).get('owner');
      if (existingVoice) existingVoice.owner = owner;
      else if (file) {
        const id = uid(); const mediaId = `voice-${id}`; await putMedia(mediaId, file);
        state.voices.push({ id, title: file.name.replace(/\.[^.]+$/, '').slice(0,120) || 'Untitled recording', date: localISO(new Date()), owner, duration: 'Audio file', mediaId, size: file.size, demo: false });
      }
      saveState(); closeModal(); renderVoices(); showToast(existingVoice ? 'Recording collection updated.' : 'Voice saved to your library.');
    });
  }

  function openStickerCategoryModal(file) {
    pendingStickerFile = file;
    modal('Add a sticker', `<form class="modal-form" id="sticker-form"><label class="form-field"><span>Sticker name</span><input name="label" maxlength="70" placeholder="Give it a little name" value="${escapeHTML(file.name.replace(/\.[^.]+$/, ''))}"></label><label class="form-field"><span>Collection</span><select name="category"><option value="husband">The husband</option><option value="wife">The wife</option><option value="us">Us</option><option value="other" selected>Other</option></select></label><div class="modal-actions"><button class="secondary-button" type="button" data-modal-cancel>Cancel</button><button class="primary-button" type="submit">Add sticker</button></div></form>`);
    $('#sticker-form').addEventListener('submit', async event => {
      event.preventDefault(); const data = new FormData(event.currentTarget); const id = uid(); const mediaId = `sticker-${id}`; await putMedia(mediaId, file);
      state.stickers.push({ id, mediaId, label: data.get('label').trim() || 'New sticker', category: data.get('category'), demo: false });
      saveState(); closeModal(); renderStickers(); showToast('Sticker added to your collection.');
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
    modal('Your profile', `<form class="modal-form" id="settings-form"><label class="form-field"><span>Your display name</span><input name="name" maxlength="40" value="${escapeHTML(state.profile.name)}"></label><label class="form-field"><span>Partner display name</span><input name="partner" maxlength="40" value="${escapeHTML(state.profile.partner)}"></label><label class="form-field"><span>About your space</span><textarea name="bio" maxlength="160">${escapeHTML(state.profile.bio)}</textarea></label><div class="form-inline"><label><input type="checkbox" name="notifications" ${state.profile.notifications?'checked':''}> Show preview notifications</label></div><p class="modal-hint">This profile is only for the local preview. Login, security and push notifications will connect to your existing accounts only after the new design is approved.</p><div class="modal-actions"><button class="secondary-button" type="button" data-modal-cancel>Cancel</button><button class="primary-button" type="submit">Save changes</button></div></form>`);
    $('#settings-form').addEventListener('submit', event => {
      event.preventDefault(); const data = new FormData(event.currentTarget);
      state.profile.name = data.get('name').trim() || 'You'; state.profile.partner = data.get('partner').trim() || 'My Partner'; state.profile.bio = data.get('bio').trim(); state.profile.notifications = data.has('notifications');
      saveState(); closeModal(); $$('.profile-mini-copy strong').forEach(node=>node.textContent=state.profile.name); $$('.profile-mini-copy small').forEach(node=>node.textContent='Preview profile'); $$('.avatar-blue').forEach(node=>node.textContent=(state.profile.name||'Y').trim().charAt(0).toUpperCase()); $('.top-avatar .avatar')?.replaceChildren(document.createTextNode((state.profile.name||'Y').trim().charAt(0).toUpperCase())); showToast('Preview profile updated.');
    });
  }

  function toggleSaveMessage(id) {
    if (state.saved.includes(id)) state.saved = state.saved.filter(item=>item!==id);
    else state.saved.unshift(id);
    saveState(); renderChat($('#chat-filter').value); renderSaved(); showToast(state.saved.includes(id) ? 'Message saved.' : 'Message removed from saved.');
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
    const data = { exportedAt: new Date().toISOString(), format: 'Lovers local preview backup', profile: state.profile };
    if (selected.includes('messages')) { data.messages = state.messages; data.saved = state.saved; }
    if (selected.includes('gallery')) { data.albums = state.albums; data.photos = state.photos.filter(item=>within(item.date)); }
    if (selected.includes('calendar')) data.events = state.events.filter(item=>within(item.date));
    if (selected.includes('voices')) data.voices = state.voices.filter(item=>within(item.date));
    if (selected.includes('notes')) data.notes = state.notes.filter(item=>within(item.updated));
    if (selected.includes('stickers')) { data.stickers = state.stickers; data.bucket = state.bucket; }
    const zip = zipFiles([{ name: 'lovers-preview-backup.json', data: JSON.stringify(data, null, 2) }]);
    const url = URL.createObjectURL(zip); const link = document.createElement('a'); link.href = url; link.download = `lovers-preview-backup-${localISO(new Date())}.zip`; link.click();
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
    if (event.target.closest('#refresh-storage')) { showToast('Storage preview refreshed.'); return; }
    if (event.target.closest('#send-message')) { sendMessage(); return; }
    if (event.target.closest('#chat-photo-button')) { $('#chat-image-input').click(); return; }
    if (event.target.closest('#chat-audio-button')) { $('#chat-audio-input').click(); return; }
    if (event.target.closest('#chat-sticker-button')) { openChatStickerPicker(); return; }
    if (event.target.closest('#chat-info')) { showToast('This is a local-only conversation preview.'); return; }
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
    if (photoDelete) { event.stopPropagation(); const photo=state.photos.find(item=>item.id===photoDelete.dataset.deletePhoto); if(photo && confirm('Remove this memory from the preview gallery?')) { state.photos=state.photos.filter(item=>item.id!==photo.id); if(photo.mediaId) await removeMedia(photo.mediaId); saveState(); renderGallery(); renderHome(); } return; }
    const openPhoto = event.target.closest('[data-open-photo]');
    if (openPhoto && !event.target.closest('[data-delete-photo]')) { const photo=state.photos.find(item=>item.id===openPhoto.dataset.openPhoto); if(photo) openPhotoPreview(photo); return; }
    const playVoice = event.target.closest('[data-play-voice]');
    if (playVoice) { const voice=state.voices.find(item=>item.id===playVoice.dataset.playVoice); if(voice) playVoiceItem(voice); return; }
    const changeVoice = event.target.closest('[data-change-voice]');
    if (changeVoice) { const voice=state.voices.find(item=>item.id===changeVoice.dataset.changeVoice); if(voice) openVoiceOwnerModal(null,voice); return; }
    const deleteVoice = event.target.closest('[data-delete-voice]');
    if (deleteVoice) { const voice=state.voices.find(item=>item.id===deleteVoice.dataset.deleteVoice); if(voice && confirm(`Remove “${voice.title}” from the library?`)) { state.voices=state.voices.filter(item=>item.id!==voice.id); if(voice.mediaId) await removeMedia(voice.mediaId); saveState(); renderVoices(); } return; }
    const stickerTab = event.target.closest('[data-sticker-category]');
    if (stickerTab) { activeStickerCategory=stickerTab.dataset.stickerCategory; $$('#sticker-tabs .filter-chip').forEach(b=>b.classList.toggle('active',b===stickerTab)); renderStickers(); return; }
    const stickerDelete = event.target.closest('[data-delete-sticker]');
    if (stickerDelete) { const sticker=state.stickers.find(item=>item.id===stickerDelete.dataset.deleteSticker); if(sticker && confirm('Remove this sticker?')) { state.stickers=state.stickers.filter(item=>item.id!==sticker.id); if(sticker.mediaId) await removeMedia(sticker.mediaId); saveState(); renderStickers(); } return; }
    const editCaption = event.target.closest('[data-edit-photo-caption]');
    if (editCaption) { const photo=state.photos.find(item=>item.id===editCaption.dataset.editPhotoCaption); if(photo) openPhotoCaptionForm(photo); return; }
    const reactMessage = event.target.closest('[data-react-message]');
    if (reactMessage) { openReactionPicker(reactMessage.dataset.reactMessage); return; }
    const reactEmoji = event.target.closest('[data-react-emoji]');
    if (reactEmoji) { const msg=state.messages.find(item=>item.id===reactEmoji.dataset.reactTarget); if(msg) { msg.reaction=reactEmoji.dataset.reactEmoji; saveState(); closeModal(); renderChat($('#chat-filter').value); } return; }
    const unsendChat = event.target.closest('[data-unsend-chat]');
    if (unsendChat) { const msg=state.messages.find(item=>item.id===unsendChat.dataset.unsendChat); if(msg && confirm('Remove this message from the local preview?')) { state.messages=state.messages.filter(item=>item.id!==msg.id); state.saved=state.saved.filter(id=>id!==msg.id); saveState(); renderChat($('#chat-filter').value); renderSaved(); } return; }
    const saveMessage = event.target.closest('[data-save-message]');
    if (saveMessage) { toggleSaveMessage(saveMessage.dataset.saveMessage); return; }
    const saveImage = event.target.closest('[data-save-image]');
    if (saveImage) { const msg=state.messages.find(item=>item.id===saveImage.dataset.saveImage); if(msg) chooseAlbumForChatImage(msg); return; }
    const saveVoiceMessage = event.target.closest('[data-save-voice-message]');
    if (saveVoiceMessage) { const msg=state.messages.find(item=>item.id===saveVoiceMessage.dataset.saveVoiceMessage); if(msg?.mediaId) { const blob=await getMediaBlob(msg.mediaId); if(blob) openVoiceOwnerModal(new File([blob], msg.body || 'Chat voice message', {type:blob.type || 'audio/webm'})); else showToast('Audio file is not available.'); } return; }
    const togglePin = event.target.closest('[data-toggle-pin]');
    if (togglePin) { const msg=state.messages.find(item=>item.id===togglePin.dataset.togglePin); if(msg) { msg.pinned=!msg.pinned; saveState(); renderSaved(); } return; }
    const unsave = event.target.closest('[data-unsave-message]');
    if (unsave) { state.saved=state.saved.filter(id=>id!==unsave.dataset.unsaveMessage); saveState(); renderSaved(); renderChat($('#chat-filter').value); return; }
    const editNote = event.target.closest('[data-edit-note]');
    if (editNote) { const note=state.notes.find(item=>item.id===editNote.dataset.editNote); if(note) openNoteForm(note); return; }
    const searchResult = event.target.closest('[data-search-result]');
    if (searchResult) { const results=JSON.parse($('#search-results').dataset.results||'[]'); const result=results[Number(searchResult.dataset.searchResult)]; if(result) { $('#search-overlay').hidden=true; navigate(result.page); if(result.albumId) { activeAlbumId=result.albumId; renderAlbumDetail(); } } return; }
    const searchBackdrop = event.target.closest('#search-overlay');
    if (searchBackdrop && event.target.id==='search-overlay') { $('#search-overlay').hidden=true; return; }
    const filter = event.target.closest('[data-gallery-filter]');
    if (filter) { galleryFilter=filter.dataset.galleryFilter; $$('.gallery-filter .filter-chip').forEach(b=>b.classList.toggle('active',b===filter)); renderGallery(); return; }
    const chatSticker = event.target.closest('[data-chat-sticker]');
    if (chatSticker) { const sticker=state.stickers.find(item=>item.id===chatSticker.dataset.chatSticker); if(sticker) { state.messages.push({id:uid(),sender:'me',kind:'text',body:sticker.emoji||sticker.label,time:nowTime(),date:'Today',reaction:''}); saveState(); closeModal(); renderChat(); showToast('Sticker sent.'); } return; }
  });

  function openPhotoCaptionForm(photo) {
    modal('Edit photo caption', `<form class="modal-form" id="photo-caption-form"><label class="form-field"><span>Caption</span><input name="caption" maxlength="180" value="${escapeHTML(photo.caption || '')}" placeholder="A little note about this memory"></label><div class="modal-actions"><button class="secondary-button" type="button" data-modal-cancel>Cancel</button><button class="primary-button" type="submit">Save caption</button></div></form>`);
    $('#photo-caption-form').addEventListener('submit', event => { event.preventDefault(); photo.caption=new FormData(event.currentTarget).get('caption').trim(); saveState(); closeModal(); renderAlbumDetail(); showToast('Caption updated.'); });
  }

  function openReactionPicker(messageId) {
    const choices = ['♡','♥','😂','🥹','😍','✨','😘','🌷','💗','🤍','🔥','👏'];
    modal('Choose a reaction', `<div class="reaction-grid">${choices.map(emoji=>`<button type="button" data-react-emoji="${emoji}" data-react-target="${messageId}">${emoji}</button>`).join('')}</div><div class="modal-actions"><button class="secondary-button" type="button" data-modal-cancel>Close</button></div>`);
  }

  async function openPhotoPreview(photo) {
    const mediaUrl = photo.mediaId ? await getMediaURL(photo.mediaId) : '';
    modal(photo.caption || 'A little memory', `<div class="photo-preview-large">${mediaUrl ? (photo.mediaType==='video' ? `<video controls src="${mediaUrl}" style="width:100%;max-height:55vh;border-radius:12px"></video>` : `<img src="${mediaUrl}" alt="${escapeHTML(photo.caption)}" style="width:100%;max-height:55vh;object-fit:contain;border-radius:12px">`) : `<div class="photo-art tone-${photo.tone||1}" style="height:220px;border-radius:12px"><span>✦</span></div>`}</div><p class="muted small" style="margin:10px 0 0">${prettyDate(photo.date)} · ${escapeHTML(state.albums.find(a=>a.id===photo.albumId)?.name||'Gallery')}</p><div class="modal-actions"><button class="secondary-button" type="button" data-edit-photo-caption="${photo.id}">Edit caption</button><button class="secondary-button" type="button" data-modal-cancel>Close</button></div>`);
  }

  async function playVoiceItem(voice) {
    if (!voice.mediaId) { showToast('This sample recording is for design preview only.'); return; }
    const url=await getMediaURL(voice.mediaId); if(!url) { showToast('The audio file is not available in this browser.'); return; }
    modal(voice.title, `<audio controls autoplay src="${url}" style="width:100%"></audio><p class="muted small">${prettyDate(voice.date)} · ${voice.owner==='husband'?'Voices by husband':'Voices by princess'}</p><div class="modal-actions"><button class="secondary-button" type="button" data-modal-cancel>Close</button></div>`);
  }

  function openChatStickerPicker() {
    const stickers=state.stickers;
    modal('Choose a sticker', `<div class="chat-sticker-picker">${stickers.map(sticker=>`<button type="button" class="sticker-card" data-chat-sticker="${sticker.id}"><div class="sticker-art">${sticker.emoji||'✦'}</div><small>${escapeHTML(sticker.label)}</small></button>`).join('') || '<p class="muted small">Add a sticker in the Stickers section first.</p>'}</div><div class="modal-actions"><button class="secondary-button" type="button" data-modal-cancel>Close</button></div>`);
    stickers.filter(s=>s.mediaId).forEach(async sticker=>{ const url=await getMediaURL(sticker.mediaId); const button=$(`[data-chat-sticker="${CSS.escape(sticker.id)}"] .sticker-art`); if(url&&button) button.innerHTML=`<img src="${url}" alt="${escapeHTML(sticker.label)}" style="max-width:100%;max-height:100%">`; });
  }

  function sendMessage() {
    const input=$('#chat-message-input'); const body=input.value.trim();
    if(!body) return;
    state.messages.push({id:uid(),sender:'me',kind:'text',body,time:nowTime(),date:'Today',reaction:''});
    input.value=''; saveState(); renderChat(); renderHome();
  }

  $('#gallery-file-input').addEventListener('change', event => { const files=[...event.target.files]; event.target.value=''; if(files.length) chooseAlbumForPhotos(files); });
  $('#voice-file-input').addEventListener('change', event => { const file=event.target.files?.[0]; event.target.value=''; if(file) openVoiceOwnerModal(file); });
  $('#sticker-file-input').addEventListener('change', event => { const file=event.target.files?.[0]; event.target.value=''; if(file) openStickerCategoryModal(file); });
  $('#chat-image-input').addEventListener('change', async event => { const file=event.target.files?.[0]; event.target.value=''; if(!file) return; const id=uid(); const mediaId=`chat-${id}`; await putMedia(mediaId,file); state.messages.push({id,sender:'me',kind:'image',body:file.name,time:nowTime(),date:'Today',reaction:'',mediaId}); saveState(); renderChat(); showToast('Image added to the local chat preview.'); });
  $('#chat-audio-input').addEventListener('change', async event => { const file=event.target.files?.[0]; event.target.value=''; if(!file) return; const id=uid(); const mediaId=`chat-${id}`; await putMedia(mediaId,file); state.messages.push({id,sender:'me',kind:'audio',body:file.name,time:nowTime(),date:'Today',reaction:'',mediaId}); saveState(); renderChat(); showToast('Audio message added to the local chat preview.'); });
  $('#chat-message-input').addEventListener('keydown', event => { if(event.key==='Enter') { event.preventDefault(); sendMessage(); } });
  $('#chat-filter').addEventListener('input', event => renderChat(event.target.value));
  $('#global-search-input').addEventListener('input', event => searchAll(event.target.value));
  $('#export-form').addEventListener('submit', createExport);
  $('#select-all-export').addEventListener('click', () => { const inputs=$$('input[name="export"]'); const all=inputs.every(input=>input.checked); inputs.forEach(input=>input.checked=!all); $('#select-all-export').textContent=all?'Select all':'Clear selection'; });
  $('#modal-close').addEventListener('click', closeModal);
  $('#modal-backdrop').addEventListener('click', event => { if(event.target.id==='modal-backdrop') closeModal(); });
  $('#open-search').addEventListener('keydown', event => { if(event.key==='Enter') openSearch(); });
  document.addEventListener('keydown', event => { if(event.key==='Escape') { if(!$('#search-overlay').hidden) $('#search-overlay').hidden=true; else if(!$('#modal-backdrop').hidden) closeModal(); else $('.sidebar').classList.remove('open'); } if((event.metaKey||event.ctrlKey)&&event.key.toLowerCase()==='k') { event.preventDefault(); openSearch(); } });

  // Update local-only visual counts. No cloud call is made from this page.
  function updateStorageMeter() {
    const usedBytes=state.photos.reduce((sum,p)=>sum+(p.size||0),0)+state.voices.reduce((sum,v)=>sum+(v.size||0),0);
    const percent=Math.min(100,Math.round(usedBytes/(1024*1024*1024)*100));
    const label=usedBytes ? `${(usedBytes/1024/1024).toFixed(1)} MB` : '2.4 GB';
    $('#storage-percent').textContent=usedBytes?`${percent}%`:'18%';
    $('#storage-used').textContent=label;
    $('#storage-bar').style.width=usedBytes?`${percent}%`:'18%';
    $('#big-storage-percent').textContent=usedBytes?`${percent}%`:'18%';
    $('#big-storage-used').innerHTML=`${escapeHTML(label)} <small>of 15 GB</small>`;
  }

  const initialToday = new Date();
  if (initialToday.getFullYear() === 2026 && initialToday.getMonth() === 11) selectedDate = localISO(initialToday);
  renderAll(); updateStorageMeter(); updateTimer(); setInterval(updateTimer, 1000);
  // The demo never signs in, contacts Supabase or writes to your real repository.
})();
