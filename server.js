import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT =
  process.env.NODE_ENV === 'production' && !process.env.NGINX_PORT
    ? Number(process.env.PORT) || 3000
    : Number(process.env.DEFAULT_APP_PORT) || 3000;
const STATIC_DIR = path.resolve(__dirname, 'ConstructForge-Interactive-Report');

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.ico': 'image/x-icon',
  '.webp': 'image/webp',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.txt': 'text/plain; charset=utf-8',
  '.gb': 'text/plain; charset=utf-8',
  '.gbk': 'text/plain; charset=utf-8',
  '.fasta': 'text/plain; charset=utf-8',
};

// Simple in-memory cache for fetched NCBI GenBank records (avoids rate limits)
const ncbiCache = new Map();
const MAX_CACHE_ENTRIES = 60;
const MAX_RESPONSE_BYTES = 2 * 1024 * 1024; // 2 MB cap

function sendJson(res, statusCode, payload, isHead) {
  const body = JSON.stringify(payload);
  res.writeHead(statusCode, {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': Buffer.byteLength(body),
    'Cache-Control': 'no-cache',
  });
  res.end(isHead ? undefined : body);
}

async function fetchTextBounded(url) {
  const resp = await fetch(url, {
    headers: { 'User-Agent': 'ConstructForge/1.0 (+https://ncbi.nlm.nih.gov)' },
    signal: AbortSignal.timeout(15000),
  });
  if (!resp.ok) {
    const err = new Error(`Upstream HTTP ${resp.status}`);
    err.status = resp.status;
    throw err;
  }
  const text = await resp.text();
  if (Buffer.byteLength(text, 'utf8') > MAX_RESPONSE_BYTES) {
    throw new Error('Record exceeds 2 MB viewer limit');
  }
  return text;
}

async function handleNcbiFetch(urlObj, res, isHead) {
  const rawAcc = (urlObj.searchParams.get('accession') || '').trim();
  if (!/^[A-Za-z0-9_.]{3,24}$/.test(rawAcc)) {
    sendJson(res, 400, { ok: false, error: 'Invalid NCBI accession format (expected e.g. L09137.2 or KR029109.1).' }, isHead);
    return;
  }
  const key = rawAcc.toUpperCase();
  if (ncbiCache.has(key)) {
    sendJson(res, 200, ncbiCache.get(key), isHead);
    return;
  }

  const ncbiUrl =
    `https://eutils.ncbi.nlm.nih.gov/entrez/eutils/efetch.fcgi?db=nuccore&id=${encodeURIComponent(rawAcc)}&rettype=gbwithparts&retmode=text&tool=constructforge`;
  try {
    const text = await fetchTextBounded(ncbiUrl);
    if (text.trim().startsWith('{') && text.includes('rate limit')) {
      sendJson(res, 429, { ok: false, error: 'NCBI rate limit reached. Please wait a second and try again.' }, isHead);
      return;
    }
    if (!/^LOCUS\s/m.test(text)) {
      sendJson(res, 404, { ok: false, error: `No GenBank record found for accession "${rawAcc}".` }, isHead);
      return;
    }
    const payload = {
      ok: true,
      source: 'ncbi',
      accession: rawAcc,
      format: 'genbank',
      url: `https://www.ncbi.nlm.nih.gov/nuccore/${encodeURIComponent(rawAcc)}`,
      content: text,
    };
    if (ncbiCache.size >= MAX_CACHE_ENTRIES) {
      const oldestKey = ncbiCache.keys().next().value;
      ncbiCache.delete(oldestKey);
    }
    ncbiCache.set(key, payload);
    sendJson(res, 200, payload, isHead);
  } catch (err) {
    const status = err && err.status === 429 ? 429 : 502;
    const msg =
      status === 429
        ? 'NCBI rate limit reached. Please wait a second and try again.'
        : `Could not fetch "${rawAcc}" from NCBI GenBank: ${err && err.message ? err.message : 'network error'}`;
    sendJson(res, status, { ok: false, error: msg }, isHead);
  }
}

async function handleNcbiSearch(urlObj, res, isHead) {
  const q = (urlObj.searchParams.get('q') || '').trim();
  if (q.length < 2 || q.length > 120) {
    sendJson(res, 400, { ok: false, error: 'Search query must be between 2 and 120 characters.' }, isHead);
    return;
  }

  // Scope search to cloning/plasmid/synthetic records unless the user passed explicit NCBI field tags
  const term = /\[[^\]]+\]/.test(q) ? q : `(${q}) AND (vector[Title] OR plasmid[Title] OR cloning[Title])`;
  const searchUrl =
    `https://eutils.ncbi.nlm.nih.gov/entrez/eutils/esearch.fcgi?db=nuccore&term=${encodeURIComponent(term)}&retmax=10&retmode=json&tool=constructforge`;
  try {
    const rawSearch = await fetchTextBounded(searchUrl);
    const parsedSearch = JSON.parse(rawSearch);
    const ids = (parsedSearch && parsedSearch.esearchresult && parsedSearch.esearchresult.idlist) || [];
    if (!ids.length) {
      sendJson(res, 200, { ok: true, results: [] }, isHead);
      return;
    }
    const summaryUrl =
      `https://eutils.ncbi.nlm.nih.gov/entrez/eutils/esummary.fcgi?db=nuccore&id=${encodeURIComponent(ids.join(','))}&retmode=json&tool=constructforge`;
    const rawSummary = await fetchTextBounded(summaryUrl);
    const parsedSummary = JSON.parse(rawSummary);
    const resultObj = (parsedSummary && parsedSummary.result) || {};
    const results = (resultObj.uids || [])
      .map((uid) => resultObj[uid])
      .filter(Boolean)
      .map((r) => ({
        accession: r.accessionversion || r.caption || '',
        length: Number(r.slen) || 0,
        title: r.title || '',
        updated: r.updatedate || r.createdate || '',
      }))
      .filter((r) => r.accession);
    sendJson(res, 200, { ok: true, results }, isHead);
  } catch (err) {
    const status = err && err.status === 429 ? 429 : 502;
    const msg =
      status === 429
        ? 'NCBI rate limit reached. Please wait a second and try again.'
        : `NCBI search failed: ${err && err.message ? err.message : 'network error'}`;
    sendJson(res, status, { ok: false, error: msg }, isHead);
  }
}

function sendFile(res, filePath, isHead) {
  fs.readFile(filePath, (err, data) => {
    if (err) {
      if (!res.headersSent) {
        res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
      }
      res.end(isHead ? undefined : 'Not Found');
      return;
    }
    const ext = path.extname(filePath).toLowerCase();
    const contentType = MIME_TYPES[ext] || 'application/octet-stream';
    const headers = {
      'Content-Type': contentType,
      'Content-Length': data.length,
    };
    if (ext === '.html') {
      headers['Cache-Control'] = 'no-cache';
    }
    if (!res.headersSent) {
      res.writeHead(200, headers);
    }
    res.end(isHead ? undefined : data);
  });
}

const server = http.createServer((req, res) => {
  req.on('error', () => {});
  res.on('error', () => {});

  if (req.method === 'OPTIONS') {
    res.writeHead(204);
    res.end();
    return;
  }

  const isHead = req.method === 'HEAD';
  if (req.method !== 'GET' && !isHead) {
    res.writeHead(405, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Method Not Allowed');
    return;
  }

  let urlObj;
  let pathname = '/';
  try {
    urlObj = new URL(req.url || '/', 'http://localhost');
    pathname = decodeURIComponent(urlObj.pathname);
  } catch {
    res.writeHead(400, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end(isHead ? undefined : 'Bad Request');
    return;
  }

  if (pathname === '/health' || pathname === '/_health') {
    sendJson(res, 200, { status: 'ok' }, isHead);
    return;
  }

  if (pathname === '/api/ncbi/fetch') {
    handleNcbiFetch(urlObj, res, isHead);
    return;
  }

  if (pathname === '/api/ncbi/search') {
    handleNcbiSearch(urlObj, res, isHead);
    return;
  }

  const relativePath = pathname === '/' ? 'index.html' : pathname.replace(/^\/+/, '');
  const resolved = path.resolve(STATIC_DIR, relativePath);

  if (resolved !== STATIC_DIR && !resolved.startsWith(STATIC_DIR + path.sep)) {
    res.writeHead(403, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end(isHead ? undefined : 'Forbidden');
    return;
  }

  fs.stat(resolved, (err, stats) => {
    if (!err && stats.isFile()) {
      sendFile(res, resolved, isHead);
      return;
    }
    if (!err && stats.isDirectory()) {
      sendFile(res, path.join(resolved, 'index.html'), isHead);
      return;
    }
    if (!path.extname(relativePath)) {
      sendFile(res, path.join(STATIC_DIR, 'index.html'), isHead);
      return;
    }
    res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end(isHead ? undefined : 'Not Found');
  });
});

server.on('clientError', (_err, socket) => {
  if (socket.writable) {
    socket.end('HTTP/1.1 400 Bad Request\r\n\r\n');
  }
});

let triedFallback = false;
server.on('error', (err) => {
  if (!triedFallback && (err.code === 'EAFNOSUPPORT' || err.code === 'EADDRNOTAVAIL')) {
    triedFallback = true;
    server.listen(PORT, '0.0.0.0');
    return;
  }
  console.error('Server error:', err);
  process.exit(1);
});

server.on('listening', () => {
  console.log(`ConstructForge Interactive Report listening on http://localhost:${PORT}`);
});

server.listen({ port: PORT, host: '::', ipv6Only: false });

function shutdown() {
  server.close(() => process.exit(0));
  setTimeout(() => process.exit(0), 1000).unref();
}

process.on('SIGTERM', shutdown);
process.on('SIGINT', shutdown);
