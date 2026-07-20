import "./globals.css";
import Providers from "./providers";

export const metadata = {
  title: "Bismillah G. Traders | Store Accountant",
  description: "Inventory, sales, purchases, and accounting for independent stores.",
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
