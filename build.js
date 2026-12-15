#!/usr/bin/env node
/*!
 * site-builder 构建器 v1.0
 * 用法：
 *   node build.js --template <模板目录> --data <数据.json> --out <输出目录> [--zip] [--allow-missing-media]
 * 流程：读 manifest → 校验数据 → 派生字段 → 处理媒体 → 渲染 → 注入配色 → 拷贝资源 → 输出（可选打包 zip）
 */
'use strict';

const fs = require('fs');
const path = require('path');
const { render, derive } = require('./engine/render.js');
const SBZip = require('./engine/zip.js');

const ROOT = __dirname;
const MARKER = '.site-builder-output';

/* ───────── 工具函数 ───────── */
const errors = [];
const warnings = [];
const err = (m) => errors.push(m);
const warn = (m) => warnings.push(m);

function readJSON(file, label) {
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch (e) {
    err(`${label} 解析失败：${file}\n  ${e.message}`);
    return null;
  }
}

function ensureDir(dir) { fs.mkdirSync(dir, { recursive: true }); }

function copyFile(src, dest) {
  ensureDir(path.dirname(dest));
  fs.copyFileSync(src, dest);
}

function copyDir(src, dest) {
  if (!fs.existsSync(src)) return;
  fs.readdirSync(src, { withFileTypes: true }).forEach((ent) => {
    const s = path.join(src, ent.name), d = path.join(dest, ent.name);
    if (ent.isDirectory()) copyDir(s, d);
    else copyFile(s, d);
  });
}

function dirSize(dir) {
  let total = 0;
  const walk = (p) => {
    fs.readdirSync(p, { withFileTypes: true }).forEach((ent) => {
      const full = path.join(p, ent.name);
      if (ent.isDirectory()) walk(full);
      else total += fs.statSync(full).size;
    });
  };
  if (fs.existsSync(dir)) walk(dir);
  return total;
}

function parseArgs(argv) {
  const out = {};
  for (let i = 2; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--allow-missing-media') { out.allowMissingMedia = true; continue; }
    if (a === '--zip') { out.zip = true; continue; }
    if (a.startsWith('--')) { out[a.slice(2)] = argv[i + 1]; i++; }
  }
  return out;
}

/* 把成品目录打成 zip（不含内部标记文件），文件名用 / 分隔 */
function zipDir(dir, zipFile) {
  const entries = [];
  const walk = (p, rel) => {
    fs.readdirSync(p, { withFileTypes: true }).forEach((ent) => {
      const full = path.join(p, ent.name);
      const relPath = rel ? `${rel}/${ent.name}` : ent.name;
      if (ent.isDirectory()) walk(full, relPath);
      else if (ent.name !== MARKER) entries.push({ name: relPath, data: new Uint8Array(fs.readFileSync(full)) });
    });
  };
  walk(dir, '');
  const bytes = SBZip.create(entries);
  fs.writeFileSync(zipFile, bytes);
  return { count: entries.length, size: bytes.length };
}

/* ───────── JSON Schema 轻量校验（零依赖） ───────── */
const schemaCache = new Map();

function loadSchema(file) {
  const abs = path.resolve(file);
  if (schemaCache.has(abs)) return schemaCache.get(abs);
  const doc = readJSON(abs, 'Schema');
  schemaCache.set(abs, doc);
  return doc;
}

function pointer(doc, ptr) {
  if (!ptr || ptr === '#') return doc;
  return ptr.replace(/^#\//, '').split('/').reduce((o, k) => (o == null ? o : o[k]), doc);
}

function resolveRef(ref, fromFile) {
  const [file, frag] = ref.split('#');
  const doc = file ? loadSchema(path.resolve(path.dirname(fromFile), file)) : schemaCache.get(path.resolve(fromFile));
  return { schema: pointer(doc, frag ? '#' + frag : '#'), file: file ? path.resolve(path.dirname(fromFile), file) : fromFile };
}

function typeOf(v) {
  if (Array.isArray(v)) return 'array';
  if (v === null) return 'null';
  return typeof v;
}

function validate(value, schema, file, jsonPath) {
  if (!schema) return;
  if (schema.$ref) {
    const r = resolveRef(schema.$ref, file);
    return validate(value, r.schema, r.file, jsonPath);
  }

  if (schema.type) {
    const t = typeOf(value);
    if (schema.type !== t) {
      err(`字段 ${jsonPath} 类型应为 ${schema.type}，实际是 ${t}`);
      return;
    }
  }

  if (Array.isArray(schema.enum) && !schema.enum.includes(value)) {
    err(`字段 ${jsonPath} 的值「${value}」不在允许范围内：${schema.enum.join(' / ')}`);
  }

  if (typeof value === 'string') {
    if (schema.pattern && !new RegExp(schema.pattern).test(value)) {
      warn(`字段 ${jsonPath} 的值「${value}」格式可能不对`);
    }
    if (schema.maxLength && [...value].length > schema.maxLength) {
      warn(`字段 ${jsonPath} 长度 ${[...value].length} 字，建议不超过 ${schema.maxLength} 字`);
    }
    if (/<\s*script/i.test(value) || /<\/?[a-z]+>/i.test(value)) {
      err(`字段 ${jsonPath} 含有 HTML 标签，数据里只写纯文本，换行用 \\n`);
    }
  }

  if (typeOf(value) === 'object') {
    (schema.required || []).forEach((k) => {
      if (value[k] === undefined || value[k] === null || value[k] === '') {
        err(`缺少必填字段：${jsonPath ? jsonPath + '.' : ''}${k}`);
      }
    });
    Object.keys(value).forEach((k) => {
      const sub = schema.properties && schema.properties[k];
      if (sub) validate(value[k], sub, file, jsonPath ? jsonPath + '.' + k : k);
      else if (schema.properties && !schema.additionalProperties) {
        warn(`字段 ${jsonPath ? jsonPath + '.' : ''}${k} 不在字段规范内，将被模板忽略`);
      }
    });
  }

  if (typeOf(value) === 'array' && schema.items) {
    value.forEach((item, i) => validate(item, schema.items, file, `${jsonPath}[${i}]`));
    if (schema.maxItems && value.length > schema.maxItems) {
      warn(`${jsonPath} 有 ${value.length} 项，超过建议上限 ${schema.maxItems} 项`);
    }
  }
}

/* ───────── 媒体处理 ───────── */
const IMG = /\.(jpe?g|png|webp|gif|svg)$/i;
const VID = /\.(mp4|webm)$/i;
const AUD = /\.(mp3|m4a|wav)$/i;
const isRemote = (v) => /^(https?:)?\/\//.test(v) || v.startsWith('data:');

const mediaPlan = [];   // { src, destRel, label }
const usedNames = new Set();

function safeName(p) {
  const base = path.basename(p).toLowerCase().replace(/[^a-z0-9._-]/g, '-');
  if (!usedNames.has(base)) { usedNames.add(base); return base; }
  const ext = path.extname(base), stem = base.slice(0, -ext.length);
  let i = 2;
  while (usedNames.has(`${stem}-${i}${ext}`)) i++;
  const name = `${stem}-${i}${ext}`;
  usedNames.add(name);
  return name;
}

function walkMedia(node, jsonPath, dataDir, allowMissing) {
  if (typeof node === 'string') {
    if (isRemote(node) || !(IMG.test(node) || VID.test(node) || AUD.test(node))) return node;
    const src = path.resolve(dataDir, node);
    const kind = IMG.test(node) ? 'photos' : 'media';
    const destRel = `${kind}/${safeName(src)}`;
    if (!fs.existsSync(src)) {
      if (allowMissing) {
        warn(`媒体文件不存在（已跳过）：${src}`);
        return node;
      }
      err(`媒体文件不存在：${jsonPath}\n  期望路径：${src}`);
      return node;
    }
    mediaPlan.push({ src, destRel, label: jsonPath });
    return destRel;
  }
  if (Array.isArray(node)) return node.map((v, i) => walkMedia(v, `${jsonPath}[${i}]`, dataDir, allowMissing));
  if (node && typeof node === 'object') {
    const out = {};
    Object.keys(node).forEach((k) => {
      out[k] = walkMedia(node[k], jsonPath ? `${jsonPath}.${k}` : k, dataDir, allowMissing);
    });
    return out;
  }
  return node;
}

/* ───────── 主流程 ───────── */
function main() {
  const args = parseArgs(process.argv);
  if (!args.template || !args.data || !args.out) {
    console.log('用法：node build.js --template <模板目录> --data <数据.json> --out <输出目录> [--zip] [--allow-missing-media]');
    process.exit(1);
  }

  const tplDir = path.resolve(args.template);
  const dataFile = path.resolve(args.data);
  const outDir = path.resolve(args.out);

  const manifest = readJSON(path.join(tplDir, 'manifest.json'), 'manifest');
  const rawData = readJSON(dataFile, '数据文件');
  if (!manifest || !rawData) return report();

  /* 1. 模板自检 */
  const tplFile = path.join(tplDir, 'template.html');
  if (!fs.existsSync(tplFile)) err(`模板缺少 template.html：${tplFile}`);
  if (!fs.existsSync(path.join(tplDir, 'theme.css'))) err(`模板缺少 theme.css：${path.join(tplDir, 'theme.css')}`);
  if (!fs.existsSync(path.join(tplDir, manifest.thumb || 'thumb.svg'))) {
    warn(`模板缺少缩略图 ${manifest.thumb}`);
  }
  const schemaFile = path.resolve(tplDir, manifest.schema || '');
  const schema = fs.existsSync(schemaFile) ? loadSchema(schemaFile) : null;
  if (!schema) err(`模板 manifest.schema 指向的字段规范不存在：${schemaFile}`);

  /* 2. 校验数据 */
  if (schema) validate(rawData, schema, schemaFile, '');

  /* 3. 配色 */
  const palettes = manifest.palettes || [];
  const wanted = (rawData.theme && rawData.theme.palette) || (palettes[0] && palettes[0].id);
  const palette = palettes.find((p) => p.id === wanted);
  if (!palette) {
    err(`配色「${wanted}」不属于该模板，可选：${palettes.map((p) => p.id).join(' / ')}`);
  }

  /* 4. 媒体 */
  const dataDir = path.dirname(dataFile);
  const data = walkMedia(rawData, '', dataDir, !!args.allowMissingMedia);

  /* 5. 兜底与派生 */
  data.lang = data.lang || 'zh-CN';
  data.share = data.share || {};
  data.share.title = data.share.title || data.siteTitle;
  data.share.description = data.share.description || data.siteDescription;
  const full = derive(data);

  if (errors.length) return report();

  /* 6. 输出目录安全检查 */
  if (fs.existsSync(outDir)) {
    const items = fs.readdirSync(outDir);
    if (items.length && !fs.existsSync(path.join(outDir, MARKER))) {
      err(`输出目录非空且不是本程序生成的，为避免覆盖你的文件已中止：${outDir}`);
      return report();
    }
    if (items.length) fs.rmSync(outDir, { recursive: true, force: true });
  }
  ensureDir(outDir);

  /* 7. 渲染 */
  const tpl = fs.readFileSync(tplFile, 'utf8');
  let html = render(tpl, full);

  const override = palette
    ? `<style id="theme-override">:root{${Object.entries(palette.values).map(([k, v]) => `${k}:${v}`).join(';')}}</style>`
    : '';
  /* 关掉 JS 时滚动渐入不能把内容永久藏起来 */
  const noScript = '<noscript><style>[data-reveal]{opacity:1!important;transform:none!important}</style></noscript>';
  html = html.replace('</head>', `${override}\n${noScript}\n</head>`);

  if (/https?:\/\/(?!.*(amap|example\.com))[^"'\s]+\.(css|js|woff2?|ttf)/i.test(html)) {
    warn('页面引用了外部 CSS/JS/字体，成品离线时可能失效');
  }

  fs.writeFileSync(path.join(outDir, 'index.html'), html, 'utf8');

  /* 8. 拷贝资源 */
  copyFile(path.join(tplDir, 'theme.css'), path.join(outDir, 'assets', 'theme.css'));
  copyFile(path.join(ROOT, 'engine', 'runtime.css'), path.join(outDir, 'assets', 'runtime.css'));
  copyFile(path.join(ROOT, 'engine', 'runtime.js'), path.join(outDir, 'assets', 'runtime.js'));
  copyDir(path.join(tplDir, 'assets'), path.join(outDir, 'assets'));
  mediaPlan.forEach((m) => copyFile(m.src, path.join(outDir, m.destRel)));

  fs.writeFileSync(
    path.join(outDir, MARKER),
    JSON.stringify({ template: manifest.id, version: manifest.version, builtAt: new Date().toISOString() }, null, 2),
    'utf8'
  );

  /* 9. 可选：打成 zip，方便直接发给别人或上传 */
  let zipInfo = null;
  if (args.zip) {
    const zipFile = outDir.replace(/[\\/]+$/, '') + '.zip';
    try {
      zipInfo = Object.assign({ file: zipFile }, zipDir(outDir, zipFile));
    } catch (e) {
      warn(`打包 zip 失败：${e.message}`);
    }
  }

  /* 10. 报告 */
  console.log(`\n构建完成：${outDir}`);
  console.log(`  模板    ${manifest.name}（${manifest.id} v${manifest.version}）`);
  console.log(`  配色    ${palette ? palette.name : '-'}`);
  console.log(`  媒体    ${mediaPlan.length} 个文件`);
  console.log(`  总大小  ${(dirSize(outDir) / 1024).toFixed(0)} KB`);
  if (zipInfo) console.log(`  压缩包  ${zipInfo.file}（${zipInfo.count} 个文件，${(zipInfo.size / 1024).toFixed(0)} KB）`);
  if (warnings.length) {
    console.log(`\n提示 ${warnings.length} 条：`);
    warnings.forEach((w) => console.log('  · ' + w));
  }
  console.log(`\n本地预览：python -m http.server 8000 --directory "${outDir}"`);
  console.log('然后浏览器打开 http://localhost:8000\n');
}

function report() {
  if (warnings.length) {
    console.log(`\n提示 ${warnings.length} 条：`);
    warnings.forEach((w) => console.log('  · ' + w));
  }
  if (errors.length) {
    console.error(`\n构建失败，共 ${errors.length} 个问题：`);
    errors.forEach((e, i) => console.error(`  ${i + 1}. ${e}`));
    process.exit(1);
  }
}

main();
