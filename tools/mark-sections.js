// 给模板里「可隐藏的段落」打上 data-sec 标记，供填表界面拖动排序。
// 只认 {{#unless derived.hidden.<id>}} 后面紧跟的第一个标签，其余段落（模板骨架）不动。
// 可重复执行：已经有 data-sec 的跳过。
const fs = require('fs');
const path = require('path');

const root = path.join(__dirname, '..');
const tplRoot = path.join(root, 'templates');

const MARK = /\{\{#unless derived\.hidden\.([\w-]+)\}\}/g;

function mark(html) {
  const added = [];
  let out = '';
  let last = 0;
  let m;
  MARK.lastIndex = 0;
  while ((m = MARK.exec(html))) {
    const id = m[1];
    const from = m.index + m[0].length;
    const lt = html.indexOf('<', from);
    if (lt < 0) continue;
    // 标签名
    const tag = /^<([a-zA-Z][\w-]*)/.exec(html.slice(lt, lt + 40));
    if (!tag) continue;
    const openEnd = html.indexOf('>', lt);
    if (openEnd < 0) continue;
    const openTag = html.slice(lt, openEnd);
    if (/\sdata-sec=/.test(openTag)) continue;
    const insertAt = lt + 1 + tag[1].length;
    out += html.slice(last, insertAt) + ` data-sec="${id}"`;
    last = insertAt;
    added.push(id);
  }
  out += html.slice(last);
  return { html: out, added };
}

const report = [];
for (const id of fs.readdirSync(tplRoot)) {
  const file = path.join(tplRoot, id, 'template.html');
  if (!fs.existsSync(file)) continue;
  const before = fs.readFileSync(file, 'utf8');
  const { html, added } = mark(before);
  if (html !== before) fs.writeFileSync(file, html, 'utf8');
  const total = new Set([...before.matchAll(MARK)].map((x) => x[1])).size;
  const marked = new Set([...html.matchAll(/data-sec="([\w-]+)"/g)].map((x) => x[1])).size;
  report.push({ id, 可隐藏: total, 已标记: marked, 本次新增: added.length });
}

const sum = report.reduce((a, r) => a + r.本次新增, 0);
for (const r of report) {
  if (r.本次新增 || r.已标记 !== r.可隐藏) {
    console.log(`${r.id}：可隐藏 ${r.可隐藏}，已标记 ${r.已标记}，本次新增 ${r.本次新增}`);
  }
}
console.log(`\n共 ${report.length} 套模板，本次新增 ${sum} 处 data-sec。`);
const zero = report.filter((r) => r.可隐藏 === 0);
if (zero.length) console.log('没有可隐藏段落的模板：' + zero.map((r) => r.id).join('、'));