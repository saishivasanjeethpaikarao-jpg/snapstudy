/* Snapstudy account + progress sync (Firebase Auth + Firestore).
   Syncs progress/settings only. Uploaded files, generated reels (ss:set:*),
   reports (ss:reports) and typed-topic history (ss:past) never leave this device. */
import { initializeApp } from 'https://www.gstatic.com/firebasejs/10.14.1/firebase-app.js';
import { getAuth, GoogleAuthProvider, signInWithPopup, signInWithRedirect, signInWithCredential, onAuthStateChanged, signOut, deleteUser, reauthenticateWithPopup, createUserWithEmailAndPassword, signInWithEmailAndPassword, updateProfile } from 'https://www.gstatic.com/firebasejs/10.14.1/firebase-auth.js';
import { getFirestore, initializeFirestore, doc, getDoc, setDoc, deleteDoc, serverTimestamp } from 'https://www.gstatic.com/firebasejs/10.14.1/firebase-firestore.js';
import { initProfiles, renderProfileSection, deletePublicProfile } from './profiles.js';

// The web key comes from the deployment, not from this file: a public repo is
// not the place for it, and rotating it should not need a commit. Everything
// else here is the public Firebase config.
let FIREBASE_KEY = '';
try {
  const res = await fetch('/api/firebase-config', { cache: 'no-store' });
  if (res.ok) FIREBASE_KEY = String((await res.json()).apiKey || '');
} catch (e) {
  FIREBASE_KEY = '';
}

const app = initializeApp({
  apiKey: FIREBASE_KEY || 'not-configured',
  authDomain: 'snapstudy-22a2f.firebaseapp.com',
  projectId: 'snapstudy-22a2f',
  appId: '1:719815339974:web:fb7e4d3912d65b27d34cc7'
});
const auth = getAuth(app);
let db; try { db = initializeFirestore(app, { experimentalAutoDetectLongPolling: true }); } catch (e) { db = getFirestore(app); }
const cardTop = document.getElementById('acctTop');
const cardAct = document.getElementById('acctActions');
initProfiles(app, auth);
/* progress backup moved to /backups/{uid} (public profiles own /users/{uid}).
   Legacy /users/{uid} backups are migrated on first sign-in after the rules deploy. */
const backupDoc = u => doc(db, 'backups', u.uid);
const legacyDoc = u => doc(db, 'users', u.uid);
async function readBackup(u) {
  try { const s = await getDoc(backupDoc(u)); if (s.exists()) return s; } catch (e) {}
  try { const s = await getDoc(legacyDoc(u)); if (s.exists() && s.data() && s.data().progress) return s; } catch (e) {}
  return null;
}
async function writeBackup(u, data) {
  try { await setDoc(backupDoc(u), data); return 'new'; }
  catch (e) {
    if (e && e.code === 'permission-denied') { await setDoc(legacyDoc(u), data); return 'legacy'; }
    throw e;
  }
}
async function migrateLegacy(u) {
  try {
    const legacy = await getDoc(legacyDoc(u));
    if (!legacy.exists() || !legacy.data() || !legacy.data().progress) return;
    await setDoc(backupDoc(u), legacy.data());
    try { await deleteDoc(legacyDoc(u)); } catch (e) {}
  } catch (e) {}
}

const SYNC_KEYS = ['ss:vk', 'ss:speed', 'ss:streak', 'ss:reviews', 'ss:rdone', 'ss:retry', 'ss:act', 'ss:last', 'ss:placed'];
const chapterKeys = () => Object.keys(localStorage).filter(k => /^ss:p:ch\d+$/.test(k));

function snapshot() {
  const p = {};
  SYNC_KEYS.concat(chapterKeys()).forEach(k => { const v = store.get(k, null); if (v !== null) p[k] = v; });
  return p;
}
function applyRemote(p) {
  Object.keys(p).forEach(k => store.set(k, p[k]));
}
function setStatus(t) {
  const el = document.getElementById('ssSyncStatus');
  if (el) el.textContent = t;
}

function renderCard(u) {
  if (!cardTop || !cardAct) return;
  const emailRow = document.getElementById('setEmailRow');
  const backupRow = document.getElementById('setBackupRow');
  if (emailRow) emailRow.hidden = !u;
  if (backupRow) backupRow.hidden = !u;
  if (!u) {
    cardAct.innerHTML = '';
    cardTop.innerHTML = `
      <div class="card">
        <h3>Sign in</h3>
        <p>Sign in with Google to back up your progress and pick up on any device. A photo or file you upload goes to Google (Gemma), which reads it and writes the reels; your saved reels stay on this device.</p>
        <button class="btn" id="ssSignIn" style="width:100%;margin-top:8px">Sign in with Google</button>
      </div>`;
    document.getElementById('ssSignIn').onclick = doSignIn;
  } else {
    cardTop.innerHTML = '';
    const em = document.getElementById('setEmail');
    if (em) em.textContent = u.email || '';
    cardAct.innerHTML = `
      <button class="btn g" id="ssSignOut" style="width:100%;margin-top:6px">Sign out</button>
      <button class="btn g" id="ssDelAcct" style="width:100%;margin-top:8px;color:#ff3b30">Delete my account</button>
      <div id="ssDelBox"></div>`;
    document.getElementById('ssSignOut').onclick = () => {
      if (window.AndroidNativeSignIn) { try { window.AndroidNativeSignIn.signOut(); } catch (e) {} }
      signOut(auth);
    };
    document.getElementById('ssDelAcct').onclick = () => {
      const box = document.getElementById('ssDelBox');
      box.innerHTML = `
        <div style="border:1px solid #f2c1bd;background:#fff6f5;border-radius:16px;padding:14px;margin-top:10px">
          <b>Delete your account?</b>
          <p class="note" style="margin:6px 0 10px">This permanently deletes your Snapstudy account and the progress backup stored with it. Reels and files on this device stay here.</p>
          <button class="btn" id="ssDelYes" style="width:100%;background:#ff3b30;color:#fff">Yes, delete my account</button>
          <button class="btn g" id="ssDelNo" style="width:100%;margin-top:8px">Cancel</button>
        </div>`;
      document.getElementById('ssDelNo').onclick = () => { box.innerHTML = ''; };
      document.getElementById('ssDelYes').onclick = () => doDeleteAccount();
    };
  }
}

async function doSignIn() {
  if (window.AndroidNativeSignIn) {
    window.__nativeSignInComplete = async (idToken) => {
      try {
        await signInWithCredential(auth, GoogleAuthProvider.credential(idToken));
      } catch (e) {
        setStatus('Sign-in failed. Check your connection and try again.');
      }
    };
    window.__nativeSignInError = (msg) => {
      setStatus('Sign-in failed. Check your connection and try again.');
    };
    try { window.AndroidNativeSignIn.signIn(); } catch (e) {
      setStatus('Sign-in failed. Check your connection and try again.');
    }
    return;
  }
  setStatus('Opening Google sign-in...');
  const provider = new GoogleAuthProvider();
  try {
    await signInWithPopup(auth, provider);
  } catch (e) {
    if (e && e.code === 'auth/popup-blocked') {
      setStatus('Popup blocked, redirecting...');
      await signInWithRedirect(auth, provider);
    } else if (e && e.code === 'auth/unauthorized-domain') {
      setStatus('Sign-in is not enabled for this web address yet.');
      if (window.__ssAuthBlocked) window.__ssAuthBlocked();
    } else if (e && (e.code === 'auth/popup-closed-by-user' || e.code === 'auth/cancelled-popup-request')) {
      setStatus('');
    } else {
      setStatus('Sign-in failed. Check your connection and try again.');
    }
    // Tell the app the sign-in route did not work, so it can offer to continue
    // without an account instead of leaving the student stuck on this screen.
    if (window.__ssAuthBlocked) window.__ssAuthBlocked();
  }
}

async function doDeleteAccount() {
  const u = auth.currentUser;
  const yes = document.getElementById('ssDelYes');
  if (!u || !yes) return;
  yes.disabled = true;
  yes.textContent = 'Deleting...';
  try {
    try { await deletePublicProfile(u); } catch (e) {}
    try { await deleteDoc(doc(db, 'backups', u.uid)); } catch (e) {}
    try { await deleteDoc(doc(db, 'users', u.uid)); } catch (e) { /* legacy backup doc may not exist */ }
    try {
      await deleteUser(u);
    } catch (e) {
      if (e && e.code === 'auth/requires-recent-login') {
        setStatus('Confirm it is you, then the account will be deleted.');
        await reauthenticateWithPopup(u, new GoogleAuthProvider());
        await deleteUser(u);
      } else {
        throw e;
      }
    }
    localStorage.removeItem('ss:profile');
    localStorage.removeItem('ss:syncTs');
    location.reload();
  } catch (e) {
    if (e && (e.code === 'auth/popup-closed-by-user' || e.code === 'auth/cancelled-popup-request')) {
      yes.disabled = false;
      yes.textContent = 'Yes, delete my account';
      setStatus('');
      return;
    }
    yes.disabled = false;
    yes.textContent = 'Yes, delete my account';
    setStatus('Could not delete the account. Check your connection and try again.');
  }
}

// Email and password, for students who do not use a Google account.
function emailError(e) {
  const code = (e && e.code) || '';
  if (code === 'auth/invalid-email') return 'That email address does not look right.';
  if (code === 'auth/email-already-in-use') return 'This email already has an account. Sign in instead.';
  if (code === 'auth/weak-password') return 'Use at least 6 characters for the password.';
  if (code === 'auth/wrong-password' || code === 'auth/invalid-credential') return 'Wrong email or password.';
  if (code === 'auth/user-not-found') return 'No account with this email yet. Create one.';
  if (code === 'auth/too-many-requests') return 'Too many tries. Wait a minute, then try again.';
  if (code === 'auth/network-request-failed') return 'Check your connection and try again.';
  return 'Could not sign in. Check your connection and try again.';
}
window.__ssEmailSignIn = async (email, password) => {
  try {
    await signInWithEmailAndPassword(auth, String(email || '').trim(), String(password || ''));
    return null;
  } catch (e) { return emailError(e); }
};
window.__ssEmailSignUp = async (email, password, name) => {
  try {
    const cred = await createUserWithEmailAndPassword(auth, String(email || '').trim(), String(password || ''));
    if (name && cred && cred.user) { try { await updateProfile(cred.user, { displayName: String(name).slice(0, 40) }); } catch (e) {} }
    return null;
  } catch (e) { return emailError(e); }
};

window.__ssSignIn = doSignIn;
window.__ssUser = () => auth.currentUser;

let pushT = null;
window.__ssDirty = () => {
  if (!auth.currentUser) return;
  clearTimeout(pushT);
  pushT = setTimeout(push, 2000);
};

async function push() {
  const u = auth.currentUser;
  if (!u) return;
  setStatus('Syncing...');
  try {
    const lp = store.get('ss:profile', {});
    await writeBackup(u, {
      v: 1,
      profile: {
        name: lp.name || u.displayName || '',
        email: u.email || '',
        photo: u.photoURL || '',
        classYear: lp.classYear || '',
        field: lp.field || ''
      },
      progress: snapshot(),
      updatedAt: serverTimestamp()
    });
    store.set('ss:syncTs', Date.now());
    setStatus('Progress backed up');
  } catch (e) {
    setStatus('Backup failed, will retry');
    clearTimeout(pushT);
    pushT = setTimeout(push, 20000);
  }
}

onAuthStateChanged(auth, async u => {
  renderCard(u);
  try { renderProfileSection(); } catch (e) {}
  if (window.__ssAuthChanged) try { window.__ssAuthChanged(u); } catch (e) {}
  if (!u) return;
  setStatus('Checking backup...');
  try {
    await migrateLegacy(u);
    const snap = await readBackup(u);
    if (snap && snap.exists()) {
      const d = snap.data();
      const rts = d.updatedAt && d.updatedAt.toMillis ? d.updatedAt.toMillis() : 0;
      const lts = store.get('ss:syncTs', 0);
      if (rts > lts && rts > 0) {
        applyRemote(d.progress || {});
        const rp = d.profile || {};
        if (rp.name || rp.classYear || rp.field) {
          const lp2 = store.get('ss:profile', {});
          store.set('ss:profile', Object.assign({}, rp, lp2, {
            name: lp2.name || rp.name || '',
            classYear: lp2.classYear || rp.classYear || '',
            field: lp2.field || rp.field || ''
          }));
          if (!store.get('ss:onboarded', 0) && (rp.name || lp2.name)) store.set('ss:onboarded', 1);
        }
        store.set('ss:syncTs', rts);
        setStatus('Progress restored from your account');
        if (window.__ssRerender) { try { window.__ssRerender(); } catch (e) {} }
        return;
      }
    }
    await push();
  } catch (e) {
    setStatus('Backup unavailable right now');
  }
});
