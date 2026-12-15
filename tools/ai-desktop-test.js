// 临时：桌面主进程模型通道单测（不装 Electron，用替身跑真实 ai.js）
const fs = require('fs');
const os = require('os');
const path = require('path');
const initAI = require('../desktop/ai.js');

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'gz-ai-'));
const handlers = new Map();
const listeners = new Map();
const sent = [];

const app = { getPath: () => dir };
const ipcMain = {
  handle: (ch, fn) => handlers.set(ch, fn),
  on: (ch, fn) => listeners.set(ch, fn)
};
/* 替身钥匙串：真机上由系统提供，这里用可逆的 base64 模拟，验证「密文落盘、明文不落盘」 */
const safeStorage = {
  isEncryptionAvailable: () => true,
  encryptString: (s) => Buffer.from('ENC:' + s, 'utf8'),
  decryptString: (b) => b.toString('utf8').replace(/^ENC:/, '')
};
const win = { isDestroyed: () => false, webContents: { send: (ch, text) => sent.push({ ch, text }) } };

initAI({ app, ipcMain, safeStorage, getWin: () => win });

const out = [];
const ok = (name, cond, extra) => {
  out.push(!!cond);
  console.log((cond ? 'PASS ' : 'FAIL ') + name + (cond ? '' : '  → ' + (extra == null ? '' : String(extra))));
};

async function main() {
  const get = handlers.get('ai:config-get');
  const set = handlers.get('ai:config-set');
  const chat = handlers.get('ai:chat');

  const empty = await get();
  ok('初始没有配置', !empty.baseUrl && !empty.key, JSON.stringify(empty));

  await set({}, { baseUrl: 'http://127.0.0.1:8181/v1', key: 'sk-secret-123', model: 'mock-model' });
  const raw = fs.readFileSync(path.join(dir, 'ai.json'), 'utf8');
  ok('密钥不以明文落盘', raw.indexOf('sk-secret-123') < 0, raw);
  ok('落盘的是密文字段', raw.indexOf('keyEnc') >= 0);
  const back = await get();
  ok('读回来能解密', back.key === 'sk-secret-123', back.key);
  ok('报告加密可用', back.encrypted === true);

  await fetch('http://127.0.0.1:8181/__set?s=copy');
  const deltas = [];
  const r1 = await chat({}, { model: 'mock-model', messages: [{ role: 'user', content: 'hi' }] });
  ok('工具调用能解析出来', r1.toolCalls && r1.toolCalls[0].name === 'read_draft', JSON.stringify(r1));
  ok('分片参数拼接完整', r1.toolCalls[0].args === '{}', r1.toolCalls && r1.toolCalls[0].args);

  await fetch('http://127.0.0.1:8181/__set?s=slow');
  const p = chat({}, { model: 'mock-model', messages: [{ role: 'user', content: 'hi' }] });
  await new Promise((r) => setTimeout(r, 400));
  ok('流式文本逐段推给界面', sent.length > 0 && sent[0].ch === 'ai:delta', JSON.stringify(sent.slice(0, 2)));
  listeners.get('ai:abort')();
  const r2 = await p;
  ok('中断后返回「已停下」', r2.error === '已停下', JSON.stringify(r2));

  await set({}, { baseUrl: 'file:///etc/passwd', key: 'k', model: 'm' });
  const r3 = await chat({}, { model: 'm', messages: [] });
  ok('非 http 地址被挡住', /http/.test(r3.error || ''), JSON.stringify(r3));

  await set({}, { baseUrl: 'http://127.0.0.1:8181/不存在', key: 'k', model: 'm' });
  const r4 = await chat({}, { model: 'm', messages: [] });
  ok('接口 404 有明确报错', /404/.test(r4.error || ''), JSON.stringify(r4));

  await set({}, { baseUrl: 'http://127.0.0.1:8181/v1/', key: 'sk-secret-123', model: 'mock-model' });
  await fetch('http://127.0.0.1:8181/__set?s=copy');
  const r5 = await chat({}, { model: 'mock-model', messages: [{ role: 'user', content: 'hi' }] });
  ok('地址末尾多一个斜杠也能用', !r5.error && r5.toolCalls.length === 1, JSON.stringify(r5));

  fs.rmSync(dir, { recursive: true, force: true });
  const bad = out.filter((x) => !x).length;
  console.log(`\n桌面通道单测：${out.length - bad} / ${out.length} 通过`);
  process.exit(bad ? 1 : 0);
}

main().catch((e) => { console.error('崩了：', e.message); process.exit(2); });