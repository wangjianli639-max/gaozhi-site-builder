/*!
 * 稿纸 · 桌面版模型通道
 *
 * 为什么放在主进程：浏览器里直接调模型接口会被跨域拦住，而且密钥没地方安全存放。
 * 主进程发请求没有跨域限制，密钥用系统钥匙串（safeStorage）加密后落在本机用户目录，
 * 不会进界面文件，也不会跟着导出的网页跑出去。
 *
 * 只支持 OpenAI 兼容的 /chat/completions（DeepSeek、Kimi、通义、方舟、Ollama 都行）。
 */
'use strict';

const fs = require('fs');
const path = require('path');

module.exports = function initAI({ app, ipcMain, safeStorage, getWin }) {
  const cfgFile = () => path.join(app.getPath('userData'), 'ai.json');
  let current = null;                 // 正在跑的那次请求，用来中断

  function canEncrypt() {
    try { return safeStorage.isEncryptionAvailable(); } catch (e) { return false; }
  }

  function readCfg() {
    try {
      const raw = JSON.parse(fs.readFileSync(cfgFile(), 'utf8'));
      let key = '';
      if (raw.keyEnc && canEncrypt()) {
        key = safeStorage.decryptString(Buffer.from(raw.keyEnc, 'base64'));
      } else if (raw.key) {
        key = raw.key;
      }
      return { baseUrl: raw.baseUrl || '', model: raw.model || '', key };
    } catch (e) {
      return { baseUrl: '', model: '', key: '' };
    }
  }

  function writeCfg(cfg) {
    const out = { baseUrl: String(cfg.baseUrl || '').trim(), model: String(cfg.model || '').trim() };
    const key = String(cfg.key || '');
    if (key && canEncrypt()) out.keyEnc = safeStorage.encryptString(key).toString('base64');
    else if (key) out.key = key;      // 系统没有钥匙串时退回明文，界面会说明
    fs.mkdirSync(path.dirname(cfgFile()), { recursive: true });
    fs.writeFileSync(cfgFile(), JSON.stringify(out, null, 2), 'utf8');
    return out;
  }

  /* 只放行 http(s)，避免把 file:// 或内网奇怪协议当成接口地址 */
  function apiUrl(base) {
    const u = new URL(String(base || '').trim());
    if (u.protocol !== 'https:' && u.protocol !== 'http:') throw new Error('接口地址要以 http:// 或 https:// 开头');
    return u.toString().replace(/\/+$/, '') + '/chat/completions';
  }

  async function streamChat(payload, onDelta, signal) {
    const cfg = readCfg();
    const url = apiUrl(cfg.baseUrl);
    const res = await fetch(url, {
      method: 'POST',
      signal,
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer ' + cfg.key
      },
      body: JSON.stringify(Object.assign({ stream: true }, payload))
    });
    if (!res.ok) {
      const body = await res.text().catch(() => '');
      const err = new Error('接口返回 ' + res.status + '：' + body.slice(0, 300));
      err.status = res.status;
      throw err;
    }

    const reader = res.body.getReader();
    const dec = new TextDecoder();
    let buf = '', text = '';
    const calls = [];
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      buf += dec.decode(value, { stream: true });
      const lines = buf.split('\n');
      buf = lines.pop();
      for (const line of lines) {
        const s = line.trim();
        if (!s.startsWith('data:')) continue;
        const data = s.slice(5).trim();
        if (!data || data === '[DONE]') continue;
        let j;
        try { j = JSON.parse(data); } catch (e) { continue; }
        const d = (j.choices && j.choices[0] && j.choices[0].delta) || {};
        if (d.content) { text += d.content; onDelta(text); }
        for (const tc of d.tool_calls || []) {
          const i = tc.index || 0;
          if (!calls[i]) calls[i] = { id: tc.id || 'call_' + i, name: '', args: '' };
          if (tc.id) calls[i].id = tc.id;
          if (tc.function && tc.function.name) calls[i].name += tc.function.name;
          if (tc.function && tc.function.arguments) calls[i].args += tc.function.arguments;
        }
      }
    }
    return { text, toolCalls: calls.filter(Boolean) };
  }

  ipcMain.handle('ai:config-get', () => {
    const c = readCfg();
    c.encrypted = canEncrypt();
    return c;
  });

  ipcMain.handle('ai:config-set', (_e, cfg) => {
    writeCfg(cfg || {});
    const c = readCfg();
    c.encrypted = canEncrypt();
    return c;
  });

  ipcMain.handle('ai:chat', async (event, payload) => {
    if (current) current.abort();
    const ac = new AbortController();
    current = ac;
    const send = (text) => {
      const win = getWin();
      if (win && !win.isDestroyed()) win.webContents.send('ai:delta', text);
    };
    try {
      return await streamChat(payload || {}, send, ac.signal);
    } catch (e) {
      return { error: e && e.name === 'AbortError' ? '已停下' : String((e && e.message) || e), status: e && e.status };
    } finally {
      if (current === ac) current = null;
    }
  });

  ipcMain.on('ai:abort', () => { if (current) current.abort(); });

  return { readCfg, writeCfg };
};