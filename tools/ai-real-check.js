// 真模型联调：连已开着的桌面版调试端口，用真实密钥跑一轮对话（密钥从环境变量 GZ_KEY 读，不写进文件）
const fs = require('fs');
const PORT = process.env.CDP_PORT || 9370;
const BASE = process.env.GZ_BASE || 'https://dashscope.aliyuncs.com/compatible-mode/v1';
const MODEL = process.env.GZ_MODEL || 'qwen-plus-latest';
const KEY = process.env.GZ_KEY;
const TPL = process.env.GZ_TPL || 'wedding-film';
const ASK = process.env.GZ_ASK || '首屏的小标题和网页简介太干巴了，改得更像人话一点。事实别编，用现有的人名和日期。';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function main() {
  if (!KEY) throw new Error('缺少 GZ_KEY');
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
  for (let i = 0; i < 80; i++) { if (await ev('!!(window.__AI__ && window.gzAI)').catch(() => false)) break; await sleep(250); }

  await ev(`__SB__.ai.useTemplate(${JSON.stringify(TPL)})`);
  for (let i = 0; i < 80; i++) {
    if (await ev('!!(window.__SB__.state && __SB__.state.data)').catch(() => false)) break;
    await sleep(250);
  }
  await sleep(500);
  await ev(`(async () => {
    await __AI__.setCfg({ baseUrl: ${JSON.stringify(BASE)}, key: ${JSON.stringify(KEY)}, model: ${JSON.stringify(MODEL)} });
    __AI__.open();
    document.getElementById('ai-log').innerHTML = '';
  })()`);
  const before = await ev('({ title: __SB__.state.data.siteTitle, desc: __SB__.state.data.siteDescription, kicker: __SB__.state.data.cover && __SB__.state.data.cover.kicker })');
  console.log('改之前：', JSON.stringify(before));

  await ev(`__AI__.send(${JSON.stringify(ASK)})`);
  for (let i = 0; i < 240; i++) { if (!(await ev('__AI__.busy()'))) break; await sleep(500); }

  const after = await ev('({ title: __SB__.state.data.siteTitle, desc: __SB__.state.data.siteDescription, kicker: __SB__.state.data.cover && __SB__.state.data.cover.kicker })');
  const msgs = await ev('[...document.querySelectorAll(".ai-msg.is-ai p")].map(p=>p.textContent)');
  const tools = await ev('[...document.querySelectorAll(".ai-tool")].map(n=>n.textContent)');
  const cards = await ev('[...document.querySelectorAll(".ai-change")].map(n=>n.textContent.replace(/\\s+/g," ").slice(0,220))');
  const errs = await ev('[...document.querySelectorAll(".ai-msg.is-err p")].map(p=>p.textContent)');
  console.log('改之后：', JSON.stringify(after));
  console.log('工具调用：', JSON.stringify(tools));
  console.log('改动单：', JSON.stringify(cards));
  console.log('助手说：', JSON.stringify(msgs));
  if (errs.length) console.log('报错：', JSON.stringify(errs));

  if (process.argv[2]) {
    await sleep(400);
    const shot = await send('Page.captureScreenshot', { format: 'png' });
    fs.writeFileSync(process.argv[2], Buffer.from(shot.data, 'base64'));
    console.log('截图：' + process.argv[2]);
  }
  ws.close();
  process.exit(errs.length ? 1 : 0);
}
main().catch((e) => { console.error('联调失败：', e.message); process.exit(2); });