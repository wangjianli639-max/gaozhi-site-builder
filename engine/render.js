/*!
 * site-builder 渲染内核 v1.0
 * 浏览器与 Node 通用（UMD）。语法为 mustache 子集：
 *   {{path}} {{path|br}} {{{raw}}} {{#if}}…{{else}}…{{/if}} {{#unless}}…{{/unless}} {{#each}}…{{/each}}
 *   循环内可用 {{@number}} {{@index}} {{@first}} {{@last}} {{this}}
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.SiteBuilder = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  var ESC = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
  function esc(v) {
    return String(v == null ? '' : v).replace(/[&<>"']/g, function (c) { return ESC[c]; });
  }

  function get(obj, path) {
    var parts = path.split('.'), cur = obj;
    for (var i = 0; i < parts.length; i++) {
      if (cur == null) return undefined;
      cur = cur[parts[i]];
    }
    return cur;
  }

  /* ---------- 解析：把模板字符串变成节点树 ---------- */
  var TOKEN = /\{\{\{([^}]+)\}\}\}|\{\{([^}]+)\}\}/g;

  function parse(tpl) {
    var root = { type: 'root', children: [] };
    var stack = [root];
    var last = 0, m;

    function target() {
      var n = stack[stack.length - 1];
      return n.type === 'if' && n._else ? n.elseChildren : n.children;
    }

    while ((m = TOKEN.exec(tpl))) {
      if (m.index > last) {
        target().push({ type: 'text', value: tpl.slice(last, m.index) });
      }
      last = TOKEN.lastIndex;

      var raw = m[1] !== undefined;
      var expr = (raw ? m[1] : m[2]).trim();

      if (!raw && expr.charAt(0) === '#') {
        var seg = expr.slice(1).trim().split(/\s+/);
        var node = { type: seg[0], path: seg.slice(1).join(' '), children: [], elseChildren: [] };
        target().push(node);
        stack.push(node);
      } else if (!raw && expr.charAt(0) === '/') {
        if (stack.length > 1) stack.pop();
      } else if (!raw && expr === 'else') {
        var cur = stack[stack.length - 1];
        if (cur.type === 'if') cur._else = true;
      } else {
        var parts = expr.split('|');
        target().push({
          type: 'var',
          raw: raw,
          path: parts[0].trim(),
          filters: parts.slice(1).map(function (f) { return f.trim(); })
        });
      }
    }
    if (last < tpl.length) target().push({ type: 'text', value: tpl.slice(last) });
    return root;
  }

  /* ---------- 求值 ---------- */
  function resolve(path, item, rootData, scope) {
    if (path.charAt(0) === '@') return scope[path];
    if (path === 'this' || path === '.') return item;
    var v = (item && typeof item === 'object') ? get(item, path) : undefined;
    if (v === undefined) v = get(rootData, path);
    return v;
  }

  function truthy(v) {
    if (Array.isArray(v)) return v.length > 0;
    return !!v && v !== '0' && v !== 'false';
  }

  function applyFilters(out, filters) {
    var escaped = false;
    filters.forEach(function (f) {
      if (f === 'br') { out = esc(out).replace(/\r?\n/g, '<br>'); escaped = true; }
      else if (f === 'raw') { escaped = true; }
      else if (f === 'esc') { out = esc(out); escaped = true; }
      else if (f === 'upper') { out = out.toUpperCase(); }
      else if (f === 'lower') { out = out.toLowerCase(); }
    });
    return { text: out, escaped: escaped };
  }

  function evalNodes(nodes, item, rootData, scope) {
    var out = '';
    for (var i = 0; i < nodes.length; i++) out += evalNode(nodes[i], item, rootData, scope);
    return out;
  }

  function evalNode(node, item, rootData, scope) {
    switch (node.type) {
      case 'text':
        return node.value;

      case 'var': {
        var v = resolve(node.path, item, rootData, scope);
        var res = applyFilters(v == null ? '' : String(v), node.filters);
        if (node.raw || res.escaped) return res.text;
        return esc(res.text);
      }

      case 'if':
        return evalNodes(
          truthy(resolve(node.path, item, rootData, scope)) ? node.children : node.elseChildren,
          item, rootData, scope
        );

      case 'unless':
        return evalNodes(
          truthy(resolve(node.path, item, rootData, scope)) ? node.elseChildren : node.children,
          item, rootData, scope
        );

      case 'each': {
        var list = resolve(node.path, item, rootData, scope);
        if (!Array.isArray(list)) list = (list == null || list === false) ? [] : [list];
        var buf = '';
        for (var i = 0; i < list.length; i++) {
          var s = {
            '@index': i,
            '@number': i + 1,
            '@first': i === 0,
            '@last': i === list.length - 1
          };
          buf += evalNodes(node.children, list[i], rootData, s);
        }
        return buf;
      }

      default:
        return '';
    }
  }

  function render(tpl, data) {
    return evalNodes(parse(tpl).children, data, data, {});
  }

  /* ---------- 派生字段：模板不拼业务逻辑 ---------- */
  var WEEK = ['日', '一', '二', '三', '四', '五', '六'];

  function derive(data) {
    var d = JSON.parse(JSON.stringify(data || {}));
    var dv = d.derived = d.derived || {};

    if (d.date && /^\d{4}-\d{2}-\d{2}$/.test(d.date)) {
      var dt = new Date(d.date + 'T00:00:00+08:00');
      dv.year = String(dt.getFullYear());
      dv.month = String(dt.getMonth() + 1).padStart(2, '0');
      dv.day = String(dt.getDate()).padStart(2, '0');
      dv.weekday = '星期' + WEEK[dt.getDay()];
      if (d.time && /^\d{2}:\d{2}$/.test(d.time)) {
        dv.targetISO = d.date + 'T' + d.time + ':00+08:00';
      }
    }
    /* 没有 date 的分类（公司 / 产品 / 作品集 / 简历）也要有年份可用，
     * 否则页脚里的 {{derived.year}} 会渲染成空。 */
    if (!dv.year) { dv.year = String(new Date().getFullYear()); }
    dv.buildTime = new Date().toISOString();

    /* 被隐藏的区块：模板用 {{#unless derived.hidden.<区块 id>}} 包住可选区块，
     * 这样「删掉一页」只是往 hiddenSections 里加一个 id，模板本身不用改。 */
    dv.hidden = {};
    if (Array.isArray(d.hiddenSections)) {
      d.hiddenSections.forEach(function (id) { if (id) dv.hidden[id] = true; });
    }

    /* 联系方式「有没有填」：模板语法没有「或」，需要判断多个字段时用这个派生值 */
    var c = d.contact;
    dv.hasContact = !!(c && (c.phone || c.email || c.wechat || c.hours || c.address || c.mapUrl));
    return d;
  }

  return { render: render, parse: parse, derive: derive, esc: esc, get: get };
});
