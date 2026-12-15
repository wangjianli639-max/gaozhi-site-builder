/* 稿纸 · 生成器界面原型逻辑（零依赖）
 * 数据来源：window.__BUILDER__（由 tools/build-prototype.js 内联）
 * 渲染：window.SiteBuilder（engine/render.js）
 */
(function () {
  'use strict';

  var B = window.__BUILDER__;
  var SB = window.SiteBuilder;
  var DRAFT_PREFIX = 'gaozhi-draft-';

  var state = {
    tplId: null,
    draftId: null,
    data: null,
    step: 0,
    wide: false,
    tab: 'form',
    savedAt: null,
    publishUrl: '',
    publishSite: '',
    publishSiteId: ''
  };
  var ctl = {};          // path -> { input, errEl, counterEl, field }
  var previewTimer = 0, saveTimer = 0;

  /* ───────── 基础工具 ───────── */
  function h(tag, props) {
    var el = document.createElement(tag);
    var kids = Array.prototype.slice.call(arguments, 2);
    if (props) {
      Object.keys(props).forEach(function (k) {
        var v = props[k];
        if (v == null || v === false) return;
        if (k === 'class') el.className = v;
        else if (k === 'text') el.textContent = v;
        else if (k === 'html') el.innerHTML = v;
        else if (k.slice(0, 2) === 'on' && typeof v === 'function') el.addEventListener(k.slice(2), v);
        else el.setAttribute(k, v === true ? '' : v);
      });
    }
    kids.forEach(function (c) {
      if (c == null || c === false) return;
      el.appendChild(typeof c === 'string' ? document.createTextNode(c) : c);
    });
    return el;
  }

  function getPath(obj, path) {
    return path.split('.').reduce(function (o, k) { return o == null ? undefined : o[k]; }, obj);
  }

  function setPath(obj, path, value) {
    var ks = path.split('.');
    var cur = obj;
    for (var i = 0; i < ks.length - 1; i++) {
      if (cur[ks[i]] == null || typeof cur[ks[i]] !== 'object') cur[ks[i]] = {};
      cur = cur[ks[i]];
    }
    cur[ks[ks.length - 1]] = value;
  }

  function isEmpty(v) {
    return v === undefined || v === null || v === '' || (Array.isArray(v) && v.length === 0);
  }

  function pad(n) { return String(n).padStart(2, '0'); }

  function clock(d) {
    try {
      return new Intl.DateTimeFormat('zh-CN', { hour: '2-digit', minute: '2-digit', hour12: false }).format(d);
    } catch (e) {
      return pad(d.getHours()) + ':' + pad(d.getMinutes());
    }
  }

  /* 列表里显示「今天 14:02 / 12月9日 20:10 / 2025年12月9日」 */
  function whenText(iso) {
    var d = new Date(iso);
    if (isNaN(d.getTime())) return '时间不明';
    var now = new Date();
    var sameDay = d.getFullYear() === now.getFullYear() && d.getMonth() === now.getMonth() && d.getDate() === now.getDate();
    if (sameDay) return '今天 ' + clock(d);
    if (d.getFullYear() === now.getFullYear()) return (d.getMonth() + 1) + '月' + d.getDate() + '日 ' + clock(d);
    return d.getFullYear() + '年' + (d.getMonth() + 1) + '月' + d.getDate() + '日';
  }

  var ICON_ERR = '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" aria-hidden="true"><circle cx="8" cy="8" r="6.5"/><path d="M8 4.6v4.2M8 11.2v.2"/></svg>';
  var ICON_EXPORT = '<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.5" aria-hidden="true"><path d="M10 13V3.5M6.2 7.2L10 3.5l3.8 3.7M3.5 13.5v2a1.5 1.5 0 001.5 1.5h10a1.5 1.5 0 001.5-1.5v-2"/></svg>';

  /* ───────── 图片：先按版位比例居中裁切，再压到 1600px 以内 ─────────
     manifest 的 slots 里写了每个位置按什么比例显示（cover.photo 3:4、头像 1:1…），
     以前只缩不裁，横图塞进竖位两侧留白；现在按比例裁掉多余部分，中间那块留下。 */
  var MAX_EDGE = 1600;

  function readAsDataURL(file) {
    return new Promise(function (resolve) {
      var r = new FileReader();
      r.onload = function () { resolve(r.result); };
      r.readAsDataURL(file);
    });
  }

  function sizeLabel(bytes) {
    return bytes >= 1024 * 1024 ? (bytes / 1024 / 1024).toFixed(1) + ' MB' : Math.max(1, Math.round(bytes / 1024)) + ' KB';
  }

  /* 字段路径 → manifest 里的版位；story.0.photo → story[].photo */
  function slotFor(path) {
    var t = B.templates[state.tplId];
    var slots = t && t.manifest && t.manifest.slots;
    if (!slots) return null;
    if (slots[path]) return slots[path];
    var generic = String(path).replace(/\.\d+\./g, '[].').replace(/\.\d+$/, '[]');
    return slots[generic] || null;
  }

  /* '3:4' → 0.75；'auto' 或空 → 0（不裁） */
  function ratioOf(slot) {
    var r = slot && slot.ratio;
    if (!r || r === 'auto') return 0;
    var m = /^([\d.]+)\s*:\s*([\d.]+)$/.exec(String(r));
    if (!m) return 0;
    var a = parseFloat(m[1]), b = parseFloat(m[2]);
    return a > 0 && b > 0 ? a / b : 0;
  }

  /* 按目标比例裁矩形；anchor 的 x/y 取 0（左/上）、0.5（中）、1（右/下） */
  function cropRect(w, h, ratio, anchor) {
    var ax = anchor && typeof anchor.x === 'number' ? anchor.x : 0.5;
    var ay = anchor && typeof anchor.y === 'number' ? anchor.y : 0.5;
    if (!ratio) return { sx: 0, sy: 0, sw: w, sh: h };
    var cur = w / h;
    if (Math.abs(cur - ratio) < 0.005) return { sx: 0, sy: 0, sw: w, sh: h };
    if (cur > ratio) {
      var sw = Math.round(h * ratio);
      return { sx: Math.round((w - sw) * ax), sy: 0, sw: sw, sh: h };
    }
    var sh = Math.round(w / ratio);
    return { sx: 0, sy: Math.round((h - sh) * ay), sw: w, sh: sh };
  }

  function cropAxis(w, h, ratio) {
    if (!ratio) return '';
    return (w / h) > ratio ? 'x' : 'y';
  }

  function anchorLabel(axis, v) {
    if (axis === 'x') return v <= 0.01 ? '靠左' : (v >= 0.99 ? '靠右' : '居中');
    return v <= 0.01 ? '靠上' : (v >= 0.99 ? '靠下' : '居中');
  }

  /* 返回 { url, cropped, width, height, pos }；压不动（SVG、动图、已够小）原样返回 */
  function processImage(file, slot, anchor) {
    if (!file || !/^image\//.test(file.type) || /svg|gif/.test(file.type)) {
      return readAsDataURL(file).then(function (url) {
        return { url: url, cropped: false, width: 0, height: 0, pos: '' };
      });
    }
    return new Promise(function (resolve) {
      var url = URL.createObjectURL(file);
      var img = new Image();
      img.onload = function () {
        var w = img.naturalWidth, hh = img.naturalHeight;
        var ratio = ratioOf(slot);
        var crop = cropRect(w, hh, ratio, anchor);
        var ax = cropAxis(w, hh, ratio);
        var big = Math.max(crop.sw, crop.sh);
        var sameRatio = !ratio || Math.abs((w / hh) - ratio) < 0.005;
        var pos = sameRatio ? '' : anchorLabel(ax, ax === 'x' ? (anchor && anchor.x) : (anchor && anchor.y));
        URL.revokeObjectURL(url);
        /* 本来就不用裁、也不用压：保留原文件，别二次编码 */
        if (sameRatio && big <= MAX_EDGE && file.size <= 300 * 1024) {
          readAsDataURL(file).then(function (u) {
            resolve({ url: u, cropped: false, width: w, height: hh, pos: '' });
          });
          return;
        }
        var s = Math.min(1, MAX_EDGE / big);
        var cw = Math.max(1, Math.round(crop.sw * s)), ch = Math.max(1, Math.round(crop.sh * s));
        var c = document.createElement('canvas');
        c.width = cw; c.height = ch;
        var ctx = c.getContext('2d');
        /* PNG 可能带透明通道（logo、图标），转 JPEG 会丢透明，所以统一转 WebP */
        var keepAlpha = file.type !== 'image/jpeg';
        if (!keepAlpha) { ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, cw, ch); }
        ctx.drawImage(img, crop.sx, crop.sy, crop.sw, crop.sh, 0, 0, cw, ch);
        var out = c.toDataURL(keepAlpha ? 'image/webp' : 'image/jpeg', 0.82);
        /* 压完反而更大（很简单的图）就保留原图 */
        if (out.length * 0.75 < file.size) resolve({ url: out, cropped: !sameRatio, width: cw, height: ch, pos: pos });
        else readAsDataURL(file).then(function (u) {
          resolve({ url: u, cropped: false, width: w, height: hh, pos: '' });
        });
      };
      img.onerror = function () {
        URL.revokeObjectURL(url);
        readAsDataURL(file).then(function (u) { resolve({ url: u, cropped: false, width: 0, height: 0 }); });
      };
      img.src = url;
    });
  }

  function shrinkImage(file, slot, anchor) {
    return processImage(file, slot, anchor).then(function (r) { return r.url; });
  }

  function pickImage(file, slot, anchor) {
    return processImage(file, slot, anchor).then(function (r) {
      var before = file.size, after = Math.round(r.url.length * 0.75);
      return {
        dataUrl: r.url, shrunk: after < before * 0.9, before: before, after: after,
        cropped: r.cropped, ratio: (slot && slot.ratio) || '', pos: r.pos || '',
        width: r.width, height: r.height
      };
    });
  }

  function pickToast(r) {
    var bits = [];
    if (r.cropped && r.ratio) bits.push('按 ' + r.ratio + (r.pos && r.pos !== '居中' ? r.pos : '居中') + '裁切');
    if (r.shrunk) bits.push('压缩 ' + sizeLabel(r.before) + ' → ' + sizeLabel(r.after));
    if (bits.length) toast('图片已' + bits.join('，'));
  }

  /* ── 选图后挑取景位置：比例不一致才弹，只给「靠左/中/右」或「靠上/中/下」 ──
     只影响这一次裁切，草稿里存的是裁好的图；原图不保留，想改构图要重新选图。 */
  var cropLast = {};

  function chooseCrop(file, slot, path) {
    var ratio = ratioOf(slot);
    var fallback = (path && cropLast[path]) || { x: 0.5, y: 0.5 };
    if (!ratio || !file || !/^image\//.test(file.type) || /svg|gif/.test(file.type)) return Promise.resolve(fallback);
    return new Promise(function (resolve) {
      var url = URL.createObjectURL(file);
      var img = new Image();
      img.onload = function () {
        var iw = img.naturalWidth, ih = img.naturalHeight;
        if (Math.abs(iw / ih - ratio) < 0.005) { URL.revokeObjectURL(url); resolve({ x: 0.5, y: 0.5 }); return; }
        var axis = cropAxis(iw, ih, ratio);
        var anchor = { x: 0.5, y: 0.5 };
        anchor[axis] = typeof fallback[axis] === 'number' ? fallback[axis] : 0.5;

        var mask = h('div', { class: 'crop-mask' });
        var box = h('div', { class: 'crop-box', role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': 'crop-title' });
        box.appendChild(h('h3', { id: 'crop-title' }, '这张图怎么裁？'));
        box.appendChild(h('p', { class: 'hint' },
          '这个位置按 ' + slot.ratio + ' 显示，原图是 ' + iw + '×' + ih + '，需要裁掉' +
          (axis === 'x' ? '左右' : '上下') + '一部分。选一个取景位置：'));

        var pw = 300, ph = Math.round(pw / ratio);
        if (ph > 380) { ph = 380; pw = Math.round(ph * ratio); }
        var cv = h('canvas', { class: 'crop-canvas', width: pw * 2, height: ph * 2, 'aria-label': '裁切预览' });
        cv.style.width = pw + 'px'; cv.style.height = ph + 'px';
        var cx = cv.getContext('2d');
        function draw() {
          var r = cropRect(iw, ih, ratio, anchor);
          cx.clearRect(0, 0, cv.width, cv.height);
          cx.drawImage(img, r.sx, r.sy, r.sw, r.sh, 0, 0, cv.width, cv.height);
        }
        draw();
        box.appendChild(cv);

        var row = h('div', { class: 'crop-anchors', role: 'group', 'aria-label': '取景位置' });
        var btns = [];
        [0, 0.5, 1].forEach(function (v) {
          var b = h('button', { type: 'button', 'data-a': String(v), class: 'crop-anchor' + (Math.abs(anchor[axis] - v) < 0.01 ? ' is-on' : '') }, anchorLabel(axis, v));
          b.addEventListener('click', function () {
            anchor[axis] = v;
            btns.forEach(function (o) { o.classList.toggle('is-on', o === b); });
            draw();
          });
          btns.push(b); row.appendChild(b);
        });
        box.appendChild(row);

        var cancel = h('button', { type: 'button', class: 'btn btn-quiet' }, '取消');
        var ok = h('button', { type: 'button', class: 'btn btn-primary' }, '用这张');
        box.appendChild(h('div', { class: 'crop-ops' }, cancel, ok));
        mask.appendChild(box);

        function close(result) {
          document.removeEventListener('keydown', onKey);
          if (mask.parentNode) mask.parentNode.removeChild(mask);
          URL.revokeObjectURL(url);
          resolve(result);
        }
        function onKey(e) { if (e.key === 'Escape') close(null); }
        document.addEventListener('keydown', onKey);
        cancel.addEventListener('click', function () { close(null); });
        ok.addEventListener('click', function () { if (path) cropLast[path] = anchor; close(anchor); });
        mask.addEventListener('click', function (e) { if (e.target === mask) close(null); });

        document.body.appendChild(mask);
        btns[Math.abs(anchor[axis]) < 0.01 ? 0 : (Math.abs(anchor[axis] - 1) < 0.01 ? 2 : 1)].focus();
      };
      img.onerror = function () { URL.revokeObjectURL(url); resolve(fallback); };
      img.src = url;
    });
  }

  /* ───────── 校验 ───────── */
  function validateField(f, path) {
    var v = getPath(state.data, path);
    var empty = isEmpty(v);
    if (f.type === 'group' && f.minOne) {
      var any = (f.fields || []).some(function (c) { return !isEmpty(getPath(state.data, path + '.' + c.path)); });
      return any ? '' : '至少填一项：' + f.label;
    }
    if (f.required && empty) return '还差这一项：' + f.label;
    if (empty) return '';
    if (f.type === 'date' && !/^\d{4}-\d{2}-\d{2}$/.test(v)) return '日期请写成 2027-05-20';
    if (f.type === 'time' && !/^\d{2}:\d{2}$/.test(v)) return '时间请写成 17:08';
    if (f.type === 'url' && !/^https?:\/\//.test(v)) return '请填写以 https:// 开头的链接';
    if (f.maxLength && typeof v === 'string') {
      var len = Array.from(v).length;
      if (len > f.maxLength) return '已超出 ' + (len - f.maxLength) + ' 字，建议精简';
    }
    return '';
  }

  /* 收集一个步骤里所有必填叶子字段 */
  function requiredLeaves(f, base) {
    var path = base ? base + '.' + f.path : f.path;
    if (f.type === 'group') {
      var kids = (f.fields || []).reduce(function (acc, c) { return acc.concat(requiredLeaves(c, path)); }, []);
      if (f.minOne) kids.push({ path: path, label: f.label + '（至少填一项）', field: f });
      return kids;
    }
    if (f.type === 'list') {
      var out = [];
      var arr = getPath(state.data, path) || [];
      if (f.required) out.push({ path: path, label: f.label, field: f });
      arr.forEach(function (item, i) {
        (f.fields || []).forEach(function (c) {
          if (c.required) out.push({ path: path + '.' + i + '.' + c.path, label: f.label + '第 ' + (i + 1) + ' 项的' + c.label, field: c });
        });
      });
      return out;
    }
    return f.required ? [{ path: path, label: f.label, field: f }] : [];
  }

  function stepMissing(step) {
    if (step.isBlocks) {
      var out = [];
      customList().forEach(function (it, i) {
        var k = kindDef(kindOf(it));
        if (isEmpty(it && it.title)) {
          out.push({
            path: 'customSections.' + i + '.title',
            label: '第 ' + (i + 1) + ' 块（' + k.name + '）的标题',
            field: BF.title
          });
        }
      });
      return out;
    }
    /* 整段隐藏的区块不再拦导出 */
    if (hiddenIds().indexOf(step.id) !== -1) return [];
    return step.fields.reduce(function (acc, f) { return acc.concat(requiredLeaves(f, '')); }, [])
      .filter(function (x) { return validateField(x.field, x.path) !== ''; });
  }

  /* ───────── 字段渲染 ───────── */
  function showError(path, msg) {
    var c = ctl[path];
    if (!c) return;
    c.errEl.innerHTML = msg ? ICON_ERR + '<span></span>' : '';
    if (msg) c.errEl.querySelector('span').textContent = msg;
    c.errEl.hidden = !msg;
    if (c.input) c.input.setAttribute('aria-invalid', msg ? 'true' : 'false');
  }

  function onValue(path, f, value, immediate) {
    setPath(state.data, path, value);
    showError(path, '');
    schedulePreview();
    scheduleSave();
    if (immediate) showError(path, validateField(f, path));
    refreshRail();
  }

  function fieldEl(f, base) {
    var path = base ? base + '.' + f.path : f.path;
    var id = 'f-' + path.replace(/[^A-Za-z0-9]/g, '-');
    var value = getPath(state.data, path);
    var wrap = h('div', { class: 'field' });
    var labelRow = h('div', { class: 'label-row' },
      h('label', { for: id }, f.label,
        f.required ? h('span', { class: 'req', 'aria-hidden': 'true' }, '＊') : h('span', { class: 'opt' }, '可不填')
      )
    );
    if (f.maxLength && (f.type === 'text' || f.type === 'textarea')) {
      labelRow.appendChild(h('span', { class: 'counter', id: id + '-count' }));
    }
    wrap.appendChild(labelRow);

    var errEl = h('p', { class: 'err', id: id + '-err', hidden: true });
    var input;
    var describedBy = [];

    if (f.type === 'textarea') {
      input = h('textarea', { id: id, rows: 4 });
      input.value = value || '';
      input.addEventListener('input', function () { onValue(path, f, input.value); updateCounter(); });
      input.addEventListener('blur', function () { showError(path, validateField(f, path)); });
    } else if (f.type === 'select') {
      input = h('select', { id: id });
      (f.options || []).forEach(function (o) {
        input.appendChild(h('option', { value: o.value }, o.label));
      });
      input.value = value || (f.options[0] && f.options[0].value) || '';
      input.addEventListener('change', function () { onValue(path, f, input.value); });
    } else if (f.type === 'checkbox') {
      input = h('input', { type: 'checkbox', id: id });
      input.checked = value !== false;
      input.addEventListener('change', function () { onValue(path, f, input.checked); });
      wrap.innerHTML = '';
      wrap.appendChild(h('div', { class: 'check' }, input, h('label', { for: id }, f.label)));
    } else if (f.type === 'tags') {
      input = h('input', { type: 'text', id: id, placeholder: '用顿号分开，例如：喜欢做饭、养猫…' });
      input.value = Array.isArray(value) ? value.join('、') : (value || '');
      input.addEventListener('input', function () {
        var arr = input.value.split(/[、,，;；\n]/).map(function (s) { return s.trim(); }).filter(Boolean);
        onValue(path, f, arr);
      });
      input.addEventListener('blur', function () { showError(path, validateField(f, path)); });
    } else if (f.type === 'image' || f.type === 'video' || f.type === 'audio') {
      var slot = f.type === 'image' ? slotFor(path) : null;
      var slotRatio = ratioOf(slot);
      input = h('input', {
        type: 'file', id: id,
        accept: f.type === 'image' ? 'image/*' : f.type === 'video' ? 'video/*' : 'audio/*'
      });
      var thumb = h('div', { class: 'thumb', role: f.type === 'image' ? 'button' : null, tabindex: f.type === 'image' ? '0' : null });
      var nameEl = h('div', { class: 'name' });
      var chooseBtn = h('button', {
        type: 'button', class: 'btn btn-sm',
        onclick: function () { input.click(); }
      }, value ? '换一个' : (f.type === 'image' ? '选一张图' : '选一个文件'));
      var side = h('div', { class: 'side' }, input,
        h('div', { class: 'side-row' }, chooseBtn,
          value ? h('button', { type: 'button', class: 'btn btn-quiet btn-sm', onclick: function () { onValue(path, f, ''); renderForm(); } }, '移除') : null),
        nameEl
      );
      var mediaBox = h('div', { class: 'media' }, thumb, side);
      wrap.appendChild(mediaBox);
      if (f.type === 'image') wrap.appendChild(h('p', { class: 'hint' },
        '点左边的框，或者把图片直接拖进来，就能换图。' +
        (slotRatio ? '这里按 ' + slot.ratio + ' 显示，选图时可以挑靠上/居中/靠下（横裁时是左/中/右）' +
          (slot.minWidth ? '，建议原图宽 ≥ ' + slot.minWidth + ' 像素' : '') + '。'
          : '这里长宽不限，不会裁切。')));
      if (f.type === 'image') {
        thumb.addEventListener('click', function () { input.click(); });
        thumb.addEventListener('keydown', function (e) {
          if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); input.click(); }
        });
        mediaBox.addEventListener('dragover', function (e) {
          e.preventDefault();
          mediaBox.classList.add('is-drag');
        });
        mediaBox.addEventListener('dragleave', function () { mediaBox.classList.remove('is-drag'); });
        mediaBox.addEventListener('drop', function (e) {
          e.preventDefault();
          mediaBox.classList.remove('is-drag');
          var file = e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0];
          if (!file) return;
          if (!/^image\//.test(file.type)) { toast('拖进来的不是图片文件'); return; }
          chooseCrop(file, slot, path).then(function (anchor) {
            if (!anchor) return;
            pickImage(file, slot, anchor).then(function (r) {
              onValue(path, f, r.dataUrl);
              renderForm();
              pickToast(r);
            });
          });
        });
      }
      if (value) {
        if (f.type === 'image') thumb.appendChild(h('img', { src: resolveMedia(value), alt: '', width: 88, height: 88 }));
        else thumb.appendChild(h('span', { class: 'empty' }, f.type === 'video' ? '视频' : '音频'));
        nameEl.textContent = mediaLabel(value);
      } else {
        thumb.appendChild(h('span', { class: 'empty' }, '未选择'));
        nameEl.textContent = '还没有选择文件';
      }
      input.addEventListener('change', function () {
        var file = input.files && input.files[0];
        if (!file) return;
        var done = function (dataUrl) { onValue(path, f, dataUrl); renderForm(); };
        if (f.type !== 'image') { readAsDataURL(file).then(done); return; }
        chooseCrop(file, slot, path).then(function (anchor) {
          if (!anchor) return;
          pickImage(file, slot, anchor).then(function (r) {
            done(r.dataUrl);
            pickToast(r);
          });
        });
      });
    } else {
      input = h('input', {
        type: f.type === 'date' ? 'date' : f.type === 'time' ? 'time' : f.type === 'url' ? 'url' : 'text',
        id: id
      });
      input.value = value == null ? '' : value;
      input.addEventListener('input', function () { onValue(path, f, input.value); updateCounter(); });
      input.addEventListener('blur', function () { showError(path, validateField(f, path)); });
    }

    if (input) {
      input.setAttribute('name', path);
      if (f.type !== 'checkbox') input.setAttribute('autocomplete', 'off');
      if (f.type === 'url') { input.setAttribute('spellcheck', 'false'); input.setAttribute('inputmode', 'url'); }
    }
    if (input && !wrap.contains(input)) wrap.appendChild(input);
    /* 版位已经写明比例时，不再重复标签里「建议 3:4」这类提示 */
    var skipHint = f.type === 'image' && ratioOf(slotFor(path)) && /\d+(\.\d+)?\s*[:：]\s*\d+/.test(f.hint || '');
    if (f.hint && !skipHint) { wrap.appendChild(h('p', { class: 'hint', id: id + '-hint' })); wrap.lastChild.textContent = f.hint; describedBy.push(id + '-hint'); }
    describedBy.push(id + '-err');
    if (input) input.setAttribute('aria-describedby', describedBy.join(' '));
    wrap.appendChild(errEl);

    ctl[path] = { input: input, errEl: errEl, counterEl: labelRow.querySelector('.counter'), field: f };

    function updateCounter() {
      var c = ctl[path].counterEl;
      if (!c) return;
      var len = Array.from(input.value || '').length;
      c.textContent = len + ' / ' + f.maxLength;
      c.classList.toggle('is-over', len > f.maxLength);
    }
    if (ctl[path].counterEl) updateCounter();

    return wrap;
  }

  function groupEl(f, base) {
    var path = base ? base + '.' + f.path : f.path;
    var fs = h('fieldset', { class: 'group' }, h('legend', null, f.label));
    (f.fields || []).forEach(function (c) { fs.appendChild(fieldEl(c, path)); });
    return fs;
  }

  function listEl(f, base) {
    var path = base ? base + '.' + f.path : f.path;
    var arr = getPath(state.data, path);
    if (!Array.isArray(arr)) { arr = []; setPath(state.data, path, arr); }
    var box = h('div', { class: 'field' },
      h('div', { class: 'label-row' },
        h('span', { class: 't', style: 'font-weight:500' }, f.label,
          f.required ? h('span', { class: 'req', 'aria-hidden': 'true' }, '＊') : h('span', { class: 'opt' }, '可不填'))
      )
    );
    if (!arr.length) box.appendChild(h('div', { class: 'list-empty' }, '还没有内容。点下面的按钮添加第一项。'));
    arr.forEach(function (item, i) {
      var card = h('div', { class: 'item' },
        h('div', { class: 'item-head' },
          h('span', { class: 'item-no' }, pad(i + 1)),
          h('span', { class: 't' }, (f.itemName || f.label)),
          h('span', { class: 'item-ops' },
            h('button', {
              type: 'button', class: 'ib', title: '复制这一项',
              onclick: function () {
                var copy = JSON.parse(JSON.stringify(arr[i]));
                arr.splice(i + 1, 0, copy);
                onValue(path, f, arr);
                renderForm();
                toast('已复制「' + ((f.itemName || f.label) + ' ' + (i + 1)) + '」');
              }
            }, '复制'),
            h('button', {
              type: 'button', class: 'ib is-danger',
              'aria-label': '删除' + f.label + ' ' + (i + 1),
              onclick: function () {
                var removed = arr.splice(i, 1)[0];
                onValue(path, f, arr);
                renderForm();
                toast('已删除' + f.label + '第 ' + (i + 1) + ' 项', function () {
                  var cur = getPath(state.data, path);
                  if (!Array.isArray(cur)) cur = arr;
                  cur.splice(Math.min(i, cur.length), 0, removed);
                  onValue(path, f, cur);
                  renderForm();
                });
              }
            }, '删除')
          )
        )
      );
      (f.fields || []).forEach(function (c) { card.appendChild(fieldEl(c, path + '.' + i)); });
      box.appendChild(card);
    });
    box.appendChild(h('button', {
      type: 'button', class: 'btn list-add',
      onclick: function () {
        var blank = {};
        (f.fields || []).forEach(function (c) { blank[c.path] = c.type === 'tags' ? [] : c.type === 'checkbox' ? true : ''; });
        arr.push(blank);
        onValue(path, f, arr);
        renderForm();
      }
    }, '添加一项'));
    return box;
  }


/* ───────── 页面结构：模板段落开关 + 自己加的内容块 ───────── */
  function ensureBlocks(t) {
    if (!t.hasBlocks) { t.steps = t.steps.concat([blocksStep()]); t.hasBlocks = true; }
    return t;
  }

  function blocksStep() {
    return {
      id: 'blocks', name: '页面结构', required: false, fields: [], isBlocks: true,
      desc: '这一步不填内容，而是决定成品里出现哪几段、怎么收尾，以及上线和备份。'
    };
  }

  /* 只有模板里真的写了「可隐藏」的段落才给开关 */
  function toggleableSections(t) {
    return t.steps.filter(function (s) {
      return !s.isBlocks && t.html.indexOf('derived.hidden.' + s.id) !== -1;
    });
  }

  function hiddenIds() {
    return Array.isArray(state.data.hiddenSections) ? state.data.hiddenSections : [];
  }

  function setHidden(id, hidden) {
    var arr = hiddenIds().slice();
    var i = arr.indexOf(id);
    if (hidden && i < 0) arr.push(id);
    if (!hidden && i >= 0) arr.splice(i, 1);
    state.data.hiddenSections = arr;
    schedulePreview();
    scheduleSave();
    refreshRail();
  }

  /* ── 段落顺序：拖动手柄换位置，顺序随草稿保存 ──
     只有模板里打了 data-sec 的段落能移动（也就是能开关的那些）；
     同一父容器里的段落才能互相换位，跨容器的拖动直接不给放。 */
  function secIds(t) {
    return t.steps.filter(function (s) {
      return !s.isBlocks && t.html.indexOf('data-sec="' + s.id + '"') !== -1;
    }).map(function (s) { return s.id; });
  }

  function sectionOrder(t) {
    var ids = secIds(t);
    var saved = Array.isArray(state.data.sectionOrder) ? state.data.sectionOrder : [];
    var out = saved.filter(function (id) { return ids.indexOf(id) !== -1; });
    ids.forEach(function (id) { if (out.indexOf(id) < 0) out.push(id); });
    return out;
  }

  function moveSection(id, targetId, after) {
    var t = B.templates[state.tplId];
    var order = sectionOrder(t);
    var from = order.indexOf(id);
    if (from < 0 || id === targetId) return;
    order.splice(from, 1);
    var at = order.indexOf(targetId);
    if (at < 0) return;
    order.splice(after ? at + 1 : at, 0, id);
    state.data.sectionOrder = order;
    schedulePreview();
    scheduleSave();
    renderForm();
  }

  function moveSectionStep(id, dir) {
    var t = B.templates[state.tplId];
    var groups = sectionGroups();
    var order = sectionOrder(t).filter(function (x) { return groups[x] === groups[id]; });
    var i = order.indexOf(id);
    var j = i + dir;
    if (i < 0 || j < 0 || j >= order.length) return;
    moveSection(id, order[j], dir > 0);
  }

  function resetSectionOrder() {
    delete state.data.sectionOrder;
    schedulePreview();
    scheduleSave();
    renderForm();
  }

  /* 每个段落挂在哪个父容器下：用「标签名.类名」链做签名，顺序变了签名也不会变 */
  function parentSig(el) {
    var p = [], n = el.parentElement;
    while (n && n.tagName !== 'BODY' && n.tagName !== 'HTML') {
      p.unshift(n.tagName + '.' + String(n.className || '').split(' ')[0]);
      n = n.parentElement;
    }
    return p.join('>');
  }

  function sectionGroups() {
    var t = B.templates[state.tplId];
    var map = {};
    if (!t || t.html.indexOf('data-sec=') < 0) return map;
    var doc;
    try { doc = new DOMParser().parseFromString(buildHtml(), 'text/html'); } catch (e) { return map; }
    Array.prototype.forEach.call(doc.querySelectorAll('[data-sec]'), function (n) {
      map[n.getAttribute('data-sec')] = parentSig(n);
    });
    return map;
  }

  /* 把草稿里的顺序落到渲染结果上：只在同一个父容器内换位置，其余节点不动 */
  function applySectionOrder(html) {
    var order = state.data.sectionOrder;
    if (!Array.isArray(order) || order.length < 2 || html.indexOf('data-sec=') < 0) return html;
    var doc;
    try { doc = new DOMParser().parseFromString(html, 'text/html'); } catch (e) { return html; }
    var groups = {};
    Array.prototype.forEach.call(doc.querySelectorAll('[data-sec]'), function (n) {
      var k = parentSig(n);
      (groups[k] = groups[k] || []).push(n);
    });
    var weight = function (n) {
      var i = order.indexOf(n.getAttribute('data-sec'));
      return i < 0 ? 1e6 : i;
    };
    Object.keys(groups).forEach(function (k) {
      var list = groups[k];
      if (list.length < 2) return;
      var parent = list[0].parentElement;
      if (!parent) return;
      var slots = list.map(function (n) { return Array.prototype.indexOf.call(parent.children, n); })
        .sort(function (a, b) { return a - b; });
      var refs = slots.map(function (i) { return parent.children[i]; });
      var marks = refs.map(function (ref) { var c = doc.createComment('sec'); parent.insertBefore(c, ref); return c; });
      var sorted = list.slice().sort(function (a, b) { return weight(a) - weight(b); });
      sorted.forEach(function (n, i) { parent.insertBefore(n, marks[i]); });
      marks.forEach(function (c) { if (c.parentNode) c.parentNode.removeChild(c); });
    });
    return '<!DOCTYPE html>\n' + doc.documentElement.outerHTML;
  }

  /* ── 分栏 / 数字条 / 时间线：模板只留了一个空壳，内容在这里注入 ──
     前四种块走模板原生排版；这三种模板里没有对应结构，统一用一套通用样式，
     颜色全部读模板自己的 --ink / --line / --accent，深浅底色都能看。 */
  var NEW_KINDS = { columns: 1, stats: 1, timeline: 1 };

  var SB_BLOCK_CSS = [
    '.sb-block .sb-h{margin:0 0 16px;font-size:12px;font-weight:600;letter-spacing:.3em;text-transform:uppercase;color:var(--accent,currentColor)}',
    '.sb-block .sb-lead{margin:0 0 16px;font-size:14.5px;line-height:1.75;opacity:.8}',
    '.sb-block .sb-cols{display:grid;gap:16px 22px;grid-template-columns:repeat(auto-fit,minmax(170px,1fr))}',
    '.sb-block .sb-col{padding-top:10px;border-top:2px solid var(--line,rgba(127,127,127,.28))}',
    '.sb-block .sb-col h3{margin:0;font-size:15px;font-weight:600;letter-spacing:.02em}',
    '.sb-block .sb-col p{margin:6px 0 0;font-size:13.5px;line-height:1.72;opacity:.78}',
    '.sb-block .sb-stats{display:flex;flex-wrap:wrap;gap:20px 44px}',
    '.sb-block .sb-stat b{display:block;font-size:clamp(24px,3.4vw,36px);font-weight:600;letter-spacing:.02em;line-height:1.1}',
    '.sb-block .sb-stat span{display:block;margin-top:6px;font-size:11.5px;letter-spacing:.18em;opacity:.62}',
    '.sb-block .sb-tl{list-style:none;margin:0;padding:0 0 0 20px;border-left:1px solid var(--line,rgba(127,127,127,.32))}',
    '.sb-block .sb-tl li{position:relative;padding:0 0 20px}',
    '.sb-block .sb-tl li:last-child{padding-bottom:0}',
    '.sb-block .sb-tl li::before{content:"";position:absolute;left:-24px;top:7px;width:7px;height:7px;border-radius:50%;background:var(--accent,currentColor)}',
    '.sb-block .sb-tl time{font-size:11.5px;letter-spacing:.16em;opacity:.6}',
    '.sb-block .sb-tl h4{margin:4px 0 0;font-size:15px;font-weight:600}',
    '.sb-block .sb-tl p{margin:4px 0 0;font-size:13.5px;line-height:1.72;opacity:.76}',
    '@media(max-width:640px){.sb-block .sb-cols{grid-template-columns:1fr}}'
  ].join('\n');

  function escHtml(s) {
    return String(s == null ? '' : s).replace(/[&<>"]/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c];
    });
  }

  function parseBlockLines(kind, text) {
    return String(text || '').split(/\r?\n/).map(function (l) { return l.trim(); })
      .filter(Boolean).map(function (line) {
        var p = line.split(/[|｜]/).map(function (x) { return x.trim(); });
        if (kind === 'columns') return { h: p[0] || '', t: p.slice(1).join(' ') };
        if (kind === 'stats') return { v: p[0] || '', l: p.slice(1).join(' ') };
        return { t: p[0] || '', h: p[1] || '', d: p.slice(2).join(' ') };
      });
  }

  function blockHTML(item) {
    var rows = parseBlockLines(item.type, item.lines);
    var out = '';
    if (item.title) out += '<h2 class="sb-h">' + escHtml(item.title) + '</h2>';
    if (item.kicker) out += '<p class="sb-lead">' + escHtml(item.kicker) + '</p>';
    if (item.type === 'columns') {
      out += '<div class="sb-cols">' + rows.map(function (r) {
        return '<div class="sb-col"><h3>' + escHtml(r.h) + '</h3><p>' + escHtml(r.t) + '</p></div>';
      }).join('') + '</div>';
    } else if (item.type === 'stats') {
      out += '<div class="sb-stats">' + rows.map(function (r) {
        return '<div class="sb-stat"><b>' + escHtml(r.v) + '</b><span>' + escHtml(r.l) + '</span></div>';
      }).join('') + '</div>';
    } else {
      out += '<ol class="sb-tl">' + rows.map(function (r) {
        return '<li><time>' + escHtml(r.t) + '</time>' + (r.h ? '<h4>' + escHtml(r.h) + '</h4>' : '') +
          (r.d ? '<p>' + escHtml(r.d) + '</p>' : '') + '</li>';
      }).join('') + '</ol>';
    }
    return out;
  }

  function decorateBlocks(html) {
    var list = Array.isArray(state.data.customSections) ? state.data.customSections : [];
    var need = false;
    for (var i = 0; i < list.length; i++) if (list[i] && NEW_KINDS[list[i].type]) { need = true; break; }
    if (!need || html.indexOf('data-block=') < 0) return html;
    var doc;
    try { doc = new DOMParser().parseFromString(html, 'text/html'); } catch (e) { return html; }
    Array.prototype.forEach.call(doc.querySelectorAll('[data-block]'), function (el) {
      var idx = parseInt(el.getAttribute('data-block'), 10);
      var item = list[idx];
      if (!item || !NEW_KINDS[item.type]) return;
      el.innerHTML = blockHTML(item);
      el.className = (el.className ? el.className + ' ' : '') + 'sb-block';
    });
    return '<!DOCTYPE html>\n' + doc.documentElement.outerHTML;
  }

  function customList() {
    if (!Array.isArray(state.data.customSections)) state.data.customSections = [];
    return state.data.customSections;
  }

  function afterBlocksChange() {
    schedulePreview();
    scheduleSave();
    renderForm();
  }

  function goToStepById(id) {
    var t = B.templates[state.tplId];
    var i = t.steps.findIndex(function (s) { return s.id === id; });
    if (i >= 0) goStep(i);
  }

  /* ── 内容块：七种预设。前四种用模板自己的排版，后三种由界面注入通用排版 ── */
  var BF = {
    title: { path: 'title', label: '标题', type: 'text', required: true },
    kicker: { path: 'kicker', label: '小标题', type: 'text' },
    body: { path: 'body', label: '正文', type: 'textarea', hint: '空一行就是分段，换行会原样保留。' },
    image: { path: 'image', label: '配图', type: 'image' },
    imageAlt: { path: 'imageAlt', label: '配图说明', type: 'text', hint: '读屏软件会念这句；留空也不影响显示。' },
    buttonLabel: { path: 'buttonLabel', label: '按钮文字', type: 'text' },
    buttonUrl: { path: 'buttonUrl', label: '按钮链接', type: 'url', hint: '要写完整，例如 https://example.com' },
    lines: { path: 'lines', label: '内容', type: 'textarea', hint: '一行一条；竖线「｜」用来分隔，空行会被忽略。' }
  };

  var BLOCK_KINDS = [
    { id: 'text', name: '一段文字', desc: '标题加正文，最通用', keys: ['title', 'kicker', 'body'], sample: '例如：当天怎么安排' },
    { id: 'image', name: '图文', desc: '一张横图配一段说明', keys: ['title', 'image', 'imageAlt', 'body'], sample: '例如：场地实拍' },
    { id: 'gallery', name: '图集', desc: '三到六张图并排', keys: ['title', 'images', 'body'], sample: '例如：彩排花絮' },
    { id: 'action', name: '带按钮', desc: '一段话加一个外链', keys: ['title', 'body', 'buttonLabel', 'buttonUrl'], sample: '例如：想要电子请柬' },
    { id: 'columns', name: '分栏', desc: '两三栏并排，每栏一句', keys: ['title', 'kicker', 'lines'], sample: '例如：三种容量怎么选',
      ph: '小标题｜说明\n例如：200ml｜浓缩与茶，一杯刚好\n320ml｜日常主力，卖得最多\n450ml｜一次到位，能撑两小时' },
    { id: 'stats', name: '数字条', desc: '几个关键数字横着排', keys: ['title', 'lines'], sample: '例如：一年做了多少',
      ph: '数值｜标签\n例如：46｜座城市\n9｜年经验\n1200｜个项目' },
    { id: 'timeline', name: '时间线', desc: '按时间竖排，一件事一行', keys: ['title', 'lines'], sample: '例如：这几年做过的事',
      ph: '时间｜标题｜说明\n例如：2021｜开始接单｜第一个品牌客户\n2023｜搬进工作室｜三个人一起干' }
  ];

  function kindOf(item) {
    if (item && item.type) return item.type;
    if (item && Array.isArray(item.images) && item.images.length) return 'gallery';
    if (item && item.image) return 'image';
    if (item && item.buttonLabel) return 'action';
    return 'text';
  }

  function kindDef(id) {
    for (var i = 0; i < BLOCK_KINDS.length; i++) if (BLOCK_KINDS[i].id === id) return BLOCK_KINDS[i];
    return BLOCK_KINDS[0];
  }

  function hasBlocks(t) { return t.html.indexOf('customSections') !== -1; }

  function kindAvailable(t, id) {
    if (!hasBlocks(t)) return false;
    if (id === 'gallery') return t.html.indexOf('{{#each images}}') !== -1;
    if (id === 'action') return t.html.indexOf('buttonLabel') !== -1;
    return true;
  }

  /* 开关：只有模板真的支持隐藏时才出现 */
  function switchEl(on, onChange, label) {
    var b = h('button', {
      type: 'button', class: 'sw' + (on ? ' is-on' : ''), role: 'switch',
      'aria-checked': String(on), 'aria-label': label
    }, h('span', { class: 'knob' }));
    b.addEventListener('click', function () {
      var next = !b.classList.contains('is-on');
      b.classList.toggle('is-on', next);
      b.setAttribute('aria-checked', String(next));
      onChange(next);
    });
    return b;
  }

  function imagesEditor(base) {
    var arr = getPath(state.data, base);
    if (!Array.isArray(arr)) { arr = []; setPath(state.data, base, arr); }
    var box = h('div', { class: 'field' },
      h('div', { class: 'label-row' },
        h('span', { class: 't', style: 'font-weight:500' }, '图片组', h('span', { class: 'opt' }, arr.length ? arr.length + ' 张' : '可不填')))
    );
    if (arr.length) {
      var grid = h('div', { class: 'cs-grid' });
      arr.forEach(function (src, i) {
        grid.appendChild(h('div', { class: 'cs-img' },
          h('img', { src: resolveMedia(src), alt: '', width: 64, height: 64 }),
          h('button', {
            type: 'button', class: 'cs-del', title: '删掉这张',
            onclick: function () { arr.splice(i, 1); setPath(state.data, base, arr); afterBlocksChange(); }
          }, '×')
        ));
      });
      box.appendChild(grid);
    }
    var input = h('input', { type: 'file', accept: 'image/*', multiple: true, id: 'f-' + base.replace(/[^A-Za-z0-9]/g, '-') });
    input.addEventListener('change', function () {
      var files = Array.prototype.slice.call(input.files || []);
      if (!files.length) return;
      Promise.all(files.map(function (f) { return pickImage(f); })).then(function (rs) {
        rs.forEach(function (r) { arr.push(r.dataUrl); });
        setPath(state.data, base, arr);
        afterBlocksChange();
        var saved = rs.reduce(function (a, r) { return a + Math.max(0, r.before - r.after); }, 0);
        if (saved > 0) toast('图片已自动压缩，共省下 ' + sizeLabel(saved));
      });
    });
    box.appendChild(input);
    return box;
  }

  function blockCard(item, i, total) {
    var base = 'customSections.' + i;
    var kind = kindDef(kindOf(item));
    var card = h('div', { class: 'block-card' },
      h('div', { class: 'bc-head' },
        h('span', { class: 'bc-no' }, pad(i + 1)),
        h('span', { class: 'bc-kind' }, kind.name),
        h('span', { class: 'bc-title' }, (item && item.title) || '还没填标题'),
        h('span', { class: 'bc-ops' },
          h('button', { type: 'button', class: 'ib', title: '上移一块', disabled: i === 0 || null, onclick: function () { swapCustom(i, i - 1); } }, '↑'),
          h('button', { type: 'button', class: 'ib', title: '下移一块', disabled: i === total - 1 || null, onclick: function () { swapCustom(i, i + 1); } }, '↓'),
          h('button', { type: 'button', class: 'ib', title: '复制这一块', onclick: function () { duplicateCustom(i); } }, '复制'),
          h('button', { type: 'button', class: 'ib is-danger', title: '删除这一块', onclick: function () { removeCustom(i); } }, '删除')
        )
      )
    );
    kind.keys.forEach(function (k) {
      if (k === 'images') card.appendChild(imagesEditor(base + '.images'));
      else card.appendChild(fieldEl(BF[k], base));
    });
    if (kind.ph) {
      var ta = card.querySelector('textarea[name="' + base + '.lines"]');
      if (ta) { ta.placeholder = kind.ph; ta.rows = 6; }
    }
    return card;
  }

  function swapCustom(a, b) {
    var list = customList();
    if (b < 0 || b >= list.length) return;
    var tmp = list[a]; list[a] = list[b]; list[b] = tmp;
    afterBlocksChange();
  }

  function removeCustom(i) {
    var list = customList();
    var removed = list.splice(i, 1)[0];
    afterBlocksChange();
    toast('已删除第 ' + (i + 1) + ' 块', function () {
      var cur = customList();
      cur.splice(Math.min(i, cur.length), 0, removed);
      afterBlocksChange();
    });
  }

  function duplicateCustom(i) {
    var list = customList();
    list.splice(i + 1, 0, JSON.parse(JSON.stringify(list[i])));
    afterBlocksChange();
    toast('已复制这一块，改改标题就能用');
  }

  function addBlock(kindId) {
    var k = kindDef(kindId);
    customList().push({
      type: kindId, title: '', kicker: '', body: '', image: '', imageAlt: '',
      images: [], buttonLabel: '', buttonUrl: '', lines: ''
    });
    afterBlocksChange();
    var cards = document.querySelectorAll('.block-card');
    var last = cards[cards.length - 1];
    if (last) {
      last.classList.add('is-new');
      last.scrollIntoView({ block: 'center' });
      setTimeout(function () { last.classList.remove('is-new'); }, 1200);
      var inp = last.querySelector('input[name="customSections.' + (customList().length - 1) + '.title"]');
      if (inp) { inp.focus(); inp.placeholder = k.sample; }
    }
  }

  /* ── 自己加的区块 ── */
  function blocksEl(t) {
    var box = h('div', { class: 'blocks' });
    var secs = t.steps.filter(function (s) { return !s.isBlocks; });
    var hidden = hiddenIds();
    var order = sectionOrder(t);
    var groups = sectionGroups();
    var groupCount = {};
    Object.keys(groups).forEach(function (k) { groupCount[groups[k]] = (groupCount[groups[k]] || 0) + 1; });
    var movable = function (id) { return !!groups[id] && groupCount[groups[id]] > 1; };
    var dragId = null;

    /* 一、模板自带的段落 */
    box.appendChild(h('div', { class: 'blk-head' },
      h('h2', null, '模板自带的段落'),
      h('span', { class: 'blk-count' }, secs.length + ' 段')
    ));
    var canMoveAny = secIds(t).length > 0;
    var hint = h('p', { class: 'hint' },
      canMoveAny
        ? '按住左边的手柄上下拖，就能调整段落顺序（同一栏里的段落才能互换）。不想显示的那段，把右边的开关关掉，成品里就没有它，也不用再填它的内容。'
        : '这一套模板没有可调整的段落。不想显示的那段，把右边的开关关掉，成品里就没有它，也不用再填它的内容。');
    box.appendChild(hint);
    if (canMoveAny && Array.isArray(state.data.sectionOrder) && state.data.sectionOrder.length) {
      box.appendChild(h('p', { class: 'o-actions' },
        h('span', null, '顺序已按你的调整保存。'),
        h('button', { type: 'button', class: 'o-reset', onclick: resetSectionOrder }, '恢复模板顺序')
      ));
    }
    var ol = h('ol', { class: 'outline' });

    /* 清单按「换过之后」的次序显示：可动段落占住原来的槽位，槽内按 order 重排 */
    var seq = secs.map(function (s) { return s.id; });
    var groupsById = {};
    seq.forEach(function (id, i) {
      if (!movable(id)) return;
      (groupsById[groups[id]] = groupsById[groups[id]] || []).push(i);
    });
    Object.keys(groupsById).forEach(function (g) {
      var pos = groupsById[g];
      var ids = pos.map(function (i) { return seq[i]; })
        .sort(function (a, b) { return order.indexOf(a) - order.indexOf(b); });
      pos.forEach(function (p, k) { seq[p] = ids[k]; });
    });
    var secById = {};
    secs.forEach(function (s) { secById[s.id] = s; });

    seq.forEach(function (sid, i) {
      var s = secById[sid];
      var canHide = t.html.indexOf('derived.hidden.' + s.id) !== -1;
      var off = hidden.indexOf(s.id) !== -1;
      var miss = stepMissing(s).length;
      var canMove = movable(s.id);
      var li = h('li', { class: 'o-row' + (off ? ' is-off' : '') + (canMove ? ' is-movable' : '') });
      li.setAttribute('data-sec-id', s.id);
      if (canMove) {
        li.setAttribute('draggable', 'true');
        li.appendChild(h('span', { class: 'o-grip', title: '按住拖动换顺序', 'aria-hidden': 'true' }, '⠿'));
      } else {
        li.appendChild(h('span', { class: 'o-grip is-none', 'aria-hidden': 'true' }, '·'));
      }
      li.appendChild(h('span', { class: 'o-no' }, pad(i + 1)));
      li.appendChild(h('button', {
        type: 'button', class: 'o-name',
        onclick: function () { goToStepById(s.id); }
      },
        h('span', { class: 'o-t' }, s.name),
        h('span', { class: 'o-st' }, off ? '已隐藏' : (miss ? '还差 ' + miss + ' 项' : '已填好'))
      ));
      li.appendChild(canHide
        ? switchEl(!off, function (on) { setHidden(s.id, !on); renderForm(); }, (off ? '显示' : '隐藏') + '：' + s.name)
        : h('span', { class: 'o-fixed', title: '这一段是模板的骨架，不能关掉' }, '固定'));

      if (canMove) {
        li.tabIndex = 0;
        li.addEventListener('keydown', function (e) {
          if (!e.altKey) return;
          if (e.key === 'ArrowUp') { e.preventDefault(); moveSectionStep(s.id, -1); }
          else if (e.key === 'ArrowDown') { e.preventDefault(); moveSectionStep(s.id, 1); }
        });
        li.addEventListener('dragstart', function (e) {
          dragId = s.id;
          li.classList.add('is-drag');
          try { e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', s.id); } catch (err) {}
        });
        li.addEventListener('dragend', function () {
          dragId = null;
          li.classList.remove('is-drag');
          Array.prototype.forEach.call(ol.querySelectorAll('.is-over'), function (n) { n.classList.remove('is-over'); });
        });
        li.addEventListener('dragover', function (e) {
          if (!dragId || dragId === s.id) return;
          if (groups[dragId] !== groups[s.id]) return;
          e.preventDefault();
          e.dataTransfer.dropEffect = 'move';
          li.classList.add('is-over');
        });
        li.addEventListener('dragleave', function () { li.classList.remove('is-over'); });
        li.addEventListener('drop', function (e) {
          e.preventDefault();
          li.classList.remove('is-over');
          if (!dragId || dragId === s.id) return;
          if (groups[dragId] !== groups[s.id]) return;
          var r = li.getBoundingClientRect();
          moveSection(dragId, s.id, (e.clientY - r.top) > r.height / 2);
        });
      }
      ol.appendChild(li);
    });
    box.appendChild(ol);

    /* 二、自己加的内容块 */
    var list = customList();
    box.appendChild(h('div', { class: 'blk-head' },
      h('h2', null, '自己加的内容块'),
      h('span', { class: 'blk-count' }, list.length ? list.length + ' 块' : '还没加')
    ));
    if (!hasBlocks(t)) {
      box.appendChild(h('p', { class: 'hint' }, '这套模板没有留出自由内容的位置，只能保留或关掉模板自带的段落。换一套模板就可以加内容块。'));
    } else {
      box.appendChild(h('p', { class: 'hint' }, '加的内容会接在模板段落之后、页脚之前，可以加任意多块。'));
      if (!list.length) {
        box.appendChild(h('div', { class: 'list-empty' }, '还没有加过内容。从下面挑一种开始。'));
      }
      list.forEach(function (item, i) { box.appendChild(blockCard(item, i, list.length)); });

      var pal = h('div', { class: 'palette' });
      BLOCK_KINDS.forEach(function (k) {
        if (!kindAvailable(t, k.id)) return;
        pal.appendChild(h('button', { type: 'button', class: 'pal-item', onclick: function () { addBlock(k.id); } },
          h('b', null, '＋ ' + k.name),
          h('span', null, k.desc)
        ));
      });
      box.appendChild(h('div', { class: 'pal-wrap' },
        h('p', { class: 'pal-label' }, hasBlocks(t) ? '加一块：' : ''),
        pal
      ));
    }

    /* 三、上线与发布（收进一个折叠块，免得这一步太长） */
    box.appendChild(publishEl());
    return box;
  }

  /* ── 上线与发布：网址、一键发布到 Netlify、草稿备份 ── */
  function publishEl() {
    var det = h('details', { class: 'pubbox' },
      h('summary', null,
        h('span', { class: 'pb-t' }, '上线与发布'),
        h('span', { class: 'pb-s' }, '可选：网站地址、一键发布到 Netlify、草稿备份')
      )
    );

    /* 1. 网站地址 */
    det.appendChild(h('h3', { class: 'pb-h' }, '网站地址'));
    det.appendChild(h('p', { class: 'hint' }, '网站上线后把网址填在这里，导出压缩包时会自动把分享图片换成完整地址，发到微信、微博时卡片才带图。还没上线可以先空着。'));
    var urlInput = h('input', { type: 'url', id: 'publish-url', placeholder: 'https://你的网址' });
    urlInput.value = state.publishUrl || '';
    var urlErr = h('p', { class: 'err', id: 'publish-url-err', hidden: true });
    urlInput.addEventListener('input', function () {
      state.publishUrl = urlInput.value.trim();
      var bad = !!state.publishUrl && !cleanBase(state.publishUrl);
      urlErr.hidden = !bad;
      urlErr.textContent = bad ? '这看起来不像网址，写完整一点，例如 https://wedding.pages.dev' : '';
      scheduleSave();
    });
    det.appendChild(h('div', { class: 'field' },
      h('div', { class: 'label-row' },
        h('label', { for: 'publish-url' }, '网站地址', h('span', { class: 'opt' }, '可不填'))),
      urlInput, urlErr));

    /* 2. 一键发布到 Netlify */
    det.appendChild(h('h3', { class: 'pb-h' }, '一键发布到 Netlify'));
    det.appendChild(h('p', { class: 'hint' }, '用自己的令牌把成品直接传上去，成功后自动把网址填进上面的「网站地址」。令牌只存在这台电脑的浏览器里，不会传给任何人。'));
    var tokenInput = h('input', { type: 'password', id: 'netlify-token', placeholder: '粘贴 Netlify 令牌', autocomplete: 'off' });
    tokenInput.value = loadToken();
    var siteInput = h('input', { type: 'text', id: 'netlify-site', placeholder: '例如 li-ming-wedding' });
    siteInput.value = state.publishSite || '';
    var pubStatus = h('p', { class: 'hint', id: 'netlify-status' });
    var ssoWarn = h('p', { class: 'hint', id: 'netlify-sso', hidden: true });
    var pubBtn = h('button', { type: 'button', class: 'btn btn-primary', id: 'netlify-publish' }, '发布到 Netlify');
    var clearBtn = h('button', { type: 'button', class: 'btn btn-quiet' }, '清除令牌');
    pubBtn.addEventListener('click', function () { runPublish(tokenInput, siteInput, pubStatus, pubBtn, ssoWarn); });
    clearBtn.addEventListener('click', function () {
      saveToken('');
      tokenInput.value = '';
      setPubStatus(pubStatus, 'hint', '令牌已清除');
    });
    det.appendChild(h('div', { class: 'field' },
      h('div', { class: 'label-row' },
        h('label', { for: 'netlify-token' }, 'Netlify 令牌', h('span', { class: 'opt' }, '只存在本机'))),
      tokenInput));
    det.appendChild(h('div', { class: 'field' },
      h('div', { class: 'label-row' },
        h('label', { for: 'netlify-site' }, '站点名', h('span', { class: 'opt' }, '小写字母、数字、短横线'))),
      siteInput));
    det.appendChild(h('div', { class: 'pub-row' }, pubBtn, clearBtn));
    det.appendChild(pubStatus);
    det.appendChild(ssoWarn);

    /* 3. 草稿备份 */
    det.appendChild(h('h3', { class: 'pb-h' }, '草稿备份'));
    det.appendChild(h('p', { class: 'hint' }, '把现在填的内容存成一个 JSON 文件，换台电脑或换个浏览器时再导回来，不用重填。'));
    det.appendChild(h('p', { class: 'draft-meta' },
      '当前草稿 ' + (draftSizeText() || '还没存') + ' · 存在' +
      (storeMode === 'idb' ? '浏览器的数据库里（IndexedDB，没有 5 MB 限制）' : '本地存储里（浏览器上限约 4 MB）')));
    var imp = h('input', { type: 'file', accept: 'application/json,.json', id: 'draft-import' });
    imp.addEventListener('change', function () {
      var f = imp.files && imp.files[0];
      if (!f) return;
      var r = new FileReader();
      r.onload = function () {
        try {
          var obj = JSON.parse(r.result);
          var data = obj && obj.data ? obj.data : obj;
          if (!data || typeof data !== 'object') throw new Error('不是稿纸的草稿文件');
          state.data = data;
          renderForm();
          renderPreview();
          scheduleSave();
          toast('草稿已导入，接着改就行');
        } catch (e) {
          toast('这个文件读不出来：' + (e.message || '格式不对'));
        }
      };
      r.readAsText(f);
    });
    det.appendChild(h('div', { class: 'pub-row' },
      h('button', { type: 'button', class: 'btn', onclick: exportDraftJson }, '导出草稿 JSON'),
      h('label', { class: 'btn file-btn', for: 'draft-import' }, '导入草稿 JSON'),
      imp,
      h('button', {
        type: 'button', class: 'btn btn-quiet', title: '只删保存下来的那份，页面上的内容不动',
        onclick: function () { deleteDraft(this); }
      }, '删除这份草稿')
    ));
    return det;
  }

  function exportDraftJson() {
    var payload = { tool: 'gaozhi', template: state.tplId, savedAt: new Date().toISOString(), data: state.data };
    var name = safeName('.json');
    download(new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' }), name);
    toast('草稿已导出：' + name);
  }


  /* ───────── 步骤与表单 ───────── */
  function renderForm() {
    ctl = {};
    var t = B.templates[state.tplId];
    var step = t.steps[state.step];
    var form = document.getElementById('form');
    form.innerHTML = '';
    var pct = Math.round(((state.step + 1) / t.steps.length) * 100);
    form.appendChild(h('div', { class: 'form-head' },
      h('div', { class: 'form-meta' },
        h('span', { class: 'fm-step' }, '第 ' + (state.step + 1) + ' / ' + t.steps.length + ' 步'),
        h('span', { class: 'fm-tpl' }, t.manifest.name)
      ),
      h('h1', { id: 'step-title', tabindex: '-1' }, step.name),
      h('div', { class: 'step-bar', 'aria-hidden': 'true' }, h('i', { style: 'width:' + pct + '%' }))
    ));
    if (step.desc) form.appendChild(h('p', { class: 'form-desc' }, step.desc));
    form.appendChild(h('div', { id: 'summary-slot' }));

    if (step.isBlocks) {
      form.appendChild(blocksEl(t));
    } else {
      step.fields.forEach(function (f) {
        if (f.type === 'group') form.appendChild(groupEl(f, ''));
        else if (f.type === 'list') form.appendChild(listEl(f, ''));
        else form.appendChild(fieldEl(f, ''));
      });
    }

    var nav = h('div', { class: 'form-nav' });
    if (state.step > 0) {
      nav.appendChild(h('button', { type: 'button', class: 'btn', onclick: function () { goStep(state.step - 1); } }, '上一步'));
    }
    nav.appendChild(h('span', { class: 'spacer' }));
    if (state.step < t.steps.length - 1) {
      nav.appendChild(h('button', { type: 'button', class: 'btn btn-primary', onclick: next }, '下一步'));
    } else {
      nav.appendChild(h('button', { type: 'button', class: 'btn', onclick: exportZip }, '导出压缩包'));
      nav.appendChild(h('button', { type: 'button', class: 'btn btn-primary', onclick: exportSite }, '导出网页'));
    }
    form.appendChild(nav);
    refreshRail();
  }

  function renderSummary(missing) {
    var slot = document.getElementById('summary-slot');
    slot.innerHTML = '';
    if (!missing.length) return;
    var box = h('div', { class: 'summary', role: 'alert', tabindex: '-1', id: 'err-summary' },
      h('h2', null, '这一页还差 ' + missing.length + ' 项'),
      h('ul', null, missing.map(function (m) {
        var id = 'f-' + m.path.replace(/[^A-Za-z0-9]/g, '-');
        return h('li', null, h('a', {
          href: '#' + id,
          onclick: function (e) {
            e.preventDefault();
            var el = document.getElementById(id);
            if (el) el.focus();
          }
        }, m.label));
      }))
    );
    slot.appendChild(box);
    missing.forEach(function (m) { showError(m.path, validateField(m.field, m.path)); });
    box.focus();
  }

  function next() {
    var t = B.templates[state.tplId];
    var missing = stepMissing(t.steps[state.step]);
    if (missing.length) { renderSummary(missing); return; }
    goStep(state.step + 1);
  }

  function goStep(i) {
    state.step = i;
    renderForm();
    renderPreview();
    syncUrl();
    var title = document.getElementById('step-title');
    if (title) title.focus();
    var form = document.getElementById('form');
    if (form) form.scrollTop = 0;
    window.scrollTo(0, 0);
  }

  /* ───────── 步骤条 ───────── */
  function renderRail() {
    var t = B.templates[state.tplId];
    var list = document.getElementById('step-list');
    list.innerHTML = '';
    t.steps.forEach(function (s, i) {
      var missing = stepMissing(s);
      var btn = h('button', {
        type: 'button', class: 'step-btn' + (missing.length ? ' is-todo' : ' is-done'),
        title: s.name,
        'aria-current': i === state.step ? 'step' : null,
        onclick: function () { goStep(i); }
      },
        h('span', { class: 'no' }, missing.length ? String(i + 1) : '✓'),
        h('span', { class: 'nm' }, s.name),
        h('span', { class: 'tag' }, missing.length ? '还差 ' + missing.length + ' 项' : '已完成')
      );
      list.appendChild(h('li', null, btn));
    });
    var foot = document.getElementById('rail-foot');
    if (foot) {
      var total = t.steps.reduce(function (a, s) { return a + stepMissing(s).length; }, 0);
      foot.innerHTML = '';
      foot.appendChild(h('div', null, total ? '全部完成还差 ' : '必填内容已齐，'));
      foot.appendChild(h('b', null, total ? total + ' 项' : '可以导出'));
    }
  }

  function refreshRail() { if (document.getElementById('step-list')) renderRail(); }

  /* ───────── 样张预览 ───────── */
  function paletteOf(t, data) {
    var want = data.theme && data.theme.palette;
    return (t.manifest.palettes || []).find(function (p) { return p.id === want; }) || (t.manifest.palettes || [])[0];
  }

  /* 示例媒体在生成器里只存一份：数据里写 media:路径，用到时才换成真正的图片 */
  function resolveMedia(node) {
    if (typeof node === 'string') {
      if (node.indexOf('media:') === 0) return (window.__MEDIA__ && window.__MEDIA__[node.slice(6)]) || node;
      return node;
    }
    if (Array.isArray(node)) return node.map(resolveMedia);
    if (node && typeof node === 'object') {
      var out = {};
      Object.keys(node).forEach(function (k) { out[k] = resolveMedia(node[k]); });
      return out;
    }
    return node;
  }

  function mediaLabel(v) {
    if (typeof v !== 'string') return '';
    if (v.indexOf('media:') === 0) return v.slice(6).split('/').pop();
    if (v.indexOf('data:') === 0) return '已选文件（' + Math.round(v.length / 1024) + ' KB）';
    return v.length > 60 ? '已选文件（' + Math.round(v.length / 1024) + ' KB）' : v;
  }

  function buildHtml() {
    var t = B.templates[state.tplId];
    var d = SB.derive(resolveMedia(state.data));
    var html = SB.render(t.html, d);
    var p = paletteOf(t, d);
    var override = p ? '<style id="theme-override">:root{' + Object.keys(p.values).map(function (k) { return k + ':' + p.values[k]; }).join(';') + '}</style>' : '';
    /* 注意：源码里不能出现脚本结束标签的字面量，否则内联进 HTML 时会提前结束脚本块 */
    var CLOSE = '<' + '/script>';
    var out = html
      .replace('<link rel="stylesheet" href="assets/runtime.css">', '<style>' + B.runtimeCss + '</style>')
      .replace('<link rel="stylesheet" href="assets/theme.css">', '<style>' + t.css + '\n' + SB_BLOCK_CSS + '</style>')
      .replace('</head>', override + '</head>')
      .replace('<script src="assets/runtime.js">' + CLOSE, '<script>' + B.runtimeJs + CLOSE);
    return decorateBlocks(applySectionOrder(out));
  }

  /* 宽屏预览：页面按 1100 像素宽渲染（外框 1124），再整体缩放到预览区放得下 */
  var MONITOR_W = 1124, MONITOR_H = 794;
  var PHONE_W = 395, PHONE_H = 687;   // 375×667 加上 10px 外框

  function fitMonitor() {
    var stage = document.getElementById('stage');
    var fit = document.getElementById('fit');
    var mon = document.getElementById('monitor');
    if (!stage || !fit || !mon) return;
    var avail = stage.clientWidth || 0;
    var boxW = state.wide ? MONITOR_W : PHONE_W;
    var boxH = state.wide ? MONITOR_H : PHONE_H;
    var k = avail > 0 ? Math.min(1, avail / boxW) : 1;
    if (k >= 1) {
      mon.style.transform = '';
      mon.style.transformOrigin = '';
      mon.style.width = '';
      fit.style.width = '';
      fit.style.height = '';
      fit.style.display = '';
      fit.style.overflow = '';
      return;
    }
    /* 预览区放不下就整体等比缩小——手机外框也要缩，否则宽度被压窄、高度不变，
       里面按 200 多像素排版，就不是 375 的样张了（助手栏占位时尤其明显） */
    mon.style.width = boxW + 'px';
    mon.style.transformOrigin = 'top left';
    mon.style.transform = 'scale(' + k + ')';
    fit.style.display = 'block';
    fit.style.overflow = 'hidden';
    fit.style.width = Math.round(boxW * k) + 'px';
    fit.style.height = Math.round(boxH * k) + 'px';
  }

  function renderPreview() {
    var frame = document.getElementById('frame');
    if (!frame || !state.tplId) return;
    frame.srcdoc = buildHtml();
    fitMonitor();
    var t = B.templates[state.tplId];
    var foot = document.getElementById('preview-foot');
    if (foot) {
      foot.textContent = (state.wide ? '宽屏 1100 · 已缩放到预览区 · 左边留着窄表单，可以边改边看' : '手机 375 × 667 · 改完自动刷新') + ' · ' + t.manifest.name;
    }
    var addr = document.getElementById('addr');
    if (addr) addr.textContent = (state.data && state.data.siteTitle) || t.manifest.name;
  }

  function schedulePreview() {
    clearTimeout(previewTimer);
    previewTimer = setTimeout(renderPreview, 200);
  }


/* ───────── 草稿：IndexedDB 优先，退回 localStorage，并且盯住配额 ─────────
     file:// 打开时 Chrome 会把 IndexedDB 挂起（永远不回调），localStorage 又只有约 4M 字符。
     所以这里挑能用的存储，超限时先把图片压小，实在放不下就明说哪几张没存进去。 */
  var drafts = {};          // 模板 id -> 草稿对象（内存里一直有一份，读是同步的）
  var storeMode = 'local';  // 'idb' | 'local'
  var idb = null;
  var QUOTA = 3.6 * 1024 * 1024;
  var draftWarn = '';

  function draftKey() { return DRAFT_PREFIX + state.tplId; }

  function probeIdb() {
    if (!window.indexedDB || location.protocol === 'file:') return Promise.resolve(null);
    if (/[?&]store=local/.test(location.search)) return Promise.resolve(null);   // 调试用：强制走 localStorage
    return new Promise(function (resolve) {
      var done = false;
      var timer = setTimeout(function () { if (!done) { done = true; resolve(null); } }, 800);
      var req;
      try { req = indexedDB.open('gaozhi', 1); } catch (e) { clearTimeout(timer); return resolve(null); }
      req.onupgradeneeded = function () { req.result.createObjectStore('drafts', { keyPath: 'id' }); };
      req.onerror = function () { if (done) return; done = true; clearTimeout(timer); resolve(null); };
      req.onsuccess = function () {
        if (done) { try { req.result.close(); } catch (e) {} return; }
        done = true; clearTimeout(timer); resolve(req.result);
      };
    });
  }

  function idbAll(db) {
    if (!db) return Promise.resolve([]);
    return new Promise(function (resolve) {
      var out = [];
      try {
        var req = db.transaction('drafts', 'readonly').objectStore('drafts').openCursor();
        req.onsuccess = function () {
          var c = req.result;
          if (c) { out.push(c.value); c.continue(); } else { resolve(out); }
        };
        req.onerror = function () { resolve(out); };
      } catch (e) { resolve(out); }
    });
  }

  function idbPut(db, row) {
    try { db.transaction('drafts', 'readwrite').objectStore('drafts').put(row); }
    catch (e) { /* 内存里还有一份，先不管 */ }
  }

  function idbDel(db, id) {
    try { db.transaction('drafts', 'readwrite').objectStore('drafts').delete(id); } catch (e) {}
  }

  /* 老格式：一份模板一份草稿，id 就是模板 id；新格式：id 是独立草稿 id，tpl 记模板 */
  function normalizeDraft(row, fallbackId) {
    if (!row || typeof row !== 'object' || !row.data) return null;
    if (!row.tpl) {
      row.tpl = row.id || fallbackId || '';
      row.id = 'd_' + row.tpl;
    }
    if (!row.tpl) return null;
    if (!row.id) row.id = 'd_' + row.tpl;
    if (!row.name && row.data && row.data.siteTitle) row.name = String(row.data.siteTitle);
    if (!row.savedAt) row.savedAt = new Date(0).toISOString();
    return row;
  }

  /* 老版本存在 localStorage 里的草稿：读进内存；能用 IDB 就顺手搬过去 */
  function readLocalDrafts() {
    var keys = [];
    try {
      for (var i = 0; i < localStorage.length; i++) {
        var k = localStorage.key(i);
        if (k && k.indexOf(DRAFT_PREFIX) === 0) keys.push(k);
      }
    } catch (e) { return; }
    keys.forEach(function (k) {
      var row;
      try { row = JSON.parse(localStorage.getItem(k)); } catch (e) { return; }
      var d = normalizeDraft(row, k.slice(DRAFT_PREFIX.length));
      if (!d) return;
      drafts[d.id] = d;
      if (storeMode === 'idb' && idb) {
        idbPut(idb, d);
        try { localStorage.removeItem(k); } catch (e) {}
      } else if (k !== DRAFT_PREFIX + d.id) {
        try {
          localStorage.setItem(DRAFT_PREFIX + d.id, JSON.stringify(d));
          localStorage.removeItem(k);
        } catch (e) {}
      }
    });
  }

  function bootStorage() {
    return probeIdb().then(function (db) {
      if (db) { idb = db; storeMode = 'idb'; }
      return idbAll(db);
    }).catch(function () { return []; })
      .then(function (rows) {
        (rows || []).forEach(function (r) {
          var oldId = r && r.id;
          var d = normalizeDraft(r, oldId);
          if (!d) return;
          drafts[d.id] = d;
          if (storeMode === 'idb' && idb && oldId !== d.id) { idbPut(idb, d); idbDel(idb, oldId); }
        });
        readLocalDrafts();
      });
  }

  function draftsOf(tplId) {
    return Object.keys(drafts).map(function (k) { return drafts[k]; })
      .filter(function (r) { return r && r.tpl === tplId; })
      .sort(function (a, b) { return new Date(b.savedAt) - new Date(a.savedAt); });
  }

  function loadDraft(tplId) { return draftsOf(tplId)[0] || null; }

  function allDrafts() {
    return Object.keys(drafts).map(function (k) { return drafts[k]; })
      .filter(function (r) { return r && r.tpl && B.templates[r.tpl]; })
      .sort(function (a, b) { return new Date(b.savedAt) - new Date(a.savedAt); });
  }

  function newDraftId(tplId) {
    return 'd_' + tplId + '_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 5);
  }

  function setStatus(text) {
    var el = document.getElementById('status');
    if (!el) return;
    el.innerHTML = '';
    el.appendChild(h('b', null, text));
  }

  function draftName() {
    var s = state.data && String(state.data.siteTitle || '').trim();
    if (s) return s;
    var t = state.tplId && B.templates[state.tplId];
    return t ? t.manifest.name : '未命名';
  }

  function draftRow() {
    return {
      id: state.draftId,
      tpl: state.tplId,
      name: draftName(),
      data: state.data,
      step: state.step,
      savedAt: (state.savedAt || new Date()).toISOString(),
      publishUrl: state.publishUrl,
      publishSite: state.publishSite,
      publishSiteId: state.publishSiteId
    };
  }

  /* ── 草稿超限时：先重压图片，再不行就只存文字 ── */
  function isDataImage(v) { return typeof v === 'string' && v.indexOf('data:image/') === 0; }

  function reencode(dataUrl, maxEdge, q) {
    return new Promise(function (resolve) {
      var img = new Image();
      img.onload = function () {
        try {
          var s = Math.min(1, maxEdge / Math.max(img.naturalWidth, img.naturalHeight));
          var c = document.createElement('canvas');
          c.width = Math.max(1, Math.round(img.naturalWidth * s));
          c.height = Math.max(1, Math.round(img.naturalHeight * s));
          c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
          var out = c.toDataURL('image/jpeg', q);
          resolve(out.length < dataUrl.length ? out : dataUrl);
        } catch (e) { resolve(dataUrl); }
      };
      img.onerror = function () { resolve(dataUrl); };
      img.src = dataUrl;
    });
  }

  function eachImage(data, fn, minLen) {
    var floor = minLen == null ? 120000 : minLen;
    var jobs = [];
    (function walk(node) {
      if (!node || typeof node !== 'object') return;
      Object.keys(node).forEach(function (k) {
        var v = node[k];
        if (isDataImage(v) && v.length > floor) jobs.push([node, k]);
        else if (v && typeof v === 'object') walk(v);
      });
    })(data);
    return jobs.reduce(function (p, pair) {
      return p.then(function () { return fn(pair[0], pair[1]); });
    }, Promise.resolve()).then(function () { return jobs.length; });
  }

  function shrinkData(data, maxEdge, q) {
    return eachImage(data, function (holder, key) {
      return reencode(holder[key], maxEdge, q).then(function (out) { holder[key] = out; });
    });
  }

  /* 兜底：把所有内嵌图片从草稿里摘掉（图片留在页面上，只是不进草稿）。
     这里不用 eachImage 的阈值，逐个字符串看，改一个算一个。 */
  function stripImages(data) {
    var n = 0;
    (function walk(node) {
      if (!node || typeof node !== 'object') return;
      Object.keys(node).forEach(function (k) {
        var v = node[k];
        if (typeof v === 'string') {
          if (v.length > 40 && v.indexOf('data:') === 0) { node[k] = ''; n++; }
        } else if (v && typeof v === 'object') walk(v);
      });
    })(data);
    return n;
  }

  function commitDraft(row, text, warn) {
    draftWarn = warn || '';
    var ok = true;
    if (storeMode === 'idb' && idb) {
      idbPut(idb, row);
    } else {
      try { localStorage.setItem(DRAFT_PREFIX + row.id, text); }
      catch (e) {
        ok = false;
        draftWarn = '浏览器已经存不下了（本地存储约 4 MB），这份草稿没保存。先「导出草稿 JSON」留个备份。';
      }
    }
    state.savedAt = new Date(row.savedAt);
    setStatus(ok ? ('草稿已保存 ' + clock(state.savedAt) + (warn ? ' · ' + warn : '')) : draftWarn);
    showDraftWarn();
  }

  /* 改动频繁时不要每敲一个字就落盘：攒 400ms 再写 */
  var saveTimer = 0;
  function scheduleSave() {
    clearTimeout(saveTimer);
    saveTimer = setTimeout(function () { saveTimer = 0; saveDraftNow(); }, 400);
  }

  function saveDraftNow() {
    if (!state.tplId) return;
    if (!state.draftId) state.draftId = newDraftId(state.tplId);
    state.savedAt = new Date();
    var row = draftRow();
    drafts[state.draftId] = row;
    var text = JSON.stringify(row);
    if (text.length <= QUOTA) { commitDraft(row, text, ''); return; }

    setStatus('草稿有点大（' + mb(text.length) + '），正在压一压图片…');
    shrinkData(row.data, 1100, 0.7).then(function () {
      var t1 = JSON.stringify(row);
      if (t1.length <= QUOTA) { commitDraft(row, t1, '原图已自动压缩后保存'); return; }
      return shrinkData(row.data, 760, 0.6).then(function () {
        var t2 = JSON.stringify(row);
        if (t2.length <= QUOTA) { commitDraft(row, t2, '图片已大幅压缩后保存'); return; }
        var n = stripImages(row.data);
        var t3 = JSON.stringify(row);
        commitDraft(row, t3, n
          ? ('草稿太大，' + n + ' 张图没能存进去（关掉页面后要重新选）')
          : '草稿偏大，可能存不下，建议先导出 JSON 备份');
      });
    });
  }

  function mb(n) { return (n / 1024 / 1024).toFixed(1) + ' MB'; }
  /* 草稿多半只有几十 KB，别显示成「0.0 MB」 */
  function sizeText(n) { return n < 1024 * 1024 ? Math.max(1, Math.round(n / 1024)) + ' KB' : mb(n); }

  function showDraftWarn() {
    var el = document.getElementById('draft-warn');
    if (!draftWarn) { if (el) el.remove(); return; }
    if (!el) {
      el = h('div', { class: 'draft-warn', id: 'draft-warn', role: 'status' },
        h('span', { class: 'dw-t' }),
        h('button', {
          type: 'button', class: 'dw-x', 'aria-label': '关掉这条提示',
          onclick: function () { el.remove(); }
        }, '×'));
      document.body.appendChild(el);
    }
    el.querySelector('.dw-t').textContent = draftWarn;
  }

  function draftSizeText() {
    var row = state.draftId && drafts[state.draftId];
    if (!row) return '';
    return sizeText(JSON.stringify(row).length);
  }

  function deleteDraftById(id) {
    delete drafts[id];
    try { localStorage.removeItem(DRAFT_PREFIX + id); } catch (e) {}
    if (idb) idbDel(idb, id);
  }

  function deleteDraft(btn) {
    if (btn.getAttribute('data-armed') !== '1') {
      btn.setAttribute('data-armed', '1');
      btn.textContent = '再点一次就删';
      setTimeout(function () {
        if (!btn.isConnected) return;
        btn.removeAttribute('data-armed');
        btn.textContent = '删除这份草稿';
      }, 4000);
      return;
    }
    deleteDraftById(state.draftId);
    state.draftId = null;
    btn.removeAttribute('data-armed');
    btn.textContent = '删除这份草稿';
    setStatus('这份草稿已删除');
    toast('草稿删了，页面上正在编辑的内容还在；再改一下会重新存一份');
  }


  /* ───────── 导出 ───────── */
  function safeName(ext) {
    return (state.data.siteTitle || '我的网页').replace(/[\\/:*?"<>|]/g, '') + ext;
  }

  function download(blob, name) {
    var a = h('a', { href: URL.createObjectURL(blob), download: name });
    document.body.appendChild(a);
    a.click();
    setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
  }

  /* 必填没填完就跳到缺的那一步；返回 false 表示先别导出 */
  function guardRequired() {
    var t = B.templates[state.tplId];
    var allMissing = [];
    t.steps.forEach(function (s, i) {
      stepMissing(s).forEach(function (m) { allMissing.push({ m: m, i: i }); });
    });
    if (!allMissing.length) return true;
    goStep(allMissing[0].i);
    renderSummary(stepMissing(t.steps[allMissing[0].i]));
    toast('还差 ' + allMissing.length + ' 项必填内容');
    return false;
  }

  function exportSite() {
    if (!guardRequired()) return;
    var name = safeName('.html');
    download(new Blob([buildHtml()], { type: 'text/html;charset=utf-8' }), name);
    toast('网页已导出：' + name);
  }

  /* 网站地址：空 → ''；不像网址 → null；正常 → 去掉结尾斜杠的完整地址 */
  function cleanBase(u) {
    var s = (u || '').trim();
    if (!s) return '';
    if (!/^https?:\/\//i.test(s)) s = 'https://' + s;
    if (!/^https?:\/\/[^\s/]+\.[^\s/]+/i.test(s)) return null;
    return s.replace(/\/+$/, '');
  }

  /* 成品文件夹：index.html + assets/ + photos/，图片从内嵌数据换成真实文件 */
  function siteFiles() {
    var t = B.templates[state.tplId];
    var d = SB.derive(resolveMedia(state.data));
    var html = decorateBlocks(applySectionOrder(SB.render(t.html, d)));
    var p = paletteOf(t, d);
    var themeCss = t.css + '\n' + SB_BLOCK_CSS + (p ? '\n:root{' + Object.keys(p.values).map(function (k) { return k + ':' + p.values[k]; }).join(';') + '}\n' : '');
    var files = [
      { name: 'index.html', data: html },
      { name: 'assets/runtime.css', data: B.runtimeCss },
      { name: 'assets/theme.css', data: themeCss },
      { name: 'assets/runtime.js', data: B.runtimeJs }
    ];
    var seen = {}, n = 0;
    files[0].data = html.replace(/(src|content)="data:(image|video|audio)\/([a-z0-9+.-]+);base64,([^"]+)"/gi, function (m, attr, kind, sub, b64) {
      var ext = sub === 'svg+xml' ? 'svg' : (sub === 'jpeg' ? 'jpg' : sub);
      var dir = kind === 'image' ? 'photos' : 'media';
      var key = b64.length + ':' + b64.slice(0, 48) + b64.slice(-48);
      if (!seen[key]) {
        seen[key] = dir + '/' + (kind === 'image' ? 'img-' : 'file-') + (++n) + '.' + ext;
        var bin = atob(b64);
        var bytes = new Uint8Array(bin.length);
        for (var i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
        files.push({ name: seen[key], data: bytes });
      }
      return attr + '="' + seen[key] + '"';
    });

    /* 填了网站地址：把分享图片换成完整网址，社交平台才读得到 */
    var base = cleanBase(state.publishUrl);
    if (base) {
      files[0].data = files[0].data.replace(/(<meta[^>]+(?:property|name)="(?:og:image|twitter:image)"[^>]+content=")([^"]+)(")/gi, function (m, head, url, tail) {
        return /^https?:\/\//i.test(url) ? m : head + base + '/' + url.replace(/^\.?\//, '') + tail;
      });
    }
    return files;
  }

  /* 分享缩略图的两类常见问题：没设、设成了 SVG（社交平台读不到） */
  function shareImageProblem() {
    var raw = (state.data.share && state.data.share.image) || '';
    if (!raw) return '还没设分享缩略图，卡片不会带图';
    if (/svg/i.test(raw)) return '分享缩略图是 SVG，微信等平台读不到，建议换成 JPG 或 PNG';
    return '';
  }

  function exportZip() {
    if (!guardRequired()) return;
    var name = safeName('.zip');
    download(new Blob([SBZip.create(siteFiles())], { type: 'application/zip' }), name);
    var base = cleanBase(state.publishUrl);
    var notes = [base ? '分享图片已按网站地址补全'
      : (state.publishUrl ? '网站地址看起来不对，分享图片没补全' : '还没填网站地址，分享卡片可能不带图')];
    var warn = shareImageProblem();
    if (warn) notes.push(warn);
    toast('压缩包已导出：' + name + '，解压后把整个文件夹上传就行。' + notes.join('；'));
  }

  /* ───────── 发布到 Netlify（每个人用自己的令牌，程序里不存任何别人的密钥） ───────── */
  var TOKEN_KEY = 'gaozhi-netlify-token';

  function loadToken() {
    try { return localStorage.getItem(TOKEN_KEY) || ''; } catch (e) { return ''; }
  }

  function saveToken(v) {
    try {
      if (v) localStorage.setItem(TOKEN_KEY, v);
      else localStorage.removeItem(TOKEN_KEY);
    } catch (e) { /* 浏览器禁止本地存储就不存 */ }
  }

  /* 默认走 Netlify 官方接口；自建代理或本地联调时在网址后面加 ?publish_api=接口地址 */
  function publishApiBase() {
    var q = /[?&]publish_api=([^&]+)/.exec(location.search || '');
    if (q) return decodeURIComponent(q[1]);
    return (typeof window !== 'undefined' && window.SB_PUBLISH_API) || 'https://api.netlify.com';
  }

  function publishErrorMessage(res, body) {
    if (res.status === 401 || res.status === 403) return '令牌无效或已过期，去 Netlify 重新生成一个';
    if (res.status === 422) return '这个站点名已经被占用，换一个名字';
    return (body && (body.message || body.error)) || ('接口返回 ' + res.status);
  }

  function publishApi(path, opts) {
    return fetch(publishApiBase() + path, opts).then(function (res) {
      return res.text().then(function (text) {
        var body = null;
        try { body = text ? JSON.parse(text) : null; } catch (e) { body = null; }
        if (!res.ok) {
          var err = new Error(publishErrorMessage(res, body));
          err.status = res.status;
          throw err;
        }
        return body;
      });
    });
  }

  function fileBytes(file) {
    return file.data instanceof Uint8Array ? file.data : new TextEncoder().encode(String(file.data));
  }

  /* 建站点（已有就复用）→ 报每个文件的 SHA-1 → 上传平台缺的 → 等生效
     注意：接口返回的 required 是「缺少的 SHA-1」，不是文件名（2026-12 文档）；
     同内容只传一次，上传时路径用不带前导斜杠的文件名。 */
  function netlifyPublish(token, siteName, onProgress, siteId) {
    var auth = { Authorization: 'Bearer ' + token };
    var site = null, deploy = null;

    function ensureSite() {
      if (siteId) {
        onProgress('正在连接已有站点…');
        return publishApi('/api/v1/sites/' + siteId, { headers: { Authorization: auth.Authorization } })
          .then(function (s) { site = s; })
          .catch(function (e) {
            if (e.status !== 404) throw e;      /* 站点被删了，就重新建一个 */
            siteId = null;
            return ensureSite();
          });
      }
      onProgress('正在创建站点…');
      return publishApi('/api/v1/sites', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: auth.Authorization },
        body: JSON.stringify({ name: siteName })
      }).then(function (s) { site = s; })
        .catch(function (e) {
          /* 名字被自己用过（换了浏览器、草稿里没记住站点 id）：查回来接着用 */
          if (e.status !== 422) throw e;
          return publishApi('/api/v1/sites?name=' + encodeURIComponent(siteName), {
            headers: { Authorization: auth.Authorization }
          }).then(function (list) {
            if (!list || !list.length) throw e;
            site = list[0];
          });
        });
    }

    function makeDeploy() {
      var files = siteFiles();
      var bodies = {}, digests = {}, byHash = {};
      files.forEach(function (f) {
        var bytes = fileBytes(f);
        var sha = SBSha1.sha1Hex(bytes);
        bodies[f.name] = bytes;
        digests['/' + f.name.replace(/^\/+/, '')] = sha;
        if (!byHash[sha]) byHash[sha] = { name: f.name, bytes: bytes };
      });
      onProgress('正在登记 ' + files.length + ' 个文件…');
      return publishApi('/api/v1/sites/' + site.id + '/deploys', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: auth.Authorization },
        body: JSON.stringify({ files: digests })
      }).then(function (d) {
        deploy = d;
        var queue;
        if (Array.isArray(d.required)) {
          queue = [];
          var seen = {};
          d.required.forEach(function (h) {
            var item = byHash[h] || (bodies[h] ? { name: h, bytes: bodies[h] } : null);
            if (!item || seen[item.name]) return;
            seen[item.name] = 1;
            queue.push(item);
          });
        } else {
          queue = files.map(function (f) { return { name: f.name, bytes: bodies[f.name] }; });
        }
        var i = 0;
        function next() {
          if (i >= queue.length) return Promise.resolve();
          var item = queue[i];
          i++;
          onProgress('正在上传 ' + i + ' / ' + queue.length + '：' + item.name);
          return publishApi('/api/v1/deploys/' + deploy.id + '/files/' +
            item.name.split('/').map(encodeURIComponent).join('/'), {
            method: 'PUT',
            headers: { 'Content-Type': 'application/octet-stream', Authorization: auth.Authorization },
            body: item.bytes
          }).then(next);
        }
        return next();
      });
    }

    function waitReady() {
      var url = site.ssl_url || site.url || ('https://' + site.name + '.netlify.app');
      onProgress('上传完了，等 Netlify 生效…');
      var tries = 0;
      function poll() {
        tries++;
        return publishApi('/api/v1/deploys/' + deploy.id, { headers: { Authorization: auth.Authorization } }).then(function (d) {
          if (d.state === 'ready') return { url: url, site: site, deploy: d };
          if (d.state === 'error') throw new Error('Netlify 处理部署时出错：' + (d.error_message || '未知原因'));
          if (tries >= 40) return { url: url, site: site, deploy: d, pending: true };
          return new Promise(function (r) { setTimeout(r, 1500); }).then(poll);
        });
      }
      return poll();
    }

    return ensureSite().then(makeDeploy).then(waitReady);
  }

  function setPubStatus(el, kind, text) {
    if (!el) return;
    el.className = kind === 'err' ? 'err' : (kind === 'ok' ? 'pub-ok' : 'hint');
    el.textContent = text;
  }

  /* 账号开着「全站要求登录」时，部署是成功的，但外人只会看到 Netlify 登录页。
     这里说清楚，并给一个明说的按钮去关掉——不会偷偷改账号设置。 */
  function showSso(el, site, token, statusEl) {
    if (!el) return;
    el.hidden = true;
    el.innerHTML = '';
    if (!site || !site.sso_login) return;
    el.hidden = false;
    el.appendChild(document.createTextNode('这个账号开着「全站要求登录」，外人打开会跳 Netlify 登录页。'));
    var b = h('button', { type: 'button', class: 'btn btn-quiet btn-sm', id: 'netlify-sso-off' }, '关掉这个站点的访问保护');
    b.addEventListener('click', function () {
      b.disabled = true;
      b.textContent = '正在关…';
      publishApi('/api/v1/sites/' + site.id, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token },
        body: JSON.stringify({ sso_login: false })
      }).then(function () {
        el.hidden = true;
        el.innerHTML = '';
        setPubStatus(statusEl, 'ok', '已发布并公开：' + (state.publishUrl || ''));
        toast('访问保护已关掉，站点现在是公开的');
      }).catch(function (e) {
        b.disabled = false;
        b.textContent = '关掉这个站点的访问保护';
        setPubStatus(statusEl, 'err', '关不掉访问保护：' + ((e && e.message) || e));
      });
    });
    el.appendChild(b);
  }

  function runPublish(tokenInput, siteInput, statusEl, btn, ssoEl) {
    var token = (tokenInput.value || '').trim();
    var name = (siteInput.value || '').trim().toLowerCase();
    if (!token) { setPubStatus(statusEl, 'err', '先粘贴你的 Netlify 令牌'); return; }
    if (!/^[a-z0-9][a-z0-9-]{1,62}$/.test(name)) {
      setPubStatus(statusEl, 'err', '站点名只能用小写字母、数字和短横线，至少 2 个字符');
      return;
    }
    saveToken(token);
    state.publishSite = name;
    btn.disabled = true;
    setPubStatus(statusEl, 'hint', '正在准备…');

    function progress(t) { setPubStatus(statusEl, 'hint', t); }

    function done(r) {
      state.publishSiteId = r.site.id;
      state.publishUrl = r.url;
      var urlInput = document.getElementById('publish-url');
      if (urlInput) urlInput.value = r.url;
      scheduleSave();
      setPubStatus(statusEl, 'ok', '已发布：' + r.url +
        (r.pending ? '（还在生效中，过一分钟再打开）' : ''));
      showSso(ssoEl, r.site, token, statusEl);
      toast('发布成功：' + r.url);
      btn.disabled = false;
    }

    function failed(e) {
      setPubStatus(statusEl, 'err', '发布失败：' + ((e && e.message) || e));
      btn.disabled = false;
    }

    var before = state.publishUrl;
    var hasShare = !!(state.data.share && state.data.share.image);
    netlifyPublish(token, name, progress, state.publishSiteId)
      .then(function (r) {
        state.publishUrl = r.url;
        state.publishSiteId = r.site.id;
        if (before === r.url || !hasShare) return r;
        /* 网址刚知道：分享图得按新网址重算，再部署一次（只有 index.html 变了，平台只收这一个文件） */
        progress('正在按新网址更新分享图…');
        return netlifyPublish(token, name, progress, r.site.id);
      })
      .then(done, failed);
  }

  /* ───────── 助手接口 ─────────
     助手不直接碰 DOM，也不自己拼 HTML：只能读现状、提交一串操作、再撤销。
     每个操作都落到界面自己的函数上，所以预览、草稿、导出三条路永远一致。 */

  /* 把当前模板的字段摊平成一张表：列表项展开到现有下标，另给一条 [] 形态供新增 */
  function aiFields(t) {
    var out = [];
    function walk(f, base, itemOf) {
      var path = base ? base + '.' + f.path : f.path;
      if (f.type === 'group') {
        (f.fields || []).forEach(function (c) { walk(c, path); });
        return;
      }
      if (f.type === 'list') {
        out.push({ path: path, label: f.label, type: 'list', required: !!f.required,
          fields: (f.fields || []).map(function (c) { return { path: c.path, label: c.label, type: c.type, required: !!c.required, maxLength: c.maxLength || 0 }; }) });
        var arr = getPath(state.data, path);
        var n = Array.isArray(arr) ? arr.length : 0;
        for (var i = 0; i < n; i++) {
          (f.fields || []).forEach(function (c) { walk(c, path + '.' + i); });
        }
        return;
      }
      var rec = { path: path, label: f.label, type: f.type, required: !!f.required };
      if (f.maxLength) rec.maxLength = f.maxLength;
      if (f.options) rec.options = f.options.map(function (o) { return o.value; });
      if (f.hint) rec.hint = f.hint;
      var slot = f.type === 'image' ? slotFor(path) : null;
      if (slot && slot.ratio) rec.ratio = slot.ratio;
      out.push(rec);
    }
    t.steps.forEach(function (s) {
      if (s.isBlocks) return;
      (s.fields || []).forEach(function (f) { walk(f, ''); });
    });
    return out;
  }

  /* 给模型看的草稿：图片换成体积标记，别把几百 KB 的 base64 塞进对话 */
  function aiPlain(node) {
    if (typeof node === 'string') {
      if (node.indexOf('data:') === 0) return '«已选文件 ' + Math.round(node.length / 1024) + ' KB»';
      return node;
    }
    if (Array.isArray(node)) return node.map(aiPlain);
    if (node && typeof node === 'object') {
      var o = {};
      Object.keys(node).forEach(function (k) { o[k] = aiPlain(node[k]); });
      return o;
    }
    return node;
  }

  function aiSnapshot() {
    return {
      tplId: state.tplId, draftId: state.draftId, step: state.step,
      data: JSON.parse(JSON.stringify(state.data))
    };
  }

  function aiRestore(snap) {
    if (!snap || !B.templates[snap.tplId]) return false;
    if (snap.tplId !== state.tplId) { start(snap.tplId, { id: snap.draftId, data: snap.data, step: snap.step, savedAt: Date.now() }, snap.step); return true; }
    state.data = JSON.parse(JSON.stringify(snap.data));
    state.step = Math.min(snap.step, B.templates[state.tplId].steps.length - 1);
    renderForm();
    renderPreview();
    scheduleSave();
    return true;
  }

  function aiFieldAt(t, path) {
    var list = aiFields(t);
    for (var i = 0; i < list.length; i++) if (list[i].path === path) return list[i];
    /* 允许往列表尾部追加：story.3.x 在只有 3 项时也认 */
    var m = /^(.*)\.(\d+)\.([^.]+)$/.exec(path);
    if (m) {
      var parent = list.filter(function (f) { return f.path === m[1] && f.type === 'list'; })[0];
      if (parent) {
        var arr = getPath(state.data, m[1]);
        if (Array.isArray(arr) && Number(m[2]) <= arr.length) {
          var sub = (parent.fields || []).filter(function (c) { return c.path === m[3]; })[0];
          if (sub) return { path: path, label: parent.label + ' ' + (Number(m[2]) + 1) + ' · ' + sub.label, type: sub.type, maxLength: sub.maxLength || 0, grow: true };
        }
      }
    }
    return null;
  }

  function aiContext() {
    if (!state.tplId) return { mode: 'picker', templates: aiTemplates() };
    var t = B.templates[state.tplId];
    var step = t.steps[state.step];
    return {
      mode: 'editing',
      template: { id: t.manifest.id, name: t.manifest.name, category: t.manifest.category, description: t.manifest.description },
      step: { index: state.step, id: step.id, name: step.name },
      steps: t.steps.map(function (s) { return { id: s.id, name: s.name }; }),
      palettes: (t.manifest.palettes || []).map(function (p) { return { id: p.id, name: p.name }; }),
      palette: (state.data.theme && state.data.theme.palette) || ((t.manifest.palettes || [])[0] || {}).id,
      sections: sectionOrder(t).map(function (id) {
        var s = t.steps.filter(function (x) { return x.id === id; })[0] || {};
        return { id: id, name: s.name || id, hidden: hiddenIds().indexOf(id) >= 0, canHide: toggleableSections(t).some(function (x) { return x.id === id; }) };
      }),
      blocks: customList().map(function (b, i) { return { index: i, kind: kindOf(b), title: b.title || '' }; }),
      blockKinds: BLOCK_KINDS.filter(function (k) { return kindAvailable(t, k.id); }).map(function (k) { return { id: k.id, name: k.name, desc: k.desc, format: k.ph || '' }; }),
      missing: t.steps.reduce(function (a, s) { return a.concat(stepMissing(s).map(function (m) { return m.label; })); }, []),
      data: aiPlain(state.data)
    };
  }

  function aiTemplates() {
    return Object.keys(B.templates).map(function (id) {
      var m = B.templates[id].manifest;
      return { id: id, name: m.name, category: m.category, description: m.description };
    });
  }

  /* 一次提交一串操作。先整体校验，任何一条不合法就整批不动，避免出现改了一半的状态 */
  function aiApply(ops) {
    if (!state.tplId) return { ok: false, errors: ['还没有选模板，先用 use_template 选一个'] };
    var t = B.templates[state.tplId];
    var errors = [], plan = [];
    var kinds = BLOCK_KINDS.map(function (k) { return k.id; });

    (ops || []).forEach(function (op, i) {
      var at = '第 ' + (i + 1) + ' 条';
      var k = op && op.op;
      if (k === 'set') {
        var f = aiFieldAt(t, op.path);
        if (!f) { errors.push(at + '：没有「' + op.path + '」这个字段'); return; }
        if (f.type === 'image' || f.type === 'video' || f.type === 'audio') { errors.push(at + '：' + f.label + '要用户自己选文件，用 pick_file 打开选择框'); return; }
        if (f.type === 'list' || f.type === 'group') { errors.push(at + '：' + op.path + '是' + (f.type === 'list' ? '列表' : '分组') + '，请改它下面的具体字段'); return; }
        var v = op.value;
        if (f.type === 'tags' && !Array.isArray(v)) v = String(v == null ? '' : v).split(/[、,，;；\n]/).map(function (s) { return s.trim(); }).filter(Boolean);
        if (f.type === 'checkbox') v = !!v;
        if (f.type !== 'tags' && f.type !== 'checkbox') v = v == null ? '' : String(v);
        if (f.options && f.options.indexOf(v) < 0) { errors.push(at + '：' + f.label + '只能填 ' + f.options.join(' / ')); return; }
        if (f.maxLength && typeof v === 'string' && v.length > f.maxLength) { errors.push(at + '：' + f.label + '最多 ' + f.maxLength + ' 字，现在 ' + v.length + ' 字'); return; }
        if (f.required && isEmpty(v)) { errors.push(at + '：' + f.label + '是必填，不能清空'); return; }
        plan.push({ op: 'set', path: op.path, value: v, label: f.label, field: f });
      } else if (k === 'list_add') {
        var lf = aiFieldAt(t, op.path);
        if (!lf || lf.type !== 'list') { errors.push(at + '：' + op.path + ' 不是列表'); return; }
        if (!op.item || typeof op.item !== 'object') { errors.push(at + '：list_add 要给 item 对象'); return; }
        plan.push({ op: 'list_add', path: op.path, item: op.item, label: lf.label });
      } else if (k === 'list_remove') {
        var arr = getPath(state.data, op.path);
        if (!Array.isArray(arr) || !arr[op.index]) { errors.push(at + '：' + op.path + ' 第 ' + (op.index + 1) + ' 项不存在'); return; }
        plan.push({ op: 'list_remove', path: op.path, index: op.index, label: op.path + ' 第 ' + (op.index + 1) + ' 项', risky: true });
      } else if (k === 'palette') {
        var ok = (t.manifest.palettes || []).some(function (p) { return p.id === op.id; });
        if (!ok) { errors.push(at + '：这套模板没有「' + op.id + '」配色'); return; }
        plan.push({ op: 'palette', id: op.id, label: '配色' });
      } else if (k === 'section_order') {
        var ids = sectionOrder(t);
        var want = Array.isArray(op.order) ? op.order : [];
        var bad = want.filter(function (id) { return ids.indexOf(id) < 0; });
        if (bad.length) { errors.push(at + '：不认识的段落 ' + bad.join('、')); return; }
        var full = want.slice();
        ids.forEach(function (id) { if (full.indexOf(id) < 0) full.push(id); });
        plan.push({ op: 'section_order', order: full, label: '段落顺序' });
      } else if (k === 'section_toggle') {
        var can = toggleableSections(t).some(function (s) { return s.id === op.id; });
        if (!can) { errors.push(at + '：「' + op.id + '」这段不能隐藏'); return; }
        plan.push({ op: 'section_toggle', id: op.id, hidden: !!op.hidden, label: '段落「' + op.id + '」', risky: !!op.hidden });
      } else if (k === 'block_add') {
        if (kinds.indexOf(op.kind) < 0 || !kindAvailable(t, op.kind)) { errors.push(at + '：这套模板加不了「' + op.kind + '」块'); return; }
        plan.push({ op: 'block_add', kind: op.kind, fields: op.fields || {}, label: '新增' + kindDef(op.kind).name });
      } else if (k === 'block_set') {
        if (!customList()[op.index]) { errors.push(at + '：没有第 ' + (op.index + 1) + ' 块'); return; }
        plan.push({ op: 'block_set', index: op.index, fields: op.fields || {}, label: '第 ' + (op.index + 1) + ' 块' });
      } else if (k === 'block_remove') {
        if (!customList()[op.index]) { errors.push(at + '：没有第 ' + (op.index + 1) + ' 块'); return; }
        plan.push({ op: 'block_remove', index: op.index, label: '删除第 ' + (op.index + 1) + ' 块', risky: true });
      } else if (k === 'block_move') {
        var n = customList().length;
        if (!customList()[op.index] || op.to < 0 || op.to >= n) { errors.push(at + '：块序号超出范围'); return; }
        plan.push({ op: 'block_move', index: op.index, to: op.to, label: '移动第 ' + (op.index + 1) + ' 块' });
      } else if (k === 'use_template') {
        if (!B.templates[op.id]) { errors.push(at + '：没有「' + op.id + '」这套模板'); return; }
        plan.push({ op: 'use_template', id: op.id, label: '换成「' + B.templates[op.id].manifest.name + '」', risky: true });
      } else if (k === 'goto') {
        var si = t.steps.findIndex(function (s) { return s.id === op.step; });
        if (si < 0) { errors.push(at + '：没有「' + op.step + '」这一步'); return; }
        plan.push({ op: 'goto', index: si, label: '跳到「' + t.steps[si].name + '」' });
      } else {
        errors.push(at + '：不认识的操作「' + k + '」');
      }
    });

    if (errors.length) return { ok: false, errors: errors };
    if (!plan.length) return { ok: true, changes: [], snapshot: null };

    var snap = aiSnapshot();
    var changes = [];
    plan.forEach(function (p) {
      if (p.op === 'set') {
        var before = getPath(state.data, p.path);
        if (p.field && p.field.grow) {
          var m = /^(.*)\.(\d+)\.([^.]+)$/.exec(p.path);
          var arr = getPath(state.data, m[1]) || [];
          while (arr.length <= Number(m[2])) arr.push({});
          setPath(state.data, m[1], arr);
        }
        setPath(state.data, p.path, p.value);
        changes.push({ label: p.label, path: p.path, before: aiPlain(before), after: aiPlain(p.value) });
      } else if (p.op === 'list_add') {
        var a = getPath(state.data, p.path);
        if (!Array.isArray(a)) { a = []; setPath(state.data, p.path, a); }
        a.push(p.item);
        changes.push({ label: p.label, detail: '加了第 ' + a.length + ' 项' });
      } else if (p.op === 'list_remove') {
        getPath(state.data, p.path).splice(p.index, 1);
        changes.push({ label: p.label, detail: '已删除' });
      } else if (p.op === 'palette') {
        if (!state.data.theme) state.data.theme = {};
        state.data.theme.palette = p.id;
        changes.push({ label: p.label, detail: p.id });
      } else if (p.op === 'section_order') {
        state.data.sectionOrder = p.order;
        changes.push({ label: p.label, detail: p.order.join(' › ') });
      } else if (p.op === 'section_toggle') {
        setHidden(p.id, p.hidden);
        changes.push({ label: p.label, detail: p.hidden ? '已隐藏' : '已显示' });
      } else if (p.op === 'block_add') {
        var item = { type: p.kind, title: '', kicker: '', body: '', image: '', imageAlt: '', images: [], buttonLabel: '', buttonUrl: '', lines: '' };
        Object.keys(p.fields).forEach(function (kk) { if (kk in item) item[kk] = p.fields[kk]; });
        customList().push(item);
        changes.push({ label: p.label, detail: item.title || '' });
      } else if (p.op === 'block_set') {
        var b = customList()[p.index];
        Object.keys(p.fields).forEach(function (kk) { if (kk in b) b[kk] = p.fields[kk]; });
        changes.push({ label: p.label, detail: Object.keys(p.fields).join('、') });
      } else if (p.op === 'block_remove') {
        customList().splice(p.index, 1);
        changes.push({ label: p.label, detail: '已删除' });
      } else if (p.op === 'block_move') {
        var l = customList();
        l.splice(p.to, 0, l.splice(p.index, 1)[0]);
        changes.push({ label: p.label, detail: '移到第 ' + (p.to + 1) + ' 位' });
      } else if (p.op === 'use_template') {
        var keep = state.data;
        start(p.id, { id: newDraftId(p.id), data: JSON.parse(JSON.stringify(B.templates[p.id].example)), step: 0, savedAt: Date.now() }, 0);
        /* 同名字段带过去：换了版式，内容不该重填 */
        var moved = 0;
        aiFields(B.templates[p.id]).forEach(function (f) {
          var v = getPath(keep, f.path);
          if (v !== undefined && !isEmpty(v) && f.type !== 'image' && f.type !== 'video' && f.type !== 'audio') {
            var nf = aiFieldAt(B.templates[p.id], f.path);
            if (nf && (!nf.maxLength || typeof v !== 'string' || v.length <= nf.maxLength)) { setPath(state.data, f.path, v); moved++; }
          }
        });
        changes.push({ label: p.label, detail: '带过去 ' + moved + ' 个字段' });
      } else if (p.op === 'goto') {
        state.step = p.index;
        changes.push({ label: p.label });
      }
    });

    renderForm();
    renderPreview();
    syncUrl();
    scheduleSave();
    return { ok: true, changes: changes, snapshot: snap };
  }

  /* 助手让用户选文件：跳到对应字段并打开系统选择框，图片仍走取景弹窗 */
  function aiStepOf(path) {
    var t = B.templates[state.tplId];
    var root = path.split('.')[0];
    if (root === 'customSections') {
      for (var j = 0; j < t.steps.length; j++) if (t.steps[j].isBlocks) return j;
      return -1;
    }
    for (var i = 0; i < t.steps.length; i++) {
      var s = t.steps[i];
      if (s.isBlocks) continue;
      var hit = (s.fields || []).some(function (f) { return f.path === root; });
      if (hit) return i;
    }
    return -1;
  }

  function aiPickFile(path) {
    if (!state.tplId) return false;
    var owner = aiStepOf(path);
    if (owner >= 0 && owner !== state.step) { state.step = owner; renderForm(); syncUrl(); }
    var el = document.getElementById('f-' + path.replace(/[^A-Za-z0-9]/g, '-'));
    if (!el) return false;
    el.scrollIntoView({ block: 'center' });
    if (el.type === 'file') el.click(); else el.focus();
    return true;
  }

  /* 调试入口：控制台里用 __SB__.siteFiles() 可以看成品文件清单 */
  window.__SB__ = {
    siteFiles: siteFiles, exportZip: exportZip, exportSite: exportSite,
    shrinkImage: shrinkImage, pickImage: pickImage, slotFor: slotFor,
    chooseCrop: chooseCrop, cropRect: cropRect,
    state: state, save: saveDraftNow, drafts: function () { return drafts; },
    store: function () { return storeMode; }, warn: function () { return draftWarn; },
    setQuota: function (n) { QUOTA = n; }, quota: function () { return QUOTA; },
    strip: stripImages,
    order: function () { return sectionOrder(B.templates[state.tplId]); },
    groups: sectionGroups, move: moveSection, resetOrder: resetSectionOrder,
    applyOrder: applySectionOrder,
    form: renderForm, preview: renderPreview, build: buildHtml,
    ai: {
      context: aiContext, fields: function () { return state.tplId ? aiFields(B.templates[state.tplId]) : []; },
      templates: aiTemplates, apply: aiApply, snapshot: aiSnapshot, restore: aiRestore,
      pickFile: aiPickFile, goto: goToStepById, toast: toast,
      useTemplate: function (id) { if (!B.templates[id]) return false; start(id); return true; },
      hasDraft: function () { return !!state.tplId; }
    }
  };

  function toast(text, undo) {
    var el = h('div', { class: 'toast', role: 'status' }, h('span', null, text));
    if (undo) {
      el.appendChild(h('button', {
        type: 'button', class: 'toast-undo',
        onclick: function () { el.remove(); undo(); }
      }, '撤销'));
    }
    document.body.appendChild(el);
    setTimeout(function () { if (el.isConnected) el.remove(); }, undo ? 6000 : 2600);
  }

  /* ───────── 模板选择 ───────── */
  function renderPicker() {
    document.getElementById('layout').hidden = true;
    setTabsVisible(false);
    var main = document.getElementById('picker');
    main.hidden = false;
    main.innerHTML = '';
    var allIds = Object.keys(B.templates);
    var perCat = {};
    allIds.forEach(function (id) {
      var c = B.templates[id].manifest.category;
      perCat[c] = (perCat[c] || 0) + 1;
    });
    main.appendChild(h('header', { class: 'picker-head' },
      h('h1', null, '先选一个模板'),
      h('p', { class: 'lead' }, '选好之后，左边一步步填内容，右边一直能看到成品的样子。填错了随时改，内容会自动存成草稿。'),
      h('ul', { class: 'facts' },
        h('li', null, h('b', null, String(allIds.length)), ' 套模板'),
        h('li', null, h('b', null, String(B.categories.length)), ' 类内容'),
        h('li', null, '全部模板都能换配色')
      )
    ));

    /* ── 我的网站：一份模板可以存多份，各自独立 ── */
    var mine = allDrafts();
    var mineWrap = h('section', { class: 'my-sites' });
    mineWrap.appendChild(h('div', { class: 'my-head' },
      h('h2', null, '我的网站'),
      h('span', { class: 'my-count' }, mine.length ? mine.length + ' 份' : '还没有')
    ));
    if (!mine.length) {
      mineWrap.appendChild(h('p', { class: 'hint' }, '从下面挑一个模板开始填，改动会自动存成草稿，下次打开就在这里。'));
    } else {
      var grid = h('div', { class: 'site-grid' });
      mine.forEach(function (row) {
        var tpl = B.templates[row.tpl];
        if (!tpl) return;
        var name = String(row.name || tpl.manifest.name).trim() || tpl.manifest.name;
        var size = row.data ? sizeText(JSON.stringify(row).length) : '';
        var del = h('button', { type: 'button', class: 'sc-del', title: '删除这份草稿' }, '删除');
        del.addEventListener('click', function () {
          if (del.getAttribute('data-armed') !== '1') {
            del.setAttribute('data-armed', '1');
            del.textContent = '再点一次';
            setTimeout(function () {
              if (!del.isConnected) return;
              del.removeAttribute('data-armed');
              del.textContent = '删除';
            }, 4000);
            return;
          }
          deleteDraftById(row.id);
          toast('「' + name + '」已删除');
          renderPicker();
        });
        grid.appendChild(h('div', { class: 'site-card' },
          h('div', { class: 'sc-shot' }, h('img', { src: tpl.thumb, alt: '', loading: 'lazy', decoding: 'async' })),
          h('div', { class: 'sc-body' },
            h('div', { class: 'sc-name' }, name),
            h('div', { class: 'sc-meta' }, tpl.manifest.name + ' · ' + whenText(row.savedAt) + (size ? ' · ' + size : '')),
            h('div', { class: 'sc-ops' },
              h('button', {
                type: 'button', class: 'btn btn-primary btn-sm',
                onclick: function () { start(row.tpl, row); }
              }, '打开'),
              del
            )
          )
        ));
      });
      mineWrap.appendChild(grid);
    }
    main.appendChild(mineWrap);

    /* ── 筛选条：模板多了以后，先给一个搜索框和分类胶囊，再按分类铺卡片 ── */
    var kw = '';
    var catNow = 'all';
    var input = h('input', {
      type: 'search', class: 'filter-input', placeholder: '搜一下：简历、作品集、婚礼、活动…', 'aria-label': '搜索模板'
    });
    var chips = h('div', { class: 'chips' });
    var listWrap = h('div', { class: 'cat-list' });

    var chipDefs = [{ id: 'all', name: '全部' }].concat(B.categories);
    chipDefs.forEach(function (c) {
      var n = c.id === 'all' ? allIds.length : allIds.filter(function (id) {
        return B.templates[id].manifest.category === c.id;
      }).length;
      var b = h('button', {
        type: 'button', class: 'chip' + (c.id === 'all' ? ' is-on' : ''), 'data-cat': c.id,
        onclick: function () {
          catNow = c.id;
          Array.prototype.forEach.call(chips.children, function (el) {
            el.classList.toggle('is-on', el.getAttribute('data-cat') === catNow);
          });
          paint();
        }
      }, c.name, h('span', { class: 'chip-n' }, String(n)));
      chips.appendChild(b);
    });

    main.appendChild(h('div', { class: 'filter-bar' }, input, chips));
    main.appendChild(listWrap);

    function paint() {
      listWrap.innerHTML = '';
      var key = kw.trim().toLowerCase();
      var shown = 0;
      B.categories.forEach(function (cat) {
        if (catNow !== 'all' && catNow !== cat.id) return;
        var list = allIds.map(function (id) { return B.templates[id]; })
          .filter(function (t) { return t.manifest.category === cat.id; })
          .filter(function (t) {
            if (!key) return true;
            var mf = t.manifest;
            return (mf.name + ' ' + mf.description + ' ' + cat.name + ' ' + mf.id).toLowerCase().indexOf(key) >= 0;
          });
        if (!list.length) return;
        shown += list.length;
        var group = h('section', { class: 'cat-group' },
          h('h2', { class: 'cat-title' }, cat.name,
            h('span', { class: 'cat-count' }, list.length + ' 个模板')
          )
        );
        var cards = h('div', { class: 'cards' });
        list.forEach(function (tpl) {
          var nDraft = draftsOf(tpl.manifest.id).length;
          cards.appendChild(h('button', {
            type: 'button', class: 'card',
            'aria-label': '用「' + tpl.manifest.name + '」这个模板新建一份',
            title: nDraft ? '这个模板已经存了 ' + nDraft + ' 份，在「我的网站」里可以打开' : '',
            onclick: function () { start(tpl.manifest.id); }
          },
            h('span', { class: 'shot' },
              h('img', { src: tpl.thumb, alt: '', loading: 'lazy', decoding: 'async' }),
              h('span', { class: 'shot-ov', 'aria-hidden': 'true' }, h('span', { class: 'go' }, '新建一份')),
              nDraft ? h('span', { class: 'draft-dot' }, '草稿 ' + nDraft) : null
            ),
            h('div', { class: 'body' },
              h('div', { class: 'nm' }, tpl.manifest.name),
              h('span', { class: 'ds' }, tpl.manifest.description)
            )
          ));
        });
        group.appendChild(cards);
        listWrap.appendChild(group);
      });
      if (!shown) {
        listWrap.appendChild(h('div', { class: 'no-hit' },
          h('p', null, '没有匹配「' + kw.trim() + '」的模板。'),
          h('button', {
            type: 'button', class: 'btn btn-quiet',
            onclick: function () { kw = ''; input.value = ''; catNow = 'all'; Array.prototype.forEach.call(chips.children, function (el) { el.classList.toggle('is-on', el.getAttribute('data-cat') === 'all'); }); paint(); }
          }, '清空筛选')
        ));
      }
    }

    input.addEventListener('input', function () { kw = input.value; paint(); });
    paint();
  }

  function start(tplId, draft, step) {
    var t = ensureBlocks(B.templates[tplId]);
    state.tplId = tplId;
    state.draftId = draft ? draft.id : newDraftId(tplId);
    state.data = draft ? draft.data : JSON.parse(JSON.stringify(t.example));
    state.step = typeof step === 'number' ? step : (draft ? Math.min(draft.step || 0, t.steps.length - 1) : 0);
    state.savedAt = draft ? new Date(draft.savedAt) : null;
    state.publishUrl = (draft && draft.publishUrl) || '';
    state.publishSite = (draft && draft.publishSite) || '';
    state.publishSiteId = (draft && draft.publishSiteId) || '';

    document.getElementById('picker').hidden = true;
    document.getElementById('layout').hidden = false;
    setTabsVisible(true);
    document.getElementById('export-btn').hidden = false;
    document.getElementById('export-zip-btn').hidden = false;
    document.getElementById('reset-btn').hidden = false;
    document.getElementById('back-btn').hidden = false;
    setStatus(draft ? '已载入草稿 ' + clock(state.savedAt) : '新草稿');
    renderForm();
    renderPreview();
    syncUrl();
    var title = document.getElementById('step-title');
    if (title) title.focus();
  }

  /* ───────── 地址栏状态：模板 + 步骤写进 #hash，刷新和后退都能回到原处 ───────── */
  function syncUrl() {
    if (!state.tplId) return;
    var t = B.templates[state.tplId];
    var hash = '#' + state.tplId + '/' + t.steps[state.step].id + (state.draftId ? '/' + state.draftId : '');
    if (location.hash !== hash) location.hash = hash;
  }

  function toPicker() {
    state.tplId = null;
    state.draftId = null;
    document.getElementById('export-btn').hidden = true;
    document.getElementById('export-zip-btn').hidden = true;
    document.getElementById('reset-btn').hidden = true;
    document.getElementById('back-btn').hidden = true;
    /* 去掉地址里的 #模板/步骤，但不触发 hashchange（否则会和渲染打架） */
    if (location.hash) history.replaceState(null, '', location.pathname + location.search);
    renderPicker();
  }

  function applyHash() {
    var m = /^#([^/]+)\/([A-Za-z0-9_-]+)(?:\/([A-Za-z0-9_-]+))?$/.exec(location.hash || '');
    if (!m || !B.templates[m[1]]) { if (state.tplId) toPicker(); return; }
    var t = ensureBlocks(B.templates[m[1]]);
    var i = t.steps.findIndex(function (s) { return s.id === m[2]; });
    if (i < 0) i = 0;
    var wantDraft = m[3] ? drafts[m[3]] : null;
    if (state.tplId !== m[1] || (m[3] && state.draftId !== m[3])) {
      start(m[1], wantDraft || loadDraft(m[1]), i);
      return;
    }
    if (i !== state.step) { state.step = i; renderForm(); renderPreview(); }
  }

  window.addEventListener('hashchange', applyHash);

  /* ───────── 顶栏与页签 ───────── */
  function disarmReset() {
    var btn = document.getElementById('reset-btn');
    if (!btn) return;
    clearTimeout(btn._disarm);
    btn.removeAttribute('data-armed');
    btn.classList.remove('is-armed');
    btn.textContent = '恢复示例数据';
  }

  function bindChrome() {
    document.getElementById('export-btn').addEventListener('click', exportSite);
    document.getElementById('export-zip-btn').addEventListener('click', exportZip);
    document.getElementById('back-btn').addEventListener('click', function () {
      if (!state.tplId) return;
      clearTimeout(saveTimer);
      saveDraftNow();
      toPicker();
      toast('草稿已存好，随时回来接着填');
    });
    document.getElementById('reset-btn').addEventListener('click', function () {
      if (!state.tplId) return;
      var btn = this;
      /* 不用浏览器自带的确认框：点一下变成「再点一次确认」，4 秒不点就还原 */
      if (btn.getAttribute('data-armed') !== '1') {
        btn.setAttribute('data-armed', '1');
        btn.textContent = '再点一次确认恢复';
        btn.classList.add('is-armed');
        clearTimeout(btn._disarm);
        btn._disarm = setTimeout(disarmReset, 4000);
        return;
      }
      disarmReset();
      var t = B.templates[state.tplId];
      state.data = JSON.parse(JSON.stringify(t.example));
      state.step = 0;
      renderForm();
      renderPreview();
      syncUrl();
      scheduleSave();
      toast('已恢复示例数据');
    });

    var seg = document.getElementById('seg');
    seg.addEventListener('click', function (e) {
      var btn = e.target.closest('button[data-w]');
      if (!btn) return;
      state.wide = btn.getAttribute('data-w') === 'wide';
      seg.querySelectorAll('button').forEach(function (b) { b.setAttribute('aria-pressed', String(b === btn)); });
      document.getElementById('layout').classList.toggle('is-wide', state.wide);
      fitMonitor();
      renderPreview();
    });

    var tabs = document.getElementById('tabs');
    tabs.addEventListener('click', function (e) {
      var btn = e.target.closest('button[data-tab]');
      if (!btn) return;
      state.tab = btn.getAttribute('data-tab');
      tabs.querySelectorAll('button').forEach(function (b) { b.setAttribute('aria-pressed', String(b === btn)); });
      syncTab();
    });
    syncTab();
  }

  function syncTab() {
    var preview = document.getElementById('preview');
    var narrow = window.matchMedia('(max-width:720px)').matches;
    preview.hidden = narrow && state.tab !== 'preview';
    document.getElementById('form').hidden = narrow && state.tab === 'preview';
  }

  /* 还没选模板时不显示「填内容 / 看样张」页签 */
  function setTabsVisible(v) {
    var t = document.getElementById('tabs');
    if (t) t.hidden = !v;
  }

  window.addEventListener('resize', syncTab);
  window.addEventListener('resize', fitMonitor);

  /* ───────── 启动：先把草稿读进内存，再画界面（读草稿是同步的，后面各处都不用改） ───────── */
  bootStorage().then(function () {
    bindChrome();
    renderPicker();
    applyHash();
  });
})();
