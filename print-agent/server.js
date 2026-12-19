import http from 'node:http';
import net from 'node:net';
import fs from 'node:fs';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PRINT_AGENT_PORT || 9100);
const SPOOL_DIR = path.join(__dirname, 'spool');

// Supports single shared 80mm thermal printer OR dual printers (Customer first, Kitchen second)
const SHARED_PRINTER = process.env.THERMAL_PRINTER_TARGET || '';
const PRINTER_TARGETS = {
  customer: process.env.CUSTOMER_PRINTER_TARGET || SHARED_PRINTER,
  kitchen: process.env.KITCHEN_PRINTER_TARGET || SHARED_PRINTER,
};

function sendTcpRaw(hostPort, buffer) {
  return new Promise((resolve, reject) => {
    const [host, portStr] = hostPort.split(':');
    const port = Number(portStr || 9100);
    const socket = net.createConnection({ host, port }, () => {
      socket.write(buffer, () => {
        socket.end();
        resolve({ method: 'tcp', target: `${host}:${port}` });
      });
    });
    socket.setTimeout(4000);
    socket.on('timeout', () => {
      socket.destroy();
      reject(new Error(`TCP timeout connecting to printer ${host}:${port}`));
    });
    socket.on('error', reject);
  });
}

function sendWindowsPrinterShare(sharePath, buffer, tmpFile) {
  return new Promise((resolve, reject) => {
    fs.writeFileSync(tmpFile, buffer);
    execFile('cmd.exe', ['/c', 'copy', '/b', tmpFile, sharePath], (err) => {
      if (err) return reject(err);
      resolve({ method: 'windows-share', target: sharePath });
    });
  });
}

async function dispatchJob(job) {
  const buffer = Buffer.from(job.rawBase64 || '', 'base64');
  const target =
    PRINTER_TARGETS[job.role] ||
    PRINTER_TARGETS.customer ||
    PRINTER_TARGETS.kitchen ||
    (job.printerName && job.printerName.includes(':') ? job.printerName : '') ||
    (job.printerName && job.printerName.startsWith('\\\\') ? job.printerName : '');

  if (target && target.startsWith('\\\\')) {
    if (!fs.existsSync(SPOOL_DIR)) fs.mkdirSync(SPOOL_DIR, { recursive: true });
    const tmpFile = path.join(SPOOL_DIR, `${job.orderNumber}-${job.role}.bin`);
    return sendWindowsPrinterShare(target, buffer, tmpFile);
  }

  if (target && target.includes(':')) {
    return sendTcpRaw(target, buffer);
  }

  if (!fs.existsSync(SPOOL_DIR)) fs.mkdirSync(SPOOL_DIR, { recursive: true });
  const stamp = Date.now();
  const binPath = path.join(SPOOL_DIR, `${stamp}-${job.orderNumber}-${job.role}.escpos.bin`);
  const txtPath = path.join(SPOOL_DIR, `${stamp}-${job.orderNumber}-${job.role}.txt`);
  fs.writeFileSync(binPath, buffer);
  const readable = buffer.toString('latin1').replace(/[\x00-\x09\x0B-\x1F\x7F]/g, '');
  fs.writeFileSync(txtPath, readable, 'utf8');

  console.log(`\n[PRINT AGENT - ${job.role.toUpperCase()}] ${job.orderNumber} (${job.billNumber})`);
  console.log(readable);
  return { method: 'spool-file', file: txtPath };
}

const server = http.createServer((req, res) => {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');

  if (req.method === 'OPTIONS') {
    res.writeHead(204);
    return res.end();
  }

  if (req.method === 'GET' && req.url === '/health') {
    res.writeHead(200, { 'Content-Type': 'application/json' });
    return res.end(
      JSON.stringify({
        ok: true,
        service: 'mashhoor-jalebi-print-agent',
        targets: PRINTER_TARGETS,
      })
    );
  }

  if (req.method === 'POST' && req.url === '/print') {
    let body = '';
    req.on('data', (chunk) => {
      body += chunk;
      if (body.length > 5 * 1024 * 1024) req.destroy();
    });
    req.on('end', async () => {
      try {
        const parsed = JSON.parse(body || '{}');
        const jobs = Array.isArray(parsed.jobs) ? parsed.jobs : [];
        if (!jobs.length) {
          res.writeHead(400, { 'Content-Type': 'application/json' });
          return res.end(JSON.stringify({ error: 'No print jobs provided.' }));
        }
        // Print strictly in sequence: customer receipt first, kitchen receipt second
        const results = [];
        for (const job of jobs) {
          results.push(await dispatchJob(job));
        }
        res.writeHead(200, { 'Content-Type': 'application/json' });
        return res.end(JSON.stringify({ ok: true, results }));
      } catch (err) {
        res.writeHead(500, { 'Content-Type': 'application/json' });
        return res.end(JSON.stringify({ error: err.message }));
      }
    });
    return;
  }

  res.writeHead(404, { 'Content-Type': 'application/json' });
  res.end(JSON.stringify({ error: 'Not found' }));
});

server.listen(PORT, '127.0.0.1', () => {
  console.log(`80mm Silent Thermal Print Agent listening on http://127.0.0.1:${PORT}`);
});
