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
import { EnhancedSaleDialog, EnhancedSaleEditDialog } from "@/app/components/sales-invoice-dialogs";
import {
  calculateSaleLine,
  calculateStockReceiptLine,
  itemQuantityForLine as pricingItemQuantityForLine,
  lineQuantityLabel,
  productPackFormula,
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
  piecePrice: "",
  itemPrice: "",
  cost: "",
  stock: "",
  reorder: "",
  supplier: "Not assigned",
};

const saleUnitOptions = [
  ["carton", "Carton"],
  ["piece", "Piece"],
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

const appViews = new Set([...nav.map((item) => item.id), ...moreNav.map((item) => item.id)]);

function readAppRoute() {
  if (typeof window === "undefined") return { view: "overview", dialog: "", record: "", kind: "", type: "", supplierId: "", page: false };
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
  };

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
  if (parts[0] === "purchases" && parts[1] === "new") return { view: "purchases", dialog: "stock", record: "", kind: "", type: "new", supplierId: "", page: true };
  if (parts[0] === "sales" && parts[1] === "new") return { view: "sales", dialog: "sale", record: "", kind: "", type: "new", supplierId: "", page: true };
  if (parts[0] === "sales" && parts[2] === "edit") return { view: "sales", dialog: "sale-edit", record: parts[1], kind: "", type: "edit", supplierId: "", page: true };
  if (parts[0] === "sales" && parts[1]) return { view: "sales", dialog: "invoice", record: parts[1], kind: "", type: "", supplierId: "", page: true };
  if (parts[0] === "accounting" && parts[1] === "expenses" && parts[2] === "new") return { view: "accounting", dialog: "expense", record: "", kind: "", type: "new", supplierId: "", page: true };
  if (parts[0] === "accounting" && parts[1] === "journal" && parts[2] === "new") return { view: "accounting", dialog: "journal", record: "", kind: "", type: "new", supplierId: "", page: true };
  if (parts[0] === "sales-team" && parts[1] === "invite") return { view: "sales-team", dialog: "invite", record: "", kind: "", type: "new", supplierId: "", page: true };
  if (parts.length === 1 && appViews.has(parts[0])) return { ...legacy, view: parts[0] };
  return legacy;
}

function appRouteUrl({ view, dialog = "", record = "", kind = "", type = "", supplierId = "" }) {
  const encode = (value) => encodeURIComponent(value);
  if (dialog === "product") {
    if (supplierId && type !== "edit") return `/suppliers/${encode(supplierId)}/products/new`;
    return type === "edit" && record ? `/inventory/products/${encode(record)}/edit` : "/inventory/products/new";
  }
  if (dialog === "contact" && type !== "edit") return type === "Supplier" ? "/suppliers/new" : "/contacts/new";
  if (dialog === "contact" && type === "edit" && record) return kind === "Supplier" || kind === "Both" ? `/suppliers/${encode(record)}/edit` : `/contacts/${encode(record)}/edit`;
  if (dialog === "stock") return "/purchases/new";
  if (dialog === "sale") return "/sales/new";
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
  const itemPrice = Number(product?.itemPrice ?? product?.price) || 0;
  if (saleUnit === "carton") return Number(product?.cartonPrice ?? itemPrice) || 0;
  if (saleUnit === "piece") return Number(product?.piecePrice ?? itemPrice) || 0;
  return itemPrice;
}

function itemQuantityForLine(line, product = line) {
  return pricingItemQuantityForLine(line, product);
}

function normalizeProduct(product) {
  const itemPrice = Number(product?.itemPrice ?? product?.price) || 0;
  const { piecesPerCarton, itemsPerPiece } = productPackaging(product);
  return {
    ...product,
    unit: product?.unit || "items",
    stock: Math.max(0, Number(product?.stock) || 0),
    reorder: Math.max(0, Number(product?.reorder) || 0),
    price: itemPrice,
    itemPrice,
    piecePrice: Number(product?.piecePrice ?? itemPrice) || 0,
    cartonPrice: Number(product?.cartonPrice ?? itemPrice) || 0,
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
  // Item-level remnants can exist in older records, but new workflows never
  // ask the user to enter them. Keep the remnant visible without making Item
  // a selectable inventory unit again.
  if (items) parts.push("partial piece");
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
    pricingMode: pricing.pricingMode,
    wholesalePiecePrice: pricing.wholesalePiecePrice,
    unitPrice: pricing.unitPrice,
    lineTotal: pricing.lineTotal,
  };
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
  return `${prefix}-${String(items.length + 1).padStart(4, "0")}`;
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
  const status = String(invoice?.status || "paid").toLowerCase() === "due" ? "Due" : "Paid";
  return {
    id: invoice?.invoice_number || invoice?.id || "Sales invoice",
    databaseId: invoice?.id,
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
    <div className="table-shell">
      <div className={`table-head table-grid ${hasInvoiceAction ? "has-invoice-action" : ""} ${hasSaleActions ? "has-sale-actions" : ""}`}>
        <Text>Reference</Text><Text>{partyLabel}</Text><Text>{metaLabel}</Text><Text>Amount</Text><Text>Status</Text>
        {hasInvoiceAction ? <Text>Invoice</Text> : null}
        {hasSaleActions ? <Text>Actions</Text> : null}
      </div>
      <div className="table-body">
        {rows.map((row) => (
          <div className={`table-row table-grid ${hasInvoiceAction ? "has-invoice-action" : ""} ${hasSaleActions ? "has-sale-actions" : ""}`} key={row.id}>
            <strong className="cell-ref">{row.id}</strong>
            <Text className="cell-party">{type === "journal" ? row.memo : type === "sale" ? row.customer : row.supplier}</Text>
            <Text className="cell-meta" data-label={metaLabel}>{type === "journal" ? row.date : type === "sale" ? row.method : row.date}</Text>
            <strong className="cell-amount" data-label="Amount">{money(type === "journal" ? row.debit : row.amount)}</strong>
            <Badge className="cell-status" appearance="tint" color={statusColor(type === "journal" ? row.state : row.status)}>{type === "journal" ? row.state : row.status}</Badge>
            {hasInvoiceAction ? <Button className="cell-action" appearance="subtle" icon={<Eye20Regular />} onClick={() => onOpenInvoice(row)}>View invoice</Button> : null}
            {hasSaleActions ? <div className="cell-sale-actions">
              {onEditSale ? <Button appearance="subtle" icon={<Edit20Regular />} onClick={() => onEditSale(row)}>Edit</Button> : null}
              {onDeleteSale ? <Button className="delete-product-button" appearance="subtle" icon={<Delete20Regular />} onClick={() => onDeleteSale(row)}>Delete</Button> : null}
            </div> : null}
          </div>
        ))}
      </div>
    </div>
  );
}

function Dashboard({ sales, products, onSell, onAddStock, onAddProduct, onAddExpense, setView }) {
  const todaySales = sales.reduce((sum, sale) => sum + sale.amount, 0);
  const paidSales = sales.filter((sale) => sale.status === "Paid").reduce((sum, sale) => sum + sale.amount, 0);
  const lowStock = products.filter((product) => product.stock <= product.reorder);

  return (
    <>
      <SectionTitle
        title="A clear picture of today."
        description="Track money, stock, and outstanding balances before they become problems."
        action={<div className="title-actions"><Button appearance="subtle" icon={<DocumentAdd24Regular />} onClick={onAddExpense}>Add expense</Button><Button appearance="secondary" icon={<Box24Regular />} onClick={onAddStock}>Add stock</Button><Button appearance="primary" icon={<Add24Regular />} onClick={onSell}>New sale</Button></div>}
      />

      <div className="metrics-grid">
        <Metric label="Today's sales" value={money(todaySales)} detail={`${sales.length} invoice${sales.length === 1 ? "" : "s"}`} icon={Receipt24Regular} />
        <Metric label="Cash received" value={money(paidSales)} detail={`${sales.filter((sale) => sale.status === "Paid").length} paid`} icon={Money24Regular} accent="blue" />
        <Metric label="Customers owe" value={money(0)} detail="No entries yet" trend="down" icon={People24Regular} accent="amber" />
        <Metric label="Supplier dues" value={money(0)} detail="No entries yet" trend="down" icon={Cart24Regular} accent="rose" />
      </div>

      <div className="dashboard-grid">
        <Card className="revenue-card">
          <CardHeader header={<Text weight="semibold" size={500}>Sales this week</Text>} action={<Button appearance="subtle" size="small" onClick={() => setView("reports")}>View report</Button>} />
          <div className="revenue-total"><strong>{money(todaySales)}</strong><span>{sales.length ? <><ArrowTrending24Regular /> {sales.length} recorded sale{sales.length === 1 ? "" : "s"}</> : "No entries yet"}</span></div>
          {sales.length ? <><div className="chart" aria-label="Sales activity chart">
            {sales.slice(0, 7).map((sale, index) => <span style={{ height: `${Math.max(18, Math.min(100, sale.amount / Math.max(todaySales, 1) * 100))}%` }} key={sale.id}><i /></span>)}
          </div><div className="chart-labels">{sales.slice(0, 7).map((sale) => <span key={sale.id}>{sale.time || "Sale"}</span>)}</div></> : <EmptyState icon={Receipt24Regular} title="No sales recorded" description="Post a sale to start this view." />}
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
    if (filter === "due") return sales.filter((sale) => sale.status !== "Paid");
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
    <div className="product-stats"><div><Text>On hand</Text><strong title={`${product.stock} units`}>{stockBreakdown(product)}</strong></div><div><Text>Avg. unit cost</Text><strong>{money(unitCost(product))}</strong></div><div><Text>Piece price</Text><strong>{money(priceForSaleUnit(product, "piece"))}</strong></div></div>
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
          <div className={contact.balance ? "contact-balance has-balance" : "contact-balance"}><Text>Balance</Text><strong>{money(contact.balance)}</strong></div>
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

function ReportsView() {
  const reports = [
    ["Profit and loss", "Income, costs, and expenses for a selected period.", Receipt24Regular],
    ["Balance sheet", "Assets, liabilities, and owner equity at a point in time.", Building24Regular],
    ["Cash flow", "Cash movement from operating, investing, and financing activity.", Money24Regular],
    ["Trial balance", "All account balances before financial statements are prepared.", Wallet24Regular],
    ["Stock valuation", "Quantity and weighted-average cost for every product.", Box24Regular],
    ["Outstanding balances", "Open customer receivables and supplier payables.", People24Regular],
  ];
  return <>
    <SectionTitle title="Reports" description="Read the store’s position without rebuilding numbers in a spreadsheet." action={<Button appearance="subtle" icon={<Calendar20Regular />}>{new Intl.DateTimeFormat("en-PK", { day: "numeric", month: "short", year: "numeric" }).format(new Date())}</Button>} />
    <div className="report-grid">{reports.map(([title, detail, Icon]) => <Card className="report-card" key={title}><span className="report-icon"><Icon /></span><h2>{title}</h2><Text>{detail}</Text><Button appearance="subtle" icon={<ArrowTrending24Regular />} iconPosition="after">Open report</Button></Card>)}</div>
  </>;
}

function localDayKey(value) {
  const date = new Date(value);
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}

function SalesTeamView({ members, invoices, cloudReady, loading, inviteOpen, onInviteOpenChange, onInvite, onRemove, onRefresh, onOpenInvoice, onEditSale, onDeleteSale, invitePage = false }) {
  const [selectedSeller, setSelectedSeller] = useState("all");
  const activeMembers = members.filter((member) => member.status === "active");
  const totalsBySeller = useMemo(() => invoices.reduce((totals, invoice) => {
    const sellerId = invoice.seller_id || invoice.seller_name;
    totals[sellerId] = (totals[sellerId] || 0) + (Number(invoice.total) || 0);
    return totals;
  }, {}), [invoices]);
  const totalTeamSales = invoices.reduce((sum, invoice) => sum + (Number(invoice.total) || 0), 0);
  const todayKey = localDayKey(new Date());
  const todaySales = invoices.filter((invoice) => localDayKey(invoice.occurred_at || invoice.created_at) === todayKey).reduce((sum, invoice) => sum + (Number(invoice.total) || 0), 0);
  const topSeller = activeMembers.reduce((leader, member) => {
    const total = totalsBySeller[member.user_id] || 0;
    return !leader || total > leader.total ? { name: member.full_name, total } : leader;
  }, null);
  const chartInvoices = selectedSeller === "all" ? invoices : invoices.filter((invoice) => invoice.seller_id === selectedSeller);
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
        <Metric label="Sales team revenue" value={money(totalTeamSales)} detail={`${invoices.length} invoice${invoices.length === 1 ? "" : "s"}`} icon={Receipt24Regular} />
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
          const memberInvoices = invoices.filter((invoice) => invoice.seller_id === member.user_id).length;
          const pending = member.status === "invited";
          return <div className="team-member-row" key={member.invitation_id || member.user_id || member.email}>
            <span className="team-member-initial">{(member.full_name || member.email || "S").slice(0, 1).toUpperCase()}</span>
            <div className="team-member-identity"><strong>{member.full_name || member.email}</strong><Text>{member.email || "Email is unavailable"}</Text></div>
            <div className="team-member-stat team-member-invoices"><Text>{pending ? "Status" : "Invoices"}</Text><strong>{pending ? "Awaiting signup" : memberInvoices}</strong></div>
            <div className="team-member-stat team-member-sales"><Text>{pending ? "Access" : "Sales"}</Text><strong>{pending ? "Not active" : money(memberTotal)}</strong></div>
            <Badge appearance="tint" color={pending ? "warning" : "success"}>{pending ? "Invited" : "Active"}</Badge>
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
        const products = sale.items.map((item) => `${item.name} × ${item.quantity}`).join(", ");
        return <div className="team-invoice-row" key={invoice.id}>
          <strong>{sale.id}</strong>
          <Text>{sale.seller}</Text>
          <Text title={products}>{products || "Products not available"}</Text>
          <strong>{money(sale.amount)}</strong>
          <Badge appearance="tint" color={statusColor(sale.status)}>{sale.status}</Badge>
          <Button appearance="subtle" icon={<Eye20Regular />} onClick={() => onOpenInvoice(sale)}>View invoice</Button>
          <div className="cell-sale-actions">
            {onEditSale ? <Button appearance="subtle" icon={<Edit20Regular />} onClick={() => onEditSale(sale, invoice)}>Edit</Button> : null}
            {onDeleteSale ? <Button className="delete-product-button" appearance="subtle" icon={<Delete20Regular />} onClick={() => onDeleteSale(sale, invoice)}>Delete</Button> : null}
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
          <DialogTitle action={<Button appearance="subtle" icon={page ? <ArrowLeft24Regular /> : <Dismiss24Regular />} aria-label={page ? "Back to sales team" : "Close invitation"} onClick={() => onOpenChange(false)} />}>Invite a salesperson</DialogTitle>
        <DialogContent>
          <div className="dialog-intro"><Text>Restricted sales access</Text><span>They can create invoices and see only their own sales activity. Store totals, reports, costs, and accounting remain private.</span></div>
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

function SettingsView({ cloudReady, canManage = true }) {
  const { changePasscode, lockNow } = useAppPasscode();
  const [currentPasscode, setCurrentPasscode] = useState("");
  const [newPasscode, setNewPasscode] = useState("");
  const [confirmation, setConfirmation] = useState("");
  const [passcodeMessage, setPasscodeMessage] = useState("");
  const [updatingPasscode, setUpdatingPasscode] = useState(false);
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
      {canManage ? <Card className="panel-card settings-card"><h2>Business profile</h2><Field label="Business name"><Input defaultValue="Bismillah G. Traders" /></Field><Field label="Currency"><Dropdown defaultValue="Pakistani Rupee"><Option>Pakistani Rupee (PKR)</Option></Dropdown></Field><Button appearance="primary">Save changes</Button></Card> : null}
      <Card className="panel-card settings-card"><h2>App passcode</h2><Text className="settings-card-copy">Protect this device with a 4 to 8 digit passcode. The default passcode is 7860 until you change it.</Text><div className="passcode-settings-fields"><Field label="Current passcode"><Input type="password" inputMode="numeric" autoComplete="current-password" value={currentPasscode} onChange={(_, data) => setCurrentPasscode(data.value.replace(/\D/g, "").slice(0, 8))} /></Field><Field label="New passcode"><Input type="password" inputMode="numeric" autoComplete="new-password" value={newPasscode} onChange={(_, data) => setNewPasscode(data.value.replace(/\D/g, "").slice(0, 8))} /></Field><Field label="Confirm new passcode"><Input type="password" inputMode="numeric" autoComplete="new-password" value={confirmation} onChange={(_, data) => setConfirmation(data.value.replace(/\D/g, "").slice(0, 8))} /></Field></div>{passcodeMessage ? <Text className="settings-inline-message" role="status">{passcodeMessage}</Text> : null}<div className="settings-card-actions"><Button appearance="primary" disabled={!currentPasscode || !newPasscode || !confirmation || updatingPasscode} onClick={savePasscode}>{updatingPasscode ? "Updating passcode" : "Update passcode"}</Button><Button appearance="subtle" onClick={lockNow}>Lock app now</Button></div></Card>
      {canManage ? <Card className="panel-card settings-card"><h2>Cloud data</h2><div className={`connection-state ${cloudReady ? "ready" : "demo"}`}>{cloudReady ? <CheckmarkCircle20Filled /> : <Warning24Regular />}<div><strong>{cloudReady ? "Supabase connected" : "Local-only storage"}</strong><Text>{cloudReady ? "Your authenticated data is ready to sync." : "Add your Supabase environment variables to enable protected cloud storage."}</Text></div></div><Button appearance="subtle" icon={<ArrowDownload20Regular />}>Export backup</Button></Card> : null}
    </div>
  </>;
}

function QuickPartyPicker({ label, type, contacts, value, onChange, onCreate, emptyLabel }) {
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
      <Field label={label}>
        <Dropdown
          placeholder={`Select ${label.toLowerCase()}`}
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
      piecePrice: String(normalized.piecePrice),
      itemPrice: String(normalized.itemPrice),
      cost: String(normalized.cost ?? ""),
      stock: String(stockCartons(normalized)),
      reorder: String(stockCartons({ ...normalized, stock: normalized.reorder })),
      supplier: normalized.supplier || defaultSupplier,
    } : { ...emptyProductForm, supplier: defaultSupplier });
  }, [defaultSupplier, open, product]);
  // Editing means reviewing every detail, so optional inventory fields start open there.
  const [showDetails, setShowDetails] = useState(false);
  useEffect(() => { if (open) setShowDetails(Boolean(product)); }, [open, product]);

  const change = (key, value) => setForm((current) => ({ ...current, [key]: value }));
  const validPrice = (value) => value !== "" && Number.isFinite(Number(value)) && Number(value) >= 0;
  const validPackageSize = (value) => Number.isInteger(Number(value)) && Number(value) >= 1;
  const canSave = Boolean(form.name.trim()) && validPackageSize(form.piecesPerCarton) && validPackageSize(form.itemsPerPiece) && validPrice(form.cartonPrice) && validPrice(form.piecePrice);
  const submit = () => {
    if (!canSave) return;
    const itemPrice = Number(form.piecePrice) / Math.max(1, wholeNumber(form.itemsPerPiece));
    onSave({
      id: product?.id || `p-${Date.now()}`,
      name: form.name.trim(),
      sku: form.sku.trim() || "No SKU",
      category: form.category,
      unit: "items",
      piecesPerCarton: wholeNumber(form.piecesPerCarton),
      itemsPerPiece: wholeNumber(form.itemsPerPiece),
      cartonPrice: Number(form.cartonPrice),
      piecePrice: Number(form.piecePrice),
      itemPrice,
      // Keep this alias for legacy workspace records and any integrations that still read price.
      price: itemPrice,
      cost: Number(form.cost || itemPrice),
      stock: Math.max(0, Math.floor(Number(form.stock || 0))) * wholeNumber(form.piecesPerCarton) * wholeNumber(form.itemsPerPiece),
      reorder: Math.max(0, Math.floor(Number(form.reorder || 0))) * wholeNumber(form.piecesPerCarton) * wholeNumber(form.itemsPerPiece),
      supplier: form.supplier,
    });
    setForm(emptyProductForm);
    onOpenChange(false);
  };

  return (
    <Dialog open={open} onOpenChange={(_, data) => onOpenChange(data.open)}>
      <DialogSurface className={page ? "form-dialog route-form-dialog" : "form-dialog"}>
        <DialogBody>
          <DialogTitle action={<Button appearance="subtle" icon={page ? <ArrowLeft24Regular /> : <Dismiss24Regular />} aria-label={page ? "Back to inventory" : "Close product dialog"} onClick={() => onOpenChange(false)} />}>
            {isEditing ? "Edit product" : "Add product"}
          </DialogTitle>
          <DialogContent>
            <Text className="dialog-helper">
              {isEditing
                ? "Update the packaged stock count and product details. Inventory calculations handle the pieces inside each carton automatically."
                : "Start with cartons. Add the package sizes once, then use cartons and pieces everywhere else."}
            </Text>

            <div className="form-grid">
              <Field className="full-field" label="Product name" required>
                <Input autoFocus value={form.name} onChange={(_, data) => change("name", data.value)} placeholder="e.g. Basmati Rice" />
              </Field>
              <Field className="full-field" label={isEditing ? "Stock on hand (cartons)" : "Opening stock (cartons)"} hint="Enter the number of cartons currently in the store.">
                <Input type="number" inputMode="numeric" min="0" value={form.stock} onChange={(_, data) => change("stock", data.value)} placeholder="0" />
              </Field>
            </div>

            <section className="package-pricing">
              <div className="package-pricing-heading"><Text weight="semibold">Packaging and selling prices</Text><Text>Tell us how the product is packed. Items are reference information only and are never entered as stock.</Text></div>
              <div className="form-grid package-pricing-grid">
                <Field label="Pieces in one carton" required>
                  <Input type="number" inputMode="numeric" min="1" step="1" value={form.piecesPerCarton} onChange={(_, data) => change("piecesPerCarton", data.value)} />
                </Field>
                <Field label="Items in one piece" required hint="For example, a piece can contain 12 individual items.">
                  <Input type="number" inputMode="numeric" min="1" step="1" value={form.itemsPerPiece} onChange={(_, data) => change("itemsPerPiece", data.value)} />
                </Field>
                <Field label="Carton price (PKR)" required>
                  <Input type="number" inputMode="decimal" min="0" value={form.cartonPrice} onChange={(_, data) => change("cartonPrice", data.value)} placeholder="0" />
                </Field>
                <Field label="Piece price (PKR)" required>
                  <Input type="number" inputMode="decimal" min="0" value={form.piecePrice} onChange={(_, data) => change("piecePrice", data.value)} placeholder="0" />
                </Field>
              </div>
              <Text className="package-pricing-note">1 carton = {wholeNumber(form.piecesPerCarton)} pieces · 1 piece = {wholeNumber(form.itemsPerPiece)} individual item{wholeNumber(form.itemsPerPiece) === 1 ? "" : "s"}.</Text>
            </section>

            <div className="product-supplier-field">
              <QuickPartyPicker label="Supplier" type="Supplier" contacts={suppliers} value={form.supplier} onChange={(value) => change("supplier", value)} onCreate={onCreateSupplier} emptyLabel="Not assigned" />
            </div>

            <button type="button" className={showDetails ? "details-toggle open" : "details-toggle"} onClick={() => setShowDetails((current) => !current)} aria-expanded={showDetails}>
              <ChevronDown16Regular />
              <span>{showDetails ? "Hide extra details" : "Add item cost, stock alert, and SKU"}</span>
            </button>

            {showDetails ? (
              <div className="form-grid details-grid">
                <Field label="Unit cost (PKR)" hint="Cost of one item inside a piece. Used for valuation only.">
                  <Input type="number" inputMode="decimal" min="0" value={form.cost} onChange={(_, data) => change("cost", data.value)} placeholder={form.itemPrice || "0"} />
                </Field>
                <Field label="Low-stock alert at (cartons)" hint="Warn me when packaged stock drops to this">
                  <Input type="number" inputMode="numeric" min="0" value={form.reorder} onChange={(_, data) => change("reorder", data.value)} placeholder="0" />
                </Field>
                <Field label="Category">
                  <Dropdown value={form.category} selectedOptions={[form.category]} onOptionSelect={(_, data) => change("category", data.optionValue)}>
                    <Option value="General">General</Option>
                    <Option value="Stock item">Stock item</Option>
                    <Option value="Service">Service</Option>
                  </Dropdown>
                </Field>
                <Field className="full-field" label="SKU or barcode">
                  <Input value={form.sku} onChange={(_, data) => change("sku", data.value)} placeholder="Optional" />
                </Field>
              </div>
            ) : null}
          </DialogContent>
          <DialogActions>
            <Button appearance="secondary" onClick={() => onOpenChange(false)}>Cancel</Button>
            <Button appearance="primary" disabled={!canSave} onClick={submit}>{isEditing ? "Save changes" : "Save product"}</Button>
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
          <DialogTitle action={<Button appearance="subtle" icon={page ? <ArrowLeft24Regular /> : <Dismiss24Regular />} aria-label={page ? "Back to accounting" : "Close expense dialog"} onClick={() => onOpenChange(false)} />}>Record an expense</DialogTitle>
          <DialogContent>
            <Text className="dialog-helper">Money that left the business. It posts to the ledger straight away.</Text>
            <div className="form-grid">
              <Field className="full-field" label="What was it for" required>
                <Input autoFocus value={name} onChange={(_, data) => setName(data.value)} placeholder="e.g. Shop electricity" />
              </Field>
              <Field label="Amount (PKR)" required>
                <Input type="number" inputMode="decimal" min="0" value={amount} onChange={(_, data) => setAmount(data.value)} placeholder="0" />
              </Field>
              <Field label="Paid from">
                <Dropdown value={method} selectedOptions={[method]} onOptionSelect={(_, data) => setMethod(data.optionValue)}>
                  <Option value="Cash">Cash</Option>
                  <Option value="Bank">Bank</Option>
                </Dropdown>
              </Field>
              <Field className="full-field" label="Notes">
                <Textarea value={note} onChange={(_, data) => setNote(data.value)} placeholder="Optional note" />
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
  const submit = () => {
    if (!name.trim()) return;
    onSave({ id: contact?.id || `c-${Date.now()}`, name: name.trim(), phone: phone.trim() || "No phone added", type, balance: Number(balance || 0) }, contact);
    onOpenChange(false);
  };

  return (
    <Dialog open={open} onOpenChange={(_, data) => onOpenChange(data.open)}>
      <DialogSurface className={page ? "form-dialog route-form-dialog" : "form-dialog"}>
        <DialogBody>
          <DialogTitle action={<Button appearance="subtle" icon={page ? <ArrowLeft24Regular /> : <Dismiss24Regular />} aria-label={page ? "Back to contacts" : "Close contact dialog"} onClick={() => onOpenChange(false)} />}>
            {isEditing ? `Edit ${label}` : `Add ${label}`}
          </DialogTitle>
          <DialogContent>
            <Text className="dialog-helper">A name is enough to start. Phone and opening balance are optional.</Text>
            <div className="form-grid">
              <Field className="full-field" label="Name" required>
                <Input autoFocus value={name} onChange={(_, data) => setName(data.value)} placeholder={`Enter ${label} name`} />
              </Field>
              <Field label="Contact type">
                <Dropdown value={typeLabel} selectedOptions={[type]} onOptionSelect={(_, data) => setType(data.optionValue)}>
                  <Option value="Customer">Customer</Option>
                  <Option value="Supplier">Supplier</Option>
                  <Option value="Both">Customer and supplier</Option>
                </Dropdown>
              </Field>
              <Field label="Phone">
                <Input type="tel" inputMode="tel" value={phone} onChange={(_, data) => setPhone(data.value)} placeholder="Optional" />
              </Field>
              <Field className="full-field" label={isEditing ? "Balance (PKR)" : "Opening balance (PKR)"} hint="Leave at zero if nothing is owed">
                <Input type="number" inputMode="decimal" value={balance} onChange={(_, data) => setBalance(data.value)} placeholder="0" />
              </Field>
            </div>
          </DialogContent>
          <DialogActions>
            <Button appearance="secondary" onClick={() => onOpenChange(false)}>Cancel</Button>
            <Button appearance="primary" disabled={!name.trim()} onClick={submit}>{isEditing ? "Save changes" : `Save ${label}`}</Button>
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
          <DialogTitle action={<Button appearance="subtle" icon={page ? <ArrowLeft24Regular /> : <Dismiss24Regular />} aria-label={page ? "Back to accounting" : "Close journal dialog"} onClick={() => onOpenChange(false)} />}>Manual journal entry</DialogTitle>
          <DialogContent>
            <Text className="dialog-helper">The same amount is debited from one account and credited to another, so the books stay balanced.</Text>
            <div className="form-grid">
              <Field className="full-field" label="Memo" required>
                <Input autoFocus value={memo} onChange={(_, data) => setMemo(data.value)} placeholder="Reason for this entry" />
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
              <Field className="full-field" label="Balanced amount (PKR)" required>
                <Input type="number" inputMode="decimal" min="0" value={amount} onChange={(_, data) => setAmount(data.value)} placeholder="0" />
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
  const defaultCostForUnit = (selected, unit) => Math.round(unitCost(selected) * itemsPerSaleUnit(selected, unit) * 100) / 100;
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
  const canSubmit = Boolean(product && supplier && Number.isFinite(Number(cost)) && Number(cost) > 0 && Number.isInteger(Number(quantity)) && Number(quantity) >= 1);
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
                <Text className="dialog-helper">Receive cartons or pieces. The app calculates the internal quantity from the product packaging and recalculates average cost.</Text>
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
                    <Input type="number" inputMode="decimal" min="0" value={String(cost || "")} onChange={(_, data) => setCost(Number(data.value))} placeholder="0" />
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
  const [business, setBusiness] = useState("Bismillah G. Traders");
  const [sellerName, setSellerName] = useState("Store staff");
  const [products, setProducts] = useState(initialProducts);
  const [sales, setSales] = useState(initialSales);
  const [purchases, setPurchases] = useState(initialPurchases);
  const [journals, setJournals] = useState(initialJournals);
  const [contacts, setContacts] = useState(initialContacts);
  const [saleOpen, setSaleOpen] = useState(false);
  const [selectedInvoice, setSelectedInvoice] = useState(null);
  const [invoiceBusy, setInvoiceBusy] = useState(false);
  const [productOpen, setProductOpen] = useState(false);
  const [selectedProduct, setSelectedProduct] = useState(null);
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [expenseOpen, setExpenseOpen] = useState(false);
  const [purchaseOpen, setPurchaseOpen] = useState(false);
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
  const [teamMembers, setTeamMembers] = useState([]);
  const [teamInvoices, setTeamInvoices] = useState([]);
  const [teamLoading, setTeamLoading] = useState(false);
  const routeReadyRef = useRef(false);

  const writeRoute = useCallback((route, replace = false) => {
    if (typeof window === "undefined") return;
    const method = replace ? "replaceState" : "pushState";
    window.history[method]({ bgtAppRoute: true }, "", appRouteUrl(route));
    setRoute(readAppRoute());
  }, []);

  const closeAllDialogs = useCallback(() => {
    setSaleOpen(false);
    setSaleEditOpen(false);
    setSelectedInvoice(null);
    setProductOpen(false);
    setSelectedProduct(null);
    setDeleteTarget(null);
    setExpenseOpen(false);
    setPurchaseOpen(false);
    setContactOpen(false);
    setSelectedContact(null);
    setJournalOpen(false);
    setInviteOpen(false);
    setProductReturnTo(null);
  }, []);

  const applyRoute = useCallback(() => {
    const route = readAppRoute();
    const teamSales = teamInvoices.map(teamInvoiceToSale);
    const allSales = [...sales, ...teamSales.filter((invoice) => !sales.some((sale) => sale.id === invoice.id))];
    const sale = allSales.find((invoice) => invoice.id === route.record);
    const rawInvoice = sale?.databaseId ? teamInvoices.find((invoice) => invoice.id === sale.databaseId) : null;

    setRoute(route);
    setView(route.view);
    closeAllDialogs();

    if (!route.dialog) return;
    if (route.dialog === "sale") setSaleOpen(true);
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
    if (route.dialog === "stock") setPurchaseOpen(true);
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
  }, [closeAllDialogs, contacts, products, sales, teamInvoices, teamMembers]);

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
    setView(nextView);
    setMoreOpen(false);
    writeRoute({ view: nextView });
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
      try { const data = JSON.parse(stored); setProducts((data.products || initialProducts).map(normalizeProduct)); setSales(data.sales || initialSales); setPurchases(data.purchases || initialPurchases); setJournals(data.journals || initialJournals); setContacts(data.contacts || initialContacts); } catch { /* Ignore stale local data and keep the empty workspace. */ }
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
          setPurchases(snapshot.payload.purchases || []);
          setJournals(snapshot.payload.journals || []);
          setContacts(snapshot.payload.contacts || initialContacts);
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
    if (hydrated && !supabase) window.localStorage.setItem("bgt-books-v2", JSON.stringify({ products, sales, purchases, journals, contacts }));
  }, [hydrated, products, sales, purchases, journals, contacts]);

  useEffect(() => {
    if (!supabase || !cloudBusinessId || !cloudReady || !isManagerRole(memberRole)) return undefined;
    const timeout = window.setTimeout(() => {
      supabase.from("business_snapshots").upsert({
        business_id: cloudBusinessId,
        payload: { products, sales, purchases, journals, contacts },
        updated_at: new Date().toISOString(),
      }).then(({ error }) => { if (error) setNotice("Cloud sync paused. Your local copy is still safe in this browser."); });
    }, 450);
    return () => window.clearTimeout(timeout);
  }, [cloudBusinessId, cloudReady, memberRole, products, sales, purchases, journals, contacts]);

  useEffect(() => { if (!notice) return undefined; const timeout = window.setTimeout(() => setNotice(""), 3600); return () => window.clearTimeout(timeout); }, [notice]);

  useEffect(() => {
    if (memberRole !== "salesperson" || view === "sales") return;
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
  const saveContact = (contact, previous) => {
    if (!previous) { addContact(contact); return; }
    setContacts((current) => current.map((item) => item.id === contact.id ? contact : item));
    // Products remember their supplier by name, so a rename has to follow through to inventory.
    if (previous.name !== contact.name) {
      setProducts((current) => current.map((item) => item.supplier === previous.name ? { ...item, supplier: contact.name } : item));
    }
    setNotice(`${contact.name} updated.`);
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
    setProductReturnTo(null);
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
    const normalizedProduct = normalizeProduct(product);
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
      if (removed) closeActiveDialog();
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
        setSales((current) => current.filter((s) => s.id !== item.id));
        setNotice(`${item.id} deleted.`);
      }
      closeActiveDialog();
      return;
    }
    if (kind === "contact") {
      setContacts((current) => current.filter((contact) => (contact.id || contact.name) !== (item.id || item.name)));
      // Anything that pointed at this supplier falls back to the unassigned placeholder.
      setProducts((current) => current.map((product) => product.supplier === item.name ? { ...product, supplier: "Not assigned" } : product));
    } else {
      setProducts((current) => current.filter((product) => product.id !== item.id));
    }
    setNotice(`${item.name} deleted. Existing records were kept.`);
    closeActiveDialog();
  };
  const openSaleDialog = () => {
    setSaleOpen(true);
    setMoreOpen(false);
    openDialogRoute("sale");
  };
  const changeSaleDialog = (isOpen) => {
    setSaleOpen(isOpen);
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
  const openStockDialog = () => {
    setPurchaseOpen(true);
    openDialogRoute("stock");
  };
  const changeStockDialog = (isOpen) => {
    setPurchaseOpen(isOpen);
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
    setProducts((current) => current.map((product) => { const item = cart.find((line) => line.id === product.id); return item ? { ...product, stock: Math.max(0, Number(product.stock || 0) - itemQuantityForLine(item, product)) } : product; }));
    setJournals((current) => [{ id: nextReference("JV", current), date: todayLabel(), memo: `Sales invoice ${id} / revenue ${money(total)} / COGS ${money(cost)}`, debit: total + cost, credit: total + cost, state: "Posted" }, ...current]);
    setSelectedInvoice(invoice);
    replaceDialogRoute("invoice", invoice.id);
    setNotice(`${id} posted. Inventory and ledger were updated.`);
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
      target_items: cart.map((item) => {
        const pricing = calculateSaleLine(item, item);
        return { productId: item.id, cartonQuantity: pricing.cartons, pieceQuantity: pricing.pieces, itemQuantity: pricing.items, applyWholesaleRate: Boolean(item.applyWholesaleRate) };
      }),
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
    const receiptLines = lines.map((line) => ({ ...line, ...calculateStockReceiptLine(line, line) }));
    const receivedItems = receiptLines.reduce((sum, line) => sum + line.quantityInItems, 0);
    const receiptTotal = Math.round((Number(total) + Number.EPSILON) * 100) / 100;
    setPurchases((current) => [{ id, supplier, product: receiptLines.map((line) => line.name).join(", "), unit: receiptLines.length === 1 ? receiptLines[0].unit : `${receiptLines.length} products`, quantity: receivedItems, quantityInItems: receivedItems, amount: receiptTotal, status, date: "Today", lines: receiptLines }, ...current]);
    setProducts((current) => current.map((product) => {
      const line = receiptLines.find((entry) => entry.id === product.id);
      if (!line) return product;
      const currentStock = Math.max(0, Number(product.stock) || 0);
      const nextStock = currentStock + line.quantityInItems;
      const averageCost = nextStock ? ((currentStock * unitCost(product)) + line.total) / nextStock : line.total / Math.max(line.quantityInItems, 1);
      return { ...product, supplier, stock: nextStock, cost: Math.round(averageCost * 10000) / 10000 };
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
        target_items: cart.map((item) => {
          const pricing = calculateSaleLine(item, item);
          return { productId: item.id, cartonQuantity: pricing.cartons, pieceQuantity: pricing.pieces, itemQuantity: pricing.items, applyWholesaleRate: Boolean(item.applyWholesaleRate) };
        }),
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
    openDialogRoute("delete", item.invitation_id || item.user_id || item.id || item.name || item.email, kind);
  };
  const handleDeleteSale = (sale, rawInvoice = null) => openDeleteDialog("sale", sale, rawInvoice);
  const manager = isManagerRole(memberRole);
  const salesperson = memberRole === "salesperson";
  const visibleNav = manager ? nav : [{ id: "sales", label: "Sales", icon: Receipt24Regular }];
  const [moreOpen, setMoreOpen] = useState(false);

  if (supabase && !hydrated) return <main className="auth-loading"><span></span><span></span><span></span></main>;

  const content = {
    overview: <Dashboard sales={sales} products={products} onSell={openSaleDialog} onAddStock={openStockDialog} onAddProduct={() => openProduct()} onAddExpense={openExpenseDialog} setView={navigateToView} />,
    sales: <SalesView sales={sales} personal={salesperson} onSell={openSaleDialog} onOpenInvoice={openInvoice} onEditSale={handleEditSale} onDeleteSale={handleDeleteSale} />,
    purchases: <PurchasesView purchases={purchases} onPurchase={openStockDialog} />,
    inventory: <InventoryView products={products} onAddStock={openStockDialog} onAddProduct={() => openProduct()} onEditProduct={editProduct} onDeleteProduct={(product) => openDeleteDialog("product", product)} />,
    contacts: <ContactsView contacts={contacts} onAddCustomer={() => openContact("Customer")} onAddSupplier={() => openContact("Supplier")} onEditContact={editContact} onDeleteContact={(contact) => openDeleteDialog("contact", contact)} />,
    suppliers: <SuppliersView contacts={contacts} onAddSupplier={() => openContact("Supplier")} onAddProduct={(supplier) => openProduct(null, supplier.id || supplier.name)} onEditContact={editContact} onDeleteContact={(contact) => openDeleteDialog("contact", contact)} />,
    accounting: <AccountingView journals={journals} onJournal={openJournalDialog} onExpense={openExpenseDialog} />,
    reports: <ReportsView />,
    "sales-team": <SalesTeamView members={teamMembers} invoices={teamInvoices} cloudReady={cloudReady} loading={teamLoading} inviteOpen={inviteOpen} invitePage={route.page && route.dialog === "invite"} onInviteOpenChange={changeInviteDialog} onInvite={inviteSalesperson} onRemove={(member) => openDeleteDialog("salesperson", member)} onRefresh={refreshSalesTeam} onOpenInvoice={openInvoice} onEditSale={handleEditSale} onDeleteSale={handleDeleteSale} />,
    settings: <SettingsView cloudReady={cloudReady} canManage={manager} />,
  }[view];

  const allNavItems = [...nav, ...moreNav];

  return <main className={route.page ? "app-shell route-page-shell" : "app-shell"}>
    <aside className="sidebar">
      <div className="brand"><span className="brand-mark"><Building24Regular /></span><div><strong>Bismillah G.</strong><Text>Store accountant</Text></div></div>
      <button className="business-switcher" onClick={() => !cloudReady && setBusiness(business === "Bismillah G. Traders" ? "Bismillah G. Mart" : "Bismillah G. Traders")}><span>{business.slice(0, 1)}</span><div><strong>{business}</strong><Text>PKR / Current period</Text></div><ChevronDown16Regular /></button>
      <nav className="sidebar-nav">{visibleNav.map((item) => {
        const Icon = item.icon;
        return <button className={view === item.id ? "nav-item active" : "nav-item"} onClick={() => navigateToView(item.id)} key={item.id}><Icon /><span>{item.label}</span>{item.id === "inventory" && lowStockCount ? <Badge appearance="filled" color="warning">{lowStockCount}</Badge> : null}</button>;
      })}
      {manager ? <div className="more-nav-wrapper"><button className={`nav-item more-toggle ${moreOpen ? "active" : ""}`} onClick={() => setMoreOpen((prev) => !prev)}><Navigation24Regular /><span>More</span><ChevronDown16Regular /></button>
      {moreOpen ? <div className="more-dropdown">{moreNav.map((item) => { const Icon = item.icon; return <button className={view === item.id ? "nav-item active" : "nav-item"} onClick={() => { navigateToView(item.id); setMoreOpen(false); }} key={item.id}><Icon /><span>{item.label}</span></button>; })}</div> : null}</div> : null}
      </nav>
      <div className="sidebar-bottom">{manager ? <button className="nav-item sell-button" onClick={openSaleDialog}><Add24Regular /><span>New sale</span></button> : null}<div className="owner"><span>{sellerName.split(/\s+/).map((part) => part[0]).join("").slice(0, 2).toUpperCase()}</span><div><strong>{sellerName}</strong><Text>{salesperson ? "Salesperson" : "Owner"}</Text></div></div></div>
    </aside>
    <section className="mobile-bar"><div className="brand-mark"><Building24Regular /></div><Text>{business}</Text></section>
    <section className="workspace">
      <header className="topbar"><div className="crumb"><Text>{salesperson ? "My sales workspace" : "Business ledger"}</Text><span>/</span><strong>{allNavItems.find((item) => item.id === view)?.label || "Settings"}</strong></div><div className="top-actions"><div className={cloudReady ? "sync-state synced" : "sync-state"}><span></span>{cloudReady ? "Cloud sync active" : "Saved locally"}</div></div></header>
      <div className="page-content">{content}</div>
    </section>
    <nav className={salesperson ? "mobile-nav salesperson-mobile-nav" : "mobile-nav"}>{visibleNav.map((item) => { const Icon = item.icon; return <button className={view === item.id ? "mobile-nav-item active" : "mobile-nav-item"} key={item.id} onClick={() => navigateToView(item.id)}><Icon /><span>{item.label}</span></button>; })}<button className={`mobile-nav-item ${moreOpen ? "active" : ""}`} onClick={() => setMoreOpen((prev) => !prev)}><Navigation24Regular /><span>More</span></button><button className="mobile-sell" onClick={openSaleDialog}><Add24Regular /><span>Sell</span></button></nav>
    {moreOpen ? <div className="mobile-overlay" onClick={() => setMoreOpen(false)}><div className="mobile-menu" onClick={(e) => e.stopPropagation()}>{moreNav.map((item) => { const Icon = item.icon; return <button className={view === item.id ? "mobile-nav-item active" : "mobile-nav-item"} key={item.id} onClick={() => { navigateToView(item.id); setMoreOpen(false); }}><Icon /><span>{item.label}</span></button>; })}</div></div> : null}
    {notice ? <div className="notice"><CheckmarkCircle20Filled />{notice}<button onClick={() => setNotice("")} aria-label="Dismiss notification"><Dismiss24Regular /></button></div> : null}
    <EnhancedSaleDialog page={route.page && route.dialog === "sale"} open={saleOpen} onOpenChange={changeSaleDialog} products={products} customers={customers} defaultSeller={sellerName} onCreateCustomer={salesperson ? undefined : addContact} onAddProduct={manager ? () => openProduct("sale") : undefined} onComplete={salesperson ? postSalespersonSale : postSale} lockSeller={salesperson} />
    <EnhancedSaleEditDialog page={route.page && route.dialog === "sale-edit"} open={saleEditOpen} onOpenChange={changeSaleEditDialog} products={products} customers={customers} sale={editingSale?.sale} defaultSeller={sellerName} onCreateCustomer={addContact} onAddProduct={manager ? () => openProduct("sale-edit") : undefined} onComplete={handleUpdateSale} />
    <InvoiceDialog invoice={selectedInvoice} business={business} busy={invoiceBusy} onOpenChange={closeInvoice} onPrint={handleInvoicePrint} onDownload={handleInvoiceDownload} onEdit={selectedInvoice ? () => handleEditSale(selectedInvoice, selectedInvoice.databaseId ? teamInvoices.find((inv) => inv.id === selectedInvoice.databaseId) : null) : undefined} onDelete={selectedInvoice ? () => handleDeleteSale(selectedInvoice, selectedInvoice.databaseId ? teamInvoices.find((inv) => inv.id === selectedInvoice.databaseId) : null) : undefined} />
    {manager ? <><ProductDialog open={productOpen} product={selectedProduct} page={route.page && route.dialog === "product"} defaultSupplier={suppliers.find((supplier) => (supplier.id || supplier.name) === route.supplierId)?.name || (route.supplierId && !selectedProduct ? route.supplierId : "Not assigned")} onOpenChange={changeProductDialog} suppliers={suppliers} onCreateSupplier={addContact} onSave={saveProduct} />
    <ConfirmDeleteDialog target={deleteTarget} onOpenChange={(isOpen) => { if (!isOpen) closeActiveDialog(); }} onConfirm={confirmDelete} />
    <ExpenseDialog page={route.page && route.dialog === "expense"} open={expenseOpen} onOpenChange={changeExpenseDialog} onAdd={postExpense} />
    <ContactDialog open={contactOpen} page={route.page && route.dialog === "contact"} defaultType={contactType} contact={selectedContact} onOpenChange={changeContactDialog} onSave={saveContact} />
    <JournalDialog page={route.page && route.dialog === "journal"} open={journalOpen} onOpenChange={changeJournalDialog} onAdd={postJournal} />
    <AddStockDialog open={purchaseOpen} page={route.page && route.dialog === "stock"} defaultSupplier={suppliers.find((supplier) => (supplier.id || supplier.name) === route.supplierId)?.name || ""} onOpenChange={changeStockDialog} products={products} suppliers={suppliers} onCreateSupplier={addContact} onAddProduct={() => openProduct("purchase")} onComplete={postPurchase} /></> : null}
  </main>;
}

export default AccountantApp;
