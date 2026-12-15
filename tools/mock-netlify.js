/*! 本地假 Netlify：node tools/mock-netlify.js [端口]（默认 8126）
 *
 * 只为联调「一键发布」用，行为照 Netlify 公开文档走一遍：
 *   建站点 → 报每个文件的 SHA-1 → 只上传平台缺的文件 → 查部署状态。
 * 上传到的内容会写到系统临时目录 mock-netlify-out/，方便和导出压缩包逐个核对。
 *
 * 联调时在浏览器控制台执行：window.SB_PUBLISH_API = 'http://127.0.0.1:8126'
 */
'use strict';
const http = require('http');
const fs = require('fs');
const os = require('os');
const path = require('path');
const crypto = require('crypto');

const PORT = Number(process.argv[2] || 8126);
const OUT = process.env.MOCK_OUT || path.join(os.tmpdir(), 'mock-netlify-out');

const sites = new Map();    // id → { id, name, ssl_url, url, uploaded: Map(路径 → Buffer) }
const deploys = new Map();  // id → { id, siteId, expected: {路径: sha1}, required: [...], uploaded: Set }

const sha1 = (buf) => crypto.createHash('sha1').update(buf).digest('hex');

function send(res, status, body) {
  const data = body === undefined ? '' : JSON.stringify(body);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Methods': 'GET, POST, PUT, OPTIONS',
    'Access-Control-Allow-Headers': 'authorization, content-type',
    'Content-Length': Buffer.byteLength(data)
  });
  res.end(data);
}

function readBody(req) {
  return new Promise((resolve) => {
    const chunks = [];
    req.on('data', (c) => chunks.push(c));
    req.on('end', () => resolve(Buffer.concat(chunks)));
  });
}

const server = http.createServer(async (req, res) => {
  const p = new URL(req.url, 'http://x').pathname;
  console.log(req.method, p);

  if (req.method === 'OPTIONS') return send(res, 204);
  if (!/^Bearer .+/.test(req.headers.authorization || '')) return send(res, 401, { message: 'Unauthorized' });

  /* 建站点 */
  if (req.method === 'POST' && p === '/api/v1/sites') {
    let json = {};
    try { json = JSON.parse((await readBody(req)).toString('utf8') || '{}'); } catch (e) { json = {}; }
    const name = json.name;
    if (!name || !/^[a-z0-9][a-z0-9-]{1,62}$/.test(name)) return send(res, 422, { message: 'name is invalid' });
    if ([...sites.values()].some((s) => s.name === name)) return send(res, 422, { message: 'name is already taken' });
    const id = 'site-' + crypto.randomBytes(6).toString('hex');
    const site = { id, name, ssl_url: `https://${name}.netlify.app`, url: `http://${name}.netlify.app`, uploaded: new Map() };
    sites.set(id, site);
    return send(res, 201, { id, name, ssl_url: site.ssl_url, url: site.url });
  }

  /* 查站点（发布时复用已有站点用） */
  const siteMatch = p.match(/^\/api\/v1\/sites\/([^/]+)$/);
  if (req.method === 'GET' && siteMatch) {
    const site = sites.get(siteMatch[1]);
    if (!site) return send(res, 404, { message: 'site not found' });
    return send(res, 200, { id: site.id, name: site.name, ssl_url: site.ssl_url, url: site.url });
  }

  /* 建部署：返回平台还缺哪些文件 */
  let m = p.match(/^\/api\/v1\/sites\/([^/]+)\/deploys$/);
  if (req.method === 'POST' && m) {
    const site = sites.get(m[1]);
    if (!site) return send(res, 404, { message: 'site not found' });
    let json = {};
    try { json = JSON.parse((await readBody(req)).toString('utf8') || '{}'); } catch (e) { json = {}; }
    const files = json.files || {};
    const required = Object.keys(files).filter((f) => {
      const have = site.uploaded.get(f);
      return !(have && sha1(have) === files[f]);
    });
    const id = 'deploy-' + crypto.randomBytes(6).toString('hex');
    deploys.set(id, { id, siteId: site.id, expected: files, required, uploaded: new Set() });
    return send(res, 200, { id, state: 'uploading', required });
  }

  /* 上传一个文件：内容必须和建部署时报的 SHA-1 对得上 */
  m = p.match(/^\/api\/v1\/deploys\/([^/]+)\/files\/(.+)$/);
  if (req.method === 'PUT' && m) {
    const d = deploys.get(m[1]);
    if (!d) return send(res, 404, { message: 'deploy not found' });
    const filePath = m[2].split('/').map(decodeURIComponent).join('/');
    const data = await readBody(req);
    const want = d.expected[filePath];
    if (!want) return send(res, 404, { message: 'file not in deploy: ' + filePath });
    const got = sha1(data);
    if (want !== got) return send(res, 400, { message: `sha1 mismatch for ${filePath}: want ${want}, got ${got}` });
    const site = sites.get(d.siteId);
    site.uploaded.set(filePath, data);
    d.uploaded.add(filePath);
    const dest = path.join(OUT, site.name, filePath);
    fs.mkdirSync(path.dirname(dest), { recursive: true });
    fs.writeFileSync(dest, data);
    return send(res, 200, { ok: true });
  }

  /* 查部署状态 */
  m = p.match(/^\/api\/v1\/deploys\/([^/]+)$/);
  if (req.method === 'GET' && m) {
    const d = deploys.get(m[1]);
    if (!d) return send(res, 404, { message: 'deploy not found' });
    const ready = d.required.every((f) => d.uploaded.has(f));
    return send(res, 200, { id: d.id, state: ready ? 'ready' : 'uploading' });
  }

  return send(res, 404, { message: 'not found' });
});

server.listen(PORT, '127.0.0.1', () => {
  console.log('假 Netlify 已启动：http://127.0.0.1:' + PORT + '，上传内容写到 ' + OUT);
});
