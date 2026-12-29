'use strict';

// Page to Reels. One file, no dependencies, no build step.
// The page text and the reel come from /api/generate, which runs on the server.

const MAX_EDGE = 1600;
const MAX_BYTES = 1.5 * 1024 * 1024;

const el = (id) => document.getElementById(id);

const state = {
  image: null, // { base64, mimeType, previewUrl }
  text: '',
  reel: null,
  cardIndex: 0,
  answer: null,
  busy: false,
};

class UiError extends Error {
  constructor(message, next) {
    super(message);
    this.next = next;
  }
}

// ---------- screens and messages ----------

function showScreen(name) {
  ['pick', 'edit', 'reel', 'quiz'].forEach((screen) => {
    el('screen-' + screen).hidden = screen !== name;
  });
}

function setError(message, next) {
  if (!message) {
    el('error').hidden = true;
    el('error').textContent = '';
    return;
  }
  el('error').hidden = false;
  el('error').textContent = message;
  const hint = document.createElement('span');
  hint.className = 'next';
  hint.textContent = next || '';
  el('error').appendChild(hint);
}

function setBanner(on) {
  el('banner').hidden = !on;
  el('banner').textContent = on
    ? 'Demo data: no GEMMA_API_KEY is set, so these cards come from a local fixture, not from the model.'
    : '';
}

function setBusy(isBusy, label) {
  state.busy = isBusy;
  const readButton = el('read');
  readButton.disabled = isBusy;
  readButton.textContent = isBusy ? 'Reading the page...' : 'Read the page';
  const generateButton = el('generate');
  generateButton.disabled = isBusy || state.text.trim().length < 20;
  generateButton.textContent = isBusy ? (label || 'Making the reel...') : 'Generate reel';
  el('choose-again').disabled = isBusy;
  el('back-image').disabled = isBusy;
}

// ---------- image prep: plain canvas, no dependency ----------

function loadImage(file) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      resolve(img);
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new UiError('This file could not be opened as an image.', 'Try another photo or screenshot.'));
    };
    img.src = url;
  });
}

function canvasToBlob(canvas, quality) {
  return new Promise((resolve) => {
    canvas.toBlob((blob) => resolve(blob), 'image/jpeg', quality);
  });
}

function readAsBase64(blob) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = String(reader.result || '');
      resolve(result.slice(result.indexOf(',') + 1));
    };
    reader.onerror = () => reject(new UiError('This file could not be read.', 'Try another image.'));
    reader.readAsDataURL(blob);
  });
}

async function prepareImage(file) {
  const img = await loadImage(file);
  const canvas = document.createElement('canvas');
  let scale = Math.min(1, MAX_EDGE / Math.max(img.width, img.height));
  let quality = 0.86;
  let blob = null;

  for (let step = 0; step < 6; step += 1) {
    canvas.width = Math.max(1, Math.round(img.width * scale));
    canvas.height = Math.max(1, Math.round(img.height * scale));
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
    blob = await canvasToBlob(canvas, quality);
    if (blob && blob.size <= MAX_BYTES) break;
    // Too big: drop the quality a little, then shrink, and try again.
    quality = Math.max(0.55, quality - 0.1);
    scale = scale * 0.85;
  }

  if (!blob) throw new UiError('This image could not be prepared.', 'Try another photo or screenshot.');

  return {
    base64: await readAsBase64(blob),
    mimeType: 'image/jpeg',
    previewUrl: URL.createObjectURL(blob),
  };
}

// ---------- the one server call ----------

async function callApi(payload) {
  let response;
  try {
    response = await fetch('/api/generate', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
  } catch (error) {
    throw new UiError('Could not reach the server.', 'Check your connection and try again.');
  }

  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new UiError(data.message || 'That did not work.', data.next || 'Try again.');
  }
  return data;
}

// ---------- step 1: pick, then read the page ----------

async function onFile(event) {
  const file = event.target.files && event.target.files[0];
  if (!file) return;
  setError(null);
  try {
    state.image = await prepareImage(file);
    el('preview-img').src = state.image.previewUrl;
    el('preview').hidden = false;
    el('drop').hidden = true;
    el('read').hidden = false;
    el('choose-again').hidden = false;
    el('reset-pick').hidden = false;
  } catch (error) {
    setError(error.message, error.next);
  }
}

async function readPage() {
  if (!state.image || state.busy) return;
  setError(null);
  setBusy(true);
  try {
    const data = await callApi({
      mode: 'extract',
      imageBase64: state.image.base64,
      mimeType: state.image.mimeType,
    });
    state.text = data.text || '';
    el('text').value = state.text;
    setBanner(Boolean(data.mock));
    setBusy(false);
    showScreen('edit');
  } catch (error) {
    setBusy(false);
    setError(error.message, error.next);
  }
}

// ---------- step 2: generate the reel ----------

async function generate() {
  if (state.busy) return;
  state.text = el('text').value;
  if (state.text.trim().length < 20) {
    setError('There is not enough text to make a reel.', 'Add a line or two of the page, then tap Generate.');
    return;
  }
  setError(null);
  setBusy(true, 'Making the reel...');
  try {
    const data = await callApi({ mode: 'reel', text: state.text });
    state.reel = data.reel;
    state.cardIndex = 0;
    state.answer = null;
    setBanner(Boolean(data.mock));
    setBusy(false);
    renderCards();
    showScreen('reel');
  } catch (error) {
    setBusy(false);
    setError(error.message, error.next);
  }
}

// ---------- step 3: cards ----------

function renderCards() {
  const cards = state.reel.cards;
  const card = cards[state.cardIndex];
  el('card-eyebrow').textContent = state.reel.title + ' · ' + (state.cardIndex + 1) + ' of ' + cards.length;
  el('card-title').textContent = card.title || '';
  el('card-title').hidden = !card.title;
  el('card-caption').textContent = card.caption;

  el('dots').textContent = '';
  cards.forEach((item, index) => {
    const dot = document.createElement('span');
    dot.className = index === state.cardIndex ? 'dot active' : 'dot';
    el('dots').appendChild(dot);
  });

  el('prev').disabled = state.cardIndex === 0;
  el('next').textContent = state.cardIndex === cards.length - 1 ? 'Quiz' : 'Next';
}

function nextCard() {
  const cards = state.reel.cards;
  if (state.cardIndex < cards.length - 1) {
    state.cardIndex += 1;
    renderCards();
  } else {
    showQuiz();
  }
}

function prevCard() {
  if (state.cardIndex > 0) {
    state.cardIndex -= 1;
    renderCards();
  }
}

// ---------- step 4: the quiz ----------

function showQuiz() {
  const question = state.reel.quiz[0];
  state.answer = null;

  el('question').textContent = question.question;
  el('verdict').hidden = true;
  el('explanation').hidden = true;
  el('score').hidden = true;
  el('back-cards').hidden = true;

  el('options').textContent = '';
  question.options.forEach((option, index) => {
    const button = document.createElement('button');
    button.className = 'option';
    button.type = 'button';
    button.textContent = option;
    button.addEventListener('click', () => answerQuestion(index));
    el('options').appendChild(button);
  });

  showScreen('quiz');
}

function answerQuestion(index) {
  if (state.answer !== null) return;
  state.answer = index;

  const question = state.reel.quiz[0];
  const correct = index === question.answerIndex;
  const buttons = Array.from(el('options').querySelectorAll('.option'));

  buttons.forEach((button, buttonIndex) => {
    button.disabled = true;
    if (buttonIndex === question.answerIndex) button.classList.add('correct');
    if (buttonIndex === index && !correct) button.classList.add('wrong');
  });

  el('verdict').hidden = false;
  el('verdict').textContent = correct ? 'Right.' : 'Not quite.';
  el('verdict').className = correct ? 'verdict right' : 'verdict wrong';

  el('explanation').hidden = false;
  el('explanation').textContent = question.explanation;

  el('score').hidden = false;
  el('score').textContent = 'Score: ' + (correct ? 1 : 0) + ' / ' + state.reel.quiz.length;

  el('back-cards').hidden = false;
}

// ---------- reset ----------

function reset() {
  state.image = null;
  state.text = '';
  state.reel = null;
  state.cardIndex = 0;
  state.answer = null;

  el('file').value = '';
  el('preview-img').removeAttribute('src');
  el('preview').hidden = true;
  el('drop').hidden = false;
  el('read').hidden = true;
  el('choose-again').hidden = true;
  el('reset-pick').hidden = true;
  el('text').value = '';

  setError(null);
  setBanner(false);
  setBusy(false);
  showScreen('pick');
}

// ---------- wiring ----------

el('file').addEventListener('change', onFile);
el('read').addEventListener('click', readPage);
el('choose-again').addEventListener('click', () => el('file').click());
el('reset-pick').addEventListener('click', reset);
el('generate').addEventListener('click', generate);
el('back-image').addEventListener('click', () => showScreen('pick'));
el('text').addEventListener('input', () => {
  state.text = el('text').value;
  el('generate').disabled = state.busy || state.text.trim().length < 20;
});
el('prev').addEventListener('click', prevCard);
el('next').addEventListener('click', nextCard);
el('back-cards').addEventListener('click', () => {
  showScreen('reel');
  renderCards();
});
el('reset-quiz').addEventListener('click', reset);

// Tap or swipe the deck. A swipe must not also count as a tap.
let touchStartX = null;
let swiped = false;

el('deck').addEventListener('touchstart', (event) => {
  touchStartX = event.touches[0].clientX;
  swiped = false;
});

el('deck').addEventListener('touchend', (event) => {
  if (touchStartX === null) return;
  const delta = event.changedTouches[0].clientX - touchStartX;
  touchStartX = null;
  if (delta < -40) {
    swiped = true;
    nextCard();
  } else if (delta > 40) {
    swiped = true;
    prevCard();
  }
});

el('deck').addEventListener('click', () => {
  if (swiped) {
    swiped = false;
    return;
  }
  nextCard();
});

setBusy(false);
showScreen('pick');
