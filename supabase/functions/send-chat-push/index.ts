import { withSupabase } from "npm:@supabase/server@^1";
import * as webpush from "jsr:@negrel/webpush@0.5.0";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

function jsonResponse(payload: unknown, status = 200) {
  return new Response(JSON.stringify(payload), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

function notificationBody(message: {
  kind: string;
  body: string | null;
}) {
  if (message.kind === "image") return "Sent a photo";
  if (message.kind === "audio") return "Sent a voice message";
  if (message.kind === "sticker") return "Sent a sticker";

  const plain = (message.body || "").replace(/\s+/g, " ").trim();
  if (!plain) return "You have a new message";
  return plain.length > 140 ? plain.slice(0, 137) + "..." : plain;
}

async function sendBrowserPush(
  context: any,
  receiverId: string,
  senderId: string,
  title: string,
  body: string,
  messageId: number,
) {
  const { data: rows, error } = await context.supabaseAdmin
    .from("relationship_web_push_subscriptions")
    .select("endpoint, subscription")
    .eq("user_id", receiverId);

  if (error) throw new Error("Could not load browser push subscriptions.");
  if (!rows?.length) {
    return { sent: 0, failed: 0, skipped: "No browser subscriptions are registered." };
  }

  const rawKeys = Deno.env.get("VAPID_KEYS_JSON");
  if (!rawKeys) {
    return { sent: 0, failed: 0, skipped: "VAPID_KEYS_JSON is not configured." };
  }

  let exportedVapidKeys: webpush.ExportedVapidKeys;
  try {
    exportedVapidKeys = JSON.parse(rawKeys) as webpush.ExportedVapidKeys;
  } catch {
    return { sent: 0, failed: rows.length, skipped: "VAPID_KEYS_JSON is not valid JSON." };
  }

  const vapidKeys = await webpush.importVapidKeys(exportedVapidKeys, {
    extractable: false,
  });
  const appServer = await webpush.ApplicationServer.new({
    contactInformation: Deno.env.get("VAPID_SUBJECT") ||
      "https://christopher3105.github.io/lovers/",
    vapidKeys,
  });

  const payload = JSON.stringify({
    title,
    body,
    peerId: senderId,
    messageId: String(messageId),
    tag: "lovers-chat-" + senderId,
    url: "./",
  });

  const results = await Promise.all(rows.map(async (row: {
    endpoint: string;
    subscription: webpush.PushSubscription;
  }) => {
    try {
      if (!row.subscription?.endpoint || !row.subscription?.keys?.p256dh ||
          !row.subscription?.keys?.auth || row.subscription.endpoint !== row.endpoint) {
        throw new Error("Invalid browser push subscription.");
      }

      const subscriber = appServer.subscribe(row.subscription);
      await subscriber.pushTextMessage(payload, {
        ttl: 3600,
        urgency: webpush.Urgency.High,
      });
      return { endpoint: row.endpoint, ok: true, stale: false };
    } catch (error) {
      const status = (error as { response?: Response })?.response?.status;
      return {
        endpoint: row.endpoint,
        ok: false,
        stale: status === 404 || status === 410,
      };
    }
  }));

  const staleEndpoints = results.filter((result) => result.stale).map((result) => result.endpoint);
  if (staleEndpoints.length) {
    await context.supabaseAdmin
      .from("relationship_web_push_subscriptions")
      .delete()
      .eq("user_id", receiverId)
      .in("endpoint", staleEndpoints);
  }

  return {
    sent: results.filter((result) => result.ok).length,
    failed: results.filter((result) => !result.ok).length,
    skipped: null,
  };
}

const authenticatedHandler = withSupabase(
  { auth: "user" },
  async (request, context) => {
    if (request.method !== "POST") return jsonResponse({ error: "Method not allowed." }, 405);

    const senderId = context.userClaims?.id || context.jwtClaims?.sub || context.userClaims?.sub;
    if (!senderId) {
      console.warn("Push request had no authenticated user identity.");
      return jsonResponse({ error: "Sign-in required." }, 401);
    }

    let body: { message_id?: number | string };
    try {
      body = await request.json();
    } catch {
      return jsonResponse({ error: "Invalid JSON body." }, 400);
    }

    const messageId = Number(body.message_id);
    if (!Number.isSafeInteger(messageId) || messageId <= 0) {
      return jsonResponse({ error: "A valid message_id is required." }, 400);
    }

    // Verify through the sender's own RLS context that this message belongs to them.
    const { data: message, error: messageError } = await context.supabase
      .from("messages")
      .select("id, sender_id, receiver_id, kind, body, deleted_at")
      .eq("id", messageId)
      .maybeSingle();

    if (messageError) return jsonResponse({ error: "Could not verify the message." }, 500);
    if (!message) return jsonResponse({ error: "Message not found." }, 404);
    if (message.sender_id !== senderId) {
      return jsonResponse({ error: "You can only notify for your own messages." }, 403);
    }
    if (message.deleted_at) return jsonResponse({ ok: true, skipped: "deleted" });

    const { data: senderProfile, error: profileError } = await context.supabaseAdmin
      .from("profiles")
      .select("display_name, username")
      .eq("id", message.sender_id)
      .maybeSingle();

    if (profileError) console.warn("Could not load the sender profile for the push notification.");

    const senderName = senderProfile?.display_name?.trim() ||
      senderProfile?.username?.trim() || "New message";
    let browser = { sent: 0, failed: 0, skipped: null as string | null };

    try {
      browser = await sendBrowserPush(
        context,
        message.receiver_id,
        message.sender_id,
        senderName,
        notificationBody(message),
        message.id,
      );
    } catch (error) {
      console.error("Browser push delivery failed:", error);
      browser = {
        sent: 0,
        failed: 0,
        skipped: "Browser push delivery failed; check VAPID configuration.",
      };
    }

    return jsonResponse({ ok: true, sent: browser.sent, browser });
  },
);

Deno.serve(async (request) => {
  if (request.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }

  try {
    const response = await authenticatedHandler(request);
    const headers = new Headers(response.headers);
    for (const [key, value] of Object.entries(corsHeaders)) {
      headers.set(key, value);
    }
    return new Response(response.body, {
      status: response.status,
      statusText: response.statusText,
      headers,
    });
  } catch (error) {
    console.error("send-chat-push request failed:", error);
    return jsonResponse({ error: "Unable to process push request." }, 500);
  }
});
