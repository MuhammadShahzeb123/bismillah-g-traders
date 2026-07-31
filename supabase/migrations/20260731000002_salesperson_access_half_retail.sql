-- Salespeople receive their role from a pending invitation that matches their
-- authenticated email. Invoice pricing adds a half-retail option for loose
-- pieces while cartons retain their saved carton price.

create or replace function public.claim_salesperson_invitations()
returns integer
language plpgsql
security definer
set search_path = public, auth
as $$
declare
  signed_in_email text;
  claimed_count integer := 0;
begin
  if auth.uid() is null then
    raise exception 'You must be signed in.';
  end if;

  select lower(trim(coalesce(email, '')))
  into signed_in_email
  from auth.users
  where id = auth.uid();

  if coalesce(signed_in_email, '') = '' then
    return 0;
  end if;

  insert into public.profiles (id, full_name)
  select id, coalesce(raw_user_meta_data ->> 'full_name', raw_user_meta_data ->> 'name', '')
  from auth.users
  where id = auth.uid()
  on conflict (id) do nothing;

  insert into public.business_members (business_id, user_id, role)
  select invitation.business_id, auth.uid(), 'salesperson'
  from public.sales_team_invitations as invitation
  where invitation.email = signed_in_email
    and invitation.status = 'pending'
  on conflict (business_id, user_id) do update
    set role = case
      when business_members.role in ('owner', 'admin') then business_members.role
      else excluded.role
    end;

  update public.sales_team_invitations
  set
    status = 'accepted',
    accepted_by = auth.uid(),
    accepted_at = coalesce(accepted_at, now()),
    revoked_at = null
  where email = signed_in_email
    and status = 'pending';

  get diagnostics claimed_count = row_count;
  return claimed_count;
end;
$$;

revoke all on function public.claim_salesperson_invitations() from public;
grant execute on function public.claim_salesperson_invitations() to authenticated;

-- New email/password or OAuth users are assigned immediately by matching the
-- verified auth.users email. The invitation link token is no longer required
-- for role assignment.
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.profiles (id, full_name)
  values (new.id, coalesce(new.raw_user_meta_data ->> 'full_name', new.raw_user_meta_data ->> 'name', ''))
  on conflict (id) do update
    set full_name = case
      when trim(coalesce(excluded.full_name, '')) <> '' then excluded.full_name
      else public.profiles.full_name
    end;

  insert into public.business_members (business_id, user_id, role)
  select invitation.business_id, new.id, 'salesperson'
  from public.sales_team_invitations as invitation
  where invitation.email = lower(trim(coalesce(new.email, '')))
    and invitation.status = 'pending'
  on conflict (business_id, user_id) do update
    set role = case
      when business_members.role in ('owner', 'admin') then business_members.role
      else excluded.role
    end;

  update public.sales_team_invitations
  set
    status = 'accepted',
    accepted_by = new.id,
    accepted_at = coalesce(accepted_at, now()),
    revoked_at = null
  where email = lower(trim(coalesce(new.email, '')))
    and status = 'pending';

  return new;
end;
$$;

-- Keep every back-office table unavailable to the salesperson role. The sales
-- catalog and invoice RPCs are the only approved product and write surfaces.
create or replace function public.is_business_operator(target_business_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.business_members
    where business_id = target_business_id
      and user_id = auth.uid()
      and role in ('owner', 'admin', 'cashier', 'viewer')
  );
$$;

drop policy if exists "Members can access businesses" on public.businesses;
create policy "Members can read businesses" on public.businesses
  for select using (public.is_business_member(id));
create policy "Managers can update businesses" on public.businesses
  for update using (public.is_business_manager(id))
  with check (public.is_business_manager(id));
create policy "Owners can delete businesses" on public.businesses
  for delete using (owner_id = auth.uid());

drop policy if exists "Members can read memberships" on public.business_members;
create policy "Members can read their own membership" on public.business_members
  for select using (user_id = auth.uid() or public.is_business_manager(business_id));

drop policy if exists "Members can access accounts" on public.accounts;
create policy "Back office can access accounts" on public.accounts
  for all using (public.is_business_operator(business_id))
  with check (public.is_business_operator(business_id));

drop policy if exists "Members can access contacts" on public.contacts;
create policy "Back office can access contacts" on public.contacts
  for all using (public.is_business_operator(business_id))
  with check (public.is_business_operator(business_id));

drop policy if exists "Members can access categories" on public.product_categories;
create policy "Back office can access categories" on public.product_categories
  for all using (public.is_business_operator(business_id))
  with check (public.is_business_operator(business_id));

drop policy if exists "Members can access products" on public.products;
create policy "Back office can access products" on public.products
  for all using (public.is_business_operator(business_id))
  with check (public.is_business_operator(business_id));

drop policy if exists "Members can access documents" on public.documents;
create policy "Back office can access documents" on public.documents
  for all using (public.is_business_operator(business_id))
  with check (public.is_business_operator(business_id));

drop policy if exists "Members can access stock movements" on public.stock_movements;
create policy "Back office can access stock movements" on public.stock_movements
  for all using (public.is_business_operator(business_id))
  with check (public.is_business_operator(business_id));

drop policy if exists "Members can access journal entries" on public.journal_entries;
create policy "Back office can access journal entries" on public.journal_entries
  for all using (public.is_business_operator(business_id))
  with check (public.is_business_operator(business_id));

drop policy if exists "Members can access payments" on public.payments;
create policy "Back office can access payments" on public.payments
  for all using (public.is_business_operator(business_id))
  with check (public.is_business_operator(business_id));

drop policy if exists "Members can access document lines" on public.document_lines;
create policy "Back office can access document lines" on public.document_lines
  for all using (
    exists (
      select 1 from public.documents as document
      where document.id = document_id
        and public.is_business_operator(document.business_id)
    )
  ) with check (
    exists (
      select 1 from public.documents as document
      where document.id = document_id
        and public.is_business_operator(document.business_id)
    )
  );

drop policy if exists "Members can access journal lines" on public.journal_lines;
create policy "Back office can access journal lines" on public.journal_lines
  for all using (
    exists (
      select 1 from public.journal_entries as journal
      where journal.id = journal_entry_id
        and public.is_business_operator(journal.business_id)
    )
  ) with check (
    exists (
      select 1 from public.journal_entries as journal
      where journal.id = journal_entry_id
        and public.is_business_operator(journal.business_id)
    )
  );

drop policy if exists "Members can read inventory events" on public.inventory_events;
create policy "Back office can read inventory events" on public.inventory_events
  for select using (public.is_business_operator(business_id));

drop policy if exists "Members can add inventory events" on public.inventory_events;
create policy "Back office can add inventory events" on public.inventory_events
  for insert with check (
    public.is_business_operator(business_id)
    and created_by = auth.uid()
  );

-- Salesperson edits must pass through update_sale so products, stock, prices,
-- totals, seller ownership, and payment status are recalculated on the server.
drop policy if exists "Salespeople can update their own invoices" on public.sales_team_invoices;

create or replace function public.build_sales_invoice_line(
  catalog_product jsonb,
  requested_item jsonb
)
returns jsonb
language plpgsql
immutable
set search_path = public
as $$
declare
  product_id text := trim(coalesce(requested_item ->> 'productId', ''));
  has_structured_quantities boolean := requested_item ? 'cartonQuantity'
    or requested_item ? 'pieceQuantity'
    or requested_item ? 'itemQuantity';
  sale_unit text;
  quantity_text text;
  legacy_quantity numeric;
  carton_quantity numeric := 0;
  piece_quantity numeric := 0;
  item_quantity numeric := 0;
  pieces_per_carton integer;
  items_per_piece integer;
  carton_price_text text;
  retail_carton_price_text text;
  piece_price_text text;
  item_price_text text;
  carton_price numeric;
  retail_carton_price numeric;
  retail_piece_price numeric;
  retail_item_price numeric;
  wholesale_piece_price numeric;
  wholesale_item_price numeric;
  half_retail_piece_price numeric;
  half_retail_item_price numeric;
  loose_piece_rate numeric;
  item_rate numeric;
  quantity_in_items numeric;
  line_total numeric(14, 0);
  primary_quantity numeric;
  primary_unit text;
  primary_unit_price numeric;
  quantity_label text;
  force_wholesale boolean := lower(coalesce(requested_item ->> 'applyWholesaleRate', 'false')) in ('true', '1', 'yes');
  force_half_retail boolean := lower(coalesce(requested_item ->> 'applyHalfRetailRate', 'false')) in ('true', '1', 'yes');
begin
  if product_id = '' then
    raise exception 'Every invoice line needs a product.';
  end if;

  if force_wholesale and force_half_retail then
    raise exception 'Choose either half-retail or wholesale for loose pieces, not both.';
  end if;

  if has_structured_quantities then
    if coalesce(requested_item ->> 'cartonQuantity', '0') !~ '^[0-9]+$'
      or coalesce(requested_item ->> 'pieceQuantity', '0') !~ '^[0-9]+$'
      or coalesce(requested_item ->> 'itemQuantity', '0') !~ '^[0-9]+$' then
      raise exception 'Carton, piece, and item quantities must be whole numbers.';
    end if;
    carton_quantity := coalesce(requested_item ->> 'cartonQuantity', '0')::numeric;
    piece_quantity := coalesce(requested_item ->> 'pieceQuantity', '0')::numeric;
    item_quantity := coalesce(requested_item ->> 'itemQuantity', '0')::numeric;
  else
    sale_unit := lower(coalesce(requested_item ->> 'saleUnit', 'item'));
    if sale_unit not in ('carton', 'piece', 'item') then
      raise exception 'Choose carton, piece, or item for every line.';
    end if;
    quantity_text := coalesce(requested_item ->> 'quantity', '');
    if quantity_text !~ '^[1-9][0-9]*$' then
      raise exception 'Invoice quantities must be whole numbers greater than zero.';
    end if;
    legacy_quantity := quantity_text::numeric;
    carton_quantity := case when sale_unit = 'carton' then legacy_quantity else 0 end;
    piece_quantity := case when sale_unit = 'piece' then legacy_quantity else 0 end;
    item_quantity := case when sale_unit = 'item' then legacy_quantity else 0 end;
  end if;

  pieces_per_carton := case
    when coalesce(catalog_product ->> 'piecesPerCarton', '') ~ '^[1-9][0-9]*$'
      then (catalog_product ->> 'piecesPerCarton')::integer
    else 1
  end;
  items_per_piece := case
    when coalesce(catalog_product ->> 'itemsPerPiece', '') ~ '^[1-9][0-9]*$'
      then (catalog_product ->> 'itemsPerPiece')::integer
    else 1
  end;
  quantity_in_items := (carton_quantity * pieces_per_carton * items_per_piece)
    + (piece_quantity * items_per_piece)
    + item_quantity;
  if quantity_in_items <= 0 then
    raise exception 'Add at least one carton, piece, or item to every invoice line.';
  end if;

  carton_price_text := coalesce(nullif(catalog_product ->> 'cartonPrice', ''), nullif(catalog_product ->> 'price', ''), '0');
  retail_carton_price_text := nullif(catalog_product ->> 'retailCartonPrice', '');
  piece_price_text := coalesce(nullif(catalog_product ->> 'piecePrice', ''), nullif(catalog_product ->> 'price', ''), '0');
  item_price_text := coalesce(nullif(catalog_product ->> 'itemPrice', ''), nullif(catalog_product ->> 'price', ''), '0');
  if carton_price_text !~ '^[0-9]+(\.[0-9]+)?$'
    or (retail_carton_price_text is not null and retail_carton_price_text !~ '^[0-9]+(\.[0-9]+)?$')
    or piece_price_text !~ '^[0-9]+(\.[0-9]+)?$'
    or item_price_text !~ '^[0-9]+(\.[0-9]+)?$' then
    raise exception 'The selected product does not have valid selling prices.';
  end if;

  carton_price := ceil(carton_price_text::numeric);
  retail_carton_price := ceil(coalesce(retail_carton_price_text::numeric, piece_price_text::numeric * pieces_per_carton));
  wholesale_piece_price := ceil(carton_price / pieces_per_carton);
  wholesale_item_price := ceil(wholesale_piece_price / items_per_piece);
  retail_piece_price := ceil(retail_carton_price / pieces_per_carton);
  retail_item_price := ceil(retail_piece_price / items_per_piece);
  half_retail_piece_price := floor((wholesale_piece_price + retail_piece_price) / 2);
  half_retail_item_price := ceil(half_retail_piece_price / items_per_piece);
  loose_piece_rate := case
    when force_wholesale then wholesale_piece_price
    when force_half_retail then half_retail_piece_price
    else retail_piece_price
  end;
  item_rate := case
    when force_wholesale then wholesale_item_price
    when force_half_retail then half_retail_item_price
    else retail_item_price
  end;
  line_total := ceil(
    (carton_quantity * carton_price)
    + (piece_quantity * loose_piece_rate)
    + (item_quantity * item_rate)
  );

  if carton_quantity > 0 then
    primary_unit := 'carton';
    primary_quantity := carton_quantity;
    primary_unit_price := carton_price;
  elsif piece_quantity > 0 then
    primary_unit := 'piece';
    primary_quantity := piece_quantity;
    primary_unit_price := loose_piece_rate;
  else
    primary_unit := 'item';
    primary_quantity := item_quantity;
    primary_unit_price := item_rate;
  end if;

  quantity_label := concat_ws(' + ',
    case when carton_quantity > 0 then carton_quantity::text || case when carton_quantity = 1 then ' Carton' else ' Cartons' end end,
    case when piece_quantity > 0 then piece_quantity::text || case when piece_quantity = 1 then ' Piece' else ' Pieces' end end,
    case when item_quantity > 0 then item_quantity::text || case when item_quantity = 1 then ' Item' else ' Items' end end
  );

  return jsonb_build_object(
    'id', product_id,
    'productId', product_id,
    'name', coalesce(catalog_product ->> 'name', 'Product'),
    'sku', coalesce(catalog_product ->> 'sku', ''),
    'piecesPerCarton', pieces_per_carton,
    'itemsPerPiece', items_per_piece,
    'cartonQuantity', carton_quantity,
    'pieceQuantity', piece_quantity,
    'itemQuantity', item_quantity,
    'saleUnit', primary_unit,
    'unit', quantity_label,
    'quantity', primary_quantity,
    'quantityInItems', quantity_in_items,
    'applyWholesaleRate', force_wholesale,
    'applyHalfRetailRate', force_half_retail,
    'pricingMode', case
      when force_wholesale then 'wholesale'
      when force_half_retail then 'half-retail'
      when carton_quantity > 0 then 'carton-and-retail'
      else 'retail'
    end,
    'wholesaleCartonPrice', carton_price,
    'retailCartonPrice', retail_carton_price,
    'wholesalePiecePrice', wholesale_piece_price,
    'wholesaleItemPrice', wholesale_item_price,
    'halfRetailPiecePrice', half_retail_piece_price,
    'halfRetailItemPrice', half_retail_item_price,
    'retailPiecePrice', retail_piece_price,
    'retailItemPrice', retail_item_price,
    'loosePieceRate', loose_piece_rate,
    'unitPrice', primary_unit_price,
    'lineTotal', line_total
  );
end;
$$;

revoke all on function public.build_sales_invoice_line(jsonb, jsonb) from public;
