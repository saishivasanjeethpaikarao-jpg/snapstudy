(function () {
  'use strict';

  var QUICK_TOPICS = [
    'Why do seasons happen?',
    'How does photosynthesis work?',
    'What is Ohm law?',
  ];

  // Fixed 2D spatial layout across the open 1480×1480 infinite whiteboard
  var NODE_SLOTS = [
    { x: 48, y: 126 },
    { x: 510, y: 156 },
    { x: 96, y: 575 },
    { x: 560, y: 605 },
    { x: 140, y: 1020 },
    { x: 600, y: 1020 },
  ];

  var LINK_COLORS = ['#0071e3', '#f59e0b', '#1e8e4e', '#a53cff', '#d64545'];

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
    // Camera state for true 2D infinite pan & zoom
    camX: 0,
    camY: 0,
    zoom: 1,
    dragging: false,
    dragStartX: 0,
    dragStartY: 0,
    camStartX: 0,
    camStartY: 0,
    playing: false,
    playTimer: null,
    beatTimers: [],
    speakOn: true,
    activeUtterance: null,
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
  }

  function stopAutoPlay() {
    state.playing = false;
    if (state.playTimer) {
      clearInterval(state.playTimer);
      state.playTimer = null;
    }
  }

  function pickNaturalVoice(lang) {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) return null;
    var voices = window.speechSynthesis.getVoices() || [];
    if (!voices.length) return null;
    var isHinglish = lang === 'hinglish';
    var preferred = isHinglish
      ? ['neerja', 'heera', 'rishi', 'india', 'en-in', 'google हिन्दी', 'natural', 'neural']
      : ['aria', 'ava', 'jenny', 'sonia', 'samantha', 'natural', 'neural', 'online', 'google us english', 'google uk english female', 'daniel'];
    var best = null;
    var bestScore = -1;
    for (var i = 0; i < voices.length; i++) {
      var v = voices[i];
      var name = ((v.name || '') + ' ' + (v.lang || '')).toLowerCase();
      var score = 0;
      if (isHinglish && /en-in|hi-in/.test(name)) score += 40;
      else if (!isHinglish && /^en(-|_)/i.test(v.lang || '')) score += 20;
      if (/natural|neural|online/.test(name)) score += 35;
      if (/aria|ava|jenny|sonia|samantha|neerja|google/.test(name)) score += 15;
      for (var p = 0; p < preferred.length; p++) {
        if (name.indexOf(preferred[p]) !== -1) score += preferred.length - p;
      }
      if (v.localService === false) score += 5;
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
      u.rate = 0.96;
      u.pitch = 1.03;
      var gotBoundary = false;

      // Map character offsets to word span indexes for exact voice-to-caption sync
      var wordOffsets = [];
      var cursor = 0;
      var parts = text.split(/\s+/).filter(Boolean);
      for (var i = 0; i < parts.length; i++) {
        var pos = text.indexOf(parts[i], cursor);
        if (pos === -1) pos = cursor;
        wordOffsets.push(pos);
        cursor = pos + parts[i].length;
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

      u.onend = function () {
        if (state.activeUtterance !== u) return;
        state.activeUtterance = null;
        if (onDone) onDone();
      };
      u.onerror = function () {
        if (state.activeUtterance !== u) return;
        state.activeUtterance = null;
        if (onDone) onDone();
      };

      state.activeUtterance = u;
      window.speechSynthesis.speak(u);

      // Fallback timer sync if this browser voice doesn't emit onboundary events
      var fallbackTimer = setTimeout(function () {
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
        }, 210);
        state.beatTimers.push(iv);
      }, 450);
      state.beatTimers.push(fallbackTimer);
      return true;
    } catch (e) {
      return false;
    }
  }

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

  /* ---------------- Camera Pan & Zoom ---------------- */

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

  function focusNode(x, y, w, h, targetZoom) {
    if (!state.stageEl) return;
    var vw = state.stageEl.clientWidth || 390;
    var vh = state.stageEl.clientHeight || 520;
    var z = targetZoom || Math.min(1, (vw - 28) / w);
    state.zoom = Math.max(0.32, Math.min(1.4, Math.round(z * 100) / 100));
    state.camX = vw / 2 - (x + w / 2) * state.zoom;
    state.camY = Math.max(vh / 2 - (y + h / 2) * state.zoom, vh - 1480 * state.zoom);
    applyCamera(true);
  }

  function fitAllNodes() {
    if (!state.stageEl || !state.explanation) return;
    var count = Math.min(state.revealedCount, state.explanation.steps.length);
    var maxX = 440;
    var maxY = 480;
    for (var i = 0; i < count; i++) {
      var slot = NODE_SLOTS[i] || { x: 100, y: 120 + i * 380 };
      if (slot.x + 360 > maxX) maxX = slot.x + 360;
      if (slot.y + 420 > maxY) maxY = slot.y + 420;
    }
    if (state.showCheck) {
      maxY = Math.max(maxY, 1340);
      maxX = Math.max(maxX, 740);
    }
    var vw = state.stageEl.clientWidth || 390;
    var vh = state.stageEl.clientHeight || 520;
    var zx = (vw - 28) / maxX;
    var zy = (vh - 96) / maxY;
    state.zoom = Math.max(0.3, Math.min(0.95, Math.round(Math.min(zx, zy) * 100) / 100));
    state.camX = (vw - maxX * state.zoom) / 2;
    state.camY = 62;
    applyCamera(true);
  }

  function zoomAroundCenter(delta) {
    if (!state.stageEl) return;
    var vw = state.stageEl.clientWidth || 390;
    var vh = state.stageEl.clientHeight || 520;
    var oldZoom = state.zoom;
    var newZoom = Math.max(0.3, Math.min(1.5, Math.round((oldZoom + delta) * 100) / 100));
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
    stage.addEventListener('wheel', function (e) {
      e.preventDefault();
      zoomAroundCenter(e.deltaY < 0 ? 0.1 : -0.1);
    }, { passive: false });
  }

  /* ---------------- Visuals & Wikimedia Commons ---------------- */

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

  function buildTopicDiagram(step) {
    var hay = ((step.heading || '') + ' ' + (step.board || '') + ' ' + (step.say || '') + ' ' + (state.topic || '')).toLowerCase();
    var svg = svgEl('svg', { viewBox: '0 0 340 174', class: 'ex-diagram-svg', 'aria-label': step.heading || 'Diagram' });

    if (/torch|lamp|beam|slant|angle|concentrat/.test(hay)) {
      svg.appendChild(svgEl('rect', { x: 64, y: 12, width: 22, height: 34, rx: 4, fill: '#12203b' }));
      svg.appendChild(svgEl('polygon', { points: '66,46 84,46 102,130 48,130', fill: '#ffd84d', opacity: '0.45' }));
      svg.appendChild(svgEl('ellipse', { cx: 75, cy: 132, rx: 28, ry: 9, fill: '#ef4444', opacity: '0.45', stroke: '#d64545', 'stroke-width': 2 }));
      svg.appendChild(svgEl('text', { x: 75, y: 160, 'text-anchor': 'middle', 'font-size': 12, 'font-weight': 700, fill: '#12203b' }, 'Straight: hot spot'));
      svg.appendChild(svgEl('line', { x1: 168, y1: 18, x2: 168, y2: 150, stroke: '#cbd5e1', 'stroke-dasharray': '4 4', 'stroke-width': 1.5 }));
      svg.appendChild(svgEl('rect', { x: 206, y: 14, width: 22, height: 34, rx: 4, fill: '#12203b', transform: 'rotate(-36 217 31)' }));
      svg.appendChild(svgEl('polygon', { points: '222,42 238,31 322,128 202,128', fill: '#ffd84d', opacity: '0.32' }));
      svg.appendChild(svgEl('ellipse', { cx: 262, cy: 132, rx: 58, ry: 10, fill: '#60a5fa', opacity: '0.32', stroke: '#0071e3', 'stroke-width': 2 }));
      svg.appendChild(svgEl('text', { x: 260, y: 160, 'text-anchor': 'middle', 'font-size': 12, 'font-weight': 700, fill: '#12203b' }, 'Slanted: spreads wide'));
      return svg;
    }

    if (/season|tilt|earth|june|december|sun|orbit|hemisphere/.test(hay)) {
      svg.appendChild(svgEl('circle', { cx: 52, cy: 82, r: 28, fill: '#ffd84d', stroke: '#f59e0b', 'stroke-width': 2.5 }));
      svg.appendChild(svgEl('text', { x: 52, y: 87, 'text-anchor': 'middle', 'font-size': 12, 'font-weight': 700, fill: '#7a5200' }, 'Sun'));
      [54, 72, 90, 108].forEach(function (y) {
        svg.appendChild(svgEl('line', { x1: 88, y1: y, x2: 192, y2: y, stroke: '#f59e0b', 'stroke-width': 2.4, 'stroke-linecap': 'round', class: 'ex-stroke' }));
      });
      svg.appendChild(svgEl('circle', { cx: 244, cy: 82, r: 42, fill: '#dbeafe', stroke: '#0071e3', 'stroke-width': 2.5, class: 'ex-stroke' }));
      svg.appendChild(svgEl('line', { x1: 206, y1: 98, x2: 282, y2: 66, stroke: '#1e8e4e', 'stroke-width': 2, 'stroke-dasharray': '4 3' }));
      svg.appendChild(svgEl('line', { x1: 224, y1: 26, x2: 264, y2: 136, stroke: '#d64545', 'stroke-width': 2.6, 'stroke-linecap': 'round', class: 'ex-stroke' }));
      svg.appendChild(svgEl('text', { x: 248, y: 21, 'text-anchor': 'start', 'font-size': 11, 'font-weight': 700, fill: '#d64545' }, 'N (23.5° tilt)'));
      svg.appendChild(svgEl('text', { x: 240, y: 162, 'text-anchor': 'middle', 'font-size': 12, 'font-weight': 700, fill: '#12203b' }, 'Direct rays hit the tilted half'));
      return svg;
    }

    if (/photo|leaf|chlorophyll|stomata|glucose|plant/.test(hay)) {
      svg.appendChild(svgEl('circle', { cx: 48, cy: 36, r: 18, fill: '#ffd84d', stroke: '#f59e0b', 'stroke-width': 2 }));
      svg.appendChild(svgEl('line', { x1: 68, y1: 44, x2: 122, y2: 70, stroke: '#f59e0b', 'stroke-width': 2.5, class: 'ex-stroke' }));
      svg.appendChild(svgEl('path', { d: 'M115 95 C135 45, 210 42, 238 88 C210 132, 135 130, 115 95 Z', fill: '#bbf7d0', stroke: '#1e8e4e', 'stroke-width': 2.5, class: 'ex-stroke' }));
      svg.appendChild(svgEl('line', { x1: 116, y1: 94, x2: 224, y2: 89, stroke: '#166534', 'stroke-width': 1.8 }));
      svg.appendChild(svgEl('text', { x: 174, y: 94, 'text-anchor': 'middle', 'font-size': 12, 'font-weight': 700, fill: '#14532d' }, 'Chlorophyll'));
      svg.appendChild(svgEl('text', { x: 18, y: 110, 'font-size': 12, 'font-weight': 700, fill: '#0071e3' }, 'H₂O + CO₂ →'));
      svg.appendChild(svgEl('text', { x: 244, y: 92, 'font-size': 12, 'font-weight': 700, fill: '#d64545' }, '→ O₂ + Glucose'));
      svg.appendChild(svgEl('text', { x: 170, y: 158, 'text-anchor': 'middle', 'font-size': 11.5, 'font-weight': 600, fill: '#48566e' }, 'Light energy turns water and CO₂ into food'));
      return svg;
    }

    if (/ohm|circuit|volt|current|resist|amp/.test(hay)) {
      svg.appendChild(svgEl('rect', { x: 64, y: 28, width: 212, height: 96, rx: 10, fill: 'none', stroke: '#12203b', 'stroke-width': 2.6, class: 'ex-stroke' }));
      svg.appendChild(svgEl('rect', { x: 52, y: 60, width: 24, height: 32, fill: '#fdfbf2' }));
      svg.appendChild(svgEl('line', { x1: 50, y1: 68, x2: 78, y2: 68, stroke: '#0071e3', 'stroke-width': 3 }));
      svg.appendChild(svgEl('line', { x1: 56, y1: 82, x2: 72, y2: 82, stroke: '#0071e3', 'stroke-width': 3 }));
      svg.appendChild(svgEl('text', { x: 26, y: 80, 'font-size': 13, 'font-weight': 700, fill: '#0071e3' }, 'V'));
      svg.appendChild(svgEl('rect', { x: 132, y: 16, width: 76, height: 24, fill: '#fdfbf2' }));
      svg.appendChild(svgEl('polyline', { points: '132,28 142,16 154,40 166,16 178,40 190,16 202,40 208,28', fill: 'none', stroke: '#d64545', 'stroke-width': 2.6, class: 'ex-stroke' }));
      svg.appendChild(svgEl('text', { x: 170, y: 58, 'text-anchor': 'middle', 'font-size': 12, 'font-weight': 700, fill: '#d64545' }, 'Resistor (R)'));
      svg.appendChild(svgEl('text', { x: 170, y: 152, 'text-anchor': 'middle', 'font-size': 13, 'font-weight': 700, fill: '#12203b' }, 'Current I = V ÷ R'));
      return svg;
    }

    var items =
      step.visual && Array.isArray(step.visual.items) && step.visual.items.length >= 2
        ? step.visual.items.slice(0, 3)
        : [step.heading || 'Idea', step.highlight || 'Key point'];
    var gap = 300 / items.length;
    items.forEach(function (label, i) {
      var cx = 20 + gap * i + gap / 2;
      var bx = Math.max(8, cx - 48);
      var bw = Math.min(96, 332 - bx);
      var fill = i === items.length - 1 ? '#fff4c2' : '#e8f1fd';
      var stroke = i === items.length - 1 ? '#f59e0b' : '#0071e3';
      svg.appendChild(svgEl('rect', { x: bx, y: 44, width: bw, height: 64, rx: 14, fill: fill, stroke: stroke, 'stroke-width': 2.2, class: 'ex-stroke' }));
      svg.appendChild(svgEl('text', { x: bx + bw / 2, y: 80, 'text-anchor': 'middle', 'font-size': 11, 'font-weight': 700, fill: '#12203b' }, String(label).slice(0, 14)));
      if (i < items.length - 1) {
        var nx = 20 + gap * (i + 1) + gap / 2 - 48;
        svg.appendChild(svgEl('line', { x1: bx + bw + 3, y1: 76, x2: nx - 3, y2: 76, stroke: '#12203b', 'stroke-width': 2.2, class: 'ex-stroke' }));
        svg.appendChild(svgEl('polygon', { points: (nx - 3) + ',76 ' + (nx - 10) + ',71 ' + (nx - 10) + ',81', fill: '#12203b' }));
      }
    });
    return svg;
  }

  function fetchWikiPhoto(query) {
    var key = (query || '').trim().toLowerCase();
    if (!key) return Promise.resolve(null);
    if (Object.prototype.hasOwnProperty.call(state.photoCache, key)) {
      return Promise.resolve(state.photoCache[key]);
    }
    var url =
      'https://commons.wikimedia.org/w/api.php?origin=*&action=query&generator=search&gsrnamespace=6&gsrlimit=6&prop=imageinfo&iiprop=url|mime&iiurlwidth=640&format=json&gsrsearch=' +
      encodeURIComponent(query);
    return fetch(url)
      .then(function (r) {
        return r.ok ? r.json() : null;
      })
      .then(function (data) {
        var pages = data && data.query && data.query.pages ? Object.values(data.query.pages) : [];
        var pick = null;
        for (var i = 0; i < pages.length; i++) {
          var info = pages[i].imageinfo && pages[i].imageinfo[0];
          if (!info) continue;
          var mime = info.mime || '';
          if (mime !== 'image/jpeg' && mime !== 'image/png' && mime !== 'image/webp') continue;
          var imgUrl = info.thumburl || info.url;
          if (!imgUrl) continue;
          pick = { url: imgUrl, title: (pages[i].title || '').replace(/^File:/i, '').replace(/\.[^.]+$/, '') };
          break;
        }
        state.photoCache[key] = pick;
        return pick;
      })
      .catch(function () {
        state.photoCache[key] = null;
        return null;
      });
  }

  function cleanWikiQuery(raw) {
    return (raw || '')
      .replace(/[?!.,;:()]/g, ' ')
      .replace(/\b(why|how|what|when|where|do|does|did|is|are|the|a|an|not|it|in|of|to|for|with|and|on)\b/gi, ' ')
      .replace(/\s+/g, ' ')
      .trim();
  }

  function buildStepPhotoSlot(step, title) {
    var slot = el('div', { style: 'display:contents' });
    var primaryQ = cleanWikiQuery(step.heading + ' ' + title);
    var fallbackQ = cleanWikiQuery(title);
    fetchWikiPhoto(primaryQ)
      .then(function (photo) {
        return photo || (fallbackQ && fallbackQ !== primaryQ ? fetchWikiPhoto(fallbackQ) : null);
      })
      .then(function (photo) {
        if (!photo || !slot.parentNode) return;
        var fig = el('figure', { class: 'ex-photo-fig' }, [
          el('img', {
            src: photo.url,
            alt: step.heading || photo.title || 'Reference image',
            loading: 'lazy',
            referrerpolicy: 'no-referrer',
            onError: function () {
              if (fig.parentNode) fig.parentNode.removeChild(fig);
            },
          }),
          el('figcaption', { class: 'ex-photo-cap' }, [
            el('span', { text: photo.title.slice(0, 38) }),
            el('span', { text: 'Wikimedia Commons' }),
          ]),
        ]);
        slot.innerHTML = '';
        slot.appendChild(fig);
      });
    return slot;
  }

  /* ---------------- API Calls ---------------- */

  function requestExplanation(opts) {
    stopAutoPlay();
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
    state.reqToken = (state.reqToken || 0) + 1;
    var reqToken = state.reqToken;
    if (state.timeoutId) clearTimeout(state.timeoutId);
    // A lesson that never answers must not leave the screen on "Visualizing".
    state.timeoutId = setTimeout(function () {
      if (state.reqToken === reqToken && state.abortCtrl) state.abortCtrl.abort();
    }, 75000);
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
        if (state.timeoutId) clearTimeout(state.timeoutId);
        if (reqToken !== state.reqToken) return;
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
        state.phase = 'board';
        render();
        animateStepNode(0);
      })
      .catch(function (err) {
        if (state.timeoutId) clearTimeout(state.timeoutId);
        if (reqToken !== state.reqToken) return;
        if (err && err.name === 'AbortError') {
          state.phase = 'error';
          state.errorTitle = 'Gemma took too long to answer.';
          state.errorNext = 'Tap Try again in a moment.';
          render();
          return;
        }
        state.phase = 'error';
        state.errorTitle = 'Could not reach the explainer right now.';
        state.errorNext = 'Check your connection and tap Try again.';
        render();
      });
  }

  function turnStepIntoReel(step, idx) {
    stopAutoPlay();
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

  /* ---------------- Live Animation & Stepping ---------------- */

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
      stopAutoPlay();
      state.showCheck = true;
      renderWorld();
      focusNode(240, 1020, 380, 320);
      updateDock(false, 'Your turn!', state.explanation.check.question);
    }
  }

  function animateStepNode(idx) {
    if (!state.explanation) return;
    var step = state.explanation.steps[idx];
    if (!step) return;
    var slot = NODE_SLOTS[idx] || { x: 100, y: 140 + idx * 420 };
    focusNode(slot.x, slot.y, 350, 360);
    updateDock(true, 'Speaking...', step.say);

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
        }
      }, 24);
      state.beatTimers.push(boardInterval);
    }

    var wordSpans = state.dockEl ? state.dockEl.querySelectorAll('.ex-kword') : [];
    var finishLabel = idx === state.explanation.steps.length - 1 ? 'Quiz next!' : 'Keep going?';
    var voiceStarted = speakSynced(step.say, wordSpans, function () {
      updateDock(false, finishLabel, step.say, true);
    });

    if (!voiceStarted) {
      var wordIdx = 0;
      var wordInterval = setInterval(function () {
        if (wordIdx < wordSpans.length) {
          wordSpans[wordIdx].classList.add('on');
          wordIdx += 1;
        } else {
          clearInterval(wordInterval);
          updateDock(false, finishLabel, step.say, true);
        }
      }, 155);
      state.beatTimers.push(wordInterval);
    }
  }

  function toggleAutoWrite() {
    if (state.playing) {
      stopAutoPlay();
      updateDockControls();
      return;
    }
    state.playing = true;
    updateDockControls();
    state.playTimer = setInterval(function () {
      if (!state.explanation || state.phase !== 'board' || state.showCheck) {
        stopAutoPlay();
        updateDockControls();
        return;
      }
      writeNextOnBoard();
    }, 5200);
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
    if (playBtn) playBtn.textContent = state.playing ? 'Pause' : 'Auto';
    var voiceBtn = state.dockEl.querySelector('[data-act="voice"]');
    if (voiceBtn) voiceBtn.textContent = state.speakOn ? 'Voice On' : 'Voice';
    var nextBtn = state.dockEl.querySelector('[data-act="next"]');
    if (nextBtn) {
      if (state.showCheck) nextBtn.textContent = 'New topic';
      else if (state.revealedCount >= state.explanation.steps.length) nextBtn.textContent = 'Quiz';
      else nextBtn.textContent = 'Next step';
    }
  }

  /* ---------------- Render 2D Infinite Whiteboard World ---------------- */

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

    // Update top floating Today's Path HUD
    if (state.hudPathEl) {
      state.hudPathEl.innerHTML = '';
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
              } else {
                var targetSlot = NODE_SLOTS[i] || { x: 100, y: 120 + i * 380 };
                focusNode(targetSlot.x, targetSlot.y, 350, 360);
              }
            },
          })
        );
      });
    }

    state.worldEl.innerHTML = '';

    // 1. Curved SVG connector arrows sweeping between node OUTER edges (never over diagrams/text)
    var linksSvg = svgEl('svg', { class: 'ex-links-svg', viewBox: '0 0 1480 1480' });
    for (var l = 0; l < state.revealedCount - 1 && l < exp.steps.length - 1; l++) {
      var a = NODE_SLOTS[l] || { x: 100, y: 120 + l * 400 };
      var b = NODE_SLOTS[l + 1] || { x: 520, y: 160 + (l + 1) * 400 };
      var goingRight = b.x > a.x + 120;
      var goingLeft = b.x < a.x - 120;
      var x1, y1, x2, y2, cx1, cy1;
      if (goingRight) {
        x1 = a.x + 346;
        y1 = a.y + 84;
        x2 = b.x - 8;
        y2 = b.y + 84;
        cx1 = (x1 + x2) / 2;
        cy1 = Math.min(y1, y2) - 55;
      } else if (goingLeft) {
        x1 = a.x + 170;
        y1 = a.y + 390;
        x2 = b.x + 346;
        y2 = b.y + 42;
        cx1 = a.x + 120;
        cy1 = b.y + 20;
      } else {
        x1 = a.x + 170;
        y1 = a.y + 380;
        x2 = b.x + 170;
        y2 = b.y - 8;
        cx1 = x1 + 40;
        cy1 = (y1 + y2) / 2;
      }
      var color = LINK_COLORS[l % LINK_COLORS.length];
      linksSvg.appendChild(
        svgEl('path', {
          d: 'M ' + x1 + ' ' + y1 + ' Q ' + cx1 + ' ' + cy1 + ', ' + x2 + ' ' + y2,
          stroke: color,
          'stroke-dasharray': l % 2 === 1 ? '10 8' : '',
          class: 'ex-link-path',
        })
      );
    }
    if (state.showCheck && state.revealedCount > 0) {
      var lastSlot = NODE_SLOTS[Math.min(state.revealedCount - 1, NODE_SLOTS.length - 1)];
      linksSvg.appendChild(
        svgEl('path', {
          d: 'M ' + (lastSlot.x + 170) + ' ' + (lastSlot.y + 300) + ' Q ' + (lastSlot.x + 80) + ' 960, 420 1030',
          stroke: '#1e8e4e',
          class: 'ex-link-path',
        })
      );
    }
    state.worldEl.appendChild(linksSvg);

    // 2. Lesson title written directly onto top-left of the infinite whiteboard
    state.worldEl.appendChild(
      el('div', { class: 'ex-node-hero' }, [el('h2', { class: 'ex-wb-title', text: exp.title })])
    );

    // 3. Draw every revealed step at its 2D coordinate (NEVER erased!)
    for (var i = 0; i < state.revealedCount && i < exp.steps.length; i++) {
      (function (idx) {
        var step = exp.steps[idx];
        var slot = NODE_SLOTS[idx] || { x: 100, y: 120 + idx * 420 };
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
          buildTopicDiagram(step),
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

        children.push(buildStepPhotoSlot(step, exp.title));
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
              class: 'ex-node' + (state.selectedStep === idx ? ' selected' : ''),
              style: 'left:' + slot.x + 'px;top:' + slot.y + 'px',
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

    // 4. Quick check placed right on the infinite board
    if (state.showCheck && exp.check) {
      var checkNode = el('div', { class: 'ex-node', style: 'left:240px;top:1020px;width:360px' }, [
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
        text: 'One infinite pan-and-zoom whiteboard. Your tutor draws each idea across the board with diagrams, real photos, and arrows — drag anywhere or tap Fit all.',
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
        text: 'Start whiteboard lesson',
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
        state.isMock ? el('span', { class: 'ex-hud-mock', text: 'Demo replay (no Preview API key)' }) : null,
        el('span', { class: 'ex-pan-hint', text: 'Drag to pan · Pinch/+/− zoom' }),
        state.worldEl,
      ]);
      attachStagePan(state.stageEl);
      state.bodyEl.appendChild(state.stageEl);

      state.dockEl = el('div', { class: 'ex-dock' }, [
        el('div', { class: 'ex-dock-top' }, [
          el('div', { class: 'ex-dock-avatar' }, [buildTutorAvatar(true, 'Drawing...')]),
          el('div', { class: 'ex-karaoke' }),
        ]),
        el('div', { class: 'ex-dock-controls' }, [
          el('button', {
            type: 'button',
            'data-act': 'play',
            text: state.playing ? 'Pause' : 'Auto',
            onClick: toggleAutoWrite,
          }),
          el('button', {
            type: 'button',
            'data-act': 'voice',
            text: state.speakOn ? 'Voice On' : 'Voice',
            onClick: function () {
              state.speakOn = !state.speakOn;
              if (!state.speakOn) {
                stopSpeech();
                updateDock(false, 'Muted', null, true);
              } else {
                var cur = state.explanation.steps[Math.max(0, state.revealedCount - 1)];
                var spans = state.dockEl ? state.dockEl.querySelectorAll('.ex-kword') : [];
                if (cur) {
                  spans.forEach(function (s) {
                    s.classList.remove('on');
                  });
                  updateDock(true, 'Speaking...', cur.say);
                  speakSynced(cur.say, spans, function () {
                    updateDock(false, 'Keep going?', cur.say, true);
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
                stopAutoPlay();
                stopSpeech();
                clearBeatTimers();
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
          el('b', { text: 'Setting up your infinite whiteboard…' }),
          el('p', {
            class: 'ex-sub',
            text: 'Planning your spatial lesson map. If Gemma is busy, it retries automatically.',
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
    state.open = true;
    render();
  }

  function closeView() {
    stopAutoPlay();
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
        text: 'Type a topic or snap a page and watch it draw live across an infinite pan-and-zoom whiteboard. Turn any step into a reel.',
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
    buildOverlay();
    mountHomeEntry();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
