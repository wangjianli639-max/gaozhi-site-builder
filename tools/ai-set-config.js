// 给桌面版写助手配置（密钥从环境变量 GZ_KEY 读，经主进程加密落盘，不写进仓库）
const PORT = process.env.CDP_PORT || 9380;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function main() {
  const cfg = {
    baseUrl: process.env.GZ_BASE || 'https://dashscope.aliyuncs.com/compatible-mode/v1',
    model: process.env.GZ_MODEL || 'qwen-plus-latest',
    key: process.env.GZ_KEY
  };
  if (!cfg.key) throw new Error('缺少 GZ_KEY');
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
  await send('Runtime.enable');
  for (let i = 0; i < 80; i++) { if (await ev('!!window.__AI__').catch(() => false)) break; await sleep(250); }
  await ev(`__AI__.setCfg(${JSON.stringify(cfg)})`);
  const back = await ev('__AI__.cfg()');
  console.log('已写入：', back.baseUrl, back.model, back.key ? '密钥已设置（界面不回显明文）' : '密钥为空');
  ws.close(); process.exit(0);
}
main().catch((e) => { console.error('写配置失败：', e.message); process.exit(2); });