import { withSupabase } from "npm:@supabase/server@^1";
import * as webpush from "jsr:@negrel/webpush@0.5.0";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

let cachedAccessToken = "";
let cachedAccessTokenExpiresAt = 0;

function jsonResponse(payload: unknown, status = 200) {
  return new Response(JSON.stringify(payload), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

function base64Url(bytes: Uint8Array) {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}

function jsonBase64Url(value: unknown) {
  return base64Url(new TextEncoder().encode(JSON.stringify(value)));
}

function privateKeyBytes(pem: string) {
  const base64 = pem
    .replace(/-----BEGIN PRIVATE KEY-----/g, "")
    .replace(/-----END PRIVATE KEY-----/g, "")
    .replace(/\s/g, "");
  const binary = atob(base64);
  return Uint8Array.from(binary, (char) => char.charCodeAt(0));
}

async function getFirebaseAccessToken(serviceAccount: {
  client_email: string;
  private_key: string;
}) {
  const now = Math.floor(Date.now() / 1000);
  if (cachedAccessToken && cachedAccessTokenExpiresAt > now + 60) {
    return cachedAccessToken;
  }

  const header = jsonBase64Url({ alg: "RS256", typ: "JWT" });
  const payload = jsonBase64Url({
    iss: serviceAccount.client_email,
    sub: serviceAccount.client_email,
    aud: "https://oauth2.googleapis.com/token",
    scope: "https://www.googleapis.com/auth/firebase.messaging",
    iat: now,
    exp: now + 3600,
  });
  const unsignedJwt = header + "." + payload;

  const key = await crypto.subtle.importKey(
    "pkcs8",
    privateKeyBytes(serviceAccount.private_key.replace(/\\n/g, "\n")),
    { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const signature = new Uint8Array(
    await crypto.subtle.sign(
      "RSASSA-PKCS1-v1_5",
      key,
      new TextEncoder().encode(unsignedJwt),
    ),
  );
  const assertion = unsignedJwt + "." + base64Url(signature);

  const response = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer",
      assertion,
    }),
  });
  const result = await response.json();

  if (!response.ok || !result.access_token) {
    throw new Error("Firebase OAuth token request failed.");
  }

  cachedAccessToken = result.access_token as string;
  cachedAccessTokenExpiresAt = now + Number(result.expires_in || 3600);
  return cachedAccessToken;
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
    if (request.method !== "POST") {
      return jsonResponse({ error: "Method not allowed." }, 405);
    }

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

    // Confirm through the caller's own RLS context that they sent this message.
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

    const [deviceResult, senderResult] = await Promise.all([
      context.supabaseAdmin
        .from("relationship_push_tokens")
        .select("token")
        .eq("user_id", message.receiver_id)
        .eq("platform", "android"),
      context.supabaseAdmin
        .from("profiles")
        .select("display_name, username")
        .eq("id", message.sender_id)
        .maybeSingle(),
    ]);

    if (deviceResult.error) {
      return jsonResponse({ error: "Could not load Android notification devices." }, 500);
    }

    const preview = notificationBody(message);
    const senderProfile = senderResult.data;
    const senderName = senderProfile?.display_name?.trim() ||
      senderProfile?.username?.trim() || "New message";

    let android = { sent: 0, failed: 0, skipped: null as string | null };
    const devices = deviceResult.data || [];

    if (devices.length) {
      const rawServiceAccount = Deno.env.get("FIREBASE_SERVICE_ACCOUNT_JSON");
      if (!rawServiceAccount) {
        android.skipped = "FIREBASE_SERVICE_ACCOUNT_JSON is not configured.";
      } else {
        try {
          const serviceAccount = JSON.parse(rawServiceAccount) as {
            project_id: string;
            client_email: string;
            private_key: string;
          };

          if (!serviceAccount.project_id || !serviceAccount.client_email || !serviceAccount.private_key) {
            throw new Error("Firebase service-account JSON is missing required fields.");
          }

          const accessToken = await getFirebaseAccessToken(serviceAccount);
          const endpoint = "https://fcm.googleapis.com/v1/projects/" +
            encodeURIComponent(serviceAccount.project_id) + "/messages:send";

          const results = await Promise.all(devices.map(async (device: { token: string }) => {
            const response = await fetch(endpoint, {
              method: "POST",
              headers: {
                "Authorization": "Bearer " + accessToken,
                "Content-Type": "application/json",
              },
              body: JSON.stringify({
                message: {
                  token: device.token,
                  notification: { title: senderName, body: preview },
                  data: {
                    peerId: String(message.sender_id),
                    messageId: String(message.id),
                  },
                  android: {
                    priority: "HIGH",
                    notification: {
                      channel_id: "lovers-messages",
                      sound: "default",
                      tag: "lovers-chat-" + String(message.sender_id),
                    },
                  },
                },
              }),
            });

            const result = await response.json().catch(() => ({}));
            const errorCode = result?.error?.details?.find(
              (detail: { errorCode?: string }) => detail?.errorCode,
            )?.errorCode;

            return {
              token: device.token,
              ok: response.ok,
              stale: errorCode === "UNREGISTERED",
            };
          }));

          const staleTokens = results.filter((result) => result.stale).map((result) => result.token);
          if (staleTokens.length) {
            await context.supabaseAdmin
              .from("relationship_push_tokens")
              .delete()
              .eq("user_id", message.receiver_id)
              .in("token", staleTokens);
          }

          android = {
            sent: results.filter((result) => result.ok).length,
            failed: results.filter((result) => !result.ok).length,
            skipped: null,
          };
        } catch (error) {
          console.error("Android push delivery failed:", error);
          android = {
            sent: 0,
            failed: devices.length,
            skipped: "Android Firebase delivery failed; check its server configuration.",
          };
        }
      }
    }

    let browser = { sent: 0, failed: 0, skipped: null as string | null };
    try {
      browser = await sendBrowserPush(
        context,
        message.receiver_id,
        message.sender_id,
        senderName,
        preview,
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

    return jsonResponse({
      ok: true,
      sent: android.sent + browser.sent,
      android,
      browser,
    });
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
