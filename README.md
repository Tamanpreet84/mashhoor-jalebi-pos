# Famous Haryana's Mashhoor Jalebi — Online Food Ordering, POS & Offline Billing Platform

A full-stack, production-ready **Online Food Ordering Website + In-Shop Counter POS + Offline-First Hybrid Billing + Dual 80mm Thermal Receipt + WhatsApp/Razorpay Platform** for **Famous Haryana's Mashhoor Jalebi** (`NK Road, Nandyal - 518501, Near Sai Baba Mandir`).

## Architecture Overview

1. **Public Customer Website (`/`, `/menu`, `/about`, `/contact`, `/cart`, `/checkout`, `/account`, `/track`)**:
   - Traditional deep maroon, golden yellow, cream, and warm brown branding with **English**, **ਪੰਜਾਬੀ**, **తెలుగు**, and **हिन्दी** top bar switcher.
   - Separate Customer Registration (Full Name, Mobile, WhatsApp, Email, Password) with **OTP Mobile Verification** & **OTP Password Recovery**.
   - Persistent `localStorage` Shopping Cart, Saved Delivery Addresses, Special Kitchen Instructions, Takeaway / Home Delivery / Dine-in checkout, and **Razorpay Cryptographic Signature Verification** (no fake payments).
   - Real-time Order Confirmation (`ORD-0001`, `BILL-0001`), Estimated Preparation Time, Live Order Tracking, PDF Bill Download, and WhatsApp Bill Sharing.
   - Zero staff login buttons or internal staff URLs appear anywhere on the public customer website.

2. **Private Staff Portal (`/staff-login` & `/staff/*`)**:
   - Hidden route for **Owner (`HRMD1313`)** and **Cashier (`HRMD7777`)** only (no Kitchen Staff login account).
   - **No hardcoded passwords**: Initial passwords come from `INITIAL_OWNER_PASSWORD` / `INITIAL_CASHIER_PASSWORD` env vars or are cryptographically generated locally in `data/.initial-staff-credentials.txt` (gitignored) with **mandatory password change on first login**.
   - **Owner Dashboard**: Real-time revenue, total/online/counter orders, pending/preparing/completed counts, Cash/UPI breakdown, popular items, recent orders.
   - **Offline + Online Hybrid Counter POS**: Service Worker (`client/public/sw.js`) + IndexedDB (`client/src/offline/idb.js`) keeps counter billing, receipt previews, PDF downloads, and printing working during internet outages. Shows live `ONLINE`, `OFFLINE`, `SYNCING`, and `SYNC COMPLETED` states and automatically deduplicates & preserves original timestamps when syncing.
   - **Dual 80mm Thermal Receipts**: Prints Customer Receipt first and Kitchen Receipt second (with zero prices on kitchen slip), supports PDF download, browser print, and local 80mm USB/LAN silent print agent (`print-agent/server.js`).

3. **Integrations & Security**:
   - **Database**: PostgreSQL (`DATABASE_URL` / `POSTGRES_URL`) with Row Level Security policies (`server/db/schema-pg.js`) or local persistent SQLite (`node:sqlite` in `data/pos.db`).
   - **Meta WhatsApp Business Cloud API + SMS + Call Webhook**: Honest notification tracking (`not_configured` / `sent` / `delivered` / `failed`) with automatic Owner alerts (`+91 9215211025`), Customer PDF bill attachment, and manual WhatsApp share links.

## Local Installation & Setup

```bash
npm run install:all
npm run build
npm start
```

- On first local start, initial staff credentials are generated in `data/.initial-staff-credentials.txt` (unless `INITIAL_OWNER_PASSWORD` & `INITIAL_CASHIER_PASSWORD` are set).
- Open customer website: `http://localhost:4000/`
- Open private staff login: `http://localhost:4000/staff-login`
- Run tests: `npm test`
- Start optional 80mm silent thermal print bridge: `npm run print-agent`
- Regenerate one-time local staff setup passwords: `npm run reset-staff-setup`

## Production Environment Variables

Configure these securely in Vercel / Render / VPS environment variables:

| Variable | Purpose |
| :--- | :--- |
| `DATABASE_URL` | Managed PostgreSQL connection string (Neon / Supabase / Render Postgres) |
| `AUTH_SECRET` | Strong random secret for JWT signing & OTP hashing |
| `INITIAL_OWNER_USERNAME` | Initial username for Owner (default `HRMD1313`) |
| `INITIAL_OWNER_PASSWORD` | Initial setup password for Owner (fresh DB only) |
| `INITIAL_CASHIER_USERNAME` | Initial username for Cashier (default `HRMD7777`) |
| `INITIAL_CASHIER_PASSWORD` | Initial setup password for Cashier (fresh DB only) |
| `RAZORPAY_KEY_ID` / `RAZORPAY_KEY_SECRET` / `RAZORPAY_WEBHOOK_SECRET` | Live/test Razorpay payment & refund verification |
| `META_WHATSAPP_TOKEN` / `META_WHATSAPP_PHONE_ID` / `META_WHATSAPP_VERIFY_TOKEN` | Official Meta WhatsApp Business Cloud API |
| `SMS_PROVIDER` / `SMS_API_KEY` / `SMS_SENDER_ID` | Indian SMS OTP & alert provider (`fast2sms` / `msg91`) |
| `OWNER_WHATSAPP` | Default `+919215211025` |
