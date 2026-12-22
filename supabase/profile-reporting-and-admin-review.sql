-- COMRADE MKT: confidential profile reports, admin investigations and suspensions
ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS is_suspended boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS suspension_reason text,
  ADD COLUMN IF NOT EXISTS suspended_at timestamptz,
  ADD COLUMN IF NOT EXISTS suspended_by uuid REFERENCES auth.users(id);

CREATE TABLE IF NOT EXISTS public.profile_reports (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  reported_user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  reporter_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  reason text NOT NULL CHECK (char_length(reason) BETWEEN 3 AND 120),
  details text NOT NULL CHECK (char_length(details) BETWEEN 5 AND 1500),
  status text NOT NULL DEFAULT 'open' CHECK (status IN ('open','reviewing','resolved','dismissed')),
  admin_notes text,
  created_at timestamptz NOT NULL DEFAULT now(),
  reviewed_at timestamptz,
  reviewed_by uuid REFERENCES auth.users(id),
  CHECK (reported_user_id <> reporter_id)
);
CREATE INDEX IF NOT EXISTS profile_reports_reported_created_idx
  ON public.profile_reports(reported_user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS profile_reports_status_created_idx
  ON public.profile_reports(status, created_at DESC);
CREATE UNIQUE INDEX IF NOT EXISTS profile_reports_one_open_per_pair
  ON public.profile_reports(reporter_id, reported_user_id)
  WHERE status IN ('open','reviewing');

ALTER TABLE public.profile_reports ENABLE ROW LEVEL SECURITY;
GRANT INSERT ON public.profile_reports TO authenticated;
GRANT SELECT, UPDATE ON public.profile_reports TO authenticated;

DROP POLICY IF EXISTS "Members can submit profile reports" ON public.profile_reports;
CREATE POLICY "Members can submit profile reports"
  ON public.profile_reports FOR INSERT TO authenticated
  WITH CHECK (reporter_id = auth.uid() AND reported_user_id <> auth.uid());

DROP POLICY IF EXISTS "Admins can view profile reports" ON public.profile_reports;
CREATE POLICY "Admins can view profile reports"
  ON public.profile_reports FOR SELECT TO authenticated
  USING (EXISTS (SELECT 1 FROM public.admin_users a WHERE a.id = auth.uid()));

DROP POLICY IF EXISTS "Admins can manage profile reports" ON public.profile_reports;
CREATE POLICY "Admins can manage profile reports"
  ON public.profile_reports FOR UPDATE TO authenticated
  USING (EXISTS (SELECT 1 FROM public.admin_users a WHERE a.id = auth.uid()))
  WITH CHECK (EXISTS (SELECT 1 FROM public.admin_users a WHERE a.id = auth.uid()));

-- Suspension changes are performed only through this SECURITY DEFINER function.
-- Do not grant members direct UPDATE rights on suspension columns.
CREATE OR REPLACE FUNCTION public.admin_set_profile_suspension(
  target_user_id uuid,
  should_suspend boolean,
  reason text DEFAULT NULL
) RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.admin_users a WHERE a.id = auth.uid()) THEN
    RAISE EXCEPTION 'Only a COMRADE MKT administrator can suspend or reinstate profiles';
  END IF;
  UPDATE public.profiles
  SET is_suspended = should_suspend,
      suspension_reason = CASE WHEN should_suspend THEN reason ELSE NULL END,
      suspended_at = CASE WHEN should_suspend THEN now() ELSE NULL END,
      suspended_by = CASE WHEN should_suspend THEN auth.uid() ELSE NULL END
  WHERE id = target_user_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'Profile not found'; END IF;
END;
$$;
REVOKE ALL ON FUNCTION public.admin_set_profile_suspension(uuid, boolean, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.admin_set_profile_suspension(uuid, boolean, text) TO authenticated;

-- The ordinary member profile policy continues to limit profile edits to auth.uid() = id.
-- No direct client grant is given for suspension fields.
