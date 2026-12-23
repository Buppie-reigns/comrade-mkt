-- COMRADE MKT: private buyer-seller chat
-- Run once in the Supabase SQL Editor. No service-role key is used by the browser.

CREATE TABLE IF NOT EXISTS public.marketplace_conversations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  buyer_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  seller_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  product_id uuid NOT NULL REFERENCES public.products(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT marketplace_conversations_distinct_users CHECK (buyer_id <> seller_id),
  CONSTRAINT marketplace_conversations_unique_product_chat UNIQUE (buyer_id, seller_id, product_id)
);

CREATE TABLE IF NOT EXISTS public.marketplace_messages (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  conversation_id uuid NOT NULL REFERENCES public.marketplace_conversations(id) ON DELETE CASCADE,
  sender_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  body text NOT NULL CHECK (char_length(trim(body)) BETWEEN 1 AND 2000),
  created_at timestamptz NOT NULL DEFAULT now(),
  read_at timestamptz
);

CREATE INDEX IF NOT EXISTS marketplace_conversations_buyer_updated_idx
  ON public.marketplace_conversations (buyer_id, updated_at DESC);
CREATE INDEX IF NOT EXISTS marketplace_conversations_seller_updated_idx
  ON public.marketplace_conversations (seller_id, updated_at DESC);
CREATE INDEX IF NOT EXISTS marketplace_messages_conversation_created_idx
  ON public.marketplace_messages (conversation_id, created_at);

ALTER TABLE public.marketplace_conversations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.marketplace_messages ENABLE ROW LEVEL SECURITY;

GRANT SELECT, INSERT ON public.marketplace_conversations TO authenticated;
GRANT SELECT, INSERT ON public.marketplace_messages TO authenticated;
GRANT UPDATE(read_at) ON public.marketplace_messages TO authenticated;

DROP POLICY IF EXISTS "Chat participants can view conversations" ON public.marketplace_conversations;
CREATE POLICY "Chat participants can view conversations"
ON public.marketplace_conversations FOR SELECT TO authenticated
USING (auth.uid() = buyer_id OR auth.uid() = seller_id);

DROP POLICY IF EXISTS "Signed-in buyers can start chats for active listings" ON public.marketplace_conversations;
CREATE POLICY "Signed-in buyers can start chats for active listings"
ON public.marketplace_conversations FOR INSERT TO authenticated
WITH CHECK (
  auth.uid() = buyer_id
  AND buyer_id <> seller_id
  AND EXISTS (
    SELECT 1 FROM public.products p
    WHERE p.id = product_id
      AND p.seller_id = seller_id
      AND p.status = 'active'
  )
);

DROP POLICY IF EXISTS "Chat participants can read messages" ON public.marketplace_messages;
CREATE POLICY "Chat participants can read messages"
ON public.marketplace_messages FOR SELECT TO authenticated
USING (
  EXISTS (
    SELECT 1 FROM public.marketplace_conversations c
    WHERE c.id = conversation_id
      AND (auth.uid() = c.buyer_id OR auth.uid() = c.seller_id)
  )
);

DROP POLICY IF EXISTS "Chat participants can send their own messages" ON public.marketplace_messages;
CREATE POLICY "Chat participants can send their own messages"
ON public.marketplace_messages FOR INSERT TO authenticated
WITH CHECK (
  sender_id = auth.uid()
  AND EXISTS (
    SELECT 1 FROM public.marketplace_conversations c
    WHERE c.id = conversation_id
      AND (auth.uid() = c.buyer_id OR auth.uid() = c.seller_id)
  )
);

DROP POLICY IF EXISTS "Recipients can mark incoming messages as read" ON public.marketplace_messages;
CREATE POLICY "Recipients can mark incoming messages as read"
ON public.marketplace_messages FOR UPDATE TO authenticated
USING (
  sender_id <> auth.uid()
  AND EXISTS (
    SELECT 1 FROM public.marketplace_conversations c
    WHERE c.id = conversation_id
      AND (auth.uid() = c.buyer_id OR auth.uid() = c.seller_id)
  )
)
WITH CHECK (
  sender_id <> auth.uid()
  AND EXISTS (
    SELECT 1 FROM public.marketplace_conversations c
    WHERE c.id = conversation_id
      AND (auth.uid() = c.buyer_id OR auth.uid() = c.seller_id)
  )
);

CREATE OR REPLACE FUNCTION public.touch_marketplace_conversation()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  UPDATE public.marketplace_conversations
  SET updated_at = now()
  WHERE id = NEW.conversation_id;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS marketplace_message_touch_conversation ON public.marketplace_messages;
CREATE TRIGGER marketplace_message_touch_conversation
AFTER INSERT ON public.marketplace_messages
FOR EACH ROW EXECUTE FUNCTION public.touch_marketplace_conversation();

-- Enable Supabase Realtime for new chat messages (safe to run more than once).
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime'
      AND schemaname = 'public'
      AND tablename = 'marketplace_messages'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.marketplace_messages;
  END IF;
END
$$;
