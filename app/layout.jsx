import "./globals.css";
import Providers from "./providers";

export const metadata = {
  title: "Bismillah G. Traders | General Store Management",
  description: "Inventory, sales, purchases, and accounting for your store.",
};

export default function RootLayout({ children }) {
  return (
    <html lang="en">
      <body>
        <Providers>{children}</Providers>
      </body>
    </html>
  );
}
