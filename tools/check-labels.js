/* 检查生成器表单里还有没有没起中文名的字段。
   用法：node tools/check-labels.js
   规则：叶子字段必须能在 labels.js 里查到中文名（通用表或 _byCategory 覆盖）；
        分组与列表要能在 _group / _item / _byCategory 里查到。 */
const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const labels = require(path.join(ROOT, 'prototype', 'src', 'labels.js'));

function walk(schema, base, out, file) {
  if (!schema || typeof schema !== 'object') return;
  if (schema.$ref) return walk(resolve(schema.$ref, file), base, out, file);
  if (schema.type === 'array') {
    const it = schema.items ? resolve(schema.items, file) : null;
    if (it && it.type === 'object') return walkProps(it, base, out, file);
    return out.push({ p: base, kind: 'list' });
  }
  if (schema.type === 'object' || schema.properties) return walkProps(schema, base, out, file);
  out.push({ p: base, kind: 'leaf' });
}

function resolve(node, file) {
  if (!node || typeof node !== 'object' || !node.$ref) return node;
  const m = /^#\/(\$defs|definitions)\/(.+)$/.exec(node.$ref);
  if (!m) return node;
  const def = (file[m[1]] || {})[m[2]];
  if (!def) return node;
  return resolve(def, file);
}

function walkProps(s, base, out, file) {
  const props = s.properties || {};
  for (const k of Object.keys(props)) walk(props[k], base ? base + '.' + k : k, out, file);
}

const CATS = ['wedding', 'resume', 'portfolio', 'product', 'company', 'event'];
const problems = [];

for (const cat of CATS) {
  const file = JSON.parse(fs.readFileSync(path.join(ROOT, 'schema', cat + '.schema.json'), 'utf8'));
  const out = [];
  walkProps(file, '', out, file);
  const byCat = (labels._byCategory || {})[cat] || {};
  for (const { p, kind } of out) {
    if (p === 'hiddenSections' || p === 'customSections') continue; // 由「页面与区块」步骤单独处理
    const last = p.split('.').pop();
    const ok = byCat[p] || labels[p] ||
      (kind !== 'leaf' && (byCat[last] || (labels._group || {})[last] || (labels._item || {})[last]));
    if (!ok) problems.push(`${cat}  ${kind === 'leaf' ? '字段' : '分组'}  ${p}`);
  }
}

if (problems.length) {
  console.log(`缺中文名 ${problems.length} 项：`);
  console.log(problems.join('\n'));
  process.exit(1);
}
console.log(`通过：${CATS.length} 个分类的字段都有中文名`);
