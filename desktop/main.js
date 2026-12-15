/*!
 * 稿纸 · 桌面版主进程（Electron）
 *
 * 桌面版和网站版共用同一份界面：index.html 就是 prototype/builder.html 的副本
 * （由 tools/build-release.js 复制进来，不要手改这个文件）。
 * 主进程只负责「开一个像软件的窗口」：记住窗口大小、导出文件落到下载文件夹、
 * 外链用系统浏览器打开、菜单中文化。
 */
const { app, BrowserWindow, Menu, shell, dialog, session, ipcMain, safeStorage } = require('electron');
const path = require('path');
const fs = require('fs');
const initAI = require('./ai.js');

const APP_ID = 'com.gaozhi.web';
const PAGE = path.join(__dirname, 'index.html');
const boundsFile = () => path.join(app.getPath('userData'), 'window.json');

let win = null;

/* ── 记住窗口位置和大小 ── */
function readBounds() {
  try {
    const b = JSON.parse(fs.readFileSync(boundsFile(), 'utf8'));
    if (b && typeof b.width === 'number' && typeof b.height === 'number') return b;
  } catch (e) { /* 第一次打开没有这个文件，正常 */ }
  return null;
}

function saveBounds(target) {
  if (!target || target.isDestroyed() || target.isMinimized() || target.isMaximized()) return;
  try {
    fs.writeFileSync(boundsFile(), JSON.stringify(target.getNormalBounds()));
  } catch (e) { /* 写不进去就算了，不影响使用 */ }
}

/* ── 窗口 ── */
function createWindow() {
  const b = readBounds() || { width: 1440, height: 900 };
  win = new BrowserWindow({
    width: b.width,
    height: b.height,
    x: b.x,
    y: b.y,
    minWidth: 1024,
    minHeight: 680,
    title: '稿纸网页 · 填表就能生成静态网页',
    backgroundColor: '#f7f4ee',
    icon: path.join(__dirname, 'icon.ico'),
    show: false,
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      spellcheck: false
    }
  });

  win.once('ready-to-show', () => win.show());
  win.loadFile(PAGE);
  win.on('close', () => saveBounds(win));
  win.on('closed', () => { win = null; });

  /* 外链、以及用户点到的 http 地址，一律交给系统浏览器 */
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:/i.test(url)) shell.openExternal(url);
    return { action: 'deny' };
  });
  win.webContents.on('will-navigate', (event, url) => {
    if (!url.startsWith('file://')) {
      event.preventDefault();
      if (/^https?:/i.test(url)) shell.openExternal(url);
    }
  });
}

/* ── 菜单（Alt 唤出） ── */
function buildMenu() {
  const isMac = process.platform === 'darwin';
  const template = [
    ...(isMac ? [{ role: 'appMenu' }] : []),
    {
      label: '文件',
      submenu: [
        { role: 'reload', label: '重新载入' },
        { type: 'separator' },
        isMac ? { role: 'close', label: '关闭窗口' } : { role: 'quit', label: '退出' }
      ]
    },
    {
      label: '编辑',
      submenu: [
        { role: 'undo', label: '撤销' },
        { role: 'redo', label: '重做' },
        { type: 'separator' },
        { role: 'cut', label: '剪切' },
        { role: 'copy', label: '复制' },
        { role: 'paste', label: '粘贴' },
        { role: 'selectAll', label: '全选' }
      ]
    },
    {
      label: '视图',
      submenu: [
        { role: 'resetZoom', label: '实际大小' },
        { role: 'zoomIn', label: '放大' },
        { role: 'zoomOut', label: '缩小' },
        { type: 'separator' },
        { role: 'togglefullscreen', label: '全屏' },
        {
          label: '责编助手',
          accelerator: 'CmdOrCtrl+Shift+A',
          click: () => { if (win && !win.isDestroyed()) win.webContents.send('ai:toggle'); }
        },
        { type: 'separator' },
        { role: 'toggleDevTools', label: '开发者工具' }
      ]
    },
    {
      label: '帮助',
      submenu: [
        {
          label: '关于稿纸网页',
          click: () => {
            dialog.showMessageBox({
              type: 'info',
              title: '关于稿纸网页',
              message: '稿纸网页 · 填表就能生成静态网页',
              detail: '版本 ' + app.getVersion() + '\n选模板、填内容、实时看样张，导出网页或压缩包传到任意静态托管即可上线。\n顶栏「助手」可以接自己的模型，用对话改文案和结构。',
              buttons: ['好']
            });
          }
        }
      ]
    }
  ];
  Menu.setApplicationMenu(Menu.buildFromTemplate(template));
}

/* ── 导出：文件默认落到「下载」文件夹，导完问一句要不要打开 ── */
function watchDownloads() {
  session.defaultSession.on('will-download', (event, item) => {
    const target = path.join(app.getPath('downloads'), item.getFilename());
    item.setSavePath(target);
    item.once('done', (doneEvent, state) => {
      if (state !== 'completed' || !win || win.isDestroyed()) return;
      dialog.showMessageBox(win, {
        type: 'info',
        title: '导出完成',
        message: '已导出到下载文件夹',
        detail: target,
        buttons: ['打开文件夹', '知道了'],
        defaultId: 0,
        cancelId: 1,
        noLink: true
      }).then((r) => {
        if (r.response === 0) shell.showItemInFolder(target);
      }).catch(() => {});
    });
  });
}

/* ── 启动 ── */
if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on('second-instance', () => {
    if (!win) return;
    if (win.isMinimized()) win.restore();
    win.focus();
  });

  app.whenReady().then(() => {
    app.setAppUserModelId(APP_ID);
    initAI({ app, ipcMain, safeStorage, getWin: () => win });
    buildMenu();
    watchDownloads();
    createWindow();

    app.on('activate', () => {
      if (BrowserWindow.getAllWindows().length === 0) createWindow();
    });
  });

  app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') app.quit();
  });
}