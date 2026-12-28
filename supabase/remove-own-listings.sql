-- COMRADE MKT: allow each signed-in seller to remove only their own active listing.
-- This is a soft removal: the product row remains for transaction/chat history,
-- but its status is no longer 'active', so it disappears from public listings.

create or replace function public.remove_my_listing(p_listing_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if auth.uid() is null then
    raise exception 'You must be signed in to remove a listing.';
  end if;

  update public.products
  set status = 'removed'
  where id = p_listing_id
    and seller_id = auth.uid()
    and status = 'active';

  if not found then
    raise exception 'Listing not found, already removed, or you are not its owner.';
  end if;
end;
$$;

revoke all on function public.remove_my_listing(uuid) from public;
grant execute on function public.remove_my_listing(uuid) to authenticated;
