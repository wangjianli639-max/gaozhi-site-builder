/*!
 * 生成占位素材：SVG 图片 + 1 秒静音 WAV
 * 用法：node tools/make-placeholders.js
 * 作用：没有真实照片也能把模板跑起来，验证版式。
 */
const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const MEDIA = path.join(ROOT, 'examples', 'media');
fs.mkdirSync(MEDIA, { recursive: true });

function svg(w, h, label, bg, fg) {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">
  <rect width="${w}" height="${h}" fill="${bg}"/>
  <rect x="${Math.round(w * 0.06)}" y="${Math.round(h * 0.06)}" width="${Math.round(w * 0.88)}" height="${Math.round(h * 0.88)}"
        fill="none" stroke="${fg}" stroke-width="2" stroke-dasharray="10 8" opacity="0.6"/>
  <text x="50%" y="50%" font-family="sans-serif" font-size="${Math.round(Math.min(w, h) * 0.09)}"
        fill="${fg}" text-anchor="middle" dominant-baseline="middle">${label}</text>
  <text x="50%" y="${Math.round(h * 0.62)}" font-family="sans-serif" font-size="${Math.round(Math.min(w, h) * 0.045)}"
        fill="${fg}" opacity="0.7" text-anchor="middle">${w} × ${h}</text>
</svg>
`;
}

const PALETTE = [
  ['#efeade', '#a33f27'], ['#e7ebe0', '#5b7a5c'], ['#f3f0ea', '#7a6a52'],
  ['#e9eef2', '#2f5d8c'], ['#f2ece6', '#a33f27'], ['#eceff1', '#455a64']
];

const files = [
  ['cover.svg', 1080, 1440, '封面主图 3:4'],
  ['groom.svg', 720, 720, '新郎 1:1'],
  ['bride.svg', 720, 720, '新娘 1:1'],
  ['story-1.svg', 1080, 1440, '故事配图 01'],
  ['story-2.svg', 1080, 1440, '故事配图 02'],
  ['g1.svg', 1080, 1440, '相册 01'],
  ['g2.svg', 1080, 1440, '相册 02'],
  ['g3.svg', 1080, 1440, '相册 03'],
  ['g4.svg', 1080, 1440, '相册 04'],
  ['g5.svg', 1080, 1440, '相册 05'],
  ['avatar.svg', 480, 480, '头像 1:1'],
  ['share.svg', 600, 600, '分享图 1:1'],
  ['work-1.svg', 1200, 900, '作品 01 4:3'],
  ['work-2.svg', 1200, 900, '作品 02 4:3'],
  ['work-3.svg', 1200, 900, '作品 03 4:3'],
  ['product-hero.svg', 1600, 900, '产品主视觉 16:9'],
  ['logo.svg', 480, 160, 'LOGO'],
  ['poster.svg', 1080, 1440, '活动海报 3:4']
];

files.forEach(([name, w, h, label], i) => {
  const [bg, fg] = PALETTE[i % PALETTE.length];
  fs.writeFileSync(path.join(MEDIA, name), svg(w, h, label, bg, fg), 'utf8');
});

/* 1 秒静音 WAV（8kHz 单声道 16bit），用于演示背景音乐开关 */
function silentWav() {
  const sampleRate = 8000, seconds = 1, dataSize = sampleRate * seconds * 2;
  const buf = Buffer.alloc(44 + dataSize);
  buf.write('RIFF', 0);
  buf.writeUInt32LE(36 + dataSize, 4);
  buf.write('WAVEfmt ', 8);
  buf.writeUInt32LE(16, 16);
  buf.writeUInt16LE(1, 20);          // PCM
  buf.writeUInt16LE(1, 22);          // 单声道
  buf.writeUInt32LE(sampleRate, 24);
  buf.writeUInt32LE(sampleRate * 2, 28);
  buf.writeUInt16LE(2, 32);
  buf.writeUInt16LE(16, 34);
  buf.write('data', 36);
  buf.writeUInt32LE(dataSize, 40);
  return buf;
}
fs.writeFileSync(path.join(MEDIA, 'bgm.wav'), silentWav());

/* 模板缩略图 */
['wedding-classic', 'resume-minimal'].forEach((id, i) => {
  const dir = path.join(ROOT, 'templates', id);
  if (!fs.existsSync(dir)) return;
  const [bg, fg] = i === 0 ? ['#f6f3ec', '#a33f27'] : ['#ffffff', '#2f5d8c'];
  fs.writeFileSync(path.join(dir, 'thumb.svg'), svg(600, 800, id, bg, fg), 'utf8');
});

console.log(`占位素材已生成：${MEDIA}`);
console.log(`共 ${files.length} 张 SVG + 1 个静音 WAV + 模板缩略图`);
