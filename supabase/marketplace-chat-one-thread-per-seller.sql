-- COMRADE MKT: consolidate chats into one direct conversation per buyer/seller pair.
-- This version deliberately uses no temporary tables. Run the entire file once.

DO $migration$
BEGIN
  -- Move messages from every duplicate conversation into the oldest conversation
  -- for that buyer/seller pair.
  WITH ranked AS (
    SELECT
      id,
      FIRST_VALUE(id) OVER (
        PARTITION BY buyer_id, seller_id
        ORDER BY created_at ASC, id ASC
      ) AS keep_id,
      ROW_NUMBER() OVER (
        PARTITION BY buyer_id, seller_id
        ORDER BY created_at ASC, id ASC
      ) AS position
    FROM public.marketplace_conversations
  ),
  duplicates AS (
    SELECT id AS old_id, keep_id
    FROM ranked
    WHERE position > 1
  )
  UPDATE public.marketplace_messages AS m
  SET conversation_id = d.keep_id
  FROM duplicates AS d
  WHERE m.conversation_id = d.old_id;

  -- Keep existing notifications pointing to the surviving conversation.
  WITH ranked AS (
    SELECT
      id,
      FIRST_VALUE(id) OVER (
        PARTITION BY buyer_id, seller_id
        ORDER BY created_at ASC, id ASC
      ) AS keep_id,
      ROW_NUMBER() OVER (
        PARTITION BY buyer_id, seller_id
        ORDER BY created_at ASC, id ASC
      ) AS position
    FROM public.marketplace_conversations
  ),
  duplicates AS (
    SELECT id AS old_id, keep_id
    FROM ranked
    WHERE position > 1
  )
  UPDATE public.marketplace_notifications AS n
  SET entity_id = d.keep_id
  FROM duplicates AS d
  WHERE n.entity_id = d.old_id;

  -- Delete duplicate conversation rows only after messages and notifications
  -- have been redirected to the surviving thread.
  WITH ranked AS (
    SELECT
      id,
      ROW_NUMBER() OVER (
        PARTITION BY buyer_id, seller_id
        ORDER BY created_at ASC, id ASC
      ) AS position
    FROM public.marketplace_conversations
  ),
  duplicates AS (
    SELECT id
    FROM ranked
    WHERE position > 1
  )
  DELETE FROM public.marketplace_conversations AS c
  USING duplicates AS d
  WHERE c.id = d.id;

  -- Replace the old per-product uniqueness rule with one thread per pair.
  ALTER TABLE public.marketplace_conversations
    DROP CONSTRAINT IF EXISTS marketplace_conversations_unique_product_chat;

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
$migration$;
