# Famous Haryana's Mashhoor Jalebi — Restaurant POS, Billing & KDS

A full-stack, production-ready Restaurant POS, Billing, Kitchen Display System (KDS), and Dual 80mm Thermal Receipt Printing application built for **Famous Haryana's Mashhoor Jalebi**.

## Features

- **Brand Identity & Editable Settings**: Deep maroon, golden yellow, cream, and warm brown branding inspired by the shop poster, with editable shop name, address, phone numbers, GSTIN, logo upload, and receipt footer.
- **4-Language Top Bar**: Instant switching between **English**, **ਪੰਜਾਬੀ (Punjabi)**, **తెలుగు (Telugu)**, and **हिन्दी (Hindi)**.
- **Responsive Across All Devices**: Desktop, laptop, tablet, iPad, Android smartphones, and iOS Safari (`100dvh`, safe-area padding, touch-friendly targets, mobile cart drawer, installable PWA manifest).
- **Fast POS Billing**: Category tabs (`Jalebi`, `Samosa`, `Snacks`, `Beverages`, `Other Items`), search, quick-add cards, cart qty +/-, flat/% discount, custom items, order notes, Takeaway/Dine-in, Cash/UPI/Card, Paid/Unpaid, and duplicate-order protection.
- **Atomic Sequential Numbers**: Persistent `ORD-0001` & `BILL-0001` counters stored in SQLite—never duplicated across restarts.
- **Dual 80mm Thermal Receipts**:
  - **Customer Receipt**: Shop details, bill/order no, date/time, itemized prices, subtotal, discount, optional GST, total, payment method/status, footer.
  - **Kitchen Receipt**: Large uppercase item names, bold quantities, order no, date/time, special instructions, and **zero pricing/payment details**.
  - Supports **Print Customer**, **Print Kitchen**, **Print Both** (separate page break), **Reprint from History**, plus an optional local **80mm Silent Print Agent** (`print-agent/server.js`) for direct ESC/POS printing without dialogs.
- **Real-Time Kitchen Display System (KDS)**: Auto-refreshing preparation board (`New Order` → `Preparing` → `Ready` → `Completed`) with sound chime toggle and financial data hidden.
- **All Orders & Menu Management**: Search/filter history, cancel with confirmation, add/edit/delete/toggle products, upload photos, manage stock & categories.
- **Sales Reports**: Daily, weekly, monthly, and custom date range analytics with **Excel (`.xlsx`)** and **PDF (`.pdf`)** export.
- **Role-Based Authentication & DB Backup**: Admin, Cashier, and Kitchen Staff accounts, password changes, JSON backup/restore, and local SQLite `.db` download.

## Default Login Credentials

| Role | Username | Password |
| :--- | :--- | :--- |
| Admin | `admin` | `admin123` |
| Cashier | `cashier` | `cashier123` |
| Kitchen Staff | `kitchen` | `kitchen123` |

> **Security Tip:** Change all default passwords in **Settings → Users & Security** after first login.

## Installation & Running Locally

### Prerequisites
- Node.js **v22.13+** or **v24.x** (uses Node's built-in `node:sqlite` for zero-compile local persistence)

### 1. Install dependencies
```bash
npm run install:all
```

### 2. Development mode (API + Vite React hot reload)
```bash
npm run dev
```
- Frontend UI: `http://localhost:5173`
- Backend API: `http://localhost:4000`

### 3. Production mode (Local Shop Server)
```bash
npm run build
npm start
```
Open `http://localhost:4000` on the counter PC, tablet, or phone (via local Wi-Fi IP, e.g. `http://192.168.1.10:4000`).

SQLite database is persisted automatically in `data/pos.db`.

### 4. Run Automated Tests
```bash
npm test
```

## Silent 80mm Thermal Printer Bridge (Optional)

To print Customer and Kitchen slips directly to LAN/USB 80mm thermal printers without browser print dialogs:
```bash
npm run print-agent
```
See `print-agent/README.md` for LAN IP (`192.168.1.50:9100`) and Windows Shared Printer (`\\localhost\Thermal80`) setup.

## Deploying on Vercel

This repository includes `vercel.json` and `api/index.js`:
1. Push the repository to GitHub.
2. Import into Vercel (Build command: `npm run build`, Output directory: `client/dist`).
3. **Recommended for Cloud Persistence**: Create a free [Turso](https://turso.tech/) SQLite database and add `TURSO_DATABASE_URL`, `TURSO_AUTH_TOKEN`, and `AUTH_SECRET` in Vercel Environment Variables. Without `TURSO_DATABASE_URL`, Vercel falls back to ephemeral `/tmp/hkj-pos.db`.
