"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Badge,
  Button,
  Card,
  CardHeader,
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
  ProgressBar,
  Tab,
  TabList,
  Text,
  Textarea,
} from "@fluentui/react-components";
import {
  Add24Regular,
  ArrowDownload20Regular,
  ArrowLeft24Regular,
  ArrowTrending24Regular,
  Box24Regular,
  Building24Regular,
  Calendar20Regular,
  Cart24Regular,
  ChartMultiple24Regular,
  CheckmarkCircle20Filled,
  ChevronDown16Regular,
  Dismiss24Regular,
  Delete20Regular,
  DocumentAdd24Regular,
  DocumentBulletList24Regular,
  DocumentText20Regular,
  Edit20Regular,
  Eye20Regular,
  Home24Regular,
  Money24Regular,
  Navigation24Regular,
  People24Regular,
  PersonAdd24Regular,
  Print20Regular,
  Receipt24Regular,
  Search20Regular,
  Settings24Regular,
  Warning24Regular,
  Wallet24Regular,
} from "@fluentui/react-icons";
import { isSupabaseConfigured, supabase } from "@/lib/supabase-client";
import { downloadInvoicePdf, invoiceLines, printInvoice } from "@/app/lib/invoice-document";
import { useAppPasscode } from "@/app/components/app-passcode-lock";
import AddStockDialog from "@/app/components/add-stock-dialog";
import InventoryWorkspace from "@/app/components/inventory-workspace";
import { ManagerHome, SalespersonHome } from "@/app/components/mobile-home";
import { EnhancedSaleDialog, EnhancedSaleEditDialog } from "@/app/components/sales-invoice-dialogs";
import {
  calculateSaleLine,
  calculateStockReceiptLine,
  itemQuantityForLine as pricingItemQuantityForLine,
  lineQuantityLabel,
  productPackFormula,
  productSalePrices,
} from "@/app/lib/sale-pricing";

const currency = new Intl.NumberFormat("en-PK", {
  style: "currency",
  currency: "PKR",
  maximumFractionDigits: 0,
});

const initialProducts = [];
const initialSales = [];
const initialPurchases = [];
const initialJournals = [];
const initialContacts = [];

const emptyProductForm = {
  name: "",
  sku: "",
  category: "General",
  piecesPerCarton: "1",
  itemsPerPiece: "1",
  cartonPrice: "",
  retailCartonPrice: "",
  cost: "",
  stock: "",
  reorder: "",
  supplier: "Not assigned",
};

const saleUnitOptions = [
  ["carton", "Carton"],
  ["piece", "Piece"],
  ["item", "Item"],
];

const paymentOptions = [
  ["Cash", "Cash"],
  ["Card", "Card"],
  ["Bank", "Bank transfer"],
  ["Credit", "Pay later"],
];

function paymentLabel(method) {
  return (paymentOptions.find(([value]) => value === method) || [method, method])[1];
}

const nav = [
  { id: "overview", label: "Overview", icon: Home24Regular },
  { id: "sales", label: "Sales", icon: Receipt24Regular },
  { id: "purchases", label: "Purchases", icon: Cart24Regular },
  { id: "inventory", label: "Inventory", icon: Box24Regular },
];

const moreNav = [
  { id: "contacts", label: "Contacts", icon: People24Regular },
  { id: "suppliers", label: "Suppliers", icon: Building24Regular },
  { id: "accounting", label: "Accounting", icon: Wallet24Regular },
  { id: "reports", label: "Reports", icon: ChartMultiple24Regular },
  { id: "sales-team", label: "Sales team", icon: People24Regular },
  { id: "settings", label: "Settings", icon: Settings24Regular },
];

const appViews = new Set([...nav.map((item) => item.id), ...moreNav.map((item) => item.id), "analytics"]);

function readAppRoute() {
  if (typeof window === "undefined") return { view: "overview", dialog: "", record: "", kind: "", type: "", supplierId: "", page: false, invalidPath: "" };
  const path = window.location.pathname.replace(/\/$/, "") || "/";
  const parts = path.split("/").filter(Boolean).map((part) => decodeURIComponent(part));
  const params = new URLSearchParams(window.location.search);
  const requestedView = params.get("view");
  const legacy = {
    view: appViews.has(requestedView) ? requestedView : "overview",
    dialog: params.get("dialog") || "",
    record: params.get("record") || "",
    kind: params.get("kind") || "",
    type: params.get("type") || "",
    supplierId: params.get("supplierId") || "",
    page: false,
    invalidPath: "",
  };

  if (!parts.length || (requestedView && appViews.has(requestedView))) return legacy;
  if (parts[0] === "inventory" && parts[1] === "products") {
    if (parts[2] === "new") return { view: "inventory", dialog: "product", record: "", kind: "", type: "new", supplierId: "", page: true };
    if (parts[3] === "edit") return { view: "inventory", dialog: "product", record: parts[2], kind: "", type: "edit", supplierId: "", page: true };
  }
  if (parts[0] === "suppliers") {
    if (parts[1] === "new") return { view: "suppliers", dialog: "contact", record: "", kind: "", type: "Supplier", supplierId: "", page: true };
    if (parts[2] === "products" && parts[3] === "new") return { view: "suppliers", dialog: "product", record: "", kind: "", type: "new", supplierId: parts[1], page: true };
    if (parts[2] === "edit") return { view: "suppliers", dialog: "contact", record: parts[1], kind: "", type: "edit", supplierId: "", page: true };
  }
  if (parts[0] === "contacts" && parts[1] === "new") return { view: "contacts", dialog: "contact", record: "", kind: "", type: "Customer", supplierId: "", page: true };
  if (parts[0] === "contacts" && parts[2] === "edit") return { view: "contacts", dialog: "contact", record: parts[1], kind: "", type: "edit", supplierId: "", page: true };
  if (parts[0] === "purchases" && parts[1] === "new") return { view: "purchases", dialog: "stock", record: params.get("product") || "", kind: "", type: "new", supplierId: "", page: true };
  if (parts[0] === "sales" && parts[1] === "new") return { view: "sales", dialog: "sale", record: params.get("product") || "", kind: "", type: "new", supplierId: "", page: true };
  if (parts[0] === "sales" && parts[2] === "edit") return { view: "sales", dialog: "sale-edit", record: parts[1], kind: "", type: "edit", supplierId: "", page: true };
  if (parts[0] === "sales" && parts[1]) return { view: "sales", dialog: "invoice", record: parts[1], kind: "", type: "", supplierId: "", page: true };
  if (parts[0] === "accounting" && parts[1] === "expenses" && parts[2] === "new") return { view: "accounting", dialog: "expense", record: "", kind: "", type: "new", supplierId: "", page: true };
  if (parts[0] === "accounting" && parts[1] === "journal" && parts[2] === "new") return { view: "accounting", dialog: "journal", record: "", kind: "", type: "new", supplierId: "", page: true };
  if (parts[0] === "sales-team" && parts[1] === "invite") return { view: "sales-team", dialog: "invite", record: "", kind: "", type: "new", supplierId: "", page: true };
  if (parts.length === 1 && appViews.has(parts[0])) return { ...legacy, view: parts[0] };
  return { ...legacy, view: "not-found", invalidPath: path };
}

function appRouteUrl({ view, dialog = "", record = "", kind = "", type = "", supplierId = "", invalidPath = "" }) {
  if (view === "not-found" && invalidPath) return invalidPath;
  const encode = (value) => encodeURIComponent(value);
  if (dialog === "product") {
    if (supplierId && type !== "edit") return `/suppliers/${encode(supplierId)}/products/new`;
    return type === "edit" && record ? `/inventory/products/${encode(record)}/edit` : "/inventory/products/new";
  }
  if (dialog === "contact" && type !== "edit") return type === "Supplier" ? "/suppliers/new" : "/contacts/new";
  if (dialog === "contact" && type === "edit" && record) return kind === "Supplier" || kind === "Both" ? `/suppliers/${encode(record)}/edit` : `/contacts/${encode(record)}/edit`;
  if (dialog === "stock") return `/purchases/new${record ? `?product=${encode(record)}` : ""}`;
  if (dialog === "sale") return `/sales/new${record ? `?product=${encode(record)}` : ""}`;
  if (dialog === "sale-edit" && record) return `/sales/${encode(record)}/edit`;
  if (dialog === "invoice" && record) return `/sales/${encode(record)}`;
  if (dialog === "expense") return "/accounting/expenses/new";
  if (dialog === "journal") return "/accounting/journal/new";
  if (dialog === "invite") return "/sales-team/invite";

  const url = new URL(window.location.href);
  url.pathname = `/${view}`;
  ["view", "dialog", "record", "kind", "type", "supplierId"].forEach((key) => url.searchParams.delete(key));
  if (dialog) url.searchParams.set("dialog", dialog);
  if (record) url.searchParams.set("record", record);
  if (kind) url.searchParams.set("kind", kind);
  if (type) url.searchParams.set("type", type);
  return `${url.pathname}${url.search}${url.hash}`;
}

function money(value) {
  return currency.format(value || 0);
}

function wholeNumber(value, fallback = 1) {
  const number = Number(value);
  return Number.isFinite(number) && number > 0 ? Math.max(1, Math.floor(number)) : fallback;
}

function productPackaging(product) {
  return {
    piecesPerCarton: wholeNumber(product?.piecesPerCarton),
    itemsPerPiece: wholeNumber(product?.itemsPerPiece),
  };
}

function itemsPerSaleUnit(product, saleUnit) {
  const { piecesPerCarton, itemsPerPiece } = productPackaging(product);
  if (saleUnit === "carton") return piecesPerCarton * itemsPerPiece;
  if (saleUnit === "piece") return itemsPerPiece;
  return 1;
}

function saleUnitLabel(saleUnit, quantity = 1) {
  const label = (saleUnitOptions.find(([value]) => value === saleUnit) || ["item", "Item"])[1];
  return quantity === 1 ? label : `${label}s`;
}

function priceForSaleUnit(product, saleUnit) {
  const prices = productSalePrices(product);
  if (saleUnit === "carton") return prices.wholesaleCartonPrice;
  if (saleUnit === "piece") return prices.retailPiecePrice;
  return prices.retailItemPrice;
}

function itemQuantityForLine(line, product = line) {
  return pricingItemQuantityForLine(line, product);
}

function normalizeProduct(product) {
  const { piecesPerCarton, itemsPerPiece } = productPackaging(product);
  const prices = productSalePrices({ ...product, piecesPerCarton, itemsPerPiece });
  return {
    ...product,
    unit: product?.unit || "items",
    stock: Math.max(0, Number(product?.stock) || 0),
    damagedStock: Math.max(0, Number(product?.damagedStock) || 0),
    reorder: Math.max(0, Number(product?.reorder) || 0),
    price: prices.retailItemPrice,
    itemPrice: prices.retailItemPrice,
    piecePrice: prices.retailPiecePrice,
    cartonPrice: prices.wholesaleCartonPrice,
    wholesaleCartonPrice: prices.wholesaleCartonPrice,
    retailCartonPrice: prices.retailCartonPrice,
    wholesalePiecePrice: prices.wholesalePiecePrice,
    wholesaleItemPrice: prices.wholesaleItemPrice,
    piecesPerCarton,
    itemsPerPiece,
  };
}

function stockBreakdown(product) {
  const stock = Math.max(0, Math.floor(Number(product?.stock) || 0));
  const cartonSize = itemsPerSaleUnit(product, "carton");
  const pieceSize = itemsPerSaleUnit(product, "piece");
  const cartons = Math.floor(stock / cartonSize);
  const afterCartons = stock % cartonSize;
  const pieces = Math.floor(afterCartons / pieceSize);
  const items = afterCartons % pieceSize;
  const parts = [];
  if (cartons) parts.push(`${cartons} ${saleUnitLabel("carton", cartons).toLowerCase()}`);
  if (pieces) parts.push(`${pieces} ${saleUnitLabel("piece", pieces).toLowerCase()}`);
  if (items) parts.push(`${items} ${saleUnitLabel("item", items).toLowerCase()}`);
  if (!parts.length) parts.push("0 cartons");
  return parts.join(", ");
}

function stockCartons(product) {
  const cartonSize = itemsPerSaleUnit(product, "carton");
  return Math.floor(Math.max(0, Number(product?.stock) || 0) / Math.max(1, cartonSize));
}

function unitCost(product) {
  const cost = Number(product?.cost);
  if (Number.isFinite(cost) && cost > 0) return cost;
  return priceForSaleUnit(product, "item");
}

function serializeSaleLine(item, product = item) {
  const pricing = calculateSaleLine(product, item);
  return {
    id: item.id,
    productId: item.id,
    name: item.name,
    sku: item.sku,
    piecesPerCarton: wholeNumber(product.piecesPerCarton),
    itemsPerPiece: wholeNumber(product.itemsPerPiece),
    cartonQuantity: pricing.cartons,
    pieceQuantity: pricing.pieces,
    itemQuantity: pricing.items,
    saleUnit: pricing.saleUnit,
    unit: pricing.unit,
    quantity: pricing.quantity,
    quantityInItems: pricing.quantityInItems,
    applyWholesaleRate: Boolean(item.applyWholesaleRate),
    applyHalfRetailRate: Boolean(item.applyHalfRetailRate),
    customHalfRetailPiecePrice: item.applyHalfRetailRate && item.customHalfRetailPiecePrice !== undefined && item.customHalfRetailPiecePrice !== null
      ? Number(item.customHalfRetailPiecePrice)
      : null,
    pricingMode: pricing.pricingMode,
    wholesaleCartonPrice: pricing.wholesaleCartonPrice,
    retailCartonPrice: pricing.retailCartonPrice,
    wholesalePiecePrice: pricing.wholesalePiecePrice,
    wholesaleItemPrice: pricing.wholesaleItemPrice,
    halfRetailPiecePrice: pricing.halfRetailPiecePrice,
    halfRetailItemPrice: pricing.halfRetailItemPrice,
    retailPiecePrice: pricing.retailPiecePrice,
    retailItemPrice: pricing.retailItemPrice,
    loosePieceRate: pricing.loosePieceRate,
    unitPrice: pricing.unitPrice,
    lineTotal: pricing.lineTotal,
  };
}

function serializeTeamSaleRequestLine(item) {
  const pricing = calculateSaleLine(item, item);
  const requestedLine = {
    productId: item.id,
    cartonQuantity: pricing.cartons,
    pieceQuantity: pricing.pieces,
    itemQuantity: pricing.items,
    applyWholesaleRate: Boolean(item.applyWholesaleRate),
    applyHalfRetailRate: Boolean(item.applyHalfRetailRate),
  };
  if (requestedLine.applyHalfRetailRate && item.customHalfRetailPiecePrice !== undefined && item.customHalfRetailPiecePrice !== null) {
    requestedLine.customHalfRetailPiecePrice = Number(item.customHalfRetailPiecePrice);
  }
  return requestedLine;
}

// Skips the placeholder values so a product without a SKU never shows a dangling separator.
function productMeta(product) {
  const parts = [product.sku, product.supplier].filter((part) => part && part !== "No SKU" && part !== "Not assigned");
  return parts.length ? parts.join(" / ") : "No SKU or supplier yet";
}

function nowTime() {
  return new Intl.DateTimeFormat("en-PK", { hour: "numeric", minute: "2-digit" }).format(new Date());
}

function todayLabel() {
  return new Intl.DateTimeFormat("en-PK", { day: "2-digit", month: "short" }).format(new Date());
}

function nextReference(prefix, items) {
  const highest = items.reduce((max, item) => {
    const match = String(item?.id || "").match(new RegExp(`^${prefix}-(\\d+)$`));
    return match ? Math.max(max, Number(match[1])) : max;
  }, 0);
  return `${prefix}-${String(highest + 1).padStart(4, "0")}`;
}

function statusColor(status) {
  if (status === "Paid" || status === "Posted") return "success";
  if (status === "Due" || status === "Low stock") return "warning";
  return "informative";
}

function isManagerRole(role) {
  return role === "owner" || role === "admin";
}

function teamInvoiceToSale(invoice) {
  const occurredAt = invoice?.occurred_at || invoice?.created_at || new Date().toISOString();
  const payment = String(invoice?.payment_method || "cash").toLowerCase();
  const method = (paymentOptions.find(([value]) => value.toLowerCase() === payment) || ["Cash"])[0];
  const rawStatus = String(invoice?.status || "paid").toLowerCase();
  const status = rawStatus === "due" ? "Due" : rawStatus === "void" ? "Void" : "Paid";
  return {
    id: invoice?.invoice_number || invoice?.id || "Sales invoice",
    databaseId: invoice?.id,
    sellerId: invoice?.seller_id,
    seller: invoice?.seller_name || "Salesperson",
    customer: invoice?.customer_name || "Walk-in customer",
    items: Array.isArray(invoice?.items) ? invoice.items : [],
    amount: Number(invoice?.total) || 0,
    subtotal: Number(invoice?.subtotal ?? invoice?.total) || 0,
    status,
    method,
    time: new Intl.DateTimeFormat("en-PK", { hour: "numeric", minute: "2-digit" }).format(new Date(occurredAt)),
    date: new Intl.DateTimeFormat("en-PK", { dateStyle: "medium", timeStyle: "short" }).format(new Date(occurredAt)),
    createdAt: occurredAt,
    teamInvoice: true,
  };
}

function SectionTitle({ title, description, action }) {
  return (
    <div className="section-title">
      <div>
        <Text className="page-eyebrow">Store operations</Text>
        <h1>{title}</h1>
        {description ? <Text className="page-description">{description}</Text> : null}
      </div>
      {action}
    </div>
  );
}

function EntryDialogTitle({ page, title, onClose, backLabel, closeLabel }) {
  return <DialogTitle action={page ? <Button appearance="subtle" icon={<ArrowLeft24Regular />} aria-label={backLabel} onClick={onClose} /> : <Button appearance="subtle" icon={<Dismiss24Regular />} aria-label={closeLabel} onClick={onClose} />}>{title}</DialogTitle>;
}

function Metric({ label, value, detail, trend = "up", icon: Icon, accent = "teal" }) {
  return (
    <Card className={`metric metric-${accent}`}>
      <div className="metric-topline">
        <span className="metric-icon"><Icon /></span>
        <span className={`metric-trend ${trend === "down" ? "negative" : ""}`}>
          <ArrowTrending24Regular />
          {detail}
        </span>
      </div>
      <Text className="metric-label">{label}</Text>
      <strong>{value}</strong>
    </Card>
  );
}

function RecordsTable({ rows, type = "sale", onOpenInvoice, onEditSale, onDeleteSale, emptyTitle, emptyDescription, emptyAction }) {
  const hasInvoiceAction = type === "sale" && Boolean(onOpenInvoice);
  const hasSaleActions = type === "sale" && (Boolean(onEditSale) || Boolean(onDeleteSale));
  const partyLabel = type === "journal" ? "Details" : type === "sale" ? "Customer" : "Supplier";
  const metaLabel = type === "sale" ? "Payment" : "Date";

  if (!rows.length) {
    return <EmptyState icon={DocumentBulletList24Regular} title={emptyTitle || "Nothing recorded yet"} description={emptyDescription || "Your entries will appear here after you add them."} action={emptyAction} />;
  }

  return (
    <div className="table-shell" role="table" aria-label={`${type === "journal" ? "Journal" : type === "sale" ? "Sales" : "Purchase"} records`}>
      <div className={`table-head table-grid ${hasInvoiceAction ? "has-invoice-action" : ""} ${hasSaleActions ? "has-sale-actions" : ""}`} role="row">
        <Text role="columnheader">Reference</Text><Text role="columnheader">{partyLabel}</Text><Text role="columnheader">{metaLabel}</Text><Text role="columnheader">Amount</Text><Text role="columnheader">Status</Text>
        {hasInvoiceAction ? <Text role="columnheader">Invoice</Text> : null}
        {hasSaleActions ? <Text role="columnheader">Actions</Text> : null}
      </div>
      <div className="table-body" role="rowgroup">
        {rows.map((row) => (
          <div className={`table-row table-grid ${hasInvoiceAction ? "has-invoice-action" : ""} ${hasSaleActions ? "has-sale-actions" : ""}`} key={row.id} role="row">
            <strong className="cell-ref" data-label="Reference" aria-label={`Reference: ${row.id}`} role="cell">{row.id}</strong>
            <Text className="cell-party" data-label={partyLabel} aria-label={`${partyLabel}: ${type === "journal" ? row.memo : type === "sale" ? row.customer : row.supplier}`} role="cell">{type === "journal" ? row.memo : type === "sale" ? row.customer : row.supplier}</Text>
            <Text className="cell-meta" data-label={metaLabel} aria-label={`${metaLabel}: ${type === "journal" ? row.date : type === "sale" ? row.method : row.date}`} role="cell">{type === "journal" ? row.date : type === "sale" ? row.method : row.date}</Text>
            <strong className="cell-amount" data-label="Amount" aria-label={`Amount: ${money(type === "journal" ? row.debit : row.amount)}`} role="cell">{money(type === "journal" ? row.debit : row.amount)}</strong>
            <Badge className="cell-status" data-label="Status" aria-label={`Status: ${type === "journal" ? row.state : row.status}`} appearance="tint" color={statusColor(type === "journal" ? row.state : row.status)} role="cell">{type === "journal" ? row.state : row.status}</Badge>
            {hasInvoiceAction ? <div className="cell-action" role="cell"><Button appearance="subtle" icon={<Eye20Regular />} onClick={() => onOpenInvoice(row)}>View invoice</Button></div> : null}
            {hasSaleActions ? <div className="cell-sale-actions" role="cell">
              {row.status !== "Void" && onEditSale ? <Button appearance="subtle" icon={<Edit20Regular />} onClick={() => onEditSale(row)}>Edit</Button> : null}
              {row.status !== "Void" && onDeleteSale ? <Button className="delete-product-button" appearance="subtle" icon={<Delete20Regular />} onClick={() => onDeleteSale(row)}>Delete</Button> : null}
            </div> : null}
          </div>
        ))}
      </div>
    </div>
  );
}

function Dashboard({ sales, teamSales = [], products, contacts, onSell, onAddStock, onAddProduct, onAddExpense, setView }) {
  const activeSales = sales.filter((invoice) => invoice.status !== "Void");
  const additionalTeamSales = teamSales.filter((invoice) => invoice.status !== "Void" && !activeSales.some((sale) => sale.id === invoice.id));
  const allSales = [...activeSales, ...additionalTeamSales];
  const todayKey = localDayKey(new Date());
  const days = Array.from({ length: 7 }, (_, index) => {
    const date = new Date();
    date.setHours(0, 0, 0, 0);
    date.setDate(date.getDate() - (6 - index));
    return { key: localDayKey(date), label: new Intl.DateTimeFormat("en-PK", { weekday: "short" }).format(date) };
  });
  const dailySales = days.map((day) => ({
    ...day,
    amount: allSales.filter((sale) => localDayKey(sale.createdAt || sale.date) === day.key).reduce((sum, sale) => sum + (Number(sale.amount) || 0), 0),
  }));
  const todayRows = allSales.filter((sale) => localDayKey(sale.createdAt || sale.date) === todayKey);
  const todaySales = todayRows.reduce((sum, sale) => sum + (Number(sale.amount) || 0), 0);
  const cashReceived = todayRows.filter((sale) => sale.status === "Paid" && sale.method === "Cash").reduce((sum, sale) => sum + (Number(sale.amount) || 0), 0);
  const customerReceivables = contacts.filter((contact) => contact.type === "Customer" || contact.type === "Both").reduce((sum, contact) => sum + Math.max(0, Number(contact.balance) || 0), 0)
    + additionalTeamSales.filter((sale) => sale.status === "Due").reduce((sum, sale) => sum + (Number(sale.amount) || 0), 0);
  const supplierPayables = contacts.filter((contact) => contact.type === "Supplier" || contact.type === "Both").reduce((sum, contact) => sum + Math.max(0, -(Number(contact.balance) || 0)), 0);
  const weekSales = dailySales.reduce((sum, day) => sum + day.amount, 0);
  const chartMaximum = Math.max(...dailySales.map((day) => day.amount), 1);
  const lowStock = products.filter((product) => product.stock <= product.reorder);

  return (
    <>
      <SectionTitle
        title="A clear picture of today."
        description="Track money, stock, and outstanding balances before they become problems."
        action={<div className="title-actions"><Button appearance="subtle" icon={<DocumentAdd24Regular />} onClick={onAddExpense}>Add expense</Button><Button appearance="secondary" icon={<Box24Regular />} onClick={onAddStock}>Add stock</Button><Button appearance="primary" icon={<Add24Regular />} onClick={onSell}>New sale</Button></div>}
      />

      <div className="metrics-grid">
        <Metric label="Today's sales" value={money(todaySales)} detail={`${todayRows.length} invoice${todayRows.length === 1 ? "" : "s"} today`} icon={Receipt24Regular} />
        <Metric label="Cash received today" value={money(cashReceived)} detail={`${todayRows.filter((sale) => sale.status === "Paid" && sale.method === "Cash").length} cash payment${todayRows.filter((sale) => sale.status === "Paid" && sale.method === "Cash").length === 1 ? "" : "s"}`} icon={Money24Regular} accent="blue" />
        <Metric label="Customers owe" value={money(customerReceivables)} detail={customerReceivables ? "Open receivables" : "Nothing outstanding"} trend="down" icon={People24Regular} accent="amber" />
        <Metric label="You owe suppliers" value={money(supplierPayables)} detail={supplierPayables ? "Open payables" : "Nothing outstanding"} trend="down" icon={Cart24Regular} accent="rose" />
      </div>

      <div className="dashboard-grid">
        <Card className="revenue-card">
          <CardHeader header={<Text weight="semibold" size={500}>Sales in the last 7 days</Text>} action={<Button appearance="subtle" size="small" onClick={() => setView("reports")}>Review reports</Button>} />
          <div className="revenue-total"><strong>{money(weekSales)}</strong><span>{weekSales ? <><ArrowTrending24Regular /> {allSales.filter((sale) => days.some((day) => localDayKey(sale.createdAt || sale.date) === day.key)).length} recorded sale{allSales.filter((sale) => days.some((day) => localDayKey(sale.createdAt || sale.date) === day.key)).length === 1 ? "" : "s"}</> : "No entries in this period"}</span></div>
          {weekSales ? <><div className="chart" aria-label="Sales activity for the last seven days">
            {dailySales.map((day) => <span style={{ height: `${Math.max(8, Math.round(day.amount / chartMaximum * 100))}%` }} key={day.key} title={`${day.label}: ${money(day.amount)}`} aria-label={`${day.label}: ${money(day.amount)}`}><i /></span>)}
          </div><div className="chart-labels">{dailySales.map((day) => <span key={day.key}>{day.label}</span>)}</div></> : <EmptyState icon={Receipt24Regular} title="No sales recorded" description="Post a sale to start this view." />}
        </Card>

        <Card className="action-card">
          <Text className="card-kicker">Quick entry</Text>
          <h2>Keep your records current.</h2>
          <Text>Every entry records the stock and financial impact together.</Text>
          <div className="quick-actions">
            <Button icon={<Receipt24Regular />} onClick={onSell}>Record sale</Button>
            <Button icon={<Box24Regular />} onClick={onAddStock}>Add stock</Button>
            <Button icon={<Add24Regular />} onClick={onAddProduct}>Add product</Button>
            <Button icon={<DocumentAdd24Regular />} onClick={onAddExpense}>Record expense</Button>
          </div>
        </Card>
      </div>

      <div className="content-grid">
        <Card className="panel-card recent-card">
          <CardHeader header={<Text weight="semibold" size={500}>Recent sales</Text>} action={<Button appearance="subtle" size="small" onClick={() => setView("sales")}>All sales</Button>} />
          <RecordsTable rows={sales.slice(0, 4)} />
        </Card>
        <Card className="panel-card stock-card">
          <CardHeader header={<Text weight="semibold" size={500}>Stock watch</Text>} action={<Button appearance="subtle" size="small" onClick={() => setView("inventory")}>Inventory</Button>} />
          {lowStock.length ? lowStock.map((product) => (
            <div className="stock-row" key={product.id}>
              <div className="product-mark">{product.name.slice(0, 1)}</div>
              <div><strong>{product.name}</strong><Text>{stockBreakdown(product)} on hand</Text></div>
              <Badge appearance="tint" color="warning">Reorder</Badge>
            </div>
          )) : <EmptyState icon={CheckmarkCircle20Filled} title="Stock levels are healthy" description="Reorder alerts will appear here." />}
        </Card>
      </div>
    </>
  );
}

function EmptyState({ icon: Icon, title, description, action }) {
  return <div className="empty-state"><span className="empty-icon"><Icon /></span><strong>{title}</strong><Text>{description}</Text>{action}</div>;
}

function SalesView({ sales, onSell, onOpenInvoice, onEditSale, onDeleteSale, personal = false }) {
  const [filter, setFilter] = useState("all");
  const visibleSales = useMemo(() => {
    if (filter === "paid") return sales.filter((sale) => sale.status === "Paid");
    if (filter === "due") return sales.filter((sale) => sale.status === "Due");
    return sales;
  }, [filter, sales]);
  const emptyCopy = {
    all: ["No sales yet", "Record your first sale and the invoice will appear here."],
    paid: ["No paid invoices", "Invoices settled in cash, card, or bank will be listed here."],
    due: ["Nothing outstanding", "Invoices marked pay later will be listed here."],
  }[filter];
  return <>
    <SectionTitle title={personal ? "My sales invoices" : "Sales invoices"} description={personal ? "Create invoices and review only the sales you have recorded." : "Record counter sales, invoice customers, and follow up on unpaid balances."} action={<Button appearance="primary" icon={<Add24Regular />} onClick={onSell}>New sale</Button>} />
    <div className="section-tabs">
      <TabList selectedValue={filter} onTabSelect={(_, data) => setFilter(data.value)}>
        <Tab value="all">All invoices</Tab>
        <Tab value="paid">Paid</Tab>
        <Tab value="due">Outstanding</Tab>
      </TabList>
      <Button appearance="subtle" icon={<DocumentText20Regular />} disabled={!sales.length} onClick={() => onOpenInvoice(sales[0])}>Latest invoice</Button>
    </div>
    <Card className="panel-card"><RecordsTable rows={visibleSales} onOpenInvoice={onOpenInvoice} onEditSale={onEditSale} onDeleteSale={onDeleteSale} emptyTitle={emptyCopy[0]} emptyDescription={emptyCopy[1]} emptyAction={filter === "all" ? <Button appearance="primary" icon={<Add24Regular />} onClick={onSell}>Record a sale</Button> : null} /></Card>
  </>;
}

function PurchasesView({ purchases, onPurchase }) {
  return <>
    <SectionTitle title="Purchases" description="Bring stock in, track supplier bills, and keep your inventory value accurate." action={<Button appearance="primary" icon={<Add24Regular />} onClick={onPurchase}>Add stock</Button>} />
    <Card className="panel-card"><RecordsTable rows={purchases} type="purchase" emptyTitle="No purchases yet" emptyDescription="Record stock received to update quantities and average cost." emptyAction={<Button appearance="primary" icon={<Add24Regular />} onClick={onPurchase}>Add stock</Button>} /></Card>
  </>;
}

function InventoryView({ products, onAddStock, onAddProduct, onEditProduct, onDeleteProduct }) {
  const [query, setQuery] = useState("");
  const stockValue = products.reduce((sum, product) => sum + (Number(product.stock) || 0) * unitCost(product), 0);
  const filteredProducts = useMemo(() => {
    const cleanQuery = query.trim().toLowerCase();
    if (!cleanQuery) return products;
    return products.filter((product) => [product.name, product.sku, product.supplier].some((value) => String(value || "").toLowerCase().includes(cleanQuery)));
  }, [products, query]);
  return <>
    <SectionTitle title="Inventory" description="Enter stock as cartons. The app calculates pieces and item quantities from each product's packaging details." action={<div className="title-actions"><Button appearance="secondary" icon={<Box24Regular />} onClick={onAddStock}>Add stock</Button><Button appearance="primary" icon={<Add24Regular />} onClick={onAddProduct}>Add product</Button></div>} />
    <div className="inventory-summary"><Metric label="Stock value" value={money(stockValue)} detail="Packaged stock × average cost" icon={Box24Regular} /><Metric label="Low stock products" value={String(products.filter((product) => product.stock <= product.reorder).length)} detail="Need attention" trend="down" icon={Warning24Regular} accent="amber" /></div>
    <Card className="panel-card product-panel">
      <div className="product-table-head"><div><Text weight="semibold" size={500}>Products</Text><Text>Weighted-average costing</Text></div><div className="search-field"><Search20Regular /><Input aria-label="Search products" placeholder="Find a product" value={query} onChange={(_, data) => setQuery(data.value)} /></div></div>
      <div className="product-list">
        {filteredProducts.length ? filteredProducts.map((product) => <div className="product-row" key={product.id}>
          <div className="product-mark">{product.name.slice(0, 1)}</div>
          <div className="product-identity"><strong>{product.name}</strong><Text>{productMeta(product)}</Text></div>
    <div className="product-stats"><div><Text>On hand</Text><strong title={`${product.stock} items total`}>{stockBreakdown(product)}</strong></div><div><Text>Avg. item cost</Text><strong>{money(unitCost(product))}</strong></div><div><Text>Retail piece price</Text><strong>{money(priceForSaleUnit(product, "piece"))}</strong></div></div>
          <Badge className="product-status" appearance="tint" color={product.stock <= product.reorder ? "warning" : "success"}>{product.stock <= product.reorder ? "Low stock" : "In stock"}</Badge>
          <div className="product-actions"><Button appearance="subtle" icon={<Edit20Regular />} onClick={() => onEditProduct(product)}>Edit</Button><Button className="delete-product-button" appearance="subtle" icon={<Delete20Regular />} onClick={() => onDeleteProduct(product)}>Delete</Button></div>
        </div>) : products.length ? <EmptyState icon={Search20Regular} title="No matching products" description="Try a different name, SKU, or supplier." action={<Button appearance="subtle" onClick={() => setQuery("")}>Clear search</Button>} /> : <EmptyState icon={Box24Regular} title="No products yet" description="Add a product to start tracking stock and creating invoices." action={<Button appearance="primary" icon={<Add24Regular />} onClick={onAddProduct}>Add your first product</Button>} />}
      </div>
    </Card>
  </>;
}

function ContactsView({ contacts, onAddCustomer, onAddSupplier, onEditContact, onDeleteContact }) {
  const customers = contacts.filter((contact) => contact.type === "Customer" || contact.type === "Both");
  const suppliers = contacts.filter((contact) => contact.type === "Supplier" || contact.type === "Both");
  return <>
    <SectionTitle title="Customers and suppliers" description="Keep contact details and outstanding balances close to each transaction." action={<div className="title-actions"><Button appearance="secondary" icon={<Building24Regular />} onClick={onAddSupplier}>Add supplier</Button><Button appearance="primary" icon={<PersonAdd24Regular />} onClick={onAddCustomer}>Add customer</Button></div>} />
    <div className="contact-grid">
      <ContactList title="Customers" contacts={customers} onEditContact={onEditContact} onDeleteContact={onDeleteContact} emptyAction={<Button appearance="primary" icon={<PersonAdd24Regular />} onClick={onAddCustomer}>Add your first customer</Button>} />
      <ContactList title="Suppliers" contacts={suppliers} onEditContact={onEditContact} onDeleteContact={onDeleteContact} emptyAction={<Button appearance="primary" icon={<Add24Regular />} onClick={onAddSupplier}>Add your first supplier</Button>} />
    </div>
  </>;
}

function SuppliersView({ contacts, onAddSupplier, onEditContact, onDeleteContact, onAddProduct }) {
  const suppliers = contacts.filter((contact) => contact.type === "Supplier" || contact.type === "Both");
  return <>
    <SectionTitle title="Suppliers" description="Choose suppliers while adding products and recording stock purchases." action={<Button appearance="primary" icon={<Add24Regular />} onClick={onAddSupplier}>Add supplier</Button>} />
    <Card className="panel-card contact-panel"><ContactListContent title="Suppliers" contacts={suppliers} onEditContact={onEditContact} onDeleteContact={onDeleteContact} onAddProduct={onAddProduct} emptyAction={<Button appearance="primary" icon={<Add24Regular />} onClick={onAddSupplier}>Add your first supplier</Button>} /></Card>
  </>;
}

function ContactList({ title, contacts, onEditContact, onDeleteContact, emptyAction }) {
  return <Card className="panel-card contact-panel"><ContactListContent title={title} contacts={contacts} onEditContact={onEditContact} onDeleteContact={onDeleteContact} emptyAction={emptyAction} /></Card>;
}

function ContactListContent({ title, contacts, emptyAction, onEditContact, onDeleteContact, onAddProduct }) {
  return <>
    <CardHeader header={<Text weight="semibold" size={500}>{title}</Text>} />
    <div className="contact-list">
      {contacts.length ? contacts.map((contact) => (
        <div className="contact-row" key={contact.id || contact.name}>
          <span className="contact-initial">{contact.name.slice(0, 1)}</span>
          <div className="contact-identity"><strong>{contact.name}</strong><Text>{contact.phone}</Text></div>
          <div className={contact.balance ? "contact-balance has-balance" : "contact-balance"}><Text>{Number(contact.balance) > 0 ? "Owes you" : Number(contact.balance) < 0 ? "You owe" : "Settled"}</Text><strong>{money(Math.abs(Number(contact.balance) || 0))}</strong></div>
          <div className="contact-actions">
            {onAddProduct ? <Button appearance="subtle" icon={<Box24Regular />} onClick={() => onAddProduct(contact)}>Add product</Button> : null}
            <Button appearance="subtle" icon={<Edit20Regular />} onClick={() => onEditContact(contact)}>Edit</Button>
            <Button className="delete-product-button" appearance="subtle" icon={<Delete20Regular />} onClick={() => onDeleteContact(contact)}>Delete</Button>
          </div>
        </div>
      )) : <EmptyState icon={People24Regular} title={`No ${title.toLowerCase()} yet`} description={`Add a ${title.slice(0, -1).toLowerCase()} to select it during transactions.`} action={emptyAction} />}
    </div>
  </>;
}

function AccountingView({ journals, onJournal, onExpense }) {
  return <>
    <SectionTitle title="Accounting ledger" description="Posted transactions stay balanced. Corrections are made with a reversal, never a silent edit." action={<div className="title-actions"><Button appearance="subtle" icon={<DocumentAdd24Regular />} onClick={onExpense}>Expense</Button><Button appearance="primary" icon={<Add24Regular />} onClick={onJournal}>Manual journal</Button></div>} />
    <div className="ledger-note"><CheckmarkCircle20Filled /> <span>All posted entries are balanced and locked. Drafts can be reviewed before posting.</span></div>
    <Card className="panel-card"><RecordsTable rows={journals} type="journal" /></Card>
  </>;
}

function ReportsView({ setView }) {
  const reports = [
    ["Profit and loss", "Income, costs, and expenses for a selected period.", Receipt24Regular, "Review ledger", "accounting"],
    ["Balance sheet", "Assets, liabilities, and owner equity at a point in time.", Building24Regular, "Review ledger", "accounting"],
    ["Cash flow", "Cash movement from operating, investing, and financing activity.", Money24Regular, "Review ledger", "accounting"],
    ["Trial balance", "All account balances before financial statements are prepared.", Wallet24Regular, "Review ledger", "accounting"],
    ["Stock valuation", "Quantity and weighted-average cost for every product.", Box24Regular, "View inventory", "inventory"],
    ["Outstanding balances", "Open customer receivables and supplier payables.", People24Regular, "View contacts", "contacts"],
  ];
  return <>
    <SectionTitle title="Reports" description="Use the live records below while printable financial statements are being prepared." action={<div className="report-date"><Calendar20Regular /><span>{new Intl.DateTimeFormat("en-PK", { day: "numeric", month: "short", year: "numeric" }).format(new Date())}</span></div>} />
    <div className="report-grid">{reports.map(([title, detail, Icon, action, destination]) => <Card className="report-card" key={title}><span className="report-icon"><Icon /></span><h2>{title}</h2><Text>{detail}</Text><Button appearance="subtle" icon={<ArrowTrending24Regular />} iconPosition="after" onClick={() => setView(destination)}>{action}</Button></Card>)}</div>
  </>;
}

function localDayKey(value) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}

function NotFoundView({ onGoHome }) {
  return <div className="not-found-state">
    <Text className="page-eyebrow">Navigation</Text>
    <span className="not-found-code">404</span>
    <h1>That page is not available.</h1>
    <Text>The link may be old, or the record may have been removed. Return to the overview and continue from your current data.</Text>
    <Button appearance="primary" icon={<Home24Regular />} onClick={onGoHome}>Go to overview</Button>
  </div>;
}

function SalesTeamView({ members, invoices, cloudReady, loading, inviteOpen, onInviteOpenChange, onInvite, onRemove, onRefresh, onOpenInvoice, onEditSale, onDeleteSale, invitePage = false }) {
  const [selectedSeller, setSelectedSeller] = useState("all");
  const activeMembers = members.filter((member) => member.status === "active");
  const activeInvoices = useMemo(() => invoices.filter((invoice) => String(invoice.status || "paid").toLowerCase() !== "void"), [invoices]);
  const totalsBySeller = useMemo(() => activeInvoices.reduce((totals, invoice) => {
    const sellerId = invoice.seller_id || invoice.seller_name;
    totals[sellerId] = (totals[sellerId] || 0) + (Number(invoice.total) || 0);
    return totals;
  }, {}), [activeInvoices]);
  const totalTeamSales = activeInvoices.reduce((sum, invoice) => sum + (Number(invoice.total) || 0), 0);
  const todayKey = localDayKey(new Date());
  const todaySales = activeInvoices.filter((invoice) => localDayKey(invoice.occurred_at || invoice.created_at) === todayKey).reduce((sum, invoice) => sum + (Number(invoice.total) || 0), 0);
  const topSeller = activeMembers.reduce((leader, member) => {
    const total = totalsBySeller[member.user_id] || 0;
    return !leader || total > leader.total ? { name: member.full_name, total } : leader;
  }, null);
  const chartInvoices = selectedSeller === "all" ? activeInvoices : activeInvoices.filter((invoice) => invoice.seller_id === selectedSeller);
  const selectedMember = activeMembers.find((member) => member.user_id === selectedSeller);
  const dailySales = useMemo(() => {
    const days = Array.from({ length: 7 }, (_, index) => {
      const date = new Date();
      date.setHours(0, 0, 0, 0);
      date.setDate(date.getDate() - (6 - index));
      return date;
    });
    return days.map((date) => {
      const key = localDayKey(date);
      return {
        key,
        label: new Intl.DateTimeFormat("en-PK", { weekday: "short" }).format(date),
        amount: chartInvoices.filter((invoice) => localDayKey(invoice.occurred_at || invoice.created_at) === key).reduce((sum, invoice) => sum + (Number(invoice.total) || 0), 0),
      };
    });
  }, [chartInvoices]);
  const chartMaximum = Math.max(...dailySales.map((day) => day.amount), 1);

  return <>
    <SectionTitle
      title="Sales team"
      description="Invite salespeople, review every invoice they create, and compare daily selling activity."
      action={<div className="title-actions"><Button appearance="subtle" disabled={!cloudReady || loading} onClick={onRefresh}>Refresh</Button><Button appearance="primary" icon={<PersonAdd24Regular />} disabled={!cloudReady} onClick={() => onInviteOpenChange(true)}>Invite salesperson</Button></div>}
    />
    {!cloudReady ? <Card className="panel-card team-setup"><span className="team-setup-icon"><Warning24Regular /></span><div><strong>Connect Supabase to invite your sales team.</strong><Text>Email invitations and role-based reporting need secure cloud data.</Text></div></Card> : <>
      <div className="metrics-grid team-metrics">
        <Metric label="Sales team revenue" value={money(totalTeamSales)} detail={`${activeInvoices.length} invoice${activeInvoices.length === 1 ? "" : "s"}`} icon={Receipt24Regular} />
        <Metric label="Today's team sales" value={money(todaySales)} detail={todaySales ? "Recorded today" : "No team sale today"} icon={Calendar20Regular} accent="blue" />
        <Metric label="Active salespeople" value={String(activeMembers.length)} detail={`${members.filter((member) => member.status === "invited").length} invitation${members.filter((member) => member.status === "invited").length === 1 ? "" : "s"} pending`} icon={People24Regular} accent="amber" />
        <Metric label="Top performer" value={topSeller?.name || "No sales yet"} detail={topSeller?.total ? money(topSeller.total) : "Waiting for first invoice"} icon={ArrowTrending24Regular} accent="rose" />
      </div>
      <div className="team-grid">
        <Card className="team-chart-card">
          <CardHeader header={<div><Text weight="semibold" size={500}>Daily sales activity</Text><Text className="team-member-caption">{selectedMember ? `${selectedMember.full_name}'s last seven days` : "The whole team's last seven days"}</Text></div>} action={<Dropdown className="team-chart-filter" aria-label="Choose salesperson for daily activity" value={selectedSeller === "all" ? "Entire team" : selectedMember?.full_name || "Selected salesperson"} selectedOptions={[selectedSeller]} onOptionSelect={(_, data) => setSelectedSeller(data.optionValue)}><Option value="all">Entire team</Option>{activeMembers.map((member) => <Option key={member.user_id} value={member.user_id}>{member.full_name}</Option>)}</Dropdown>} />
          {chartInvoices.length ? <>
            <div className="team-chart" aria-label="Daily sales activity for the last seven days">
              {dailySales.map((day) => <div className="team-chart-column" key={day.key}><span title={`${day.label}: ${money(day.amount)}`} style={{ height: `${Math.max(8, Math.round(day.amount / chartMaximum * 100))}%` }} /></div>)}
            </div>
            <div className="team-chart-labels">{dailySales.map((day) => <span key={day.key}>{day.label}</span>)}</div>
          </> : <EmptyState icon={ChartMultiple24Regular} title="No team invoices yet" description="Daily activity will appear after a salesperson posts an invoice." />}
        </Card>
        <Card className="team-insight-card">
          <Text className="card-kicker">Owner view</Text>
          <h2>See who is selling what.</h2>
          <Text>Each invoice is attributed to its salesperson and keeps the products, quantities, and payment method.</Text>
          <Button appearance="secondary" icon={<Receipt24Regular />} onClick={onRefresh} disabled={loading}>Update team data</Button>
        </Card>
      </div>
      <Card className="panel-card team-members-card">
        <CardHeader header={<div><Text weight="semibold" size={500}>Salespeople</Text><Text className="team-member-caption">Remove access at any time. Historical invoices stay available to owners.</Text></div>} />
        {loading ? <EmptyState icon={People24Regular} title="Loading sales team" description="Getting the latest invitations and invoices." /> : members.length ? <div className="team-member-list">{members.map((member) => {
          const memberTotal = totalsBySeller[member.user_id] || 0;
          const memberInvoices = activeInvoices.filter((invoice) => invoice.seller_id === member.user_id).length;
          const pending = member.status === "invited";
          return <div className="team-member-row" key={member.invitation_id || member.user_id || member.email}>
            <span className="team-member-initial">{(member.full_name || member.email || "S").slice(0, 1).toUpperCase()}</span>
            <div className="team-member-identity"><strong>{member.full_name || member.email}</strong><Text>{member.email || "Email is unavailable"}</Text></div>
            <div className="team-member-stat team-member-invoices"><Text>{pending ? "Status" : "Invoices"}</Text><strong>{pending ? "Awaiting sign-in" : memberInvoices}</strong></div>
            <div className="team-member-stat team-member-sales"><Text>{pending ? "Access" : "Sales"}</Text><strong>{pending ? "Role reserved" : money(memberTotal)}</strong></div>
            <Badge appearance="tint" color={pending ? "warning" : "success"}>{pending ? "Pending" : "Active"}</Badge>
            <Button className="delete-product-button" appearance="subtle" icon={<Delete20Regular />} onClick={() => onRemove(member)}>{pending ? "Revoke" : "Remove"}</Button>
          </div>;
        })}</div> : <EmptyState icon={People24Regular} title="No salespeople yet" description="Invite a salesperson by email to give them a restricted sales workspace." action={<Button appearance="primary" icon={<PersonAdd24Regular />} onClick={() => onInviteOpenChange(true)}>Invite salesperson</Button>} />}
      </Card>
      <TeamInvoiceList invoices={invoices} onOpenInvoice={onOpenInvoice} onEditSale={onEditSale} onDeleteSale={onDeleteSale} />
    </>}
    <InviteSalespersonDialog page={invitePage} open={inviteOpen} onOpenChange={onInviteOpenChange} onInvite={onInvite} />
  </>;
}

function TeamInvoiceList({ invoices, onOpenInvoice, onEditSale, onDeleteSale }) {
  if (!invoices.length) return null;
  return <Card className="panel-card team-invoices-card">
    <CardHeader header={<div><Text weight="semibold" size={500}>Salesperson invoices</Text><Text className="team-member-caption">Every line keeps the products sold, invoice amount, and salesperson attribution.</Text></div>} />
    <div className="team-invoice-table">
      <div className="team-invoice-head"><Text>Invoice</Text><Text>Salesperson</Text><Text>Products</Text><Text>Amount</Text><Text>Status</Text><Text>Invoice</Text><Text>Actions</Text></div>
      {invoices.map((invoice) => {
          const sale = teamInvoiceToSale(invoice);
          const isVoid = sale.status === "Void";
        const products = sale.items.map((item) => `${item.name} × ${item.quantity}`).join(", ");
        return <div className="team-invoice-row" key={invoice.id}>
          <strong>{sale.id}</strong>
          <Text>{sale.seller}</Text>
          <Text title={products}>{products || "Products not available"}</Text>
          <strong>{money(sale.amount)}</strong>
          <Badge appearance="tint" color={statusColor(sale.status)}>{sale.status}</Badge>
          <Button appearance="subtle" icon={<Eye20Regular />} onClick={() => onOpenInvoice(sale)}>View invoice</Button>
          <div className="cell-sale-actions">
            {onEditSale && !isVoid ? <Button appearance="subtle" icon={<Edit20Regular />} onClick={() => onEditSale(sale, invoice)}>Edit</Button> : null}
            {onDeleteSale && !isVoid ? <Button className="delete-product-button" appearance="subtle" icon={<Delete20Regular />} onClick={() => onDeleteSale(sale, invoice)}>Delete</Button> : null}
          </div>
        </div>;
      })}
    </div>
  </Card>;
}

function InviteSalespersonDialog({ open, onOpenChange, onInvite, page = false }) {
  const [email, setEmail] = useState("");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  useEffect(() => { if (!open) { setEmail(""); setMessage(""); setBusy(false); } }, [open]);
  const sendInvitation = async () => {
    if (!email.trim()) return;
    setBusy(true);
    setMessage("");
    const result = await onInvite(email.trim());
    setBusy(false);
    if (result?.ok) onOpenChange(false);
    else setMessage(result?.message || "The invitation could not be sent.");
  };
  return <Dialog open={open} onOpenChange={(_, data) => onOpenChange(data.open)}>
    <DialogSurface className={page ? "invite-dialog route-form-dialog" : "invite-dialog"}>
      <DialogBody>
          <EntryDialogTitle page={page} title="Invite a salesperson" backLabel="Back to sales team" closeLabel="Close invitation" onClose={() => onOpenChange(false)} />
        <DialogContent>
          <div className="dialog-intro"><Text>Restricted sales access</Text><span>They can create and edit only their own invoices. Their salesperson role activates automatically when this email signs in, even without the invitation link.</span></div>
          <Field label="Email address" required validationMessage={message || undefined} validationState={message ? "error" : "none"}>
            <Input type="email" value={email} placeholder="name@example.com" onChange={(_, data) => setEmail(data.value)} onKeyDown={(event) => { if (event.key === "Enter") sendInvitation(); }} />
          </Field>
        </DialogContent>
        <DialogActions>
          <Button appearance="secondary" onClick={() => onOpenChange(false)}>Cancel</Button>
          <Button appearance="primary" icon={<PersonAdd24Regular />} disabled={!email.trim() || busy} onClick={sendInvitation}>{busy ? "Sending invitation" : "Send invitation"}</Button>
        </DialogActions>
      </DialogBody>
    </DialogSurface>
  </Dialog>;
}

function SettingsView({ cloudReady, canManage = true, canEditBusiness = true, business, onSaveBusiness, onExport }) {
  const { changePasscode, lockNow } = useAppPasscode();
  const [businessName, setBusinessName] = useState(business);
  const [businessMessage, setBusinessMessage] = useState("");
  const [savingBusiness, setSavingBusiness] = useState(false);
  const [currentPasscode, setCurrentPasscode] = useState("");
  const [newPasscode, setNewPasscode] = useState("");
  const [confirmation, setConfirmation] = useState("");
  const [passcodeMessage, setPasscodeMessage] = useState("");
  const [updatingPasscode, setUpdatingPasscode] = useState(false);
  useEffect(() => { setBusinessName(business); }, [business]);
  const saveBusiness = async () => {
    const nextName = businessName.trim();
    if (!nextName || nextName === business || savingBusiness) return;
    setSavingBusiness(true);
    setBusinessMessage("");
    const result = await onSaveBusiness(nextName);
    setSavingBusiness(false);
    setBusinessMessage(result?.message || (result?.ok ? "Business name updated." : "The business name could not be updated."));
  };
  const savePasscode = async () => {
    if (updatingPasscode) return;
    if (newPasscode !== confirmation) {
      setPasscodeMessage("The new passcode and confirmation must match.");
      return;
    }
    setUpdatingPasscode(true);
    const result = await changePasscode(currentPasscode, newPasscode);
    setUpdatingPasscode(false);
    setPasscodeMessage(result.message);
    if (result.ok) {
      setCurrentPasscode("");
      setNewPasscode("");
      setConfirmation("");
    }
  };

  return <>
    <SectionTitle title={canManage ? "Business settings" : "App settings"} description={canManage ? "Configure this business and connect cloud storage before inviting more people." : "Change the device passcode that protects this sales workspace."} />
    <div className="settings-grid">
      {canManage ? <Card className="panel-card settings-card"><h2>Business profile</h2><Text className="settings-card-copy">This name appears in the workspace and on downloaded invoices.</Text><Field label="Business name" required hint={!canEditBusiness ? "Only the business owner can rename this workspace." : undefined}><Input value={businessName} maxLength={80} disabled={!canEditBusiness} onChange={(_, data) => { setBusinessName(data.value); setBusinessMessage(""); }} /></Field><Field label="Currency" hint="This workspace currently records PKR only."><Dropdown value="Pakistani Rupee (PKR)" selectedOptions={["PKR"]} disabled><Option value="PKR">Pakistani Rupee (PKR)</Option></Dropdown></Field>{businessMessage ? <Text className="settings-inline-message" role="status">{businessMessage}</Text> : null}<Button appearance="primary" disabled={!canEditBusiness || !businessName.trim() || businessName.trim() === business || savingBusiness} onClick={saveBusiness}>{savingBusiness ? "Saving changes" : "Save changes"}</Button></Card> : null}
      <Card className="panel-card settings-card"><h2>App passcode</h2><Text className="settings-card-copy">Protect this device with a 4 to 8 digit passcode. The default passcode is 7860 until you change it.</Text><div className="passcode-settings-fields"><Field label="Current passcode"><Input type="password" inputMode="numeric" autoComplete="current-password" value={currentPasscode} onChange={(_, data) => setCurrentPasscode(data.value.replace(/\D/g, "").slice(0, 8))} /></Field><Field label="New passcode"><Input type="password" inputMode="numeric" autoComplete="new-password" value={newPasscode} onChange={(_, data) => setNewPasscode(data.value.replace(/\D/g, "").slice(0, 8))} /></Field><Field label="Confirm new passcode"><Input type="password" inputMode="numeric" autoComplete="new-password" value={confirmation} onChange={(_, data) => setConfirmation(data.value.replace(/\D/g, "").slice(0, 8))} /></Field></div>{passcodeMessage ? <Text className="settings-inline-message" role="status">{passcodeMessage}</Text> : null}<div className="settings-card-actions"><Button appearance="primary" disabled={!currentPasscode || !newPasscode || !confirmation || updatingPasscode} onClick={savePasscode}>{updatingPasscode ? "Updating passcode" : "Update passcode"}</Button><Button appearance="subtle" onClick={lockNow}>Lock app now</Button></div></Card>
      {canManage ? <Card className="panel-card settings-card"><h2>Data backup</h2><div className={`connection-state ${cloudReady ? "ready" : "demo"}`}>{cloudReady ? <CheckmarkCircle20Filled /> : <Warning24Regular />}<div><strong>{cloudReady ? "Supabase connected" : "Saved on this device"}</strong><Text>{cloudReady ? "Your authenticated data is syncing to the connected business." : "Download a backup before clearing this browser or moving to another device."}</Text></div></div><Button appearance="secondary" icon={<ArrowDownload20Regular />} onClick={onExport}>Download JSON backup</Button></Card> : null}
    </div>
  </>;
}

function QuickPartyPicker({ label, type, contacts, value, onChange, onCreate, emptyLabel, placeholder, required = false, validationState = "none", validationMessage }) {
  const [adding, setAdding] = useState(false);
  const [name, setName] = useState("");
  const create = () => {
    if (typeof onCreate !== "function") return;
    const cleanName = name.trim();
    if (!cleanName) return;
    onCreate({ id: `c-${Date.now()}`, name: cleanName, phone: "No phone added", type, balance: 0 });
    onChange(cleanName);
    setName("");
    setAdding(false);
  };

  return <div className="party-picker">
    <div className="field-with-action">
      <Field label={label} required={required} validationState={validationState} validationMessage={validationMessage}>
        <Dropdown
          placeholder={placeholder || `Select ${label.toLowerCase()}`}
          value={value}
          selectedOptions={value ? [value] : []}
          onOptionSelect={(_, data) => onChange(data.optionValue)}
        >
          {emptyLabel ? <Option value={emptyLabel}>{emptyLabel}</Option> : null}
          {contacts.map((contact) => <Option key={contact.id || contact.name} value={contact.name}>{contact.name}</Option>)}
        </Dropdown>
      </Field>
      {typeof onCreate === "function" ? <Button appearance="secondary" icon={<Add24Regular />} onClick={() => setAdding((current) => !current)}>{adding ? "Close" : `New ${label.toLowerCase()}`}</Button> : null}
    </div>
    {adding && typeof onCreate === "function" ? <div className="quick-add-row">
      <Input autoFocus value={name} onChange={(_, data) => setName(data.value)} placeholder={`${label} name`} onKeyDown={(event) => { if (event.key === "Enter") create(); }} />
      <Button appearance="primary" disabled={!name.trim()} onClick={create}>Add and select</Button>
    </div> : null}
  </div>;
}

function SaleDialog({ open, onOpenChange, products, customers, defaultSeller, onCreateCustomer, onAddProduct, onComplete, lockSeller = false }) {
  const [cart, setCart] = useState([]);
  const [customer, setCustomer] = useState("Walk-in customer");
  const [seller, setSeller] = useState(defaultSeller || "Store staff");
  const [method, setMethod] = useState("Cash");
  const [submitting, setSubmitting] = useState(false);
  useEffect(() => { if (open && defaultSeller) setSeller(defaultSeller); }, [defaultSeller, open]);
  const maxQuantity = (product, saleUnit) => Math.floor(Math.max(0, Number(product.stock) || 0) / itemsPerSaleUnit(product, saleUnit));
  const total = cart.reduce((sum, item) => sum + Number(item.unitPrice || 0) * Number(item.quantity || 0), 0);
  const addProduct = (product) => setCart((current) => {
    const exists = current.find((item) => item.id === product.id);
    if (!exists) return [...current, { ...product, saleUnit: "item", quantity: 1, quantityInItems: 1, unitPrice: priceForSaleUnit(product, "item") }];
    return current.map((item) => {
      if (item.id !== product.id) return item;
      const quantity = Math.min(maxQuantity(item, item.saleUnit), Number(item.quantity || 0) + 1);
      return quantity > 0 ? { ...item, quantity, quantityInItems: quantity * itemsPerSaleUnit(item, item.saleUnit) } : item;
    });
  });
  const changeQuantity = (id, nextQuantity) => setCart((current) => current.map((item) => {
    if (item.id !== id) return item;
    const requested = Math.floor(Number(nextQuantity));
    if (!Number.isFinite(requested)) return item;
    const quantity = Math.min(maxQuantity(item, item.saleUnit), Math.max(1, requested));
    return { ...item, quantity, quantityInItems: quantity * itemsPerSaleUnit(item, item.saleUnit) };
  }));
  const changeSaleUnit = (id, saleUnit) => setCart((current) => current.map((item) => {
    if (item.id !== id || maxQuantity(item, saleUnit) < 1) return item;
    const quantity = Math.min(Math.max(1, Math.floor(itemQuantityForLine(item) / itemsPerSaleUnit(item, saleUnit))), maxQuantity(item, saleUnit));
    return { ...item, saleUnit, quantity, quantityInItems: quantity * itemsPerSaleUnit(item, saleUnit), unitPrice: priceForSaleUnit(item, saleUnit) };
  }));
  const removeLine = (id) => setCart((current) => current.filter((item) => item.id !== id));
  const cartIsValid = cart.length && cart.every((item) => Number.isInteger(Number(item.quantity)) && Number(item.quantity) > 0 && Number(item.quantity) <= maxQuantity(item, item.saleUnit));
  const complete = async () => {
    if (!cartIsValid || !seller.trim() || submitting) return;
    setSubmitting(true);
    try {
      const result = await onComplete({ cart, customer, seller: seller.trim(), method, total });
      if (result === false) return;
      setCart([]);
      setCustomer("Walk-in customer");
      setSeller(defaultSeller || "Store staff");
      setMethod("Cash");
      onOpenChange(false);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={(_, data) => onOpenChange(data.open)}>
      <DialogSurface className="transaction-dialog">
        <DialogBody>
          <DialogTitle action={<Button appearance="subtle" icon={<Dismiss24Regular />} aria-label="Close sale" onClick={() => onOpenChange(false)} />}>Create sales invoice</DialogTitle>
          <DialogContent>
            <div className="pos-layout">
              <div className="pos-products">
                <div className="dialog-intro dialog-intro-action">
                  <div><Text>Select products</Text><span>Tap a product to add it to the invoice.</span></div>
                  {onAddProduct ? <Button appearance="subtle" icon={<Add24Regular />} onClick={onAddProduct}>New product</Button> : null}
                </div>
                <div className="pos-product-list">
                  {products.length ? products.map((product) => (
                    <button className="pos-product" onClick={() => addProduct(product)} key={product.id} disabled={!product.stock}>
                      <span>{product.name.slice(0, 1)}</span>
                      <div><strong>{product.name}</strong><small>{product.stock ? `${stockBreakdown(product)} available` : "Out of stock"}</small></div>
                      <b>{money(priceForSaleUnit(product, "item"))}<small>per item</small></b>
                    </button>
                  )) : <EmptyState icon={Box24Regular} title="No products yet" description={onAddProduct ? "Add a product before creating an invoice." : "Ask the store owner to add products before creating an invoice."} action={onAddProduct ? <Button appearance="primary" icon={<Add24Regular />} onClick={onAddProduct}>Add product</Button> : null} />}
                </div>
              </div>

              <div className="cart-panel">
                <div className="dialog-intro">
                  <Text>Invoice summary</Text>
                  <span>{cart.length ? `${cart.length} product${cart.length === 1 ? "" : "s"} selected` : "No products selected"}</span>
                </div>
                <div className="cart-lines">
                  {cart.length ? cart.map((item) => (
                    <div className="cart-line" key={item.id}>
                      <div className="cart-line-identity"><strong>{item.name}</strong><Text>{money(item.unitPrice)} per {saleUnitLabel(item.saleUnit).toLowerCase()} · {stockBreakdown(item)} available</Text></div>
                      <div className="cart-line-controls">
                        <Dropdown aria-label={`Sale unit for ${item.name}`} value={saleUnitLabel(item.saleUnit)} selectedOptions={[item.saleUnit]} onOptionSelect={(_, data) => changeSaleUnit(item.id, data.optionValue)}>
                          {saleUnitOptions.map(([value, label]) => <Option key={value} value={value} disabled={maxQuantity(item, value) < 1}>{label} ({maxQuantity(item, value)} available)</Option>)}
                        </Dropdown>
                        <div className="quantity-control">
                          <Button appearance="subtle" aria-label={`Remove one ${saleUnitLabel(item.saleUnit).toLowerCase()} of ${item.name}`} onClick={() => changeQuantity(item.id, Number(item.quantity) - 1)} disabled={Number(item.quantity) <= 1}>&minus;</Button>
                          <Input aria-label={`Quantity of ${saleUnitLabel(item.saleUnit).toLowerCase()} for ${item.name}`} type="number" inputMode="numeric" min="1" max={maxQuantity(item, item.saleUnit)} value={String(item.quantity)} onChange={(_, data) => changeQuantity(item.id, data.value)} />
                          <Button appearance="subtle" aria-label={`Add one ${saleUnitLabel(item.saleUnit).toLowerCase()} of ${item.name}`} onClick={() => changeQuantity(item.id, Number(item.quantity) + 1)} disabled={Number(item.quantity) >= maxQuantity(item, item.saleUnit)}>+</Button>
                        </div>
                      </div>
                      <strong className="cart-line-total">{money(item.unitPrice * item.quantity)}</strong>
                      <Button className="cart-line-remove" appearance="subtle" icon={<Dismiss24Regular />} aria-label={`Remove ${item.name} from the invoice`} onClick={() => removeLine(item.id)} />
                    </div>
                  )) : <EmptyState icon={Cart24Regular} title="Invoice is empty" description="Select a product to begin." />}
                </div>
                <div className="invoice-fields">
                  {lockSeller ? <Field label="Customer"><Input value={customer} onChange={(_, data) => setCustomer(data.value)} placeholder="Walk-in customer" /></Field> : <QuickPartyPicker label="Customer" type="Customer" contacts={customers} value={customer} onChange={setCustomer} onCreate={onCreateCustomer} emptyLabel="Walk-in customer" />}
                  <Field label="Sold by" required>
                    <Input value={seller} disabled={lockSeller} onChange={(_, data) => setSeller(data.value)} />
                  </Field>
                  <Field label="Payment">
                    <Dropdown value={paymentLabel(method)} selectedOptions={[method]} onOptionSelect={(_, data) => setMethod(data.optionValue)}>
                      {paymentOptions.map(([value, label]) => <Option key={value} value={value}>{label}</Option>)}
                    </Dropdown>
                  </Field>
                </div>
                <div className="cart-total"><span>Invoice total</span><strong>{money(total)}</strong></div>
              </div>
            </div>
          </DialogContent>
          <DialogActions>
            <Button appearance="secondary" disabled={submitting} onClick={() => onOpenChange(false)}>Cancel</Button>
            <Button appearance="primary" disabled={!cartIsValid || !seller.trim() || submitting} onClick={complete}>{submitting ? "Posting invoice" : "Post invoice"}</Button>
          </DialogActions>
        </DialogBody>
      </DialogSurface>
    </Dialog>
  );
}

function SaleEditDialog({ open, onOpenChange, products, customers, sale, onCreateCustomer, onUpdate }) {
  const [cart, setCart] = useState([]);
  const [customer, setCustomer] = useState("Walk-in customer");
  const [seller, setSeller] = useState("Store staff");
  const [method, setMethod] = useState("Cash");
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (open && sale) {
      setCart((sale.items || []).map((item) => ({
        ...item,
        id: item.productId || item.id,
        stock: products.find((p) => p.id === (item.productId || item.id))?.stock || 0,
      })));
      setCustomer(sale.customer || "Walk-in customer");
      setSeller(sale.seller || "Store staff");
      const matchedMethod = (paymentOptions.find(([value]) => value === sale.method) || ["Cash"])[0];
      setMethod(matchedMethod);
    }
  }, [open, sale, products]);

  const maxQuantity = (product, saleUnit) => Math.floor(Math.max(0, Number(product.stock || products.find((p) => p.id === product.id)?.stock || 0) || 0) / itemsPerSaleUnit(product, saleUnit));
  const total = cart.reduce((sum, item) => sum + Number(item.unitPrice || 0) * Number(item.quantity || 0), 0);
  const addProduct = (product) => setCart((current) => {
    const exists = current.find((item) => item.id === product.id);
    if (!exists) return [...current, { ...product, saleUnit: "item", quantity: 1, quantityInItems: 1, unitPrice: priceForSaleUnit(product, "item") }];
    return current.map((item) => {
      if (item.id !== product.id) return item;
      const quantity = Math.min(maxQuantity(item, item.saleUnit), Number(item.quantity || 0) + 1);
      return quantity > 0 ? { ...item, quantity, quantityInItems: quantity * itemsPerSaleUnit(item, item.saleUnit) } : item;
    });
  });
  const changeQuantity = (id, nextQuantity) => setCart((current) => current.map((item) => {
    if (item.id !== id) return item;
    const requested = Math.floor(Number(nextQuantity));
    if (!Number.isFinite(requested)) return item;
    const quantity = Math.min(maxQuantity(item, item.saleUnit), Math.max(1, requested));
    return { ...item, quantity, quantityInItems: quantity * itemsPerSaleUnit(item, item.saleUnit) };
  }));
  const changeSaleUnit = (id, saleUnit) => setCart((current) => current.map((item) => {
    if (item.id !== id || maxQuantity(item, saleUnit) < 1) return item;
    const quantity = Math.min(Math.max(1, Math.floor(itemQuantityForLine(item) / itemsPerSaleUnit(item, saleUnit))), maxQuantity(item, saleUnit));
    return { ...item, saleUnit, quantity, quantityInItems: quantity * itemsPerSaleUnit(item, item.saleUnit), unitPrice: priceForSaleUnit(item, saleUnit) };
  }));
  const removeLine = (id) => setCart((current) => current.filter((item) => item.id !== id));
  const cartIsValid = cart.length && cart.every((item) => Number.isInteger(Number(item.quantity)) && Number(item.quantity) > 0);
  const complete = async () => {
    if (!cartIsValid || !seller.trim() || submitting) return;
    setSubmitting(true);
    try {
      const result = await onUpdate({ cart, customer, seller: seller.trim(), method, total });
      if (result === false) return;
      onOpenChange(false);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={(_, data) => onOpenChange(data.open)}>
      <DialogSurface className="transaction-dialog">
        <DialogBody>
          <DialogTitle action={<Button appearance="subtle" icon={<Dismiss24Regular />} aria-label="Close sale edit" onClick={() => onOpenChange(false)} />}>Edit sales invoice</DialogTitle>
          <DialogContent>
            <div className="pos-layout">
              <div className="pos-products">
                <div className="dialog-intro dialog-intro-action">
                  <div><Text>Select products</Text><span>Tap a product to add it to the invoice.</span></div>
                </div>
                <div className="pos-product-list">
                  {products.length ? products.map((product) => (
                    <button className="pos-product" onClick={() => addProduct(product)} key={product.id} disabled={!product.stock}>
                      <span>{product.name.slice(0, 1)}</span>
                      <div><strong>{product.name}</strong><small>{product.stock ? `${stockBreakdown(product)} available` : "Out of stock"}</small></div>
                      <b>{money(priceForSaleUnit(product, "item"))}<small>per item</small></b>
                    </button>
                  )) : <EmptyState icon={Box24Regular} title="No products yet" description="Ask the store owner to add products." />}
                </div>
              </div>

              <div className="cart-panel">
                <div className="dialog-intro">
                  <Text>Invoice summary</Text>
                  <span>{cart.length ? `${cart.length} product${cart.length === 1 ? "" : "s"} selected` : "No products selected"}</span>
                </div>
                <div className="cart-lines">
                  {cart.length ? cart.map((item) => (
                    <div className="cart-line" key={item.id}>
                      <div className="cart-line-identity"><strong>{item.name}</strong><Text>{money(item.unitPrice)} per {saleUnitLabel(item.saleUnit).toLowerCase()} · {stockBreakdown(products.find((p) => p.id === item.id) || item)} available</Text></div>
                      <div className="cart-line-controls">
                        <Dropdown aria-label={`Sale unit for ${item.name}`} value={saleUnitLabel(item.saleUnit)} selectedOptions={[item.saleUnit]} onOptionSelect={(_, data) => changeSaleUnit(item.id, data.optionValue)}>
                          {saleUnitOptions.map(([value, label]) => <Option key={value} value={value}>{label} ({maxQuantity(item, value)} available)</Option>)}
                        </Dropdown>
                        <div className="quantity-control">
                          <Button appearance="subtle" aria-label={`Remove one ${saleUnitLabel(item.saleUnit).toLowerCase()} of ${item.name}`} onClick={() => changeQuantity(item.id, Number(item.quantity) - 1)} disabled={Number(item.quantity) <= 1}>&minus;</Button>
                          <Input aria-label={`Quantity of ${saleUnitLabel(item.saleUnit).toLowerCase()} for ${item.name}`} type="number" inputMode="numeric" min="1" value={String(item.quantity)} onChange={(_, data) => changeQuantity(item.id, data.value)} />
                          <Button appearance="subtle" aria-label={`Add one ${saleUnitLabel(item.saleUnit).toLowerCase()} of ${item.name}`} onClick={() => changeQuantity(item.id, Number(item.quantity) + 1)}>+</Button>
                        </div>
                      </div>
                      <strong className="cart-line-total">{money(item.unitPrice * item.quantity)}</strong>
                      <Button className="cart-line-remove" appearance="subtle" icon={<Dismiss24Regular />} aria-label={`Remove ${item.name} from the invoice`} onClick={() => removeLine(item.id)} />
                    </div>
                  )) : <EmptyState icon={Cart24Regular} title="Invoice is empty" description="Select a product to begin." />}
                </div>
                <div className="invoice-fields">
                  <QuickPartyPicker label="Customer" type="Customer" contacts={customers} value={customer} onChange={setCustomer} onCreate={onCreateCustomer} emptyLabel="Walk-in customer" />
                  <Field label="Sold by" required>
                    <Input value={seller} onChange={(_, data) => setSeller(data.value)} />
                  </Field>
                  <Field label="Payment">
                    <Dropdown value={paymentLabel(method)} selectedOptions={[method]} onOptionSelect={(_, data) => setMethod(data.optionValue)}>
                      {paymentOptions.map(([value, label]) => <Option key={value} value={value}>{label}</Option>)}
                    </Dropdown>
                  </Field>
                </div>
                <div className="cart-total"><span>Invoice total</span><strong>{money(total)}</strong></div>
              </div>
            </div>
          </DialogContent>
          <DialogActions>
            <Button appearance="secondary" disabled={submitting} onClick={() => onOpenChange(false)}>Cancel</Button>
            <Button appearance="primary" disabled={!cartIsValid || !seller.trim() || submitting} onClick={complete}>{submitting ? "Saving changes" : "Save changes"}</Button>
          </DialogActions>
        </DialogBody>
      </DialogSurface>
    </Dialog>
  );
}

function InvoiceDialog({ invoice, business, busy, onOpenChange, onPrint, onDownload, onEdit, onDelete }) {
  if (!invoice) return null;
  const lines = invoiceLines(invoice);
  return <Dialog open={Boolean(invoice)} onOpenChange={(_, data) => { if (!data.open) onOpenChange(); }}><DialogSurface className="invoice-dialog"><DialogBody><DialogTitle action={<Button appearance="subtle" icon={<Dismiss24Regular />} aria-label="Close invoice" onClick={onOpenChange} />}>Sales invoice {invoice.id}</DialogTitle><DialogContent><article className="invoice-paper"><header className="invoice-head"><div><span className="invoice-brand">{business}</span><Text>Sales invoice</Text></div><div><strong>{invoice.id}</strong><Text>{invoice.date || invoice.createdAt || "Recorded sale"}</Text></div></header><section className="invoice-meta"><div><Text>Customer</Text><strong>{invoice.customer || "Walk-in customer"}</strong></div><div><Text>Sold by</Text><strong>{invoice.seller || "Store staff"}</strong></div><div><Text>Payment</Text><strong>{invoice.method || "Not recorded"}</strong></div><div><Text>Status</Text><Badge appearance="tint" color={statusColor(invoice.status)}>{invoice.status || "Paid"}</Badge></div></section><div className="invoice-table"><div className="invoice-table-head"><Text>#</Text><Text>Product</Text><Text>Quantity &amp; unit</Text><Text>Total</Text></div>{lines.map((line, index) => <div className="invoice-line" key={line.id || `${line.name}-${index}`}><Text className="invoice-line-number">{index + 1}</Text><div className="invoice-product-cell"><strong>{line.name || "Product"}</strong><Text>{productPackFormula(line)}</Text></div><Text className="invoice-line-quantity">{lineQuantityLabel(line)}</Text><strong>{money(line.lineTotal)}</strong></div>)}</div><footer className="invoice-total"><span>Invoice total</span><strong>{money(invoice.amount)}</strong></footer></article></DialogContent><DialogActions className="invoice-dialog-actions">{onDelete ? <Button className="danger-button" appearance="secondary" icon={<Delete20Regular />} onClick={onDelete}>Delete</Button> : null}{onEdit ? <Button appearance="secondary" icon={<Edit20Regular />} onClick={onEdit}>Edit</Button> : null}<Button appearance="secondary" icon={<Print20Regular />} onClick={onPrint}>Print</Button><Button appearance="primary" icon={<ArrowDownload20Regular />} disabled={busy} onClick={onDownload}>{busy ? "Creating PDF" : "Download PDF"}</Button></DialogActions></DialogBody></DialogSurface></Dialog>;
}

function ProductDialog({ open, product, onOpenChange, suppliers, onCreateSupplier, onSave, defaultSupplier = "Not assigned", page = false }) {
  const [form, setForm] = useState(emptyProductForm);
  const [attempted, setAttempted] = useState(false);
  const isEditing = Boolean(product);
  useEffect(() => {
    if (!open) return;
    const normalized = product ? normalizeProduct(product) : null;
    setForm(normalized ? {
      name: normalized.name || "",
      sku: normalized.sku === "No SKU" ? "" : normalized.sku || "",
      category: normalized.category || "General",
      piecesPerCarton: String(normalized.piecesPerCarton),
      itemsPerPiece: String(normalized.itemsPerPiece),
      cartonPrice: String(normalized.cartonPrice),
      retailCartonPrice: String(normalized.retailCartonPrice),
      cost: normalized.cost ? String(Number(normalized.cost) * normalized.itemsPerPiece) : "",
      stock: String(stockCartons(normalized)),
      reorder: String(stockCartons({ ...normalized, stock: normalized.reorder })),
      supplier: normalized.supplier || defaultSupplier,
    } : { ...emptyProductForm, supplier: defaultSupplier === "Not assigned" ? "" : defaultSupplier });
    setAttempted(false);
  }, [defaultSupplier, open, product]);
  // Editing means reviewing every detail, so optional inventory fields start open there.
  const [showDetails, setShowDetails] = useState(false);
  useEffect(() => { if (open) setShowDetails(Boolean(product)); }, [open, product]);

  const change = (key, value) => setForm((current) => ({ ...current, [key]: value }));
  const validPrice = (value) => value !== "" && Number.isInteger(Number(value)) && Number(value) > 0;
  const validPackageSize = (value) => Number.isInteger(Number(value)) && Number(value) >= 1;
  const validOptionalWhole = (value) => value === "" || (Number.isInteger(Number(value)) && Number(value) >= 0);
  const validOptionalMoney = (value) => value === "" || (Number.isInteger(Number(value)) && Number(value) >= 0);
  const retailCoversWholesale = validPrice(form.cartonPrice) && validPrice(form.retailCartonPrice) && Number(form.retailCartonPrice) >= Number(form.cartonPrice);
  const previewPrices = productSalePrices({
    piecesPerCarton: form.piecesPerCarton,
    itemsPerPiece: form.itemsPerPiece,
    cartonPrice: form.cartonPrice,
    retailCartonPrice: form.retailCartonPrice,
  });
  const hasSelectedSupplier = Boolean(form.supplier.trim() && form.supplier !== "Not assigned");
  const canSave = Boolean(form.name.trim())
    && (isEditing || hasSelectedSupplier)
    && validPackageSize(form.piecesPerCarton)
    && validPackageSize(form.itemsPerPiece)
    && validPrice(form.cartonPrice)
    && validPrice(form.retailCartonPrice)
    && retailCoversWholesale
    && validOptionalWhole(form.stock)
    && validOptionalWhole(form.reorder)
    && validOptionalMoney(form.cost);
  const submit = () => {
    if (!canSave) { setAttempted(true); return; }
    const normalized = product ? normalizeProduct(product) : null;
    const unchangedPackaging = Boolean(normalized && Number(form.piecesPerCarton) === normalized.piecesPerCarton && Number(form.itemsPerPiece) === normalized.itemsPerPiece);
    const unchangedStock = Boolean(unchangedPackaging && normalized && Number(form.stock) === stockCartons(normalized));
    const unchangedReorder = Boolean(unchangedPackaging && normalized && Number(form.reorder) === stockCartons({ ...normalized, stock: normalized.reorder }));
    const prices = productSalePrices({
      piecesPerCarton: form.piecesPerCarton,
      itemsPerPiece: form.itemsPerPiece,
      cartonPrice: form.cartonPrice,
      retailCartonPrice: form.retailCartonPrice,
    });
    const itemCost = form.cost === "" ? prices.retailItemPrice : Math.ceil(Number(form.cost) / Math.max(1, wholeNumber(form.itemsPerPiece)));
    onSave({
      id: product?.id || `p-${Date.now()}`,
      name: form.name.trim(),
      sku: form.sku.trim() || "No SKU",
      category: form.category,
      unit: "items",
      piecesPerCarton: wholeNumber(form.piecesPerCarton),
      itemsPerPiece: wholeNumber(form.itemsPerPiece),
      cartonPrice: prices.wholesaleCartonPrice,
      wholesaleCartonPrice: prices.wholesaleCartonPrice,
      retailCartonPrice: prices.retailCartonPrice,
      wholesalePiecePrice: prices.wholesalePiecePrice,
      wholesaleItemPrice: prices.wholesaleItemPrice,
      piecePrice: prices.retailPiecePrice,
      itemPrice: prices.retailItemPrice,
      // Keep this alias for legacy workspace records and any integrations that still read price.
      price: prices.retailItemPrice,
      cost: itemCost,
      stock: unchangedStock ? normalized.stock : Math.max(0, Math.floor(Number(form.stock || 0))) * wholeNumber(form.piecesPerCarton) * wholeNumber(form.itemsPerPiece),
      reorder: unchangedReorder ? normalized.reorder : Math.max(0, Math.floor(Number(form.reorder || 0))) * wholeNumber(form.piecesPerCarton) * wholeNumber(form.itemsPerPiece),
      supplier: form.supplier,
    });
    setForm(emptyProductForm);
    onOpenChange(false);
  };

  return (
    <Dialog open={open} onOpenChange={(_, data) => onOpenChange(data.open)}>
      <DialogSurface className={page ? "form-dialog route-form-dialog" : "form-dialog"}>
        <DialogBody>
          <EntryDialogTitle page={page} title={isEditing ? "Edit product" : "Add product"} backLabel="Back to inventory" closeLabel="Close product dialog" onClose={() => onOpenChange(false)} />
          <DialogContent>
            <Text className="dialog-helper">
              {isEditing
                ? "Update the packaged stock count and product details. Inventory calculations handle the pieces inside each carton automatically."
                : "Start by choosing the supplier. Then add the product name and packaging so it appears in the right place in your inventory tree."}
            </Text>

            <section className="product-supplier-field" aria-labelledby="product-supplier-step-title">
              <div className="product-supplier-heading">
                <Text id="product-supplier-step-title" weight="semibold">{isEditing ? "Supplier" : "1. Select a supplier"}</Text>
                {!isEditing ? <Text>Which supplier do you want to select? You can add a new supplier here if needed.</Text> : null}
              </div>
              <QuickPartyPicker
                label={isEditing ? "Supplier" : "Which supplier do you want to select?"}
                type="Supplier"
                contacts={suppliers}
                value={form.supplier}
                onChange={(value) => change("supplier", value)}
                onCreate={onCreateSupplier}
                emptyLabel={isEditing ? "Not assigned" : undefined}
                placeholder="Choose a supplier"
                required={!isEditing}
                validationState={attempted && !isEditing && !hasSelectedSupplier ? "error" : "none"}
                validationMessage={attempted && !isEditing && !hasSelectedSupplier ? "Select a supplier before saving this product." : undefined}
              />
            </section>

            <div className="form-grid">
              <Field className="full-field" label={isEditing ? "Product name" : "2. Add the product name"} required validationState={attempted && !form.name.trim() ? "error" : "none"} validationMessage={attempted && !form.name.trim() ? "Enter a product name." : undefined}>
                <Input autoFocus value={form.name} maxLength={100} onChange={(_, data) => change("name", data.value)} placeholder="e.g. Basmati Rice" />
              </Field>
              <Field className="full-field" label={isEditing ? "Stock on hand (cartons)" : "Opening stock (cartons)"} hint="Enter a whole number of cartons currently in the store." validationState={attempted && !validOptionalWhole(form.stock) ? "error" : "none"} validationMessage={attempted && !validOptionalWhole(form.stock) ? "Use a whole number of cartons, zero or higher." : undefined}>
                <Input type="number" inputMode="numeric" min="0" step="1" value={form.stock} onChange={(_, data) => change("stock", data.value)} placeholder="0" />
              </Field>
            </div>

            <section className="package-pricing">
              <div className="package-pricing-heading"><Text weight="semibold">Packaging and selling prices</Text><Text>Enter the two carton prices. Piece and item prices are calculated automatically and rounded up to whole rupees.</Text></div>
              <div className="form-grid package-pricing-grid">
                <Field label="Pieces in one carton" required validationState={attempted && !validPackageSize(form.piecesPerCarton) ? "error" : "none"} validationMessage={attempted && !validPackageSize(form.piecesPerCarton) ? "Enter at least 1 whole piece." : undefined}>
                  <Input type="number" inputMode="numeric" min="1" step="1" value={form.piecesPerCarton} onChange={(_, data) => change("piecesPerCarton", data.value)} />
                </Field>
                <Field label="Items in one piece" required hint="For example, a piece can contain 12 individual items." validationState={attempted && !validPackageSize(form.itemsPerPiece) ? "error" : "none"} validationMessage={attempted && !validPackageSize(form.itemsPerPiece) ? "Enter at least 1 whole item." : undefined}>
                  <Input type="number" inputMode="numeric" min="1" step="1" value={form.itemsPerPiece} onChange={(_, data) => change("itemsPerPiece", data.value)} />
                </Field>
                <Field label="What's the wholesale price of one carton? (PKR)" required validationState={attempted && !validPrice(form.cartonPrice) ? "error" : "none"} validationMessage={attempted && !validPrice(form.cartonPrice) ? "Enter a whole-rupee price above zero." : undefined}>
                  <Input type="number" inputMode="numeric" min="1" step="1" value={form.cartonPrice} onChange={(_, data) => change("cartonPrice", data.value)} placeholder="0" />
                </Field>
                <Field label="What's the retail price of one carton? (PKR)" required validationState={attempted && (!validPrice(form.retailCartonPrice) || !retailCoversWholesale) ? "error" : "none"} validationMessage={attempted && !validPrice(form.retailCartonPrice) ? "Enter a whole-rupee price above zero." : attempted && !retailCoversWholesale ? "Retail carton price cannot be lower than wholesale." : undefined}>
                  <Input type="number" inputMode="numeric" min="1" step="1" value={form.retailCartonPrice} onChange={(_, data) => change("retailCartonPrice", data.value)} placeholder="0" />
                </Field>
              </div>
              <div className="derived-price-grid" aria-label="Automatically calculated selling prices">
                <div><Text>Wholesale</Text><strong>{money(previewPrices.wholesaleCartonPrice)} / carton</strong><span>{money(previewPrices.wholesalePiecePrice)} / piece · {money(previewPrices.wholesaleItemPrice)} / item</span></div>
                <div><Text>Retail</Text><strong>{money(previewPrices.retailCartonPrice)} / carton</strong><span>{money(previewPrices.retailPiecePrice)} / piece · {money(previewPrices.retailItemPrice)} / item</span></div>
              </div>
              <Text className="package-pricing-note">1 carton = {wholeNumber(form.piecesPerCarton)} pieces · 1 piece = {wholeNumber(form.itemsPerPiece)} item{wholeNumber(form.itemsPerPiece) === 1 ? "" : "s"}. Cartons sell at wholesale; pieces and items use retail unless wholesale or half-retail is selected during a sale.</Text>
            </section>

            <button type="button" className={showDetails ? "details-toggle open" : "details-toggle"} onClick={() => setShowDetails((current) => !current)} aria-expanded={showDetails}>
              <ChevronDown16Regular />
              <span>{showDetails ? "Hide extra details" : "Add item cost, stock alert, and SKU"}</span>
            </button>

            {showDetails ? (
              <div className="form-grid details-grid">
                <Field label="Purchase cost per piece (PKR)" hint="Optional. The app converts this to an item cost for valuation." validationState={validOptionalMoney(form.cost) ? "none" : "error"} validationMessage={validOptionalMoney(form.cost) ? undefined : "Use a number that is zero or higher."}>
                  <Input type="number" inputMode="numeric" min="0" step="1" value={form.cost} onChange={(_, data) => change("cost", data.value)} placeholder={String(previewPrices.wholesalePiecePrice || 0)} />
                </Field>
                <Field label="Low-stock alert at (cartons)" hint="Warn me when packaged stock drops to this." validationState={validOptionalWhole(form.reorder) ? "none" : "error"} validationMessage={validOptionalWhole(form.reorder) ? undefined : "Use a whole number of cartons, zero or higher."}>
                  <Input type="number" inputMode="numeric" min="0" step="1" value={form.reorder} onChange={(_, data) => change("reorder", data.value)} placeholder="0" />
                </Field>
                <Field label="Category">
                  <Dropdown value={form.category} selectedOptions={[form.category]} onOptionSelect={(_, data) => change("category", data.optionValue)}>
                    <Option value="General">General</Option>
                    <Option value="Stock item">Stock item</Option>
                    <Option value="Service">Service</Option>
                  </Dropdown>
                </Field>
                <Field className="full-field" label="SKU or barcode">
                  <Input value={form.sku} maxLength={64} onChange={(_, data) => change("sku", data.value)} placeholder="Optional" />
                </Field>
              </div>
            ) : null}
          </DialogContent>
          <DialogActions>
            <Button appearance="secondary" onClick={() => onOpenChange(false)}>Cancel</Button>
            <Button appearance="primary" onClick={submit}>{isEditing ? "Save changes" : "Save product"}</Button>
          </DialogActions>
        </DialogBody>
      </DialogSurface>
    </Dialog>
  );
}

function ConfirmDeleteDialog({ target, onOpenChange, onConfirm }) {
  const isSalesperson = target?.kind === "salesperson";
  const isSale = target?.kind === "sale";
  const noun = isSale ? "sale" : isSalesperson ? "salesperson" : target?.kind === "contact" ? "contact" : "product";
  const consequence = isSale
    ? "This invoice will be voided. Stock quantities will be restored and it will no longer count toward sales totals."
    : isSalesperson
    ? target?.item?.status === "invited"
      ? "The pending email invitation will be revoked. They will not be able to join this business with that invitation."
      : "Their access is removed immediately. Historical invoices remain available to the owner for reporting."
    : target?.kind === "contact"
    ? "You will no longer be able to pick them while recording a sale or a purchase. Invoices and ledger entries already recorded stay exactly as they are."
    : "It will no longer appear in the sale and purchase selectors. Invoices and ledger entries already recorded stay exactly as they are.";
  return (
    <Dialog open={Boolean(target)} onOpenChange={(_, data) => { if (!data.open) onOpenChange(); }}>
      <DialogSurface className="confirm-dialog">
        <DialogBody>
          <DialogTitle action={<Button appearance="subtle" icon={<Dismiss24Regular />} aria-label="Close delete confirmation" onClick={onOpenChange} />}>
            {isSale ? "Void this sale?" : `Delete this ${noun}?`}
          </DialogTitle>
          <DialogContent>
            <div className="delete-warning">
              <Warning24Regular />
              <div>
                <strong>{isSale ? target?.item?.id : target?.item?.full_name || target?.item?.name || target?.item?.email}</strong>
                <Text>{consequence}</Text>
              </div>
            </div>
          </DialogContent>
          <DialogActions>
            <Button appearance="secondary" onClick={onOpenChange}>Keep {noun}</Button>
            <Button className="danger-button" appearance="primary" icon={<Delete20Regular />} onClick={onConfirm}>{isSale ? "Void invoice" : isSalesperson ? target?.item?.status === "invited" ? "Revoke invitation" : "Remove access" : `Delete ${noun}`}</Button>
          </DialogActions>
        </DialogBody>
      </DialogSurface>
    </Dialog>
  );
}

function ExpenseDialog({ open, onOpenChange, onAdd, page = false }) {
  const [name, setName] = useState("");
  const [amount, setAmount] = useState("");
  const [method, setMethod] = useState("Cash");
  const [note, setNote] = useState("");
  useEffect(() => {
    if (!open) return;
    setName("");
    setAmount("");
    setMethod("Cash");
    setNote("");
  }, [open]);
  const canSave = Boolean(name.trim()) && amount !== "" && Number(amount) > 0;
  const submit = () => {
    if (!canSave) return;
    onAdd({ name: name.trim(), amount: Number(amount), method, note: note.trim() });
    setName(""); setAmount(""); setMethod("Cash"); setNote("");
    onOpenChange(false);
  };
  return (
    <Dialog open={open} onOpenChange={(_, data) => onOpenChange(data.open)}>
      <DialogSurface className={page ? "form-dialog route-form-dialog" : "form-dialog"}>
        <DialogBody>
          <EntryDialogTitle page={page} title="Record an expense" backLabel="Back to accounting" closeLabel="Close expense dialog" onClose={() => onOpenChange(false)} />
          <DialogContent>
            <Text className="dialog-helper">Money that left the business. It posts to the ledger straight away.</Text>
            <div className="form-grid">
              <Field className="full-field" label="What was it for" required>
                <Input autoFocus value={name} maxLength={120} onChange={(_, data) => setName(data.value)} placeholder="e.g. Shop electricity" />
              </Field>
              <Field label="Amount (PKR)" required validationState={amount !== "" && Number(amount) <= 0 ? "error" : "none"} validationMessage={amount !== "" && Number(amount) <= 0 ? "Enter an amount above zero." : undefined}>
                <Input type="number" inputMode="decimal" min="0.01" step="0.01" value={amount} onChange={(_, data) => setAmount(data.value)} placeholder="0" />
              </Field>
              <Field label="Paid from">
                <Dropdown value={method} selectedOptions={[method]} onOptionSelect={(_, data) => setMethod(data.optionValue)}>
                  <Option value="Cash">Cash</Option>
                  <Option value="Bank">Bank</Option>
                </Dropdown>
              </Field>
              <Field className="full-field" label="Notes">
                <Textarea value={note} maxLength={300} onChange={(_, data) => setNote(data.value)} placeholder="Optional note" />
              </Field>
            </div>
          </DialogContent>
          <DialogActions>
            <Button appearance="secondary" onClick={() => onOpenChange(false)}>Cancel</Button>
            <Button appearance="primary" disabled={!canSave} onClick={submit}>Post expense</Button>
          </DialogActions>
        </DialogBody>
      </DialogSurface>
    </Dialog>
  );
}

function ContactDialog({ open, defaultType, contact, onOpenChange, onSave, page = false }) {
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [type, setType] = useState(defaultType || "Customer");
  const [balance, setBalance] = useState("");
  const isEditing = Boolean(contact);

  useEffect(() => {
    if (!open) return;
    setName(contact?.name || "");
    setPhone(contact?.phone && contact.phone !== "No phone added" ? contact.phone : "");
    setType(contact?.type || defaultType || "Customer");
    setBalance(contact?.balance ? String(contact.balance) : "");
  }, [contact, defaultType, open]);

  const label = type === "Both" ? "contact" : type.toLowerCase();
  const typeLabel = { Customer: "Customer", Supplier: "Supplier", Both: "Customer and supplier" }[type] || type;
  const validBalance = balance === "" || Number.isFinite(Number(balance));
  const submit = () => {
    if (!name.trim() || !validBalance) return;
    const result = onSave({ id: contact?.id || `c-${Date.now()}`, name: name.trim(), phone: phone.trim() || "No phone added", type, balance: Number(balance || 0) }, contact);
    if (result?.ok === false) return;
    onOpenChange(false);
  };

  return (
    <Dialog open={open} onOpenChange={(_, data) => onOpenChange(data.open)}>
      <DialogSurface className={page ? "form-dialog route-form-dialog" : "form-dialog"}>
        <DialogBody>
          <EntryDialogTitle page={page} title={isEditing ? `Edit ${label}` : `Add ${label}`} backLabel="Back to contacts" closeLabel="Close contact dialog" onClose={() => onOpenChange(false)} />
          <DialogContent>
            <Text className="dialog-helper">A name is enough to start. Phone and opening balance are optional.</Text>
            <div className="form-grid">
              <Field className="full-field" label="Name" required>
                <Input autoFocus value={name} maxLength={100} onChange={(_, data) => setName(data.value)} placeholder={`Enter ${label} name`} />
              </Field>
              <Field label="Contact type">
                <Dropdown value={typeLabel} selectedOptions={[type]} onOptionSelect={(_, data) => setType(data.optionValue)}>
                  <Option value="Customer">Customer</Option>
                  <Option value="Supplier">Supplier</Option>
                  <Option value="Both">Customer and supplier</Option>
                </Dropdown>
              </Field>
              <Field label="Phone">
                <Input type="tel" inputMode="tel" value={phone} maxLength={32} onChange={(_, data) => setPhone(data.value)} placeholder="Optional" />
              </Field>
              <Field className="full-field" label={isEditing ? "Balance (PKR)" : "Opening balance (PKR)"} hint="Positive means they owe you. Use a minus sign when you owe them." validationState={validBalance ? "none" : "error"} validationMessage={validBalance ? undefined : "Enter a valid amount or leave this blank."}>
                <Input type="number" inputMode="decimal" value={balance} onChange={(_, data) => setBalance(data.value)} placeholder="0" />
              </Field>
            </div>
          </DialogContent>
          <DialogActions>
            <Button appearance="secondary" onClick={() => onOpenChange(false)}>Cancel</Button>
            <Button appearance="primary" disabled={!name.trim() || !validBalance} onClick={submit}>{isEditing ? "Save changes" : `Save ${label}`}</Button>
          </DialogActions>
        </DialogBody>
      </DialogSurface>
    </Dialog>
  );
}

function JournalDialog({ open, onOpenChange, onAdd, page = false }) {
  const [memo, setMemo] = useState("");
  const [amount, setAmount] = useState("");
  const [debit, setDebit] = useState("Operating Expenses");
  const [credit, setCredit] = useState("Cash on Hand");
  useEffect(() => {
    if (!open) return;
    setMemo("");
    setAmount("");
    setDebit("Operating Expenses");
    setCredit("Cash on Hand");
  }, [open]);
  const canSave = Boolean(memo.trim()) && amount !== "" && Number(amount) > 0 && debit !== credit;
  const submit = () => {
    if (!canSave) return;
    onAdd({ memo: memo.trim(), amount: Number(amount), debit, credit });
    setMemo(""); setAmount(""); setDebit("Operating Expenses"); setCredit("Cash on Hand");
    onOpenChange(false);
  };
  return (
    <Dialog open={open} onOpenChange={(_, data) => onOpenChange(data.open)}>
      <DialogSurface className={page ? "form-dialog route-form-dialog" : "form-dialog"}>
        <DialogBody>
          <EntryDialogTitle page={page} title="Manual journal entry" backLabel="Back to accounting" closeLabel="Close journal dialog" onClose={() => onOpenChange(false)} />
          <DialogContent>
            <Text className="dialog-helper">The same amount is debited from one account and credited to another, so the books stay balanced.</Text>
            <div className="form-grid">
              <Field className="full-field" label="Memo" required>
                <Input autoFocus value={memo} maxLength={180} onChange={(_, data) => setMemo(data.value)} placeholder="Reason for this entry" />
              </Field>
              <Field label="Debit account">
                <Dropdown value={debit} selectedOptions={[debit]} onOptionSelect={(_, data) => setDebit(data.optionValue)}>
                  {["Cash on Hand", "Bank Account", "Operating Expenses", "Accounts Receivable"].map((account) => <Option key={account} value={account}>{account}</Option>)}
                </Dropdown>
              </Field>
              <Field label="Credit account" validationState={debit === credit ? "warning" : "none"} validationMessage={debit === credit ? "Pick a different account" : undefined}>
                <Dropdown value={credit} selectedOptions={[credit]} onOptionSelect={(_, data) => setCredit(data.optionValue)}>
                  {["Cash on Hand", "Bank Account", "Accounts Payable", "Owner Equity"].map((account) => <Option key={account} value={account}>{account}</Option>)}
                </Dropdown>
              </Field>
              <Field className="full-field" label="Balanced amount (PKR)" required validationState={amount !== "" && Number(amount) <= 0 ? "error" : "none"} validationMessage={amount !== "" && Number(amount) <= 0 ? "Enter an amount above zero." : undefined}>
                <Input type="number" inputMode="decimal" min="0.01" step="0.01" value={amount} onChange={(_, data) => setAmount(data.value)} placeholder="0" />
              </Field>
            </div>
          </DialogContent>
          <DialogActions>
            <Button appearance="secondary" onClick={() => onOpenChange(false)}>Cancel</Button>
            <Button appearance="primary" disabled={!canSave} onClick={submit}>Post balanced entry</Button>
          </DialogActions>
        </DialogBody>
      </DialogSurface>
    </Dialog>
  );
}

function PurchaseDialog({ open, onOpenChange, products, suppliers, onCreateSupplier, onAddProduct, onComplete }) {
  const [supplier, setSupplier] = useState("");
  const [productId, setProductId] = useState("");
  const [purchaseUnit, setPurchaseUnit] = useState("carton");
  const [quantity, setQuantity] = useState(1);
  const [cost, setCost] = useState(0);
  const [status, setStatus] = useState("Due");
  const product = products.find((item) => item.id === productId);
  const itemsReceived = product ? Number(quantity) * itemsPerSaleUnit(product, purchaseUnit) : 0;
  const total = quantity * cost;
  const defaultCostForUnit = (selected, unit) => Math.ceil(unitCost(selected) * itemsPerSaleUnit(selected, unit));
  const chooseProduct = (id) => {
    const selected = products.find((item) => item.id === id);
    setProductId(id);
    if (selected) {
      setPurchaseUnit("carton");
      setCost(defaultCostForUnit(selected, "carton"));
      if (!supplier && selected.supplier && selected.supplier !== "Not assigned") setSupplier(selected.supplier);
    }
  };
  const changePurchaseUnit = (unit) => {
    setPurchaseUnit(unit);
    if (product) setCost(defaultCostForUnit(product, unit));
  };
  const canSubmit = Boolean(product && supplier && Number.isInteger(Number(cost)) && Number(cost) > 0 && Number.isInteger(Number(quantity)) && Number(quantity) >= 1);
  const submit = () => {
    if (!canSubmit) return;
    onComplete({ product, supplier, purchaseUnit, quantity: Number(quantity), quantityInItems: itemsReceived, cost: Number(cost), total, status });
    setSupplier(""); setProductId(""); setPurchaseUnit("carton"); setQuantity(1); setCost(0); setStatus("Due"); onOpenChange(false);
  };

  return (
    <Dialog open={open} onOpenChange={(_, data) => onOpenChange(data.open)}>
      <DialogSurface className="form-dialog">
        <DialogBody>
          <DialogTitle action={<Button appearance="subtle" icon={<Dismiss24Regular />} aria-label="Close purchase dialog" onClick={() => onOpenChange(false)} />}>Record stock purchase</DialogTitle>
          <DialogContent>
            {products.length ? (
              <>
                <Text className="dialog-helper">Receive cartons, pieces, or items. The app calculates the item total from the product packaging and recalculates average cost.</Text>
                <div className="form-grid">
                  <div className="full-field">
                    <QuickPartyPicker label="Supplier" type="Supplier" contacts={suppliers} value={supplier} onChange={setSupplier} onCreate={onCreateSupplier} />
                  </div>
                  <div className="full-field field-with-action">
                    <Field label="Product" required>
                      <Dropdown placeholder="Select product" value={product?.name || ""} selectedOptions={productId ? [productId] : []} onOptionSelect={(_, data) => chooseProduct(data.optionValue)}>
                        {products.map((item) => <Option key={item.id} value={item.id}>{item.name} ({stockBreakdown(item)} on hand)</Option>)}
                      </Dropdown>
                    </Field>
                    <Button appearance="secondary" icon={<Add24Regular />} onClick={onAddProduct}>New product</Button>
                  </div>
                  <Field label="Received as" required>
                    <Dropdown value={saleUnitLabel(purchaseUnit)} selectedOptions={[purchaseUnit]} onOptionSelect={(_, data) => changePurchaseUnit(data.optionValue)}>
                      {saleUnitOptions.map(([value, label]) => <Option key={value} value={value}>{label}</Option>)}
                    </Dropdown>
                  </Field>
                  <Field label={`Quantity of ${saleUnitLabel(purchaseUnit).toLowerCase()}s`} required>
                    <Input type="number" inputMode="numeric" min="1" step="1" value={String(quantity)} onChange={(_, data) => setQuantity(Math.max(1, Math.floor(Number(data.value) || 1)))} />
                  </Field>
                  <Field label={`Cost per ${saleUnitLabel(purchaseUnit).toLowerCase()} (PKR)`} required>
                    <Input type="number" inputMode="numeric" min="1" step="1" value={String(cost || "")} onChange={(_, data) => setCost(Number(data.value))} placeholder="0" />
                  </Field>
                  <Field className="full-field" label="Payment">
                    <Dropdown value={status === "Due" ? "Pay later" : "Paid now"} selectedOptions={[status]} onOptionSelect={(_, data) => setStatus(data.optionValue)}>
                      <Option value="Due">Pay later</Option>
                      <Option value="Paid">Paid now</Option>
                    </Dropdown>
                  </Field>
                  <div className="full-field purchase-total"><Text>{quantity} {saleUnitLabel(purchaseUnit, quantity).toLowerCase()} received from the supplier</Text><strong>{money(total)}</strong></div>
                </div>
              </>
            ) : <EmptyState icon={Box24Regular} title="Add a product first" description="Products must exist before stock can be purchased." action={<Button appearance="primary" icon={<Add24Regular />} onClick={onAddProduct}>Add product</Button>} />}
          </DialogContent>
          <DialogActions>
            <Button appearance="secondary" onClick={() => onOpenChange(false)}>Cancel</Button>
            <Button appearance="primary" disabled={!canSubmit} onClick={submit}>Post purchase</Button>
          </DialogActions>
        </DialogBody>
      </DialogSurface>
    </Dialog>
  );
}

function AccountantApp() {
  const [route, setRoute] = useState(() => readAppRoute());
  const [view, setView] = useState(() => readAppRoute().view);
  const [clientReady, setClientReady] = useState(false);
  const [business, setBusiness] = useState("Bismillah G. Traders");
  const [sellerName, setSellerName] = useState("Store staff");
  const [products, setProducts] = useState(initialProducts);
  const [sales, setSales] = useState(initialSales);
  const [inventoryEvents, setInventoryEvents] = useState([]);
  const [purchases, setPurchases] = useState(initialPurchases);
  const [journals, setJournals] = useState(initialJournals);
  const [contacts, setContacts] = useState(initialContacts);
  const [saleOpen, setSaleOpen] = useState(false);
  const [saleStartingProduct, setSaleStartingProduct] = useState(null);
  const [selectedInvoice, setSelectedInvoice] = useState(null);
  const [invoiceBusy, setInvoiceBusy] = useState(false);
  const [productOpen, setProductOpen] = useState(false);
  const [selectedProduct, setSelectedProduct] = useState(null);
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [expenseOpen, setExpenseOpen] = useState(false);
  const [purchaseOpen, setPurchaseOpen] = useState(false);
  const [stockReceiptProduct, setStockReceiptProduct] = useState(null);
  const [contactOpen, setContactOpen] = useState(false);
  const [contactType, setContactType] = useState("Customer");
  const [selectedContact, setSelectedContact] = useState(null);
  const [productReturnTo, setProductReturnTo] = useState(null);
  const [journalOpen, setJournalOpen] = useState(false);
  const [inviteOpen, setInviteOpen] = useState(false);
  const [notice, setNotice] = useState("");
  const [editingSale, setEditingSale] = useState(null);
  const [saleEditOpen, setSaleEditOpen] = useState(false);
  const [hydrated, setHydrated] = useState(false);
  const [cloudBusinessId, setCloudBusinessId] = useState(null);
  const [cloudReady, setCloudReady] = useState(false);
  const [memberRole, setMemberRole] = useState(isSupabaseConfigured ? null : "owner");
  const [currentUserId, setCurrentUserId] = useState(null);
  const [teamMembers, setTeamMembers] = useState([]);
  const [teamInvoices, setTeamInvoices] = useState([]);
  const [teamLoading, setTeamLoading] = useState(false);
  const routeReadyRef = useRef(false);

  useEffect(() => { setClientReady(true); }, []);

  const writeRoute = useCallback((route, replace = false) => {
    if (typeof window === "undefined") return;
    const method = replace ? "replaceState" : "pushState";
    window.history[method]({ bgtAppRoute: true }, "", appRouteUrl(route));
    setRoute(readAppRoute());
  }, []);

  const closeAllDialogs = useCallback(() => {
    setSaleOpen(false);
    setSaleStartingProduct(null);
    setSaleEditOpen(false);
    setSelectedInvoice(null);
    setProductOpen(false);
    setSelectedProduct(null);
    setDeleteTarget(null);
    setExpenseOpen(false);
    setPurchaseOpen(false);
    setStockReceiptProduct(null);
    setContactOpen(false);
    setSelectedContact(null);
    setJournalOpen(false);
    setInviteOpen(false);
  }, []);

  const applyRoute = useCallback(() => {
    const route = readAppRoute();
    const teamSales = teamInvoices.map(teamInvoiceToSale);
    const allSales = [...sales, ...teamSales.filter((invoice) => !sales.some((sale) => sale.id === invoice.id))];
    const sale = allSales.find((invoice) => invoice.id === route.record);
    const rawInvoice = sale?.databaseId ? teamInvoices.find((invoice) => invoice.id === sale.databaseId) : null;

    const missingRecord = (route.dialog === "invoice" || route.dialog === "sale-edit") && !sale
      || route.dialog === "product" && route.type === "edit" && !products.some((item) => item.id === route.record)
      || route.dialog === "contact" && route.type === "edit" && !contacts.some((item) => (item.id || item.name) === route.record);
    if (missingRecord) {
      const notFoundRoute = { view: "not-found", dialog: "", record: "", kind: "", type: "", supplierId: "", page: false, invalidPath: window.location.pathname };
      setRoute(notFoundRoute);
      setView("not-found");
      closeAllDialogs();
      return;
    }

    setRoute(route);
    setView(route.view);
    const keepsNestedDraft = route.dialog === "product"
      || (route.dialog === "sale" && productReturnTo === "sale")
      || (route.dialog === "sale-edit" && productReturnTo === "sale-edit")
      || (route.dialog === "stock" && productReturnTo === "purchase");
    if (!keepsNestedDraft) setProductReturnTo(null);
    closeAllDialogs();

    if (!route.dialog) return;
    if (route.dialog === "sale") {
      setSaleStartingProduct(products.find((item) => item.id === route.record) || null);
      setSaleOpen(true);
    }
    if (route.dialog === "invoice" && sale) setSelectedInvoice(sale);
    if (route.dialog === "sale-edit" && sale) {
      setEditingSale({ sale, rawInvoice });
      setSaleEditOpen(true);
    }
    if (route.dialog === "product") {
      const product = products.find((item) => item.id === route.record);
      if (route.type !== "edit" || product) {
        setSelectedProduct(product || null);
        setProductOpen(true);
      }
    }
    if (route.dialog === "expense") setExpenseOpen(true);
    if (route.dialog === "stock") {
      setStockReceiptProduct(products.find((item) => item.id === route.record) || null);
      setPurchaseOpen(true);
    }
    if (route.dialog === "contact") {
      const contact = contacts.find((item) => (item.id || item.name) === route.record);
      if (route.type !== "edit" || contact) {
        setSelectedContact(contact || null);
        setContactType(contact?.type || route.type || "Customer");
        setContactOpen(true);
      }
    }
    if (route.dialog === "journal") setJournalOpen(true);
    if (route.dialog === "invite") setInviteOpen(true);
    if (route.dialog === "delete") {
      const item = route.kind === "sale"
        ? sale
        : route.kind === "product"
        ? products.find((product) => product.id === route.record)
        : route.kind === "contact"
        ? contacts.find((contact) => (contact.id || contact.name) === route.record)
        : teamMembers.find((member) => (member.invitation_id || member.user_id || member.email) === route.record);
      if (item) setDeleteTarget({ kind: route.kind, item, rawInvoice });
    }
  }, [closeAllDialogs, contacts, products, productReturnTo, sales, teamInvoices, teamMembers]);

  useEffect(() => {
    const route = readAppRoute();
    if (!routeReadyRef.current) {
      writeRoute(route, true);
      routeReadyRef.current = true;
    }
    applyRoute();
    window.addEventListener("popstate", applyRoute);
    return () => window.removeEventListener("popstate", applyRoute);
  }, [applyRoute, writeRoute]);

  const navigateToView = useCallback((nextView) => {
    closeAllDialogs();
    setProductReturnTo(null);
    setView(nextView);
    setMoreOpen(false);
    writeRoute({ view: nextView });
  }, [closeAllDialogs, writeRoute]);

  const replaceView = useCallback((nextView) => {
    closeAllDialogs();
    setProductReturnTo(null);
    setView(nextView);
    setMoreOpen(false);
    writeRoute({ view: nextView }, true);
  }, [closeAllDialogs, writeRoute]);

  const openDialogRoute = useCallback((dialog, record = "", kind = "", type = "", supplierId = "") => {
    writeRoute({ view, dialog, record, kind, type, supplierId });
  }, [view, writeRoute]);

  const replaceDialogRoute = useCallback((dialog, record = "", kind = "", type = "", supplierId = "") => {
    writeRoute({ view, dialog, record, kind, type, supplierId }, true);
  }, [view, writeRoute]);

  const closeActiveDialog = useCallback(() => {
    const route = readAppRoute();
    closeAllDialogs();
    if (route.dialog && window.history.state?.bgtAppRoute) {
      window.history.back();
      return;
    }
    writeRoute({ view: route.view }, true);
  }, [closeAllDialogs, writeRoute]);

  useEffect(() => {
    if (supabase) return undefined;
    const stored = window.localStorage.getItem("bgt-books-v2");
    if (stored) {
      try { const data = JSON.parse(stored); setBusiness(data.business || "Bismillah G. Traders"); setProducts((data.products || initialProducts).map(normalizeProduct)); setSales(data.sales || initialSales); setInventoryEvents(data.inventoryEvents || []); setPurchases(data.purchases || initialPurchases); setJournals(data.journals || initialJournals); setContacts(data.contacts || initialContacts); } catch { /* Ignore stale local data and keep the empty workspace. */ }
    }
    setHydrated(true);
  }, []);

  useEffect(() => {
    if (!supabase) return undefined;
    let cancelled = false;
    async function connectBusiness() {
      const { data: userData, error: userError } = await supabase.auth.getUser();
      if (userError || !userData.user || cancelled) {
        if (userError) setNotice("Cloud connection needs valid Supabase credentials.");
        if (!cancelled) setHydrated(true);
        return;
      }
      const user = userData.user;
      setCurrentUserId(user.id);
      const { error: claimError } = await supabase.rpc("claim_salesperson_invitations");
      if (claimError || cancelled) {
        if (claimError) setNotice("Your invited sales access could not be activated. Please try signing in again.");
        if (!cancelled) setHydrated(true);
        return;
      }
      const { data: businesses, error: businessError } = await supabase.from("businesses").select("id, name").order("created_at", { ascending: true }).limit(1);
      if (businessError || cancelled) { if (businessError) setNotice("Cloud connection needs valid Supabase credentials."); if (!cancelled) setHydrated(true); return; }
      let activeBusiness = businesses?.[0];
      let createdBusiness = false;
      if (!activeBusiness) {
        const { data: newBusinessId, error: createError } = await supabase.rpc("create_business", { business_name: "My Store" });
        if (createError || cancelled) { if (createError) setNotice("We could not create your cloud business."); if (!cancelled) setHydrated(true); return; }
        activeBusiness = { id: newBusinessId, name: "My Store" };
        createdBusiness = true;
      }
      const { data: membership, error: membershipError } = await supabase.from("business_members").select("role").eq("business_id", activeBusiness.id).eq("user_id", user.id).maybeSingle();
      const resolvedRole = membership?.role || (createdBusiness ? "owner" : null);
      if (membershipError || !resolvedRole || cancelled) {
        if (membershipError || !resolvedRole) setNotice("Your account does not have access to this business.");
        if (!cancelled) setHydrated(true);
        return;
      }
      if (isManagerRole(resolvedRole)) {
        const { data: snapshot, error: snapshotError } = await supabase.from("business_snapshots").select("payload").eq("business_id", activeBusiness.id).maybeSingle();
        if (snapshotError || cancelled) { if (snapshotError) setNotice("Cloud data could not be loaded."); if (!cancelled) setHydrated(true); return; }
        if (snapshot?.payload?.products) {
          setProducts(snapshot.payload.products.map(normalizeProduct));
          setSales(snapshot.payload.sales || []);
          setInventoryEvents(snapshot.payload.inventoryEvents || []);
          setPurchases(snapshot.payload.purchases || []);
          setJournals(snapshot.payload.journals || []);
          setContacts(snapshot.payload.contacts || initialContacts);
        }
        const { data: savedInventoryEvents } = await supabase.from("inventory_events").select("*").eq("business_id", activeBusiness.id).order("occurred_at", { ascending: false });
        if (!cancelled && Array.isArray(savedInventoryEvents)) {
          const snapshotEvents = snapshot?.payload?.inventoryEvents || [];
          const mergedEvents = new Map(snapshotEvents.map((event) => [event.id, event]));
          savedInventoryEvents.forEach((event) => mergedEvents.set(event.id, event));
          setInventoryEvents([...mergedEvents.values()]);
        }
      } else if (resolvedRole === "salesperson") {
        const { data: catalog, error: catalogError } = await supabase.rpc("get_sales_catalog", { target_business_id: activeBusiness.id });
        if (catalogError || cancelled) { if (catalogError) setNotice("The sales catalog could not be loaded."); if (!cancelled) setHydrated(true); return; }
        setProducts((Array.isArray(catalog) ? catalog : []).map(normalizeProduct));
      }
      setBusiness(activeBusiness.name);
      setSellerName(user.user_metadata?.full_name || user.user_metadata?.name || user.email || "Store staff");
      setMemberRole(resolvedRole);
      setCloudBusinessId(activeBusiness.id);
      setCloudReady(true);
      setHydrated(true);
    }
    connectBusiness();
    return () => { cancelled = true; };
  }, []);

  useEffect(() => {
    if (hydrated && !supabase) window.localStorage.setItem("bgt-books-v2", JSON.stringify({ business, products, sales, inventoryEvents, purchases, journals, contacts }));
  }, [business, contacts, hydrated, inventoryEvents, journals, products, purchases, sales]);

  useEffect(() => {
    if (!supabase || !cloudBusinessId || !cloudReady || !isManagerRole(memberRole)) return undefined;
    const timeout = window.setTimeout(() => {
      supabase.from("business_snapshots").upsert({
        business_id: cloudBusinessId,
        payload: { products, sales, inventoryEvents, purchases, journals, contacts },
        updated_at: new Date().toISOString(),
      }).then(({ error }) => { if (error) setNotice("Cloud sync paused. Your local copy is still safe in this browser."); });
    }, 450);
    return () => window.clearTimeout(timeout);
  }, [cloudBusinessId, cloudReady, inventoryEvents, memberRole, products, sales, purchases, journals, contacts]);

  useEffect(() => { if (!notice) return undefined; const timeout = window.setTimeout(() => setNotice(""), 3600); return () => window.clearTimeout(timeout); }, [notice]);

  useEffect(() => {
    if (memberRole !== "salesperson" || ["overview", "sales", "settings", "not-found"].includes(view)) return;
    closeAllDialogs();
    setView("sales");
    writeRoute({ view: "sales" }, true);
  }, [closeAllDialogs, memberRole, view, writeRoute]);

  const lowStockCount = useMemo(() => products.filter((product) => product.stock <= product.reorder).length, [products]);
  const customers = useMemo(() => contacts.filter((contact) => contact.type === "Customer" || contact.type === "Both"), [contacts]);
  const suppliers = useMemo(() => contacts.filter((contact) => contact.type === "Supplier" || contact.type === "Both"), [contacts]);
  const refreshSalesTeam = useCallback(async () => {
    if (!supabase || !cloudBusinessId || !cloudReady || !memberRole) return;
    setTeamLoading(true);
    try {
      if (isManagerRole(memberRole)) {
        const [membersResult, invoicesResult] = await Promise.all([
          supabase.rpc("get_sales_team", { target_business_id: cloudBusinessId }),
          supabase.from("sales_team_invoices").select("*").eq("business_id", cloudBusinessId).order("occurred_at", { ascending: false }),
        ]);
        if (membersResult.error || invoicesResult.error) {
          setNotice("Sales team data could not be loaded. Apply the latest Supabase migration and try again.");
          return;
        }
        setTeamMembers(membersResult.data || []);
        setTeamInvoices(invoicesResult.data || []);
      } else if (memberRole === "salesperson") {
        const { data, error } = await supabase.from("sales_team_invoices").select("*").eq("business_id", cloudBusinessId).order("occurred_at", { ascending: false });
        if (error) {
          setNotice("Your sales invoices could not be loaded.");
          return;
        }
        setTeamInvoices(data || []);
        setSales((data || []).map(teamInvoiceToSale));
      }
    } finally {
      setTeamLoading(false);
    }
  }, [cloudBusinessId, cloudReady, memberRole]);

  useEffect(() => {
    refreshSalesTeam();
  }, [refreshSalesTeam]);

  const addContact = (contact) => {
    setContacts((current) => {
      const match = current.findIndex((item) => item.name.toLowerCase() === contact.name.toLowerCase());
      if (match < 0) return [contact, ...current];
      return current.map((item, index) => index === match ? { ...item, type: item.type === contact.type ? item.type : "Both" } : item);
    });
    setNotice(`${contact.name} is ready to select.`);
  };
  const adjustContactBalances = (changes) => {
    const usable = changes.filter((change) => change.name && change.name !== "Walk-in customer" && Number(change.amount));
    if (!usable.length) return;
    setContacts((current) => current.map((contact) => {
      const delta = usable
        .filter((change) => contact.name.localeCompare(change.name, undefined, { sensitivity: "accent" }) === 0)
        .reduce((sum, change) => sum + Number(change.amount), 0);
      return delta ? { ...contact, balance: Math.round(((Number(contact.balance) || 0) + delta + Number.EPSILON) * 100) / 100 } : contact;
    }));
  };
  const saveContact = (contact, previous) => {
    if (!previous) { addContact(contact); return; }
    if (contacts.some((item) => item.id !== contact.id && item.name.localeCompare(contact.name, undefined, { sensitivity: "accent" }) === 0)) {
      setNotice("A contact with that name already exists. Choose a different name.");
      return { ok: false };
    }
    setContacts((current) => current.map((item) => item.id === contact.id ? contact : item));
    // Products remember their supplier by name, so a rename has to follow through to inventory.
    if (previous.name !== contact.name) {
      const sameName = (value) => value && value.localeCompare(previous.name, undefined, { sensitivity: "accent" }) === 0;
      setProducts((current) => current.map((item) => sameName(item.supplier) ? { ...item, supplier: contact.name } : item));
      setSales((current) => current.map((sale) => sameName(sale.customer) ? { ...sale, customer: contact.name } : sale));
      setPurchases((current) => current.map((purchase) => sameName(purchase.supplier) ? { ...purchase, supplier: contact.name } : purchase));
    }
    setNotice(`${contact.name} updated.`);
    return { ok: true };
  };
  const openContact = (type) => {
    setContactType(type);
    setSelectedContact(null);
    setContactOpen(true);
    openDialogRoute("contact", "", "", type);
  };
  const editContact = (contact) => {
    setSelectedContact(contact);
    setContactType(contact.type);
    setContactOpen(true);
    openDialogRoute("contact", contact.id || contact.name, contact.type, "edit");
  };
  const changeContactDialog = (isOpen) => {
    if (isOpen) { setContactOpen(true); return; }
    closeActiveDialog();
  };
  const openProduct = (returnTo = null, supplierId = "") => {
    if (returnTo === "sale") setSaleOpen(false);
    if (returnTo === "sale-edit") setSaleEditOpen(false);
    if (returnTo === "purchase") setPurchaseOpen(false);
    setProductReturnTo(returnTo);
    setSelectedProduct(null);
    setProductOpen(true);
    openDialogRoute("product", "", "", "new", supplierId);
  };
  const editProduct = (product) => {
    setSelectedProduct(product);
    setProductReturnTo(null);
    setProductOpen(true);
    openDialogRoute("product", product.id, "", "edit");
  };
  const changeProductDialog = (isOpen) => {
    if (isOpen) { setProductOpen(true); return; }
    closeActiveDialog();
  };
  const saveProduct = (product) => {
    const normalizedProduct = normalizeProduct(selectedProduct ? { ...selectedProduct, ...product } : product);
    if (!selectedProduct) {
      setProducts((current) => [normalizedProduct, ...current]);
      setNotice(`${normalizedProduct.name} added to inventory.`);
      return;
    }
    const previousStock = Math.max(0, Number(selectedProduct.stock) || 0);
    const nextStock = Math.max(0, Number(normalizedProduct.stock) || 0);
    const stockDifference = nextStock - previousStock;
    setProducts((current) => current.map((item) => item.id === normalizedProduct.id ? normalizedProduct : item));
    if (stockDifference !== 0) {
      const adjustmentValue = Math.abs(stockDifference * unitCost(normalizedProduct));
      setJournals((current) => [{ id: nextReference("JV", current), date: todayLabel(), memo: `Stock adjustment for ${normalizedProduct.name} / ${stockCartons({ ...normalizedProduct, stock: previousStock })} cartons to ${stockCartons(normalizedProduct)} cartons`, debit: adjustmentValue, credit: adjustmentValue, state: "Posted" }, ...current]);
    }
    setNotice(stockDifference === 0 ? `${normalizedProduct.name} updated.` : `${normalizedProduct.name} updated. Stock adjustment recorded.`);
  };
  const revokeSalesperson = async (member) => {
    if (!supabase || !cloudBusinessId) {
      setNotice("Connect secure cloud data before changing sales-team access.");
      return false;
    }
    const { error } = await supabase.rpc("revoke_sales_team_access", {
      target_business_id: cloudBusinessId,
      target_invitation_id: member.invitation_id || null,
      target_user_id: member.user_id || null,
    });
    if (error) {
      setNotice(error.message || "The salesperson could not be removed.");
      return false;
    }
    setNotice(member.status === "invited" ? `Invitation for ${member.email} revoked.` : `${member.full_name || member.email} no longer has sales access.`);
    await refreshSalesTeam();
    return true;
  };
  const confirmDelete = async () => {
    if (!deleteTarget) return;
    const { kind, item, rawInvoice } = deleteTarget;
    if (kind === "salesperson") {
      const removed = await revokeSalesperson(item);
      if (removed) replaceView("sales-team");
      return;
    }
    if (kind === "sale") {
      if (item.teamInvoice && rawInvoice && supabase && cloudBusinessId) {
        const { data, error } = await supabase.rpc("void_sale", {
          target_business_id: cloudBusinessId,
          target_invoice_id: rawInvoice.id,
        });
        if (error) {
          setNotice(error?.message || "The invoice could not be voided.");
          return;
        }
        const voidedInvoice = teamInvoiceToSale(data);
        setSales((current) => current.map((s) => s.databaseId === rawInvoice.id ? voidedInvoice : s));
        setTeamInvoices((current) => current.map((inv) => inv.id === rawInvoice.id ? data : inv));
        setNotice(`${item.id} has been voided.`);
      } else {
        // Owner sale (JSONB) - restore stock then remove from state
        const saleItems = item.items || [];
        setProducts((current) => current.map((product) => {
          const line = saleItems.find((li) => (li.productId || li.id) === product.id);
          return line ? { ...product, stock: Number(product.stock || 0) + itemQuantityForLine(line, product) } : product;
        }));
        if (item.status === "Due") adjustContactBalances([{ name: item.customer, amount: -(Number(item.amount) || 0) }]);
        setSales((current) => current.filter((s) => s.id !== item.id));
        setNotice(`${item.id} deleted.`);
      }
      replaceView("sales");
      return;
    }
    if (kind === "contact") {
      const hasOutstandingTeamInvoices = teamInvoices.some((inv) => inv.customer_name === item.name && String(inv.status).toLowerCase() === "due");
      if (Math.abs(Number(item.balance) || 0) > 0 || hasOutstandingTeamInvoices) {
        setNotice(`${item.name} has an outstanding balance. Settle it before deleting this contact.`);
        closeActiveDialog();
        return;
      }
      setContacts((current) => current.filter((contact) => (contact.id || contact.name) !== (item.id || item.name)));
      // Anything that pointed at this supplier falls back to the unassigned placeholder.
      setProducts((current) => current.map((product) => product.supplier === item.name ? { ...product, supplier: "Not assigned" } : product));
    } else {
      setProducts((current) => current.filter((product) => product.id !== item.id));
    }
    setNotice(`${item.name} deleted. Existing records were kept.`);
    replaceView(readAppRoute().view);
  };
  const openSaleDialog = (product = null) => {
    const startingProduct = product?.id ? product : null;
    setSaleStartingProduct(startingProduct);
    setSaleOpen(true);
    setMoreOpen(false);
    openDialogRoute("sale", startingProduct?.id || "");
  };
  const changeSaleDialog = (isOpen) => {
    setSaleOpen(isOpen);
    if (!isOpen) setSaleStartingProduct(null);
    if (!isOpen && readAppRoute().dialog === "sale") closeActiveDialog();
  };
  const changeSaleEditDialog = (isOpen) => {
    setSaleEditOpen(isOpen);
    if (!isOpen && readAppRoute().dialog === "sale-edit") closeActiveDialog();
  };
  const openInvoice = (invoice) => {
    setSelectedInvoice(invoice);
    openDialogRoute("invoice", invoice.id);
  };
  const closeInvoice = () => closeActiveDialog();
  const changeInviteDialog = (isOpen) => {
    setInviteOpen(isOpen);
    if (isOpen) openDialogRoute("invite");
    else if (readAppRoute().dialog === "invite") closeActiveDialog();
  };
  const openExpenseDialog = () => {
    setExpenseOpen(true);
    openDialogRoute("expense");
  };
  const changeExpenseDialog = (isOpen) => {
    setExpenseOpen(isOpen);
    if (!isOpen && readAppRoute().dialog === "expense") closeActiveDialog();
  };
  const openStockDialog = (product = null) => {
    const startingProduct = product?.id ? product : null;
    setStockReceiptProduct(startingProduct);
    setPurchaseOpen(true);
    openDialogRoute("stock", startingProduct?.id || "");
  };
  const changeStockDialog = (isOpen) => {
    setPurchaseOpen(isOpen);
    if (!isOpen) setStockReceiptProduct(null);
    if (!isOpen && readAppRoute().dialog === "stock") closeActiveDialog();
  };
  const openJournalDialog = () => {
    setJournalOpen(true);
    openDialogRoute("journal");
  };
  const changeJournalDialog = (isOpen) => {
    setJournalOpen(isOpen);
    if (!isOpen && readAppRoute().dialog === "journal") closeActiveDialog();
  };

  const postSale = ({ cart, customer, seller, method, total }) => {
    const id = nextReference("SAL", sales);
    const createdAt = new Date();
    const cost = cart.reduce((sum, item) => sum + unitCost(item) * itemQuantityForLine(item, item), 0);
    const items = cart.map((item) => serializeSaleLine(item));
    const invoice = { id, seller, customer, items, amount: total, subtotal: total, status: method === "Credit" ? "Due" : "Paid", method, time: nowTime(), date: new Intl.DateTimeFormat("en-PK", { dateStyle: "medium", timeStyle: "short" }).format(createdAt), createdAt: createdAt.toISOString() };
    setSales((current) => [invoice, ...current]);
    if (invoice.status === "Due") adjustContactBalances([{ name: customer, amount: total }]);
    setProducts((current) => current.map((product) => { const item = cart.find((line) => line.id === product.id); return item ? { ...product, stock: Math.max(0, Number(product.stock || 0) - itemQuantityForLine(item, product)) } : product; }));
    setJournals((current) => [{ id: nextReference("JV", current), date: todayLabel(), memo: `Sales invoice ${id} / revenue ${money(total)} / COGS ${money(cost)}`, debit: total + cost, credit: total + cost, state: "Posted" }, ...current]);
    setSelectedInvoice(invoice);
    replaceDialogRoute("invoice", invoice.id);
    setNotice(`${id} posted. Inventory and ledger were updated.`);
  };
  const storeInventoryEvent = async ({ eventType, product, quantity, quantityUnit = "item", quantityCount = quantity, amount = 0, sourceSaleId = "", customer = "", note = "" }) => {
    const localId = typeof crypto !== "undefined" && crypto.randomUUID ? crypto.randomUUID() : `inventory-event-${Date.now()}-${Math.random().toString(16).slice(2)}`;
    const quantityDelta = eventType === "sale" ? -quantity : eventType === "refund" ? quantity : 0;
    const damagedQuantity = eventType === "damage_return" ? quantity : 0;
    const localEvent = {
      id: localId,
      eventType,
      productId: product.id,
      quantity,
      quantityUnit,
      quantityCount,
      quantityDelta,
      damagedQuantity,
      amount,
      sourceSaleId,
      customerName: customer || null,
      notes: note || null,
      occurredAt: new Date().toISOString(),
    };
    setInventoryEvents((current) => [localEvent, ...current]);
    if (!supabase || !cloudReady || !cloudBusinessId) return true;
    const { data, error } = await supabase.from("inventory_events").insert({
      business_id: cloudBusinessId,
      product_id: product.id,
      event_type: eventType,
      quantity_delta: quantityDelta,
      damaged_quantity_delta: damagedQuantity,
      amount,
      source_sale_id: sourceSaleId || null,
      customer_name: customer || null,
      notes: note || null,
      metadata: {
        product_name: product.name,
        supplier: product.supplier || "Not assigned",
        quantity_unit: quantityUnit,
        quantity_count: quantityCount,
      },
      occurred_at: localEvent.occurredAt,
    }).select().single();
    if (error) return false;
    if (data) setInventoryEvents((current) => current.map((event) => event.id === localId ? data : event));
    return true;
  };
  const recordInventoryTransaction = async ({ type, product, quantity, quantityUnit = "item", customer, sourceSale }) => {
    const currentProduct = products.find((item) => item.id === product?.id);
    const requestedCount = Math.max(0, Math.floor(Number(quantity) || 0));
    const requestedQuantity = requestedCount * itemsPerSaleUnit(currentProduct, quantityUnit);
    const requestedLabel = `${requestedCount} ${saleUnitLabel(quantityUnit, requestedCount).toLowerCase()}`;
    if (!currentProduct || requestedCount < 1) {
      setNotice("Choose a valid product and quantity.");
      return false;
    }
    if (type === "sale") {
      if (Number(currentProduct.stock) < requestedQuantity) {
        setNotice("There is not enough stock for that sale.");
        return false;
      }
      const id = nextReference("SAL", sales);
      const createdAt = new Date();
      const line = serializeSaleLine({
        ...currentProduct,
        cartonQuantity: quantityUnit === "carton" ? requestedCount : 0,
        pieceQuantity: quantityUnit === "piece" ? requestedCount : 0,
        itemQuantity: quantityUnit === "item" ? requestedCount : 0,
      }, currentProduct);
      const total = Number(line.lineTotal) || 0;
      const invoice = {
        id,
        seller: sellerName,
        customer: customer || "Walk-in customer",
        items: [line],
        amount: total,
        subtotal: total,
        status: "Paid",
        method: "Cash",
        time: nowTime(),
        date: new Intl.DateTimeFormat("en-PK", { dateStyle: "medium", timeStyle: "short" }).format(createdAt),
        createdAt: createdAt.toISOString(),
      };
      setSales((current) => [invoice, ...current]);
      setProducts((current) => current.map((item) => item.id === currentProduct.id ? { ...item, stock: Math.max(0, Number(item.stock) - requestedQuantity) } : item));
      setJournals((current) => [{ id: nextReference("JV", current), date: todayLabel(), memo: `Sales invoice ${id} recorded from the inventory workspace`, debit: total, credit: total, state: "Posted" }, ...current]);
      const audited = await storeInventoryEvent({ eventType: "sale", product: currentProduct, quantity: requestedQuantity, quantityUnit, quantityCount: requestedCount, amount: total, customer: invoice.customer, sourceSaleId: id, note: `Sale recorded from inventory workspace: ${requestedLabel}` });
      setNotice(audited ? `${id} recorded. Stock and supplier analytics are updated.` : `${id} recorded. The local workspace updated, but the cloud audit entry needs to sync.`);
      return true;
    }

    if (!sourceSale) {
      setNotice("Choose the original sale before processing a return.");
      return false;
    }
    const sourceLine = (sourceSale.items || []).find((line) => (line.productId || line.id) === currentProduct.id);
    const soldQuantity = sourceLine ? itemQuantityForLine(sourceLine, currentProduct) : 0;
    const previouslyReturned = inventoryEvents.filter((event) => (event.productId || event.product_id) === currentProduct.id && (event.sourceSaleId || event.source_sale_id) === sourceSale.id && ["refund", "damage_return"].includes(event.eventType || event.event_type)).reduce((sum, event) => {
      const localQuantity = event.quantity;
      const stockQuantity = Math.abs(Number(event.quantity_delta) || 0);
      const damagedQuantity = Math.abs(Number(event.damagedQuantity ?? event.damaged_quantity_delta) || 0);
      return sum + (localQuantity === undefined || localQuantity === null ? stockQuantity || damagedQuantity : Math.abs(Number(localQuantity) || 0));
    }, 0);
    if (!sourceLine || requestedQuantity > soldQuantity - previouslyReturned) {
      setNotice("That return quantity is higher than the quantity remaining on the sale.");
      return false;
    }
    const refundAmount = Math.ceil((Number(sourceLine.lineTotal) || 0) / Math.max(1, soldQuantity) * requestedQuantity);
    const returnCustomer = sourceSale.customer || "Walk-in customer";
    if (type === "refund") {
      setProducts((current) => current.map((item) => item.id === currentProduct.id ? { ...item, stock: Number(item.stock) + requestedQuantity } : item));
    } else {
      setProducts((current) => current.map((item) => item.id === currentProduct.id ? { ...item, damagedStock: Number(item.damagedStock || 0) + requestedQuantity } : item));
    }
    if (sourceSale.status === "Due") adjustContactBalances([{ name: returnCustomer, amount: -refundAmount }]);
    const outcome = type === "refund" ? "Customer return to stock" : "Damaged customer return";
    setJournals((current) => [{ id: nextReference("JV", current), date: todayLabel(), memo: `${outcome}: ${requestedLabel} of ${currentProduct.name} from ${sourceSale.id}`, debit: refundAmount, credit: refundAmount, state: "Posted" }, ...current]);
    const audited = await storeInventoryEvent({ eventType: type, product: currentProduct, quantity: requestedQuantity, quantityUnit, quantityCount: requestedCount, amount: refundAmount, sourceSaleId: sourceSale.id, customer: returnCustomer, note: `${outcome}: ${requestedLabel}` });
    setNotice(audited ? `${outcome} recorded for ${requestedLabel}. Inventory and analytics are updated.` : `${outcome} for ${requestedLabel} was recorded locally. The cloud audit entry needs to sync.`);
    return true;
  };
  const postSalespersonSale = async ({ cart, customer, method }) => {
    if (!supabase || !cloudBusinessId) {
      setNotice("Connect secure cloud data before posting a salesperson invoice.");
      return false;
    }
    const { data, error } = await supabase.rpc("post_salesperson_invoice", {
      target_business_id: cloudBusinessId,
      target_customer: customer,
      target_payment_method: method.toLowerCase(),
      target_items: cart.map(serializeTeamSaleRequestLine),
    });
    if (error || !data) {
      setNotice(error?.message || "The invoice could not be posted. Please try again.");
      return false;
    }
    const invoice = teamInvoiceToSale(data);
    setSales((current) => [invoice, ...current]);
    setTeamInvoices((current) => [data, ...current]);
    setProducts((current) => current.map((product) => {
      const line = cart.find((item) => item.id === product.id);
      return line ? { ...product, stock: Math.max(0, Number(product.stock || 0) - itemQuantityForLine(line, product)) } : product;
    }));
    setSelectedInvoice(invoice);
    replaceDialogRoute("invoice", invoice.id);
    setNotice(`${invoice.id} posted. Your sales report has been updated.`);
    return true;
  };
  const inviteSalesperson = async (email) => {
    if (!supabase || !cloudBusinessId) return { ok: false, message: "Connect secure cloud data before inviting a salesperson." };
    try {
      const { data: sessionData } = await supabase.auth.getSession();
      const accessToken = sessionData.session?.access_token;
      if (!accessToken) return { ok: false, message: "Please sign in again before sending an invitation." };
      const response = await fetch("/api/sales-team/invite", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${accessToken}` },
        body: JSON.stringify({ businessId: cloudBusinessId, email }),
      });
      const result = await response.json().catch(() => ({}));
      if (!response.ok) return { ok: false, message: result.message || "The invitation could not be sent." };
      setNotice(result.message || `Invitation sent to ${email}.`);
      await refreshSalesTeam();
      return { ok: true };
    } catch {
      return { ok: false, message: "The invitation could not be sent. Check your connection and try again." };
    }
  };
  const postPurchase = ({ supplier, lines, status, total }) => {
    const id = nextReference("PUR", purchases);
    const selectedSupplier = String(supplier || "").trim();
    const usableSelectedSupplier = selectedSupplier && !["Not assigned", "Unassigned"].includes(selectedSupplier) ? selectedSupplier : "";
    const receiptLines = lines.map((line) => {
      const lineSupplier = String(line.supplier || "").trim();
      const resolvedSupplier = lineSupplier && !["Not assigned", "Unassigned"].includes(lineSupplier) ? lineSupplier : usableSelectedSupplier || "Unassigned";
      return { ...line, supplier: resolvedSupplier, ...calculateStockReceiptLine(line, line) };
    });
    const receivedItems = receiptLines.reduce((sum, line) => sum + line.quantityInItems, 0);
    const receiptTotal = Math.round((Number(total) + Number.EPSILON) * 100) / 100;
    const createdAt = new Date();
    const receiptSuppliers = Array.from(new Set(receiptLines.map((line) => line.supplier || supplier || "Unassigned")));
    const receiptSupplier = receiptSuppliers.length === 1 ? receiptSuppliers[0] : "Multiple suppliers";
    setPurchases((current) => [{ id, supplier: receiptSupplier, product: receiptLines.map((line) => line.name).join(", "), unit: receiptLines.length === 1 ? receiptLines[0].unit : `${receiptLines.length} products`, quantity: receivedItems, quantityInItems: receivedItems, amount: receiptTotal, status, date: new Intl.DateTimeFormat("en-PK", { dateStyle: "medium" }).format(createdAt), createdAt: createdAt.toISOString(), lines: receiptLines }, ...current]);
    if (status === "Due") adjustContactBalances(receiptSuppliers.map((supplierName) => ({ name: supplierName, amount: -receiptLines.filter((line) => (line.supplier || supplier || "Unassigned") === supplierName).reduce((sum, line) => sum + line.total, 0) })));
    setProducts((current) => current.map((product) => {
      const line = receiptLines.find((entry) => entry.id === product.id);
      if (!line) return product;
      const currentStock = Math.max(0, Number(product.stock) || 0);
      const nextStock = currentStock + line.quantityInItems;
      const averageCost = nextStock ? ((currentStock * unitCost(product)) + line.total) / nextStock : line.total / Math.max(line.quantityInItems, 1);
      return { ...product, supplier: line.supplier || supplier || product.supplier, stock: nextStock, cost: Math.round(averageCost * 10000) / 10000 };
    }));
    const detail = receiptLines.map((line) => `${line.name}: ${line.unit}`).join("; ");
    setJournals((current) => [{ id: nextReference("JV", current), date: todayLabel(), memo: `Stock receipt ${id} / ${detail} / inventory ${money(receiptTotal)}`, debit: receiptTotal, credit: receiptTotal, state: "Posted" }, ...current]);
    setNotice(`${id} posted. Weighted-average cost was updated.`);
  };
  const postExpense = ({ name, amount, method, note }) => { setJournals((current) => [{ id: nextReference("JV", current), date: todayLabel(), memo: note ? `${name} paid from ${method} / ${note}` : `${name} paid from ${method}`, debit: amount, credit: amount, state: "Posted" }, ...current]); setNotice("Expense posted to the ledger."); };
  const postJournal = ({ memo, amount, debit, credit }) => { setJournals((current) => [{ id: nextReference("JV", current), date: todayLabel(), memo: `${memo} / debit ${debit} / credit ${credit}`, debit: amount, credit: amount, state: "Posted" }, ...current]); setNotice("Balanced journal entry posted."); };
  const handleInvoiceDownload = async () => {
    if (!selectedInvoice) return;
    setInvoiceBusy(true);
    try {
      await downloadInvoicePdf(selectedInvoice, business);
      setNotice(`${selectedInvoice.id} downloaded as PDF.`);
    } catch {
      setNotice("The PDF could not be created. Please try again.");
    } finally {
      setInvoiceBusy(false);
    }
  };
  const handleInvoicePrint = () => {
    if (!selectedInvoice) return;
    try { printInvoice(selectedInvoice, business); } catch (error) { setNotice(error.message || "The print window could not be opened."); }
  };

  const handleEditSale = (sale, rawInvoice = null) => {
    if (memberRole === "salesperson" && sale?.teamInvoice && sale.sellerId !== currentUserId) {
      setNotice("Salespeople can edit only their own invoices.");
      return;
    }
    setEditingSale({ sale, rawInvoice });
    setSelectedInvoice(null);
    setSaleEditOpen(true);
    openDialogRoute("sale-edit", sale.id);
  };

  const handleUpdateSale = async ({ cart, customer, seller, method, total }) => {
    const { sale, rawInvoice } = editingSale;
    if (sale.teamInvoice && rawInvoice && supabase && cloudBusinessId) {
      const { data, error } = await supabase.rpc("update_sale", {
        target_business_id: cloudBusinessId,
        target_invoice_id: rawInvoice.id,
        target_customer: customer,
        target_payment_method: method.toLowerCase(),
        target_items: cart.map(serializeTeamSaleRequestLine),
      });
      if (error) {
        setNotice(error?.message || "The invoice could not be updated. Please try again.");
        return false;
      }
      const updatedInvoice = teamInvoiceToSale(data);
      setSales((current) => current.map((s) => s.databaseId === rawInvoice.id ? updatedInvoice : s));
      setTeamInvoices((current) => current.map((inv) => inv.id === rawInvoice.id ? data : inv));
      // Restore old stock, then decrement with new quantities
      const oldItems = sale.items || [];
      const newItems = cart;
      setProducts((current) => current.map((product) => {
        const oldLine = oldItems.find((item) => (item.productId || item.id) === product.id);
        const newLine = newItems.find((item) => item.id === product.id);
        const oldQty = oldLine ? itemQuantityForLine(oldLine, product) : 0;
        const newQty = newLine ? itemQuantityForLine(newLine, product) : 0;
        const diff = newQty - oldQty;
        if (diff === 0) return product;
        return { ...product, stock: Math.max(0, Number(product.stock || 0) - diff) };
      }));
      setNotice(`${updatedInvoice.id} updated.`);
      setSelectedInvoice(updatedInvoice);
      replaceDialogRoute("invoice", updatedInvoice.id);
      return true;
    }
    // Owner sale (JSONB) edit
    const oldItems = sale.items || [];
    const newItems = cart;
    const updatedSale = {
      ...sale,
      customer,
      seller,
      method,
      status: method === "Credit" ? "Due" : "Paid",
      items: newItems.map((item) => serializeSaleLine(item)),
      amount: total,
      subtotal: total,
    };
    setSales((current) => current.map((s) => s.id === sale.id ? updatedSale : s));
    adjustContactBalances([
      ...(sale.status === "Due" ? [{ name: sale.customer, amount: -(Number(sale.amount) || 0) }] : []),
      ...(updatedSale.status === "Due" ? [{ name: updatedSale.customer, amount: Number(updatedSale.amount) || 0 }] : []),
    ]);
    // Restore old stock, then decrement with new quantities
    setProducts((current) => current.map((product) => {
      const oldLine = oldItems.find((item) => (item.productId || item.id) === product.id);
      const newLine = newItems.find((item) => item.id === product.id);
      const oldQty = oldLine ? itemQuantityForLine(oldLine, product) : 0;
      const newQty = newLine ? itemQuantityForLine(newLine, product) : 0;
      const diff = newQty - oldQty;
      if (diff === 0) return product;
      return { ...product, stock: Math.max(0, Number(product.stock || 0) - diff) };
    }));
    setNotice(`${sale.id} updated.`);
    setSelectedInvoice(updatedSale);
    replaceDialogRoute("invoice", updatedSale.id);
    return true;
  };

  const openDeleteDialog = (kind, item, rawInvoice = null) => {
    setDeleteTarget({ kind, item, rawInvoice });
    const record = item.invitation_id || item.user_id || item.id || item.name || item.email;
    if (readAppRoute().dialog === "invoice") replaceDialogRoute("delete", record, kind);
    else openDialogRoute("delete", record, kind);
  };
  const saveBusinessName = async (nextName) => {
    if (supabase && cloudBusinessId) {
      const { error } = await supabase.from("businesses").update({ name: nextName }).eq("id", cloudBusinessId);
      if (error) return { ok: false, message: "The business name could not be saved. Check your connection and try again." };
    }
    setBusiness(nextName);
    setNotice("Business name updated.");
    return { ok: true, message: "Business name updated." };
  };
  const exportBackup = () => {
    const backup = {
      format: "bgt-books-v2",
      exportedAt: new Date().toISOString(),
      business,
      products,
      sales,
      teamInvoices,
      purchases,
      journals,
      contacts,
    };
    const blob = new Blob([JSON.stringify(backup, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `${business.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "store"}-backup-${localDayKey(new Date())}.json`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
    setNotice("Backup downloaded.");
  };
  const handleDeleteSale = (sale, rawInvoice = null) => {
    if (!isManagerRole(memberRole)) {
      setNotice("Salespeople can edit their own invoices, but only a manager can delete one.");
      return;
    }
    openDeleteDialog("sale", sale, rawInvoice);
  };
  const manager = isManagerRole(memberRole);
  const salesperson = memberRole === "salesperson";
  const visibleNav = manager ? nav : [{ id: "sales", label: "Sales", icon: Receipt24Regular }];
  const [moreOpen, setMoreOpen] = useState(false);
  const mobilePrimaryNav = manager ? nav.filter((item) => ["overview", "sales", "inventory"].includes(item.id)) : visibleNav;
  const mobileMoreNav = manager ? [nav.find((item) => item.id === "purchases"), ...moreNav] : [];
  const desktopMoreActive = moreOpen || moreNav.some((item) => item.id === view);
  const mobileMoreActive = moreOpen || mobileMoreNav.some((item) => item.id === view);
  useEffect(() => {
    if (!moreOpen) return undefined;
    const closeOnEscape = (event) => {
      if (event.key === "Escape") setMoreOpen(false);
    };
    window.addEventListener("keydown", closeOnEscape);
    return () => window.removeEventListener("keydown", closeOnEscape);
  }, [moreOpen]);
  useEffect(() => {
    const returnedToDraft = (route.dialog === "sale" && productReturnTo === "sale")
      || (route.dialog === "sale-edit" && productReturnTo === "sale-edit")
      || (route.dialog === "stock" && productReturnTo === "purchase");
    if (!returnedToDraft) return undefined;
    const frame = window.requestAnimationFrame(() => setProductReturnTo(null));
    return () => window.cancelAnimationFrame(frame);
  }, [productReturnTo, route.dialog]);

  if (!clientReady || (supabase && !hydrated)) return <main className="auth-loading" role="status" aria-live="polite"><span className="auth-loading-label">Loading your workspace</span><span aria-hidden="true"></span><span aria-hidden="true"></span><span aria-hidden="true"></span></main>;

  const workspaceCanManage = isManagerRole(memberRole);
  const canEditSelectedInvoice = Boolean(
    selectedInvoice
      && selectedInvoice.status !== "Void"
      && (!salesperson || !selectedInvoice.teamInvoice || selectedInvoice.sellerId === currentUserId),
  );
  const workspaceSales = [...sales, ...teamInvoices.map(teamInvoiceToSale).filter((invoice) => !sales.some((sale) => sale.id === invoice.id))];
  const openWorkspaceInvoice = (invoice) => {
    if (!invoice) return;
    setSelectedInvoice(invoice);
    openDialogRoute("invoice", invoice.id);
  };
  const closeWorkspaceInvoice = () => {
    setSelectedInvoice(null);
    if (readAppRoute().dialog === "invoice") closeActiveDialog();
  };
  const recordWorkspaceTransaction = async (transaction) => {
    if (memberRole === "salesperson") {
      if (transaction.type !== "sale") {
        setNotice("Only a manager can process refunds or damaged returns.");
        return false;
      }
      const product = products.find((item) => item.id === transaction.product.id);
      if (!product || Number(product.stock) < transaction.quantity) {
        setNotice("There is not enough stock for that sale.");
        return false;
      }
      return postSalespersonSale({
        cart: [{ ...product, cartonQuantity: 0, pieceQuantity: 0, itemQuantity: transaction.quantity }],
        customer: transaction.customer || "Walk-in customer",
        method: "Cash",
      });
    }
    if (!workspaceCanManage) {
      setNotice("Your account does not have permission to change inventory.");
      return false;
    }
    return recordInventoryTransaction(transaction);
  };

  return <>
    <InventoryWorkspace
      business={business}
      sellerName={sellerName}
      role={salesperson ? "Salesperson" : manager ? "Manager" : "Workspace"}
      activeView={view}
      onNavigate={navigateToView}
      products={products}
      sales={workspaceSales}
      inventoryEvents={inventoryEvents}
      onRecordTransaction={recordWorkspaceTransaction}
      onOpenSale={openSaleDialog}
      onReceiveStock={workspaceCanManage ? openStockDialog : undefined}
      onAddProduct={workspaceCanManage ? () => openProduct() : undefined}
      onEditProduct={workspaceCanManage ? editProduct : undefined}
      teamMembers={teamMembers}
      cloudReady={cloudReady}
      teamLoading={teamLoading}
      onInviteSalesperson={workspaceCanManage ? inviteSalesperson : undefined}
      onRefreshSalespeople={workspaceCanManage ? refreshSalesTeam : undefined}
      homePage={manager ? <ManagerHome
        business={business}
        sellerName={sellerName}
        sales={sales}
        teamSales={teamInvoices.map(teamInvoiceToSale)}
        products={products}
        contacts={contacts}
        onSell={openSaleDialog}
        onAddStock={openStockDialog}
        onCheckStock={() => navigateToView("inventory")}
        onAddProduct={() => openProduct()}
        onAddExpense={openExpenseDialog}
        onViewSales={() => navigateToView("sales")}
        onViewStock={() => navigateToView("inventory")}
        onOpenInvoice={openWorkspaceInvoice}
      /> : <SalespersonHome
        sellerName={sellerName}
        sales={workspaceSales}
        products={products}
        onSell={openSaleDialog}
        onViewSales={() => navigateToView("sales")}
        onOpenInvoice={openWorkspaceInvoice}
      />}
      salesPage={<SalesView
        sales={workspaceSales}
        personal={salesperson}
        onSell={openSaleDialog}
        onOpenInvoice={openWorkspaceInvoice}
        onEditSale={(sale) => handleEditSale(sale, sale.databaseId ? teamInvoices.find((invoice) => invoice.id === sale.databaseId) : null)}
        onDeleteSale={workspaceCanManage ? (sale) => handleDeleteSale(sale, sale.databaseId ? teamInvoices.find((invoice) => invoice.id === sale.databaseId) : null) : undefined}
      />}
      purchasesPage={<PurchasesView purchases={purchases} onPurchase={openStockDialog} />}
      contactsPage={<ContactsView contacts={contacts} onAddCustomer={() => openContact("Customer")} onAddSupplier={() => openContact("Supplier")} onEditContact={editContact} onDeleteContact={(contact) => openDeleteDialog("contact", contact)} />}
      suppliersPage={<SuppliersView contacts={contacts} onAddSupplier={() => openContact("Supplier")} onAddProduct={(supplier) => openProduct(null, supplier.id || supplier.name)} onEditContact={editContact} onDeleteContact={(contact) => openDeleteDialog("contact", contact)} />}
      accountingPage={<AccountingView journals={journals} onJournal={openJournalDialog} onExpense={openExpenseDialog} />}
      reportsPage={<ReportsView setView={navigateToView} />}
      salesTeamPage={<SalesTeamView members={teamMembers} invoices={teamInvoices} cloudReady={cloudReady} loading={teamLoading} inviteOpen={inviteOpen} invitePage={route.page && route.dialog === "invite"} onInviteOpenChange={changeInviteDialog} onInvite={inviteSalesperson} onRemove={(member) => openDeleteDialog("salesperson", member)} onRefresh={refreshSalesTeam} onOpenInvoice={openWorkspaceInvoice} onEditSale={handleEditSale} onDeleteSale={handleDeleteSale} />}
      notFoundPage={<NotFoundView onGoHome={() => navigateToView("overview")} />}
      invoicePage={<SalesView
        sales={workspaceSales}
        personal={salesperson}
        onSell={openSaleDialog}
        onOpenInvoice={openWorkspaceInvoice}
        onEditSale={(sale) => handleEditSale(sale, sale.databaseId ? teamInvoices.find((invoice) => invoice.id === sale.databaseId) : null)}
        onDeleteSale={workspaceCanManage ? (sale) => handleDeleteSale(sale, sale.databaseId ? teamInvoices.find((invoice) => invoice.id === sale.databaseId) : null) : undefined}
      />}
      settingsPage={<SettingsView
        cloudReady={cloudReady}
        canManage={manager}
        canEditBusiness={!supabase || memberRole === "owner"}
        business={business}
        onSaveBusiness={saveBusinessName}
        onExport={exportBackup}
      />}
      canManage={workspaceCanManage}
    />
    {workspaceCanManage ? <>
      <ProductDialog open={productOpen} product={selectedProduct} page={route.page && route.dialog === "product"} defaultSupplier={suppliers.find((supplier) => (supplier.id || supplier.name) === route.supplierId)?.name || (route.supplierId && !selectedProduct ? route.supplierId : "Not assigned")} onOpenChange={changeProductDialog} suppliers={suppliers} onCreateSupplier={addContact} onSave={saveProduct} />
      <AddStockDialog open={purchaseOpen} page={route.page && route.dialog === "stock"} preserveDraft={productReturnTo === "purchase"} defaultSupplier={stockReceiptProduct?.supplier || suppliers.find((supplier) => (supplier.id || supplier.name) === route.supplierId)?.name || ""} defaultProduct={stockReceiptProduct} onOpenChange={changeStockDialog} products={products} suppliers={suppliers} onCreateSupplier={addContact} onAddProduct={() => openProduct("purchase")} onComplete={postPurchase} />
      <ExpenseDialog page={route.page && route.dialog === "expense"} open={expenseOpen} onOpenChange={changeExpenseDialog} onAdd={postExpense} />
      <ContactDialog open={contactOpen} page={route.page && route.dialog === "contact"} defaultType={contactType} contact={selectedContact} onOpenChange={changeContactDialog} onSave={saveContact} />
      <JournalDialog page={route.page && route.dialog === "journal"} open={journalOpen} onOpenChange={changeJournalDialog} onAdd={postJournal} />
    </> : null}
    <EnhancedSaleDialog page={route.page && route.dialog === "sale"} preserveDraft={productReturnTo === "sale"} open={saleOpen} onOpenChange={changeSaleDialog} products={products} customers={customers} defaultSeller={sellerName} defaultProduct={saleStartingProduct} onCreateCustomer={salesperson ? undefined : addContact} onAddProduct={workspaceCanManage ? () => openProduct("sale") : undefined} onComplete={salesperson ? postSalespersonSale : postSale} lockSeller={salesperson} />
    <EnhancedSaleEditDialog page={route.page && route.dialog === "sale-edit"} preserveDraft={productReturnTo === "sale-edit"} open={saleEditOpen} onOpenChange={changeSaleEditDialog} products={products} customers={customers} sale={editingSale?.sale} defaultSeller={sellerName} onCreateCustomer={workspaceCanManage ? addContact : undefined} onAddProduct={workspaceCanManage ? () => openProduct("sale-edit") : undefined} onComplete={handleUpdateSale} lockSeller={salesperson} />
    <InvoiceDialog invoice={selectedInvoice} business={business} busy={invoiceBusy} onOpenChange={closeWorkspaceInvoice} onPrint={handleInvoicePrint} onDownload={handleInvoiceDownload} onEdit={canEditSelectedInvoice ? () => handleEditSale(selectedInvoice, selectedInvoice.databaseId ? teamInvoices.find((invoice) => invoice.id === selectedInvoice.databaseId) : null) : undefined} onDelete={workspaceCanManage && selectedInvoice && selectedInvoice.status !== "Void" ? () => handleDeleteSale(selectedInvoice, selectedInvoice.databaseId ? teamInvoices.find((invoice) => invoice.id === selectedInvoice.databaseId) : null) : undefined} />
    {workspaceCanManage ? <ConfirmDeleteDialog target={deleteTarget} onOpenChange={(isOpen) => { if (!isOpen) closeActiveDialog(); }} onConfirm={confirmDelete} /> : null}
    {notice ? <div className="notice" role="status" aria-live="polite"><CheckmarkCircle20Filled />{notice}<button onClick={() => setNotice("")} aria-label="Dismiss notification"><Dismiss24Regular /></button></div> : null}
  </>;

  const content = {
    overview: <Dashboard sales={sales} teamSales={teamInvoices.map(teamInvoiceToSale)} products={products} contacts={contacts} onSell={openSaleDialog} onAddStock={openStockDialog} onAddProduct={() => openProduct()} onAddExpense={openExpenseDialog} setView={navigateToView} />,
    sales: <SalesView sales={sales} personal={salesperson} onSell={openSaleDialog} onOpenInvoice={openInvoice} onEditSale={handleEditSale} onDeleteSale={manager ? handleDeleteSale : undefined} />,
    purchases: <PurchasesView purchases={purchases} onPurchase={openStockDialog} />,
    inventory: <InventoryView products={products} onAddStock={openStockDialog} onAddProduct={() => openProduct()} onEditProduct={editProduct} onDeleteProduct={(product) => openDeleteDialog("product", product)} />,
    contacts: <ContactsView contacts={contacts} onAddCustomer={() => openContact("Customer")} onAddSupplier={() => openContact("Supplier")} onEditContact={editContact} onDeleteContact={(contact) => openDeleteDialog("contact", contact)} />,
    suppliers: <SuppliersView contacts={contacts} onAddSupplier={() => openContact("Supplier")} onAddProduct={(supplier) => openProduct(null, supplier.id || supplier.name)} onEditContact={editContact} onDeleteContact={(contact) => openDeleteDialog("contact", contact)} />,
    accounting: <AccountingView journals={journals} onJournal={openJournalDialog} onExpense={openExpenseDialog} />,
    reports: <ReportsView setView={navigateToView} />,
    "sales-team": <SalesTeamView members={teamMembers} invoices={teamInvoices} cloudReady={cloudReady} loading={teamLoading} inviteOpen={inviteOpen} invitePage={route.page && route.dialog === "invite"} onInviteOpenChange={changeInviteDialog} onInvite={inviteSalesperson} onRemove={(member) => openDeleteDialog("salesperson", member)} onRefresh={refreshSalesTeam} onOpenInvoice={openInvoice} onEditSale={handleEditSale} onDeleteSale={handleDeleteSale} />,
    settings: <SettingsView cloudReady={cloudReady} canManage={manager} canEditBusiness={!supabase || memberRole === "owner"} business={business} onSaveBusiness={saveBusinessName} onExport={exportBackup} />,
    "not-found": <NotFoundView onGoHome={() => navigateToView("overview")} />,
  }[view];

  const allNavItems = [...nav, ...moreNav];

  return <main className={route.page ? "app-shell route-page-shell" : "app-shell"}>
    <a className="skip-link" href="#main-content" onClick={(event) => {
      event.preventDefault();
      const main = document.getElementById("main-content");
      if (main) {
        main.focus({ preventScroll: false });
        window.history.replaceState(window.history.state, "", "#main-content");
      }
    }}>Skip to main content</a>
    <aside className="sidebar">
      <div className="brand"><span className="brand-mark"><Building24Regular /></span><div><strong>Bismillah G.</strong><Text>Store accountant</Text></div></div>
      <button className="business-switcher" aria-label="Open business settings" onClick={() => navigateToView("settings")}><span>{business.slice(0, 1)}</span><div><strong>{business}</strong><Text>PKR / Current period</Text></div><Settings24Regular /></button>
      <nav className="sidebar-nav" aria-label="Main navigation">{visibleNav.map((item) => {
        const Icon = item.icon;
        return <button className={view === item.id ? "nav-item active" : "nav-item"} onClick={() => navigateToView(item.id)} key={item.id}><Icon /><span>{item.label}</span>{item.id === "inventory" && lowStockCount ? <Badge appearance="filled" color="warning">{lowStockCount}</Badge> : null}</button>;
      })}
      {manager ? <div className="more-nav-wrapper"><button className={`nav-item more-toggle ${desktopMoreActive ? "active" : ""} ${moreOpen ? "expanded" : ""}`} aria-expanded={moreOpen} aria-controls="desktop-more-menu" onClick={() => setMoreOpen((prev) => !prev)}><Navigation24Regular /><span>More</span><ChevronDown16Regular /></button>
      {moreOpen ? <div className="more-dropdown" id="desktop-more-menu">{moreNav.map((item) => { const Icon = item.icon; return <button className={view === item.id ? "nav-item active" : "nav-item"} onClick={() => { navigateToView(item.id); setMoreOpen(false); }} key={item.id}><Icon /><span>{item.label}</span></button>; })}</div> : null}</div> : null}
      </nav>
      <div className="sidebar-bottom">{manager ? <button className="nav-item sell-button" onClick={openSaleDialog}><Add24Regular /><span>New sale</span></button> : null}<div className="owner"><span>{sellerName.split(/\s+/).map((part) => part[0]).join("").slice(0, 2).toUpperCase()}</span><div><strong>{sellerName}</strong><Text>{salesperson ? "Salesperson" : "Owner"}</Text></div></div></div>
    </aside>
    <section className="mobile-bar"><div className="brand-mark"><Building24Regular /></div><Text>{business}</Text></section>
    <section className="workspace">
      <header className="topbar"><div className="crumb"><Text>{salesperson ? "My sales workspace" : "Business ledger"}</Text><span>/</span><strong>{view === "not-found" ? "Page not found" : allNavItems.find((item) => item.id === view)?.label || "Settings"}</strong></div><div className="top-actions"><div className={cloudReady ? "sync-state synced" : "sync-state"}><span></span>{cloudReady ? "Cloud sync active" : "Saved locally"}</div></div></header>
      <div className="page-content" id="main-content" tabIndex="-1">{content}</div>
    </section>
    <nav className={salesperson ? "mobile-nav salesperson-mobile-nav" : "mobile-nav"} aria-label="Mobile navigation">{mobilePrimaryNav.map((item) => { const Icon = item.icon; return <button className={view === item.id ? "mobile-nav-item active" : "mobile-nav-item"} key={item.id} onClick={() => navigateToView(item.id)}><Icon /><span>{item.label}</span></button>; })}{manager ? <button className={`mobile-nav-item ${mobileMoreActive ? "active" : ""}`} aria-expanded={moreOpen} aria-controls="mobile-more-menu" onClick={() => setMoreOpen((prev) => !prev)}><Navigation24Regular /><span>More</span></button> : null}<button className="mobile-sell" onClick={openSaleDialog}><Add24Regular /><span>Sell</span></button></nav>
    {moreOpen ? <div className="mobile-overlay" onClick={() => setMoreOpen(false)}><nav className="mobile-menu" id="mobile-more-menu" aria-label="More navigation" onClick={(e) => e.stopPropagation()}>{mobileMoreNav.map((item) => { const Icon = item.icon; return <button className={view === item.id ? "mobile-nav-item active" : "mobile-nav-item"} key={item.id} onClick={() => { navigateToView(item.id); setMoreOpen(false); }}><Icon /><span>{item.label}</span></button>; })}</nav></div> : null}
    {notice ? <div className="notice" role="status" aria-live="polite"><CheckmarkCircle20Filled />{notice}<button onClick={() => setNotice("")} aria-label="Dismiss notification"><Dismiss24Regular /></button></div> : null}
    <EnhancedSaleDialog page={route.page && route.dialog === "sale"} preserveDraft={productReturnTo === "sale"} open={saleOpen} onOpenChange={changeSaleDialog} products={products} customers={customers} defaultSeller={sellerName} defaultProduct={saleStartingProduct} onCreateCustomer={salesperson ? undefined : addContact} onAddProduct={manager ? () => openProduct("sale") : undefined} onComplete={salesperson ? postSalespersonSale : postSale} lockSeller={salesperson} />
    <EnhancedSaleEditDialog page={route.page && route.dialog === "sale-edit"} preserveDraft={productReturnTo === "sale-edit"} open={saleEditOpen} onOpenChange={changeSaleEditDialog} products={products} customers={customers} sale={editingSale?.sale} defaultSeller={sellerName} onCreateCustomer={manager ? addContact : undefined} onAddProduct={manager ? () => openProduct("sale-edit") : undefined} onComplete={handleUpdateSale} lockSeller={salesperson} />
    <InvoiceDialog invoice={selectedInvoice} business={business} busy={invoiceBusy} onOpenChange={closeInvoice} onPrint={handleInvoicePrint} onDownload={handleInvoiceDownload} onEdit={selectedInvoice && selectedInvoice.status !== "Void" ? () => handleEditSale(selectedInvoice, selectedInvoice.databaseId ? teamInvoices.find((inv) => inv.id === selectedInvoice.databaseId) : null) : undefined} onDelete={manager && selectedInvoice && selectedInvoice.status !== "Void" ? () => handleDeleteSale(selectedInvoice, selectedInvoice.databaseId ? teamInvoices.find((inv) => inv.id === selectedInvoice.databaseId) : null) : undefined} />
    {manager ? <><ProductDialog open={productOpen} product={selectedProduct} page={route.page && route.dialog === "product"} defaultSupplier={suppliers.find((supplier) => (supplier.id || supplier.name) === route.supplierId)?.name || (route.supplierId && !selectedProduct ? route.supplierId : "Not assigned")} onOpenChange={changeProductDialog} suppliers={suppliers} onCreateSupplier={addContact} onSave={saveProduct} />
    <ConfirmDeleteDialog target={deleteTarget} onOpenChange={(isOpen) => { if (!isOpen) closeActiveDialog(); }} onConfirm={confirmDelete} />
    <ExpenseDialog page={route.page && route.dialog === "expense"} open={expenseOpen} onOpenChange={changeExpenseDialog} onAdd={postExpense} />
    <ContactDialog open={contactOpen} page={route.page && route.dialog === "contact"} defaultType={contactType} contact={selectedContact} onOpenChange={changeContactDialog} onSave={saveContact} />
    <JournalDialog page={route.page && route.dialog === "journal"} open={journalOpen} onOpenChange={changeJournalDialog} onAdd={postJournal} />
    <AddStockDialog open={purchaseOpen} page={route.page && route.dialog === "stock"} preserveDraft={productReturnTo === "purchase"} defaultSupplier={stockReceiptProduct?.supplier || suppliers.find((supplier) => (supplier.id || supplier.name) === route.supplierId)?.name || ""} defaultProduct={stockReceiptProduct} onOpenChange={changeStockDialog} products={products} suppliers={suppliers} onCreateSupplier={addContact} onAddProduct={() => openProduct("purchase")} onComplete={postPurchase} /></> : null}
  </main>;
}

export default AccountantApp;
