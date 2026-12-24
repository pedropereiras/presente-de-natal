#!/usr/bin/env node
/**
 * server.js — Servidor do Presente de Natal ASCII
 * -------------------------------------------------
 * Servidor HTTP simples, com ZERO dependências externas (apenas módulos nativos do Node).
 *
 * Rotas:
 *   GET /api/config      -> lê e devolve data/gifts.json (pessoas, frases e mensagem padrão)
 *   GET /qualquer-coisa  -> arquivos estáticos de public/ (css, js, imagens...)
 *   GET /julianna        -> entrega o index.html (rotas personalizadas sem extensão)
 *
 * Variáveis de ambiente:
 *   PORT  (padrão 3000)
 *   HOST  (padrão 0.0.0.0)
 */
'use strict';

const http = require('node:http');
const fs = require('node:fs');
const fsp = require('node:fs/promises');
const path = require('node:path');

const PORT = Number(process.env.PORT) || 3000;
const HOST = process.env.HOST || '0.0.0.0';
const PUBLIC_DIR = path.join(__dirname, 'public');
const GIFT_FILE = path.join(__dirname, 'data', 'gifts.json');

// Tipos de arquivo suportados (evita servir HTML para qualquer coisa).
const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
  '.txt': 'text/plain; charset=utf-8'
};

/** Envia uma resposta de erro amigável (JSON para APIs, texto para o resto). */
function send(res, status, body, type = 'text/plain; charset=utf-8') {
  res.writeHead(status, { 'Content-Type': type, 'Cache-Control': 'no-store' });
  res.end(body);
}

const server = http.createServer(async (req, res) => {
  try {
    const url = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
    const pathname = decodeURIComponent(url.pathname);

    // ---------- API ----------
    if (pathname === '/api/config') {
      const raw = await fsp.readFile(GIFT_FILE, 'utf8');
      // Validação básica: um JSON quebrado não pode derrubar o site inteiro.
      JSON.parse(raw);
      return send(res, 200, raw, 'application/json; charset=utf-8');
    }
    if (pathname.startsWith('/api/')) {
      return send(res, 404, JSON.stringify({ error: 'rota nao encontrada' }), 'application/json; charset=utf-8');
    }

    // ---------- Arquivos estáticos ----------
    let rel = pathname.replace(/^\/+/, '');
    let filePath = path.normalize(path.join(PUBLIC_DIR, rel));

    // Proteção contra path traversal (ex.: /../../etc/passwd).
    if (filePath !== PUBLIC_DIR && !filePath.startsWith(PUBLIC_DIR + path.sep)) {
      return send(res, 403, '403 — acesso negado');
    }

    let stat = await fsp.stat(filePath).catch(() => null);
    if (stat && stat.isDirectory()) {
      filePath = path.join(filePath, 'index.html');
      stat = await fsp.stat(filePath).catch(() => null);
    }

    // SPA fallback: rotas sem extensão (/julianna) recebem o index.html.
    if (!stat && !path.extname(rel)) {
      filePath = path.join(PUBLIC_DIR, 'index.html');
      stat = await fsp.stat(filePath).catch(() => null);
    }
    if (!stat) return send(res, 404, '404 — nao encontrado');

    const type = MIME[path.extname(filePath).toLowerCase()] || 'application/octet-stream';
    const cache = path.extname(filePath) === '.html' ? 'no-store' : 'public, max-age=300';

    res.writeHead(200, {
      'Content-Type': type,
      'Content-Length': stat.size,
      'Cache-Control': cache,
      'X-Content-Type-Options': 'nosniff'
    });
    fs.createReadStream(filePath)
      .on('error', () => res.destroy())
      .pipe(res);
  } catch (err) {
    console.error('[erro]', err);
    if (!res.headersSent) send(res, 500, '500 — erro interno');
    else res.destroy();
  }
});

server.listen(PORT, HOST, () => {
  console.log('🎄 Presente de Natal ASCII no ar!');
  console.log(`   local:   http://localhost:${PORT}`);
  console.log(`   exemplo: http://localhost:${PORT}/julianna`);
});
