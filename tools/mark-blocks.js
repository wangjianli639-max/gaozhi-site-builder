// 给模板里的「自定义内容块」打上 data-block="{{@index}}"，供界面把分栏/数字条/时间线注入进去。
// 只处理 {{#each customSections}} 后面紧跟的第一个标签；可重复执行。
const fs = require('fs');
const path = require('path');

const root = path.join(__dirname, '..');
const tplRoot = path.join(root, 'templates');
const LOOP = '{{#each customSections}}';

const report = [];
for (const id of fs.readdirSync(tplRoot)) {
  const file = path.join(tplRoot, id, 'template.html');
  if (!fs.existsSync(file)) continue;
  let html = fs.readFileSync(file, 'utf8');
  const at = html.indexOf(LOOP);
  if (at < 0) { report.push({ id, ok: false }); continue; }
  const from = at + LOOP.length;
  const lt = html.indexOf('<', from);
  const tag = lt >= 0 ? /^<([a-zA-Z][\w-]*)/.exec(html.slice(lt, lt + 40)) : null;
  if (!tag) { report.push({ id, ok: false }); continue; }
  const openEnd = html.indexOf('>', lt);
  const openTag = html.slice(lt, openEnd);
  let added = 0;
  if (!/data-block=/.test(openTag)) {
    const insertAt = lt + 1 + tag[1].length;
    html = html.slice(0, insertAt) + ' data-block="{{@index}}"' + html.slice(insertAt);
    fs.writeFileSync(file, html, 'utf8');
    added = 1;
  }
  report.push({ id, ok: true, added, tag: tag[0] });
}

const bad = report.filter((r) => !r.ok);
console.log(`处理 ${report.length} 套模板，${report.filter((r) => r.added).length} 套本次新增 data-block。`);
if (bad.length) console.log('没找到 customSections 循环：' + bad.map((r) => r.id).join('、'));