#!/usr/bin/env node
/*!
 * 生成「稿纸」界面原型：把内核、模板、字段树、示例数据全部内联成一个 HTML。
 * 用法：node tools/build-prototype.js
 * 产物：prototype/builder.html（单文件，双击即可打开，无需服务器）
 */
'use strict';

const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const SRC = path.join(ROOT, 'prototype', 'src');
const OUT = path.join(ROOT, 'prototype', 'builder.html');
const labels = require(path.join(SRC, 'labels.js'));

const CATEGORIES = [
  { id: 'wedding', name: '婚礼请柬' },
  { id: 'resume', name: '个人简历' },
  { id: 'portfolio', name: '个人作品集' },
  { id: 'product', name: '产品介绍' },
  { id: 'company', name: '公司 / 组织介绍' },
  { id: 'event', name: '活动海报' }
];

/* ───────── 读文件 ───────── */
const read = (p) => fs.readFileSync(p, 'utf8');
const readJSON = (p) => JSON.parse(read(p));

/* 深合并：对象逐键合并，数组与标量整体替换（模板自己的示例只写要换的那几个字段） */
function deepMerge(base, patch) {
  if (Array.isArray(patch) || patch === null || typeof patch !== 'object') return patch;
  const out = (base && typeof base === 'object' && !Array.isArray(base)) ? Object.assign({}, base) : {};
  Object.keys(patch).forEach((k) => {
    const v = patch[k];
    out[k] = (v && typeof v === 'object' && !Array.isArray(v)) ? deepMerge(out[k], v) : v;
  });
  return out;
}
const mime = (p) => ({
  '.svg': 'image/svg+xml', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.png': 'image/png',
  '.webp': 'image/webp', '.gif': 'image/gif', '.mp4': 'video/mp4', '.webm': 'video/webm',
  '.mp3': 'audio/mpeg', '.m4a': 'audio/mp4', '.wav': 'audio/wav'
}[path.extname(p).toLowerCase()] || 'application/octet-stream');

const dataURI = (p) => `data:${mime(p)};base64,${fs.readFileSync(p).toString('base64')}`;

/* 模板封面优先用真浏览器拍的 thumb.jpg（tools/make-shots.ps1），没有才退回手画的 thumb.svg */
function thumbFile(dir, manifest) {
  const jpg = path.join(dir, 'thumb.jpg');
  if (fs.existsSync(jpg)) return jpg;
  return path.join(dir, manifest.thumb || 'thumb.svg');
}

/* ───────── Schema 解析 ───────── */
const schemaCache = new Map();
function loadSchema(file) {
  const abs = path.resolve(file);
  if (!schemaCache.has(abs)) schemaCache.set(abs, readJSON(abs));
  return schemaCache.get(abs);
}

function deref(schema, file) {
  if (!schema || !schema.$ref) return { schema, file };
  const [f, frag] = schema.$ref.split('#');
  const target = f ? path.resolve(path.dirname(file), f) : file;
  const doc = loadSchema(target);
  const segs = (frag || '').replace(/^#?\/?/, '').split('/').filter(Boolean);
  const node = segs.length ? segs.reduce((o, k) => (o == null ? o : o[k]), doc) : doc;
  return { schema: node, file: target };
}

/* 沿路径找到子 schema，并判断是否必填 */
function resolvePath(pathStr, doc, file) {
  let cur = doc, curFile = file, required = false;
  for (const seg of pathStr.split('.')) {
    const r = deref(cur, curFile);
    cur = r.schema; curFile = r.file;
    const props = cur.properties || {};
    if (!props[seg]) return null;
    required = Array.isArray(cur.required) && cur.required.includes(seg);
    cur = props[seg];
  }
  const r = deref(cur, curFile);
  return { schema: r.schema, file: r.file, required };
}

const TEXT_KEYS = new Set(['body', 'summary', 'bio', 'intro', 'note', 'desc', 'a']);

function inferType(pathStr, schema, manifest, file) {
  const key = pathStr.split('.').pop();
  if (pathStr === 'theme.palette') return 'select';
  if (Array.isArray(schema.enum)) return 'select';
  if (schema.type === 'boolean') return 'checkbox';
  if (schema.type === 'array') {
    const items = schema.items ? deref(schema.items, file).schema : null;
    return items && (items.type === 'object' || items.properties) ? 'list' : 'tags';
  }
  if (schema.type === 'object') return 'group';
  const pattern = schema.pattern || '';
  if (/https\?:\/\//.test(pattern)) return 'url';
  if (/jpe?g|png|webp|gif|svg/.test(pattern)) return 'image';
  if (/mp4|webm/.test(pattern)) return 'video';
  if (/mp3|m4a|wav/.test(pattern)) return 'audio';
  // 日期与时间只按 pattern 判断，不看字段名：venue.shuttle[].time 这类「15:30 — 18:00」区间是普通文本
  if (pattern === '^\\d{4}-\\d{2}-\\d{2}$') return 'date';
  if (pattern === '^\\d{2}:\\d{2}$') return 'time';
  if ((schema.maxLength || 0) >= 100 || TEXT_KEYS.has(key)) return 'textarea';
  return 'text';
}

function labelOf(pathStr, type, category) {
  const byCat = (category && labels._byCategory && labels._byCategory[category]) || {};
  if (byCat[pathStr]) return byCat[pathStr];
  if (labels[pathStr]) return labels[pathStr];
  if (labels._group[pathStr]) return labels._group[pathStr];
  if (labels._item[pathStr]) return labels._item[pathStr];
  if (type === 'group' || type === 'list') {
    const last = pathStr.split('.').pop();
    return byCat[last] || labels._group[last] || labels._item[last] || pathStr;
  }
  return pathStr;
}

/* pathStr 是相对键（渲染时拼到父路径后），labelPath 是完整路径（只用于查中文名） */
function buildField(pathStr, required, schema, file, manifest, labelPath) {
  const lp = labelPath || pathStr;
  if (!schema) throw new Error(`字段 ${lp} 的规范解析失败（可能是 $ref 指向了不存在的定义）`);
  const type = inferType(lp, schema, manifest, file);
  const node = {
    path: pathStr,
    label: labelOf(lp, type, manifest && manifest.category),
    type,
    required: !!required
  };
  if (schema.maxLength) node.maxLength = schema.maxLength;
  if (labels._hint && labels._hint[lp]) node.hint = labels._hint[lp];

  if (type === 'select') {
    node.options = lp === 'theme.palette'
      ? (manifest.palettes || []).map((p) => ({ value: p.id, label: p.name }))
      : (schema.enum || []).map((v) => ({ value: v, label: v }));
  }

  if (type === 'group') {
    const props = schema.properties || {};
    node.fields = Object.keys(props).map((k) => {
      const r = deref(props[k], file);
      return buildField(k, Array.isArray(schema.required) && schema.required.includes(k), r.schema, r.file, manifest, lp + '.' + k);
    });
    const hasRequiredChild = node.fields.some((f) => f.required);
    if (node.required && !hasRequiredChild) node.minOne = true;   // 如「联系方式」：至少填一项
  }

  if (type === 'list') {
    const itemsRef = deref(schema.items, file);
    const items = itemsRef.schema;
    const props = items.properties || {};
    node.fields = Object.keys(props).map((k) => {
      const r = deref(props[k], itemsRef.file);
      return buildField(k, Array.isArray(items.required) && items.required.includes(k), r.schema, r.file, manifest, lp + '.' + k);
    });
  }

  return node;
}

function buildSteps(manifest) {
  const schemaFile = path.resolve(ROOT, 'templates', manifest.id, manifest.schema);
  const doc = loadSchema(schemaFile);
  return (manifest.sections || []).map((sec) => {
    const fields = (sec.fields || []).map((p) => {
      const r = resolvePath(p, doc, schemaFile);
      if (!r) throw new Error(`模板 ${manifest.id} 的步骤 ${sec.id} 引用了不存在的字段：${p}`);
      return buildField(p, r.required, r.schema, r.file, manifest);
    });
    return { id: sec.id, name: sec.name, required: !!sec.required, fields };
  });
}

/* ───────── 示例数据里的本地媒体换成 media: 引用，真正的图片只存一份 ───────── */
const mediaPool = {};
function inlineMedia(node, mediaDir) {
  if (typeof node === 'string') {
    if (/^(https?:|data:|media:)/.test(node)) return node;
    const p = path.resolve(mediaDir, node);
    if (fs.existsSync(p) && /\.(jpe?g|png|webp|gif|svg|mp4|webm|mp3|m4a|wav)$/i.test(node)) {
      const key = node.replace(/\\/g, '/');
      if (!mediaPool[key]) mediaPool[key] = dataURI(p);
      return 'media:' + key;
    }
    return node;
  }
  if (Array.isArray(node)) return node.map((v) => inlineMedia(v, mediaDir));
  if (node && typeof node === 'object') {
    const out = {};
    Object.keys(node).forEach((k) => { out[k] = inlineMedia(node[k], mediaDir); });
    return out;
  }
  return node;
}

/* ───────── 组装 ───────── */
const templates = {};
fs.readdirSync(path.join(ROOT, 'templates'), { withFileTypes: true })
  .filter((e) => e.isDirectory())
  .forEach((e) => {
    const dir = path.join(ROOT, 'templates', e.name);
    const manifest = readJSON(path.join(dir, 'manifest.json'));
    if (!manifest.sections || !manifest.sections.some((s) => s.fields)) {
      console.log(`跳过 ${e.name}：manifest 缺少 sections[].fields`);
      return;
    }
    /* 每个模板可以有一份自己的示例内容：examples/<模板id>.json 覆盖分类默认数据（深合并，只写要换的字段） */
    const baseFile = path.join(ROOT, 'examples', `${manifest.category}.json`);
    const ownFile = path.join(ROOT, 'examples', `${manifest.id}.json`);
    const baseData = readJSON(baseFile);
    const exampleData = fs.existsSync(ownFile) ? deepMerge(baseData, readJSON(ownFile)) : baseData;
    const exampleFile = fs.existsSync(ownFile) ? ownFile : baseFile;
    templates[manifest.id] = {
      manifest,
      html: read(path.join(dir, 'template.html')),
      css: read(path.join(dir, 'theme.css')),
      steps: buildSteps(manifest),
      example: inlineMedia(readJSON(exampleFile), path.dirname(exampleFile)),
      thumb: dataURI(thumbFile(dir, manifest))
    };
  });

const payload = {
  categories: CATEGORIES,
  templates,
  runtimeCss: read(path.join(ROOT, 'engine', 'runtime.css')),
  runtimeJs: read(path.join(ROOT, 'engine', 'runtime.js'))
};

const safe = (s) => s.replace(/<\//g, '<\\/');

/* 数据用 base64 内联：模板源码里含 <!-- 注释与 </script> 字面量，直接放进 <script> 会被 HTML 解析器截断 */
const payloadB64 = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64');
const loader = `window.__BUILDER__ = JSON.parse(new TextDecoder().decode(Uint8Array.from(atob(${JSON.stringify(payloadB64)}), function (c) { return c.charCodeAt(0); })));`;

/* 图片单独放一段脚本：data URI 里没有 < ，不用再套一层 base64，省掉约三分之一体积 */
const mediaScript = 'window.__MEDIA__ = ' + JSON.stringify(mediaPool).replace(/</g, '\\u003c') + ';';

const html = `<!DOCTYPE html>
<html lang="zh-CN">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0, viewport-fit=cover">
<title>稿纸网页 · 填表就能生成静态网页</title>
<meta name="description" content="填表就能做出一个静态网页：选模板、填内容、实时看样张，导出网页或压缩包直接上线。">
<meta name="theme-color" content="#FBFAF7">
<meta name="color-scheme" content="light">
<style>
${read(path.join(SRC, 'app.css'))}
</style>
</head>
<body>
<a class="skip" href="#main">跳到主要内容</a>

<header class="topbar">
  <div class="brand" translate="no">稿纸网页<span class="sub">填表就能生成静态网页</span></div>
  <div class="status" id="status" role="status" aria-live="polite"></div>
  <button type="button" class="btn btn-quiet" id="back-btn" hidden>← 换个模板</button>
  <button type="button" class="btn btn-quiet" id="reset-btn" hidden>恢复示例数据</button>
  <button type="button" class="btn" id="export-zip-btn" hidden>导出压缩包</button>
  <button type="button" class="btn btn-primary" id="export-btn" hidden>${'<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.5" aria-hidden="true"><path d="M10 13V3.5M6.2 7.2L10 3.5l3.8 3.7M3.5 13.5v2a1.5 1.5 0 001.5 1.5h10a1.5 1.5 0 001.5-1.5v-2"/></svg>'}导出网页</button>
</header>

<main id="main">
  <div id="picker" class="picker"></div>

  <div class="layout" id="layout" hidden>
    <nav class="rail" aria-label="填写步骤">
      <div class="rail-title">填写步骤</div>
      <ol class="step-list" id="step-list"></ol>
      <div class="rail-foot" id="rail-foot"></div>
    </nav>

    <div class="form" id="form"></div>

    <aside class="preview" id="preview" aria-label="样张预览">
      <div class="preview-bar">
        <span class="t">样张</span>
        <div class="seg" id="seg" role="group" aria-label="预览宽度">
          <button type="button" data-w="phone" aria-pressed="true">手机</button>
          <button type="button" data-w="wide" aria-pressed="false">宽屏</button>
        </div>
      </div>
      <div class="stage" id="stage">
        <div class="fit" id="fit">
          <div class="monitor" id="monitor">
            <div class="phone" id="phone">
              <div class="bezel" aria-hidden="true"><i></i><i></i><i></i><span class="addr" id="addr">成品预览</span></div>
              <iframe id="frame" title="成品页面预览"></iframe>
            </div>
            <div class="stand" aria-hidden="true"></div>
          </div>
        </div>
      </div>
      <div class="preview-foot" id="preview-foot"></div>
    </aside>
  </div>
</main>

<div class="tabs" id="tabs" role="group" aria-label="切换填内容与样张">
  <button type="button" data-tab="form" aria-pressed="true">填内容</button>
  <button type="button" data-tab="preview" aria-pressed="false">看样张</button>
</div>

<script>${mediaScript}</script>
<script>${loader}</script>
<script>
${read(path.join(ROOT, 'engine', 'render.js'))}
</script>
<script>
${read(path.join(ROOT, 'engine', 'zip.js'))}
</script>
<script>
${read(path.join(ROOT, 'engine', 'sha1.js'))}
</script>
<script>
${read(path.join(SRC, 'app.js'))}
</script>
<script>
${read(path.join(SRC, 'assistant.js'))}
</script>
</body>
</html>
`;

fs.writeFileSync(OUT, html, 'utf8');

const kb = (fs.statSync(OUT).size / 1024).toFixed(0);
console.log(`原型已生成：${OUT}`);
console.log(`  模板  ${Object.keys(templates).join(', ')}`);
console.log(`  大小  ${kb} KB（单文件，双击即可打开）`);
Object.keys(templates).forEach((id) => {
  const t = templates[id];
  const count = t.steps.reduce((a, s) => a + countFields(s.fields), 0);
  console.log(`  ${id}：${t.steps.length} 步，${count} 个输入控件`);
});

function countFields(fields) {
  return fields.reduce((a, f) => a + 1 + (f.fields ? countFields(f.fields) : 0), 0);
}
