(function () {
  'use strict';

  var QUICK_TOPICS = [
    'Why do seasons happen?',
    'How does photosynthesis work?',
    'What is Ohm law?',
  ];

  var LINK_COLORS = ['#0071e3', '#f59e0b', '#1e8e4e', '#a53cff', '#d64545'];
  var COL_LEFT_X = 48;
  var COL_RIGHT_X = 470;
  var NODE_W = 340;
  var ROW_START_Y = 148;
  var ROW_MIN_GAP = 72;

  var state = {
    open: false,
    phase: 'compose', // compose | loading | board | error
    topic: '',
    language: 'en',
    imageBase64: '',
    imageMime: '',
    imageName: '',
    imagePreviewUrl: '',
    explanation: null,
    isMock: false,
    revealedCount: 0,
    showCheck: false,
    selectedStep: -1,
    // Dynamic collision-free node positions measured from actual DOM heights
    layoutPositions: [],
    usedDiagrams: {},
    usedPhotoUrls: {},
    // Camera state for 2D infinite pan & zoom
    camX: 0,
    camY: 0,
    zoom: 1,
    dragging: false,
    dragStartX: 0,
    dragStartY: 0,
    camStartX: 0,
    camStartY: 0,
    // Auto mode ON by default — waits for voice + pencil to FINISH before advancing!
    playing: true,
    speakOn: true,
    speechRate: 1,
    activeUtterance: null,
    beatTimers: [],
    advanceTimer: null,
    boardTypingDone: false,
    voiceDone: false,
    currentStepIdx: -1,
    voicesReady: false,
    answered: null,
    qaNotes: [],
    askBusy: false,
    nudgeOpen: false,
    listening: false,
    recognition: null,
    errorTitle: '',
    errorNext: '',
    reelByStep: {},
    photoCache: {},
    viewEl: null,
    headEl: null,
    bodyEl: null,
    titleEl: null,
    fitBtnEl: null,
    headRightEl: null,
    zoomPillEl: null,
    zoomValEl: null,
    stageEl: null,
    worldEl: null,
    hudPathEl: null,
    dockEl: null,
    abortCtrl: null,
  };

  function el(tag, attrs, children) {
    var node = document.createElement(tag);
    if (attrs) {
      Object.keys(attrs).forEach(function (k) {
        if (k === 'class') node.className = attrs[k];
        else if (k === 'text') node.textContent = attrs[k];
        else if (k.indexOf('on') === 0 && typeof attrs[k] === 'function') {
          node.addEventListener(k.slice(2).toLowerCase(), attrs[k]);
        } else if (attrs[k] !== false && attrs[k] !== null && attrs[k] !== undefined) {
          node.setAttribute(k, String(attrs[k]));
        }
      });
    }
    if (children) {
      children.forEach(function (c) {
        if (c) node.appendChild(typeof c === 'string' ? document.createTextNode(c) : c);
      });
    }
    return node;
  }

  function svgEl(tag, attrs, text) {
    var n = document.createElementNS('http://www.w3.org/2000/svg', tag);
    if (attrs) {
      Object.keys(attrs).forEach(function (k) {
        n.setAttribute(k, String(attrs[k]));
      });
    }
    if (text !== undefined) n.textContent = text;
    return n;
  }

  function uiIcon(name, size) {
    var sz = String(size || 18);
    var svg = svgEl('svg', {
      width: sz,
      height: sz,
      viewBox: '0 0 24 24',
      fill: 'none',
      stroke: 'currentColor',
      'stroke-width': '1.9',
      'stroke-linecap': 'round',
      'stroke-linejoin': 'round',
      'aria-hidden': 'true',
      style: 'display:block;flex:none',
    });
    if (name === 'mic') {
      svg.appendChild(svgEl('rect', { x: 9, y: 3, width: 6, height: 11, rx: 3 }));
      svg.appendChild(svgEl('path', { d: 'M5 11a7 7 0 0 0 14 0M12 18v3M8 21h8' }));
    } else if (name === 'volume') {
      svg.appendChild(svgEl('path', { d: 'M11 5 6 9H3v6h3l5 4V5z' }));
      svg.appendChild(svgEl('path', { d: 'M15.5 8.5a5 5 0 0 1 0 7M18.5 5.5a9 9 0 0 1 0 13' }));
    } else if (name === 'mute') {
      svg.appendChild(svgEl('path', { d: 'M11 5 6 9H3v6h3l5 4V5z' }));
      svg.appendChild(svgEl('path', { d: 'm22 9-6 6M16 9l6 6' }));
    } else if (name === 'pause') {
      svg.appendChild(svgEl('rect', { x: 7, y: 5, width: 3.5, height: 14, rx: 1, fill: 'currentColor', stroke: 'none' }));
      svg.appendChild(svgEl('rect', { x: 13.5, y: 5, width: 3.5, height: 14, rx: 1, fill: 'currentColor', stroke: 'none' }));
    } else if (name === 'play') {
      svg.appendChild(svgEl('path', { d: 'M7 5v14l11-7z', fill: 'currentColor', stroke: 'none' }));
    } else if (name === 'hand') {
      svg.appendChild(svgEl('path', { d: 'M18 11V6a1.5 1.5 0 0 0-3 0v4M15 10V4.5a1.5 1.5 0 0 0-3 0V10M12 10V5.5a1.5 1.5 0 0 0-3 0V12M9 12V9a1.5 1.5 0 0 0-3 0v4.5a6.5 6.5 0 0 0 13 0V9a1.5 1.5 0 0 0-3 0' }));
    } else if (name === 'focus') {
      svg.appendChild(svgEl('path', { d: 'M4 8V5a1 1 0 0 1 1-1h3M16 4h3a1 1 0 0 1 1 1v3M20 16v3a1 1 0 0 1-1 1h-3M8 20H5a1 1 0 0 1-1-1v-3' }));
      svg.appendChild(svgEl('circle', { cx: 12, cy: 12, r: 2.2, fill: 'currentColor', stroke: 'none' }));
    } else if (name === 'pencil') {
      svg.appendChild(svgEl('path', { d: 'M17 3a2.8 2.8 0 0 1 4 4L7.5 20.5 2 22l1.5-5.5L17 3z' }));
    } else if (name === 'send') {
      svg.appendChild(svgEl('path', { d: 'M12 19V5M5 12l7-7 7 7' }));
    } else if (name === 'back') {
      svg.appendChild(svgEl('path', { d: 'm15 6-6 6 6 6' }));
    } else if (name === 'check') {
      svg.appendChild(svgEl('path', { d: 'm5 12.5 4.5 4.5L19 7.5' }));
    }
    return svg;
  }

  function clearBeatTimers() {
    state.beatTimers.forEach(function (id) {
      clearInterval(id);
      clearTimeout(id);
    });
    state.beatTimers = [];
    if (state.advanceTimer) {
      clearTimeout(state.advanceTimer);
      state.advanceTimer = null;
    }
    state.boardTypingDone = false;
    state.voiceDone = false;
  }

  /* ---------------- Humanized Natural Voice Engine ---------------- */

  function ensureVoicesLoaded() {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;
    try {
      var list = window.speechSynthesis.getVoices();
      if (list && list.length) state.voicesReady = true;
      if (typeof window.speechSynthesis.onvoiceschanged !== 'undefined') {
        window.speechSynthesis.onvoiceschanged = function () {
          state.voicesReady = true;
        };
      }
    } catch (e) {
      // ignore
    }
  }

  function pickNaturalVoice(lang) {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) return null;
    var voices = window.speechSynthesis.getVoices() || [];
    if (!voices.length) return null;
    var isHinglish = lang === 'hinglish';
    var preferred = isHinglish
      ? ['neerja', 'heera', 'rishi', 'india', 'en-in', 'google हिन्दी', 'natural', 'neural']
      : [
          'aria',
          'ava',
          'jenny',
          'sonia',
          'samantha',
          'libby',
          'natasha',
          'natural',
          'neural',
          'online',
          'google us english',
          'google uk english female',
          'daniel',
        ];
    var best = null;
    var bestScore = -1;
    for (var i = 0; i < voices.length; i++) {
      var v = voices[i];
      var vLang = (v.lang || '').toLowerCase();
      var name = ((v.name || '') + ' ' + vLang).toLowerCase();
      // Hard filter: NEVER pick a non-English/non-Hindi voice (e.g. Japanese, Korean, etc.)
      if (isHinglish) {
        if (!/^(en|hi)(-|$)/.test(vLang)) continue;
      } else {
        if (!/^en(-|$)/.test(vLang)) continue;
      }
      var score = 0;
      if (isHinglish && /^(en-in|hi-in|hi)/.test(vLang)) score += 50;
      else if (!isHinglish && /^en(-|_)/i.test(vLang)) score += 30;
      if (/natural|neural|online/.test(name)) score += 40;
      if (/aria|ava|jenny|sonia|samantha|neerja|libby|google/.test(name)) score += 18;
      if (/microsoft david|espeak|festival|compact/.test(name)) score -= 25;
      for (var p = 0; p < preferred.length; p++) {
        if (name.indexOf(preferred[p]) !== -1) score += preferred.length - p;
      }
      if (v.localService === false) score += 6;
      if (score > bestScore) {
        bestScore = score;
        best = v;
      }
    }
    return best;
  }

  function stopSpeech() {
    state.activeUtterance = null;
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      try {
        window.speechSynthesis.cancel();
      } catch (e) {
        // ignore
      }
    }
  }

  function speakSynced(text, wordSpans, onDone) {
    if (!state.speakOn || !text) return false;
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) return false;
    stopSpeech();
    try {
      var u = new SpeechSynthesisUtterance(text);
      var voice = pickNaturalVoice(state.language);
      if (voice) {
        u.voice = voice;
        u.lang = voice.lang;
      } else {
        u.lang = state.language === 'hinglish' ? 'en-IN' : 'en-US';
      }
      // Natural warm teacher pacing scaled by user speed pill (0.85x..1.5x)
      u.rate = 0.94 * (state.speechRate || 1);
      u.pitch = 1.02;
      u.volume = 1;
      var gotBoundary = false;
      var finished = false;

      var wordOffsets = [];
      var cursor = 0;
      var parts = text.split(/\s+/).filter(Boolean);
      for (var i = 0; i < parts.length; i++) {
        var pos = text.indexOf(parts[i], cursor);
        if (pos === -1) pos = cursor;
        wordOffsets.push(pos);
        cursor = pos + parts[i].length;
      }

      function finishOnce() {
        if (finished || state.activeUtterance !== u) return;
        finished = true;
        state.activeUtterance = null;
        if (wordSpans) {
          for (var k = 0; k < wordSpans.length; k++) wordSpans[k].classList.add('on');
        }
        if (onDone) onDone();
      }

      u.onboundary = function (ev) {
        if (!wordSpans || !wordSpans.length) return;
        gotBoundary = true;
        var idx = ev.charIndex || 0;
        var active = 0;
        for (var j = 0; j < wordOffsets.length; j++) {
          if (wordOffsets[j] <= idx + 1) active = j;
          else break;
        }
        for (var k = 0; k <= active && k < wordSpans.length; k++) {
          wordSpans[k].classList.add('on');
        }
      };

      u.onend = finishOnce;
      u.onerror = finishOnce;

      state.activeUtterance = u;
      window.speechSynthesis.speak(u);

      // If browser voice doesn't emit onboundary, highlight smoothly at real reading speed
      var fallbackStart = setTimeout(function () {
        if (gotBoundary || state.activeUtterance !== u) return;
        var w = 0;
        var iv = setInterval(function () {
          if (state.activeUtterance !== u) {
            clearInterval(iv);
            return;
          }
          if (w < wordSpans.length) {
            wordSpans[w].classList.add('on');
            w += 1;
          } else {
            clearInterval(iv);
          }
        }, 290);
        state.beatTimers.push(iv);
      }, 450);
      state.beatTimers.push(fallbackStart);

      return true;
    } catch (e) {
      return false;
    }
  }

  /* ---------------- Image Compression ---------------- */

  function compressImage(file) {
    return new Promise(function (resolve, reject) {
      var reader = new FileReader();
      reader.onerror = function () {
        reject(new Error('Could not read that image.'));
      };
      reader.onload = function () {
        var img = new Image();
        img.onerror = function () {
          reject(new Error('Could not load that image.'));
        };
        img.onload = function () {
          var max = 1280;
          var w = img.width;
          var h = img.height;
          if (w > max || h > max) {
            if (w >= h) {
              h = Math.round((h * max) / w);
              w = max;
            } else {
              w = Math.round((w * max) / h);
              h = max;
            }
          }
          var canvas = document.createElement('canvas');
          canvas.width = w;
          canvas.height = h;
          canvas.getContext('2d').drawImage(img, 0, 0, w, h);
          var dataUrl = canvas.toDataURL('image/jpeg', 0.82);
          resolve({
            dataUrl: dataUrl,
            base64: dataUrl.replace(/^data:[^,]*,/, ''),
            mimeType: 'image/jpeg',
          });
        };
        img.src = reader.result;
      };
      reader.readAsDataURL(file);
    });
  }

  function clearImage() {
    if (state.imagePreviewUrl && state.imagePreviewUrl.indexOf('blob:') === 0) {
      try {
        URL.revokeObjectURL(state.imagePreviewUrl);
      } catch (e) {
        // ignore
      }
    }
    state.imageBase64 = '';
    state.imageMime = '';
    state.imageName = '';
    state.imagePreviewUrl = '';
  }

  /* ---------------- Collision-Free Dynamic 2D Layout & Camera ---------------- */

  function applyCamera(smooth) {
    if (!state.worldEl) return;
    if (smooth) state.worldEl.classList.add('smooth');
    else state.worldEl.classList.remove('smooth');
    state.worldEl.style.transform =
      'translate(' + Math.round(state.camX) + 'px, ' + Math.round(state.camY) + 'px) scale(' + state.zoom + ')';
    if (state.zoomValEl) state.zoomValEl.textContent = Math.round(state.zoom * 100) + '%';
    if (state.stageEl) {
      var bgSize = Math.max(12, Math.round(24 * state.zoom));
      state.stageEl.style.backgroundSize = bgSize + 'px ' + bgSize + 'px';
      state.stageEl.style.backgroundPosition = Math.round(state.camX) + 'px ' + Math.round(state.camY) + 'px';
    }
  }

  function reflowBoardLayout() {
    if (!state.worldEl || !state.explanation) return;
    var nodes = [];
    for (var i = 0; i < state.revealedCount; i++) {
      var n = document.getElementById('exNode-' + i);
      if (n) nodes.push(n);
    }

    // Row-aligned 2-column layout so pairs share a clean baseline & zero arrows ever skim a node!
    var rowTop = ROW_START_Y;
    var rowMaxH = 0;
    state.layoutPositions = [];

    nodes.forEach(function (node, idx) {
      var col = idx % 2;
      if (col === 0 && idx > 0) {
        rowTop += rowMaxH + ROW_MIN_GAP;
        rowMaxH = 0;
      }
      var x = col === 1 ? COL_RIGHT_X : COL_LEFT_X;
      node.style.left = x + 'px';
      node.style.top = rowTop + 'px';
      var h = Math.max(240, node.offsetHeight || 320);
      if (h > rowMaxH) rowMaxH = h;
      state.layoutPositions[idx] = { x: x, y: rowTop, w: NODE_W, h: h };
    });

    var bottomAfterRows = nodes.length ? rowTop + rowMaxH + ROW_MIN_GAP : ROW_START_Y + 320;
    var checkEl = document.getElementById('exCheckNode');
    var checkPos = null;
    if (checkEl) {
      var cy = bottomAfterRows + 12;
      var cx = COL_LEFT_X;
      checkEl.style.left = cx + 'px';
      checkEl.style.top = cy + 'px';
      checkPos = { x: cx, y: cy, w: 340, h: checkEl.offsetHeight || 320 };
    }

    var cheatEl = document.getElementById('exCheatSheet');
    var bottomAfterEnd = checkPos ? checkPos.y + checkPos.h + 48 : bottomAfterRows + 24;
    if (cheatEl) {
      var sx = checkEl ? COL_RIGHT_X : COL_LEFT_X;
      var sy = checkEl ? checkPos.y : bottomAfterRows + 12;
      cheatEl.style.left = sx + 'px';
      cheatEl.style.top = sy + 'px';
      bottomAfterEnd = Math.max(bottomAfterEnd, sy + (cheatEl.offsetHeight || 280) + 48);
    }

    // Place follow-up student Q&A notes cleanly underneath with zero overlap
    var qaEls = state.worldEl.querySelectorAll('.ex-qa-node');
    for (var qi = 0; qi < qaEls.length; qi++) {
      var qCol = qi % 2;
      var qx = qCol === 1 ? COL_RIGHT_X : COL_LEFT_X;
      qaEls[qi].style.left = qx + 'px';
      qaEls[qi].style.top = bottomAfterEnd + 'px';
      if (qCol === 1 || qi === qaEls.length - 1) {
        bottomAfterEnd += Math.max(qaEls[qi].offsetHeight || 160, 140) + 32;
      }
    }

    var totalH = Math.max(bottomAfterEnd + 160, 1040);
    state.worldEl.style.height = totalH + 'px';
    state.worldEl.style.width = '920px';

    // Re-draw curved outer-edge SVG connector arrows strictly through open gutters
    var linksSvg = state.worldEl.querySelector('.ex-links-svg');
    if (linksSvg) {
      linksSvg.setAttribute('viewBox', '0 0 920 ' + totalH);
      linksSvg.innerHTML = '';
      for (var l = 0; l < state.layoutPositions.length - 1; l++) {
        var a = state.layoutPositions[l];
        var b = state.layoutPositions[l + 1];
        var d;
        if (b.x > a.x) {
          // Left -> Right within the same row: clean arc between outer edges
          var x1 = a.x + a.w + 4;
          var y1 = a.y + 72;
          var x2 = b.x - 6;
          var y2 = b.y + 72;
          d = 'M ' + x1 + ' ' + y1 + ' Q ' + ((x1 + x2) / 2) + ' ' + (y1 - 44) + ', ' + x2 + ' ' + y2;
        } else {
          // Right -> Next Row Left: route strictly through the open horizontal gutter!
          var startX = a.x + a.w / 2;
          var startY = a.y + a.h + 4;
          var gutterY = b.y - ROW_MIN_GAP / 2;
          var endX = b.x + b.w / 2;
          var endY = b.y - 6;
          d =
            'M ' +
            startX +
            ' ' +
            startY +
            ' C ' +
            startX +
            ' ' +
            gutterY +
            ', ' +
            endX +
            ' ' +
            gutterY +
            ', ' +
            endX +
            ' ' +
            endY;
        }
        linksSvg.appendChild(
          svgEl('path', {
            d: d,
            stroke: LINK_COLORS[l % LINK_COLORS.length],
            'stroke-dasharray': l % 2 === 1 ? '10 8' : '',
            class: 'ex-link-path',
          })
        );
      }
      if (checkPos && state.layoutPositions.length) {
        var last = state.layoutPositions[state.layoutPositions.length - 1];
        linksSvg.appendChild(
          svgEl('path', {
            d:
              'M ' +
              (last.x + last.w / 2) +
              ' ' +
              (last.y + last.h + 4) +
              ' Q ' +
              (checkPos.x + checkPos.w / 2) +
              ' ' +
              (checkPos.y - 36) +
              ', ' +
              (checkPos.x + checkPos.w / 2) +
              ' ' +
              (checkPos.y - 6),
            stroke: '#1e8e4e',
            class: 'ex-link-path',
          })
        );
      }
    }
  }

  function getViewportInsets() {
    var topInset = 76;
    var bottomInset = 156;
    var hud = state.stageEl ? state.stageEl.querySelector('.ex-hud-stack') : null;
    if (hud && hud.offsetHeight) topInset = Math.max(topInset, hud.offsetHeight + 24);
    if (state.dockEl && state.dockEl.offsetHeight) {
      bottomInset = Math.max(bottomInset, state.dockEl.offsetHeight + 34);
    }
    return { top: topInset, bottom: bottomInset };
  }

  function focusBox(box, targetZoom) {
    if (!state.stageEl || !box) return;
    var vw = state.stageEl.clientWidth || 390;
    var vh = state.stageEl.clientHeight || 520;
    var insets = getViewportInsets();
    var usableH = Math.max(180, vh - insets.top - insets.bottom);
    var z = targetZoom || Math.min(1, (vw - 24) / box.w, usableH / Math.max(240, box.h));
    state.zoom = Math.max(0.28, Math.min(1.3, Math.round(z * 100) / 100));
    state.camX = vw / 2 - (box.x + box.w / 2) * state.zoom;
    state.camY = insets.top + Math.max(4, (usableH - box.h * state.zoom) / 2) - box.y * state.zoom;
    applyCamera(true);
  }

  function fitAllNodes() {
    if (!state.stageEl || !state.worldEl) return;
    reflowBoardLayout();
    var maxX = 860;
    var maxY = 480;
    state.layoutPositions.forEach(function (p) {
      if (p.x + p.w + 48 > maxX) maxX = p.x + p.w + 48;
      if (p.y + p.h + 60 > maxY) maxY = p.y + p.h + 60;
    });
    var checkEl = document.getElementById('exCheckNode');
    if (checkEl) {
      var ct = parseInt(checkEl.style.top || '0', 10) || 0;
      maxY = Math.max(maxY, ct + (checkEl.offsetHeight || 320) + 40);
    }
    var cheatEl = document.getElementById('exCheatSheet');
    if (cheatEl) {
      var st = parseInt(cheatEl.style.top || '0', 10) || 0;
      maxY = Math.max(maxY, st + (cheatEl.offsetHeight || 280) + 40);
    }
    var vw = state.stageEl.clientWidth || 390;
    var vh = state.stageEl.clientHeight || 520;
    var insets = getViewportInsets();
    var zx = (vw - 20) / maxX;
    var zy = (vh - insets.top - insets.bottom) / maxY;
    state.zoom = Math.max(0.22, Math.min(0.95, Math.round(Math.min(zx, zy) * 100) / 100));
    state.camX = (vw - maxX * state.zoom) / 2;
    state.camY = insets.top;
    applyCamera(true);
  }

  function zoomAroundCenter(delta) {
    if (!state.stageEl) return;
    var vw = state.stageEl.clientWidth || 390;
    var vh = state.stageEl.clientHeight || 520;
    var oldZoom = state.zoom;
    var newZoom = Math.max(0.24, Math.min(1.5, Math.round((oldZoom + delta) * 100) / 100));
    var wx = (vw / 2 - state.camX) / oldZoom;
    var wy = (vh / 2 - state.camY) / oldZoom;
    state.zoom = newZoom;
    state.camX = vw / 2 - wx * newZoom;
    state.camY = vh / 2 - wy * newZoom;
    applyCamera(true);
  }

  function attachStagePan(stage) {
    stage.addEventListener('pointerdown', function (e) {
      if (e.target && e.target.closest('button, input, textarea, label')) return;
      state.dragging = true;
      state.dragStartX = e.clientX;
      state.dragStartY = e.clientY;
      state.camStartX = state.camX;
      state.camStartY = state.camY;
      stage.classList.add('dragging');
      if (stage.setPointerCapture) {
        try {
          stage.setPointerCapture(e.pointerId);
        } catch (err) {
          // ignore
        }
      }
    });
    stage.addEventListener('pointermove', function (e) {
      if (!state.dragging) return;
      state.camX = state.camStartX + (e.clientX - state.dragStartX);
      state.camY = state.camStartY + (e.clientY - state.dragStartY);
      applyCamera(false);
    });
    function endDrag() {
      state.dragging = false;
      stage.classList.remove('dragging');
    }
    stage.addEventListener('pointerup', endDrag);
    stage.addEventListener('pointercancel', endDrag);
    stage.addEventListener(
      'wheel',
      function (e) {
        e.preventDefault();
        zoomAroundCenter(e.deltaY < 0 ? 0.1 : -0.1);
      },
      { passive: false }
    );
  }

  /* ---------------- Visuals (Unique Per Step — Zero Duplicates!) ---------------- */

  function highlightSentence(text, phrase) {
    var box = el('p', { class: 'ex-board-line' });
    if (!phrase || !text) {
      box.textContent = text || '';
      return { node: box, extraHighlight: '' };
    }
    var lower = text.toLowerCase();
    var target = phrase.toLowerCase();
    var idx = lower.indexOf(target);
    if (idx === -1) {
      box.textContent = text;
      return { node: box, extraHighlight: phrase };
    }
    if (idx > 0) box.appendChild(document.createTextNode(text.slice(0, idx)));
    box.appendChild(el('span', { class: 'ex-mark', text: text.slice(idx, idx + phrase.length) }));
    if (idx + phrase.length < text.length) {
      box.appendChild(document.createTextNode(text.slice(idx + phrase.length)));
    }
    return { node: box, extraHighlight: '' };
  }

  function buildTutorAvatar(speaking, bubbleText) {
    var svg = svgEl('svg', { viewBox: '0 0 64 64', width: '46', height: '46', 'aria-hidden': 'true' });
    svg.appendChild(svgEl('path', { d: 'M14 62 Q32 46 50 62 Z', fill: '#0071e3' }));
    svg.appendChild(svgEl('circle', { cx: '32', cy: '29', r: '18', fill: '#1e293b' }));
    svg.appendChild(svgEl('circle', { cx: '32', cy: '31', r: '14', fill: '#f8d2b4' }));
    svg.appendChild(svgEl('path', { d: 'M18 27 Q24 14 38 16 Q46 18 46 27 Q36 21 18 27 Z', fill: '#1e293b' }));
    svg.appendChild(svgEl('circle', { cx: '24', cy: '34', r: '2.5', fill: '#f59e9e', opacity: '0.65' }));
    svg.appendChild(svgEl('circle', { cx: '40', cy: '34', r: '2.5', fill: '#f59e9e', opacity: '0.65' }));
    svg.appendChild(svgEl('ellipse', { cx: '27', cy: '30', rx: '2', ry: '2.4', fill: '#12203b', class: 'ex-eye' }));
    svg.appendChild(svgEl('ellipse', { cx: '37', cy: '30', rx: '2', ry: '2.4', fill: '#12203b', class: 'ex-eye' }));
    svg.appendChild(
      speaking
        ? svgEl('ellipse', { cx: '32', cy: '38', rx: '3.6', ry: '2.5', fill: '#12203b', class: 'ex-mouth' })
        : svgEl('path', { d: 'M27 37 Q32 41 37 37', fill: 'none', stroke: '#12203b', 'stroke-width': '2', 'stroke-linecap': 'round' })
    );
    return el('div', { class: 'ex-avatar-wrap' + (speaking ? ' speaking' : '') }, [
      bubbleText ? el('span', { class: 'ex-avatar-bubble', text: bubbleText }) : null,
      el('div', { class: 'ex-avatar-ring' }, [el('div', { class: 'ex-avatar-inner' }, [svg])]),
    ]);
  }

  function buildHandCircle(label) {
    var svg = svgEl('svg', { viewBox: '0 0 220 76', preserveAspectRatio: 'none', class: 'ex-circle-svg', 'aria-hidden': 'true' });
    svg.appendChild(svgEl('path', { d: 'M10 39 C8 8, 212 6, 212 38 C212 70, 10 70, 10 37' }));
    return el('div', { class: 'ex-vis-keyword' }, [
      el('span', { class: 'ex-circle-wrap' }, [svg, el('span', { text: label })]),
    ]);
  }

  function buildStepDiagram(step, idx) {
    var hay = ((step.heading || '') + ' ' + (step.board || '') + ' ' + (step.say || '') + ' ' + (state.topic || '')).toLowerCase();
    var svg = svgEl('svg', { viewBox: '0 0 340 168', class: 'ex-diagram-svg', 'aria-label': step.heading || 'Diagram' });

    // Only draw each iconic topic diagram ONCE per lesson so steps stay visually distinct!
    if (!state.usedDiagrams.beam && /torch|lamp|beam|slant|angle|concentrat/.test(hay)) {
      state.usedDiagrams.beam = true;
      svg.appendChild(svgEl('rect', { x: 64, y: 12, width: 22, height: 34, rx: 4, fill: '#12203b' }));
      svg.appendChild(svgEl('polygon', { points: '66,46 84,46 102,126 48,126', fill: '#ffd84d', opacity: '0.45' }));
      svg.appendChild(svgEl('ellipse', { cx: 75, cy: 128, rx: 28, ry: 9, fill: '#ef4444', opacity: '0.45', stroke: '#d64545', 'stroke-width': 2 }));
      svg.appendChild(svgEl('text', { x: 75, y: 156, 'text-anchor': 'middle', 'font-size': 12, 'font-weight': 700, fill: '#12203b' }, 'Straight: hot spot'));
      svg.appendChild(svgEl('line', { x1: 168, y1: 18, x2: 168, y2: 146, stroke: '#cbd5e1', 'stroke-dasharray': '4 4', 'stroke-width': 1.5 }));
      svg.appendChild(svgEl('rect', { x: 206, y: 14, width: 22, height: 34, rx: 4, fill: '#12203b', transform: 'rotate(-36 217 31)' }));
      svg.appendChild(svgEl('polygon', { points: '222,42 238,31 322,124 202,124', fill: '#ffd84d', opacity: '0.32' }));
      svg.appendChild(svgEl('ellipse', { cx: 262, cy: 128, rx: 58, ry: 10, fill: '#60a5fa', opacity: '0.32', stroke: '#0071e3', 'stroke-width': 2 }));
      svg.appendChild(svgEl('text', { x: 260, y: 156, 'text-anchor': 'middle', 'font-size': 12, 'font-weight': 700, fill: '#12203b' }, 'Slanted: spreads wide'));
      return svg;
    }

    if (!state.usedDiagrams.earth && /season|tilt|earth|june|december|orbit|hemisphere/.test(hay)) {
      state.usedDiagrams.earth = true;
      svg.appendChild(svgEl('circle', { cx: 52, cy: 80, r: 28, fill: '#ffd84d', stroke: '#f59e0b', 'stroke-width': 2.5 }));
      svg.appendChild(svgEl('text', { x: 52, y: 85, 'text-anchor': 'middle', 'font-size': 12, 'font-weight': 700, fill: '#7a5200' }, 'Sun'));
      [52, 70, 88, 106].forEach(function (y) {
        svg.appendChild(svgEl('line', { x1: 88, y1: y, x2: 192, y2: y, stroke: '#f59e0b', 'stroke-width': 2.4, 'stroke-linecap': 'round', class: 'ex-stroke' }));
      });
      svg.appendChild(svgEl('circle', { cx: 244, cy: 80, r: 40, fill: '#dbeafe', stroke: '#0071e3', 'stroke-width': 2.5, class: 'ex-stroke' }));
      svg.appendChild(svgEl('line', { x1: 208, y1: 95, x2: 280, y2: 65, stroke: '#1e8e4e', 'stroke-width': 2, 'stroke-dasharray': '4 3' }));
      svg.appendChild(svgEl('line', { x1: 224, y1: 26, x2: 264, y2: 132, stroke: '#d64545', 'stroke-width': 2.6, 'stroke-linecap': 'round', class: 'ex-stroke' }));
      svg.appendChild(svgEl('text', { x: 248, y: 20, 'text-anchor': 'start', 'font-size': 11, 'font-weight': 700, fill: '#d64545' }, 'N (23.5° tilt)'));
      svg.appendChild(svgEl('text', { x: 240, y: 158, 'text-anchor': 'middle', 'font-size': 12, 'font-weight': 700, fill: '#12203b' }, 'Direct rays hit the tilted half'));
      return svg;
    }

    if (!state.usedDiagrams.leaf && /photo|leaf|chlorophyll|stomata|glucose|plant/.test(hay)) {
      state.usedDiagrams.leaf = true;
      svg.appendChild(svgEl('circle', { cx: 48, cy: 36, r: 18, fill: '#ffd84d', stroke: '#f59e0b', 'stroke-width': 2 }));
      svg.appendChild(svgEl('line', { x1: 68, y1: 44, x2: 122, y2: 70, stroke: '#f59e0b', 'stroke-width': 2.5, class: 'ex-stroke' }));
      svg.appendChild(svgEl('path', { d: 'M115 95 C135 45, 210 42, 238 88 C210 132, 135 130, 115 95 Z', fill: '#bbf7d0', stroke: '#1e8e4e', 'stroke-width': 2.5, class: 'ex-stroke' }));
      svg.appendChild(svgEl('line', { x1: 116, y1: 94, x2: 224, y2: 89, stroke: '#166534', 'stroke-width': 1.8 }));
      svg.appendChild(svgEl('text', { x: 174, y: 94, 'text-anchor': 'middle', 'font-size': 12, 'font-weight': 700, fill: '#14532d' }, 'Chlorophyll'));
      svg.appendChild(svgEl('text', { x: 18, y: 110, 'font-size': 12, 'font-weight': 700, fill: '#0071e3' }, 'H₂O + CO₂ →'));
      svg.appendChild(svgEl('text', { x: 244, y: 92, 'font-size': 12, 'font-weight': 700, fill: '#d64545' }, '→ O₂ + Glucose'));
      return svg;
    }

    if (!state.usedDiagrams.circuit && /\b(ohms?|circuits?|volts?|voltage|current|resistance|resistors?|amperes?|amps?)\b/.test(hay)) {
      state.usedDiagrams.circuit = true;
      svg.appendChild(svgEl('rect', { x: 64, y: 26, width: 212, height: 92, rx: 10, fill: 'none', stroke: '#12203b', 'stroke-width': 2.6, class: 'ex-stroke' }));
      svg.appendChild(svgEl('rect', { x: 52, y: 58, width: 24, height: 30, fill: '#fdfbf2' }));
      svg.appendChild(svgEl('line', { x1: 50, y1: 66, x2: 78, y2: 66, stroke: '#0071e3', 'stroke-width': 3 }));
      svg.appendChild(svgEl('line', { x1: 56, y1: 80, x2: 72, y2: 80, stroke: '#0071e3', 'stroke-width': 3 }));
      svg.appendChild(svgEl('text', { x: 26, y: 78, 'font-size': 13, 'font-weight': 700, fill: '#0071e3' }, 'V'));
      svg.appendChild(svgEl('rect', { x: 132, y: 14, width: 76, height: 24, fill: '#fdfbf2' }));
      svg.appendChild(svgEl('polyline', { points: '132,26 142,14 154,38 166,14 178,38 190,14 202,38 208,26', fill: 'none', stroke: '#d64545', 'stroke-width': 2.6, class: 'ex-stroke' }));
      svg.appendChild(svgEl('text', { x: 170, y: 56, 'text-anchor': 'middle', 'font-size': 12, 'font-weight': 700, fill: '#d64545' }, 'Resistor (R)'));
      svg.appendChild(svgEl('text', { x: 170, y: 146, 'text-anchor': 'middle', 'font-size': 13, 'font-weight': 700, fill: '#12203b' }, 'Current I = V ÷ R'));
      return svg;
    }

    var cap = String(step.heading || '').slice(0, 34);

    if (!state.usedDiagrams.maths && /graph|curve|function|parabola|slope|axis|axes|quadratic|linear|derivative|integral|sine|cosine|gradient/.test(hay)) {
      state.usedDiagrams.maths = true;
      svg.appendChild(svgEl('line', { x1: 40, y1: 130, x2: 300, y2: 130, stroke: '#12203b', 'stroke-width': 2.4, class: 'ex-stroke' }));
      svg.appendChild(svgEl('polygon', { points: '300,130 290,126 290,134', fill: '#12203b' }));
      svg.appendChild(svgEl('line', { x1: 40, y1: 130, x2: 40, y2: 18, stroke: '#12203b', 'stroke-width': 2.4, class: 'ex-stroke' }));
      svg.appendChild(svgEl('polygon', { points: '40,18 36,28 44,28', fill: '#12203b' }));
      [80, 140, 200, 260].forEach(function (x) { svg.appendChild(svgEl('line', { x1: x, y1: 130, x2: x, y2: 125, stroke: '#5c667a', 'stroke-width': 1.6 })); });
      [60, 90, 120].forEach(function (y) { svg.appendChild(svgEl('line', { x1: 40, y1: y, x2: 45, y2: y, stroke: '#5c667a', 'stroke-width': 1.6 })); });
      svg.appendChild(svgEl('polyline', { points: '52,124 84,96 116,74 148,62 180,62 212,74 244,96 276,124', fill: 'none', stroke: '#0071e3', 'stroke-width': 2.8, class: 'ex-stroke' }));
      svg.appendChild(svgEl('text', { x: 304, y: 146, 'font-size': 11, 'font-weight': 700, fill: '#12203b' }, 'x'));
      svg.appendChild(svgEl('text', { x: 24, y: 20, 'font-size': 11, 'font-weight': 700, fill: '#12203b' }, 'y'));
      svg.appendChild(svgEl('text', { x: 196, y: 52, 'font-size': 11, 'font-weight': 700, fill: '#0071e3' }, 'f(x)'));
      svg.appendChild(svgEl('text', { x: 170, y: 162, 'text-anchor': 'middle', 'font-size': 11.5, 'font-weight': 700, fill: '#12203b' }, cap));
      return svg;
    }

    if (!state.usedDiagrams.chem && /molecul|atom|bond|water|h2o|covalent|ionic|reaction|compound|electron|valen/.test(hay)) {
      state.usedDiagrams.chem = true;
      svg.appendChild(svgEl('line', { x1: 132, y1: 98, x2: 104, y2: 122, stroke: '#12203b', 'stroke-width': 2.6, class: 'ex-stroke' }));
      svg.appendChild(svgEl('line', { x1: 168, y1: 98, x2: 196, y2: 122, stroke: '#12203b', 'stroke-width': 2.6, class: 'ex-stroke' }));
      svg.appendChild(svgEl('circle', { cx: 150, cy: 82, r: 30, fill: '#dbeafe', stroke: '#0071e3', 'stroke-width': 2.6, class: 'ex-stroke' }));
      svg.appendChild(svgEl('text', { x: 150, y: 88, 'text-anchor': 'middle', 'font-size': 15, 'font-weight': 800, fill: '#0b3f7a' }, 'O'));
      svg.appendChild(svgEl('circle', { cx: 96, cy: 128, r: 19, fill: '#fee2e2', stroke: '#d64545', 'stroke-width': 2.4, class: 'ex-stroke' }));
      svg.appendChild(svgEl('text', { x: 96, y: 134, 'text-anchor': 'middle', 'font-size': 13, 'font-weight': 800, fill: '#8a1c1c' }, 'H'));
      svg.appendChild(svgEl('circle', { cx: 204, cy: 128, r: 19, fill: '#fee2e2', stroke: '#d64545', 'stroke-width': 2.4, class: 'ex-stroke' }));
      svg.appendChild(svgEl('text', { x: 204, y: 134, 'text-anchor': 'middle', 'font-size': 13, 'font-weight': 800, fill: '#8a1c1c' }, 'H'));
      svg.appendChild(svgEl('text', { x: 150, y: 44, 'text-anchor': 'middle', 'font-size': 11.5, 'font-weight': 700, fill: '#12203b' }, 'shared pair of electrons'));
      svg.appendChild(svgEl('text', { x: 262, y: 90, 'font-size': 12, 'font-weight': 700, fill: '#0071e3' }, 'H\u2082O'));
      return svg;
    }

    if (!state.usedDiagrams.force && /force|friction|newton|gravity|tension|weight|free.body|incline|push|pull|moment|torque/.test(hay)) {
      state.usedDiagrams.force = true;
      svg.appendChild(svgEl('rect', { x: 136, y: 62, width: 70, height: 46, rx: 6, fill: '#f0f4ff', stroke: '#12203b', 'stroke-width': 2.4, class: 'ex-stroke' }));
      svg.appendChild(svgEl('line', { x1: 208, y1: 85, x2: 292, y2: 85, stroke: '#0071e3', 'stroke-width': 2.8, class: 'ex-stroke' }));
      svg.appendChild(svgEl('polygon', { points: '292,85 280,80 280,90', fill: '#0071e3' }));
      svg.appendChild(svgEl('text', { x: 252, y: 74, 'text-anchor': 'middle', 'font-size': 11, 'font-weight': 700, fill: '#0071e3' }, 'Push'));
      svg.appendChild(svgEl('line', { x1: 134, y1: 85, x2: 50, y2: 85, stroke: '#d64545', 'stroke-width': 2.8, class: 'ex-stroke' }));
      svg.appendChild(svgEl('polygon', { points: '50,85 62,80 62,90', fill: '#d64545' }));
      svg.appendChild(svgEl('text', { x: 92, y: 74, 'text-anchor': 'middle', 'font-size': 11, 'font-weight': 700, fill: '#d64545' }, 'Friction'));
      svg.appendChild(svgEl('line', { x1: 171, y1: 110, x2: 171, y2: 146, stroke: '#1e8e4e', 'stroke-width': 2.8, class: 'ex-stroke' }));
      svg.appendChild(svgEl('polygon', { points: '171,146 166,134 176,134', fill: '#1e8e4e' }));
      svg.appendChild(svgEl('text', { x: 196, y: 142, 'font-size': 11, 'font-weight': 700, fill: '#1e8e4e' }, 'Weight'));
      svg.appendChild(svgEl('text', { x: 171, y: 40, 'text-anchor': 'middle', 'font-size': 11.5, 'font-weight': 700, fill: '#12203b' }, cap));
      return svg;
    }

    if (!state.usedDiagrams.timeline && /\b(history|timeline|revolution|wars?|empire|movement|dynasty|century|independence|treaty|ancient|medieval|colonial)\b/.test(hay)) {
      state.usedDiagrams.timeline = true;
      svg.appendChild(svgEl('line', { x1: 26, y1: 92, x2: 314, y2: 92, stroke: '#12203b', 'stroke-width': 3, class: 'ex-stroke' }));
      [70, 140, 210, 280].forEach(function (x) { svg.appendChild(svgEl('circle', { cx: x, cy: 92, r: 8, fill: '#ffd84d', stroke: '#f59e0b', 'stroke-width': 2.4, class: 'ex-stroke' })); });
      ['Before', 'Turning point', 'After', 'Today'].forEach(function (t, i) { svg.appendChild(svgEl('text', { x: [70, 140, 210, 280][i], y: 118, 'text-anchor': 'middle', 'font-size': 10.5, 'font-weight': 700, fill: '#5c667a' }, t)); });
      svg.appendChild(svgEl('text', { x: 170, y: 44, 'text-anchor': 'middle', 'font-size': 11.5, 'font-weight': 700, fill: '#12203b' }, cap));
      return svg;
    }

    if (!state.usedDiagrams.flow && /process|steps|cycle|stage|digest|photosynth|respirat|bill|law|election|water cycle|sequence/.test(hay)) {
      state.usedDiagrams.flow = true;
      var fx = [10, 92, 174, 256];
      fx.forEach(function (x, i) {
        svg.appendChild(svgEl('rect', { x: x, y: 64, width: 66, height: 40, rx: 8, fill: i === 0 ? '#e9f8ef' : '#f0f4ff', stroke: i === 0 ? '#1e8e4e' : '#0071e3', 'stroke-width': 2, class: 'ex-stroke' }));
        svg.appendChild(svgEl('text', { x: x + 33, y: 89, 'text-anchor': 'middle', 'font-size': 13, 'font-weight': 800, fill: '#12203b' }, String(i + 1)));
        if (i < fx.length - 1) {
          svg.appendChild(svgEl('line', { x1: x + 68, y1: 84, x2: x + 80, y2: 84, stroke: '#5c667a', 'stroke-width': 2.2, class: 'ex-stroke' }));
          svg.appendChild(svgEl('polygon', { points: (x + 82) + ',84 ' + (x + 74) + ',80 ' + (x + 74) + ',88', fill: '#5c667a' }));
        }
      });
      svg.appendChild(svgEl('text', { x: 170, y: 40, 'text-anchor': 'middle', 'font-size': 11.5, 'font-weight': 700, fill: '#12203b' }, cap));
      return svg;
    }

    // Visual-type-specific diagrams so EVERY step looks distinct!
    var v = step.visual || {};
    if (v.type === 'formula' && v.formula) {
      svg.setAttribute('viewBox', '0 0 340 100');
      svg.appendChild(svgEl('rect', { x: 20, y: 14, width: 300, height: 72, rx: 16, fill: '#fff4c2', stroke: '#f59e0b', 'stroke-width': 2.4, class: 'ex-stroke' }));
      svg.appendChild(svgEl('text', { x: 170, y: 50, 'text-anchor': 'middle', 'font-size': 20, 'font-weight': 800, fill: '#12203b', 'font-family': 'ui-monospace, Menlo, monospace' }, String(v.formula).slice(0, 22)));
      if (v.note) {
        svg.appendChild(svgEl('text', { x: 170, y: 74, 'text-anchor': 'middle', 'font-size': 11, 'font-weight': 600, fill: '#5c667a' }, String(v.note).slice(0, 40)));
      }
      return svg;
    }

    if (v.type === 'equation' && Array.isArray(v.steps) && v.steps.length) {
      var eqH = 26 + v.steps.slice(0, 3).length * 36;
      svg.setAttribute('viewBox', '0 0 340 ' + eqH);
      v.steps.slice(0, 3).forEach(function (st, si) {
        var y = 14 + si * 36;
        svg.appendChild(svgEl('rect', { x: 24, y: y, width: 292, height: 28, rx: 8, fill: si === v.steps.length - 1 ? '#e9f8ef' : '#f0f4ff', stroke: si === v.steps.length - 1 ? '#1e8e4e' : '#0071e3', 'stroke-width': 1.8, class: 'ex-stroke' }));
        svg.appendChild(svgEl('text', { x: 170, y: y + 18, 'text-anchor': 'middle', 'font-size': 12.5, 'font-weight': 700, fill: '#12203b', 'font-family': 'ui-monospace, Menlo, monospace' }, String(st).slice(0, 34)));
      });
      return svg;
    }

    // Distinct node-and-arrow sketch with step-indexed palette
    var items =
      Array.isArray(v.items) && v.items.length >= 2
        ? v.items.slice(0, 3)
        : [step.heading || 'Idea', step.highlight || 'Key point'];
    svg.setAttribute('viewBox', '0 0 340 104');
    var colors = ['#e8f1fd', '#fff4c2', '#e9f8ef', '#f3e8ff'];
    var strokes = ['#0071e3', '#f59e0b', '#1e8e4e', '#a53cff'];
    var gap = 310 / items.length;
    items.forEach(function (label, i) {
      var cx = 15 + gap * i + gap / 2;
      var bw = Math.min(94, gap - 14);
      var bx = cx - bw / 2;
      var ci = (idx + i) % colors.length;
      svg.appendChild(svgEl('rect', { x: bx, y: 20, width: bw, height: 60, rx: 14, fill: colors[ci], stroke: strokes[ci], 'stroke-width': 2.2, class: 'ex-stroke' }));
      svg.appendChild(svgEl('text', { x: cx, y: 54, 'text-anchor': 'middle', 'font-size': 10.5, 'font-weight': 700, fill: '#12203b' }, String(label).slice(0, 14)));
      if (i < items.length - 1) {
        var nx = 15 + gap * (i + 1) + gap / 2 - bw / 2;
        svg.appendChild(svgEl('line', { x1: bx + bw + 2, y1: 50, x2: nx - 3, y2: 50, stroke: '#12203b', 'stroke-width': 2, class: 'ex-stroke' }));
        svg.appendChild(svgEl('polygon', { points: (nx - 3) + ',50 ' + (nx - 9) + ',45 ' + (nx - 9) + ',55', fill: '#12203b' }));
      }
    });
    return svg;
  }

  function cleanWikiQuery(raw) {
    return (raw || '')
      .replace(/[?!.,;:()]/g, ' ')
      .replace(/\b(why|how|what|when|where|do|does|did|is|are|the|a|an|not|it|in|of|to|for|with|and|on)\b/gi, ' ')
      .replace(/\s+/g, ' ')
      .trim();
  }

  function fetchWikiPhoto(query) {
    var key = (query || '').trim().toLowerCase();
    if (!key) return Promise.resolve(null);
    if (Object.prototype.hasOwnProperty.call(state.photoCache, key)) {
      return Promise.resolve(state.photoCache[key]);
    }
    var url =
      'https://commons.wikimedia.org/w/api.php?origin=*&action=query&generator=search&gsrnamespace=6&gsrlimit=8&prop=imageinfo&iiprop=url|mime&iiurlwidth=640&format=json&gsrsearch=' +
      encodeURIComponent(query);
    return fetch(url)
      .then(function (r) {
        return r.ok ? r.json() : null;
      })
      .then(function (data) {
        var pages = data && data.query && data.query.pages ? Object.values(data.query.pages) : [];
        var list = [];
        for (var i = 0; i < pages.length; i++) {
          var info = pages[i].imageinfo && pages[i].imageinfo[0];
          if (!info) continue;
          var mime = info.mime || '';
          if (mime !== 'image/jpeg' && mime !== 'image/png' && mime !== 'image/webp') continue;
          var imgUrl = info.thumburl || info.url;
          if (!imgUrl) continue;
          list.push({
            url: imgUrl,
            title: (pages[i].title || '').replace(/^File:/i, '').replace(/\.[^.]+$/, ''),
          });
        }
        state.photoCache[key] = list;
        return list;
      })
      .catch(function () {
        state.photoCache[key] = [];
        return [];
      });
  }

  function buildStepPhotoSlot(step, idx) {
    var slot = el('div', { style: 'display:contents' });
    // Query strictly by THIS step's heading so each step gets a UNIQUE photo (never duplicates!)
    var q = cleanWikiQuery(step.heading + ' ' + (step.highlight || ''));
    if (!q || q.length < 4) return slot;
    fetchWikiPhoto(q).then(function (candidates) {
      if (!Array.isArray(candidates) || !candidates.length || !slot.parentNode) return;
      var pick = null;
      for (var i = 0; i < candidates.length; i++) {
        if (!state.usedPhotoUrls[candidates[i].url]) {
          pick = candidates[i];
          break;
        }
      }
      if (!pick) return;
      state.usedPhotoUrls[pick.url] = true;
      var fig = el('figure', { class: 'ex-photo-fig' }, [
        el('img', {
          src: pick.url,
          alt: step.heading || pick.title || 'Reference image',
          loading: 'lazy',
          referrerpolicy: 'no-referrer',
          onLoad: function () {
            // Re-run collision-free layout once real image height is known!
            reflowBoardLayout();
          },
          onError: function () {
            if (fig.parentNode) fig.parentNode.removeChild(fig);
            reflowBoardLayout();
          },
        }),
        el('figcaption', { class: 'ex-photo-cap' }, [
          el('span', { text: pick.title.slice(0, 38) }),
          el('span', { text: 'Wikimedia Commons' }),
        ]),
      ]);
      slot.innerHTML = '';
      slot.appendChild(fig);
      reflowBoardLayout();
    });
    return slot;
  }

  /* ---------------- API Calls ---------------- */

  function requestExplanation(opts) {
    stopSpeech();
    clearBeatTimers();
    opts = opts || {};

    if (!state.topic.trim() && !state.imageBase64) {
      state.phase = 'error';
      state.errorTitle = 'Add a topic or attach a photo first.';
      state.errorNext = 'Type a short question or pick an image, then tap Explain.';
      render();
      return;
    }

    if (state.abortCtrl) state.abortCtrl.abort();
    state.abortCtrl = typeof AbortController !== 'undefined' ? new AbortController() : null;
    state.phase = 'loading';
    render();

    fetch('/api/explain', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      signal: state.abortCtrl ? state.abortCtrl.signal : undefined,
      body: JSON.stringify({
        topic: state.topic.trim(),
        imageBase64: state.imageBase64 || undefined,
        mimeType: state.imageMime || undefined,
        language: state.language,
        simpler: Boolean(opts.simpler),
        stepHeading: opts.stepHeading || undefined,
      }),
    })
      .then(function (res) {
        return res
          .json()
          .catch(function () {
            return {};
          })
          .then(function (data) {
            return { ok: res.ok, data: data };
          });
      })
      .then(function (result) {
        if (!result.ok || !result.data || !result.data.explanation) {
          state.phase = 'error';
          state.errorTitle = (result.data && result.data.message) || 'Gemma is busy right now.';
          state.errorNext = (result.data && result.data.next) || 'Tap Try again in a moment.';
          render();
          return;
        }
        state.explanation = result.data.explanation;
        state.isMock = Boolean(result.data.mock);
        state.revealedCount = 1;
        state.showCheck = false;
        state.selectedStep = -1;
        state.answered = null;
        state.qaNotes = [];
        state.nudgeOpen = false;
        state.reelByStep = {};
        state.usedDiagrams = {};
        state.usedPhotoUrls = {};
        state.phase = 'board';
        // Auto mode ON by default for live teacher walkthrough!
        state.playing = true;
        render();
        playIntroGreeting();
      })
      .catch(function (err) {
        if (err && err.name === 'AbortError') return;
        state.phase = 'error';
        state.errorTitle = 'Could not reach the explainer right now.';
        state.errorNext = 'Check your connection and tap Try again.';
        render();
      });
  }

  function turnStepIntoReel(step, idx) {
    state.playing = false;
    clearBeatTimers();
    stopSpeech();
    updateDockControls();
    state.reelByStep[idx] = { status: 'loading', reel: null, error: '' };
    renderWorld();

    var text = [step.heading, step.board, step.say].filter(Boolean).join('. ');
    fetch('/api/generate', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ mode: 'reel', text: text }),
    })
      .then(function (res) {
        return res
          .json()
          .catch(function () {
            return {};
          })
          .then(function (data) {
            return { ok: res.ok, data: data };
          });
      })
      .then(function (result) {
        if (!result.ok || (!result.data.reel && !result.data.cards)) {
          state.reelByStep[idx] = {
            status: 'error',
            reel: null,
            error: (result.data && result.data.message) || 'Gemma is busy right now.',
          };
          renderWorld();
          return;
        }
        state.reelByStep[idx] = {
          status: 'ready',
          reel: result.data.reel || {
            title: step.heading,
            cards: result.data.cards || [],
            quiz: result.data.quiz || [],
          },
          error: '',
        };
        renderWorld();
      })
      .catch(function () {
        state.reelByStep[idx] = {
          status: 'error',
          reel: null,
          error: 'Could not reach /api/generate right now.',
        };
        renderWorld();
      });
  }

  /* ---------------- Sequential Live Teacher Engine ---------------- */

  function maybeAutoAdvance(stepIdx) {
    // ONLY advance when BOTH pencil typing AND voice speech are 100% DONE!
    if (!state.playing || state.phase !== 'board' || state.showCheck) return;
    if (state.currentStepIdx !== stepIdx) return;
    if (!state.boardTypingDone || !state.voiceDone) return;

    if (state.advanceTimer) clearTimeout(state.advanceTimer);
    // Natural 1.1s pause after finishing the sentence before moving to next step
    state.advanceTimer = setTimeout(function () {
      state.advanceTimer = null;
      if (!state.playing || state.phase !== 'board' || state.showCheck) return;
      if (state.currentStepIdx !== stepIdx) return;
      writeNextOnBoard();
    }, 1100);
  }

  function buildIntroGreeting(title) {
    var cleanTitle = (title || state.topic || 'this topic').replace(/[?!.]+$/, '').trim();
    if (state.language === 'hinglish') {
      return (
        'Hi! Aaj hum ' +
        cleanTitle +
        ' samjhenge. Main isey step by step whiteboard pe draw karunga — kabhi bhi neeche pooch sakte ho. Chalo shuru karte hain!'
      );
    }
    return (
      "Hi! Today we're going to learn about " +
      cleanTitle +
      ". I'll draw it step by step on the whiteboard, and you can ask anything below anytime. Let's begin!"
    );
  }

  function playIntroGreeting() {
    if (!state.explanation) return;
    clearBeatTimers();
    state.currentStepIdx = -1;
    state.boardTypingDone = true;
    state.voiceDone = false;

    // Frame the hero title cleanly at top of the whiteboard while greeting
    requestAnimationFrame(function () {
      reflowBoardLayout();
      focusBox({ x: 48, y: 42, w: 440, h: 200 });
    });

    var intro = buildIntroGreeting(state.explanation.title);
    updateDock(true, 'Welcome!', intro);

    var wordSpans = state.dockEl ? state.dockEl.querySelectorAll('.ex-kword') : [];
    var started = false;
    function goStepOne() {
      if (started || state.phase !== 'board') return;
      started = true;
      state.voiceDone = true;
      if (state.playing) {
        state.advanceTimer = setTimeout(function () {
          state.advanceTimer = null;
          if (state.phase === 'board' && state.currentStepIdx === -1) {
            animateStepNode(0);
          }
        }, 550);
      } else {
        updateDock(false, 'Ready!', intro, true);
      }
    }

    var voiceStarted = speakSynced(intro, wordSpans, goStepOne);
    if (!voiceStarted) {
      var w = 0;
      var iv = setInterval(function () {
        if (w < wordSpans.length) {
          wordSpans[w].classList.add('on');
          w += 1;
        } else {
          clearInterval(iv);
          goStepOne();
        }
      }, 220);
      state.beatTimers.push(iv);
    }
  }

  function writeNextOnBoard() {
    if (!state.explanation) return;
    // If user skips straight past intro greeting, begin animating Step 1
    if (state.currentStepIdx === -1) {
      clearBeatTimers();
      stopSpeech();
      animateStepNode(0);
      return;
    }
    clearBeatTimers();
    stopSpeech();
    var total = state.explanation.steps.length;
    if (state.revealedCount < total) {
      state.revealedCount += 1;
      renderWorld();
      animateStepNode(state.revealedCount - 1);
    } else if (!state.showCheck) {
      state.playing = false;
      state.showCheck = true;
      renderWorld();
      var qIntro =
        state.language === 'hinglish'
          ? 'Bahut badhiya! Chalo ab ek quick check karte hain. '
          : "Great job! Now let's do a quick check. ";
      var qSpoken = qIntro + state.explanation.check.question;
      updateDock(true, 'Your turn!', qSpoken);
      var qSpans = state.dockEl ? state.dockEl.querySelectorAll('.ex-kword') : [];
      speakSynced(qSpoken, qSpans, function () {
        updateDock(false, 'Your turn!', qSpoken, true);
      });
      requestAnimationFrame(function () {
        reflowBoardLayout();
        var checkEl = document.getElementById('exCheckNode');
        if (checkEl) {
          focusBox({
            x: parseInt(checkEl.style.left || '48', 10) || 48,
            y: parseInt(checkEl.style.top || '900', 10) || 900,
            w: 340,
            h: checkEl.offsetHeight || 320,
          });
        }
      });
    }
  }

  function spokenStepText(step, idx, total) {
    var body = (step && step.say ? String(step.say) : '').trim();
    if (!body) return '';
    // Avoid doubling a bridge if the model already opened with one
    if (/^(first|next|then|now|finally|lastly|pehle|ab |aur |uske baad)/i.test(body)) {
      return body;
    }
    var heading = step && step.heading ? String(step.heading).replace(/[?!.]+$/, '').trim() : '';
    if (state.language === 'hinglish') {
      if (idx === 0) return 'Pehle, ' + (heading ? heading + '. ' : '') + body;
      if (idx === total - 1) return 'Aur aakhir mein, ' + (heading ? heading + '. ' : '') + body;
      var hiBridges = ['Ab next dekhte hain, ', 'Uske baad, ', 'Ab aage, '];
      return hiBridges[idx % hiBridges.length] + (heading ? heading + '. ' : '') + body;
    }
    if (idx === 0) return 'First, ' + (heading ? heading + '. ' : '') + body;
    if (idx === total - 1) return 'And finally, ' + (heading ? heading + '. ' : '') + body;
    var enBridges = ['Next, ', 'Then, ', 'Now let us look at '];
    var prefix = enBridges[idx % enBridges.length];
    if (prefix === 'Now let us look at ' && heading) {
      return prefix + heading + '. ' + body;
    }
    return prefix + (heading ? heading + '. ' : '') + body;
  }

  function animateStepNode(idx) {
    if (!state.explanation) return;
    var step = state.explanation.steps[idx];
    if (!step) return;

    clearBeatTimers();
    state.currentStepIdx = idx;
    state.boardTypingDone = false;
    state.voiceDone = false;

    var spoken = spokenStepText(step, idx, state.explanation.steps.length);

    // Wait one tick so layout heights settle, then glide camera smoothly right to this node
    requestAnimationFrame(function () {
      reflowBoardLayout();
      if (state.layoutPositions[idx]) focusBox(state.layoutPositions[idx]);
    });

    updateDock(true, 'Speaking...', spoken);

    // 1. Live pencil-tip writing on the board
    var typedSpan = document.getElementById('exTyped-' + idx);
    var liveLine = document.getElementById('exLiveLine-' + idx);
    if (typedSpan && liveLine) {
      var fullBoard = step.board || '';
      var boardResult = highlightSentence(fullBoard, step.highlight);
      var charIdx = 0;
      var boardInterval = setInterval(function () {
        charIdx = Math.min(fullBoard.length, charIdx + 2);
        typedSpan.textContent = fullBoard.slice(0, charIdx);
        if (charIdx >= fullBoard.length) {
          clearInterval(boardInterval);
          if (liveLine.parentNode) {
            liveLine.parentNode.replaceChild(boardResult.node, liveLine);
          }
          reflowBoardLayout();
          state.boardTypingDone = true;
          maybeAutoAdvance(idx);
        }
      }, 28);
      state.beatTimers.push(boardInterval);
    } else {
      state.boardTypingDone = true;
    }

    // 2. Real-time voice + word-by-word karaoke caption sync
    var wordSpans = state.dockEl ? state.dockEl.querySelectorAll('.ex-kword') : [];
    var finishLabel = idx === state.explanation.steps.length - 1 ? 'Quiz next!' : 'Next ready';
    var voiceStarted = speakSynced(spoken, wordSpans, function () {
      updateDock(false, finishLabel, spoken, true);
      state.voiceDone = true;
      maybeAutoAdvance(idx);
    });

    if (!voiceStarted) {
      // Muted or unsupported browser: pace reading time by actual word count!
      var wordIdx = 0;
      var msPerWord = 280;
      var wordInterval = setInterval(function () {
        if (wordIdx < wordSpans.length) {
          wordSpans[wordIdx].classList.add('on');
          wordIdx += 1;
        } else {
          clearInterval(wordInterval);
          updateDock(false, finishLabel, spoken, true);
          state.voiceDone = true;
          maybeAutoAdvance(idx);
        }
      }, msPerWord);
      state.beatTimers.push(wordInterval);
    }
  }

  function toggleAutoWrite() {
    state.playing = !state.playing;
    if (state.playing && state.boardTypingDone && state.voiceDone) {
      maybeAutoAdvance(state.currentStepIdx);
    } else if (!state.playing && state.advanceTimer) {
      clearTimeout(state.advanceTimer);
      state.advanceTimer = null;
    }
    updateDockControls();
  }

  function updateDock(speaking, bubbleText, captionText, allLit) {
    if (!state.dockEl) return;
    var avatarHost = state.dockEl.querySelector('.ex-dock-avatar');
    if (avatarHost) {
      avatarHost.innerHTML = '';
      avatarHost.appendChild(buildTutorAvatar(speaking, bubbleText));
    }
    var karaoke = state.dockEl.querySelector('.ex-karaoke');
    if (karaoke && typeof captionText === 'string' && !allLit) {
      karaoke.innerHTML = '';
      captionText
        .split(/\s+/)
        .filter(Boolean)
        .forEach(function (w, i) {
          karaoke.appendChild(el('span', { class: 'ex-kword', text: (i > 0 ? ' ' : '') + w }));
        });
    } else if (karaoke && allLit) {
      karaoke.querySelectorAll('.ex-kword').forEach(function (s) {
        s.classList.add('on');
      });
    }
    updateDockControls();
  }

  function updateDockControls() {
    if (!state.dockEl || !state.explanation) return;
    var playBtn = state.dockEl.querySelector('[data-act="play"]');
    if (playBtn) {
      playBtn.innerHTML = '';
      playBtn.appendChild(uiIcon(state.playing ? 'pause' : 'play', 16));
      playBtn.setAttribute('aria-label', state.playing ? 'Pause' : 'Play');
    }
    var segInteractive = state.headEl ? state.headEl.querySelector('[data-mode="interactive"]') : null;
    var segLecture = state.headEl ? state.headEl.querySelector('[data-mode="lecture"]') : null;
    if (segInteractive) segInteractive.classList.toggle('on', !state.playing);
    if (segLecture) segLecture.classList.toggle('on', state.playing);
    var muteBtn = state.headEl ? state.headEl.querySelector('[data-act="mute"]') : null;
    if (muteBtn) {
      muteBtn.innerHTML = '';
      muteBtn.appendChild(uiIcon(state.speakOn ? 'volume' : 'mute', 16));
      muteBtn.setAttribute('aria-label', state.speakOn ? 'Mute voice' : 'Turn voice on');
    }
    var speedBtn = state.headEl ? state.headEl.querySelector('[data-act="speed"]') : null;
    if (speedBtn) speedBtn.textContent = String(state.speechRate) + '×';
  }

  function submitFollowUp(question) {
    var q = (question || '').trim();
    if (!q || !state.explanation || state.askBusy) return;
    state.askBusy = true;
    state.playing = false;
    clearBeatTimers();
    stopSpeech();
    updateDock(true, 'Thinking...', 'Let me answer "' + q + '" on the board...');

    var noteIdx = state.qaNotes.length;
    state.qaNotes.push({ question: q, answer: 'Writing answer...', pending: true });
    renderWorld();

    var curStep = state.explanation.steps[Math.max(0, state.revealedCount - 1)];
    var contextTopic =
      state.explanation.title +
      (curStep ? ' (current step: ' + curStep.heading + ')' : '') +
      '. Student asks: ' +
      q;

    fetch('/api/explain', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        topic: contextTopic,
        language: state.language,
        simpler: /lost|simpler|easy|again|confused/i.test(q),
        stepHeading: curStep ? curStep.heading : '',
      }),
    })
      .then(function (r) {
        return r.json().catch(function () {
          return {};
        }).then(function (data) {
          return { ok: r.ok, data: data };
        });
      })
      .then(function (res) {
        state.askBusy = false;
        if (!res.ok || !res.data || !res.data.explanation || !res.data.explanation.steps || !res.data.explanation.steps.length) {
          state.qaNotes[noteIdx] = {
            question: q,
            answer: (res.data && res.data.message) || 'Gemma is busy right now. Try asking again in a moment.',
            pending: false,
          };
        } else {
          var first = res.data.explanation.steps[0];
          state.qaNotes[noteIdx] = {
            question: q,
            answer: [first.board, first.say].filter(Boolean).join(' '),
            pending: false,
          };
        }
        renderWorld();
        var noteEl = document.getElementById('exQaNode-' + noteIdx);
        if (noteEl) {
          focusBox({
            x: parseInt(noteEl.style.left || '48', 10) || 48,
            y: parseInt(noteEl.style.top || '900', 10) || 900,
            w: 340,
            h: noteEl.offsetHeight || 180,
          });
        }
        var ans = state.qaNotes[noteIdx].answer;
        var spans = state.dockEl ? state.dockEl.querySelectorAll('.ex-kword') : [];
        updateDock(true, 'Speaking...', ans);
        speakSynced(ans, spans, function () {
          updateDock(false, 'Ask another?', ans, true);
        });
      })
      .catch(function () {
        state.askBusy = false;
        state.qaNotes[noteIdx] = {
          question: q,
          answer: 'Could not reach Gemma right now. Try again in a moment.',
          pending: false,
        };
        renderWorld();
        updateDock(false, 'Try again', state.qaNotes[noteIdx].answer, true);
      });
  }

  function toggleVoiceAsk(inputEl, micBtn) {
    var SR = typeof window !== 'undefined' && (window.SpeechRecognition || window.webkitSpeechRecognition);
    if (!SR) {
      updateDock(false, 'Type below', 'Voice input is not supported in this browser. Type your question instead.', true);
      return;
    }
    if (state.listening && state.recognition) {
      try {
        state.recognition.stop();
      } catch (e) {
        // ignore
      }
      return;
    }
    try {
      stopSpeech();
      var rec = new SR();
      rec.lang = state.language === 'hinglish' ? 'en-IN' : 'en-US';
      rec.interimResults = true;
      rec.maxAlternatives = 1;
      state.recognition = rec;
      state.listening = true;
      if (micBtn) micBtn.classList.add('listening');
      rec.onresult = function (ev) {
        var text = '';
        for (var i = 0; i < ev.results.length; i++) {
          text += ev.results[i][0].transcript;
        }
        if (inputEl) inputEl.value = text;
      };
      rec.onend = function () {
        state.listening = false;
        state.recognition = null;
        if (micBtn) micBtn.classList.remove('listening');
        if (inputEl && inputEl.value.trim()) {
          submitFollowUp(inputEl.value.trim());
          inputEl.value = '';
        }
      };
      rec.onerror = function () {
        state.listening = false;
        state.recognition = null;
        if (micBtn) micBtn.classList.remove('listening');
      };
      rec.start();
    } catch (e) {
      state.listening = false;
      if (micBtn) micBtn.classList.remove('listening');
    }
  }

  /* ---------------- Render 2D Infinite Whiteboard ---------------- */

  function renderReelBox(step, idx) {
    var entry = state.reelByStep[idx];
    if (!entry) return null;
    if (entry.status === 'loading') {
      return el('div', { class: 'ex-reel-box' }, [el('h4', { text: 'Making a reel…' })]);
    }
    if (entry.status === 'error') {
      return el('div', { class: 'ex-reel-box' }, [
        el('h4', { text: 'Could not make the reel' }),
        el('div', { style: 'font-size:12px;color:#ffd84d', text: entry.error }),
      ]);
    }
    var box = el('div', { class: 'ex-reel-box' }, [
      el('h4', { text: entry.reel.title || step.heading }),
    ]);
    (entry.reel.cards || []).forEach(function (c, i) {
      box.appendChild(
        el('div', { class: 'ex-reel-mini' }, [
          el('b', { text: 'Card ' + (i + 1) + (c.title ? ': ' + c.title : '') }),
          el('span', { text: c.caption || c.script || '' }),
        ])
      );
    });
    box.appendChild(
      el('button', {
        type: 'button',
        class: 'ex-secondary',
        text: 'Hide reel',
        onClick: function () {
          delete state.reelByStep[idx];
          renderWorld();
        },
      })
    );
    return box;
  }

  function renderWorld() {
    if (!state.worldEl || !state.explanation) return;
    var exp = state.explanation;
    // Reset per-render SVG dedup flags so diagrams stay consistent on re-render
    state.usedDiagrams = {};

    if (state.hudPathEl) {
      state.hudPathEl.innerHTML = '';
      // The pan hint would sit on top of the wrapped step chips; once the
      // lesson has steps, the chips are the thing to read.
      var panHint = document.querySelector('.ex-pan-hint');
      if (panHint && exp.steps.length) panHint.hidden = true;
      exp.steps.forEach(function (s, i) {
        var drawn = i < state.revealedCount;
        var active = i === state.revealedCount - 1 && !state.showCheck;
        var pathBtn = el(
          'button',
          {
            type: 'button',
            class: 'ex-path-item' + (active ? ' on' : drawn ? ' done' : ''),
            onClick: function () {
              if (i >= state.revealedCount) {
                state.revealedCount = i + 1;
                renderWorld();
                animateStepNode(i);
              } else if (state.layoutPositions[i]) {
                focusBox(state.layoutPositions[i]);
              }
            },
          },
          [
            drawn && !active ? uiIcon('check', 12) : document.createTextNode(String(i + 1) + '. '),
            document.createTextNode(s.heading),
          ]
        );
        state.hudPathEl.appendChild(pathBtn);
      });
    }

    state.worldEl.innerHTML = '';
    state.worldEl.appendChild(svgEl('svg', { class: 'ex-links-svg', viewBox: '0 0 920 1480' }));
    state.worldEl.appendChild(
      el('div', { class: 'ex-node-hero', style: 'left:48px;top:42px;width:440px' }, [
        el('h2', { class: 'ex-wb-title', text: exp.title }),
      ])
    );

    for (var i = 0; i < state.revealedCount && i < exp.steps.length; i++) {
      (function (idx) {
        var step = exp.steps[idx];
        var isNewest = idx === state.revealedCount - 1 && !state.showCheck;
        var boardResult = highlightSentence(step.board, step.highlight);
        var lineNode = isNewest
          ? el('p', { id: 'exLiveLine-' + idx, class: 'ex-board-line' }, [
              el('span', { id: 'exTyped-' + idx, text: '' }),
              el('span', { class: 'ex-pencil', 'aria-hidden': 'true' }, [uiIcon('pencil', 13)]),
            ])
          : boardResult.node;

        var children = [
          el('span', { class: 'ex-wb-step-tag', text: 'Step ' + (idx + 1) }),
          el('h3', { class: 'ex-step-heading', text: step.heading }),
          lineNode,
          boardResult.extraHighlight
            ? el('span', { class: 'ex-takeaway-pill', text: boardResult.extraHighlight })
            : null,
          buildStepDiagram(step, idx),
        ];

        if (step.visual && step.visual.type === 'comparison') {
          children.push(
            el('div', { class: 'ex-vis-comp' }, [
              el('div', { class: 'ex-vis-col' }, [
                el('strong', { text: step.visual.a || 'Before' }),
                el('div', { text: (step.visual.left || []).join(' · ') }),
              ]),
              el('div', { class: 'ex-vis-col alt' }, [
                el('strong', { text: step.visual.b || 'After' }),
                el('div', { text: (step.visual.right || []).join(' · ') }),
              ]),
            ])
          );
        } else if (step.visual && step.visual.type === 'keyword' && step.visual.keyword) {
          children.push(buildHandCircle(step.visual.keyword));
        }

        children.push(
          el('div', { class: 'ex-item-bar' }, [
            el('button', {
              type: 'button',
              class: 'ex-item-btn',
              text: 'Explain simpler',
              onClick: function () {
                requestExplanation({ simpler: true, stepHeading: step.heading });
              },
            }),
            el('button', {
              type: 'button',
              class: 'ex-item-btn ex-reel-cta',
              text: 'Make a reel',
              onClick: function () {
                turnStepIntoReel(step, idx);
              },
            }),
          ])
        );
        children.push(renderReelBox(step, idx));

        state.worldEl.appendChild(
          el(
            'div',
            {
              id: 'exNode-' + idx,
              class: 'ex-node ex-tone-' + (idx % 4) + (state.selectedStep === idx ? ' selected' : ''),
              onClick: function (ev) {
                if (ev.target && ev.target.closest('button')) return;
                state.selectedStep = state.selectedStep === idx ? -1 : idx;
                renderWorld();
              },
            },
            children
          )
        );
      })(i);
    }

    if (state.showCheck && exp.check) {
      var checkNode = el('div', { id: 'exCheckNode', class: 'ex-node', style: 'width:340px' }, [
        el('span', { class: 'ex-wb-step-tag', text: 'Quick check' }),
        el('h3', { class: 'ex-step-heading', text: exp.check.question }),
      ]);
      exp.check.options.forEach(function (opt, oi) {
        var cls = 'ex-opt';
        if (state.answered !== null) {
          if (oi === exp.check.answerIndex) cls += ' ok';
          else if (oi === state.answered) cls += ' no';
        }
        checkNode.appendChild(
          el('button', {
            type: 'button',
            class: cls,
            disabled: state.answered !== null ? 'disabled' : null,
            text: opt,
            onClick: function () {
              state.answered = oi;
              renderWorld();
              var right = oi === exp.check.answerIndex;
              updateDock(false, right ? 'Nice!' : 'Good try!', exp.check.explanation, true);
            },
          })
        );
      });
      if (state.answered !== null) {
        var isRight = state.answered === exp.check.answerIndex;
        checkNode.appendChild(
          el(
            'div',
            {
              class: 'ex-alert',
              style: isRight ? 'background:#e9f8ef;color:#0d5b2f;border-color:#1e8e4e33' : '',
            },
            [el('b', { text: isRight ? 'Got it!' : 'Not quite.' }), el('span', { text: exp.check.explanation })]
          )
        );
      }
      state.worldEl.appendChild(checkNode);
    }

    // Warm cream Sticky Note Cheat Sheet (matches reference board)
    if (state.showCheck || state.revealedCount >= exp.steps.length) {
      var bullets = el('ul', { class: 'ex-cheat-list' });
      exp.steps.forEach(function (s) {
        bullets.appendChild(
          el('li', { text: s.heading + ': ' + (s.highlight || s.board) })
        );
      });
      state.worldEl.appendChild(
        el('aside', { id: 'exCheatSheet', class: 'ex-cheat-sheet' }, [
          el('h4', { text: 'Final Cheat Sheet' }),
          bullets,
        ])
      );
    }

    // Student follow-up Q&A notes pinned directly on the whiteboard
    state.qaNotes.forEach(function (note, qi) {
      state.worldEl.appendChild(
        el('div', { id: 'exQaNode-' + qi, class: 'ex-qa-node' }, [
          el('span', { class: 'ex-qa-q', text: note.question }),
          el('div', { class: 'ex-qa-a', text: note.answer }),
        ])
      );
    });

    reflowBoardLayout();
  }

  /* ---------------- Composer & Shell ---------------- */

  function renderCompose(container) {
    var input = el('textarea', {
      class: 'ex-textarea',
      placeholder: 'Type a topic or question (e.g., Why do seasons happen?)',
      'aria-label': 'Topic or question',
    });
    input.value = state.topic;
    input.addEventListener('input', function () {
      state.topic = input.value;
    });

    var fileIn = el('input', { type: 'file', accept: 'image/*', hidden: 'hidden' });
    fileIn.addEventListener('change', function () {
      var file = fileIn.files && fileIn.files[0];
      if (!file) return;
      compressImage(file)
        .then(function (img) {
          clearImage();
          state.imageBase64 = img.base64;
          state.imageMime = img.mimeType;
          state.imageName = file.name || 'photo.jpg';
          state.imagePreviewUrl = img.dataUrl;
          render();
        })
        .catch(function (err) {
          state.phase = 'error';
          state.errorTitle = err.message || 'Could not read that photo.';
          state.errorNext = 'Pick a different JPG or PNG image.';
          render();
        });
    });

    var card = el('div', { class: 'ex-composer' }, [
      el('h2', { text: 'Explain it live' }),
      el('p', {
        class: 'ex-sub',
        text: 'A live tutor draws and speaks through your topic on one infinite whiteboard — never cutting off early, zero overlap.',
      }),
      input,
      el('div', { class: 'ex-row' }, [
        el('label', { class: 'ex-attach' }, ['Attach photo', fileIn]),
        el('div', { class: 'ex-lang', role: 'group', 'aria-label': 'Language' }, [
          el('button', {
            type: 'button',
            class: state.language === 'en' ? 'on' : '',
            text: 'English',
            onClick: function () {
              state.language = 'en';
              render();
            },
          }),
          el('button', {
            type: 'button',
            class: state.language === 'hinglish' ? 'on' : '',
            text: 'Hinglish',
            onClick: function () {
              state.language = 'hinglish';
              render();
            },
          }),
        ]),
      ]),
    ]);

    if (state.imagePreviewUrl) {
      card.appendChild(
        el('div', { class: 'ex-preview' }, [
          el('img', { src: state.imagePreviewUrl, alt: 'Attached page preview' }),
          el('span', { class: 'ex-preview-meta', text: state.imageName || 'Attached photo' }),
          el('button', {
            type: 'button',
            class: 'ex-secondary',
            text: 'Remove',
            onClick: function () {
              clearImage();
              render();
            },
          }),
        ])
      );
    }

    card.appendChild(
      el('button', {
        type: 'button',
        class: 'ex-primary',
        text: 'Start live lesson',
        onClick: function () {
          requestExplanation();
        },
      })
    );

    var chips = el('div', { class: 'ex-chips' });
    QUICK_TOPICS.forEach(function (topic) {
      chips.appendChild(
        el('button', {
          type: 'button',
          class: 'ex-chip',
          text: topic,
          onClick: function () {
            state.topic = topic;
            requestExplanation();
          },
        })
      );
    });

    container.appendChild(card);
    container.appendChild(chips);
  }

  function render() {
    if (!state.viewEl) return;
    state.viewEl.hidden = !state.open;
    if (!state.open) return;

    state.bodyEl.innerHTML = '';
    if (state.dockEl) {
      state.dockEl.remove();
      state.dockEl = null;
    }

    var isBoard = state.phase === 'board' && Boolean(state.explanation);
    state.zoomPillEl.style.display = isBoard ? 'inline-flex' : 'none';
    if (state.headRightEl) state.headRightEl.style.display = isBoard ? 'flex' : 'none';
    if (state.titleEl) state.titleEl.style.display = isBoard ? 'none' : 'block';

    if (isBoard) {
      state.titleEl.textContent = state.explanation.title;
      state.worldEl = el('div', { class: 'ex-world' });
      state.hudPathEl = el('div', { class: 'ex-hud-path', 'aria-label': "Today's path" });
      var hudStack = el('div', { class: 'ex-hud-stack' }, [
        state.hudPathEl,
        el('div', { class: 'ex-hud-subrow' }, [
          state.isMock ? el('span', { class: 'ex-hud-mock', text: 'Demo replay' }) : null,
          el('span', { class: 'ex-pan-hint', text: 'Drag to pan · Pinch/+/− zoom' }),
        ]),
      ]);
      state.stageEl = el('div', { class: 'ex-stage' }, [hudStack, state.worldEl]);
      attachStagePan(state.stageEl);
      state.bodyEl.appendChild(state.stageEl);

      // Build floating bottom-center ASK dock (exact reference layout)
      var askInput = el('input', {
        type: 'text',
        class: 'ex-ask-input',
        placeholder: 'Ask anything...',
        'aria-label': 'Ask the tutor a question',
        maxlength: '240',
      });
      var micBtn = el('button', {
        type: 'button',
        class: 'ex-mic-btn',
        'aria-label': 'Speak your question',
        onClick: function () {
          toggleVoiceAsk(askInput, micBtn);
        },
      }, [uiIcon('mic', 16)]);
      var sendBtn = el('button', {
        type: 'submit',
        class: 'ex-ask-send',
        'aria-label': 'Send question',
      }, [uiIcon('send', 15)]);
      var askForm = el('form', { class: 'ex-ask-form' }, [micBtn, askInput, sendBtn]);
      askForm.addEventListener('submit', function (ev) {
        ev.preventDefault();
        var val = askInput.value.trim();
        if (!val) return;
        askInput.value = '';
        submitFollowUp(val);
      });

      var nudgePop = state.nudgeOpen
        ? el('div', { class: 'ex-nudge-pop', role: 'menu' }, [
            el('button', {
              type: 'button',
              text: "I'm lost — simpler",
              onClick: function () {
                state.nudgeOpen = false;
                submitFollowUp("I'm lost, explain the current step in a much simpler way with an analogy.");
              },
            }),
            el('button', {
              type: 'button',
              text: 'Give an example',
              onClick: function () {
                state.nudgeOpen = false;
                submitFollowUp('Give me one short everyday example of this.');
              },
            }),
            el('button', {
              type: 'button',
              text: 'Next step →',
              onClick: function () {
                state.nudgeOpen = false;
                writeNextOnBoard();
              },
            }),
            el('button', {
              type: 'button',
              text: 'Fit entire board',
              onClick: function () {
                state.nudgeOpen = false;
                fitAllNodes();
                render();
              },
            }),
          ])
        : null;

      state.dockEl = el('div', { class: 'ex-dock' }, [
        el('div', { class: 'ex-dock-left' }, [
          el('button', {
            type: 'button',
            class: 'ex-follow-btn',
            onClick: function () {
              var idx = Math.max(0, state.revealedCount - 1);
              if (state.layoutPositions[idx]) focusBox(state.layoutPositions[idx]);
            },
          }, [uiIcon('focus', 13), document.createTextNode('Follow me')]),
          el('div', { class: 'ex-dock-avatar' }, [buildTutorAvatar(true, 'Speaking...')]),
        ]),
        el('div', { class: 'ex-dock-center' }, [
          el('div', { class: 'ex-karaoke' }),
          askForm,
        ]),
        el('div', { class: 'ex-dock-right' }, [
          nudgePop,
          el('button', {
            type: 'button',
            class: 'ex-round-btn',
            'data-act': 'play',
            'aria-label': state.playing ? 'Pause' : 'Play',
            onClick: toggleAutoWrite,
          }, [uiIcon(state.playing ? 'pause' : 'play', 16)]),
          el('button', {
            type: 'button',
            class: 'ex-round-btn',
            'aria-label': 'Quick replies',
            onClick: function () {
              state.nudgeOpen = !state.nudgeOpen;
              render();
            },
          }, [uiIcon('hand', 17)]),
        ]),
      ]);
      state.viewEl.appendChild(state.dockEl);
      renderWorld();
      applyCamera(false);
      return;
    }

    state.titleEl.textContent = 'Explain it live';
    var wrap = el('div', { class: 'ex-compose-wrap' });
    if (state.phase === 'loading') {
      wrap.appendChild(
        el('div', { class: 'ex-loading' }, [
          buildTutorAvatar(true, 'Visualizing...'),
          el('b', { text: 'Setting up your live whiteboard…' }),
          el('p', {
            class: 'ex-sub',
            text: 'Planning the steps before drawing. If Gemma is busy, it retries automatically.',
          }),
          el('button', {
            type: 'button',
            class: 'ex-secondary',
            text: 'Cancel',
            onClick: function () {
              if (state.abortCtrl) state.abortCtrl.abort();
              state.phase = 'compose';
              render();
            },
          }),
        ])
      );
    } else if (state.phase === 'error') {
      wrap.appendChild(
        el('div', { class: 'ex-alert', role: 'alert' }, [
          el('b', { text: state.errorTitle || 'Gemma is busy right now.' }),
          el('span', { text: state.errorNext || 'Tap Try again in a moment.' }),
          el('div', { class: 'ex-row' }, [
            el('button', {
              type: 'button',
              class: 'ex-primary',
              style: 'width:auto',
              text: 'Try again',
              onClick: function () {
                requestExplanation();
              },
            }),
            el('button', {
              type: 'button',
              class: 'ex-secondary',
              text: 'Edit topic',
              onClick: function () {
                state.phase = 'compose';
                render();
              },
            }),
          ]),
        ])
      );
    } else {
      renderCompose(wrap);
    }
    state.bodyEl.appendChild(wrap);
  }

  function openView() {
    ensureVoicesLoaded();
    state.open = true;
    render();
  }

  function closeView() {
    stopSpeech();
    clearBeatTimers();
    if (state.abortCtrl) state.abortCtrl.abort();
    state.nudgeOpen = false;
    state.open = false;
    if (state.viewEl) state.viewEl.hidden = true;
    render();
  }

  function buildOverlay() {
    state.titleEl = el('div', { class: 'ex-head-title', text: 'Explain it live' });
    state.fitBtnEl = el('button', {
      type: 'button',
      class: 'ex-fit-btn',
      style: 'display:none',
      text: 'Fit all',
      onClick: fitAllNodes,
    });
    state.zoomValEl = el('span', { class: 'ex-zoom-val', text: '100%' });
    state.zoomPillEl = el(
      'div',
      { class: 'ex-zoom-pill', style: 'display:none', 'aria-label': 'Board zoom' },
      [
        el('button', {
          type: 'button',
          'aria-label': 'Zoom out',
          text: '−',
          onClick: function () {
            zoomAroundCenter(-0.15);
          },
        }),
        state.zoomValEl,
        el('button', {
          type: 'button',
          'aria-label': 'Zoom in',
          text: '+',
          onClick: function () {
            zoomAroundCenter(0.15);
          },
        }),
      ]
    );

    state.headRightEl = el('div', { class: 'ex-head-right', style: 'display:none' }, [
      el('div', { class: 'ex-mode-seg', role: 'group', 'aria-label': 'Teaching style' }, [
        el('button', {
          type: 'button',
          'data-mode': 'interactive',
          class: !state.playing ? 'on' : '',
          text: 'Interactive',
          onClick: function () {
            state.playing = false;
            if (state.advanceTimer) {
              clearTimeout(state.advanceTimer);
              state.advanceTimer = null;
            }
            updateDockControls();
          },
        }),
        el('button', {
          type: 'button',
          'data-mode': 'lecture',
          class: state.playing ? 'on' : '',
          text: 'Lecture',
          onClick: function () {
            state.playing = true;
            if (state.boardTypingDone && state.voiceDone) maybeAutoAdvance(state.currentStepIdx);
            updateDockControls();
          },
        }),
      ]),
      el('button', {
        type: 'button',
        class: 'ex-speed-btn',
        'data-act': 'speed',
        'aria-label': 'Speech speed',
        text: '1×',
        onClick: function () {
          var speeds = [0.85, 1, 1.25, 1.5];
          var next = speeds[(speeds.indexOf(state.speechRate) + 1) % speeds.length];
          state.speechRate = next;
          updateDockControls();
        },
      }),
      el('button', {
        type: 'button',
        class: 'ex-icon-btn',
        'data-act': 'mute',
        style: 'min-width:30px;min-height:30px',
        'aria-label': 'Mute voice',
        onClick: function () {
          state.speakOn = !state.speakOn;
          if (!state.speakOn) {
            stopSpeech();
            state.voiceDone = true;
            updateDock(false, 'Muted', null, true);
          } else {
            var curIdx = Math.max(0, state.revealedCount - 1);
            var cur = state.explanation && state.explanation.steps[curIdx];
            var spans = state.dockEl ? state.dockEl.querySelectorAll('.ex-kword') : [];
            if (cur) {
              spans.forEach(function (s) {
                s.classList.remove('on');
              });
              state.voiceDone = false;
              updateDock(true, 'Speaking...', cur.say);
              speakSynced(cur.say, spans, function () {
                updateDock(false, 'Next ready', cur.say, true);
                state.voiceDone = true;
                maybeAutoAdvance(curIdx);
              });
            }
          }
          updateDockControls();
        },
      }, [uiIcon('volume', 16)]),
      el('button', {
        type: 'button',
        class: 'ex-end-btn',
        text: 'End',
        onClick: function () {
          clearBeatTimers();
          stopSpeech();
          state.phase = 'compose';
          state.explanation = null;
          state.nudgeOpen = false;
          render();
        },
      }),
    ]);

    state.headEl = el('div', { class: 'ex-head' }, [
      el('div', { class: 'ex-head-left' }, [
        el('button', {
          type: 'button',
          class: 'ex-icon-btn',
          'aria-label': 'Close Explain it live',
          onClick: closeView,
        }, [uiIcon('back', 18)]),
        state.titleEl,
        state.zoomPillEl,
      ]),
      state.headRightEl,
    ]);

    state.bodyEl = el('div', {
      style: 'flex:1;min-height:0;display:flex;flex-direction:column;overflow:hidden',
    });

    state.viewEl = el(
      'div',
      {
        id: 'explainView',
        class: 'ex-view',
        hidden: 'hidden',
        role: 'dialog',
        'aria-label': 'Explain it live',
      },
      [state.headEl, state.bodyEl]
    );
    document.body.appendChild(state.viewEl);
  }

  function mountHomeEntry() {
    if (document.getElementById('explainEntryCard')) return;
    var upCard = document.getElementById('upCard');
    if (!upCard || !upCard.parentNode) return;

    var card = el('div', { id: 'explainEntryCard', class: 'card hero ex-entry' }, [
      el('h3', { text: 'Explain it live' }),
      el('p', {
        text: 'Type a topic or snap a page and watch a live tutor draw and speak across an infinite whiteboard. Turn any step into a reel.',
      }),
      el('button', {
        type: 'button',
        class: 'ex-entry-btn',
        text: 'Explain it live',
        onClick: openView,
      }),
    ]);

    if (upCard.nextSibling) upCard.parentNode.insertBefore(card, upCard.nextSibling);
    else upCard.parentNode.appendChild(card);
  }

  var resizeTimer = null;
  function handleViewportResize() {
    if (!state.open || state.phase !== 'board' || !state.explanation) return;
    if (resizeTimer) clearTimeout(resizeTimer);
    resizeTimer = setTimeout(function () {
      reflowBoardLayout();
      var idx = Math.max(0, state.revealedCount - 1);
      if (state.showCheck) fitAllNodes();
      else if (state.layoutPositions[idx]) focusBox(state.layoutPositions[idx]);
    }, 140);
  }

  function init() {
    ensureVoicesLoaded();
    buildOverlay();
    mountHomeEntry();
    window.addEventListener('resize', handleViewportResize);
    window.addEventListener('orientationchange', handleViewportResize);
  }

  // Let the reel reader draw a card with the same hand-drawn scenes the board
  // uses. Returns '' when no scene fits, so the card keeps its own fallback.
  window.__ssBoardDiagram = function (heading, say) {
    try {
      state.usedDiagrams = {};
      var svg = buildStepDiagram({ heading: heading || '', board: '', say: say || '', visual: {} }, 0);
      var used = Object.keys(state.usedDiagrams).length > 0;
      return used && svg ? svg.outerHTML : '';
    } catch (e) {
      return '';
    }
  };

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
