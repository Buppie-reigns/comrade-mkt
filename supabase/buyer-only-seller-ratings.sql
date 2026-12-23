-- COMRADE MKT: buyer-only verified seller reviews and complete rating summaries
-- Run once in the Supabase SQL Editor.

DROP POLICY IF EXISTS "Participants can review completed transactions" ON public.marketplace_reviews;
DROP POLICY IF EXISTS "Buyers can review completed purchases" ON public.marketplace_reviews;

CREATE POLICY "Buyers can review completed purchases"
ON public.marketplace_reviews FOR INSERT TO authenticated
WITH CHECK (
 reviewer_id = auth.uid()
 AND EXISTS (
  SELECT 1 FROM public.marketplace_transactions t
  WHERE t.id = transaction_id AND t.status = 'completed'
   AND t.buyer_id = auth.uid() AND t.seller_id = reviewee_id
 )
);

CREATE OR REPLACE FUNCTION public.guard_marketplace_review_insert()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
 IF auth.uid() IS NULL OR NEW.reviewer_id <> auth.uid() THEN
  RAISE EXCEPTION 'You may only submit a review as your own account';
 END IF;
 IF NOT EXISTS (
  SELECT 1 FROM public.marketplace_transactions t
  WHERE t.id = NEW.transaction_id AND t.status = 'completed'
   AND t.buyer_id = auth.uid() AND t.seller_id = NEW.reviewee_id
 ) THEN
  RAISE EXCEPTION 'Only the buyer in a seller-confirmed completed purchase may review that seller';
 END IF;
 RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS marketplace_review_buyer_guard ON public.marketplace_reviews;
CREATE TRIGGER marketplace_review_buyer_guard
BEFORE INSERT ON public.marketplace_reviews
FOR EACH ROW EXECUTE FUNCTION public.guard_marketplace_review_insert();

CREATE INDEX IF NOT EXISTS marketplace_reviews_reviewee_created_idx
ON public.marketplace_reviews(reviewee_id, created_at DESC);

CREATE OR REPLACE FUNCTION public.get_seller_rating_summary(target_seller_id uuid)
RETURNS TABLE(average_rating numeric, total_reviews bigint)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
 SELECT ROUND(AVG(r.rating)::numeric, 1), COUNT(*)::bigint
 FROM public.marketplace_reviews r
 WHERE r.reviewee_id = target_seller_id;
$$;

REVOKE ALL ON FUNCTION public.get_seller_rating_summary(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_seller_rating_summary(uuid) TO anon, authenticated;
