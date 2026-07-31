-- Immutable inventory audit events for the supplier-first inventory workspace.
-- Product ids are kept as text because the current live catalogue is stored in
-- business_snapshots and includes legacy client-generated identifiers.

create table public.inventory_events (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  product_id text not null check (char_length(trim(product_id)) > 0),
  event_type text not null check (event_type in ('sale', 'refund', 'damage_return', 'stock_receipt', 'adjustment')),
  quantity_delta numeric(14,3) not null default 0,
  damaged_quantity_delta numeric(14,3) not null default 0 check (damaged_quantity_delta >= 0),
  amount numeric(14,2) not null default 0 check (amount >= 0),
  source_sale_id text,
  customer_name text,
  notes text,
  metadata jsonb not null default '{}'::jsonb,
  created_by uuid not null default auth.uid() references public.profiles(id) on delete set null,
  occurred_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  check (quantity_delta <> 0 or damaged_quantity_delta <> 0)
);

create index inventory_events_business_product_date_idx
  on public.inventory_events (business_id, product_id, occurred_at desc);

create index inventory_events_business_source_sale_idx
  on public.inventory_events (business_id, source_sale_id)
  where source_sale_id is not null;

alter table public.inventory_events enable row level security;

create policy "Members can read inventory events"
  on public.inventory_events
  for select
  using (public.is_business_member(business_id));

create policy "Members can add inventory events"
  on public.inventory_events
  for insert
  with check (
    public.is_business_member(business_id)
    and created_by = auth.uid()
  );

-- Events are an audit trail. Corrections are recorded as a new event instead
-- of editing or deleting a previous sale, return, or damage record.
