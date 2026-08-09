"use client";

import {
  Box24Regular,
  Cart24Regular,
  DocumentText24Regular,
  Money24Regular,
  People24Regular,
  Receipt24Regular,
  Warning24Regular,
} from "@fluentui/react-icons";
import {
  ActionTile,
  EmptyState,
  StatusCard,
  VisualListCard,
} from "@/app/components/mobile-app-shell";

const currency = new Intl.NumberFormat("en-PK", {
  style: "currency",
  currency: "PKR",
  maximumFractionDigits: 0,
});

function money(value) {
  return currency.format(Number(value) || 0);
}

function dateKey(value) {
  const date = value ? new Date(value) : null;
  if (!date || Number.isNaN(date.getTime())) return "";
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}

function todayKey() {
  return dateKey(new Date().toISOString());
}

function invoiceDate(invoice) {
  return invoice?.createdAt || invoice?.occurredAt || invoice?.created_at || "";
}

function uniqueInvoices(sales, teamSales) {
  const seen = new Set();
  return [...sales, ...teamSales]
    .filter((invoice) => {
      if (!invoice || seen.has(invoice.id)) return false;
      seen.add(invoice.id);
      return invoice.status !== "Void";
    })
    .sort((left, right) => new Date(invoiceDate(right)).getTime() - new Date(invoiceDate(left)).getTime());
}

function todayAmount(invoices) {
  const today = todayKey();
  return invoices
    .filter((invoice) => dateKey(invoiceDate(invoice)) === today)
    .reduce((total, invoice) => total + (Number(invoice.amount) || 0), 0);
}

function customerDue(contacts) {
  return contacts
    .filter((contact) => contact.type === "Customer" || contact.type === "Both")
    .reduce((total, contact) => total + Math.max(0, Number(contact.balance) || 0), 0);
}

function invoiceMeta(invoice) {
  const customer = invoice.customer || "Walk-in customer";
  const method = invoice.method || "Cash";
  return `${customer} · ${method}`;
}

function HomeHeading({ manager, sellerName, business }) {
  const firstName = String(sellerName || "there").trim().split(/\s+/)[0] || "there";
  return <div className="mobile-home-heading">
    <span className="mobile-home-kicker">{manager ? business : "My sales"}</span>
    <h1>{manager ? `Hello, ${firstName}` : `Ready to sell, ${firstName}?`}</h1>
    <p>{manager ? "The next useful action is one tap away." : "Create an invoice and keep your own sales moving."}</p>
  </div>;
}

function RecentActivity({ invoices, onOpenInvoice, onStartSale }) {
  return <section className="mobile-home-section" aria-labelledby="recent-activity-title">
    <div className="mobile-home-section-heading"><div><span className="mobile-home-kicker">Keep moving</span><h2 id="recent-activity-title">Recent activity</h2></div>{onOpenInvoice ? <button type="button" className="mobile-home-link" onClick={() => onOpenInvoice(invoices[0])} disabled={!invoices.length}>See latest</button> : null}</div>
    {invoices.length ? <div className="mobile-home-list">{invoices.slice(0, 4).map((invoice) => <VisualListCard key={invoice.id} icon={DocumentText24Regular} title={invoice.id} meta={invoiceMeta(invoice)} value={money(invoice.amount)} status={invoice.status === "Due" ? "Due" : "Paid"} onClick={onOpenInvoice ? () => onOpenInvoice(invoice) : undefined} />)}</div> : <EmptyState icon={DocumentText24Regular} title="No sales yet" description="Your latest invoices will show here." action={<button type="button" className="mobile-home-inline-action" onClick={onStartSale}>Start a sale</button>} />}
  </section>;
}

export function ManagerHome({ business, sellerName, sales = [], teamSales = [], products = [], contacts = [], onSell, onAddStock, onCheckStock, onAddProduct, onAddExpense, onViewSales, onViewStock, onOpenInvoice }) {
  const invoices = uniqueInvoices(sales, teamSales);
  const lowStock = products.filter((product) => Number(product.stock) <= Number(product.reorder)).length;
  return <div className="mobile-home">
    <HomeHeading manager sellerName={sellerName} business={business} />
    <section className="mobile-home-actions" aria-labelledby="manager-actions-title">
      <div className="mobile-home-section-heading"><div><span className="mobile-home-kicker">Start here</span><h2 id="manager-actions-title">What do you need?</h2></div></div>
      <div className="mobile-action-grid">
        <ActionTile label="Sell" description="Make an invoice" icon={Receipt24Regular} tone="primary" onClick={onSell} />
        <ActionTile label="Add stock" description="Receive products" icon={Cart24Regular} tone="blue" onClick={onAddStock} />
        <ActionTile label="Check stock" description="See what is left" icon={Box24Regular} tone="neutral" onClick={onCheckStock || onViewStock} />
        <ActionTile label="Add expense" description="Record a cost" icon={Money24Regular} tone="amber" onClick={onAddExpense} />
      </div>
    </section>
    <section className="mobile-status-grid" aria-label="Store status">
      <StatusCard label="Money today" value={money(todayAmount(invoices))} detail="Paid and due sales" icon={Money24Regular} tone="primary" />
      <StatusCard label="Low stock" value={String(lowStock)} detail={lowStock ? "Needs attention" : "All good"} icon={Warning24Regular} tone={lowStock ? "danger" : "success"} />
      <StatusCard label="Customer due" value={money(customerDue(contacts))} detail="Outstanding amount" icon={People24Regular} tone="amber" />
    </section>
    <RecentActivity invoices={invoices} onOpenInvoice={onOpenInvoice} onStartSale={onSell} />
    {!products.length ? <section className="mobile-home-callout"><Box24Regular /><div><strong>Set up your catalog</strong><span>Add a product before your first sale.</span></div><button type="button" onClick={onAddProduct}>Add product</button></section> : null}
  </div>;
}

export function SalespersonHome({ sellerName, sales = [], products = [], onSell, onViewSales, onOpenInvoice }) {
  const invoices = uniqueInvoices(sales, []);
  return <div className="mobile-home">
    <HomeHeading sellerName={sellerName} business="" />
    <section className="mobile-salesperson-hero">
      <div><span className="mobile-home-kicker">Your workspace</span><h2>Sell in a few taps</h2><p>Choose a product, set the quantity, and post your invoice.</p></div>
      <ActionTile label="Sell" description="Create invoice" icon={Receipt24Regular} tone="primary" onClick={onSell} />
    </section>
    <section className="mobile-status-grid mobile-status-grid-single" aria-label="Your sales status">
      <StatusCard label="Today’s sales" value={money(todayAmount(invoices))} detail={`${invoices.length} invoice${invoices.length === 1 ? "" : "s"} in your list`} icon={Money24Regular} tone="primary" />
      <StatusCard label="Catalog" value={String(products.length)} detail="Products ready to sell" icon={Box24Regular} tone="success" />
    </section>
    <RecentActivity invoices={invoices} onOpenInvoice={onOpenInvoice} onStartSale={onSell} />
    {products.length ? <section className="mobile-home-section" aria-labelledby="catalog-title"><div className="mobile-home-section-heading"><div><span className="mobile-home-kicker">Catalog</span><h2 id="catalog-title">Quick sell</h2></div>{onViewSales ? <button type="button" className="mobile-home-link" onClick={onViewSales}>All sales</button> : null}</div><div className="mobile-home-list">{products.slice(0, 5).map((product) => <VisualListCard key={product.id} icon={Box24Regular} title={product.name} meta={`${product.stock || 0} items available`} value={money(product.retailItemPrice || product.itemPrice || product.price)} status={Number(product.stock) > Number(product.reorder) ? "Available" : "Low stock"} onClick={() => onSell(product)} />)}</div></section> : <EmptyState icon={Box24Regular} title="Catalog is empty" description="Ask a manager to add products before selling." />}
  </div>;
}
