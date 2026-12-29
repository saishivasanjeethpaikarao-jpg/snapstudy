(function () {
  'use strict';

  var LESSONS = {
    seasons: {
      kicker: 'STEP 1 · WHITEBOARD PREVIEW',
      title: 'Why Seasons Happen',
      boardBefore: 'Earth is tilted by ',
      boardMark: '23.5 degrees',
      boardAfter: ' — tilt, not distance from the Sun, drives summer and winter.',
      markClass: 'mark-cyan',
      caption: 'First, Earth leans toward the Sun in June, concentrating direct sunlight onto the northern half.',
      question: 'Why does June feel warmer in the northern hemisphere?',
      options: ['Earth is much closer to the Sun', 'Its tilt receives direct sunlight', 'The Sun burns hotter in June', 'The Moon reflects extra heat'],
      answer: 1,
      explanation: 'Tilting toward the Sun concentrates the same energy onto a smaller patch of ground.',
      svg:
        '<svg viewBox="0 0 360 154" xmlns="http://www.w3.org/2000/svg">' +
        '<circle cx="56" cy="76" r="28" fill="#ffd84d" stroke="#f59e0b" stroke-width="2.5"/>' +
        '<text x="56" y="81" text-anchor="middle" font-size="12" font-weight="700" fill="#7a5200">Sun</text>' +
        '<line x1="92" y1="50" x2="196" y2="50" stroke="#f59e0b" stroke-width="2.4" stroke-linecap="round" class="stroke-draw"/>' +
        '<line x1="92" y1="68" x2="196" y2="68" stroke="#f59e0b" stroke-width="2.4" stroke-linecap="round" class="stroke-draw"/>' +
        '<line x1="92" y1="86" x2="196" y2="86" stroke="#f59e0b" stroke-width="2.4" stroke-linecap="round" class="stroke-draw"/>' +
        '<line x1="92" y1="104" x2="196" y2="104" stroke="#f59e0b" stroke-width="2.4" stroke-linecap="round" class="stroke-draw"/>' +
        '<circle cx="256" cy="76" r="40" fill="#dbeafe" stroke="#0071e3" stroke-width="2.5" class="stroke-draw"/>' +
        '<line x1="220" y1="91" x2="292" y2="61" stroke="#15803d" stroke-width="2" stroke-dasharray="4 3"/>' +
        '<line x1="236" y1="22" x2="276" y2="130" stroke="#c2410c" stroke-width="2.6" stroke-linecap="round" class="stroke-draw"/>' +
        '<text x="262" y="18" font-size="11" font-weight="700" fill="#c2410c">N (23.5° tilt)</text>' +
        '<text x="256" y="147" text-anchor="middle" font-size="11.5" font-weight="700" fill="#12203b">Direct rays warm the tilted half</text>' +
        '</svg>',
    },
    ohm: {
      kicker: 'STEP 1 · WHITEBOARD PREVIEW',
      title: "Understanding Ohm's Law",
      boardBefore: 'Voltage pushes charge while resistance slows it down: ',
      boardMark: 'I = V ÷ R',
      boardAfter: '.',
      markClass: 'mark-yellow',
      caption: 'Next, double the resistance with the same battery and the current cuts straight in half.',
      question: 'If resistance R doubles while voltage V stays constant, what happens to current I?',
      options: ['Current doubles', 'Current drops to half', 'Current stays the same', 'Current turns negative'],
      answer: 1,
      explanation: 'Because I = V ÷ R, higher resistance directly restricts current flow.',
      svg:
        '<svg viewBox="0 0 360 150" xmlns="http://www.w3.org/2000/svg">' +
        '<rect x="70" y="26" width="220" height="86" rx="12" fill="none" stroke="#12203b" stroke-width="2.6" class="stroke-draw"/>' +
        '<rect x="56" y="54" width="28" height="30" fill="#fff"/>' +
        '<line x1="54" y1="62" x2="86" y2="62" stroke="#0071e3" stroke-width="3.2"/>' +
        '<line x1="62" y1="76" x2="78" y2="76" stroke="#0071e3" stroke-width="3.2"/>' +
        '<text x="34" y="74" font-size="13" font-weight="800" fill="#0071e3">V</text>' +
        '<rect x="138" y="14" width="84" height="24" fill="#fff"/>' +
        '<polyline points="138,26 148,14 160,38 172,14 184,38 196,14 208,38 220,26" fill="none" stroke="#c2410c" stroke-width="2.6" class="stroke-draw"/>' +
        '<text x="180" y="55" text-anchor="middle" font-size="12" font-weight="700" fill="#c2410c">Resistor (R)</text>' +
        '<text x="180" y="138" text-anchor="middle" font-size="12.5" font-weight="700" fill="#12203b">Current I = V ÷ R</text>' +
        '</svg>',
    },
    photo: {
      kicker: 'STEP 1 · WHITEBOARD PREVIEW',
      title: 'How Photosynthesis Works',
      boardBefore: 'Green leaves trap light inside ',
      boardMark: 'chlorophyll',
      boardAfter: ' to turn water and CO₂ into glucose and oxygen.',
      markClass: 'mark-cyan',
      caption: 'Then, sunlight powers the split inside the leaf, releasing fresh oxygen back into the air.',
      question: 'Where does carbon dioxide enter the leaf?',
      options: ['Through the roots', 'Through the stomata', 'Through the bark', 'From stored glucose'],
      answer: 1,
      explanation: 'Stomata are tiny pores on the leaf surface that take in CO₂ and release O₂.',
      svg:
        '<svg viewBox="0 0 360 150" xmlns="http://www.w3.org/2000/svg">' +
        '<circle cx="52" cy="36" r="18" fill="#ffd84d" stroke="#f59e0b" stroke-width="2"/>' +
        '<line x1="72" y1="44" x2="128" y2="68" stroke="#f59e0b" stroke-width="2.6" class="stroke-draw"/>' +
        '<path d="M122 86 C144 36, 222 36, 248 80 C222 124, 144 124, 122 86 Z" fill="#bbf7d0" stroke="#15803d" stroke-width="2.5" class="stroke-draw"/>' +
        '<line x1="124" y1="86" x2="232" y2="82" stroke="#166534" stroke-width="1.8"/>' +
        '<text x="184" y="87" text-anchor="middle" font-size="11.5" font-weight="700" fill="#14532d">Chlorophyll</text>' +
        '<text x="18" y="108" font-size="12" font-weight="700" fill="#0071e3">H₂O + CO₂ →</text>' +
        '<text x="256" y="86" font-size="12" font-weight="700" fill="#c2410c">→ O₂ + Glucose</text>' +
        '<text x="180" y="140" text-anchor="middle" font-size="11.5" font-weight="600" fill="#526077">Light energy converts water and CO₂ into food</text>' +
        '</svg>',
    },
  };

  function renderDemo(key) {
    var lesson = LESSONS[key] || LESSONS.seasons;
    var kicker = document.getElementById('demoKicker');
    var title = document.getElementById('demoTitle');
    var board = document.getElementById('demoBoard');
    var svgSlot = document.getElementById('demoSvgSlot');
    var qEl = document.getElementById('demoQuestion');
    var optsEl = document.getElementById('demoOpts');
    var expEl = document.getElementById('demoExplain');
    var capEl = document.getElementById('demoCaption');

    kicker.textContent = lesson.kicker;
    title.textContent = lesson.title;
    board.innerHTML = '';
    board.appendChild(document.createTextNode(lesson.boardBefore));
    var mark = document.createElement('span');
    mark.className = lesson.markClass;
    mark.textContent = lesson.boardMark;
    board.appendChild(mark);
    board.appendChild(document.createTextNode(lesson.boardAfter));

    // Re-insert SVG to replay stroke-dashoffset draw animation cleanly
    svgSlot.innerHTML = '';
    requestAnimationFrame(function () {
      svgSlot.innerHTML = lesson.svg;
    });

    qEl.textContent = lesson.question;
    capEl.textContent = lesson.caption;
    expEl.hidden = true;
    expEl.textContent = '';
    optsEl.innerHTML = '';

    lesson.options.forEach(function (label, idx) {
      var btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'demo-opt';
      btn.textContent = label;
      btn.addEventListener('click', function () {
        var all = optsEl.querySelectorAll('.demo-opt');
        all.forEach(function (b, bi) {
          b.disabled = true;
          if (bi === lesson.answer) b.classList.add('ok');
          else if (bi === idx) b.classList.add('no');
        });
        expEl.hidden = false;
        expEl.textContent = (idx === lesson.answer ? 'Correct — ' : 'Not quite — ') + lesson.explanation;
      });
      optsEl.appendChild(btn);
    });
  }

  // Hero whiteboard tabs
  var currentTopic = 'seasons';
  document.querySelectorAll('.demo-tab').forEach(function (tab) {
    tab.addEventListener('click', function () {
      document.querySelectorAll('.demo-tab').forEach(function (t) {
        t.classList.remove('on');
        t.setAttribute('aria-selected', 'false');
      });
      tab.classList.add('on');
      tab.setAttribute('aria-selected', 'true');
      currentTopic = tab.getAttribute('data-topic') || 'seasons';
      renderDemo(currentTopic);
    });
  });

  document.getElementById('demoReplay').addEventListener('click', function () {
    renderDemo(currentTopic);
  });

  // Two-mode switcher
  document.querySelectorAll('.mode-btn').forEach(function (btn) {
    btn.addEventListener('click', function () {
      var mode = btn.getAttribute('data-mode');
      document.querySelectorAll('.mode-btn').forEach(function (b) {
        var on = b === btn;
        b.classList.toggle('on', on);
        b.setAttribute('aria-selected', on ? 'true' : 'false');
      });
      document.getElementById('panel-reel').hidden = mode !== 'reel';
      document.getElementById('panel-board').hidden = mode !== 'board';
    });
  });

  // Interactive Gemma 4 architecture simulator
  var simRunning = false;
  var archNodes = document.querySelectorAll('.arch-node');
  var archStatus = document.getElementById('archStatus');

  function clearArch() {
    archNodes.forEach(function (n) {
      n.classList.remove('active', 'busy', 'ok');
    });
  }

  function setArch(step, cls, msg) {
    var el = document.querySelector('.arch-node[data-step="' + step + '"]');
    if (el) {
      el.classList.remove('active', 'busy', 'ok');
      el.classList.add(cls);
    }
    if (msg) archStatus.textContent = msg;
  }

  function runSim(withFailover) {
    if (simRunning) return;
    simRunning = true;
    clearArch();
    var steps = withFailover
      ? [
          [0, 'client', 'active', 'Sending photo/topic from the phone...'],
          [600, 'edge', 'active', 'Pages Function attaches x-goog-api-key header (key never leaves server)...'],
          [1300, 'primary', 'busy', 'gemma-4-26b-a4b-it returned 503 — retrying with jittered backoff...'],
          [2400, 'fallback', 'active', 'Failing over automatically to gemma-4-31b-it (still Gemma 4 only)...'],
          [3400, 'fallback', 'ok', 'gemma-4-31b-it answered HTTP 200!'],
          [3900, 'output', 'ok', 'Strict JSON validated and rendered. Zero non-Gemma fallback used.'],
        ]
      : [
          [0, 'client', 'active', 'Sending photo/topic from the phone...'],
          [550, 'edge', 'active', 'Pages Function attaches x-goog-api-key header...'],
          [1200, 'primary', 'ok', 'gemma-4-26b-a4b-it answered HTTP 200!'],
          [1900, 'output', 'ok', 'Strict JSON validated — cards, quiz, or live whiteboard ready.'],
        ];

    steps.forEach(function (s, i) {
      setTimeout(function () {
        setArch(s[1], s[2], s[3]);
        if (i === steps.length - 1) simRunning = false;
      }, s[0]);
    });
  }

  document.getElementById('simOkBtn').addEventListener('click', function () {
    runSim(false);
  });
  document.getElementById('simFailBtn').addEventListener('click', function () {
    runSim(true);
  });

  // Screenshot lightbox
  var lb = document.getElementById('lightbox');
  var lbImg = document.getElementById('lbImg');
  var lbCap = document.getElementById('lbCap');
  function closeLb() {
    lb.hidden = true;
    lbImg.src = '';
  }
  document.querySelectorAll('.g-item').forEach(function (item) {
    item.addEventListener('click', function () {
      lbImg.src = item.getAttribute('data-full') || '';
      lbCap.textContent = item.getAttribute('data-cap') || '';
      lbImg.alt = lbCap.textContent;
      lb.hidden = false;
    });
  });
  document.getElementById('lbClose').addEventListener('click', closeLb);
  lb.addEventListener('click', function (e) {
    if (e.target === lb) closeLb();
  });
  document.addEventListener('keydown', function (e) {
    if (e.key === 'Escape' && !lb.hidden) closeLb();
  });

  // Initial hero whiteboard render
  renderDemo('seasons');

  // Subtle GSAP scroll choreography (skipped automatically under prefers-reduced-motion)
  window.addEventListener('load', function () {
    if (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    if (!window.gsap) return;
    if (window.ScrollTrigger) window.gsap.registerPlugin(window.ScrollTrigger);

    window.gsap.from('.hero-copy > *', {
      opacity: 0,
      y: 18,
      duration: 0.55,
      stagger: 0.07,
      ease: 'power2.out',
      clearProps: 'all',
    });

    window.gsap.from('.hero-demo', {
      opacity: 0,
      y: 22,
      scale: 0.98,
      duration: 0.65,
      delay: 0.12,
      ease: 'power2.out',
      clearProps: 'all',
    });

    if (window.ScrollTrigger) {
      window.gsap.utils.toArray('.reveal').forEach(function (el) {
        window.gsap.from(el, {
          opacity: 0,
          y: 20,
          duration: 0.48,
          ease: 'power2.out',
          clearProps: 'all',
          scrollTrigger: {
            trigger: el,
            start: 'top 88%',
            once: true,
          },
        });
      });
    }
  });
})();
