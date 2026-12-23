-- COMRADE MKT: consolidate chats into one direct conversation per buyer/seller pair.
-- Run once in the Supabase SQL Editor after the frontend update is deployed.

BEGIN;

-- Remove the old product-specific uniqueness rule before changing the
-- surviving conversation's product_id. Otherwise an existing conversation
-- for that product can cause a duplicate-key failure during consolidation.
ALTER TABLE public.marketplace_conversations
  DROP CONSTRAINT IF EXISTS marketplace_conversations_unique_product_chat;

-- Keep the oldest conversation for each buyer/seller pair and move every
-- message from duplicate product-specific conversations into that thread.
CREATE TEMP TABLE chat_conversation_merge ON COMMIT DROP AS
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

-- Keep the most recently active listing as the conversation's display context.
WITH latest AS (
  SELECT DISTINCT ON (buyer_id, seller_id)
    buyer_id, seller_id, product_id, updated_at
  FROM public.marketplace_conversations
  ORDER BY buyer_id, seller_id, updated_at DESC, created_at DESC
)
UPDATE public.marketplace_conversations AS keep
SET product_id = latest.product_id,
    updated_at = GREATEST(keep.updated_at, latest.updated_at)
FROM latest
WHERE keep.buyer_id = latest.buyer_id
  AND keep.seller_id = latest.seller_id
  AND NOT EXISTS (
    SELECT 1
    FROM chat_conversation_merge AS merge
    WHERE merge.old_id = keep.id
  );

DELETE FROM public.marketplace_conversations AS duplicate
USING chat_conversation_merge AS merge
WHERE duplicate.id = merge.old_id;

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

COMMIT;
