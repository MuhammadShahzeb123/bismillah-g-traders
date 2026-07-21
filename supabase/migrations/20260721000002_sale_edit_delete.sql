-- Allow owners/admins to update and delete any salesperson invoice.
-- Salespeople can update their own invoices (limited fields).

-- UPDATE policy: managers can update any invoice, salespeople can update their own
create policy "Managers can update sales team invoices" on public.sales_team_invoices
  for update using (public.is_business_manager(business_id))
  with check (public.is_business_manager(business_id));

create policy "Salespeople can update their own invoices" on public.sales_team_invoices
  for update using (seller_id = auth.uid())
  with check (seller_id = auth.uid());

-- DELETE policy: managers can delete any invoice
create policy "Managers can delete sales team invoices" on public.sales_team_invoices
  for delete using (public.is_business_manager(business_id));

-- Void a salesperson invoice. Returns the updated row.
-- Only managers can void. Salespeople cannot void invoices.
create or replace function public.void_sale(
  target_business_id uuid,
  target_invoice_id uuid
)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  updated_invoice public.sales_team_invoices%rowtype;
begin
  if not public.is_business_manager(target_business_id) then
    raise exception 'Only owners and admins can void sales invoices.';
  end if;

  update public.sales_team_invoices
  set status = 'void'
  where id = target_invoice_id
    and business_id = target_business_id
    and status <> 'void'
  returning * into updated_invoice;

  if updated_invoice is null then
    raise exception 'Invoice not found or already voided.';
  end if;

  return to_jsonb(updated_invoice);
end;
$$;

-- Update a salesperson invoice. Managers can update any; salespeople can update their own.
-- Items validation reuses the same stock check as post_salesperson_invoice.
create or replace function public.update_sale(
  target_business_id uuid,
  target_invoice_id uuid,
  target_customer text,
  target_payment_method text,
  target_items jsonb
)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  existing_invoice public.sales_team_invoices%rowtype;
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
  updated_invoice public.sales_team_invoices%rowtype;
begin
  -- Only managers or the original seller can edit
  select * into existing_invoice
  from public.sales_team_invoices
  where id = target_invoice_id
    and business_id = target_business_id
  for update;

  if existing_invoice is null then
    raise exception 'Invoice not found.';
  end if;

  if not public.is_business_manager(target_business_id)
     and existing_invoice.seller_id <> auth.uid() then
    raise exception 'You can only edit your own invoices.';
  end if;

  if existing_invoice.status = 'void' then
    raise exception 'Cannot edit a voided invoice.';
  end if;

  if jsonb_typeof(target_items) <> 'array' or jsonb_array_length(target_items) = 0 then
    raise exception 'Add at least one product to the invoice.';
  end if;

  select payload into snapshot_payload
  from public.business_snapshots
  where business_id = target_business_id
  for update;

  if snapshot_payload is null then
    raise exception 'The product catalog is unavailable.';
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

    -- Sum stock already sold by all non-voided invoices (excluding this invoice being edited)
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
      and invoice.id <> target_invoice_id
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

  update public.sales_team_invoices
  set
    customer_name = customer_name,
    payment_method = payment_method_value,
    status = case when payment_method_value = 'credit' then 'due' else 'paid' end,
    items = safe_items,
    subtotal = invoice_total,
    total = invoice_total
  where id = target_invoice_id
    and business_id = target_business_id
  returning * into updated_invoice;

  return to_jsonb(updated_invoice);
end;
$$;

revoke all on function public.void_sale(uuid, uuid) from public;
revoke all on function public.update_sale(uuid, uuid, text, text, jsonb) from public;

grant execute on function public.void_sale(uuid, uuid) to authenticated;
grant execute on function public.update_sale(uuid, uuid, text, text, jsonb) to authenticated;
