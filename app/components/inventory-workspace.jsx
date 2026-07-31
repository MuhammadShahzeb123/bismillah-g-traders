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
  DocumentText24Regular,
  Edit20Regular,
  Home24Regular,
  PersonAdd24Regular,
  Receipt24Regular,
  Search20Regular,
  Settings24Regular,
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

const quantityUnitOptions = [
  ["carton", "Carton"],
  ["piece", "Piece"],
  ["item", "Item"],
];

function quantityUnitSize(product, unit) {
  const piecesPerCarton = Math.max(1, Math.floor(number(product?.piecesPerCarton)) || 1);
  const itemsPerPiece = Math.max(1, Math.floor(number(product?.itemsPerPiece)) || 1);
  if (unit === "carton") return piecesPerCarton * itemsPerPiece;
  if (unit === "piece") return itemsPerPiece;
  return 1;
}

function quantityUnitLabel(unit, count = 1) {
  const label = (quantityUnitOptions.find(([value]) => value === unit) || ["item", "Item"])[1];
  return Number(count) === 1 ? label : `${label}s`;
}

function preferredQuantityUnit(product, availableItems) {
  if (availableItems >= quantityUnitSize(product, "carton")) return "carton";
  if (availableItems >= quantityUnitSize(product, "piece")) return "piece";
  return "item";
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
    compact: `${quantity(cartons)} carton${cartons === 1 ? "" : "s"} · ${quantity(pieces)} piece${pieces === 1 ? "" : "s"}${looseItems ? ` · ${quantity(looseItems)} item${looseItems === 1 ? "" : "s"}` : ""}`,
  };
}

function packedBreakdown(products, valueForProduct) {
  return products.reduce((total, product) => {
    const breakdown = stockBreakdown({ ...product, stock: valueForProduct(product) });
    total.cartons += breakdown.cartons;
    total.pieces += breakdown.pieces;
    total.looseItems += breakdown.looseItems;
    return total;
  }, { cartons: 0, pieces: 0, looseItems: 0 });
}

function packedLabels(breakdown) {
  const cartons = Math.max(0, Math.floor(number(breakdown?.cartons)));
  const pieces = Math.max(0, Math.floor(number(breakdown?.pieces)));
  const looseItems = Math.max(0, Math.floor(number(breakdown?.looseItems)));
  const piecesLabel = `${quantity(pieces)} piece${pieces === 1 ? "" : "s"}`;
  return {
    primary: `${quantity(cartons)} carton${cartons === 1 ? "" : "s"}`,
    secondary: looseItems ? `${piecesLabel} · ${quantity(looseItems)} item${looseItems === 1 ? "" : "s"}` : piecesLabel,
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

function PackedMetric({ label, value }) {
  const display = packedLabels(value);
  return <div className="inventory-stock-breakdown"><span>{label}</span><strong>{display.primary}</strong><small>{display.secondary}</small></div>;
}

function ScopeStats({ products, activity, mode }) {
  const totals = products.reduce((result, product) => {
    const metrics = activity.get(product.id);
    result.netSales += (metrics?.grossSales || 0) - (metrics?.refundedAmount || 0) - (metrics?.damagedAmount || 0);
    result.unitsGiven += metrics?.unitsGiven || 0;
    result.stock += number(product.stock);
    result.damaged += number(product.damagedStock);
    return result;
  }, { netSales: 0, unitsGiven: 0, stock: 0, damaged: 0 });

  const stockPacked = packedBreakdown(products, (product) => product.stock);
  const givenPacked = packedBreakdown(products, (product) => activity.get(product.id)?.unitsGiven || 0);
  const damagedPacked = packedBreakdown(products, (product) => product.damagedStock || 0);
  const lowStock = products.filter((product) => number(product.stock) <= number(product.reorder)).length;

  if (mode === "inventory") return <div className="inventory-stat-grid">
    <PackedMetric label="Stock left" value={stockPacked} />
    <div><span>Products</span><strong>{quantity(products.length)}</strong><small>In this selection</small></div>
    <div><span>Low stock</span><strong>{quantity(lowStock)}</strong><small>{lowStock === 1 ? "Product needs" : "Products need"} attention</small></div>
    <PackedMetric label="Damaged stock" value={damagedPacked} />
  </div>;

  return <div className="inventory-stat-grid">
    <div><span>Sales made</span><strong>{money.format(totals.netSales)}</strong></div>
    <PackedMetric label="Products given" value={givenPacked} />
    <PackedMetric label="Stock left" value={stockPacked} />
    <PackedMetric label="Damaged returns" value={damagedPacked} />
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
  const supplierStock = packedLabels(packedBreakdown(products, (product) => product.stock));
  return <section className={`supplier-node ${selectedSupplier ? "selected" : ""}`}>
    <div className="supplier-node-head">
      <button className="supplier-node-toggle" type="button" onClick={() => onToggle(supplier)} aria-label={`${expanded ? "Collapse" : "Expand"} ${supplier}`} aria-expanded={expanded}><ChevronDown16Regular /></button>
      <button className="supplier-node-main" type="button" onClick={() => onSelectSupplier(supplier)}>
        <span className="supplier-node-icon"><Building24Regular /></span>
        <span><strong>{supplier}</strong><small>{products.length} product{products.length === 1 ? "" : "s"} in this supplier</small></span>
      </button>
      <span className="supplier-node-stock"><small>Stock left</small><strong>{supplierStock.primary}</strong><small>{supplierStock.secondary}</small></span>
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
      const given = packedLabels(packedBreakdown(products, (product) => activity.get(product.id)?.unitsGiven || 0));
      const stock = packedLabels(packedBreakdown(products, (product) => product.stock));
      return <button type="button" key={supplier} className="supplier-activity-row" onClick={() => onSelectSupplier(supplier)}>
        <span className="supplier-activity-name"><Building24Regular /><strong>{supplier}</strong></span>
        <span><small>Sales</small><strong>{money.format(netSales)}</strong></span>
        <span><small>Products given</small><strong>{given.primary}</strong><small>{given.secondary}</small></span>
        <span><small>Stock left</small><strong>{stock.primary}</strong><small>{stock.secondary}</small></span>
      </button>;
    })}
  </section>;
}

function ActionDialog({ state, products, sales, events, onClose, onCommit }) {
  const [productId, setProductId] = useState("");
  const [sourceSaleId, setSourceSaleId] = useState("");
  const [quantityUnit, setQuantityUnit] = useState("carton");
  const [amount, setAmount] = useState("1");
  const [customer, setCustomer] = useState("");
  const [productQuery, setProductQuery] = useState("");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const type = state?.type || "sale";
  const fixedProduct = state?.product || null;
  const selectedProduct = fixedProduct || products.find((product) => product.id === productId) || null;
  const isReturn = type !== "sale";
  const returnSales = selectedProduct ? sales.filter((sale) => sale.status !== "Void" && (sale.items || []).some((line) => lineProductId(line) === selectedProduct.id)) : [];
  const sourceSale = returnSales.find((sale) => sale.id === sourceSaleId) || returnSales[0] || null;
  const sourceLine = sourceSale?.items?.find((line) => lineProductId(line) === selectedProduct?.id) || null;
  const returnedAlready = events.filter((event) => eventProductId(event) === selectedProduct?.id && eventSourceSaleId(event) === sourceSale?.id && ["refund", "damage_return"].includes(eventType(event))).reduce((sum, event) => sum + eventQuantity(event), 0);
  const sourceAvailable = Math.max(0, lineQuantity(sourceLine) - returnedAlready);
  const maximumItems = isReturn ? sourceAvailable : Math.max(0, number(selectedProduct?.stock));
  const maximum = Math.floor(maximumItems / quantityUnitSize(selectedProduct, quantityUnit));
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
    setQuantityUnit("carton");
    setAmount("1");
    setCustomer("");
    setProductQuery("");
    setMessage("");
    setBusy(false);
  }, [state, products]);

  useEffect(() => {
    if (sourceSale?.id && sourceSale.id !== sourceSaleId) setSourceSaleId(sourceSale.id);
  }, [sourceSale, sourceSaleId]);

  useEffect(() => {
    if (!selectedProduct) return;
    setQuantityUnit(preferredQuantityUnit(selectedProduct, maximumItems));
    setAmount("1");
  }, [maximumItems, selectedProduct?.id, sourceSale?.id]);

  if (!state) return null;
  const submit = async () => {
    const requested = Math.floor(number(amount));
    if (!selectedProduct) return setMessage("Choose a product first.");
    if (requested < 1) return setMessage(`Enter at least one ${quantityUnitLabel(quantityUnit).toLowerCase()}.`);
    if (requested > maximum) return setMessage(isReturn ? "This quantity is more than the remaining quantity on that sale." : "This quantity is more than the available stock.");
    if (isReturn && !sourceSale) return setMessage("Choose the original sale for this return.");
    setBusy(true);
    const result = await onCommit({ type, product: selectedProduct, quantity: requested, quantityUnit, customer: customer.trim(), sourceSale });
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
          {selectedProduct && !returnSales.length && isReturn ? <p className="inventory-dialog-error">No completed sale for this product is available to return.</p> : selectedProduct ? <>
            <Field label="Quantity type" hint="Carton is selected first when a full carton is available.">
              <Dropdown value={quantityUnitLabel(quantityUnit)} selectedOptions={[quantityUnit]} onOptionSelect={(_, data) => { setQuantityUnit(data.optionValue); setAmount("1"); setMessage(""); }}>
                {quantityUnitOptions.map(([value, label]) => {
                  const available = Math.floor(maximumItems / quantityUnitSize(selectedProduct, value));
                  return <Option key={value} value={value} disabled={available < 1}>{label} ({quantity(available)} available)</Option>;
                })}
              </Dropdown>
            </Field>
            <Field label={`${quantityUnitLabel(quantityUnit, 2)} ${isReturn ? "returned" : "sold"}`} hint={`Maximum available: ${quantity(maximum)} ${quantityUnitLabel(quantityUnit, maximum).toLowerCase()} (${quantity(maximumItems)} items total)`} required>
              <Input type="number" inputMode="numeric" min="1" max={Math.max(1, maximum)} step="1" value={amount} onChange={(_, data) => { setAmount(data.value.replace(/[^0-9]/g, "")); setMessage(""); }} />
            </Field>
          </> : null}
          {message ? <p className="inventory-dialog-error" role="alert">{message}</p> : null}
        </DialogContent>
        <DialogActions>
          <Button appearance="secondary" onClick={onClose}>Cancel</Button>
          <Button appearance="primary" disabled={busy || !selectedProduct || maximum < 1 || (isReturn && !returnSales.length)} onClick={submit}>{busy ? "Saving" : type === "sale" ? "Record sale" : type === "refund" ? "Refund to stock" : "Refund as damaged"}</Button>
        </DialogActions>
      </DialogBody>
    </DialogSurface>
  </Dialog>;
}

function EntryActionDialog({ open, canManage, onClose, onSale, onRestock, onRefund, onDamageReturn }) {
  const choose = (action) => {
    onClose();
    action();
  };
  return <Dialog open={open} onOpenChange={(_, data) => { if (!data.open) onClose(); }}>
    <DialogSurface className="inventory-action-dialog">
      <DialogBody>
        <DialogTitle action={<Button appearance="subtle" icon={<Dismiss24Regular />} aria-label="Close" onClick={onClose} />}>What would you like to record?</DialogTitle>
        <DialogContent>
          <p className="inventory-dialog-copy">Start with the action. The next screen will guide you through suppliers, products, quantities, and posting.</p>
          <div className="inventory-entry-choices">
            <button type="button" onClick={() => choose(onSale)}><Receipt24Regular /><span><strong>Sell products</strong><small>Choose suppliers, build an invoice, and post the sale.</small></span></button>
            {canManage ? <button type="button" onClick={() => choose(onRestock)}><Cart24Regular /><span><strong>Restock products</strong><small>Add stock from one or more suppliers.</small></span></button> : null}
            {canManage ? <button type="button" onClick={() => choose(onRefund)}><Box24Regular /><span><strong>Refund to stock</strong><small>Return a sold product to sellable stock.</small></span></button> : null}
            {canManage ? <button type="button" onClick={() => choose(onDamageReturn)}><Warning24Regular /><span><strong>Damaged return</strong><small>Refund it and record it as damaged stock.</small></span></button> : null}
          </div>
        </DialogContent>
      </DialogBody>
    </DialogSurface>
  </Dialog>;
}

function SalespeopleDialog({ open, members, cloudReady, loading, onClose, onInvite, onRefresh }) {
  const [email, setEmail] = useState("");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  useEffect(() => { if (!open) { setEmail(""); setMessage(""); setBusy(false); } }, [open]);
  const invite = async () => {
    if (!email.trim() || !onInvite) return;
    setBusy(true);
    setMessage("");
    const result = await onInvite(email.trim());
    setBusy(false);
    if (result?.ok) setEmail("");
    else setMessage(result?.message || "The invitation could not be sent.");
  };
  return <Dialog open={open} onOpenChange={(_, data) => { if (!data.open) onClose(); }}>
    <DialogSurface className="inventory-action-dialog inventory-salespeople-dialog">
      <DialogBody>
        <DialogTitle action={<Button appearance="subtle" icon={<Dismiss24Regular />} aria-label="Close" onClick={onClose} />}>Salespeople</DialogTitle>
        <DialogContent>
          <p className="inventory-dialog-copy">Add a salesperson by email. Their restricted sales role activates automatically when that email signs in, even if they do not use the invitation link.</p>
          {!cloudReady ? <p className="inventory-dialog-error">Connect Supabase before inviting a salesperson.</p> : <><Field label="Salesperson email" validationMessage={message || undefined} validationState={message ? "error" : "none"}><Input type="email" value={email} onChange={(_, data) => setEmail(data.value)} placeholder="name@example.com" onKeyDown={(event) => { if (event.key === "Enter") invite(); }} /></Field><Button appearance="primary" icon={<PersonAdd24Regular />} disabled={!email.trim() || busy} onClick={invite}>{busy ? "Sending invitation" : "Invite salesperson"}</Button></>}
          <div className="inventory-salespeople-list"><div><strong>Current team</strong>{cloudReady ? <Button appearance="subtle" size="small" disabled={loading} onClick={onRefresh}>Refresh</Button> : null}</div>{members.length ? members.map((member) => <article key={member.invitation_id || member.user_id || member.email}><span>{(member.full_name || member.email || "S").slice(0, 1).toUpperCase()}</span><div><strong>{member.full_name || member.email}</strong><small>{member.email || "Email unavailable"}</small></div><small>{member.status === "invited" ? "Invited" : "Active"}</small></article>) : <p>{loading ? "Loading salespeople…" : "No salespeople have been added yet."}</p>}</div>
        </DialogContent>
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
  onOpenSale,
  onReceiveStock,
  onAddProduct,
  onEditProduct,
  teamMembers = [],
  cloudReady = false,
  teamLoading = false,
  onInviteSalesperson,
  onRefreshSalespeople,
  invoicePage,
  settingsPage,
  canManage = true,
}) {
  const [page, setPage] = useState(canManage ? "inventory" : "invoices");
  const [expanded, setExpanded] = useState(() => new Set());
  const [scope, setScope] = useState({ supplier: "", productId: "" });
  const [treeQuery, setTreeQuery] = useState("");
  const [action, setAction] = useState(null);
  const [entryOpen, setEntryOpen] = useState(false);
  const [salespeopleOpen, setSalespeopleOpen] = useState(false);
  useEffect(() => {
    if (canManage) return;
    setPage("invoices");
    setEntryOpen(false);
    setAction(null);
    setSalespeopleOpen(false);
  }, [canManage]);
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
  const treePage = page === "inventory" || page === "analytics";
  const pageTitle = page === "inventory" ? "Inventory workspace" : page === "analytics" ? "Analytics workspace" : page === "invoices" ? "Sales invoices" : "Store settings";

  return <main className="inventory-workspace">
    <aside className="inventory-rail">
      <div className="inventory-brand"><span><Building24Regular /></span><div><strong>Bismillah G.</strong><small>{canManage ? "Stock control" : "Sales workspace"}</small></div></div>
      <nav className="inventory-rail-nav" aria-label="Workspace navigation">
        {canManage ? <>
          <button type="button" className={page === "inventory" ? "active" : ""} onClick={() => setPage("inventory")}><Home24Regular /><span>Inventory</span></button>
          <button type="button" className={page === "analytics" ? "active" : ""} onClick={() => setPage("analytics")}><ChartMultiple24Regular /><span>Analytics</span></button>
          <button type="button" className={page === "invoices" ? "active" : ""} onClick={() => setPage("invoices")}><DocumentText24Regular /><span>Invoices</span></button>
          <button type="button" className={page === "settings" ? "active" : ""} onClick={() => setPage("settings")}><Settings24Regular /><span>Settings</span></button>
          <button type="button" onClick={() => setSalespeopleOpen(true)}><PersonAdd24Regular /><span>Salespeople</span></button>
        </> : <>
          <button type="button" className="active" onClick={() => setPage("invoices")}><DocumentText24Regular /><span>My invoices</span></button>
          <button type="button" onClick={() => onOpenSale()}><Add24Regular /><span>Create sale</span></button>
        </>}
      </nav>
      <div className="inventory-rail-help"><Warning24Regular /><span>{canManage ? "Tap a supplier, then a product, to drill into stock and activity." : "Your invoice list contains only sales created with your account."}</span></div>
    </aside>

    <section className="inventory-main">
      <header className="inventory-topbar"><div><small>{business}</small><strong>{canManage ? pageTitle : "My sales workspace"}</strong></div>{canManage && treePage ? <div className="inventory-top-actions"><Button appearance="primary" icon={<Add24Regular />} onClick={() => setEntryOpen(true)}>New entry</Button></div> : !canManage ? <div className="inventory-top-actions"><Button appearance="primary" icon={<Add24Regular />} onClick={() => onOpenSale()}>Create sale</Button></div> : null}</header>
      {canManage && treePage ? <div className="inventory-page">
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
          <ScopeStats products={scopedProducts} activity={activity} mode={page} />
          {selectedProduct ? <div className="inventory-product-actions">
            <Button appearance="primary" icon={<Receipt24Regular />} onClick={() => onOpenSale(selectedProduct)}>Sell product</Button>
            {canManage ? <Button appearance="secondary" icon={<Cart24Regular />} onClick={() => onReceiveStock(selectedProduct)}>Restock</Button> : null}
            {canManage ? <Button appearance="secondary" onClick={() => setAction({ type: "refund", product: selectedProduct })}>Refund to stock</Button> : null}
            {canManage ? <Button appearance="secondary" icon={<Warning24Regular />} onClick={() => setAction({ type: "damage_return", product: selectedProduct })}>Damage return</Button> : null}
          </div> : null}
        </section>

        {page === "analytics" && !selectedProduct ? <section className="supplier-activity-panel analytics-supplier-panel">
          <div className="supplier-activity-heading"><div><span>Supplier comparison</span><h2>Sales, products given, and stock left</h2></div><ChartMultiple24Regular /></div>
          {groups.length ? <SupplierActivityList groups={groups} activity={activity} onSelectSupplier={selectSupplier} /> : null}
        </section> : null}

        <section className={page === "inventory" ? "inventory-tree-panel" : "inventory-tree-panel analytics-tree-panel"}>
          <div className="inventory-tree-head"><div><span>{page === "inventory" ? "Supplier tree" : "Analytics tree"}</span><strong>{visibleGroups.length ? `${visibleGroups.length} supplier${visibleGroups.length === 1 ? "" : "s"}` : "No suppliers"}</strong></div><div className="inventory-tree-tools"><div className="inventory-tree-search"><Search20Regular /><Input aria-label="Search suppliers or products" value={treeQuery} onChange={(_, data) => setTreeQuery(data.value)} placeholder="Search supplier or product" /></div>{treeQuery ? <Button appearance="subtle" size="small" onClick={() => setTreeQuery("")}>Clear</Button> : null}</div></div>
          {visibleGroups.length ? <div className="supplier-tree">
            {visibleGroups.map((group) => <SupplierNode key={group.supplier} supplier={group.supplier} products={group.products} activity={activity} expanded={expanded.has(group.supplier)} selectedSupplier={scope.supplier === group.supplier} selectedProductId={scope.productId} onToggle={toggleSupplier} onSelectSupplier={selectSupplier} onSelectProduct={selectProduct} onSell={onOpenSale} onRestock={onReceiveStock} canManage={canManage} />)}
          </div> : <div className="inventory-empty"><Search20Regular /><strong>{groups.length ? "No matching supplier or product" : "No products yet"}</strong><span>{groups.length ? "Try another search, or clear this search to see every supplier." : "Add a product, assign a supplier, and this tree will be ready to use."}</span>{groups.length ? <Button appearance="secondary" onClick={() => setTreeQuery("")}>Clear search</Button> : canManage ? <Button appearance="primary" onClick={onAddProduct}>Add product</Button> : null}</div>}
        </section>

        {page === "inventory" && !selectedProduct ? <section className="supplier-activity-panel">
          <div className="supplier-activity-heading"><div><span>Supplier activity</span><h2>Every supplier at a glance</h2></div><ChartMultiple24Regular /></div>
          {groups.length ? <SupplierActivityList groups={groups} activity={activity} onSelectSupplier={selectSupplier} /> : null}
        </section> : null}
      </div> : <div className="inventory-page inventory-secondary-page">{!canManage || page === "invoices" ? invoicePage : settingsPage}</div>}
    </section>

    <nav className={canManage ? "inventory-mobile-nav" : "inventory-mobile-nav salesperson-inventory-mobile-nav"} aria-label="Mobile workspace navigation">
      {canManage ? <>
        <button type="button" className={page === "inventory" ? "active" : ""} onClick={() => setPage("inventory")}><Home24Regular /><span>Inventory</span></button>
        <button type="button" className={page === "analytics" ? "active" : ""} onClick={() => setPage("analytics")}><ChartMultiple24Regular /><span>Analytics</span></button>
        <button type="button" className={page === "invoices" ? "active" : ""} onClick={() => setPage("invoices")}><DocumentText24Regular /><span>Invoices</span></button>
        <button type="button" className={page === "settings" ? "active" : ""} onClick={() => setPage("settings")}><Settings24Regular /><span>Settings</span></button>
        <button type="button" className="inventory-mobile-sell" onClick={() => setEntryOpen(true)}><Add24Regular /><span>New entry</span></button>
      </> : <>
        <button type="button" className="active" onClick={() => setPage("invoices")}><DocumentText24Regular /><span>My invoices</span></button>
        <button type="button" className="inventory-mobile-sell" onClick={() => onOpenSale()}><Add24Regular /><span>Create sale</span></button>
      </>}
    </nav>

    {canManage ? <>
      <EntryActionDialog open={entryOpen} canManage={canManage} onClose={() => setEntryOpen(false)} onSale={onOpenSale} onRestock={() => onReceiveStock()} onRefund={() => setAction({ type: "refund", product: selectedProduct || null })} onDamageReturn={() => setAction({ type: "damage_return", product: selectedProduct || null })} />
      <ActionDialog state={action} products={products} sales={sales} events={inventoryEvents} onClose={() => setAction(null)} onCommit={onRecordTransaction} />
      <SalespeopleDialog open={salespeopleOpen} members={teamMembers} cloudReady={cloudReady} loading={teamLoading} onClose={() => setSalespeopleOpen(false)} onInvite={onInviteSalesperson} onRefresh={onRefreshSalespeople} />
    </> : null}
  </main>;
}
