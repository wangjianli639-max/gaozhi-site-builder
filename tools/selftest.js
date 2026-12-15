/*!
 * 自测脚本：验证构建器「该拦的拦住、该放的放行」
 * 用法：node tools/selftest.js
 */
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync } = require('child_process');

const ROOT = path.resolve(__dirname, '..');
const BUILD = path.join(ROOT, 'build.js');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'sb-test-'));

let pass = 0, fail = 0;

function run(args) {
  try {
    const out = execFileSync(process.execPath, [BUILD, ...args], { encoding: 'utf8', stdio: 'pipe' });
    return { code: 0, text: out };
  } catch (e) {
    return { code: e.status || 1, text: (e.stdout || '') + (e.stderr || '') };
  }
}

function expect(name, result, ok, keyword) {
  const good = ok ? (result.code === 0 && (!keyword || result.text.includes(keyword)))
                  : (result.code !== 0 && (!keyword || result.text.includes(keyword)));
  console.log(`${good ? '  通过' : '  失败'}  ${name}`);
  if (!good) { console.log('        ' + result.text.split('\n').slice(0, 6).join('\n        ')); fail++; }
  else pass++;
}

const base = JSON.parse(fs.readFileSync(path.join(ROOT, 'examples', 'wedding.json'), 'utf8'));
const write = (name, obj) => {
  const f = path.join(tmp, name);
  fs.writeFileSync(f, JSON.stringify(obj, null, 2), 'utf8');
  return f;
};
const T = ['--template', path.join(ROOT, 'templates', 'wedding-classic')];

console.log('\n正常构建');
expect('完整数据可构建', run([...T, '--data', path.join(ROOT, 'examples', 'wedding.json'), '--out', path.join(tmp, 'ok')]), true, '构建完成');

console.log('\n该拦住的');
const noAddr = JSON.parse(JSON.stringify(base));
delete noAddr.venue.address;
expect('缺必填字段', run([...T, '--data', write('no-addr.json', noAddr), '--out', path.join(tmp, 'o1')]), false, 'venue.address');

const badPalette = JSON.parse(JSON.stringify(base));
badPalette.theme.palette = 'rainbow';
expect('配色不存在', run([...T, '--data', write('bad-palette.json', badPalette), '--out', path.join(tmp, 'o2')]), false, 'rainbow');

const noMedia = JSON.parse(JSON.stringify(base));
noMedia.cover.photo = 'media/not-exist.jpg';
expect('媒体文件缺失', run([...T, '--data', write('no-media.json', noMedia), '--out', path.join(tmp, 'o3')]), false, '媒体文件不存在');

const withHtml = JSON.parse(JSON.stringify(base));
withHtml.invitation.body = '你好 <script>alert(1)<\/script>';
expect('数据里写了 HTML', run([...T, '--data', write('html.json', withHtml), '--out', path.join(tmp, 'o4')]), false, 'HTML 标签');

const occupied = path.join(tmp, 'occupied');
fs.mkdirSync(occupied, { recursive: true });
fs.writeFileSync(path.join(occupied, '我的文件.txt'), '别删我', 'utf8');
expect('输出目录被占用时不覆盖', run([...T, '--data', path.join(ROOT, 'examples', 'wedding.json'), '--out', occupied]), false, '已中止');
expect('占用目录里的文件还在', { code: fs.existsSync(path.join(occupied, '我的文件.txt')) ? 0 : 1, text: '' }, true);

console.log('\n可选项留空');
const minimal = {
  lang: 'zh-CN',
  siteTitle: '最小示例',
  siteDescription: '只填必填字段也能构建',
  groom: { name: '甲' },
  bride: { name: '乙' },
  date: '2027-01-01',
  time: '18:00',
  venue: { name: '某酒店', address: '某路 1 号' },
  cover: { photo: path.join(ROOT, 'examples', 'media', 'wedding-cover.jpg') },
  invitation: { body: '诚邀你参加。' }
};
const minOut = path.join(tmp, 'min');
expect('只填必填字段可构建', run([...T, '--data', write('min.json', minimal), '--out', minOut]), true, '构建完成');
if (fs.existsSync(path.join(minOut, 'index.html'))) {
  // 去掉 HTML 注释后再检查，避免把注释里的区块名误判成渲染结果
  const html = fs.readFileSync(path.join(minOut, 'index.html'), 'utf8').replace(/<!--[\s\S]*?-->/g, '');
  expect('未填的可选区块不出现空标题', { code: /我们的故事|温馨提示|倒数|影像/.test(html) ? 1 : 0, text: '' }, true);
  expect('倒计时未启用时不渲染', { code: /data-countdown/.test(html) ? 1 : 0, text: '' }, true);
}

console.log('\n派生字段');
const html2 = fs.readFileSync(path.join(tmp, 'ok', 'index.html'), 'utf8');
expect('倒计时拿到正确的 ISO 时间', { code: html2.includes('data-countdown="2027-05-20T17:08:00+08:00"') ? 0 : 1, text: '' }, true);
expect('星期由程序派生', { code: html2.includes('星期四') ? 0 : 1, text: '' }, true);
expect('没有残留占位符', { code: /\{\{|\}\}/.test(html2) ? 1 : 0, text: '' }, true);

fs.rmSync(tmp, { recursive: true, force: true });
console.log(`\n结果：通过 ${pass} 项，失败 ${fail} 项\n`);
process.exit(fail ? 1 : 0);
