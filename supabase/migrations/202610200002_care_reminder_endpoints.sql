-- Chromium (jmt17.google.com) and Microsoft Edge (Windows Push Notification Services) endpoints.
-- Same allowlist as lib/care/reminders.ts. WNS carries its capability only in ?token=.
create or replace function public.care_reminder_endpoint(e text) returns boolean language sql immutable set search_path='' as $$
 select length(e)<=2048 and (e ~ '^https://fcm\.googleapis\.com/(fcm/send|wp)/[A-Za-z0-9_:-]+$'
 or e ~ '^https://jmt17\.google\.com/fcm/send/[A-Za-z0-9_:-]+$'
 or e ~ '^https://updates\.push\.services\.mozilla\.com/wpush/v[12]/[A-Za-z0-9_=-]+$'
 or e ~ '^https://([a-z0-9-]+\.)*push\.apple\.com/[A-Za-z0-9_/-]+$'
 or e ~ '^https://[a-z0-9-]+\.notify\.windows\.com/w/\?token=[A-Za-z0-9%_.=+/-]+$');
$$;
