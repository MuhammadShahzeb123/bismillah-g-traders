import { lineQuantityLabel, productPackFormula } from "./sale-pricing";

const pdfMoney = new Intl.NumberFormat("en-PK", {
  maximumFractionDigits: 2,
  minimumFractionDigits: 0,
});

function amount(value) {
  return `PKR ${pdfMoney.format(Number(value) || 0)}`;
}

function pricingNote(line) {
  if (line?.applyHalfRetailRate) return `Loose pieces at half-retail (${amount(line.loosePieceRate ?? line.halfRetailPiecePrice)} each)`;
  if (line?.applyWholesaleRate) return `Loose pieces at wholesale (${amount(line.loosePieceRate ?? line.wholesalePiecePrice)} each)`;
  return "";
}

function safe(value) {
  return String(value ?? "").replace(/[&<>'"]/g, (character) => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    "'": "&#39;",
    '"': "&quot;",
  })[character]);
}

export function invoiceLines(invoice) {
  if (invoice?.items?.length) return invoice.items;
  return [{
    id: "legacy-total",
    name: "Sale total",
    quantity: 1,
    unit: "sale",
    unitPrice: Number(invoice?.amount) || 0,
    lineTotal: Number(invoice?.amount) || 0,
  }];
}

export async function downloadInvoicePdf(invoice, businessName) {
  const { jsPDF } = await import("jspdf");
  const document = new jsPDF({ unit: "mm", format: "a4" });
  const lines = invoiceLines(invoice);
  const pageWidth = document.internal.pageSize.getWidth();
  const margin = 16;
  let y = 18;

  const addPageIfNeeded = (height = 12) => {
    if (y + height <= 282) return;
    document.addPage();
    y = 18;
  };

  document.setTextColor(8, 75, 67);
  document.setFont("helvetica", "bold");
  document.setFontSize(18);
  document.text(businessName || "Store", margin, y);
  document.setTextColor(21, 32, 30);
  document.setFontSize(15);
  document.text("SALES INVOICE", pageWidth - margin, y, { align: "right" });
  y += 10;

  document.setDrawColor(210, 224, 219);
  document.line(margin, y, pageWidth - margin, y);
  y += 9;

  document.setFontSize(9);
  document.setFont("helvetica", "normal");
  document.setTextColor(70, 88, 83);
  document.text(`Invoice: ${invoice.id}`, margin, y);
  document.text(`Date: ${invoice.date || invoice.createdAt || "Recorded sale"}`, pageWidth - margin, y, { align: "right" });
  y += 6;
  document.text(`Customer: ${invoice.customer || "Walk-in customer"}`, margin, y);
  document.text(`Sold by: ${invoice.seller || "Store staff"}`, pageWidth - margin, y, { align: "right" });
  y += 6;
  document.text(`Payment: ${invoice.method || "Not recorded"}`, margin, y);
  document.text(`Status: ${invoice.status || "Paid"}`, pageWidth - margin, y, { align: "right" });
  y += 11;

  document.setFillColor(232, 243, 239);
  document.rect(margin, y - 5, pageWidth - (margin * 2), 8, "F");
  document.setTextColor(8, 75, 67);
  document.setFont("helvetica", "bold");
  document.text("#", margin + 2, y);
  document.text("Product", margin + 12, y);
  document.text("Qty & unit", 154, y, { align: "right" });
  document.text("Total", pageWidth - margin - 2, y, { align: "right" });
  y += 8;

  document.setFont("helvetica", "normal");
  document.setTextColor(21, 32, 30);
  lines.forEach((line, index) => {
    const details = [productPackFormula(line), pricingNote(line)].filter(Boolean).join(" / ");
    const productName = document.splitTextToSize(line.name || "Product", 90);
    const productDetails = document.splitTextToSize(details, 90);
    const rowHeight = Math.max(12, (productName.length * 4.5) + (productDetails.length * 3.6) + 2);
    addPageIfNeeded(rowHeight + 4);
    document.text(String(index + 1), margin + 2, y);
    document.text(productName, margin + 12, y);
    document.setFontSize(8);
    document.setTextColor(95, 110, 106);
    document.text(productDetails, margin + 12, y + Math.max(4, productName.length * 4.5));
    document.setFontSize(9);
    document.setTextColor(21, 32, 30);
    document.text(lineQuantityLabel(line), 154, y, { align: "right" });
    document.text(amount(line.lineTotal), pageWidth - margin - 2, y, { align: "right" });
    y += rowHeight;
    document.setDrawColor(231, 238, 235);
    document.line(margin, y - 3, pageWidth - margin, y - 3);
  });

  addPageIfNeeded(24);
  y += 4;
  document.setFont("helvetica", "bold");
  document.setFontSize(11);
  document.text("Invoice total", 154, y, { align: "right" });
  document.setTextColor(8, 75, 67);
  document.setFontSize(14);
  document.text(amount(invoice.amount), pageWidth - margin - 2, y, { align: "right" });
  y += 15;
  document.setFont("helvetica", "normal");
  document.setFontSize(8);
  document.setTextColor(95, 110, 106);
  document.text("This invoice was generated from the store accounting record.", margin, y);

  document.save(`${invoice.id || "sales-invoice"}.pdf`);
}

export function printInvoice(invoice, businessName) {
  const printWindow = window.open("", "_blank");
  if (!printWindow) throw new Error("Your browser blocked the print window. Allow pop-ups and try again.");
  printWindow.opener = null;
  const rows = invoiceLines(invoice).map((line, index) => `
    <tr>
      <td>${safe(index + 1)}</td>
      <td><strong>${safe(line.name || "Product")}</strong><small>${safe([productPackFormula(line), pricingNote(line)].filter(Boolean).join(" / "))}</small></td>
      <td>${safe(lineQuantityLabel(line))}</td>
      <td>${safe(amount(line.lineTotal))}</td>
    </tr>`).join("");

  printWindow.document.write(`<!doctype html>
    <html><head><meta charset="utf-8"><title>${safe(invoice.id)} | Sales invoice</title>
    <style>
      *{box-sizing:border-box}body{margin:0;padding:28px;color:#15201e;font:14px Arial,sans-serif}.invoice{max-width:780px;margin:auto}.head{display:flex;justify-content:space-between;gap:24px;align-items:flex-start;border-bottom:2px solid #0d6b5d;padding-bottom:18px}.brand{font-size:24px;font-weight:700;color:#084b43}.title{text-align:right}.title h1{margin:0;font-size:22px}.title p{margin:6px 0 0;color:#5f6e6a}.meta{display:grid;grid-template-columns:1fr 1fr;gap:10px 28px;margin:22px 0}.meta div{display:grid;gap:3px}.meta span{color:#5f6e6a;font-size:11px;text-transform:uppercase;letter-spacing:.06em}.meta strong{text-align:left}table{width:100%;border-collapse:collapse}th{padding:10px;text-align:left;color:#084b43;background:#e8f3ef}td{padding:12px 10px;border-bottom:1px solid #dce5e1;vertical-align:top}td small{display:block;margin-top:3px;color:#5f6e6a;font-size:11px}th:nth-child(3),th:nth-child(4),td:nth-child(3),td:nth-child(4){text-align:right}.total{display:flex;justify-content:flex-end;align-items:baseline;gap:24px;margin-top:22px}.total strong{font-size:24px;color:#084b43}.footer{margin-top:40px;color:#5f6e6a;font-size:11px}@media print{body{padding:0}.invoice{max-width:none}}@page{size:auto;margin:14mm}
    </style></head><body><main class="invoice">
      <header class="head"><div class="brand">${safe(businessName || "Store")}</div><div class="title"><h1>SALES INVOICE</h1><p>${safe(invoice.id)}</p></div></header>
      <section class="meta"><div><span>Customer</span><strong>${safe(invoice.customer || "Walk-in customer")}</strong></div><div><span>Sold by</span><strong>${safe(invoice.seller || "Store staff")}</strong></div><div><span>Date</span><strong>${safe(invoice.date || invoice.createdAt || "Recorded sale")}</strong></div><div><span>Payment</span><strong>${safe(invoice.method || "Not recorded")} / ${safe(invoice.status || "Paid")}</strong></div></section>
      <table><thead><tr><th>#</th><th>Product</th><th>Quantity &amp; unit</th><th>Total</th></tr></thead><tbody>${rows}</tbody></table>
      <div class="total"><span>Invoice total</span><strong>${safe(amount(invoice.amount))}</strong></div>
      <p class="footer">Generated from the store accounting record.</p>
    </main><script>window.addEventListener('load',()=>setTimeout(()=>window.print(),150));</script></body></html>`);
  printWindow.document.close();
}
