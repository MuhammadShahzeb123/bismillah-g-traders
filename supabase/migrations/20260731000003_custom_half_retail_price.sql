-- Keep the catalog midpoint as the default half-retail rate while allowing
-- operators and salespeople to choose a whole-rupee rate within the product's
-- wholesale-to-retail range. The server remains the authority for saved totals.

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
  custom_half_retail_price_text text;
  carton_price numeric;
  retail_carton_price numeric;
  retail_piece_price numeric;
  retail_item_price numeric;
  wholesale_piece_price numeric;
  wholesale_item_price numeric;
  suggested_half_retail_piece_price numeric;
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
  has_custom_half_retail_price boolean := requested_item ? 'customHalfRetailPiecePrice'
    and requested_item -> 'customHalfRetailPiecePrice' <> 'null'::jsonb;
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
  suggested_half_retail_piece_price := floor((wholesale_piece_price + retail_piece_price) / 2);
  half_retail_piece_price := suggested_half_retail_piece_price;

  if force_half_retail and has_custom_half_retail_price then
    custom_half_retail_price_text := coalesce(requested_item ->> 'customHalfRetailPiecePrice', '');
    if custom_half_retail_price_text !~ '^[1-9][0-9]*$' then
      raise exception 'The custom half-retail piece price must be a whole-rupee amount.';
    end if;
    half_retail_piece_price := custom_half_retail_price_text::numeric;
    if half_retail_piece_price < least(wholesale_piece_price, retail_piece_price)
      or half_retail_piece_price > greatest(wholesale_piece_price, retail_piece_price) then
      raise exception 'The custom half-retail price must be between the wholesale and retail piece prices.';
    end if;
  end if;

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
    'customHalfRetailPiecePrice', case
      when force_half_retail and has_custom_half_retail_price then half_retail_piece_price
      else null
    end,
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
    'suggestedHalfRetailPiecePrice', suggested_half_retail_piece_price,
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
