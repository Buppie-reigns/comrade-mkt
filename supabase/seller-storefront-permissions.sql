-- COMRADE MKT: public seller storefront permissions
-- Run once in Supabase SQL Editor after deploying the website.
GRANT SELECT ON TABLE public.profiles TO anon, authenticated;
GRANT UPDATE (display_name, avatar_url, member_type, campus, location, bio)
ON TABLE public.profiles TO authenticated;
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname='public' AND tablename='profiles' AND policyname='Public profiles are viewable') THEN
    CREATE POLICY "Public profiles are viewable" ON public.profiles FOR SELECT TO anon, authenticated USING (true);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname='public' AND tablename='profiles' AND policyname='Members can update their own profile') THEN
    CREATE POLICY "Members can update their own profile" ON public.profiles FOR UPDATE TO authenticated USING (auth.uid()=id) WITH CHECK (auth.uid()=id);
  END IF;
END
$$;
