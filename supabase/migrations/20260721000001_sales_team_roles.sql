-- Sales team access is intentionally separate from the owner snapshot. A
-- salesperson can only fetch a filtered product catalog and invoices created
-- under their own account, while owners and admins retain the full workspace.

alter table public.business_members
  drop constraint if exists business_members_role_check;

alter table public.business_members
  add constraint business_members_role_check
  check (role in ('owner', 'admin', 'cashier', 'viewer', 'salesperson'));

create or replace function public.business_member_role(target_business_id uuid)
returns text language sql stable security definer set search_path = public as $$
  select role
  from public.business_members
  where business_id = target_business_id and user_id = auth.uid()
  limit 1;
$$;

create or replace function public.is_business_manager(target_business_id uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1
    from public.business_members
    where business_id = target_business_id
      and user_id = auth.uid()
      and role in ('owner', 'admin')
  );
$$;

create table public.sales_team_invitations (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  email text not null check (email = lower(trim(email)) and char_length(email) between 3 and 320),
  role text not null default 'salesperson' check (role = 'salesperson'),
  invite_token uuid not null unique default gen_random_uuid(),
  status text not null default 'pending' check (status in ('pending', 'accepted', 'revoked')),
  invited_by uuid not null references public.profiles(id) on delete restrict,
  accepted_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  accepted_at timestamptz,
  revoked_at timestamptz,
  unique (business_id, email)
);

create table public.sales_team_invoices (
  id uuid primary key default gen_random_uuid(),
  invoice_number text not null unique default ('STM-' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 8))),
  business_id uuid not null references public.businesses(id) on delete cascade,
  seller_id uuid not null references public.profiles(id) on delete restrict,
  seller_name text not null,
  customer_name text not null default 'Walk-in customer',
  payment_method text not null check (payment_method in ('cash', 'bank', 'card', 'credit')),
  status text not null check (status in ('paid', 'due', 'void')),
  items jsonb not null check (jsonb_typeof(items) = 'array' and jsonb_array_length(items) > 0),
  subtotal numeric(14,2) not null check (subtotal >= 0),
  total numeric(14,2) not null check (total >= 0),
  occurred_at timestamptz not null default now(),
  created_at timestamptz not null default now()
);

create index sales_team_invitations_business_status_idx on public.sales_team_invitations(business_id, status, created_at desc);
create index sales_team_invoices_business_seller_date_idx on public.sales_team_invoices(business_id, seller_id, occurred_at desc);

-- Supabase stores invitation metadata in raw_user_meta_data. The randomly
-- generated token prevents a regular sign-up from self-assigning a role.
create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  matching_invitation public.sales_team_invitations%rowtype;
begin
  insert into public.profiles (id, full_name)
  values (new.id, coalesce(new.raw_user_meta_data ->> 'full_name', ''))
  on conflict (id) do update set full_name = excluded.full_name;

  select * into matching_invitation
  from public.sales_team_invitations
  where email = lower(trim(coalesce(new.email, '')))
    and status = 'pending'
    and invite_token::text = new.raw_user_meta_data ->> 'sales_invite_token'
  order by created_at desc
  limit 1
  for update;

  if found then
    insert into public.business_members (business_id, user_id, role)
    values (matching_invitation.business_id, new.id, matching_invitation.role)
    on conflict (business_id, user_id) do update set role = excluded.role;

    update public.sales_team_invitations
    set status = 'accepted', accepted_by = new.id, accepted_at = now()
    where id = matching_invitation.id;
  end if;

  return new;
end;
$$;

-- Salespeople must never be able to request the complete JSON workspace,
-- which contains all sales and accounting information.
drop policy if exists "Members can access business snapshots" on public.business_snapshots;
create policy "Managers can access business snapshots" on public.business_snapshots
  for all using (public.is_business_manager(business_id))
  with check (public.is_business_manager(business_id));

alter table public.sales_team_invitations enable row level security;
alter table public.sales_team_invoices enable row level security;

create policy "Managers can read sales team invitations" on public.sales_team_invitations
  for select using (public.is_business_manager(business_id));

create policy "Managers can read sales team invoices" on public.sales_team_invoices
  for select using (public.is_business_manager(business_id));

create policy "Salespeople can read their own invoices" on public.sales_team_invoices
  for select using (seller_id = auth.uid());

-- This exposes only the fields needed to create a sale. Costs, supplier data,
-- and the full owner snapshot are deliberately omitted.
create or replace function public.get_sales_catalog(target_business_id uuid)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare
  catalog jsonb;
begin
  if public.business_member_role(target_business_id) is null then
    raise exception 'You do not belong to this business.';
  end if;

  select coalesce(
    jsonb_agg(
      (product - 'cost' - 'supplier' - 'reorder' - 'stock') || jsonb_build_object(
        'stock', greatest(
          case
            when coalesce(product ->> 'stock', '') ~ '^-?[0-9]+(\.[0-9]+)?$'
              then greatest((product ->> 'stock')::numeric, 0)
            else 0
          end - coalesce((
            select sum(
              case
                when coalesce(line.value ->> 'quantityInItems', '') ~ '^[0-9]+(\.[0-9]+)?$'
                  then (line.value ->> 'quantityInItems')::numeric
                else 0
              end
            )
            from public.sales_team_invoices as invoice
            cross join lateral jsonb_array_elements(invoice.items) as line(value)
            where invoice.business_id = target_business_id
              and invoice.status <> 'void'
              and line.value ->> 'productId' = product ->> 'id'
          ), 0),
          0
        )
      )
      order by product ->> 'name'
    ),
    '[]'::jsonb
  )
  into catalog
  from public.business_snapshots snapshot
  cross join lateral jsonb_array_elements(coalesce(snapshot.payload -> 'products', '[]'::jsonb)) as entry(product)
  where snapshot.business_id = target_business_id;

  return coalesce(catalog, '[]'::jsonb);
end;
$$;

-- An invoice is posted through one transaction. The function derives prices
-- from the owner-maintained catalog, locks the snapshot while validating stock,
-- and attributes the sale to auth.uid() rather than trusting browser input.
create or replace function public.post_salesperson_invoice(
  target_business_id uuid,
  target_customer text,
  target_payment_method text,
  target_items jsonb
)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  snapshot_payload jsonb;
  requested_item jsonb;
  catalog_product jsonb;
  product_id text;
  sale_unit text;
  quantity_text text;
  quantity numeric;
  quantity_in_items numeric;
  pieces_per_carton integer;
  items_per_piece integer;
  source_stock numeric;
  already_sold numeric;
  units_per_sale integer;
  price_text text;
  unit_price numeric;
  safe_items jsonb := '[]'::jsonb;
  requested_products jsonb := '{}'::jsonb;
  invoice_total numeric(14,2) := 0;
  customer_name text;
  payment_method_value text;
  seller_display_name text;
  created_invoice public.sales_team_invoices%rowtype;
begin
  if public.business_member_role(target_business_id) is distinct from 'salesperson' then
    raise exception 'Only active salespeople can post sales-team invoices.';
  end if;

  if jsonb_typeof(target_items) <> 'array' or jsonb_array_length(target_items) = 0 then
    raise exception 'Add at least one product to the invoice.';
  end if;

  select payload into snapshot_payload
  from public.business_snapshots
  where business_id = target_business_id
  for update;

  if snapshot_payload is null then
    raise exception 'The owner needs to save the product catalog before sales can be recorded.';
  end if;

  for requested_item in select value from jsonb_array_elements(target_items) as lines(value)
  loop
    product_id := trim(coalesce(requested_item ->> 'productId', ''));
    if product_id = '' then
      raise exception 'Every invoice line needs a product.';
    end if;

    if requested_products ? product_id then
      raise exception 'Each product can only appear once on an invoice.';
    end if;

    select entry.product into catalog_product
    from jsonb_array_elements(coalesce(snapshot_payload -> 'products', '[]'::jsonb)) as entry(product)
    where entry.product ->> 'id' = product_id
    limit 1;

    if catalog_product is null then
      raise exception 'One of the selected products is no longer available.';
    end if;

    sale_unit := lower(coalesce(requested_item ->> 'saleUnit', 'item'));
    if sale_unit not in ('carton', 'piece', 'item') then
      raise exception 'Choose carton, piece, or item for every line.';
    end if;

    quantity_text := coalesce(requested_item ->> 'quantity', '');
    if quantity_text !~ '^[1-9][0-9]*$' then
      raise exception 'Invoice quantities must be whole numbers greater than zero.';
    end if;
    quantity := quantity_text::numeric;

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
    units_per_sale := case
      when sale_unit = 'carton' then pieces_per_carton * items_per_piece
      when sale_unit = 'piece' then items_per_piece
      else 1
    end;
    quantity_in_items := quantity * units_per_sale;

    source_stock := case
      when coalesce(catalog_product ->> 'stock', '') ~ '^-?[0-9]+(\.[0-9]+)?$'
        then greatest((catalog_product ->> 'stock')::numeric, 0)
      else 0
    end;

    select coalesce(sum(
      case
        when coalesce(line.value ->> 'quantityInItems', '') ~ '^[0-9]+(\.[0-9]+)?$'
          then (line.value ->> 'quantityInItems')::numeric
        else 0
      end
    ), 0)
    into already_sold
    from public.sales_team_invoices invoice
    cross join lateral jsonb_array_elements(invoice.items) as line(value)
    where invoice.business_id = target_business_id
      and invoice.status <> 'void'
      and line.value ->> 'productId' = product_id;

    if quantity_in_items > source_stock - already_sold then
      raise exception 'There is not enough stock remaining for %.', catalog_product ->> 'name';
    end if;

    price_text := case
      when sale_unit = 'carton' then coalesce(nullif(catalog_product ->> 'cartonPrice', ''), nullif(catalog_product ->> 'price', ''), '0')
      when sale_unit = 'piece' then coalesce(nullif(catalog_product ->> 'piecePrice', ''), nullif(catalog_product ->> 'price', ''), '0')
      else coalesce(nullif(catalog_product ->> 'itemPrice', ''), nullif(catalog_product ->> 'price', ''), '0')
    end;
    if price_text !~ '^[0-9]+(\.[0-9]+)?$' then
      raise exception 'The selected product does not have a valid selling price.';
    end if;
    unit_price := price_text::numeric;

    requested_products := requested_products || jsonb_build_object(product_id, quantity_in_items);
    safe_items := safe_items || jsonb_build_array(jsonb_build_object(
      'id', product_id,
      'productId', product_id,
      'name', coalesce(catalog_product ->> 'name', 'Product'),
      'sku', coalesce(catalog_product ->> 'sku', ''),
      'saleUnit', sale_unit,
      'unit', case
        when quantity = 1 then initcap(sale_unit)
        when sale_unit = 'piece' then 'Pieces'
        when sale_unit = 'carton' then 'Cartons'
        else 'Items'
      end,
      'quantity', quantity,
      'quantityInItems', quantity_in_items,
      'unitPrice', unit_price,
      'lineTotal', round(quantity * unit_price, 2)
    ));
    invoice_total := invoice_total + round(quantity * unit_price, 2);
  end loop;

  customer_name := coalesce(nullif(trim(target_customer), ''), 'Walk-in customer');
  payment_method_value := lower(trim(coalesce(target_payment_method, 'cash')));
  if payment_method_value not in ('cash', 'bank', 'card', 'credit') then
    raise exception 'Choose a valid payment method.';
  end if;

  select coalesce(nullif(trim(full_name), ''), nullif(auth.jwt() ->> 'email', ''), auth.uid()::text)
  into seller_display_name
  from public.profiles
  where id = auth.uid();

  insert into public.sales_team_invoices (
    business_id,
    seller_id,
    seller_name,
    customer_name,
    payment_method,
    status,
    items,
    subtotal,
    total
  )
  values (
    target_business_id,
    auth.uid(),
    coalesce(seller_display_name, 'Salesperson'),
    customer_name,
    payment_method_value,
    case when payment_method_value = 'credit' then 'due' else 'paid' end,
    safe_items,
    invoice_total,
    invoice_total
  )
  returning * into created_invoice;

  return to_jsonb(created_invoice);
end;
$$;

create or replace function public.get_sales_team(target_business_id uuid)
returns table (
  invitation_id uuid,
  user_id uuid,
  full_name text,
  email text,
  role text,
  status text,
  joined_at timestamptz
)
language plpgsql security definer set search_path = public as $$
begin
  if not public.is_business_manager(target_business_id) then
    raise exception 'Only owners and admins can view the sales team.';
  end if;

  return query
  select
    invitation.id,
    member.user_id,
    coalesce(nullif(profile.full_name, ''), invitation.email, 'Salesperson'),
    coalesce(invitation.email, ''),
    member.role,
    'active'::text,
    member.created_at
  from public.business_members as member
  left join lateral (
    select *
    from public.sales_team_invitations
    where business_id = member.business_id and accepted_by = member.user_id
    order by created_at desc
    limit 1
  ) as invitation on true
  left join public.profiles as profile on profile.id = member.user_id
  where member.business_id = target_business_id and member.role = 'salesperson'

  union all

  select
    invitation.id,
    null::uuid,
    invitation.email,
    invitation.email,
    invitation.role,
    'invited'::text,
    invitation.created_at
  from public.sales_team_invitations as invitation
  where invitation.business_id = target_business_id
    and invitation.status = 'pending'
    and not exists (
      select 1
      from public.business_members as member
      where member.business_id = invitation.business_id
        and member.user_id = invitation.accepted_by
    )
  order by 7 desc;
end;
$$;

create or replace function public.revoke_sales_team_access(
  target_business_id uuid,
  target_invitation_id uuid,
  target_user_id uuid default null
)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.is_business_manager(target_business_id) then
    raise exception 'Only owners and admins can remove salespeople.';
  end if;

  if target_user_id is not null then
    delete from public.business_members
    where business_id = target_business_id
      and user_id = target_user_id
      and role = 'salesperson';
  end if;

  update public.sales_team_invitations
  set status = 'revoked', revoked_at = now()
  where id = target_invitation_id
    and business_id = target_business_id;
end;
$$;

revoke all on function public.get_sales_catalog(uuid) from public;
revoke all on function public.post_salesperson_invoice(uuid, text, text, jsonb) from public;
revoke all on function public.get_sales_team(uuid) from public;
revoke all on function public.revoke_sales_team_access(uuid, uuid, uuid) from public;

grant execute on function public.get_sales_catalog(uuid) to authenticated;
grant execute on function public.post_salesperson_invoice(uuid, text, text, jsonb) to authenticated;
grant execute on function public.get_sales_team(uuid) to authenticated;
grant execute on function public.revoke_sales_team_access(uuid, uuid, uuid) to authenticated;
