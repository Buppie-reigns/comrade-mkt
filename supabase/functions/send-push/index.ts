import { createClient } from "npm:@supabase/supabase-js@2";
import webpush from "npm:web-push";

const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const webhookSecret = Deno.env.get("COMRADE_PUSH_WEBHOOK_SECRET")!;
const vapidPublicKey = Deno.env.get("VAPID_PUBLIC_KEY")!;
const vapidPrivateKey = Deno.env.get("VAPID_PRIVATE_KEY")!;
const vapidSubject = Deno.env.get("VAPID_SUBJECT") || "mailto:admin@comrade-mkt.app";

webpush.setVapidDetails(vapidSubject, vapidPublicKey, vapidPrivateKey);
const admin = createClient(supabaseUrl, serviceRoleKey, { auth: { persistSession: false } });

Deno.serve(async (request) => {
  if (request.method !== "POST") return new Response("Method not allowed", { status: 405 });
  if (!webhookSecret || request.headers.get("x-push-webhook-secret") !== webhookSecret) {
    return new Response("Unauthorized", { status: 401 });
  }

  try {
    const payload = await request.json();
    const record = payload?.record;
    if (!record?.id || !record?.recipient_id) return new Response("Invalid notification record", { status: 400 });

    // Re-read the notification from the database rather than trusting arbitrary
    // text supplied by the webhook caller.
    const { data: notification, error: notificationError } = await admin
      .from("marketplace_notifications")
      .select("id,recipient_id,title,body,notification_type,entity_id")
      .eq("id", record.id)
      .eq("recipient_id", record.recipient_id)
      .maybeSingle();
    if (notificationError || !notification) return new Response("Notification not found", { status: 404 });

    const { data: subscriptions, error } = await admin
      .from("marketplace_push_subscriptions")
      .select("id,endpoint,p256dh,auth")
      .eq("user_id", notification.recipient_id);
    if (error) throw error;
    if (!subscriptions?.length) return Response.json({ sent: 0 });

    const baseUrl = "https://buppie-reigns.github.io/comrade-mkt/";
    const url = notification.notification_type === "chat_message" && notification.entity_id
      ? baseUrl + "?openChat=" + encodeURIComponent(notification.entity_id)
      : baseUrl + "?openNotifications=1";
    const message = JSON.stringify({
      title: notification.title || "COMRADE MKT",
      body: notification.body || "You have a new marketplace update.",
      url,
      tag: "comrade-mkt-" + notification.id
    });

    const results = await Promise.allSettled(subscriptions.map(async (row) => {
      try {
        await webpush.sendNotification({
          endpoint: row.endpoint,
          keys: { p256dh: row.p256dh, auth: row.auth }
        }, message, { TTL: 60 * 60 * 24 });
        return true;
      } catch (pushError) {
        const statusCode = (pushError as { statusCode?: number }).statusCode;
        if (statusCode === 404 || statusCode === 410) {
          await admin.from("marketplace_push_subscriptions").delete().eq("id", row.id);
        }
        throw pushError;
      }
    }));

    const sent = results.filter(result => result.status === "fulfilled").length;
    return Response.json({ sent, failed: results.length - sent });
  } catch (error) {
    console.error("Push delivery failed", error);
    return new Response("Push delivery failed", { status: 500 });
  }
});
