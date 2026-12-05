import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const allowedOrigins = new Set(
  (Deno.env.get("ALLOWED_ORIGINS") ?? "")
    .split(",")
    .map((origin) => origin.trim())
    .filter(Boolean),
);

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function corsHeaders(origin: string): Headers {
  return new Headers({
    "Access-Control-Allow-Origin": origin,
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Access-Control-Allow-Headers": "content-type",
    "Vary": "Origin",
  });
}

function jsonResponse(
  status: number,
  body: Record<string, string>,
  origin?: string,
): Response {
  const headers = new Headers({
    "Content-Type": "application/json; charset=utf-8",
    "Vary": "Origin",
  });

  if (origin) {
    for (const [name, value] of corsHeaders(origin)) {
      headers.set(name, value);
    }
  }

  return new Response(JSON.stringify(body), { status, headers });
}

function base64Encode(bytes: Uint8Array): string {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary);
}

function base64UrlEncode(value: string): string {
  return base64Encode(new TextEncoder().encode(value))
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/g, "");
}

function buildEmailMessage(
  sender: string,
  recipient: string,
  replyTo: string,
  name: string,
  message: string,
): string {
  const body = [
    `Name: ${name}`,
    `Email: ${replyTo}`,
    "",
    "Message:",
    message,
  ].join("\r\n");
  const encodedBody = base64Encode(new TextEncoder().encode(body))
    .match(/.{1,76}/g)
    ?.join("\r\n") ?? "";

  return [
    `From: ${sender}`,
    `To: ${recipient}`,
    `Reply-To: ${replyTo}`,
    "Subject: New message from your portfolio",
    "MIME-Version: 1.0",
    "Content-Type: text/plain; charset=UTF-8",
    "Content-Transfer-Encoding: base64",
    "",
    encodedBody,
  ].join("\r\n");
}

Deno.serve(async (request) => {
  const origin = request.headers.get("Origin");

  if (!origin || !allowedOrigins.has(origin)) {
    return jsonResponse(403, { error: "Origin not allowed." });
  }

  if (request.method === "OPTIONS") {
    return new Response(null, { status: 204, headers: corsHeaders(origin) });
  }

  if (request.method !== "POST") {
    return jsonResponse(405, { error: "Method not allowed." }, origin);
  }

  const contentType = request.headers.get("Content-Type")?.split(";")[0].trim().toLowerCase();
  if (contentType !== "application/json") {
    return jsonResponse(415, { error: "Expected a JSON request." }, origin);
  }

  let payload: unknown;
  try {
    payload = await request.json();
  } catch (error) {
    console.warn("Invalid JSON in contact form request.", error);
    return jsonResponse(400, { error: "Invalid request body." }, origin);
  }

  if (!isRecord(payload)) {
    return jsonResponse(400, { error: "Invalid request body." }, origin);
  }

  const { name, email, message, company } = payload;

  if (
    typeof name !== "string" ||
    typeof email !== "string" ||
    typeof message !== "string" ||
    typeof company !== "string"
  ) {
    return jsonResponse(400, { error: "All form fields must be text." }, origin);
  }

  if (company.trim() !== "") {
    return jsonResponse(400, { error: "Submission rejected." }, origin);
  }

  const cleanName = name.trim();
  const cleanEmail = email.trim();
  const cleanMessage = message.trim();
  const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

  if (
    cleanName.length < 1 ||
    cleanName.length > 100 ||
    cleanEmail.length < 3 ||
    cleanEmail.length > 254 ||
    !emailPattern.test(cleanEmail) ||
    cleanMessage.length < 1 ||
    cleanMessage.length > 5000
  ) {
    return jsonResponse(400, { error: "Please check your form details." }, origin);
  }

  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  const googleClientId = Deno.env.get("GOOGLE_CLIENT_ID");
  const googleClientSecret = Deno.env.get("GOOGLE_CLIENT_SECRET");
  const googleRefreshToken = Deno.env.get("GOOGLE_REFRESH_TOKEN");
  const notificationRecipient = Deno.env.get("CONTACT_NOTIFICATION_TO");
  const senderAddress = Deno.env.get("GMAIL_SENDER_EMAIL");

  if (
    !supabaseUrl ||
    !serviceRoleKey ||
    !googleClientId ||
    !googleClientSecret ||
    !googleRefreshToken ||
    !notificationRecipient ||
    !senderAddress ||
    !emailPattern.test(notificationRecipient) ||
    !emailPattern.test(senderAddress)
  ) {
    console.error("Missing or invalid contact function or Gmail configuration.");
    return jsonResponse(500, { error: "Contact service is not configured." }, origin);
  }

  const supabase = createClient(supabaseUrl, serviceRoleKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });

  const { error } = await supabase
    .from("contact_submissions")
    .insert({ name: cleanName, email: cleanEmail, message: cleanMessage });

  if (error) {
    console.error("Unable to store contact submission.", error);
    return jsonResponse(500, { error: "Unable to save your message." }, origin);
  }

  try {
    const tokenResponse = await fetch("https://oauth2.googleapis.com/token", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        client_id: googleClientId,
        client_secret: googleClientSecret,
        refresh_token: googleRefreshToken,
        grant_type: "refresh_token",
      }),
    });

    if (!tokenResponse.ok) {
      console.error(`Google OAuth token refresh returned ${tokenResponse.status}.`);
      return jsonResponse(
        502,
        { error: "Your message was saved, but its email notification failed. Please do not submit it again." },
        origin,
      );
    }

    const tokenPayload: unknown = await tokenResponse.json();
    if (!isRecord(tokenPayload) || typeof tokenPayload.access_token !== "string") {
      console.error("Google OAuth token response did not contain an access token.");
      return jsonResponse(
        502,
        { error: "Your message was saved, but its email notification failed. Please do not submit it again." },
        origin,
      );
    }

    const emailResponse = await fetch("https://gmail.googleapis.com/gmail/v1/users/me/messages/send", {
      method: "POST",
      headers: {
        "Authorization": `Bearer ${tokenPayload.access_token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        raw: base64UrlEncode(
          buildEmailMessage(senderAddress, notificationRecipient, cleanEmail, cleanName, cleanMessage),
        ),
      }),
    });

    if (!emailResponse.ok) {
      console.error(`Gmail API send returned ${emailResponse.status}.`);
      return jsonResponse(
        502,
        { error: "Your message was saved, but its email notification failed. Please do not submit it again." },
        origin,
      );
    }
  } catch (error) {
    console.error("Contact message was saved, but its Gmail notification request failed.", error);
    return jsonResponse(
      502,
      { error: "Your message was saved, but its email notification failed. Please do not submit it again." },
      origin,
    );
  }

  return jsonResponse(201, { message: "Message received." }, origin);
});