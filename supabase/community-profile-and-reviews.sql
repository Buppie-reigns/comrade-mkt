-- COMRADE MKT: profile editing and transaction-confirmed reviews
GRANT SELECT ON public.profiles TO anon,authenticated;
GRANT UPDATE(display_name,avatar_url,member_type,campus,location,bio) ON public.profiles TO authenticated;
DO $$ BEGIN
 IF NOT EXISTS(SELECT 1 FROM pg_policies WHERE schemaname='public' AND tablename='profiles' AND policyname='Public profiles are viewable') THEN
 CREATE POLICY "Public profiles are viewable" ON public.profiles FOR SELECT TO anon,authenticated USING(true); END IF;
 IF NOT EXISTS(SELECT 1 FROM pg_policies WHERE schemaname='public' AND tablename='profiles' AND policyname='Members can update their own profile') THEN
 CREATE POLICY "Members can update their own profile" ON public.profiles FOR UPDATE TO authenticated USING(auth.uid()=id) WITH CHECK(auth.uid()=id); END IF;
END $$;

CREATE TABLE IF NOT EXISTS public.marketplace_transactions(
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),product_id uuid NOT NULL REFERENCES public.products(id) ON DELETE CASCADE,
 buyer_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,seller_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
 buyer_confirmed boolean NOT NULL DEFAULT true,seller_confirmed boolean NOT NULL DEFAULT false,
 status text NOT NULL DEFAULT 'pending' CHECK(status IN('pending','completed')),
 created_at timestamptz NOT NULL DEFAULT now(),completed_at timestamptz,CHECK(buyer_id<>seller_id));
CREATE INDEX IF NOT EXISTS marketplace_transactions_seller_idx ON public.marketplace_transactions(seller_id,status);
ALTER TABLE public.marketplace_transactions ENABLE ROW LEVEL SECURITY;
GRANT SELECT,INSERT ON public.marketplace_transactions TO authenticated;
GRANT UPDATE(seller_confirmed) ON public.marketplace_transactions TO authenticated;
DO $$ BEGIN
 IF NOT EXISTS(SELECT 1 FROM pg_policies WHERE schemaname='public' AND tablename='marketplace_transactions' AND policyname='Participants can view transactions') THEN
 CREATE POLICY "Participants can view transactions" ON public.marketplace_transactions FOR SELECT TO authenticated USING(auth.uid()=buyer_id OR auth.uid()=seller_id); END IF;
 IF NOT EXISTS(SELECT 1 FROM pg_policies WHERE schemaname='public' AND tablename='marketplace_transactions' AND policyname='Buyers can record a transaction') THEN
 CREATE POLICY "Buyers can record a transaction" ON public.marketplace_transactions FOR INSERT TO authenticated WITH CHECK(auth.uid()=buyer_id AND EXISTS(SELECT 1 FROM public.products p WHERE p.id=product_id AND p.seller_id=seller_id) AND status='pending' AND buyer_confirmed=true AND seller_confirmed=false); END IF;
 IF NOT EXISTS(SELECT 1 FROM pg_policies WHERE schemaname='public' AND tablename='marketplace_transactions' AND policyname='Sellers can confirm transactions') THEN
 CREATE POLICY "Sellers can confirm transactions" ON public.marketplace_transactions FOR UPDATE TO authenticated USING(auth.uid()=seller_id) WITH CHECK(auth.uid()=seller_id); END IF;
END $$;
CREATE OR REPLACE FUNCTION public.guard_marketplace_transaction_update() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
BEGIN
 IF auth.uid()=OLD.seller_id THEN
  IF NEW.buyer_id<>OLD.buyer_id OR NEW.seller_id<>OLD.seller_id OR NEW.product_id<>OLD.product_id OR NEW.buyer_confirmed<>OLD.buyer_confirmed OR NEW.created_at<>OLD.created_at OR NEW.status<>OLD.status OR NEW.completed_at IS DISTINCT FROM OLD.completed_at THEN RAISE EXCEPTION 'Sellers may only confirm their side'; END IF;
 ELSIF auth.uid()=OLD.buyer_id THEN
  IF NEW.buyer_id<>OLD.buyer_id OR NEW.seller_id<>OLD.seller_id OR NEW.product_id<>OLD.product_id OR NEW.seller_confirmed<>OLD.seller_confirmed OR NEW.created_at<>OLD.created_at OR NEW.status<>OLD.status OR NEW.completed_at IS DISTINCT FROM OLD.completed_at THEN RAISE EXCEPTION 'Buyers may only confirm their side'; END IF;
 ELSE RAISE EXCEPTION 'Only transaction participants may confirm'; END IF;
 IF NEW.seller_confirmed AND NEW.buyer_confirmed THEN NEW.status:='completed';NEW.completed_at:=now();END IF;RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS marketplace_transaction_update_guard ON public.marketplace_transactions;
CREATE TRIGGER marketplace_transaction_update_guard BEFORE UPDATE ON public.marketplace_transactions FOR EACH ROW EXECUTE FUNCTION public.guard_marketplace_transaction_update();

CREATE TABLE IF NOT EXISTS public.marketplace_reviews(
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),transaction_id uuid NOT NULL REFERENCES public.marketplace_transactions(id) ON DELETE CASCADE,
 reviewer_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,reviewee_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
 rating integer NOT NULL CHECK(rating BETWEEN 1 AND 5),review_text text CHECK(char_length(review_text)<=500),
 created_at timestamptz NOT NULL DEFAULT now(),UNIQUE(transaction_id,reviewer_id),CHECK(reviewer_id<>reviewee_id));
ALTER TABLE public.marketplace_reviews ENABLE ROW LEVEL SECURITY;
GRANT SELECT ON public.marketplace_reviews TO anon,authenticated;
GRANT INSERT ON public.marketplace_reviews TO authenticated;
DO $$ BEGIN
 IF NOT EXISTS(SELECT 1 FROM pg_policies WHERE schemaname='public' AND tablename='marketplace_reviews' AND policyname='Reviews are public') THEN
 CREATE POLICY "Reviews are public" ON public.marketplace_reviews FOR SELECT TO anon,authenticated USING(true); END IF;
 IF NOT EXISTS(SELECT 1 FROM pg_policies WHERE schemaname='public' AND tablename='marketplace_reviews' AND policyname='Participants can review completed transactions') THEN
 CREATE POLICY "Participants can review completed transactions" ON public.marketplace_reviews FOR INSERT TO authenticated WITH CHECK(reviewer_id=auth.uid() AND EXISTS(SELECT 1 FROM public.marketplace_transactions t WHERE t.id=transaction_id AND t.status='completed' AND ((t.buyer_id=auth.uid() AND t.seller_id=reviewee_id) OR (t.seller_id=auth.uid() AND t.buyer_id=reviewee_id)))); END IF;
END $$;
