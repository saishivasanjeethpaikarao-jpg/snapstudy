(function () {
  'use strict';

  var QUICK_TOPICS = [
    'Why do seasons happen?',
    'How does photosynthesis work?',
    'What is Ohm law?',
  ];

  var state = {
    open: false,
    phase: 'compose', // compose | loading | board | check | error
    topic: '',
    language: 'en',
    imageBase64: '',
    imageMime: '',
    imageName: '',
    imagePreviewUrl: '',
    explanation: null,
    isMock: false,
    stepIndex: 0,
    playing: false,
    playTimer: null,
    speakOn: false,
    answered: null,
    errorTitle: '',
    errorNext: '',
    stepReelState: 'idle', // idle | loading | ready | error
    stepReel: null,
    stepReelError: '',
    touchStartX: 0,
    viewEl: null,
    bodyEl: null,
    titleEl: null,
    counterEl: null,
    abortCtrl: null,
    beatTimers: [],
    isSpeaking: false,
    visitedSteps: {},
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
    if (state.beatTimers && state.beatTimers.length) {
      state.beatTimers.forEach(function (id) {
        clearInterval(id);
        clearTimeout(id);
      });
      state.beatTimers = [];
    }
    state.isSpeaking = false;
  }

  function stopAutoPlay() {
    state.playing = false;
    clearBeatTimers();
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
        // ignore speech cancel errors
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
      // ignore speech errors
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
          var ctx = canvas.getContext('2d');
          ctx.drawImage(img, 0, 0, w, h);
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
    svg.setAttribute('width', '50');
    svg.setAttribute('height', '50');
    svg.setAttribute('aria-hidden', 'true');

    function shape(tag, attrs) {
      var n = document.createElementNS(ns, tag);
      Object.keys(attrs).forEach(function (k) {
        n.setAttribute(k, String(attrs[k]));
      });
      return n;
    }

    // Soft shoulders
    svg.appendChild(shape('path', { d: 'M14 62 Q32 46 50 62 Z', fill: '#0071e3' }));
    // Hair back
    svg.appendChild(shape('circle', { cx: '32', cy: '29', r: '18', fill: '#1e293b' }));
    // Face
    svg.appendChild(shape('circle', { cx: '32', cy: '31', r: '14', fill: '#f8d2b4' }));
    // Hair fringe
    svg.appendChild(shape('path', { d: 'M18 27 Q24 14 38 16 Q46 18 46 27 Q36 21 18 27 Z', fill: '#1e293b' }));
    // Cheeks
    svg.appendChild(shape('circle', { cx: '24', cy: '34', r: '2.5', fill: '#f59e9e', opacity: '0.65' }));
    svg.appendChild(shape('circle', { cx: '40', cy: '34', r: '2.5', fill: '#f59e9e', opacity: '0.65' }));
    // Blinking eyes
    var le = shape('ellipse', { cx: '27', cy: '30', rx: '2', ry: '2.4', fill: '#12203b', class: 'ex-eye' });
    var re = shape('ellipse', { cx: '37', cy: '30', rx: '2', ry: '2.4', fill: '#12203b', class: 'ex-eye' });
    svg.appendChild(le);
    svg.appendChild(re);
    // Mouth (animates when speaking)
    var mouth = speaking
      ? shape('ellipse', { cx: '32', cy: '38', rx: '3.6', ry: '2.6', fill: '#12203b', class: 'ex-mouth' })
      : shape('path', { d: 'M27 37 Q32 41 37 37', fill: 'none', stroke: '#12203b', 'stroke-width': '2', 'stroke-linecap': 'round' });
    svg.appendChild(mouth);

    var wrap = el('div', { class: 'ex-avatar-wrap' + (speaking ? ' speaking' : '') }, [
      bubbleText ? el('span', { class: 'ex-avatar-bubble', text: bubbleText }) : null,
      el('div', { class: 'ex-avatar-ring' }, [el('div', { class: 'ex-avatar-inner' }, [svg])]),
    ]);
    return wrap;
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
      el('span', { class: 'ex-circle-wrap' }, [
        svg,
        el('span', { text: label }),
      ]),
    ]);
  }

  function renderVisual(vis) {
    var wrap = el('div', { class: 'ex-vis' });
    if (!vis) {
      wrap.appendChild(el('div', { class: 'ex-vis-keyword', text: 'Key idea' }));
      return wrap;
    }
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
      var comp = el('div', { class: 'ex-vis-comp' }, [
        el('div', { class: 'ex-vis-col' }, [
          el('strong', { text: vis.a || 'Before' }),
          el('div', { text: (vis.left || []).join(' · ') }),
        ]),
        el('div', { class: 'ex-vis-col alt' }, [
          el('strong', { text: vis.b || 'After' }),
          el('div', { text: (vis.right || []).join(' · ') }),
        ]),
      ]);
      wrap.appendChild(comp);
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

  function requestExplanation(opts) {
    stopAutoPlay();
    stopSpeech();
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
    state.stepReelState = 'idle';
    state.stepReel = null;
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
        return res.json().catch(function () {
          return {};
        }).then(function (data) {
          return { ok: res.ok, status: res.status, data: data };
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
        state.stepIndex = 0;
        state.visitedSteps = { 0: true };
        state.answered = null;
        state.phase = 'board';
        render();
        var first = state.explanation.steps[0];
        if (first) speakText(first.say);
      })
      .catch(function (err) {
        if (err && err.name === 'AbortError') return;
        state.phase = 'error';
        state.errorTitle = 'Could not reach the explainer right now.';
        state.errorNext = 'Check your connection and tap Try again.';
        render();
      });
  }

  function turnStepIntoReel(step) {
    stopAutoPlay();
    state.stepReelState = 'loading';
    state.stepReel = null;
    state.stepReelError = '';
    render();

    var text = [step.heading, step.board, step.say].filter(Boolean).join('. ');
    fetch('/api/generate', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ mode: 'reel', text: text }),
    })
      .then(function (res) {
        return res.json().catch(function () {
          return {};
        }).then(function (data) {
          return { ok: res.ok, data: data };
        });
      })
      .then(function (result) {
        if (!result.ok || (!result.data.reel && !result.data.cards)) {
          state.stepReelState = 'error';
          state.stepReelError =
            (result.data && result.data.message) || 'Gemma is busy right now. Tap Try again.';
          render();
          return;
        }
        state.stepReelState = 'ready';
        state.stepReel = result.data.reel || {
          title: step.heading,
          cards: result.data.cards || [],
          quiz: result.data.quiz || [],
        };
        render();
      })
      .catch(function () {
        state.stepReelState = 'error';
        state.stepReelError = 'Could not reach /api/generate right now.';
        render();
      });
  }

  function goStep(nextIdx) {
    if (!state.explanation) return;
    stopSpeech();
    clearBeatTimers();
    var total = state.explanation.steps.length;
    state.stepReelState = 'idle';
    state.stepReel = null;
    if (nextIdx < 0) nextIdx = 0;
    if (nextIdx >= total) {
      stopAutoPlay();
      state.phase = 'check';
      render();
      return;
    }
    state.stepIndex = nextIdx;
    state.visitedSteps[nextIdx] = true;
    render();
    speakText(state.explanation.steps[nextIdx].say);
  }

  function togglePlay() {
    if (state.playing) {
      stopAutoPlay();
      render();
      return;
    }
    state.playing = true;
    render();
    state.playTimer = setInterval(function () {
      if (!state.explanation || state.phase !== 'board') {
        stopAutoPlay();
        return;
      }
      if (state.stepIndex + 1 >= state.explanation.steps.length) {
        stopAutoPlay();
        state.phase = 'check';
        render();
      } else {
        goStep(state.stepIndex + 1);
      }
    }, 5200);
  }

  function clearImage() {
    if (state.imagePreviewUrl) {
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

  function renderCompose() {
    var input = el('textarea', {
      class: 'ex-textarea',
      placeholder: "Type a topic or question (e.g., Why do seasons happen?)",
      'aria-label': 'Topic or question',
    });
    input.value = state.topic;
    input.addEventListener('input', function () {
      state.topic = input.value;
    });

    var fileIn = el('input', {
      type: 'file',
      accept: 'image/*',
      hidden: 'hidden',
    });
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

    var langEn = el('button', {
      type: 'button',
      class: state.language === 'en' ? 'on' : '',
      text: 'English',
      onClick: function () {
        state.language = 'en';
        render();
      },
    });
    var langHi = el('button', {
      type: 'button',
      class: state.language === 'hinglish' ? 'on' : '',
      text: 'Hinglish',
      onClick: function () {
        state.language = 'hinglish';
        render();
      },
    });

    var card = el('div', { class: 'ex-composer' }, [
      el('h2', { text: 'Explain it live' }),
      el('p', {
        class: 'ex-sub',
        text: 'Type a topic or snap a page. Gemma breaks it into short whiteboard steps, one idea at a time.',
      }),
      input,
      el('div', { class: 'ex-row' }, [
        el('label', { class: 'ex-attach' }, ['Attach photo', fileIn]),
        el('div', { class: 'ex-lang', role: 'group', 'aria-label': 'Language' }, [langEn, langHi]),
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
        text: 'Explain it',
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

    state.bodyEl.appendChild(card);
    state.bodyEl.appendChild(chips);
  }

  function renderLoading() {
    state.bodyEl.appendChild(
      el('div', { class: 'ex-loading' }, [
        buildTutorAvatar(true, 'Visualizing...'),
        el('b', { text: 'Gemma is drawing your lesson…' }),
        el('p', {
          class: 'ex-sub',
          text: 'Breaking it into short whiteboard steps. If busy, it retries automatically.',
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
  }

  function renderError() {
    state.bodyEl.appendChild(
      el('div', { class: 'ex-alert', role: 'alert' }, [
        el('b', { text: state.errorTitle || 'Gemma is busy right now.' }),
        el('span', { text: state.errorNext || 'Tap Try again in a moment.' }),
        el('div', { class: 'ex-row' }, [
          el('button', {
            type: 'button',
            class: 'ex-primary',
            style: 'width:auto;padding:0 18px',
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
  }

  function renderStepReelBox(step) {
    if (state.stepReelState === 'idle') return null;
    if (state.stepReelState === 'loading') {
      return el('div', { class: 'ex-reel-box' }, [
        el('h3', { text: 'Turning this step into a reel…' }),
      ]);
    }
    if (state.stepReelState === 'error') {
      return el('div', { class: 'ex-reel-box' }, [
        el('h3', { text: 'Could not make the reel' }),
        el('div', { style: 'font-size:13px;color:#ffd84d', text: state.stepReelError }),
        el('button', {
          type: 'button',
          class: 'ex-secondary',
          text: 'Try again',
          onClick: function () {
            turnStepIntoReel(step);
          },
        }),
      ]);
    }
    var box = el('div', { class: 'ex-reel-box' }, [
      el('h3', { text: state.stepReel.title || step.heading }),
    ]);
    (state.stepReel.cards || []).forEach(function (c, i) {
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
        text: 'Close reel',
        onClick: function () {
          state.stepReelState = 'idle';
          state.stepReel = null;
          render();
        },
      })
    );
    return box;
  }

  function renderBoard() {
    clearBeatTimers();
    var exp = state.explanation;
    var step = exp.steps[state.stepIndex];
    state.visitedSteps[state.stepIndex] = true;

    // Compact "Today's Path" trail with checkmarks for visited steps
    var path = el('div', { class: 'ex-path', 'aria-label': "Today's path" });
    exp.steps.forEach(function (s, i) {
      var isCurrent = i === state.stepIndex;
      var isDone = Boolean(state.visitedSteps[i]) && !isCurrent;
      path.appendChild(
        el('button', {
          type: 'button',
          class: 'ex-path-item' + (isCurrent ? ' on' : isDone ? ' done' : ''),
          text: (isDone ? '✓ ' : String(i + 1) + '. ') + s.heading,
          onClick: function () {
            goStep(i);
          },
        })
      );
    });
    state.bodyEl.appendChild(path);

    if (state.isMock) {
      state.bodyEl.appendChild(
        el('span', { class: 'ex-mock-badge', text: 'Demo replay (no API key configured)' })
      );
    }

    // Live board text with character-by-character pencil tip animation
    var boardResult = highlightSentence(step.board, step.highlight);
    var liveBoardLine = el('p', { class: 'ex-board-line' });
    var typedSpan = el('span', { text: '' });
    var pencilSpan = el('span', { class: 'ex-pencil', text: '✏️', 'aria-hidden': 'true' });
    liveBoardLine.appendChild(typedSpan);
    liveBoardLine.appendChild(pencilSpan);

    var extraChip = boardResult.extraHighlight
      ? el('span', { class: 'ex-takeaway-pill', text: boardResult.extraHighlight })
      : null;

    var canvas = el('div', { class: 'ex-canvas' }, [
      el('h3', { class: 'ex-step-heading', text: step.heading }),
      liveBoardLine,
      extraChip,
      renderVisual(step.visual),
    ]);

    // Word-by-word karaoke caption strip + live animated tutor avatar
    var words = (step.say || '').split(/\s+/).filter(Boolean);
    var karaoke = el('div', { class: 'ex-karaoke' });
    var wordSpans = words.map(function (w, idx) {
      var sp = el('span', { class: 'ex-kword', text: (idx > 0 ? ' ' : '') + w });
      karaoke.appendChild(sp);
      return sp;
    });

    var avatarSlot = el('div', { style: 'flex:none' });
    avatarSlot.appendChild(buildTutorAvatar(true, 'Drawing...'));

    var strip = el('div', { class: 'ex-strip' }, [
      state.topic.trim()
        ? el('div', { class: 'ex-you-pill', text: 'You: ' + state.topic.trim() })
        : null,
      el('div', { class: 'ex-say' }, [avatarSlot, karaoke]),
    ]);

    // Animate board text character-by-character with pencil tip
    var fullBoard = step.board || '';
    var charIdx = 0;
    var boardInterval = setInterval(function () {
      charIdx = Math.min(fullBoard.length, charIdx + 2);
      typedSpan.textContent = fullBoard.slice(0, charIdx);
      if (charIdx >= fullBoard.length) {
        clearInterval(boardInterval);
        if (liveBoardLine.parentNode) {
          liveBoardLine.parentNode.replaceChild(boardResult.node, liveBoardLine);
        }
      }
    }, 28);
    state.beatTimers.push(boardInterval);

    // Animate word-by-word karaoke captions + avatar speaking state
    var wordIdx = 0;
    var wordInterval = setInterval(function () {
      if (wordIdx < wordSpans.length) {
        wordSpans[wordIdx].classList.add('on');
        wordIdx += 1;
      } else {
        clearInterval(wordInterval);
        avatarSlot.innerHTML = '';
        avatarSlot.appendChild(
          buildTutorAvatar(
            false,
            state.stepIndex === exp.steps.length - 1 ? 'Try the quiz!' : 'Ready for next?'
          )
        );
      }
    }, 185);
    state.beatTimers.push(wordInterval);

    var boardCard = el('div', { class: 'ex-board-card' }, [canvas, strip]);
    boardCard.addEventListener(
      'touchstart',
      function (e) {
        if (e.touches && e.touches[0]) state.touchStartX = e.touches[0].clientX;
      },
      { passive: true }
    );
    boardCard.addEventListener(
      'touchend',
      function (e) {
        if (!e.changedTouches || !e.changedTouches[0]) return;
        var dx = e.changedTouches[0].clientX - state.touchStartX;
        if (Math.abs(dx) < 48) return;
        if (dx < 0) goStep(state.stepIndex + 1);
        else goStep(state.stepIndex - 1);
      },
      { passive: true }
    );
    state.bodyEl.appendChild(boardCard);

    var controls = el('div', { class: 'ex-controls' }, [
      el('button', {
        type: 'button',
        class: 'ex-secondary',
        disabled: state.stepIndex === 0 ? 'disabled' : null,
        text: 'Prev',
        onClick: function () {
          goStep(state.stepIndex - 1);
        },
      }),
      el('button', {
        type: 'button',
        class: 'ex-secondary',
        text: state.playing ? 'Pause' : 'Play',
        onClick: togglePlay,
      }),
      el('button', {
        type: 'button',
        class: 'ex-primary',
        style: 'min-height:44px;font-size:14px',
        text: state.stepIndex === exp.steps.length - 1 ? 'Quiz' : 'Next',
        onClick: function () {
          goStep(state.stepIndex + 1);
        },
      }),
    ]);
    state.bodyEl.appendChild(controls);

    var actions = el('div', { class: 'ex-actions' }, [
      el('button', {
        type: 'button',
        text: 'Explain another way',
        onClick: function () {
          requestExplanation({ simpler: true, stepHeading: step.heading });
        },
      }),
      el('button', {
        type: 'button',
        class: 'ex-make-reel',
        text: 'Make a reel',
        onClick: function () {
          turnStepIntoReel(step);
        },
      }),
      el('button', {
        type: 'button',
        text: state.speakOn ? 'Voice: On' : 'Voice: Off',
        onClick: function () {
          state.speakOn = !state.speakOn;
          if (state.speakOn) speakText(step.say);
          else stopSpeech();
          render();
        },
      }),
    ]);
    state.bodyEl.appendChild(actions);

    var reelBox = renderStepReelBox(step);
    if (reelBox) state.bodyEl.appendChild(reelBox);
  }

  function renderCheck() {
    var check = state.explanation.check;
    var card = el('div', { class: 'ex-composer' }, [
      el('span', {
        style: 'font-size:12px;font-weight:700;letter-spacing:.06em;text-transform:uppercase;color:#0071e3',
        text: 'Quick check',
      }),
      el('h2', { style: 'font-size:20px', text: check.question }),
    ]);

    check.options.forEach(function (opt, i) {
      var cls = 'ex-opt';
      if (state.answered !== null) {
        if (i === check.answerIndex) cls += ' ok';
        else if (i === state.answered) cls += ' no';
      }
      card.appendChild(
        el('button', {
          type: 'button',
          class: cls,
          disabled: state.answered !== null ? 'disabled' : null,
          text: opt,
          onClick: function () {
            state.answered = i;
            render();
          },
        })
      );
    });

    if (state.answered !== null) {
      var right = state.answered === check.answerIndex;
      card.appendChild(
        el('div', { class: 'ex-alert', style: right ? 'background:#e9f8ef;color:#0d5b2f' : '' }, [
          el('b', { text: right ? 'Got it!' : 'Not quite.' }),
          el('span', { text: check.explanation }),
        ])
      );
    }

    card.appendChild(
      el('div', { class: 'ex-row' }, [
        el('button', {
          type: 'button',
          class: 'ex-secondary',
          text: 'Back to steps',
          onClick: function () {
            state.phase = 'board';
            render();
          },
        }),
        el('button', {
          type: 'button',
          class: 'ex-primary',
          style: 'flex:1;width:auto',
          text: 'New explanation',
          onClick: function () {
            state.phase = 'compose';
            state.explanation = null;
            state.answered = null;
            render();
          },
        }),
      ])
    );

    state.bodyEl.appendChild(card);
  }

  function render() {
    if (!state.viewEl) return;
    state.viewEl.hidden = !state.open;
    if (!state.open) return;

    state.bodyEl.innerHTML = '';

    if (state.phase === 'board' && state.explanation) {
      state.titleEl.textContent = state.explanation.title;
      state.counterEl.textContent =
        'Step ' + (state.stepIndex + 1) + ' / ' + state.explanation.steps.length;
      renderBoard();
    } else if (state.phase === 'check' && state.explanation) {
      state.titleEl.textContent = state.explanation.title;
      state.counterEl.textContent = 'Check';
      renderCheck();
    } else if (state.phase === 'loading') {
      state.titleEl.textContent = 'Explain it live';
      state.counterEl.textContent = '';
      renderLoading();
    } else if (state.phase === 'error') {
      state.titleEl.textContent = 'Explain it live';
      state.counterEl.textContent = '';
      renderError();
    } else {
      state.titleEl.textContent = 'Explain it live';
      state.counterEl.textContent = '';
      renderCompose();
    }
  }

  function openView() {
    state.open = true;
    render();
  }

  function closeView() {
    stopAutoPlay();
    stopSpeech();
    if (state.abortCtrl) state.abortCtrl.abort();
    state.open = false;
    render();
  }

  function buildOverlay() {
    state.titleEl = el('div', { class: 'ex-head-title', text: 'Explain it live' });
    state.counterEl = el('div', { class: 'ex-counter', text: '' });
    state.bodyEl = el('div', { class: 'ex-body' });

    var head = el('div', { class: 'ex-head' }, [
      el('button', {
        type: 'button',
        class: 'ex-icon-btn',
        'aria-label': 'Close Explain it live',
        text: '‹',
        onClick: closeView,
      }),
      state.titleEl,
      state.counterEl,
    ]);

    state.viewEl = el('div', { id: 'explainView', class: 'ex-view', hidden: 'hidden', role: 'dialog', 'aria-label': 'Explain it live' }, [
      head,
      state.bodyEl,
    ]);
    document.body.appendChild(state.viewEl);
  }

  function mountHomeEntry() {
    if (document.getElementById('explainEntryCard')) return;
    var upCard = document.getElementById('upCard');
    if (!upCard || !upCard.parentNode) return;

    var card = el('div', { id: 'explainEntryCard', class: 'card hero ex-entry' }, [
      el('h3', { text: 'Explain it live' }),
      el('p', {
        text: 'Type a topic or snap a page and walk through short whiteboard steps, one idea at a time. Turn any step into a reel.',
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
