"use client";

import { useEffect, useMemo, useRef, useState } from "react";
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
  Text,
} from "@fluentui/react-components";
import { Add24Regular, ArrowLeft24Regular, Box24Regular, Building24Regular, Dismiss24Regular, Search20Regular } from "@fluentui/react-icons";
import { StepFlow } from "@/app/components/mobile-app-shell";
import {
  calculateSaleLine,
  createSaleLine,
  halfRetailPiecePriceRange,
  itemQuantityForLine,
  itemsPerSaleUnit,
  lineQuantities,
  productPackFormula,
  validCustomHalfRetailPiecePrice,
} from "@/app/lib/sale-pricing";

const currency = new Intl.NumberFormat("en-PK", { style: "currency", currency: "PKR", maximumFractionDigits: 0 });
const paymentOptions = [["Cash", "Cash"], ["Card", "Card"], ["Bank", "Bank transfer"], ["Credit", "Pay later"]];
const quantityFields = {
  cartonQuantity: ["cartons", "carton"],
  pieceQuantity: ["pieces", "piece"],
  itemQuantity: ["items", "item"],
};

function money(value) {
  return currency.format(Number(value) || 0);
}

function paymentLabel(method) {
  return (paymentOptions.find(([value]) => value === method) || [method, method])[1];
}

function cleanSupplier(value) {
  return value && value !== "Not assigned" ? value : "Unassigned";
}

function productStockLabels(product) {
  const stock = Math.max(0, Math.floor(Number(product?.stock) || 0));
  const cartonSize = Math.max(1, itemsPerSaleUnit(product, "carton"));
  const pieceSize = Math.max(1, itemsPerSaleUnit(product, "piece"));
  const cartons = Math.floor(stock / cartonSize);
  const afterCartons = stock % cartonSize;
  const pieces = Math.floor(afterCartons / pieceSize);
  const looseItems = afterCartons % pieceSize;
  return {
    primary: `${cartons.toLocaleString("en-PK")} carton${cartons === 1 ? "" : "s"}`,
    secondary: `${pieces.toLocaleString("en-PK")} piece${pieces === 1 ? "" : "s"}${looseItems ? ` · ${looseItems.toLocaleString("en-PK")} item${looseItems === 1 ? "" : "s"}` : ""}`,
  };
}

function EntryDialogTitle({ page, title, onClose }) {
  return <DialogTitle action={page ? <Button appearance="subtle" icon={<ArrowLeft24Regular />} aria-label="Back to sales" onClick={onClose} /> : <Button appearance="subtle" icon={<Dismiss24Regular />} aria-label="Close sale" onClick={onClose} />}>{title}</DialogTitle>;
}

function StockEmptyState({ onAddProduct }) {
  return <div className="transaction-empty-state"><Box24Regular /><strong>No products available</strong><Text>Add a product before creating an invoice.</Text>{onAddProduct ? <Button appearance="primary" icon={<Add24Regular />} onClick={onAddProduct}>Add product</Button> : null}</div>;
}

function ProductSelectionPanel({ open, products, onAdd, onAddProduct, defaultProduct }) {
  const maxVisibleProducts = 12;
  const maxVisibleSuppliers = 12;
  const [query, setQuery] = useState("");
  const [selectedSupplier, setSelectedSupplier] = useState("");
  useEffect(() => {
    if (open) {
      setQuery("");
      setSelectedSupplier(defaultProduct ? cleanSupplier(defaultProduct.supplier) : "");
    }
  }, [defaultProduct, open]);
  const normalizedQuery = query.trim().toLowerCase();
  const suppliers = useMemo(() => Array.from(new Set(products.map((product) => cleanSupplier(product.supplier)))).sort((a, b) => a.localeCompare(b)), [products]);
  const supplierResults = useMemo(() => suppliers
    .filter((supplier) => !normalizedQuery || supplier.toLowerCase().includes(normalizedQuery))
    .slice(0, maxVisibleSuppliers), [normalizedQuery, suppliers]);
  const matchingProducts = useMemo(() => products.filter((product) => {
    const supplier = cleanSupplier(product.supplier).toLowerCase();
    const matchesSupplier = cleanSupplier(product.supplier) === selectedSupplier;
    const matchesSearch = !normalizedQuery || product.name.toLowerCase().includes(normalizedQuery) || supplier.includes(normalizedQuery);
    return matchesSupplier && matchesSearch;
  }), [normalizedQuery, products, selectedSupplier]);
  const productResults = matchingProducts.slice(0, maxVisibleProducts);

  if (!selectedSupplier) return <div className="pos-products sale-product-picker">
    <div className="dialog-intro dialog-intro-action"><div><Text>Build the invoice</Text><span>Start with a supplier. Your selected products stay in the invoice when you switch suppliers.</span></div>{onAddProduct ? <Button appearance="subtle" icon={<Add24Regular />} onClick={onAddProduct}>New product</Button> : null}</div>
    <div className="sale-search-field"><Search20Regular /><Input aria-label="Search suppliers" placeholder="Search suppliers" value={query} onChange={(_, data) => setQuery(data.value)} /></div>
    <div className="search-result-group" aria-label="Supplier results"><Text className="search-result-heading">1. Select a supplier</Text><div className="search-result-list">{supplierResults.length ? supplierResults.map((supplier) => <button type="button" className="supplier-search-result" key={supplier} onClick={() => { setSelectedSupplier(supplier); setQuery(""); }}><Building24Regular /><span><b>{supplier}</b>Choose this supplier's products</span></button>) : <div className="transaction-empty-state compact"><Search20Regular /><strong>No matching suppliers</strong><Text>Try another supplier name.</Text></div>}</div></div>
  </div>;

  return <div className="pos-products sale-product-picker">
    <div className="dialog-intro dialog-intro-action">
      <div><Text>2. Add products</Text><span>Add products from this supplier, then choose another supplier to keep building the invoice.</span></div>
      {onAddProduct ? <Button appearance="subtle" icon={<Add24Regular />} onClick={onAddProduct}>New product</Button> : null}
    </div>
    <div className="sale-search-field"><Search20Regular /><Input aria-label="Search products" placeholder="Search this supplier's products" value={query} onChange={(_, data) => setQuery(data.value)} /></div>
    <div className="selected-supplier"><Building24Regular /><span>Adding products from <strong>{selectedSupplier}</strong></span><button type="button" onClick={() => { setSelectedSupplier(""); setQuery(""); }} aria-label="Choose another supplier">Change supplier</button></div>
    {normalizedQuery && supplierResults.length ? <div className="search-result-group" aria-label="Supplier results"><Text className="search-result-heading">Suppliers matching “{query.trim()}”</Text><div className="search-result-list">{supplierResults.map((supplier) => <button type="button" className="supplier-search-result" key={supplier} onClick={() => setSelectedSupplier(supplier)}><Building24Regular /><span><b>Select supplier</b>{supplier}</span></button>)}</div></div> : null}
    <div className="search-result-group"><div className="picker-heading-row"><Text className="search-result-heading">{normalizedQuery ? "Matching products" : selectedSupplier ? `${selectedSupplier} products` : "Products"}</Text>{matchingProducts.length > productResults.length ? <Text className="picker-result-count">Showing {productResults.length} of {matchingProducts.length}. Keep typing to narrow it down.</Text> : !normalizedQuery && matchingProducts.length > 0 ? <Text className="picker-result-count">Showing the first {productResults.length}. Search to find a specific product.</Text> : null}</div><div className="pos-product-list sale-product-list">{productResults.length ? productResults.map((product) => { const stock = productStockLabels(product); return <button type="button" className="pos-product" onClick={() => onAdd(product)} key={product.id} disabled={!product.stock}><span>{product.name.slice(0, 1)}</span><div><strong>{product.name}</strong><small><b>Product</b> / {cleanSupplier(product.supplier)}</small><small>{product.stock ? "Stock available" : "Out of stock"}</small></div><b>{stock.primary}<small>{stock.secondary} left</small></b></button>; }) : products.length ? <div className="transaction-empty-state compact"><Search20Regular /><strong>No matching products</strong><Text>Try another product or supplier name.</Text></div> : <StockEmptyState onAddProduct={onAddProduct} />}</div></div>
  </div>;
}

function CustomerPicker({ contacts, value, onChange, onCreate, disabled }) {
  const [creating, setCreating] = useState(false);
  const [newCustomer, setNewCustomer] = useState("");
  const create = () => {
    const name = newCustomer.trim();
    if (!name || typeof onCreate !== "function") return;
    onCreate({ id: `c-${Date.now()}`, name, phone: "No phone added", type: "Customer", balance: 0 });
    onChange(name);
    setNewCustomer("");
    setCreating(false);
  };
  if (disabled) return <Field label="Customer"><Input value={value} onChange={(_, data) => onChange(data.value)} placeholder="Walk-in customer" /></Field>;
  return <div className="party-picker">
    <div className="field-with-action"><Field label="Customer"><Dropdown placeholder="Select customer" value={value} selectedOptions={value ? [value] : []} onOptionSelect={(_, data) => onChange(data.optionValue)}><Option value="Walk-in customer">Walk-in customer</Option>{contacts.map((contact) => <Option key={contact.id || contact.name} value={contact.name}>{contact.name}</Option>)}</Dropdown></Field>{typeof onCreate === "function" ? <Button appearance="secondary" icon={<Add24Regular />} onClick={() => setCreating((current) => !current)}>{creating ? "Close" : "New customer"}</Button> : null}</div>
    {creating ? <div className="quick-add-row"><Input autoFocus value={newCustomer} onChange={(_, data) => setNewCustomer(data.value)} placeholder="Customer name" onKeyDown={(event) => { if (event.key === "Enter") create(); }} /><Button appearance="primary" disabled={!newCustomer.trim()} onClick={create}>Add and select</Button></div> : null}
  </div>;
}

function QuantityInput({ label, value, onChange, productName, max }) {
  return <Field className="sale-quantity-field" label={label} hint={`Up to ${max}`}><Input aria-label={`${label} for ${productName}`} type="number" inputMode="numeric" min="0" max={max} step="1" value={String(value)} onChange={(_, data) => onChange(data.value)} /></Field>;
}

function SaleLine({ line, product, stockLimit, onQuantityChange, onHalfRetailChange, onHalfRetailPriceChange, onWholesaleChange, onRemove }) {
  const pricing = calculateSaleLine(product, line);
  const quantities = lineQuantities(line);
  const cartonMax = maxQuantityForField(product, quantities, "cartonQuantity", stockLimit);
  const pieceMax = maxQuantityForField(product, quantities, "pieceQuantity", stockLimit);
  const itemMax = maxQuantityForField(product, quantities, "itemQuantity", stockLimit);
  const hasLooseQuantity = quantities.pieces > 0 || quantities.items > 0;
  const halfRetailSelected = Boolean(line.applyHalfRetailRate) && hasLooseQuantity;
  const halfRetailRange = halfRetailPiecePriceRange(product);
  const customHalfRetailValue = line.customHalfRetailPiecePrice;
  const customHalfRetailIsValid = validCustomHalfRetailPiecePrice(product, customHalfRetailValue);
  const halfRetailInputValue = customHalfRetailValue === undefined || customHalfRetailValue === null
    ? String(halfRetailRange.suggested)
    : String(customHalfRetailValue);
  return <div className="sale-line">
    <div className="sale-line-head">
      <div className="sale-line-info">
        <strong>{product.name}</strong>
        <Text>{productPackFormula(product)}</Text>
      </div>
      <div className="sale-line-actions">
        <strong className="sale-line-price">{money(pricing.lineTotal)}</strong>
        <Button className="sale-line-remove" appearance="subtle" icon={<Dismiss24Regular />} aria-label={`Remove ${product.name}`} onClick={onRemove} />
      </div>
    </div>
    <Text className="sale-line-pack">{pricing.unit}</Text>
    <div className="sale-qty-row">
      <QuantityInput label="Cartons" value={pricing.cartons} max={cartonMax} productName={product.name} onChange={(value) => onQuantityChange("cartonQuantity", value)} />
      <QuantityInput label="Pieces" value={pricing.pieces} max={pieceMax} productName={product.name} onChange={(value) => onQuantityChange("pieceQuantity", value)} />
      <QuantityInput label="Items" value={pricing.items} max={itemMax} productName={product.name} onChange={(value) => onQuantityChange("itemQuantity", value)} />
    </div>
    <div className="sale-price-choice" role="group" aria-label={`Piece and item price for ${product.name}`}>
      <div className="sale-price-choice-head">
        <span>Piece and item price</span>
        <Text>Retail: {money(pricing.retailPiecePrice)}/piece · {money(pricing.retailItemPrice)}/item</Text>
      </div>
      <div className={halfRetailSelected ? "sale-rate-option active editable" : "sale-rate-option editable"}>
        <label className="sale-rate-option-control">
          <input type="checkbox" checked={halfRetailSelected} disabled={!hasLooseQuantity} onChange={(event) => onHalfRetailChange(event.target.checked)} />
          <span><strong>Half-retail</strong><small>Suggested midpoint, or set your own rate</small></span>
          <Text>{money(pricing.halfRetailPiecePrice)}/piece · {money(pricing.halfRetailItemPrice)}/item</Text>
        </label>
        {halfRetailSelected ? <div className="half-retail-editor">
          <Field
            label="Half-retail price per piece"
            validationState={customHalfRetailIsValid ? "none" : "error"}
            validationMessage={customHalfRetailIsValid ? undefined : `Enter a whole-rupee price from ${money(halfRetailRange.min)} to ${money(halfRetailRange.max)}.`}
          >
            <Input
              aria-label={`Custom half-retail piece price for ${product.name}`}
              type="number"
              inputMode="numeric"
              min={halfRetailRange.min}
              max={halfRetailRange.max}
              step="1"
              value={halfRetailInputValue}
              onChange={(_, data) => onHalfRetailPriceChange(data.value)}
            />
          </Field>
          <div className="half-retail-editor-summary">
            <Text>Midpoint: {money(halfRetailRange.suggested)}</Text>
            <Button appearance="subtle" size="small" disabled={customHalfRetailValue === undefined || customHalfRetailValue === null} onClick={() => onHalfRetailPriceChange(null)}>Use midpoint</Button>
          </div>
        </div> : null}
      </div>
      <div className={line.applyWholesaleRate && hasLooseQuantity ? "sale-rate-option active" : "sale-rate-option"}>
        <label className="sale-rate-option-control">
          <input type="checkbox" checked={Boolean(line.applyWholesaleRate) && hasLooseQuantity} disabled={!hasLooseQuantity} onChange={(event) => onWholesaleChange(event.target.checked)} />
          <span><strong>Wholesale</strong><small>Same rate as a full carton</small></span>
          <Text>{money(pricing.wholesalePiecePrice)}/piece · {money(pricing.wholesaleItemPrice)}/item</Text>
        </label>
      </div>
      <Text className="sale-price-help">These choices apply to pieces and items. Cartons always use the wholesale carton price.</Text>
    </div>
  </div>;
}

function numberValue(value) {
  const number = Number(value);
  return Number.isFinite(number) && number > 0 ? Math.floor(number) : 0;
}

function maxQuantityForField(product, quantities, field, stockLimit) {
  const [, unit] = quantityFields[field];
  const sizes = {
    cartonQuantity: itemsPerSaleUnit(product, "carton"),
    pieceQuantity: itemsPerSaleUnit(product, "piece"),
    itemQuantity: 1,
  };
  const otherItems = (quantities.cartons * sizes.cartonQuantity)
    + (quantities.pieces * sizes.pieceQuantity)
    + quantities.items
    - ((field === "cartonQuantity" ? quantities.cartons : field === "pieceQuantity" ? quantities.pieces : quantities.items) * sizes[field]);
  return Math.max(0, Math.floor((stockLimit - otherItems) / sizes[field]));
}

function makeQuantityChange(product, line, field, rawValue, stockLimit) {
  const quantities = lineQuantities(line);
  const next = {
    ...line,
    cartonQuantity: quantities.cartons,
    pieceQuantity: quantities.pieces,
    itemQuantity: quantities.items,
    [field]: numberValue(rawValue),
  };
  const nextQuantities = lineQuantities(next);
  const max = maxQuantityForField(product, nextQuantities, field, stockLimit);
  next[field] = Math.min(numberValue(rawValue), max);
  return createSaleLine(product, next);
}

function SaleReview({ cart, products, customer, seller, method, total }) {
  return <div className="transaction-review">
    <div className="transaction-review-heading"><div><span>Final check</span><strong>Ready to post</strong></div><strong>{money(total)}</strong></div>
    <div className="transaction-review-list">{cart.map((line) => {
      const product = products.find((item) => item.id === line.id) || line;
      const pricing = calculateSaleLine(product, line);
      const quantities = lineQuantities(line);
      return <div className="transaction-review-row" key={line.id}><div><strong>{product.name}</strong><span>{quantities.cartons} carton · {quantities.pieces} piece · {quantities.items} item · {pricing.pricingMode}</span></div><strong>{money(pricing.lineTotal)}</strong></div>;
    })}</div>
    <dl className="transaction-review-details"><div><dt>Customer</dt><dd>{customer || "Walk-in customer"}</dd></div><div><dt>Sold by</dt><dd>{seller}</dd></div><div><dt>Payment</dt><dd>{paymentLabel(method)}</dd></div><div><dt>Total</dt><dd>{money(total)}</dd></div></dl>
  </div>;
}

function SalesInvoiceDialog({ open, onOpenChange, products, customers, defaultSeller, defaultProduct = null, onCreateCustomer, onAddProduct, onComplete, lockSeller = false, sale = null, title, submitLabel, page = false, preserveDraft = false }) {
  const [cart, setCart] = useState([]);
  const [customer, setCustomer] = useState("Walk-in customer");
  const [seller, setSeller] = useState(defaultSeller || "Store staff");
  const [method, setMethod] = useState("Cash");
  const [submitting, setSubmitting] = useState(false);
  const [step, setStep] = useState(0);
  const wasOpen = useRef(false);

  useEffect(() => {
    if (open && !wasOpen.current) {
      setStep(0);
      if (sale) {
        setCart((sale.items || []).map((line) => {
          const product = products.find((item) => item.id === (line.productId || line.id)) || line;
          return createSaleLine(product, { ...line, id: line.productId || line.id });
        }));
        setCustomer(sale.customer || "Walk-in customer");
        setSeller(sale.seller || defaultSeller || "Store staff");
        setMethod((paymentOptions.find(([value]) => value === sale.method) || ["Cash"])[0]);
      } else {
        setCart(defaultProduct ? [makeQuantityChange(defaultProduct, { ...defaultProduct, cartonQuantity: 0, pieceQuantity: 0, itemQuantity: 0 }, "pieceQuantity", 1, Math.floor(Math.max(0, Number(defaultProduct.stock) || 0)))] : []);
        setCustomer("Walk-in customer");
        setSeller(defaultSeller || "Store staff");
        setMethod("Cash");
      }
    }
    if (open) wasOpen.current = true;
    else if (!preserveDraft) wasOpen.current = false;
  }, [defaultProduct, defaultSeller, open, preserveDraft, products, sale]);

  const originalQuantity = (product) => {
    if (!sale) return 0;
    const original = (sale.items || []).find((item) => (item.productId || item.id) === product.id);
    return original ? itemQuantityForLine(original, product) : 0;
  };
  const stockLimit = (product) => Math.floor(Math.max(0, Number(product.stock) || 0) + originalQuantity(product));
  const total = cart.reduce((sum, line) => sum + calculateSaleLine(line, line).lineTotal, 0);
  const normalizedMethod = paymentOptions.find(([value, label]) => value === method || label === method)?.[0] || method;
  const creditNeedsCustomer = normalizedMethod === "Credit" && (!customer.trim() || customer === "Walk-in customer");
  const cartIsValid = cart.length > 0 && cart.every((line) => {
    const product = products.find((item) => item.id === line.id) || line;
    const quantity = itemQuantityForLine(line, product);
    const customHalfRetailIsValid = !line.applyHalfRetailRate || validCustomHalfRetailPiecePrice(product, line.customHalfRetailPiecePrice);
    return quantity > 0 && quantity <= stockLimit(product) && customHalfRetailIsValid;
  });

  const updateLine = (id, update) => setCart((current) => current.map((line) => {
    if (line.id !== id) return line;
    const product = products.find((item) => item.id === id) || line;
    const next = Object.prototype.hasOwnProperty.call(update, "quantityField")
      ? makeQuantityChange(product, line, update.quantityField, update.value, stockLimit(product))
      : createSaleLine(product, { ...line, ...update });
    return next;
  }));

  const addProduct = (product) => setCart((current) => {
    const existing = current.find((line) => line.id === product.id);
    if (!existing) {
      return [...current, makeQuantityChange(product, { ...product, cartonQuantity: 0, pieceQuantity: 0, itemQuantity: 0 }, "pieceQuantity", 1, stockLimit(product))];
    }
    return current.map((line) => line.id !== product.id ? line : makeQuantityChange(product, line, "pieceQuantity", lineQuantities(line).pieces + 1, stockLimit(product)));
  });

  const complete = async () => {
    if (!cartIsValid || creditNeedsCustomer || !seller.trim() || submitting) return;
    setSubmitting(true);
    try {
      const result = await onComplete({ cart, customer, seller: seller.trim(), method: normalizedMethod, total: Math.round((total + Number.EPSILON) * 100) / 100 });
      if (result === false) return;
      onOpenChange(false);
    } finally {
      setSubmitting(false);
    }
  };

  const saleLines = cart.length ? cart.map((line) => {
    const product = products.find((item) => item.id === line.id) || line;
    return <SaleLine key={line.id} line={line} product={product} stockLimit={stockLimit(product)} onQuantityChange={(field, value) => updateLine(line.id, { quantityField: field, value })} onHalfRetailChange={(applyHalfRetailRate) => updateLine(line.id, { applyHalfRetailRate, ...(applyHalfRetailRate ? { applyWholesaleRate: false } : {}) })} onHalfRetailPriceChange={(customHalfRetailPiecePrice) => updateLine(line.id, { customHalfRetailPiecePrice })} onWholesaleChange={(applyWholesaleRate) => updateLine(line.id, { applyWholesaleRate, ...(applyWholesaleRate ? { applyHalfRetailRate: false } : {}) })} onRemove={() => setCart((current) => current.filter((item) => item.id !== line.id))} />;
  }) : <div className="transaction-empty-state compact"><Box24Regular /><strong>Invoice is empty</strong><Text>Select a supplier, then add products to begin.</Text></div>;
  const invoiceFields = <><CustomerPicker contacts={customers} value={customer} onChange={setCustomer} onCreate={onCreateCustomer} disabled={lockSeller} /><Field label="Sold by" required><Input value={seller} maxLength={100} disabled={lockSeller} onChange={(_, data) => setSeller(data.value)} /></Field><Field label="Payment"><Dropdown value={paymentLabel(method)} selectedOptions={[method]} onOptionSelect={(_, data) => setMethod(data.optionValue)}>{paymentOptions.map(([value, label]) => <Option key={value} value={value}>{label}</Option>)}</Dropdown></Field></>;
  const stepContent = step === 0
    ? <ProductSelectionPanel open={open} products={products} defaultProduct={defaultProduct} onAdd={addProduct} onAddProduct={onAddProduct} />
    : step === 1
    ? <div className="sale-flow-step"><div className="dialog-intro"><Text>Set quantities and price mode</Text><span>Use cartons, pieces, or items. Cartons always use the wholesale carton price.</span></div><div className="cart-lines">{saleLines}</div></div>
    : step === 2
    ? <div className="sale-flow-step"><div className="dialog-intro"><Text>Customer and payment</Text><span>Choose who is buying and how the invoice is paid.</span></div><div className="invoice-fields">{invoiceFields}</div>{creditNeedsCustomer ? <Text className="form-guidance-error" role="status">Choose or enter a named customer before using pay later.</Text> : null}<div className="cart-total"><span>Invoice total</span><strong>{money(total)}</strong></div></div>
    : <SaleReview cart={cart} products={products} customer={customer} seller={seller} method={method} total={total} />;
  const continueDisabled = step === 0 ? !cart.length : step === 1 ? !cartIsValid : !cartIsValid || creditNeedsCustomer || !seller.trim();
  const nextStep = () => { if (!continueDisabled) setStep((current) => Math.min(3, current + 1)); };

  return <Dialog open={open} onOpenChange={(_, data) => onOpenChange(data.open)}><DialogSurface className={page ? "transaction-dialog route-form-dialog" : "transaction-dialog"}><DialogBody><EntryDialogTitle page={page} title={title} onClose={() => onOpenChange(false)} /><DialogContent><StepFlow steps={["Products", "Quantities", "Customer", "Review"]} current={step} /><div className="pos-layout sale-pos-layout">{stepContent}</div></DialogContent><DialogActions><Button appearance="secondary" disabled={submitting} onClick={() => step ? setStep((current) => current - 1) : onOpenChange(false)}>{step ? "Back" : "Cancel"}</Button>{step < 3 ? <Button appearance="primary" disabled={continueDisabled || submitting} onClick={nextStep}>Continue</Button> : <Button appearance="primary" disabled={continueDisabled || submitting} onClick={complete}>{submitting ? "Saving invoice" : submitLabel}</Button>}</DialogActions></DialogBody></DialogSurface></Dialog>;
}

export function EnhancedSaleDialog(props) {
  return <SalesInvoiceDialog {...props} title="Create sales invoice" submitLabel="Post invoice" />;
}

export function EnhancedSaleEditDialog(props) {
  return <SalesInvoiceDialog {...props} title="Edit sales invoice" submitLabel="Save changes" />;
}
