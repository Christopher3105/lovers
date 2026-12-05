import { createClient } from "https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.120.0/+esm";

const SUPABASE_URL = "https://hdldeqwaqgcffokbumvz.supabase.co";
const SUPABASE_KEY = "sb_publishable_ngKWdz6Za5pQCxPK28Yw1w_3SMcu5KW";
const EMAIL_DOMAIN = "example.com";
const sb = createClient(SUPABASE_URL, SUPABASE_KEY, {
  auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true }
});

const $ = (selector, root = document) => root.querySelector(selector);
const $$ = (selector, root = document) => [...root.querySelectorAll(selector)];
const esc = (value = "") => String(value ?? "").replace(/[&<>"']/g, c => ({ "&":"&amp;", "<":"&lt;", ">":"&gt;", '"':"&quot;", "'":"&#39;" }[c]));
const dateISO = value => {
  const d = value instanceof Date ? value : new Date(value);
  return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0");
};
const dateText = value => value ? new Date(String(value).slice(0, 10) + "T12:00:00").toLocaleDateString(undefined, { day:"numeric", month:"short", year:"numeric" }) : "";
const timeText = value => value ? new Date(value).toLocaleTimeString([], { hour:"2-digit", minute:"2-digit" }) : "";
const bytesText = value => {
  const n = Number(value || 0);
  if (n < 1024) return n + " B";
  if (n < 1024 * 1024) return (n / 1024).toFixed(1) + " KB";
  if (n < 1024 * 1024 * 1024) return (n / (1024 * 1024)).toFixed(1) + " MB";
  return (n / (1024 * 1024 * 1024)).toFixed(2) + " GB";
};
const uid = () => crypto.randomUUID ? crypto.randomUUID() : String(Date.now()) + "-" + Math.random().toString(16).slice(2);
const START_DATE = new Date("2026-11-21T23:00:00.000Z"); // 22 Nov 2026, 00:00 in Tunisia (UTC+1)
const BUCKETS = { gallery:"relationship-gallery", voices:"relationship-voice", chat:"chat-images", profile:"profile-media" };
const PROFILE_SELECT = "id,username,display_name,bio,avatar_path,song_path,song_title,last_seen,created_at,relationship_id,member_since";

const REACTION_CATALOG = [
  {id:"kiss",emoji:"💋"},
  {id:"heartpulse",emoji:"💗"},
  {id:"hearts",emoji:"♥️"},
  {id:"woman_shrugging",emoji:"🤷‍♀️"},
  {id:"disappointed",emoji:"😞"},
  {id:"sob",emoji:"😭"},
  {id:"people_hugging",emoji:"🫂"},
  {id:"stuck_out_tongue",emoji:"😛"},
  {id:"tongue",emoji:"👅"},
  {id:"heart_hands_tone1",emoji:"🫶🏻"},
  {id:"butterfly",emoji:"🦋"},
  {id:"face_holding_back_tears",emoji:"🥹"},
  {id:"kissing_closed_eyes",emoji:"😚"},
  {id:"melting_face",emoji:"🫠"}
];
const DEFAULT_QUICK_REACTIONS = ["kiss","heartpulse","disappointed","stuck_out_tongue","heart_hands_tone1"];
const state = {
  user:null, me:null, partner:null, page:"home", month:new Date(new Date().getFullYear(), new Date().getMonth(), 1),
  selectedDate:dateISO(new Date()), events:[], tasks:[], albums:[], photos:[], messages:[], messageCount:0,
  voices:[], stickers:[], notes:[], saved:[], reactions:[], activeAlbumId:null, galleryFilter:"all",
  stickerFilter:"other", stickerPickerFilter:"other", mediaUrls:new Map(), channel:null, olderLoading:false, hasOlderMessages:true,
  exportBusy:false, sendingMessage:false, storageBytes:0, storageCounts:{ photos:0, videos:0, voices:0, other:0 },
  storageBreakdown:{ photos:0, videos:0, voices:0, other:0 }
};

const PAGE_META = {
  home:["A LITTLE PLACE FOR US","Our corner"], calendar:["THE IMPORTANT DAYS","Calendar"],
  storage:["KEEP IT LIGHT","Storage"], bucket:["SOMEDAY, TOGETHER","Bucket list"],
  gallery:["A HOME FOR YOUR MEMORIES","Gallery"], voices:["THE SOUNDS YOU WANT TO KEEP","Voice library"],
  stickers:["A LITTLE EXTRA PERSONALITY","Stickers"], chat:["JUST BETWEEN YOU TWO","Private chat"],
  saved:["KEEP THE ONES THAT MATTER","Saved messages"], notes:["THOUGHTS, PLANS AND LITTLE DETAILS","Shared notes"],
  export:["A COPY OF YOUR LITTLE WORLD","Export backup"]
};

let toastTimer = null;
let authGateOpen = false;
let bootingUserId = null;
let chatMediaRecorder = null;
let chatMediaStream = null;
let chatAudioChunks = [];
let chatRecordingStartedAt = 0;
let chatRecordingPointer = null;
let chatLongPressTimer = null;
let chatLongPressOrigin = null;
let suppressChatMessageClick = false;
let galleryViewerPhotoId = null;
let reactionHoldTimer = null;
let reactionHoldOrigin = null;
let suppressReactionClick = false;
let pendingDestructiveConfirm = null;
let chatPollingTimer = null;
let chatRefreshInFlight = false;
let chatForceScrollPending = false;
let chatTopScrollLocked = false;
let chatTopScrollUnlockTimer = null;

function lockChatTopPagination() {
  chatTopScrollLocked = true;
  if (chatTopScrollUnlockTimer) window.clearTimeout(chatTopScrollUnlockTimer);
}

function releaseChatTopPaginationSoon(delay = 900) {
  if (chatTopScrollUnlockTimer) window.clearTimeout(chatTopScrollUnlockTimer);
  chatTopScrollUnlockTimer = window.setTimeout(() => {
    chatTopScrollLocked = false;
    chatTopScrollUnlockTimer = null;
  },delay);
}

function settleDestructiveConfirm(confirmed) {
  const resolve = pendingDestructiveConfirm;
  pendingDestructiveConfirm = null;
  if (resolve) resolve(confirmed);
}

function confirmDestructive(title,description,confirmLabel = "Delete") {
  if (pendingDestructiveConfirm) settleDestructiveConfirm(false);
  return new Promise(resolve => {
    pendingDestructiveConfirm = resolve;
    modal(title,
      '<div class="confirm-dialog"><p>' + esc(description) + '</p><div class="modal-actions">' +
      '<button class="secondary-button" type="button" data-modal-cancel>Cancel</button>' +
      '<button class="danger-button" type="button" data-confirm-destructive>' + esc(confirmLabel) + '</button>' +
      '</div></div>',
      "PLEASE CONFIRM");
  });
}

function toast(message) {
  const node = $("#toast");
  if (!node) return;
  node.textContent = message;
  node.classList.add("show");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => node.classList.remove("show"), 3200);
}

function modal(title, body, eyebrow = "A LITTLE DETAIL", locked = false) {
  $("#modal-eyebrow").textContent = eyebrow;
  $("#modal-title").textContent = title;
  $("#modal-body").innerHTML = body;
  $("#modal-backdrop").hidden = false;
  document.body.classList.add("modal-open");
  $("#modal-close").hidden = locked;
  setTimeout(() => $("#modal-body input:not([type=hidden]), #modal-body textarea, #modal-body select")?.focus(), 30);
}

function closeModal() {
  if (!state.user) return;
  settleDestructiveConfirm(false);
  galleryViewerPhotoId = null;
  $("#modal-backdrop").hidden = true;
  $("#modal-body").innerHTML = "";
  document.body.classList.remove("modal-open");
  $("#modal-close").hidden = false;
}

function showAuthGate(message = "") {
  authGateOpen = true;
  modal("Welcome back", '<form class="modal-form" id="login-form"><p class="muted small">Sign in with the same email and password you already use for Lovers.</p><label class="form-field"><span>Email address</span><input name="email" type="email" autocomplete="username" required placeholder="you@example.com"></label><label class="form-field"><span>Password</span><input name="password" type="password" autocomplete="current-password" required></label><p class="form-error" id="login-error" role="alert">' + esc(message) + '</p><div class="modal-actions"><button class="primary-button" type="submit" id="login-submit">Sign in</button></div></form>', "YOUR PRIVATE SPACE", true);
  $("#modal-close").hidden = true;
}

function setConnectedLabel(connected) {
  const pill = $(".local-pill");
  if (pill) {
    pill.innerHTML = '<span class="status-dot"></span> ' + (connected ? "Private & synced" : "Connecting");
  }
  const footer = $(".app-footer");
  if (footer) {
    const spans = footer.querySelectorAll("span");
    if (spans.length > 1) spans[1].textContent = connected ? "Private shared space · Supabase connected" : "Connecting to your private space";
  }
  const note = $(".local-data-note");
  if (note) {
    note.textContent = connected ? "Your messages sync privately between your two accounts." : "Connect to your account to see your conversation.";
  }
  const storageNote = $(".page-note");
  if (storageNote) storageNote.innerHTML = connected
    ? "<strong>Live storage usage</strong><span>Usage is calculated from the files your two accounts can access in private Supabase storage.</span>"
    : "<strong>Storage not connected</strong><span>Sign in to view the storage used by your two accounts.</span>";
  if (!connected) {
    $("#big-storage-used").innerHTML = "Sign in <small>to view storage usage</small>";
    $("#big-storage-percent").textContent = "—";
    $("#storage-used").textContent = "—";
    $("#storage-percent").textContent = "—";
  }
  const exportHint = $(".export-heading .muted.small");
  if (exportHint) exportHint.textContent = "Your selected shared data and media will be downloaded as a ZIP archive.";
  const exportRangeHint = $(".export-date-row .muted.small");
  if (exportRangeHint) exportRangeHint.textContent = "Leave both dates blank to include all shared records.";
  const privacyHint = $(".privacy-note small");
  if (privacyHint) privacyHint.textContent = "The archive is prepared in your browser from your private Supabase data. Nothing is uploaded or deleted.";
}

function showPage(page) {
  if (!PAGE_META[page]) return;
  state.page = page;
  $(".content")?.classList.toggle("chat-expanded",page === "chat");
  $$(".page").forEach(section => section.classList.toggle("active", section.dataset.page === page));
  $$(".nav-item, .quick-card").forEach(button => {
    if (button.dataset.nav) button.classList.toggle("active", button.dataset.nav === page);
  });
  $("#page-eyebrow").textContent = PAGE_META[page][0];
  $("#page-title").textContent = PAGE_META[page][1];
  $(".sidebar")?.classList.remove("open");
  window.scrollTo({ top:0, behavior:page === "chat" ? "auto" : "smooth" });
  if (page === "chat") {
    refreshChatMessages({forceScroll:true});
  }
  if (page === "storage") refreshStorage();
  if (page === "saved") loadSaved();
}

function setProfileLabels() {
  const myName = state.me?.display_name || state.me?.username || "You";
  const partnerName = state.partner?.display_name || state.partner?.username || "My Partner";
  $(".profile-mini-copy strong") && ($(".profile-mini-copy strong").textContent = myName);
  $(".profile-mini-copy small") && ($(".profile-mini-copy small").textContent = "Connected profile");
  $$(".avatar").forEach(node => {
    if (node.closest(".chat-sidebar") || node.closest(".chat-conversation-head")) {
      node.textContent = partnerName.slice(0, 1).toUpperCase();
    } else if (node.closest(".sidebar") || node.closest(".topbar")) {
      node.textContent = myName.slice(0, 1).toUpperCase();
    }
  });
  $(".conversation-card strong") && ($(".conversation-card strong").textContent = partnerName);
  $(".chat-conversation-head strong") && ($(".chat-conversation-head strong").textContent = partnerName);
  $(".together-label") && ($(".together-label").textContent = myName + " & " + partnerName);
}

async function boot(user) {
  if (!user || bootingUserId === user.id) return;
  bootingUserId = user.id;
  state.user = user;
  try {
    const profileResult = await sb.from("profiles").select(PROFILE_SELECT).eq("id", user.id).maybeSingle();
    if (profileResult.error) throw profileResult.error;
    if (!profileResult.data) throw new Error("This account has no Lovers profile. Check the profiles table before using this account.");
    state.me = profileResult.data;
    if (!state.me.relationship_id) throw new Error("This account is not linked to the shared relationship.");
    const peerResult = await sb.from("profiles").select(PROFILE_SELECT)
      .eq("relationship_id",state.me.relationship_id).neq("id",user.id).maybeSingle();
    if (peerResult.error) throw peerResult.error;
    state.partner = peerResult.data;
    if (!state.partner) throw new Error("The second account has not been linked to this shared space yet.");
    setConnectedLabel(true);
    setProfileLabels();
    await loadAllData();
    wireRealtime();
    await refreshStorage();
    authGateOpen = false;
    $("#modal-backdrop").hidden = true;
    $("#modal-body").innerHTML = "";
    document.body.classList.remove("modal-open");
    $("#modal-close").hidden = false;
    showPage("home");
    renderAll();
    setProfileLabels();
  } catch (error) {
    console.error("Lovers connection failed:", error);
    setConnectedLabel(false);
    state.user = null;
    state.me = null;
    state.partner = null;
    showAuthGate(error.message || "Could not connect to your shared space.");
  } finally {
    bootingUserId = null;
  }
}

async function loadAllData() {
  const jobs = await Promise.all([
    sb.from("relationship_events").select("*").eq("kind","event").order("event_date",{ascending:true}),
    sb.from("relationship_events").select("*").eq("kind","bucket_list").order("created_at",{ascending:true}),
    sb.from("relationship_photo_albums").select("*").order("created_at",{ascending:false}),
    sb.from("relationship_photos").select("*").order("photo_date",{ascending:false}).limit(1000),
    sb.from("relationship_voice_records").select("*").order("voice_date",{ascending:false}).limit(500),
    sb.from("custom_stickers").select("id,owner_id,path,category,created_at")
      .in("owner_id",[state.me.id,state.partner.id]).order("id",{ascending:false}).limit(500),
    loadRecentMessages(),
    sb.from("relationship_notes").select("*").order("updated_at",{ascending:false}),
    loadSaved()
  ]);
  const names = ["calendar","bucket list","albums","gallery","voice library","stickers","chat","notes","saved messages"];
  jobs.forEach((result,index) => {
    if (result?.error) console.warn("Lovers " + names[index] + " could not be loaded:", result.error.message);
  });
  state.events = jobs[0]?.data || [];
  state.tasks = jobs[1]?.data || [];
  state.albums = jobs[2]?.data || [];
  state.photos = jobs[3]?.data || [];
  state.voices = jobs[4]?.data || [];
  state.stickers = jobs[5]?.data || [];
  state.messages = jobs[6]?.data || [];
  state.notes = jobs[7]?.data || [];
  state.saved = jobs[8]?.data || [];
  if (state.messages.length) {
    const ids = state.messages.map(row => row.id);
    const reactions = await sb.from("reactions").select("message_id,user_id,emoji").in("message_id", ids);
    state.reactions = reactions.data || [];
  }
  const count = await sb.from("messages").select("id",{count:"exact",head:true})
    .or(messageFilter()).is("deleted_at",null);
  state.messageCount = count.count ?? state.messages.length;
}

function messageFilter() {
  return "and(sender_id.eq." + state.me.id + ",receiver_id.eq." + state.partner.id + "),and(sender_id.eq." + state.partner.id + ",receiver_id.eq." + state.me.id + ")";
}

async function loadRecentMessages() {
  const result = await sb.from("messages").select("*").or(messageFilter()).is("deleted_at",null)
    .order("created_at",{ascending:false}).order("id",{ascending:false}).limit(100);
  return { data:(result.data || []).reverse(), error:result.error };
}

async function refreshChatMessages(options = {}) {
  const forceScroll = options.forceScroll === true;
  if (!state.user || !state.me || !state.partner) return;
  if (chatRefreshInFlight) {
    if (forceScroll) {
      chatForceScrollPending = true;
      lockChatTopPagination();
    }
    return;
  }

  if (forceScroll) lockChatTopPagination();
  chatRefreshInFlight = true;
  const panel = $("#chat-messages");
  const previousScrollTop = panel?.scrollTop || 0;
  const wasNearBottom = !panel ||
    panel.scrollHeight - panel.scrollTop - panel.clientHeight < 160;

  try {
    const result = await loadRecentMessages();
    if (result.error) {
      console.error("Chat refresh failed:",result.error);
      if (forceScroll) toast("Chat could not refresh: " + result.error.message);
      return;
    }

    const latest = result.data || [];
    const firstRecentId = latest.length ? Number(latest[0].id) : Infinity;
    const olderHistory = latest.length
      ? state.messages.filter(message => Number(message.id) < firstRecentId)
      : [];
    const merged = new Map();
    olderHistory.forEach(message => merged.set(String(message.id),message));
    latest.forEach(message => merged.set(String(message.id),message));
    const nextMessages = [...merged.values()].sort((a,b) =>
      new Date(a.created_at).getTime() - new Date(b.created_at).getTime() ||
      Number(a.id) - Number(b.id)
    );

    const signature = rows => rows.map(message => [
      message.id,message.created_at,message.deleted_at || "",message.kind || "",
      message.body || "",message.image_path || ""
    ].join("~")).join("|");
    const messagesChanged = signature(state.messages) !== signature(nextMessages);
    state.messages = nextMessages;
    state.hasOlderMessages = latest.length === 100;

    const ids = state.messages.map(message => message.id);
    let reactionsChanged = false;
    if (ids.length) {
      const reactions = await sb.from("reactions")
        .select("message_id,user_id,emoji").in("message_id",ids);
      if (!reactions.error) {
        const nextReactions = reactions.data || [];
        reactionsChanged = JSON.stringify(state.reactions) !== JSON.stringify(nextReactions);
        state.reactions = nextReactions;
      } else {
        console.warn("Chat reactions could not be refreshed:",reactions.error.message);
      }
    } else {
      reactionsChanged = state.reactions.length > 0;
      state.reactions = [];
    }

    if (messagesChanged || reactionsChanged) {
      if (messagesChanged) await refreshCounts();
      await renderChat($("#chat-filter")?.value || "");
      if (forceScroll || chatForceScrollPending || (messagesChanged && wasNearBottom)) {
        scrollChatToBottom();
      } else if (panel && state.page === "chat") {
        panel.scrollTop = previousScrollTop;
      }
    } else if (forceScroll || chatForceScrollPending) {
      scrollChatToBottom();
    }
  } catch (error) {
    console.error("Chat refresh failed:",error);
    if (forceScroll) toast("Chat could not refresh. Please try again.");
  } finally {
    chatRefreshInFlight = false;
    if (chatForceScrollPending && state.page === "chat") {
      chatForceScrollPending = false;
      scrollChatToBottom();
    } else if (forceScroll) {
      const mobile = window.matchMedia?.("(max-width: 700px)").matches;
      releaseChatTopPaginationSoon(mobile ? 1400 : 900);
    }
  }
}

function syncOpenChat() {
  if (!state.user || state.page !== "chat" || document.visibilityState !== "visible") return;
  refreshChatMessages();
}

function startChatPolling() {
  if (chatPollingTimer) window.clearInterval(chatPollingTimer);
  chatPollingTimer = window.setInterval(syncOpenChat,5000);
}

async function loadSaved() {
  if (!state.user) return { data:[], error:null };
  const result = await sb.rpc("get_my_saved_messages");
  if (result.error) console.warn("Saved messages could not be loaded:", result.error.message);
  state.saved = result.data || [];
  if (state.page === "saved") renderSaved();
  return result;
}

function wireRealtime() {
  if (state.channel) sb.removeChannel(state.channel);
  state.channel = sb.channel("lovers3-" + state.me.id);
  ["relationship_events","relationship_photos","relationship_photo_albums","relationship_voice_records","relationship_notes","custom_stickers","messages","reactions"].forEach(table => {
    state.channel.on("postgres_changes",{ event:"*", schema:"public", table }, async payload => {
      if (table === "messages") {
        if (payload.eventType === "UPDATE" && payload.new?.deleted_at &&
          (payload.new.sender_id === state.me.id || payload.new.receiver_id === state.me.id)) {
          const previousLength = state.messages.length;
          state.messages = state.messages.filter(message => String(message.id) !== String(payload.new.id));
          state.reactions = state.reactions.filter(reaction => String(reaction.message_id) !== String(payload.new.id));
          if (state.messages.length !== previousLength) {
            state.messageCount = Math.max(0,state.messageCount - 1);
            await renderChat();
            renderHome();
          }
          return;
        }
        if (payload.eventType === "UPDATE") {
          await loadSaved();
          return;
        }
        if (payload.eventType === "INSERT" && payload.new && (
          payload.new.sender_id === state.me.id || payload.new.receiver_id === state.me.id
        )) {
          const panel = $("#chat-messages");
          const wasNearBottom = !panel ||
            panel.scrollHeight - panel.scrollTop - panel.clientHeight < 160;
          const incoming = payload.new;
          if (!state.messages.some(message => String(message.id) === String(incoming.id))) {
            state.messages.push(incoming);
            state.messages.sort((a,b) =>
              new Date(a.created_at).getTime() - new Date(b.created_at).getTime() ||
              Number(a.id) - Number(b.id)
            );
            state.messageCount += 1;
            await renderChat($("#chat-filter")?.value || "");
            if (state.page === "chat" && wasNearBottom) scrollChatToBottom();
            renderHome();
          }
          if (incoming.receiver_id === state.me.id) {
            await sb.from("messages").update({read_at:new Date().toISOString()}).eq("id",incoming.id);
          }
        }
        return;
      }
      if (table === "reactions") {
        const ids = state.messages.map(m => m.id);
        if (ids.length) {
          const r = await sb.from("reactions").select("message_id,user_id,emoji").in("message_id",ids);
          state.reactions = r.data || [];
          await renderChat();
        }
        return;
      }
      await refreshTable(table);
    });
  });
  state.channel.subscribe((status,error) => {
    if (status === "SUBSCRIBED") {
      console.info("Lovers chat realtime connected.");
    } else if (status === "CHANNEL_ERROR" || status === "TIMED_OUT") {
      console.warn("Lovers realtime subscription status:",status,error);
    }
  });
  startChatPolling();
}

async function refreshTable(table) {
  if (table === "relationship_events") {
    const [events,bucketItems] = await Promise.all([
      sb.from(table).select("*").eq("kind","event").order("event_date"),
      sb.from(table).select("*").eq("kind","bucket_list").order("created_at")
    ]);
    if (events.error) console.warn("Calendar refresh failed:",events.error.message);
    if (bucketItems.error) console.warn("Bucket-list refresh failed:",bucketItems.error.message);
    state.events = events.data || [];
    state.tasks = bucketItems.data || [];
  } else if (table === "relationship_photos") {
    const r = await sb.from(table).select("*").order("photo_date",{ascending:false}).limit(1000);
    state.photos = r.data || [];
  } else if (table === "relationship_photo_albums") {
    const r = await sb.from(table).select("*").order("created_at",{ascending:false});
    state.albums = r.data || [];
  } else if (table === "relationship_voice_records") {
    const r = await sb.from(table).select("*").order("voice_date",{ascending:false});
    state.voices = r.data || [];
  } else if (table === "relationship_notes") {
    const r = await sb.from(table).select("*").order("updated_at",{ascending:false});
    state.notes = r.data || [];
  } else if (table === "custom_stickers") {
    const r = await sb.from(table).select("id,owner_id,path,category,created_at")
      .in("owner_id",[state.me.id,state.partner.id]).order("id",{ascending:false});
    state.stickers = r.data || [];
  }
  renderAll();
  if (table === "relationship_photos" || table === "relationship_voice_records") await refreshStorage();
}

function renderAll() {
  renderHome();
  renderCalendar();
  renderBucket();
  renderGallery();
  renderVoices();
  renderStickers();
  renderChat();
  renderSaved();
  renderNotes();
}

function eventPink(event) {
  const color = String(event.color || "").toLowerCase();
  return color === "pink" || color.includes("ff2a9d") || color.includes("e99ac0") || color.includes("d77ca9");
}

function eventsForDate(key) {
  const parts = key.split("-").map(Number);
  return state.events.filter(event => {
    if (String(event.event_date).slice(0,10) === key) return true;
    if (!event.repeat_yearly || !event.event_date) return false;
    const d = new Date(String(event.event_date).slice(0,10) + "T12:00:00");
    return d.getMonth() + 1 === parts[1] && d.getDate() === parts[2] && parts[0] >= d.getFullYear();
  });
}

function renderHome() {
  const now = new Date();
  $("#today-label").textContent = now.toLocaleDateString(undefined,{weekday:"long",day:"numeric",month:"long",year:"numeric"});
  let total = Math.max(0,Math.floor((now - START_DATE) / 1000));
  const days = Math.floor(total / 86400); total %= 86400;
  const hours = Math.floor(total / 3600); total %= 3600;
  const minutes = Math.floor(total / 60); const seconds = total % 60;
  $("#timer-days").textContent = String(days);
  $("#timer-hours").textContent = String(hours).padStart(2,"0");
  $("#timer-minutes").textContent = String(minutes).padStart(2,"0");
  $("#timer-seconds").textContent = String(seconds).padStart(2,"0");
  const upcoming = state.events.map(event => {
    let d = new Date(String(event.event_date).slice(0,10) + "T12:00:00");
    if (event.repeat_yearly && d < now) {
      d = new Date(now.getFullYear(),d.getMonth(),d.getDate(),12);
      if (d < now) d.setFullYear(d.getFullYear() + 1);
    }
    return { event:event, next:d };
  }).filter(x => x.next >= new Date(now.getFullYear(),now.getMonth(),now.getDate()))
    .sort((a,b) => a.next - b.next).slice(0,3);
  $("#upcoming-events").innerHTML = upcoming.length ? upcoming.map(x =>
    '<div class="upcoming-item"><div class="date-badge ' + (eventPink(x.event) ? "pink" : "") + '"><strong>' + x.next.getDate() + '</strong><small>' + esc(x.next.toLocaleDateString(undefined,{month:"short"})) + '</small></div><div><strong>' + esc(x.event.title) + '</strong><small>' + x.next.toLocaleDateString(undefined,{weekday:"long",year:"numeric"}) + '</small></div></div>'
  ).join("") : '<p class="muted small">No dates coming up yet.</p>';
  const open = state.tasks.filter(item => !item.done).slice(0,3);
  $("#home-bucket-list").innerHTML = open.map(item =>
    '<div class="bucket-preview-item"><input class="bucket-check" type="checkbox" data-bucket-check="' + esc(item.id) + '"><span><strong>' + esc(item.title) + '</strong><small>A little plan for another day</small></span></div>'
  ).join("") || '<p class="muted small">Your list is all caught up.</p>';
  $("#stat-photos").textContent = state.photos.length;
  $("#stat-messages").textContent = Number(state.messageCount || state.messages.length).toLocaleString();
  $("#stat-voices").textContent = state.voices.length;
  $("#stat-events").textContent = state.events.length;
  $("#storage-used").textContent = bytesText(state.storageBytes);
  const stored = state.storageBreakdown || {photos:0,videos:0,voices:0,other:0};
  const tracked = stored.photos + stored.videos + stored.voices + stored.other;
  const galleryShare = tracked > 0 ? Math.round((stored.photos + stored.videos) / tracked * 100) : 0;
  const otherShare = tracked > 0 ? 100 - galleryShare : 0;
  const distribution = tracked > 0
    ? "conic-gradient(var(--blue) 0 " + galleryShare + "%, var(--pink) " + galleryShare + "% 100%)"
    : "conic-gradient(var(--line) 0 100%)";
  const ring = $("#storage-ring");
  if (ring) ring.style.background = distribution;
  $("#storage-percent").textContent = state.user ? "LIVE" : "—";
  const homeBar = $("#storage-bar");
  if (homeBar) {
    homeBar.style.width = tracked > 0 ? "100%" : "0%";
    homeBar.style.background = tracked > 0
      ? "linear-gradient(90deg,var(--blue) 0 " + galleryShare + "%,var(--pink) " + galleryShare + "% 100%)"
      : "linear-gradient(90deg,var(--line),var(--line))";
  }
  const galleryShareLabel = $("#storage-gallery-share");
  const otherShareLabel = $("#storage-other-share");
  if (galleryShareLabel) galleryShareLabel.textContent = galleryShare + "%";
  if (otherShareLabel) otherShareLabel.textContent = otherShare + "%";
  const adjacent = $(".storage-info > span");
  if (adjacent) adjacent.textContent = "stored in private buckets";
}

function renderCalendar() {
  const year = state.month.getFullYear(), month = state.month.getMonth();
  $("#calendar-month").textContent = state.month.toLocaleDateString(undefined,{month:"long",year:"numeric"});
  const first = new Date(year,month,1);
  const offset = (first.getDay() + 6) % 7;
  const start = new Date(year,month,1-offset);
  const today = dateISO(new Date());
  const days = [];
  for (let i=0;i<42;i++) {
    const d = new Date(start); d.setDate(start.getDate()+i);
    const key = dateISO(d);
    const items = eventsForDate(key);
    days.push('<button class="calendar-day ' + (d.getMonth() !== month ? "outside " : "") + (key === state.selectedDate ? "selected " : "") + (key === today ? "today" : "") + '" data-calendar-date="' + key + '"><span class="day-number">' + d.getDate() + '</span><span class="day-dots">' + items.slice(0,3).map(e => '<i class="' + (eventPink(e) ? "pink" : "") + '"></i>').join("") + '</span></button>');
  }
  $("#calendar-days").innerHTML = days.join("");
  renderSelectedDay();
}

function renderSelectedDay() {
  const d = new Date(state.selectedDate + "T12:00:00");
  $("#selected-date-title").textContent = d.toLocaleDateString(undefined,{day:"numeric",month:"long"});
  $("#selected-date-subtitle").textContent = d.toLocaleDateString(undefined,{weekday:"long",year:"numeric"});
  const events = eventsForDate(state.selectedDate);
  $("#calendar-event-list").innerHTML = events.length ? events.map(event =>
    '<div class="event-card"><span class="event-stripe ' + (eventPink(event) ? "pink" : "") + '"></span><div><strong>' + esc(event.title) + '</strong><small>' + esc(event.description || "A date to remember") + (event.repeat_yearly ? " · Every year" : "") + '</small></div><button class="event-delete" data-delete-event="' + esc(event.id) + '" title="Remove date">×</button></div>'
  ).join("") : '<p class="muted small">No dates on this day.</p>';
}

function renderBucket() {
  const open = state.tasks.filter(x => !x.done), done = state.tasks.filter(x => x.done);
  $("#bucket-open-label").textContent = open.length + (open.length === 1 ? " idea" : " ideas");
  $("#bucket-complete-label").textContent = done.length + (done.length === 1 ? " memory" : " memories");
  $("#bucket-done-count").textContent = done.length;
  $("#bucket-total-count").textContent = state.tasks.length;
  $("#bucket-progress-fill").style.width = (state.tasks.length ? (done.length / state.tasks.length * 100) : 0) + "%";
  $("#bucket-progress-caption").textContent = done.length ? "Look at all the things you have done." : "One little thing at a time.";
  const row = item => '<div class="bucket-row ' + (item.done ? "completed" : "") + '"><input type="checkbox" data-bucket-check="' + esc(item.id) + '" ' + (item.done ? "checked" : "") + ' aria-label="Mark complete"><span>' + esc(item.title) + '</span><small>' + (item.done ? "Done together" : "One day") + '</small><button class="row-delete" data-delete-bucket="' + esc(item.id) + '" aria-label="Delete idea">×</button></div>';
  $("#bucket-open-list").innerHTML = open.map(row).join("") || '<p class="muted small">Nothing on the list. Add a new idea whenever one comes up.</p>';
  $("#bucket-complete-list").innerHTML = done.map(row).join("") || '<p class="muted small">The first memory is waiting to happen.</p>';
}

function albumCover(album) {
  const name = String(album.name || "").toLowerCase();
  if (name.includes("trip") || name.includes("travel")) return "cover-trips";
  if (name.includes("birth") || name.includes("celebrat")) return "cover-birthdays";
  return "cover-everyday";
}

function returnToAlbumOverview() {
  state.activeAlbumId = null;
  $("#gallery-album-view").hidden = false;
  $("#gallery-detail-view").hidden = true;
  $("#gallery-heading").textContent = "Our gallery";
  $("#gallery-subtitle").textContent = "Organised into albums, so the good moments are easy to find.";
  renderGallery();
}

function renderGallery() {
  $("#gallery-total-label").textContent = state.albums.length + " albums · " + state.photos.length + " memories";
  const list = state.albums.filter(album => state.galleryFilter !== "recent" || state.photos.some(p => p.album_id === album.id));
  $("#album-grid").innerHTML = list.map(album => {
    const photos = state.photos.filter(p => p.album_id === album.id).sort((a,b) => String(b.photo_date).localeCompare(String(a.photo_date)));
    const first = photos[0];
    return '<article class="album-card" data-open-album="' + esc(album.id) + '" tabindex="0" role="button"><div class="album-cover ' + albumCover(album) + '">' +
      (first ? '<span class="cover-mark">♡</span>' : '<span class="cover-mark">✦</span>') +
      '</div><div class="album-content"><strong>' + esc(album.name) + '</strong><p>' + esc(album.description || "A collection of memories") + '</p><div class="album-meta"><span>' + photos.length + (photos.length === 1 ? " memory" : " memories") + '</span><span>' + dateText(album.created_at) + '</span></div></div></article>';
  }).join("") || '<p class="muted small">Create your first album to get started.</p>';
  if (state.activeAlbumId) renderAlbumDetail();
}

async function uploadStorageObject(bucket,path,file,options = {}) {
  const contentType = options.contentType || file.type || "application/octet-stream";
  const cacheControl = options.cacheControl || "3600";
  const simpleUpload = () => sb.storage.from(bucket).upload(path,file,{
    upsert:false,contentType,cacheControl
  });
  if (file.size <= 6 * 1024 * 1024) return simpleUpload();
  try {
    const sessionResult = await sb.auth.getSession();
    if (sessionResult.error) throw sessionResult.error;
    const accessToken = sessionResult.data.session?.access_token;
    if (!accessToken) throw new Error("Your session expired. Sign in again to upload this file.");
    const projectMatch = SUPABASE_URL.match(/^https:\/\/([^.]+)\.supabase\.co/);
    if (!projectMatch) throw new Error("The storage endpoint could not be prepared.");
    const endpoint = "https://" + projectMatch[1] + ".storage.supabase.co/storage/v1/upload/resumable";
    const { Upload } = await import("https://esm.sh/tus-js-client@4.3.1");
    await new Promise((resolve,reject) => {
      const upload = new Upload(file,{
        endpoint,
        retryDelays:[0,3000,5000,10000,20000],
        headers:{authorization:"Bearer " + accessToken,apikey:SUPABASE_KEY},
        metadata:{bucketName:bucket,objectName:path,contentType,cacheControl},
        uploadDataDuringCreation:true,
        removeFingerprintOnSuccess:true,
        chunkSize:6 * 1024 * 1024,
        onError:reject,
        onSuccess:resolve
      });
      upload.start();
    });
    return {data:{path},error:null};
  } catch(error) {
    return {data:null,error};
  }
}

async function signedUrl(bucket,path) {
  if (!path) return "";
  const key = bucket + ":" + path;
  const cached = state.mediaUrls.get(key);
  if (cached && cached.expires > Date.now() + 30000) return cached.url;
  const result = await sb.storage.from(bucket).createSignedUrl(path,3600);
  if (result.error) {
    console.warn("Unable to create a private media link:", result.error.message);
    return "";
  }
  state.mediaUrls.set(key,{url:result.data.signedUrl,expires:Date.now()+3500000});
  return result.data.signedUrl;
}

async function renderAlbumDetail() {
  const album = state.albums.find(x => x.id === state.activeAlbumId);
  if (!album) {
    state.activeAlbumId = null;
    $("#gallery-album-view").hidden = false;
    $("#gallery-detail-view").hidden = true;
    return;
  }
  $("#gallery-album-view").hidden = true;
  $("#gallery-detail-view").hidden = false;
  $("#album-detail-title").textContent = album.name;
  $("#album-detail-description").textContent = album.description || "";
  $("#edit-album").disabled = album.created_by !== state.me.id;
  const photos = state.photos.filter(p => p.album_id === album.id).sort((a,b) => String(b.photo_date).localeCompare(String(a.photo_date)));
  $("#photo-grid").hidden = photos.length === 0;
  $("#empty-album").hidden = photos.length !== 0;
  $("#photo-grid").innerHTML = photos.map(photo =>
    '<article class="photo-card" data-open-photo="' + esc(photo.id) + '" tabindex="0" role="button" aria-label="' + (photo.media_type === "video" ? "Watch video" : "View photo") + '">' +
      '<div class="photo-art" id="photo-art-' + esc(photo.id) + '">' + (photo.media_type === "video" ? "▶" : "✦") + '</div>' +
      '<div class="photo-card-info"><span>' + esc(photo.caption || dateText(photo.photo_date)) + '</span>' +
      '<button data-delete-photo="' + esc(photo.id) + '" title="Remove memory" aria-label="Remove memory" ' + (photo.uploaded_by === state.me.id ? "" : "disabled") + '>×</button></div></article>'
  ).join("");
  for (const photo of photos) {
    const path = photo.thumbnail_path || photo.storage_path;
    const url = await signedUrl(BUCKETS.gallery,path);
    const art = $("#photo-art-" + CSS.escape(String(photo.id)));
    if (!url || !art) continue;
    if (photo.media_type === "video") {
      if (photo.thumbnail_path) art.innerHTML = '<img src="' + esc(url) + '" alt="Video preview" loading="lazy"><span class="video-play-mark">▶</span>';
      else art.innerHTML = '<span class="video-fallback-mark">▶</span>';
    } else {
      art.innerHTML = '<img src="' + esc(url) + '" alt="' + esc(photo.caption || "Shared memory") + '" loading="lazy">';
    }
  }
}

function formatDuration(seconds) {
  const n = Number(seconds || 0);
  if (!n) return "Audio recording";
  return Math.floor(n / 60) + ":" + String(n % 60).padStart(2,"0");
}

function renderVoices() {
  const groups = {
    husband:state.voices.filter(v => v.voice_owner === "husband"),
    princess:state.voices.filter(v => v.voice_owner === "princess"),
    other:state.voices.filter(v => !v.voice_owner)
  };
  $("#husband-voice-count").textContent = groups.husband.length;
  $("#princess-voice-count").textContent = groups.princess.length;
  const legacyVoiceCounter = $("#voice-storage-count");
  if (legacyVoiceCounter) legacyVoiceCounter.textContent = state.voices.length + " items";
  $("#unassigned-panel").hidden = groups.other.length === 0;
  const row = voice => '<div class="voice-item"><button class="voice-play" data-play-voice="' + esc(voice.id) + '" aria-label="Play recording">▶</button><div class="voice-item-copy"><strong>' + esc(voice.title) + '</strong><small>' + dateText(voice.voice_date) + " · " + esc(formatDuration(voice.duration_seconds)) + '</small></div><div class="voice-actions"><button data-change-voice="' + esc(voice.id) + '" title="Change collection">↔</button><button data-delete-voice="' + esc(voice.id) + '" title="Delete recording" ' + (voice.uploaded_by === state.me.id ? "" : "disabled") + '>×</button></div></div>';
  $("#husband-voice-list").innerHTML = groups.husband.map(row).join("") || '<p class="muted small">No recordings in this collection yet.</p>';
  $("#princess-voice-list").innerHTML = groups.princess.map(row).join("") || '<p class="muted small">No recordings in this collection yet.</p>';
  $("#unassigned-voice-list").innerHTML = groups.other.map(row).join("");
}

async function renderStickers() {
  const names = {husband:"The husband",wife:"The wife",us:"Us",other:"Other"};
  const list = state.stickers.filter(x => state.stickerFilter === "all" || x.category === state.stickerFilter);
  $("#sticker-grid").innerHTML = list.map(sticker =>
    '<article class="sticker-card"><div class="sticker-art" id="sticker-art-' + esc(sticker.id) + '">✦</div><small>' + esc(names[sticker.category] || "Other") + '</small><button data-delete-sticker="' + esc(sticker.id) + '" ' + (sticker.owner_id === state.me.id ? "" : "disabled") + '>Remove</button></article>'
  ).join("") || '<div class="empty-state"><div class="empty-icon">✳</div><strong>No stickers in this section</strong><p>Add a sticker and choose its collection.</p></div>';
  for (const sticker of list) {
    const url = await signedUrl(BUCKETS.profile,sticker.path);
    const art = $("#sticker-art-" + CSS.escape(String(sticker.id)));
    if (url && art) art.innerHTML = '<img src="' + url + '" alt="Saved sticker" loading="lazy">';
  }
}

function scrollChatToBottom() {
  const panel = $("#chat-messages");
  if (!panel) return;
  lockChatTopPagination();
  const scrollToLatest = () => {
    if (!panel.isConnected) return;
    const bottom = Math.max(0,panel.scrollHeight - panel.clientHeight);
    panel.scrollTop = bottom;
    if (typeof panel.scrollTo === "function") {
      panel.scrollTo({top:bottom,left:0,behavior:"auto"});
    }
  };
  scrollToLatest();
  requestAnimationFrame(() => {
    scrollToLatest();
    requestAnimationFrame(scrollToLatest);
  });
  const mobile = window.matchMedia?.("(max-width: 700px)").matches;
  const retries = mobile ? [80,180,350,650,950] : [180];
  retries.forEach(delay => window.setTimeout(scrollToLatest,delay));
  panel.querySelectorAll("img").forEach(image => {
    if (!image.complete) {
      image.addEventListener("load",() => {
        const stillAtBottom = panel.scrollHeight - panel.scrollTop - panel.clientHeight < 160;
        if (chatTopScrollLocked || stillAtBottom) scrollToLatest();
      },{once:true});
    }
  });
  releaseChatTopPaginationSoon(mobile ? 1200 : 900);
}

function currentReaction(messageId) {
  return state.reactions.find(r => String(r.message_id) === String(messageId) && r.user_id === state.me.id);
}
function isSaved(messageId) {
  return state.saved.some(row => String(row.message_id) === String(messageId));
}


function quickReactionStorageKey() {
  return "lovers3:quick-reactions:" + (state.me?.id || "guest");
}

function getQuickReactionIds() {
  try {
    const stored = JSON.parse(localStorage.getItem(quickReactionStorageKey()) || "null");
    if (!Array.isArray(stored)) return [...DEFAULT_QUICK_REACTIONS];
    return [...new Set(stored.filter(id => REACTION_CATALOG.some(item => item.id === id)))].slice(0,5);
  } catch {
    return [...DEFAULT_QUICK_REACTIONS];
  }
}

function saveQuickReactionIds(ids) {
  try {
    localStorage.setItem(quickReactionStorageKey(),JSON.stringify(ids.slice(0,5)));
  } catch {
    toast("Quick reactions could not be saved on this device.");
  }
}

function reactionValue(id) {
  return ":" + id + ":";
}

function reactionAsset(id) {
  return REACTION_CATALOG.find(item => item.id === id);
}

function reactionImage(id,extraClass = "") {
  const item = reactionAsset(id);
  if (!item) return esc(reactionValue(id));
  return '<span class="' + extraClass + '" role="img" aria-label="' + esc(item.emoji) + '">' + item.emoji + '</span>';
}

function positionMessageContextMenu(menu,x,y) {
  const rect = menu.getBoundingClientRect();
  menu.style.left = Math.max(8,Math.min(Number(x)||8,window.innerWidth-rect.width-8)) + "px";
  menu.style.top = Math.max(8,Math.min(Number(y)||8,window.innerHeight-rect.height-8)) + "px";
}

function renderQuickReactionRow(menu) {
  const row = menu.querySelector(".chat-reaction-quick-row");
  if (!row) return;
  const messageId = menu.dataset.messageId;
  const selected = currentReaction(messageId)?.emoji || "";
  const favorites = getQuickReactionIds();
  const buttons = Array.from({length:5},(_,index) => {
    const item = REACTION_CATALOG.find(reaction => reaction.id === favorites[index]);
    if (!item) {
      return '<button type="button" class="reaction-quick-empty" data-open-reaction-browser aria-label="Browse reactions">＋</button>';
    }
    return '<button type="button" class="reaction-choice' +
      (selected === reactionValue(item.id) ? " selected" : "") +
      '" data-reaction-id="' + item.id + '" data-message-emoji="' + reactionValue(item.id) +
      '" aria-label="React with emoji" title="React">' +
      reactionImage(item.id) + '</button>';
  }).join("");
  row.innerHTML = buttons +
    '<button type="button" class="reaction-quick-browse" data-open-reaction-browser aria-label="Browse all reactions" title="Browse all reactions">＋</button>';
}

function renderReactionBrowser(menu) {
  const browser = menu.querySelector(".chat-reaction-browser");
  if (!browser) return;
  browser.hidden = false;
  const selected = currentReaction(menu.dataset.messageId)?.emoji || "";
  const items = REACTION_CATALOG.map(item =>
    '<button type="button" class="reaction-choice reaction-browser-choice' +
    (selected === reactionValue(item.id) ? " selected" : "") +
    '" data-reaction-id="' + item.id + '" data-message-emoji="' + reactionValue(item.id) +
    '" aria-label="React with emoji">' + reactionImage(item.id) + '</button>'
  ).join("");
  browser.innerHTML = '<div class="reaction-browser-grid">' + items + '</div>';
}
function toggleQuickReaction(id,menu) {
  if (!reactionAsset(id)) return;
  const favorites = getQuickReactionIds();
  if (favorites.includes(id)) {
    saveQuickReactionIds(favorites.filter(item => item !== id));
    toast("Removed from quick reactions.");
  } else {
    if (favorites.length >= 5) {
      toast("Your five quick reaction slots are full. Remove one first.");
      return;
    }
    saveQuickReactionIds([...favorites,id]);
    toast("Added to quick reactions.");
  }
  renderQuickReactionRow(menu);
}

function closeMessageContextMenu() {
  $("#chat-context-menu")?.remove();
  clearTimeout(reactionHoldTimer);
  reactionHoldOrigin = null;
}

function showMessageContextMenu(messageId,x,y) {
  const message = state.messages.find(row => String(row.id) === String(messageId));
  if (!message) return;
  closeMessageContextMenu();

  const menu = document.createElement("div");
  menu.id = "chat-context-menu";
  menu.className = "chat-context-menu";
  menu.dataset.messageId = String(messageId);
  const actions = [
    '<button type="button" data-message-menu-action="save"><span>♡</span><span>' +
      (isSaved(messageId) ? "Remove from saved" : "Save") + '</span></button>'
  ];
  if (message.kind === "image") actions.push('<button type="button" data-message-menu-action="save-photo"><span>▧</span><span>Save to gallery</span></button>');
  if (message.kind === "audio") actions.push('<button type="button" data-message-menu-action="save-voice"><span>♫</span><span>Save to voice library</span></button>');
  if (message.sender_id === state.me.id) actions.push('<div class="chat-context-divider"></div><button type="button" class="danger-action" data-message-menu-action="unsend"><span>↶</span><span>Unsend</span></button>');
  menu.innerHTML =
    '<div class="chat-reaction-section"><div class="reaction-section-title">React</div>' +
    '<div class="chat-reaction-quick-row"></div><div class="chat-reaction-browser" hidden></div></div>' +
    '<div class="chat-context-divider"></div>' + actions.join("");
  document.body.appendChild(menu);
  renderQuickReactionRow(menu);
  positionMessageContextMenu(menu,x,y);

  menu.addEventListener("click",async event => {
    if (suppressReactionClick && event.target.closest("[data-reaction-id]")) {
      event.preventDefault();
      event.stopPropagation();
      suppressReactionClick = false;
      return;
    }
    const browse = event.target.closest("[data-open-reaction-browser]");
    if (browse) {
      const browser = menu.querySelector(".chat-reaction-browser");
      if (browser.hidden) renderReactionBrowser(menu);
      else browser.hidden = true;
      positionMessageContextMenu(menu,x,y);
      return;
    }
    const reactionButton = event.target.closest("[data-message-emoji]");
    const actionButton = event.target.closest("[data-message-menu-action]");
    if (!reactionButton && !actionButton) return;
    const emoji = reactionButton?.dataset.messageEmoji;
    const action = actionButton?.dataset.messageMenuAction;
    closeMessageContextMenu();
    try {
      if (emoji) await setMessageReaction(messageId,emoji);
      else if (action === "save") await saveMessage(messageId);
      else if (action === "save-photo") await copyChatPhotoToGallery(messageId);
      else if (action === "save-voice") await copyChatVoiceToLibrary(messageId);
      else if (action === "unsend" && window.confirm("Unsend this message for both of you?")) await unsendMessage(messageId);
    } catch (error) {
      console.error("Message action failed:",error);
      toast(error.message || "That message action could not be completed.");
    }
  });

  menu.addEventListener("contextmenu",event => {
    const choice = event.target.closest("[data-reaction-id]");
    if (!choice) return;
    event.preventDefault();
    toggleQuickReaction(choice.dataset.reactionId,menu);
  });
  menu.addEventListener("pointerdown",event => {
    const choice = event.target.closest("[data-reaction-id]");
    if (!choice || event.pointerType === "mouse" || event.button !== 0) return;
    clearTimeout(reactionHoldTimer);
    reactionHoldOrigin = {id:choice.dataset.reactionId};
    reactionHoldTimer = window.setTimeout(() => {
      suppressReactionClick = true;
      window.setTimeout(() => { suppressReactionClick = false; },1200);
      toggleQuickReaction(reactionHoldOrigin.id,menu);
    },560);
  });
  menu.addEventListener("pointermove",event => {
    if (!reactionHoldOrigin) return;
    const choice = event.target.closest("[data-reaction-id]");
    if (!choice || choice.dataset.reactionId !== reactionHoldOrigin.id) {
      clearTimeout(reactionHoldTimer);
      reactionHoldOrigin = null;
    }
  },{passive:true});
  const finishReactionHold = () => {
    clearTimeout(reactionHoldTimer);
    reactionHoldOrigin = null;
  };
  menu.addEventListener("pointerup",finishReactionHold);
  menu.addEventListener("pointercancel",finishReactionHold);
}

async function openChatImage(messageId) {
  const message = state.messages.find(row => String(row.id) === String(messageId));
  if (!message?.image_path || message.kind !== "image") return;
  const url = await signedUrl(BUCKETS.chat, message.image_path);
  if (!url) {
    toast("This photo could not be opened.");
    return;
  }
  modal("Shared photo", '<div class="chat-lightbox"><img src="' + esc(url) + '" alt="Shared photo"></div>', "A MEMORY FROM YOUR CHAT");
}

async function unsendMessage(messageId) {
  const message = state.messages.find(row => String(row.id) === String(messageId));
  if (!message || message.sender_id !== state.me.id) throw new Error("You can only unsend your own messages.");
  if (message.deleted_at) return;

  const deletedAt = new Date().toISOString();
  const result = await sb.from("messages")
    .update({deleted_at:deletedAt})
    .eq("id",messageId)
    .eq("sender_id",state.me.id)
    .is("deleted_at",null)
    .select("id")
    .maybeSingle();
  if (result.error) throw result.error;
  if (!result.data) throw new Error("The message could not be unsent. Refresh the chat and try again.");

  state.messages = state.messages.filter(row => String(row.id) !== String(messageId));
  state.reactions = state.reactions.filter(row => String(row.message_id) !== String(messageId));
  state.saved = state.saved.map(row => String(row.message_id) === String(messageId)
    ? {...row,message:{...(row.message || {}),deleted_at:deletedAt}}
    : row);
  state.messageCount = Math.max(0,state.messageCount - 1);
  await renderChat();
  if (state.page === "saved") renderSaved();
  renderHome();
  toast("Message unsent.");
}

async function renderChat(filter = "") {
  const rows = [...state.messages]
    .filter(message => !message.deleted_at)
    .sort((a,b) => new Date(a.created_at).getTime() - new Date(b.created_at).getTime() || Number(a.id) - Number(b.id))
    .filter(message => !filter || String(message.body || "").toLowerCase().includes(filter.toLowerCase()));

  $("#chat-messages").innerHTML = rows.map(message => {
    const mine = message.sender_id === state.me.id;
    const isImage = message.kind === "image";
    const isAudio = message.kind === "audio";
    const isSticker = message.kind === "sticker";
    const mediaClass = isImage ? " chat-image-message" : isSticker ? " chat-sticker-message" : "";
    const media = isImage
      ? '<div class="chat-image-preview" data-message-media="' + esc(message.id) + '"></div>'
      : isSticker
        ? '<div class="chat-image-preview chat-sticker-preview" data-message-media="' + esc(message.id) + '">✳</div>'
        : isAudio
          ? '<div class="chat-audio-preview" data-message-media="' + esc(message.id) + '"><span>♫</span><small>Audio message</small></div>'
          : "";
    const text = isImage || isAudio || isSticker ? "" : esc(message.body || "");
    const reactions = state.reactions
      .filter(reaction => String(reaction.message_id) === String(message.id))
      .map(reaction => {
        const item = REACTION_CATALOG.find(entry => reaction.emoji === reactionValue(entry.id));
        const emoji = item?.emoji || reaction.emoji || "";
        return emoji
          ? '<span class="reaction-emoji" role="img" aria-label="' + esc(emoji) + '">' + esc(emoji) + '</span>'
          : "";
      })
      .join("");
    const reactionMarkup = reactions ? '<span class="chat-reaction-indicator">' + reactions + '</span>' : "";
    return '<div class="chat-message' + (mine ? " mine" : "") + mediaClass + '" data-message-id="' + esc(message.id) + '" data-message-kind="' + esc(message.kind) + '">' +
      '<div class="chat-bubble">' + media + text + '</div>' +
      '<div class="chat-meta"><span>' + esc(timeText(message.created_at)) + '</span>' + reactionMarkup + '</div></div>';
  }).join("") || '<p class="muted small">No messages yet. Send the first one.</p>';

  for (const message of rows.filter(row => ["image","audio","sticker"].includes(row.kind) && row.image_path)) {
    const bucket = message.kind === "sticker" ? BUCKETS.profile : BUCKETS.chat;
    const url = await signedUrl(bucket,message.image_path);
    const node = $('[data-message-media="' + CSS.escape(String(message.id)) + '"]');
    if (!url || !node) continue;
    if (message.kind === "audio") {
      node.innerHTML = '<audio controls preload="none" src="' + esc(url) + '"></audio>';
    } else if (message.kind === "image") {
      node.innerHTML = '<button type="button" class="chat-image-open" data-open-chat-image="' + esc(message.id) + '" aria-label="Open shared photo"><img src="' + esc(url) + '" alt="Shared photo" loading="lazy"></button>';
    } else {
      node.innerHTML = '<img src="' + esc(url) + '" alt="Shared sticker" loading="lazy">';
    }
  }
}

function renderSaved() {
  $("#saved-count").textContent = state.saved.length + " saved";
  $("#saved-empty").hidden = state.saved.length > 0;
  $("#saved-list").innerHTML = state.saved.map(row => {
    const message = row.message || {};
    const label = message.deleted_at ? "This message was unsent" : message.kind === "image" ? "A shared photo" : message.kind === "audio" ? "An audio message" : message.kind === "sticker" ? "A sticker" : message.body || "Saved message";
    const sender = message.sender_id === state.me.id ? (state.me.display_name || "You") : (state.partner.display_name || "My Partner");
    return '<article class="saved-card"><span class="saved-heart">♡</span><div class="saved-copy"><p>' + esc(label) + '</p><small>' + esc(sender) + ' · ' + dateText(message.created_at) + '</small></div><div class="saved-card-actions"><button data-toggle-pin="' + esc(row.id) + '">' + (row.pinned ? "Pinned" : "Pin") + '</button><button data-unsave-message="' + esc(row.id) + '">×</button></div></article>';
  }).join("");
}

function renderNotes() {
  $("#notes-empty").hidden = state.notes.length > 0;
  $("#notes-grid").innerHTML = state.notes.map(note =>
    '<article class="note-card"><h3>' + esc(note.title) + '</h3><p>' + esc(note.content).replace(/\n/g,"<br>") + '</p><div class="note-card-footer"><span>Updated ' + dateText(note.updated_at) + '</span><button data-edit-note="' + esc(note.id) + '">Edit ↗</button><button data-delete-note="' + esc(note.id) + '">×</button></div></article>'
  ).join("");
}

async function refreshStorage() {
  if (!state.user || !state.me || !state.partner) return;

  const totals = {
    bytes:0,
    photos:{bytes:0,files:0},
    videos:{bytes:0,files:0},
    voices:{bytes:0,files:0},
    other:{bytes:0,files:0}
  };
  const errors = [];

  async function walk(bucket,folder,depth) {
    if (depth > 4) return;
    const result = await sb.storage.from(bucket).list(folder,{
      limit:1000,
      sortBy:{column:"name",order:"asc"}
    });
    if (result.error) throw result.error;

    for (const item of result.data || []) {
      if (item.id) {
        const size = Number(item.metadata?.size || 0);
        let category = "other";
        if (bucket === BUCKETS.gallery) {
          const ext = String(item.name || "").split(".").pop().toLowerCase();
          category = ["mp4","webm","mov","m4v","ogg"].includes(ext) ? "videos" : "photos";
        } else if (bucket === BUCKETS.voices) {
          category = "voices";
        }
        totals.bytes += size;
        totals[category].bytes += size;
        totals[category].files += 1;
      } else if (item.name) {
        await walk(bucket,folder ? folder + "/" + item.name : item.name,depth + 1);
      }
    }
  }

  const owners = [...new Set([state.me.id,state.partner.id])];
  const jobs = [];
  for (const owner of owners) {
    for (const bucket of [BUCKETS.gallery,BUCKETS.voices,BUCKETS.profile,BUCKETS.chat]) {
      jobs.push(walk(bucket,owner,0).catch(error => {
        errors.push(bucket + ": " + (error?.message || "storage listing unavailable"));
      }));
    }
  }
  await Promise.all(jobs);

  const categories = ["photos","videos","voices","other"];
  const categoryBytes = categories.reduce((sum,key) => sum + totals[key].bytes,0);
  const categoryFiles = categories.reduce((sum,key) => sum + totals[key].files,0);
  const shareBasis = categoryBytes > 0 ? "bytes" : "files";
  const shareTotal = categoryBytes > 0 ? categoryBytes : categoryFiles;
  const shares = {};
  for (const key of categories) {
    const amount = shareBasis === "bytes" ? totals[key].bytes : totals[key].files;
    shares[key] = shareTotal > 0 ? Math.round(amount / shareTotal * 100) : 0;
  }

  state.storageBytes = totals.bytes;
  state.storageBreakdown = {
    photos:totals.photos.bytes,
    videos:totals.videos.bytes,
    voices:totals.voices.bytes,
    other:totals.other.bytes
  };
  state.storageCounts = {
    photos:totals.photos.files,
    videos:totals.videos.files,
    voices:totals.voices.files,
    other:totals.other.files
  };

  const value = key => {
    const item = totals[key];
    return bytesText(item.bytes) + " · " + item.files + (item.files === 1 ? " file" : " files");
  };
  for (const key of categories) {
    const bar = $("#storage-" + key + "-bar");
    const label = $("#storage-" + key + "-value");
    if (bar) bar.style.width = shares[key] + "%";
    if (label) label.textContent = value(key);
  }

  $("#storage-used").textContent = bytesText(totals.bytes);
  $("#storage-percent").textContent = "LIVE";
  $("#big-storage-percent").textContent = "LIVE";
  $("#big-storage-used").innerHTML = esc(bytesText(totals.bytes)) + ' <small>tracked in private buckets</small>';

  const galleryShare = shares.photos + shares.videos;
  const otherShare = shares.voices + shares.other;
  const ringStyle = shareTotal > 0
    ? "conic-gradient(var(--blue) 0 " + galleryShare + "%, var(--pink) " + galleryShare + "% 100%)"
    : "conic-gradient(var(--line) 0 100%)";
  const homeRing = $("#storage-ring");
  const pageRing = $("#big-storage-ring");
  if (homeRing) homeRing.style.background = ringStyle;
  if (pageRing) pageRing.style.background = ringStyle;

  const homeBar = $("#storage-bar");
  if (homeBar) {
    homeBar.style.width = shareTotal > 0 ? "100%" : "0%";
    homeBar.style.background = "linear-gradient(90deg,var(--blue) 0 " + galleryShare + "%,var(--pink) " + galleryShare + "% 100%)";
    homeBar.title = "Gallery " + galleryShare + "% · Voice and other " + otherShare + "% of tracked storage";
  }
  const galleryShareLabel = $("#storage-gallery-share");
  const otherShareLabel = $("#storage-other-share");
  if (galleryShareLabel) galleryShareLabel.textContent = galleryShare + "%";
  if (otherShareLabel) otherShareLabel.textContent = otherShare + "%";

  const explanatory = $(".storage-big-card .muted");
  if (explanatory) {
    explanatory.textContent = errors.length
      ? "Partial storage reading: some private folders could not be listed. The total includes only files visible to this account."
      : "Measured from the files stored for your two accounts. The bars show each category's share of tracked storage; your plan quota is managed separately.";
  }
  const note = $(".page-note");
  if (note) {
    const strong = note.querySelector("strong");
    const span = note.querySelector("span");
    if (strong) strong.textContent = errors.length ? "Partial storage reading" : "Live storage updated";
    if (span) span.textContent = errors.length
      ? "Some folders could not be read. The values shown are only the files visible to this account."
      : "Sizes are read from your private Supabase buckets. The bars compare categories, not your plan quota.";
  }
  if (errors.length) console.warn("Some Lovers storage folders could not be measured:",errors);
}

async function refreshCounts() {
  if (!state.user) return;
  const result = await sb.from("messages").select("id",{count:"exact",head:true}).or(messageFilter()).is("deleted_at",null);
  if (!result.error) state.messageCount = result.count || 0;
  renderHome();
}

function openEventForm() {
  modal("Add a date to remember", '<form class="modal-form" id="event-form"><label class="form-field"><span>Event name</span><input name="title" maxlength="100" required placeholder="Give this day a name"></label><label class="form-field"><span>Date</span><input name="event_date" type="date" required value="' + esc(state.selectedDate) + '"></label><label class="form-field"><span>A note (optional)</span><textarea name="description" maxlength="500" placeholder="Why is this day special?"></textarea></label><div class="form-inline"><label class="color-choice"><input type="radio" name="color" value="blue" checked> Blue</label><label class="color-choice"><input type="radio" name="color" value="pink"> Pink</label><label><input type="checkbox" name="repeat_yearly"> Repeat every year</label></div><div class="modal-actions"><button class="secondary-button" type="button" data-modal-cancel>Cancel</button><button class="primary-button" type="submit">Save date</button></div></form>');
}

function openTaskForm() {
  modal("Add an idea", '<form class="modal-form" id="task-form"><label class="form-field"><span>Your idea</span><input name="title" maxlength="160" required placeholder="Something to do together"></label><div class="modal-actions"><button class="secondary-button" type="button" data-modal-cancel>Cancel</button><button class="primary-button" type="submit">Add to our list</button></div></form>');
}

function openAlbumForm(album = null) {
  modal(album ? "Edit album" : "Create an album", '<form class="modal-form" id="album-form"><label class="form-field"><span>Album name</span><input name="name" maxlength="80" required value="' + esc(album?.name || "") + '" placeholder="A little collection"></label><label class="form-field"><span>Description</span><textarea name="description" maxlength="240" placeholder="What belongs here?">' + esc(album?.description || "") + '</textarea></label><div class="modal-actions"><button class="secondary-button" type="button" data-modal-cancel>Cancel</button><button class="primary-button" type="submit">Save album</button></div></form>');
}

function openPhotoUploadForm(files) {
  const options = state.albums.map(album => '<option value="' + esc(album.id) + '">' + esc(album.name) + '</option>').join("");
  modal("Save to an album", '<form class="modal-form" id="photo-upload-form"><p class="muted small">' + files.length + ' file(s) selected. Choose where these memories belong before uploading.</p><label class="form-field"><span>Album</span><select name="album_id" required><option value="">Choose an album</option>' + options + '</select></label><label class="form-field"><span>Date</span><input name="photo_date" type="date" required value="' + dateISO(new Date()) + '"></label><label class="form-field"><span>Caption (optional)</span><input name="caption" maxlength="180" placeholder="A small note for this memory"></label><div class="modal-actions"><button class="secondary-button" type="button" data-modal-cancel>Cancel</button><button class="primary-button" type="submit">Save memories</button></div></form>');
  state.pendingPhotos = files;
}

function openVoiceUploadForm(file) {
  modal("Add a voice recording", '<form class="modal-form" id="voice-upload-form"><label class="form-field"><span>Recording title</span><input name="title" maxlength="120" required value="' + esc(file.name.replace(/\.[^.]+$/,"")) + '"></label><label class="form-field"><span>Collection</span><select name="voice_owner" required><option value="">Choose a collection</option><option value="husband">Voices by husband</option><option value="princess">Voices by princess</option></select></label><label class="form-field"><span>Recording date</span><input name="voice_date" type="date" required value="' + dateISO(new Date()) + '"></label><p class="muted small">Selected: ' + esc(file.name) + ' · maximum 20 MB.</p><div class="modal-actions"><button class="secondary-button" type="button" data-modal-cancel>Cancel</button><button class="primary-button" type="submit">Save recording</button></div></form>');
  state.pendingVoice = file;
}

function openStickerUploadForm(file) {
  modal("Add a sticker", '<form class="modal-form" id="sticker-upload-form"><label class="form-field"><span>Collection</span><select name="category" required><option value="">Choose a collection</option><option value="husband">The husband</option><option value="wife">The wife</option><option value="us">Us</option><option value="other">Other</option></select></label><p class="muted small">Selected: ' + esc(file.name) + ' · maximum 10 MB.</p><div class="modal-actions"><button class="secondary-button" type="button" data-modal-cancel>Cancel</button><button class="primary-button" type="submit">Save sticker</button></div></form>');
  state.pendingSticker = file;
}

function openNoteForm(note = null) {
  modal(note ? "Edit note" : "Create a shared note", '<form class="modal-form" id="note-form"><label class="form-field"><span>Title</span><input name="title" maxlength="120" required value="' + esc(note?.title || "") + '" placeholder="A little thing to remember"></label><label class="form-field"><span>Note</span><textarea name="content" maxlength="12000" rows="6" placeholder="Write it down for both of you">' + esc(note?.content || "") + '</textarea></label><div class="modal-actions"><button class="secondary-button" type="button" data-modal-cancel>Cancel</button><button class="primary-button" type="submit">Save note</button></div></form>');
  state.editingNote = note?.id || null;
}

function openProfileForm() {
  modal("Your profile", '<form class="modal-form" id="profile-form"><label class="form-field"><span>Display name</span><input name="display_name" maxlength="80" value="' + esc(state.me.display_name || state.me.username || "") + '"></label><label class="form-field"><span>About you</span><textarea name="bio" maxlength="500">' + esc(state.me.bio || "") + '</textarea></label><div class="modal-actions"><button class="secondary-button" type="button" data-logout>Log out</button><span class="spacer"></span><button class="secondary-button" type="button" data-modal-cancel>Cancel</button><button class="primary-button" type="submit">Save changes</button></div></form>');
}

async function submitEvent(form) {
  const data = new FormData(form);
  const title = String(data.get("title") || "").trim();
  if (!title) return;
  const result = await sb.from("relationship_events").insert({
    title, description:String(data.get("description") || "").trim(), event_date:data.get("event_date"),
    color:data.get("color") === "pink" ? "#e99ac0" : "#7489f6",
    repeat_yearly:data.get("repeat_yearly") === "on", created_by:state.me.id, kind:"event", done:false
  }).select().single();
  if (result.error) throw result.error;
  state.events.push(result.data);
  closeModal(); renderAll(); toast("Date saved.");
}

async function submitTask(form) {
  const title = String(new FormData(form).get("title") || "").trim();
  if (!title) return;
  const result = await sb.from("relationship_events").insert({
    title,description:"",event_date:null,color:"#ff2a9d",repeat_yearly:false,
    kind:"bucket_list",done:false,created_by:state.me.id
  }).select().single();
  if (result.error) throw result.error;
  state.tasks.push(result.data); closeModal(); renderAll(); toast("Added to your bucket list.");
}

async function submitAlbum(form) {
  const data = new FormData(form);
  const name = String(data.get("name") || "").trim();
  if (!name) return;
  const description = String(data.get("description") || "").trim();
  const current = state.editingAlbum;
  const result = current
    ? await sb.from("relationship_photo_albums").update({name,description}).eq("id",current).select().maybeSingle()
    : await sb.from("relationship_photo_albums").insert({name,description,created_by:state.me.id}).select().single();
  if (result.error) throw result.error;
  if (!result.data) throw new Error("This album could not be changed. You can edit only albums you created.");
  if (current) state.albums = state.albums.map(x => x.id === current ? result.data : x);
  else state.albums.unshift(result.data);
  state.editingAlbum = null; closeModal(); renderGallery(); toast("Album saved.");
}

async function waitForVideoEvent(video,eventName,timeoutMs) {
  return new Promise((resolve,reject) => {
    let settled = false;
    const finish = error => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      video.removeEventListener(eventName,success);
      video.removeEventListener("error",failure);
      if (error) reject(error); else resolve();
    };
    const success = () => finish();
    const failure = () => finish(new Error("Video preview could not be decoded."));
    const timer = setTimeout(() => finish(new Error("Video preview timed out.")),timeoutMs || 8000);
    video.addEventListener(eventName,success,{once:true});
    video.addEventListener("error",failure,{once:true});
  });
}

async function createVideoThumbnail(file) {
  const video = document.createElement("video");
  const objectUrl = URL.createObjectURL(file);
  try {
    video.muted = true;
    video.playsInline = true;
    video.preload = "metadata";
    const metadata = waitForVideoEvent(video,"loadedmetadata",10000);
    video.src = objectUrl;
    video.load();
    await metadata;
    const durationSeconds = Number.isFinite(video.duration) ? Math.max(0,Math.round(video.duration)) : 0;
    if (video.duration > 0.2) {
      const seeked = waitForVideoEvent(video,"seeked",5000).catch(() => {});
      video.currentTime = Math.min(0.6,video.duration / 2);
      await seeked;
    }
    if (video.readyState < 2) await waitForVideoEvent(video,"loadeddata",5000);
    const sourceWidth = video.videoWidth || 640;
    const sourceHeight = video.videoHeight || 360;
    const scale = Math.min(1,520 / Math.max(sourceWidth,sourceHeight));
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1,Math.round(sourceWidth * scale));
    canvas.height = Math.max(1,Math.round(sourceHeight * scale));
    const context = canvas.getContext("2d");
    if (!context) return {blob:null,durationSeconds};
    context.drawImage(video,0,0,canvas.width,canvas.height);
    const blob = await new Promise(resolve => canvas.toBlob(resolve,"image/webp",0.68));
    return {blob,durationSeconds};
  } catch {
    return {blob:null,durationSeconds:0};
  } finally {
    video.pause();
    video.removeAttribute("src");
    video.load();
    URL.revokeObjectURL(objectUrl);
  }
}

async function optimizeGalleryImage(file) {
  if (!["image/jpeg","image/png","image/webp"].includes(file.type) || typeof createImageBitmap !== "function") return file;
  let bitmap;
  try {
    bitmap = await createImageBitmap(file);
    const longestSide = Math.max(bitmap.width,bitmap.height);
    if (longestSide <= 1800 && file.size <= 450 * 1024) return file;
    const scale = Math.min(1,1800 / longestSide);
    const width = Math.max(1,Math.round(bitmap.width * scale));
    const height = Math.max(1,Math.round(bitmap.height * scale));
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const context = canvas.getContext("2d",{alpha:true});
    if (!context) return file;
    context.drawImage(bitmap,0,0,width,height);
    const optimized = await new Promise(resolve => canvas.toBlob(resolve,"image/webp",0.82));
    if (!optimized || optimized.size >= file.size * 0.92) return file;
    const baseName = file.name.replace(/\.[^.]+$/,"") || "photo";
    return new File([optimized],baseName + ".webp",{type:"image/webp",lastModified:file.lastModified});
  } catch {
    return file;
  } finally {
    bitmap?.close?.();
  }
}

async function createGalleryThumbnail(fileOrBlob) {
  if (typeof createImageBitmap !== "function") return null;
  let bitmap;
  try {
    bitmap = await createImageBitmap(fileOrBlob);
    const maxSide = 520;
    const scale = Math.min(1,maxSide / Math.max(bitmap.width,bitmap.height));
    const width = Math.max(1,Math.round(bitmap.width * scale));
    const height = Math.max(1,Math.round(bitmap.height * scale));
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const context = canvas.getContext("2d",{alpha:true});
    if (!context) return null;
    context.drawImage(bitmap,0,0,width,height);
    return await new Promise(resolve => canvas.toBlob(resolve,"image/webp",0.68));
  } catch {
    return null;
  } finally {
    bitmap?.close?.();
  }
}

async function submitPhotos(form) {
  const data = new FormData(form);
  const albumId = String(data.get("album_id") || "");
  const caption = String(data.get("caption") || "").trim();
  const photoDate = String(data.get("photo_date") || dateISO(new Date()));
  if (!albumId || !state.albums.some(a => a.id === albumId)) throw new Error("Choose an album first.");
  const files = state.pendingPhotos || [];
  let saved = 0;
  for (const file of files) {
    const imageTypes = ["image/jpeg","image/png","image/webp","image/gif"];
    const videoTypes = ["video/mp4","video/webm","video/quicktime","video/x-m4v"];
    const isVideo = videoTypes.includes(file.type);
    const isImage = imageTypes.includes(file.type);
    const max = isVideo ? 50 * 1024 * 1024 : 12 * 1024 * 1024;
    if ((!isVideo && !isImage) || file.size > max) {
      toast(file.name + " was skipped. Use JPG, PNG, WEBP, GIF, MP4, WEBM or MOV within the size limit.");
      continue;
    }

    const optimizedFile = isImage ? await optimizeGalleryImage(file) : file;
    const preview = isVideo
      ? await createVideoThumbnail(file)
      : {blob:await createGalleryThumbnail(optimizedFile),durationSeconds:0};
    const ext = (optimizedFile.name.split(".").pop() || (isVideo ? "mp4" : "jpg")).toLowerCase().replace(/[^a-z0-9]/g,"");
    const path = state.me.id + "/photos/" + uid() + "." + ext;
    const upload = await uploadStorageObject(BUCKETS.gallery,path,optimizedFile,{
      contentType:optimizedFile.type,cacheControl:"31536000"
    });
    if (upload.error) {
      toast("Upload failed: " + upload.error.message);
      continue;
    }

    const row = await sb.from("relationship_photos").insert({
      storage_path:path,
      caption:caption || file.name.replace(/\.[^.]+$/,"").slice(0,180),
      photo_date:photoDate,
      uploaded_by:state.me.id,
      album_id:albumId,
      media_type:isVideo ? "video" : "image",
      duration_seconds:preview.durationSeconds || 0
    }).select().single();

    if (row.error) {
      await sb.storage.from(BUCKETS.gallery).remove([path]);
      toast("Could not save " + file.name + ": " + row.error.message);
      continue;
    }

    let thumbnailPath = null;
    if (preview.blob?.size) {
      thumbnailPath = state.me.id + "/_thumbnails/" + row.data.id + "-" + uid() + ".webp";
      const thumbnailUpload = await sb.storage.from(BUCKETS.gallery).upload(thumbnailPath,preview.blob,{
        cacheControl:"31536000",contentType:"image/webp",upsert:false
      });
      if (thumbnailUpload.error) {
        thumbnailPath = null;
        toast("Memory saved, but its preview could not be uploaded: " + thumbnailUpload.error.message);
      } else {
        const thumbnailRow = await sb.rpc("set_photo_thumbnail",{p_photo_id:row.data.id,p_path:thumbnailPath});
        if (thumbnailRow.error) {
          await sb.storage.from(BUCKETS.gallery).remove([thumbnailPath]);
          thumbnailPath = null;
          toast("Memory saved, but its preview could not be registered: " + thumbnailRow.error.message);
        }
      }
    }
    state.photos.unshift({...row.data,thumbnail_path:thumbnailPath});
    saved += 1;
  }

  state.pendingPhotos = [];
  $("#gallery-file-input").value = "";
  closeModal();
  renderAll();
  await refreshStorage();
  toast(saved ? saved + (saved === 1 ? " memory saved." : " memories saved.") : "No files were saved.");
}

async function readAudioDuration(blob) {
  const url = URL.createObjectURL(blob);
  const audio = new Audio();
  audio.preload = "metadata";
  audio.src = url;
  return new Promise(resolve => {
    let finished = false;
    const finish = value => {
      if (finished) return;
      finished = true;
      clearTimeout(timer);
      URL.revokeObjectURL(url);
      resolve(Number.isFinite(value) ? Math.max(0, Math.round(value)) : 0);
    };
    const timer = setTimeout(() => finish(0), 4000);
    audio.addEventListener("loadedmetadata", () => finish(audio.duration), {once:true});
    audio.addEventListener("error", () => finish(0), {once:true});
    audio.load();
  });
}

async function submitVoice(form) {
  const data = new FormData(form);
  const file = state.pendingVoice;
  if (!file) return;
  const owner = String(data.get("voice_owner") || "");
  if (!["husband","princess"].includes(owner)) throw new Error("Choose which collection this recording belongs to.");
  const voiceTypes = ["audio/webm","audio/ogg","audio/mp4","audio/mpeg","audio/aac","audio/x-m4a","audio/wav","audio/x-wav","audio/flac"];
  if (!voiceTypes.includes(file.type) || file.size > 20 * 1024 * 1024) throw new Error("Choose WEBM, OGG, M4A, MP3, AAC, WAV or FLAC under 20 MB.");
  const ext = (file.name.split(".").pop() || "webm").toLowerCase().replace(/[^a-z0-9]/g,"");
  const duration = await readAudioDuration(file);
  const path = state.me.id + "/upload-" + uid() + "." + ext;
  const upload = await uploadStorageObject(BUCKETS.voices,path,file,{contentType:file.type,cacheControl:"3600"});
  if (upload.error) throw upload.error;
  const row = await sb.from("relationship_voice_records").insert({
    storage_path:path,title:String(data.get("title") || file.name).trim().slice(0,120),
    voice_date:data.get("voice_date"),voice_owner:owner,duration_seconds:duration,uploaded_by:state.me.id
  }).select().single();
  if (row.error) {
    await sb.storage.from(BUCKETS.voices).remove([path]);
    throw row.error;
  }
  state.voices.unshift(row.data); state.pendingVoice = null;
  $("#voice-file-input").value = "";
  closeModal(); renderVoices(); renderHome(); await refreshStorage(); toast("Recording saved.");
}

async function submitSticker(form) {
  const category = String(new FormData(form).get("category") || "");
  const file = state.pendingSticker;
  if (!file) return;
  if (!["husband","wife","us","other"].includes(category)) throw new Error("Choose a sticker collection.");
  if (!/^image\/(png|jpeg|gif|webp)$/i.test(file.type) || file.size > 10 * 1024 * 1024) throw new Error("Choose a PNG, JPG, GIF or WEBP sticker under 10 MB.");
  const ext = (file.name.split(".").pop() || "png").toLowerCase();
  const path = state.me.id + "/stickers/" + uid() + "." + ext;
  const upload = await uploadStorageObject(BUCKETS.profile,path,file,{contentType:file.type,cacheControl:"3600"});
  if (upload.error) throw upload.error;
  const row = await sb.from("custom_stickers").insert({owner_id:state.me.id,path,category}).select().single();
  if (row.error) {
    await sb.storage.from(BUCKETS.profile).remove([path]);
    throw row.error;
  }
  state.stickers.unshift(row.data); state.pendingSticker = null;
  $("#sticker-file-input").value = "";
  closeModal(); renderStickers(); toast("Sticker saved.");
}

async function submitNote(form) {
  const data = new FormData(form);
  const title = String(data.get("title") || "").trim();
  const content = String(data.get("content") || "").trim();
  if (!title) return;
  const row = state.editingNote
    ? await sb.from("relationship_notes").update({title,content,updated_by:state.me.id,updated_at:new Date().toISOString()}).eq("id",state.editingNote).select().maybeSingle()
    : await sb.from("relationship_notes").insert({title,content,created_by:state.me.id,updated_by:state.me.id}).select().single();
  if (row.error) throw row.error;
  if (!row.data) throw new Error("This note could not be updated.");
  if (state.editingNote) state.notes = state.notes.map(n => n.id === state.editingNote ? row.data : n);
  else state.notes.unshift(row.data);
  state.editingNote = null; closeModal(); renderNotes(); toast("Note saved.");
}

async function submitProfile(form) {
  const data = new FormData(form);
  const result = await sb.from("profiles").update({
    display_name:String(data.get("display_name") || "").trim().slice(0,80),
    bio:String(data.get("bio") || "").trim().slice(0,500)
  }).eq("id",state.me.id).select(PROFILE_SELECT).single();
  if (result.error) throw result.error;
  state.me = result.data; closeModal(); setProfileLabels(); renderAll(); toast("Profile updated.");
}

async function sendTextMessage() {
  const input = $("#chat-message-input");
  const button = $("#send-message");
  const body = String(input?.value || "").trim();
  if (!body) return;
  if (!state.user || !state.me || !state.partner) {
    toast("Your private chat is not connected. Sign in again and retry.");
    return;
  }
  if (state.sendingMessage) return;

  state.sendingMessage = true;
  if (button) {
    button.disabled = true;
    button.setAttribute("aria-busy","true");
  }
  try {
    const result = await sb.from("messages").insert({
      sender_id:state.me.id,
      receiver_id:state.partner.id,
      kind:"text",
      body,
      client_id:uid()
    }).select("*").single();

    if (result.error) throw result.error;
    if (!state.messages.some(message => String(message.id) === String(result.data.id))) {
      state.messages.push(result.data);
      state.messages.sort((a,b) => Number(a.id) - Number(b.id));
      state.messageCount += 1;
    }
    input.value = "";
    await renderChat($("#chat-filter")?.value || "");
    scrollChatToBottom();
    renderHome();
  } catch (error) {
    console.error("Message send failed:",error);
    toast("Message not sent: " + (error?.message || "Please try again."));
  } finally {
    state.sendingMessage = false;
    if (button) {
      button.disabled = false;
      button.removeAttribute("aria-busy");
    }
    input?.focus({preventScroll:true});
  }
}

async function sendChatFile(file,kind) {
  if (!file || !state.partner) return;
  const max = 15 * 1024 * 1024;
  if (file.size > max) throw new Error("Chat attachments must be 15 MB or smaller.");
  const isAudio = kind === "audio";
  const chatAudioTypes = ["audio/webm","audio/ogg","audio/mp4","audio/mpeg","audio/aac","audio/x-m4a","audio/wav","audio/x-wav"];
  const chatImageTypes = ["image/png","image/jpeg","image/gif","image/webp"];
  if (isAudio && !chatAudioTypes.includes(file.type)) throw new Error("Choose WEBM, OGG, M4A, MP3, AAC or WAV audio.");
  if (!isAudio && !chatImageTypes.includes(file.type)) throw new Error("Choose a JPG, PNG, GIF or WEBP image.");
  const ext = (file.name.split(".").pop() || (isAudio ? "webm" : "jpg")).toLowerCase().replace(/[^a-z0-9]/g,"");
  const path = state.me.id + "/messages/" + uid() + "." + ext;
  const upload = await uploadStorageObject(BUCKETS.chat,path,file,{contentType:file.type,cacheControl:"3600"});
  if (upload.error) throw upload.error;
  const row = await sb.from("messages").insert({
    sender_id:state.me.id,receiver_id:state.partner.id,kind:isAudio ? "audio" : "image",
    image_path:path,body:"",client_id:uid()
  }).select().single();
  if (row.error) {
    await sb.storage.from(BUCKETS.chat).remove([path]);
    throw row.error;
  }
  state.messages.push(row.data); state.messages.sort((a,b) => Number(a.id)-Number(b.id));
  state.messageCount += 1; renderChat(); renderHome(); toast(isAudio ? "Audio message sent." : "Photo sent.");
}

async function saveMessage(messageId) {
  const exists = isSaved(messageId);
  if (exists) {
    const confirmed = await confirmDestructive(
      "Remove saved message?",
      "This only removes the message from your Saved Messages. The original chat message will stay in the conversation.",
      "Remove from saved"
    );
    if (!confirmed) return;
    const row = state.saved.find(x => String(x.message_id) === String(messageId));
    if (!row) return;
  }
  const result = await sb.rpc("set_message_saved",{
    p_message_id:Number(messageId),p_saved:!exists,p_pinned:false
  });
  if (result.error) throw result.error;
  await loadSaved();
  renderChat(); renderSaved(); toast(exists ? "Removed from saved messages." : "Message saved.");
}

async function setMessageReaction(messageId,emoji) {
  const existing = currentReaction(messageId);
  const removeReaction = existing?.emoji === emoji;
  const result = removeReaction
    ? await sb.from("reactions").delete().eq("message_id",messageId).eq("user_id",state.me.id)
    : await sb.from("reactions").upsert({message_id:messageId,user_id:state.me.id,emoji},{onConflict:"message_id,user_id"});
  if (result.error) throw result.error;
  state.reactions = state.reactions.filter(reaction =>
    !(String(reaction.message_id) === String(messageId) && reaction.user_id === state.me.id)
  );
  if (!removeReaction) state.reactions.push({message_id:messageId,user_id:state.me.id,emoji});
  await renderChat();
}

async function markTask(id,done) {
  const result = await sb.from("relationship_events").update({done,completed_at:done ? new Date().toISOString() : null}).eq("id",id).eq("kind","bucket_list").select().maybeSingle();
  if (result.error) throw result.error;
  if (!result.data) throw new Error("This item could not be updated.");
  state.tasks = state.tasks.map(x => x.id === id ? result.data : x);
  renderBucket(); renderHome();
}

async function removeRow(table,id,stateKey) {
  const result = await sb.from(table).delete().eq("id",id);
  if (result.error) throw result.error;
  state[stateKey] = state[stateKey].filter(x => String(x.id) !== String(id));
  renderAll();
}

async function removeNote(id) {
  const note = state.notes.find(item => String(item.id) === String(id));
  if (!note) return;
  const confirmed = await confirmDestructive(
    "Delete this note?",
    "This note will be permanently removed from your shared notes. This cannot be undone.",
    "Delete note"
  );
  if (!confirmed) return;
  await removeRow("relationship_notes",id,"notes");
  toast("Note removed.");
}

async function deletePhoto(id) {
  const photo = state.photos.find(x => String(x.id) === String(id));
  if (!photo || photo.uploaded_by !== state.me.id) throw new Error("You can remove only memories you uploaded.");
  const isVideo = photo.media_type === "video";
  const confirmed = await confirmDestructive(
    isVideo ? "Delete this video?" : "Delete this picture?",
    "This " + (isVideo ? "video" : "picture") + " will be permanently removed from your gallery and storage. This cannot be undone.",
    isVideo ? "Delete video" : "Delete picture"
  );
  if (!confirmed) return;
  const row = await sb.from("relationship_photos").delete().eq("id",id);
  if (row.error) throw row.error;
  await sb.storage.from(BUCKETS.gallery).remove([photo.storage_path,photo.thumbnail_path].filter(Boolean));
  state.photos = state.photos.filter(x => x.id !== id);
  state.mediaUrls.delete(BUCKETS.gallery + ":" + photo.storage_path);
  renderGallery(); renderHome(); await refreshStorage(); toast("Memory removed.");
}

async function openGalleryViewer(photoId) {
  const photo = state.photos.find(item => String(item.id) === String(photoId));
  if (!photo) return;
  const albumPhotos = state.photos
    .filter(item => item.album_id === photo.album_id)
    .sort((a,b) => String(b.photo_date).localeCompare(String(a.photo_date)));
  const index = albumPhotos.findIndex(item => String(item.id) === String(photo.id));
  const isVideo = photo.media_type === "video";
  const url = await signedUrl(BUCKETS.gallery,photo.storage_path);
  if (!url) {
    toast(isVideo ? "This video could not be opened." : "This photo could not be opened.");
    return;
  }

  galleryViewerPhotoId = photo.id;
  const media = isVideo
    ? '<video class="gallery-viewer-video" controls playsinline preload="metadata" src="' + esc(url) + '"></video>'
    : '<img class="gallery-viewer-image" src="' + esc(url) + '" alt="' + esc(photo.caption || "Shared memory") + '">';
  const navigation = albumPhotos.length > 1
    ? '<div class="gallery-viewer-navigation">' +
        '<button type="button" class="secondary-button" data-gallery-viewer-prev="' + esc(albumPhotos[(index - 1 + albumPhotos.length) % albumPhotos.length].id) + '" aria-label="Previous memory">‹</button>' +
        '<span>' + (index + 1) + ' / ' + albumPhotos.length + '</span>' +
        '<button type="button" class="secondary-button" data-gallery-viewer-next="' + esc(albumPhotos[(index + 1) % albumPhotos.length].id) + '" aria-label="Next memory">›</button>' +
      '</div>'
    : "";
  const caption = photo.caption ? '<p class="gallery-viewer-caption">' + esc(photo.caption) + '</p>' : "";
  const date = '<p class="gallery-viewer-date">' + esc(dateText(photo.photo_date)) + '</p>';

  modal(isVideo ? "Watch video" : "View photo",
    '<div class="gallery-viewer">' + media + '<div class="gallery-viewer-footer">' + date + caption + navigation + '</div></div>',
    isVideo ? "A VIDEO FROM YOUR ALBUM" : "A PHOTO FROM YOUR ALBUM");
}

function openPhotoEditor(photo) {
  const canEdit = photo.uploaded_by === state.me.id;
  modal("Memory details", '<form class="modal-form" id="photo-edit-form"><label class="form-field"><span>Caption</span><input name="caption" maxlength="180" value="' + esc(photo.caption || "") + '" ' + (canEdit ? "" : "disabled") + '></label><p class="muted small">Saved on ' + dateText(photo.photo_date) + '.</p><div class="modal-actions">' + (canEdit ? '<button class="primary-button" type="submit">Save caption</button>' : '<span class="muted small">Only the person who uploaded this memory can edit its caption.</span>') + '</div></form>');
  state.editingPhoto = photo.id;
}

async function submitPhotoEdit(form) {
  const caption = String(new FormData(form).get("caption") || "").trim();
  const result = await sb.from("relationship_photos").update({caption}).eq("id",state.editingPhoto).eq("uploaded_by",state.me.id).select().maybeSingle();
  if (result.error) throw result.error;
  if (!result.data) throw new Error("This memory could not be edited.");
  state.photos = state.photos.map(p => p.id === state.editingPhoto ? result.data : p);
  state.editingPhoto = null; closeModal(); renderGallery(); toast("Caption updated.");
}

async function copyChatPhotoToGallery(messageId) {
  const message = state.messages.find(m => String(m.id) === String(messageId));
  if (!message?.image_path) return;
  if (!state.albums.length) { toast("Create an album first."); showPage("gallery"); return; }
  const options = state.albums.map(a => '<option value="' + esc(a.id) + '">' + esc(a.name) + '</option>').join("");
  modal("Save this photo to an album", '<form class="modal-form" id="copy-chat-photo-form"><label class="form-field"><span>Album</span><select name="album_id" required><option value="">Choose an album</option>' + options + '</select></label><label class="form-field"><span>Date</span><input type="date" name="photo_date" required value="' + dateISO(new Date(message.created_at)) + '"></label><label class="form-field"><span>Caption</span><input name="caption" maxlength="180" placeholder="A note for this memory"></label><div class="modal-actions"><button class="secondary-button" type="button" data-modal-cancel>Cancel</button><button class="primary-button" type="submit">Save to gallery</button></div></form>');
  state.copyingMessage = messageId;
}

async function submitCopyChatPhoto(form) {
  const message = state.messages.find(m => String(m.id) === String(state.copyingMessage));
  const data = new FormData(form);
  if (!message) return;
  const downloaded = await sb.storage.from(BUCKETS.chat).download(message.image_path);
  if (downloaded.error) throw downloaded.error;
  const filePath = state.me.id + "/photos/" + uid() + ".jpg";
  const upload = await uploadStorageObject(BUCKETS.gallery,filePath,downloaded.data,{contentType:downloaded.data.type || "image/jpeg"});
  if (upload.error) throw upload.error;
  const row = await sb.from("relationship_photos").insert({
    storage_path:filePath,caption:String(data.get("caption") || "").trim(),
    photo_date:data.get("photo_date"),uploaded_by:state.me.id,album_id:data.get("album_id"),media_type:"image",source_message_id:message.id
  }).select().single();
  if (row.error) {
    await sb.storage.from(BUCKETS.gallery).remove([filePath]);
    throw row.error;
  }
  state.photos.unshift(row.data); state.copyingMessage = null; closeModal(); renderGallery(); await refreshStorage(); toast("Photo added to your gallery.");
}

async function changeVoiceCategory(id) {
  const voice = state.voices.find(x => String(x.id) === String(id));
  if (!voice) return;
  modal("Change voice collection", '<form class="modal-form" id="voice-edit-form"><label class="form-field"><span>Collection</span><select name="voice_owner" required><option value="husband" ' + (voice.voice_owner === "husband" ? "selected" : "") + '>Voices by husband</option><option value="princess" ' + (voice.voice_owner === "princess" ? "selected" : "") + '>Voices by princess</option></select></label><label class="form-field"><span>Recording title</span><input name="title" maxlength="120" required value="' + esc(voice.title) + '"></label><div class="modal-actions"><button class="primary-button" type="submit">Save changes</button></div></form>');
  state.editingVoice = id;
}
async function submitVoiceEdit(form) {
  const data = new FormData(form);
  const result = await sb.from("relationship_voice_records").update({
    voice_owner:data.get("voice_owner"),title:String(data.get("title") || "").trim()
  }).eq("id",state.editingVoice).select().maybeSingle();
  if (result.error) throw result.error;
  if (!result.data) throw new Error("This voice recording could not be updated.");
  state.voices = state.voices.map(v => v.id === state.editingVoice ? result.data : v);
  state.editingVoice = null; closeModal(); renderVoices(); toast("Voice collection updated.");
}

async function playVoice(id) {
  const voice = state.voices.find(x => String(x.id) === String(id));
  if (!voice) return;
  const url = await signedUrl(BUCKETS.voices,voice.storage_path);
  if (!url) return toast("This recording could not be opened.");
  modal(voice.title, '<audio controls autoplay style="width:100%" src="' + url + '"></audio><p class="muted small">' + dateText(voice.voice_date) + ' · ' + esc(formatDuration(voice.duration_seconds)) + '</p>', "VOICE LIBRARY");
}

async function removeVoice(id) {
  const voice = state.voices.find(x => String(x.id) === String(id));
  if (!voice || voice.uploaded_by !== state.me.id) throw new Error("You can delete only recordings you uploaded.");
  const confirmed = await confirmDestructive(
    "Delete this voice recording?",
    "This recording will be permanently removed from your voice library and storage. This cannot be undone.",
    "Delete recording"
  );
  if (!confirmed) return;
  const row = await sb.from("relationship_voice_records").delete().eq("id",id);
  if (row.error) throw row.error;
  await sb.storage.from(BUCKETS.voices).remove([voice.storage_path]);
  state.voices = state.voices.filter(v => v.id !== id);
  renderVoices(); renderHome(); await refreshStorage(); toast("Recording removed.");
}

async function removeSticker(id) {
  const item = state.stickers.find(x => String(x.id) === String(id));
  if (!item || item.owner_id !== state.me.id) throw new Error("You can remove only stickers you uploaded.");
  const confirmed = await confirmDestructive(
    "Remove this sticker?",
    "This sticker will be permanently removed from your sticker library. This cannot be undone.",
    "Remove sticker"
  );
  if (!confirmed) return;
  const row = await sb.from("custom_stickers").delete().eq("id",id);
  if (row.error) throw row.error;
  await sb.storage.from(BUCKETS.profile).remove([item.path]);
  state.stickers = state.stickers.filter(x => x.id !== id);
  renderStickers(); toast("Sticker removed.");
}

async function renderStickerPicker() {
  const tabs = $("#sticker-picker-categories");
  const grid = $("#sticker-picker-grid");
  if (!tabs || !grid) return;
  const categories = [
    {id:"other",label:"Others"},
    {id:"us",label:"Us"},
    {id:"wife",label:"Wife"},
    {id:"husband",label:"Husband"}
  ];
  tabs.innerHTML = categories.map(item =>
    '<button type="button" class="filter-chip ' + (state.stickerPickerFilter === item.id ? "active" : "") +
    '" data-sticker-category="' + item.id + '">' + item.label + '</button>'
  ).join("");
  const list = state.stickers.filter(sticker => sticker.category === state.stickerPickerFilter);
  if (!list.length) {
    grid.innerHTML = '<div class="empty-state"><div class="empty-icon">✳</div><strong>No stickers in this collection</strong><p>Choose another collection or add one in Stickers.</p></div>';
    return;
  }
  const options = await Promise.all(list.map(async sticker => {
    const url = await signedUrl(BUCKETS.profile,sticker.path);
    return '<button type="button" class="sticker-card" data-send-sticker="' + esc(sticker.id) +
      '"><div class="sticker-art">' + (url ? '<img src="' + esc(url) + '" alt="Sticker" loading="lazy">' : "✦") +
      '</div></button>';
  }));
  if ($("#sticker-picker-grid")) grid.innerHTML = options.join("");
}

async function openStickerPicker() {
  if (!state.stickers.length) {
    showPage("stickers");
    toast("Add a sticker to your collection first.");
    return;
  }
  state.stickerPickerFilter = "other";
  modal("Choose a sticker",
    '<div class="sticker-send-picker"><div class="sticker-tabs" id="sticker-picker-categories"></div>' +
    '<div id="sticker-picker-grid" class="sticker-grid"></div></div>',
    "A LITTLE EXTRA PERSONALITY");
  await renderStickerPicker();
}

async function sendSticker(id) {
  const sticker = state.stickers.find(x => String(x.id) === String(id));
  if (!sticker) return;
  const row = await sb.from("messages").insert({
    sender_id:state.me.id,receiver_id:state.partner.id,kind:"sticker",image_path:sticker.path,body:"",client_id:uid()
  }).select().single();
  if (row.error) throw row.error;
  state.messages.push(row.data); state.messages.sort((a,b) => Number(a.id)-Number(b.id));
  state.messageCount += 1; closeModal(); renderChat(); renderHome();
}

async function copyChatVoiceToLibrary(messageId) {
  const message = state.messages.find(m => String(m.id) === String(messageId));
  if (!message?.image_path || message.kind !== "audio") return;
  const existing = state.voices.find(v => String(v.source_message_id) === String(message.id));
  if (existing) {
    toast("This audio message is already in your voice library.");
    showPage("voices");
    return;
  }
  modal("Save this voice message", '<form class="modal-form" id="copy-chat-voice-form"><label class="form-field"><span>Collection</span><select name="voice_owner" required><option value="">Choose a collection</option><option value="husband">Voices by husband</option><option value="princess">Voices by princess</option></select></label><label class="form-field"><span>Recording title</span><input name="title" maxlength="120" required value="A voice message"></label><label class="form-field"><span>Recording date</span><input type="date" name="voice_date" required value="' + dateISO(new Date(message.created_at)) + '"></label><div class="modal-actions"><button class="secondary-button" type="button" data-modal-cancel>Cancel</button><button class="primary-button" type="submit">Save recording</button></div></form>');
  state.copyingVoiceMessage = message.id;
}

async function submitCopyChatVoice(form) {
  const message = state.messages.find(m => String(m.id) === String(state.copyingVoiceMessage));
  const data = new FormData(form);
  if (!message?.image_path) throw new Error("This audio message is no longer available.");
  const owner = String(data.get("voice_owner") || "");
  if (!["husband","princess"].includes(owner)) throw new Error("Choose which voice collection to use.");
  const alreadySaved = await sb.from("relationship_voice_records").select("id").eq("source_message_id",message.id).maybeSingle();
  if (alreadySaved.error) throw alreadySaved.error;
  if (alreadySaved.data) throw new Error("This audio message is already saved in your voice library.");
  const downloaded = await sb.storage.from(BUCKETS.chat).download(message.image_path);
  if (downloaded.error) throw downloaded.error;
  const blob = downloaded.data;
  const ext = (message.image_path.split(".").pop() || "webm").toLowerCase().replace(/[^a-z0-9]/g,"");
  const mimeByExt = {webm:"audio/webm",ogg:"audio/ogg",opus:"audio/ogg",m4a:"audio/mp4",mp4:"audio/mp4",mp3:"audio/mpeg",aac:"audio/aac",wav:"audio/wav"};
  const mime = blob.type || mimeByExt[ext] || "";
  if (!mime.startsWith("audio/")) throw new Error("The audio message format could not be identified.");
  const duration = await readAudioDuration(blob);
  const path = state.me.id + "/saved-message-" + uid() + "." + ext;
  const upload = await uploadStorageObject(BUCKETS.voices,path,blob,{contentType:mime,cacheControl:"3600"});
  if (upload.error) throw upload.error;
  const inserted = await sb.from("relationship_voice_records").insert({
    storage_path:path,
    title:String(data.get("title") || "A voice message").trim().slice(0,120),
    voice_date:String(data.get("voice_date") || dateISO(new Date())),
    voice_owner:owner,
    duration_seconds:duration,
    uploaded_by:state.me.id,
    source_message_id:message.id
  }).select().single();
  if (inserted.error) {
    await sb.storage.from(BUCKETS.voices).remove([path]);
    throw inserted.error;
  }
  state.voices.unshift(inserted.data);
  state.copyingVoiceMessage = null;
  closeModal();
  renderVoices();
  renderHome();
  await refreshStorage();
  toast("Voice message added to your library.");
}

async function loadOlderMessages() {
  if (chatTopScrollLocked || chatRefreshInFlight || state.olderLoading || !state.hasOlderMessages || !state.messages.length) return;
  state.olderLoading = true;
  const first = state.messages[0].id;
  const container = $("#chat-messages");
  const oldHeight = container.scrollHeight;
  const oldTop = container.scrollTop;
  const result = await sb.from("messages").select("*").or(messageFilter()).is("deleted_at",null)
    .lt("id",first).order("id",{ascending:false}).limit(60);
  state.olderLoading = false;
  if (result.error) return console.warn("Older messages could not be loaded:",result.error.message);
  const older = (result.data || []).reverse();
  if (!older.length) { state.hasOlderMessages = false; return; }
  state.messages = older.concat(state.messages);
  await renderChat($("#chat-filter")?.value || "");
  container.scrollTop = container.scrollHeight - oldHeight + oldTop;
}

async function searchEverywhere(query) {
  const host = $("#search-results");
  const value = query.trim();
  if (!value) { host.innerHTML = '<p class="muted small">Start typing to search your shared space.</p>'; return; }
  const pattern = "%" + value.replace(/[%_]/g,"\\$&") + "%";
  const [messages,photos,notes] = await Promise.all([
    sb.from("messages").select("id,body,created_at,sender_id").or(messageFilter()).is("deleted_at",null).ilike("body",pattern).order("created_at",{ascending:false}).limit(8),
    sb.from("relationship_photos").select("id,caption,photo_date,album_id").ilike("caption",pattern).order("photo_date",{ascending:false}).limit(8),
    sb.from("relationship_notes").select("id,title,content,updated_at").or("title.ilike." + pattern + ",content.ilike." + pattern).order("updated_at",{ascending:false}).limit(8)
  ]);
  const rows = [];
  (messages.data || []).forEach(m => rows.push({page:"chat",id:m.id,title:m.body || "Shared message",sub:"Message · " + dateText(m.created_at)}));
  (photos.data || []).forEach(p => rows.push({page:"gallery",id:p.album_id,title:p.caption || "Photo memory",sub:"Gallery · " + dateText(p.photo_date)}));
  (notes.data || []).forEach(n => rows.push({page:"notes",id:n.id,title:n.title,sub:"Shared note · " + dateText(n.updated_at)}));
  host.innerHTML = rows.length ? rows.map(row => '<button class="search-result-item" data-search-page="' + row.page + '"><strong>' + esc(row.title) + '</strong><small>' + esc(row.sub) + '</small></button>').join("") : '<p class="muted small">No matching items found.</p>';
}

async function fetchAll(table,orderColumn) {
  const all = [];
  let start = 0;
  while (true) {
    let query = sb.from(table).select("*").order(orderColumn,{ascending:true}).range(start,start+999);
    const result = await query;
    if (result.error) throw result.error;
    all.push(...(result.data || []));
    if (!result.data || result.data.length < 1000) break;
    start += 1000;
  }
  return all;
}
function withinRange(row,field,from,to) {
  const d = String(row[field] || "").slice(0,10);
  return (!from || d >= from) && (!to || d <= to);
}

async function exportBackup(form) {
  if (state.exportBusy) return;
  if (!window.JSZip) throw new Error("The ZIP helper did not load. Refresh this page and try again.");
  state.exportBusy = true;
  const status = $("#export-status");
  try {
    status.textContent = "Collecting your shared data…";
    const zip = new window.JSZip();
    const dataFolder = zip.folder("lovers-backup");
    const selected = [...form.querySelectorAll('input[name="export"]:checked')].map(x => x.value);
    const from = $("#export-from").value, to = $("#export-to").value;
    if (from && to && from > to) throw new Error("The start date must be before the end date.");
    const owners = [state.me.id,state.partner.id];
    const manifest = { exported_at:new Date().toISOString(), account:state.me.username, date_range:{from:from || null,to:to || null}, included:selected };
    const datasets = {};
    if (selected.includes("messages")) {
      datasets.messages = (await fetchAll("messages","id")).filter(row => (row.sender_id === state.me.id || row.receiver_id === state.me.id) && withinRange(row,"created_at",from,to));
      const savedResult = await sb.rpc("get_my_saved_messages");
      if (savedResult.error) throw savedResult.error;
      datasets.saved_messages = savedResult.data || [];
      datasets.reactions = datasets.messages.length ? (await sb.from("reactions").select("*").in("message_id",datasets.messages.map(x => x.id))).data || [] : [];
    }
    if (selected.includes("gallery")) {
      datasets.albums = (await fetchAll("relationship_photo_albums","created_at"));
      datasets.photos = (await fetchAll("relationship_photos","photo_date")).filter(row => withinRange(row,"photo_date",from,to));
    }
    if (selected.includes("calendar")) datasets.events = (await fetchAll("relationship_events","event_date")).filter(row => row.kind === "event" && withinRange(row,"event_date",from,to));
    if (selected.includes("voices")) datasets.voices = (await fetchAll("relationship_voice_records","voice_date")).filter(row => withinRange(row,"voice_date",from,to));
    if (selected.includes("notes")) datasets.notes = (await fetchAll("relationship_notes","updated_at")).filter(row => withinRange(row,"updated_at",from,to));
    if (selected.includes("stickers")) {
      datasets.stickers = (await fetchAll("custom_stickers","created_at")).filter(row => owners.includes(row.owner_id));
      datasets.bucket_list = (await fetchAll("relationship_events","created_at")).filter(row => row.kind === "bucket_list" && withinRange(row,"created_at",from,to));
    }
    dataFolder.file("manifest.json",JSON.stringify(manifest,null,2));
    Object.entries(datasets).forEach(([name,rows]) => dataFolder.file("data/" + name + ".json",JSON.stringify(rows,null,2)));
    const assets = [];
    if (datasets.photos) datasets.photos.forEach(row => {
      assets.push([BUCKETS.gallery,row.storage_path,"gallery"]);
      if (row.thumbnail_path) assets.push([BUCKETS.gallery,row.thumbnail_path,"gallery-thumbnails"]);
    });
    if (datasets.voices) datasets.voices.forEach(row => assets.push([BUCKETS.voices,row.storage_path,"voices"]));
    if (datasets.stickers) datasets.stickers.forEach(row => assets.push([BUCKETS.profile,row.path,"stickers"]));
    if (datasets.messages) datasets.messages.filter(row => row.image_path).forEach(row => assets.push([row.kind === "sticker" ? BUCKETS.profile : BUCKETS.chat,row.image_path,"chat"]));
    let savedAssets = 0;
    const seenAssets = new Set();
    for (const asset of assets) {
      const key = asset[0] + ":" + asset[1];
      if (seenAssets.has(key)) continue;
      seenAssets.add(key);
      status.textContent = "Adding media " + (savedAssets + 1) + " of " + seenAssets.size + "…";
      const result = await sb.storage.from(asset[0]).download(asset[1]);
      if (!result.error) {
        dataFolder.file("media/" + asset[2] + "/" + asset[1].split("/").pop(),result.data);
        savedAssets += 1;
      }
    }
    status.textContent = "Creating your ZIP archive…";
    const blob = await zip.generateAsync({type:"blob",compression:"DEFLATE",compressionOptions:{level:4}});
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = "lovers-backup-" + dateISO(new Date()) + ".zip";
    document.body.appendChild(link); link.click(); link.remove();
    setTimeout(() => URL.revokeObjectURL(url),30000);
    status.textContent = "Ready · " + savedAssets + " media files included.";
  } catch (error) {
    status.textContent = "Export failed: " + (error.message || "Please try again.");
    throw error;
  } finally {
    state.exportBusy = false;
  }
}

function showSearch() {
  $("#search-overlay").hidden = false;
  $("#global-search-input").focus();
}
function hideSearch() { $("#search-overlay").hidden = true; }

async function handleSubmit(event) {
  const form = event.target;
  const actions = {
    "login-form":async () => {
      const data = new FormData(form);
      const email = String(data.get("email") || "").trim();
      const password = String(data.get("password") || "");
      const button = $("#login-submit");
      button.disabled = true; button.textContent = "Signing in…";
      $("#login-error").textContent = "";
      const result = await sb.auth.signInWithPassword({email,password});
      button.disabled = false; button.textContent = "Sign in";
      if (result.error) { $("#login-error").textContent = "Sign-in failed. Check the email and password for your existing Lovers account."; return; }
      await boot(result.data.user);
    },
    "event-form":() => submitEvent(form),
    "task-form":() => submitTask(form),
    "album-form":() => submitAlbum(form),
    "photo-upload-form":() => submitPhotos(form),
    "voice-upload-form":() => submitVoice(form),
    "sticker-upload-form":() => submitSticker(form),
    "note-form":() => submitNote(form),
    "profile-form":() => submitProfile(form),
    "photo-edit-form":() => submitPhotoEdit(form),
    "voice-edit-form":() => submitVoiceEdit(form),
    "copy-chat-photo-form":() => submitCopyChatPhoto(form),
    "copy-chat-voice-form":() => submitCopyChatVoice(form),
    "export-form":() => exportBackup(form)
  };
  const action = actions[form.id];
  if (!action) return;
  event.preventDefault();
  try { await action(); }
  catch (error) {
    console.error("Lovers action failed:",error);
    const errorNode = form.querySelector(".form-error");
    if (errorNode) errorNode.textContent = error.message || "Something went wrong. Please try again.";
    else toast(error.message || "Something went wrong. Please try again.");
  }
}

function wireEvents() {
  const chatPanel = $("#chat-messages");
  if (chatPanel) {
    chatPanel.addEventListener("contextmenu", event => {
      const message = event.target.closest(".chat-message[data-message-id]");
      if (!message) return;
      event.preventDefault();
      showMessageContextMenu(message.dataset.messageId,event.clientX,event.clientY);
    });
    chatPanel.addEventListener("pointerdown", event => {
      if (event.pointerType === "mouse" || event.button !== 0) return;
      const message = event.target.closest(".chat-message[data-message-id]");
      if (!message) return;
      clearTimeout(chatLongPressTimer);
      chatLongPressOrigin = {x:event.clientX,y:event.clientY,id:message.dataset.messageId};
      chatLongPressTimer = window.setTimeout(() => {
        suppressChatMessageClick = true;
        window.setTimeout(() => { suppressChatMessageClick = false; },1200);
        showMessageContextMenu(chatLongPressOrigin.id,chatLongPressOrigin.x,chatLongPressOrigin.y);
      },520);
    });
    chatPanel.addEventListener("pointermove", event => {
      if (!chatLongPressOrigin) return;
      if (Math.hypot(event.clientX-chatLongPressOrigin.x,event.clientY-chatLongPressOrigin.y) > 12) {
        clearTimeout(chatLongPressTimer);
        chatLongPressOrigin = null;
      }
    },{passive:true});
    const finishMessagePress = () => {
      clearTimeout(chatLongPressTimer);
      chatLongPressOrigin = null;
    };
    chatPanel.addEventListener("pointerup",finishMessagePress);
    chatPanel.addEventListener("pointercancel",finishMessagePress);
    chatPanel.addEventListener("scroll",closeMessageContextMenu,{passive:true});
  }
  document.addEventListener("pointerdown", event => {
    if (!event.target.closest?.("#chat-context-menu")) closeMessageContextMenu();
  },true);

  document.addEventListener("click", async event => {
    if (suppressChatMessageClick && event.target.closest?.(".chat-message")) {
      event.preventDefault();
      event.stopPropagation();
      suppressChatMessageClick = false;
      return;
    }
    const nav = event.target.closest("[data-nav]");
    if (nav) { event.preventDefault(); showPage(nav.dataset.nav); return; }
    const action = event.target.closest("button,[data-open-album],[data-open-photo]");
    if (!action) return;
    try {
      if (action.id === "mobile-menu") { $(".sidebar")?.classList.toggle("open"); return; }
      if (action.id === "open-settings" || action.id === "open-settings-top") { openProfileForm(); return; }
      if (action.hasAttribute("data-logout")) {
        const result = await sb.auth.signOut();
        if (result.error) throw result.error;
        return;
      }
      if (action.id === "open-search") { showSearch(); return; }
      if (action.id === "close-search") { hideSearch(); return; }
      if (action.hasAttribute("data-confirm-destructive")) {
        const resolve = pendingDestructiveConfirm;
        pendingDestructiveConfirm = null;
        closeModal();
        if (resolve) resolve(true);
        return;
      }
      if (action.id === "modal-close" || action.hasAttribute("data-modal-cancel")) { closeModal(); return; }
      if (action.id === "add-event") { openEventForm(); return; }
      if (action.id === "month-prev") { state.month.setMonth(state.month.getMonth()-1); renderCalendar(); return; }
      if (action.id === "month-next") { state.month.setMonth(state.month.getMonth()+1); renderCalendar(); return; }
      if (action.id === "month-today") { state.month = new Date(new Date().getFullYear(),new Date().getMonth(),1); state.selectedDate = dateISO(new Date()); renderCalendar(); return; }
      if (action.id === "add-bucket") { openTaskForm(); return; }
      if (action.id === "create-album") { state.editingAlbum = null; openAlbumForm(); return; }
      if (action.id === "edit-album") {
        const album = state.albums.find(x => x.id === state.activeAlbumId);
        if (album) { state.editingAlbum = album.id; openAlbumForm(album); }
        return;
      }
      if (action.id === "upload-photo" || action.id === "empty-upload") { $("#gallery-file-input").click(); return; }
      if (action.id === "upload-voice") { $("#voice-file-input").click(); return; }
      if (action.id === "add-sticker") { $("#sticker-file-input").click(); return; }
      if (action.id === "add-note") { state.editingNote = null; openNoteForm(); return; }
      if (action.id === "refresh-storage") { await refreshStorage(); toast("Storage usage refreshed."); return; }
      if (action.dataset.openChatImage) { await openChatImage(action.dataset.openChatImage); return; }
      if (action.id === "chat-photo-button") { $("#chat-image-input").click(); return; }
      if (action.id === "chat-audio-button") { return; }
      if (action.id === "chat-sticker-button") { await openStickerPicker(); return; }
      if (action.id === "send-message") { return; }
      if (action.id === "select-all-export") {
        const checks = $$('#export-form input[name="export"]');
        const allOn = checks.every(x => x.checked);
        checks.forEach(x => x.checked = !allOn);
        return;
      }
      if (action.dataset.calendarDate) { state.selectedDate = action.dataset.calendarDate; renderCalendar(); return; }
      if (action.dataset.deleteEvent) {
        const result = await sb.from("relationship_events").delete().eq("id",action.dataset.deleteEvent);
        if (result.error) throw result.error;
        state.events = state.events.filter(x => x.id !== action.dataset.deleteEvent); renderAll(); toast("Date removed."); return;
      }
      if (action.dataset.bucketCheck) { await markTask(action.dataset.bucketCheck,action.checked); return; }
      if (action.dataset.deleteBucket) { await removeRow("relationship_events",action.dataset.deleteBucket,"tasks"); toast("Idea removed."); return; }
      if (action.dataset.galleryFilter) {
        state.galleryFilter = action.dataset.galleryFilter;
        $$("#gallery-album-view [data-gallery-filter]").forEach(x => x.classList.toggle("active",x === action));
        renderGallery(); return;
      }
      if (action.dataset.openAlbum) { state.activeAlbumId = action.dataset.openAlbum; renderAlbumDetail(); return; }
      if (action.dataset.openPhoto) {
        await openGalleryViewer(action.dataset.openPhoto);
        return;
      }
      if (action.dataset.galleryViewerPrev) {
        await openGalleryViewer(action.dataset.galleryViewerPrev);
        return;
      }
      if (action.dataset.galleryViewerNext) {
        await openGalleryViewer(action.dataset.galleryViewerNext);
        return;
      }
      if (action.dataset.deletePhoto) { await deletePhoto(action.dataset.deletePhoto); return; }
      if (action.dataset.changeVoice) { await changeVoiceCategory(action.dataset.changeVoice); return; }
      if (action.dataset.playVoice) { await playVoice(action.dataset.playVoice); return; }
      if (action.dataset.deleteVoice) { await removeVoice(action.dataset.deleteVoice); return; }
      if (action.dataset.stickerCategory) {
        if (action.closest("#sticker-picker-categories")) {
          state.stickerPickerFilter = action.dataset.stickerCategory;
          await renderStickerPicker();
        } else {
          state.stickerFilter = action.dataset.stickerCategory;
          $$("#sticker-tabs [data-sticker-category]").forEach(x => x.classList.toggle("active",x === action));
          await renderStickers();
        }
        return;
      }
      if (action.dataset.deleteSticker) { await removeSticker(action.dataset.deleteSticker); return; }
      if (action.dataset.reactMessage) { await toggleReaction(action.dataset.reactMessage); return; }
      if (action.dataset.saveMessage) { await saveMessage(action.dataset.saveMessage); return; }
      if (action.dataset.copyPhoto) { await copyChatPhotoToGallery(action.dataset.copyPhoto); return; }
      if (action.dataset.copyVoice) { await copyChatVoiceToLibrary(action.dataset.copyVoice); return; }
      if (action.dataset.sendSticker) { await sendSticker(action.dataset.sendSticker); return; }
      if (action.dataset.togglePin) {
        const row = state.saved.find(x => String(x.id) === String(action.dataset.togglePin));
        if (!row) return;
        const result = await sb.rpc("set_message_saved",{p_message_id:Number(row.message_id),p_saved:true,p_pinned:!row.pinned});
        if (result.error) throw result.error;
        await loadSaved();
        renderSaved(); return;
      }
      if (action.dataset.unsaveMessage) {
        const row = state.saved.find(x => String(x.id) === String(action.dataset.unsaveMessage));
        if (!row) return;
        await saveMessage(row.message_id);
        return;
      }
      if (action.dataset.editNote) {
        const note = state.notes.find(x => x.id === action.dataset.editNote);
        if (note) { state.editingNote = note.id; openNoteForm(note); }
        return;
      }
      if (action.dataset.deleteNote) { await removeNote(action.dataset.deleteNote); return; }
      if (action.dataset.searchPage) { hideSearch(); showPage(action.dataset.searchPage); return; }
    } catch (error) {
      console.error("Lovers action failed:",error);
      toast(error.message || "That action could not be completed.");
    }
  });

  document.addEventListener("submit",handleSubmit);
  document.addEventListener("change",async event => {
    const checkbox = event.target.closest("[data-bucket-check]");
    if (!checkbox) return;
    try { await markTask(checkbox.dataset.bucketCheck,checkbox.checked); }
    catch (error) { toast(error.message || "The bucket-list item could not be updated."); }
  });
  $("#gallery-file-input").addEventListener("change",event => {
    const files = [...(event.target.files || [])];
    if (files.length) openPhotoUploadForm(files);
  });
  $("#voice-file-input").addEventListener("change",event => {
    const file = event.target.files?.[0];
    if (file) openVoiceUploadForm(file);
  });
  $("#sticker-file-input").addEventListener("change",event => {
    const file = event.target.files?.[0];
    if (file) openStickerUploadForm(file);
  });
  $("#chat-image-input").addEventListener("change",async event => {
    const file = event.target.files?.[0]; event.target.value = "";
    try { if (file) await sendChatFile(file,"image"); } catch (error) { toast(error.message); }
  });


  const recordButton = $("#chat-audio-button");
  const beginVoiceRecording = async event => {
    if (chatMediaRecorder || !recordButton) return;
    if (!navigator.mediaDevices?.getUserMedia || !window.MediaRecorder) {
      toast("Voice recording is not supported in this browser.");
      return;
    }
    try {
      chatMediaStream = await navigator.mediaDevices.getUserMedia({audio:true});
      const preferred = ["audio/webm;codecs=opus","audio/webm","audio/mp4"].find(type => MediaRecorder.isTypeSupported?.(type));
      chatMediaRecorder = preferred ? new MediaRecorder(chatMediaStream,{mimeType:preferred}) : new MediaRecorder(chatMediaStream);
      chatAudioChunks = [];
      chatRecordingStartedAt = Date.now();
      chatRecordingPointer = event.pointerId;
      chatMediaRecorder.addEventListener("dataavailable", e => { if (e.data?.size) chatAudioChunks.push(e.data); });
      chatMediaRecorder.addEventListener("stop", async () => {
        const mime = chatMediaRecorder?.mimeType || chatAudioChunks[0]?.type || "audio/webm";
        const blob = new Blob(chatAudioChunks,{type:mime});
        const elapsed = Date.now() - chatRecordingStartedAt;
        chatMediaStream?.getTracks().forEach(track => track.stop());
        chatMediaStream = null;
        chatMediaRecorder = null;
        chatAudioChunks = [];
        recordButton.classList.remove("recording");
        $(".chat-compose")?.classList.remove("recording");
        recordButton.textContent = "🎙";
        recordButton.title = "Hold to record, release to send";
        if (elapsed < 600 || blob.size < 500) {
          toast("Voice message too short.");
          return;
        }
        const ext = mime.includes("mp4") ? "m4a" : mime.includes("ogg") ? "ogg" : "webm";
        const file = new File([blob],"voice-message." + ext,{type:mime.split(";")[0]});
        try { await sendChatFile(file,"audio"); }
        catch (error) { toast(error.message || "Voice message could not be sent."); }
      },{once:true});
      chatMediaRecorder.start();
      recordButton.classList.add("recording");
      $(".chat-compose")?.classList.add("recording");
      recordButton.textContent = "●";
      recordButton.title = "Release to send voice message";
      recordButton.setPointerCapture?.(event.pointerId);
      event.preventDefault();
    } catch (error) {
      chatMediaStream?.getTracks().forEach(track => track.stop());
      chatMediaStream = null;
      chatMediaRecorder = null;
      toast(error.name === "NotAllowedError" ? "Allow microphone access to record a voice message." : "Could not start voice recording.");
    }
  };
  const finishVoiceRecording = event => {
    if (!chatMediaRecorder || (chatRecordingPointer !== null && event.pointerId !== chatRecordingPointer)) return;
    chatRecordingPointer = null;
    if (chatMediaRecorder.state === "recording") chatMediaRecorder.stop();
    event.preventDefault();
  };
  recordButton.addEventListener("pointerdown",beginVoiceRecording);
  recordButton.addEventListener("pointerup",finishVoiceRecording);
  recordButton.addEventListener("pointercancel",finishVoiceRecording);
  recordButton.addEventListener("lostpointercapture",finishVoiceRecording);

    $("#send-message").addEventListener("click",sendTextMessage);
  $("#chat-message-input").addEventListener("keydown",event => {
    if (event.key === "Enter" && !event.shiftKey) {
      event.preventDefault();
      sendTextMessage();
    }
  });
  $("#gallery-back").addEventListener("click",returnToAlbumOverview);
  // Chat search is handled by the global search overlay.
  $("#chat-messages").addEventListener("scroll",() => {
    closeMessageContextMenu();
    if (!chatTopScrollLocked && !chatRefreshInFlight && $("#chat-messages").scrollTop < 40) {
      loadOlderMessages();
    }
  });
  document.addEventListener("visibilitychange",syncOpenChat);
  window.addEventListener("focus",syncOpenChat);
  window.addEventListener("online",syncOpenChat);
  $("#global-search-input").addEventListener("input",event => {
    clearTimeout(window.__loversSearchTimer);
    window.__loversSearchTimer = setTimeout(() => searchEverywhere(event.target.value),250);
  });
  $("#search-overlay").addEventListener("click",event => {
    if (event.target.id === "search-overlay") hideSearch();
  });
  $("#modal-backdrop").addEventListener("click",event => {
    if (event.target.id === "modal-backdrop" && state.user) closeModal();
  });
  document.addEventListener("keydown",event => {
    const photoCard = event.target.closest?.("[data-open-photo]");
    if (photoCard && (event.key === "Enter" || event.key === " ")) {
      event.preventDefault();
      openGalleryViewer(photoCard.dataset.openPhoto);
      return;
    }
    if (galleryViewerPhotoId && (event.key === "ArrowLeft" || event.key === "ArrowRight")) {
      const active = state.photos.find(photo => String(photo.id) === String(galleryViewerPhotoId));
      const photos = active ? state.photos.filter(photo => photo.album_id === active.album_id).sort((a,b) => String(b.photo_date).localeCompare(String(a.photo_date))) : [];
      const index = photos.findIndex(photo => String(photo.id) === String(galleryViewerPhotoId));
      if (index >= 0 && photos.length > 1) {
        event.preventDefault();
        const offset = event.key === "ArrowRight" ? 1 : -1;
        openGalleryViewer(photos[(index + offset + photos.length) % photos.length].id);
        return;
      }
    }
    if (event.key === "Escape") {
      closeMessageContextMenu();
      hideSearch();
      if (state.user) closeModal();
    }
    if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "k") {
      event.preventDefault(); showSearch();
    }
  });
  window.setInterval(() => {
    if ($("#timer-days")) renderTimerOnly();
  },1000);
}

function renderTimerOnly() {
  let seconds = Math.max(0,Math.floor((Date.now() - START_DATE.getTime()) / 1000));
  const days = Math.floor(seconds / 86400); seconds %= 86400;
  const hours = Math.floor(seconds / 3600); seconds %= 3600;
  const minutes = Math.floor(seconds / 60); seconds %= 60;
  $("#timer-days").textContent = days;
  $("#timer-hours").textContent = String(hours).padStart(2,"0");
  $("#timer-minutes").textContent = String(minutes).padStart(2,"0");
  $("#timer-seconds").textContent = String(seconds).padStart(2,"0");
}

async function init() {
  wireEvents();
  renderTimerOnly();
  setConnectedLabel(false);
  const result = await sb.auth.getSession();
  if (result.error) {
    showAuthGate(result.error.message);
    return;
  }
  if (result.data.session?.user) await boot(result.data.session.user);
  else showAuthGate();
  sb.auth.onAuthStateChange((event,session) => {
    if (event === "SIGNED_OUT") {
      if (state.channel) sb.removeChannel(state.channel);
      if (chatPollingTimer) window.clearInterval(chatPollingTimer);
      chatPollingTimer = null;
      state.user = null; state.me = null; state.partner = null;
      state.events = []; state.tasks = []; state.albums = []; state.photos = [];
      state.messages = []; state.voices = []; state.stickers = []; state.notes = []; state.saved = [];
      state.reactions = [];
      state.mediaUrls.clear();
      state.activeAlbumId = null;
      state.storageBytes = 0;
      state.storageCounts = {photos:0,videos:0,voices:0,other:0};
      state.storageBreakdown = {photos:0,videos:0,voices:0,other:0};
      setConnectedLabel(false);
      renderAll();
      showAuthGate("You have signed out.");
    }
  });
}

init().catch(error => {
  console.error("Lovers could not start:",error);
  showAuthGate("The connection could not start. Refresh the page and try again.");
});
