#!/usr/bin/env node
/*
 * 生成模板缩略图 thumb.svg（600×800）
 * 用每个模板自己的第一套配色，画一张「结构示意」而不是装饰图：
 * 生成器界面里一眼能看出这个模板的版式。
 *
 *   node tools/make-thumbs.js            只补缺失的
 *   node tools/make-thumbs.js --force    全部重画
 */
const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const TPL = path.join(ROOT, 'templates');
const W = 600, H = 800, X = 56, CW = 488;

const r = (x, y, w, h, fill, rx = 0, extra = '') =>
  `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${rx}" fill="${fill}"${extra ? ' ' + extra : ''}/>`;
const ln = (x, y, w, color, h = 6, rx = 3) => r(x, y, w, h, color, rx);
const img = (x, y, w, h, c) => {
  const o = [r(x, y, w, h, c.paper2, 6)];
  o.push(`<path d="M${x} ${y + h} L${x + w * 0.36} ${y + h * 0.42} L${x + w * 0.62} ${y + h * 0.7} L${x + w * 0.8} ${y + h * 0.52} L${x + w} ${y + h * 0.78} L${x + w} ${y + h} Z" fill="${c.line}"/>`);
  o.push(`<circle cx="${x + w * 0.74}" cy="${y + h * 0.26}" r="${Math.min(w, h) * 0.07}" fill="${c.line}"/>`);
  return o.join('');
};
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const tx = (x, y, s, size, color, anchor = 'start', weight = 400, ls = 0) =>
  `<text x="${x}" y="${y}" font-family="sans-serif" font-size="${size}" font-weight="${weight}" letter-spacing="${ls}" fill="${color}" text-anchor="${anchor}">${esc(s)}</text>`;
const secHead = (y, c) => ln(X, y, 34, c.accent, 6) + ln(X + 44, y, 120, c.ink, 6) + ln(X + CW - 60, y, 60, c.line, 6);
const paras = (y, c, n = 3, w = CW) => {
  let o = '';
  for (let i = 0; i < n; i++) o += ln(X, y + i * 16, w * (i === n - 1 ? 0.62 : 1), c.line, 6);
  return o;
};
const pill = (x, y, w, c, h = 30) => r(x, y, w, h, c.accent, h / 2);

/* 每个模板一张结构示意 */
const SKETCH = {
  'wedding-classic': (c) => {
    let y = 60;
    let o = img(X, y, CW, 300, c); y += 330;
    o += tx(W / 2, y + 24, '李明 & 王悦', 34, c.ink, 'middle', 600, 2); y += 60;
    o += tx(W / 2, y, '2027 . 05 . 20', 18, c.accent, 'middle', 400, 4); y += 46;
    o += paras(y, c, 3, 360).replace(/x="56"/g, 'x="120"'); y += 70;
    o += secHead(y, c); y += 30;
    o += img(X, y, 220, 150, c) + img(X + 244, y, 244, 150, c); y += 178;
    o += r(X, y, 232, 92, c.paper2, 8) + r(X + 256, y, 232, 92, c.paper2, 8);
    return o;
  },
  'wedding-story': (c) => {
    let y = 48;
    let o = r(X + 44, y, CW - 88, 300, c.paper, 4, `stroke="${c.line}"`) +
      tx(W / 2, y + 62, 'FOREVER, ALWAYS.', 12, c.accent, 'middle', 400, 5) +
      tx(W / 2, y + 124, '李明 & 王悦', 32, c.ink, 'middle', 600, 3) +
      tx(W / 2, y + 166, 'LI MING · WANG YUE', 11, c.grey, 'middle', 400, 4) +
      ln(W / 2 - 60, y + 190, 120, c.line, 2) +
      tx(W / 2, y + 226, '2027 . 05 . 20', 18, c.ink, 'middle', 400, 3) +
      tx(W / 2, y + 256, '云栖花园酒店 · 桂雨厅', 13, c.inkSoft, 'middle');
    y += 334;
    for (let i = 0; i < 4; i++) o += tx(X + 40 + i * 120, y + 20, ['181', '19', '13', '45'][i], 24, c.ink, 'middle', 600);
    y += 54;
    o += secHead(y, c); y += 28;
    o += r(X, y, CW, 118, c.paper2, 4) + paras(y + 26, c, 3, 380).replace(/x="56"/g, 'x="110"'); y += 146;
    o += img(X, y, 210, 150, c) + tx(X + 238, y + 30, 'CHAPTER 01', 11, c.accent, 'start', 400, 3) +
      ln(X + 238, y + 48, 180, c.ink, 8) + paras(y + 76, c, 3, 230).replace(/x="56"/g, `x="${X + 238}"`);
    y += 178;
    o += img(X, y, 150, 110, c) + img(X + 168, y, 150, 110, c) + img(X + 336, y, 152, 110, c);
    return o;
  },
  'resume-minimal': (c) => {
    let y = 60;
    let o = tx(X, y + 26, '张 宁', 34, c.ink, 'start', 600, 2) + ln(X, y + 46, 220, c.accent, 6);
    y += 76;
    o += paras(y, c, 3); y += 70;
    for (let s = 0; s < 3; s++) {
      o += secHead(y, c); y += 28;
      o += ln(X, y, 200, c.ink, 8) + ln(X + CW - 120, y, 120, c.grey, 6) + paras(y + 22, c, 2);
      y += 64;
    }
    return o;
  },
  'profile-card': (c) => {
    let y = 56;
    let o = r(X, y, CW, 210, c.paper2, 14);
    o += `<circle cx="${X + 76}" cy="${y + 78}" r="42" fill="${c.line}"/>`;
    o += tx(X + 140, y + 72, '张 宁', 30, c.ink, 'start', 600, 2) + tx(X + 140, y + 100, '心理健康教育 · 硕士在读', 13, c.accent, 'start', 400, 1);
    o += r(X + 140, y + 122, 96, 26, c.paper, 13, `stroke="${c.line}"`) + r(X + 246, y + 122, 96, 26, c.paper, 13, `stroke="${c.line}"`);
    y += 240;
    o += secHead(y, c) + paras(y + 30, c, 3); y += 96;
    o += secHead(y, c); y += 28;
    for (let i = 0; i < 3; i++) o += r(X + i * 166, y, 156, 96, c.paper2, 10) + ln(X + i * 166 + 14, y + 22, 90, c.ink, 6) + ln(X + i * 166 + 14, y + 40, 120, c.line, 5);
    y += 122;
    o += secHead(y, c); y += 26;
    for (let i = 0; i < 4; i++) o += r(X + i * 124, y, 110, 30, c.paper, 15, `stroke="${c.line}"`);
    return o;
  },
  'portfolio-grid': (c) => {
    let y = 60;
    let o = `<circle cx="${X + 30}" cy="${y + 30}" r="30" fill="${c.line}"/>` +
      tx(X + 76, y + 26, '周 野', 28, c.ink, 'start', 600, 2) + tx(X + 76, y + 50, '独立摄影师', 13, c.accent, 'start', 400, 2);
    y += 92;
    o += paras(y, c, 2, 360); y += 56;
    o += secHead(y, c); y += 28;
    for (let i = 0; i < 6; i++) {
      const cx = X + (i % 2) * 250, cy = y + Math.floor(i / 2) * 150;
      o += img(cx, cy, 236, 110, c) + ln(cx, cy + 122, 130, c.ink, 6) + ln(cx, cy + 136, 180, c.line, 5);
    }
    y += 460;
    o += secHead(y, c) + paras(y + 28, c, 2);
    return o;
  },
  'portfolio-editorial': (c) => {
    let y = 56;
    const sw = 150, mx = X + sw + 28, mw = CW - sw - 28;
    let o = r(X, y, sw, 660, c.paper2, 10);
    o += `<circle cx="${X + 44}" cy="${y + 48}" r="28" fill="${c.line}"/>`;
    o += tx(X + 16, y + 112, '周 野', 20, c.ink, 'start', 600, 1) + tx(X + 16, y + 134, '独立摄影师', 11, c.accent, 'start', 400, 1);
    for (let i = 0; i < 4; i++) o += ln(X + 16, y + 170 + i * 18, 100, c.line, 5);
    o += r(X + 16, y + 258, 116, 26, c.paper, 6, `stroke="${c.line}"`) + r(X + 16, y + 292, 116, 26, c.paper, 6, `stroke="${c.line}"`);
    o += tx(mx, y + 34, 'Selected Works', 26, c.ink, 'start', 600, 1) + ln(mx, y + 48, mw, c.ink, 3);
    let cy = y + 76;
    for (let i = 0; i < 2; i++) {
      o += tx(mx, cy + 10, '0' + (i + 1), 11, c.accent, 'start', 400, 3);
      o += img(mx, cy + 20, mw, 170, c);
      o += ln(mx, cy + 204, 150, c.ink, 7) + ln(mx + mw - 44, cy + 204, 44, c.grey, 5) + ln(mx, cy + 222, mw * 0.8, c.line, 5);
      cy += 252;
    }
    return o;
  },
  'product-landing': (c) => {
    let y = 56;
    let o = tx(X, y + 24, '山岚手冲壶', 30, c.ink, 'start', 600, 1) + tx(X, y + 48, '细嘴控流，握感稳当', 13, c.inkSoft);
    y += 72;
    o += img(X, y, 300, 200, c) + r(X + 324, y, 164, 200, c.paper2, 10) + ln(X + 340, y + 26, 110, c.ink, 7) + ln(X + 340, y + 44, 130, c.line, 5) + pill(X + 340, y + 70, 96, c);
    y += 228;
    o += secHead(y, c); y += 28;
    for (let i = 0; i < 3; i++) o += r(X + i * 166, y, 156, 92, c.paper2, 10) + ln(X + i * 166 + 14, y + 20, 24, c.accent, 5) + ln(X + i * 166 + 14, y + 38, 100, c.ink, 6) + ln(X + i * 166 + 14, y + 56, 128, c.line, 5);
    y += 120;
    o += secHead(y, c); y += 26;
    for (let i = 0; i < 4; i++) o += ln(X, y + i * 22, 90, c.grey, 5) + ln(X + 110, y + i * 22, 240, c.ink, 5) + ln(X, y + i * 22 + 12, CW, c.line, 1);
    y += 104;
    o += secHead(y, c) + paras(y + 26, c, 2);
    return o;
  },
  'product-showcase': (c) => {
    let y = 44;
    let o = r(0, 0, W, 34, c.paper2) + ln(X, 15, 90, c.ink, 7) + pill(W - X - 70, 8, 70, c, 20);
    y = 62;
    o += img(X, y, 250, 190, c) + tx(X + 276, y + 40, '山岚手冲壶', 24, c.ink, 'start', 600, 1) +
      ln(X + 276, y + 62, 190, c.line, 5) + tx(X + 276, y + 100, '¥299', 22, c.ink, 'start', 600) + pill(X + 276, y + 122, 110, c);
    y += 222;
    o += secHead(y, c); y += 28;
    for (let i = 0; i < 3; i++) o += r(X + i * 166, y, 156, 84, c.paper2, 12) + tx(X + i * 166 + 16, y + 28, '0' + (i + 1), 11, c.accent, 'start', 400, 2) + ln(X + i * 166 + 16, y + 44, 100, c.ink, 6) + ln(X + i * 166 + 16, y + 62, 126, c.line, 5);
    y += 112;
    o += secHead(y, c); y += 26;
    o += img(X, y, 300, 120, c) + img(X + 316, y, 172, 120, c);
    y += 148;
    o += secHead(y, c); y += 26;
    for (let i = 0; i < 3; i++) o += ln(X, y + i * 22, 120, c.grey, 5) + ln(X + 140, y + i * 22, 300, c.ink, 5);
    y += 76;
    o += r(0, H - 54, W, 54, c.paper2) + ln(X, H - 30, 120, c.ink, 7) + tx(W - X - 130, H - 22, '¥299', 16, c.ink, 'start', 600) + pill(W - X - 70, H - 38, 70, c, 28);
    return o;
  },
  'company-studio': (c) => {
    let y = 0;
    let o = r(0, 0, W, 250, c.band || c.ink);
    o += tx(X, 96, '青禾心理健康服务中心', 24, c.bandInk || c.paper, 'start', 600, 1) +
      tx(X, 124, 'QINGHE MENTAL HEALTH', 10, c.bandInk || c.paper, 'start', 400, 4) +
      tx(X, 168, '让每一次求助，都被认真对待。', 15, c.bandInk || c.paper);
    for (let i = 0; i < 3; i++) o += tx(X + i * 150, 214, ['8 年', '120+', '3,600'][i], 18, c.bandInk || c.paper, 'start', 600) +
      ln(X + i * 150, 224, 60, c.accent, 3);
    y = 286;
    o += secHead(y, c) + paras(y + 28, c, 3); y += 92;
    o += secHead(y, c); y += 28;
    for (let i = 0; i < 3; i++) o += r(X + i * 166, y, 156, 110, c.paper2, 10) + ln(X + i * 166 + 14, y + 22, 96, c.ink, 7) + ln(X + i * 166 + 14, y + 44, 128, c.line, 5) + ln(X + i * 166 + 14, y + 60, 110, c.line, 5);
    y += 138;
    o += secHead(y, c); y += 28;
    for (let i = 0; i < 3; i++) o += tx(X + i * 166, y + 16, ['2018', '2021', '2024'][i], 14, c.accent, 'start', 600) + ln(X + i * 166, y + 26, 140, c.line, 2) + ln(X + i * 166, y + 40, 120, c.line, 5);
    y += 74;
    o += secHead(y, c); y += 26;
    for (let i = 0; i < 4; i++) o += `<circle cx="${X + 34 + i * 118}" cy="${y + 34}" r="30" fill="${c.line}"/>` + ln(X + i * 118, y + 76, 70, c.ink, 6);
    return o;
  },
  'company-about': (c) => {
    let y = 70;
    let o = r(X, y, 40, 40, c.line, 8) + tx(X, y + 88, '青禾心理健康服务中心', 28, c.ink, 'start', 600, 1) +
      tx(X, y + 114, 'QINGHE MENTAL HEALTH', 10, c.grey, 'start', 400, 4) +
      tx(X, y + 154, '让每一次求助，都被认真对待。', 16, c.inkSoft) + pill(X, y + 180, 110, c);
    y += 250;
    for (let i = 0; i < 3; i++) o += tx(X + i * 150, y, ['8 年', '120+', '3,600'][i], 22, c.ink, 'start', 600) + ln(X + i * 150, y + 12, 60, c.line, 4);
    y += 46;
    o += secHead(y, c); y += 28;
    o += paras(y, c, 4, 300) + r(X + 328, y, 160, 110, c.paper2, 8) + tx(X + 348, y + 44, '2018', 24, c.ink, 'start', 600);
    y += 136;
    o += secHead(y, c); y += 26;
    for (let i = 0; i < 3; i++) {
      o += ln(X, y + i * 40, CW, c.line, 1) + tx(X, y + 24 + i * 40, '0' + (i + 1), 11, c.accent, 'start', 400, 2) +
        ln(X + 44, y + 20 + i * 40, 150, c.ink, 7) + ln(X + 220, y + 20 + i * 40, 180, c.line, 5) + img(X + CW - 90, y + 6 + i * 40, 90, 30, c);
    }
    y += 132;
    o += secHead(y, c); y += 26;
    for (let i = 0; i < 3; i++) o += ln(X + i * 166, y, 140, c.line, 3) + tx(X + i * 166, y + 26, ['2018', '2021', '2024'][i], 14, c.accent, 'start', 600) + ln(X + i * 166, y + 42, 130, c.line, 5);
    return o;
  },
  'event-poster': (c) => {
    let o = r(0, 0, W, 380, c.paper2);
    o += `<path d="M0 380 L0 250 L600 320 L600 380 Z" fill="${c.line}" opacity="0.5"/>`;
    o += tx(W / 2, 120, '2027 . 03 . 20', 12, c.accent, 'middle', 400, 5) +
      tx(W / 2, 186, '青少年心理团辅工作坊', 30, c.ink, 'middle', 600, 2) +
      tx(W / 2, 222, '两天，把一套可落地的方案带回学校', 14, c.inkSoft, 'middle') +
      pill(W / 2 - 60, 262, 120, c);
    let y = 414;
    o += r(X, y, 232, 104, c.paper2, 10) + r(X + 256, y, 232, 104, c.paper2, 10);
    o += tx(X + 20, y + 30, 'WHEN', 10, c.accent, 'start', 400, 4) + ln(X + 20, y + 48, 150, c.ink, 7) + ln(X + 20, y + 66, 180, c.line, 5);
    o += tx(X + 276, y + 30, 'WHERE', 10, c.accent, 'start', 400, 4) + ln(X + 276, y + 48, 150, c.ink, 7) + ln(X + 276, y + 66, 180, c.line, 5);
    y += 132;
    o += secHead(y, c); y += 26;
    for (let i = 0; i < 3; i++) o += r(X + i * 166, y, 156, 76, c.paper2, 10) + ln(X + i * 166 + 14, y + 20, 90, c.ink, 6) + ln(X + i * 166 + 14, y + 38, 128, c.line, 5);
    y += 104;
    o += secHead(y, c); y += 26;
    for (let i = 0; i < 4; i++) o += tx(X, y + i * 24, ['09:30', '10:00', '13:30', '14:00'][i], 12, c.accent, 'start', 600) + ln(X + 60, y + i * 24 - 4, 260, c.ink, 6);
    return o;
  },
  'event-schedule': (c) => {
    let o = r(0, 0, W, 34, c.paper2) + ln(X, 15, 120, c.ink, 7) + pill(W - X - 60, 8, 60, c, 20);
    let y = 62;
    o += tx(X, y + 14, '青禾心理健康服务中心', 11, c.accent, 'start', 400, 1) +
      tx(X, y + 54, '青少年心理团辅工作坊', 26, c.ink, 'start', 600, 1) +
      ln(X, y + 74, 260, c.line, 5) + ln(X, y + 96, 120, c.grey, 5) + pill(X, y + 118, 110, c);
    o += img(X + 320, y, 168, 200, c);
    y += 226;
    for (let i = 0; i < 4; i++) o += tx(X + 30 + i * 120, y + 20, ['181', '19', '13', '45'][i], 22, c.ink, 'middle', 600) + ln(X + i * 120, y + 30, 60, c.line, 4);
    y += 60;
    o += secHead(y, c); y += 26;
    for (let i = 0; i < 5; i++) o += tx(X, y + i * 26, ['09:30', '10:00', '13:30', '09:30', '14:00'][i], 12, c.accent, 'start', 600) +
      ln(X + 64, y + i * 26 - 4, 220, c.ink, 6) + ln(X + 300, y + i * 26 - 4, 100, c.line, 5) + ln(X, y + i * 26 + 12, CW, c.line, 1);
    y += 148;
    o += secHead(y, c); y += 26;
    for (let i = 0; i < 3; i++) {
      const x = X + i * 166;
      o += r(x, y, 156, 96, i === 0 ? c.paper : c.paper2, 12, `stroke="${i === 0 ? c.accent : c.line}"`) +
        ln(x + 14, y + 20, 70, c.ink, 6) + tx(x + 14, y + 56, ['¥680', '¥880', '¥780'][i], 20, c.ink, 'start', 600) + ln(x + 14, y + 72, 110, c.line, 5);
    }
    return o;
  },
  'wedding-minimal': (c) => {
    let y = 46;
    let o = r(X + 16, y, CW - 32, 336, c.paper, 4, `stroke="${c.line}"`);
    o += r(X + 30, y + 14, 18, 2, c.accent) + r(X + 30, y + 14, 2, 18, c.accent);
    o += r(X + CW - 48, y + 14, 18, 2, c.accent) + r(X + CW - 32, y + 14, 2, 18, c.accent);
    o += tx(W / 2, y + 52, 'INVITATION', 10, c.grey, 'middle', 400, 4);
    o += tx(W / 2, y + 96, '李明 & 王悦', 28, c.ink, 'middle', 600, 3);
    o += img(X + 120, y + 116, CW - 240, 150, c);
    o += tx(W / 2, y + 296, '2027 . 05 . 20', 14, c.ink, 'middle', 400, 3);
    y += 372;
    o += r(X + 16, y, 226, 100, c.paper, 4, `stroke="${c.line}"`) + r(X + 262, y, 226, 100, c.paper, 4, `stroke="${c.line}"`);
    o += tx(X + 36, y + 28, 'WHEN', 10, c.accent, 'start', 400, 4) + ln(X + 36, y + 46, 120, c.ink, 7) + ln(X + 36, y + 64, 160, c.line, 5);
    o += tx(X + 282, y + 28, 'WHERE', 10, c.accent, 'start', 400, 4) + ln(X + 282, y + 46, 120, c.ink, 7) + ln(X + 282, y + 64, 160, c.line, 5);
    y += 128;
    o += secHead(y, c); y += 26;
    for (let i = 0; i < 3; i++) o += ln(X + 16, y + i * 20, 30, c.accent, 5) + ln(X + 60, y + i * 20, 200, c.ink, 6) + ln(X + 280, y + i * 20, 180, c.line, 5);
    return o;
  },
  'wedding-film': (c) => {
    let o = r(0, 0, W, 330, c.paper2);
    o += `<path d="M0 330 L0 200 L600 270 L600 330 Z" fill="${c.line}" opacity="0.45"/>`;
    o += tx(W / 2, 60, 'OUR STORY', 10, c.accent, 'middle', 400, 5);
    o += tx(W / 2, 150, '李明 & 王悦', 32, c.ink, 'middle', 600, 3);
    o += tx(W / 2, 186, 'LI MING · WANG YUE', 10, c.grey, 'middle', 400, 4);
    o += tx(W / 2, 240, '2027 . 05 . 20', 15, c.ink, 'middle', 400, 3);
    let y = 372;
    o += secHead(y, c); y += 30;
    o += ln(X + 6, y, 2, c.line, 190);
    for (let i = 0; i < 3; i++) {
      const yy = y + i * 64;
      o += `<circle cx="${X + 7}" cy="${yy + 6}" r="5" fill="${c.accent}"/>`;
      o += ln(X + 26, yy, 40, c.accent, 5) + ln(X + 26, yy + 14, 160, c.ink, 7) + ln(X + 26, yy + 32, 300, c.line, 5);
    }
    y += 204;
    o += secHead(y, c); y += 26;
    o += img(X, y, 300, 120, c) + img(X + 316, y, 172, 120, c);
    return o;
  },
  'resume-timeline': (c) => {
    let y = 56;
    let o = `<circle cx="${X + 46}" cy="${y + 46}" r="46" fill="${c.line}"/>`;
    o += tx(X + 116, y + 30, '张 宁', 30, c.ink, 'start', 600, 2) + tx(X + 116, y + 56, '心理健康教育 · 硕士在读', 13, c.accent, 'start', 400, 1);
    o += ln(X + 116, y + 76, 260, c.line, 5);
    y += 120;
    o += r(X, y, CW, 64, c.paper2, 6) + r(X, y, 4, 64, c.accent) + paras(y + 18, c, 2, 400).replace(/x="56"/g, 'x="80"');
    y += 96;
    for (let s = 0; s < 3; s++) {
      o += secHead(y, c); y += 28;
      for (let i = 0; i < 2; i++) {
        o += tx(X + 100, y + 8, '2024', 10, c.grey, 'end') + ln(X + 40, y + 16, 60, c.line, 4);
        o += `<circle cx="${X + 124}" cy="${y + 6}" r="5" fill="${c.accent}"/>` + ln(X + 124, y + 14, 2, c.line, 40);
        o += ln(X + 150, y, 180, c.ink, 7) + ln(X + 150, y + 18, 260, c.line, 5);
        y += 50;
      }
      y += 10;
    }
    return o;
  },
  'profile-landing': (c) => {
    let y = 56;
    let o = `<circle cx="${W / 2}" cy="${y + 62}" r="60" fill="${c.line}"/>`;
    o += tx(W / 2, y + 162, '张 宁', 28, c.ink, 'middle', 600, 3);
    o += tx(W / 2, y + 186, '心理健康教育 · 硕士在读', 12, c.accent, 'middle', 400, 2);
    for (let i = 0; i < 3; i++) o += r(W / 2 - 150 + i * 104, y + 204, 92, 26, c.paper, 13, `stroke="${c.line}"`);
    y += 262;
    o += secHead(y, c); y += 26;
    o += paras(y, c, 3, 380).replace(/x="56"/g, 'x="110"'); y += 66;
    o += secHead(y, c); y += 28;
    for (let i = 0; i < 2; i++) o += r(X + i * 250, y, 236, 110, c.paper2, 10) + ln(X + i * 250 + 16, y + 22, 120, c.ink, 7) + ln(X + i * 250 + 16, y + 42, 180, c.line, 5) + ln(X + i * 250 + 16, y + 60, 140, c.line, 5);
    y += 138;
    o += secHead(y, c); y += 26;
    for (let i = 0; i < 4; i++) o += r(X + i * 124, y, 110, 28, c.paper, 14, `stroke="${c.line}"`);
    return o;
  },
  'portfolio-fullscreen': (c) => {
    let y = 46;
    let o = `<circle cx="${W / 2}" cy="${y + 44}" r="44" fill="${c.line}"/>`;
    o += tx(W / 2, y + 122, '周 野', 26, c.ink, 'middle', 600, 4);
    o += tx(W / 2, y + 144, 'PHOTOGRAPHER', 10, c.accent, 'middle', 400, 5);
    y += 176;
    o += secHead(y, c); y += 26;
    for (let i = 0; i < 2; i++) {
      o += img(X, y, CW, 170, c);
      o += tx(X, y + 192, '0' + (i + 1), 10, c.accent, 'start', 400, 2) + ln(X + 28, y + 186, 150, c.ink, 7) + ln(X + CW - 50, y + 186, 50, c.grey, 5);
      y += 216;
    }
    return o;
  },
  'portfolio-cases': (c) => {
    let y = 56;
    let o = r(X, y, 88, 88, c.line, 4) + tx(X + 112, y + 28, '周 野', 26, c.ink, 'start', 600, 2) + tx(X + 112, y + 52, '独立摄影师', 12, c.accent, 'start', 400, 2) + paras(y + 70, c, 2, 300).replace(/x="56"/g, `x="${X + 112}"`);
    y += 124;
    o += ln(X, y, CW, c.ink, 3); y += 26;
    o += secHead(y, c); y += 28;
    for (let i = 0; i < 2; i++) {
      o += img(X, y, 230, 150, c);
      o += tx(X + 254, y + 16, '0' + (i + 1), 10, c.accent, 'start', 400, 2) + ln(X + 254, y + 30, 150, c.ink, 7) + ln(X + 254, y + 52, 200, c.line, 5) + ln(X + 254, y + 70, 170, c.line, 5);
      o += ln(X + 254, y + 96, 60, c.line, 5) + ln(X + 322, y + 96, 60, c.line, 5);
      y += 176;
    }
    o += secHead(y, c); y += 26;
    for (let i = 0; i < 4; i++) o += r(X + i * 124, y, 110, 30, c.paper2, 4, `stroke="${c.line}"`);
    return o;
  },
  'product-story': (c) => {
    let y = 56;
    let o = tx(W / 2, y, '山岚陶瓷杯', 30, c.ink, 'middle', 600, 3) + tx(W / 2, y + 26, '一只手作杯，装得下一整天的热气', 13, c.inkSoft, 'middle');
    y += 52;
    o += img(X + 40, y, CW - 80, 200, c);
    o += tx(W / 2, y + 232, '¥168', 20, c.accent, 'middle', 600) + pill(W / 2 - 60, y + 246, 120, c);
    y += 300;
    o += secHead(y, c); y += 28;
    for (let i = 0; i < 3; i++) {
      o += tx(X, y + 18, '0' + (i + 1), 26, c.accent, 'start', 600) + ln(X + 64, y, 180, c.ink, 7) + ln(X + 64, y + 18, 300, c.line, 5);
      y += 50;
    }
    y += 10;
    o += secHead(y, c); y += 26;
    o += img(X, y, 230, 130, c) + ln(X + 254, y + 20, 150, c.ink, 7) + paras(y + 44, c, 3, 200).replace(/x="56"/g, `x="${X + 254}"`);
    return o;
  },
  'product-compare': (c) => {
    let y = 56;
    let o = tx(X, y + 20, '山岚陶瓷杯', 28, c.ink, 'start', 600, 1) + ln(X, y + 44, 200, c.line, 5) + tx(X, y + 84, '¥168', 24, c.accent, 'start', 600) + pill(X, y + 104, 120, c);
    o += img(X + 260, y, 228, 190, c);
    y += 216;
    o += secHead(y, c); y += 28;
    for (let i = 0; i < 3; i++) o += r(X + i * 166, y, 156, 92, c.paper2, 8) + ln(X + i * 166 + 14, y + 20, 24, c.accent, 5) + ln(X + i * 166 + 14, y + 38, 100, c.ink, 6) + ln(X + i * 166 + 14, y + 56, 128, c.line, 5);
    y += 120;
    o += secHead(y, c); y += 26;
    for (let i = 0; i < 4; i++) o += ln(X, y + i * 22, 110, c.grey, 5) + ln(X + 130, y + i * 22, 260, c.ink, 5) + ln(X, y + i * 22 + 12, CW, c.line, 1);
    y += 104;
    o += secHead(y, c); y += 26;
    o += img(X, y, 150, 100, c) + img(X + 168, y, 150, 100, c) + img(X + 336, y, 152, 100, c);
    return o;
  },
  'company-agency': (c) => {
    let y = 56;
    let o = r(W / 2 - 30, y, 60, 22, c.line, 4);
    o += tx(W / 2, y + 66, '青禾心理健康服务中心', 24, c.ink, 'middle', 600, 2);
    o += tx(W / 2, y + 90, '让每一次求助，都被认真对待。', 13, c.accent, 'middle');
    y += 130;
    for (let i = 0; i < 3; i++) o += tx(X + 60 + i * 160, y + 18, ['8 年', '120+', '3,600'][i], 20, c.accent, 'middle', 600) + ln(X + 30 + i * 160, y + 28, 60, c.line, 4);
    y += 60;
    o += secHead(y, c); y += 28;
    for (let i = 0; i < 2; i++) {
      const x = X + i * 250;
      o += r(x, y, 236, 180, c.paper2, 10) + img(x, y, 236, 110, c) + ln(x + 16, y + 130, 110, c.ink, 7) + ln(x + 16, y + 150, 190, c.line, 5);
    }
    y += 208;
    o += secHead(y, c); y += 28;
    for (let i = 0; i < 4; i++) o += `<circle cx="${X + 40 + i * 118}" cy="${y + 34}" r="30" fill="${c.line}"/>` + ln(X + 6 + i * 118, y + 76, 70, c.ink, 6);
    return o;
  },
  'company-team': (c) => {
    let y = 56;
    let o = r(X, y, 36, 36, c.line, 6) + tx(X, y + 78, '青禾心理健康服务中心', 26, c.ink, 'start', 600, 1) + tx(X, y + 100, 'QINGHE MENTAL HEALTH', 10, c.grey, 'start', 400, 4) + tx(X, y + 134, '让每一次求助，都被认真对待。', 14, c.inkSoft);
    y += 168;
    o += ln(X, y, CW, c.ink, 3); y += 28;
    o += secHead(y, c); y += 28;
    for (let i = 0; i < 3; i++) o += img(X + i * 166, y, 150, 150, c) + ln(X + i * 166, y + 162, 80, c.ink, 6) + ln(X + i * 166, y + 176, 110, c.line, 5);
    y += 202;
    o += secHead(y, c); y += 26;
    for (let i = 0; i < 3; i++) o += ln(X, y + i * 26, 60, c.accent, 5) + ln(X + 80, y + i * 26, 300, c.line, 5) + ln(X, y + i * 26 + 12, CW, c.line, 1);
    return o;
  },
  'event-invite': (c) => {
    let y = 44;
    let o = r(X + 16, y, CW - 32, 420, c.paper, 4, `stroke="${c.line}"`);
    o += r(X + 30, y + 14, 18, 2, c.accent) + r(X + 30, y + 14, 2, 18, c.accent);
    o += r(X + CW - 48, y + 14, 18, 2, c.accent) + r(X + CW - 32, y + 14, 2, 18, c.accent);
    o += tx(W / 2, y + 46, '2027 . 03 . 20', 10, c.accent, 'middle', 400, 4);
    o += tx(W / 2, y + 84, '青少年心理团辅工作坊', 24, c.ink, 'middle', 600, 2);
    o += img(X + 130, y + 104, CW - 260, 190, c);
    o += ln(X + 80, y + 316, 300, c.line, 5) + ln(X + 80, y + 334, 240, c.line, 5);
    o += pill(W / 2 - 60, y + 356, 120, c);
    y += 448;
    o += secHead(y, c); y += 28;
    for (let i = 0; i < 2; i++) o += r(X + i * 250, y, 236, 96, c.paper2, 8) + ln(X + i * 250 + 16, y + 20, 110, c.ink, 7) + ln(X + i * 250 + 16, y + 40, 190, c.line, 5);
    y += 124;
    o += secHead(y, c); y += 26;
    for (let i = 0; i < 3; i++) o += tx(X, y + i * 24, ['09:30', '10:00', '13:30'][i], 11, c.accent, 'start', 600) + ln(X + 64, y + i * 24 - 4, 260, c.ink, 6);
    return o;
  },
  'event-speakers': (c) => {
    let y = 52;
    let o = tx(X, y + 10, '2027 . 03 . 20 · 09:30', 11, c.accent, 'start', 400, 2);
    o += tx(X, y + 52, '青少年心理团辅工作坊', 26, c.ink, 'start', 600, 1) + ln(X, y + 72, 240, c.line, 5) + pill(X, y + 96, 120, c);
    o += img(X + 300, y, 188, 220, c);
    y += 248;
    o += secHead(y, c); y += 28;
    for (let i = 0; i < 3; i++) {
      const x = X + i * 166;
      o += r(x, y, 156, 130, c.paper2, 10) + `<circle cx="${x + 78}" cy="${y + 46}" r="30" fill="${c.line}"/>` + ln(x + 38, y + 90, 80, c.ink, 6) + ln(x + 48, y + 106, 60, c.line, 5);
    }
    y += 158;
    o += secHead(y, c); y += 26;
    for (let i = 0; i < 4; i++) o += ln(X, y + i * 24, 60, c.accent, 5) + ln(X + 80, y + i * 24, 220, c.ink, 6) + ln(X + 320, y + i * 24, 120, c.line, 5) + ln(X, y + i * 24 + 12, CW, c.line, 1);
    y += 116;
    o += secHead(y, c); y += 26;
    for (let i = 0; i < 3; i++) o += r(X + i * 166, y, 156, 80, c.paper2, 10) + ln(X + i * 166 + 14, y + 18, 70, c.ink, 6) + tx(X + i * 166 + 14, y + 52, ['¥680', '¥880', '¥780'][i], 18, c.accent, 'start', 600);
    return o;
  },

  /* ── 2026 新增：五套自研版式 ── */
  'portfolio-type': (c) => {
    let y = 46;
    let o = tx(X, y, '视觉设计 / 上海', 12, c.grey, 'start', 400, 1) + ln(X, y + 12, CW, c.line, 1);
    y += 40;
    o += ln(X, y, CW * 0.92, c.ink, 74, 4) + ln(X, y + 92, CW * 0.56, c.ink, 74, 4);
    y += 204;
    o += ln(X, y, 190, c.line, 5) + ln(X + 300, y, 40, c.accent, 5) + ln(X + 380, y, 108, c.line, 5);
    y += 30;
    for (let i = 0; i < 2; i++) {
      o += ln(X + 30, y, CW * (0.7 - i * 0.12), c.ink, 24, 2) + ln(X + CW - 40, y + 8, 40, c.grey, 4, 2);
      y += 48;
      o += ln(X, y, CW, c.line, 1);
      y += 22;
    }
    o += img(X + 60, y, 232, 140, c);
    o += ln(X + 316, y + 8, 164, c.line, 6) + ln(X + 316, y + 30, 136, c.line, 6) + ln(X + 316, y + 52, 92, c.line, 6);
    return o;
  },
  'resume-broadsheet': (c) => {
    let y = 44;
    let o = tx(X, y + 34, '陈安然', 54, c.ink, 'start', 500, -2) + ln(X, y + 52, 230, c.line, 4, 2);
    o += tx(X + CW, y + 16, '138 · 0000 · 0000', 11, c.inkSoft, 'end');
    o += tx(X + CW, y + 36, 'chen@mail.com', 11, c.inkSoft, 'end');
    o += ln(X, y + 68, CW, c.ink, 2);
    y += 92;
    o += ln(X + 14, y, CW * 0.78, c.line, 6) + ln(X + 14, y + 18, CW * 0.6, c.line, 6);
    y += 56;
    const mid = X + 152;
    o += ln(mid, y, 1, c.line, 300, 0);
    for (let i = 0; i < 3; i++) {
      const yy = y + i * 86;
      o += ln(X, yy, 44, c.accent, 4, 2) + ln(X, yy + 16, 84, c.ink, 5) + ln(X, yy + 34, 100, c.line, 4);
    }
    for (let i = 0; i < 3; i++) {
      const yy = y + i * 86;
      o += ln(mid + 20, yy, 124, c.ink, 7) + ln(mid + 292, yy, 44, c.grey, 4);
      o += ln(mid + 20, yy + 18, 112, c.accent, 4);
      o += ln(mid + 20, yy + 34, 250, c.line, 4) + ln(mid + 20, yy + 46, 200, c.line, 4);
    }
    return o;
  },
  'event-program': (c) => {
    let o = '';
    const w = 352, x0 = X + (CW - w) / 2;
    o += tx(x0, 34, '节目册 / PROGRAM', 7, c.grey, 'start') + tx(x0 + w, 34, '2027.05.01', 7, c.grey, 'end');
    o += ln(x0, 42, w, c.ink, 1);
    o += tx(x0, 76, '窄门戏剧节', 26, c.ink, 'start', 600);
    o += ln(x0, 94, w * 0.74, c.line, 5);
    o += ln(x0, 112, w, c.line, 2) + ln(x0, 118, w, c.line, 2);
    o += tx(x0, 138, '01  节目顺序', 8, c.ink, 'start', 600);
    let y = 156;
    for (let i = 0; i < 6; i++) {
      o += ln(x0, y + 32, w, c.line, 1);
      o += ln(x0, y, 2, c.accent, 20);
      o += tx(x0 + 8, y + 8, ['13:00', '13:00', '14:10', '15:20', '16:30', '17:40'][i], 7, c.accent, 'start');
      o += ln(x0 + 58, y + 3, w * 0.5, c.ink, 6) + ln(x0 + 58, y + 16, w * 0.34, c.line, 4);
      y += 34;
    }
    y += 14;
    o += tx(x0, y, '03  票', 8, c.ink, 'start', 600);
    y += 12;
    for (let i = 0; i < 3; i++) {
      o += r(x0, y, w, 26, c.paper2, 3);
      o += ln(x0 + 10, y + 8, 54, c.ink, 5) + ln(x0 + 10, y + 17, 40, c.grey, 3);
      o += ln(x0 + w - 58, y + 6, 1, c.grey, 14);
      o += tx(x0 + w - 14, y + 16, ['¥80', '¥260', '¥50'][i], 8, c.ink, 'end');
      y += 32;
    }
    o += ln(x0, y + 16, w, c.line, 2) + ln(x0, y + 22, w, c.line, 2);
    o += tx(x0, y + 40, '04  在场的人', 8, c.ink, 'start', 600);
    for (let i = 0; i < 3; i++) o += img(x0 + i * 40, y + 48, 24, 24, c);
    return o;
  },
  'product-tabs': (c) => {
    let o = '';
    o += r(X, 30, CW, 30, c.paper2, 0);
    o += ln(X + 14, 46, 90, c.ink, 5) + ln(X + CW - 100, 46, 36, c.grey, 4);
    o += r(X + CW - 52, 40, 38, 12, c.ink, 2);
    const top = 76, lw = CW * 0.46, rx = X + lw + 26, rw = CW - lw - 26;
    o += img(X, top, lw, lw * 0.62, c);
    for (let i = 0; i < 4; i++) o += img(X + i * (lw / 4), top + lw * 0.62 + 6, lw / 4 - 4, lw / 4 - 4, c);
    o += ln(rx, top + 8, 40, c.grey, 3);
    o += tx(rx, top + 34, '弧光 H1', 18, c.ink, 'start', 600);
    o += ln(rx, top + 48, rw * 0.8, c.line, 4);
    o += tx(rx, top + 74, '¥699', 15, c.accent, 'start', 600);
    o += ln(rx, top + 88, rw, c.ink, 1);
    for (let i = 0; i < 3; i++) {
      const y = top + 104 + i * 26;
      o += ln(rx, y, 8, c.accent, 3) + ln(rx + 14, y, rw * 0.56, c.ink, 5) + ln(rx + 14, y + 9, rw * 0.44, c.line, 4);
      o += ln(rx, y + 20, rw, c.line, 1);
    }
    let y = top + 190;
    o += tx(rx, y, '参数', 7, c.grey, 'start');
    for (let i = 0; i < 4; i++) {
      o += ln(rx, y + 10 + i * 14, rw * 0.3, c.grey, 3) + ln(rx + rw * 0.36, y + 10 + i * 14, rw * 0.5, c.inkSoft, 4);
    }
    return o;
  },
  'company-ledger': (c) => {
    let o = '';
    const railW = 26;
    o += ln(X + railW, 16, 1, c.line, 728);
    o += tx(X + 8, 40, '2026', 9, c.accent, 'middle', 500);
    o += tx(X + 8, 700, '联系', 8, c.grey, 'middle');
    const cx = X + railW + 22, cw = CW - railW - 22;
    o += tx(cx, 52, '年度说明 · 1999 年至今', 9, c.grey, 'start');
    o += tx(cx, 92, '恒昌精工', 34, c.ink, 'start', 600);
    o += ln(cx, 118, cw * 0.42, c.ink, 7, 2) + ln(cx, 134, cw * 0.3, c.ink, 7, 2);
    o += ln(cx, 166, cw, c.ink, 1);
    o += tx(cx, 192, '00 / 概览', 8, c.grey, 'start');
    o += ln(cx, 210, cw * 0.5, c.line, 5) + ln(cx, 226, cw * 0.46, c.line, 5) + ln(cx, 242, cw * 0.48, c.line, 5);
    const kx = cx + cw * 0.58, kw = cw * 0.42;
    for (let i = 0; i < 3; i++) {
      o += ln(kx, 210 + i * 26, kw, c.line, 1);
      o += tx(kx, 206 + i * 26, '·', 8, c.grey, 'start');
      o += ln(kx + kw - 34, 210 + i * 26, 34, c.inkSoft, 5);
    }
    o += tx(cx, 292, '01 / 业务', 8, c.grey, 'start');
    let y = 310;
    for (let i = 0; i < 3; i++) {
      o += ln(cx, y, cw, i === 0 ? c.ink : c.line, 1);
      o += tx(cx, y + 18, '0' + (i + 1), 8, c.accent, 'start');
      o += ln(cx + 22, y + 16, cw * 0.34, c.ink, 8, 2);
      o += ln(cx + 22, y + 30, cw * 0.3, c.line, 4);
      o += img(cx + cw - 78, y + 10, 78, 58, c);
      y += 76;
    }
    o += tx(cx, y + 26, '02 / 大事记', 8, c.grey, 'start');
    let y2 = y + 44;
    for (let i = 0; i < 4; i++) {
      o += ln(cx, y2, cw, c.line, 1);
      o += tx(cx, y2 + 16, ['1999', '2008', '2016', '2023'][i], 8, c.accent, 'start');
      o += ln(cx + 44, y2 + 14, cw * 0.62, c.line, 4);
      y2 += 30;
    }
    o += ln(cx, y2 + 20, cw, c.line, 1);
    for (let i = 0; i < 2; i++) o += img(cx + i * 40, y2 + 34, 26, 26, c);
    return o;
  },
  'company-bento': (c) => {
    const g = 8, top = 62, h1 = 186;
    let o = tx(X, 42, '青禾心理', 14, c.ink, 'start', 600) + tx(X + CW, 42, '业务 · 历程 · 团队 · 联系', 10, c.grey, 'end');
    const w1 = CW * 0.58, x2 = X + w1 + g, w2 = CW - w1 - g;
    o += r(X, top, w1, h1, c.paper2, 14);
    o += ln(X + 18, top + 22, 54, c.accent, 4, 2);
    o += ln(X + 18, top + 44, w1 - 76, c.ink, 16, 3) + ln(X + 18, top + 70, w1 - 130, c.ink, 16, 3);
    o += ln(X + 18, top + 108, w1 - 60, c.line, 5) + ln(X + 18, top + 126, w1 - 110, c.line, 5);
    o += r(x2, top, w2, h1, c.paper2, 14);
    for (let i = 0; i < 2; i++) {
      for (let j = 0; j < 2; j++) {
        o += tx(x2 + 20 + j * (w2 / 2), top + 64 + i * 74, ['12', '400', '8', '5'][i * 2 + j], 26, c.ink, 'start', 600);
        o += ln(x2 + 20 + j * (w2 / 2), top + 76 + i * 74, 40, c.grey, 4);
      }
    }
    let y = top + h1 + g;
    o += r(X, y, CW, 168, c.paper2, 14) + ln(X + 18, y + 20, 40, c.grey, 4);
    for (let i = 0; i < 3; i++) {
      const bx = X + 18 + i * ((CW - 36) / 3);
      o += img(bx, y + 40, (CW - 60) / 3, 84, c);
      o += ln(bx, y + 132, 56, c.ink, 5);
    }
    y += 176;
    const h3 = 756 - y - 20;
    const lw = CW * 0.56;
    o += r(X, y, lw, h3, c.paper2, 14) + ln(X + 18, y + 20, 40, c.grey, 4);
    for (let i = 0; i < 3; i++) o += ln(X + 18, y + 44 + i * 22, 30, c.accent, 4) + ln(X + 58, y + 44 + i * 22, lw - 90, c.line, 4);
    const tx2 = X + lw + g, tw = CW - lw - g;
    o += r(tx2, y, tw, h3, c.paper2, 14);
    for (let i = 0; i < 2; i++) for (let j = 0; j < 2; j++) o += img(tx2 + 12 + j * (tw / 2), y + 14 + i * (h3 / 2), (tw - 36) / 2, (h3 - 42) / 2, c);
    return o;
  },
  'event-poster-type': (c) => {
    let o = tx(X, 40, '青禾心理 · 工作坊', 10, c.grey, 'start', 400, 2) + tx(X + CW, 40, '报名', 11, c.accent, 'end');
    o += ln(X, 52, CW, c.line, 1);
    o += ln(X, 76, CW * 0.86, c.ink, 32, 2) + ln(X, 116, CW * 0.54, c.ink, 32, 2);
    o += `<g transform="rotate(-2.2 300 190)">` + r(X - 60, 172, CW + 120, 28, c.accent, 0) +
      tx(X + 4, 191, '2027.03.20 · 09:30 · 云栖花园', 11, c.paper, 'start', 600, 2) + `</g>`;
    o += img(X, 230, CW, 196, c);
    let y = 452;
    o += ln(X, y, 36, c.accent, 4, 2) + ln(X + 46, y, 116, c.ink, 5);
    y += 26;
    for (let i = 0; i < 4; i++) {
      o += tx(X, y + 7, ['09:30', '10:00', '11:30', '14:00'][i], 10, c.accent, 'start', 400, 1);
      o += ln(X + 58, y, 190 + i * 12, c.ink, 6) + ln(X + CW - 66, y, 66, c.line, 4);
      y += 28;
      o += ln(X, y - 10, CW, c.line, 1);
    }
    y += 8;
    for (let i = 0; i < 3; i++) {
      o += r(X + i * 166, y, 156, 72, c.paper2, 8);
      o += ln(X + i * 166 + 12, y + 14, 40, c.grey, 4);
      o += tx(X + i * 166 + 12, y + 52, ['¥680', '¥880', '¥780'][i], 18, c.accent, 'start', 600);
    }
    return o;
  },
  'product-sticky': (c) => {
    let o = ln(X, 40, 56, c.grey, 4) + ln(X + CW - 70, 40, 70, c.ink, 4) + ln(X, 54, CW, c.line, 1);
    const leftW = 148, rightX = X + leftW + 40, rightW = CW - leftW - 40;
    const y = 80;
    o += ln(X, y, 66, c.accent, 4, 2);
    o += ln(X, y + 16, 128, c.ink, 14, 3) + ln(X, y + 38, 94, c.ink, 14, 3);
    o += tx(X, y + 80, '¥168', 22, c.ink, 'start', 600);
    o += r(X, y + 94, leftW, 34, c.ink, 4);
    let sy = y + 148;
    for (let i = 0; i < 5; i++) {
      o += ln(X, sy, 42, c.grey, 4) + ln(X + leftW - 48, sy, 48, c.line, 4);
      sy += 9;
      o += ln(X, sy, leftW, c.line, 1);
      sy += 15;
    }
    o += img(rightX, y - 8, rightW, 204, c);
    let py = y + 220;
    for (let i = 0; i < 3; i++) {
      o += tx(rightX, py + 8, ['01', '02', '03'][i], 10, c.accent);
      o += ln(rightX + 26, py, rightW * 0.5, c.ink, 7) + ln(rightX + 26, py + 16, rightW * 0.82, c.line, 4) +
        ln(rightX + 26, py + 28, rightW * 0.64, c.line, 4);
      py += 54;
      o += ln(rightX, py - 12, rightW, c.line, 1);
    }
    py += 12;
    o += img(rightX, py, rightW * 0.62, 86, c) + img(rightX + rightW * 0.66, py, rightW * 0.34, 86, c);
    return o;
  },
  'wedding-letter': (c) => {
    let o = tx(W / 2, 52, '致 每一位愿意来的人', 10, c.grey, 'middle', 400, 6);
    o += tx(W / 2, 112, '李明', 38, c.ink, 'middle', 400, 6);
    o += tx(W / 2, 138, '&', 16, c.grey, 'middle', 400, 0);
    o += tx(W / 2, 182, '王悦', 38, c.ink, 'middle', 400, 6);
    o += tx(W / 2, 218, '2027.05.20', 12, c.inkSoft, 'middle', 400, 4);
    o += tx(W / 2, 238, '12:00 · 云栖花园', 11, c.grey, 'middle', 400, 2);
    o += ln(W / 2 - 18, 258, 36, c.ink, 1);
    o += img(X - 56, 278, W - (X - 56) * 2 + 112, 232, c);
    let y = 544;
    o += ln(X + 30, y, CW - 60, c.line, 6) + ln(X + 30, y + 18, CW - 90, c.line, 6) +
      ln(X + 30, y + 36, CW - 140, c.line, 6);
    o += tx(X + CW - 30, y + 66, '李明 · 王悦', 12, c.ink, 'end', 400, 2);
    y += 96;
    const cells = [['天', '186'], ['时', '04'], ['分', '12']];
    for (let i = 0; i < 3; i++) {
      o += tx(W / 2 - 120 + i * 120, y, cells[i][1], 24, c.ink, 'middle', 400, 1);
      o += tx(W / 2 - 120 + i * 120, y + 16, cells[i][0], 10, c.grey, 'middle');
    }
    return o;
  },
  'wedding-quote': (c) => {
    let o = tx(X, 52, '婚礼邀请', 10, c.grey, 'start', 400, 3);
    o += r(X, 62, 40, 2, c.accent);
    o += ln(X, 100, CW * 0.82, c.ink, 22, 2) + ln(X, 134, CW * 0.7, c.ink, 22, 2) + ln(X, 168, CW * 0.5, c.ink, 22, 2);
    o += ln(X, 210, 150, c.line, 4);
    for (let i = 0; i < 4; i++) {
      o += ln(X + 18, 240 + i * 26, 26, c.grey, 4) + ln(X + 66, 240 + i * 26, 150 - i * 14, c.inkSoft, 5);
    }
    o += ln(X + 18, 234, 1, c.line, 118);
    o += img(X + 150, 360, CW - 150, 190, c);
    o += ln(X, 590, 200, c.line, 4) + ln(X, 606, 150, c.line, 4);
    o += ln(X, 700, 90, c.ink, 4) + ln(X + CW - 60, 700, 60, c.grey, 4);
    return o;
  },
  'wedding-map': (c) => {
    let o = tx(X, 56, '婚礼 · 地点指南', 10, c.grey, 'start', 400, 3);
    o += tx(X, 96, '周与 & 沈迟', 24, c.ink, 'start', 400, 2);
    o += ln(X, 112, CW, c.ink, 2);
    o += tx(X, 156, '场地', 9, c.grey, 'start', 400, 2);
    o += tx(X, 198, '西岸美术馆', 26, c.ink, 'start', 600, 0);
    o += tx(X, 220, '一层 中庭', 11, c.accent, 'start', 400, 2);
    o += ln(X, 236, 250, c.line, 5);
    o += pill(X, 252, 96, c, 26);
    o += r(X, 300, CW, 96, c.paper2, 6) + ln(X + 14, 318, 200, c.line, 5) + ln(X + 14, 340, 260, c.line, 5);
    let y = 420;
    for (let i = 0; i < 4; i++) {
      o += ln(X, y, 40, c.ink, 5) + ln(X + 60, y, 70, c.accent, 4) + ln(X + 150, y, 250, c.line, 4);
      y += 12; o += ln(X, y, CW, c.line, 1); y += 26;
    }
    o += img(X, y + 10, CW, 150, c);
    return o;
  },
  'resume-index': (c) => {
    let o = tx(X, 48, '张以宁', 15, c.ink, 'start', 600) + tx(X, 66, '用户运营', 10, c.accent);
    let ry = 100;
    for (let i = 0; i < 6; i++) {
      o += tx(X, ry, ['01', '02', '03', '04', '05', '06'][i], 9, c.grey) + ln(X + 18, ry - 4, 44, c.inkSoft, 5);
      ry += 22;
    }
    o += ln(X + 96, 40, 1, c.line, 480);
    const rx = X + 120, rw = CW - 120;
    o += ln(rx, 48, 200, c.ink, 20, 2) + ln(rx, 78, 100, c.grey, 4);
    let y = 104;
    for (let s = 0; s < 4; s++) {
      o += ln(rx, y, 24, c.accent, 3) + ln(rx + 34, y, 60, c.ink, 5) + ln(rx, y + 8, rw, c.line, 1);
      y += 22;
      for (let i = 0; i < 2; i++) {
        o += ln(rx, y, rw * 0.42, c.ink, 6) + ln(rx + rw - 46, y, 44, c.grey, 4);
        y += 12;
        o += ln(rx, y, rw * 0.72, c.line, 4) + ln(rx, y + 12, rw * 0.6, c.line, 4);
        y += 34;
      }
      y += 4;
    }
    return o;
  },
  'resume-dossier': (c) => {
    let o = r(X, 40, CW, 22, c.ink) + tx(X + 10, 55, '个人档案', 9, c.paper, 'start', 400, 2) +
      tx(X + CW - 10, 55, '2026 版', 9, c.paper, 'end', 400, 1);
    o += tx(X, 96, '邵一凡', 30, c.ink, 'start', 600);
    o += tx(X + CW, 86, '外贸业务员', 10, c.accent, 'end');
    o += tx(X + CW, 100, '135-0000-0000', 9, c.inkSoft, 'end');
    o += ln(X, 112, CW, c.ink, 2);
    const mid = X + CW * 0.46;
    o += ln(mid, 126, 1, c.line, 420);
    let y = 132;
    let ly = 132, ry = 132;
    for (let i = 0; i < 4; i++) {
      o += tx(X, ly, '［概述］', 9, c.accent) + ln(X, ly + 10, 120, c.line, 4) + ln(X, ly + 22, 96, c.line, 4);
      ly += 58;
    }
    for (let i = 0; i < 4; i++) {
      o += tx(mid + 16, ry, '［经历］', 9, c.accent);
      ry += 12;
      o += ln(mid + 16, ry, 110, c.ink, 6) + ln(mid + 160, ry, 40, c.grey, 4);
      ry += 12;
      o += ln(mid + 16, ry, 150, c.line, 4) + ln(mid + 16, ry + 11, 130, c.line, 4) + ln(mid + 16, ry + 22, 100, c.line, 4);
      ry += 46;
    }
    o += ln(X, 600, CW, c.line, 1) + ln(X, 614, 80, c.grey, 4);
    return o;
  },
  'portfolio-index': (c) => {
    const lw = 130;
    let o = `<circle cx="${X + 18}" cy="${70}" r="18" fill="${c.line}"/>`;
    o += ln(X, 100, 60, c.ink, 7) + ln(X, 116, 44, c.accent, 4);
    o += ln(X, 136, lw - 10, c.line, 4) + ln(X, 148, lw - 26, c.line, 4);
    o += ln(X, 172, 62, c.inkSoft, 4) + ln(X, 184, 52, c.line, 4);
    o += ln(X + lw, 40, 1, c.line, 590);
    const rx = X + lw + 26, rw = CW - lw - 26;
    o += ln(rx, 46, 56, c.ink, 5) + ln(rx + rw - 46, 46, 46, c.grey, 4) + ln(rx, 58, rw, c.ink, 1);
    let y = 70;
    for (let i = 0; i < 3; i++) {
      o += tx(rx, y + 10, ['1', '2', '3'][i], 9, c.grey);
      o += img(rx + 18, y, 64, 48, c);
      o += ln(rx + 96, y + 4, rw * 0.52, c.ink, 8) + ln(rx + 96, y + 22, rw * 0.66, c.line, 4) +
        ln(rx + 96, y + 34, rw * 0.5, c.line, 4);
      o += ln(rx + rw - 34, y + 4, 34, c.grey, 4) + ln(rx + rw - 44, y + 16, 44, c.line, 3);
      y += 66;
      o += ln(rx, y - 10, rw, c.line, 1);
    }
    y += 10;
    o += ln(rx, y, 42, c.ink, 5) + ln(rx, y + 12, rw, c.line, 1);
    for (let i = 0; i < 3; i++) o += ln(rx, y + 28 + i * 18, 60, c.ink, 5) + ln(rx + 76, y + 28 + i * 18, rw * 0.5, c.line, 4);
    return o;
  },
  'portfolio-note': (c) => {
    const mx = 96, mw = W - 192;
    let o = ln(mx, 50, 110, c.ink, 16, 2) + ln(mx, 74, 60, c.accent, 4);
    o += ln(mx, 92, mw * 0.9, c.line, 4) + ln(mx, 104, mw * 0.7, c.line, 4);
    o += ln(mx, 118, 120, c.grey, 4) + ln(mx, 128, mw, c.ink, 1);
    let y = 148;
    for (let i = 0; i < 2; i++) {
      o += tx(mx, y + 8, ['2026', '2025'][i], 9, c.grey);
      o += ln(mx + 46, y, mw * 0.62, c.ink, 9) + ln(mx + 46, y + 20, mw * 0.86, c.line, 4) +
        ln(mx + 46, y + 32, mw * 0.72, c.line, 4);
      y += 44;
      if (i === 0) {
        o += img(mx + 46, y, mw * 0.72, 106, c);
        y += 120;
      }
      o += ln(mx, y - 8, mw, c.line, 1);
      y += 12;
    }
    o += ln(mx, y + 4, 54, c.ink, 5) + ln(mx, y + 16, mw, c.line, 1);
    for (let i = 0; i < 2; i++) o += ln(mx, y + 30 + i * 16, 42, c.ink, 5) + ln(mx + 54, y + 30 + i * 16, mw * 0.6, c.line, 4);
    return o;
  }
};

function colors(p) {
  const v = (p && p.values) || {};
  const c = {
    paper: v['--paper'] || '#fbfaf7',
    paper2: v['--paper-2'] || '#f2efe8',
    ink: v['--ink'] || '#15181c',
    inkSoft: v['--ink-soft'] || '#55514a',
    grey: v['--grey'] || '#8b867d',
    line: v['--line'] || '#e2ddd2',
    accent: v['--accent'] || '#2b4c9b'
  };
  if (v['--band']) c.band = v['--band'];
  if (v['--band-ink']) c.bandInk = v['--band-ink'];
  return c;
}

const force = process.argv.includes('--force');
const ids = fs.readdirSync(TPL).filter((d) => fs.existsSync(path.join(TPL, d, 'manifest.json')));
let wrote = 0;

for (const id of ids) {
  const file = path.join(TPL, id, 'thumb.svg');
  if (fs.existsSync(file) && !force) continue;
  const mf = JSON.parse(fs.readFileSync(path.join(TPL, id, 'manifest.json'), 'utf8'));
  const c = colors(mf.palettes && mf.palettes[0]);
  const sketch = SKETCH[id];
  const body = sketch ? sketch(c) : `<text x="50%" y="50%" font-family="sans-serif" font-size="40" fill="${c.ink}" text-anchor="middle">${esc(mf.name || id)}</text>`;

  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">
  <rect width="${W}" height="${H}" fill="${c.paper}"/>
  <rect x="0.5" y="0.5" width="${W - 1}" height="${H - 1}" fill="none" stroke="${c.line}"/>
${body}
  <rect x="0" y="${H - 44}" width="${W}" height="44" fill="${c.paper2}"/>
  <text x="${X}" y="${H - 17}" font-family="sans-serif" font-size="17" font-weight="600" fill="${c.ink}">${esc(mf.name || id)}</text>
  <text x="${W - X}" y="${H - 17}" font-family="monospace" font-size="12" fill="${c.grey}" text-anchor="end">${id}</text>
</svg>
`;
  fs.writeFileSync(file, svg, 'utf8');
  wrote++;
  console.log('写入', path.relative(ROOT, file));
}

console.log(`完成：${wrote} 张缩略图（共 ${ids.length} 个模板）`);
