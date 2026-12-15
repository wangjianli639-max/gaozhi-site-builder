/* 检查原型里内联的字段树是否正确：node tools/inspect-fields.js */
const fs = require('fs');
const path = require('path');

const file = path.resolve(__dirname, '..', 'prototype', 'builder.html');
const html = fs.readFileSync(file, 'utf8');
const m = html.match(/window\.__BUILDER__ = JSON\.parse\(new TextDecoder\(\)\.decode\(Uint8Array\.from\(atob\("([A-Za-z0-9+/=]+)"\)/);
if (!m) { console.log('没有找到内联数据'); process.exit(1); }
const B = JSON.parse(Buffer.from(m[1], 'base64').toString('utf8'));

function show(fields, indent) {
  fields.forEach((f) => {
    const bits = [f.type, f.required ? '必填' : '可选'];
    if (f.maxLength) bits.push('≤' + f.maxLength + '字');
    if (f.minOne) bits.push('至少一项');
    if (f.options) bits.push(f.options.map((o) => o.value).join('/'));
    console.log(indent + f.label + '  [' + f.path + ']  ' + bits.join(' · '));
    if (f.fields) show(f.fields, indent + '    ');
  });
}

Object.keys(B.templates).forEach((id) => {
  const t = B.templates[id];
  console.log('\n=== ' + t.manifest.name + '（' + id + '）===');
  t.steps.forEach((s, i) => {
    console.log('\n第 ' + (i + 1) + ' 步 · ' + s.name + (s.required ? '（必填）' : '（可选）'));
    show(s.fields, '  ');
  });
});
