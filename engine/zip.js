/*!
 * 极简 ZIP 打包（零依赖，Node 与浏览器通用）
 *
 *   SBZip.create([{ name: 'index.html', data: '…' }, { name: 'photos/a.jpg', data: Uint8Array }]) → Uint8Array
 *
 * 只用「存储」方式，不做压缩：图片本身已经是压缩格式，HTML/CSS/JS 很小，
 * 省掉压缩能少写一套 deflate，兼容性也最好（Windows 资源管理器、macOS 归档实用工具都能直接打开）。
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.SBZip = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  /* CRC32 查表 */
  var TABLE = (function () {
    var t = new Uint32Array(256);
    for (var n = 0; n < 256; n++) {
      var c = n;
      for (var k = 0; k < 8; k++) c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
      t[n] = c >>> 0;
    }
    return t;
  })();

  function crc32(bytes) {
    var c = 0xffffffff;
    for (var i = 0; i < bytes.length; i++) c = TABLE[(c ^ bytes[i]) & 0xff] ^ (c >>> 8);
    return (c ^ 0xffffffff) >>> 0;
  }

  function toBytes(data) {
    if (typeof data === 'string') return new TextEncoder().encode(data);
    if (data instanceof Uint8Array) return data;
    if (data && data.buffer instanceof ArrayBuffer) return new Uint8Array(data.buffer, data.byteOffset, data.byteLength);
    throw new Error('zip：不认识的数据类型');
  }

  function dosStamp(d) {
    return {
      time: ((d.getHours() << 11) | (d.getMinutes() << 5) | (d.getSeconds() >> 1)) & 0xffff,
      date: (((d.getFullYear() - 1980) << 9) | ((d.getMonth() + 1) << 5) | d.getDate()) & 0xffff
    };
  }

  /**
   * @param {{name:string, data:string|Uint8Array}[]} entries  文件名用 / 分隔
   * @param {Date} [when]  文件时间
   * @returns {Uint8Array} zip 字节
   */
  function create(entries, when) {
    if (!Array.isArray(entries) || !entries.length) throw new Error('zip：没有文件可以打包');
    var stamp = dosStamp(when || new Date());
    var enc = new TextEncoder();
    var locals = [];
    var central = [];
    var offset = 0;

    entries.forEach(function (e) {
      if (!e || !e.name) throw new Error('zip：文件缺少名字');
      var nameBytes = enc.encode(e.name);
      var data = toBytes(e.data);
      var crc = crc32(data);

      /* 本地文件头 */
      var head = new Uint8Array(30 + nameBytes.length);
      var hv = new DataView(head.buffer);
      hv.setUint32(0, 0x04034b50, true);
      hv.setUint16(4, 20, true);      /* 解压所需版本 */
      hv.setUint16(6, 0x0800, true);  /* 文件名是 UTF-8 */
      hv.setUint16(8, 0, true);       /* 0 = 存储，不压缩 */
      hv.setUint16(10, stamp.time, true);
      hv.setUint16(12, stamp.date, true);
      hv.setUint32(14, crc, true);
      hv.setUint32(18, data.length, true);
      hv.setUint32(22, data.length, true);
      hv.setUint16(26, nameBytes.length, true);
      hv.setUint16(28, 0, true);
      head.set(nameBytes, 30);
      locals.push(head, data);

      /* 中央目录条目 */
      var cd = new Uint8Array(46 + nameBytes.length);
      var cv = new DataView(cd.buffer);
      cv.setUint32(0, 0x02014b50, true);
      cv.setUint16(4, 20, true);
      cv.setUint16(6, 20, true);
      cv.setUint16(8, 0x0800, true);
      cv.setUint16(10, 0, true);
      cv.setUint16(12, stamp.time, true);
      cv.setUint16(14, stamp.date, true);
      cv.setUint32(16, crc, true);
      cv.setUint32(20, data.length, true);
      cv.setUint32(24, data.length, true);
      cv.setUint16(28, nameBytes.length, true);
      cv.setUint16(30, 0, true);
      cv.setUint16(32, 0, true);
      cv.setUint16(34, 0, true);
      cv.setUint16(36, 0, true);
      cv.setUint32(38, 0, true);
      cv.setUint32(42, offset, true);
      cd.set(nameBytes, 46);
      central.push(cd);

      offset += head.length + data.length;
    });

    var cdSize = central.reduce(function (a, c) { return a + c.length; }, 0);

    /* 中央目录结束记录 */
    var end = new Uint8Array(22);
    var ev = new DataView(end.buffer);
    ev.setUint32(0, 0x06054b50, true);
    ev.setUint16(4, 0, true);
    ev.setUint16(6, 0, true);
    ev.setUint16(8, entries.length, true);
    ev.setUint16(10, entries.length, true);
    ev.setUint32(12, cdSize, true);
    ev.setUint32(16, offset, true);
    ev.setUint16(20, 0, true);

    var out = new Uint8Array(offset + cdSize + end.length);
    var pos = 0;
    locals.forEach(function (b) { out.set(b, pos); pos += b.length; });
    central.forEach(function (b) { out.set(b, pos); pos += b.length; });
    out.set(end, pos);
    return out;
  }

  return { create: create, crc32: crc32 };
});
