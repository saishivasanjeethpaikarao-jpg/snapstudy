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
    activeUtterance: null,
    beatTimers: [],
    advanceTimer: null,
    boardTypingDone: false,
    voiceDone: false,
    currentStepIdx: -1,
    voicesReady: false,
    answered: null,
    errorTitle: '',
    errorNext: '',
    reelByStep: {},
    photoCache: {},
    viewEl: null,
    headEl: null,
    bodyEl: null,
    titleEl: null,
    fitBtnEl: null,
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
      var name = ((v.name || '') + ' ' + (v.lang || '')).toLowerCase();
      var score = 0;
      if (isHinglish && /en-in|hi-in/.test(name)) score += 45;
      else if (!isHinglish && /^en(-|_)/i.test(v.lang || '')) score += 22;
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
      // Natural warm teacher pacing
      u.rate = 0.94;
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

    // Track bottom Y of Left & Right columns separately so ZERO nodes ever overlap!
    var leftBottom = ROW_START_Y;
    var rightBottom = ROW_START_Y + 36;
    state.layoutPositions = [];

    nodes.forEach(function (node, idx) {
      var isRight = idx % 2 === 1;
      var x = isRight ? COL_RIGHT_X : COL_LEFT_X;
      var y = isRight ? rightBottom : leftBottom;
      node.style.left = x + 'px';
      node.style.top = y + 'px';
      var h = Math.max(260, node.offsetHeight || 340);
      state.layoutPositions[idx] = { x: x, y: y, w: NODE_W, h: h };
      if (isRight) rightBottom = y + h + ROW_MIN_GAP;
      else leftBottom = y + h + ROW_MIN_GAP;
    });

    var checkEl = document.getElementById('exCheckNode');
    var checkPos = null;
    if (checkEl) {
      var cy = Math.max(leftBottom, rightBottom) + 12;
      var cx = 240;
      checkEl.style.left = cx + 'px';
      checkEl.style.top = cy + 'px';
      checkPos = { x: cx, y: cy, w: 360, h: checkEl.offsetHeight || 320 };
    }

    var totalH = Math.max(leftBottom, rightBottom, checkPos ? checkPos.y + checkPos.h + 120 : 1100);
    state.worldEl.style.height = totalH + 'px';
    state.worldEl.style.width = '920px';

    // Re-draw curved outer-edge SVG connector arrows using exact measured boxes
    var linksSvg = state.worldEl.querySelector('.ex-links-svg');
    if (linksSvg) {
      linksSvg.setAttribute('viewBox', '0 0 920 ' + totalH);
      linksSvg.innerHTML = '';
      for (var l = 0; l < state.layoutPositions.length - 1; l++) {
        var a = state.layoutPositions[l];
        var b = state.layoutPositions[l + 1];
        var x1, y1, x2, y2, cx1, cy1;
        if (b.x > a.x) {
          x1 = a.x + a.w + 4;
          y1 = a.y + 72;
          x2 = b.x - 6;
          y2 = b.y + 72;
          cx1 = (x1 + x2) / 2;
          cy1 = Math.min(y1, y2) - 48;
        } else {
          x1 = a.x + a.w / 2;
          y1 = a.y + a.h + 4;
          x2 = b.x + b.w + 4;
          y2 = b.y + 44;
          cx1 = a.x + 80;
          cy1 = b.y + 10;
        }
        linksSvg.appendChild(
          svgEl('path', {
            d: 'M ' + x1 + ' ' + y1 + ' Q ' + cx1 + ' ' + cy1 + ', ' + x2 + ' ' + y2,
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

  function focusBox(box, targetZoom) {
    if (!state.stageEl || !box) return;
    var vw = state.stageEl.clientWidth || 390;
    var vh = state.stageEl.clientHeight || 520;
    var topInset = 68; // clears floating Today's Path pill bar cleanly
    var usableH = Math.max(240, vh - topInset - 18);
    var z = targetZoom || Math.min(1, (vw - 24) / box.w);
    state.zoom = Math.max(0.32, Math.min(1.35, Math.round(z * 100) / 100));
    state.camX = vw / 2 - (box.x + box.w / 2) * state.zoom;
    state.camY = topInset + Math.max(6, (usableH - box.h * state.zoom) / 2) - box.y * state.zoom;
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
      maxY = Math.max(maxY, ct + (checkEl.offsetHeight || 320) + 60);
    }
    var vw = state.stageEl.clientWidth || 390;
    var vh = state.stageEl.clientHeight || 520;
    var topInset = 66;
    var zx = (vw - 24) / maxX;
    var zy = (vh - topInset - 28) / maxY;
    state.zoom = Math.max(0.24, Math.min(0.95, Math.round(Math.min(zx, zy) * 100) / 100));
    state.camX = (vw - maxX * state.zoom) / 2;
    state.camY = topInset;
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

    if (!state.usedDiagrams.circuit && /ohm|circuit|volt|current|resist|amp/.test(hay)) {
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
      [80, 140, 200, 260].forEach(function (x) {
        svg.appendChild(svgEl('line', { x1: x, y1: 130, x2: x, y2: 125, stroke: '#5c667a', 'stroke-width': 1.6 }));
      });
      [60, 90, 120].forEach(function (y) {
        svg.appendChild(svgEl('line', { x1: 40, y1: y, x2: 45, y2: y, stroke: '#5c667a', 'stroke-width': 1.6 }));
      });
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
      svg.appendChild(svgEl('text', { x: 262, y: 90, 'font-size': 12, 'font-weight': 700, fill: '#0071e3' }, 'H₂O'));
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

    if (!state.usedDiagrams.timeline && /history|timeline|revolution|war|empire|movement|dynasty|century|independence|treaty|ancient|medieval|colonial/.test(hay)) {
      state.usedDiagrams.timeline = true;
      svg.appendChild(svgEl('line', { x1: 26, y1: 92, x2: 314, y2: 92, stroke: '#12203b', 'stroke-width': 3, class: 'ex-stroke' }));
      [70, 140, 210, 280].forEach(function (x) {
        svg.appendChild(svgEl('circle', { cx: x, cy: 92, r: 8, fill: '#ffd84d', stroke: '#f59e0b', 'stroke-width': 2.4, class: 'ex-stroke' }));
      });
      ['Before', 'Turning point', 'After', 'Today'].forEach(function (t, i) {
        svg.appendChild(svgEl('text', { x: [70, 140, 210, 280][i], y: 118, 'text-anchor': 'middle', 'font-size': 10.5, 'font-weight': 700, fill: '#5c667a' }, t));
      });
      svg.appendChild(svgEl('text', { x: 170, y: 44, 'text-anchor': 'middle', 'font-size': 11.5, 'font-weight': 700, fill: '#12203b' }, cap));
      return svg;
    }

    if (!state.usedDiagrams.flow && /process|steps|cycle|stage|digest|photosynth|respirat|bill|law|election|water cycle|how .* works|sequence/.test(hay)) {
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
      svg.appendChild(svgEl('text', { x: 170, y: 132, 'text-anchor': 'middle', 'font-size': 11, 'font-weight': 600, fill: '#5c667a' }, 'each step feeds the next'));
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
        state.reelByStep = {};
        state.usedDiagrams = {};
        state.usedPhotoUrls = {};
        state.phase = 'board';
        // Auto mode ON by default for live teacher walkthrough!
        state.playing = true;
        render();
        animateStepNode(0);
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

  function writeNextOnBoard() {
    if (!state.explanation) return;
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
      var checkEl = document.getElementById('exCheckNode');
      if (checkEl) {
        focusBox({
          x: parseInt(checkEl.style.left || '240', 10) || 240,
          y: parseInt(checkEl.style.top || '900', 10) || 900,
          w: 360,
          h: checkEl.offsetHeight || 320,
        });
      }
      updateDock(false, 'Your turn!', state.explanation.check.question);
    }
  }

  function animateStepNode(idx) {
    if (!state.explanation) return;
    var step = state.explanation.steps[idx];
    if (!step) return;

    clearBeatTimers();
    state.currentStepIdx = idx;
    state.boardTypingDone = false;
    state.voiceDone = false;

    // Wait one tick so layout heights settle, then glide camera smoothly right to this node
    requestAnimationFrame(function () {
      reflowBoardLayout();
      if (state.layoutPositions[idx]) focusBox(state.layoutPositions[idx]);
    });

    updateDock(true, 'Speaking...', step.say);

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
    var voiceStarted = speakSynced(step.say, wordSpans, function () {
      updateDock(false, finishLabel, step.say, true);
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
          updateDock(false, finishLabel, step.say, true);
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
    if (playBtn) playBtn.textContent = state.playing ? 'Auto: On' : 'Auto: Off';
    var voiceBtn = state.dockEl.querySelector('[data-act="voice"]');
    if (voiceBtn) voiceBtn.textContent = state.speakOn ? 'Voice: On' : 'Voice: Off';
    var nextBtn = state.dockEl.querySelector('[data-act="next"]');
    if (nextBtn) {
      if (state.showCheck) nextBtn.textContent = 'New topic';
      else if (state.revealedCount >= state.explanation.steps.length) nextBtn.textContent = 'Quiz';
      else nextBtn.textContent = 'Next step';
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
        state.hudPathEl.appendChild(
          el('button', {
            type: 'button',
            class: 'ex-path-item' + (active ? ' on' : drawn ? ' done' : ''),
            text: (drawn && !active ? '✓ ' : String(i + 1) + '. ') + s.heading,
            onClick: function () {
              if (i >= state.revealedCount) {
                state.revealedCount = i + 1;
                renderWorld();
                animateStepNode(i);
              } else if (state.layoutPositions[i]) {
                focusBox(state.layoutPositions[i]);
              }
            },
          })
        );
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
              el('span', { class: 'ex-pencil', text: '✏️', 'aria-hidden': 'true' }),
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

        children.push(buildStepPhotoSlot(step, idx));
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
              class: 'ex-node' + (state.selectedStep === idx ? ' selected' : ''),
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
      var checkNode = el('div', { id: 'exCheckNode', class: 'ex-node', style: 'width:360px' }, [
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
    state.fitBtnEl.style.display = isBoard ? 'inline-flex' : 'none';

    if (isBoard) {
      state.titleEl.textContent = state.explanation.title;
      state.worldEl = el('div', { class: 'ex-world' });
      state.hudPathEl = el('div', { class: 'ex-hud-path', 'aria-label': "Today's path" });
      state.stageEl = el('div', { class: 'ex-stage' }, [
        state.hudPathEl,
        state.isMock ? el('span', { class: 'ex-hud-mock', text: 'Demo replay' }) : null,
        el('span', { class: 'ex-pan-hint', text: 'Drag to pan · Pinch/+/− zoom' }),
        state.worldEl,
      ]);
      attachStagePan(state.stageEl);
      state.bodyEl.appendChild(state.stageEl);

      state.dockEl = el('div', { class: 'ex-dock' }, [
        el('div', { class: 'ex-dock-top' }, [
          el('div', { class: 'ex-dock-avatar' }, [buildTutorAvatar(true, 'Speaking...')]),
          el('div', { class: 'ex-karaoke' }),
        ]),
        el('div', { class: 'ex-dock-controls' }, [
          el('button', {
            type: 'button',
            'data-act': 'play',
            text: state.playing ? 'Auto: On' : 'Auto: Off',
            onClick: toggleAutoWrite,
          }),
          el('button', {
            type: 'button',
            'data-act': 'voice',
            text: state.speakOn ? 'Voice: On' : 'Voice: Off',
            onClick: function () {
              state.speakOn = !state.speakOn;
              if (!state.speakOn) {
                stopSpeech();
                state.voiceDone = true;
                updateDock(false, 'Muted', null, true);
              } else {
                var curIdx = Math.max(0, state.revealedCount - 1);
                var cur = state.explanation.steps[curIdx];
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
          }),
          el('button', {
            type: 'button',
            text: 'Fit',
            onClick: fitAllNodes,
          }),
          el('button', {
            type: 'button',
            class: 'main',
            'data-act': 'next',
            text: 'Next step',
            onClick: function () {
              if (state.showCheck) {
                clearBeatTimers();
                stopSpeech();
                state.phase = 'compose';
                state.explanation = null;
                render();
              } else {
                writeNextOnBoard();
              }
            },
          }),
        ]),
      ]);
      state.viewEl.appendChild(state.dockEl);
      renderWorld();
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
    state.open = false;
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

    state.headEl = el('div', { class: 'ex-head' }, [
      el('button', {
        type: 'button',
        class: 'ex-icon-btn',
        'aria-label': 'Close Explain it live',
        text: '‹',
        onClick: closeView,
      }),
      state.titleEl,
      state.fitBtnEl,
      state.zoomPillEl,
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

  function init() {
    ensureVoicesLoaded();
    buildOverlay();
    mountHomeEntry();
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
