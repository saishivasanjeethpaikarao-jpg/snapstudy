(function () {
  'use strict';

  var QUICK_TOPICS = [
    'Why do seasons happen?',
    'How does photosynthesis work?',
    'What is Ohm law?',
  ];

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
    // On the continuous whiteboard, revealedCount = how many steps are drawn on the board (never erased!)
    revealedCount: 0,
    showCheck: false,
    selectedStep: -1,
    zoom: 1,
    playing: false,
    playTimer: null,
    beatTimers: [],
    speakOn: false,
    answered: null,
    errorTitle: '',
    errorNext: '',
    reelByStep: {}, // { [idx]: { status: 'loading'|'ready'|'error', reel, error } }
    photoCache: {}, // { [query]: { url, title } | null }
    viewEl: null,
    headEl: null,
    bodyEl: null,
    titleEl: null,
    counterEl: null,
    zoomPillEl: null,
    zoomValEl: null,
    boardViewportEl: null,
    boardSurfaceEl: null,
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

  function stopSpeech() {
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      try {
        window.speechSynthesis.cancel();
      } catch (e) {
        // ignore
      }
    }
  }

  function speakText(text) {
    if (!state.speakOn || !text) return;
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;
    stopSpeech();
    try {
      var u = new SpeechSynthesisUtterance(text);
      u.lang = state.language === 'hinglish' ? 'en-IN' : 'en-US';
      u.rate = 0.98;
      window.speechSynthesis.speak(u);
    } catch (e) {
      // ignore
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
    var ns = 'http://www.w3.org/2000/svg';
    var svg = document.createElementNS(ns, 'svg');
    svg.setAttribute('viewBox', '0 0 64 64');
    svg.setAttribute('width', '46');
    svg.setAttribute('height', '46');
    svg.setAttribute('aria-hidden', 'true');

    function shape(tag, attrs) {
      var n = document.createElementNS(ns, tag);
      Object.keys(attrs).forEach(function (k) {
        n.setAttribute(k, String(attrs[k]));
      });
      return n;
    }

    svg.appendChild(shape('path', { d: 'M14 62 Q32 46 50 62 Z', fill: '#0071e3' }));
    svg.appendChild(shape('circle', { cx: '32', cy: '29', r: '18', fill: '#1e293b' }));
    svg.appendChild(shape('circle', { cx: '32', cy: '31', r: '14', fill: '#f8d2b4' }));
    svg.appendChild(shape('path', { d: 'M18 27 Q24 14 38 16 Q46 18 46 27 Q36 21 18 27 Z', fill: '#1e293b' }));
    svg.appendChild(shape('circle', { cx: '24', cy: '34', r: '2.5', fill: '#f59e9e', opacity: '0.65' }));
    svg.appendChild(shape('circle', { cx: '40', cy: '34', r: '2.5', fill: '#f59e9e', opacity: '0.65' }));
    svg.appendChild(shape('ellipse', { cx: '27', cy: '30', rx: '2', ry: '2.4', fill: '#12203b', class: 'ex-eye' }));
    svg.appendChild(shape('ellipse', { cx: '37', cy: '30', rx: '2', ry: '2.4', fill: '#12203b', class: 'ex-eye' }));
    svg.appendChild(
      speaking
        ? shape('ellipse', { cx: '32', cy: '38', rx: '3.6', ry: '2.5', fill: '#12203b', class: 'ex-mouth' })
        : shape('path', { d: 'M27 37 Q32 41 37 37', fill: 'none', stroke: '#12203b', 'stroke-width': '2', 'stroke-linecap': 'round' })
    );

    return el('div', { class: 'ex-avatar-wrap' + (speaking ? ' speaking' : '') }, [
      bubbleText ? el('span', { class: 'ex-avatar-bubble', text: bubbleText }) : null,
      el('div', { class: 'ex-avatar-ring' }, [el('div', { class: 'ex-avatar-inner' }, [svg])]),
    ]);
  }

  function buildHandCircle(label) {
    var ns = 'http://www.w3.org/2000/svg';
    var svg = document.createElementNS(ns, 'svg');
    svg.setAttribute('viewBox', '0 0 220 76');
    svg.setAttribute('preserveAspectRatio', 'none');
    svg.setAttribute('class', 'ex-circle-svg');
    svg.setAttribute('aria-hidden', 'true');
    var path = document.createElementNS(ns, 'path');
    path.setAttribute('d', 'M10 39 C8 8, 212 6, 212 38 C212 70, 10 70, 10 37');
    svg.appendChild(path);

    return el('div', { class: 'ex-vis-keyword' }, [
      el('span', { class: 'ex-circle-wrap' }, [svg, el('span', { text: label })]),
    ]);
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

  function buildTopicDiagram(step) {
    var hay = ((step.heading || '') + ' ' + (step.board || '') + ' ' + (step.say || '') + ' ' + (state.topic || '')).toLowerCase();
    var svg = svgEl('svg', { viewBox: '0 0 340 165', class: 'ex-diagram-svg', 'aria-label': step.heading || 'Diagram' });

    // 1. Torchlight / straight vs slanted beam diagram
    if (/torch|lamp|beam|slant|angle|concentrat/.test(hay)) {
      // Left: straight down beam
      svg.appendChild(svgEl('rect', { x: 64, y: 12, width: 22, height: 34, rx: 4, fill: '#12203b' }));
      svg.appendChild(svgEl('polygon', { points: '66,46 84,46 102,130 48,130', fill: '#ffd84d', opacity: '0.45' }));
      svg.appendChild(svgEl('ellipse', { cx: 75, cy: 132, rx: 28, ry: 9, fill: '#ef4444', opacity: '0.45', stroke: '#d64545', 'stroke-width': 2 }));
      svg.appendChild(svgEl('text', { x: 75, y: 156, 'text-anchor': 'middle', 'font-size': 12, 'font-weight': 700, fill: '#12203b' }, 'Straight: hot spot'));
      // Divider
      svg.appendChild(svgEl('line', { x1: 168, y1: 18, x2: 168, y2: 150, stroke: '#cbd5e1', 'stroke-dasharray': '4 4', 'stroke-width': 1.5 }));
      // Right: slanted beam
      svg.appendChild(svgEl('g', { transform: 'rotate(-36 226 32)' }, []));
      var tilted = svgEl('rect', { x: 206, y: 14, width: 22, height: 34, rx: 4, fill: '#12203b', transform: 'rotate(-36 217 31)' });
      svg.appendChild(tilted);
      svg.appendChild(svgEl('polygon', { points: '222,42 238,31 322,128 202,128', fill: '#ffd84d', opacity: '0.32' }));
      svg.appendChild(svgEl('ellipse', { cx: 262, cy: 132, rx: 58, ry: 10, fill: '#60a5fa', opacity: '0.32', stroke: '#0071e3', 'stroke-width': 2 }));
      svg.appendChild(svgEl('text', { x: 260, y: 156, 'text-anchor': 'middle', 'font-size': 12, 'font-weight': 700, fill: '#12203b' }, 'Slanted: spreads wide'));
      return svg;
    }

    // 2. Earth tilt / seasons / sun rays diagram
    if (/season|tilt|earth|june|december|sun|orbit|hemisphere/.test(hay)) {
      svg.setAttribute('viewBox', '0 0 340 176');
      // Sun on left
      svg.appendChild(svgEl('circle', { cx: 52, cy: 82, r: 28, fill: '#ffd84d', stroke: '#f59e0b', 'stroke-width': 2.5 }));
      svg.appendChild(svgEl('text', { x: 52, y: 87, 'text-anchor': 'middle', 'font-size': 12, 'font-weight': 700, fill: '#7a5200' }, 'Sun'));
      // Rays
      [54, 72, 90, 108].forEach(function (y) {
        svg.appendChild(svgEl('line', { x1: 88, y1: y, x2: 192, y2: y, stroke: '#f59e0b', 'stroke-width': 2.4, 'stroke-linecap': 'round', class: 'ex-stroke' }));
      });
      // Tilted Earth
      svg.appendChild(svgEl('circle', { cx: 244, cy: 82, r: 42, fill: '#dbeafe', stroke: '#0071e3', 'stroke-width': 2.5, class: 'ex-stroke' }));
      // Equator tilted
      svg.appendChild(svgEl('line', { x1: 206, y1: 98, x2: 282, y2: 66, stroke: '#1e8e4e', 'stroke-width': 2, 'stroke-dasharray': '4 3' }));
      // 23.5 deg axis
      svg.appendChild(svgEl('line', { x1: 224, y1: 26, x2: 264, y2: 136, stroke: '#d64545', 'stroke-width': 2.6, 'stroke-linecap': 'round', class: 'ex-stroke' }));
      svg.appendChild(svgEl('text', { x: 248, y: 21, 'text-anchor': 'start', 'font-size': 11, 'font-weight': 700, fill: '#d64545' }, 'N (23.5° tilt)'));
      svg.appendChild(svgEl('text', { x: 240, y: 164, 'text-anchor': 'middle', 'font-size': 12, 'font-weight': 700, fill: '#12203b' }, 'Direct rays hit the tilted half'));
      return svg;
    }

    // 3. Photosynthesis / leaf / plant diagram
    if (/photo|leaf|chlorophyll|stomata|glucose|plant/.test(hay)) {
      svg.appendChild(svgEl('circle', { cx: 48, cy: 36, r: 18, fill: '#ffd84d', stroke: '#f59e0b', 'stroke-width': 2 }));
      svg.appendChild(svgEl('line', { x1: 68, y1: 44, x2: 122, y2: 70, stroke: '#f59e0b', 'stroke-width': 2.5, class: 'ex-stroke' }));
      svg.appendChild(svgEl('path', { d: 'M115 95 C135 45, 210 42, 238 88 C210 132, 135 130, 115 95 Z', fill: '#bbf7d0', stroke: '#1e8e4e', 'stroke-width': 2.5, class: 'ex-stroke' }));
      svg.appendChild(svgEl('line', { x1: 116, y1: 94, x2: 224, y2: 89, stroke: '#166534', 'stroke-width': 1.8 }));
      svg.appendChild(svgEl('text', { x: 174, y: 94, 'text-anchor': 'middle', 'font-size': 12, 'font-weight': 700, fill: '#14532d' }, 'Chlorophyll'));
      svg.appendChild(svgEl('text', { x: 18, y: 110, 'font-size': 12, 'font-weight': 700, fill: '#0071e3' }, 'H₂O + CO₂ →'));
      svg.appendChild(svgEl('text', { x: 244, y: 92, 'font-size': 12, 'font-weight': 700, fill: '#d64545' }, '→ O₂ + Glucose'));
      svg.appendChild(svgEl('text', { x: 170, y: 152, 'text-anchor': 'middle', 'font-size': 11.5, 'font-weight': 600, fill: '#48566e' }, 'Light energy turns water and CO₂ into food'));
      return svg;
    }

    // 4. Ohm's law / electric circuit diagram
    if (/ohm|circuit|volt|current|resist|amp/.test(hay)) {
      svg.appendChild(svgEl('rect', { x: 64, y: 28, width: 212, height: 96, rx: 10, fill: 'none', stroke: '#12203b', 'stroke-width': 2.6, class: 'ex-stroke' }));
      // Battery on left
      svg.appendChild(svgEl('rect', { x: 52, y: 60, width: 24, height: 32, fill: '#fff' }));
      svg.appendChild(svgEl('line', { x1: 50, y1: 68, x2: 78, y2: 68, stroke: '#0071e3', 'stroke-width': 3 }));
      svg.appendChild(svgEl('line', { x1: 56, y1: 82, x2: 72, y2: 82, stroke: '#0071e3', 'stroke-width': 3 }));
      svg.appendChild(svgEl('text', { x: 26, y: 80, 'font-size': 13, 'font-weight': 700, fill: '#0071e3' }, 'V'));
      // Resistor on top
      svg.appendChild(svgEl('rect', { x: 132, y: 16, width: 76, height: 24, fill: '#fff' }));
      svg.appendChild(svgEl('polyline', { points: '132,28 142,16 154,40 166,16 178,40 190,16 202,40 208,28', fill: 'none', stroke: '#d64545', 'stroke-width': 2.6, class: 'ex-stroke' }));
      svg.appendChild(svgEl('text', { x: 170, y: 58, 'text-anchor': 'middle', 'font-size': 12, 'font-weight': 700, fill: '#d64545' }, 'Resistor (R)'));
      svg.appendChild(svgEl('text', { x: 170, y: 148, 'text-anchor': 'middle', 'font-size': 13, 'font-weight': 700, fill: '#12203b' }, 'Current I = V ÷ R'));
      return svg;
    }

    // 5. Generic concept sketch (drawn nodes + arrows for ANY topic!)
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

  function buildStepPhotoSlot(step, title) {
    var slot = el('div', { style: 'display:contents' });
    var q = [step.heading, title].filter(Boolean).join(' ');
    fetchWikiPhoto(q).then(function (photo) {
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
          el('span', { text: photo.title.slice(0, 42) }),
          el('span', { text: 'Wikimedia Commons' }),
        ]),
      ]);
      slot.innerHTML = '';
      slot.appendChild(fig);
    });
    return slot;
  }

  function renderVisual(vis, step) {
    var wrap = el('div', { class: 'ex-vis' });
    if (step) {
      wrap.appendChild(buildTopicDiagram(step));
    }
    if (!vis) return wrap;
    if (vis.type === 'process' && Array.isArray(vis.items)) {
      var flow = el('div', { class: 'ex-vis-list' });
      vis.items.forEach(function (item, i) {
        if (i > 0) flow.appendChild(el('div', { class: 'ex-vis-arrow', text: '↓' }));
        flow.appendChild(
          el('div', { class: 'ex-vis-item' }, [
            el('span', { class: 'ex-vis-badge', text: String(i + 1) }),
            el('span', { text: item }),
          ])
        );
      });
      wrap.appendChild(flow);
      return wrap;
    }
    if (vis.type === 'list' && Array.isArray(vis.items)) {
      var list = el('div', { class: 'ex-vis-list' });
      vis.items.forEach(function (item) {
        list.appendChild(
          el('div', { class: 'ex-vis-item' }, [
            el('span', { class: 'ex-vis-badge', text: '•' }),
            el('span', { text: item }),
          ])
        );
      });
      wrap.appendChild(list);
      return wrap;
    }
    if (vis.type === 'comparison') {
      wrap.appendChild(
        el('div', { class: 'ex-vis-comp' }, [
          el('div', { class: 'ex-vis-col' }, [
            el('strong', { text: vis.a || 'Before' }),
            el('div', { text: (vis.left || []).join(' · ') }),
          ]),
          el('div', { class: 'ex-vis-col alt' }, [
            el('strong', { text: vis.b || 'After' }),
            el('div', { text: (vis.right || []).join(' · ') }),
          ]),
        ])
      );
      return wrap;
    }
    if (vis.type === 'formula') {
      wrap.appendChild(el('div', { class: 'ex-vis-formula', text: vis.formula || '' }));
      if (vis.note) wrap.appendChild(el('div', { class: 'ex-vis-note', text: vis.note }));
      return wrap;
    }
    if (vis.type === 'equation' && Array.isArray(vis.steps)) {
      var eq = el('div', { class: 'ex-vis-list' });
      vis.steps.forEach(function (s, i) {
        eq.appendChild(
          el('div', { class: 'ex-vis-item' }, [
            el('span', { class: 'ex-vis-badge', text: String(i + 1) }),
            el('span', { style: 'font-family:ui-monospace,Menlo,monospace', text: s }),
          ])
        );
      });
      wrap.appendChild(eq);
      if (vis.note) wrap.appendChild(el('div', { class: 'ex-vis-note', text: vis.note }));
      return wrap;
    }
    wrap.appendChild(buildHandCircle(vis.keyword || 'Key idea'));
    return wrap;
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

  function applyZoom(next) {
    state.zoom = Math.max(0.55, Math.min(1.3, Math.round(next * 100) / 100));
    if (state.boardViewportEl) {
      state.boardViewportEl.style.overflowX = state.zoom <= 1 ? 'hidden' : 'auto';
    }
    if (state.boardSurfaceEl) {
      state.boardSurfaceEl.style.transform = 'scale(' + state.zoom + ')';
      state.boardSurfaceEl.style.width = state.zoom < 1 ? (100 / state.zoom).toFixed(2) + '%' : '100%';
    }
    if (state.zoomValEl) state.zoomValEl.textContent = Math.round(state.zoom * 100) + '%';
  }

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
        state.zoom = 1;
        state.phase = 'board';
        render();
        // Start auto-writing step 1 on the board!
        animateActiveSection(0);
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
    stopAutoPlay();
    state.reelByStep[idx] = { status: 'loading', reel: null, error: '' };
    renderBoardOnly();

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
          renderBoardOnly();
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
        renderBoardOnly();
      })
      .catch(function () {
        state.reelByStep[idx] = {
          status: 'error',
          reel: null,
          error: 'Could not reach /api/generate right now.',
        };
        renderBoardOnly();
      });
  }

  function writeNextOnBoard() {
    if (!state.explanation) return;
    clearBeatTimers();
    stopSpeech();
    var total = state.explanation.steps.length;
    if (state.revealedCount < total) {
      state.revealedCount += 1;
      renderBoardOnly();
      animateActiveSection(state.revealedCount - 1);
    } else if (!state.showCheck) {
      stopAutoPlay();
      state.showCheck = true;
      renderBoardOnly();
      updateDock(false, 'Your turn!', state.explanation.check.question);
      var checkEl = document.getElementById('exCheckSection');
      if (checkEl && checkEl.scrollIntoView) {
        checkEl.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }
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
      if (!state.explanation || state.phase !== 'board') {
        stopAutoPlay();
        return;
      }
      if (state.showCheck) {
        stopAutoPlay();
        updateDockControls();
        return;
      }
      writeNextOnBoard();
    }, 4800);
  }

  function animateActiveSection(idx) {
    if (!state.explanation) return;
    var step = state.explanation.steps[idx];
    if (!step) return;

    var secEl = document.getElementById('exStepSection-' + idx);
    if (secEl && secEl.scrollIntoView) {
      secEl.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }

    speakText(step.say);
    updateDock(true, 'Drawing...', step.say);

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
    var wordIdx = 0;
    var wordInterval = setInterval(function () {
      if (wordIdx < wordSpans.length) {
        wordSpans[wordIdx].classList.add('on');
        wordIdx += 1;
      } else {
        clearInterval(wordInterval);
        updateDock(
          false,
          idx === state.explanation.steps.length - 1 ? 'Check next!' : 'Keep going?',
          step.say,
          true
        );
      }
    }, 155);
    state.beatTimers.push(wordInterval);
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
          karaoke.appendChild(
            el('span', { class: 'ex-kword', text: (i > 0 ? ' ' : '') + w })
          );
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
    var nextBtn = state.dockEl.querySelector('[data-act="next"]');
    if (nextBtn) {
      if (state.showCheck) {
        nextBtn.textContent = 'New topic';
      } else if (state.revealedCount >= state.explanation.steps.length) {
        nextBtn.textContent = 'Add quiz';
      } else {
        nextBtn.textContent = 'Next step';
      }
    }
    var voiceBtn = state.dockEl.querySelector('[data-act="voice"]');
    if (voiceBtn) voiceBtn.textContent = state.speakOn ? 'Voice On' : 'Voice Off';
  }

  function renderReelBox(step, idx) {
    var entry = state.reelByStep[idx];
    if (!entry) return null;
    if (entry.status === 'loading') {
      return el('div', { class: 'ex-reel-box' }, [
        el('h4', { text: 'Turning this step into a reel…' }),
      ]);
    }
    if (entry.status === 'error') {
      return el('div', { class: 'ex-reel-box' }, [
        el('h4', { text: 'Could not make the reel' }),
        el('div', { style: 'font-size:12.5px;color:#ffd84d', text: entry.error }),
        el('button', {
          type: 'button',
          class: 'ex-secondary',
          text: 'Try again',
          onClick: function () {
            turnStepIntoReel(step, idx);
          },
        }),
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
          renderBoardOnly();
        },
      })
    );
    return box;
  }

  function renderBoardOnly() {
    if (!state.boardSurfaceEl || !state.explanation) return;
    var exp = state.explanation;
    state.counterEl.textContent =
      Math.min(state.revealedCount, exp.steps.length) + ' / ' + exp.steps.length;

    state.boardSurfaceEl.innerHTML = '';

    // 1. Hero title written right on the unlimited dot-grid sheet
    state.boardSurfaceEl.appendChild(
      el('div', { class: 'ex-wb-hero' }, [
        el('h2', { class: 'ex-wb-title', text: exp.title }),
        state.isMock
          ? el('span', { class: 'ex-mock-badge', text: 'Demo replay (no API key configured)' })
          : null,
      ])
    );

    // 2. Persistent Today's Path agenda (checkmarks fill in as steps are drawn!)
    var agendaList = el('div', { class: 'ex-agenda-list' });
    exp.steps.forEach(function (s, i) {
      var drawn = i < state.revealedCount;
      var active = i === state.revealedCount - 1 && !state.showCheck;
      agendaList.appendChild(
        el('button', {
          type: 'button',
          class: 'ex-path-item' + (active ? ' on' : drawn ? ' done' : ''),
          text: (drawn && !active ? '✓ ' : String(i + 1) + '. ') + s.heading,
          onClick: function () {
            if (i >= state.revealedCount) {
              state.revealedCount = i + 1;
              renderBoardOnly();
              animateActiveSection(i);
            } else {
              var target = document.getElementById('exStepSection-' + i);
              if (target && target.scrollIntoView) {
                target.scrollIntoView({ behavior: 'smooth', block: 'center' });
              }
            }
          },
        })
      );
    });
    state.boardSurfaceEl.appendChild(
      el('div', { class: 'ex-agenda' }, [
        el('span', { class: 'ex-agenda-label', text: "Today's path" }),
        agendaList,
      ])
    );

    // 3. Every revealed step STAYS ON THE BOARD (nothing erased!)
    for (var i = 0; i < state.revealedCount && i < exp.steps.length; i++) {
      (function (idx) {
        var step = exp.steps[idx];
        var isNewest = idx === state.revealedCount - 1 && !state.showCheck;
        var isSelected = state.selectedStep === idx;

        if (idx > 0) {
          state.boardSurfaceEl.appendChild(
            el('div', { class: 'ex-board-connector', text: '↓', 'aria-hidden': 'true' })
          );
        }

        var boardResult = highlightSentence(step.board, step.highlight);
        var lineNode = isNewest
          ? el('p', { id: 'exLiveLine-' + idx, class: 'ex-board-line' }, [
              el('span', { id: 'exTyped-' + idx, text: '' }),
              el('span', { class: 'ex-pencil', text: '✏️', 'aria-hidden': 'true' }),
            ])
          : boardResult.node;

        var sec = el(
          'article',
          {
            id: 'exStepSection-' + idx,
            class:
              'ex-wb-section' +
              (isNewest ? ' active' : ' checked') +
              (isSelected ? ' selected' : ''),
            onClick: function (ev) {
              if (ev.target && ev.target.closest('button')) return;
              state.selectedStep = state.selectedStep === idx ? -1 : idx;
              renderBoardOnly();
            },
          },
          [
            el('span', { class: 'ex-wb-step-tag', text: 'Step ' + (idx + 1) }),
            el('h3', { class: 'ex-step-heading', text: step.heading }),
            lineNode,
            boardResult.extraHighlight
              ? el('span', { class: 'ex-takeaway-pill', text: boardResult.extraHighlight })
              : null,
            renderVisual(step.visual, step),
            buildStepPhotoSlot(step, exp.title),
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
            ]),
            renderReelBox(step, idx),
          ]
        );
        state.boardSurfaceEl.appendChild(sec);
      })(i);
    }

    // 4. Final Quick Check written straight onto the same board!
    if (state.showCheck && exp.check) {
      state.boardSurfaceEl.appendChild(
        el('div', { class: 'ex-board-connector', text: '↓', 'aria-hidden': 'true' })
      );
      var checkSec = el('article', { id: 'exCheckSection', class: 'ex-wb-section active' }, [
        el('span', { class: 'ex-wb-step-tag', text: 'Quick check' }),
        el('h3', { class: 'ex-step-heading', text: exp.check.question }),
      ]);
      exp.check.options.forEach(function (opt, oi) {
        var cls = 'ex-opt';
        if (state.answered !== null) {
          if (oi === exp.check.answerIndex) cls += ' ok';
          else if (oi === state.answered) cls += ' no';
        }
        checkSec.appendChild(
          el('button', {
            type: 'button',
            class: cls,
            disabled: state.answered !== null ? 'disabled' : null,
            text: opt,
            onClick: function () {
              state.answered = oi;
              renderBoardOnly();
              var right = oi === exp.check.answerIndex;
              updateDock(
                false,
                right ? 'Nice!' : 'Good try!',
                exp.check.explanation,
                true
              );
            },
          })
        );
      });
      if (state.answered !== null) {
        var isRight = state.answered === exp.check.answerIndex;
        checkSec.appendChild(
          el(
            'div',
            {
              class: 'ex-alert',
              style: isRight ? 'background:#e9f8ef;color:#0d5b2f;border-color:#1e8e4e33' : '',
            },
            [
              el('b', { text: isRight ? 'Got it!' : 'Not quite.' }),
              el('span', { text: exp.check.explanation }),
            ]
          )
        );
      }
      state.boardSurfaceEl.appendChild(checkSec);
    }

    applyZoom(state.zoom);
  }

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
        text: 'One big whiteboard that keeps growing as your tutor draws each step live — zoom, scroll back, or turn any step into a reel.',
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

    if (isBoard) {
      state.titleEl.textContent = state.explanation.title;
      state.boardSurfaceEl = el('div', { class: 'ex-board-surface' });
      state.boardViewportEl = el('div', { class: 'ex-board-viewport' }, [state.boardSurfaceEl]);
      state.bodyEl.appendChild(state.boardViewportEl);

      // Persistent sticky bottom dock (avatar + karaoke captions + live controls)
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
            text: state.speakOn ? 'Voice On' : 'Voice Off',
            onClick: function () {
              state.speakOn = !state.speakOn;
              if (!state.speakOn) stopSpeech();
              else {
                var cur = state.explanation.steps[Math.max(0, state.revealedCount - 1)];
                if (cur) speakText(cur.say);
              }
              updateDockControls();
            },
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
      renderBoardOnly();
      return;
    }

    state.titleEl.textContent = 'Explain it live';
    state.counterEl.textContent = '';

    var wrap = el('div', { class: 'ex-compose-wrap' });
    if (state.phase === 'loading') {
      wrap.appendChild(
        el('div', { class: 'ex-loading' }, [
          buildTutorAvatar(true, 'Visualizing...'),
          el('b', { text: 'Setting up your whiteboard…' }),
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
    state.counterEl = el('div', { class: 'ex-counter', text: '' });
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
            applyZoom(state.zoom - 0.15);
          },
        }),
        state.zoomValEl,
        el('button', {
          type: 'button',
          'aria-label': 'Zoom in',
          text: '+',
          onClick: function () {
            applyZoom(state.zoom + 0.15);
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
      state.zoomPillEl,
      state.counterEl,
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
        text: 'Type a topic or snap a page and watch it draw live on one big zoomable whiteboard. Turn any step into a reel.',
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
