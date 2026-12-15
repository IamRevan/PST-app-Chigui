// Servidor estático oficial de PanQueo Web (React + Vite dist/) con proxy /api -> :3000
'use strict';

const http = require('http');
const fs = require('fs');
const path = require('path');

const DIST_DIR = path.resolve(__dirname, '..', '..', 'web-app', 'dist');
const PORT = Number(process.env.PORT || 5500);
const API_TARGET = process.env.API_TARGET || 'http://localhost:3000';
const targetUrl = new URL(API_TARGET);

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.map': 'application/json; charset=utf-8',
  '.txt': 'text/plain; charset=utf-8',
};

function sendJson(res, status, payload) {
  if (res.headersSent) {
    res.end();
    return;
  }
  const body = JSON.stringify(payload);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': Buffer.byteLength(body),
    'Cache-Control': 'no-store',
  });
  res.end(body);
}

function proxyToApi(req, res) {
  const headers = { ...req.headers };
  headers.host = targetUrl.host;

  const proxyReq = http.request(
    {
      protocol: targetUrl.protocol,
      hostname: targetUrl.hostname,
      port: targetUrl.port || 80,
      method: req.method,
      path: req.url,
      headers,
    },
    (proxyRes) => {
      res.writeHead(proxyRes.statusCode || 502, proxyRes.headers);
      proxyRes.pipe(res);
    },
  );

  proxyReq.setTimeout(30_000, () => {
    proxyReq.destroy(new Error('Upstream timeout'));
  });

  proxyReq.on('error', (err) => {
    sendJson(res, 502, {
      status: 'error',
      code: 'BAD_GATEWAY',
      message: `Backend API no disponible en ${API_TARGET}: ${err.message}`,
    });
  });

  req.on('aborted', () => {
    proxyReq.destroy();
  });

  req.pipe(proxyReq);
}

function sendFile(res, filePath, cacheControl, method) {
  fs.readFile(filePath, (err, data) => {
    if (err) {
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Not found');
      return;
    }
    const ext = path.extname(filePath).toLowerCase();
    res.writeHead(200, {
      'Content-Type': MIME[ext] || 'application/octet-stream',
      'Content-Length': data.length,
      'Cache-Control': cacheControl,
    });
    res.end(method === 'HEAD' ? undefined : data);
  });
}

function serveStaticOrSpa(req, res) {
  const rawUrl = req.url || '/';
  let urlPath = '/';
  try {
    urlPath = decodeURIComponent(rawUrl.split('?')[0]);
  } catch {
    res.writeHead(400, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Bad Request');
    return;
  }

  const normalized = path.posix.normalize(urlPath);
  const relPath = normalized === '/' ? 'index.html' : normalized.replace(/^\/+/, '');
  const resolved = path.resolve(DIST_DIR, relPath);

  if (resolved !== DIST_DIR && !resolved.startsWith(DIST_DIR + path.sep)) {
    res.writeHead(403, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Forbidden');
    return;
  }

  const indexPath = path.join(DIST_DIR, 'index.html');
  const isAssetRoute = normalized === '/assets' || normalized.startsWith('/assets/');

  fs.stat(resolved, (err, stat) => {
    if (!err && stat.isFile()) {
      const cacheControl =
        resolved === indexPath
          ? 'no-store, no-cache, must-revalidate'
          : isAssetRoute
            ? 'public, max-age=31536000, immutable'
            : 'no-store, no-cache, must-revalidate';
      sendFile(res, resolved, cacheControl, req.method);
      return;
    }

    if (isAssetRoute) {
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Not found: ' + urlPath);
      return;
    }

    // SPA fallback para rutas del cliente
    sendFile(res, indexPath, 'no-store, no-cache, must-revalidate', req.method);
  });
}

const server = http.createServer((req, res) => {
  const urlPath = (req.url || '/').split('?')[0];
  if (urlPath === '/api' || urlPath.startsWith('/api/')) {
    proxyToApi(req, res);
    return;
  }
  serveStaticOrSpa(req, res);
});

server.listen(PORT, () => {
  console.log(`PanQueo Web (${DIST_DIR}) en http://localhost:${PORT} (proxy /api -> ${API_TARGET})`);
});
