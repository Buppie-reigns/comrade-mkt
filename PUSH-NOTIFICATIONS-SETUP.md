# COMRADE MKT phone push notifications

The website code, PWA manifest, service worker, subscription table migration and Supabase Edge Function are included in this repository.

## One-time Supabase setup

1. In Supabase Dashboard, open **Project Settings → Edge Functions → Secrets** and add:
   - `VAPID_PUBLIC_KEY`: the public VAPID key already embedded in `script.js`.
   - `VAPID_PRIVATE_KEY`: the matching private key supplied by the project owner.
   - `VAPID_SUBJECT`: a contact URI such as `mailto:YOUR-ADMIN-EMAIL`.
   - `COMRADE_PUSH_WEBHOOK_SECRET`: a long random secret. The exact same value must be stored in Supabase Vault.
2. In the Supabase SQL Editor, run `supabase/push-notifications.sql`. Before running it, uncomment the `vault.create_secret` statement and replace its placeholder with the exact `COMRADE_PUSH_WEBHOOK_SECRET` value from step 1. Run it once.
3. Deploy `supabase/functions/send-push` to project `kmkfexumqgutclcsqlja` using the Supabase CLI:
   `supabase functions deploy send-push --project-ref kmkfexumqgutclcsqlja`
4. Confirm the Edge Function secrets are saved and the SQL migration completed.

## User setup

Each member signs in on the website, opens Notifications, and taps **Enable phone notifications**. The browser asks for permission and saves that device's subscription to the member's account. Each device must be enabled separately.

## Platform notes

- The site must be served over HTTPS (GitHub Pages already uses HTTPS).
- Android Chrome/Edge supports web push. On iPhone/iPad, users must add the site to the Home Screen and open the installed web app before enabling notifications; supported iOS/iPadOS versions are required.
- Users can disable notifications from the same button. Browser/site notification permissions can also be changed in device settings.
- Push delivery depends on the browser/OS allowing background notifications and an active internet connection.
