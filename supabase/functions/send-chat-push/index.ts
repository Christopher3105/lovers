import { withSupabase } from "npm:@supabase/server@^1";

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

const authenticatedHandler = withSupabase(
  { auth: "user" },
  async (request, context) => {
    if (request.method !== "POST") {
      return jsonResponse({ error: "Method not allowed." }, 405);
    }

    // @supabase/server exposes the authenticated user ID as userClaims.id.
    // jwtClaims.sub is the underlying JWT subject and is kept as a fallback.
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

    // Read through the caller's own RLS context. The caller can only notify
    // for a message they actually sent.
    const { data: message, error: messageError } = await context.supabase
      .from("messages")
      .select("id, sender_id, receiver_id, kind, body, deleted_at")
      .eq("id", messageId)
      .maybeSingle();

    if (messageError) {
      return jsonResponse({ error: "Could not verify the message." }, 500);
    }
    if (!message) return jsonResponse({ error: "Message not found." }, 404);
    if (message.sender_id !== senderId) {
      return jsonResponse({ error: "You can only notify for your own messages." }, 403);
    }
    if (message.deleted_at) return jsonResponse({ ok: true, skipped: "deleted" });

    const { data: devices, error: devicesError } = await context.supabaseAdmin
      .from("relationship_push_tokens")
      .select("token")
      .eq("user_id", message.receiver_id)
      .eq("platform", "android");

    if (devicesError) {
      return jsonResponse({ error: "Could not load notification devices." }, 500);
    }
    if (!devices?.length) return jsonResponse({ ok: true, sent: 0 });

    const rawServiceAccount = Deno.env.get("FIREBASE_SERVICE_ACCOUNT_JSON");
    if (!rawServiceAccount) {
      return jsonResponse({
        error: "Firebase is not configured yet. Add FIREBASE_SERVICE_ACCOUNT_JSON to Supabase Edge Function secrets.",
      }, 503);
    }

    let serviceAccount: {
      project_id: string;
      client_email: string;
      private_key: string;
    };
    try {
      serviceAccount = JSON.parse(rawServiceAccount);
    } catch {
      return jsonResponse({ error: "FIREBASE_SERVICE_ACCOUNT_JSON is not valid JSON." }, 500);
    }

    if (!serviceAccount.project_id || !serviceAccount.client_email || !serviceAccount.private_key) {
      return jsonResponse({ error: "Firebase service account JSON is missing required fields." }, 500);
    }

    try {
      const accessToken = await getFirebaseAccessToken(serviceAccount);
      const endpoint = "https://fcm.googleapis.com/v1/projects/" +
        encodeURIComponent(serviceAccount.project_id) + "/messages:send";
      const preview = notificationBody(message);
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
              notification: {
                title: "My Partner",
                body: preview,
              },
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

      return jsonResponse({
        ok: true,
        sent: results.filter((result) => result.ok).length,
        failed: results.filter((result) => !result.ok).length,
      });
    } catch (error) {
      console.error("Push delivery failed:", error);
      return jsonResponse({ error: "Push delivery failed. Check Firebase configuration." }, 502);
    }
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
