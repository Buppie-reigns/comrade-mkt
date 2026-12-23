-- COMRADE MKT: private in-app notifications
-- Run once in the Supabase SQL Editor.

CREATE TABLE IF NOT EXISTS public.marketplace_notifications (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  recipient_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  actor_id uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  notification_type text NOT NULL,
  title text NOT NULL,
  body text NOT NULL DEFAULT '',
  entity_id uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  read_at timestamptz
);

CREATE INDEX IF NOT EXISTS marketplace_notifications_recipient_created_idx
  ON public.marketplace_notifications (recipient_id, created_at DESC);
CREATE INDEX IF NOT EXISTS marketplace_notifications_unread_idx
  ON public.marketplace_notifications (recipient_id, read_at)
  WHERE read_at IS NULL;

ALTER TABLE public.marketplace_notifications ENABLE ROW LEVEL SECURITY;
GRANT SELECT ON public.marketplace_notifications TO authenticated;
GRANT UPDATE(read_at) ON public.marketplace_notifications TO authenticated;

DROP POLICY IF EXISTS "Members can read their own notifications" ON public.marketplace_notifications;
CREATE POLICY "Members can read their own notifications"
ON public.marketplace_notifications FOR SELECT TO authenticated
USING (recipient_id = auth.uid());

DROP POLICY IF EXISTS "Members can mark their own notifications read" ON public.marketplace_notifications;
CREATE POLICY "Members can mark their own notifications read"
ON public.marketplace_notifications FOR UPDATE TO authenticated
USING (recipient_id = auth.uid())
WITH CHECK (recipient_id = auth.uid());

CREATE OR REPLACE FUNCTION public.create_marketplace_notification(
  p_recipient uuid,
  p_actor uuid,
  p_type text,
  p_title text,
  p_body text,
  p_entity uuid DEFAULT NULL
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF p_recipient IS NOT NULL AND (p_actor IS NULL OR p_recipient <> p_actor) THEN
    INSERT INTO public.marketplace_notifications
      (recipient_id, actor_id, notification_type, title, body, entity_id)
    VALUES (p_recipient, p_actor, p_type, p_title, COALESCE(p_body,''), p_entity);
  END IF;
END;
$$;

REVOKE ALL ON FUNCTION public.create_marketplace_notification(uuid, uuid, text, text, text, uuid) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.notify_marketplace_message()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  recipient uuid;
  sender_name text;
BEGIN
  SELECT CASE WHEN NEW.sender_id = c.buyer_id THEN c.seller_id ELSE c.buyer_id END
    INTO recipient
  FROM public.marketplace_conversations c
  WHERE c.id = NEW.conversation_id
    AND (NEW.sender_id = c.buyer_id OR NEW.sender_id = c.seller_id);

  SELECT COALESCE(p.display_name, 'A COMRADE')
    INTO sender_name
  FROM public.profiles p WHERE p.id = NEW.sender_id;

  PERFORM public.create_marketplace_notification(
    recipient, NEW.sender_id, 'chat_message', 'New message',
    COALESCE(sender_name, 'A COMRADE') || ' sent you a message.',
    NEW.conversation_id
  );
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS marketplace_message_notification ON public.marketplace_messages;
CREATE TRIGGER marketplace_message_notification
AFTER INSERT ON public.marketplace_messages
FOR EACH ROW EXECUTE FUNCTION public.notify_marketplace_message();

CREATE OR REPLACE FUNCTION public.notify_marketplace_transaction()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  item_title text;
BEGIN
  SELECT title INTO item_title FROM public.products WHERE id = NEW.product_id;

  IF TG_OP = 'INSERT' THEN
    PERFORM public.create_marketplace_notification(
      NEW.seller_id, NEW.buyer_id, 'transaction_request', 'Purchase confirmation requested',
      'A buyer says they purchased ' || COALESCE(item_title, 'your item') || '.',
      NEW.id
    );
  ELSIF NEW.status IS DISTINCT FROM OLD.status AND NEW.status = 'completed' THEN
    PERFORM public.create_marketplace_notification(
      NEW.buyer_id, NEW.seller_id, 'transaction_completed', 'Sale confirmed',
      'The seller confirmed your purchase of ' || COALESCE(item_title, 'an item') || '. You can now leave a review.',
      NEW.id
    );
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS marketplace_transaction_notification_insert ON public.marketplace_transactions;
CREATE TRIGGER marketplace_transaction_notification_insert
AFTER INSERT ON public.marketplace_transactions
FOR EACH ROW EXECUTE FUNCTION public.notify_marketplace_transaction();

DROP TRIGGER IF EXISTS marketplace_transaction_notification_update ON public.marketplace_transactions;
CREATE TRIGGER marketplace_transaction_notification_update
AFTER UPDATE OF status ON public.marketplace_transactions
FOR EACH ROW EXECUTE FUNCTION public.notify_marketplace_transaction();

CREATE OR REPLACE FUNCTION public.notify_marketplace_review()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  reviewer_name text;
BEGIN
  SELECT COALESCE(display_name, 'A COMRADE') INTO reviewer_name
  FROM public.profiles WHERE id = NEW.reviewer_id;

  PERFORM public.create_marketplace_notification(
    NEW.reviewee_id, NEW.reviewer_id, 'new_review', 'New seller review',
    COALESCE(reviewer_name, 'A COMRADE') || ' left you a verified review.',
    NEW.transaction_id
  );
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS marketplace_review_notification ON public.marketplace_reviews;
CREATE TRIGGER marketplace_review_notification
AFTER INSERT ON public.marketplace_reviews
FOR EACH ROW EXECUTE FUNCTION public.notify_marketplace_review();

-- Supabase Realtime delivers newly-created notifications to their owners.
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime'
      AND schemaname = 'public'
      AND tablename = 'marketplace_notifications'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.marketplace_notifications;
  END IF;
END
$$;


-- Notify sellers when an administrator or workflow changes a listing's status.
CREATE OR REPLACE FUNCTION public.notify_marketplace_listing_status()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NEW.status IS DISTINCT FROM OLD.status THEN
    PERFORM public.create_marketplace_notification(
      NEW.seller_id, NULL, 'listing_status', 'Listing status updated',
      'The status of "' || COALESCE(NEW.title, 'your listing') || '" is now ' || COALESCE(NEW.status, 'updated') || '.',
      NEW.id
    );
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS marketplace_listing_status_notification ON public.products;
CREATE TRIGGER marketplace_listing_status_notification
AFTER UPDATE OF status ON public.products
FOR EACH ROW EXECUTE FUNCTION public.notify_marketplace_listing_status();

-- Notify a member when their account is suspended or reinstated.
CREATE OR REPLACE FUNCTION public.notify_marketplace_account_status()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NEW.is_suspended IS DISTINCT FROM OLD.is_suspended THEN
    IF NEW.is_suspended THEN
      PERFORM public.create_marketplace_notification(
        NEW.id, NULL, 'account_suspended', 'Account access restricted',
        'Your account has been suspended. Open your profile to review the appeal instructions.',
        NEW.id
      );
    ELSE
      PERFORM public.create_marketplace_notification(
        NEW.id, NULL, 'account_reinstated', 'Account access restored',
        'Your account suspension has been lifted. You can use the marketplace again.',
        NEW.id
      );
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS marketplace_account_status_notification ON public.profiles;
CREATE TRIGGER marketplace_account_status_notification
AFTER UPDATE OF is_suspended ON public.profiles
FOR EACH ROW EXECUTE FUNCTION public.notify_marketplace_account_status();
