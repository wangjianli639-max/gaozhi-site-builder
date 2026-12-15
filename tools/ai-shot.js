// 临时：助手界面截图（需要 ai-mock 与本地 8182 服务）
const fs = require('fs');
const PORT = 9342;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function main() {
  let page;
  for (let i = 0; i < 60; i++) {
    try {
      const list = await (await fetch(`http://127.0.0.1:${PORT}/json/list`)).json();
      page = list.find((t) => t.type === 'page' && t.webSocketDebuggerUrl);
      if (page) break;
    } catch (e) {}
    await sleep(250);
  }
  const ws = new WebSocket(page.webSocketDebuggerUrl);
  await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
  let seq = 0; const waiting = new Map();
  ws.onmessage = (e) => { const m = JSON.parse(e.data); if (m.id && waiting.has(m.id)) { waiting.get(m.id)(m); waiting.delete(m.id); } };
  const send = (method, params) => new Promise((res, rej) => {
    const id = ++seq;
    waiting.set(id, (m) => m.error ? rej(new Error(JSON.stringify(m.error))) : res(m.result));
    ws.send(JSON.stringify({ id, method, params }));
  });
  const ev = async (expression) => {
    const r = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
    if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception && r.exceptionDetails.exception.description);
    return r.result.value;
  };

  await send('Page.enable'); await send('Runtime.enable');
  await send('Emulation.setDeviceMetricsOverride', { width: 1560, height: 940, deviceScaleFactor: 1.25, mobile: false });
  await send('Page.navigate', { url: 'http://127.0.0.1:8182/prototype/builder.html?store=local#wedding-film/cover' });
  for (let i = 0; i < 80; i++) { if (await ev('!!(window.__AI__ && __SB__.ai.hasDraft())').catch(() => false)) break; await sleep(200); }

  await ev(`(async () => { await __AI__.setCfg({ baseUrl: 'http://127.0.0.1:8181/v1', key: 'k', model: 'deepseek-chat' }); __AI__.open(); })()`);
  await fetch('http://127.0.0.1:8181/__custom', { method: 'POST', body: JSON.stringify([
    { tools: [{ name: 'read_draft', args: {} }] },
    { tools: [{ name: 'apply_changes', args: { ops: [
      { op: 'set', path: 'cover.kicker', value: '我们要结婚了' },
      { op: 'set', path: 'siteDescription', value: '陈屿和林晚，十月十七号，在外滩源。' },
      { op: 'palette', id: 'paper' }
    ] } }] },
    { text: '首屏那句小标题换成了直白的一句，简介补上了人名、日子和地点。配色留了墨夜鎏金，跟深色首屏更搭。' }
  ]) });
  await ev('__AI__.send("首屏太素了，帮我把小标题和简介写得像人话")');
  for (let i = 0; i < 100; i++) { if (!(await ev('__AI__.busy()'))) break; await sleep(200); }
  await sleep(400);
  const shot = await send('Page.captureScreenshot', { format: 'png' });
  fs.writeFileSync(process.argv[2], Buffer.from(shot.data, 'base64'));
  console.log('截图已存');
  ws.close(); process.exit(0);
}
main().catch((e) => { console.error(e.message); process.exit(1); });