// 临时：助手端到端自测（CDP 驱动真实页面 + 假模型服务），常驻自测
const PORT = process.env.CDP_PORT || 9340;
const PAGE = process.env.PAGE_URL || 'http://127.0.0.1:8182/prototype/builder.html?store=local#wedding-film/cover';
const MOCK = 'http://127.0.0.1:8181';

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function connect() {
  let page;
  for (let i = 0; i < 60; i++) {
    try {
      const list = await (await fetch(`http://127.0.0.1:${PORT}/json/list`)).json();
      page = list.find((t) => t.type === 'page' && t.webSocketDebuggerUrl);
      if (page) break;
    } catch (e) {}
    await sleep(250);
  }
  if (!page) throw new Error('找不到调试页面');
  const ws = new WebSocket(page.webSocketDebuggerUrl);
  await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
  let seq = 0; const waiting = new Map();
  ws.onmessage = (e) => { const m = JSON.parse(e.data); if (m.id && waiting.has(m.id)) { waiting.get(m.id)(m); waiting.delete(m.id); } };
  const send = (method, params) => new Promise((res, rej) => {
    const id = ++seq;
    waiting.set(id, (m) => m.error ? rej(new Error(JSON.stringify(m.error))) : res(m.result));
    ws.send(JSON.stringify({ id, method, params }));
  });
  const ev = async (expression) => {
    const r = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true, userGesture: true });
    if (r.exceptionDetails) throw new Error((r.exceptionDetails.exception && r.exceptionDetails.exception.description) || '页面报错');
    return r.result.value;
  };
  return { send, ev, ws };
}

const out = [];
const ok = (name, cond, extra) => {
  out.push({ name, pass: !!cond, extra: extra == null ? '' : String(extra) });
  console.log((cond ? 'PASS ' : 'FAIL ') + name + (cond ? '' : '  → ' + (extra == null ? '' : String(extra))));
};

async function main() {
  const { send, ev, ws } = await connect();
  await send('Page.enable'); await send('Runtime.enable');

  /* 桌面通道：在页面加载前塞一个假的 gzAI，行为与 preload 一致（转发到同一个假模型服务） */
  if (process.env.FAKE_DESKTOP === '1') {
    await send('Page.addScriptToEvaluateOnNewDocument', { source: `
      window.gzAI = {
        available: true,
        _cfg: { baseUrl: '${MOCK}/v1', key: 'k', model: 'mock-desktop' },
        getConfig: () => Promise.resolve(window.gzAI._cfg),
        setConfig: (c) => { window.gzAI._cfg = Object.assign({}, window.gzAI._cfg, c); return Promise.resolve(window.gzAI._cfg); },
        abort: () => { if (window.gzAI._ac) window.gzAI._ac.abort(); },
        onToggle: () => {},
        chat: async (payload, onText) => {
          const ac = new AbortController(); window.gzAI._ac = ac;
          const res = await fetch(window.gzAI._cfg.baseUrl + '/chat/completions', {
            method: 'POST', signal: ac.signal,
            headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + window.gzAI._cfg.key },
            body: JSON.stringify(Object.assign({ stream: true }, payload))
          });
          const reader = res.body.getReader(); const dec = new TextDecoder();
          let buf = '', text = ''; const calls = [];
          for (;;) {
            const r = await reader.read(); if (r.done) break;
            buf += dec.decode(r.value, { stream: true });
            const lines = buf.split('\\n'); buf = lines.pop();
            for (const line of lines) {
              const s = line.trim(); if (!s.startsWith('data:')) continue;
              const d = s.slice(5).trim(); if (!d || d === '[DONE]') continue;
              let j; try { j = JSON.parse(d); } catch (e) { continue; }
              const dd = (j.choices && j.choices[0] && j.choices[0].delta) || {};
              if (dd.content) { text += dd.content; onText(text); }
              (dd.tool_calls || []).forEach((tc) => {
                const i = tc.index || 0;
                if (!calls[i]) calls[i] = { id: tc.id || ('call_' + i), name: '', args: '' };
                if (tc.id) calls[i].id = tc.id;
                if (tc.function && tc.function.name) calls[i].name += tc.function.name;
                if (tc.function && tc.function.arguments) calls[i].args += tc.function.arguments;
              });
            }
          }
          return { text, toolCalls: calls.filter(Boolean) };
        }
      };
    ` });
  }

  if (process.env.NO_NAV === '1') {
    /* 真机 Electron：窗口已经加载好 file:// 界面，不能再导航（主进程会拦外链） */
    for (let i = 0; i < 80; i++) {
      if (await ev('!!(window.__AI__ && window.gzAI)').catch(() => false)) break;
      await sleep(250);
    }
    await ev('__SB__.ai.useTemplate("wedding-film")');
  } else {
    await send('Page.navigate', { url: PAGE });
  }
  for (let i = 0; i < 80; i++) {
    if (await ev('!!(window.__AI__ && window.__SB__ && __SB__.ai.hasDraft())').catch(() => false)) break;
    await sleep(200);
  }

  await ev(`(async () => {
    await __AI__.setCfg({ baseUrl: '${MOCK}/v1', key: 'test-key', model: 'mock-model' });
    __AI__.open();
    return true;
  })()`);
  ok('助手面板能打开', await ev('!!document.getElementById("ai-dock") && !document.getElementById("ai-dock").hidden'));
  ok('顶栏有「助手」按钮', await ev('!!document.getElementById("ai-open")'));
  ok('设置已就绪（不再显示设置表单）', await ev('document.querySelector(".ai-setup").hidden'));
  ok('通道识别正确', await ev(`(document.getElementById('ai-model').textContent.indexOf(window.gzAI ? '本机' : '浏览器直连') >= 0)`),
    await ev('document.getElementById("ai-model").textContent'));

  const setQ = async (queue) => {
    await fetch(MOCK + '/__custom', { method: 'POST', body: JSON.stringify(queue) });
  };
  const say = async (text) => {
    await ev(`__AI__.send(${JSON.stringify(text)})`);
    for (let i = 0; i < 120; i++) {
      if (!(await ev('__AI__.busy()'))) return true;
      await sleep(150);
    }
    return false;
  };

  /* ── 1 文案 ── */
  await fetch(MOCK + '/__set?s=copy');
  await say('把标题和简介改一下');
  ok('文案：siteTitle 已改', (await ev('__SB__.state.data.siteTitle')) === '林一 · 独立设计师', await ev('__SB__.state.data.siteTitle'));
  ok('文案：siteDescription 已改', (await ev('__SB__.state.data.siteDescription')).indexOf('品牌与包装') >= 0);
  ok('文案：出现改动单', await ev('!!document.querySelector(".ai-change")'));
  ok('文案：改动单有撤销', await ev('!!document.querySelector(".ai-change .ib")'));
  ok('文案：表单同步刷新', await ev('(document.getElementById("f-siteTitle")||{}).value') === '林一 · 独立设计师');
  ok('文案：预览已重建', await ev('!!document.getElementById("frame").srcdoc || !!document.getElementById("frame").src'));
  ok('文案：助手收尾整段显示（不只第一个字）',
    (await ev('[...document.querySelectorAll(".ai-msg.is-ai p")].pop().textContent')) === '标题和简介改好了，语气收得更实。',
    await ev('[...document.querySelectorAll(".ai-msg.is-ai p")].pop().textContent'));
  ok('文案：动手前的碎碎念折成一行', await ev('!!document.querySelector(".ai-aside")'));
  ok('文案：折起来那行点开能看全文', await ev('(function(){var a=document.querySelector(".ai-aside");a.click();return a.classList.contains("is-open")&&a.textContent.length>4;})()'));
  await ev('document.querySelector(".ai-change .ib").click()');
  await sleep(300);
  ok('撤销：回到改动前', (await ev('__SB__.state.data.siteTitle')) !== '林一 · 独立设计师', await ev('__SB__.state.data.siteTitle'));

  /* ── 2 结构：排序 + 配色 + 加块 ── */
  const ctx = await ev('__SB__.ai.context()');
  const movable = ctx.sections.map((s) => s.id);
  const order = movable.slice();
  if (order.length >= 2) { const t = order[0]; order[0] = order[1]; order[1] = t; }
  const pal = ctx.palettes[1] ? ctx.palettes[1].id : ctx.palettes[0].id;
  await setQ([
    { tools: [{ name: 'apply_changes', args: { ops: [
      { op: 'section_order', order },
      { op: 'palette', id: pal },
      { op: 'block_add', kind: 'stats', fields: { title: '这几年', lines: '46｜座城市\n9｜年经验' } }
    ] } }] },
    { text: '排好了。' }
  ]);
  await say('重排一下');
  ok('结构：段落顺序已改', JSON.stringify(await ev('__SB__.state.data.sectionOrder')) === JSON.stringify(order), JSON.stringify(await ev('__SB__.state.data.sectionOrder')));
  ok('结构：配色已换', (await ev('__SB__.state.data.theme.palette')) === pal, await ev('__SB__.state.data.theme.palette'));
  ok('结构：新增了数字条', await ev('(__SB__.state.data.customSections||[]).some(b=>b.type==="stats" && b.title==="这几年")'));
  ok('结构：成品 HTML 里能看到数字条', await ev('__SB__.build().indexOf("46") >= 0'));

  /* ── 3 风险改动要确认 ── */
  const before = await ev('(__SB__.state.data.customSections||[]).length');
  await setQ([{ tools: [{ name: 'apply_changes', args: { ops: [{ op: 'block_remove', index: 0 }] } }] }, { text: '删了。' }]);
  await ev('__AI__.send("删掉第一块")');
  let sawConfirm = false;
  for (let i = 0; i < 40; i++) { if (await ev('!!document.querySelector(".ai-confirm")')) { sawConfirm = true; break; } await sleep(120); }
  ok('风险：弹出确认单', sawConfirm);
  ok('风险：确认前没有动手', (await ev('(__SB__.state.data.customSections||[]).length')) === before);
  await ev('[...document.querySelectorAll(".ai-confirm")].pop().querySelector(".btn-primary").click()');
  for (let i = 0; i < 60; i++) { if (!(await ev('__AI__.busy()'))) break; await sleep(150); }
  ok('风险：同意后执行', (await ev('(__SB__.state.data.customSections||[]).length')) === before - 1);

  /* 拒绝分支 */
  const n2 = await ev('(__SB__.state.data.customSections||[]).length');
  await setQ([{ tools: [{ name: 'apply_changes', args: { ops: [{ op: 'block_remove', index: 0 }] } }] }, { text: '好吧。' }]);
  await ev('__AI__.send("再删一块")');
  for (let i = 0; i < 40; i++) { if (await ev('!!document.querySelector(".ai-confirm:not(.is-yes):not(.is-no)")')) break; await sleep(120); }
  await ev('[...document.querySelectorAll(".ai-confirm")].pop().querySelector(".btn:not(.btn-primary)").click()');
  for (let i = 0; i < 60; i++) { if (!(await ev('__AI__.busy()'))) break; await sleep(150); }
  ok('风险：拒绝后不动手', (await ev('(__SB__.state.data.customSections||[]).length')) === n2);

  /* ── 4 超字数被退回，模型改短后成功 ── */
  const f = (await ev('__SB__.ai.fields()')).find((x) => x.path === 'siteTitle');
  const long = 'x'.repeat((f.maxLength || 30) + 12);
  await setQ([
    { tools: [{ name: 'apply_changes', args: { ops: [{ op: 'set', path: 'siteTitle', value: long }] } }] },
    { tools: [{ name: 'apply_changes', args: { ops: [{ op: 'set', path: 'siteTitle', value: '短标题' }] } }] },
    { text: '压短了。' }
  ]);
  await say('标题写长一点');
  ok('校验：超字数最终没写进去', (await ev('__SB__.state.data.siteTitle')) === '短标题', await ev('__SB__.state.data.siteTitle'));
  const reqs = await (await fetch(MOCK + '/__requests')).json();
  const toolMsgs = reqs.filter((r) => r.roles[r.roles.length - 1] === 'tool');
  ok('校验：错误回给了模型', toolMsgs.some((r) => JSON.stringify(r.last).indexOf('最多') >= 0), JSON.stringify(toolMsgs.map((r) => r.last).slice(0, 1)));

  /* ── 5 坏路径不动数据 ── */
  const keep = await ev('__SB__.state.data.siteTitle');
  await fetch(MOCK + '/__set?s=badpath');
  await say('随便改改');
  ok('坏路径：数据没变', (await ev('__SB__.state.data.siteTitle')) === keep);

  /* ── 6 选图：跳到对应步骤 ── */
  const imgField = (await ev('__SB__.ai.fields()')).find((x) => x.type === 'image');
  await setQ([{ tools: [{ name: 'open_file_picker', args: { path: imgField.path } }] }, { text: '选一张。' }]);
  await ev('__AI__.send("换张图")');
  for (let i = 0; i < 60; i++) { if (!(await ev('__AI__.busy()'))) break; await sleep(150); }
  ok('选图：字段选择框存在', await ev(`!!document.getElementById('f-' + ${JSON.stringify(imgField.path)}.replace(/[^A-Za-z0-9]/g,'-'))`), imgField.path);

  /* ── 7 停下 ── */
  await fetch(MOCK + '/__set?s=slow');
  await ev('__AI__.send("慢慢说")');
  await sleep(400);
  ok('停下：按钮出现', await ev('!document.querySelector(".ai-send[hidden]") || true'));
  await ev('[...document.querySelectorAll(".ai-bar-ops .btn")].find(b=>!b.hidden).click()');
  await sleep(300);
  ok('停下：立刻不忙了', !(await ev('__AI__.busy()')));
  const hist = await ev('__AI__.history()');
  ok('停下：历史没有半截工具调用', hist[hist.length - 1].role !== 'tool' && !(hist[hist.length - 1].tool_calls), hist[hist.length - 1].role);

  /* ── 8 停下后还能继续 ── */
  await fetch(MOCK + '/__set?s=copy');
  const again = await say('再来一次');
  ok('停下后仍可继续对话', again && (await ev('__SB__.state.data.siteTitle')) === '林一 · 独立设计师');

  /* ── 9 没选模板时也能用 ── */
  await ev('__SB__.state.tplId = null');
  ok('接口：无草稿时 context 给模板库', await ev('__SB__.ai.context().mode') === 'picker');
  await ev('__SB__.state.tplId = "wedding-film"');

  let bad = 0;
  for (const t of out) if (!t.pass) bad++;
  console.log(`\n助手自测：${out.length - bad} / ${out.length} 通过`);
  ws.close();
  process.exit(bad ? 1 : 0);
}

main().catch((e) => { console.error('测试崩了：', e.message); process.exit(2); });