# Silent 80mm Thermal Print Agent

Optional lightweight local desktop bridge for silent ESC/POS printing to 80mm thermal printers without opening browser print dialogs.

## Start the Print Agent

From the project root:

```bash
npm run print-agent
```

It listens on `http://127.0.0.1:9100`.

## Connect Physical Thermal Printers

### 1. Network / LAN / Wi-Fi Thermal Printers (Recommended)
Set environment variables before starting:

```powershell
$env:CUSTOMER_PRINTER_TARGET="192.168.1.50:9100"
$env:KITCHEN_PRINTER_TARGET="192.168.1.51:9100"
npm run print-agent
```

### 2. USB Thermal Printer on Windows (Shared Printer)
Share your installed 80mm thermal printer in Windows Control Panel (e.g. share name `Thermal80`), then set:

```powershell
$env:CUSTOMER_PRINTER_TARGET="\\localhost\Thermal80"
$env:KITCHEN_PRINTER_TARGET="\\localhost\Kitchen80"
npm run print-agent
```

Or enter `192.168.1.50:9100` / `\\localhost\Thermal80` directly in **Settings -> Printer Settings** inside the POS web app.

### 3. Testing Without Hardware
If no printer target is configured, jobs are written to `print-agent/spool/` as `.escpos.bin` and readable `.txt` files and printed to the agent terminal.
