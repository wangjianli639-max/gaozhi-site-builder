#!/usr/bin/env node
/*!
 * 一键出两个版本（稿纸）
 *
 *   node tools/build-release.js            两个版本都出
 *   node tools/build-release.js --web      只出网站版
 *   node tools/build-release.js --desktop  只出桌面版
 *
 * 两个版本共用同一份界面：prototype/builder.html（由 tools/build-prototype.js 生成）。
 *  - 网站版：release/web/index.html + release/稿纸网页-网站版.zip
 *            整个文件夹丢到任意静态托管（EdgeOne Pages / Netlify / GitHub Pages）就能用
 *  - 桌面版：release/desktop/app/（Electron 应用：main.js + package.json + index.html）
 *            在里面 npm install 再 npm start 就能跑；npm run pack 出 exe
 *            如果已经装好 electron，脚本会把 exe 目录也组装出来（release/desktop/稿纸网页-win64/）
 */
'use strict';

const fs = require('fs');
const path = require('path');
const SBZip = require('../engine/zip.js');

const ROOT = path.resolve(__dirname, '..');
const PROTOTYPE = path.join(ROOT, 'prototype', 'builder.html');
const RELEASE = path.join(ROOT, 'release');
const STAMP = new Date();

const args = process.argv.slice(2);
const onlyWeb = args.includes('--web');
const onlyDesktop = args.includes('--desktop');
const doWeb = onlyWeb || !onlyDesktop;
const doDesktop = onlyDesktop || !onlyWeb;

function log(msg) { console.log(msg); }

function rmrf(p) {
  if (fs.existsSync(p)) fs.rmSync(p, { recursive: true, force: true });
}

function copyDir(from, to) {
  fs.mkdirSync(to, { recursive: true });
  for (const name of fs.readdirSync(from)) {
    const a = path.join(from, name);
    const b = path.join(to, name);
    const st = fs.statSync(a);
    if (st.isDirectory()) copyDir(a, b);
    else fs.copyFileSync(a, b);
  }
}

/* 把一组文件打成 zip（只用「存储」不压缩，零依赖） */
function makeZip(entries, zipPath) {
  const data = SBZip.create(entries.map((e) => {
    let bytes;
    if (typeof e.data === 'string') bytes = Buffer.from(e.data, 'utf8');
    else if (Buffer.isBuffer(e.data)) bytes = e.data;
    else bytes = fs.readFileSync(e.data);
    return { name: e.name, data: bytes };
  }));
  fs.mkdirSync(path.dirname(zipPath), { recursive: true });
  fs.writeFileSync(zipPath, data);
  return { bytes: data.length, zipPath };
}

function stamp() {
  const p = (n) => String(n).padStart(2, '0');
  return STAMP.getFullYear() + '-' + p(STAMP.getMonth() + 1) + '-' + p(STAMP.getDate()) +
    ' ' + p(STAMP.getHours()) + ':' + p(STAMP.getMinutes());
}

/* ───────────────────────── 网站版 ───────────────────────── */
function buildWeb(html) {
  const out = path.join(RELEASE, 'web');
  rmrf(out);
  fs.mkdirSync(out, { recursive: true });
  fs.writeFileSync(path.join(out, 'index.html'), html);

  const readme = [
    '稿纸 · 网站版',
    '',
    '这是一个静态网页生成器：打开 index.html，选一个模板，按步骤填内容，',
    '右边实时看到成品，最后点「导出网页」或「导出压缩包」把成品带走。',
    '',
    '怎么放到网上（任选一个，都不用买服务器）：',
    '1. EdgeOne Pages（推荐，国内访问稳）：pages.edgeone.com → 创建项目 → 直接上传 → 把本文件夹整个拖进去',
    '2. Netlify：app.netlify.com → Add new site → Deploy manually → 把本文件夹拖进去',
    '3. GitHub Pages：新建仓库 → 上传本文件夹里的 index.html → Settings → Pages 选 main 分支',
    '',
    '注意：整个文件夹里只有 index.html 一个文件（样式、脚本、模板、示例图全部内嵌在里面）。',
    '换新版本时，用新的 index.html 覆盖旧的即可，用户浏览器里存着的草稿不会丢。',
    '',
    '生成时间：' + stamp()
  ].join('\r\n');
  fs.writeFileSync(path.join(out, '说明.txt'), readme, 'utf8');

  const zip = makeZip([
    { name: 'index.html', data: html },
    { name: '说明.txt', data: readme }
  ], path.join(RELEASE, '稿纸网页-网站版.zip'));

  log('网站版：release/web/index.html（' + (html.length / 1048576).toFixed(2) + ' MB）');
  log('        压缩包 release/稿纸网页-网站版.zip（' + (zip.bytes / 1048576).toFixed(2) + ' MB）');
}

/* ───────────────────────── 桌面版 ───────────────────────── */
function buildDesktop(html) {
  const appDir = path.join(RELEASE, 'desktop', 'app');
  /* 只清自己生成的那几个文件：node_modules 里装着 Electron（一百多 MB），不能跟着删 */
  ['main.js', 'preload.js', 'ai.js', 'package.json', 'index.html', '说明.txt'].forEach((n) => {
    const p = path.join(appDir, n);
    if (fs.existsSync(p)) fs.rmSync(p, { force: true });
  });
  fs.mkdirSync(appDir, { recursive: true });

  fs.copyFileSync(path.join(ROOT, 'desktop', 'main.js'), path.join(appDir, 'main.js'));
  fs.copyFileSync(path.join(ROOT, 'desktop', 'preload.js'), path.join(appDir, 'preload.js'));
  fs.copyFileSync(path.join(ROOT, 'desktop', 'ai.js'), path.join(appDir, 'ai.js'));
  fs.copyFileSync(path.join(ROOT, 'desktop', 'package.json'), path.join(appDir, 'package.json'));
  fs.writeFileSync(path.join(appDir, 'index.html'), html);
  if (fs.existsSync(path.join(ROOT, 'desktop', 'icon.png'))) {
    fs.copyFileSync(path.join(ROOT, 'desktop', 'icon.png'), path.join(appDir, 'icon.png'));
  }
  if (fs.existsSync(path.join(ROOT, 'desktop', 'icon.ico'))) {
    fs.copyFileSync(path.join(ROOT, 'desktop', 'icon.ico'), path.join(appDir, 'icon.ico'));
  }

  const readme = [
    '稿纸 · 桌面版（Electron 外壳）',
    '',
    '这个文件夹就是桌面版的全部源码：',
    '  main.js        主进程（开窗口、记住窗口大小、导出落到下载文件夹、外链交给系统浏览器）',
    '  preload.js     只给界面开三个口子：读写模型设置、发一次对话、停下',
    '  ai.js          模型通道（OpenAI 兼容接口，密钥用系统钥匙串加密存本机）',
    '  index.html     界面本体，和网站版是同一份文件（脚本生成，别手改）',
    '  package.json   应用清单',
    '',
    '用助手：打开软件 → 顶栏「助手」（或 Ctrl+Shift+A）→ 设置里填接口地址、密钥、模型名。',
    'DeepSeek、Kimi、通义、方舟、本机 Ollama 都行，只要接口是 OpenAI 兼容的。',
    '',
    '第一次跑（需要联网下载 Electron，约 100 MB）：',
    '  cd 这个文件夹',
    '  npm install',
    '  npm start',
    '',
    '打包成能直接双击的软件（生成 稿纸网页-win64 文件夹，里面就是 稿纸网页.exe）：',
    '  npm run pack',
    '',
    '想生成一个 .exe 安装包（带开始菜单、卸载项），改用 electron-builder：',
    '  npm i -D electron-builder',
    '  加一段 build 配置（target: nsis）后 npm run dist',
    '',
    '生成时间：' + stamp()
  ].join('\r\n');
  fs.writeFileSync(path.join(appDir, '说明.txt'), readme, 'utf8');

  /* 免安装目录优先用 electron-builder 的产物（跑过 npm run dist 就有）；
     没有的话，只要本地装了 electron，就手工拼一个能双击的目录出来 */
  const builtExe = path.join(RELEASE, 'desktop', 'installer', 'win-unpacked', '稿纸网页.exe');
  const installerExe = path.join(RELEASE, 'desktop', 'installer', '稿纸网页-安装程序-' + require(path.join(ROOT, 'desktop', 'package.json')).version + '.exe');
  const distDir = path.join(appDir, 'node_modules', 'electron', 'dist');
  const electronExe = path.join(distDir, 'electron.exe');
  let exeNote = '（还没装 Electron：cd release/desktop/app && npm install）';

  if (fs.existsSync(builtExe)) {
    exeNote = '（免安装：release/desktop/installer/win-unpacked/稿纸网页.exe）';
    if (fs.existsSync(installerExe)) exeNote += '（安装程序：release/desktop/installer/' + path.basename(installerExe) + '）';
  } else if (fs.existsSync(electronExe)) {
    const runDir = path.join(RELEASE, 'desktop', '稿纸网页-win64');
    rmrf(runDir);
    copyDir(distDir, runDir);
    fs.rmSync(path.join(runDir, 'resources', 'default_app.asar'), { force: true });
    copyDir(appDir, path.join(runDir, 'resources', 'app'));
    fs.rmSync(path.join(runDir, 'resources', 'app', 'node_modules'), { recursive: true, force: true });
    fs.renameSync(path.join(runDir, 'electron.exe'), path.join(runDir, '稿纸网页.exe'));
    exeNote = '（可运行目录：release/desktop/稿纸网页-win64/稿纸网页.exe）';
  }

  const zip = makeZip([
    { name: 'app/main.js', data: fs.readFileSync(path.join(appDir, 'main.js')) },
    { name: 'app/preload.js', data: fs.readFileSync(path.join(appDir, 'preload.js')) },
    { name: 'app/ai.js', data: fs.readFileSync(path.join(appDir, 'ai.js')) },
    { name: 'app/package.json', data: fs.readFileSync(path.join(appDir, 'package.json')) },
    { name: 'app/index.html', data: html },
    { name: 'app/说明.txt', data: readme }
  ], path.join(RELEASE, '稿纸网页-桌面版源码.zip'));

  log('桌面版：release/desktop/app/（main.js + package.json + index.html）' + exeNote);
  log('        源码包 release/稿纸网页-桌面版源码.zip（' + (zip.bytes / 1048576).toFixed(2) + ' MB）');
}

/* ───────────────────────── 主流程 ───────────────────────── */
function main() {
  if (!fs.existsSync(PROTOTYPE)) {
    console.error('找不到 prototype/builder.html，先跑：node tools/build-prototype.js');
    process.exit(1);
  }
  const html = fs.readFileSync(PROTOTYPE, 'utf8');
  fs.mkdirSync(RELEASE, { recursive: true });

  log('界面本体：prototype/builder.html（' + (html.length / 1048576).toFixed(2) + ' MB，两个版本共用）');
  if (doWeb) buildWeb(html);
  if (doDesktop) buildDesktop(html);
  log('完成。');
}

main();