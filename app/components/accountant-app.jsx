"use client";

import { useEffect, useMemo, useState } from "react";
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
  Edit20Regular,
  Home24Regular,
  Money24Regular,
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
  unit: "pcs",
  price: "",
  cost: "",
  stock: "",
  reorder: "",
  supplier: "Not assigned",
};

const nav = [
  { id: "overview", label: "Overview", icon: Home24Regular },
  { id: "sales", label: "Sales", icon: Receipt24Regular },
  { id: "purchases", label: "Purchases", icon: Cart24Regular },
  { id: "inventory", label: "Inventory", icon: Box24Regular },
  { id: "contacts", label: "Contacts", icon: People24Regular },
  { id: "suppliers", label: "Suppliers", icon: Building24Regular },
  { id: "accounting", label: "Accounting", icon: Wallet24Regular },
  { id: "reports", label: "Reports", icon: ChartMultiple24Regular },
];

function money(value) {
  return currency.format(value || 0);
}

function unitCost(product) {
  const cost = Number(product?.cost);
  if (Number.isFinite(cost) && cost > 0) return cost;
  return Number(product?.price) || 0;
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

function RecordsTable({ rows, type = "sale", onOpenInvoice }) {
  const hasInvoiceAction = type === "sale" && Boolean(onOpenInvoice);
  return (
    <div className="table-shell">
      <div className={`table-head table-grid ${hasInvoiceAction ? "has-invoice-action" : ""}`}>
        <Text>Reference</Text><Text>{type === "journal" ? "Details" : type === "sale" ? "Customer" : "Supplier"}</Text><Text>{type === "journal" ? "Date" : type === "sale" ? "Payment" : "Date"}</Text><Text>Amount</Text><Text>Status</Text>
        {hasInvoiceAction ? <Text>Invoice</Text> : null}
      </div>
      <div className="table-body">
        {!rows.length ? <EmptyState icon={DocumentBulletList24Regular} title="Nothing recorded yet" description="Your entries will appear here after you add them." /> : rows.map((row) => (
          <div className={`table-row table-grid ${hasInvoiceAction ? "has-invoice-action" : ""}`} key={row.id}>
            <strong>{row.id}</strong>
            <Text>{type === "journal" ? row.memo : type === "sale" ? row.customer : row.supplier}</Text>
            <Text>{type === "journal" ? row.date : type === "sale" ? row.method : row.date}</Text>
            <strong>{money(type === "journal" ? row.debit : row.amount)}</strong>
            <Badge appearance="tint" color={statusColor(type === "journal" ? row.state : row.status)}>{type === "journal" ? row.state : row.status}</Badge>
            {hasInvoiceAction ? <Button appearance="subtle" size="small" icon={<Print20Regular />} onClick={() => onOpenInvoice(row)}>View</Button> : null}
          </div>
        ))}
      </div>
    </div>
  );
}

function Dashboard({ sales, products, onSell, onAddProduct, onAddExpense, setView }) {
  const todaySales = sales.reduce((sum, sale) => sum + sale.amount, 0);
  const paidSales = sales.filter((sale) => sale.status === "Paid").reduce((sum, sale) => sum + sale.amount, 0);
  const lowStock = products.filter((product) => product.stock <= product.reorder);

  return (
    <>
      <SectionTitle
        title="A clear picture of today."
        description="Track money, stock, and outstanding balances before they become problems."
        action={<div className="title-actions"><Button appearance="subtle" icon={<DocumentAdd24Regular />} onClick={onAddExpense}>Add expense</Button><Button appearance="primary" icon={<Add24Regular />} onClick={onSell}>New sale</Button></div>}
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
          <h2>Keep your books current.</h2>
          <Text>Every entry records the stock and financial impact together.</Text>
          <div className="quick-actions">
            <Button icon={<Receipt24Regular />} onClick={onSell}>Record sale</Button>
            <Button icon={<Box24Regular />} onClick={onAddProduct}>Add product</Button>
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
              <div><strong>{product.name}</strong><Text>{product.stock} {product.unit} on hand</Text></div>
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

function SalesView({ sales, onSell, onOpenInvoice }) {
  return <>
    <SectionTitle title="Sales invoices" description="Record counter sales, invoice customers, and follow up on unpaid balances." action={<Button appearance="primary" icon={<Add24Regular />} onClick={onSell}>New sale</Button>} />
    <div className="section-tabs"><TabList defaultSelectedValue="all"><Tab value="all">All invoices</Tab><Tab value="paid">Paid</Tab><Tab value="due">Outstanding</Tab></TabList><Button appearance="subtle" icon={<Print20Regular />} disabled={!sales.length} onClick={() => onOpenInvoice(sales[0])}>Latest invoice</Button></div>
    <Card className="panel-card"><RecordsTable rows={sales} onOpenInvoice={onOpenInvoice} /></Card>
  </>;
}

function PurchasesView({ purchases, onPurchase }) {
  return <>
    <SectionTitle title="Purchases" description="Bring stock in, track supplier bills, and keep your inventory value accurate." action={<Button appearance="primary" icon={<Add24Regular />} onClick={onPurchase}>New purchase</Button>} />
    <Card className="panel-card"><RecordsTable rows={purchases} type="purchase" /></Card>
  </>;
}

function InventoryView({ products, onAddProduct, onEditProduct, onDeleteProduct }) {
  const [query, setQuery] = useState("");
  const stockValue = products.reduce((sum, product) => sum + (Number(product.stock) || 0) * unitCost(product), 0);
  const filteredProducts = useMemo(() => {
    const cleanQuery = query.trim().toLowerCase();
    if (!cleanQuery) return products;
    return products.filter((product) => [product.name, product.sku, product.supplier].some((value) => String(value || "").toLowerCase().includes(cleanQuery)));
  }, [products, query]);
  return <>
    <SectionTitle title="Inventory" description="Every product has an on-hand quantity, rolling average cost, and reorder point." action={<Button appearance="primary" icon={<Add24Regular />} onClick={onAddProduct}>Add product</Button>} />
    <div className="inventory-summary"><Metric label="Stock value" value={money(stockValue)} detail="Quantity × average cost" icon={Box24Regular} /><Metric label="Low stock items" value={String(products.filter((product) => product.stock <= product.reorder).length)} detail="Need attention" trend="down" icon={Warning24Regular} accent="amber" /></div>
    <Card className="panel-card product-panel">
      <div className="product-table-head"><div><Text weight="semibold" size={500}>Products</Text><Text>Weighted-average costing</Text></div><div className="search-field"><Search20Regular /><Input aria-label="Search products" placeholder="Find a product" value={query} onChange={(_, data) => setQuery(data.value)} /></div></div>
      <div className="product-list">
        {filteredProducts.length ? filteredProducts.map((product) => <div className="product-row" key={product.id}>
          <div className="product-mark">{product.name.slice(0, 1)}</div>
          <div className="product-identity"><strong>{product.name}</strong><Text>{product.sku} / {product.supplier}</Text></div>
          <div className="product-stats"><div><Text>On hand</Text><strong>{product.stock} {product.unit}</strong></div><div><Text>Avg. cost</Text><strong>{money(unitCost(product))}</strong></div><div><Text>Sell price</Text><strong>{money(product.price)}</strong></div></div>
          <Badge className="product-status" appearance="tint" color={product.stock <= product.reorder ? "warning" : "success"}>{product.stock <= product.reorder ? "Low stock" : "In stock"}</Badge>
          <div className="product-actions"><Button appearance="subtle" size="small" icon={<Edit20Regular />} onClick={() => onEditProduct(product)}>Edit</Button><Button className="delete-product-button" appearance="subtle" size="small" icon={<Delete20Regular />} onClick={() => onDeleteProduct(product)}>Delete</Button></div>
        </div>) : products.length ? <EmptyState icon={Search20Regular} title="No matching products" description="Try a different name, SKU, or supplier." /> : <EmptyState icon={Box24Regular} title="No products yet" description="Add a product to start tracking stock and creating invoices." action={<Button appearance="primary" icon={<Add24Regular />} onClick={onAddProduct}>Add your first product</Button>} />}
      </div>
    </Card>
  </>;
}

function ContactsView({ contacts, onAddCustomer, onAddSupplier }) {
  const customers = contacts.filter((contact) => contact.type === "Customer" || contact.type === "Both");
  const suppliers = contacts.filter((contact) => contact.type === "Supplier" || contact.type === "Both");
  return <>
    <SectionTitle title="Customers and suppliers" description="Keep contact details and outstanding balances close to each transaction." action={<div className="title-actions"><Button appearance="secondary" icon={<Building24Regular />} onClick={onAddSupplier}>Add supplier</Button><Button appearance="primary" icon={<PersonAdd24Regular />} onClick={onAddCustomer}>Add customer</Button></div>} />
    <div className="contact-grid"><ContactList title="Customers" contacts={customers} /><ContactList title="Suppliers" contacts={suppliers} /></div>
  </>;
}

function SuppliersView({ contacts, onAddSupplier }) {
  const suppliers = contacts.filter((contact) => contact.type === "Supplier" || contact.type === "Both");
  return <>
    <SectionTitle title="Suppliers" description="Choose suppliers while adding products and recording stock purchases." action={<Button appearance="primary" icon={<Add24Regular />} onClick={onAddSupplier}>Add supplier</Button>} />
    <Card className="panel-card contact-panel"><ContactListContent title="Suppliers" contacts={suppliers} emptyAction={<Button appearance="primary" icon={<Add24Regular />} onClick={onAddSupplier}>Add your first supplier</Button>} /></Card>
  </>;
}

function ContactList({ title, contacts }) {
  return <Card className="panel-card contact-panel"><ContactListContent title={title} contacts={contacts} /></Card>;
}

function ContactListContent({ title, contacts, emptyAction }) {
  return <><CardHeader header={<Text weight="semibold" size={500}>{title}</Text>} /><div className="contact-list">{contacts.length ? contacts.map((contact) => <div className="contact-row" key={contact.id || contact.name}><span className="contact-initial">{contact.name.slice(0, 1)}</span><div><strong>{contact.name}</strong><Text>{contact.phone}</Text></div><div className={contact.balance ? "has-balance" : ""}><Text>Balance</Text><strong>{money(contact.balance)}</strong></div></div>) : <EmptyState icon={People24Regular} title={`No ${title.toLowerCase()} yet`} description={`Add a ${title.slice(0, -1).toLowerCase()} to select it during transactions.`} action={emptyAction} />}</div></>;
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

function SettingsView({ cloudReady }) {
  return <>
    <SectionTitle title="Business settings" description="Configure this business and connect cloud storage before inviting more people." />
    <div className="settings-grid"><Card className="panel-card settings-card"><h2>Business profile</h2><Field label="Business name"><Input defaultValue="Bismillah G. Traders" /></Field><Field label="Currency"><Dropdown defaultValue="Pakistani Rupee"><Option>Pakistani Rupee (PKR)</Option></Dropdown></Field><Button appearance="primary">Save changes</Button></Card><Card className="panel-card settings-card"><h2>Cloud data</h2><div className={`connection-state ${cloudReady ? "ready" : "demo"}`}>{cloudReady ? <CheckmarkCircle20Filled /> : <Warning24Regular />}<div><strong>{cloudReady ? "Supabase connected" : "Local-only storage"}</strong><Text>{cloudReady ? "Your authenticated data is ready to sync." : "Add your Supabase environment variables to enable protected cloud storage."}</Text></div></div><Button appearance="subtle" icon={<ArrowDownload20Regular />}>Export backup</Button></Card></div>
  </>;
}

function QuickPartyPicker({ label, type, contacts, value, onChange, onCreate, emptyLabel }) {
  const [adding, setAdding] = useState(false);
  const [name, setName] = useState("");
  const create = () => {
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
      <Button appearance="secondary" icon={<Add24Regular />} onClick={() => setAdding((current) => !current)}>{adding ? "Close" : `New ${label.toLowerCase()}`}</Button>
    </div>
    {adding ? <div className="quick-add-row">
      <Input autoFocus value={name} onChange={(_, data) => setName(data.value)} placeholder={`${label} name`} onKeyDown={(event) => { if (event.key === "Enter") create(); }} />
      <Button appearance="primary" disabled={!name.trim()} onClick={create}>Add and select</Button>
    </div> : null}
  </div>;
}

function SaleDialog({ open, onOpenChange, products, customers, defaultSeller, onCreateCustomer, onAddProduct, onComplete }) {
  const [cart, setCart] = useState([]);
  const [customer, setCustomer] = useState("Walk-in customer");
  const [seller, setSeller] = useState(defaultSeller || "Store staff");
  const [method, setMethod] = useState("Cash");
  useEffect(() => { if (open && defaultSeller) setSeller(defaultSeller); }, [defaultSeller, open]);
  const total = cart.reduce((sum, item) => sum + item.price * item.quantity, 0);
  const addProduct = (product) => setCart((current) => {
    const exists = current.find((item) => item.id === product.id);
    return exists ? current.map((item) => item.id === product.id ? { ...item, quantity: item.quantity + 1 } : item) : [...current, { ...product, quantity: 1 }];
  });
  const changeQuantity = (id, delta) => setCart((current) => current.map((item) => item.id === id ? { ...item, quantity: Math.max(0, item.quantity + delta) } : item).filter((item) => item.quantity));
  const complete = () => { if (!cart.length || !seller.trim()) return; onComplete({ cart, customer, seller: seller.trim(), method, total }); setCart([]); setCustomer("Walk-in customer"); setSeller(defaultSeller || "Store staff"); setMethod("Cash"); onOpenChange(false); };
  return <Dialog open={open} onOpenChange={(_, data) => onOpenChange(data.open)}><DialogSurface className="transaction-dialog"><DialogBody><DialogTitle action={<Button appearance="subtle" icon={<Dismiss24Regular />} aria-label="Close sale" onClick={() => onOpenChange(false)} />}>Create sales invoice</DialogTitle><DialogContent><div className="pos-layout"><div className="pos-products"><div className="dialog-intro dialog-intro-action"><div><Text>Select products</Text><span>Tap a product to add it to the invoice.</span></div><Button appearance="subtle" size="small" icon={<Add24Regular />} onClick={onAddProduct}>New product</Button></div><div className="pos-product-list">{products.length ? products.map((product) => <button className="pos-product" onClick={() => addProduct(product)} key={product.id} disabled={!product.stock}><span>{product.name.slice(0, 1)}</span><div><strong>{product.name}</strong><small>{product.stock} {product.unit} available</small></div><b>{money(product.price)}</b></button>) : <EmptyState icon={Box24Regular} title="No products yet" description="Add a product before creating an invoice." action={<Button appearance="primary" icon={<Add24Regular />} onClick={onAddProduct}>Add product</Button>} />}</div></div><div className="cart-panel"><div className="dialog-intro"><Text>Invoice summary</Text><span>{cart.length ? `${cart.length} product type${cart.length === 1 ? "" : "s"}` : "No products selected"}</span></div><div className="cart-lines">{cart.length ? cart.map((item) => <div className="cart-line" key={item.id}><div><strong>{item.name}</strong><Text>{money(item.price)} each</Text></div><div className="quantity-control"><Button appearance="subtle" size="small" aria-label={`Remove one ${item.name}`} onClick={() => changeQuantity(item.id, -1)}>-</Button><span>{item.quantity}</span><Button appearance="subtle" size="small" aria-label={`Add one ${item.name}`} onClick={() => changeQuantity(item.id, 1)} disabled={item.quantity >= item.stock}>+</Button></div><strong>{money(item.price * item.quantity)}</strong></div>) : <EmptyState icon={Cart24Regular} title="Invoice is empty" description="Select a product to begin." />}</div><div className="invoice-fields"><QuickPartyPicker label="Customer" type="Customer" contacts={customers} value={customer} onChange={setCustomer} onCreate={onCreateCustomer} emptyLabel="Walk-in customer" /><Field label="Sold by" required><Input value={seller} onChange={(_, data) => setSeller(data.value)} /></Field><Field label="Payment"><Dropdown value={method} selectedOptions={[method]} onOptionSelect={(_, data) => setMethod(data.optionValue)}><Option value="Cash">Cash</Option><Option value="Card">Card</Option><Option value="Bank">Bank transfer</Option><Option value="Credit">Pay later</Option></Dropdown></Field></div><div className="cart-total"><span>Invoice total</span><strong>{money(total)}</strong></div></div></div></DialogContent><DialogActions><Button appearance="secondary" onClick={() => onOpenChange(false)}>Cancel</Button><Button appearance="primary" disabled={!cart.length || !seller.trim()} onClick={complete}>Post invoice</Button></DialogActions></DialogBody></DialogSurface></Dialog>;
}

function InvoiceDialog({ invoice, business, busy, onOpenChange, onPrint, onDownload }) {
  if (!invoice) return null;
  const lines = invoiceLines(invoice);
  return <Dialog open={Boolean(invoice)} onOpenChange={(_, data) => { if (!data.open) onOpenChange(); }}><DialogSurface className="invoice-dialog"><DialogBody><DialogTitle action={<Button appearance="subtle" icon={<Dismiss24Regular />} aria-label="Close invoice" onClick={onOpenChange} />}>Sales invoice {invoice.id}</DialogTitle><DialogContent><article className="invoice-paper"><header className="invoice-head"><div><span className="invoice-brand">{business}</span><Text>Sales invoice</Text></div><div><strong>{invoice.id}</strong><Text>{invoice.date || invoice.createdAt || "Recorded sale"}</Text></div></header><section className="invoice-meta"><div><Text>Customer</Text><strong>{invoice.customer || "Walk-in customer"}</strong></div><div><Text>Sold by</Text><strong>{invoice.seller || "Store staff"}</strong></div><div><Text>Payment</Text><strong>{invoice.method || "Not recorded"}</strong></div><div><Text>Status</Text><Badge appearance="tint" color={statusColor(invoice.status)}>{invoice.status || "Paid"}</Badge></div></section><div className="invoice-table"><div className="invoice-table-head"><Text>Product</Text><Text>Quantity</Text><Text>Unit price</Text><Text>Total</Text></div>{lines.map((line) => <div className="invoice-line" key={line.id || line.name}><strong>{line.name || "Product"}</strong><Text>{line.quantity || 0} {line.unit || ""}</Text><Text>{money(line.unitPrice)}</Text><strong>{money(line.lineTotal)}</strong></div>)}</div><footer className="invoice-total"><span>Invoice total</span><strong>{money(invoice.amount)}</strong></footer></article></DialogContent><DialogActions><Button appearance="secondary" icon={<Print20Regular />} onClick={onPrint}>Print</Button><Button appearance="primary" icon={<ArrowDownload20Regular />} disabled={busy} onClick={onDownload}>{busy ? "Creating PDF" : "Download PDF"}</Button></DialogActions></DialogBody></DialogSurface></Dialog>;
}

function ProductDialog({ open, product, onOpenChange, suppliers, onCreateSupplier, onSave }) {
  const [form, setForm] = useState(emptyProductForm);
  const isEditing = Boolean(product);
  useEffect(() => {
    if (!open) return;
    setForm(product ? {
      name: product.name || "",
      sku: product.sku === "No SKU" ? "" : product.sku || "",
      category: product.category || "General",
      unit: product.unit || "pcs",
      price: String(product.price ?? ""),
      cost: String(product.cost ?? ""),
      stock: String(product.stock ?? ""),
      reorder: String(product.reorder ?? ""),
      supplier: product.supplier || "Not assigned",
    } : emptyProductForm);
  }, [open, product]);
  const change = (key, value) => setForm((current) => ({ ...current, [key]: value }));
  const submit = () => {
    if (!form.name.trim() || form.price === "") return;
    onSave({ id: product?.id || `p-${Date.now()}`, name: form.name.trim(), sku: form.sku.trim() || "No SKU", category: form.category, unit: form.unit, price: Number(form.price), cost: Number(form.cost || form.price), stock: Math.max(0, Number(form.stock || 0)), reorder: Math.max(0, Number(form.reorder || 0)), supplier: form.supplier });
    setForm(emptyProductForm);
    onOpenChange(false);
  };
  return <Dialog open={open} onOpenChange={(_, data) => onOpenChange(data.open)}><DialogSurface><DialogBody><DialogTitle action={<Button appearance="subtle" icon={<Dismiss24Regular />} aria-label="Close product dialog" onClick={() => onOpenChange(false)} />}>{isEditing ? "Edit product" : "Add product"}</DialogTitle><DialogContent><Text className="dialog-helper">{isEditing ? "Update product details or enter the correct stock currently on hand. Stock changes are recorded in the accounting journal." : "Product name and selling price are required. If cost price is blank, the selling price is used for opening stock value."}</Text><div className="form-grid product-form"><Field className="full-field" label="Product name" required><Input autoFocus value={form.name} onChange={(_, data) => change("name", data.value)} placeholder="Enter product name" /></Field><Field label="Category"><Dropdown value={form.category} selectedOptions={[form.category]} onOptionSelect={(_, data) => change("category", data.optionValue)}><Option value="General">General</Option><Option value="Stock item">Stock item</Option><Option value="Service">Service</Option></Dropdown></Field><Field label="Unit"><Dropdown value={form.unit} selectedOptions={[form.unit]} onOptionSelect={(_, data) => change("unit", data.optionValue)}><Option value="pcs">Pieces</Option><Option value="pack">Packs</Option><Option value="box">Boxes</Option><Option value="kg">Kilograms</Option><Option value="litre">Litres</Option><Option value="metre">Metres</Option></Dropdown></Field><Field label="Selling price (PKR)" required><Input type="number" min="0" value={form.price} onChange={(_, data) => change("price", data.value)} placeholder="0" /></Field><Field label="Cost price (PKR)" hint="Uses selling price when left blank"><Input type="number" min="0" value={form.cost} onChange={(_, data) => change("cost", data.value)} placeholder={form.price || "0"} /></Field><Field label={isEditing ? "Current stock" : "Opening stock"} hint={isEditing ? "Enter the physical quantity on hand" : undefined}><Input type="number" min="0" value={form.stock} onChange={(_, data) => change("stock", data.value)} placeholder="0" /></Field><Field label="Low-stock alert at"><Input type="number" min="0" value={form.reorder} onChange={(_, data) => change("reorder", data.value)} placeholder="0" /></Field><Field className="full-field" label="SKU or barcode"><Input value={form.sku} onChange={(_, data) => change("sku", data.value)} placeholder="Optional" /></Field><div className="full-field"><QuickPartyPicker label="Supplier" type="Supplier" contacts={suppliers} value={form.supplier} onChange={(value) => change("supplier", value)} onCreate={onCreateSupplier} emptyLabel="Not assigned" /></div></div></DialogContent><DialogActions><Button appearance="secondary" onClick={() => onOpenChange(false)}>Cancel</Button><Button appearance="primary" disabled={!form.name.trim() || form.price === ""} onClick={submit}>{isEditing ? "Save changes" : "Save product"}</Button></DialogActions></DialogBody></DialogSurface></Dialog>;
}

function DeleteProductDialog({ product, onOpenChange, onConfirm }) {
  return <Dialog open={Boolean(product)} onOpenChange={(_, data) => { if (!data.open) onOpenChange(); }}><DialogSurface className="confirm-dialog"><DialogBody><DialogTitle action={<Button appearance="subtle" icon={<Dismiss24Regular />} aria-label="Close delete confirmation" onClick={onOpenChange} />}>Delete {product?.name || "product"}?</DialogTitle><DialogContent><div className="delete-warning"><Warning24Regular /><div><strong>This product will be removed from inventory.</strong><Text>It will no longer appear in sales or purchase selectors. Existing invoices and transaction records will stay unchanged.</Text></div></div></DialogContent><DialogActions><Button appearance="secondary" onClick={onOpenChange}>Keep product</Button><Button className="danger-button" appearance="primary" icon={<Delete20Regular />} onClick={onConfirm}>Delete product</Button></DialogActions></DialogBody></DialogSurface></Dialog>;
}

function ExpenseDialog({ open, onOpenChange, onAdd }) {
  const [name, setName] = useState(""); const [amount, setAmount] = useState(""); const [method, setMethod] = useState("Cash");
  const submit = () => { if (!name || !amount) return; onAdd({ name, amount: Number(amount), method }); setName(""); setAmount(""); onOpenChange(false); };
  return <Dialog open={open} onOpenChange={(_, data) => onOpenChange(data.open)}><DialogSurface><DialogBody><DialogTitle>Record an expense</DialogTitle><DialogContent><div className="form-grid"><Field className="full-field" label="Expense description" required><Input value={name} onChange={(_, data) => setName(data.value)} placeholder="e.g. Shop electricity" /></Field><Field label="Amount (PKR)" required><Input type="number" value={amount} onChange={(_, data) => setAmount(data.value)} /></Field><Field label="Paid from"><Dropdown value={method} onOptionSelect={(_, data) => setMethod(data.optionText)}><Option>Cash</Option><Option>Bank</Option></Dropdown></Field><Field className="full-field" label="Notes"><Textarea placeholder="Optional note" /></Field></div></DialogContent><DialogActions><Button appearance="secondary" onClick={() => onOpenChange(false)}>Cancel</Button><Button appearance="primary" onClick={submit}>Post expense</Button></DialogActions></DialogBody></DialogSurface></Dialog>;
}

function ContactDialog({ open, defaultType, onOpenChange, onAdd }) {
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [type, setType] = useState(defaultType || "Customer");
  const [balance, setBalance] = useState("");
  useEffect(() => { if (open) setType(defaultType || "Customer"); }, [defaultType, open]);
  const label = type === "Both" ? "contact" : type.toLowerCase();
  const submit = () => { if (!name.trim()) return; onAdd({ id: `c-${Date.now()}`, name: name.trim(), phone: phone.trim() || "No phone added", type, balance: Number(balance || 0) }); setName(""); setPhone(""); setBalance(""); onOpenChange(false); };
  return <Dialog open={open} onOpenChange={(_, data) => onOpenChange(data.open)}><DialogSurface><DialogBody><DialogTitle action={<Button appearance="subtle" icon={<Dismiss24Regular />} aria-label="Close contact dialog" onClick={() => onOpenChange(false)} />}>Add {label}</DialogTitle><DialogContent><Text className="dialog-helper">A name is enough to start. Phone and opening balance are optional.</Text><div className="form-grid"><Field className="full-field" label="Name" required><Input autoFocus value={name} onChange={(_, data) => setName(data.value)} placeholder={`Enter ${label} name`} /></Field><Field label="Contact type"><Dropdown value={type} selectedOptions={[type]} onOptionSelect={(_, data) => setType(data.optionValue)}><Option value="Customer">Customer</Option><Option value="Supplier">Supplier</Option><Option value="Both">Customer and supplier</Option></Dropdown></Field><Field label="Phone"><Input type="tel" value={phone} onChange={(_, data) => setPhone(data.value)} placeholder="Optional" /></Field><Field className="full-field" label="Opening balance (PKR)"><Input type="number" value={balance} onChange={(_, data) => setBalance(data.value)} placeholder="0" /></Field></div></DialogContent><DialogActions><Button appearance="secondary" onClick={() => onOpenChange(false)}>Cancel</Button><Button appearance="primary" disabled={!name.trim()} onClick={submit}>Save {label}</Button></DialogActions></DialogBody></DialogSurface></Dialog>;
}

function JournalDialog({ open, onOpenChange, onAdd }) {
  const [memo, setMemo] = useState(""); const [amount, setAmount] = useState("");
  const submit = () => { if (!memo || !amount) return; onAdd({ memo, amount: Number(amount) }); setMemo(""); setAmount(""); onOpenChange(false); };
  return <Dialog open={open} onOpenChange={(_, data) => onOpenChange(data.open)}><DialogSurface><DialogBody><DialogTitle>Manual journal entry</DialogTitle><DialogContent><div className="form-grid"><Field className="full-field" label="Memo" required><Input value={memo} onChange={(_, data) => setMemo(data.value)} placeholder="Reason for this entry" /></Field><Field label="Debit account"><Dropdown defaultValue="Operating Expenses"><Option>Cash on Hand</Option><Option>Bank Account</Option><Option>Operating Expenses</Option><Option>Accounts Receivable</Option></Dropdown></Field><Field label="Credit account"><Dropdown defaultValue="Cash on Hand"><Option>Cash on Hand</Option><Option>Bank Account</Option><Option>Accounts Payable</Option><Option>Owner Equity</Option></Dropdown></Field><Field className="full-field" label="Balanced amount (PKR)" required><Input type="number" value={amount} onChange={(_, data) => setAmount(data.value)} /></Field></div></DialogContent><DialogActions><Button appearance="secondary" onClick={() => onOpenChange(false)}>Cancel</Button><Button appearance="primary" onClick={submit}>Post balanced entry</Button></DialogActions></DialogBody></DialogSurface></Dialog>;
}

function PurchaseDialog({ open, onOpenChange, products, suppliers, onCreateSupplier, onAddProduct, onComplete }) {
  const [supplier, setSupplier] = useState("");
  const [productId, setProductId] = useState("");
  const [quantity, setQuantity] = useState(1);
  const [cost, setCost] = useState(0);
  const [status, setStatus] = useState("Due");
  const product = products.find((item) => item.id === productId);
  const total = quantity * cost;
  const chooseProduct = (id) => {
    const selected = products.find((item) => item.id === id);
    setProductId(id);
    if (selected) {
      setCost(selected.cost || 0);
      if (!supplier && selected.supplier && selected.supplier !== "Not assigned") setSupplier(selected.supplier);
    }
  };
  const submit = () => { if (!product || !supplier || !cost || quantity < 1) return; onComplete({ product, supplier, quantity: Number(quantity), cost: Number(cost), total, status }); setSupplier(""); setProductId(""); setQuantity(1); setCost(0); setStatus("Due"); onOpenChange(false); };
  return <Dialog open={open} onOpenChange={(_, data) => onOpenChange(data.open)}><DialogSurface><DialogBody><DialogTitle action={<Button appearance="subtle" icon={<Dismiss24Regular />} aria-label="Close purchase dialog" onClick={() => onOpenChange(false)} />}>Record stock purchase</DialogTitle><DialogContent>{products.length ? <div className="form-grid"><div className="full-field"><QuickPartyPicker label="Supplier" type="Supplier" contacts={suppliers} value={supplier} onChange={setSupplier} onCreate={onCreateSupplier} /></div><div className="full-field field-with-action"><Field label="Product" required><Dropdown placeholder="Select product" value={product?.name || ""} selectedOptions={productId ? [productId] : []} onOptionSelect={(_, data) => chooseProduct(data.optionValue)}>{products.map((item) => <Option key={item.id} value={item.id}>{item.name} ({item.stock} {item.unit})</Option>)}</Dropdown></Field><Button appearance="secondary" icon={<Add24Regular />} onClick={onAddProduct}>New product</Button></div><Field label="Quantity" required><Input type="number" min="1" value={String(quantity)} onChange={(_, data) => setQuantity(Math.max(1, Number(data.value) || 1))} /></Field><Field label="Unit cost (PKR)" required><Input type="number" min="0" value={String(cost || "")} onChange={(_, data) => setCost(Number(data.value))} placeholder="0" /></Field><Field label="Payment"><Dropdown value={status === "Due" ? "Pay later" : "Paid now"} selectedOptions={[status]} onOptionSelect={(_, data) => setStatus(data.optionValue)}><Option value="Due">Pay later</Option><Option value="Paid">Paid now</Option></Dropdown></Field><div className="purchase-total"><Text>Purchase total</Text><strong>{money(total)}</strong></div></div> : <EmptyState icon={Box24Regular} title="Add a product first" description="Products must exist before stock can be purchased." action={<Button appearance="primary" icon={<Add24Regular />} onClick={onAddProduct}>Add product</Button>} />}</DialogContent><DialogActions><Button appearance="secondary" onClick={() => onOpenChange(false)}>Cancel</Button><Button appearance="primary" disabled={!product || !supplier || !cost || quantity < 1} onClick={submit}>Post purchase</Button></DialogActions></DialogBody></DialogSurface></Dialog>;
}

function AccountantApp() {
  const [view, setView] = useState("overview");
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
  const [productToDelete, setProductToDelete] = useState(null);
  const [expenseOpen, setExpenseOpen] = useState(false);
  const [purchaseOpen, setPurchaseOpen] = useState(false);
  const [contactOpen, setContactOpen] = useState(false);
  const [contactType, setContactType] = useState("Customer");
  const [productReturnTo, setProductReturnTo] = useState(null);
  const [journalOpen, setJournalOpen] = useState(false);
  const [notice, setNotice] = useState("");
  const [hydrated, setHydrated] = useState(false);
  const [cloudBusinessId, setCloudBusinessId] = useState(null);
  const [cloudReady, setCloudReady] = useState(false);

  useEffect(() => {
    const stored = window.localStorage.getItem("bgt-books-v2");
    if (stored) {
      try { const data = JSON.parse(stored); setProducts(data.products || initialProducts); setSales(data.sales || initialSales); setPurchases(data.purchases || initialPurchases); setJournals(data.journals || initialJournals); setContacts(data.contacts || initialContacts); } catch { /* Ignore stale local data and keep the empty workspace. */ }
    }
    setHydrated(true);
  }, []);

  useEffect(() => {
    if (!supabase) return undefined;
    let cancelled = false;
    async function connectBusiness() {
      const { data: businesses, error: businessError } = await supabase.from("businesses").select("id, name").order("created_at", { ascending: true }).limit(1);
      if (businessError || cancelled) { if (businessError) setNotice("Cloud connection needs valid Supabase credentials."); return; }
      let activeBusiness = businesses?.[0];
      if (!activeBusiness) {
        const { data: newBusinessId, error: createError } = await supabase.rpc("create_business", { business_name: "My Store" });
        if (createError || cancelled) { if (createError) setNotice("We could not create your cloud business."); return; }
        activeBusiness = { id: newBusinessId, name: "My Store" };
      }
      const { data: snapshot, error: snapshotError } = await supabase.from("business_snapshots").select("payload").eq("business_id", activeBusiness.id).maybeSingle();
      if (snapshotError || cancelled) { if (snapshotError) setNotice("Cloud data could not be loaded."); return; }
      if (snapshot?.payload?.products) {
        setProducts(snapshot.payload.products);
        setSales(snapshot.payload.sales || []);
        setPurchases(snapshot.payload.purchases || []);
        setJournals(snapshot.payload.journals || []);
        setContacts(snapshot.payload.contacts || initialContacts);
      }
      setBusiness(activeBusiness.name);
      setCloudBusinessId(activeBusiness.id);
      setCloudReady(true);
    }
    connectBusiness();
    return () => { cancelled = true; };
  }, []);

  useEffect(() => {
    if (hydrated) window.localStorage.setItem("bgt-books-v2", JSON.stringify({ products, sales, purchases, journals, contacts }));
  }, [hydrated, products, sales, purchases, journals, contacts]);

  useEffect(() => {
    if (!supabase || !cloudBusinessId || !cloudReady) return undefined;
    const timeout = window.setTimeout(() => {
      supabase.from("business_snapshots").upsert({
        business_id: cloudBusinessId,
        payload: { products, sales, purchases, journals, contacts },
        updated_at: new Date().toISOString(),
      }).then(({ error }) => { if (error) setNotice("Cloud sync paused. Your local copy is still safe in this browser."); });
    }, 450);
    return () => window.clearTimeout(timeout);
  }, [cloudBusinessId, cloudReady, products, sales, purchases, journals, contacts]);

  useEffect(() => { if (!notice) return undefined; const timeout = window.setTimeout(() => setNotice(""), 3600); return () => window.clearTimeout(timeout); }, [notice]);

  useEffect(() => {
    if (supabase) supabase.auth.getSession().then(({ data }) => {
      const user = data.session?.user;
      if (user) setSellerName(user.user_metadata?.full_name || user.user_metadata?.name || user.email || "Store staff");
    }).catch(() => setNotice("Cloud connection needs valid Supabase credentials."));
  }, []);

  const lowStockCount = useMemo(() => products.filter((product) => product.stock <= product.reorder).length, [products]);
  const customers = useMemo(() => contacts.filter((contact) => contact.type === "Customer" || contact.type === "Both"), [contacts]);
  const suppliers = useMemo(() => contacts.filter((contact) => contact.type === "Supplier" || contact.type === "Both"), [contacts]);
  const addContact = (contact) => {
    setContacts((current) => {
      const match = current.findIndex((item) => item.name.toLowerCase() === contact.name.toLowerCase());
      if (match < 0) return [contact, ...current];
      return current.map((item, index) => index === match ? { ...item, type: item.type === contact.type ? item.type : "Both" } : item);
    });
    setNotice(`${contact.name} is ready to select.`);
  };
  const openContact = (type) => { setContactType(type); setContactOpen(true); };
  const openProduct = (returnTo = null) => {
    if (returnTo === "sale") setSaleOpen(false);
    if (returnTo === "purchase") setPurchaseOpen(false);
    setProductReturnTo(returnTo);
    setSelectedProduct(null);
    setProductOpen(true);
  };
  const editProduct = (product) => { setSelectedProduct(product); setProductReturnTo(null); setProductOpen(true); };
  const changeProductDialog = (isOpen) => {
    setProductOpen(isOpen);
    if (!isOpen && productReturnTo) {
      if (productReturnTo === "sale") setSaleOpen(true);
      if (productReturnTo === "purchase") setPurchaseOpen(true);
      setProductReturnTo(null);
    }
    if (!isOpen) setSelectedProduct(null);
  };
  const saveProduct = (product) => {
    if (!selectedProduct) {
      setProducts((current) => [product, ...current]);
      setNotice(`${product.name} added to inventory.`);
      return;
    }
    const previousStock = Math.max(0, Number(selectedProduct.stock) || 0);
    const nextStock = Math.max(0, Number(product.stock) || 0);
    const stockDifference = nextStock - previousStock;
    setProducts((current) => current.map((item) => item.id === product.id ? product : item));
    if (stockDifference !== 0) {
      const adjustmentValue = Math.abs(stockDifference * unitCost(product));
      setJournals((current) => [{ id: nextReference("JV", current), date: todayLabel(), memo: `Stock adjustment for ${product.name} / ${previousStock} ${product.unit} to ${nextStock} ${product.unit}`, debit: adjustmentValue, credit: adjustmentValue, state: "Posted" }, ...current]);
    }
    setNotice(stockDifference === 0 ? `${product.name} updated.` : `${product.name} updated. Stock adjustment recorded.`);
  };
  const deleteProduct = () => {
    if (!productToDelete) return;
    const deletedName = productToDelete.name;
    setProducts((current) => current.filter((product) => product.id !== productToDelete.id));
    setProductToDelete(null);
    setNotice(`${deletedName} deleted. Existing invoices were kept.`);
  };
  const postSale = ({ cart, customer, seller, method, total }) => {
    const id = nextReference("SAL", sales);
    const createdAt = new Date();
    const cost = cart.reduce((sum, item) => sum + unitCost(item) * item.quantity, 0);
    const items = cart.map((item) => ({ id: item.id, name: item.name, sku: item.sku, unit: item.unit, quantity: item.quantity, unitPrice: Number(item.price), lineTotal: Number(item.price) * item.quantity }));
    const invoice = { id, seller, customer, items, amount: total, subtotal: total, status: method === "Credit" ? "Due" : "Paid", method, time: nowTime(), date: new Intl.DateTimeFormat("en-PK", { dateStyle: "medium", timeStyle: "short" }).format(createdAt), createdAt: createdAt.toISOString() };
    setSales((current) => [invoice, ...current]);
    setProducts((current) => current.map((product) => { const item = cart.find((line) => line.id === product.id); return item ? { ...product, stock: product.stock - item.quantity } : product; }));
    setJournals((current) => [{ id: nextReference("JV", current), date: todayLabel(), memo: `Sales invoice ${id} / revenue ${money(total)} / COGS ${money(cost)}`, debit: total + cost, credit: total + cost, state: "Posted" }, ...current]);
    setSelectedInvoice(invoice);
    setNotice(`${id} posted. Inventory and ledger were updated.`);
  };
  const postPurchase = ({ product, supplier, quantity, cost, total, status }) => {
    const id = nextReference("PUR", purchases);
    setPurchases((current) => [{ id, supplier, amount: total, status, date: "Today" }, ...current]);
    setProducts((current) => current.map((item) => {
      if (item.id !== product.id) return item;
      const currentStock = Math.max(0, Number(item.stock) || 0);
      const purchasedQuantity = Math.max(0, Number(quantity) || 0);
      const nextStock = currentStock + purchasedQuantity;
      const averageCost = nextStock ? ((currentStock * unitCost(item)) + (purchasedQuantity * Number(cost))) / nextStock : Number(cost);
      return { ...item, supplier, stock: nextStock, cost: Math.round(averageCost * 100) / 100 };
    }));
    setJournals((current) => [{ id: nextReference("JV", current), date: todayLabel(), memo: `Purchase invoice ${id} / inventory ${money(total)}`, debit: total, credit: total, state: "Posted" }, ...current]);
    setNotice(`${id} posted. Weighted-average cost was updated.`);
  };
  const postExpense = ({ name, amount, method }) => { setJournals((current) => [{ id: nextReference("JV", current), date: todayLabel(), memo: `${name} paid from ${method}`, debit: amount, credit: amount, state: "Posted" }, ...current]); setNotice("Expense posted to the ledger."); };
  const postJournal = ({ memo, amount }) => { setJournals((current) => [{ id: nextReference("JV", current), date: todayLabel(), memo, debit: amount, credit: amount, state: "Posted" }, ...current]); setNotice("Balanced journal entry posted."); };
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
  const content = {
    overview: <Dashboard sales={sales} products={products} onSell={() => setSaleOpen(true)} onAddProduct={() => openProduct()} onAddExpense={() => setExpenseOpen(true)} setView={setView} />,
    sales: <SalesView sales={sales} onSell={() => setSaleOpen(true)} onOpenInvoice={setSelectedInvoice} />,
    purchases: <PurchasesView purchases={purchases} onPurchase={() => setPurchaseOpen(true)} />,
    inventory: <InventoryView products={products} onAddProduct={() => openProduct()} onEditProduct={editProduct} onDeleteProduct={setProductToDelete} />,
    contacts: <ContactsView contacts={contacts} onAddCustomer={() => openContact("Customer")} onAddSupplier={() => openContact("Supplier")} />,
    suppliers: <SuppliersView contacts={contacts} onAddSupplier={() => openContact("Supplier")} />,
    accounting: <AccountingView journals={journals} onJournal={() => setJournalOpen(true)} onExpense={() => setExpenseOpen(true)} />,
    reports: <ReportsView />,
    settings: <SettingsView cloudReady={cloudReady} />,
  }[view];

  return <main className="app-shell">
    <aside className="sidebar">
      <div className="brand"><span className="brand-mark"><Building24Regular /></span><div><strong>Bismillah G.</strong><Text>Store accountant</Text></div></div>
      <button className="business-switcher" onClick={() => !cloudReady && setBusiness(business === "Bismillah G. Traders" ? "Bismillah G. Mart" : "Bismillah G. Traders")}><span>{business.slice(0, 1)}</span><div><strong>{business}</strong><Text>PKR / Current period</Text></div><ChevronDown16Regular /></button>
      <nav className="sidebar-nav">{nav.map((item) => {
        const Icon = item.icon;
        return <button className={view === item.id ? "nav-item active" : "nav-item"} onClick={() => setView(item.id)} key={item.id}><Icon /><span>{item.label}</span>{item.id === "inventory" && lowStockCount ? <Badge appearance="filled" color="warning">{lowStockCount}</Badge> : null}</button>;
      })}</nav>
      <div className="sidebar-bottom"><button className={view === "settings" ? "nav-item active" : "nav-item"} onClick={() => setView("settings")}><Settings24Regular /><span>Settings</span></button><div className="owner"><span>{sellerName.split(/\s+/).map((part) => part[0]).join("").slice(0, 2).toUpperCase()}</span><div><strong>{sellerName}</strong><Text>Seller</Text></div></div></div>
    </aside>
    <section className="mobile-bar"><div className="brand-mark"><Building24Regular /></div><Text>{business}</Text><Button appearance="subtle" icon={<Search20Regular />} aria-label="Search records" /></section>
    <section className="workspace">
      <header className="topbar"><div className="crumb"><Text>Business ledger</Text><span>/</span><strong>{nav.find((item) => item.id === view)?.label || "Settings"}</strong></div><div className="top-actions"><div className={cloudReady ? "sync-state synced" : "sync-state"}><span></span>{cloudReady ? "Cloud sync active" : "Saved locally"}</div><Button appearance="subtle" icon={<Print20Regular />}>Print</Button><Button appearance="subtle" icon={<Search20Regular />} aria-label="Search records" /></div></header>
      <div className="page-content">{content}</div>
    </section>
    <nav className="mobile-nav">{[nav[0], nav[1], nav[3], nav[4]].map((item) => { const Icon = item.icon; return <button className={view === item.id ? "mobile-nav-item active" : "mobile-nav-item"} key={item.id} onClick={() => setView(item.id)}><Icon /><span>{item.label}</span></button>; })}<button className="mobile-sell" onClick={() => setSaleOpen(true)}><Add24Regular /><span>Sell</span></button></nav>
    {notice ? <div className="notice"><CheckmarkCircle20Filled />{notice}<button onClick={() => setNotice("")} aria-label="Dismiss notification"><Dismiss24Regular /></button></div> : null}
    <SaleDialog open={saleOpen} onOpenChange={setSaleOpen} products={products} customers={customers} defaultSeller={sellerName} onCreateCustomer={addContact} onAddProduct={() => openProduct("sale")} onComplete={postSale} />
    <InvoiceDialog invoice={selectedInvoice} business={business} busy={invoiceBusy} onOpenChange={() => setSelectedInvoice(null)} onPrint={handleInvoicePrint} onDownload={handleInvoiceDownload} />
    <ProductDialog open={productOpen} product={selectedProduct} onOpenChange={changeProductDialog} suppliers={suppliers} onCreateSupplier={addContact} onSave={saveProduct} />
    <DeleteProductDialog product={productToDelete} onOpenChange={() => setProductToDelete(null)} onConfirm={deleteProduct} />
    <ExpenseDialog open={expenseOpen} onOpenChange={setExpenseOpen} onAdd={postExpense} />
    <PurchaseDialog open={purchaseOpen} onOpenChange={setPurchaseOpen} products={products} suppliers={suppliers} onCreateSupplier={addContact} onAddProduct={() => openProduct("purchase")} onComplete={postPurchase} />
    <ContactDialog open={contactOpen} defaultType={contactType} onOpenChange={setContactOpen} onAdd={addContact} />
    <JournalDialog open={journalOpen} onOpenChange={setJournalOpen} onAdd={postJournal} />
  </main>;
}

export default AccountantApp;
