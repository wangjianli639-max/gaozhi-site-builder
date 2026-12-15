// 真机桌面版截图：连已经开着的 Electron 调试端口，跑一段对话后截图
const fs = require('fs');
const PORT = process.env.CDP_PORT || 9350;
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
  if (!page) throw new Error('找不到桌面版窗口');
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
  for (let i = 0; i < 60; i++) { if (await ev('!!window.__AI__').catch(() => false)) break; await sleep(200); }
  await ev('__SB__.ai.useTemplate("wedding-film")');
  await ev('document.getElementById("ai-log").innerHTML = ""');
  await ev(`(async () => { await __AI__.setCfg({ baseUrl: 'http://127.0.0.1:8181/v1', key: 'demo-key', model: 'deepseek-chat' }); __AI__.open(); })()`);
  await fetch('http://127.0.0.1:8181/__custom', { method: 'POST', body: JSON.stringify([
    { tools: [{ name: 'read_draft', args: {} }] },
    { tools: [{ name: 'apply_changes', args: { ops: [
      { op: 'set', path: 'cover.kicker', value: '我们要结婚了' },
      { op: 'set', path: 'siteDescription', value: '沈拓和顾青，六月十二号，在江边草坪。' }
    ] } }] },
    { text: '小标题换成直白的一句，简介补上人名、日子和地点。' }
  ]) });
  await ev('__AI__.send("首屏太素了，把小标题和简介写得像人话")');
  for (let i = 0; i < 100; i++) { if (!(await ev('__AI__.busy()'))) break; await sleep(200); }
  await sleep(500);
  const shot = await send('Page.captureScreenshot', { format: 'png' });
  fs.writeFileSync(process.argv[2], Buffer.from(shot.data, 'base64'));
  console.log('桌面版截图已存');
  ws.close(); process.exit(0);
}
main().catch((e) => { console.error(e.message); process.exit(1); });