"use client";

import { useEffect, useMemo, useState } from "react";
import {
  Button,
  Dialog,
  DialogActions,
  DialogBody,
  DialogContent,
  DialogSurface,
  DialogTitle,
  Dropdown,
  Field,
  Input,
  Option,
} from "@fluentui/react-components";
import {
  Add24Regular,
  ArrowLeft24Regular,
  Box24Regular,
  Building24Regular,
  Cart24Regular,
  ChartMultiple24Regular,
  ChevronDown16Regular,
  Dismiss24Regular,
  Edit20Regular,
  Home24Regular,
  Receipt24Regular,
  Search20Regular,
  Warning24Regular,
} from "@fluentui/react-icons";

const money = new Intl.NumberFormat("en-PK", {
  style: "currency",
  currency: "PKR",
  maximumFractionDigits: 0,
});

function number(value) {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : 0;
}

function quantity(value) {
  return new Intl.NumberFormat("en-PK", { maximumFractionDigits: 0 }).format(Math.max(0, number(value)));
}

function stockBreakdown(product) {
  const stock = Math.max(0, Math.floor(number(product?.stock)));
  const piecesPerCarton = Math.max(1, Math.floor(number(product?.piecesPerCarton)) || 1);
  const itemsPerPiece = Math.max(1, Math.floor(number(product?.itemsPerPiece)) || 1);
  const itemsPerCarton = piecesPerCarton * itemsPerPiece;
  const cartons = Math.floor(stock / itemsPerCarton);
  const afterCartons = stock % itemsPerCarton;
  const pieces = Math.floor(afterCartons / itemsPerPiece);
  const looseItems = afterCartons % itemsPerPiece;
  const pieceText = `${quantity(pieces)} piece${pieces === 1 ? "" : "s"} left`;
  return {
    cartons,
    pieces,
    looseItems,
    primary: `${quantity(cartons)} carton${cartons === 1 ? "" : "s"}`,
    secondary: looseItems ? `${pieceText} · ${quantity(looseItems)} item${looseItems === 1 ? "" : "s"}` : pieceText,
    compact: `${quantity(cartons)} ctn · ${quantity(pieces)} pcs${looseItems ? ` · ${quantity(looseItems)} items` : ""}`,
  };
}

function supplierName(product) {
  const value = String(product?.supplier || "").trim();
  return value && value.toLowerCase() !== "not assigned" ? value : "Unassigned supplier";
}

function lineProductId(line) {
  return line?.productId || line?.id || "";
}

function lineQuantity(line) {
  return Math.max(0, number(line?.quantityInItems || line?.quantity));
}

function eventType(event) {
  return event?.eventType || event?.event_type || "";
}

function eventProductId(event) {
  return event?.productId || event?.product_id || "";
}

function eventSourceSaleId(event) {
  return event?.sourceSaleId || event?.source_sale_id || "";
}

function eventAmount(event) {
  return Math.max(0, number(event?.amount));
}

function eventQuantity(event) {
  if (event?.quantity !== undefined && event?.quantity !== null) return Math.abs(number(event.quantity));
  const stockQuantity = Math.abs(number(event?.quantity_delta));
  return stockQuantity || Math.abs(number(event?.damagedQuantity ?? event?.damaged_quantity_delta));
}

function saleLineAmount(line) {
  const direct = number(line?.lineTotal);
  if (direct) return direct;
  return number(line?.unitPrice) * lineQuantity(line);
}

function productActivity(products, sales, events) {
  const byProduct = new Map(products.map((product) => [product.id, {
    productId: product.id,
    grossSales: 0,
    unitsGiven: 0,
    refundedAmount: 0,
    refundedUnits: 0,
    damagedAmount: 0,
    damagedUnits: 0,
  }]));

  sales.filter((sale) => sale.status !== "Void").forEach((sale) => {
    (sale.items || []).forEach((line) => {
      const id = lineProductId(line);
      const record = byProduct.get(id);
      if (!record) return;
      record.grossSales += saleLineAmount(line);
      record.unitsGiven += lineQuantity(line);
    });
  });

  events.forEach((event) => {
    const record = byProduct.get(eventProductId(event));
    if (!record) return;
    if (eventType(event) === "refund") {
      record.refundedAmount += eventAmount(event);
      record.refundedUnits += eventQuantity(event);
    }
    if (eventType(event) === "damage_return") {
      record.damagedAmount += eventAmount(event);
      record.damagedUnits += eventQuantity(event);
    }
  });

  return byProduct;
}

function ScopeStats({ products, activity }) {
  const totals = products.reduce((result, product) => {
    const metrics = activity.get(product.id);
    result.netSales += (metrics?.grossSales || 0) - (metrics?.refundedAmount || 0) - (metrics?.damagedAmount || 0);
    result.unitsGiven += metrics?.unitsGiven || 0;
    result.stock += number(product.stock);
    result.damaged += number(product.damagedStock);
    return result;
  }, { netSales: 0, unitsGiven: 0, stock: 0, damaged: 0 });

  const singleProductStock = products.length === 1 ? stockBreakdown(products[0]) : null;
  return <div className="inventory-stat-grid">
    <div><span>Sales made</span><strong>{money.format(totals.netSales)}</strong></div>
    <div><span>Products given</span><strong>{quantity(totals.unitsGiven)}</strong></div>
    <div className={singleProductStock ? "inventory-stock-breakdown" : ""}><span>{singleProductStock ? "Stock on hand" : "Items in stock"}</span><strong>{singleProductStock ? singleProductStock.primary : quantity(totals.stock)}</strong>{singleProductStock ? <small>{singleProductStock.secondary}</small> : null}</div>
    <div><span>Damaged returns</span><strong>{quantity(totals.damaged)}</strong></div>
  </div>;
}

function ProductNode({ product, activity, selected, onSelect, onSell, onRestock, canManage }) {
  const lowStock = number(product.stock) <= number(product.reorder);
  const stock = stockBreakdown(product);
  return <article className={`tree-product ${selected ? "selected" : ""}`}>
    <button className="tree-product-main" type="button" onClick={() => onSelect(product)} aria-current={selected ? "page" : undefined}>
      <span className="tree-product-mark">{product.name.slice(0, 1).toUpperCase()}</span>
      <span className="tree-product-copy"><strong>{product.name}</strong><small>{supplierName(product)} · {lowStock ? "Needs replenishment" : "Available to sell"}</small></span>
      <span className="tree-stock"><strong>{stock.primary}</strong><small>{stock.secondary}</small></span>
    </button>
    <div className="tree-product-actions">
      <Button appearance="primary" size="small" onClick={() => onSell(product)}>Sell</Button>
      {canManage ? <Button appearance="secondary" size="small" onClick={() => onRestock(product)}>Restock</Button> : null}
    </div>
    {activity?.damagedUnits ? <span className="tree-damage-count" title="Damaged customer returns">{quantity(activity.damagedUnits)} damaged</span> : null}
  </article>;
}

function SupplierNode({ supplier, products, activity, expanded, selectedSupplier, selectedProductId, onToggle, onSelectSupplier, onSelectProduct, onSell, onRestock, canManage }) {
  const supplierSales = products.reduce((sum, product) => {
    const metrics = activity.get(product.id);
    return sum + (metrics?.grossSales || 0) - (metrics?.refundedAmount || 0) - (metrics?.damagedAmount || 0);
  }, 0);
  return <section className={`supplier-node ${selectedSupplier ? "selected" : ""}`}>
    <div className="supplier-node-head">
      <button className="supplier-node-toggle" type="button" onClick={() => onToggle(supplier)} aria-label={`${expanded ? "Collapse" : "Expand"} ${supplier}`} aria-expanded={expanded}><ChevronDown16Regular /></button>
      <button className="supplier-node-main" type="button" onClick={() => onSelectSupplier(supplier)}>
        <span className="supplier-node-icon"><Building24Regular /></span>
        <span><strong>{supplier}</strong><small>{products.length} product{products.length === 1 ? "" : "s"} in this supplier</small></span>
      </button>
      <span className="supplier-node-stock"><small>Products</small><strong>{quantity(products.length)}</strong></span>
    </div>
    {expanded ? <div className="supplier-product-branch">
      {products.map((product) => <ProductNode key={product.id} product={product} activity={activity.get(product.id)} selected={selectedProductId === product.id} onSelect={onSelectProduct} onSell={onSell} onRestock={onRestock} canManage={canManage} />)}
      <div className="supplier-node-foot"><span>Supplier sales</span><strong>{money.format(supplierSales)}</strong></div>
    </div> : null}
  </section>;
}

function SupplierActivityList({ groups, activity, onSelectSupplier }) {
  return <section className="supplier-activity-list" aria-label="Supplier activity">
    {groups.map(({ supplier, products }) => {
      const netSales = products.reduce((sum, product) => {
        const metrics = activity.get(product.id);
        return sum + (metrics?.grossSales || 0) - (metrics?.refundedAmount || 0) - (metrics?.damagedAmount || 0);
      }, 0);
      const unitsGiven = products.reduce((sum, product) => sum + (activity.get(product.id)?.unitsGiven || 0), 0);
      const stock = products.reduce((sum, product) => sum + number(product.stock), 0);
      return <button type="button" key={supplier} className="supplier-activity-row" onClick={() => onSelectSupplier(supplier)}>
        <span className="supplier-activity-name"><Building24Regular /><strong>{supplier}</strong></span>
        <span><small>Sales</small><strong>{money.format(netSales)}</strong></span>
        <span><small>Given</small><strong>{quantity(unitsGiven)}</strong></span>
        <span><small>Stock</small><strong>{quantity(stock)}</strong></span>
      </button>;
    })}
  </section>;
}

function ActionDialog({ state, products, sales, events, onClose, onCommit }) {
  const [productId, setProductId] = useState("");
  const [sourceSaleId, setSourceSaleId] = useState("");
  const [amount, setAmount] = useState("1");
  const [customer, setCustomer] = useState("");
  const [productQuery, setProductQuery] = useState("");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const type = state?.type || "sale";
  const fixedProduct = state?.product || null;
  const selectedProduct = fixedProduct || products.find((product) => product.id === productId) || null;
  const returnSales = selectedProduct ? sales.filter((sale) => sale.status !== "Void" && (sale.items || []).some((line) => lineProductId(line) === selectedProduct.id)) : [];
  const sourceSale = returnSales.find((sale) => sale.id === sourceSaleId) || returnSales[0] || null;
  const sourceLine = sourceSale?.items?.find((line) => lineProductId(line) === selectedProduct?.id) || null;
  const returnedAlready = events.filter((event) => eventProductId(event) === selectedProduct?.id && eventSourceSaleId(event) === sourceSale?.id && ["refund", "damage_return"].includes(eventType(event))).reduce((sum, event) => sum + eventQuantity(event), 0);
  const sourceAvailable = Math.max(0, lineQuantity(sourceLine) - returnedAlready);
  const isReturn = type !== "sale";
  const maximum = isReturn ? sourceAvailable : Math.max(0, number(selectedProduct?.stock));
  const matchingProducts = products.filter((product) => !productQuery.trim() || [product.name, product.sku, product.supplier].some((value) => String(value || "").toLocaleLowerCase().includes(productQuery.trim().toLocaleLowerCase()))).slice(0, 8);
  const title = type === "sale" ? "Record sale" : type === "refund" ? "Return to stock" : "Damaged return";
  const helper = type === "sale"
    ? "The saved selling rate is used privately. This screen only shows stock quantities."
    : type === "refund"
      ? "The customer is refunded and the returned quantity becomes sellable stock again."
      : "The customer is refunded. The returned quantity is logged as damaged and is not added back to sellable stock.";

  useEffect(() => {
    if (!state) return;
    setProductId(state.product?.id || "");
    setSourceSaleId("");
    setAmount("1");
    setCustomer("");
    setProductQuery("");
    setMessage("");
    setBusy(false);
  }, [state, products]);

  useEffect(() => {
    if (sourceSale?.id && sourceSale.id !== sourceSaleId) setSourceSaleId(sourceSale.id);
  }, [sourceSale, sourceSaleId]);

  if (!state) return null;
  const submit = async () => {
    const requested = Math.floor(number(amount));
    if (!selectedProduct) return setMessage("Choose a product first.");
    if (requested < 1) return setMessage("Enter at least one item.");
    if (requested > maximum) return setMessage(isReturn ? "This quantity is more than the remaining quantity on that sale." : "This quantity is more than the available stock.");
    if (isReturn && !sourceSale) return setMessage("Choose the original sale for this return.");
    setBusy(true);
    const result = await onCommit({ type, product: selectedProduct, quantity: requested, customer: customer.trim(), sourceSale });
    setBusy(false);
    if (result === false) return;
    onClose();
  };

  return <Dialog open onOpenChange={(_, data) => { if (!data.open) onClose(); }}>
    <DialogSurface className="inventory-action-dialog">
      <DialogBody>
        <DialogTitle action={<Button appearance="subtle" icon={<Dismiss24Regular />} aria-label="Close" onClick={onClose} />}>{title}</DialogTitle>
        <DialogContent>
          <p className="inventory-dialog-copy">{helper}</p>
          {!fixedProduct ? <><Field label="Find a product" required><Input aria-label="Find a product to sell" value={productQuery} onChange={(_, data) => setProductQuery(data.value)} placeholder="Type a product or supplier" autoFocus /></Field><div className="inventory-quick-product-list" aria-label="Matching products">{matchingProducts.length ? matchingProducts.map((product) => <button type="button" key={product.id} className={selectedProduct?.id === product.id ? "selected" : ""} onClick={() => { setProductId(product.id); setMessage(""); }}><span>{product.name.slice(0, 1).toUpperCase()}</span><div><strong>{product.name}</strong><small>{supplierName(product)} · {stockBreakdown(product).compact}</small></div></button>) : <p>No products match that search.</p>}</div>{selectedProduct ? <div className="inventory-dialog-product"><span>{selectedProduct.name.slice(0, 1).toUpperCase()}</span><div><strong>{selectedProduct.name}</strong><small>{supplierName(selectedProduct)}</small></div><strong>{stockBreakdown(selectedProduct).compact}</strong></div> : null}</> : <div className="inventory-dialog-product"><span>{selectedProduct.name.slice(0, 1).toUpperCase()}</span><div><strong>{selectedProduct.name}</strong><small>{supplierName(selectedProduct)}</small></div><strong>{stockBreakdown(selectedProduct).compact}</strong></div>}
          {selectedProduct && isReturn ? <Field label="Original sale" required>
            <Dropdown value={sourceSale?.id || ""} selectedOptions={[sourceSale?.id || ""]} onOptionSelect={(_, data) => setSourceSaleId(data.optionValue)}>
              {returnSales.map((sale) => <Option key={sale.id} value={sale.id}>{sale.id} - {sale.customer || "Walk-in customer"}</Option>)}
            </Dropdown>
          </Field> : selectedProduct ? <Field label="Customer" hint="Optional for a walk-in sale"><Input value={customer} maxLength={100} onChange={(_, data) => setCustomer(data.value)} placeholder="Walk-in customer" /></Field> : <p className="inventory-dialog-copy">Choose a product to continue.</p>}
          {selectedProduct && !returnSales.length && isReturn ? <p className="inventory-dialog-error">No completed sale for this product is available to return.</p> : selectedProduct ? <Field label={isReturn ? "Items returned" : "Items sold"} hint={`Maximum available: ${quantity(maximum)}`} required>
            <Input type="number" inputMode="numeric" min="1" max={Math.max(1, maximum)} step="1" value={amount} onChange={(_, data) => { setAmount(data.value.replace(/[^0-9]/g, "")); setMessage(""); }} />
          </Field> : null}
          {message ? <p className="inventory-dialog-error" role="alert">{message}</p> : null}
        </DialogContent>
        <DialogActions>
          <Button appearance="secondary" onClick={onClose}>Cancel</Button>
          <Button appearance="primary" disabled={busy || !selectedProduct || (isReturn && !returnSales.length)} onClick={submit}>{busy ? "Saving" : type === "sale" ? "Record sale" : type === "refund" ? "Refund to stock" : "Refund as damaged"}</Button>
        </DialogActions>
      </DialogBody>
    </DialogSurface>
  </Dialog>;
}

export default function InventoryWorkspace({
  business,
  products,
  sales,
  inventoryEvents,
  onRecordTransaction,
  onReceiveStock,
  onAddProduct,
  onEditProduct,
  canManage = true,
}) {
  const [page, setPage] = useState("inventory");
  const [expanded, setExpanded] = useState(() => new Set());
  const [scope, setScope] = useState({ supplier: "", productId: "" });
  const [treeQuery, setTreeQuery] = useState("");
  const [action, setAction] = useState(null);
  const activity = useMemo(() => productActivity(products, sales, inventoryEvents), [inventoryEvents, products, sales]);
  const groups = useMemo(() => {
    const grouped = new Map();
    products.forEach((product) => {
      const supplier = supplierName(product);
      if (!grouped.has(supplier)) grouped.set(supplier, []);
      grouped.get(supplier).push(product);
    });
    return [...grouped.entries()].map(([supplier, groupProducts]) => ({ supplier, products: groupProducts.sort((a, b) => a.name.localeCompare(b.name)) })).sort((a, b) => a.supplier.localeCompare(b.supplier));
  }, [products]);
  const normalizedTreeQuery = treeQuery.trim().toLocaleLowerCase();
  const filteredGroups = useMemo(() => groups.map((group) => {
    if (!normalizedTreeQuery) return group;
    const supplierMatches = group.supplier.toLocaleLowerCase().includes(normalizedTreeQuery);
    const matchingProducts = supplierMatches ? group.products : group.products.filter((product) => [product.name, product.sku, product.supplier].some((value) => String(value || "").toLocaleLowerCase().includes(normalizedTreeQuery)));
    return { ...group, products: matchingProducts };
  }).filter((group) => group.products.length), [groups, normalizedTreeQuery]);
  useEffect(() => {
    if (!normalizedTreeQuery) return;
    setExpanded((current) => new Set([...current, ...filteredGroups.map((group) => group.supplier)]));
  }, [filteredGroups, normalizedTreeQuery]);
  const currentSupplier = scope.supplier ? groups.find((group) => group.supplier === scope.supplier) : null;
  const selectedProduct = scope.productId ? products.find((product) => product.id === scope.productId) : null;
  const scopedProducts = selectedProduct ? [selectedProduct] : currentSupplier ? currentSupplier.products : products;
  // Selection changes the summary, not the tree. People can keep their place,
  // compare suppliers, and use each branch's arrow as a true open/close control.
  const visibleGroups = filteredGroups;
  const scopeTitle = selectedProduct ? selectedProduct.name : currentSupplier ? currentSupplier.supplier : "All suppliers";
  const hasBack = Boolean(scope.productId || scope.supplier);

  const selectSupplier = (supplier) => {
    if (scope.supplier === supplier && !scope.productId) {
      setScope({ supplier: "", productId: "" });
      return;
    }
    setScope({ supplier, productId: "" });
    setExpanded((current) => new Set([...current, supplier]));
  };
  const selectProduct = (product) => {
    setScope({ supplier: supplierName(product), productId: product.id });
    setExpanded((current) => new Set([...current, supplierName(product)]));
  };
  const goBack = () => {
    if (scope.productId) setScope({ supplier: scope.supplier, productId: "" });
    else setScope({ supplier: "", productId: "" });
  };
  const toggleSupplier = (supplier) => setExpanded((current) => {
    const next = new Set(current);
    if (next.has(supplier)) next.delete(supplier); else next.add(supplier);
    return next;
  });
  const toggleAll = () => setExpanded((current) => visibleGroups.every((group) => current.has(group.supplier)) ? new Set([...current].filter((supplier) => !visibleGroups.some((group) => group.supplier === supplier))) : new Set([...current, ...visibleGroups.map((group) => group.supplier)]));
  const scopeLabel = selectedProduct ? "Product focus" : currentSupplier ? "Supplier focus" : page === "analytics" ? "Supplier analytics" : "Supplier inventory";

  return <main className="inventory-workspace">
    <aside className="inventory-rail">
      <div className="inventory-brand"><span><Building24Regular /></span><div><strong>Bismillah G.</strong><small>Stock control</small></div></div>
      <nav className="inventory-rail-nav" aria-label="Workspace navigation">
        <button type="button" className={page === "inventory" ? "active" : ""} onClick={() => setPage("inventory")}><Home24Regular /><span>Inventory</span></button>
        <button type="button" className={page === "analytics" ? "active" : ""} onClick={() => setPage("analytics")}><ChartMultiple24Regular /><span>Analytics</span></button>
      </nav>
      <div className="inventory-rail-help"><Warning24Regular /><span>Tap a supplier, then a product, to drill into stock and activity.</span></div>
    </aside>

    <section className="inventory-main">
      <header className="inventory-topbar"><div><small>{business}</small><strong>{page === "inventory" ? "Inventory workspace" : "Analytics workspace"}</strong></div><div className="inventory-top-actions">{canManage ? <Button appearance="secondary" icon={<Cart24Regular />} onClick={onReceiveStock}>Receive stock</Button> : null}<Button appearance="primary" icon={<Add24Regular />} onClick={() => setAction({ type: "sale", product: selectedProduct || null })}>Sell</Button></div></header>
      <div className="inventory-page">
        <section className="inventory-heading">
          <div className="inventory-heading-copy">
            <span>{scopeLabel}</span>
            <h1>{scopeTitle}</h1>
            <p>{page === "inventory" ? "Search a supplier or product, then use the arrow to open or close its branch. Product rows show supplier and stock, never pricing." : "Sales, products given, stock, and damaged returns follow the same searchable supplier tree."}</p>
          </div>
          <div className="inventory-heading-actions">
            {hasBack ? <Button appearance="subtle" icon={<ArrowLeft24Regular />} onClick={goBack}>Back</Button> : canManage ? <Button appearance="subtle" icon={<Add24Regular />} onClick={onAddProduct}>Add product</Button> : null}
            {visibleGroups.length ? <Button appearance="subtle" onClick={toggleAll}>{visibleGroups.every((group) => expanded.has(group.supplier)) ? "Collapse all" : "Expand all"}</Button> : null}
          </div>
        </section>

        <section className="inventory-overview-panel">
          <div className="inventory-overview-head"><div><span>{page === "inventory" ? "Selected stock" : "Selected analytics"}</span><strong>{scopeTitle}</strong></div>{selectedProduct && canManage ? <Button appearance="subtle" icon={<Edit20Regular />} onClick={() => onEditProduct(selectedProduct)}>Edit product</Button> : null}</div>
          <ScopeStats products={scopedProducts} activity={activity} />
          {selectedProduct ? <div className="inventory-product-actions">
            <Button appearance="primary" icon={<Receipt24Regular />} onClick={() => setAction({ type: "sale", product: selectedProduct })}>Sell product</Button>
            {canManage ? <Button appearance="secondary" icon={<Cart24Regular />} onClick={() => onReceiveStock(selectedProduct)}>Restock</Button> : null}
            {canManage ? <Button appearance="secondary" onClick={() => setAction({ type: "refund", product: selectedProduct })}>Refund to stock</Button> : null}
            {canManage ? <Button appearance="secondary" icon={<Warning24Regular />} onClick={() => setAction({ type: "damage_return", product: selectedProduct })}>Damage return</Button> : null}
          </div> : null}
        </section>

        <section className={page === "inventory" ? "inventory-tree-panel" : "inventory-tree-panel analytics-tree-panel"}>
          <div className="inventory-tree-head"><div><span>{page === "inventory" ? "Supplier tree" : "Analytics tree"}</span><strong>{visibleGroups.length ? `${visibleGroups.length} supplier${visibleGroups.length === 1 ? "" : "s"}` : "No suppliers"}</strong></div><div className="inventory-tree-tools"><div className="inventory-tree-search"><Search20Regular /><Input aria-label="Search suppliers or products" value={treeQuery} onChange={(_, data) => setTreeQuery(data.value)} placeholder="Search supplier or product" /></div>{treeQuery ? <Button appearance="subtle" size="small" onClick={() => setTreeQuery("")}>Clear</Button> : null}</div></div>
          {visibleGroups.length ? <div className="supplier-tree">
            {visibleGroups.map((group) => <SupplierNode key={group.supplier} supplier={group.supplier} products={group.products} activity={activity} expanded={expanded.has(group.supplier)} selectedSupplier={scope.supplier === group.supplier} selectedProductId={scope.productId} onToggle={toggleSupplier} onSelectSupplier={selectSupplier} onSelectProduct={selectProduct} onSell={(product) => setAction({ type: "sale", product })} onRestock={onReceiveStock} canManage={canManage} />)}
          </div> : <div className="inventory-empty"><Search20Regular /><strong>{groups.length ? "No matching supplier or product" : "No products yet"}</strong><span>{groups.length ? "Try another search, or clear this search to see every supplier." : "Add a product, assign a supplier, and this tree will be ready to use."}</span>{groups.length ? <Button appearance="secondary" onClick={() => setTreeQuery("")}>Clear search</Button> : canManage ? <Button appearance="primary" onClick={onAddProduct}>Add product</Button> : null}</div>}
        </section>

        {!selectedProduct ? <section className="supplier-activity-panel">
          <div className="supplier-activity-heading"><div><span>{page === "inventory" ? "Supplier activity" : "Supplier comparison"}</span><h2>Every supplier at a glance</h2></div><ChartMultiple24Regular /></div>
          {groups.length ? <SupplierActivityList groups={groups} activity={activity} onSelectSupplier={selectSupplier} /> : null}
        </section> : null}
      </div>
    </section>

    <nav className="inventory-mobile-nav" aria-label="Mobile workspace navigation">
      <button type="button" className={page === "inventory" ? "active" : ""} onClick={() => setPage("inventory")}><Home24Regular /><span>Inventory</span></button>
      <button type="button" className={page === "analytics" ? "active" : ""} onClick={() => setPage("analytics")}><ChartMultiple24Regular /><span>Analytics</span></button>
      <button type="button" className="inventory-mobile-sell" onClick={() => setAction({ type: "sale", product: selectedProduct || null })}><Receipt24Regular /><span>Sell</span></button>
    </nav>

    <ActionDialog state={action} products={products} sales={sales} events={inventoryEvents} onClose={() => setAction(null)} onCommit={onRecordTransaction} />
  </main>;
}
