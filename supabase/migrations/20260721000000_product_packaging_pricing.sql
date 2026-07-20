-- Store packaging is always represented from the smallest saleable unit upward.
-- Stock movements remain in individual-item quantities, while prices can differ
-- for a carton, a piece, and a single item.

alter table public.products
  add column pieces_per_carton integer not null default 1 check (pieces_per_carton >= 1),
  add column items_per_piece integer not null default 1 check (items_per_piece >= 1),
  add column carton_sell_price numeric(14,2) not null default 0 check (carton_sell_price >= 0),
  add column piece_sell_price numeric(14,2) not null default 0 check (piece_sell_price >= 0),
  add column item_sell_price numeric(14,2) not null default 0 check (item_sell_price >= 0);

-- Preserve existing catalogs: their old selling price becomes every tier until
-- the owner configures a different carton or piece price.
update public.products
set
  item_sell_price = sell_price,
  piece_sell_price = sell_price,
  carton_sell_price = sell_price;

alter table public.document_lines
  add column quantity_unit text not null default 'item' check (quantity_unit in ('carton', 'piece', 'item')),
  add column quantity_in_items numeric(14,3) not null default 1 check (quantity_in_items > 0);

-- Historical lines used their product's only available unit, which is now
-- treated as the individual-item quantity for safe backwards compatibility.
update public.document_lines
set quantity_in_items = quantity;

create index document_lines_product_id_idx on public.document_lines(product_id);
