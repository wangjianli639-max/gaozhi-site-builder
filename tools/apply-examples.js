// 把 examples/<模板id>.json 当作「补丁」，与 examples/<分类>.json 深合并后写回自身，
// 使其既是 build-prototype 的覆盖数据，也是 build.js 能直接吃的完整数据。
const fs = require('fs');
const path = require('path');

const root = path.join(__dirname, '..');
const ex = path.join(root, 'examples');
const read = (p) => JSON.parse(fs.readFileSync(p, 'utf8'));

function deepMerge(base, patch) {
  if (Array.isArray(patch) || patch === null || typeof patch !== 'object') return patch;
  const out = base && typeof base === 'object' && !Array.isArray(base) ? { ...base } : {};
  for (const [k, v] of Object.entries(patch)) {
    out[k] = v && typeof v === 'object' && !Array.isArray(v) && base && typeof base[k] === 'object' && !Array.isArray(base[k])
      ? deepMerge(base[k], v)
      : v;
  }
  return out;
}

const done = [];
const skipped = [];
for (const id of fs.readdirSync(path.join(root, 'templates'))) {
  const mf = path.join(root, 'templates', id, 'manifest.json');
  if (!fs.existsSync(mf)) continue;
  const cat = read(mf).category;
  const f = path.join(ex, id + '.json');
  if (!fs.existsSync(f)) continue;
  const baseF = path.join(ex, cat + '.json');
  if (!fs.existsSync(baseF) || id === cat) { skipped.push(id); continue; }
  const merged = deepMerge(read(baseF), read(f));
  fs.writeFileSync(f, JSON.stringify(merged, null, 2) + '\n', 'utf8');
  done.push(id);
}
console.log('已合并 ' + done.length + ' 份：' + done.join(', '));
if (skipped.length) console.log('跳过：' + skipped.join(', '));