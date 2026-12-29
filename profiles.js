/* Snapstudy public profiles: username, bio, follow/unfollow, block, report.
   Privacy: only username, displayName, bio and avatarUrl are public. No email or phone.
   Counts are computed with count() queries, never stored. */
import { getFirestore, initializeFirestore, doc, getDoc, setDoc, updateDoc, deleteDoc, writeBatch, collection, addDoc, getDocs, getCountFromServer, serverTimestamp, query, where, orderBy, limit, startAt, endAt, documentId } from 'https://www.gstatic.com/firebasejs/10.14.1/firebase-firestore.js';

const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
let db = null, authRef = null;
const USER_RE = /^[a-z0-9._]{3,20}$/;

export function initProfiles(app, auth) {
  try { db = initializeFirestore(app, { experimentalAutoDetectLongPolling: true }); } catch (e) { db = getFirestore(app); }
  authRef = auth;
  window.__ssRenderProfile = renderProfileSection;
  window.__ssCheckUsername = checkUsername;
  window.__ssCreateProfile = makeProfile;
  window.__ssHasProfile = async () => { try { return !!(await myProfile()); } catch (e) { return null; } };
  const btn = document.getElementById('pfCreate');
  if (btn) btn.onclick = createProfile;
  window.__ssOpenPeople = openPeople;
  window.__ssOpenUserPage = openUserPage;
  window.__ssOpenShare = openShareSheet;
}

const uid = () => authRef.currentUser && authRef.currentUser.uid;
const unavailable = e => e && (e.code === 'permission-denied' || /PERMISSION_DENIED/.test(e.message || ''));

function pfError(e) {
  if (unavailable(e)) return 'Profiles are not switched on yet. Try again soon.';
  return 'Something went wrong. Check your connection and try again.';
}

async function myProfile() {
  if (!uid()) return null;
  const snap = await getDoc(doc(db, 'users', uid()));
  // the legacy progress backup used to live at users/{uid}; only a doc with a
  // username is a real public profile
  if (snap.exists() && typeof snap.data().username === 'string') return snap.data();
  return null;
}

export async function renderProfileSection(card) {
  const box = document.getElementById('pfCard');
  if (!box) return;
  if (!uid()) { box.innerHTML = ''; box.hidden = true; return; }
  box.hidden = false;
  let p = null, err = '';
  try { p = await myProfile(); } catch (e) { err = pfError(e); }
  if (err) { box.innerHTML = `<h3>Public profile</h3><p class="note">${esc(err)}</p>`; return; }
  if (!p) {
    box.innerHTML = `
      <h3>Create your profile</h3>
      <p class="note">Pick a username so friends can find you. Only your username, name and bio are public. Never your email or phone.</p>
      <div class="obf"><label for="pfUser">Username</label><input id="pfUser" maxlength="20" placeholder="e.g. sai.c" autocapitalize="none" autocomplete="off"><div class="unst" id="pfUst"></div></div>
      <p class="oberr" id="pfErr"></p>
      <button class="btn" id="pfCreate" style="width:100%;margin-top:6px">Create profile</button>`;
    document.getElementById('pfCreate').onclick = createProfile;
    wireUsernameCheck(document.getElementById('pfUser'), document.getElementById('pfUst'));
    return;
  }
  let counts = { followers: 0, following: 0 };
  try {
    const [f1, f2] = await Promise.all([
      getCountFromServer(collection(db, 'follows', uid(), 'followers')),
      getCountFromServer(collection(db, 'follows', uid(), 'following'))]);
    counts = { followers: f1.data().count, following: f2.data().count };
  } catch (e) {}
  const u = authRef.currentUser;
  const made = madeSets().length;
  let saved = 0;
  try { const sv = JSON.parse(localStorage.getItem('ss:saves') || '{}'); saved = Object.keys(sv).filter(k => sv[k]).length; } catch (e) {}
  const av = p.avatarUrl
    ? `<img class="igav" src="${esc(p.avatarUrl)}" alt="" referrerpolicy="no-referrer">`
    : `<span class="igav ph">${esc((p.displayName || p.username || '?').slice(0, 1).toUpperCase())}</span>`;
  box.innerHTML = `
    <div class="igp">
      <div class="igtop"><b class="igun">${esc(p.username)}</b></div>
      <div class="igrow">
        ${av}
        <div class="igstats">
          <div><b>${made}</b><span>Posts</span></div>
          <div><b>${counts.followers}</b><span>Followers</span></div>
          <div><b>${counts.following}</b><span>Following</span></div>
        </div>
      </div>
      <div class="igname">${esc(p.displayName || 'Student')}</div>
      ${p.bio ? `<div class="igbio">${esc(p.bio)}</div>` : ''}
      <div id="pfEditBox"></div>
      <div class="igbtns"><button class="btn g" id="pfEdit">Edit profile</button><button class="btn g" id="pfFindBtn">Find people</button></div>
      <p class="oberr" id="pfErr"></p>
      <div class="igtabs"><button class="on" data-igt="made">Made <i>${made}</i></button><button data-igt="saved">Saved <i>${saved}</i></button></div>
      <div id="pfMade"></div>
      <div id="pfSaved" hidden></div>
      <h4 style="margin:18px 0 6px">Blocked accounts</h4>
      <div id="pfBlocked"></div>
    </div>`;
  document.getElementById('pfEdit').onclick = () => editProfile(p);
  document.getElementById('pfFindBtn').onclick = () => openPeople();
  box.querySelectorAll('[data-igt]').forEach(b => b.onclick = () => {
    box.querySelectorAll('[data-igt]').forEach(x => x.classList.toggle('on', x === b));
    document.getElementById('pfMade').hidden = b.dataset.igt !== 'made';
    document.getElementById('pfSaved').hidden = b.dataset.igt !== 'saved';
  });
  renderMade(); renderSaved(); renderBlocked();
}

function madeSets() {
  const sets = [];
  Object.keys(localStorage).filter(k => k.startsWith('ss:set:')).forEach(k => {
    try { const x = JSON.parse(localStorage.getItem(k)); if (x && x.title && x.reels) sets.push(x); } catch (e) {}
  });
  return sets;
}

function renderMade() {
  const el = document.getElementById('pfMade');
  if (!el) return;
  const sets = [];
  Object.keys(localStorage).filter(k => k.startsWith('ss:set:')).forEach(k => {
    try {
      const s = JSON.parse(localStorage.getItem(k));
      if (s && s.title && s.reels) sets.push({ id: k.slice(7), title: s.title, n: s.reels.length });
    } catch (e) {}
  });
  el.innerHTML = sets.length
    ? sets.map(s => `<button class="shrow" data-open="${esc(s.id)}"><span class="num">${s.n}</span><span style="flex:1;min-width:0"><b>${esc(s.title)}</b><small>${s.n} reels</small></span></button>`).join('')
    : '<p class="note">Reels you make from your files or chats appear here. They stay on this device.</p>';
  el.querySelectorAll('[data-open]').forEach(b => b.onclick = () => window.__ssOpenSet && window.__ssOpenSet(b.dataset.open));
}

function renderSaved() {
  const el = document.getElementById('pfSaved');
  if (!el) return;
  let saves = {};
  try { saves = JSON.parse(localStorage.getItem('ss:saves') || '{}'); } catch (e) {}
  const ids = Object.keys(saves).filter(k => saves[k]);
  el.innerHTML = ids.length
    ? `<p class="note">${ids.length} saved reel${ids.length > 1 ? 's' : ''}. Saved reels stay on this device.</p>`
    : '<p class="note">Tap the bookmark on any reel to save it here.</p>';
}

async function renderBlocked() {
  const el = document.getElementById('pfBlocked');
  if (!el || !uid()) return;
  let list = [];
  try {
    const snap = await getDocs(collection(db, 'blocks', uid(), 'blocked'));
    list = snap.docs.map(d => d.id);
  } catch (e) {}
  if (!list.length) { el.innerHTML = '<p class="note">No one blocked.</p>'; return; }
  const rows = [];
  for (const id of list) {
    let name = id.slice(0, 8);
    try { const s = await getDoc(doc(db, 'users', id)); if (s.exists()) name = '@' + s.data().username; } catch (e) {}
    rows.push({ id, name });
  }
  el.innerHTML = rows.map(r => `<div class="shrow"><span style="flex:1;min-width:0"><b>${esc(r.name)}</b></span><button class="del" data-unblock="${esc(r.id)}">Unblock</button></div>`).join('');
  el.querySelectorAll('[data-unblock]').forEach(b => b.onclick = async () => {
    try { await deleteDoc(doc(db, 'blocks', uid(), 'blocked', b.dataset.unblock)); renderBlocked(); } catch (e) {}
  });
}

/* returns 'ok' | 'bad' | 'taken' | 'error' */
async function checkUsername(name) {
  name = (name || '').trim().toLowerCase();
  if (!USER_RE.test(name)) return 'bad';
  try {
    const taken = await getDoc(doc(db, 'usernames', name));
    return taken.exists() ? 'taken' : 'ok';
  } catch (e) { return 'error'; }
}

/* creates users/{uid} + usernames/{name}; returns '' on success or an error text */
async function makeProfile(o) {
  const name = (o.username || '').trim().toLowerCase();
  if (!USER_RE.test(name)) return '3-20 letters, numbers, dots or underscores only.';
  const u = authRef.currentUser;
  if (!u) return 'Sign in first.';
  try {
    // move a legacy progress backup out of users/{uid} before claiming the profile doc
    const existing = await getDoc(doc(db, 'users', u.uid));
    if (existing.exists() && existing.data() && existing.data().progress && !existing.data().username) {
      try {
        await setDoc(doc(db, 'backups', u.uid), existing.data());
        try { await deleteDoc(doc(db, 'users', u.uid)); } catch (e) {}
      } catch (e) { return 'Profiles are not switched on yet. Try again soon.'; }
    }
    const taken = await getDoc(doc(db, 'usernames', name));
    if (taken.exists()) return 'That username is taken.';
    const batch = writeBatch(db);
    batch.set(doc(db, 'users', u.uid), {
      username: name,
      displayName: ((o.displayName || u.displayName || 'Student') + '').trim().slice(0, 50) || 'Student',
      bio: ((o.bio || '') + '').trim().slice(0, 150),
      avatarUrl: o.avatarUrl || '', createdAt: serverTimestamp()
    });
    batch.set(doc(db, 'usernames', name), { uid: u.uid });
    await batch.commit();
    return '';
  } catch (e) { return pfError(e); }
}

/* live availability line under a username input */
function wireUsernameCheck(input, status, onState) {
  let t = null, seq = 0;
  const show = (cls, txt) => { status.className = 'unst ' + cls; status.textContent = txt; if (onState) onState(cls); };
  input.addEventListener('input', () => {
    input.value = input.value.toLowerCase().replace(/[^a-z0-9._]/g, '');
    clearTimeout(t);
    const v = input.value;
    if (!v) { show('', ''); return; }
    if (v.length < 3) { show('', 'At least 3 characters'); return; }
    show('chk', 'Checking...');
    const my = ++seq;
    t = setTimeout(async () => {
      const r = await checkUsername(v);
      if (my !== seq) return;
      if (r === 'ok') show('ok', 'Available');
      else if (r === 'taken') show('bad', 'Already taken');
      else if (r === 'bad') show('bad', '3-20 letters, numbers, dots or underscores');
      else show('chk', 'Could not check right now. You can still continue.');
    }, 450);
  });
}
window.__ssWireUsername = wireUsernameCheck;

async function createProfile() {
  const input = document.getElementById('pfUser');
  const err = document.getElementById('pfErr');
  const lp = (() => { try { return JSON.parse(localStorage.getItem('ss:profile') || '{}'); } catch (e) { return {}; } })();
  err.textContent = '';
  const u = authRef.currentUser;
  const e = await makeProfile({ username: input.value, displayName: lp.name || (u && u.displayName), bio: '', avatarUrl: (u && u.photoURL) || '' });
  if (e) { err.textContent = e; return; }
  renderProfileSection();
}

function editProfile(p) {
  const box = document.getElementById('pfEditBox');
  if (!box) return;
  if (box.innerHTML) { box.innerHTML = ''; return; }
  box.innerHTML = `
    <div class="obf" style="margin-top:12px"><label for="pfEn">Name</label><input id="pfEn" maxlength="50" value="${esc(p.displayName || '')}"></div>
    <div class="obf"><label for="pfEb">Bio</label><textarea id="pfEb" maxlength="150" rows="3">${esc(p.bio || '')}</textarea></div>
    <p class="oberr" id="pfEe"></p>
    <div class="igbtns"><button class="btn" id="pfEs">Save</button><button class="btn g" id="pfEc">Cancel</button></div>`;
  document.getElementById('pfEc').onclick = () => { box.innerHTML = ''; };
  document.getElementById('pfEs').onclick = async () => {
    const name = document.getElementById('pfEn').value.trim();
    const bio = document.getElementById('pfEb').value.trim();
    if (!name) { document.getElementById('pfEe').textContent = 'Add a name.'; return; }
    const patch = {};
    if (name !== p.displayName) patch.displayName = name.slice(0, 50);
    if (bio !== (p.bio || '')) patch.bio = bio.slice(0, 150);
    if (!Object.keys(patch).length) { box.innerHTML = ''; return; }
    try { await updateDoc(doc(db, 'users', uid()), patch); renderProfileSection(); }
    catch (e) { document.getElementById('pfEe').textContent = pfError(e); }
  };
}

/* ---------- Find people (full screen) ---------- */
let pplSeq = 0;
let pplExactOnly = false;

export function openPeople() {
  const v = document.getElementById('people');
  if (!v) return;
  window.show('people');
  const back = document.getElementById('pplBack');
  if (back) back.onclick = () => history.back();
  const inp = document.getElementById('pplIn');
  if (inp && !inp.dataset.wired) {
    inp.dataset.wired = '1';
    let t = null;
    inp.addEventListener('input', () => { clearTimeout(t); t = setTimeout(() => runPeopleSearch(inp.value), 350); });
    inp.addEventListener('keydown', e => { if (e.key === 'Enter') { clearTimeout(t); runPeopleSearch(inp.value); } });
  }
  const res = document.getElementById('pplRes');
  if (res && !res.innerHTML) res.innerHTML = '<p class="note" style="text-align:center;margin-top:26px">Search for friends by their name or username.</p>';
  setTimeout(() => { try { inp.focus(); } catch (e) {} }, 60);
}

async function runPeopleSearch(q) {
  const res = document.getElementById('pplRes');
  if (!res) return;
  q = (q || '').trim();
  if (q.length < 2) { res.innerHTML = '<p class="note" style="text-align:center;margin-top:26px">Search for friends by their name or username.</p>'; return; }
  const my = ++pplSeq;
  res.innerHTML = '<p class="note" style="text-align:center;margin-top:26px">Searching...</p>';
  const ql = q.toLowerCase().replace(/^@/, '');
  const found = new Map();
  let listDenied = false;
  if (!pplExactOnly) {
    try {
      const usnap = await getDocs(query(collection(db, 'usernames'), orderBy(documentId()), startAt(ql), endAt(ql + '\uf8ff'), limit(10)));
      for (const d of usnap.docs) {
        try {
          const s = await getDoc(doc(db, 'users', d.data().uid));
          if (s.exists() && typeof s.data().username === 'string') found.set(d.data().uid, Object.assign({ uid: d.data().uid }, s.data()));
        } catch (e) {}
      }
      const cap = q.charAt(0).toUpperCase() + q.slice(1);
      for (const v of [q, cap]) {
        const nsnap = await getDocs(query(collection(db, 'users'), orderBy('displayName'), startAt(v), endAt(v + '\uf8ff'), limit(10)));
        nsnap.docs.forEach(d => { const x = d.data(); if (typeof x.username === 'string' && !found.has(d.id)) found.set(d.id, Object.assign({ uid: d.id }, x)); });
      }
    } catch (e) {
      if (unavailable(e)) { listDenied = true; pplExactOnly = true; } else { if (my === pplSeq) res.innerHTML = `<p class="note" style="text-align:center;margin-top:26px">${esc(pfError(e))}</p>`; return; }
    }
  }
  if (listDenied || pplExactOnly) {
    // fallback: exact username only
    if (USER_RE.test(ql)) {
      try {
        const reg = await getDoc(doc(db, 'usernames', ql));
        if (reg.exists()) {
          const s = await getDoc(doc(db, 'users', reg.data().uid));
          if (s.exists()) found.set(reg.data().uid, Object.assign({ uid: reg.data().uid }, s.data()));
        }
      } catch (e) {}
    }
  }
  if (my !== pplSeq) return;
  renderPeopleResults([...found.values()], listDenied || pplExactOnly);
}

function renderPeopleResults(list, exactOnly) {
  const res = document.getElementById('pplRes');
  if (!res) return;
  const note = exactOnly ? '<p class="note" style="text-align:center">Search by exact username.</p>' : '';
  if (!list.length) { res.innerHTML = '<p class="note" style="text-align:center;margin-top:26px">No one found. Try their exact username.</p>'; return; }
  res.innerHTML = note + '<div class="card" style="padding:6px 14px">' + list.map(p => {
    const av = p.avatarUrl
      ? `<span class="pav"><img src="${esc(p.avatarUrl)}" alt="" referrerpolicy="no-referrer"></span>`
      : `<span class="pav ph">${esc((p.displayName || p.username || '?').slice(0, 1).toUpperCase())}</span>`;
    return `<button class="shrow" data-uid="${esc(p.uid)}">${av}<span style="flex:1;min-width:0"><b>${esc(p.displayName || 'Student')}</b><small>@${esc(p.username)}</small></span><span class="lk">View</span></button>`;
  }).join('') + '</div>';
  res.querySelectorAll('[data-uid]').forEach(b => b.onclick = () => openUserPage(b.dataset.uid));
}

/* ---------- public profile page ---------- */
export async function openUserPage(theirUid, refresh) {
  const v = document.getElementById('userPage');
  const body = document.getElementById('upBody');
  if (!v || !body) return;
  if (!refresh) window.show('userPage');
  const back = document.getElementById('upBack');
  if (back) back.onclick = () => history.back();
  const title = document.getElementById('upTitle');
  if (title) title.textContent = 'Profile';
  body.innerHTML = '<p class="note" style="text-align:center;margin-top:26px">Loading...</p>';
  try {
    const snap = await getDoc(doc(db, 'users', theirUid));
    if (!snap.exists()) { body.innerHTML = '<p class="note" style="text-align:center;margin-top:26px">Profile not found.</p>'; return; }
    const p = snap.data();
    if (title) title.textContent = p.username || 'Profile';
    const isMe = theirUid === uid();
    let following = false, blockedThem = false;
    let counts = { followers: 0, following: 0 };
    if (!isMe) {
      const [f, b, c1, c2] = await Promise.all([
        getDoc(doc(db, 'follows', theirUid, 'followers', uid())),
        getDoc(doc(db, 'blocks', uid(), 'blocked', theirUid)),
        getCountFromServer(collection(db, 'follows', theirUid, 'followers')),
        getCountFromServer(collection(db, 'follows', theirUid, 'following'))]);
      following = f.exists(); blockedThem = b.exists();
      counts = { followers: c1.data().count, following: c2.data().count };
    } else {
      try {
        const [c1, c2] = await Promise.all([
          getCountFromServer(collection(db, 'follows', theirUid, 'followers')),
          getCountFromServer(collection(db, 'follows', theirUid, 'following'))]);
        counts = { followers: c1.data().count, following: c2.data().count };
      } catch (e) {}
    }
    body.innerHTML = `
      <div class="card"><div class="igp" style="padding:0">
        <div class="igrow">
          ${p.avatarUrl ? `<img class="igav" src="${esc(p.avatarUrl)}" alt="" referrerpolicy="no-referrer">` : `<span class="igav ph">${esc((p.displayName || p.username || '?').slice(0, 1).toUpperCase())}</span>`}
          <div class="igstats">
            <div><b>${counts.followers}</b><span>Followers</span></div>
            <div><b>${counts.following}</b><span>Following</span></div>
          </div>
        </div>
        <div class="igname">${esc(p.displayName || 'Student')} <small class="igat">@${esc(p.username)}</small></div>
        ${p.bio ? `<div class="igbio">${esc(p.bio)}</div>` : ''}
      </div></div>
      ${isMe ? '<p class="note" style="text-align:center">This is you.</p>' : `
      <button class="btn${following ? ' g' : ''}" id="usFollow" style="width:100%">${following ? 'Following' : 'Follow'}</button>
      <div class="upact">
        <button class="btn g" id="usBlock">${blockedThem ? 'Unblock' : 'Block'}</button>
        <button class="btn g" id="usReport" style="color:#ff3b30">Report</button>
      </div>
      <p class="oberr" id="usErr"></p>`}`;
    if (isMe) return;
    document.getElementById('usFollow').onclick = async () => {
      const btn = document.getElementById('usFollow');
      btn.disabled = true;
      try {
        const batch = writeBatch(db);
        if (following) {
          batch.delete(doc(db, 'follows', theirUid, 'followers', uid()));
          batch.delete(doc(db, 'follows', uid(), 'following', theirUid));
        } else {
          batch.set(doc(db, 'follows', theirUid, 'followers', uid()), {});
          batch.set(doc(db, 'follows', uid(), 'following', theirUid), {});
        }
        await batch.commit();
        openUserPage(theirUid, true);
      } catch (e) { btn.disabled = false; document.getElementById('usErr').textContent = pfError(e); }
    };
    document.getElementById('usBlock').onclick = async () => {
      try {
        if (blockedThem) {
          await deleteDoc(doc(db, 'blocks', uid(), 'blocked', theirUid));
        } else {
          const batch = writeBatch(db);
          batch.set(doc(db, 'blocks', uid(), 'blocked', theirUid), {});
          batch.delete(doc(db, 'follows', theirUid, 'followers', uid()));
          batch.delete(doc(db, 'follows', uid(), 'following', theirUid));
          await batch.commit();
        }
        renderProfileSection();
        history.back();
      } catch (e) { document.getElementById('usErr').textContent = pfError(e); }
    };
    document.getElementById('usReport').onclick = async () => {
      const reason = prompt('Why are you reporting this profile? (optional)', '');
      if (reason === null) return;
      try {
        await setDoc(doc(collection(db, 'reports')), { targetUid: theirUid, reason: reason.slice(0, 300), createdAt: serverTimestamp(), reporterUid: uid() });
        alert('Report sent. Thank you.');
      } catch (e) { document.getElementById('usErr').textContent = pfError(e); }
    };
  } catch (e) { body.innerHTML = `<p class="note" style="text-align:center;margin-top:26px">${esc(pfError(e))}</p>`; }
}

async function doSearch() {
  const err = document.getElementById('pfErr');
  if (err) err.textContent = '';
  openPeople();
}

async function openUserSheet(theirUid, uname) {
  const sheet = document.getElementById('userSheet');
  const body = document.getElementById('userSheetBody');
  if (!sheet || !body) return;
  sheet.hidden = false;
  body.innerHTML = '<p class="note">Loading...</p>';
  try {
    const snap = await getDoc(doc(db, 'users', theirUid));
    if (!snap.exists()) { body.innerHTML = '<p class="note">Profile not found.</p>'; return; }
    const p = snap.data();
    const isMe = theirUid === uid();
    let following = false, blockedThem = false;
    let counts = { followers: 0, following: 0 };
    if (!isMe) {
      const [f, b, c1, c2] = await Promise.all([
        getDoc(doc(db, 'follows', theirUid, 'followers', uid())),
        getDoc(doc(db, 'blocks', uid(), 'blocked', theirUid)),
        getCountFromServer(collection(db, 'follows', theirUid, 'followers')),
        getCountFromServer(collection(db, 'follows', theirUid, 'following'))]);
      following = f.exists(); blockedThem = b.exists();
      counts = { followers: c1.data().count, following: c2.data().count };
    }
    body.innerHTML = `
      <div class="igp" style="padding:0">
        <div class="igrow">
          ${p.avatarUrl ? `<img class="igav" src="${esc(p.avatarUrl)}" alt="" referrerpolicy="no-referrer">` : `<span class="igav ph">${esc((p.displayName || p.username || '?').slice(0, 1).toUpperCase())}</span>`}
          <div class="igstats">
            <div><b>${counts.followers}</b><span>Followers</span></div>
            <div><b>${counts.following}</b><span>Following</span></div>
          </div>
        </div>
        <div class="igname">${esc(p.displayName || 'Student')} <small class="igat">@${esc(p.username)}</small></div>
        ${p.bio ? `<div class="igbio">${esc(p.bio)}</div>` : ''}
      </div>
      ${isMe ? '<p class="note" style="text-align:center">This is you.</p>' : `
      <button class="btn${following ? ' g' : ''}" id="usFollow" style="width:100%;margin-top:12px">${following ? 'Following' : 'Follow'}</button>
      <div style="display:flex;gap:8px;margin-top:8px">
        <button class="btn g" id="usBlock" style="flex:1">${blockedThem ? 'Unblock' : 'Block'}</button>
        <button class="btn g" id="usReport" style="flex:1;color:#ff3b30">Report</button>
      </div>
      <p class="oberr" id="usErr"></p>`}`;
    if (isMe) return;
    document.getElementById('usFollow').onclick = async () => {
      const btn = document.getElementById('usFollow');
      btn.disabled = true;
      try {
        const batch = writeBatch(db);
        if (following) {
          batch.delete(doc(db, 'follows', theirUid, 'followers', uid()));
          batch.delete(doc(db, 'follows', uid(), 'following', theirUid));
        } else {
          batch.set(doc(db, 'follows', theirUid, 'followers', uid()), {});
          batch.set(doc(db, 'follows', uid(), 'following', theirUid), {});
        }
        await batch.commit();
        openUserSheet(theirUid, uname);
      } catch (e) { btn.disabled = false; document.getElementById('usErr').textContent = pfError(e); }
    };
    document.getElementById('usBlock').onclick = async () => {
      try {
        if (blockedThem) {
          await deleteDoc(doc(db, 'blocks', uid(), 'blocked', theirUid));
        } else {
          const batch = writeBatch(db);
          batch.set(doc(db, 'blocks', uid(), 'blocked', theirUid), {});
          batch.delete(doc(db, 'follows', theirUid, 'followers', uid()));
          batch.delete(doc(db, 'follows', uid(), 'following', theirUid));
          await batch.commit();
        }
        sheet.hidden = true; renderProfileSection();
      } catch (e) { document.getElementById('usErr').textContent = pfError(e); }
    };
    document.getElementById('usReport').onclick = async () => {
      const reason = prompt('Why are you reporting this profile? (optional)', '');
      if (reason === null) return;
      try {
        await setDoc(doc(collection(db, 'reports')), { targetUid: theirUid, reason: reason.slice(0, 300), createdAt: serverTimestamp(), reporterUid: uid() });
        alert('Report sent. Thank you.');
      } catch (e) { document.getElementById('usErr').textContent = pfError(e); }
    };
  } catch (e) { body.innerHTML = `<p class="note">${esc(pfError(e))}</p>`; }
}

/* Delete-account cleanup: remove profile, username claim and every follow edge. */
export async function deletePublicProfile(u) {
  const id = u.uid;
  let uname = null;
  try { const s = await getDoc(doc(db, 'users', id)); if (s.exists()) uname = s.data().username; } catch (e) {}
  try {
    const followers = await getDocs(collection(db, 'follows', id, 'followers'));
    for (const d of followers.docs) {
      const b = writeBatch(db);
      b.delete(doc(db, 'follows', id, 'followers', d.id));
      b.delete(doc(db, 'follows', d.id, 'following', id));
      await b.commit();
    }
    const following = await getDocs(collection(db, 'follows', id, 'following'));
    for (const d of following.docs) {
      const b = writeBatch(db);
      b.delete(doc(db, 'follows', id, 'following', d.id));
      b.delete(doc(db, 'follows', d.id, 'followers', id));
      await b.commit();
    }
  } catch (e) {}
  try { if (uname) await deleteDoc(doc(db, 'usernames', uname)); } catch (e) {}
  // only remove users/{uid} when it is a real profile doc (a legacy backup may still live there)
  try { if (uname) await deleteDoc(doc(db, 'users', id)); } catch (e) {}
}

/* ---------- Send a reel to a friend (in-app share, no external share sheet) ---------- */
let sharePayload = null;
let shareSeq = 0;

export function openShareSheet(payload) {
  sharePayload = payload || null;
  const sh = document.getElementById('shareSheet');
  if (!sh) return;
  const inp = document.getElementById('shIn');
  const res = document.getElementById('shRes');
  const what = document.getElementById('shareWhat');
  const x = document.getElementById('shareX');
  if (x && !x.dataset.wired) {
    x.dataset.wired = '1';
    x.onclick = () => { sh.hidden = true; };
    sh.addEventListener('click', e => { if (e.target === sh) sh.hidden = true; });
  }
  if (inp && !inp.dataset.wired) {
    inp.dataset.wired = '1';
    let t = null;
    inp.addEventListener('input', () => { clearTimeout(t); t = setTimeout(() => runShareSearch(inp.value), 350); });
    inp.addEventListener('keydown', e => { if (e.key === 'Enter') { clearTimeout(t); runShareSearch(inp.value); } });
  }
  if (what) what.textContent = sharePayload && sharePayload.title ? 'Reel: ' + sharePayload.title : '';
  if (inp) inp.value = '';
  if (res) {
    res.innerHTML = !uid()
      ? '<p class="note" style="text-align:center;margin-top:18px">Sign in and make a profile to send reels to friends.</p>'
      : '<p class="note" style="text-align:center;margin-top:18px">Search for friends by their name or username.</p>';
  }
  sh.hidden = false;
  setTimeout(() => { try { inp.focus(); } catch (e) {} }, 60);
}

async function runShareSearch(q) {
  const res = document.getElementById('shRes');
  if (!res) return;
  q = (q || '').trim();
  if (!uid()) { res.innerHTML = '<p class="note" style="text-align:center;margin-top:18px">Sign in and make a profile to send reels to friends.</p>'; return; }
  if (q.length < 2) { res.innerHTML = '<p class="note" style="text-align:center;margin-top:18px">Search for friends by their name or username.</p>'; return; }
  const my = ++shareSeq;
  res.innerHTML = '<p class="note" style="text-align:center;margin-top:18px">Searching...</p>';
  const ql = q.toLowerCase().replace(/^@/, '');
  const found = new Map();
  try {
    const usnap = await getDocs(query(collection(db, 'usernames'), orderBy(documentId()), startAt(ql), endAt(ql + '\uf8ff'), limit(10)));
    for (const d of usnap.docs) {
      if (d.data().uid === uid()) continue;
      try {
        const s = await getDoc(doc(db, 'users', d.data().uid));
        if (s.exists() && typeof s.data().username === 'string') found.set(d.data().uid, Object.assign({ uid: d.data().uid }, s.data()));
      } catch (e) {}
    }
    const cap = q.charAt(0).toUpperCase() + q.slice(1);
    for (const v of [q, cap]) {
      const nsnap = await getDocs(query(collection(db, 'users'), orderBy('displayName'), startAt(v), endAt(v + '\uf8ff'), limit(10)));
      nsnap.docs.forEach(d => { const x = d.data(); if (d.id !== uid() && typeof x.username === 'string' && !found.has(d.id)) found.set(d.id, Object.assign({ uid: d.id }, x)); });
    }
  } catch (e) {
    if (USER_RE.test(ql)) {
      try {
        const reg = await getDoc(doc(db, 'usernames', ql));
        if (reg.exists() && reg.data().uid !== uid()) {
          const s = await getDoc(doc(db, 'users', reg.data().uid));
          if (s.exists()) found.set(reg.data().uid, Object.assign({ uid: reg.data().uid }, s.data()));
        }
      } catch (e2) {}
    }
  }
  if (my !== shareSeq) return;
  const list = [...found.values()];
  if (!list.length) { res.innerHTML = '<p class="note" style="text-align:center;margin-top:18px">No one found. Try their exact username.</p>'; return; }
  res.innerHTML = list.map(p2 =>
    `<div class="shrow"><div class="pav">${p2.avatarUrl ? `<img src="${esc(p2.avatarUrl)}" alt="">` : esc((p2.displayName || p2.username || '?').charAt(0).toUpperCase())}</div><b>${esc(p2.displayName || p2.username)} <small style="font-weight:400;color:var(--mut)">@${esc(p2.username)}</small></b><button class="shsend" data-to="${esc(p2.uid)}">Send</button></div>`
  ).join('');
  res.querySelectorAll('.shsend').forEach(b => b.onclick = () => sendShare(b));
}

async function sendShare(btn) {
  const toUid = btn.dataset.to;
  if (!toUid || !uid() || !sharePayload) return;
  btn.disabled = true;
  btn.textContent = 'Sending...';
  const fail = msg => {
    btn.disabled = false;
    btn.textContent = 'Send';
    if (window.toast) window.toast(msg);
  };
  try {
    const me = await myProfile();
    if (!me) { fail('Make your profile first (Me tab), then send.'); return; }
    await addDoc(collection(db, 'shares', toUid, 'items'), {
      fromUid: uid(),
      fromUsername: me.username,
      fromName: me.displayName || '',
      reelId: sharePayload.id || '',
      title: String(sharePayload.title || 'A study reel').slice(0, 120),
      chapter: String(sharePayload.chapter || '').slice(0, 120),
      createdAt: serverTimestamp()
    });
    const done = document.createElement('span');
    done.className = 'shsent';
    done.textContent = 'Sent';
    btn.replaceWith(done);
    if (window.toast) window.toast('Sent');
  } catch (e) {
    fail(unavailable(e) ? 'Sharing is not switched on yet. Try again soon.' : 'Could not send. Check your connection and try again.');
  }
}
