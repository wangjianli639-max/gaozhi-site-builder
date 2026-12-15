/*!
 * site-builder 公共运行时 v1.0
 * 模板只声明 data-* 标签，行为全部在这里。零依赖、零外链。
 *   data-reveal          滚动渐入
 *   data-lightbox        图片灯箱
 *   data-countdown       倒计时（值为 ISO 时间），子元素 data-cd="d|h|m|s"
 *   data-music           背景音乐开关（配 <audio id="bgm">）
 *   data-film            视频容器：data-film-video / data-film-play
 *   data-copy            复制文本
 *   data-top             返回顶部
 */
(function () {
  'use strict';

  var reduceMotion = window.matchMedia &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  /* ---------- 1. iOS 100vh 修正 ---------- */
  function fixVh() {
    document.documentElement.style.setProperty('--vh', (window.innerHeight * 0.01) + 'px');
  }
  fixVh();
  window.addEventListener('resize', fixVh);

  /* ---------- 2. 滚动渐入 ---------- */
  var reveals = document.querySelectorAll('[data-reveal]');
  if (reveals.length) {
    if (reduceMotion || !('IntersectionObserver' in window)) {
      reveals.forEach(function (el) { el.classList.add('is-in'); });
    } else {
      var io = new IntersectionObserver(function (entries) {
        entries.forEach(function (e) {
          if (e.isIntersecting) { e.target.classList.add('is-in'); io.unobserve(e.target); }
        });
      }, { threshold: 0.12 });
      reveals.forEach(function (el) { io.observe(el); });

      /* 兜底：观察器没回话（部分内嵌浏览器、截图工具、性能受限）时，
         1.2 秒后把已经在视口里的元素直接显示，避免整页空白 */
      setTimeout(function () {
        reveals.forEach(function (el) {
          if (el.classList.contains('is-in')) return;
          var r = el.getBoundingClientRect();
          if (r.top < window.innerHeight * 1.2 && r.bottom > -window.innerHeight * 0.2) {
            el.classList.add('is-in');
          }
        });
      }, 1200);
    }
  }

  /* ---------- 3. 图片灯箱 ---------- */
  var imgs = Array.prototype.slice.call(document.querySelectorAll('img[data-lightbox]'));
  if (imgs.length) {
    var lb = document.createElement('div');
    lb.className = 'sb-lightbox';
    lb.setAttribute('role', 'dialog');
    lb.setAttribute('aria-modal', 'true');
    lb.innerHTML =
      '<img alt="">' +
      '<div class="sb-lb-ctrl">' +
      '<button type="button" class="sb-lb-prev" aria-label="上一张">←</button>' +
      '<span class="sb-lb-count"></span>' +
      '<button type="button" class="sb-lb-next" aria-label="下一张">→</button>' +
      '</div>' +
      '<div class="sb-lb-tip">左右滑动观看 · 点空白处收起</div>';
    document.body.appendChild(lb);

    var lbImg = lb.querySelector('img');
    var lbCount = lb.querySelector('.sb-lb-count');
    var idx = 0, startX = 0;

    function show(i) {
      idx = (i + imgs.length) % imgs.length;
      lbImg.src = imgs[idx].currentSrc || imgs[idx].src;
      lbImg.alt = imgs[idx].alt || '';
      lbCount.textContent = String(idx + 1).padStart(2, '0') + ' / ' + String(imgs.length).padStart(2, '0');
    }
    function open(i) { show(i); lb.classList.add('is-open'); document.body.style.overflow = 'hidden'; }
    function close() { lb.classList.remove('is-open'); document.body.style.overflow = ''; }

    imgs.forEach(function (img, i) {
      img.addEventListener('click', function (e) { e.stopPropagation(); open(i); });
    });
    lb.querySelector('.sb-lb-prev').addEventListener('click', function (e) { e.stopPropagation(); show(idx - 1); });
    lb.querySelector('.sb-lb-next').addEventListener('click', function (e) { e.stopPropagation(); show(idx + 1); });
    lbImg.addEventListener('click', function (e) { e.stopPropagation(); });
    lb.addEventListener('click', close);
    lb.addEventListener('touchstart', function (e) { startX = e.changedTouches[0].clientX; }, { passive: true });
    lb.addEventListener('touchend', function (e) {
      var dx = e.changedTouches[0].clientX - startX;
      if (Math.abs(dx) > 45) show(idx + (dx < 0 ? 1 : -1));
    }, { passive: true });
    document.addEventListener('keydown', function (e) {
      if (!lb.classList.contains('is-open')) return;
      if (e.key === 'Escape') close();
      if (e.key === 'ArrowLeft') show(idx - 1);
      if (e.key === 'ArrowRight') show(idx + 1);
    });
  }

  /* ---------- 4. 倒计时 ---------- */
  var cds = document.querySelectorAll('[data-countdown]');
  if (cds.length) {
    var pad = function (n) { return String(n).padStart(2, '0'); };
    var tick = function () {
      cds.forEach(function (box) {
        var target = new Date(box.getAttribute('data-countdown')).getTime();
        var diff = Math.max(0, target - Date.now());
        var d = Math.floor(diff / 864e5); diff -= d * 864e5;
        var h = Math.floor(diff / 36e5); diff -= h * 36e5;
        var m = Math.floor(diff / 6e4); diff -= m * 6e4;
        var s = Math.floor(diff / 1e3);
        var set = function (k, v) {
          var el = box.querySelector('[data-cd="' + k + '"]');
          if (el) el.textContent = v;
        };
        set('d', d); set('h', pad(h)); set('m', pad(m)); set('s', pad(s));
      });
    };
    tick();
    setInterval(tick, 1000);
  }

  /* ---------- 5. 背景音乐（必须由点击触发） ---------- */
  var bgm = document.getElementById('bgm');
  var musicBtn = document.querySelector('[data-music]');
  if (bgm && musicBtn) {
    var wanted = true, raf = 0;

    var fade = function (to, ms, done) {
      cancelAnimationFrame(raf);
      var from = bgm.volume, t0 = performance.now();
      var step = function (now) {
        var p = Math.min(1, (now - t0) / ms);
        bgm.volume = Math.max(0, Math.min(1, from + (to - from) * (1 - Math.pow(1 - p, 3))));
        if (p < 1) raf = requestAnimationFrame(step);
        else if (done) done();
      };
      raf = requestAnimationFrame(step);
    };
    var ui = function () {
      var playing = !bgm.paused;
      musicBtn.classList.toggle('is-playing', playing);
      musicBtn.setAttribute('aria-pressed', String(playing));
      var label = musicBtn.querySelector('[data-music-label]');
      if (label) label.textContent = playing ? '音乐播放中' : '开启音乐';
    };
    var play = function () {
      var p = bgm.play();
      if (p && p.then) {
        p.then(function () { fade(0.32, 1600); ui(); }).catch(function () { ui(); });
      }
    };

    bgm.volume = 0;
    musicBtn.addEventListener('click', function () {
      if (bgm.paused) { wanted = true; play(); }
      else { wanted = false; fade(0, 350, function () { bgm.pause(); ui(); }); }
    });
    bgm.addEventListener('play', ui);
    bgm.addEventListener('pause', ui);
    bgm.addEventListener('ended', function () { bgm.currentTime = 0; if (wanted) play(); });
    document.addEventListener('visibilitychange', function () {
      if (document.hidden) bgm.pause();
      else if (wanted && !bgm.paused) play();
    });
  }

  /* ---------- 6. 视频：原声互斥 + 离开画面自动暂停 ---------- */
  var films = Array.prototype.slice.call(document.querySelectorAll('[data-film]'));
  if (films.length) {
    var allVideos = films.map(function (f) { return f.querySelector('[data-film-video]'); }).filter(Boolean);

    films.forEach(function (box) {
      var video = box.querySelector('[data-film-video]');
      var btn = box.querySelector('[data-film-play]');
      if (!video || !btn) return;

      btn.addEventListener('click', function () {
        allVideos.forEach(function (v) { if (v !== video && !v.paused) v.pause(); });
        if (video.ended) video.currentTime = 0;
        video.controls = true;
        var p = video.play();
        if (p && p.catch) p.catch(function () { video.controls = true; });
      });
      video.addEventListener('play', function () { box.classList.add('is-playing'); });
      video.addEventListener('pause', function () { if (!video.ended) box.classList.remove('is-playing'); });
      video.addEventListener('ended', function () { box.classList.remove('is-playing'); video.controls = false; });

      if ('IntersectionObserver' in window) {
        new IntersectionObserver(function (entries) {
          entries.forEach(function (e) { if (!e.isIntersecting && !video.paused) video.pause(); });
        }, { threshold: 0.08 }).observe(box);
      }
    });
  }

  /* ---------- 7. 复制文本 ---------- */
  document.querySelectorAll('[data-copy]').forEach(function (btn) {
    var original = btn.textContent;
    btn.addEventListener('click', function () {
      var text = btn.getAttribute('data-copy');
      var ok = function () {
        btn.textContent = '已复制 ✓';
        setTimeout(function () { btn.textContent = original; }, 2200);
      };
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(text).then(ok, fallback);
      } else fallback();

      function fallback() {
        var ta = document.createElement('textarea');
        ta.value = text;
        document.body.appendChild(ta);
        ta.select();
        try { document.execCommand('copy'); ok(); } catch (e) {}
        ta.remove();
      }
    });
  });

  /* ---------- 8. 返回顶部 ---------- */
  var topBtn = document.querySelector('[data-top]');
  if (topBtn) {
    topBtn.addEventListener('click', function () {
      window.scrollTo({ top: 0, behavior: reduceMotion ? 'auto' : 'smooth' });
    });
  }
})();
