# Bismillah G. Traders

A mobile-first store accountant for sales, purchases, inventory, contacts, and double-entry bookkeeping.

## Run locally

```bash
npm run dev
```

The app starts empty. Add your own products, contacts, purchases, sales, and accounting entries. For durable, authenticated multi-device data, create a Supabase project, apply the migration in `supabase/migrations`, and copy `.env.example` to `.env.local` with your public project credentials.

## Deploy to Vercel

1. Import this repository into Vercel.
2. Set `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_ANON_KEY` in Vercel Project Settings.
3. Deploy. No custom server is required.

Supabase holds the durable database and email/password authentication. Vercel only hosts the Next.js frontend.
