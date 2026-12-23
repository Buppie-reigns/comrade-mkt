-- COMRADE MKT: consolidate chats into one direct conversation per buyer/seller pair.
-- Run once in the Supabase SQL Editor after the frontend update is deployed.

BEGIN;

-- Keep the oldest conversation for each buyer/seller pair and move every
-- message from duplicate product-specific conversations into that thread.
CREATE TEMP TABLE chat_conversation_merge AS
WITH ranked AS (
  SELECT
    id,
    buyer_id,
    seller_id,
    product_id,
    updated_at,
    FIRST_VALUE(id) OVER (
      PARTITION BY buyer_id, seller_id
      ORDER BY created_at ASC, id ASC
    ) AS keep_id,
    ROW_NUMBER() OVER (
      PARTITION BY buyer_id, seller_id
      ORDER BY created_at ASC, id ASC
    ) AS position
  FROM public.marketplace_conversations
)
SELECT id AS old_id, keep_id, buyer_id, seller_id
FROM ranked
WHERE position > 1;

UPDATE public.marketplace_messages AS m
SET conversation_id = merge.keep_id
FROM chat_conversation_merge AS merge
WHERE m.conversation_id = merge.old_id;

-- Keep existing chat-message notifications pointing at the surviving thread.
UPDATE public.marketplace_notifications AS n
SET entity_id = merge.keep_id
FROM chat_conversation_merge AS merge
WHERE n.entity_id = merge.old_id;

-- Keep the oldest conversation's existing product_id as its display context.
-- Do not rewrite product_id here: the legacy product-specific unique constraint
-- may reject that update when another thread already uses the same listing.

DELETE FROM public.marketplace_conversations AS duplicate
USING chat_conversation_merge AS merge
WHERE duplicate.id = merge.old_id;

-- Once duplicates are removed, replace product-specific uniqueness with
-- one conversation per buyer/seller pair.
ALTER TABLE public.marketplace_conversations
  DROP CONSTRAINT IF EXISTS marketplace_conversations_unique_product_chat;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conrelid = 'public.marketplace_conversations'::regclass
      AND conname = 'marketplace_conversations_unique_buyer_seller'
  ) THEN
    ALTER TABLE public.marketplace_conversations
      ADD CONSTRAINT marketplace_conversations_unique_buyer_seller
      UNIQUE (buyer_id, seller_id);
  END IF;
END
$$;

DROP TABLE IF EXISTS chat_conversation_merge;

COMMIT;
