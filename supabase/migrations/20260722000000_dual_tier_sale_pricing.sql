-- Preserve the existing JSONB invoice model while adding structured quantities
-- for a carton plus loose-piece sale. Stock remains stored in individual items.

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
  piece_price_text text;
  item_price_text text;
  carton_price numeric;
  retail_piece_price numeric;
  retail_item_price numeric;
  wholesale_piece_price numeric;
  item_rate numeric;
  piece_equivalent numeric;
  quantity_in_items numeric;
  line_total numeric(14, 2);
  primary_quantity numeric;
  primary_unit text;
  quantity_label text;
  force_wholesale boolean := lower(coalesce(requested_item ->> 'applyWholesaleRate', 'false')) in ('true', '1', 'yes');
  uses_wholesale boolean;
begin
  if product_id = '' then
    raise exception 'Every invoice line needs a product.';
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
  piece_price_text := coalesce(nullif(catalog_product ->> 'piecePrice', ''), nullif(catalog_product ->> 'price', ''), '0');
  item_price_text := coalesce(nullif(catalog_product ->> 'itemPrice', ''), nullif(catalog_product ->> 'price', ''), '0');
  if carton_price_text !~ '^[0-9]+(\.[0-9]+)?$'
    or piece_price_text !~ '^[0-9]+(\.[0-9]+)?$'
    or item_price_text !~ '^[0-9]+(\.[0-9]+)?$' then
    raise exception 'The selected product does not have valid selling prices.';
  end if;
  carton_price := carton_price_text::numeric;
  retail_piece_price := piece_price_text::numeric;
  retail_item_price := item_price_text::numeric;
  wholesale_piece_price := carton_price / pieces_per_carton;
  uses_wholesale := carton_quantity > 0 or force_wholesale;
  piece_equivalent := (carton_quantity * pieces_per_carton) + piece_quantity;
  item_rate := case when uses_wholesale then wholesale_piece_price / items_per_piece else retail_item_price end;
  line_total := round(
    (case when uses_wholesale then piece_equivalent * wholesale_piece_price else piece_quantity * retail_piece_price end)
    + (item_quantity * item_rate),
    2
  );

  if carton_quantity > 0 then
    primary_unit := 'carton'; primary_quantity := carton_quantity;
  elsif piece_quantity > 0 then
    primary_unit := 'piece'; primary_quantity := piece_quantity;
  else
    primary_unit := 'item'; primary_quantity := item_quantity;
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
    'pricingMode', case when uses_wholesale then 'wholesale' else 'retail' end,
    'wholesalePiecePrice', wholesale_piece_price,
    'unitPrice', case when uses_wholesale then wholesale_piece_price when piece_quantity > 0 then retail_piece_price else retail_item_price end,
    'lineTotal', line_total
  );
end;
$$;

create or replace function public.post_salesperson_invoice(
  target_business_id uuid,
  target_customer text,
  target_payment_method text,
  target_items jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  snapshot_payload jsonb;
  requested_item jsonb;
  catalog_product jsonb;
  safe_line jsonb;
  product_id text;
  quantity_in_items numeric;
  source_stock numeric;
  already_sold numeric;
  safe_items jsonb := '[]'::jsonb;
  requested_products jsonb := '{}'::jsonb;
  invoice_total numeric(14, 2) := 0;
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
    if product_id = '' then raise exception 'Every invoice line needs a product.'; end if;
    if requested_products ? product_id then raise exception 'Each product can only appear once on an invoice.'; end if;
    select entry.product into catalog_product
    from jsonb_array_elements(coalesce(snapshot_payload -> 'products', '[]'::jsonb)) as entry(product)
    where entry.product ->> 'id' = product_id
    limit 1;
    if catalog_product is null then raise exception 'One of the selected products is no longer available.'; end if;

    safe_line := public.build_sales_invoice_line(catalog_product, requested_item);
    quantity_in_items := (safe_line ->> 'quantityInItems')::numeric;
    source_stock := case when coalesce(catalog_product ->> 'stock', '') ~ '^-?[0-9]+(\.[0-9]+)?$' then greatest((catalog_product ->> 'stock')::numeric, 0) else 0 end;
    select coalesce(sum(case when coalesce(line.value ->> 'quantityInItems', '') ~ '^[0-9]+(\.[0-9]+)?$' then (line.value ->> 'quantityInItems')::numeric else 0 end), 0)
    into already_sold
    from public.sales_team_invoices invoice
    cross join lateral jsonb_array_elements(invoice.items) as line(value)
    where invoice.business_id = target_business_id and invoice.status <> 'void' and line.value ->> 'productId' = product_id;
    if quantity_in_items > source_stock - already_sold then raise exception 'There is not enough stock remaining for %.', catalog_product ->> 'name'; end if;

    requested_products := requested_products || jsonb_build_object(product_id, quantity_in_items);
    safe_items := safe_items || jsonb_build_array(safe_line);
    invoice_total := invoice_total + (safe_line ->> 'lineTotal')::numeric;
  end loop;

  customer_name := coalesce(nullif(trim(target_customer), ''), 'Walk-in customer');
  payment_method_value := lower(trim(coalesce(target_payment_method, 'cash')));
  if payment_method_value not in ('cash', 'bank', 'card', 'credit') then raise exception 'Choose a valid payment method.'; end if;
  select coalesce(nullif(trim(full_name), ''), nullif(auth.jwt() ->> 'email', ''), auth.uid()::text)
  into seller_display_name from public.profiles where id = auth.uid();

  insert into public.sales_team_invoices (business_id, seller_id, seller_name, customer_name, payment_method, status, items, subtotal, total)
  values (target_business_id, auth.uid(), coalesce(seller_display_name, 'Salesperson'), customer_name, payment_method_value, case when payment_method_value = 'credit' then 'due' else 'paid' end, safe_items, invoice_total, invoice_total)
  returning * into created_invoice;
  return to_jsonb(created_invoice);
end;
$$;

create or replace function public.update_sale(
  target_business_id uuid,
  target_invoice_id uuid,
  target_customer text,
  target_payment_method text,
  target_items jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  existing_invoice public.sales_team_invoices%rowtype;
  snapshot_payload jsonb;
  requested_item jsonb;
  catalog_product jsonb;
  safe_line jsonb;
  product_id text;
  quantity_in_items numeric;
  source_stock numeric;
  already_sold numeric;
  safe_items jsonb := '[]'::jsonb;
  requested_products jsonb := '{}'::jsonb;
  invoice_total numeric(14, 2) := 0;
  updated_customer_name text;
  updated_payment_method text;
  updated_invoice public.sales_team_invoices%rowtype;
begin
  select * into existing_invoice from public.sales_team_invoices
  where id = target_invoice_id and business_id = target_business_id for update;
  if existing_invoice is null then raise exception 'Invoice not found.'; end if;
  if not public.is_business_manager(target_business_id) and existing_invoice.seller_id <> auth.uid() then raise exception 'You can only edit your own invoices.'; end if;
  if existing_invoice.status = 'void' then raise exception 'Cannot edit a voided invoice.'; end if;
  if jsonb_typeof(target_items) <> 'array' or jsonb_array_length(target_items) = 0 then raise exception 'Add at least one product to the invoice.'; end if;

  select payload into snapshot_payload from public.business_snapshots where business_id = target_business_id for update;
  if snapshot_payload is null then raise exception 'The product catalog is unavailable.'; end if;

  for requested_item in select value from jsonb_array_elements(target_items) as lines(value)
  loop
    product_id := trim(coalesce(requested_item ->> 'productId', ''));
    if product_id = '' then raise exception 'Every invoice line needs a product.'; end if;
    if requested_products ? product_id then raise exception 'Each product can only appear once on an invoice.'; end if;
    select entry.product into catalog_product
    from jsonb_array_elements(coalesce(snapshot_payload -> 'products', '[]'::jsonb)) as entry(product)
    where entry.product ->> 'id' = product_id
    limit 1;
    if catalog_product is null then raise exception 'One of the selected products is no longer available.'; end if;

    safe_line := public.build_sales_invoice_line(catalog_product, requested_item);
    quantity_in_items := (safe_line ->> 'quantityInItems')::numeric;
    source_stock := case when coalesce(catalog_product ->> 'stock', '') ~ '^-?[0-9]+(\.[0-9]+)?$' then greatest((catalog_product ->> 'stock')::numeric, 0) else 0 end;
    select coalesce(sum(case when coalesce(line.value ->> 'quantityInItems', '') ~ '^[0-9]+(\.[0-9]+)?$' then (line.value ->> 'quantityInItems')::numeric else 0 end), 0)
    into already_sold
    from public.sales_team_invoices invoice
    cross join lateral jsonb_array_elements(invoice.items) as line(value)
    where invoice.business_id = target_business_id and invoice.status <> 'void' and invoice.id <> target_invoice_id and line.value ->> 'productId' = product_id;
    if quantity_in_items > source_stock - already_sold then raise exception 'There is not enough stock remaining for %.', catalog_product ->> 'name'; end if;

    requested_products := requested_products || jsonb_build_object(product_id, quantity_in_items);
    safe_items := safe_items || jsonb_build_array(safe_line);
    invoice_total := invoice_total + (safe_line ->> 'lineTotal')::numeric;
  end loop;

  updated_customer_name := coalesce(nullif(trim(target_customer), ''), 'Walk-in customer');
  updated_payment_method := lower(trim(coalesce(target_payment_method, 'cash')));
  if updated_payment_method not in ('cash', 'bank', 'card', 'credit') then raise exception 'Choose a valid payment method.'; end if;
  update public.sales_team_invoices
  set customer_name = updated_customer_name, payment_method = updated_payment_method, status = case when updated_payment_method = 'credit' then 'due' else 'paid' end, items = safe_items, subtotal = invoice_total, total = invoice_total
  where id = target_invoice_id and business_id = target_business_id
  returning * into updated_invoice;
  return to_jsonb(updated_invoice);
end;
$$;

revoke all on function public.build_sales_invoice_line(jsonb, jsonb) from public;
revoke all on function public.post_salesperson_invoice(uuid, text, text, jsonb) from public;
revoke all on function public.update_sale(uuid, uuid, text, text, jsonb) from public;
grant execute on function public.post_salesperson_invoice(uuid, text, text, jsonb) to authenticated;
grant execute on function public.update_sale(uuid, uuid, text, text, jsonb) to authenticated;
