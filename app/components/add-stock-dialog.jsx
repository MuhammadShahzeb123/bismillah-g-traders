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
import { calculateStockReceiptLine, createStockReceiptLine, lineQuantities } from "@/app/lib/sale-pricing";

const currency = new Intl.NumberFormat("en-PK", { style: "currency", currency: "PKR", maximumFractionDigits: 0 });

function money(value) {
  return currency.format(Number(value) || 0);
}

function cleanSupplier(value) {
  return value && value !== "Not assigned" ? value : "Unassigned";
}

function usableSupplier(value) {
  const normalized = String(value || "").trim();
  return normalized && normalized !== "Not assigned" && normalized !== "Unassigned" ? normalized : "";
}

function EntryDialogTitle({ page, onClose }) {
  return <DialogTitle action={page ? <Button appearance="subtle" icon={<ArrowLeft24Regular />} aria-label="Back to purchases" onClick={onClose} /> : <Button appearance="subtle" icon={<Dismiss24Regular />} aria-label="Close add stock" onClick={onClose} />}>Add stock</DialogTitle>;
}

function whole(value) {
  const number = Number(value);
  return Number.isFinite(number) && number > 0 ? Math.floor(number) : 0;
}

function SupplierChooser({ contacts, products, value, onChange, onCreate }) {
  const maxVisibleSuppliers = 8;
  const [search, setSearch] = useState("");
  const [adding, setAdding] = useState(false);
  const [name, setName] = useState("");
  const suppliers = useMemo(() => Array.from(new Set([
    ...contacts.map((contact) => contact.name),
    ...products.map((product) => cleanSupplier(product.supplier)).filter((supplier) => supplier !== "Unassigned"),
  ])).sort((a, b) => a.localeCompare(b)), [contacts, products]);
  const query = search.trim().toLowerCase();
  const shown = suppliers.filter((supplier) => !query || supplier.toLowerCase().includes(query)).slice(0, maxVisibleSuppliers);
  const addSupplier = () => {
    const next = name.trim();
    if (!next || typeof onCreate !== "function") return;
    onCreate({ id: `c-${Date.now()}`, name: next, phone: "No phone added", type: "Supplier", balance: 0 });
    onChange(next);
    setName("");
    setAdding(false);
  };
  return <section className="stock-supplier-picker"><div className="dialog-intro"><Text>1. Choose a supplier</Text><span>Products already in this receipt stay put when you change supplier.</span></div><div className="sale-search-field"><Search20Regular /><Input aria-label="Search suppliers" placeholder="Search supplier" value={search} onChange={(_, data) => setSearch(data.value)} /></div>{value ? <div className="selected-supplier"><Building24Regular /><span>Adding products from <strong>{value}</strong></span><button type="button" onClick={() => onChange("")} aria-label="Choose another supplier">Change supplier</button></div> : null}<div className="supplier-filter stock-supplier-list" aria-label="Supplier choices">{shown.length ? shown.map((supplier) => <button type="button" className={value === supplier ? "supplier-filter-card active" : "supplier-filter-card"} key={supplier} aria-pressed={value === supplier} onClick={() => { onChange(supplier); setSearch(""); }}><Building24Regular /><span>{supplier}</span></button>) : <Text className="supplier-empty">No matching supplier yet.</Text>}</div>{typeof onCreate === "function" ? <div className="stock-new-supplier"><Button appearance="subtle" icon={<Add24Regular />} onClick={() => setAdding((current) => !current)}>{adding ? "Close new supplier" : "Add supplier"}</Button>{adding ? <div className="quick-add-row"><Input autoFocus placeholder="Supplier name" value={name} onChange={(_, data) => setName(data.value)} onKeyDown={(event) => { if (event.key === "Enter") addSupplier(); }} /><Button appearance="primary" disabled={!name.trim()} onClick={addSupplier}>Add and choose</Button></div> : null}</div> : null}</section>;
}

function ReceiptProductPicker({ products, supplier, onAdd, onAddProduct }) {
  const maxVisibleProducts = 12;
  const [search, setSearch] = useState("");
  const query = search.trim().toLowerCase();
  const available = products.filter((product) => {
    const belongsToSupplier = Boolean(supplier) && (cleanSupplier(product.supplier) === supplier || cleanSupplier(product.supplier) === "Unassigned");
    return belongsToSupplier && (!query || product.name.toLowerCase().includes(query) || cleanSupplier(product.supplier).toLowerCase().includes(query));
  });
  const visibleProducts = available.slice(0, maxVisibleProducts);
  return <section className="stock-product-picker"><div className="dialog-intro dialog-intro-action"><div><Text>2. Add products</Text><span>{supplier ? `Showing products for ${supplier}.` : "Choose a supplier first, then search for products."}</span></div>{onAddProduct ? <Button appearance="subtle" icon={<Add24Regular />} onClick={onAddProduct}>New product</Button> : null}</div><div className="sale-search-field"><Search20Regular /><Input aria-label="Search stock products" placeholder="Search product" value={search} onChange={(_, data) => setSearch(data.value)} /></div><div className="picker-heading-row">{available.length > visibleProducts.length ? <Text className="picker-result-count">Showing {visibleProducts.length} of {available.length}. Search to narrow it down.</Text> : null}</div><div className="pos-product-list stock-product-list">{visibleProducts.length ? visibleProducts.map((product) => <button type="button" className="pos-product" key={product.id} onClick={() => onAdd(product)}><span>{product.name.slice(0, 1)}</span><div><strong>{product.name}</strong><small>{cleanSupplier(product.supplier)}</small></div><b><small>Add product</small></b></button>) : <div className="transaction-empty-state compact"><Box24Regular /><strong>{supplier ? "No products for this supplier" : "Choose a supplier"}</strong><Text>{supplier ? "Add a new product or select another supplier." : "Supplier selection keeps stock entries organized."}</Text></div>}</div></section>;
}

function ReceiptQuantityField({ label, productName, value, onChange }) {
  return <Field className="sale-quantity-field" label={label}><Input aria-label={`${label} received for ${productName}`} type="number" inputMode="numeric" min="0" step="1" value={String(value)} onChange={(_, data) => onChange(data.value)} /></Field>;
}

function ReceiptRateField({ label, value, onChange, requiredForQuantity }) {
  const invalid = requiredForQuantity && !(Number(value) > 0);
  return <Field className="sale-quantity-field" label={label} validationState={invalid ? "error" : "none"} validationMessage={invalid ? "Enter a price above zero." : undefined}><Input type="number" inputMode="numeric" min="1" step="1" value={String(value)} onChange={(_, data) => onChange(data.value)} /></Field>;
}

function StockLine({ line, onChange, onRemove }) {
  const receipt = calculateStockReceiptLine(line, line);
  return <div className="stock-receipt-line"><div className="cart-line-identity"><strong>{line.name}</strong><Text>{cleanSupplier(line.supplier)} · {receipt.quantityInItems > 0 ? receipt.unit : "No cartons, pieces, or items entered"} received</Text></div><Button className="cart-line-remove" appearance="subtle" icon={<Dismiss24Regular />} aria-label={`Remove ${line.name} from stock receipt`} onClick={onRemove} /><div className="sale-qty-row"><ReceiptQuantityField label="Cartons received" productName={line.name} value={receipt.cartons} onChange={(value) => onChange("cartonQuantity", whole(value))} /><ReceiptQuantityField label="Pieces received" productName={line.name} value={receipt.pieces} onChange={(value) => onChange("pieceQuantity", whole(value))} /><ReceiptQuantityField label="Items received" productName={line.name} value={receipt.items} onChange={(value) => onChange("itemQuantity", whole(value))} /></div><div className="sale-qty-row"><ReceiptRateField label="Carton cost (PKR)" value={receipt.cartonRate} requiredForQuantity={receipt.cartons > 0} onChange={(value) => onChange("cartonRate", value)} /><ReceiptRateField label="Piece cost (PKR)" value={receipt.pieceRate} requiredForQuantity={receipt.pieces > 0} onChange={(value) => onChange("pieceRate", value)} /><ReceiptRateField label="Item cost (PKR)" value={receipt.itemRate} requiredForQuantity={receipt.items > 0} onChange={(value) => onChange("itemRate", value)} /></div><div className="sale-line-total"><Text>Received total</Text><strong>{money(receipt.total)}</strong></div></div>;
}

function StockReview({ supplier, lines, status, total }) {
  return <div className="transaction-review">
    <div className="transaction-review-heading"><div><span>Final check</span><strong>Ready to post</strong></div><strong>{money(total)}</strong></div>
    <div className="transaction-review-list">{lines.map((line) => {
      const receipt = calculateStockReceiptLine(line, line);
      return <div className="transaction-review-row" key={line.id}><div><strong>{line.name}</strong><span>{receipt.quantityInItems} items · {receipt.unit}</span></div><strong>{money(receipt.total)}</strong></div>;
    })}</div>
    <dl className="transaction-review-details"><div><dt>Supplier</dt><dd>{supplier || "No supplier"}</dd></div><div><dt>Payment</dt><dd>{status === "Due" ? "Pay later" : "Paid now"}</dd></div><div><dt>Total</dt><dd>{money(total)}</dd></div></dl>
  </div>;
}

export default function AddStockDialog({ open, onOpenChange, products, suppliers, onCreateSupplier, onAddProduct, onComplete, defaultSupplier = "", defaultProduct = null, page = false, preserveDraft = false }) {
  const [supplier, setSupplier] = useState(defaultSupplier);
  const [lines, setLines] = useState([]);
  const [status, setStatus] = useState("Due");
  const [step, setStep] = useState(0);
  const wasOpen = useRef(false);
  useEffect(() => {
    if (open && !wasOpen.current && !preserveDraft) {
      const startingSupplier = usableSupplier(defaultSupplier) || usableSupplier(defaultProduct?.supplier);
      setStep(0);
      setSupplier(startingSupplier);
      setLines(defaultProduct ? [createStockReceiptLine(defaultProduct, { cartonQuantity: 0, pieceQuantity: 1, itemQuantity: 0 })] : []);
      setStatus("Due");
    }
    if (open) wasOpen.current = true;
    else if (!preserveDraft) wasOpen.current = false;
  }, [defaultProduct, defaultSupplier, open, preserveDraft]);
  const total = lines.reduce((sum, line) => sum + calculateStockReceiptLine(line, line).total, 0);
  const validLine = (line) => {
    const receipt = calculateStockReceiptLine(line, line);
    return receipt.quantityInItems > 0
      && (receipt.cartons === 0 || receipt.cartonRate > 0)
      && (receipt.pieces === 0 || receipt.pieceRate > 0)
      && (receipt.items === 0 || receipt.itemRate > 0);
  };
  const canSubmit = lines.length > 0 && lines.every(validLine) && total > 0;
  const changeSupplier = (nextSupplier) => {
    setSupplier(nextSupplier);
    if (!nextSupplier) return;
    setLines((current) => current.map((line) => cleanSupplier(line.supplier) === "Unassigned" ? { ...line, supplier: nextSupplier } : line));
  };
  const addProduct = (product) => setLines((current) => {
    const existing = current.find((line) => line.id === product.id);
    if (existing) return current.map((line) => line.id === product.id ? createStockReceiptLine(product, { ...line, cartonQuantity: lineQuantities(line).cartons + 1 }) : line);
    const selectedProduct = cleanSupplier(product.supplier) === "Unassigned" && supplier ? { ...product, supplier } : product;
    return [...current, createStockReceiptLine(selectedProduct, { cartonQuantity: 1, pieceQuantity: 0, itemQuantity: 0, itemRate: 0 })];
  });
  const updateLine = (id, key, value) => setLines((current) => current.map((line) => line.id === id ? createStockReceiptLine(line, { ...line, [key]: value }) : line));
  const submit = () => {
    if (!canSubmit) return;
    onComplete({ supplier, lines, status, total: Math.round((total + Number.EPSILON) * 100) / 100 });
    setSupplier("");
    setLines([]);
    setStatus("Due");
    onOpenChange(false);
  };

  const supplierStep = <SupplierChooser contacts={suppliers} products={products} value={supplier} onChange={changeSupplier} onCreate={onCreateSupplier} />;
  const productStep = <ReceiptProductPicker products={products} supplier={supplier} onAdd={addProduct} onAddProduct={onAddProduct} />;
  const costStep = <section className="stock-receipt-panel"><div className="dialog-intro"><Text>Enter quantities and costs</Text><span>Each quantity type needs its matching cost before posting.</span></div><div className="stock-receipt-lines">{lines.length ? lines.map((line) => <StockLine key={line.id} line={line} onChange={(key, value) => updateLine(line.id, key, value)} onRemove={() => setLines((current) => current.filter((item) => item.id !== line.id))} />) : <div className="transaction-empty-state compact"><Box24Regular /><strong>No products selected</strong><Text>Go back and choose one or more products.</Text></div>}</div>{lines.length && !canSubmit ? <Text className="form-guidance-error" role="status">Every selected product needs a quantity and a cost above zero before posting.</Text> : null}<Field label="Payment"><Dropdown value={status === "Due" ? "Pay later" : "Paid now"} selectedOptions={[status]} onOptionSelect={(_, data) => setStatus(data.optionValue)}><Option value="Due">Pay later</Option><Option value="Paid">Paid now</Option></Dropdown></Field><div className="cart-total"><span>Stock receipt total</span><strong>{money(total)}</strong></div></section>;
  const stepContent = !products.length
    ? <div className="transaction-empty-state"><Box24Regular /><strong>Add a product first</strong><Text>Products need packaging and rates before stock can be received.</Text>{onAddProduct ? <Button appearance="primary" icon={<Add24Regular />} onClick={onAddProduct}>Add product</Button> : null}</div>
    : step === 0
    ? supplierStep
    : step === 1
    ? productStep
    : step === 2
    ? costStep
    : <StockReview supplier={supplier} lines={lines} status={status} total={total} />;
  const continueDisabled = step === 0 ? !supplier : step === 1 ? !lines.length : step === 2 ? !canSubmit : !canSubmit;
  const nextStep = () => { if (!continueDisabled) setStep((current) => Math.min(3, current + 1)); };

  return <Dialog open={open} onOpenChange={(_, data) => onOpenChange(data.open)}><DialogSurface className={page ? "transaction-dialog add-stock-dialog route-form-dialog" : "transaction-dialog add-stock-dialog"}><DialogBody><EntryDialogTitle page={page} onClose={() => onOpenChange(false)} /><DialogContent><StepFlow steps={["Supplier", "Products", "Costs", "Review"]} current={step} /><div className="stock-workflow">{stepContent}</div></DialogContent><DialogActions><Button appearance="secondary" onClick={() => step ? setStep((current) => current - 1) : onOpenChange(false)}>{step ? "Back" : "Cancel"}</Button>{step < 3 ? <Button appearance="primary" disabled={continueDisabled} onClick={nextStep}>Continue</Button> : <Button appearance="primary" disabled={!canSubmit} onClick={submit}>Post stock receipt</Button>}</DialogActions></DialogBody></DialogSurface></Dialog>;
}
