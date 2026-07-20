-- Bismillah G. Traders: durable multi-business accounting model.
-- Apply with `supabase db push` after linking a Supabase project.

create extension if not exists "pgcrypto";

create type public.contact_kind as enum ('customer', 'supplier', 'both');
create type public.document_kind as enum ('sale', 'purchase', 'sale_return', 'purchase_return', 'expense', 'manual_journal');
create type public.document_status as enum ('draft', 'posted', 'void');
create type public.account_kind as enum ('asset', 'liability', 'equity', 'income', 'expense');

create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  full_name text,
  created_at timestamptz not null default now()
);

create table public.businesses (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references public.profiles(id) on delete restrict,
  name text not null check (char_length(trim(name)) between 2 and 120),
  currency_code text not null default 'PKR' check (currency_code = 'PKR'),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.business_members (
  business_id uuid not null references public.businesses(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  role text not null default 'owner' check (role in ('owner', 'admin', 'cashier', 'viewer')),
  created_at timestamptz not null default now(),
  primary key (business_id, user_id)
);

create table public.accounts (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  code text not null,
  name text not null,
  kind public.account_kind not null,
  is_system boolean not null default false,
  is_active boolean not null default true,
  unique (business_id, code),
  unique (business_id, name)
);

create table public.contacts (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  kind public.contact_kind not null,
  name text not null,
  phone text,
  email text,
  address text,
  opening_balance numeric(14,2) not null default 0,
  created_at timestamptz not null default now()
);

create table public.product_categories (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  name text not null,
  unique (business_id, name)
);

create table public.products (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  category_id uuid references public.product_categories(id) on delete set null,
  supplier_id uuid references public.contacts(id) on delete set null,
  name text not null,
  sku text,
  unit text not null default 'pcs',
  sell_price numeric(14,2) not null default 0 check (sell_price >= 0),
  weighted_average_cost numeric(14,4) not null default 0 check (weighted_average_cost >= 0),
  reorder_point numeric(14,3) not null default 0 check (reorder_point >= 0),
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  unique nulls not distinct (business_id, sku)
);

create table public.documents (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  contact_id uuid references public.contacts(id) on delete restrict,
  journal_entry_id uuid,
  kind public.document_kind not null,
  status public.document_status not null default 'draft',
  number text not null,
  occurred_on date not null default current_date,
  due_on date,
  payment_method text check (payment_method in ('cash', 'bank', 'card', 'credit')),
  notes text,
  subtotal numeric(14,2) not null default 0,
  total numeric(14,2) not null default 0,
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  posted_at timestamptz,
  unique (business_id, number),
  check (due_on is null or due_on >= occurred_on)
);

create table public.document_lines (
  id uuid primary key default gen_random_uuid(),
  document_id uuid not null references public.documents(id) on delete cascade,
  product_id uuid references public.products(id) on delete restrict,
  description text not null,
  quantity numeric(14,3) not null check (quantity > 0),
  unit_price numeric(14,2) not null check (unit_price >= 0),
  unit_cost numeric(14,4) not null default 0 check (unit_cost >= 0),
  line_total numeric(14,2) generated always as (round(quantity * unit_price, 2)) stored
);

create table public.stock_movements (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  product_id uuid not null references public.products(id) on delete restrict,
  document_id uuid references public.documents(id) on delete restrict,
  movement_type text not null check (movement_type in ('opening', 'purchase', 'sale', 'purchase_return', 'sale_return', 'adjustment')),
  quantity_delta numeric(14,3) not null check (quantity_delta <> 0),
  unit_cost numeric(14,4) not null check (unit_cost >= 0),
  occurred_at timestamptz not null default now(),
  created_at timestamptz not null default now()
);

create table public.journal_entries (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  document_id uuid unique references public.documents(id) on delete restrict,
  number text not null,
  entry_date date not null default current_date,
  memo text not null,
  status public.document_status not null default 'draft',
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  posted_at timestamptz,
  unique (business_id, number)
);

alter table public.documents add constraint documents_journal_entry_fk foreign key (journal_entry_id) references public.journal_entries(id) on delete restrict;

create table public.journal_lines (
  id uuid primary key default gen_random_uuid(),
  journal_entry_id uuid not null references public.journal_entries(id) on delete cascade,
  account_id uuid not null references public.accounts(id) on delete restrict,
  contact_id uuid references public.contacts(id) on delete restrict,
  description text,
  debit numeric(14,2) not null default 0 check (debit >= 0),
  credit numeric(14,2) not null default 0 check (credit >= 0),
  check ((debit > 0 and credit = 0) or (credit > 0 and debit = 0))
);

create table public.payments (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  contact_id uuid references public.contacts(id) on delete restrict,
  document_id uuid references public.documents(id) on delete restrict,
  journal_entry_id uuid unique references public.journal_entries(id) on delete restrict,
  payment_date date not null default current_date,
  direction text not null check (direction in ('received', 'paid')),
  method text not null check (method in ('cash', 'bank', 'card')),
  amount numeric(14,2) not null check (amount > 0),
  notes text,
  created_at timestamptz not null default now()
);

-- The current frontend persists its complete operational workspace in one private
-- snapshot. The normalized tables above remain the reporting-ready source model
-- as transaction RPCs are introduced without breaking existing customer data.
create table public.business_snapshots (
  business_id uuid primary key references public.businesses(id) on delete cascade,
  payload jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);

create index contacts_business_id_idx on public.contacts(business_id);
create index products_business_id_idx on public.products(business_id);
create index documents_business_date_idx on public.documents(business_id, occurred_on desc);
create index stock_movements_product_date_idx on public.stock_movements(product_id, occurred_at desc);
create index journal_entries_business_date_idx on public.journal_entries(business_id, entry_date desc);

create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  insert into public.profiles (id, full_name) values (new.id, coalesce(new.raw_user_meta_data ->> 'full_name', ''));
  return new;
end;
$$;

create trigger on_auth_user_created after insert on auth.users for each row execute procedure public.handle_new_user();

create or replace function public.is_business_member(target_business_id uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.business_members
    where business_id = target_business_id and user_id = auth.uid()
  );
$$;

create or replace function public.seed_chart_of_accounts(target_business_id uuid)
returns void language plpgsql security definer set search_path = public as $$
begin
  insert into public.accounts (business_id, code, name, kind, is_system) values
    (target_business_id, '1000', 'Cash on Hand', 'asset', true),
    (target_business_id, '1010', 'Bank Account', 'asset', true),
    (target_business_id, '1100', 'Accounts Receivable', 'asset', true),
    (target_business_id, '1200', 'Inventory Asset', 'asset', true),
    (target_business_id, '2000', 'Accounts Payable', 'liability', true),
    (target_business_id, '3000', 'Owner Equity', 'equity', true),
    (target_business_id, '4000', 'Sales Revenue', 'income', true),
    (target_business_id, '5000', 'Cost of Goods Sold', 'expense', true),
    (target_business_id, '6000', 'Operating Expenses', 'expense', true);
end;
$$;

create or replace function public.create_business(business_name text)
returns uuid language plpgsql security definer set search_path = public as $$
declare new_business_id uuid;
begin
  if auth.uid() is null then raise exception 'You must be signed in.'; end if;
  insert into public.businesses (owner_id, name) values (auth.uid(), trim(business_name)) returning id into new_business_id;
  insert into public.business_members (business_id, user_id, role) values (new_business_id, auth.uid(), 'owner');
  perform public.seed_chart_of_accounts(new_business_id);
  return new_business_id;
end;
$$;

create or replace function public.assert_journal_balanced()
returns trigger language plpgsql as $$
declare target_entry_id uuid; debit_total numeric(14,2); credit_total numeric(14,2);
begin
  target_entry_id := coalesce(new.journal_entry_id, old.journal_entry_id);
  select coalesce(sum(debit), 0), coalesce(sum(credit), 0) into debit_total, credit_total
  from public.journal_lines where journal_entry_id = target_entry_id;
  if debit_total = 0 or debit_total <> credit_total then
    raise exception 'Journal entry % is not balanced. Debit: %, credit: %', target_entry_id, debit_total, credit_total;
  end if;
  return null;
end;
$$;

create constraint trigger journal_entries_must_balance
after insert or update or delete on public.journal_lines
deferrable initially deferred for each row execute function public.assert_journal_balanced();

alter table public.profiles enable row level security;
alter table public.businesses enable row level security;
alter table public.business_members enable row level security;
alter table public.accounts enable row level security;
alter table public.contacts enable row level security;
alter table public.product_categories enable row level security;
alter table public.products enable row level security;
alter table public.documents enable row level security;
alter table public.document_lines enable row level security;
alter table public.stock_movements enable row level security;
alter table public.journal_entries enable row level security;
alter table public.journal_lines enable row level security;
alter table public.payments enable row level security;
alter table public.business_snapshots enable row level security;

create policy "Users can read their profile" on public.profiles for select using (id = auth.uid());
create policy "Users can update their profile" on public.profiles for update using (id = auth.uid()) with check (id = auth.uid());
create policy "Members can access businesses" on public.businesses for all using (public.is_business_member(id)) with check (owner_id = auth.uid());
create policy "Members can read memberships" on public.business_members for select using (public.is_business_member(business_id));

create policy "Members can access accounts" on public.accounts for all using (public.is_business_member(business_id)) with check (public.is_business_member(business_id));
create policy "Members can access contacts" on public.contacts for all using (public.is_business_member(business_id)) with check (public.is_business_member(business_id));
create policy "Members can access categories" on public.product_categories for all using (public.is_business_member(business_id)) with check (public.is_business_member(business_id));
create policy "Members can access products" on public.products for all using (public.is_business_member(business_id)) with check (public.is_business_member(business_id));
create policy "Members can access documents" on public.documents for all using (public.is_business_member(business_id)) with check (public.is_business_member(business_id));
create policy "Members can access stock movements" on public.stock_movements for all using (public.is_business_member(business_id)) with check (public.is_business_member(business_id));
create policy "Members can access journal entries" on public.journal_entries for all using (public.is_business_member(business_id)) with check (public.is_business_member(business_id));
create policy "Members can access payments" on public.payments for all using (public.is_business_member(business_id)) with check (public.is_business_member(business_id));
create policy "Members can access business snapshots" on public.business_snapshots for all using (public.is_business_member(business_id)) with check (public.is_business_member(business_id));

create policy "Members can access document lines" on public.document_lines for all using (
  exists (select 1 from public.documents d where d.id = document_id and public.is_business_member(d.business_id))
) with check (
  exists (select 1 from public.documents d where d.id = document_id and public.is_business_member(d.business_id))
);
create policy "Members can access journal lines" on public.journal_lines for all using (
  exists (select 1 from public.journal_entries j where j.id = journal_entry_id and public.is_business_member(j.business_id))
) with check (
  exists (select 1 from public.journal_entries j where j.id = journal_entry_id and public.is_business_member(j.business_id))
);
