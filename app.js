/*
 * BEGINNER GUIDE — CHAT MODULE
 * This file runs the sign-in flow, chat list, conversations, message sending, attachments, reactions, voice messages and profile settings.
 * Start at start(). The state object stores the current user and temporary UI data. Functions beginning with load/fetch read data; render/build functions update the page; wireEvents connects controls to actions.
 * Keep database table names and message fields aligned with the current Supabase schema. The browser uses the publishable key from config.js; never put a service-role key in this file.
 */

// =====================================================================
//  1-to-1 chat (Supabase + plain JS). Site name and wordmark text: config.js and index.html.
// =====================================================================
import { supabaseClient as sb } from './supabase-client.js';
import {
  SUPABASE_URL, SUPABASE_KEY, APP_NAME, APP_TAGLINE,
  IMAGE_BUCKET, PROFILE_BUCKET,
} from './config.js';

const PAGE_SIZE = 40;                    // messages loaded at a time

/**
 * Bound startup requests so a slow service cannot keep the full-screen loader open forever.
 * The underlying request may still finish later; callers should update UI only for the active user.
 */
function withTimeout(task, milliseconds, label) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      reject(new Error(label + ' timed out. Check your connection and try again.'));
    }, milliseconds);

    Promise.resolve(task).then(
      (value) => { clearTimeout(timer); resolve(value); },
      (error) => { clearTimeout(timer); reject(error); },
    );
  });
}
const GROUP_GAP_MS = 5 * 60 * 1000;      // messages closer than this are grouped
const SIGNED_URL_SECONDS = 6 * 60 * 60;  // photo links stay valid for 6 hours
// New stickers live in private Supabase Storage. Keep one tiny inline fallback for legacy messages.
const FALLBACK_STICKER_SRC = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 128 128"><path d="M64 108 20 65C-1 43 30 12 53 34l11 11 11-11c23-22 54 9 33 31z" fill="#d88caf"/><path d="M18 22 24 10 30 22 42 28 30 34 24 46 18 34 6 28zM92 18 97 8 102 18 112 23 102 28 97 38 92 28 82 23z" fill="#efc9d8"/></svg>'
);
// Shared emoji helpers are still used for large emoji messages and sticker validation.
const EMOJI_ONLY = /^(?:\p{Extended_Pictographic}|\p{Emoji_Modifier}|\p{Regional_Indicator}|‍|️|\s)+$/u;
const segmenter = 'Segmenter' in Intl ? new Intl.Segmenter(undefined, { granularity: 'grapheme' }) : null;
const MAX_VOICE_SECONDS = 120;
const MAX_SONG_MB = 20;
// Public VAPID key: safe to expose; the matching private key stays in Supabase Edge Function secrets.
const WEB_PUSH_APPLICATION_SERVER_KEY = 'BAmJbNeppk4w_3WpAsT5NNKZ5BKciVsv7CdM5RrQFoICL6EVKkkFcGZeIfR7zXfR_D-5wZGcqPNl_wy_jMuroLQ';
const EMOJI_PICKER_URL = 'https://cdn.jsdelivr.net/npm/emoji-picker-element@1/index.js';

// The single Supabase client is created in supabase-client.js and shared by both modules.

/**
 * Register the browser service worker used for background Web Push.
 * Its scope is calculated from this file so it works under GitHub Pages /lovers/.
 */
const serviceWorkerReady = ('serviceWorker' in navigator)
  ? navigator.serviceWorker.register(new URL('./service-worker.js?v=20261202-browser-only-icon1', import.meta.url), {
      scope: new URL('./', import.meta.url).pathname,
      updateViaCache: 'none',
    })
      .then(() => navigator.serviceWorker.ready)
      .catch((error) => {
        console.warn('Lovers service worker could not be registered:', error);
        return null;
      })
  : Promise.resolve(null);
const isTouch = matchMedia('(pointer: coarse)').matches;
/**
 * Purpose: Checks whether narrow meets the required condition.
 */
const isNarrow = () => matchMedia('(max-width: 760px)').matches;

// localStorage can be missing or blocked (private mode): never let it crash the app
const store = {
  get(k) { try { return localStorage.getItem(k); } catch { return null; } },
  set(k, v) { try { localStorage.setItem(k, v); } catch { /* ignore */ } },
};

// ---------------------------------------------------------------- DOM
/**
 * Purpose: Finds one page element using its CSS selector.
 * @param {*} sel - Input used by this function.
 */
const $ = (sel) => document.querySelector(sel);
const el = {
  boot: $('#boot'),
  login: $('#login'), loginForm: $('#login-form'), loginUser: $('#login-user'),
  loginPass: $('#login-pass'), loginError: $('#login-error'), loginBtn: $('#login-btn'),
  app: $('#app'), contacts: $('#contact-list'), meAvatar: $('#me-avatar'), meName: $('#me-name'),
  settingsBtn: $('#settings-btn'),
  chatEmpty: $('#chat-empty'),
  chatHead: $('#chat-head'), pinnedBanner: $('#pinned-banner'), pinnedOpen: $('#pinned-banner-open'),
  pinnedLabel: $('#pinned-banner-label'), pinnedText: $('#pinned-banner-text'), pinnedSaved: $('#pinned-banner-saved'),
  back: $('#back-btn'), peerBtn: $('#peer-btn'), peerSong: $('#peer-song'),
  peerAvatar: $('#peer-avatar'), peerName: $('#peer-name'), peerStatus: $('#peer-status'),
  stage: $('#stage'), messages: $('#messages'), jump: $('#jump'), dropHint: $('#drop-hint'),
  emojiTray: $('#emoji-tray'), stickerTray: $('#sticker-tray'), stickerGrid: $('#sticker-grid'),
  stickerCollections: $('#sticker-collections'),
  replyBar: $('#reply-bar'), replyWho: $('#reply-who'), replyText: $('#reply-text'), replyCancel: $('#reply-cancel'),
  composer: $('#composer'), emojiBtn: $('#emoji-btn'), stickerBtn: $('#sticker-btn'),
  imageBtn: $('#image-btn'), imageInput: $('#image-input'), text: $('#text-input'), send: $('#send-btn'),
  composeTools: $('#compose-tools'), mic: $('#mic-btn'), recBar: $('#rec-bar'), recCancel: $('#rec-cancel'),
  recTime: $('#rec-time'), recWave: $('#rec-wave'),
  profileView: $('#profile-view'), pvClose: $('#pv-close'), pvAvatar: $('#pv-avatar'), pvName: $('#pv-name'),
  pvUsername: $('#pv-username'), pvStatus: $('#pv-status'), pvBio: $('#pv-bio'), pvSong: $('#pv-song'),
  pvEdit: $('#pv-edit'),
  setAvatar: $('#set-avatar'), avatarChange: $('#avatar-change'), avatarRemove: $('#avatar-remove'),
  avatarInput: $('#avatar-input'), setBio: $('#set-bio'), bioCount: $('#bio-count'),
  songCurrent: $('#song-current'), setSongTitle: $('#set-song-title'), songChange: $('#song-change'),
  songRemove: $('#song-remove'), songInput: $('#song-input'),
  stickerManage: $('#sticker-manage'), stickerInput: $('#sticker-input'),
  menu: $('#msg-menu'),
  reactionPickerDialog: $('#reaction-picker-dialog'), reactionPickerHost: $('#reaction-picker-host'),
  reactionPickerClose: $('#reaction-picker-close'),
  settings: $('#settings'), settingsForm: $('#settings-form'), setName: $('#set-name'),
  setPass: $('#set-pass'), setPass2: $('#set-pass2'), setNotify: $('#set-notify'), setMsg: $('#set-msg'),
  setSave: $('#settings-save'), setCancel: $('#settings-cancel'), logout: $('#logout-btn'),
  lightbox: $('#lightbox'), lightboxImg: $('#lightbox-img'), toast: $('#toast'),
};

const ICON = {
  clock: '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"><circle cx="8" cy="8" r="5.5"/><path d="M8 5.2V8l2 1.4"/></svg>',
  single: '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M3 8.6l3 3 7-7"/></svg>',
  double: '<svg viewBox="0 0 20 16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M1.5 8.6l3 3 7-7"/><path d="M7.5 10.6l1 1 7-7"/></svg>',
  more: '<svg viewBox="0 0 24 24" fill="currentColor"><circle cx="5.5" cy="12" r="1.8"/><circle cx="12" cy="12" r="1.8"/><circle cx="18.5" cy="12" r="1.8"/></svg>',
  play: '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M8 5.5v13a1 1 0 0 0 1.5.86l10.5-6.5a1 1 0 0 0 0-1.72L9.5 4.64A1 1 0 0 0 8 5.5z"/></svg>',
  pause: '<svg viewBox="0 0 24 24" fill="currentColor"><rect x="6" y="5" width="4.2" height="14" rx="1.2"/><rect x="13.8" y="5" width="4.2" height="14" rx="1.2"/></svg>',
};

// -------------------------------------------------------------- STATE
const state = {
  me: null,                 // my profile row
  contacts: new Map(),      // id -> profile
  activeId: null,           // who I'm chatting with
  convos: new Map(),        // id -> conversation cache (see convo())
  unread: new Map(),        // id -> unread count
  previews: new Map(),      // id -> latest message
  online: new Set(),        // ids currently online
  typing: new Map(),        // id -> timeout handle
  reactions: new Map(),     // message id -> Map(user id -> emoji)
  reactionPickerMessage: null, // message currently waiting for a custom emoji reaction
  quoteCache: new Map(),    // message id -> message (replied-to messages not loaded yet)
  replyTo: null,            // message being replied to
  menuMsg: null,            // message whose menu is open
  room: null,
  inbox: null,
  heartbeat: null,
  messagePoll: null,
  pollingMessages: false,
  syncingMissed: false,
  seenIncoming: new Set(),
  seenOutgoing: new Set(),
  lastOutgoingMessageId: 0,
  lastTypingSent: 0,
  stickToBottom: true,
  lastSync: 0,
  suppressClick: false,
  profileViewId: null,      // whose profile is open
  pending: { avatar: null, song: null },   // profile changes waiting for "Save changes"
  customStickers: [],       // stickers you two added (newest first)
  selectedStickerCategory: 'husband', // selected collection in the sticker tray
  stickerEdit: false,       // showing the "remove" buttons in the sticker tray
};

/**
 * Purpose: Gets or creates the cached state object for one conversation.
 * @param {*} id - Input used by this function.
 */
function convo(id) {
  if (!state.convos.has(id)) {
    state.convos.set(id, {
      list: [], byId: new Map(), els: new Map(),
      loaded: false, done: false, loading: false, unreadMarkerId: null,
    });
  }
  return state.convos.get(id);
}

// ============================================================ STARTUP
document.title = APP_NAME;
document.querySelectorAll('.app-name').forEach((n) => { n.textContent = APP_NAME; });
document.querySelectorAll('.app-tagline').forEach((n) => { n.textContent = APP_TAGLINE; });
buildStickerTray();
wireEvents();
installViewportKeyboardFix();
start();

/**
 * Keep the website sized to the visible mobile browser viewport when the
 * software keyboard opens. Preserve bottom-following only when the user
 * was already reading the newest messages.
 */
function installViewportKeyboardFix() {
  const viewport = window.visualViewport;
  let fullHeight = viewport?.height || window.innerHeight;
  let previousHeight = fullHeight;
  let keyboardVisible = false;
  let followBottom = false;

  const syncVisibleViewport = () => {
    const visibleHeight = Math.max(240, Math.round(viewport?.height || window.innerHeight));
    const inputFocused = document.activeElement === el.text;
    const shrunk = visibleHeight < fullHeight - 110;

    if (!inputFocused && !shrunk && visibleHeight > fullHeight - 70) {
      fullHeight = visibleHeight;
    }

    if (inputFocused && !keyboardVisible && visibleHeight < previousHeight - 55) {
      followBottom = nearBottom();
    }

    keyboardVisible = inputFocused && shrunk;
    document.documentElement.style.setProperty('--lovers-viewport-height', visibleHeight + 'px');

    if (keyboardVisible && followBottom && state.activeId) {
      requestAnimationFrame(() => requestAnimationFrame(() => scrollToBottom()));
    } else if (!keyboardVisible) {
      followBottom = false;
    }

    previousHeight = visibleHeight;
  };

  document.addEventListener('focusin', (event) => {
    if (event.target !== el.text) return;
    followBottom = nearBottom();
    requestAnimationFrame(syncVisibleViewport);
    setTimeout(syncVisibleViewport, 140);
  });

  document.addEventListener('focusout', (event) => {
    if (event.target !== el.text) return;
    keyboardVisible = false;
    followBottom = false;
    setTimeout(syncVisibleViewport, 180);
  });

  viewport?.addEventListener('resize', syncVisibleViewport);
  viewport?.addEventListener('scroll', syncVisibleViewport);
  window.addEventListener('resize', syncVisibleViewport);
  window.addEventListener('orientationchange', () => {
    setTimeout(() => {
      fullHeight = viewport?.height || window.innerHeight;
      syncVisibleViewport();
    }, 220);
  });

  syncVisibleViewport();
}

let webPushLastError = '';

/** Convert the public VAPID key to the byte format required by PushManager. */
function webPushKeyBytes(value) {
  const padding = '='.repeat((4 - (value.length % 4)) % 4);
  const base64 = (value + padding).replace(/-/g, '+').replace(/_/g, '/');
  const binary = atob(base64);
  return Uint8Array.from(binary, (character) => character.charCodeAt(0));
}

/**
 * Subscribe this browser to Web Push and save the private subscription under
 * the signed-in user. The subscription is what lets the service worker wake
 * up and display a notification after the tab has closed.
 */
async function registerWebPushNotifications(requestPermission = false) {
  if (!state.me?.id) return false;

  try {
    if (!('serviceWorker' in navigator) || !('PushManager' in window) || !('Notification' in window)) {
      webPushLastError = 'This browser does not support background Web Push notifications. Use a recent Chrome, Edge, Firefox or Safari browser.';
      return false;
    }

    let permission = Notification.permission;
    if (permission === 'default' && requestPermission) {
      permission = await Notification.requestPermission();
    }
    if (permission !== 'granted') {
      webPushLastError = 'Notification permission was not granted. Allow notifications for Lovers in your browser settings.';
      return false;
    }

    const registration = await serviceWorkerReady;
    if (!registration?.pushManager) {
      webPushLastError = 'Lovers could not start its background service worker. Reload the website and try again.';
      return false;
    }

    let subscription = await registration.pushManager.getSubscription();
    if (!subscription) {
      subscription = await registration.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: webPushKeyBytes(WEB_PUSH_APPLICATION_SERVER_KEY),
      });
    }

    const savedSubscription = subscription.toJSON();
    if (!savedSubscription?.endpoint || !savedSubscription.keys?.p256dh || !savedSubscription.keys?.auth) {
      throw new Error('The browser returned an incomplete push subscription. Remove Lovers site data and subscribe again.');
    }

    const { error } = await sb.from('relationship_web_push_subscriptions').upsert({
      user_id: state.me.id,
      endpoint: savedSubscription.endpoint,
      subscription: savedSubscription,
      updated_at: new Date().toISOString(),
    }, { onConflict: 'endpoint' });

    if (error) throw error;

    webPushLastError = '';
    store.set('chat:notify', 'on');
    return true;
  } catch (error) {
    const message = String(error?.message || '');
    const isBrave = Boolean(navigator.brave) || navigator.userAgent.toLowerCase().includes('brave');
    if (isBrave && /push service error|push service not available|AbortError/i.test(message)) {
      webPushLastError = 'Brave has its push messaging service disabled. Open brave://settings/privacy, enable "Use Google services for push messaging", fully restart Brave, then try enabling notifications again.';
    } else {
      webPushLastError = message || 'Browser background notifications could not be enabled.';
    }
    console.warn('Lovers Web Push registration failed:', error);
    return false;
  }
}

/** Remove this browser's server-side subscription before signing out or disabling alerts. */
async function disableWebPushNotifications() {
  const userId = state.me?.id;
  store.set('chat:notify', 'off');

  try {
    const registration = await serviceWorkerReady;
    const subscription = await registration?.pushManager?.getSubscription();
    if (!subscription) return;

    if (userId) {
      const { error } = await sb.from('relationship_web_push_subscriptions')
        .delete()
        .eq('user_id', userId)
        .eq('endpoint', subscription.endpoint);
      if (error) console.warn('Lovers could not remove the browser push subscription:', error);
    }

    await subscription.unsubscribe();
  } catch (error) {
    console.warn('Lovers could not disable browser push notifications:', error);
  }
}

/**
 * Purpose: Starts the application after checking Supabase configuration and the current login session.
 */
async function start() {
  try {
    if (!sb) {
      showLogin('Add your Supabase URL and key in config.js first.');
      return;
    }

    sb.auth.onAuthStateChange((event) => {
      if (event === 'SIGNED_OUT') { teardown(); showLogin(); }
    });

    const { data, error } = await withTimeout(sb.auth.getSession(), 12000, 'Checking your sign-in session');
    if (error) throw error;

    if (data.session) {
      // Await boot so a failed profile or initial-data request is caught below.
      await boot(data.session.user);
    } else {
      showLogin();
    }
  } catch (error) {
    console.error('Lovers startup failed:', error);
    const detail = error?.message || 'Unknown connection error.';
    showLogin(`Lovers could not finish loading: ${detail}. Check your connection and refresh the page.`);
  }
}

/**
 * Purpose: Opens or displays the login view and prepares the data it needs.
 */
function showLogin(message = '') {
  el.boot.hidden = true;
  window.__loversMarkBootReady?.();
  el.app.hidden = true;
  el.login.hidden = false;
  el.loginError.textContent = message;
  el.loginBtn.disabled = false;
  el.loginBtn.textContent = 'Log in';
  if (!isTouch) el.loginUser.focus();
}

/**
 * Purpose: Handles the login operation. Read the steps in the function body to see how the operation is performed.
 * @param {*} e - Input used by this function.
 */
async function login(e) {
  e.preventDefault();
  if (!sb) {
    showLogin('Supabase is not configured. Check the URL and publishable key in config.js.');
    return;
  }

  // Support Gmail, Hotmail, iCloud, and other providers by sending
  // the complete registered email address. Never guess a domain.
  const email = el.loginUser.value.trim().toLowerCase();
  const password = el.loginPass.value;

  if (!email || !password) {
    showLogin('Enter your full email address and password.');
    return;
  }
  const atIndex = email.indexOf('@');
  const domainDot = email.lastIndexOf('.');
  const hasWhitespace = Array.from(email).some((char) => char.charCodeAt(0) <= 32);
  if (atIndex <= 0 || atIndex !== email.lastIndexOf('@') ||
      domainDot <= atIndex + 1 || domainDot === email.length - 1 || hasWhitespace) {
    showLogin('Enter your complete email address, including @gmail.com, @hotmail.com, or @icloud.com.');
    return;
  }

  el.loginBtn.disabled = true;
  el.loginBtn.textContent = 'Logging in…';
  el.loginError.textContent = '';

  try {
    const { data, error } = await sb.auth.signInWithPassword({ email, password });
    if (error) {
      const wrong = /invalid login credentials/i.test(error.message);
      showLogin(wrong
        ? `Supabase rejected ${email}. Check that this exact address exists in Authentication → Users and that its current password is correct.`
        : `Can't log in right now: ${error.message}`);
      return;
    }

    el.loginPass.value = '';
    await boot(data.user);
  } catch (error) {
    showLogin(`Can't log in right now: ${error?.message || 'Unexpected network error.'}`);
  }
}

/**
 * Purpose: Loads the signed-in user's profile and prepares the main chat interface.
 * @param {*} user - Input used by this function.
 */
async function boot(user) {
  // The profile is required to identify this account.
  let profileResult;
  try {
    profileResult = await withTimeout(
      sb.from('profiles').select('*').eq('id', user.id).maybeSingle(),
      12000,
      'Loading your profile',
    );
  } catch (error) {
    showLogin(error.message || 'Your profile could not be loaded. Refresh and try again.');
    return;
  }

  const { data: me, error } = profileResult;
  if (error || !me) {
    showLogin(error
      ? `Can't load your profile: ${error.message}`
      : 'This account has no profile yet. Please check the Supabase profiles table.');
    // Do not make the screen wait for sign-out to complete.
    sb.auth.signOut().catch((signOutError) => {
      console.warn('Lovers could not clear the invalid session:', signOutError);
    });
    return;
  }

  state.me = me;

  // Start loading contacts, but do not keep the user behind a full-screen loader.
  // The sidebar and first conversation are prepared as soon as this request returns.
  const contactsTask = loadContacts().then(async () => {
    if (state.me?.id !== user.id) return;
    renderContacts();

    const queryChat = new URLSearchParams(location.search).get('openChat');
    const pushedChat = store.get('chat:open-after-push');
    const requestedChat = state.contacts.has(queryChat)
      ? queryChat
      : (state.contacts.has(pushedChat) ? pushedChat : null);
    const saved = store.get('chat:last-chat');
    const onlyPartnerId = state.contacts.size === 1 ? state.contacts.keys().next().value : null;
    const first = requestedChat || (state.contacts.has(saved) ? saved : onlyPartnerId);

    if (queryChat) history.replaceState(null, '', location.pathname);
    if (pushedChat && state.contacts.has(pushedChat)) store.set('chat:open-after-push', '');
    // Always open the single private conversation, on desktop and mobile.
    if (first) openConvo(first);

    await loadPreviews();
  }).catch((contactError) => {
    console.warn('Lovers could not finish loading contacts:', contactError);
  });

  // Open the application immediately after the essential profile is ready.
  el.boot.hidden = true;
  el.login.hidden = true;
  el.app.hidden = false;
  window.__loversMarkBootReady?.();
  renderMe();
  renderContacts();
  updateTitle();
  subscribe();
  startMessagePolling();
  startHeartbeat();

  // Other startup data is deliberately non-blocking.
  Promise.allSettled([contactsTask, loadUnread(), loadCustomStickers()])
    .then(() => {
      if (state.me?.id === user.id) renderContacts();
    });

  // Restore the saved browser subscription after login without prompting again.
  if (store.get('chat:notify') === 'on' && 'Notification' in window && Notification.permission === 'granted') {
    registerWebPushNotifications(false);
  }
}

/**
 * Purpose: Stops active listeners, timers and temporary resources when the app closes or signs out.
 */
function teardown() {
  sb?.removeAllChannels();
  clearInterval(state.heartbeat);
  state.typing.forEach(clearTimeout);
  clearInterval(state.messagePoll);
  Object.assign(state, {
    me: null, activeId: null, room: null, inbox: null, heartbeat: null, messagePoll: null,
    pollingMessages: false, syncingMissed: false, seenIncoming: new Set(), seenOutgoing: new Set(),
    lastOutgoingMessageId: 0, replyTo: null, menuMsg: null,
    contacts: new Map(), convos: new Map(), unread: new Map(), previews: new Map(),
    online: new Set(), typing: new Map(), reactions: new Map(), quoteCache: new Map(),
    customStickers: [], selectedStickerCategory: 'husband', stickerEdit: false,
  });
  closeMenu();
  stopAudio();
  cancelRecording();
  if (el.settings.open) el.settings.close();
  if (el.profileView.open) el.profileView.close();
  el.messages.replaceChildren();
  el.contacts.replaceChildren();
  el.app.classList.remove('chat-open');
  showChatPane(false);
  document.title = APP_NAME;
}

// ============================================================ LOADING
/**
 * Purpose: Loads the other members' profiles so the chat list can be displayed.
 */
// Share an in-flight contact request between startup, Realtime and message handlers.
let contactsLoadRequest = null;

async function loadContacts() {
  const userId = state.me?.id;
  if (!userId) return;

  if (contactsLoadRequest?.userId === userId) {
    return contactsLoadRequest.promise;
  }

  const request = (async () => {
    // Lovers is a private two-account space: load at most one counterpart.
    // If more than one other profile exists, stop rather than expose a directory
    // or silently choose the wrong person for a private conversation.
    const { data, error } = await sb.from('profiles')
      .select('*')
      .neq('id', userId)
      .order('created_at', { ascending: true })
      .limit(2);

    if (error) {
      toast(`Can't load your partner profile: ${error.message}`);
      return;
    }
    // Do not let a request from a previous login replace the current account.
    if (state.me?.id !== userId) return;

    const partnerProfiles = data || [];
    if (partnerProfiles.length > 1) {
      state.contacts = new Map();
      toast('Lovers is designed for two accounts only. Chat is paused because more than one partner profile was found.');
      return;
    }
    state.contacts = new Map(partnerProfiles.map((profile) => [profile.id, profile]));
  })();

  const entry = { userId, promise: request };
  contactsLoadRequest = entry;
  try {
    return await request;
  } finally {
    if (contactsLoadRequest === entry) contactsLoadRequest = null;
  }
}

function ensureContactsLoaded() {
  if (!state.me || contactsLoadRequest?.userId === state.me.id) return;
  loadContacts().then(renderContacts);
}

/**
 * Purpose: Counts unread messages for each conversation.
 */
async function loadUnread() {
  const { data, error } = await sb.from('messages').select('sender_id')
    .eq('receiver_id', state.me.id).is('read_at', null).is('deleted_at', null);
  if (error) return;
  state.unread = new Map();
  for (const row of data) state.unread.set(row.sender_id, (state.unread.get(row.sender_id) || 0) + 1);
}

/**
 * Purpose: Loads the latest message for each conversation to show a chat preview.
 */
async function loadPreviews() {
  await Promise.all([...state.contacts.keys()].map(async (id) => {
    const { data } = await conversationQuery(id).order('id', { ascending: false }).limit(1);
    if (data?.[0]) state.previews.set(id, data[0]);
  }));
}

/**
 * Purpose: Builds the database query used to read one conversation.
 * @param {*} otherId - Input used by this function.
 */
function conversationQuery(otherId) {
  const me = state.me.id;
  return sb.from('messages').select('*')
    .or(`and(sender_id.eq.${me},receiver_id.eq.${otherId}),and(sender_id.eq.${otherId},receiver_id.eq.${me})`);
}

/**
 * Purpose: Fetches one page of messages, using pagination to avoid loading the entire chat at once.
 * @param {*} otherId - Input used by this function.
 */
async function fetchPage(otherId, beforeId = null) {
  let q = conversationQuery(otherId).order('id', { ascending: false }).limit(PAGE_SIZE);
  if (beforeId) q = q.lt('id', beforeId);
  const { data, error } = await q;
  if (error) throw error;
  const page = data.reverse();
  await loadReactions(page.map((m) => m.id));
  return page;
}

/**
 * Purpose: Loads reactions from Supabase or the current application state.
 * @param {*} ids - Input used by this function.
 */
async function loadReactions(ids) {
  if (!ids.length) return;
  const { data, error } = await sb.from('reactions').select('message_id, user_id, emoji').in('message_id', ids);
  if (error) return;
  ids.forEach((id) => state.reactions.delete(id));
  for (const r of data) {
    if (!state.reactions.has(r.message_id)) state.reactions.set(r.message_id, new Map());
    state.reactions.get(r.message_id).set(r.user_id, r.emoji);
  }
}

/**
 * Purpose: Loads older from Supabase or the current application state.
 */
async function loadOlder() {
  const id = state.activeId;
  const c = convo(id);
  if (!id || c.loading || c.done || !c.loaded) return;
  const oldest = c.list.find((m) => typeof m.id === 'number');
  if (!oldest) return;
  c.loading = true;
  renderMessages();
  try {
    const page = await fetchPage(id, oldest.id);
    if (page.length < PAGE_SIZE) c.done = true;
    page.forEach((m) => upsert(c, m));
  } catch (err) {
    toast(`Can't load older messages: ${err.message}`);
  }
  c.loading = false;
  if (state.activeId !== id) return;
  renderMessages();
}

// Fetch anything missed while the tab slept or the connection dropped.
/**
 * Purpose: Synchronizes messages that arrived while this device was inactive.
 */
async function syncMissed() {
  if (!state.me || state.syncingMissed || Date.now() - state.lastSync < 15000) return;
  state.lastSync = Date.now();
  state.syncingMissed = true;

  try {
    const id = state.activeId;
    if (!id || !convo(id).loaded) return;

    const page = await fetchPage(id);
    if (state.activeId !== id) return;

    const c = convo(id);
    let changed = false;
    for (const message of page) {
      const previous = c.byId.get(message.id);
      if (!previous ||
          previous.read_at !== message.read_at ||
          previous.deleted_at !== message.deleted_at ||
          previous.body !== message.body ||
          previous.image_path !== message.image_path) {
        changed = true;
      }
      upsert(c, message);
    }

    if (changed) renderMessages();
    if (document.visibilityState === 'visible') await markRead(id);
  } catch (error) {
    console.warn('Active conversation sync failed:', error);
  } finally {
    state.syncingMissed = false;
  }
}


/* Keep unread messages moving even if a browser's Realtime socket drops.
   Realtime remains the fast path; this small inbox-only query is a safety net. */
async function pollIncomingMessages() {
  if (!state.me || document.visibilityState !== 'visible' || state.pollingMessages) return;
  state.pollingMessages = true;
  try {
    const [incomingResult, outgoingResult] = await Promise.all([
      sb.from('messages')
        .select('*')
        .eq('receiver_id', state.me.id)
        .is('read_at', null)
        .is('deleted_at', null)
        .order('id', { ascending: true })
        .limit(100),
      sb.from('messages')
        .select('*')
        .eq('sender_id', state.me.id)
        .gt('id', state.lastOutgoingMessageId)
        .is('deleted_at', null)
        .order('id', { ascending: true })
        .limit(100),
    ]);

    let incomingChanged = false;
    let outgoingChanged = false;
    let activeChanged = false;
    let shouldMarkActiveRead = false;
    const notifications = new Map();
    const activeIdBeforeRender = state.activeId;
    const activeWasAtBottom = activeIdBeforeRender ? nearBottom() : false;

    if (incomingResult.error) {
      console.warn('Unread-message sync:', incomingResult.error.message);
    } else {
      const unread = new Map();
      for (const message of incomingResult.data || []) {
        unread.set(message.sender_id, (unread.get(message.sender_id) || 0) + 1);
        const result = onIncoming(message, { deferUI: true });
        if (!result) continue;
        incomingChanged = true;
        if (result.isOpen) activeChanged = true;
        if (result.viewing) shouldMarkActiveRead = true;
        else notifications.set(result.other, message);
      }
      state.unread = unread;
    }

    if (outgoingResult.error) {
      console.warn('Sent-message device sync:', outgoingResult.error.message);
    } else {
      for (const message of outgoingResult.data || []) {
        const result = onSentFromOtherDevice(message, { deferUI: true });
        if (!result) continue;
        outgoingChanged = true;
        if (result.isOpen) activeChanged = true;
      }
    }

    if (activeChanged && state.activeId === activeIdBeforeRender) {
      renderMessages();
      if (activeWasAtBottom) scrollToBottom(true);
      else el.jump.hidden = false;
    }

    if (shouldMarkActiveRead && state.activeId === activeIdBeforeRender) {
      await markRead(activeIdBeforeRender, { deferUI: true });
    }

    if (notifications.size) {
      blip();
      for (const [other, message] of notifications) {
        notify(
          displayName(state.contacts.get(other) || { username: 'New message' }),
          snippet(message),
          other,
        );
      }
    }

    if (incomingChanged || outgoingChanged || (!incomingResult.error && incomingResult.data?.length)) {
      renderContacts();
      renderHeader();
      updateTitle();
    }
  } catch (error) {
    console.warn('Message sync failed:', error);
  } finally {
    state.pollingMessages = false;
  }
}

/**
 * Purpose: Starts or enables message polling.
 */
function startMessagePolling() {
  clearInterval(state.messagePoll);
  // loadPreviews() ran before boot() starts the poller; use their latest
  // outgoing row as the cursor so we only look for messages sent afterwards.
  state.lastOutgoingMessageId = Math.max(
    0,
    ...[...state.previews.values()]
      .filter((message) => message.sender_id === state.me?.id)
      .map((message) => Number(message.id) || 0)
  );
  pollIncomingMessages();
  // Realtime delivers messages immediately; poll less often as a recovery fallback.
  state.messagePoll = setInterval(pollIncomingMessages, 20_000);
}

// ============================================================ REALTIME
/**
 * Purpose: Subscribes to the realtime events needed by the current chat.
 */
function subscribe() {
  const me = state.me.id;
  const inbox = sb.channel(`inbox-${me}`);

  inbox
    // new messages addressed to this account
    .on('postgres_changes',
      { event: 'INSERT', schema: 'public', table: 'messages', filter: `receiver_id=eq.${me}` },
      (p) => onIncoming(p.new))
    // messages sent by this account on another device (same login, other session)
    .on('postgres_changes',
      { event: 'INSERT', schema: 'public', table: 'messages', filter: `sender_id=eq.${me}` },
      (p) => onSentFromOtherDevice(p.new))
    // my messages being read
    .on('postgres_changes',
      { event: 'UPDATE', schema: 'public', table: 'messages', filter: `sender_id=eq.${me}` },
      (p) => applyUpdate(p.new))
    // their messages being unsent
    .on('postgres_changes',
      { event: 'UPDATE', schema: 'public', table: 'messages', filter: `receiver_id=eq.${me}` },
      (p) => applyUpdate(p.new))
    // reactions (the database only sends ones from your own conversations)
    .on('postgres_changes',
      { event: '*', schema: 'public', table: 'reactions' },
      (p) => onReactionChange(p))
    // profile changes: new picture, name, bio or song
    .on('postgres_changes',
      { event: 'UPDATE', schema: 'public', table: 'profiles' },
      (p) => onProfileChange(p.new))
    .subscribe((status) => {
      if (status === 'SUBSCRIBED') {
        syncMissed();
      } else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT' || status === 'CLOSED') {
        console.warn(`Inbox Realtime status: ${status}. The unread-message sync will keep the chat current.`);
      }
    });
  state.inbox = inbox;

  // Who is online + typing indicator
  const room = sb.channel('chat-room', { config: { presence: { key: me } } });
  room
    .on('presence', { event: 'sync' }, () => {
      state.online = new Set(Object.keys(room.presenceState()).filter((k) => k !== me));
      renderContacts();
      renderHeader();
    })
    .on('presence', { event: 'leave' }, ({ key }) => {
      const p = state.contacts.get(key);
      if (p) p.last_seen = new Date().toISOString();
      clearTyping(key);
    })
    .on('broadcast', { event: 'typing' }, ({ payload }) => {
      if (payload?.to === me && state.contacts.has(payload.from)) showTyping(payload.from);
    })
    .subscribe(async (status) => {
      if (status === 'SUBSCRIBED') await room.track({ since: new Date().toISOString() });
    });
  state.room = room;
}

/**
 * Purpose: Handles the sent from other device event or user action.
 * @param {*} m - Input used by this function.
 */
function onSentFromOtherDevice(m, { deferUI = false } = {}) {
  if (!m || m.sender_id !== state.me?.id || state.seenOutgoing.has(m.id)) return null;
  state.seenOutgoing.add(m.id);
  if (state.seenOutgoing.size > 600) {
    const first = state.seenOutgoing.values().next().value;
    state.seenOutgoing.delete(first);
  }
  state.lastOutgoingMessageId = Math.max(state.lastOutgoingMessageId, Number(m.id) || 0);

  const other = m.receiver_id;
  if (!state.contacts.has(other)) ensureContactsLoaded();
  setPreview(other, m);

  const c = convo(other);
  if (c.loaded) upsert(c, m);
  const isOpen = state.activeId === other && c.loaded;
  if (isOpen && !deferUI) {
    const wasBottom = nearBottom();
    renderMessages();
    if (wasBottom) scrollToBottom(true);
    else el.jump.hidden = false;
  }
  if (!deferUI) {
    renderContacts();
    renderHeader();
  }
  return { other, isOpen };
}

/**
 * Purpose: Handles the incoming event or user action.
 * @param {*} m - Input used by this function.
 */
function onIncoming(m, { deferUI = false } = {}) {
  if (!m || m.receiver_id !== state.me?.id || state.seenIncoming.has(m.id)) return null;
  state.seenIncoming.add(m.id);
  if (state.seenIncoming.size > 600) {
    const first = state.seenIncoming.values().next().value;
    state.seenIncoming.delete(first);
  }

  const other = m.sender_id;
  if (!state.contacts.has(other)) ensureContactsLoaded();
  clearTyping(other);
  setPreview(other, m);

  const c = convo(other);
  if (c.loaded) upsert(c, m);
  const isOpen = other === state.activeId && c.loaded;
  const viewing = isOpen && document.visibilityState === 'visible';

  if (isOpen && !deferUI) {
    const wasBottom = nearBottom();
    renderMessages();
    if (wasBottom) scrollToBottom(true);
    else el.jump.hidden = false;
  }
  if (viewing) {
    if (!deferUI) markRead(other);
  } else {
    state.unread.set(other, (state.unread.get(other) || 0) + 1);
    if (!deferUI) {
      blip();
      notify(displayName(state.contacts.get(other) || { username: 'New message' }), snippet(m), other);
    }
  }
  if (!deferUI) {
    renderContacts();
    renderHeader();
    updateTitle();
  }
  return { other, isOpen, viewing };
}

// A message changed: read receipt, or unsent.
/**
 * Purpose: Handles the apply update operation. Read the steps in the function body to see how the operation is performed.
 * @param {*} m - Input used by this function.
 */
function applyUpdate(m) {
  const other = m.sender_id === state.me.id ? m.receiver_id : m.sender_id;
  const c = convo(other);
  if (c.byId.has(m.id)) upsert(c, m);
  if (m.deleted_at) {
    state.quoteCache.set(m.id, m);
    // replies that quote it show "Message unsent" now
    for (const x of c.list) if (x.reply_to === m.id) c.els.delete(x.id);
    if (state.replyTo?.id === m.id) cancelReply();
    if (state.menuMsg?.id === m.id) closeMenu();
    if (m.sender_id !== state.me.id && !m.read_at) {
      state.unread.set(other, Math.max(0, (state.unread.get(other) || 0) - 1));
      updateTitle();
    }
  }
  const prev = state.previews.get(other);
  if (prev?.id === m.id && prev !== c.byId.get(m.id)) Object.assign(prev, m);
  if (state.activeId === other && c.loaded && m.deleted_at) renderMessages();
  renderContacts();
}

/**
 * Purpose: Handles the profile change event or user action.
 * @param {*} row - Input used by this function.
 */
function onProfileChange(row) {
  if (!row?.id || !state.me) return;
  if (row.id === state.me.id) {
    Object.assign(state.me, row);       // changed on another device
    renderMe();
    return;
  }
  const p = state.contacts.get(row.id);
  if (!p) { ensureContactsLoaded(); return; }
  const visible = ['display_name', 'avatar_path', 'bio', 'song_path', 'song_title']
    .some((k) => (p[k] ?? null) !== (row[k] ?? null));
  Object.assign(p, row);
  if (!visible) return;                 // just a "last seen" heartbeat
  renderContacts();
  renderHeader();
  if (state.profileViewId === p.id && el.profileView.open) openProfile(p.id);
}

/**
 * Purpose: Handles the reaction change event or user action.
 * @param {*} p - Input used by this function.
 */
function onReactionChange(p) {
  if (p.eventType === 'DELETE') {
    if (p.old?.message_id) setReaction(p.old.message_id, p.old.user_id, null);
    return;
  }
  const r = p.new;
  setReaction(r.message_id, r.user_id, r.emoji, true);
  if (r.user_id !== state.me.id) {
    notify(displayName(state.contacts.get(r.user_id) || { username: 'Someone' }),
      `Reacted ${r.emoji} to your message`, r.user_id);
  }
}

/**
 * Purpose: Uploads or sends the typing and handles the result.
 */
function sendTyping() {
  if (!state.room || !state.activeId) return;
  const now = Date.now();
  if (now - state.lastTypingSent < 2000) return;
  state.lastTypingSent = now;
  state.room.send({ type: 'broadcast', event: 'typing', payload: { from: state.me.id, to: state.activeId } });
}

/**
 * Purpose: Opens or displays the typing view and prepares the data it needs.
 * @param {*} id - Input used by this function.
 */
function showTyping(id) {
  clearTimeout(state.typing.get(id));
  state.typing.set(id, setTimeout(() => clearTyping(id), 3500));
  renderHeader();
  renderContacts();
  updateTypingRow();
}

/**
 * Purpose: Handles the clear typing operation. Read the steps in the function body to see how the operation is performed.
 * @param {*} id - Input used by this function.
 */
function clearTyping(id) {
  if (!state.typing.has(id)) return;
  clearTimeout(state.typing.get(id));
  state.typing.delete(id);
  renderHeader();
  renderContacts();
  updateTypingRow();
}

/**
 * Purpose: Starts or enables heartbeat.
 */
function startHeartbeat() {
  /**
   * Purpose: Handles the beat operation. Read the steps in the function body to see how the operation is performed.
   */
  const beat = () => {
    if (state.me && document.visibilityState === 'visible') {
      sb.from('profiles').update({ last_seen: new Date().toISOString() }).eq('id', state.me.id).then(() => {});
    }
  };
  beat();
  state.heartbeat = setInterval(beat, 60_000);
}

// ============================================================ MESSAGES
/**
 * Purpose: Handles the upsert operation. Read the steps in the function body to see how the operation is performed.
 * @param {*} c - Input used by this function.
 * @param {*} m - Input used by this function.
 */
function upsert(c, m) {
  const existing = c.byId.get(m.id);
  if (existing) {
    const nowDeleted = !existing.deleted_at && m.deleted_at;
    Object.assign(existing, m);
    if (nowDeleted) c.els.delete(m.id);          // rebuilt on next render
    else {
      const node = c.els.get(m.id);
      if (node) paintState(node, existing);
    }
    return existing;
  }
  c.byId.set(m.id, m);
  c.list.push(m);
  c.list.sort(byOrder);
  return m;
}

// Saved messages by id; messages still sending go last.
/**
 * Purpose: Finds or returns order using the requested ordering or key.
 * @param {*} a - Input used by this function.
 * @param {*} b - Input used by this function.
 */
function byOrder(a, b) {
  const ai = typeof a.id === 'number' ? a.id : Infinity;
  const bi = typeof b.id === 'number' ? b.id : Infinity;
  return ai - bi || (a.created_at < b.created_at ? -1 : 1);
}

/**
 * Purpose: Deletes or removes the selected local.
 * @param {*} c - Input used by this function.
 * @param {*} id - Input used by this function.
 */
function removeLocal(c, id) {
  c.byId.delete(id);
  c.els.delete(id);
  c.list = c.list.filter((m) => m.id !== id);
}

/**
 * Purpose: Finds, filters or sorts msg according to the supplied criteria.
 * @param {*} id - Input used by this function.
 */
function findMsg(id) {
  for (const c of state.convos.values()) if (c.byId.has(id)) return c.byId.get(id);
  return state.quoteCache.get(id) || null;
}

/**
 * Purpose: Creates and sends a message to the active conversation.
 * @param {*} payload - Input used by this function.
 */
async function send(payload) {
  const to = state.activeId;
  if (!to) return;
  const c = convo(to);
  const temp = {
    id: `tmp-${crypto.randomUUID()}`,
    client_id: crypto.randomUUID(),
    sender_id: state.me.id,
    receiver_id: to,
    kind: payload.kind,
    body: payload.body ?? null,
    image_path: null,
    reply_to: state.replyTo?.id ?? null,
    created_at: new Date().toISOString(),
    read_at: null,
    deleted_at: null,
    _pending: true,
    _file: payload.file || null,
    _localUrl: payload.file ? URL.createObjectURL(payload.file) : null,
  };
  cancelReply();
  c.unreadMarkerId = null;
  upsert(c, temp);
  setPreview(to, temp);
  if (state.activeId === to) { renderMessages(); scrollToBottom(true); }
  renderContacts();
  await deliver(c, temp);
}

/**
 * Purpose: Uploads any message attachment and saves the message in the database.
 * @param {*} c - Input used by this function.
 * @param {*} temp - Input used by this function.
 */
async function deliver(c, temp) {
  // A rapid second tap or retry must not start a parallel delivery.
  if (temp._deliveryInFlight) return;
  temp._deliveryInFlight = true;
  temp._pending = true;
  temp._failed = false;
  repaint(c, temp);
  try {
    if (temp.kind === 'image' && !temp.image_path) {
      const { blob, ext, type } = await prepareImage(temp._file);
      const path = `${state.me.id}/${crypto.randomUUID()}.${ext}`;
      const { error } = await sb.storage.from(IMAGE_BUCKET)
        .upload(path, blob, { contentType: type, cacheControl: '31536000', upsert: false });
      if (error) throw error;
      temp.image_path = path;
      urlCache.set(`${IMAGE_BUCKET}:${path}`, { url: temp._localUrl, expires: Infinity });
    }
    if (temp.kind === 'audio' && !temp.image_path) {
      const type = baseType(temp._file.type) || 'audio/webm';
      const path = `${state.me.id}/${crypto.randomUUID()}.${audioExt(type)}`;
      const { error } = await sb.storage.from(IMAGE_BUCKET)
        .upload(path, temp._file, { contentType: type, cacheControl: '31536000', upsert: false });
      if (error) throw error;
      temp.image_path = path;
      urlCache.set(`${IMAGE_BUCKET}:${path}`, { url: temp._localUrl, expires: Infinity });
    }
    const messageRow = {
      sender_id: temp.sender_id,
      receiver_id: temp.receiver_id,
      client_id: temp.client_id,
      kind: temp.kind,
      body: temp.body,
      image_path: temp.image_path,
      reply_to: temp.reply_to,
    };

    // If the network drops after Postgres commits, a retry looks up this same
    // client_id instead of creating a second copy of the message.
    let { data, error } = await withTimeout(
      sb.from('messages').insert(messageRow).select().single(),
      20_000,
      'Saving your message',
    );

    if (error) {
      const existing = await withTimeout(
        sb.from('messages')
          .select('*')
          .eq('sender_id', temp.sender_id)
          .eq('client_id', temp.client_id)
          .maybeSingle(),
        12_000,
        'Checking whether the message was already saved',
      );
      if (existing.error || !existing.data) throw error;
      data = existing.data;
    }

    // swap the temporary bubble for the saved message, keeping its element
    const node = c.els.get(temp.id);
    removeLocal(c, temp.id);
    if (!c.byId.has(data.id)) {
      upsert(c, data);
      if (node) { c.els.set(data.id, node); paintState(node, data); }
    }
    setPreview(data.receiver_id, data);
    if (state.activeId === data.receiver_id) renderMessages();
    renderContacts();

    // This is intentionally best-effort: push failures must never undo a sent message.
    sb.functions.invoke('send-chat-push', { body: { message_id: data.id } })
      .then(({ error: pushError }) => {
        if (pushError) console.warn('Lovers push could not be delivered:', pushError.message);
      })
      .catch((pushError) => console.warn('Lovers push request failed:', pushError));
  } catch (err) {
    console.error(err);
    temp._pending = false;
    temp._failed = true;
    repaint(c, temp);
    toast(`Message not sent: ${err.message || 'check your connection'}`);
  } finally {
    temp._deliveryInFlight = false;
  }
}

/**
 * Purpose: Handles the retry operation. Read the steps in the function body to see how the operation is performed.
 * @param {*} id - Input used by this function.
 */
function retry(id) {
  const c = convo(state.activeId);
  const m = c.byId.get(id);
  if (m?._failed) deliver(c, m);
}

/**
 * Purpose: Marks incoming messages as read.
 * @param {*} id - Input used by this function.
 */
async function markRead(id, { deferUI = false } = {}) {
  if (!id || id !== state.activeId || document.visibilityState !== 'visible') return;
  const c = convo(id);
  const now = new Date().toISOString();
  let changed = (state.unread.get(id) || 0) > 0;
  for (const m of c.list) {
    if (m.sender_id === id && !m.read_at) { m.read_at = now; changed = true; }
  }
  if (!changed) return;
  state.unread.set(id, 0);
  if (!deferUI) {
    renderContacts();
    updateTitle();
  }
  const { error } = await sb.from('messages').update({ read_at: now })
    .eq('receiver_id', state.me.id).eq('sender_id', id).is('read_at', null);
  if (error) console.warn('markRead', error);
}

/**
 * Purpose: Handles the unsend operation. Read the steps in the function body to see how the operation is performed.
 * @param {*} m - Input used by this function.
 */
async function unsend(m) {
  closeMenu();
  if (m.image_path) await sb.storage.from(IMAGE_BUCKET).remove([m.image_path]).catch(() => {});
  const { error } = await sb.rpc('unsend_message', { msg_id: m.id });
  if (error) { toast(`Couldn't unsend: ${error.message}`); return; }
  applyUpdate({ ...m, body: null, image_path: null, deleted_at: new Date().toISOString(),
    _pending: undefined, _failed: undefined });
}

// ============================================================ REACTIONS
/**
 * Purpose: Sets or marks reaction in the application state or database.
 * @param {*} msgId - Input used by this function.
 * @param {*} userId - Input used by this function.
 * @param {*} emoji - Input used by this function.
 */
function setReaction(msgId, userId, emoji, pop = false) {
  if (!state.reactions.has(msgId)) state.reactions.set(msgId, new Map());
  const map = state.reactions.get(msgId);
  if ((map.get(userId) || null) === (emoji || null)) return;   // nothing changed (e.g. echo of my own)
  if (emoji) map.set(userId, emoji); else map.delete(userId);
  for (const c of state.convos.values()) {
    const node = c.els.get(msgId);
    if (node) paintReacts(node, c.byId.get(msgId), pop ? emoji : null);
  }
}

/**
 * Purpose: Changes the reaction between its available states.
 * @param {*} m - Input used by this function.
 * @param {*} emoji - Input used by this function.
 */
async function toggleReaction(m, emoji) {
  if (!m || typeof m.id !== 'number' || m.deleted_at) return;
  const mine = state.reactions.get(m.id)?.get(state.me.id) || null;
  const next = mine === emoji ? null : emoji;
  setReaction(m.id, state.me.id, next, true);       // show it right away
  const { error } = next
    ? await sb.from('reactions').upsert({ message_id: m.id, user_id: state.me.id, emoji: next })
    : await sb.from('reactions').delete().eq('message_id', m.id).eq('user_id', state.me.id);
  if (error) {
    setReaction(m.id, state.me.id, mine);
    toast(`Couldn't react: ${error.message}`);
  }
}

/**
 * Purpose: Builds or updates the reacts interface using the latest data.
 * @param {*} node - Input used by this function.
 * @param {*} m - Input used by this function.
 * @param {*} pop - Input used by this function.
 */
function getRecentReactionEmojis() {
  const fallback = ['❤️', '😂', '😮', '🔥', '👍'];
  if (!state.me?.id) return fallback;
  try {
    const saved = JSON.parse(store.get('lovers-recent-reactions-' + state.me.id) || '[]');
    const clean = Array.isArray(saved) ? saved.filter((e) => typeof e === 'string' && e) : [];
    return [...new Set([...clean, ...fallback])].slice(0, 5);
  } catch {
    return fallback;
  }
}

function rememberReactionEmoji(emoji) {
  if (!emoji || !state.me?.id) return;
  const current = getRecentReactionEmojis();
  const recent = [emoji, ...current.filter((e) => e !== emoji)].slice(0, 5);
  store.set('lovers-recent-reactions-' + state.me.id, JSON.stringify(recent));
}

function paintReacts(node, m, pop) {
  const box = node.querySelector('.reacts');
  if (!box || !m) return;
  const groups = new Map();
  state.reactions.get(m.id)?.forEach((emoji, uid) => {
    const group = groups.get(emoji) || { count: 0, mine: false };
    group.count += 1;
    if (uid === state.me.id) group.mine = true;
    groups.set(emoji, group);
  });

  // Only show reactions that someone has actually applied to this message.
  const ordered = [...groups].sort((a, b) => b[1].count - a[1].count);
  const expanded = node.dataset.reactionsExpanded === 'true';
  const visible = expanded ? ordered : ordered.slice(0, 3);
  const buttons = visible.map(([emoji, group]) => {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'react-pill';
    button.classList.toggle('mine-react', group.mine);
    if (pop === emoji) button.classList.add('react-pop');
    button.append(emoji);
    if (group.count > 1) {
      const count = document.createElement('b');
      count.textContent = group.count;
      button.append(count);
    }
    button.setAttribute('aria-label', group.mine
      ? emoji + ', you reacted. Remove'
      : emoji + ' reaction. React the same');
    button.addEventListener('click', () => toggleReaction(m, emoji));
    return button;
  });

  const hiddenCount = ordered.length - visible.length;
  if (hiddenCount > 0 || (expanded && ordered.length > 3)) {
    const more = document.createElement('button');
    more.type = 'button';
    more.className = 'react-pill reacts-more';
    more.textContent = expanded ? '−' : '+' + hiddenCount;
    more.setAttribute('aria-label', expanded
      ? 'Show fewer reactions'
      : 'Show ' + hiddenCount + ' more reaction types');
    more.addEventListener('click', () => {
      node.dataset.reactionsExpanded = expanded ? 'false' : 'true';
      paintReacts(node, m, null);
    });
    buttons.push(more);
  }

  // The reaction picker is accessed from the message context menu (hold/right-click).
  box.replaceChildren(...buttons);
}

// ============================================================ PHOTOS
const urlCache = new Map();   // "bucket:path" -> { url, expires }
// Avoid retrying missing sticker files on every chat repaint.
const missingStickerPaths = new Set();
const stickerUrlRequests = new Map();

// Files are private, so we ask Supabase for a temporary link to each one.
/**
 * Purpose: Handles the cached url operation. Read the steps in the function body to see how the operation is performed.
 * @param {*} bucket - Input used by this function.
 * @param {*} path - Input used by this function.
 */
function cachedUrl(bucket, path) {
  const hit = urlCache.get(`${bucket}:${path}`);
  return hit && hit.expires > Date.now() ? hit.url : null;
}

/**
 * Purpose: Handles the media url operation. Read the steps in the function body to see how the operation is performed.
 * @param {*} bucket - Input used by this function.
 * @param {*} path - Input used by this function.
 */
const mediaUrlRequests = new Map();

async function mediaUrl(bucket, path) {
  const hit = cachedUrl(bucket, path);
  if (hit) return hit;

  const key = `${bucket}:${path}`;
  const pending = mediaUrlRequests.get(key);
  if (pending) return pending;

  const request = (async () => {
    const { data, error } = await sb.storage.from(bucket).createSignedUrl(path, SIGNED_URL_SECONDS);
    if (error) throw error;
    urlCache.set(key, {
      url: data.signedUrl,
      expires: Date.now() + (SIGNED_URL_SECONDS - 300) * 1000,
    });
    return data.signedUrl;
  })();

  mediaUrlRequests.set(key, request);
  try {
    return await request;
  } finally {
    if (mediaUrlRequests.get(key) === request) mediaUrlRequests.delete(key);
  }
}
/**
 * Purpose: Handles the photo url operation. Read the steps in the function body to see how the operation is performed.
 * @param {*} path - Input used by this function.
 */
const photoUrl = (path) => mediaUrl(IMAGE_BUCKET, path);

/**
 * Purpose: Handles the base type operation. Read the steps in the function body to see how the operation is performed.
 * @param {*} type - Input used by this function.
 */
const baseType = (type) => (type || '').split(';')[0].trim().toLowerCase();
/**
 * Purpose: Handles the audio ext operation. Read the steps in the function body to see how the operation is performed.
 * @param {*} type - Input used by this function.
 */
function audioExt(type) {
  return { 'audio/webm': 'webm', 'audio/ogg': 'ogg', 'audio/mp4': 'm4a', 'audio/x-m4a': 'm4a', 'audio/aac': 'aac',
    'audio/mpeg': 'mp3', 'audio/wav': 'wav', 'audio/x-wav': 'wav', 'audio/flac': 'flac' }[baseType(type)] || 'webm';
}

// Shrinks big photos before upload (keeps GIFs animated).
/**
 * Purpose: Handles the prepare image operation. Read the steps in the function body to see how the operation is performed.
 * @param {*} file - Input used by this function.
 */
async function prepareImage(file) {
  const allowed = { 'image/png': 'png', 'image/jpeg': 'jpg', 'image/gif': 'gif', 'image/webp': 'webp' };
  if (!allowed[file.type]) throw new Error('only PNG, JPG, GIF and WEBP photos can be sent');
  if (file.type === 'image/gif' || file.size < 400_000) {
    return { blob: file, ext: allowed[file.type], type: file.type };
  }
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, 1600 / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  canvas.getContext('2d').drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.85));
  return { blob, ext: 'jpg', type: 'image/jpeg' };
}

/**
 * Purpose: Processes selected image or media files and sends them through the chat.
 * @param {*} files - Input used by this function.
 */
function sendFiles(files) {
  const images = [...files].filter((f) => f.type.startsWith('image/'));
  if (!images.length) return;
  if (!state.activeId) { toast('Open a conversation first.'); return; }
  for (const f of images) {
    if (f.size > 10 * 1024 * 1024 && f.type === 'image/gif') { toast('GIFs must be under 10 MB.'); continue; }
    send({ kind: 'image', file: f });
  }
}

/**
 * Purpose: Opens or displays the lightbox view and prepares the data it needs.
 * @param {*} src - Input used by this function.
 */
function openLightbox(src) {
  if (!src || state.suppressClick) return;
  el.lightboxImg.src = src;
  el.lightbox.showModal();
}

// ============================================================ RENDER: SIDEBAR
/**
 * Purpose: Builds or updates the me interface using the latest data.
 */
function renderMe() {
  el.meName.textContent = displayName(state.me);
  fillAvatar(el.meAvatar, state.me);
}

// Shows the profile picture if there is one, otherwise the first letter.
/**
 * Purpose: Handles the fill avatar operation. Read the steps in the function body to see how the operation is performed.
 * @param {*} span - Input used by this function.
 * @param {*} p - Input used by this function.
 */
function fillAvatar(span, p, { dot = false, localUrl = null } = {}) {
  span.replaceChildren(initial(p));
  const path = p?.avatar_path;
  if (localUrl || path) {
    const img = new Image();
    img.alt = '';
    img.decoding = 'async';
    img.addEventListener('error', () => img.remove());
    const known = localUrl || cachedUrl(PROFILE_BUCKET, path);
    if (known) img.src = known;
    else mediaUrl(PROFILE_BUCKET, path).then((url) => { img.src = url; }).catch(() => img.remove());
    span.append(img);
  }
  if (dot) {
    const d = document.createElement('span');
    d.className = 'dot';
    span.append(d);
  }
}

/**
 * Purpose: Handles the sorted contacts operation. Read the steps in the function body to see how the operation is performed.
 */
function sortedContacts() {
  /**
   * Purpose: Handles the time operation. Read the steps in the function body to see how the operation is performed.
   * @param {*} id - Input used by this function.
   */
  const time = (id) => state.previews.get(id)?.created_at || '';
  return [...state.contacts.values()].sort((a, b) =>
    time(b.id).localeCompare(time(a.id)) || a.username.localeCompare(b.username));
}

/**
 * Purpose: Builds the conversation list shown in the chat sidebar.
 */
function renderContacts() {
  if (!state.me) return;
  const items = sortedContacts().map((p) => {
    const li = document.createElement('li');
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'contact';
    btn.classList.toggle('active', p.id === state.activeId);
    btn.addEventListener('click', () => openConvo(p.id));

    const unread = state.unread.get(p.id) || 0;
    btn.classList.toggle('has-unread', unread > 0);

    const preview = document.createElement('span');
    preview.className = 'c-preview';
    if (state.typing.has(p.id)) {
      preview.textContent = 'typing…';
      preview.classList.add('typing');
    } else {
      const last = state.previews.get(p.id);
      preview.textContent = last ? (last.sender_id === state.me.id ? 'You: ' : '') + snippet(last) : 'Say hi';
    }

    const name = document.createElement('span');
    name.className = 'c-name';
    name.textContent = displayName(p);
    const main = document.createElement('span');
    main.className = 'c-main';
    main.append(name, preview);

    const side = document.createElement('span');
    side.className = 'c-side';
    const last = state.previews.get(p.id);
    if (last) {
      const t = document.createElement('time');
      t.textContent = shortWhen(last.created_at);
      side.append(t);
    }
    if (unread) {
      const badge = document.createElement('span');
      badge.className = 'badge';
      badge.textContent = unread > 99 ? '99+' : unread;
      badge.setAttribute('aria-label', `${unread} unread`);
      side.append(badge);
    }

    btn.append(avatarEl(p), main, side);
    li.append(btn);
    return li;
  });

  if (!items.length) {
    const li = document.createElement('li');
    li.className = 'contacts-empty';
    li.textContent = 'No one else has an account yet. Add a second user in Supabase.';
    items.push(li);
  }
  el.contacts.replaceChildren(...items);
}

/**
 * Purpose: Handles the snippet operation. Read the steps in the function body to see how the operation is performed.
 * @param {*} m - Input used by this function.
 */
function snippet(m) {
  if (!m) return '';
  if (m.deleted_at) return 'Message unsent';
  if (m.kind === 'image') return 'Photo';
  if (m.kind === 'sticker') return 'Sticker';
  if (m.kind === 'audio') return `Voice message (${fmtDuration(voiceInfo(m).d)})`;
  return (m.body || '').replace(/\s+/g, ' ');
}

/**
 * Purpose: Sets or marks preview in the application state or database.
 * @param {*} id - Input used by this function.
 * @param {*} m - Input used by this function.
 */
function setPreview(id, m) {
  const cur = state.previews.get(id);
  if (!cur || byOrder(cur, m) <= 0 || String(cur.id).startsWith('tmp-')) state.previews.set(id, m);
}

/**
 * Purpose: Handles the avatar el operation. Read the steps in the function body to see how the operation is performed.
 * @param {*} p - Input used by this function.
 */
function avatarEl(p) {
  const a = document.createElement('span');
  a.className = 'avatar';
  a.classList.toggle('online', state.online.has(p.id));
  fillAvatar(a, p, { dot: true });
  return a;
}

// ============================================================ RENDER: CHAT
/**
 * Purpose: Opens or displays the chat pane view and prepares the data it needs.
 * @param {*} open - Input used by this function.
 */
function showChatPane(open) {
  el.chatEmpty.hidden = open;
  el.chatHead.hidden = !open;
  el.stage.hidden = !open;
  el.composer.hidden = !open;
  if (el.pinnedBanner) el.pinnedBanner.hidden = !open;
  if (!open) { closeTrays(); cancelReply(); }
}

/**
 * Purpose: Opens a conversation and loads its messages.
 * @param {*} id - Input used by this function.
 */
async function openConvo(id) {
  if (!state.contacts.has(id)) return;
  if (state.activeId !== id) cancelReply();
  state.activeId = id;
  store.set('chat:last-chat', id);
  el.app.classList.add('chat-open');
  showChatPane(true);
  closeTrays();
  closeMenu();
  el.jump.hidden = true;
  renderHeader();
  renderContacts();

  const c = convo(id);
  if (!c.loaded) {
    el.messages.replaceChildren(note('Loading messages…'));
    try {
      const page = await fetchPage(id);
      c.done = page.length < PAGE_SIZE;
      page.forEach((m) => upsert(c, m));
      c.loaded = true;
    } catch (err) {
      el.messages.replaceChildren(note(`Can't load messages: ${err.message}`));
      return;
    }
    if (state.activeId !== id) return;
  }

  // "Unread messages" line above the first one you haven't seen
  const firstUnread = c.list.find((m) => m.sender_id === id && !m.read_at && !m.deleted_at);
  c.unreadMarkerId = firstUnread ? firstUnread.id : null;

  renderMessages();
  const marker = el.messages.querySelector('.unread-sep');
  if (marker) {
    marker.scrollIntoView({ block: 'start' });
    state.stickToBottom = nearBottom();
  } else {
    scrollToBottom();
  }
  markRead(id);
  refreshPinnedBanner(id);
  if (!isTouch) el.text.focus();
}

/**
 * Purpose: Builds or updates the header interface using the latest data.
 */
function renderHeader() {
  const p = state.contacts.get(state.activeId);
  if (!p) return;
  el.peerName.textContent = 'My Partner';
  const key = `${p.id}|${p.avatar_path}|${displayName(p)}`;
  if (el.peerAvatar.dataset.key !== key) {      // only rebuild when the picture changes
    el.peerAvatar.dataset.key = key;
    fillAvatar(el.peerAvatar, p, { dot: true });
  }
  el.peerAvatar.classList.toggle('online', state.online.has(p.id));
  el.peerSong.hidden = !p.song_path;
  el.peerBtn.setAttribute('aria-label', `View ${displayName(p)}'s profile`);
  paintStatus(el.peerStatus, p);
  if (state.profileViewId === p.id && el.profileView.open) paintStatus(el.pvStatus, p);
}

/**
 * Purpose: Builds or updates the status interface using the latest data.
 * @param {*} node - Input used by this function.
 * @param {*} p - Input used by this function.
 */
function paintStatus(node, p) {
  node.className = 'peer-status';
  if (state.typing.has(p.id)) {
    node.textContent = 'typing…';
    node.classList.add('typing');
  } else if (state.online.has(p.id)) {
    node.textContent = 'Online';
    node.classList.add('online');
  } else {
    node.textContent = p.last_seen ? `Last seen ${lastSeenText(p.last_seen)}` : 'Offline';
  }
}

/**
 * Purpose: Draws the current conversation messages in the message area.
 */
function renderMessages() {
  if (!state.activeId) return;

  const box = el.messages;
  const oldScrollTop = box.scrollTop;
  const boxRect = box.getBoundingClientRect();
  const wasAtBottom = nearBottom();
  const visibleAnchor = [...box.querySelectorAll('.msg[data-id]')].find((node) => {
    const rect = node.getBoundingClientRect();
    return rect.bottom > boxRect.top + 1 && rect.top < boxRect.bottom - 1;
  });
  const anchorId = visibleAnchor?.dataset.id || null;
  const anchorOffset = visibleAnchor
    ? visibleAnchor.getBoundingClientRect().top - boxRect.top
    : 0;

  const c = convo(state.activeId);
  const nodes = [];

  if (c.loading) nodes.push(note('Loading earlier messages…'));
  else if (c.done && c.list.length) nodes.push(note('This is the start of your conversation.'));
  else if (!c.list.length) nodes.push(note('No messages yet. Say hi.'));

  let prev = null;
  const msgNodes = [];
  for (const m of c.list) {
    const newDay = !prev || dayKey(prev.created_at) !== dayKey(m.created_at);
    if (newDay) {
      const sep = document.createElement('div');
      sep.className = 'day-sep';
      sep.textContent = dayLabel(m.created_at);
      nodes.push(sep);
    }
    const marker = c.unreadMarkerId === m.id;
    if (marker) {
      const sep = document.createElement('div');
      sep.className = 'unread-sep';
      sep.textContent = 'Unread messages';
      nodes.push(sep);
    }
    const node = messageEl(c, m);
    const grouped = prev && !newDay && !marker && prev.sender_id === m.sender_id && !m.reply_to &&
      new Date(m.created_at) - new Date(prev.created_at) < GROUP_GAP_MS;
    node.classList.toggle('cont', Boolean(grouped));
    nodes.push(node);
    msgNodes.push(node);
    prev = m;
  }
  msgNodes.forEach((node, i) => {
    const next = msgNodes[i + 1];
    node.classList.toggle('tail', !(next && next.classList.contains('cont')));
  });

  box.replaceChildren(...nodes);

  if (wasAtBottom) {
    box.scrollTop = box.scrollHeight;
    state.stickToBottom = true;
    el.jump.hidden = true;
  } else {
    const retainedAnchor = anchorId
      ? msgNodes.find((node) => node.dataset.id === anchorId)
      : null;
    if (retainedAnchor) {
      const newOffset = retainedAnchor.getBoundingClientRect().top - box.getBoundingClientRect().top;
      box.scrollTop = Math.max(0, oldScrollTop + newOffset - anchorOffset);
    } else {
      box.scrollTop = oldScrollTop;
    }
    state.stickToBottom = false;
  }

  updateTypingRow(false);
}

/**
 * Purpose: Handles the note operation. Read the steps in the function body to see how the operation is performed.
 * @param {*} text - Input used by this function.
 */
function note(text) {
  const p = document.createElement('p');
  p.className = 'older-note';
  p.textContent = text;
  return p;
}

let typingNode = null;
/**
 * Purpose: Updates or synchronizes typing row with the latest state.
 */
function updateTypingRow(scroll = true) {
  const id = state.activeId;
  const show = Boolean(id && state.typing.has(id) && convo(id).loaded);
  if (!typingNode) {
    typingNode = document.createElement('div');
    typingNode.className = 'msg theirs tail typing-row';
    typingNode.setAttribute('aria-label', 'typing');
    typingNode.innerHTML = '<div class="bubble"><span class="dots"><i></i><i></i><i></i></span></div>';
  }
  if (show && !typingNode.isConnected) {
    const wasBottom = nearBottom();
    el.messages.append(typingNode);
    if (scroll && wasBottom) scrollToBottom(true);
  } else if (!show && typingNode.isConnected) {
    typingNode.remove();
  }
}

/**
 * Purpose: Handles the message el operation. Read the steps in the function body to see how the operation is performed.
 * @param {*} c - Input used by this function.
 * @param {*} m - Input used by this function.
 */
function messageEl(c, m) {
  let node = c.els.get(m.id);
  if (!node) {
    node = buildMessage(m);
    c.els.set(m.id, node);
  }
  paintState(node, m);
  return node;
}

/**
 * Purpose: Builds the visible message bubble and its controls.
 * @param {*} m - Input used by this function.
 */
function buildMessage(m) {
  const mine = m.sender_id === state.me.id;
  const root = document.createElement('div');
  root.className = `msg ${mine ? 'mine' : 'theirs'} kind-${m.kind}`;
  const row = document.createElement('div');
  row.className = 'row';
  const bubble = document.createElement('div');
  bubble.className = 'bubble';

  if (m.reply_to && !m.deleted_at) bubble.append(buildQuote(m.reply_to));

  if (m.deleted_at) {
    root.classList.add('deleted');
    const p = document.createElement('p');
    p.className = 'text';
    p.textContent = mine ? 'You unsent a message' : 'This message was unsent';
    bubble.append(p);
  } else if (m.kind === 'sticker') {
    const img = new Image();
    img.className = 'sticker';
    img.alt = 'Sticker';
    setStickerImg(img, m.body);
    img.draggable = false;
    img.addEventListener('load', onMediaLoad);
    bubble.append(img);
  } else if (m.kind === 'audio') {
    bubble.append(buildVoice(m));
  } else if (m.kind === 'image') {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'photo-btn';
    btn.setAttribute('aria-label', 'Open photo');
    const img = new Image();
    img.className = 'photo';
    img.alt = 'Photo';
    img.draggable = false;
    img.addEventListener('load', onMediaLoad);
    img.addEventListener('error', () => img.classList.add('broken'));
    btn.addEventListener('click', () => openLightbox(img.src));
    btn.append(img);
    bubble.append(btn);
    if (m._localUrl) img.src = m._localUrl;
    else if (m.image_path) photoUrl(m.image_path).then((url) => { img.src = url; }).catch(() => img.classList.add('broken'));
  } else {
    if (isEmojiOnly(m.body) && !m.reply_to) root.classList.add('big-emoji');
    const p = document.createElement('p');
    p.className = 'text';
    appendLinkified(p, m.body);
    bubble.append(p);
  }

  const meta = document.createElement('span');
  meta.className = 'meta';
  const time = document.createElement('time');
  time.dateTime = m.created_at;
  time.textContent = clock(m.created_at);
  meta.append(time);
  if (mine && !m.deleted_at) {
    const ticks = document.createElement('span');
    ticks.className = 'ticks';
    meta.append(ticks);
  }
  bubble.append(meta);
  row.append(bubble);

  if (!m.deleted_at) {
    const more = document.createElement('button');
    more.type = 'button';
    more.className = 'more';
    more.setAttribute('aria-label', 'Message options');
    more.setAttribute('aria-haspopup', 'menu');
    more.innerHTML = ICON.more;
    more.addEventListener('click', (e) => { e.stopPropagation(); openMenu(msgOf(root), bubble, more); });
    row.append(more);
    addGestures(root, bubble);
  }
  root.append(row);

  const reacts = document.createElement('div');
  reacts.className = 'reacts';
  root.append(reacts);

  if (mine) {
    const retryBtn = document.createElement('button');
    retryBtn.type = 'button';
    retryBtn.className = 'retry';
    retryBtn.textContent = 'Not sent. Tap to try again.';
    retryBtn.addEventListener('click', () => retry(root.dataset.id));
    root.append(retryBtn);
  }
  return root;
}

/**
 * Purpose: Handles the msg of operation. Read the steps in the function body to see how the operation is performed.
 * @param {*} node - Input used by this function.
 */
function msgOf(node) {
  const raw = node.dataset.id;
  const id = /^\d+$/.test(raw) ? Number(raw) : raw;
  return convo(state.activeId).byId.get(id);
}

// right-click / long-press opens the menu, double-click/tap sends ❤️
/**
 * Purpose: Handles the add gestures operation. Read the steps in the function body to see how the operation is performed.
 * @param {*} root - Input used by this function.
 * @param {*} bubble - Input used by this function.
 */
function addGestures(root, bubble) {
  bubble.addEventListener('contextmenu', (e) => {
    e.preventDefault();
    openMenu(msgOf(root), bubble);
  });
  bubble.addEventListener('dblclick', (e) => {
    if (e.target.closest('.voice, .quote')) return;   // fast taps on play shouldn't send a heart
    e.preventDefault();
    window.getSelection()?.removeAllRanges();
    toggleReaction(msgOf(root), '❤️');
  });
  let timer = null;
  let start = null;
  bubble.addEventListener('pointerdown', (e) => {
    if (e.pointerType === 'mouse') return;
    start = [e.clientX, e.clientY];
    timer = setTimeout(() => {
      timer = null;
      state.suppressClick = true;
      setTimeout(() => { state.suppressClick = false; }, 500);
      navigator.vibrate?.(12);
      openMenu(msgOf(root), bubble);
    }, 450);
  });
  /**
   * Purpose: Handles the cancel operation. Read the steps in the function body to see how the operation is performed.
   */
  const cancel = () => { clearTimeout(timer); timer = null; };
  bubble.addEventListener('pointermove', (e) => {
    if (timer && start && Math.hypot(e.clientX - start[0], e.clientY - start[1]) > 10) cancel();
  });
  bubble.addEventListener('pointerup', cancel);
  bubble.addEventListener('pointercancel', cancel);
}

/**
 * Purpose: Creates the quote structure or resource used by the interface.
 * @param {*} id - Input used by this function.
 */
function buildQuote(id) {
  const q = document.createElement('button');
  q.type = 'button';
  q.className = 'quote';
  const who = document.createElement('span');
  who.className = 'q-who';
  const text = document.createElement('span');
  text.className = 'q-text';
  q.append(who, text);
  q.addEventListener('click', (e) => { e.stopPropagation(); jumpTo(id); });

  /**
   * Purpose: Handles the fill operation. Read the steps in the function body to see how the operation is performed.
   * @param {*} src - Input used by this function.
   */
  const fill = (src) => {
    if (!src) { who.textContent = ''; text.textContent = 'Original message not available'; return; }
    who.textContent = src.sender_id === state.me.id ? 'You' : displayName(state.contacts.get(src.sender_id) || { username: 'Them' });
    text.textContent = snippet(src);
  };
  const known = findMsg(id);
  if (known) fill(known);
  else {
    text.textContent = 'Loading…';
    sb.from('messages').select('*').eq('id', id).maybeSingle().then(({ data }) => {
      if (data) state.quoteCache.set(id, data);
      fill(data);
    });
  }
  return q;
}

/**
 * Purpose: Moves the interface to to.
 * @param {*} id - Input used by this function.
 */
async function jumpTo(id) {
  const c = convo(state.activeId);
  let tries = 0;
  while (!c.byId.has(id) && !c.done && tries++ < 25) await loadOlder();
  const node = c.els.get(id);
  if (!node || !node.isConnected) { toast('That message is no longer here.'); return; }
  node.scrollIntoView({ block: 'center', behavior: 'smooth' });
  node.classList.remove('flash');
  void node.offsetWidth;   // restart the animation
  node.classList.add('flash');
}

// Updates the bits of a bubble that change: sending / failed / read ticks / reactions.
/**
 * Purpose: Builds or updates the state interface using the latest data.
 * @param {*} node - Input used by this function.
 * @param {*} m - Input used by this function.
 */
function paintState(node, m) {
  node.dataset.id = m.id;
  node.classList.toggle('pending', Boolean(m._pending));
  node.classList.toggle('failed', Boolean(m._failed));
  paintReacts(node, m, null);
  const ticks = node.querySelector('.ticks');
  if (!ticks) return;
  const kind = m._pending || m._failed ? 'clock' : m.read_at ? 'double' : 'single';
  if (ticks.dataset.kind !== kind) {
    ticks.dataset.kind = kind;
    ticks.innerHTML = ICON[kind];
  }
  ticks.classList.toggle('read', Boolean(m.read_at));
  ticks.title = m._failed ? 'Not sent' : m._pending ? 'Sending' : m.read_at ? `Seen ${clock(m.read_at)}` : 'Delivered';
}

/**
 * Purpose: Handles the repaint operation. Read the steps in the function body to see how the operation is performed.
 * @param {*} c - Input used by this function.
 * @param {*} m - Input used by this function.
 */
function repaint(c, m) {
  const node = c.els.get(m.id);
  if (node) paintState(node, m);
}

/**
 * Purpose: Handles the media load event or user action.
 */
let mediaLoadScrollFrame = 0;
function onMediaLoad() {
  if (!state.stickToBottom || mediaLoadScrollFrame) return;

  // Coalesce several image/sticker load events into one scroll/layout pass.
  mediaLoadScrollFrame = requestAnimationFrame(() => {
    mediaLoadScrollFrame = 0;
    if (state.stickToBottom && state.activeId) scrollToBottom();
  });
}

// ============================================================ MESSAGE MENU
/**
 * Purpose: Opens or displays the menu view and prepares the data it needs.
 * @param {*} m - Input used by this function.
 * @param {*} bubble - Input used by this function.
 */
function openMenu(m, bubble, trigger = null) {
  if (!m || typeof m.id !== 'number' || m.deleted_at) return;
  closeTrays();
  state.menuMsg = m;
  state.menuTrigger = trigger;
  trigger?.setAttribute('aria-expanded', 'true');
  const mine = m.sender_id === state.me.id;
  el.menu.querySelector('[data-act="copy"]').hidden = m.kind !== 'text';
  el.menu.querySelector('[data-act="sticker"]').hidden = m.kind !== 'image';
  el.menu.querySelector('[data-act="save-gallery"]').hidden = m.kind !== 'image';
  el.menu.querySelector('[data-act="save-voice"]').hidden = m.kind !== 'audio';
  const unsendBtn = el.menu.querySelector('[data-act="unsend"]');
  unsendBtn.hidden = !mine;
  unsendBtn.dataset.armed = '';
  unsendBtn.querySelector('span').textContent = 'Unsend';

  const saveMessageBtn = el.menu.querySelector('[data-act="save-message"]');
  const pinMessageBtn = el.menu.querySelector('[data-act="pin-message"]');
  saveMessageBtn.querySelector('span').textContent = 'Save message';
  pinMessageBtn.querySelector('span').textContent = 'Pin message';
  sb.from('relationship_saved_messages').select('id,pinned')
    .eq('user_id', state.me.id).eq('message_id', m.id).maybeSingle()
    .then(({ data, error }) => {
      if (error || state.menuMsg?.id !== m.id || el.menu.hidden) return;
      saveMessageBtn.querySelector('span').textContent = data ? 'Remove from saved' : 'Save message';
      pinMessageBtn.querySelector('span').textContent = data?.pinned ? 'Unpin message' : 'Pin message';
    });

  let strip = el.menu.querySelector('.msg-quick-reactions');
  if (!strip) {
    strip = document.createElement('div');
    strip.className = 'msg-quick-reactions';
    el.menu.prepend(strip);
  }
  strip.replaceChildren();
  getRecentReactionEmojis().slice(0, 5).forEach((emoji) => {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'msg-quick-emoji';
    button.textContent = emoji;
    button.setAttribute('aria-label', 'React with ' + emoji);
    button.addEventListener('click', (event) => {
      event.stopPropagation();
      const target = state.menuMsg;
      if (!target) return;
      closeMenu();
      rememberReactionEmoji(emoji);
      toggleReaction(target, emoji);
    });
    strip.append(button);
  });
  const add = document.createElement('button');
  add.type = 'button';
  add.className = 'msg-quick-emoji msg-quick-add';
  add.textContent = '+';
  add.setAttribute('aria-label', 'Choose another emoji');
  add.addEventListener('click', (event) => {
    event.stopPropagation();
    const target = state.menuMsg;
    if (!target) return;
    closeMenu();
    openReactionPicker(target);
  });
  strip.append(add);

  el.menu.hidden = false;
  const r = bubble.getBoundingClientRect();
  const mw = el.menu.offsetWidth;
  const mh = el.menu.offsetHeight;
  let top = r.bottom + 8;
  if (top + mh > innerHeight - 8) top = r.top - mh - 8;
  top = Math.min(Math.max(8, top), innerHeight - mh - 8);
  let left = mine ? r.right - mw : r.left;
  left = Math.min(Math.max(8, left), innerWidth - mw - 8);
  el.menu.style.top = `${top}px`;
  el.menu.style.left = `${left}px`;
}

/**
 * Purpose: Handles the close menu operation. Read the steps in the function body to see how the operation is performed.
 */
function closeMenu() {
  if (el.menu.hidden) return;
  el.menu.hidden = true;
  state.menuTrigger?.setAttribute('aria-expanded', 'false');
  state.menuTrigger = null;
  state.menuMsg = null;
}

/**
 * Open the full emoji picker for a message. The selected emoji is saved as
 * that user's reaction; no per-profile emoji shortcut list is required.
 */
async function openReactionPicker(message) {
  if (!message || message.deleted_at) return;
  state.reactionPickerMessage = message;
  el.reactionPickerHost.replaceChildren();

  const recent = document.createElement('div');
  recent.className = 'reaction-recent';
  const recentTitle = document.createElement('div');
  recentTitle.className = 'reaction-recent-title';
  recentTitle.textContent = 'Recently used';
  recent.append(recentTitle);
  getRecentReactionEmojis().forEach((emoji) => {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'reaction-recent-button';
    button.textContent = emoji;
    button.setAttribute('aria-label', 'React with ' + emoji);
    button.addEventListener('click', () => {
      const target = state.reactionPickerMessage;
      if (!target) return;
      closeReactionPicker();
      rememberReactionEmoji(emoji);
      toggleReaction(target, emoji);
    });
    recent.append(button);
  });
  el.reactionPickerHost.append(recent);
  const fullPickerHost = document.createElement('div');
  fullPickerHost.className = 'reaction-full-picker';
  el.reactionPickerHost.append(fullPickerHost);
  el.reactionPickerDialog.showModal();

  try {
    await import(EMOJI_PICKER_URL);
    if (!el.reactionPickerDialog.open || state.reactionPickerMessage?.id !== message.id) return;
    const picker = document.createElement('emoji-picker');
    picker.classList.add('dark');
    picker.addEventListener('emoji-click', (event) => {
      const emoji = event.detail?.unicode;
      const target = state.reactionPickerMessage;
      if (!target || !emoji) return;
      closeReactionPicker();
      rememberReactionEmoji(emoji);
      toggleReaction(target, emoji);
    });
    fullPickerHost.replaceChildren(picker);
  } catch {
    // Keep the picker usable if the emoji-picker CDN is unavailable.
    const grid = document.createElement('div');
    grid.className = 'emoji-grid';
    grid.append(...FALLBACK_EMOJI.map((emoji) => {
      const button = document.createElement('button');
      button.type = 'button';
      button.textContent = emoji;
      button.setAttribute('aria-label', 'React with ' + emoji);
      button.addEventListener('click', () => {
        const target = state.reactionPickerMessage;
        if (!target) return;
        closeReactionPicker();
        rememberReactionEmoji(emoji);
        toggleReaction(target, emoji);
      });
      return button;
    }));
    fullPickerHost.replaceChildren(grid);
  }
}

function closeReactionPicker() {
  state.reactionPickerMessage = null;
  if (el.reactionPickerDialog.open) el.reactionPickerDialog.close();
  el.reactionPickerHost.replaceChildren();
}

/**
 * Opens the album picker used when saving a chat photo to the gallery.
 * Returns the chosen album id, or null when the user cancels.
 */
function chooseGalleryAlbumForMessage(albums) {
  const dialog = document.getElementById('chat-photo-album-dialog');
  const form = document.getElementById('chat-photo-album-form');
  const select = document.getElementById('chat-photo-album-select');
  const cancel = document.getElementById('chat-photo-album-cancel');
  if (!dialog || !form || !select || !cancel || dialog.open) {
    toast('The album chooser is unavailable. Close other dialogs and try again.');
    return Promise.resolve(null);
  }

  select.replaceChildren(new Option('Choose an album', ''));
  for (const album of albums) select.add(new Option(album.name, album.id));
  select.value = '';

  return new Promise((resolve) => {
    let chosenAlbumId = null;
    let settled = false;

    const cleanup = () => {
      form.removeEventListener('submit', onSubmit);
      cancel.removeEventListener('click', onCancel);
      dialog.removeEventListener('close', onClose);
      select.value = '';
    };
    const finish = (value) => {
      if (settled) return;
      settled = true;
      cleanup();
      resolve(value);
    };
    const onSubmit = (event) => {
      event.preventDefault();
      if (!select.value) {
        select.reportValidity();
        return;
      }
      chosenAlbumId = select.value;
      dialog.close('save');
    };
    const onCancel = () => dialog.close('cancel');
    const onClose = () => finish(chosenAlbumId);

    form.addEventListener('submit', onSubmit);
    cancel.addEventListener('click', onCancel);
    dialog.addEventListener('close', onClose);
    try {
      dialog.showModal();
      select.focus();
    } catch (error) {
      finish(null);
      toast("Couldn't open the album chooser. Please try again.");
    }
  });
}

/**
 * Creates a small WebP preview for chat photos so album browsing stays lightweight.
 * Animated GIFs are left untouched; the original is always kept.
 */
async function createChatGalleryThumbnail(blob, contentType) {
  if (contentType === 'image/gif' || typeof createImageBitmap !== 'function') return null;
  let bitmap = null;
  try {
    bitmap = await createImageBitmap(blob);
    const longestSide = Math.max(bitmap.width, bitmap.height);
    if (!longestSide) return null;
    const scale = Math.min(1, 520 / longestSide);
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(bitmap.width * scale));
    canvas.height = Math.max(1, Math.round(bitmap.height * scale));
    const context = canvas.getContext('2d', { alpha: true });
    if (!context) return null;
    context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    return await new Promise((resolve) => canvas.toBlob(resolve, 'image/webp', 0.68));
  } catch {
    return null;
  } finally {
    bitmap?.close?.();
  }
}

/**
 * Saves a chat photo to an album selected by the user.
 * If it is already in the gallery, the selected album is updated instead of making a duplicate.
 * @param {*} m - The chat image message being saved.
 */
async function saveMessagePhotoToGallery(m) {
  if (!m?.image_path || !state.me || !m.id) return;

  let uploadedPath = null;
  let photoRowCreated = false;
  let previewPath = null;

  try {
    // Load albums before changing anything, so the user always chooses the destination first.
    const { data: albums, error: albumsError } = await sb.from('relationship_photo_albums')
      .select('id, name').order('name', { ascending: true });
    if (albumsError) throw albumsError;
    if (!albums?.length) {
      toast('Create an album in Gallery first, then save this photo.');
      return;
    }

    const albumId = await chooseGalleryAlbumForMessage(albums);
    if (!albumId) return;

    const { data: existingRows, error: checkError } = await sb.from('relationship_photos')
      .select('id, album_id, uploaded_by')
      .eq('source_message_id', m.id)
      .limit(1);
    if (checkError) throw checkError;

    const existing = existingRows?.[0];
    if (existing) {
      const selectedAlbum = albums.find((album) => album.id === albumId);
      if (existing.uploaded_by !== state.me.id) {
        const currentAlbum = albums.find((album) => album.id === existing.album_id);
        toast(existing.album_id === albumId
          ? 'This photo is already saved in ' + (selectedAlbum?.name || 'that album') + '.'
          : 'This photo is already in ' + (currentAlbum?.name || 'the shared gallery') +
            '. Only the person who saved it can move it to another album.');
        return;
      }

      const { error: moveError } = await sb.from('relationship_photos')
        .update({ album_id: albumId })
        .eq('id', existing.id);
      if (moveError) throw moveError;
      toast(existing.album_id === albumId
        ? 'This photo is already saved in ' + (selectedAlbum?.name || 'that album') + '.'
        : 'Photo moved to ' + (selectedAlbum?.name || 'the selected album') + '.');
      return;
    }

    const { data: blob, error: downloadError } = await sb.storage.from(IMAGE_BUCKET).download(m.image_path);
    if (downloadError) throw downloadError;
    if (!blob || !blob.size) throw new Error('The original chat photo is empty or unavailable.');

    const extensionFromPath = (m.image_path.split('.').pop() || '').toLowerCase().replace(/[^a-z0-9]/g, '');
    const types = {
      jpg: 'image/jpeg',
      jpeg: 'image/jpeg',
      png: 'image/png',
      gif: 'image/gif',
      webp: 'image/webp',
    };
    const contentType = blob.type?.startsWith('image/')
      ? blob.type
      : (types[extensionFromPath] || 'image/jpeg');
    const extension = ({ 'image/jpeg': 'jpg', 'image/png': 'png', 'image/gif': 'gif', 'image/webp': 'webp' })[contentType]
      || (['jpg', 'jpeg', 'png', 'gif', 'webp'].includes(extensionFromPath) ? extensionFromPath : 'jpg');
    const uniqueId = globalThis.crypto?.randomUUID?.()
      || (Date.now() + '-' + Math.random().toString(16).slice(2));
    const path = state.me.id + '/chat-' + m.id + '-' + uniqueId + '.' + extension;

    const { error: uploadError } = await sb.storage.from('relationship-gallery').upload(path, blob, {
      contentType,
      cacheControl: '31536000',
      upsert: false,
    });
    if (uploadError) throw uploadError;
    uploadedPath = path;

    const createdAt = m.created_at ? new Date(m.created_at) : new Date();
    const date = Number.isNaN(createdAt.getTime()) ? new Date() : createdAt;
    const photoDate = date.getFullYear() + '-' +
      String(date.getMonth() + 1).padStart(2, '0') + '-' +
      String(date.getDate()).padStart(2, '0');

    const { data: photo, error: rowError } = await sb.from('relationship_photos').insert({
      storage_path: path,
      caption: 'Saved from chat',
      photo_date: photoDate,
      uploaded_by: state.me.id,
      source_message_id: m.id,
      album_id: albumId,
      media_type: 'image',
    }).select('id').single();
    if (rowError) throw rowError;
    photoRowCreated = true;

    const previewBlob = await createChatGalleryThumbnail(blob, contentType);
    if (previewBlob?.size) {
      previewPath = state.me.id + '/_thumbnails/' + photo.id + '-' + uniqueId + '.webp';
      const { error: previewUploadError } = await sb.storage.from('relationship-gallery').upload(previewPath, previewBlob, {
        cacheControl: '31536000',
        contentType: 'image/webp',
        upsert: false,
      });
      if (!previewUploadError) {
        const { error: previewRowError } = await sb.from('relationship_photo_thumbnails').insert({
          photo_id: photo.id,
          thumbnail_path: previewPath,
          created_by: state.me.id,
        });
        if (previewRowError) {
          await sb.storage.from('relationship-gallery').remove([previewPath]);
          previewPath = null;
          toast('Photo saved, but its small preview could not be registered: ' + previewRowError.message);
        }
      } else {
        previewPath = null;
        toast('Photo saved, but its small preview could not be uploaded: ' + previewUploadError.message);
      }
    }

    const selectedAlbum = albums.find((album) => album.id === albumId);
    toast('Photo saved to ' + (selectedAlbum?.name || 'the selected album') + '.');
  } catch (error) {
    // Never leave an orphaned file behind if the gallery row could not be created.
    if (uploadedPath && !photoRowCreated) {
      await sb.storage.from('relationship-gallery').remove([uploadedPath]).catch(() => {});
    }
    toast("Couldn't save photo: " + (error?.message || 'Unknown error'));
  }
}

/**
 * Purpose: Validates and saves the message voice to library data.
 * @param {*} m - Input used by this function.
 */
function chooseVoiceOwnerForMessage() {
  const dialog = document.getElementById('voice-owner-dialog');
  const form = document.getElementById('voice-owner-dialog-form');
  const select = document.getElementById('voice-owner-dialog-select');
  const cancel = document.getElementById('voice-owner-dialog-cancel');
  if (!dialog || !form || !select || !cancel || dialog.open) {
    toast('The voice collection chooser is unavailable. Open the library and try again.');
    return Promise.resolve(null);
  }

  select.value = '';
  return new Promise((resolve) => {
    let chosenOwner = null;

    const onSubmit = (event) => {
      event.preventDefault();
      if (!['husband', 'princess'].includes(select.value)) {
        select.reportValidity();
        return;
      }
      chosenOwner = select.value;
      dialog.close('save');
    };

    const onCancel = () => dialog.close('cancel');
    const onClose = () => {
      form.removeEventListener('submit', onSubmit);
      cancel.removeEventListener('click', onCancel);
      dialog.removeEventListener('close', onClose);
      select.value = '';
      resolve(chosenOwner);
    };

    form.addEventListener('submit', onSubmit);
    cancel.addEventListener('click', onCancel);
    dialog.addEventListener('close', onClose);
    dialog.showModal();
  });
}

/**
 * Saves a chat voice message into the selected shared voice collection.
 * @param {*} m - The chat voice message being saved.
 */
async function saveMessageVoiceToLibrary(m) {
  if (!m?.image_path || !state.me) return;
  try {
    const { data: existing, error: checkError } = await sb.from('relationship_voice_records')
      .select('id').eq('source_message_id', m.id).maybeSingle();
    if (checkError) throw checkError;
    if (existing) return toast('This voice message is already in your library.');

    const voiceOwner = await chooseVoiceOwnerForMessage();
    if (!voiceOwner) return;

    const { data: blob, error: downloadError } = await sb.storage.from(IMAGE_BUCKET).download(m.image_path);
    if (downloadError) throw downloadError;

    const extension = (m.image_path.split('.').pop() || 'webm').toLowerCase().replace(/[^a-z0-9]/g, '');
    const types = {
      webm:'audio/webm', ogg:'audio/ogg', m4a:'audio/mp4', mp4:'audio/mp4',
      mp3:'audio/mpeg', aac:'audio/aac', wav:'audio/wav', flac:'audio/flac',
    };
    const contentType = blob.type?.startsWith('audio/') ? blob.type : (types[extension] || 'audio/webm');
    const path = state.me.id + '/chat-' + m.id + '-' + crypto.randomUUID() + '.' + (extension || 'webm');
    const { error: uploadError } = await sb.storage.from('relationship-voice').upload(path, blob, {
      contentType,
      cacheControl: '3600',
      upsert: false,
    });
    if (uploadError) throw uploadError;

    const date = new Date(m.created_at);
    const voiceDate = date.getFullYear() + '-' +
      String(date.getMonth() + 1).padStart(2, '0') + '-' +
      String(date.getDate()).padStart(2, '0');
    const info = voiceInfo(m);
    const { error: rowError } = await sb.from('relationship_voice_records').insert({
      storage_path: path,
      title: 'Voice message · ' + fmtDuration(info.d),
      voice_date: voiceDate,
      voice_owner: voiceOwner,
      duration_seconds: Math.round(info.d),
      uploaded_by: state.me.id,
      source_message_id: m.id,
    });
    if (rowError) {
      await sb.storage.from('relationship-voice').remove([path]);
      if (/duplicate key/i.test(rowError.message)) return toast('This voice message is already in your library.');
      throw rowError;
    }
    const collectionName = voiceOwner === 'husband' ? 'Voices by husband' : 'Voices by princess';
    toast('Voice message saved to ' + collectionName + '.');
  } catch (error) {
    toast("Couldn't save voice message: " + (error.message || 'Unknown error'));
  }
}

/**
 * Purpose: Updates or synchronizes pinned banner with the latest state.
 */
async function refreshPinnedBanner(peerId = state.activeId) {
  if (!state.me || !peerId || !el.pinnedBanner) {
    if (el.pinnedBanner) el.pinnedBanner.hidden = true;
    return;
  }
  const { data: savedRows, error: savedError } = await sb.from('relationship_saved_messages')
    .select('message_id').eq('user_id', state.me.id).eq('pinned', true);
  if (savedError) {
    el.pinnedBanner.hidden = true;
    return;
  }
  const ids = (savedRows || []).map((row) => row.message_id);
  if (!ids.length) {
    el.pinnedBanner.hidden = true;
    return;
  }
  const me = state.me.id;
  const { data: messages, error } = await sb.from('messages')
    .select('id,sender_id,receiver_id,kind,body,created_at,deleted_at')
    .in('id', ids)
    .or(`and(sender_id.eq.${me},receiver_id.eq.${peerId}),and(sender_id.eq.${peerId},receiver_id.eq.${me})`)
    .is('deleted_at', null)
    .order('created_at', { ascending: false });
  if (error || state.activeId !== peerId) {
    el.pinnedBanner.hidden = true;
    return;
  }
  const pinned = messages || [];
  if (!pinned.length) {
    el.pinnedBanner.hidden = true;
    return;
  }
  const first = pinned[0];
  el.pinnedOpen.dataset.messageId = String(first.id);
  el.pinnedLabel.textContent = pinned.length > 1 ? `PINNED · ${pinned.length} MESSAGES` : 'PINNED MESSAGE';
  el.pinnedText.textContent = snippet(first);
  el.pinnedBanner.hidden = false;
}

/**
 * Purpose: Handles the change message bookmark operation. Read the steps in the function body to see how the operation is performed.
 * @param {*} m - Input used by this function.
 * @param {*} action - Input used by this function.
 */
async function changeMessageBookmark(m, action) {
  if (!state.me || !m || typeof m.id !== 'number') return;
  const { data: saved, error: lookupError } = await sb.from('relationship_saved_messages')
    .select('id,pinned').eq('user_id', state.me.id).eq('message_id', m.id).maybeSingle();
  if (lookupError) return toast(`Couldn't check saved message: ${lookupError.message}`);

  if (action === 'save') {
    if (saved) {
      const { error } = await sb.from('relationship_saved_messages').delete().eq('id', saved.id);
      if (error) return toast(`Couldn't remove saved message: ${error.message}`);
      toast('Removed from your saved messages.');
    } else {
      const { error } = await sb.from('relationship_saved_messages').insert({
        user_id: state.me.id, message_id: m.id, pinned: false,
      });
      if (error) return toast(`Couldn't save message: ${error.message}`);
      toast('Message saved.');
    }
  } else if (action === 'pin') {
    if (saved) {
      const { error } = await sb.from('relationship_saved_messages')
        .update({ pinned: !saved.pinned }).eq('id', saved.id);
      if (error) return toast(`Couldn't update pin: ${error.message}`);
      toast(saved.pinned ? 'Message unpinned.' : 'Message pinned.');
    } else {
      const { error } = await sb.from('relationship_saved_messages').insert({
        user_id: state.me.id, message_id: m.id, pinned: true,
      });
      if (error) return toast(`Couldn't pin message: ${error.message}`);
      toast('Message saved and pinned.');
    }
  }
  window.dispatchEvent(new CustomEvent('lovers:saved-changed'));
}

/**
 * Purpose: Moves the interface to to message.
 * @param {*} detail - Input used by this function.
 */
async function jumpToMessage(detail) {
  const messageId = Number(detail?.messageId);
  const peerId = detail?.peerId;
  if (!Number.isSafeInteger(messageId) || !peerId || !state.me) return;
  await loadContacts();
  if (!state.contacts.has(peerId)) return toast('That conversation is no longer available.');
  window.dispatchEvent(new CustomEvent('lovers:show-chat'));
  await openConvo(peerId);
  if (state.activeId !== peerId) return;

  const c = convo(peerId);
  if (!c.byId.has(messageId)) {
    const [beforeResult, targetResult, afterResult] = await Promise.all([
      conversationQuery(peerId).lt('id', messageId).order('id', { ascending: false }).limit(16),
      conversationQuery(peerId).eq('id', messageId).maybeSingle(),
      conversationQuery(peerId).gt('id', messageId).order('id', { ascending: true }).limit(16),
    ]);
    const error = beforeResult.error || targetResult.error || afterResult.error;
    if (error) return toast(`Couldn't open that message: ${error.message}`);
    const rows = [
      ...(beforeResult.data || []).reverse(),
      ...(targetResult.data ? [targetResult.data] : []),
      ...(afterResult.data || []),
    ];
    if (!rows.some((row) => row.id === messageId)) return toast('That message may have been deleted.');
    await loadReactions(rows.map((row) => row.id));
    rows.forEach((row) => upsert(c, row));
    renderMessages();
  }

  const node = el.messages.querySelector(`.msg[data-id="${messageId}"]`);
  if (node) {
    node.scrollIntoView({ block: 'center', behavior: 'smooth' });
    node.classList.add('search-highlight');
    setTimeout(() => node.classList.remove('search-highlight'), 1800);
  }
}

/**
 * Purpose: Handles the menu action event or user action.
 * @param {*} act - Input used by this function.
 * @param {*} button - Input used by this function.
 */
function onMenuAction(act, button) {
  const m = state.menuMsg;
  if (!m) return;
  if (act === 'react-custom') { closeMenu(); openReactionPicker(m); return; }
  if (act === 'save-message') { closeMenu(); changeMessageBookmark(m, 'save'); return; }
  if (act === 'pin-message') { closeMenu(); changeMessageBookmark(m, 'pin'); return; }
  if (act === 'save-gallery') { closeMenu(); saveMessagePhotoToGallery(m); return; }
  if (act === 'save-voice') { closeMenu(); saveMessageVoiceToLibrary(m); return; }
  if (act === 'reply') { closeMenu(); startReply(m); }
  if (act === 'sticker') { closeMenu(); saveAsSticker(m); }
  if (act === 'copy') {
    closeMenu();
    navigator.clipboard.writeText(m.body || '')
      .then(() => toast('Copied.'))
      .catch(() => toast("Couldn't copy. Select the text instead."));
  }
  if (act === 'unsend') {
    if (!button.dataset.armed) {
      button.dataset.armed = '1';
      button.querySelector('span').textContent = 'Tap again to unsend for both of you';
      return;
    }
    unsend(m);
  }
}

// ============================================================ REPLIES
/**
 * Purpose: Starts or enables reply.
 * @param {*} m - Input used by this function.
 */
function startReply(m) {
  state.replyTo = m;
  const mine = m.sender_id === state.me.id;
  el.replyWho.textContent = mine ? 'Replying to yourself' : `Replying to ${displayName(state.contacts.get(m.sender_id))}`;
  el.replyText.textContent = snippet(m);
  const wasBottom = nearBottom();
  el.replyBar.hidden = false;
  if (wasBottom) scrollToBottom();
  el.text.focus();
}

/**
 * Purpose: Stops, disables or cancels reply and cleans up temporary state.
 */
function cancelReply() {
  state.replyTo = null;
  el.replyBar.hidden = true;
}

// ============================================================ SCROLLING
/**
 * Purpose: Handles the near bottom operation. Read the steps in the function body to see how the operation is performed.
 */
function nearBottom() {
  const b = el.messages;
  return b.scrollHeight - b.scrollTop - b.clientHeight < 140;
}

/**
 * Purpose: Moves the interface to to bottom.
 */
function scrollToBottom(smooth = false) {
  el.messages.scrollTo({ top: el.messages.scrollHeight, behavior: smooth ? 'smooth' : 'auto' });
  state.stickToBottom = true;
  el.jump.hidden = true;
}

// ============================================================ PRIVATE STICKERS & EMOJI
// Custom stickers use "up:" plus their private Storage path.
// Old built-in sticker messages now show a small inline fallback.
function setStickerImg(img, body) {
  if (!body?.startsWith('up:')) {
    img.src = FALLBACK_STICKER_SRC;
    return;
  }

  const path = body.slice(3);
  const known = cachedUrl(PROFILE_BUCKET, path);
  if (known) {
    img.src = known;
    return;
  }
  if (missingStickerPaths.has(path)) {
    img.src = FALLBACK_STICKER_SRC;
    return;
  }

  // Several old messages can point to the same sticker. Share one signed-URL request.
  let request = stickerUrlRequests.get(path);
  if (!request) {
    request = mediaUrl(PROFILE_BUCKET, path).catch((error) => {
      if (/object not found|no such key|not_found|404/i.test(error?.message || String(error))) {
        missingStickerPaths.add(path);
      }
      throw error;
    }).finally(() => stickerUrlRequests.delete(path));
    stickerUrlRequests.set(path, request);
  }

  request
    .then((url) => { img.src = url; })
    .catch(() => { img.src = FALLBACK_STICKER_SRC; });
}
/**
 * Purpose: Creates the sticker tray structure or resource used by the interface.
 */
function buildStickerTray() { renderStickerTray(); }

/**
 * Purpose: Builds or updates the sticker tray interface using the latest data.
 */
function renderStickerTray() {
  const collections = [
    { id: 'husband', label: 'The husband' },
    { id: 'wife', label: 'The wife' },
    { id: 'us', label: 'Us' },
    { id: 'other', label: 'Other' },
  ];

  if (!collections.some((item) => item.id === state.selectedStickerCategory)) {
    state.selectedStickerCategory = 'husband';
  }

  const selected = collections.find((item) => item.id === state.selectedStickerCategory);
  const stickers = state.customStickers.filter((item) =>
    (item.category || 'husband') === selected.id
  );

  const tabs = collections.map((item) => {
    const count = state.customStickers.filter((sticker) =>
      (sticker.category || 'husband') === item.id
    ).length;
    const tab = document.createElement('button');
    tab.type = 'button';
    tab.className = 'sticker-tab' + (item.id === selected.id ? ' active' : '');
    tab.textContent = item.label + (count ? ' · ' + count : '');
    tab.setAttribute('aria-pressed', String(item.id === selected.id));
    tab.addEventListener('click', () => {
      state.selectedStickerCategory = item.id;
      state.stickerEdit = false;
      renderStickerTray();
    });
    return tab;
  });
  el.stickerCollections.replaceChildren(...tabs);

  const items = [];
  const add = document.createElement('button');
  add.type = 'button';
  add.className = 'sticker-add';
  add.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M12 5v14M5 12h14"/></svg><span>Add sticker</span>';
  add.setAttribute('aria-label', 'Add a sticker to ' + selected.label);
  add.addEventListener('click', () => el.stickerInput.click());
  items.push(add);

  if (!stickers.length) {
    const empty = document.createElement('p');
    empty.className = 'sticker-empty';
    empty.textContent = 'No stickers here yet. Add one to ' + selected.label + '.';
    items.push(empty);
  }

  for (const sticker of stickers) {
    const mine = sticker.owner_id === state.me?.id;
    const button = document.createElement('button');
    button.type = 'button';
    button.setAttribute('aria-label', mine ? 'Send a sticker you added' : 'Send a sticker they added');
    const img = new Image();
    img.alt = '';
    img.loading = 'lazy';
    img.decoding = 'async';
    img.draggable = false;
    setStickerImg(img, 'up:' + sticker.path);
    button.append(img);

    if (state.stickerEdit && mine) {
      button.classList.add('removable');
      const removeMark = document.createElement('span');
      removeMark.className = 'remove-x';
      removeMark.textContent = '×';
      button.append(removeMark);
      button.addEventListener('click', () => removeSticker(sticker));
    } else {
      button.addEventListener('click', () => {
        closeTrays();
        send({ kind: 'sticker', body: 'up:' + sticker.path });
      });
    }
    items.push(button);
  }

  el.stickerGrid.replaceChildren(...items);
  el.stickerManage.hidden = !stickers.some((sticker) => sticker.owner_id === state.me?.id);
  el.stickerManage.textContent = state.stickerEdit ? 'Done' : 'Edit';
}
/**
 * Purpose: Loads custom stickers from Supabase or the current application state.
 */
async function loadCustomStickers() {
  const { data, error } = await sb.from('custom_stickers')
    .select('id,owner_id,path,category,created_at')
    .order('id', { ascending: false }).limit(300);
  if (error) return;   // table missing? run database.sql again
  state.customStickers = data;
  renderStickerTray();
}

// Turns any picture into a sticker: keeps transparency, max 512px, GIFs stay animated.
/**
 * Purpose: Creates the sticker file structure or resource used by the interface.
 * @param {*} blob - Input used by this function.
 */
async function makeStickerFile(blob) {
  if (blob.type === 'image/gif' && blob.size <= 3 * 1024 * 1024) return { blob, ext: 'gif', type: 'image/gif' };
  const bmp = await createImageBitmap(blob);
  const scale = Math.min(1, 512 / Math.max(bmp.width, bmp.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(bmp.width * scale));
  canvas.height = Math.max(1, Math.round(bmp.height * scale));
  canvas.getContext('2d').drawImage(bmp, 0, 0, canvas.width, canvas.height);
  /**
   * Purpose: Handles the to blob operation. Read the steps in the function body to see how the operation is performed.
   * @param {*} type - Input used by this function.
   * @param {*} q - Input used by this function.
   */
  const toBlob = (type, q) => new Promise((resolve) => canvas.toBlob(resolve, type, q));
  let out = await toBlob('image/webp', 0.9);
  if (!out || out.type !== 'image/webp') out = await toBlob('image/png');
  return { blob: out, ext: out.type === 'image/webp' ? 'webp' : 'png', type: out.type };
}

/**
 * Purpose: Handles the add sticker operation. Read the steps in the function body to see how the operation is performed.
 * @param {*} source - Input used by this function.
 */
async function addSticker(source) {
  if (!source) { toast("Couldn't open that picture."); return; }
  if (source.size > 10 * 1024 * 1024) { toast('That picture is too big for a sticker (10 MB max).'); return; }
  toast('Adding sticker…');
  let stage = 'processing the picture';
  try {
    const { blob, ext, type } = await makeStickerFile(source);
    const path = `${state.me.id}/sticker-${crypto.randomUUID()}.${ext}`;
    stage = 'uploading the sticker image to private Storage';
    await uploadProfileFile(path, blob, type);
    urlCache.set(`${PROFILE_BUCKET}:${path}`, { url: URL.createObjectURL(blob), expires: Infinity });
    stage = 'saving sticker metadata in the database';
    const { data, error } = await sb.from('custom_stickers')
      .insert({ owner_id: state.me.id, path, category: state.selectedStickerCategory })
      .select('id,owner_id,path,category,created_at').single();
    if (error) throw error;
    state.customStickers.unshift(data);
    renderStickerTray();
    toast('Sticker added. You can both send it now.');
  } catch (err) {
    toast(`Sticker failed while ${stage}: ${err.message || 'try another picture'}`);
  }
}

/**
 * Purpose: Handles the add sticker files operation. Read the steps in the function body to see how the operation is performed.
 * @param {*} files - Input used by this function.
 */
async function addStickerFiles(files) {
  const list = [...files].filter((f) => /^image\/(png|jpeg|gif|webp)$/.test(f.type));
  if (!list.length) { toast('Pick a PNG, JPG, GIF or WEBP picture.'); return; }
  for (const f of list) await addSticker(f);
}

/**
 * Purpose: Deletes or removes the selected sticker.
 * @param {*} st - Input used by this function.
 */
async function removeSticker(st) {
  // Keep the Storage file when an older chat message still refers to it.
  // If the reference check fails, stop instead of risking broken chat history.
  const { count: messageCount, error: referenceError } = await sb.from('messages')
    .select('id', { count: 'exact', head: true })
    .eq('kind', 'sticker')
    .eq('body', `up:${st.path}`);
  if (referenceError) {
    toast(`Couldn't check sticker history: ${referenceError.message}`);
    return;
  }

  const { error } = await sb.from('custom_stickers')
    .delete().eq('id', st.id).eq('owner_id', state.me.id);
  if (error) {
    toast(`Couldn't remove it: ${error.message}`);
    return;
  }

  state.customStickers = state.customStickers.filter((item) => item.id !== st.id);
  let storageError = null;
  if (!messageCount) {
    const result = await sb.storage.from(PROFILE_BUCKET).remove([st.path]);
    storageError = result.error;
  }

  const stillOwnsInCollection = state.customStickers.some((item) =>
    item.owner_id === state.me.id &&
    (item.category || 'husband') === state.selectedStickerCategory
  );
  if (!stillOwnsInCollection) state.stickerEdit = false;

  renderStickerTray();
  if (messageCount) {
    toast('Sticker removed from the tray. Older chat messages keep their image.');
  } else {
    toast(storageError
      ? 'Removed from your sticker tray, but its stored image could not be cleaned up.'
      : 'Sticker removed from the tray and private storage.');
  }
}
// "Add to stickers" on a photo in the chat
/**
 * Purpose: Validates and saves the as sticker data.
 * @param {*} m - Input used by this function.
 */
async function saveAsSticker(m) {
  const node = convo(state.activeId).els.get(m.id);
  const img = node?.querySelector('.photo');
  let blob = null;
  try {
    const src = img?.src || await photoUrl(m.image_path);
    blob = await (await fetch(src)).blob();
  } catch { /* fall back to the picture already on screen */ }
  if (!blob && img?.complete && img.naturalWidth) {
    const canvas = document.createElement('canvas');
    canvas.width = img.naturalWidth;
    canvas.height = img.naturalHeight;
    canvas.getContext('2d').drawImage(img, 0, 0);
    blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/png'));
  }
  await addSticker(blob);
}

const FALLBACK_EMOJI = ('😀 😃 😄 😁 😆 😅 😂 🤣 🥲 😊 😇 🙂 😉 😌 😍 🥰 😘 😗 😙 😚 😋 😛 😝 😜 🤪 🤨 🧐 🤓 😎 🥸 🤩 🥳 '
  + '😏 😒 😞 😔 😟 😕 🙁 😣 😖 😫 😩 🥺 😢 😭 😤 😠 😡 🤬 🤯 😳 🥵 🥶 😱 😨 😰 😥 😓 🤗 🤔 🫣 🤭 🫢 🤫 🤥 '
  + '😶 😐 😑 😬 🙄 😯 😦 😧 😮 😲 🥱 😴 🤤 😪 😵 🤐 🥴 🤢 🤮 🤧 😷 🤒 🤕 🤑 🤠 😈 👻 💀 👽 🤖 💩 🙈 🙉 🙊 '
  + '👋 🤚 ✋ 👌 🤌 🤏 ✌️ 🤞 🫰 🤟 🤘 🤙 👈 👉 👆 👇 ☝️ 👍 👎 ✊ 👊 🤛 🤜 👏 🙌 🫶 👐 🤲 🤝 🙏 💪 👀 💋 '
  + '❤️ 🧡 💛 💚 💙 💜 🖤 🤍 🤎 💔 ❣️ 💕 💞 💓 💗 💖 💘 💝 💯 💢 💥 💫 💦 💨 🔥 ✨ ⭐ 🌟 🌙 ☀️ 🌈 ☁️ ⚡ ❄️ '
  + '🌹 🌸 🌻 🍀 🎉 🎊 🎁 🎂 🎈 🎶 🎵 🎮 🎬 📸 📱 💻 ☕ 🍵 🍕 🍔 🍟 🍗 🍫 🍿 🍩 🍪 🍷 🍺 🥂 🏀 ⚽ 🏆 🚗 ✈️ 🏠 💤 ✅ ❌ ❓ ❗').split(' ');

let emojiReady = null;
/**
 * Purpose: Handles the ensure emoji picker operation. Read the steps in the function body to see how the operation is performed.
 */
function ensureEmojiPicker() {
  emojiReady ||= import(EMOJI_PICKER_URL).then(() => {
    const picker = document.createElement('emoji-picker');
    picker.classList.add('dark');
    picker.addEventListener('emoji-click', (e) => insertText(e.detail.unicode));
    el.emojiTray.replaceChildren(picker);
  }).catch(() => {
    // CDN unreachable: use the built-in set
    const grid = document.createElement('div');
    grid.className = 'emoji-grid';
    grid.append(...FALLBACK_EMOJI.map((emoji) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.textContent = emoji;
      b.addEventListener('click', () => insertText(emoji));
      return b;
    }));
    el.emojiTray.replaceChildren(grid);
  });
  return emojiReady;
}

/**
 * Purpose: Handles the insert text operation. Read the steps in the function body to see how the operation is performed.
 * @param {*} str - Input used by this function.
 */
function insertText(str) {
  const t = el.text;
  const start = t.selectionStart ?? t.value.length;
  const end = t.selectionEnd ?? t.value.length;
  t.value = t.value.slice(0, start) + str + t.value.slice(end);
  const pos = start + str.length;
  t.setSelectionRange(pos, pos);
  if (!isTouch) t.focus();
  onTextInput();
}

/**
 * Purpose: Changes the tray between its available states.
 * @param {*} which - Input used by this function.
 */
function toggleTray(which) {
  const tray = which === 'emoji' ? el.emojiTray : el.stickerTray;
  const btn = which === 'emoji' ? el.emojiBtn : el.stickerBtn;
  const opening = tray.hidden;
  closeTrays();
  closeMenu();
  if (!opening) return;
  const wasBottom = nearBottom();
  tray.hidden = false;
  btn.setAttribute('aria-expanded', 'true');
  if (which === 'emoji') ensureEmojiPicker();
  else loadCustomStickers();
  if (wasBottom) scrollToBottom();
}

/**
 * Purpose: Handles the close trays operation. Read the steps in the function body to see how the operation is performed.
 */
function closeTrays() {
  if (state.stickerEdit) { state.stickerEdit = false; renderStickerTray(); }
  el.emojiTray.hidden = true;
  el.stickerTray.hidden = true;
  el.emojiBtn.setAttribute('aria-expanded', 'false');
  el.stickerBtn.setAttribute('aria-expanded', 'false');
}

// ============================================================ SETTINGS & NOTIFICATIONS
/**
 * Purpose: Opens or displays the settings view and prepares the data it needs.
 */
function openSettings() {
  if (el.profileView.open) el.profileView.close();
  state.pending = { avatar: null, song: null };
  el.setName.value = displayName(state.me);
  el.setBio.value = state.me.bio || '';
  el.setSongTitle.value = state.me.song_title || '';
  el.setPass.value = '';
  el.setPass2.value = '';
  el.setNotify.checked = store.get('chat:notify') === 'on' && notificationsAllowed();
  updateBioCount();
  renderAvatarEdit();
  renderSongEdit();
  setSettingsMsg('');
  el.settings.showModal();
}

/**
 * Purpose: Sets or marks settings msg in the application state or database.
 * @param {*} text - Input used by this function.
 */
function setSettingsMsg(text, ok = false) {
  el.setMsg.textContent = text;
  el.setMsg.classList.toggle('form-ok', ok);
}

/**
 * Purpose: Updates or synchronizes bio count with the latest state.
 */
function updateBioCount() {
  el.bioCount.textContent = `${[...el.setBio.value].length} / 160`;
}

/**
 * Purpose: Builds or updates the avatar edit interface using the latest data.
 */
function renderAvatarEdit() {
  const pending = state.pending.avatar;
  if (pending === 'remove') fillAvatar(el.setAvatar, { ...state.me, avatar_path: null });
  else if (pending) fillAvatar(el.setAvatar, state.me, { localUrl: pending.url });
  else fillAvatar(el.setAvatar, state.me);
  el.avatarRemove.hidden = pending === 'remove' || (!pending && !state.me.avatar_path);
  el.avatarChange.textContent = pending === 'remove' || (!pending && !state.me.avatar_path) ? 'Add a picture' : 'Change picture';
}

/**
 * Purpose: Builds or updates the song edit interface using the latest data.
 */
function renderSongEdit() {
  const pending = state.pending.song;
  const title = el.setSongTitle.value.trim() || 'Untitled';
  let card = null;
  if (pending && pending !== 'remove') card = songCard({ song_path: null, song_title: title }, { localUrl: pending.url });
  else if (!pending && state.me.song_path) card = songCard({ ...state.me, song_title: title });
  el.songCurrent.replaceChildren(...(card ? [card] : []));
  el.setSongTitle.hidden = !card;
  el.songRemove.hidden = !card;
  el.songChange.textContent = card ? 'Choose a different song' : 'Choose a song file';
}

/**
 * Purpose: Handles the pick avatar operation. Read the steps in the function body to see how the operation is performed.
 * @param {*} file - Input used by this function.
 */
async function pickAvatar(file) {
  if (!file) return;
  if (!/^image\/(png|jpeg|gif|webp)$/.test(file.type)) { setSettingsMsg('Pick a PNG, JPG, GIF or WEBP picture.'); return; }
  try {
    const blob = await cropSquare(file, 512);
    state.pending.avatar = { blob, url: URL.createObjectURL(blob) };
    setSettingsMsg('');
    renderAvatarEdit();
  } catch {
    setSettingsMsg("Couldn't open that picture. Try another one.");
  }
}

// Centre-crops a picture to a square and shrinks it, so profile pictures load fast.
/**
 * Purpose: Handles the crop square operation. Read the steps in the function body to see how the operation is performed.
 * @param {*} file - Input used by this function.
 * @param {*} size - Input used by this function.
 */
async function cropSquare(file, size) {
  const bmp = await createImageBitmap(file);
  const side = Math.min(bmp.width, bmp.height);
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = Math.min(size, side);
  canvas.getContext('2d').drawImage(bmp, (bmp.width - side) / 2, (bmp.height - side) / 2, side, side,
    0, 0, canvas.width, canvas.height);
  return new Promise((resolve, reject) => canvas.toBlob((b) => (b ? resolve(b) : reject()), 'image/jpeg', 0.88));
}

const SONG_TYPES = {
  mp3: 'audio/mpeg', m4a: 'audio/mp4', mp4: 'audio/mp4', aac: 'audio/aac', ogg: 'audio/ogg', oga: 'audio/ogg',
  wav: 'audio/wav', flac: 'audio/flac', webm: 'audio/webm',
};
/**
 * Purpose: Handles the song type operation. Read the steps in the function body to see how the operation is performed.
 * @param {*} file - Input used by this function.
 */
function songType(file) {
  const ext = (file.name.split('.').pop() || '').toLowerCase();
  const fixed = { 'audio/mp3': 'audio/mpeg', 'audio/x-flac': 'audio/flac', 'audio/vnd.wave': 'audio/wav', 'audio/wave': 'audio/wav' };
  const t = fixed[baseType(file.type)] || baseType(file.type);
  return Object.values(SONG_TYPES).includes(t) || t === 'audio/x-m4a' || t === 'audio/x-wav' ? t : SONG_TYPES[ext] || null;
}

/**
 * Purpose: Handles the pick song operation. Read the steps in the function body to see how the operation is performed.
 * @param {*} file - Input used by this function.
 */
function pickSong(file) {
  if (!file) return;
  if (!songType(file)) { setSettingsMsg('Pick an MP3, M4A, AAC, OGG, WAV or FLAC file.'); return; }
  if (file.size > MAX_SONG_MB * 1024 * 1024) { setSettingsMsg(`That song is too big. The limit is ${MAX_SONG_MB} MB.`); return; }
  stopAudio();
  state.pending.song = { file, url: URL.createObjectURL(file) };
  el.setSongTitle.value = file.name.replace(/\.[^.]+$/, '').replace(/[_]+/g, ' ').trim().slice(0, 100);
  setSettingsMsg('');
  renderSongEdit();
}

/**
 * Purpose: Uploads or sends the profile file and handles the result.
 * @param {*} path - Input used by this function.
 * @param {*} blob - Input used by this function.
 * @param {*} contentType - Input used by this function.
 */
async function uploadProfileFile(path, blob, contentType) {
  const { error } = await sb.storage.from(PROFILE_BUCKET)
    .upload(path, blob, { contentType, cacheControl: '31536000', upsert: false });
  if (error) throw error;
}

/**
 * Purpose: Validates and saves the settings data.
 * @param {*} e - Input used by this function.
 */
async function saveSettings(e) {
  e.preventDefault();
  const name = el.setName.value.trim();
  const bio = el.setBio.value.trim();
  const songTitle = el.setSongTitle.value.trim();
  const p1 = el.setPass.value;
  const p2 = el.setPass2.value;
  if (!name) { setSettingsMsg('Enter a display name.'); return; }
  if ([...bio].length > 160) { setSettingsMsg('Keep "About you" to 160 characters.'); return; }
  if (p1 || p2) {
    if (p1.length < 6) { setSettingsMsg('Use at least 6 characters for the new password.'); return; }
    if (p1 !== p2) { setSettingsMsg("The two passwords don't match."); return; }
  }
  el.setSave.disabled = true;
  setSettingsMsg('Saving…', true);
  const me = state.me;
  const patch = {};
  const oldFiles = [];
  try {
    if (name !== displayName(me)) patch.display_name = name;
    if (bio !== (me.bio || '')) patch.bio = bio || null;
    const avatar = state.pending.avatar;
    if (avatar === 'remove') {
      patch.avatar_path = null;
    } else if (avatar) {
      setSettingsMsg('Uploading your picture…', true);
      const path = `${me.id}/avatar-${crypto.randomUUID()}.jpg`;
      await uploadProfileFile(path, avatar.blob, 'image/jpeg');
      urlCache.set(`${PROFILE_BUCKET}:${path}`, { url: avatar.url, expires: Infinity });
      patch.avatar_path = path;
    }
    if (avatar && me.avatar_path) oldFiles.push(me.avatar_path);

    const song = state.pending.song;
    if (song === 'remove') {
      patch.song_path = null;
      patch.song_title = null;
    } else if (song) {
      setSettingsMsg('Uploading your song…', true);
      const type = songType(song.file);
      const ext = (song.file.name.split('.').pop() || audioExt(type)).toLowerCase().replace(/[^a-z0-9]/g, '') || 'mp3';
      const path = `${me.id}/song-${crypto.randomUUID()}.${ext}`;
      await uploadProfileFile(path, song.file, type);
      urlCache.set(`${PROFILE_BUCKET}:${path}`, { url: song.url, expires: Infinity });
      patch.song_path = path;
      patch.song_title = songTitle || 'Untitled';
    } else if (me.song_path && songTitle !== (me.song_title || '')) {
      patch.song_title = songTitle || null;
    }
    if (song && me.song_path) oldFiles.push(me.song_path);

    if (Object.keys(patch).length) {
      const { error } = await sb.from('profiles').update(patch).eq('id', me.id);
      if (error) throw error;
      Object.assign(me, patch);
      renderMe();
      if (oldFiles.length) sb.storage.from(PROFILE_BUCKET).remove(oldFiles).catch(() => {});
    }
    state.pending = { avatar: null, song: null };

    if (p1) {
      const { error } = await sb.auth.updateUser({ password: p1 });
      if (error) throw error;
    }
    if (el.setNotify.checked) {
      if (!(await enableNotifications())) {
        el.setNotify.checked = false;
        throw new Error(webPushLastError || 'This browser could not register background notifications. Allow notifications for Lovers and try again.');
      }
    } else {
      store.set('chat:notify', 'off');
      await disableWebPushNotifications();
    }
    el.settings.close();
    toast(p1 ? 'Saved. Use your new password next time you log in.' : 'Profile saved.');
  } catch (err) {
    setSettingsMsg(err.message || 'Something went wrong. Try again.');
  } finally {
    el.setSave.disabled = false;
  }
}

// ============================================================ PROFILES
/**
 * Purpose: Opens or displays the profile view and prepares the data it needs.
 * @param {*} id - Input used by this function.
 */
function openProfile(id) {
  const isMe = id === state.me.id;
  const p = isMe ? state.me : state.contacts.get(id);
  if (!p) return;
  closeMenu();
  state.profileViewId = id;
  fillAvatar(el.pvAvatar, p);
  el.pvName.textContent = displayName(p);
  el.pvUsername.textContent = `@${p.username}`;
  if (isMe) {
    el.pvStatus.className = 'peer-status';
    el.pvStatus.textContent = 'This is you';
  } else {
    paintStatus(el.pvStatus, p);
  }
  el.pvBio.textContent = p.bio || (!p.song_path && !isMe ? `${displayName(p)} hasn't added anything to their profile yet.` : '');
  el.pvBio.classList.toggle('muted', !p.bio);
  el.pvSong.replaceChildren(...(p.song_path ? [songCard(p)] : []));
  el.pvEdit.hidden = !isMe;
  if (!el.profileView.open) el.profileView.showModal();
}

// A small music player for someone's profile song.
/**
 * Purpose: Handles the song card operation. Read the steps in the function body to see how the operation is performed.
 * @param {*} p - Input used by this function.
 */
function songCard(p, { localUrl = null } = {}) {
  const key = localUrl ? `song-local:${localUrl}` : `song:${p.song_path}`;
  const card = document.createElement('div');
  card.className = 'song-card';
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = 'song-play';
  btn.innerHTML = ICON.play;
  const info = document.createElement('div');
  info.className = 'song-info';
  const label = document.createElement('span');
  label.className = 'song-label';
  label.textContent = 'Profile song';
  const title = document.createElement('span');
  title.className = 'song-title';
  title.textContent = p.song_title || 'Untitled';
  const seek = document.createElement('input');
  seek.type = 'range';
  seek.className = 'song-seek';
  seek.min = '0'; seek.max = '1000'; seek.value = '0';
  seek.setAttribute('aria-label', 'Song position');
  const time = document.createElement('span');
  time.className = 'song-time';
  time.textContent = '0:00';
  info.append(label, title, seek);
  card.append(btn, info, time);

  let dragging = false;
  const ui = {
    setPlaying(on) {
      btn.innerHTML = on === true ? ICON.pause : ICON.play;
      btn.classList.toggle('loading', on === 'loading');
      btn.setAttribute('aria-label', on === true ? `Pause ${title.textContent}` : `Play ${title.textContent}`);
    },
    setProgress(t, d) {
      const ok = Number.isFinite(d) && d > 0;
      if (!dragging) seek.value = ok ? String(Math.round((t / d) * 1000)) : '0';
      time.textContent = ok ? `${fmtDuration(t)} / ${fmtDuration(d)}` : fmtDuration(t);
    },
  };
  ui.setPlaying(false);
  btn.addEventListener('click', () => player.toggle(key,
    () => (localUrl ? Promise.resolve(localUrl) : mediaUrl(PROFILE_BUCKET, p.song_path)), ui));
  seek.addEventListener('pointerdown', () => { dragging = true; });
  seek.addEventListener('change', () => { dragging = false; player.seek(key, Number(seek.value) / 1000); });
  seek.addEventListener('input', () => { if (!player.isCurrent(key)) seek.value = '0'; });
  player.attach(key, ui);
  return card;
}

// ============================================================ AUDIO PLAYER
// One player for voice messages and profile songs, so only one plays at a time.
const player = {
  audio: new Audio(),
  cur: null,   // { key, ui, dur }
  init() {
    const a = this.audio;
    a.preload = 'none';
    a.addEventListener('timeupdate', () => this.cur?.ui.setProgress(a.currentTime, a.duration));
    a.addEventListener('play', () => this.cur?.ui.setPlaying(true));
    a.addEventListener('pause', () => this.cur?.ui.setPlaying(false));
    a.addEventListener('ended', () => { this.cur?.ui.setPlaying(false); this.cur?.ui.setProgress(0, a.duration); });
  },
  isCurrent(key) { return this.cur?.key === key; },
  async toggle(key, getUrl, ui, dur = 0) {
    const a = this.audio;
    if (this.cur?.key === key) {
      if (a.paused) a.play().catch(() => {}); else a.pause();
      return;
    }
    this.stop();
    this.cur = { key, ui, dur };
    ui.setPlaying('loading');
    try {
      const url = await getUrl();
      if (this.cur?.key !== key) return;
      a.src = url;
      await a.play();
    } catch (err) {
      if (err?.name === 'AbortError') return;
      if (this.cur?.key === key) { ui.setPlaying(false); this.cur = null; }
      toast("Couldn't play this audio.");
    }
  },
  seek(key, frac) {
    if (this.cur?.key !== key) return;
    const a = this.audio;
    const d = Number.isFinite(a.duration) && a.duration > 0 ? a.duration : this.cur.dur;
    if (d) a.currentTime = Math.max(0, Math.min(1, frac)) * d;
  },
  attach(key, ui) {   // a re-drawn bubble or card takes over the controls
    if (this.cur?.key !== key) return;
    this.cur.ui = ui;
    ui.setPlaying(!this.audio.paused);
    ui.setProgress(this.audio.currentTime, this.audio.duration);
  },
  stop() {
    if (!this.cur) return;
    const { ui } = this.cur;
    this.cur = null;
    this.audio.pause();
    ui.setPlaying(false);
    ui.setProgress(0, 0);
  },
};
player.init();
/**
 * Purpose: Stops, disables or cancels audio and cleans up temporary state.
 */
function stopAudio() { player.stop(); }
/**
 * Purpose: Stops, disables or cancels songs and cleans up temporary state.
 */
function stopSongs() { if (player.cur?.key.startsWith('song')) player.stop(); }

// ============================================================ VOICE MESSAGES
/**
 * Purpose: Handles the voice info operation. Read the steps in the function body to see how the operation is performed.
 * @param {*} m - Input used by this function.
 */
function voiceInfo(m) {
  try {
    const v = JSON.parse(m.body || '{}');
    return { d: Number(v.d) || 0, w: Array.isArray(v.w) ? v.w.map(Number).filter(Number.isFinite) : [] };
  } catch {
    return { d: 0, w: [] };
  }
}

/**
 * Purpose: Creates the voice structure or resource used by the interface.
 * @param {*} m - Input used by this function.
 */
function buildVoice(m) {
  const info = voiceInfo(m);
  const bars = info.w.length ? resample(info.w, 32) : fakeWave(String(m.image_path || m.id), 32);
  const wrap = document.createElement('div');
  wrap.className = 'voice';
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = 'voice-play';
  const wave = document.createElement('span');
  wave.className = 'wave';
  wave.append(...bars.map((v) => {
    const i = document.createElement('i');
    i.style.height = `${Math.round(18 + v * 82)}%`;
    return i;
  }));
  const barNodes = [...wave.children];
  const time = document.createElement('span');
  time.className = 'voice-time';
  time.textContent = fmtDuration(info.d);
  wrap.append(btn, wave, time);

  const key = `voice:${m.image_path || m.id}`;
  const ui = {
    setPlaying(on) {
      btn.innerHTML = on === true ? ICON.pause : ICON.play;
      btn.classList.toggle('loading', on === 'loading');
      btn.setAttribute('aria-label', on === true ? 'Pause voice message' : 'Play voice message');
    },
    setProgress(t, d) {
      const dur = Number.isFinite(d) && d > 0 ? d : info.d;
      const frac = dur ? t / dur : 0;
      const lit = Math.round(frac * bars.length);
      for (let i = 0; i < barNodes.length; i += 1) {
        barNodes[i].classList.toggle('on', i < lit && t > 0);
      }
      time.textContent = t > 0 ? fmtDuration(t) : fmtDuration(info.d);
    },
  };
  ui.setPlaying(false);
  /**
   * Purpose: Handles the src operation. Read the steps in the function body to see how the operation is performed.
   */
  const src = () => (m._localUrl ? Promise.resolve(m._localUrl) : photoUrl(m.image_path));
  btn.addEventListener('click', (e) => { e.stopPropagation(); player.toggle(key, src, ui, info.d); });
  wave.addEventListener('click', (e) => {
    e.stopPropagation();
    const r = wave.getBoundingClientRect();
    player.seek(key, (e.clientX - r.left) / r.width);
  });
  player.attach(key, ui);
  return wrap;
}

/**
 * Purpose: Handles the resample operation. Read the steps in the function body to see how the operation is performed.
 * @param {*} values - Input used by this function.
 * @param {*} n - Input used by this function.
 */
function resample(values, n) {
  if (!values.length) return [];
  const out = [];
  for (let i = 0; i < n; i++) {
    const from = Math.floor((i / n) * values.length);
    const to = Math.max(from + 1, Math.floor(((i + 1) / n) * values.length));
    out.push(Math.max(...values.slice(from, to)));
  }
  const top = Math.max(...out) || 1;
  return out.map((v) => Math.round((v / top) * 100) / 100);
}

/**
 * Purpose: Handles the fake wave operation. Read the steps in the function body to see how the operation is performed.
 * @param {*} seed - Input used by this function.
 * @param {*} n - Input used by this function.
 */
function fakeWave(seed, n) {
  let h = 0;
  for (const ch of seed) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return Array.from({ length: n }, () => { h = (h * 1103515245 + 12345) >>> 0; return 0.25 + (h % 1000) / 1333; });
}

const rec = { mr: null, stream: null, chunks: [], start: 0, timer: null, ctx: null, analyser: null, levels: [], starting: false };

/**
 * Purpose: Starts or enables recording.
 */
async function startRecording() {
  if (rec.mr || rec.starting || !state.activeId) return;
  if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') {
    toast("This browser can't record voice messages.");
    return;
  }

  const conversationId = state.activeId;
  let stream = null;
  let mr = null;
  let audioContext = null;
  rec.starting = true;
  el.mic.disabled = true;
  toast('Requesting microphone access…');

  try {
    stream = await navigator.mediaDevices.getUserMedia({
      audio: { echoCancellation: true, noiseSuppression: true },
    });
    if (state.activeId !== conversationId) {
      stream.getTracks().forEach((track) => track.stop());
      return;
    }

    const type = ['audio/webm;codecs=opus', 'audio/mp4', 'audio/ogg;codecs=opus', 'audio/webm']
      .find((candidate) => MediaRecorder.isTypeSupported?.(candidate));
    mr = new MediaRecorder(stream, type ? { mimeType: type } : undefined);
    Object.assign(rec, { mr, stream, chunks: [], start: Date.now(), levels: [] });
    mr.addEventListener('dataavailable', (event) => {
      if (event.data.size) rec.chunks.push(event.data);
    });
    mr.start(1000);

    // The waveform is optional; audio capture continues if Web Audio is unavailable.
    try {
      const AudioContextClass = window.AudioContext || window.webkitAudioContext;
      if (AudioContextClass) {
        audioContext = new AudioContextClass({ latencyHint: 'balanced' });
        rec.ctx = audioContext;
        rec.analyser = audioContext.createAnalyser();
        rec.analyser.fftSize = 256;
        rec.analyser.smoothingTimeConstant = 0.78;
        audioContext.createMediaStreamSource(stream).connect(rec.analyser);
      }
    } catch {
      rec.ctx = null;
      rec.analyser = null;
      audioContext?.close().catch(() => {});
    }

    stopAudio();
    closeTrays();
    el.composer.classList.add('recording');
    el.composeTools.hidden = true;
    el.recBar.hidden = false;
    el.mic.hidden = true;
    el.send.hidden = false;
    el.send.disabled = false;
    el.send.setAttribute('aria-label', 'Send voice message');
    el.recWave.replaceChildren();
    el.recTime.textContent = '0:00';

    // Animate a fixed set of bars with transforms (not repeated layout changes).
    const waveformValues = new Array(48).fill(0.1);
    const waveformBars = waveformValues.map(() => {
      const bar = document.createElement('i');
      bar.style.height = '100%';
      bar.style.transformOrigin = 'center';
      bar.style.transform = 'scaleY(0.1)';
      return bar;
    });
    el.recWave.replaceChildren(...waveformBars);

    const buffer = new Uint8Array(256);
    rec.timer = setInterval(() => {
      const seconds = (Date.now() - rec.start) / 1000;
      el.recTime.textContent = fmtDuration(seconds);
      let level = 0;
      if (rec.analyser) {
        rec.analyser.getByteTimeDomainData(buffer);
        let sum = 0;
        for (let i = 0; i < buffer.length; i += 1) {
          const sample = (buffer[i] - 128) / 128;
          sum += sample * sample;
        }
        level = Math.min(1, Math.sqrt(sum / buffer.length) * 5);
      }

      rec.levels.push(level);
      waveformValues.shift();
      waveformValues.push(level);
      for (let i = 0; i < waveformBars.length; i += 1) {
        const scale = Math.max(0.1, waveformValues[i]);
        waveformBars[i].style.transform = `scaleY(${scale})`;
      }

      if (seconds >= MAX_VOICE_SECONDS) finishRecording(true);
    }, 250);
  } catch (error) {
    try {
      if (mr && mr.state !== 'inactive') mr.stop();
    } catch { /* recorder may not have started */ }
    stream?.getTracks().forEach((track) => track.stop());
    audioContext?.close().catch(() => {});
    if (rec.mr === mr) {
      clearInterval(rec.timer);
      Object.assign(rec, {
        mr: null, stream: null, chunks: [], ctx: null, analyser: null,
        timer: null, levels: [],
      });
    }
    toast(error?.name === 'NotAllowedError'
      ? 'Microphone access was denied. Allow it in your browser settings.'
      : `Could not start recording: ${error?.message || 'check microphone access'}`);
  } finally {
    rec.starting = false;
    el.mic.disabled = false;
  }
}

/**
 * Purpose: Handles the finish recording operation. Read the steps in the function body to see how the operation is performed.
 * @param {*} sendIt - Input used by this function.
 */
function finishRecording(sendIt) {
  const { mr } = rec;
  if (!mr) return;
  const secs = (Date.now() - rec.start) / 1000;
  const chunks = rec.chunks;
  const levels = rec.levels;
  mr.addEventListener('stop', () => {
    if (!sendIt) return;
    const type = baseType(mr.mimeType || chunks[0]?.type || 'audio/webm');
    const blob = new Blob(chunks, { type });
    if (secs < 0.8 || !blob.size) { toast('That was too short. Tap the microphone, talk, then press send.'); return; }
    send({ kind: 'audio', file: blob, body: JSON.stringify({ d: Math.round(secs * 10) / 10, w: resample(levels, 40) }) });
  }, { once: true });
  try { mr.stop(); } catch { /* already stopped */ }
  clearInterval(rec.timer);
  rec.stream?.getTracks().forEach((t) => t.stop());
  rec.ctx?.close().catch(() => {});
  Object.assign(rec, { mr: null, stream: null, ctx: null, analyser: null, timer: null, starting: false });
  el.composer.classList.remove('recording');
  el.composeTools.hidden = false;
  el.recBar.hidden = true;
  el.send.setAttribute('aria-label', 'Send');
  onTextInput();
}

/**
 * Purpose: Stops, disables or cancels recording and cleans up temporary state.
 */
function cancelRecording() { finishRecording(false); }

/**
 * Purpose: Handles the notifications allowed operation. Read the steps in the function body to see how the operation is performed.
 */
function notificationsAllowed() {
  try { return 'Notification' in window && Notification.permission === 'granted'; } catch { return false; }
}

/**
 * Purpose: Starts or enables notifications.
 */
async function enableNotifications() {
  try {
    return await registerWebPushNotifications(true);
  } catch (error) {
    webPushLastError = error?.message || 'Browser background notifications could not be enabled.';
    return false;
  }
}

/**
 * Purpose: Displays a chat alert using the service worker when it is available.
 * This makes the notification persistent on mobile browsers.
 * @param {*} title - Name of the person who sent the message or reaction.
 * @param {*} body - Short preview shown in the notification.
 * @param {*} fromId - Profile ID used to open the conversation when tapped.
 */
async function notify(title, body, fromId) {
  // Browser notifications now come only from the server Web Push event in
  // service-worker.js. A page-local notification here would duplicate the
  // service-worker alert when a hidden tab is still connected to Realtime.
  // Keep this function because foreground message handling still calls it.
  return;
}

// ============================================================ EVENTS
/**
 * Purpose: Connects buttons, forms and browser events to the functions that handle them.
 */
function wireEvents() {
  window.addEventListener('lovers:open-message', (event) => jumpToMessage(event.detail));

  // The service worker sends this message after a notification is tapped.
  navigator.serviceWorker?.addEventListener('message', (event) => {
    if (event.data?.type === 'LOVERS_OPEN_CHAT' && event.data.peerId) {
      window.dispatchEvent(new CustomEvent('lovers:open-conversation', {
        detail: { peerId: event.data.peerId },
      }));
    }
  });
  window.addEventListener('lovers:open-conversation', (event) => {
    const peerId = event.detail?.peerId;
    if (peerId && state.contacts.has(peerId)) {
      window.dispatchEvent(new CustomEvent('lovers:show-chat'));
      openConvo(peerId);
    }
  });
  window.addEventListener('lovers:saved-changed', () => {
    if (state.activeId) refreshPinnedBanner(state.activeId);
  });
  el.pinnedOpen?.addEventListener('click', () => {
    const messageId = Number(el.pinnedOpen.dataset.messageId);
    if (messageId && state.activeId) jumpToMessage({ messageId, peerId: state.activeId });
  });
  el.pinnedSaved?.addEventListener('click', () => window.dispatchEvent(new CustomEvent('lovers:show-saved')));
  el.loginForm.addEventListener('submit', login);
  el.back.addEventListener('click', () => {
    // On mobile this button returns to the app navigation. Keep the private
    // partner ID and loaded conversation cache so tapping Chat reopens the
    // exact same one-to-one thread without losing the user's place.
    el.app.classList.remove('chat-open');
    closeTrays();
    closeMenu();
    cancelReply();
  });

  // voice messages
  el.mic.addEventListener('click', startRecording);
  el.recCancel.addEventListener('click', cancelRecording);

  // profiles
  el.peerBtn.addEventListener('click', () => openProfile(state.activeId));
  el.pvClose.addEventListener('click', () => el.profileView.close());
  el.profileView.addEventListener('click', (e) => { if (e.target === el.profileView) el.profileView.close(); });
  el.profileView.addEventListener('close', () => { state.profileViewId = null; stopSongs(); });
  el.pvEdit.addEventListener('click', openSettings);
  el.avatarChange.addEventListener('click', () => el.avatarInput.click());
  el.avatarInput.addEventListener('change', () => { pickAvatar(el.avatarInput.files[0]); el.avatarInput.value = ''; });
  el.avatarRemove.addEventListener('click', () => { state.pending.avatar = 'remove'; renderAvatarEdit(); });
  el.songChange.addEventListener('click', () => el.songInput.click());
  el.songInput.addEventListener('change', () => { pickSong(el.songInput.files[0]); el.songInput.value = ''; });
  el.songRemove.addEventListener('click', () => { stopSongs(); state.pending.song = 'remove'; renderSongEdit(); });
  el.setBio.addEventListener('input', updateBioCount);
  el.setSongTitle.addEventListener('input', () => {
    const t = el.songCurrent.querySelector('.song-title');
    if (t) t.textContent = el.setSongTitle.value.trim() || 'Untitled';
  });
  el.settings.addEventListener('close', stopSongs);
  el.reactionPickerClose.addEventListener('click', closeReactionPicker);
  el.reactionPickerDialog.addEventListener('click', (event) => {
    if (event.target === el.reactionPickerDialog) closeReactionPicker();
  });
  el.reactionPickerDialog.addEventListener('close', () => {
    state.reactionPickerMessage = null;
    el.reactionPickerHost.replaceChildren();
  });

  // settings
  el.settingsBtn.addEventListener('click', openSettings);
  // Ask for browser permission from the checkbox gesture itself, before Save
  // performs uploads or network writes that could consume user activation.
  el.setNotify.addEventListener('change', async () => {
    if (!el.setNotify.checked) return;
    if (!('Notification' in window)) {
      el.setNotify.checked = false;
      setSettingsMsg('This browser does not support notifications. Use a recent browser.');
      return;
    }
    let permission = Notification.permission;
    if (permission === 'default') permission = await Notification.requestPermission();
    if (permission !== 'granted' && el.setNotify.checked) {
      el.setNotify.checked = false;
      setSettingsMsg('Allow notifications for Lovers in your browser settings, then try again.');
    } else if (permission === 'granted') {
      setSettingsMsg('Permission granted. Save changes to finish enabling background notifications.', true);
    }
  });
  el.settingsForm.addEventListener('submit', saveSettings);
  el.setCancel.addEventListener('click', () => el.settings.close());
  el.logout.addEventListener('click', async () => {
    el.settings.close();
    await disableWebPushNotifications();
    sb?.auth.signOut();
  });

  // composer
  el.composer.addEventListener('submit', (e) => {
    e.preventDefault();
    if (rec.mr) { finishRecording(true); return; }
    const body = el.text.value.trim();
    if (!body) return;
    el.text.value = '';
    onTextInput();
    closeTrays();
    send({ kind: 'text', body });
  });
  el.text.addEventListener('input', () => { onTextInput(); sendTyping(); });
  el.text.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && !e.shiftKey && !isTouch && !e.isComposing) {
      e.preventDefault();
      el.composer.requestSubmit();
    }
  });
  el.text.addEventListener('paste', (e) => {
    const files = e.clipboardData?.files;
    if (files?.length) { e.preventDefault(); sendFiles(files); }
  });
  el.replyCancel.addEventListener('click', cancelReply);

  el.emojiBtn.addEventListener('click', () => toggleTray('emoji'));
  el.stickerBtn.addEventListener('click', () => toggleTray('sticker'));
  el.stickerInput.addEventListener('change', () => { addStickerFiles(el.stickerInput.files); el.stickerInput.value = ''; });
  el.stickerManage.addEventListener('click', () => { state.stickerEdit = !state.stickerEdit; renderStickerTray(); });
  el.imageBtn.addEventListener('click', () => el.imageInput.click());
  el.imageInput.addEventListener('change', () => {
    sendFiles(el.imageInput.files);
    el.imageInput.value = '';
  });

  // message menu
  el.menu.addEventListener('click', (e) => {
    const b = e.target.closest('button[data-act]');
    if (b) onMenuAction(b.dataset.act, b);
  });
  document.addEventListener('pointerdown', (e) => {
    if (!el.menu.hidden && !el.menu.contains(e.target) && !e.target.closest('.more')) closeMenu();
  });
  window.addEventListener('resize', closeMenu);

  // scrolling: load older messages near the top, track "stuck to bottom"
  el.messages.addEventListener('scroll', () => {
    closeMenu();
    state.stickToBottom = nearBottom();
    if (state.stickToBottom) el.jump.hidden = true;
    if (el.messages.scrollTop < 120) loadOlder();
  }, { passive: true });
  el.jump.addEventListener('click', () => scrollToBottom(true));

  // drag & drop photos
  let dragDepth = 0;
  el.stage.addEventListener('dragenter', (e) => {
    if (![...e.dataTransfer.types].includes('Files')) return;
    dragDepth++;
    el.dropHint.hidden = false;
  });
  el.stage.addEventListener('dragleave', () => { if (--dragDepth <= 0) { dragDepth = 0; el.dropHint.hidden = true; } });
  el.stage.addEventListener('dragover', (e) => e.preventDefault());
  el.stage.addEventListener('drop', (e) => {
    e.preventDefault();
    dragDepth = 0;
    el.dropHint.hidden = true;
    sendFiles(e.dataTransfer.files);
  });

  el.lightbox.addEventListener('click', () => el.lightbox.close());
  document.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape') return;
    if (rec.mr) cancelRecording();
    else if (el.reactionPickerDialog.open) closeReactionPicker();
    else if (!el.menu.hidden) closeMenu();
    else if (state.replyTo) cancelReply();
    else closeTrays();
  });

  // One resume handler avoids duplicate catch-up and read-receipt work.
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState !== 'visible' || !state.me) return;
    pollIncomingMessages();
    markRead(state.activeId);
    syncMissed();
  });
  window.addEventListener('online', () => {
    pollIncomingMessages();
    syncMissed();
  });
  window.addEventListener('pagehide', () => {
    if (state.me) sb.from('profiles').update({ last_seen: new Date().toISOString() }).eq('id', state.me.id).then(() => {});
  });
}

/**
 * Purpose: Handles the text input event or user action.
 */
function onTextInput() {
  const t = el.text;
  t.style.height = 'auto';
  t.style.height = `${Math.min(t.scrollHeight + 2, 150)}px`;
  if (rec.mr) return;
  const hasText = Boolean(t.value.trim());
  el.send.hidden = !hasText;     // empty box: show the microphone instead
  el.send.disabled = !hasText;
  el.mic.hidden = hasText;
}

// ============================================================ HELPERS
/**
 * Purpose: Converts duration into a format suitable for display or storage.
 * @param {*} sec - Input used by this function.
 */
function fmtDuration(sec) {
  const s = Math.max(0, Math.floor(Number(sec) || 0));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

/**
 * Purpose: Handles the display name operation. Read the steps in the function body to see how the operation is performed.
 * @param {*} p - Input used by this function.
 */
function displayName(p) { return p?.display_name || p?.username || ''; }
/**
 * Purpose: Handles the initial operation. Read the steps in the function body to see how the operation is performed.
 * @param {*} p - Input used by this function.
 */
function initial(p) { return [...displayName(p)][0] || '?'; }

/**
 * Purpose: Handles the append linkified operation. Read the steps in the function body to see how the operation is performed.
 * @param {*} parent - Input used by this function.
 * @param {*} text - Input used by this function.
 */
function appendLinkified(parent, text) {
  const re = /https?:\/\/[^\s<]+[^\s<.,:;"')\]!?]/gi;
  let last = 0;
  for (const match of text.matchAll(re)) {
    parent.append(text.slice(last, match.index));
    const a = document.createElement('a');
    a.href = match[0];
    a.target = '_blank';
    a.rel = 'noopener noreferrer';
    a.textContent = match[0];
    parent.append(a);
    last = match.index + match[0].length;
  }
  parent.append(text.slice(last));
}

/**
 * Purpose: Checks whether emoji only meets the required condition.
 * @param {*} s - Input used by this function.
 */
function isEmojiOnly(s) {
  if (!s || s.length > 30 || !EMOJI_ONLY.test(s)) return false;
  const compact = s.replace(/\s/g, '');
  const count = segmenter ? [...segmenter.segment(compact)].length : Math.ceil(compact.length / 2);
  return count > 0 && count <= 3;
}

const clockFmt = new Intl.DateTimeFormat(undefined, { hour: 'numeric', minute: '2-digit' });
/**
 * Purpose: Handles the clock operation. Read the steps in the function body to see how the operation is performed.
 * @param {*} iso - Input used by this function.
 */
const clock = (iso) => clockFmt.format(new Date(iso));
/**
 * Purpose: Starts or enables of day.
 * @param {*} d - Input used by this function.
 */
const startOfDay = (d) => new Date(d.getFullYear(), d.getMonth(), d.getDate());
/**
 * Purpose: Handles the day key operation. Read the steps in the function body to see how the operation is performed.
 * @param {*} iso - Input used by this function.
 */
const dayKey = (iso) => startOfDay(new Date(iso)).getTime();
/**
 * Purpose: Handles the days ago operation. Read the steps in the function body to see how the operation is performed.
 * @param {*} iso - Input used by this function.
 */
const daysAgo = (iso) => Math.round((startOfDay(new Date()) - startOfDay(new Date(iso))) / 86_400_000);

/**
 * Purpose: Handles the day label operation. Read the steps in the function body to see how the operation is performed.
 * @param {*} iso - Input used by this function.
 */
function dayLabel(iso) {
  const d = new Date(iso);
  const n = daysAgo(iso);
  if (n === 0) return 'Today';
  if (n === 1) return 'Yesterday';
  if (n < 7) return d.toLocaleDateString(undefined, { weekday: 'long' });
  const sameYear = d.getFullYear() === new Date().getFullYear();
  return d.toLocaleDateString(undefined, { day: 'numeric', month: 'long', year: sameYear ? undefined : 'numeric' });
}

/**
 * Purpose: Handles the short when operation. Read the steps in the function body to see how the operation is performed.
 * @param {*} iso - Input used by this function.
 */
function shortWhen(iso) {
  const n = daysAgo(iso);
  if (n === 0) return clock(iso);
  if (n === 1) return 'Yesterday';
  if (n < 7) return new Date(iso).toLocaleDateString(undefined, { weekday: 'short' });
  return new Date(iso).toLocaleDateString(undefined, { day: 'numeric', month: 'short' });
}

/**
 * Purpose: Handles the last seen text operation. Read the steps in the function body to see how the operation is performed.
 * @param {*} iso - Input used by this function.
 */
function lastSeenText(iso) {
  const mins = (Date.now() - new Date(iso)) / 60_000;
  if (mins < 2) return 'just now';
  if (mins < 60) return `${Math.floor(mins)} min ago`;
  const n = daysAgo(iso);
  if (n === 0) return `today at ${clock(iso)}`;
  if (n === 1) return `yesterday at ${clock(iso)}`;
  return `${shortWhen(iso)} at ${clock(iso)}`;
}

/**
 * Purpose: Updates or synchronizes title with the latest state.
 */
function updateTitle() {
  let total = 0;
  state.unread.forEach((n) => { total += n; });
  document.title = total ? `(${total}) ${APP_NAME}` : APP_NAME;
}

let toastTimer;
/**
 * Purpose: Handles the toast operation. Read the steps in the function body to see how the operation is performed.
 * @param {*} message - Input used by this function.
 */
function toast(message) {
  el.toast.textContent = message;
  el.toast.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.toast.classList.remove('show'), 3800);
}

// A short, quiet "blip" for new messages.
let audioCtx;
/**
 * Purpose: Handles the blip operation. Read the steps in the function body to see how the operation is performed.
 */
function blip() {
  try {
    audioCtx ||= new AudioContext();
    const t = audioCtx.currentTime;
    const osc = audioCtx.createOscillator();
    const gain = audioCtx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(740, t);
    osc.frequency.exponentialRampToValueAtTime(1180, t + 0.09);
    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.exponentialRampToValueAtTime(0.12, t + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.28);
    osc.connect(gain).connect(audioCtx.destination);
    osc.start(t);
    osc.stop(t + 0.3);
  } catch { /* sound is optional */ }
}
