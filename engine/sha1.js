/*!
 * SHA-1 摘要（零依赖，Node 与浏览器通用）
 *
 *   SBSha1.sha1Hex(Uint8Array) → 'da39a3ee…'（40 位小写十六进制）
 *
 * 用途：Netlify 部署接口要求先报每个文件的 SHA-1，再上传内容。
 * 浏览器自带的 crypto.subtle 只在安全上下文可用（http:// 局域网地址就没有），
 * 所以这里自带一份实现，任何环境都能算。
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.SBSha1 = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  function toBytes(data) {
    if (typeof data === 'string') return new TextEncoder().encode(data);
    if (data instanceof Uint8Array) return data;
    if (data && data.buffer instanceof ArrayBuffer) return new Uint8Array(data.buffer, data.byteOffset, data.byteLength);
    throw new Error('sha1：不认识的数据类型');
  }

  function sha1Hex(input) {
    var bytes = toBytes(input);
    var bits = bytes.length * 8;
    /* 补一位 1、补 0，再留 8 字节写长度，总长凑成 64 的倍数 */
    var total = Math.ceil((bytes.length + 9) / 64) * 64;
    var buf = new Uint8Array(total);
    buf.set(bytes);
    buf[bytes.length] = 0x80;
    var dv = new DataView(buf.buffer);
    dv.setUint32(total - 8, Math.floor(bits / 4294967296), false);
    dv.setUint32(total - 4, bits >>> 0, false);

    var h0 = 0x67452301, h1 = 0xEFCDAB89, h2 = 0x98BADCFE, h3 = 0x10325476, h4 = 0xC3D2E1F0;
    var w = new Int32Array(80);

    for (var off = 0; off < total; off += 64) {
      var i;
      for (i = 0; i < 16; i++) w[i] = dv.getInt32(off + i * 4, false);
      for (i = 16; i < 80; i++) {
        var t = w[i - 3] ^ w[i - 8] ^ w[i - 14] ^ w[i - 16];
        w[i] = (t << 1) | (t >>> 31);
      }
      var a = h0, b = h1, c = h2, d = h3, e = h4;
      for (i = 0; i < 80; i++) {
        var f, k;
        if (i < 20) { f = (b & c) | (~b & d); k = 0x5A827999; }
        else if (i < 40) { f = b ^ c ^ d; k = 0x6ED9EBA1; }
        else if (i < 60) { f = (b & c) | (b & d) | (c & d); k = 0x8F1BBCDC; }
        else { f = b ^ c ^ d; k = 0xCA62C1D6; }
        var tmp = (((a << 5) | (a >>> 27)) + f + e + k + w[i]) | 0;
        e = d; d = c; c = (b << 30) | (b >>> 2); b = a; a = tmp;
      }
      h0 = (h0 + a) | 0; h1 = (h1 + b) | 0; h2 = (h2 + c) | 0; h3 = (h3 + d) | 0; h4 = (h4 + e) | 0;
    }

    return [h0, h1, h2, h3, h4].map(function (v) {
      return ('00000000' + (v >>> 0).toString(16)).slice(-8);
    }).join('');
  }

  return { sha1Hex: sha1Hex };
});
