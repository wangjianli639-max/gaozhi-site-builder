/*! 原型静态校验：node tools/verify-prototype.js
 *  不开浏览器也能确认：内联脚本无语法错误、界面骨架 id 齐全、预览渲染链路可用。 */
'use strict';
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { render, derive } = require('../engine/render.js');

const ROOT = path.resolve(__dirname, '..');
const file = path.join(ROOT, 'prototype', 'builder.html');
const html = fs.readFileSync(file, 'utf8');

let pass = 0, fail = 0;
const ok = (name, cond, extra) => {
  console.log(`${cond ? '  通过' : '  失败'}  ${name}${cond || !extra ? '' : '\n        ' + extra}`);
  cond ? pass++ : fail++;
};

/* 1. 内联脚本语法 */
const scripts = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map((m) => m[1]);
ok('找到 7 段内联脚本', scripts.length === 7, `实际 ${scripts.length} 段`);
scripts.forEach((src, i) => {
  try { new vm.Script(src); ok(`第 ${i + 1} 段脚本语法正确`, true); }
  catch (e) { ok(`第 ${i + 1} 段脚本语法正确`, false, e.message); }
});

/* 2. 骨架 id */
const ids = ['main', 'status', 'back-btn', 'reset-btn', 'export-btn', 'export-zip-btn', 'picker', 'layout', 'step-list', 'rail-foot', 'form', 'preview', 'seg', 'phone', 'frame', 'preview-foot', 'tabs'];
const missing = ids.filter((id) => !new RegExp(`id="${id}"`).test(html));
ok('界面骨架 id 齐全', missing.length === 0, '缺少：' + missing.join(', '));

/* 3. 数据负载 */
const b64 = html.match(/atob\("([A-Za-z0-9+/=]+)"\)/);
const B = JSON.parse(Buffer.from(b64[1], 'base64').toString('utf8'));
const mediaRaw = html.match(/window\.__MEDIA__ = ([\s\S]*?);<\/script>/);
const MEDIA = mediaRaw ? JSON.parse(mediaRaw[1]) : {};
ok('内联数据可解析', !!B.templates && Object.keys(B.templates).length > 0);
ok('图片池可解析', Object.keys(MEDIA).length > 0);

/* 与 app.js 的 resolveMedia 一致：示例数据里的 media: 引用换成真正的图片 */
function resolveMedia(node) {
  if (typeof node === 'string') return node.indexOf('media:') === 0 ? (MEDIA[node.slice(6)] || node) : node;
  if (Array.isArray(node)) return node.map(resolveMedia);
  if (node && typeof node === 'object') {
    const out = {};
    Object.keys(node).forEach((k) => { out[k] = resolveMedia(node[k]); });
    return out;
  }
  return node;
}

const missingMedia = [];
const collectMedia = (node) => {
  if (typeof node === 'string') { if (node.indexOf('media:') === 0 && !MEDIA[node.slice(6)]) missingMedia.push(node); return; }
  if (Array.isArray(node)) return node.forEach(collectMedia);
  if (node && typeof node === 'object') return Object.values(node).forEach(collectMedia);
};
Object.values(B.templates).forEach((t) => collectMedia(t.example));
ok('示例里的图片引用都能换成图片', missingMedia.length === 0, missingMedia.join(', '));
ok('每个模板都有步骤与字段', Object.values(B.templates).every((t) => t.steps.length && t.steps.every((s) => s.fields.length)));
ok('每个模板都有示例数据', Object.values(B.templates).every((t) => t.example && t.example.siteTitle));

/* 4. 预览渲染链路（与 app.js 的 buildHtml 逻辑一致） */
function buildHtml(t, data) {
  const d = derive(data);
  let out = render(t.html, d);
  const p = (t.manifest.palettes || []).find((x) => x.id === (d.theme && d.theme.palette)) || (t.manifest.palettes || [])[0];
  const override = '<style id="theme-override">:root{' + Object.keys(p.values).map((k) => k + ':' + p.values[k]).join(';') + '}</style>';
  return out
    .replace('<link rel="stylesheet" href="assets/runtime.css">', '<style>' + B.runtimeCss + '</style>')
    .replace('<link rel="stylesheet" href="assets/theme.css">', '<style>' + t.css + '</style>')
    .replace('</head>', override + '</head>')
    .replace('<script src="assets/runtime.js"></script>', '<script>' + B.runtimeJs + '<\/script>');
}

Object.keys(B.templates).forEach((id) => {
  const t = B.templates[id];
  const out = buildHtml(t, resolveMedia(t.example));
  // 内联的 CSS/JS 里本身含有 }} 之类的字符，检查占位符前先去掉
  const bare = out.replace(/<script>[\s\S]*?<\/script>/g, '').replace(/<style>[\s\S]*?<\/style>/g, '');
  ok(`${id}：渲染后无残留占位符`, !/\{\{|\}\}/.test(bare));
  ok(`${id}：样式已内联`, !/href="assets\//.test(out) && out.includes('id="theme-override"'));
  ok(`${id}：脚本已内联`, !/src="assets\/runtime\.js"/.test(out));
  ok(`${id}：图片为 data URI`, (out.match(/src="data:image/g) || []).length > 0);
});

/* 5. 必填字段与示例数据对得上（示例数据应能直接导出） */
Object.keys(B.templates).forEach((id) => {
  const t = B.templates[id];
  const empty = [];
  const walk = (fields, base) => fields.forEach((f) => {
    const p = base ? base + '.' + f.path : f.path;
    const v = p.split('.').reduce((o, k) => (o == null ? undefined : o[k]), t.example);
    const isEmpty = v === undefined || v === null || v === '' || (Array.isArray(v) && !v.length);
    if (f.type === 'group') { if (f.minOne && isEmpty) empty.push(p); walk(f.fields || [], p); }
    else if (f.type === 'list') { if (f.required && isEmpty) empty.push(p); (Array.isArray(v) ? v : []).forEach((it, i) => walk(f.fields || [], p + '.' + i)); }
    else if (f.required && isEmpty) empty.push(p);
  });
  t.steps.forEach((s) => walk(s.fields, ''));
  ok(`${id}：示例数据满足全部必填`, empty.length === 0, '缺：' + empty.join(', '));
});

/* 6. 控件类型装得下示例值
 *    type=time 的输入框只接受 HH:MM，遇到「15:30 — 18:00」会被浏览器清空，
 *    页面看起来「还差一项」却找不到原因——这类错必须在校验里拦住。 */
Object.keys(B.templates).forEach((id) => {
  const t = B.templates[id];
  const bad = [];
  const walk = (fields, base) => fields.forEach((f) => {
    const p = base ? base + '.' + f.path : f.path;
    const v = p.split('.').reduce((o, k) => (o == null ? undefined : o[k]), t.example);
    if (f.type === 'group') return walk(f.fields || [], p);
    if (f.type === 'list') return (Array.isArray(v) ? v : []).forEach((_, i) => walk(f.fields || [], p + '.' + i));
    if (typeof v !== 'string' || !v) return;
    if (f.type === 'date' && !/^\d{4}-\d{2}-\d{2}$/.test(v)) bad.push(`${p}：date 装不下「${v}」`);
    if (f.type === 'time' && !/^\d{2}:\d{2}$/.test(v)) bad.push(`${p}：time 装不下「${v}」`);
    if (f.type === 'url' && !/^https?:\/\//.test(v)) bad.push(`${p}：url 装不下「${v}」`);
    if (f.type === 'select' && !(f.options || []).some((o) => o.value === v)) bad.push(`${p}：select 没有选项「${v}」`);
  });
  t.steps.forEach((s) => walk(s.fields, ''));
  ok(`${id}：控件类型与示例值匹配`, bad.length === 0, bad.join('；'));
});

console.log(`\n结果：通过 ${pass} 项，失败 ${fail} 项`);
process.exit(fail ? 1 : 0);
