// ========================================
// VFINAL - 极简正确版本
// 1. fetch → 拿到数据 → HanziWriter.create(charData: data)
// 2. animateStroke(1) = 第1笔, animateStroke(2) = 第2笔, ...
// 3. 播放/跳转均通过"重建writer + 快速动画到目标"实现
// ========================================

(function () {
  'use strict';

  var $ = function (id) { return document.getElementById(id); };

  var charInput   = $('charInput');
  var searchBtn   = $('searchBtn');
  var searchHint  = $('searchHint');
  var gradeTabs   = $('gradeTabs');
  var charGrid    = $('charGrid');
  var emptyState  = $('emptyState');
  var strokeCt    = $('strokeContent');
  var charTarget  = $('characterTarget');
  var strokeLabel = $('currentStrokeLabel');
  var nameLabel   = $('strokeNameLabel');
  var pinyinLabel = $('pinyinLabel');
  var radicalLbl  = $('radicalLabel');
  var countLabel  = $('countLabel');
  var thumbList   = $('strokeList');
  var speedSlide  = $('speedSlider');
  var speedVal    = $('speedValue');

  var btnFirst = $('btnFirst');
  var btnPrev  = $('btnPrev');
  var btnPlay  = $('btnPlay');
  var btnNext  = $('btnNext');
  var btnLast  = $('btnLast');

  var writer  = null;
  var curChar = '';
  var total   = 0;
  var drawn   = 0;   // 已画完的笔画数: 0=无, 1=第1笔, total=全部
  var playing = false;
  var speed   = 1;
  var grade   = 1;
  var busy    = false;
  var data    = null; // 笔画JSON数据
  var DATA_BASE = 'https://cdn.jsdelivr.net/npm/hanzi-writer-data@2.0/';

  // ====== 田字格 / 米字格 (CSS background) ======
  function tianZiGe() {
    // 外框 + 横竖中线（虚线）+ 两条对角线（米字格），对角线从外框四角交叉
    var svg = '<svg xmlns="http://www.w3.org/2000/svg" width="300" height="300">' +
      '<rect x="4" y="4" width="292" height="292" fill="#fafafa" stroke="#aaa" stroke-width="1.5"/>' +
      // 横中线、竖中线（主辅助线，稍深）
      '<line x1="4" y1="150" x2="296" y2="150" stroke="#d5d5d5" stroke-width="1" stroke-dasharray="6,4"/>' +
      '<line x1="150" y1="4" x2="150" y2="296" stroke="#d5d5d5" stroke-width="1" stroke-dasharray="6,4"/>' +
      // 米字格对角线（从外框四角交叉，浅虚线，不抢笔画）
      '<line x1="4" y1="4" x2="296" y2="296" stroke="#e3e3e3" stroke-width="0.8" stroke-dasharray="3,3"/>' +
      '<line x1="296" y1="4" x2="4" y2="296" stroke="#e3e3e3" stroke-width="0.8" stroke-dasharray="3,3"/></svg>';
    charTarget.style.backgroundImage = 'url("data:image/svg+xml,' + encodeURIComponent(svg) + '")';
    charTarget.style.backgroundSize = '300px 300px';
    charTarget.style.backgroundPosition = 'center';
    charTarget.style.backgroundRepeat = 'no-repeat';
  }

  function clearTianZiGe() {
    charTarget.style.backgroundImage = '';
  }

  // ====== 创建 writer（直接传 charData，零网络延迟） ======
  function createWriter(targetDrawn) {
    // 清理旧 writer
    if (writer) { try { writer.hideCharacter(); } catch (e) {}; writer = null; }
    charTarget.innerHTML = '';
    tianZiGe();

    drawn = targetDrawn;
    busy = true;
    updateBtns();

    if (!data) { show404(); return; }

    writer = HanziWriter.create(charTarget, curChar, {
      width: 280, height: 280, padding: 15,
      charData: data,       // 直接传数据！
      showCharacter: false,
      showOutline: true,
      strokeAnimationSpeed: speed,
      delayBetweenStrokes: 1000,
      strokeWidth: 28,
      outlineWidth: 17,
      drawingWidth: 34,
      strokeColor: '#333',
      highlightColor: '#c00',
      outlineColor: '#ccc',
      drawingColor: '#333'
    });

    // 等待 writer 渲染出 svg 后再触发动画
    // 注意：hanzi-writer 3.5 无 onLoad 回调，用轮询 svg 是否生成来判断就绪
    var checkCount = 0;
    var check = setInterval(function () {
      checkCount++;
      var svgs = charTarget.querySelectorAll('svg');
      if (svgs.length >= 1 || checkCount > 60) {
        clearInterval(check);
        afterWriterReady(targetDrawn);
      }
    }, 50);
  }

  function afterWriterReady(targetDrawn) {
    if (!writer) { finish(); return; }

    if (targetDrawn === 0) {
      // 什么都不画，轮廓已经显示了
      setTimeout(finish, 200);
    } else if (targetDrawn === 1) {
      // 仅第一笔：用正常速度播放，让用户清楚看到书写过程
      // 注意：hanzi-writer 的 animateStroke 是 0-based，第一笔传 0
      writer.animateStroke(0, {
        onComplete: function () { finish(); }
      });
    } else {
      // 多笔补齐：用较快速度（但仍可见）逐笔动画到 targetDrawn
      writer.updateStrokeAnimationSpeed(Math.min(speed * 3, 4));
      var i = 0;
      function loop() {
        if (i >= targetDrawn || !writer) {
          if (writer) writer.updateStrokeAnimationSpeed(speed);
          finish();
          return;
        }
        writer.animateStroke(i, { onComplete: function () { i++; loop(); } });
      }
      loop();
    }
  }

  function finish() {
    busy = false;
    updateUI();
  }

  // ====== 加载汉字 ======
  function pick(c) {
    if (c === curChar) { go(0); return; }

    // 清理一切
    stopPlay();
    if (writer) { try { writer.hideCharacter(); } catch (e) {}; writer = null; }
    charTarget.innerHTML = '';
    clearTianZiGe();

    curChar = c;
    total = 0;
    drawn = 0;
    data = null;
    busy = false;
    btnPlay.innerHTML = '▶ 播放';

    charInput.value = c;
    searchHint.textContent = '';
    updateGridHighlight();
    emptyState.style.display = 'none';
    strokeCt.style.display = 'flex';
    thumbList.innerHTML = '';
    strokeLabel.textContent = '加载中...';
    nameLabel.textContent = '';
    updateBtns();

    var url = DATA_BASE + encodeURIComponent(c) + '.json';
    fetch(url)
      .then(function (r) {
        if (r.status === 404) throw new Error('NODATA');
        if (!r.ok) throw new Error('NET');
        return r.json();
      })
      .then(function (d) {
        data = d;
        total = data.strokes.length;
        updateCharInfo();
        createWriter(0); // 初始状态：0笔画
      })
      .catch(function (e) {
        if (e && e.message === 'NET') showNetError();
        else show404();
      });
  }

  // ====== 跳转 ======
  function go(n) {
    if (!curChar || busy || !data) return;
    if (n < 0 || n > total) return;
    stopPlay();
    createWriter(n);
  }

  function step(delta) {
    if (busy || !total) return;
    stopPlay();
    var n = drawn + delta;
    if (n < 0) n = 0;
    if (n > total) n = total;
    go(n);
  }

  // ====== 播放 ======
  function stopPlay() {
    if (!writer) return;
    try { writer.pauseAnimation(); } catch (e) {}
    playing = false;
    btnPlay.innerHTML = '▶ 播放';
  }

  function togglePlay() {
    if (!writer || !total || busy) return;
    if (playing) { stopPlay(); updateUI(); return; }
    if (drawn >= total) {
      go(0);
      setTimeout(function () { if (!busy && writer) startPlay(); }, 600);
      return;
    }
    startPlay();
  }

  function startPlay() {
    playing = true;
    btnPlay.innerHTML = '⏸ 暂停';
    updateBtns();

    var next = drawn; // 下一笔（0-based 索引）
    (function loop() {
      if (!playing || !writer) { onDone(); return; }
      if (next >= total) { drawn = total; onDone(); return; }
      writer.animateStroke(next, {
        onComplete: function () {
          if (!playing || !writer) return;
          drawn = next + 1;
          next++;
          updateStrokeUI();
          renderThumbs();
          loop();
        }
      });
    })();
  }

  function onDone() {
    playing = false;
    btnPlay.innerHTML = '▶ 播放';
    updateUI();
  }

  // ====== UI ======
  function updateUI() { updateStrokeUI(); renderThumbs(); updateBtns(); }

  function updateStrokeUI() {
    if (!total) return;
    if (drawn <= 0) {
      strokeLabel.textContent = '第 0 / ' + total + ' 画';
      nameLabel.textContent = '共 ' + total + ' 笔画';
    } else {
      var name = inferStrokeName(data.medians, drawn - 1);
      strokeLabel.textContent = '第 ' + drawn + ' / ' + total + ' 画';
      nameLabel.textContent = '— ' + name;
    }
  }

  function updateBtns() {
    var ok = total > 0;
    btnPlay.disabled  = !ok || busy;
    btnFirst.disabled = !ok || drawn <= 0 || busy;
    btnPrev.disabled  = !ok || drawn <= 0 || busy;
    btnNext.disabled  = !ok || drawn >= total || busy;
    btnLast.disabled  = !ok || drawn >= total || busy;
    [btnFirst, btnPrev, btnPlay, btnNext, btnLast].forEach(function (b) {
      b.style.opacity = b.disabled ? '0.4' : '1';
      b.style.pointerEvents = b.disabled ? 'none' : '';
    });
  }

  function renderThumbs() {
    if (!total) { thumbList.innerHTML = ''; return; }
    var h = '';
    for (var i = 1; i <= total; i++) {
      h += '<div class="stroke-thumb" data-stroke="' + i + '" title="第' + i + '画">' +
        '<span class="thumb-num">' + i + '</span>' +
        '<svg width="36" height="36" viewBox="0 0 128 128">' +
        '<text x="64" y="100" text-anchor="middle" font-size="90" ' +
        'font-family="KaiTi,STKaiti,serif" fill="#bbb">' + curChar + '</text>' +
        '</svg></div>';
    }
    thumbList.innerHTML = h;
    thumbList.querySelectorAll('.stroke-thumb').forEach(function (t) {
      var n = parseInt(t.dataset.stroke);
      t.classList.remove('done', 'current');
      if (drawn > 0 && n <= drawn) {
        t.classList.add(n === drawn ? 'current' : 'done');
      }
    });
  }

  // ====== 笔画名称推断（基于 medians 几何特征） ======
  // 利用每笔中线坐标数组，分析走向/弯曲/折角判断笔画类型
  function inferStrokeName(medians, idx) {
    if (!medians || !medians[idx] || medians[idx].length < 2) return '笔画';
    var pts = medians[idx];
    var p0 = pts[0];
    var pN = pts[pts.length - 1];
    var dx = pN[0] - p0[0];
    var dy = pN[1] - p0[1];
    var len = Math.sqrt(dx * dx + dy * dy) || 1;
    var angle = Math.atan2(dy, dx) * 180 / Math.PI; // 0=右, 90=下, -90=上

    // 是否含明显折角（相邻线段方向变化大）
    var hasTurn = false;
    var maxTurn = 0;
    for (var i = 1; i < pts.length - 1; i++) {
      var a1 = Math.atan2(pts[i][1] - pts[i - 1][1], pts[i][0] - pts[i - 1][0]);
      var a2 = Math.atan2(pts[i + 1][1] - pts[i][1], pts[i + 1][0] - pts[i][0]);
      var diff = Math.abs(a1 - a2) * 180 / Math.PI;
      if (diff > 180) diff = 360 - diff;
      if (diff > maxTurn) maxTurn = diff;
      if (diff > 35) hasTurn = true;
    }

    // 是否弯曲（折线拟合度低）
    var isCurved = false;
    if (pts.length >= 3) {
      var mid = pts[Math.floor(pts.length / 2)];
      var cross = Math.abs(
        (pN[0] - p0[0]) * (p0[1] - mid[1]) - (p0[0] - mid[0]) * (pN[1] - p0[1])
      ) / len;
      if (cross > len * 0.12) isCurved = true;
    }

    // 归一化角度到 [-90, 90]
    var a = angle;
    if (a > 90) a -= 180;
    if (a < -90) a += 180;

    // 点（极短）
    if (len < 12) return '点';

    // 折类：有折角
    if (hasTurn && maxTurn > 50) {
      // 横折 / 竖折 等：看起笔主方向
      if (Math.abs(a) <= 45) return '横折';
      return '竖折';
    }
    // 钩类：末端有折角但整体方向明确（折角在末尾）
    if (hasTurn && maxTurn <= 50 && pts.length >= 3) {
      var tail = pts[pts.length - 2];
      var tailDx = pN[0] - tail[0], tailDy = pN[1] - tail[1];
      var tailAng = Math.atan2(tailDy, tailDx) * 180 / Math.PI;
      if (Math.abs(tailAng) > 45 && Math.abs(a) <= 45) return '横钩';
      if (Math.abs(tailAng) <= 45 && Math.abs(a) > 45) return '竖钩';
      return '弯钩';
    }

    // 基本方向
    if (isCurved) {
      if (Math.abs(a) <= 45) return '横撇'; // 粗略
      return '弯钩';
    }
    if (Math.abs(a) <= 22.5) return '横';
    if (Math.abs(a) >= 67.5) return (dy > 0) ? '竖' : '竖';
    // 斜向
    if (a > 0) return (a < 45) ? '提' : '撇';
    return (a > -45) ? '提' : '捺';
  }

  // ====== 汉字基本信息（拼音/部首/笔画数） ======
  function updateCharInfo() {
    if (!curChar) return;
    var info = CHAR_INFO[curChar];
    pinyinLabel.textContent = info ? info[0] : '—';
    radicalLbl.textContent  = info ? info[1] : '—';
    countLabel.textContent  = total ? total + ' 画' : '—';
  }

  // ====== 404 / 网络错误 ======
  function show404() {
    charTarget.innerHTML = '<div style="text-align:center;color:#e74c3c;padding:40px;">' +
      '<p style="font-size:48px;">⚠️</p>' +
      '<p style="margin-top:12px;font-size:15px;">暂无 <b>' + curChar + '</b> 的笔画数据</p>' +
      '<p style="font-size:12px;color:#999;margin-top:6px;">请尝试其他常用汉字</p></div>';
    total = 0; drawn = 0; busy = false;
    clearTianZiGe();
    thumbList.innerHTML = ''; nameLabel.textContent = ''; strokeLabel.textContent = '';
    pinyinLabel.textContent = '—'; radicalLbl.textContent = '—'; countLabel.textContent = '—';
    updateBtns();
  }

  function showNetError() {
    charTarget.innerHTML = '<div style="text-align:center;color:#e67e22;padding:40px;">' +
      '<p style="font-size:48px;">📡</p>' +
      '<p style="margin-top:12px;font-size:15px;">网络连接失败</p>' +
      '<p style="font-size:12px;color:#999;margin-top:6px;">无法加载 <b>' + curChar + '</b> 的笔画数据，请检查网络后重试</p></div>';
    total = 0; drawn = 0; busy = false;
    clearTianZiGe();
    thumbList.innerHTML = ''; nameLabel.textContent = ''; strokeLabel.textContent = '';
    pinyinLabel.textContent = '—'; radicalLbl.textContent = '—'; countLabel.textContent = '—';
    updateBtns();
  }

  // ====== 字表 ======
  function switchGrade(g) {
    grade = g;
    gradeTabs.querySelectorAll('.grade-tab').forEach(function (t) {
      t.classList.toggle('active', parseInt(t.dataset.grade) === g);
    });
    renderCharGrid(g);
  }

  function renderCharGrid(g) {
    var chars = CHAR_DATA[g] || [];
    charGrid.innerHTML = chars.length
      ? chars.map(function (c) { return '<div class="char-item" data-char="' + c + '">' + c + '</div>'; }).join('')
      : '<div style="grid-column:1/-1;text-align:center;color:#999;padding:20px;">暂无字表</div>';
    updateGridHighlight();
  }

  function updateGridHighlight() {
    charGrid.querySelectorAll('.char-item').forEach(function (it) {
      it.classList.toggle('active', it.dataset.char === curChar);
    });
  }

  // ====== 搜索 ======
  function doSearch() {
    var c = charInput.value.trim();
    searchHint.textContent = '';
    if (!c) { searchHint.textContent = '请输入一个汉字'; return; }
    if (c.length > 1) { searchHint.textContent = '每次只能查询一个汉字'; return; }
    if (!/^[一-鿿]$/.test(c)) { searchHint.textContent = '请输入中文汉字'; return; }
    pick(c);
  }

  // ====== 绑定 ======
  function bindAll() {
    searchBtn.addEventListener('click', doSearch);
    charInput.addEventListener('keydown', function (e) { if (e.key === 'Enter') doSearch(); });
    charInput.addEventListener('input', function () { searchHint.textContent = ''; });
    gradeTabs.addEventListener('click', function (e) {
      var t = e.target.closest('.grade-tab'); if (t) switchGrade(parseInt(t.dataset.grade));
    });
    charGrid.addEventListener('click', function (e) {
      var t = e.target.closest('.char-item'); if (t && t.dataset.char) pick(t.dataset.char);
    });
    btnPlay.addEventListener('click', togglePlay);
    btnPrev.addEventListener('click', function () { step(-1); });
    btnNext.addEventListener('click', function () { step(1); });
    btnFirst.addEventListener('click', function () { go(1); });
    btnLast.addEventListener('click', function () { go(total); });
    speedSlide.addEventListener('input', function () {
      speed = parseFloat(this.value); speedVal.textContent = speed + 'x';
    });
    thumbList.addEventListener('click', function (e) {
      var t = e.target.closest('.stroke-thumb');
      if (t) { var n = parseInt(t.dataset.stroke); if (!isNaN(n)) go(n); }
    });
    document.addEventListener('keydown', function (e) {
      if (!curChar) return;
      if (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA') return;
      switch (e.key) {
        case ' ': e.preventDefault(); togglePlay(); break;
        case 'ArrowLeft':  e.preventDefault(); step(-1); break;
        case 'ArrowRight': e.preventDefault(); step(1); break;
        case 'ArrowUp':    e.preventDefault(); go(1); break;
        case 'ArrowDown':  e.preventDefault(); go(total); break;
        case 'r': case 'R': e.preventDefault(); go(0); break;
      }
    });
  }

  function init() { renderCharGrid(1); bindAll(); setTimeout(function () { charInput.focus(); }, 300); }
  init();
})();
