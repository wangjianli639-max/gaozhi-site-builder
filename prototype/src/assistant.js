/* 稿纸 · 责编助手
 * 右侧常驻一栏对话。助手只能通过 __SB__.ai 暴露的操作改内容，
 * 不自己拼 HTML，也不直接改 DOM——所以预览、草稿、导出三条路始终一致。
 *
 * 两条通道：
 *   桌面版：window.gzAI（Electron 主进程发请求，密钥用系统加密存本地，没有跨域问题）
 *   网站版：浏览器直连，需要对方接口允许跨域；密钥存在本机浏览器里
 */
(function () {
  'use strict';

  var CFG_KEY = 'gaozhi-ai-config';
  var MAX_TURNS = 8;          // 一轮对话里最多让模型来回调几次工具，防死循环
  var PRESETS = [
    { id: 'polish', text: '把当前这一步的文案改得更像人话，别动事实' },
    { id: 'check', text: '看看这份还差什么，按重要程度列给我' },
    { id: 'palette', text: '根据内容气质换一套配色，并说明为什么' },
    { id: 'structure', text: '重新排一下段落顺序，让重点先出现' }
  ];

  var el = {};
  var cfg = { baseUrl: '', key: '', model: '' };
  var history = [];           // OpenAI 格式的消息数组
  var busy = false;
  var aborter = null;
  var lastSnap = null;
  var open = false;
  var runId = 0;              // 停下之后旧请求再回来也不作数

  function api() { return window.__SB__ && window.__SB__.ai; }
  function desktop() { return !!(window.gzAI && window.gzAI.available); }

  function h(tag, props) {
    var n = document.createElement(tag);
    var kids = Array.prototype.slice.call(arguments, 2);
    if (props) Object.keys(props).forEach(function (k) {
      var v = props[k];
      if (v == null || v === false) return;
      if (k === 'class') n.className = v;
      else if (k.slice(0, 2) === 'on' && typeof v === 'function') n.addEventListener(k.slice(2), v);
      else n.setAttribute(k, v === true ? '' : v);
    });
    kids.forEach(function (c) {
      if (c == null || c === false) return;
      n.appendChild(typeof c === 'string' ? document.createTextNode(c) : c);
    });
    return n;
  }

  /* ───────── 配置 ───────── */
  function loadCfg() {
    if (desktop()) return window.gzAI.getConfig().then(function (c) { cfg = c || cfg; return cfg; });
    try {
      var raw = localStorage.getItem(CFG_KEY);
      if (raw) cfg = Object.assign(cfg, JSON.parse(raw));
    } catch (e) { /* 读不到就当没配过 */ }
    return Promise.resolve(cfg);
  }

  function saveCfg(next) {
    cfg = Object.assign({}, cfg, next);
    if (desktop()) return window.gzAI.setConfig(cfg);
    try { localStorage.setItem(CFG_KEY, JSON.stringify(cfg)); } catch (e) { /* 存不下也不拦着用 */ }
    return Promise.resolve();
  }

  function ready() { return !!(cfg.baseUrl && cfg.model && (desktop() || cfg.key)); }

  /* ───────── 通道：把一次对话请求发出去，边收边显示 ───────── */
  function chat(payload, onText, signal) {
    if (desktop()) {
      return window.gzAI.chat(payload, onText);
    }
    var url = cfg.baseUrl.replace(/\/+$/, '') + '/chat/completions';
    return fetch(url, {
      method: 'POST',
      signal: signal,
      headers: {
        'Content-Type': 'application/json',
        'Authorization': 'Bearer ' + cfg.key
      },
      body: JSON.stringify(Object.assign({ stream: true }, payload))
    }).then(function (res) {
      if (!res.ok) return res.text().then(function (t) { throw new Error(httpHint(res.status, t)); });
      var reader = res.body.getReader();
      var dec = new TextDecoder();
      var buf = '', text = '', calls = [];
      function pump() {
        return reader.read().then(function (r) {
          if (r.done) return { text: text, toolCalls: calls.filter(Boolean) };
          buf += dec.decode(r.value, { stream: true });
          var lines = buf.split('\n');
          buf = lines.pop();
          lines.forEach(function (line) {
            line = line.trim();
            if (line.indexOf('data:') !== 0) return;
            var data = line.slice(5).trim();
            if (data === '[DONE]') return;
            var j;
            try { j = JSON.parse(data); } catch (e) { return; }
            var d = (j.choices && j.choices[0] && j.choices[0].delta) || {};
            if (d.content) { text += d.content; onText(text); }
            (d.tool_calls || []).forEach(function (tc) {
              var i = tc.index || 0;
              if (!calls[i]) calls[i] = { id: tc.id || ('call_' + i), name: '', args: '' };
              if (tc.id) calls[i].id = tc.id;
              if (tc.function && tc.function.name) calls[i].name += tc.function.name;
              if (tc.function && tc.function.arguments) calls[i].args += tc.function.arguments;
            });
          });
          return pump();
        });
      }
      return pump();
    });
  }

  function httpHint(status, body) {
    var snippet = String(body || '').slice(0, 200);
    if (status === 401 || status === 403) return '密钥不对或没有权限（' + status + '）。检查设置里的密钥。';
    if (status === 404) return '接口地址不对（404）。地址要写到 /v1 这一层，例如 https://api.deepseek.com/v1';
    if (status === 429) return '被限流或额度用完了（429）。等一会儿再试。';
    return '接口返回 ' + status + '：' + snippet;
  }

  function netHint(e) {
    if (e && e.name === 'AbortError') return '';
    var m = String((e && e.message) || e);
    if (/Failed to fetch|NetworkError|load failed/i.test(m)) {
      return desktop() ? '连不上这个接口：' + m : '浏览器没能连上这个接口。多半是对方不允许网页跨域调用——桌面版没有这个限制，或者换一个允许跨域的服务。';
    }
    return m;
  }

  /* ───────── 工具：模型能做的全部事情 ───────── */
  var TOOLS = [
    { name: 'read_draft', desc: '读当前草稿：模板、步骤、配色、段落顺序、内容块、还缺什么，以及全部已填内容。动手前先看这个。',
      params: { type: 'object', properties: {} } },
    { name: 'list_fields', desc: '列出当前模板所有可写字段：路径、中文名、类型、字数上限、可选值、图片比例。写字段前用它确认路径。',
      params: { type: 'object', properties: {} } },
    { name: 'list_templates', desc: '列出全部模板（id、名称、类别、适合谁）。换模板前先看。',
      params: { type: 'object', properties: {} } },
    { name: 'apply_changes', desc: '提交一批改动。整批一起校验，有一条不合法就全部不执行。删除、隐藏段落、换模板会先让用户确认。',
      params: {
        type: 'object',
        properties: {
          ops: {
            type: 'array',
            description: '按顺序执行的操作',
            items: {
              type: 'object',
              properties: {
                op: { type: 'string', enum: ['set', 'list_add', 'list_remove', 'palette', 'section_order', 'section_toggle', 'block_add', 'block_set', 'block_remove', 'block_move', 'use_template', 'goto'] },
                path: { type: 'string', description: '字段路径，如 cover.title、story.0.text' },
                value: { description: 'set 的新值；tags 用数组，checkbox 用布尔，其余用字符串' },
                item: { type: 'object', description: 'list_add 要追加的整项' },
                index: { type: 'integer', description: '从 0 开始的序号' },
                to: { type: 'integer', description: 'block_move 的目标位置' },
                id: { type: 'string', description: 'palette 的配色 id / section_toggle 的段落 id / use_template 的模板 id' },
                hidden: { type: 'boolean' },
                order: { type: 'array', items: { type: 'string' }, description: 'section_order 的完整段落顺序' },
                kind: { type: 'string', description: 'block_add 的块类型：text/image/gallery/action/columns/stats/timeline' },
                fields: { type: 'object', description: '块内容：title/kicker/body/image/imageAlt/images/buttonLabel/buttonUrl/lines' },
                step: { type: 'string', description: 'goto 的步骤 id' }
              },
              required: ['op']
            }
          }
        },
        required: ['ops']
      } },
    { name: 'undo_last', desc: '撤销上一次改动，回到改之前的样子。', params: { type: 'object', properties: {} } },
    { name: 'open_file_picker', desc: '替用户打开某个图片/视频/音频字段的选择框，并跳到那一步。文件只能由用户自己选，你不能凭空生成。',
      params: { type: 'object', properties: { path: { type: 'string' } }, required: ['path'] } }
  ];

  function toolSpec() {
    return TOOLS.map(function (t) {
      return { type: 'function', function: { name: t.name, description: t.desc, parameters: t.params } };
    });
  }

  function sysPrompt() {
    var a = api();
    var ctx = a ? a.context() : {};
    return [
      '你是「稿纸」的责编助手。稿纸是一个填表生成静态网页的工具，用户选一套模板，逐步填内容，右侧实时预览。',
      '你的职责：帮用户把文案写好、把结构排顺、把配色选对，并在需要图片时指路。',
      '',
      '硬规则：',
      '1. 只能通过工具改内容，不要输出 HTML、CSS 或代码块，也不要自己发明字段路径。',
      '2. 事实不许编：姓名、日期、单位、经历、价格、联系方式，用户没给就留空，并在回复里点名问，不要用「某某」「XX」占位。',
      '3. 写字段前先用 list_fields 确认路径和字数上限，超字数会被整批退回。',
      '4. 一批改动尽量一次 apply_changes 提交，别一个字一条。',
      '5. 图片、视频、音频不能凭空生成，用 open_file_picker 让用户选，并告诉他这个位置的比例要求。',
      '6. 中文写作，具体、口语、有信息量。不要「赋能」「匠心」「打造」这类空话，不要每段都排比。',
      '7. 动手前最多说一句话，不要罗列字段现状、不要写「原句/改为」对照、不要报字数。想好了直接调工具，改完再用一两句说清改了什么、为什么。',
      '8. 回复用纯文本，不要 Markdown 标记（不要反引号、井号、星号、箭头符号），字段路径直接写名字。',
      '',
      '当前状态：',
      JSON.stringify(ctx)
    ].join('\n');
  }

  function runTool(name, args) {
    var a = api();
    if (!a) return Promise.resolve({ error: '界面还没准备好' });
    if (name === 'read_draft') return Promise.resolve(a.context());
    if (name === 'list_fields') return Promise.resolve(a.fields());
    if (name === 'list_templates') return Promise.resolve(a.templates());
    if (name === 'undo_last') {
      if (!lastSnap) return Promise.resolve({ ok: false, error: '没有可撤销的改动' });
      var s = lastSnap; lastSnap = null;
      a.restore(s);
      return Promise.resolve({ ok: true, note: '已撤销上一次改动' });
    }
    if (name === 'open_file_picker') {
      var ok = a.pickFile(args.path);
      return Promise.resolve(ok ? { ok: true, note: '已打开选择框，等用户选文件' } : { ok: false, error: '没找到这个字段的选择框：' + args.path });
    }
    if (name === 'apply_changes') {
      var ops = Array.isArray(args.ops) ? args.ops : [];
      if (!ops.length) return Promise.resolve({ ok: false, error: '没有提交任何操作' });
      /* 还没选模板时，只允许先选一套 */
      if (!a.hasDraft()) {
        var pick = ops.filter(function (o) { return o.op === 'use_template'; })[0];
        if (!pick) return Promise.resolve({ ok: false, error: '用户还没选模板，先用 use_template 选一套' });
        return confirmOps([{ op: 'use_template', id: pick.id, label: '用「' + pick.id + '」新建一份' }]).then(function (yes) {
          if (!yes) return { ok: false, cancelled: true, error: '用户没有同意换模板' };
          a.useTemplate(pick.id);
          return { ok: true, changes: [{ label: '已新建', detail: pick.id }] };
        });
      }
      var risky = ops.some(function (o) {
        return o.op === 'list_remove' || o.op === 'block_remove' || o.op === 'use_template' ||
          (o.op === 'section_toggle' && o.hidden);
      });
      var go = risky ? confirmOps(ops) : Promise.resolve(true);
      return go.then(function (yes) {
        if (!yes) return { ok: false, cancelled: true, error: '用户取消了这批改动，换个方案或先问清楚' };
        var r = a.apply(ops);
        if (!r.ok) return { ok: false, errors: r.errors };
        lastSnap = r.snapshot || lastSnap;
        paintChanges(r.changes, r.snapshot);
        return { ok: true, changes: r.changes.map(function (c) { return { label: c.label, detail: c.detail || '' }; }) };
      });
    }
    return Promise.resolve({ error: '不认识的工具：' + name });
  }

  /* ───────── 对话循环 ───────── */
  function send(text) {
    if (busy || !ready()) return;
    var msg = String(text || '').trim();
    if (!msg) return;
    el.input.value = '';
    autosize();
    history.push({ role: 'user', content: msg });
    paintUser(msg);
    el.empty.hidden = true;
    loop(0);
  }

  function loop(turn) {
    if (turn >= MAX_TURNS) {
      paintNote('这一轮改得有点多，先停一下。看看现在的样子，再接着说。');
      finish();
      return;
    }
    busy = true;
    setBusy(true);
    var myRun = ++runId;
    var bubble = paintAssistant('');
    aborter = new AbortController();
    var payload = {
      model: cfg.model,
      messages: [{ role: 'system', content: sysPrompt() }].concat(history),
      tools: toolSpec(),
      temperature: 0.7
    };
    chat(payload, function (t) { if (myRun === runId) { bubble.setText(t); scroll(); } }, aborter.signal)
      .then(function (r) {
        if (myRun !== runId) return;
        var calls = r.toolCalls || [];
        if (!calls.length) {
          history.push({ role: 'assistant', content: r.text || '' });
          /* 收尾一律用返回的整段文本：流式分片只是过程展示，
             桌面通道里最后几片可能赶不上监听器摘除，不能只靠它 */
          bubble.setText(r.text || '（没有回复内容）');
          finish();
          return;
        }
        history.push({
          role: 'assistant', content: r.text || '',
          tool_calls: calls.map(function (c) {
            return { id: c.id, type: 'function', function: { name: c.name, arguments: c.args || '{}' } };
          })
        });
        bubble.fold();
        var chain = Promise.resolve();
        calls.forEach(function (c) {
          chain = chain.then(function () {
            if (myRun !== runId) return;
            var args = {};
            try { args = JSON.parse(c.args || '{}'); } catch (e) { args = {}; }
            paintTool(c.name, args);
            return runTool(c.name, args).then(function (out) {
              history.push({ role: 'tool', tool_call_id: c.id, content: JSON.stringify(out).slice(0, 12000) });
            });
          });
        });
        return chain.then(function () { if (myRun === runId) loop(turn + 1); });
      })
      .catch(function (e) {
        if (myRun !== runId) return;
        var hint = netHint(e);
        bubble.remove();
        if (hint) paintError(hint);
        finish();
      });
  }

  function finish() {
    busy = false;
    aborter = null;
    setBusy(false);
    scroll();
  }

  function stop() {
    runId++;
    if (aborter) aborter.abort();
    if (desktop() && window.gzAI.abort) window.gzAI.abort();
    /* 半截的工具调用留在历史里会让下一次请求报错，剪掉 */
    while (history.length) {
      var last = history[history.length - 1];
      if (last.role === 'tool') { history.pop(); continue; }
      if (last.role === 'assistant' && last.tool_calls) { history.pop(); continue; }
      break;
    }
    finish();
    paintNote('已停下。');
  }

  /* ───────── 界面 ───────── */
  function build() {
    var btn = h('button', { type: 'button', class: 'btn btn-quiet ai-open', id: 'ai-open', 'aria-expanded': 'false', 'aria-controls': 'ai-dock' }, '助手');
    var status = document.querySelector('.topbar .status');
    status.parentNode.insertBefore(btn, status.nextSibling);
    btn.addEventListener('click', function () { toggle(!open); });
    el.btn = btn;

    var dock = h('aside', { class: 'ai-dock', id: 'ai-dock', hidden: true, 'aria-label': '责编助手' });

    var head = h('div', { class: 'ai-head' },
      h('div', { class: 'ai-title' }, '责编助手'),
      h('span', { class: 'ai-model', id: 'ai-model' }),
      h('button', { type: 'button', class: 'ib', id: 'ai-cfg', title: '接口设置' }, '设置'),
      h('button', { type: 'button', class: 'ib', id: 'ai-close', title: '收起助手' }, '收起')
    );
    dock.appendChild(head);

    el.setup = h('div', { class: 'ai-setup' });
    dock.appendChild(el.setup);

    el.log = h('div', { class: 'ai-log', id: 'ai-log', role: 'log', 'aria-live': 'polite' });
    el.empty = h('div', { class: 'ai-empty' },
      h('p', null, '说人话就行，比如「首屏标题太干了，重写一版」。助手改完会给一张改动单，随时能撤销。'),
      h('div', { class: 'ai-presets' })
    );
    PRESETS.forEach(function (p) {
      el.empty.querySelector('.ai-presets').appendChild(
        h('button', { type: 'button', class: 'ai-preset', onclick: function () { send(p.text); } }, p.text)
      );
    });
    el.log.appendChild(el.empty);
    dock.appendChild(el.log);

    el.bar = h('div', { class: 'ai-bar' });
    el.input = h('textarea', { class: 'ai-input', id: 'ai-input', rows: 2, placeholder: '想让助手改什么？', 'aria-label': '给助手的话' });
    el.input.addEventListener('input', autosize);
    el.input.addEventListener('keydown', function (e) {
      if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); send(el.input.value); }
    });
    el.sendBtn = h('button', { type: 'button', class: 'btn btn-primary ai-send', onclick: function () { send(el.input.value); } }, '发送');
    el.stopBtn = h('button', { type: 'button', class: 'btn ai-send', hidden: true, onclick: stop }, '停下');
    el.bar.appendChild(el.input);
    el.bar.appendChild(h('div', { class: 'ai-bar-ops' },
      h('span', { class: 'ai-tip' }, 'Enter 发送，Shift+Enter 换行'),
      el.stopBtn, el.sendBtn));
    dock.appendChild(el.bar);

    document.body.appendChild(dock);
    el.dock = dock;

    document.getElementById('ai-close').addEventListener('click', function () { toggle(false); });
    document.getElementById('ai-cfg').addEventListener('click', function () { paintSetup(true); });
    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape' && open && !document.querySelector('.ai-confirm')) toggle(false);
    });
  }

  function toggle(v) {
    open = v;
    el.dock.hidden = !v;
    document.body.classList.toggle('has-ai', v);
    el.btn.setAttribute('aria-expanded', String(v));
    el.btn.classList.toggle('is-on', v);
    if (v) {
      paintModel();
      if (!ready()) paintSetup(false); else { el.setup.hidden = true; el.input.focus(); }
      scroll();
    }
    window.dispatchEvent(new Event('resize'));
  }

  function paintModel() {
    var n = document.getElementById('ai-model');
    n.textContent = ready() ? cfg.model + (desktop() ? ' · 本机' : ' · 浏览器直连') : '未设置';
  }

  function paintSetup(force) {
    el.setup.hidden = false;
    el.setup.innerHTML = '';
    var base = h('input', { type: 'url', id: 'ai-base', placeholder: 'https://api.deepseek.com/v1', value: cfg.baseUrl || '' });
    var key = h('input', { type: 'password', id: 'ai-key', placeholder: desktop() ? '密钥只存在这台电脑上' : 'sk-…', value: cfg.key || '', autocomplete: 'off' });
    var model = h('input', { type: 'text', id: 'ai-model-name', placeholder: 'deepseek-chat', value: cfg.model || '' });
    var msg = h('p', { class: 'ai-setup-msg', id: 'ai-setup-msg' });

    el.setup.appendChild(h('div', { class: 'ai-setup-in' },
      h('h3', null, '接哪个模型'),
      h('p', { class: 'ai-note' }, desktop()
        ? '填一个 OpenAI 兼容接口就行（DeepSeek、Kimi、通义、方舟都可以）。密钥用系统加密存在这台电脑上，不会写进导出的网页。'
        : '网页版由浏览器直接调用，对方接口要允许跨域才行；密钥存在本机浏览器里。桌面版没有跨域限制。'),
      h('label', { for: 'ai-base' }, '接口地址'), base,
      h('label', { for: 'ai-key' }, '密钥'), key,
      h('label', { for: 'ai-model-name' }, '模型名'), model,
      msg,
      h('div', { class: 'ai-setup-ops' },
        h('button', {
          type: 'button', class: 'btn', onclick: function () {
            saveCfg({ baseUrl: base.value.trim(), key: key.value.trim(), model: model.value.trim() }).then(function () {
              msg.textContent = '正在试…';
              msg.className = 'ai-setup-msg';
              chat({ model: cfg.model, messages: [{ role: 'user', content: '回复两个字：在的' }] }, function () {}, null)
                .then(function (r) {
                  msg.textContent = '连上了：' + String(r.text || '').slice(0, 40);
                  msg.className = 'ai-setup-msg is-ok';
                  paintModel();
                })
                .catch(function (e) { msg.textContent = netHint(e) || '没连上'; msg.className = 'ai-setup-msg is-bad'; });
            });
          }
        }, '测试连接'),
        h('button', {
          type: 'button', class: 'btn btn-primary', onclick: function () {
            saveCfg({ baseUrl: base.value.trim(), key: key.value.trim(), model: model.value.trim() }).then(function () {
              paintModel();
              if (ready()) { el.setup.hidden = true; el.input.focus(); }
              else { msg.textContent = '接口地址和模型名都要填。'; msg.className = 'ai-setup-msg is-bad'; }
            });
          }
        }, '保存')
      )
    ));
    if (force) base.focus();
  }

  function autosize() {
    el.input.style.height = 'auto';
    el.input.style.height = Math.min(160, el.input.scrollHeight) + 'px';
  }

  function setBusy(v) {
    el.sendBtn.hidden = v;
    el.stopBtn.hidden = !v;
    el.input.disabled = v;
    el.dock.classList.toggle('is-busy', v);
  }

  function scroll() { el.log.scrollTop = el.log.scrollHeight; }

  function paintUser(text) {
    el.log.appendChild(h('div', { class: 'ai-msg is-me' }, h('p', null, text)));
    scroll();
  }

  function paintAssistant(text) {
    var p = h('p', null, text || '');
    var box = h('div', { class: 'ai-msg is-ai' }, p);
    if (!text) box.classList.add('is-typing');
    el.log.appendChild(box);
    scroll();
    return {
      setText: function (t) { box.classList.remove('is-typing'); p.textContent = t; scroll(); },
      /* 动手前的碎碎念收成一行灰字：内容留着（点开可看全文），但不占版面 */
      fold: function () {
        var t = p.textContent.trim();
        if (!t) { box.remove(); return; }
        var line = h('div', { class: 'ai-aside', title: '点开看助手动手前的说明' }, t);
        line.onclick = function () { line.classList.toggle('is-open'); scroll(); };
        box.replaceWith(line);
        scroll();
      },
      remove: function () { if (box.parentNode && !p.textContent) box.remove(); }
    };
  }

  function paintNote(text) {
    el.log.appendChild(h('div', { class: 'ai-note-line' }, text));
    scroll();
  }

  function paintError(text) {
    el.log.appendChild(h('div', { class: 'ai-msg is-err' },
      h('p', null, text),
      h('button', { type: 'button', class: 'ib', onclick: function () { paintSetup(true); } }, '打开设置')));
    scroll();
  }

  var TOOL_NAMES = {
    read_draft: '看了一遍草稿', list_fields: '查了字段表', list_templates: '翻了模板库',
    apply_changes: '提交改动', undo_last: '撤销', open_file_picker: '打开选图框'
  };

  function paintTool(name, args) {
    var extra = '';
    if (name === 'apply_changes') extra = (args.ops || []).length + ' 条';
    if (name === 'open_file_picker') extra = args.path || '';
    el.log.appendChild(h('div', { class: 'ai-tool' },
      h('span', { class: 'ai-tool-dot', 'aria-hidden': 'true' }),
      h('span', null, TOOL_NAMES[name] || name),
      extra ? h('span', { class: 'ai-tool-x' }, extra) : null));
    scroll();
  }

  /* 改动单：像校对条一样列出来，底下一颗撤销 */
  function paintChanges(changes, snap) {
    if (!changes || !changes.length) return;
    var card = h('div', { class: 'ai-change' },
      h('div', { class: 'ai-change-h' }, '改了 ' + changes.length + ' 处')
    );
    var ul = h('ul', { class: 'ai-change-list' });
    changes.slice(0, 12).forEach(function (c) {
      var detail = c.detail;
      if (!detail && c.after !== undefined) detail = shortText(c.after);
      ul.appendChild(h('li', null,
        h('span', { class: 'cl' }, c.label),
        detail ? h('span', { class: 'cd' }, detail) : null));
    });
    if (changes.length > 12) ul.appendChild(h('li', { class: 'more' }, '还有 ' + (changes.length - 12) + ' 处'));
    card.appendChild(ul);
    if (snap) {
      var undo = h('button', {
        type: 'button', class: 'ib', onclick: function () {
          api().restore(snap);
          if (lastSnap === snap) lastSnap = null;
          undo.disabled = true;
          undo.textContent = '已撤销';
          paintNote('已回到改动前。');
        }
      }, '撤销这一步');
      card.appendChild(h('div', { class: 'ai-change-ops' }, undo));
    }
    el.log.appendChild(card);
    scroll();
  }

  function shortText(v) {
    var s = Array.isArray(v) ? v.join('、') : String(v == null ? '' : v);
    s = s.replace(/\s+/g, ' ').trim();
    return s.length > 46 ? s.slice(0, 46) + '…' : s;
  }

  var OP_TEXT = {
    set: '改文案', list_add: '加一项', list_remove: '删一项', palette: '换配色',
    section_order: '调段落顺序', section_toggle: '开关段落', block_add: '加内容块',
    block_set: '改内容块', block_remove: '删内容块', block_move: '挪内容块',
    use_template: '换模板', goto: '跳步骤'
  };

  /* 破坏性改动先问一句：不用系统弹框，就在对话里给一张确认单 */
  function confirmOps(ops) {
    return new Promise(function (resolve) {
      var card = h('div', { class: 'ai-confirm' },
        h('div', { class: 'ai-confirm-h' }, '这几处要你点头')
      );
      var ul = h('ul', { class: 'ai-change-list' });
      ops.forEach(function (o) {
        ul.appendChild(h('li', null,
          h('span', { class: 'cl' }, OP_TEXT[o.op] || o.op),
          h('span', { class: 'cd' }, o.label || o.path || o.id || (o.kind || '') + (o.index != null ? ' 第' + (o.index + 1) + '项' : ''))));
      });
      card.appendChild(ul);
      function done(v) {
        card.classList.add(v ? 'is-yes' : 'is-no');
        yes.disabled = no.disabled = true;
        yes.textContent = v ? '已同意' : '同意';
        no.textContent = v ? '不用了' : '已拒绝';
        resolve(v);
      }
      var yes = h('button', { type: 'button', class: 'btn btn-primary btn-sm', onclick: function () { done(true); } }, '同意');
      var no = h('button', { type: 'button', class: 'btn btn-sm', onclick: function () { done(false); } }, '不用了');
      card.appendChild(h('div', { class: 'ai-change-ops' }, no, yes));
      el.log.appendChild(card);
      scroll();
      yes.focus();
    });
  }

  /* ───────── 启动 ───────── */
  function boot() {
    if (!api()) return;
    build();
    loadCfg().then(paintModel);
    /* 桌面版菜单里也能唤出 */
    if (desktop() && window.gzAI.onToggle) window.gzAI.onToggle(function () { toggle(!open); });
    window.__AI__ = {
      open: function () { toggle(true); }, send: send, cfg: function () { return cfg; },
      setCfg: function (c) { return saveCfg(c).then(paintModel); },
      history: function () { return history; }, busy: function () { return busy; },
      run: runTool, isOpen: function () { return open; }
    };
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})();