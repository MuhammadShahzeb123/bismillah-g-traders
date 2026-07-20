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
  DocumentAdd24Regular,
  DocumentBulletList24Regular,
  Edit20Regular,
  Home24Regular,
  Money24Regular,
  MoreHorizontal20Regular,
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

const currency = new Intl.NumberFormat("en-PK", {
  style: "currency",
  currency: "PKR",
  maximumFractionDigits: 0,
});

const initialProducts = [
  { id: "p-1", name: "Dawn Bread Large", sku: "DB-150", unit: "pcs", price: 180, cost: 132, stock: 31, reorder: 12, supplier: "Dawn Foods" },
  { id: "p-2", name: "Surf Excel 1kg", sku: "SE-100", unit: "pcs", price: 865, cost: 711, stock: 9, reorder: 10, supplier: "Kashif Distributors" },
  { id: "p-3", name: "Tapal Family Mixture", sku: "TF-900", unit: "pcs", price: 1190, cost: 956, stock: 22, reorder: 8, supplier: "Tapal Tea House" },
  { id: "p-4", name: "Nestle Milk Pack", sku: "NM-1L", unit: "pcs", price: 345, cost: 296, stock: 43, reorder: 15, supplier: "Metro Wholesale" },
  { id: "p-5", name: "National Salt 800g", sku: "NS-800", unit: "pcs", price: 145, cost: 106, stock: 7, reorder: 10, supplier: "Kashif Distributors" },
];

const initialSales = [
  { id: "SAL-1048", customer: "Walk-in customer", amount: 2840, status: "Paid", method: "Cash", time: "10:42 AM" },
  { id: "SAL-1047", customer: "Areeba Malik", amount: 1190, status: "Due", method: "Credit", time: "10:18 AM" },
  { id: "SAL-1046", customer: "Walk-in customer", amount: 690, status: "Paid", method: "Card", time: "9:56 AM" },
  { id: "SAL-1045", customer: "Rana General Store", amount: 4560, status: "Paid", method: "Bank", time: "9:41 AM" },
];

const initialPurchases = [
  { id: "PUR-308", supplier: "Metro Wholesale", amount: 18420, status: "Due", date: "Today" },
  { id: "PUR-307", supplier: "Dawn Foods", amount: 6720, status: "Paid", date: "Yesterday" },
  { id: "PUR-306", supplier: "Tapal Tea House", amount: 14340, status: "Paid", date: "18 Jul" },
];

const initialJournals = [
  { id: "JV-672", date: "20 Jul", memo: "Sales invoice SAL-1048", debit: 2840, credit: 2840, state: "Posted" },
  { id: "JV-671", date: "20 Jul", memo: "Cash expense - shop electricity", debit: 5400, credit: 5400, state: "Posted" },
  { id: "JV-670", date: "19 Jul", memo: "Purchase invoice PUR-307", debit: 6720, credit: 6720, state: "Posted" },
  { id: "JV-669", date: "18 Jul", memo: "Customer payment received", debit: 8500, credit: 8500, state: "Posted" },
];

const initialContacts = [
  { id: "c-1", name: "Areeba Malik", phone: "0301 808 1680", balance: 1190, type: "Customer" },
  { id: "c-2", name: "Rana General Store", phone: "0321 731 5142", balance: 6420, type: "Customer" },
  { id: "c-3", name: "Nadeem Mart", phone: "0307 487 2298", balance: 0, type: "Customer" },
  { id: "c-4", name: "Dawn Foods", phone: "042 111 329 246", balance: 0, type: "Supplier" },
  { id: "c-5", name: "Metro Wholesale", phone: "021 111 786 786", balance: 18420, type: "Supplier" },
  { id: "c-6", name: "Kashif Distributors", phone: "0300 815 7163", balance: 6180, type: "Supplier" },
];

const nav = [
  { id: "overview", label: "Overview", icon: Home24Regular },
  { id: "sales", label: "Sales", icon: Receipt24Regular },
  { id: "purchases", label: "Purchases", icon: Cart24Regular },
  { id: "inventory", label: "Inventory", icon: Box24Regular },
  { id: "contacts", label: "Contacts", icon: People24Regular },
  { id: "accounting", label: "Accounting", icon: Wallet24Regular },
  { id: "reports", label: "Reports", icon: ChartMultiple24Regular },
];

function money(value) {
  return currency.format(value || 0);
}

function nowTime() {
  return new Intl.DateTimeFormat("en-PK", { hour: "numeric", minute: "2-digit" }).format(new Date());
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

function RecordsTable({ rows, type = "sale" }) {
  return (
    <div className="table-shell">
      <div className="table-head table-grid">
        <Text>Reference</Text><Text>{type === "journal" ? "Details" : type === "sale" ? "Customer" : "Supplier"}</Text><Text>{type === "journal" ? "Date" : type === "sale" ? "Payment" : "Date"}</Text><Text>Amount</Text><Text>Status</Text>
      </div>
      <div className="table-body">
        {rows.map((row) => (
          <div className="table-row table-grid" key={row.id}>
            <strong>{row.id}</strong>
            <Text>{type === "journal" ? row.memo : type === "sale" ? row.customer : row.supplier}</Text>
            <Text>{type === "journal" ? row.date : type === "sale" ? row.method : row.date}</Text>
            <strong>{money(type === "journal" ? row.debit : row.amount)}</strong>
            <Badge appearance="tint" color={statusColor(type === "journal" ? row.state : row.status)}>{type === "journal" ? row.state : row.status}</Badge>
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
        <Metric label="Today's sales" value={money(todaySales)} detail="12.6% from yesterday" icon={Receipt24Regular} />
        <Metric label="Cash received" value={money(paidSales)} detail="4 paid invoices" icon={Money24Regular} accent="blue" />
        <Metric label="Customers owe" value={money(38250)} detail="8 open balances" trend="down" icon={People24Regular} accent="amber" />
        <Metric label="Supplier dues" value={money(24600)} detail="3 bills due soon" trend="down" icon={Cart24Regular} accent="rose" />
      </div>

      <div className="dashboard-grid">
        <Card className="revenue-card">
          <CardHeader header={<Text weight="semibold" size={500}>Sales this week</Text>} action={<Button appearance="subtle" size="small" onClick={() => setView("reports")}>View report</Button>} />
          <div className="revenue-total"><strong>{money(84720)}</strong><span><ArrowTrending24Regular /> 8.4% from last week</span></div>
          <div className="chart" aria-label="Sales activity chart">
            {[42, 57, 36, 70, 52, 81, 64].map((height, index) => <span style={{ height: `${height}%` }} key={index}><i /></span>)}
          </div>
          <div className="chart-labels"><span>Mon</span><span>Tue</span><span>Wed</span><span>Thu</span><span>Fri</span><span>Sat</span><span>Sun</span></div>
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

function SalesView({ sales, onSell }) {
  return <>
    <SectionTitle title="Sales invoices" description="Record counter sales, invoice customers, and follow up on unpaid balances." action={<Button appearance="primary" icon={<Add24Regular />} onClick={onSell}>New sale</Button>} />
    <div className="section-tabs"><TabList defaultSelectedValue="all"><Tab value="all">All invoices</Tab><Tab value="paid">Paid</Tab><Tab value="due">Outstanding</Tab></TabList><Button appearance="subtle" icon={<ArrowDownload20Regular />}>Export</Button></div>
    <Card className="panel-card"><RecordsTable rows={sales} /></Card>
  </>;
}

function PurchasesView({ purchases, onPurchase }) {
  return <>
    <SectionTitle title="Purchases" description="Bring stock in, track supplier bills, and keep your inventory value accurate." action={<Button appearance="primary" icon={<Add24Regular />} onClick={onPurchase}>New purchase</Button>} />
    <Card className="panel-card"><RecordsTable rows={purchases} type="purchase" /></Card>
  </>;
}

function InventoryView({ products, onAddProduct }) {
  return <>
    <SectionTitle title="Inventory" description="Every product has an on-hand quantity, rolling average cost, and reorder point." action={<Button appearance="primary" icon={<Add24Regular />} onClick={onAddProduct}>Add product</Button>} />
    <div className="inventory-summary"><Metric label="Inventory value" value={money(products.reduce((sum, product) => sum + product.stock * product.cost, 0))} detail="At average cost" icon={Box24Regular} /><Metric label="Low stock items" value={String(products.filter((product) => product.stock <= product.reorder).length)} detail="Need attention" trend="down" icon={Warning24Regular} accent="amber" /></div>
    <Card className="panel-card product-panel">
      <div className="product-table-head"><div><Text weight="semibold" size={500}>Products</Text><Text>Weighted-average costing</Text></div><div className="search-field"><Search20Regular /><Input placeholder="Find a product" /></div></div>
      <div className="product-list">
        {products.map((product) => <div className="product-row" key={product.id}>
          <div className="product-mark">{product.name.slice(0, 1)}</div><div><strong>{product.name}</strong><Text>{product.sku} / {product.supplier}</Text></div><div><Text>On hand</Text><strong>{product.stock} {product.unit}</strong></div><div><Text>Avg. cost</Text><strong>{money(product.cost)}</strong></div><div><Text>Sell price</Text><strong>{money(product.price)}</strong></div><Badge appearance="tint" color={product.stock <= product.reorder ? "warning" : "success"}>{product.stock <= product.reorder ? "Low stock" : "In stock"}</Badge><Button appearance="subtle" icon={<MoreHorizontal20Regular />} aria-label={`More actions for ${product.name}`} />
        </div>)}
      </div>
    </Card>
  </>;
}

function ContactsView({ contacts, onAddContact }) {
  const customers = contacts.filter((contact) => contact.type === "Customer" || contact.type === "Both");
  const suppliers = contacts.filter((contact) => contact.type === "Supplier" || contact.type === "Both");
  return <>
    <SectionTitle title="Customers and suppliers" description="Keep contact details and outstanding balances close to the transaction." action={<Button appearance="primary" icon={<PersonAdd24Regular />} onClick={onAddContact}>Add contact</Button>} />
    <div className="contact-grid"><ContactList title="Customers" contacts={customers} /><ContactList title="Suppliers" contacts={suppliers} /></div>
  </>;
}

function ContactList({ title, contacts }) {
  return <Card className="panel-card contact-panel"><CardHeader header={<Text weight="semibold" size={500}>{title}</Text>} /><div className="contact-list">{contacts.map((contact) => <div className="contact-row" key={contact.name}><span className="contact-initial">{contact.name.slice(0, 1)}</span><div><strong>{contact.name}</strong><Text>{contact.phone}</Text></div><div className={contact.balance ? "has-balance" : ""}><Text>Balance</Text><strong>{money(contact.balance)}</strong></div></div>)}</div></Card>;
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
    <SectionTitle title="Reports" description="Read the store’s position without rebuilding numbers in a spreadsheet." action={<Button appearance="subtle" icon={<Calendar20Regular />}>20 Jul 2026</Button>} />
    <div className="report-grid">{reports.map(([title, detail, Icon]) => <Card className="report-card" key={title}><span className="report-icon"><Icon /></span><h2>{title}</h2><Text>{detail}</Text><Button appearance="subtle" icon={<ArrowTrending24Regular />} iconPosition="after">Open report</Button></Card>)}</div>
  </>;
}

function SettingsView({ cloudReady }) {
  return <>
    <SectionTitle title="Business settings" description="Configure this business and connect cloud storage before inviting more people." />
    <div className="settings-grid"><Card className="panel-card settings-card"><h2>Business profile</h2><Field label="Business name"><Input defaultValue="Bismillah G. Traders" /></Field><Field label="Currency"><Dropdown defaultValue="Pakistani Rupee"><Option>Pakistani Rupee (PKR)</Option></Dropdown></Field><Button appearance="primary">Save changes</Button></Card><Card className="panel-card settings-card"><h2>Cloud data</h2><div className={`connection-state ${cloudReady ? "ready" : "demo"}`}>{cloudReady ? <CheckmarkCircle20Filled /> : <Warning24Regular />}<div><strong>{cloudReady ? "Supabase connected" : "Demo mode"}</strong><Text>{cloudReady ? "Your authenticated data is ready to sync." : "Add your Supabase environment variables to enable protected cloud storage."}</Text></div></div><Button appearance="subtle" icon={<ArrowDownload20Regular />}>Export backup</Button></Card></div>
  </>;
}

function SaleDialog({ open, onOpenChange, products, onComplete }) {
  const [cart, setCart] = useState([]);
  const [customer, setCustomer] = useState("Walk-in customer");
  const [method, setMethod] = useState("Cash");
  const total = cart.reduce((sum, item) => sum + item.price * item.quantity, 0);
  const addProduct = (product) => setCart((current) => {
    const exists = current.find((item) => item.id === product.id);
    return exists ? current.map((item) => item.id === product.id ? { ...item, quantity: item.quantity + 1 } : item) : [...current, { ...product, quantity: 1 }];
  });
  const changeQuantity = (id, delta) => setCart((current) => current.map((item) => item.id === id ? { ...item, quantity: Math.max(0, item.quantity + delta) } : item).filter((item) => item.quantity));
  const complete = () => { if (!cart.length) return; onComplete({ cart, customer, method, total }); setCart([]); setCustomer("Walk-in customer"); setMethod("Cash"); onOpenChange(false); };
  return <Dialog open={open} onOpenChange={(_, data) => onOpenChange(data.open)}><DialogSurface className="transaction-dialog"><DialogBody><DialogTitle action={<Button appearance="subtle" icon={<Dismiss24Regular />} aria-label="Close sale" onClick={() => onOpenChange(false)} />}>New sale</DialogTitle><DialogContent><div className="pos-layout"><div className="pos-products"><div className="dialog-intro"><Text>Select items</Text><span>Available stock is checked before posting.</span></div><div className="pos-product-list">{products.map((product) => <button className="pos-product" onClick={() => addProduct(product)} key={product.id} disabled={!product.stock}><span>{product.name.slice(0, 1)}</span><div><strong>{product.name}</strong><small>{product.stock} {product.unit} available</small></div><b>{money(product.price)}</b></button>)}</div></div><div className="cart-panel"><div className="dialog-intro"><Text>Current sale</Text><span>{cart.length ? `${cart.length} item types` : "No items added"}</span></div><div className="cart-lines">{cart.length ? cart.map((item) => <div className="cart-line" key={item.id}><div><strong>{item.name}</strong><Text>{money(item.price)} each</Text></div><div className="quantity-control"><Button appearance="subtle" size="small" onClick={() => changeQuantity(item.id, -1)}>-</Button><span>{item.quantity}</span><Button appearance="subtle" size="small" onClick={() => changeQuantity(item.id, 1)} disabled={item.quantity >= item.stock}>+</Button></div><strong>{money(item.price * item.quantity)}</strong></div>) : <EmptyState icon={Cart24Regular} title="Your cart is empty" description="Choose a product to begin the sale." />}</div><div className="cart-fields"><Field label="Customer"><Input value={customer} onChange={(_, data) => setCustomer(data.value)} /></Field><Field label="Payment"><Dropdown value={method} onOptionSelect={(_, data) => setMethod(data.optionText)}><Option>Cash</Option><Option>Card</Option><Option>Bank</Option><Option>Credit</Option></Dropdown></Field></div><div className="cart-total"><span>Total</span><strong>{money(total)}</strong></div></div></div></DialogContent><DialogActions><Button appearance="secondary" onClick={() => onOpenChange(false)}>Cancel</Button><Button appearance="primary" disabled={!cart.length} onClick={complete}>Post sale</Button></DialogActions></DialogBody></DialogSurface></Dialog>;
}

function ProductDialog({ open, onOpenChange, onAdd }) {
  const [form, setForm] = useState({ name: "", sku: "", price: "", cost: "", stock: "", reorder: "", supplier: "" });
  const change = (key, value) => setForm((current) => ({ ...current, [key]: value }));
  const submit = () => { if (!form.name || !form.price) return; onAdd({ id: `p-${Date.now()}`, name: form.name, sku: form.sku || "Manual item", unit: "pcs", price: Number(form.price), cost: Number(form.cost || form.price), stock: Number(form.stock || 0), reorder: Number(form.reorder || 0), supplier: form.supplier || "Not assigned" }); setForm({ name: "", sku: "", price: "", cost: "", stock: "", reorder: "", supplier: "" }); onOpenChange(false); };
  return <Dialog open={open} onOpenChange={(_, data) => onOpenChange(data.open)}><DialogSurface><DialogBody><DialogTitle>Add a product</DialogTitle><DialogContent><div className="form-grid"><Field label="Product name" required><Input value={form.name} onChange={(_, data) => change("name", data.value)} placeholder="e.g. National Salt 800g" /></Field><Field label="SKU"><Input value={form.sku} onChange={(_, data) => change("sku", data.value)} placeholder="Optional code" /></Field><Field label="Selling price (PKR)" required><Input type="number" value={form.price} onChange={(_, data) => change("price", data.value)} /></Field><Field label="Opening stock"><Input type="number" value={form.stock} onChange={(_, data) => change("stock", data.value)} /></Field><Field label="Average cost (PKR)"><Input type="number" value={form.cost} onChange={(_, data) => change("cost", data.value)} /></Field><Field label="Reorder point"><Input type="number" value={form.reorder} onChange={(_, data) => change("reorder", data.value)} /></Field><Field className="full-field" label="Supplier"><Input value={form.supplier} onChange={(_, data) => change("supplier", data.value)} placeholder="Optional supplier name" /></Field></div></DialogContent><DialogActions><Button appearance="secondary" onClick={() => onOpenChange(false)}>Cancel</Button><Button appearance="primary" onClick={submit}>Save product</Button></DialogActions></DialogBody></DialogSurface></Dialog>;
}

function ExpenseDialog({ open, onOpenChange, onAdd }) {
  const [name, setName] = useState(""); const [amount, setAmount] = useState(""); const [method, setMethod] = useState("Cash");
  const submit = () => { if (!name || !amount) return; onAdd({ name, amount: Number(amount), method }); setName(""); setAmount(""); onOpenChange(false); };
  return <Dialog open={open} onOpenChange={(_, data) => onOpenChange(data.open)}><DialogSurface><DialogBody><DialogTitle>Record an expense</DialogTitle><DialogContent><div className="form-grid"><Field className="full-field" label="Expense description" required><Input value={name} onChange={(_, data) => setName(data.value)} placeholder="e.g. Shop electricity" /></Field><Field label="Amount (PKR)" required><Input type="number" value={amount} onChange={(_, data) => setAmount(data.value)} /></Field><Field label="Paid from"><Dropdown value={method} onOptionSelect={(_, data) => setMethod(data.optionText)}><Option>Cash</Option><Option>Bank</Option></Dropdown></Field><Field className="full-field" label="Notes"><Textarea placeholder="Optional note" /></Field></div></DialogContent><DialogActions><Button appearance="secondary" onClick={() => onOpenChange(false)}>Cancel</Button><Button appearance="primary" onClick={submit}>Post expense</Button></DialogActions></DialogBody></DialogSurface></Dialog>;
}

function ContactDialog({ open, onOpenChange, onAdd }) {
  const [name, setName] = useState(""); const [phone, setPhone] = useState(""); const [type, setType] = useState("Customer"); const [balance, setBalance] = useState("");
  const submit = () => { if (!name) return; onAdd({ id: `c-${Date.now()}`, name, phone: phone || "No phone added", type, balance: Number(balance || 0) }); setName(""); setPhone(""); setBalance(""); setType("Customer"); onOpenChange(false); };
  return <Dialog open={open} onOpenChange={(_, data) => onOpenChange(data.open)}><DialogSurface><DialogBody><DialogTitle>Add a contact</DialogTitle><DialogContent><div className="form-grid"><Field className="full-field" label="Name" required><Input value={name} onChange={(_, data) => setName(data.value)} placeholder="Customer or supplier name" /></Field><Field label="Type"><Dropdown value={type} onOptionSelect={(_, data) => setType(data.optionText)}><Option>Customer</Option><Option>Supplier</Option><Option>Both</Option></Dropdown></Field><Field label="Phone"><Input value={phone} onChange={(_, data) => setPhone(data.value)} placeholder="Optional phone" /></Field><Field className="full-field" label="Opening balance (PKR)"><Input type="number" value={balance} onChange={(_, data) => setBalance(data.value)} placeholder="0" /></Field></div></DialogContent><DialogActions><Button appearance="secondary" onClick={() => onOpenChange(false)}>Cancel</Button><Button appearance="primary" onClick={submit}>Save contact</Button></DialogActions></DialogBody></DialogSurface></Dialog>;
}

function JournalDialog({ open, onOpenChange, onAdd }) {
  const [memo, setMemo] = useState(""); const [amount, setAmount] = useState("");
  const submit = () => { if (!memo || !amount) return; onAdd({ memo, amount: Number(amount) }); setMemo(""); setAmount(""); onOpenChange(false); };
  return <Dialog open={open} onOpenChange={(_, data) => onOpenChange(data.open)}><DialogSurface><DialogBody><DialogTitle>Manual journal entry</DialogTitle><DialogContent><div className="form-grid"><Field className="full-field" label="Memo" required><Input value={memo} onChange={(_, data) => setMemo(data.value)} placeholder="Reason for this entry" /></Field><Field label="Debit account"><Dropdown defaultValue="Operating Expenses"><Option>Cash on Hand</Option><Option>Bank Account</Option><Option>Operating Expenses</Option><Option>Accounts Receivable</Option></Dropdown></Field><Field label="Credit account"><Dropdown defaultValue="Cash on Hand"><Option>Cash on Hand</Option><Option>Bank Account</Option><Option>Accounts Payable</Option><Option>Owner Equity</Option></Dropdown></Field><Field className="full-field" label="Balanced amount (PKR)" required><Input type="number" value={amount} onChange={(_, data) => setAmount(data.value)} /></Field></div></DialogContent><DialogActions><Button appearance="secondary" onClick={() => onOpenChange(false)}>Cancel</Button><Button appearance="primary" onClick={submit}>Post balanced entry</Button></DialogActions></DialogBody></DialogSurface></Dialog>;
}

function PurchaseDialog({ open, onOpenChange, products, onComplete }) {
  const [productId, setProductId] = useState(products[0]?.id || ""); const [quantity, setQuantity] = useState(1); const [cost, setCost] = useState(0); const [status, setStatus] = useState("Due");
  const product = products.find((item) => item.id === productId);
  const total = quantity * cost;
  const submit = () => { if (!product || !cost) return; onComplete({ product, quantity: Number(quantity), cost: Number(cost), total, status }); setQuantity(1); setCost(0); onOpenChange(false); };
  return <Dialog open={open} onOpenChange={(_, data) => onOpenChange(data.open)}><DialogSurface><DialogBody><DialogTitle>New purchase</DialogTitle><DialogContent><div className="form-grid"><Field className="full-field" label="Product"><Dropdown value={product?.name} onOptionSelect={(_, data) => setProductId(data.optionValue)}>{products.map((item) => <Option key={item.id} value={item.id}>{item.name}</Option>)}</Dropdown></Field><Field label="Quantity"><Input type="number" min="1" value={String(quantity)} onChange={(_, data) => setQuantity(Number(data.value))} /></Field><Field label="Unit cost (PKR)"><Input type="number" value={String(cost || "")} onChange={(_, data) => setCost(Number(data.value))} /></Field><Field label="Payment status"><Dropdown value={status} onOptionSelect={(_, data) => setStatus(data.optionText)}><Option>Due</Option><Option>Paid</Option></Dropdown></Field><div className="purchase-total"><Text>Purchase total</Text><strong>{money(total)}</strong></div></div></DialogContent><DialogActions><Button appearance="secondary" onClick={() => onOpenChange(false)}>Cancel</Button><Button appearance="primary" onClick={submit}>Post purchase</Button></DialogActions></DialogBody></DialogSurface></Dialog>;
}

function AccountantApp() {
  const [view, setView] = useState("overview");
  const [business, setBusiness] = useState("Bismillah G. Traders");
  const [products, setProducts] = useState(initialProducts);
  const [sales, setSales] = useState(initialSales);
  const [purchases, setPurchases] = useState(initialPurchases);
  const [journals, setJournals] = useState(initialJournals);
  const [contacts, setContacts] = useState(initialContacts);
  const [saleOpen, setSaleOpen] = useState(false);
  const [productOpen, setProductOpen] = useState(false);
  const [expenseOpen, setExpenseOpen] = useState(false);
  const [purchaseOpen, setPurchaseOpen] = useState(false);
  const [contactOpen, setContactOpen] = useState(false);
  const [journalOpen, setJournalOpen] = useState(false);
  const [notice, setNotice] = useState("");
  const [hydrated, setHydrated] = useState(false);
  const [cloudBusinessId, setCloudBusinessId] = useState(null);
  const [cloudReady, setCloudReady] = useState(false);

  useEffect(() => {
    const stored = window.localStorage.getItem("bgt-demo-books");
    if (stored) {
      try { const data = JSON.parse(stored); setProducts(data.products || initialProducts); setSales(data.sales || initialSales); setPurchases(data.purchases || initialPurchases); setJournals(data.journals || initialJournals); setContacts(data.contacts || initialContacts); } catch { /* Keep built-in sample data if a stale payload cannot be read. */ }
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
    if (hydrated) window.localStorage.setItem("bgt-demo-books", JSON.stringify({ products, sales, purchases, journals, contacts }));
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
    if (supabase) supabase.auth.getSession().catch(() => setNotice("Cloud connection needs valid Supabase credentials."));
  }, []);

  const lowStockCount = useMemo(() => products.filter((product) => product.stock <= product.reorder).length, [products]);
  const postSale = ({ cart, customer, method, total }) => {
    const id = `SAL-${1049 + sales.length}`;
    const cost = cart.reduce((sum, item) => sum + item.cost * item.quantity, 0);
    setSales((current) => [{ id, customer, amount: total, status: method === "Credit" ? "Due" : "Paid", method, time: nowTime() }, ...current]);
    setProducts((current) => current.map((product) => { const item = cart.find((line) => line.id === product.id); return item ? { ...product, stock: product.stock - item.quantity } : product; }));
    setJournals((current) => [{ id: `JV-${673 + current.length}`, date: "20 Jul", memo: `Sales invoice ${id} / revenue ${money(total)} / COGS ${money(cost)}`, debit: total + cost, credit: total + cost, state: "Posted" }, ...current]);
    setNotice(`${id} posted. Inventory and ledger were updated.`);
  };
  const postPurchase = ({ product, quantity, cost, total, status }) => {
    const id = `PUR-${309 + purchases.length}`;
    setPurchases((current) => [{ id, supplier: product.supplier, amount: total, status, date: "Today" }, ...current]);
    setProducts((current) => current.map((item) => item.id === product.id ? { ...item, stock: item.stock + quantity, cost: Math.round(((item.stock * item.cost) + (quantity * cost)) / (item.stock + quantity)) } : item));
    setJournals((current) => [{ id: `JV-${673 + current.length}`, date: "20 Jul", memo: `Purchase invoice ${id} / inventory ${money(total)}`, debit: total, credit: total, state: "Posted" }, ...current]);
    setNotice(`${id} posted. Weighted-average cost was updated.`);
  };
  const postExpense = ({ name, amount, method }) => { setJournals((current) => [{ id: `JV-${673 + current.length}`, date: "20 Jul", memo: `${name} paid from ${method}`, debit: amount, credit: amount, state: "Posted" }, ...current]); setNotice("Expense posted to the ledger."); };
  const postJournal = ({ memo, amount }) => { setJournals((current) => [{ id: `JV-${673 + current.length}`, date: "20 Jul", memo, debit: amount, credit: amount, state: "Posted" }, ...current]); setNotice("Balanced journal entry posted."); };
  const content = {
    overview: <Dashboard sales={sales} products={products} onSell={() => setSaleOpen(true)} onAddProduct={() => setProductOpen(true)} onAddExpense={() => setExpenseOpen(true)} setView={setView} />,
    sales: <SalesView sales={sales} onSell={() => setSaleOpen(true)} />,
    purchases: <PurchasesView purchases={purchases} onPurchase={() => setPurchaseOpen(true)} />,
    inventory: <InventoryView products={products} onAddProduct={() => setProductOpen(true)} />,
    contacts: <ContactsView contacts={contacts} onAddContact={() => setContactOpen(true)} />,
    accounting: <AccountingView journals={journals} onJournal={() => setJournalOpen(true)} onExpense={() => setExpenseOpen(true)} />,
    reports: <ReportsView />,
    settings: <SettingsView cloudReady={cloudReady} />,
  }[view];

  return <main className="app-shell"><aside className="sidebar"><div className="brand"><span className="brand-mark"><Building24Regular /></span><div><strong>Bismillah G.</strong><Text>Store accountant</Text></div></div><button className="business-switcher" onClick={() => !cloudReady && setBusiness(business === "Bismillah G. Traders" ? "Bismillah G. Mart" : "Bismillah G. Traders")}><span>{business.slice(0, 1)}</span><div><strong>{business}</strong><Text>PKR / July 2026</Text></div><ChevronDown16Regular /></button><nav className="sidebar-nav">{nav.map((item) => { const Icon = item.icon; return <button className={view === item.id ? "nav-item active" : "nav-item"} onClick={() => setView(item.id)} key={item.id}><Icon /><span>{item.label}</span>{item.id === "inventory" && lowStockCount ? <Badge appearance="filled" color="warning">{lowStockCount}</Badge> : null}</button>; })}</nav><div className="sidebar-bottom"><button className={view === "settings" ? "nav-item active" : "nav-item"} onClick={() => setView("settings")}><Settings24Regular /><span>Settings</span></button><div className="owner"><span>SM</span><div><strong>Shahzeb Malik</strong><Text>Owner</Text></div></div></div></aside><section className="mobile-bar"><div className="brand-mark"><Building24Regular /></div><Text>{business}</Text><Button appearance="subtle" icon={<Search20Regular />} aria-label="Search records" /></section><section className="workspace"><header className="topbar"><div className="crumb"><Text>Business ledger</Text><span>/</span><strong>{nav.find((item) => item.id === view)?.label || "Settings"}</strong></div><div className="top-actions"><div className={cloudReady ? "sync-state synced" : "sync-state"}><span></span>{cloudReady ? "Cloud sync active" : "Local demo"}</div><Button appearance="subtle" icon={<Print20Regular />}>Print</Button><Button appearance="subtle" icon={<Search20Regular />} aria-label="Search records" /></div></header><div className="page-content">{content}</div></section><nav className="mobile-nav">{[nav[0], nav[1], nav[3], nav[4]].map((item) => { const Icon = item.icon; return <button className={view === item.id ? "mobile-nav-item active" : "mobile-nav-item"} key={item.id} onClick={() => setView(item.id)}><Icon /><span>{item.label}</span></button>; })}<button className="mobile-sell" onClick={() => setSaleOpen(true)}><Add24Regular /><span>Sell</span></button></nav>{notice ? <div className="notice"><CheckmarkCircle20Filled />{notice}<button onClick={() => setNotice("")} aria-label="Dismiss notification"><Dismiss24Regular /></button></div> : null}<SaleDialog open={saleOpen} onOpenChange={setSaleOpen} products={products} onComplete={postSale} /><ProductDialog open={productOpen} onOpenChange={setProductOpen} onAdd={(product) => { setProducts((current) => [product, ...current]); setNotice(`${product.name} added to inventory.`); }} /><ExpenseDialog open={expenseOpen} onOpenChange={setExpenseOpen} onAdd={postExpense} /><PurchaseDialog open={purchaseOpen} onOpenChange={setPurchaseOpen} products={products} onComplete={postPurchase} /><ContactDialog open={contactOpen} onOpenChange={setContactOpen} onAdd={(contact) => { setContacts((current) => [contact, ...current]); setNotice(`${contact.name} added to contacts.`); }} /><JournalDialog open={journalOpen} onOpenChange={setJournalOpen} onAdd={postJournal} /></main>;
}

export default AccountantApp;
