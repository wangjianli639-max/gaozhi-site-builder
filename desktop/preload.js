/*!
 * 稿纸 · 桌面版预加载
 * 界面拿不到 Node，也拿不到密钥之外的任何东西：这里只开三个口子——
 * 读/写模型设置、发一次对话、停下。
 */
'use strict';

const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('gzAI', {
  available: true,

  getConfig: () => ipcRenderer.invoke('ai:config-get'),
  setConfig: (cfg) => ipcRenderer.invoke('ai:config-set', cfg),

  /* onText 会在流式返回时不断被调用；返回值是最终文本与工具调用 */
  chat: (payload, onText) => {
    const handler = (_e, text) => { try { onText(text); } catch (err) { /* 界面已经关掉了 */ } };
    ipcRenderer.on('ai:delta', handler);
    return ipcRenderer.invoke('ai:chat', payload)
      .then((r) => {
        if (r && r.error) throw new Error(r.error);
        return r;
      })
      .finally(() => ipcRenderer.removeListener('ai:delta', handler));
  },

  abort: () => ipcRenderer.send('ai:abort'),
  onToggle: (fn) => ipcRenderer.on('ai:toggle', () => fn())
});