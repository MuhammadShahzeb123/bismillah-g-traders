# Bismillah G. Traders

A mobile-first store accountant for sales, purchases, inventory, contacts, and double-entry bookkeeping.

## Run locally

```bash
npm run dev
```

The app starts empty. Add your own products, contacts, purchases, sales, and accounting entries. For durable, authenticated multi-device data, create a Supabase project, apply the migrations in `supabase/migrations`, and copy `.env.example` to `.env.local` with your project credentials.

## Sales team

Owners and admins have a **Sales team** tab where they can invite a salesperson by email, remove access, see each salesperson's invoices, review products sold, and compare daily sales activity. A salesperson gets a restricted workspace: they can create invoices from the owner-maintained catalog and view only their own invoices. They cannot fetch store-wide totals, accounting, costs, or the owner snapshot.

Email invitations use Supabase Auth's invitation email. In addition to the public URL and anon key, set `SUPABASE_SERVICE_ROLE_KEY` in your Vercel project or local `.env.local`. Keep that key server-only and never prefix it with `NEXT_PUBLIC_`.

## Deploy to Vercel

1. Import this repository into Vercel.
2. Set `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_ANON_KEY` in Vercel Project Settings.
3. Deploy. No custom server is required.

Supabase holds the durable database and email/password authentication. Vercel only hosts the Next.js frontend.
