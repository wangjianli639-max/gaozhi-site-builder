// 临时：假的 OpenAI 兼容服务，用来在没有真密钥的情况下跑通助手工具循环（常驻，供 ai-selftest 使用）
const http = require('http');

const SCENARIOS = {
  // 1 文案：先看草稿，再改两个字段，最后说一句话
  copy: [
    { tools: [{ name: 'read_draft', args: {} }] },
    { tools: [{ name: 'apply_changes', args: { ops: [
      { op: 'set', path: 'siteTitle', value: '林一 · 独立设计师' },
      { op: 'set', path: 'siteDescription', value: '做品牌与包装，接小团队的活。' }
    ] } }] },
    { text: '标题和简介改好了，语气收得更实。' }
  ],
  // 2 结构：排序 + 配色 + 加一块
  structure: [
    { tools: [{ name: 'apply_changes', args: { ops: [
      { op: 'section_order', order: ['story', 'cover'] },
      { op: 'palette', id: '__PALETTE__' },
      { op: 'block_add', kind: 'stats', fields: { title: '这几年', lines: '46｜座城市\n9｜年经验' } }
    ] } }] },
    { text: '把故事提到前面，换了一套配色，末尾加了数字条。' }
  ],
  // 3 风险：删块要用户点头
  risky: [
    { tools: [{ name: 'apply_changes', args: { ops: [{ op: 'block_remove', index: 0 }] } }] },
    { text: '删掉了第一块。' }
  ],
  // 4 校验退回：先超字数，收到错误后改短
  toolong: [
    { tools: [{ name: 'apply_changes', args: { ops: [{ op: 'set', path: 'siteTitle', value: '这是一个特别特别特别特别特别特别特别特别特别特别特别特别特别特别特别长的标题超过了上限' }] } }] },
    { tools: [{ name: 'apply_changes', args: { ops: [{ op: 'set', path: 'siteTitle', value: '短标题' }] } }] },
    { text: '标题压到字数上限以内了。' }
  ],
  // 5 选图
  pick: [
    { tools: [{ name: 'open_file_picker', args: { path: '__IMG__' } }] },
    { text: '已经打开选图框，挑一张就行。' }
  ],
  // 6 慢回复，用来测「停下」
  slow: [{ text: '一二三四五六七八九十', slow: true }],
  // 7 坏路径
  badpath: [
    { tools: [{ name: 'apply_changes', args: { ops: [{ op: 'set', path: '不存在的字段', value: 'x' }] } }] },
    { text: '那个字段不存在，我换个写法。' }
  ]
};

let queue = [];
let requests = [];

function sse(res, obj) { res.write('data: ' + JSON.stringify(obj) + '\n\n'); }

const server = http.createServer((req, res) => {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Headers', '*');
  res.setHeader('Access-Control-Allow-Methods', 'POST,GET,OPTIONS');
  if (req.method === 'OPTIONS') { res.writeHead(204); res.end(); return; }

  const u = new URL(req.url, 'http://x');
  if (u.pathname === '/__set') {
    const name = u.searchParams.get('s');
    queue = JSON.parse(JSON.stringify(SCENARIOS[name] || []));
    requests = [];
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ ok: true, steps: queue.length }));
    return;
  }
  if (u.pathname === '/__custom') {
    let b = '';
    req.on('data', (c) => { b += c; });
    req.on('end', () => {
      try { queue = JSON.parse(b); requests = []; } catch (e) { queue = []; }
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ ok: true, steps: queue.length }));
    });
    return;
  }
  if (u.pathname === '/__requests') {
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify(requests));
    return;
  }
  if (u.pathname !== '/v1/chat/completions') { res.writeHead(404); res.end('no'); return; }

  let body = '';
  req.on('data', (c) => { body += c; });
  req.on('end', async () => {
    let j = {};
    try { j = JSON.parse(body); } catch (e) {}
    requests.push({ model: j.model, roles: (j.messages || []).map((m) => m.role), tools: (j.tools || []).length, last: (j.messages || []).slice(-1)[0] });
    const step = queue.shift();
    res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache', Connection: 'keep-alive' });
    if (!step) {
      sse(res, { choices: [{ delta: { content: '（脚本没有下一步了）' } }] });
      res.write('data: [DONE]\n\n'); res.end(); return;
    }
    const wait = (ms) => new Promise((r) => setTimeout(r, ms));
    if (step.text) {
      for (const ch of step.text) {
        sse(res, { choices: [{ delta: { content: ch } }] });
        if (step.slow) await wait(120);
      }
    }
    /* 真模型动手前常会先念叨一段，这里也模拟出来，好验证界面把它折成一行 */
    if ((step.tools || []).length && !step.text) {
      sse(res, { choices: [{ delta: { content: '先看一眼字段表和字数上限，再决定怎么改。' } }] });
    }
    (step.tools || []).forEach((t, i) => {
      const args = JSON.stringify(t.args);
      const half = Math.ceil(args.length / 2);
      sse(res, { choices: [{ delta: { tool_calls: [{ index: i, id: 'call_' + i, function: { name: t.name, arguments: args.slice(0, half) } }] } }] });
      sse(res, { choices: [{ delta: { tool_calls: [{ index: i, function: { arguments: args.slice(half) } }] } }] });
    });
    res.write('data: [DONE]\n\n');
    res.end();
  });
});

server.listen(8181, '127.0.0.1', () => console.log('mock on 8181'));