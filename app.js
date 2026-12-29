'use strict';
const APP={name:'Snapstudy'};
const $=s=>document.querySelector(s);
const esc=s=>String(s).replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
/* stroke icon set (no emoji) */
const IC_PATHS={
 sparkle:'<path d="M12 3.5 13.9 9.1 19.5 11l-5.6 1.9L12 18.5l-1.9-5.6L4.5 11l5.6-1.9Z"/>',
 cards:'<rect x="5" y="7" width="12.5" height="13" rx="2.5"/><path d="M8.5 7V5.5A2.5 2.5 0 0 1 11 3h6a2.5 2.5 0 0 1 2.5 2.5V15a2.5 2.5 0 0 1-2 2.45"/>',
 share:'<path d="M22 2 11 13"/><path d="M22 2 15 22l-4-9-9-4 20-7z"/>',
 bm:'<path d="M19 21l-7-4-7 4V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2z"/>',
 flag:'<path d="M6 21V4"/><path d="M6 5h11l-2.5 3.5L17 12H6"/>',
 comment:'<path d="M21 11.5a8.38 8.38 0 0 1-8.5 8.5c-1.4 0-2.7-.3-3.9-.9L3 21l1.9-5.6a8.38 8.38 0 0 1-.9-3.9 8.5 8.5 0 0 1 8.5-8.5 8.5 8.5 0 0 1 8.5 8.5Z"/>',
 flame:'<path d="M12 3.5s5.5 4.6 5.5 9.3a5.5 5.5 0 0 1-11 0c0-2 1-3.9 2.3-5.3.3 1.2 1 2.2 2 2.7C10.5 7.5 11 5.3 12 3.5Z"/>'
};
const ic=(n,s=17)=>`<svg width="${s}" height="${s}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${IC_PATHS[n]||''}</svg>`;
const IC_PLAY='<svg width="17" height="17" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M8 5.5v13l11-6.5Z"/></svg>';
const HEART_P='M12 20.7C6.2 16.7 3.2 13.4 3.2 9.9 3.2 7.3 5.2 5.2 7.8 5.2c1.7 0 3.2.9 4.2 2.3 1-1.4 2.5-2.3 4.2-2.3 2.6 0 4.6 2.1 4.6 4.7 0 3.5-3 6.8-8.8 10.8Z';
const heartSVG=f=>f?`<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="${HEART_P}"/></svg>`:`<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" aria-hidden="true"><path d="${HEART_P}"/></svg>`;
function isLiked(id){return !!store.get('ss:likes',{})[id]}
function isSaved(id){return !!store.get('ss:saved',{})[id]}
function lid(id){return (CUST?String(CUST._id||'x'):'ch'+CHI)+':'+id}
function setSave(id,on){const m=store.get('ss:saved',{});if(on)m[id]=Date.now();else delete m[id];store.set('ss:saved',m)}
function renderLike(b,on){b.classList.toggle('liked',on);const r=b.querySelector('.ric');if(r)r.innerHTML=heartSVG(on);else b.innerHTML=heartSVG(on);const c=b.querySelector('.rc');if(c){c.hidden=!on;c.textContent='1'}}
function setLike(id,on){
 const m=store.get('ss:likes',{});
 if(on)m[id]=Date.now();else delete m[id];
 store.set('ss:likes',m);
 document.querySelectorAll('[data-like]').forEach(b=>{
  if(b.dataset.like!==id)return;
  renderLike(b,on);
 });
}
function burstAt(sec,x,y){
 if(!sec)return;
 const d=document.createElement('div');d.className='burst';
 d.style.left=x+'px';d.style.top=y+'px';
 d.innerHTML=`<svg viewBox="0 0 24 24" fill="#fff" aria-hidden="true"><path d="${HEART_P}"/></svg>`;
 sec.appendChild(d);
 d.addEventListener('animationend',()=>d.remove());
}
function likeCurrent(cx,cy){
 const reel=R[cur];if(!reel||!reel.id)return;
 const sec=feed().children[cur];
 if(!isLiked(lid(reel.id)))setLike(lid(reel.id),true);
 const sr=sec.getBoundingClientRect();
 burstAt(sec,cx-sr.left,cy-sr.top);
}
const aiUid=()=>{try{const u=window.__ssUser&&window.__ssUser();return u&&u.uid||''}catch(e){return''}};
const store={
 get(k,d){try{const v=localStorage.getItem(k);return v===null?d:JSON.parse(v)}catch(e){return d}},
 set(k,v){try{localStorage.setItem(k,JSON.stringify(v))}catch(e){}if(window.__ssDirty&&k!=='ss:syncTs')try{window.__ssDirty(k)}catch(e){}},
 del(k){try{localStorage.removeItem(k)}catch(e){}}
};
let COURSE=null;
let vk=store.get('ss:vk','en');
let speed=store.get('ss:speed',1);
let curTab='home';

/* ---------- views ---------- */
/* history-aware back: every forward step (tab, view, sheet) pushes a history
   entry; Android back unwinds sheets first, then views, then tabs, and only
   exits from Home (double back). A root sentinel entry marks the floor. */
const navStack=[];
let navLock=false;
function navPush(entry){if(navLock)return;navStack.push(entry);try{history.pushState({ss:1},'')}catch(e){}}
function navBack(expect){try{history.back()}catch(e){}
 if(expect)setTimeout(()=>{
  if(expect.sheet){const s=$(expect.sheet);if(s&&!s.hidden){const i=navStack.findIndex(x=>x.kind==='sheet');if(i>=0)navStack.splice(i,1);closeSheets()}}
  else if(expect.view){const vis=[...document.querySelectorAll('.view')].find(v=>!v.hidden);if(vis&&vis.id===expect.view){const i=navStack.findIndex(x=>x.kind==='view'&&x.id===expect.view);if(i>=0)navStack.splice(i,1);applyViewLeave(expect.view)}}
 },350)}
function applyViewLeave(id){
 if(id==='people'){show('main',true);setTab('profile',true)}
 else if(id==='userPage'){show('people',true)}
 else leaveToMain(true);
}
function handleRoot(){
 if(curTab!=='home'){setTab('home',true);navStack.push({kind:'root'});try{history.pushState({ss:1},'')}catch(e){}return}
 const now=Date.now();
 if(now-(handleRoot.last||0)<2000){handleRoot.last=0;try{history.go(-2)}catch(e){}return}
 handleRoot.last=now;toast('Press back again to exit');
 navStack.push({kind:'root'});try{history.pushState({ss:1},'')}catch(e){}
}
window.addEventListener('popstate',()=>{
 const top=navStack.pop();
 if(!top)return;
 if(top.kind==='root'){handleRoot();return}
 if(top.kind==='sheet'){
  const anyOpen=[...document.querySelectorAll('.sheet')].some(x=>!x.hidden&&x.id!=='onboard');
  if(anyOpen){closeSheets();return}
  if(navStack.length)try{history.back()}catch(e){}return;
 }
 if(top.kind==='view'){
  const vis=[...document.querySelectorAll('.view')].find(v=>!v.hidden);
  if(vis&&vis.id===top.id){applyViewLeave(top.id);return}
  if(navStack.length)try{history.back()}catch(e){}return;
 }
 if(top.kind==='tab'){if(curTab!==top.prev)setTab(top.prev,true);return}
});
function show(id,fromPop){document.querySelectorAll('.view').forEach(v=>v.hidden=v.id!==id);const v=document.getElementById(id);if(v)v.scrollTop=0;if(!fromPop&&id!=='main')navPush({kind:'view',id})}
function brandHTML(){return `<div class="brand"><img class="brandicon" src="icons/icon-512.png" alt="" width="24" height="24"><span>${esc(APP.name)}</span></div>`}
function setTab(t,fromPop){const prev=curTab;curTab=t;document.querySelectorAll('.tabpage').forEach(p=>p.hidden=p.id!=='tab-'+t);
 document.querySelectorAll('#tabbar button').forEach(b=>b.classList.toggle('on',b.dataset.tab===t));
 if(t==='chat')refreshQuota();if(t==='library')renderLibrary();if(t==='profile')renderReports();
 if(!fromPop&&t!==prev)navPush({kind:'tab',prev});}
document.querySelectorAll('#tabbar button[data-tab]').forEach(b=>b.onclick=()=>setTab(b.dataset.tab));
const reelsBtn=$('#reelsBtn');if(reelsBtn)reelsBtn.onclick=()=>startForYouSafe();

/* ---------- progress helpers ---------- */
function chapterProg(ch){const p=store.get('ss:p:'+ch.id,{seen:0,a:{}});let done=0;ch.reels.forEach((r,i)=>{if(r.type==='mcq'){if(p.a[r.id]!==undefined)done++}else if(p.seen>i)done++});return Math.round(100*done/ch.reels.length)}
function courseProg(){return Math.round(COURSE.chapters.reduce((s,c)=>s+chapterProg(c),0)/COURSE.chapters.length)}

/* ---------- toast ---------- */
let toastT=null;
function toast(msg){const t=$('#toast');t.textContent=msg;t.hidden=false;clearTimeout(toastT);toastT=setTimeout(()=>t.hidden=true,2600)}
function confetti(x,y){
 if(matchMedia('(prefers-reduced-motion: reduce)').matches)return;
 const c=document.createElement('canvas');c.className='confetti';document.body.appendChild(c);
 const dpr=Math.min(2,devicePixelRatio||1);c.width=innerWidth*dpr;c.height=innerHeight*dpr;
 const ctx=c.getContext('2d');ctx.scale(dpr,dpr);
 const cols=['#0071e3','#ffd24a','#34c759','#ff5a5f','#a78bfa'],ps=[];
 for(let i=0;i<36;i++){const a=Math.random()*Math.PI*2,v=3+Math.random()*5;ps.push({x,y,vx:Math.cos(a)*v,vy:Math.sin(a)*v-4,s:3+Math.random()*4,c:cols[i%cols.length],r:Math.random()*Math.PI,vr:(Math.random()-.5)*.3,l:1})}
 let t0=performance.now();const slow=window.__ssSlowConf?4:1;
 (function tick(t){const dt=Math.min(32,t-t0)/16.7/slow;t0=t;ctx.clearRect(0,0,innerWidth,innerHeight);let alive=false;
  for(const p of ps){if(p.l<=0)continue;alive=true;p.x+=p.vx*dt;p.y+=p.vy*dt;p.vy+=.22*dt;p.r+=p.vr*dt;p.l-=.012*dt;
   ctx.save();ctx.globalAlpha=Math.max(0,p.l);ctx.translate(p.x,p.y);ctx.rotate(p.r);ctx.fillStyle=p.c;ctx.fillRect(-p.s/2,-p.s/2,p.s,p.s*1.6);ctx.restore()}
  if(alive)requestAnimationFrame(tick);else c.remove()})(t0);
}

/* ---------- dates, streak, reviews ---------- */
const dayStr=d=>d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0');
const today=()=>dayStr(new Date());
const yst=()=>dayStr(new Date(Date.now()-864e5));
function streakNow(){const s=store.get('ss:streak',{count:0,last:''});return(s.last===today()||s.last===yst())?s.count:0}
function bumpStreak(){
 const t=today();let s=store.get('ss:streak',{count:0,last:''});
 if(s.last===t)return;
 s.count=(s.last===yst())?s.count+1:1;s.last=t;store.set('ss:streak',s);
 if([3,7,30].includes(s.count)){toast(s.count+'-day streak! Keep it going.');confetti(innerWidth/2,140)}
 renderStreak();
}
function renderStreak(){const n=streakNow();const p=$('#streakp');if(p){p.hidden=n<=0;p.innerHTML=ic('flame',13)+n}}

const RDAYS=[1,3,7];
function revMap(){return store.get('ss:reviews',{})}
function reelById(id){if(!COURSE)return null;for(const ch of COURSE.chapters)for(const r of ch.reels)if(r.id===id)return r;return null}
function scheduleReview(id){const m=revMap();if(m[id])return;m[id]={stage:0,due:Date.now()+RDAYS[0]*864e5};store.set('ss:reviews',m)}
function dueReviews(){const m=revMap(),now=Date.now();return Object.keys(m).filter(id=>m[id].due<=now&&m[id].stage<3&&reelById(id))}
function reviewsDoneToday(){const d=store.get('ss:rdone',{date:'',n:0});return d.date===today()?d.n:0}
function bumpReview(id){
 const m=revMap();if(!m[id])return;
 m[id].stage++;if(m[id].stage>=3)delete m[id];else m[id].due=Date.now()+RDAYS[m[id].stage]*864e5;
 store.set('ss:reviews',m);actLog('reviews');
 let d=store.get('ss:rdone',{date:today(),n:0});if(d.date!==today()){d.date=today();d.n=0}d.n++;store.set('ss:rdone',d);
}
function startReview(){
 const left=Math.max(0,15-reviewsDoneToday());
 const reels=dueReviews().slice(0,left).map(reelById).filter(Boolean);
 if(!reels.length){toast(left>0?'No reviews due right now.':'Review limit reached for today.');return}
 startReader({_id:'rev:'+today(),title:'Review session',reels},0,true);
}
function retryMap(){return store.get('ss:retry',{})}
function markRetry(id){const m=retryMap();m[id]=1;store.set('ss:retry',m)}
function clearRetry(id){const m=retryMap();if(m[id]){delete m[id];store.set('ss:retry',m)}}

/* ---------- reports ---------- */
const REASONS=['Wrong information','Typo or wording','Audio does not match the text','Confusing','Something else'];
let repTarget=null;
function openReport(r){
 repTarget=r;closeSheets();
 $('#repReel').textContent='Reel: '+((r.type==='mcq'?'Quick check':r.title)||'Reel')+(CUST?' · '+CUST.title:' · Chapter '+(CHI+1));
 $('#repReasons').innerHTML=REASONS.map((x,i)=>`<label class="rr"><input type="radio" name="rep" value="${esc(x)}"${i===0?' checked':''}> ${esc(x)}</label>`).join('');
 $('#repNote').value='';setMsg('#repMsg','');
 openSheet('#repSheet');
}
function renderReports(){
 const list=store.get('ss:reports',[]);
 $('#repList').innerHTML=list.length?list.map(r=>`<div class="rep2"><span style="flex:1;min-width:0"><b>${esc(r.reel||'Reel')}</b><small>${esc(r.reason)} &middot; ${esc(r.where)} &middot; ${new Date(r.ts).toLocaleDateString()}</small>${r.note?`<small>${esc(r.note)}</small>`:''}</span><button class="del" data-rm="${r.id}">Delete</button></div>`).join(''):'<p style="padding:6px 0">No reports yet. Flag a mistake from any reel.</p>';
 $('#repList').querySelectorAll('[data-rm]').forEach(b=>b.onclick=()=>{store.set('ss:reports',store.get('ss:reports',[]).filter(x=>x.id!==b.dataset.rm));renderReports()});
}

/* ---------- activity log ---------- */
function actLog(k){const t=today();const a=store.get('ss:act',{});a[t]=a[t]||{reels:0,quizzes:0,reviews:0};a[t][k]++;store.set('ss:act',a)}

/* ---------- completion hook (streak + reviews) ---------- */
function completeReel(r){
 bumpStreak();actLog('reels');if(r.type==='mcq')actLog('quizzes');
 if(!reelById(r.id))return;
 if(revMap()[r.id])bumpReview(r.id);else scheduleReview(r.id);
}

/* ---------- placement check (phase 3) ---------- */
function startPlacement(){
 const reels=COURSE.chapters.map(ch=>ch.reels.find(r=>r.type==='mcq')).filter(Boolean);
 startReader({_id:'pl:'+today(),title:'Placement check',reels},0,true);
}

/* ---------- offline download (phase 3) ---------- */
async function downloadCourse(btn){
 btn.disabled=true;
 const files=['data/course-c.json'];
 COURSE.chapters.forEach(ch=>ch.reels.forEach(r=>{files.push('audio/en/'+r.id+'.mp3');files.push('audio/mi/'+r.id+'.mp3')}));
 let c=null;try{c=await caches.open('snapstudy-media')}catch(e){}
 let done=0;
 for(let i=0;i<files.length;i+=6){
  await Promise.all(files.slice(i,i+6).map(u=>c?c.add(u).catch(()=>null):fetch(u).catch(()=>null)));
  done=Math.min(i+6,files.length);btn.textContent='Saving\u2026 '+Math.round(100*done/files.length)+'%';
 }
 store.set('ss:dl',{ts:Date.now(),n:files.length});
 renderHomeTab();
}

/* ---------- for you + flashcards (phase 2) ---------- */
function courseReelsFlat(){const out=[];if(!COURSE)return out;COURSE.chapters.forEach((ch,ci)=>ch.reels.forEach((r,ri)=>out.push({r,ci,ri})));return out}
function unseenReels(){return courseReelsFlat().filter(({r,ci,ri})=>{const p=store.get('ss:p:'+COURSE.chapters[ci].id,{seen:0,a:{}});return r.type==='mcq'?p.a[r.id]===undefined:p.seen<=ri})}
function shuffleA(a){for(let i=a.length-1;i>0;i--){const j=Math.floor(Math.random()*(i+1));[a[i],a[j]]=[a[j],a[i]]}return a}
function mySetReels(n){
 const out=[];
 Object.keys(localStorage).filter(k=>k.startsWith('ss:set:')).forEach(k=>{
  try{const s=JSON.parse(localStorage.getItem(k));
   if(!s||!s.reels||String(s._id||'').startsWith('rev:'))return;
   const good=s.reels.filter(r=>r&&r.type==='concept'&&r.en&&r.en.script);
   if(good.length)out.push(good[Math.floor(Math.random()*good.length)]);
  }catch(e){}});
 return shuffleA(out).slice(0,n||2);
}
function forYouReels(){
 const due=dueReviews();
 const ret=Object.keys(retryMap()).filter(reelById);
 const first=[...new Set([...due,...ret])].map(reelById).filter(Boolean);
 const firstIds=new Set(first.map(r=>r.id));
 const recent=store.get('ss:recent',[]);
 const flat=courseReelsFlat().filter(x=>!firstIds.has(x.r.id));
 const isUnseen=({r,ci,ri})=>{const p=store.get('ss:p:'+COURSE.chapters[ci].id,{seen:0,a:{}});return r.type==='mcq'?p.a[r.id]===undefined:p.seen<=ri};
 let cand=flat.filter(x=>isUnseen(x)&&!recent.includes(x.r.id));
 if(cand.length<6)cand=cand.concat(flat.filter(x=>!recent.includes(x.r.id)&&!cand.includes(x)));
 if(cand.length<6)cand=cand.concat(flat.filter(x=>!cand.includes(x)));
 shuffleA(cand);
 // interleave chapters so consecutive reels come from different topics
 const byCh={};cand.forEach(x=>{(byCh[x.ci]=byCh[x.ci]||[]).push(x)});
 const mixed=[];let left=true;
 while(left){left=false;for(const k of Object.keys(byCh)){const a=byCh[k];if(a.length){mixed.push(a.shift());if(a.length)left=true}}}
 const out=[...first,...mixed.map(x=>x.r),...mySetReels(2)].slice(0,12);
 store.set('ss:recent',recent.concat(out.map(r=>r&&r.id).filter(Boolean)).slice(-30));
 return out;
}
function startForYou(){
 const reels=forYouReels();
 if(!reels.length){toast('Nothing to mix yet - study a chapter first.');return}
 startReader({_id:'fy:'+today(),title:'For you',reels},0,true);
}
function startForYouSafe(){
 const reels=forYouReels();
 if(reels.length){startReader({_id:'fy:'+today(),title:'For you',reels},0,true);return}
 if(COURSE&&COURSE.chapters.length)startReader(COURSE.chapters[0],0);
}
function renderStories(){
 const row=$('#storyRow');if(!row||!COURSE)return;
 const sc=streakNow();
 let h='';
 if(sc>0)h+=`<span class="story dim"><span class="pring flame"><span class="pin" style="color:#ff6a00">${ic('flame',22)}</span></span><small>${sc}-day streak</small></span>`;
 h+=`<button class="story" data-st="fy"><span class="pring grad"><span class="pin">${ic('sparkle',22)}</span></span><small>For you</small></button>`;
 h+=`<button class="story" data-st="fl"><span class="pring"><span class="pin">${ic('cards',22)}</span></span><small>Flashcards</small></button>`;
 h+=`<button class="story" data-st="pl"><span class="pring"><span class="pin">${ic('flag',22)}</span></span><small>Placement</small></button>`;
 h+=COURSE.chapters.map((ch,i)=>{const pct=chapterProg(ch);
  return `<button class="story" data-ch="${i}"><span class="pring" style="--p:${pct}"><span class="pin">${i+1}</span></span><small>${esc(ch.short)}</small></button>`}).join('');
 row.innerHTML=h;
 row.querySelector('[data-st=fy]').onclick=startForYouSafe;
 row.querySelector('[data-st=fl]').onclick=startFlash;
 row.querySelector('[data-st=pl]').onclick=startPlacement;
 row.querySelectorAll('[data-ch]').forEach(b=>b.onclick=()=>startReader(COURSE.chapters[+b.dataset.ch],+b.dataset.ch));
}
function quizBank(){
 const ret=Object.keys(retryMap()).filter(id=>{const r=reelById(id);return r&&r.type==='mcq'});
 const due=dueReviews().filter(id=>{const r=reelById(id);return r&&r.type==='mcq'});
 const first=new Set([...ret,...due]);
 const all=courseReelsFlat().filter(({r})=>r.type==='mcq').map(({r})=>r);
 return [...[...first].map(reelById),...all.filter(r=>!first.has(r.id))];
}
let fdeck=[],fi=0,fflip=false,fknewN=0;
function startFlash(){
 fdeck=quizBank().slice(0,20);fi=0;fflip=false;fknewN=0;
 if(!fdeck.length){toast('No quizzes in the bank yet.');return}
 show('flash');renderFlash();
}
function renderFlash(){
 const done=fi>=fdeck.length;
 $('#fcard').hidden=done;$('#fbtns').hidden=true;$('#fdone').hidden=!done;
 if(done){$('#fdh').textContent='Deck done';$('#fdp').textContent='You knew '+fknewN+' of '+fdeck.length+' cards.'+(fknewN<fdeck.length?' Missed cards are tagged retrying and will come up in reviews.':'');return}
 const r=fdeck[fi];
 $('#fcnt').textContent=(fi+1)+'/'+fdeck.length;
 $('#fk').textContent='Question';$('#fq').textContent=r.en.question||'';$('#fa').hidden=true;$('#fhint').hidden=false;
 fflip=false;
}
function wireFlash(){
 $('#fcard').onclick=()=>{if(fflip||fi>=fdeck.length)return;fflip=true;const r=fdeck[fi];
  $('#fa').textContent='Answer: '+(r.en.options[r.answer]||'')+(r.en.explain?' - '+r.en.explain:'');$('#fa').hidden=false;$('#fhint').hidden=true;$('#fbtns').hidden=false};
 $('#fknew').onclick=()=>{const r=fdeck[fi];clearRetry(r.id);if(revMap()[r.id])bumpReview(r.id);else scheduleReview(r.id);fknewN++;fi++;renderFlash()};
 $('#fmiss').onclick=()=>{const r=fdeck[fi];markRetry(r.id);const m=revMap();if(m[r.id]){m[r.id].stage=0;m[r.id].due=Date.now()+RDAYS[0]*864e5;store.set('ss:reviews',m)}else scheduleReview(r.id);fi++;renderFlash()};
 $('#fbk').onclick=leaveToMain;
 $('#fdback').onclick=leaveToMain;
}

/* ---------- search + tags ---------- */
let sidx=[];
function buildSearch(){
 sidx=[];
 if(COURSE)COURSE.chapters.forEach((ch,ci)=>ch.reels.forEach((r,ri)=>{
  const title=r.type==='mcq'?(r.en.question||'Quick check'):r.title;
  const text=r.type==='mcq'?((r.en.options||[]).join(' ')+' '+(r.en.explain||'')):(r.en.script||'');
  sidx.push({kind:'course',ci,ri,id:r.id,title,tags:[ch.short.toLowerCase()],hay:(title+' '+text+' '+ch.short).toLowerCase()});
 }));
 store.get('ss:sets',[]).forEach(s=>{const set=store.get('ss:set:'+s.id,null);if(!set)return;
  set.reels.forEach((r,ri)=>sidx.push({kind:'set',sid:s.id,ri,title:r.title||('Card '+(ri+1)),tags:[s.name.toLowerCase()],hay:((r.title||'')+' '+((r.en&&r.en.script)||'')+' '+s.name).toLowerCase()}))});
}
function allowedIn(ch){
 const p=store.get('ss:p:'+ch.id,{seen:0,a:{}});
 for(let i=0;i<ch.reels.length;i++)if(ch.reels[i].type==='mcq'&&p.a[ch.reels[i].id]===undefined)return i;
 return ch.reels.length;
}
function runSearch(q){
 q=q.trim().toLowerCase();
 const box=$('#sres');
 if(!q){box.innerHTML='';return}
 const hits=sidx.filter(e=>e.hay.includes(q)).slice(0,8);
 box.innerHTML=hits.length?`<div class="card">`+hits.map(h=>`<button class="shrow" data-h="${esc(h.kind)}|${h.kind==='course'?h.ci+'|'+h.ri:h.sid+'|'+h.ri}"><span class="num">${h.kind==='course'?(h.ci+1):ic('cards')}</span><span style="flex:1;min-width:0"><b>${esc(h.title)}</b><small>${h.kind==='course'?esc(COURSE.chapters[h.ci].short)+' &middot; reel '+(h.ri+1):'My reels'}</small></span></button>`).join('')+`</div>`:`<div class="card"><p>No reels match "${esc(q)}".</p></div>`;
 box.querySelectorAll('[data-h]').forEach(b=>b.onclick=()=>{const [kind,a,c]=b.dataset.h.split('|');
  if(kind==='course'){const ch=COURSE.chapters[+a];startReader(ch,+a,Math.min(+c,allowedIn(ch)))}
  else openSet(a,+c)});
}
function renderTags(){
 if(!COURSE)return;
 const tr=$('#tagRow');if(!tr)return;
 tr.innerHTML=COURSE.chapters.map((ch,i)=>`<button class="tag2" data-t="${esc(ch.short.toLowerCase())}">${esc(ch.short)}</button>`).join('');
 tr.querySelectorAll('[data-t]').forEach(b=>b.onclick=()=>{$('#searchIn').value=b.dataset.t;runSearch(b.dataset.t)});
}

/* ---------- home tab ---------- */
function renderHomeTab(){
 const last=store.get('ss:last',null);
 $('#contCard').innerHTML=last?`<button class="cont" id="contBtn"><span><b>Continue studying</b><small>${esc(last.title)}</small></span><span class="play" aria-hidden="true">${IC_PLAY}</span></button>`:'';
 if(last)$('#contBtn').onclick=()=>resumeLast(last);
 const cp=courseProg();
 $('#courseArea').innerHTML=`<div class="card"><h3>C programming <span style="float:right;font-size:14px;color:var(--mut);font-weight:600">${cp}%</span></h3><p>${COURSE.chapters.length} chapters, ${COURSE.chapters.reduce((n,c)=>n+c.reels.length,0)} reels, with narration.</p><div class="pbar"><i style="width:${cp}%"></i></div><div style="margin-top:6px">`+
  COURSE.chapters.map((ch,i)=>{const pct=chapterProg(ch);
   return `<button class="row" data-ch="${i}"><span class="num">${i+1}</span><span style="flex:1;min-width:0"><b>${esc(ch.short)}</b><small>${ch.reels.length} reels</small><span class="pbar"><i style="width:${pct}%"></i></span></span><span class="pct">${pct}%</span></button>`}).join('')+`</div>`+
  (()=>{const dl=store.get('ss:dl',null);return `<button class="btn g" id="dlBtn" style="width:100%;margin-top:12px">${dl?'Saved for offline ('+dl.n+' files) - save again':'Save course for offline'}</button>`})()+`</div>`;
 const db=$('#dlBtn');if(db)db.onclick=()=>downloadCourse(db);
 $('#courseArea').querySelectorAll('[data-ch]').forEach(b=>b.onclick=()=>startReader(COURSE.chapters[+b.dataset.ch],+b.dataset.ch));
 renderStories();
 const act=store.get('ss:act',{});let wr=0,wq=0,wv=0;
 for(let i=0;i<7;i++){const a=act[dayStr(new Date(Date.now()-i*864e5))];if(a){wr+=a.reels;wq+=a.quizzes;wv+=a.reviews}}
 const rc2=$('#recapCard');rc2.hidden=(wr+wq+wv)===0;
 if(!rc2.hidden){const sn=streakNow();rc2.innerHTML=`<h3>This week</h3><p>${wr} reels studied &middot; ${wq} quizzes answered &middot; ${wv} reviews done</p><p class="note">Current streak: ${sn} day${sn===1?'':'s'}</p>`}
 const due=dueReviews().length,left=Math.max(0,15-reviewsDoneToday()),sc=streakNow();
 let chips='';
 if(due>0)chips+=left>0?`<button class="chip2" id="revChip">${Math.min(due,left)} review${Math.min(due,left)===1?'':'s'} due</button>`:`<span class="chip2 dim">Reviews done for today</span>`;
 if(sc>0)chips+=`<span class="chip2">${ic('flame',15)} ${sc}-day streak</span>`;
 const pl=store.get('ss:placed',null);
 if(pl)chips+=`<button class="chip2" id="plChip">Start with Chapter ${pl.chi+1}</button>`;
 $('#homeChips').innerHTML=chips;
 const rc=$('#revChip');if(rc)rc.onclick=startReview;
 const pc2=$('#plChip');if(pc2)pc2.onclick=()=>startReader(COURSE.chapters[pl.chi],pl.chi);
}
function resumeLast(last){
 if(last.kind==='set'){openSet(last.id,last.idx);return}
 startReader(COURSE.chapters[last.chi],last.chi,last.idx);
}

/* ---------- library tab ---------- */
function renderLibrary(){
 const sets=store.get('ss:sets',[]);
 $('#libList').innerHTML=sets.length?sets.map(s=>{
  const set=store.get('ss:set:'+s.id,null);let pct=0;
  if(set){const p=store.get('ss:p:'+s.id,{seen:0,a:{}});let done=0;set.reels.forEach((r,i)=>{if(r.type==='mcq'){if(p.a[r.id]!==undefined)done++}else if(p.seen>i)done++});pct=Math.round(100*done/set.reels.length)}
  return `<div class="librow"><button class="shrow" style="flex:1;border:0;padding:0;min-height:44px" data-open="${esc(s.id)}"><span class="num">${ic('cards')}</span><span style="flex:1;min-width:0"><b>${esc(s.name)}</b><small>${s.count} cards &middot; ${pct}% done</small><span class="pbar"><i style="width:${pct}%"></i></span></span></button><button class="del" data-del="${esc(s.id)}">Delete</button></div>`}).join('')
  :'<p style="padding:14px 0">Nothing here yet. Make reels from a file on Home, or ask for a topic on Chat.</p>';
 $('#libList').querySelectorAll('[data-open]').forEach(b=>b.onclick=()=>openSet(b.dataset.open));
 $('#libList').querySelectorAll('[data-del]').forEach(b=>b.onclick=()=>{
  const id=b.dataset.del;store.del('ss:set:'+id);store.del('ss:p:'+id);
  store.set('ss:sets',store.get('ss:sets',[]).filter(s=>s.id!==id));
  const last=store.get('ss:last',null);if(last&&last.kind==='set'&&last.id===id)store.del('ss:last');
  renderLibrary();renderHomeTab();});
}

/* ---------- custom sets ---------- */
function saveSet(name,cards,pub){
 const sets=store.get('ss:sets',[]);const id='u'+Date.now().toString(36);
 const reels=cards.map((c,i)=>({id:'u'+i,type:'concept',title:c.title||('Card '+(i+1)),en:{script:c.script||''},vis:c.vis||null,keys:c.keys||null,scene:c.scene||null,source:name}));
 store.set('ss:set:'+id,{title:name,reels,pub:!!pub});
 sets.unshift({id,name,count:reels.length,ts:Date.now()});store.set('ss:sets',sets.slice(0,30));
 return id;
}
function openSet(id,idx){const set=store.get('ss:set:'+id,null);if(!set){renderLibrary();return}set._id=id;startReader(set,id,true,idx)}
window.__ssOpenSet=openSet;

/* ---------- file parsing (on-device) ---------- */
const loaded={};
function loadLib(name,src,isMod){
 if(loaded[name])return loaded[name];
 loaded[name]=isMod?import(src).then(m=>m):new Promise((res,rej)=>{const s=document.createElement('script');s.src=src;s.onload=res;s.onerror=()=>rej(new Error('load '+name));document.head.appendChild(s)});
 return loaded[name];
}
function chunkParas(paras,minLen){
 const out=[];let cur='';
 for(const p of paras){const t=p.trim();if(!t)continue;
  if(cur.length+t.length>900&&cur.length>=minLen){out.push(cur);cur=t}else cur=cur?cur+'\n\n'+t:t}
 if(cur)out.push(cur);
 return out;
}
function parasToCards(paras,fallback){
 const chunks=chunkParas(paras,350).slice(0,40);
 return chunks.map((c,i)=>{const first=c.split('\n')[0].replace(/^#+\s*/,'').trim();
  const title=first.length<=70&&first.split(' ').length<=10?first:c.slice(0,60).trim()+'…';
  return {title:title||fallback+' '+(i+1),script:c}});
}
async function parsePdf(file){
 const pdfjs=await loadLib('pdfjs','./libs/pdf.min.mjs',true);
 pdfjs.GlobalWorkerOptions.workerSrc='./libs/pdf.worker.min.mjs';
 const pdf=await pdfjs.getDocument({data:new Uint8Array(await file.arrayBuffer())}).promise;
 const pages=[];
 for(let p=1;p<=pdf.numPages;p++){const pg=await pdf.getPage(p);const tc=await pg.getTextContent();
  const t=tc.items.map(it=>it.str).join(' ').replace(/\s+/g,' ').trim();if(t)pages.push(t)}
 if(!pages.length)throw new Error('No text found in this PDF. For a scanned page, upload a photo of it instead.');
 const chunks=chunkParas(pages,500).slice(0,40);
 return chunks.map((c,i)=>({title:'Page part '+(i+1)+': '+c.slice(0,50).trim()+(c.length>50?'…':''),script:c}));
}
function xmlText(s){return s.replace(/&lt;/g,'<').replace(/&gt;/g,'>').replace(/&quot;/g,'"').replace(/&apos;|&#39;/g,"'").replace(/&#(\d+);/g,(_,n)=>String.fromCharCode(+n)).replace(/&amp;/g,'&')}
async function parsePptx(file){
 await loadLib('jszip','./libs/jszip.min.js');
 const zip=await JSZip.loadAsync(await file.arrayBuffer());
 const names=Object.keys(zip.files).filter(n=>/^ppt\/slides\/slide\d+\.xml$/.test(n)).sort((a,b)=>+a.match(/(\d+)/)[1]-+b.match(/(\d+)/)[1]);
 if(!names.length)throw new Error('No slides found in this file.');
 const cards=[];
 for(const n of names.slice(0,40)){const xml=await zip.files[n].async('string');
  const texts=[...xml.matchAll(/<a:t>([^<]*)<\/a:t>/g)].map(m=>xmlText(m[1])).map(s=>s.trim()).filter(Boolean);
  if(!texts.length)continue;
  const body=texts.slice(1).join('. ');
  cards.push({title:texts[0].slice(0,70),script:body||texts[0]})}
 if(!cards.length)throw new Error('No slide text found in this file.');
 return cards;
}
async function parseDocx(file){
 await loadLib('mammoth','./libs/mammoth.browser.min.js');
 const r=await mammoth.extractRawText({arrayBuffer:await file.arrayBuffer()});
 const paras=r.value.split(/\n+/).map(s=>s.trim()).filter(Boolean);
 if(!paras.length)throw new Error('No text found in this file.');
 return parasToCards(paras,'Part');
}
async function shrinkPhoto(file){
 const raw=async()=>{const out=await new Promise((res,rej)=>{const r=new FileReader();r.onload=()=>res(String(r.result||''));r.onerror=rej;r.readAsDataURL(file)});return {b64:out.slice(out.indexOf(',')+1),mime:file.type||'image/jpeg'}};
 try{
  const url=URL.createObjectURL(file);
  try{
   const img=await new Promise((res,rej)=>{const i=new Image();i.onload=()=>res(i);i.onerror=rej;i.src=url});
   const max=1000,sc=Math.min(1,max/Math.max(img.width||1,img.height||1));
   if(sc<1||file.size>250000){
    const w=Math.max(1,Math.round((img.width||1)*sc)),h=Math.max(1,Math.round((img.height||1)*sc));
    const c=document.createElement('canvas');c.width=w;c.height=h;
    c.getContext('2d').drawImage(img,0,0,w,h);
    const out=c.toDataURL('image/jpeg',0.8);
    if(out&&out.length>2000)return {b64:out.slice(out.indexOf(',')+1),mime:'image/jpeg'};
   }
  }finally{URL.revokeObjectURL(url)}
 }catch(e){}
 return raw();
}
async function parseImage(file){
 const ph=await shrinkPhoto(file);
 const b64=ph.b64,mime=ph.mime;
 if(!b64)throw new Error('Could not read that photo.');
 aiCounter('Reading your photo');
 const r=await aiPostRetry({mode:'extract',imageBase64:b64,mimeType:mime},100000);
 aiStopCounter();
 const ok=r.ok,d=r.d;
 if(!ok&&r.reason==='busy')throw new Error('busy');
 if(!ok&&r.reason==='unreadable')throw new Error('ai');
 if(!ok||!d.text){throw new Error(d.message||'That photo could not be read. Try a sharper one, or a PDF of the page.')}
 const paras=String(d.text).split(/\n\s*\n+/).map(x=>x.trim()).filter(Boolean);
 if(!paras.length)throw new Error('That photo did not have readable text. Try a sharper one.');
 return parasToCards(paras,'Page');
}
async function parseTxt(file){
 const t=await file.text();
 const paras=t.split(/\n\s*\n+/).map(s=>s.trim()).filter(Boolean);
 if(!paras.length)throw new Error('This file looks empty.');
 return parasToCards(paras,'Part');
}
// One signed token per install. It is not a login; it lets the server count
// this device's AI use instead of trusting an id the client can rotate.
let SS_TOKEN='';
async function ssToken(){
 if(SS_TOKEN)return SS_TOKEN;
 const cached=store.get('ss:token','');
 if(cached){SS_TOKEN=cached;return SS_TOKEN}
 try{
  const res=await fetch('api/session',{method:'POST'});
  if(res.ok){const d=await res.json();if(d&&d.token){SS_TOKEN=d.token;store.set('ss:token',d.token)}}
 }catch(e){}
 return SS_TOKEN;
}

async function aiPost(body,timeoutMs){
 const ctrl=new AbortController();const t=setTimeout(()=>ctrl.abort(),timeoutMs||75000);
 try{
  const token=await ssToken();
  const headers={'content-type':'application/json'};
  if(token)headers['x-ss-token']=token;
  const res=await fetch('api/generate',{method:'POST',headers,body:JSON.stringify(body),signal:ctrl.signal});
  const d=await res.json().catch(()=>({}));
  return {ok:res.ok,status:res.status,d:d||{}};
 }catch(e){return {ok:false,status:0,d:{error:'busy'}}}
 finally{clearTimeout(t)}
}
let AI_T=null,AI_T0=0,AI_STATE='',AI_RETRY='';
function aiRender(){
 const box=$('#parseMsg');if(!box)return;
 const s=Math.round((Date.now()-AI_T0)/1000);
 box.innerHTML='<div class="msg"><span class="spin"></span>'+esc(AI_STATE)+'\u2026 '+s+'s'+
  (AI_RETRY?' \u2014 Gemma is busy, retrying ('+esc(AI_RETRY)+')':(s>20?' \u2014 Gemma is slow right now, still working':''))+'</div>';
}
function aiCounter(msg){AI_STATE=msg||'Writing your reels';AI_RETRY='';AI_T0=Date.now();clearInterval(AI_T);AI_T=setInterval(aiRender,1000);aiRender()}
function aiStopCounter(){clearInterval(AI_T);AI_T=null;AI_RETRY=''}
function aiRetryWait(i,tries){AI_RETRY=i+' of '+tries;aiRender()}
// One tap should ride out a one-minute busy burst: try three times, short
// jittered gap, live counter running the whole way.
async function aiPostRetry(body,timeoutMs){
 const tries=3;let last={ok:false,status:0,d:{error:'busy'}},reason='busy';
 for(let i=1;i<=tries;i++){
  last=await aiPost(body,timeoutMs);
  const err=(last.d&&last.d.error)||'';
  if(last.status===429||err==='rate_limited'){AI_RETRY='';return {ok:false,d:last.d,reason:'limited'}}
  const busy=!last.ok&&(last.status===0||last.status===503||last.status===429||err==='busy');
  const unreadable=!last.ok&&!busy;
  if(last.ok&&last.d&&(Array.isArray(last.d.cards)||last.d.text!==undefined)){AI_RETRY='';return {ok:true,d:last.d,reason:''}}
  reason=busy?'busy':(err==='cap'?'cap':'unreadable');
  if(reason==='cap')return {ok:false,d:last.d,reason:'cap'};
  if(i<tries){aiRetryWait(i,tries-1);await new Promise(r=>setTimeout(r,3800+Math.random()*1800))}
 }
 AI_RETRY='';
 return {ok:false,d:last.d,reason:reason};
}
function aiBusyRetry(file,reason,detail){
 if(reason==='limited'){
  const words=(detail&&detail.message)||'This device has made its reels for today.';
  setMsg('#parseMsg',esc(words)+' <button class="btn s" id="aiRetry" style="margin-top:10px">Try again</button>');
  const b=$('#aiRetry');if(b)b.onclick=()=>{setMsg('#parseMsg','');handleFile(file)};
  return;
 }
 const msg=reason==='unreadable'
  ?'Gemma answered with something we could not read. <button class="btn s" id="aiRetry" style="margin-top:10px">Try again</button>'
  :'Gemma is busy right now. <button class="btn s" id="aiRetry" style="margin-top:10px">Try again</button>';
 setMsg('#parseMsg',msg);
 const b=$('#aiRetry');if(b)b.onclick=()=>{setMsg('#parseMsg','');handleFile(file)};
}
function setStep(n){const w=$('#upSteps');w.hidden=false;w.querySelectorAll('span').forEach(s=>{const k=+s.dataset.s;s.className=k<n?'ok':k===n?'on':''})}
function chunkForAI(raw){
 if(!Array.isArray(raw))raw=[{title:'',script:String(raw==null?'':raw)}];
 const texts=raw.map(c=>(c&&typeof c==='object'?((c.title?c.title+'\n':'')+String(c.script==null?'':c.script)):String(c==null?'':c))).filter(t=>t&&t.trim());
 const chunks=[];let cur='';
 for(const t of texts){if(cur.length+t.length>7000&&cur){chunks.push(cur);cur=t}else cur=cur?cur+'\n\n'+t:t}
 if(cur)chunks.push(cur);
 return chunks.slice(0,6);
}
function ssDialog(msg,btns){return new Promise(res=>{const o=document.createElement('div');o.className='ssdlg';o.setAttribute('role','dialog');o.setAttribute('aria-modal','true');
 o.innerHTML='<div class="ssdbox"><p></p><div class="ssdb"></div></div>';o.querySelector('p').textContent=msg;
 btns.forEach(b=>{const e=document.createElement('button');e.className='btn'+(b.alt?' g':'');e.textContent=b.t;e.onclick=()=>{o.remove();res(b.v)};o.querySelector('.ssdb').appendChild(e)});
 document.body.appendChild(o)})}
async function handleFile(file){
 setMsg('#parseMsg','');setStep(1);
 try{
  const ext=(file.name.split('.').pop()||'').toLowerCase();
  let raw;
  if(/^image\//.test(file.type||'')||/^(jpg|jpeg|png|webp|heic|heif|gif|bmp)$/.test(ext))raw=await parseImage(file);
  else if(ext==='pdf')raw=await parsePdf(file);
  else if(ext==='pptx')raw=await parsePptx(file);
  else if(ext==='docx')raw=await parseDocx(file);
  else if(ext==='txt'||ext==='md')raw=await parseTxt(file);
  else throw new Error('That file type is not supported. Use PDF, PPTX, DOCX, TXT or MD.');
  setStep(2);
  const name=file.name.replace(/\.[^.]+$/,'');
  const chunks=chunkForAI(raw);
  $('#upSteps').hidden=true;
  const cards=[];let quiz=[];let STYLE='';
  aiCounter('Writing your reels');
  for(let i=0;i<chunks.length;i++){
   AI_STATE=chunks.length>1?'Writing your reels (part '+(i+1)+' of '+chunks.length+')':'Writing your reels';
   const r=await aiPostRetry({text:chunks[i],name,u:aiUid()},100000);
   if(!r.ok||!Array.isArray(r.d.cards)){
    if(r.reason==='cap'&&cards.length)break;
    if(r.reason==='cap')throw new Error('cap');
    if(r.reason==='limited'){const e=new Error('limited');e.detail=r.d;throw e}
    throw new Error(r.reason==='busy'?'busy':'ai');
   }
   if(!cards.length&&r.d.style)STYLE=r.d.style;
   cards.push(...r.d.cards);quiz=quiz.concat(Array.isArray(r.d.quiz)?r.d.quiz:[]);
   if(cards.length>=40)break;
  }
  aiStopCounter();
  setMsg('#parseMsg','');
  refreshQuota();
  showMaker(cards.slice(0,40),name,quiz.slice(0,5),undefined,STYLE);
 }catch(e){aiStopCounter();$('#upSteps').hidden=true;
  if(e&&e.message==='cap')setMsg('#parseMsg','Today\'s free AI limit is reached. It resets tomorrow; the built-in course and your saved reels keep working.');
  else if(e&&e.message==='limited')aiBusyRetry(file,'limited',e.detail);
  else if(e&&e.message==='busy')aiBusyRetry(file,'busy');
  else if(e&&e.message==='ai')aiBusyRetry(file,'unreadable');
  else{const m=String((e&&e.message)||'');
   const rawErr=/is not a function|is not iterable|Cannot read|undefined is not|null is not|Unexpected token|JSON/.test(m);
   setMsg('#parseMsg',rawErr?'Something went wrong while reading that file. Try again, or use a different file.':esc(m||'Could not read this file.'))}}
}

/* ---------- ask for reels (AI) ---------- */
async function refreshQuota(){
 try{
  const r=await fetch('api/quota?u='+encodeURIComponent(aiUid()));const d=await r.json();
  $('#quotaLine').textContent=d.key?`${d.remaining} AI replies left today`:'AI chat is offline until the free AI key is added.';
 }catch(e){$('#quotaLine').textContent=''}
}

/* ---------- chat (AI study agent, multi-conversation) ---------- */
let CHATS=store.get('ss:chats',null),CHATCUR=store.get('ss:chatCur',''),chatBusy=false,CHATH=[];
function chatTitle(msgs){const m=msgs.find(x=>x.role==='user');return m?String(m.text).slice(0,46):'New chat'}
function saveChats(){store.set('ss:chats',CHATS.slice(-40));store.set('ss:chatCur',CHATCUR)}
function setCur(id){
 CHATCUR=id;const c=CHATS.find(x=>x.id===id);
 CHATH=c?c.msgs:[];
 store.set('ss:chatCur',id);
}
if(!CHATS){
 CHATS=[];CHATCUR='';
 const old=store.get('ss:chat',[]);
 if(old&&old.length){const id='c'+Date.now().toString(36);CHATS.push({id,title:chatTitle(old),ts:Date.now(),msgs:old});CHATCUR=id}
 store.del('ss:chat');saveChats();
}
if(CHATCUR&&CHATS.find(x=>x.id===CHATCUR))setCur(CHATCUR);
else if(CHATS.length)setCur(CHATS[CHATS.length-1].id);
function ensureChat(){
 let c=CHATS.find(x=>x.id===CHATCUR);
 if(!c){c={id:'c'+Date.now().toString(36),title:'New chat',ts:Date.now(),msgs:[]};CHATS.push(c);CHATCUR=c.id}
 CHATH=c.msgs;return c;
}
function scrollChat(){const l=$('#chatLog');if(l)l.scrollTop=l.scrollHeight}
function fmtWhen(ts){const d=new Date(ts),n=new Date();
 const sameDay=d.toDateString()===n.toDateString();
 if(sameDay)return d.toLocaleTimeString([],{hour:'numeric',minute:'2-digit'});
 return d.toLocaleDateString([],{day:'numeric',month:'short'})}
function renderChatHist(){
 const box=$('#chatHistList');if(!box)return;
 if(!CHATS.length){box.innerHTML='<p class="note" style="padding:10px 2px">No chats yet. Ask something to start one.</p>';return}
 box.innerHTML=[...CHATS].reverse().map(c=>{
  const last=c.msgs[c.msgs.length-1];
  return `<div class="chist"><button class="chrow" data-open="${c.id}"><b>${esc(c.title)}</b><small>${last?esc(String(last.text).slice(0,60)):''}</small></button><span class="chmeta">${fmtWhen(c.ts)}</span><button class="chdel" data-del="${c.id}" aria-label="Delete chat">&times;</button></div>`}).join('');
 box.querySelectorAll('[data-open]').forEach(b=>b.onclick=()=>{setCur(b.dataset.open);showChatConv();renderChat()});
 box.querySelectorAll('[data-del]').forEach(b=>b.onclick=()=>{
  const id=b.dataset.del;
  CHATS=CHATS.filter(x=>x.id!==id);
  if(CHATCUR===id){CHATCUR=CHATS.length?CHATS[CHATS.length-1].id:'';const c=CHATS.find(x=>x.id===CHATCUR);CHATH=c?c.msgs:[]}
  saveChats();renderChatHist();renderChat();
 });
}
function showChatHist(){ $('#chatHistView').hidden=false;$('#chatConv').hidden=true;renderChatHist()}
function showChatConv(){ $('#chatHistView').hidden=true;$('#chatConv').hidden=false}
function newChat(){ const c=ensureChat(); if(c.msgs.length){CHATCUR='';ensureChat()} saveChats();showChatConv();renderChat();$('#askIn').focus()}
function mkReelsBtn(q){
 const a=document.createElement('button');a.className='mkreels';
 a.innerHTML='<svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M8 5v14l11-7z"/></svg> Make reels from this';
 a.onclick=()=>reelsFromChat(q,a);
 return a;
}
function bubble(role,text,q){
 const d=document.createElement('div');d.className='msg2 '+role;
 const b=document.createElement('div');b.className='bub';b.textContent=text;d.appendChild(b);
 if(role==='model'&&q)d.appendChild(mkReelsBtn(q));
 $('#chatLog').appendChild(d);
 return d;
}
function paintChips(){
 const c=$('#chatChips');if(!c)return;
 const last=CHATH[CHATH.length-1];
 const list=(last&&last.role==='model')
  ?['Explain it simpler','Give me an example','Why does this matter?']
  :CHATH.length?[]:['What is recursion in C?','Explain photosynthesis simply','How do I focus better for exams?'];
 c.innerHTML='';
 list.forEach(t=>{const b=document.createElement('button');b.className='chip2';b.textContent=t;b.onclick=()=>{askChat(t)};c.appendChild(b)});
}
function renderChat(){
 const l=$('#chatLog');if(!l)return;
 l.innerHTML='';
 if(!CHATH.length){
  const pf=store.get('ss:profile',{});
  const hi=pf.name?`, ${pf.name.split(' ')[0]}`:'';
  const d=document.createElement('div');d.className='msg2 model hello';
  const b=document.createElement('div');b.className='bub';
  b.textContent=`Hi${hi}! Ask me anything about what you are studying. I will explain it like a friend would, and I can turn any answer into short narrated reels.`;
  d.appendChild(b);l.appendChild(d);
 }
 CHATH.forEach(m=>bubble(m.role,m.text,m.q));
 paintChips();
 setTimeout(scrollChat,50);
}
async function typeOut(text,q){
 const d=document.createElement('div');d.className='msg2 model';
 const b=document.createElement('div');b.className='bub';d.appendChild(b);
 $('#chatLog').appendChild(d);
 const reduced=matchMedia('(prefers-reduced-motion: reduce)').matches;
 if(reduced){b.textContent=text;scrollChat()}
 else{
  let i=0;const step=Math.max(3,Math.round(text.length/80));
  await new Promise(res=>{const tick=()=>{i=Math.min(text.length,i+step);b.textContent=text.slice(0,i);scrollChat();if(i<text.length)setTimeout(tick,16);else res()};tick()});
 }
 if(q)d.appendChild(mkReelsBtn(q));
 scrollChat();
}
async function askChat(preset){
 const text=(typeof preset==='string'?preset:$('#askIn').value).trim();
 if(!text||chatBusy)return;
 chatBusy=true;$('#askGo').disabled=true;
 $('#askIn').value='';
 $('#chatLog').querySelectorAll('.msg2.hello').forEach(x=>x.remove());
 const conv=ensureChat();
 bubble('user',text);CHATH.push({role:'user',text});
 if(conv.title==='New chat')conv.title=chatTitle(CHATH);
 conv.ts=Date.now();saveChats();
 paintChips();scrollChat();
 const ty=document.createElement('div');ty.className='msg2 model typing';
 ty.innerHTML='<div class="bub"><i></i><i></i><i></i></div>';
 $('#chatLog').appendChild(ty);scrollChat();
 try{
  const pf=store.get('ss:profile',{});
  const ctrl=new AbortController();const tt=setTimeout(()=>ctrl.abort(),19000);
  let res,d;
  try{res=await fetch('api/chat',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({messages:CHATH.slice(-20).map(m=>({role:m.role,text:m.text})),profile:pf,u:aiUid()}),signal:ctrl.signal});d=await res.json().catch(()=>({}))}
  catch(e){throw new Error('busy')}finally{clearTimeout(tt)}
  if(!res.ok||!d.reply)throw new Error(d&&d.error==='cap'?'cap':'busy');
  ty.remove();
  CHATH.push({role:'model',text:d.reply,q:text});saveChats();
  await typeOut(d.reply,text);
 }catch(e){
  ty.remove();
  if(e&&e.message==='cap')bubble('model',"You have used today's free AI replies. The limit resets tomorrow; your courses, reels and uploads all keep working without it.");
  else bubble('model',"Gemma is busy right now. Ask me again in a moment.");
  scrollChat();
 }
 refreshQuota();paintChips();
 chatBusy=false;$('#askGo').disabled=false;
}
// A topic typed on the home card takes the same road as a file: one AI call,
// the same maker, the same quiz.
function reelsFromTopic(){
 const box=$('#topicIn'),btn=$('#topicGo');
 const topic=String((box&&box.value)||'').trim();
 if(topic.length<3){setMsg('#parseMsg','Type a topic first, at least three letters.');if(box)box.focus();return}
 btn.disabled=true;btn.textContent='Writing reels\u2026';
 setMsg('#parseMsg','');
 aiCounter('Writing your reels');
 aiPostRetry({topic,u:aiUid()},90000)
  .then(r=>{
   aiStopCounter();
   btn.disabled=false;btn.textContent='Make reels from this topic';
   if(!r.ok){
    if(r.reason==='limited'){aiBusyRetry(null,'limited',r.d);return}
    aiBusyRetry(null,r.reason==='unreadable'?'unreadable':'busy');
    return;
   }
   const d=r.d||{};
   const cards=(d.cards||[]).map(c=>({title:String(c.title||'').slice(0,80),script:String(c.script||''),vis:c.vis||null,keys:c.keys||null,scene:c.scene||null}));
   const quiz=(d.quiz||[]).map(x=>({question:String(x.question||''),options:(x.options||[]).map(String).slice(0,4),answer:x.answer|0,explain:String(x.explain||'')}));
   if(!cards.length){setMsg('#parseMsg','No reels came back for that topic. Try a shorter one.');return}
   if(box)box.value='';
   refreshQuota();
   showMaker(cards,topic,quiz,true,d.style);
  })
  .catch(()=>{
   aiStopCounter();btn.disabled=false;btn.textContent='Make reels from this topic';
   setMsg('#parseMsg','Could not make reels from that topic. Try again.');
  });
}

function reelsFromChat(q,btn){
 btn.disabled=true;btn.textContent='Making reels\u2026';
 const topic=String(q).slice(0,200);
 aiPost({topic,u:aiUid()},24000)
  .then(({ok,d})=>{
   if(!ok||!Array.isArray(d.cards)||!d.cards.length)throw new Error(d.error==='busy'?'busy':'ai');
   refreshQuota();
   const cards=d.cards.map(c=>({title:String(c.title||'').slice(0,80),script:String(c.script||''),vis:c.vis||null,keys:c.keys||null,scene:c.scene||null}));
   const quiz=(d.quiz||[]).map(x=>({question:String(x.question||''),options:(x.options||[]).map(String).slice(0,4),answer:x.answer|0,explain:String(x.explain||'')}));
   btn.disabled=false;btn.innerHTML='<svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M8 5v14l11-7z"/></svg> Make reels from this';
   showMaker(cards,topic,quiz,true);
  })
  .catch(()=>{
   btn.disabled=false;btn.innerHTML='<svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M8 5v14l11-7z"/></svg> Make reels from this';
   bubble('model','Gemma is busy right now. Tap Make reels from this again in a moment.');scrollChat();
  });
}
$('#chatHistBtn').onclick=()=>{const hv=$('#chatHistView');if(hv.hidden)showChatHist();else showChatConv()};
$('#chatNewBtn').onclick=()=>newChat();
function setMsg(sel,html){const e=$(sel);if(e)e.innerHTML=html?`<div class="msg">${html}</div>`:''}

/* ---------- maker (preview / edit) ---------- */
const STYLE_LABEL={whiteboard_sketch:'Whiteboard sketch',documentary:'Documentary',analogy_first:'Analogy first',misconception:'Misconception',exam_drill:'Exam drill'};
function showMaker(cards,name,quiz,pub,style){
 show('maker');
 $('#makerName').textContent='Reels from: '+name+(STYLE_LABEL[style]?' \u00b7 '+STYLE_LABEL[style]:'');
 const list=$('#mkList');list.innerHTML='';
 const addCard=(c)=>{
  const d=document.createElement('div');d.className='cardedit';d._vis=c.vis||null;d._drawing=c.drawing||null;
  d.innerHTML=`<div class="top"><span>Card ${list.children.length+1}</span><button class="x" aria-label="Remove card">Remove</button></div><input placeholder="Title" maxlength="80" aria-label="Card title"><textarea rows="4" placeholder="What this card says (spoken aloud)" aria-label="Card text"></textarea>`;
  d.querySelector('input').value=c.title||'';d.querySelector('textarea').value=c.script||'';
  d.querySelector('.x').onclick=()=>{d.remove();[...list.children].forEach((el,i)=>el.querySelector('.top span').textContent='Card '+(i+1))};
  list.appendChild(d);
 };
 cards.forEach(addCard);
 $('#mkAdd').onclick=()=>addCard({});
 $('#mkStart').onclick=async()=>{
  const out=[...list.children].map(d=>({title:d.querySelector('input').value.trim(),script:d.querySelector('textarea').value.trim(),vis:d._vis,drawing:d._drawing})).filter(c=>c.title||c.script);
  if(!out.length)return;
  const btn=$('#mkStart');if(btn.disabled)return;
  if(voice){btn.disabled=true;const todo=out.filter(c=>c.script);
   let go=true;
   while(go){let done=0,fail=0;const up=()=>{btn.textContent='Making your reels '+done+'/'+todo.length};up();
    let q=0;const worker=async()=>{while(q<todo.length&&!ttsCapHit){const c=todo[q++];const u=await ttsGet(c.script);if(!u)fail++;done++;up()}};
    await Promise.all([worker(),worker(),worker()]);
    break}
   btn.disabled=false;btn.textContent='Start studying'}
  const id=saveSet(name,out,pub);
  if(style){const s0=store.get('ss:set:'+id)||{};s0.style=style;store.set('ss:set:'+id,s0)}
  if(quiz&&quiz.length){const set=store.get('ss:set:'+id);
   const qs=quiz.filter(q=>q.question&&q.options.length>=2).map((q,i)=>({id:'uq'+i,type:'mcq',source:name,answer:Math.min(q.answer,q.options.length-1),en:q}));
   if(qs.length){const mixed=[];let qi=0;
    set.reels.forEach((r,i)=>{mixed.push(r);if(qi<qs.length&&(i+1)%3===0)mixed.push(qs[qi++])});
    while(qi<qs.length)mixed.push(qs[qi++]);
    set.reels=mixed}
   store.set('ss:set:'+id,set)}
  openSet(id);
 };
 $('#mkBack').onclick=leaveToMain;
}

/* ---------- reader ---------- */
const feed=()=>$('#feed');
let R=[],CH=null,CHI=0,CUST=null,st={},voice=store.get('ss:snd',1)!==0,cur=0,wt=null,dt=null,wtState=null,au=new Audio(),REVIEW=false;
const pkey=()=>'ss:p:'+(CUST?CUST._id:CH.id);
const load=()=>{st=store.get(pkey(),{seen:0,a:{}})};
const save=()=>store.set(pkey(),st);
const pal=[['#2b1055','#7597de','#ff6ec7','#35d0ff'],['#134e5e','#71b280','#f7ff7a','#00c9ff'],['#42275a','#734b6d','#ff9a8b','#a18cd1'],['#0f2027','#2c5364','#43e97b','#38f9d7'],['#41295a','#2f0743','#f093fb','#f5576c'],['#1d2b64','#f8cdda','#ffd1ff','#6a82fb'],['#3a1c71','#d76d77','#ffaf7b','#5b86e5'],['#141e30','#243b55','#f7971e','#ffd200']];

const GLYPH={
 sun:'<circle cx="12" cy="12" r="4.4"/><path d="M12 2.5v2.6M12 18.9v2.6M2.5 12h2.6M18.9 12h2.6M5.2 5.2l1.9 1.9M16.9 16.9l1.9 1.9M18.8 5.2l-1.9 1.9M7.1 16.9l-1.9 1.9"/>',
 leaf:'<path d="M5 19C5 10 12 4 19 4c0 7-6 15-14 15z"/><path d="M5 19C8 14 12 10 17 7"/>',
 cell:'<circle cx="12" cy="12" r="8.2"/><circle cx="12" cy="12" r="3"/>',
 circuit:'<path d="M4 8h5v8H4zM15 8h5v8h-5z"/><path d="M9 12h6"/><circle cx="12" cy="12" r="1.5"/>',
 drop:'<path d="M12 3c0 0-6 7-6 11a6 6 0 0 0 12 0c0-4-6-11-6-11z"/>',
 bulb:'<circle cx="12" cy="9.5" r="5"/><path d="M9.5 17h5M10 20h4"/>',
 gear:'<circle cx="12" cy="12" r="3.4"/><path d="M12 3v2.4M12 18.6V21M3 12h2.4M18.6 12H21M5.6 5.6l1.7 1.7M16.7 16.7l1.7 1.7M18.4 5.6l-1.7 1.7M7.3 16.7l-1.7 1.7"/>',
 book:'<path d="M4 5.5h7v13H4zM13 5.5h7v13h-7z"/><path d="M11 5.5v13"/>',
 person:'<circle cx="12" cy="8" r="3.2"/><path d="M5.5 20c1.4-3.4 3.7-5 6.5-5s5.1 1.6 6.5 5"/>',
 arrow:'<path d="M4 12h13"/><path d="M13 7.5 18 12l-5 4.5"/>',
 flask:'<path d="M9.5 3.5h5M10.5 3.5v5L5.5 18a2 2 0 0 0 1.8 3h9.4a2 2 0 0 0 1.8-3l-5-9.5v-5"/>',
 mountain:'<path d="M3 19l5.5-9 3.5 5 3-4.5L21 19z"/>'};
function compareSVG(N){
 const W=300,H=190,bw=138,bh=150;
 const box=(x,nd,mark,cls)=>{const g=nd.g?`<g class="dgi" transform="translate(${x+bw/2-12},${26})">${GLYPH[nd.g]}</g>`:'';
  return `<g class="dgn ${cls}"><rect x="${x}" y="16" width="${bw}" height="${bh}" rx="18"/>${g}<text x="${x+bw/2}" y="112" text-anchor="middle">${esc(nd.t)}</text><text class="dgm" x="${x+bw/2}" y="146" text-anchor="middle">${mark}</text></g>`;};
 return `<div class="vis vdg vdgcmp"><svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Comparison"><path class="dga" d="M${bw+8} ${16+bh/2} L ${W-bw-8} ${16+bh/2}"/>${box(8,N[0],'\u2715','bad')}${box(W-bw-8,N[1]||N[0],'\u2713','good')}</svg></div>`;
}
function radialSVG(N){
 const W=340,H=280,cx=170,cy=140,r=112,bw=100,bh=40;
 const spokes=N.slice(1,5);
 const pos=spokes.map((_,i)=>{const a=(-Math.PI/2)+(i*2*Math.PI/Math.max(spokes.length,1));return {x:cx+Math.cos(a)*r,y:cy+Math.sin(a)*r};});
 const box=(x,y,w,nd,cls)=>`<g class="dgn ${cls||''}"><rect x="${x}" y="${y}" width="${w}" height="${bh}" rx="13"/>`+
  (nd.g?`<g class="dgi" transform="translate(${x+8},${y+8})">${GLYPH[nd.g]}</g>`:'')+
  `<text x="${x+w/2+(nd.g?10:0)}" y="${y+bh/2+5}" text-anchor="middle">${esc(nd.t)}</text></g>`;
 let lines=pos.map(q=>`<path class="dga" marker-end="url(#dgah)" d="M${cx} ${cy} L ${q.x} ${q.y}"/>`).join('');
 let nodes=box(cx-64,cy-bh/2,128,N[0],'')+pos.map((q,i)=>box(q.x-bw/2,q.y-bh/2,bw,spokes[i],` style="animation-delay:${(.12+i*.14).toFixed(2)}s"`)).join('');
 return `<div class="vis vdg vdgrad"><svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Radial diagram"><defs><marker id="dgah" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse"><path d="M0 0 L10 5 L0 10 z" fill="var(--d,#9fd0ff)"/></marker></defs>${lines}${nodes}</svg></div>`;
}

function diagramSVG(nodes,edges,layout){
 const N=(nodes||[]).map(x=>{if(x&&typeof x==='object')return {t:String(x.t||x.label||'').slice(0,38),g:GLYPH[x.g]?x.g:''};return {t:String(x||'').slice(0,38),g:''};}).filter(x=>x.t).slice(0,6);
 if(layout==='compare'&&N.length>=2)return compareSVG(N);
 if(N.length<3)return '';
 if(layout==='radial')return radialSVG(N);
 const bw=196,bh=44,gap=30,W=300,H=N.length*bh+(N.length-1)*gap+18;
 const pos=N.map((_,i)=>({x:(i%2?W-bw-10:10),y:9+i*(bh+gap)}));
 let e=(Array.isArray(edges)?edges:[]).filter(p=>Array.isArray(p)&&p.length>=2&&pos[p[0]]&&pos[p[1]]&&p[0]!==p[1]);
 if(!e.length)e=N.slice(1).map((_,i)=>[i,i+1]);
 let arrows='';
 e.slice(0,8).forEach(p=>{const A=pos[p[0]],B=pos[p[1]],x1=A.x+bw/2,y1=A.y+(p[1]>p[0]?bh:0),x2=B.x+bw/2,y2=B.y+(p[1]>p[0]?0:bh);
  arrows+=`<path class="dga" marker-end="url(#dgah)" d="M${x1} ${y1} C ${x1} ${y1+(p[1]>p[0]?22:-22)}, ${x2} ${y2+(p[1]>p[0]?-22:22)}, ${x2} ${y2}"/>`;});
 let boxes='';
 N.forEach((nd,i)=>{const q=pos[i],has=!!nd.g;
  const tx=has?q.x+bw/2+14:q.x+bw/2;
  boxes+=`<g class="dgn" style="animation-delay:${(.12+i*.16).toFixed(2)}s"><rect x="${q.x}" y="${q.y}" width="${bw}" height="${bh}" rx="14"/>`+
   (has?`<g class="dgi" transform="translate(${q.x+12},${q.y+10})">${GLYPH[nd.g]}</g>`:'')+
   `<text x="${tx}" y="${q.y+bh/2+5}" text-anchor="middle">${esc(nd.t)}</text></g>`;});
 return `<div class="vis vdg"><svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Diagram of this card"><defs><marker id="dgah" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse"><path d="M0 0 L10 5 L0 10 z" fill="var(--d,#9fd0ff)"/></marker></defs>${arrows}${boxes}</svg></div>`;
}

function arcPath(p){const a0=p.a0*Math.PI/180,a1=p.a1*Math.PI/180;const x0=p.x+p.r*Math.cos(a0),y0=p.y+p.r*Math.sin(a0),x1=p.x+p.r*Math.cos(a1),y1=p.y+p.r*Math.sin(a1);const large=Math.abs(p.a1-p.a0)>180?1:0;return `M${x0.toFixed(1)} ${y0.toFixed(1)} A${p.r} ${p.r} 0 ${large} 1 ${x1.toFixed(1)} ${y1.toFixed(1)}`}
function drawingSVG(prims){
 if(!Array.isArray(prims)||!prims.length)return '';
 let out='';
 prims.forEach((p,i)=>{
  const st=`style="animation-delay:${(0.08+i*0.045).toFixed(2)}s"`;
  if(p.op==='line')out+=`<line class="dr" ${st} x1="${p.x1}" y1="${p.y1}" x2="${p.x2}" y2="${p.y2}"/>`;
  else if(p.op==='arrow')out+=`<line class="dr" ${st} x1="${p.x1}" y1="${p.y1}" x2="${p.x2}" y2="${p.y2}" marker-end="url(#drAH)"/>`;
  else if(p.op==='poly')out+=`<poly${p.closed?'gon':'line'} class="dr" ${st} points="${(p.pts||[]).map(q=>q[0]+','+q[1]).join(' ')}"/>`;
  else if(p.op==='circle')out+=`<circle class="${p.fill?'drf':'dr'}" ${st} cx="${p.x}" cy="${p.y}" r="${p.r}"/>`;
  else if(p.op==='rect')out+=`<rect class="${p.fill?'drf':'dr'}" ${st} x="${p.x}" y="${p.y}" width="${p.w}" height="${p.h}" rx="2"/>`;
  else if(p.op==='arc')out+=`<path class="dr" ${st} d="${arcPath(p)}"/>`;
  else if(p.op==='text')out+=`<text class="drt" ${st} x="${p.x}" y="${p.y}">${esc(p.t)}</text>`;
 });
 if(!out)return '';
 return `<div class="vis vdraw"><svg viewBox="-8 -8 116 116" role="img" aria-label="Drawing of this card"><defs><marker id="drAH" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="5" markerHeight="5" orient="auto-start-reverse"><path d="M0 0 L10 5 L0 10 z" fill="var(--c,#9fd0ff)"/></marker></defs>${out}</svg></div>`;
}
function visHTML(v,draw,card){
 if(!v||!v.type)return '';
 // Ladder: a hand-built board scene wins when the card's subject matches one,
 // then the model's own drawing, then the chain and glyphs, then plain text.
 const isPhoto=(v.type==='image'||v.type==='video');
 if(!isPhoto&&card&&typeof window.__ssBoardDiagram==='function'){
  const scene=window.__ssBoardDiagram(card.title||'', (card.en&&card.en.script)||'');
  if(scene)return '<div class="vis vboard">'+scene+'</div>';
 }
 if(draw&&card&&card.drawing)return drawingSVG(card.drawing);
 if(v.type==='diagram'&&draw)return diagramSVG(v.nodes,v.edges,v.layout);
 if(v.type==='process'&&draw)return diagramSVG((v.items||[]).slice(0,6),null);
 if(v.type==='process')return '<div class="vis">'+(v.items||[]).slice(0,5).map((s,i)=>`<div class="vstep" style="animation-delay:${.2+i*.55}s"><span class="vn">${i+1}</span><span>${esc(s)}</span></div>`).join('')+'</div>';
 if(v.type==='comparison')return `<div class="vis vcmp"><div class="vc"><b>${esc(v.a||'A')}</b>${(v.left||[]).slice(0,4).map((s,i)=>`<span style="animation-delay:${.3+i*.45}s">${esc(s)}</span>`).join('')}</div><div class="vc"><b>${esc(v.b||'B')}</b>${(v.right||[]).slice(0,4).map((s,i)=>`<span style="animation-delay:${.45+i*.45}s">${esc(s)}</span>`).join('')}</div></div>`;
 if(v.type==='list')return '<div class="vis">'+(v.items||[]).slice(0,6).map((s,i)=>`<div class="vli" style="animation-delay:${.15+i*.4}s"><i></i><span>${esc(s)}</span></div>`).join('')+'</div>';
 if(v.type==='formula')return `<div class="vis vform"><div class="vf">${esc(v.formula||'')}</div>${v.note?`<div class="vfn">${esc(v.note)}</div>`:''}</div>`;
 if(v.type==='code')return '<div class="vis vcode">'+(v.code||[]).slice(0,7).map((l,i)=>`<div class="vl" style="animation-delay:${.15+i*.4}s">${esc(l)||' '}</div>`).join('')+'</div>';
 if(v.type==='circuit')return `<div class="vis vcir" data-cir="${encodeURIComponent(JSON.stringify(v))}"></div>${v.note?`<div class="vnote">${esc(v.note)}</div>`:''}`;
 if(v.type==='image')return `<div class="vis vimg" data-q="${esc(v.q)}"><div class="vimgph"></div>${v.caption?`<div class="vimgcap">${esc(v.caption)}</div>`:''}<div class="vimgcr"></div></div>`;
 if(v.type==='video')return `<div class="vis vvid" data-vid="${encodeURIComponent(JSON.stringify(v))}"><div class="vimgph"></div>${v.caption?`<div class="vimgcap">${esc(v.caption)}</div>`:''}<div class="vimgcr"></div></div>`;
 if(v.type==='chart')return `<div class="vis vchart" data-chart="${encodeURIComponent(JSON.stringify(v))}"></div>`;
 if(v.type==='timeline')return `<div class="vis vtl">`+(v.events||[]).map((e,i)=>`<div class="vev" style="animation-delay:${.2+i*.5}s"><i></i><b>${esc(e.when)}</b><span>${esc(e.what)}</span></div>`).join('')+'</div>';
 if(v.type==='equation')return `<div class="vis veq">`+(v.steps||[]).map((s,i,a)=>`<div class="eqs${i===a.length-1?' fin':''}" style="animation-delay:${.15+i*.55}s">${esc(s)}</div>`).join('')+(v.note?`<div class="vfn">${esc(v.note)}</div>`:'')+'</div>';
 return `<div class="vis vkey"><span>${esc(v.keyword||'')}</span></div>`;
}

/* ---------- rich visuals: circuits, charts, real images ---------- */
const IMG_CACHE={};
function cirSym(kind){
 switch(kind){
  case 'resistor':return '<polyline points="-20,0 -12,0 -9,-8 -3,8 3,-8 9,8 12,0 20,0"/>';
  case 'capacitor':return '<line x1="-20" y1="0" x2="-3" y2="0"/><line x1="-3" y1="-9" x2="-3" y2="9"/><line x1="3" y1="-9" x2="3" y2="9"/><line x1="3" y1="0" x2="20" y2="0"/>';
  case 'inductor':return '<line x1="-20" y1="0" x2="-14" y2="0"/><path d="M-14,0 a4.5,4.5 0 0 1 9,0 a4.5,4.5 0 0 1 9,0 a4.5,4.5 0 0 1 9,0"/><line x1="13" y1="0" x2="20" y2="0"/>';
  case 'bulb':return '<line x1="-20" y1="0" x2="-9" y2="0"/><circle cx="0" cy="0" r="9"/><line x1="-6.4" y1="-6.4" x2="6.4" y2="6.4"/><line x1="-6.4" y1="6.4" x2="6.4" y2="-6.4"/><line x1="9" y1="0" x2="20" y2="0"/>';
  case 'led':return '<line x1="-20" y1="0" x2="-7" y2="0"/><polygon points="-7,-7 -7,7 5,0"/><line x1="5" y1="-7" x2="5" y2="7"/><line x1="5" y1="0" x2="20" y2="0"/><line x1="1" y1="-9" x2="7" y2="-15" class="ray"/><line x1="6" y1="-7" x2="12" y2="-13" class="ray"/>';
  case 'diode':return '<line x1="-20" y1="0" x2="-7" y2="0"/><polygon points="-7,-7 -7,7 5,0"/><line x1="5" y1="-7" x2="5" y2="7"/><line x1="5" y1="0" x2="20" y2="0"/>';
  case 'switch':return '<line x1="-20" y1="0" x2="-7" y2="0"/><circle cx="-7" cy="0" r="1.8" class="fill"/><circle cx="7" cy="0" r="1.8" class="fill"/><line x1="-7" y1="0" x2="6" y2="-11"/><line x1="7" y1="0" x2="20" y2="0"/>';
  case 'ammeter':return '<line x1="-20" y1="0" x2="-10" y2="0"/><circle cx="0" cy="0" r="10"/><text y="3.5" text-anchor="middle" class="sym-t">A</text><line x1="10" y1="0" x2="20" y2="0"/>';
  case 'voltmeter':return '<line x1="-20" y1="0" x2="-10" y2="0"/><circle cx="0" cy="0" r="10"/><text y="3.5" text-anchor="middle" class="sym-t">V</text><line x1="10" y1="0" x2="20" y2="0"/>';
  case 'motor':return '<line x1="-20" y1="0" x2="-10" y2="0"/><circle cx="0" cy="0" r="10"/><text y="3.5" text-anchor="middle" class="sym-t">M</text><line x1="10" y1="0" x2="20" y2="0"/>';
  case 'fuse':return '<line x1="-20" y1="0" x2="20" y2="0"/><rect x="-9" y="-5" width="18" height="10" rx="2"/>';
  case 'box':return '<rect x="-12" y="-8" width="24" height="16" rx="3"/>';
  default:return '';
 }
}
const BAT='<line x1="0" y1="-20" x2="0" y2="-7"/><line x1="-11" y1="-7" x2="11" y2="-7"/><line x1="-4" y1="0" x2="4" y2="0" stroke-width="4"/><line x1="0" y1="0" x2="0" y2="20"/><text x="16" y="-9" class="sym-t">+</text><text x="16" y="5" class="sym-t">&minus;</text>';
function buildCircuit(el,v){
 const comps=(v.components||[]).filter(c=>c.kind!=='battery');
 const W=300,H=196,L=56,Rt=256,T=34,B=158;
 const loop=`M${L},${(T+B)/2} L${L},${T} L${Rt},${T} L${Rt},${B} L${L},${B} L${L},${(T+B)/2}`;
 let svg=`<svg viewBox="0 0 ${W} ${H}" role="img">`;
 let dl=0;
 const place=(c,x,y,rot)=>{dl+=1;svg+=`<g class="cp" style="animation-delay:${.25+dl*.35}s" transform="translate(${x},${y})${rot?` rotate(${rot})`:''}">${cirSym(c.kind)}</g>${rot?`<text class="clab" style="animation-delay:${.45+dl*.35}s" x="${x-16}" y="${y+3.5}" text-anchor="end">${esc(c.label)}</text>`:`<text class="clab" style="animation-delay:${.45+dl*.35}s" x="${x}" y="${y+24}" text-anchor="middle">${esc(c.label)}</text>`}`};
 // battery on the left edge, vertical
 const batc=(v.components||[]).find(c=>c.kind==='battery');
 svg+=`<g class="cp" style="animation-delay:.1s" transform="translate(${L},${(T+B)/2}) rotate(90)">${BAT}</g><text class="clab" style="animation-delay:.3s" x="${L+16}" y="${(T+B)/2+3.5}" text-anchor="start">${esc(batc&&batc.label||'Cell')}</text>`;
 if(v.layout==='parallel'&&comps.length>=2){
  const M=150;
  const b1=comps.filter((c,i)=>i%2===0),b2=comps.filter((c,i)=>i%2===1);
  svg+=`<line class="wire" style="animation-delay:.05s" x1="${L}" y1="${(T+B)/2}" x2="${L}" y2="${T}"/><line class="wire" x1="${L}" y1="${T}" x2="${Rt}" y2="${T}"/><line class="wire" x1="${Rt}" y1="${T}" x2="${Rt}" y2="${B}"/><line class="wire" x1="${Rt}" y1="${B}" x2="${L}" y2="${B}"/><line class="wire" x1="${L}" y1="${B}" x2="${L}" y2="${(T+B)/2}"/>`;
  svg+=`<line class="wire" style="animation-delay:.15s" x1="${M}" y1="${T}" x2="${M}" y2="${B}"/>`;
  b1.forEach((c,i)=>place(c,Rt,58+i*((B-T-48)/Math.max(1,b1.length-1||1)),90));
  b2.forEach((c,i)=>place(c,M,58+i*((B-T-48)/Math.max(1,b2.length-1||1)),90));
  const p1=`M${L},${(T+B)/2} L${L},${T} L${Rt},${T} L${Rt},${B} L${L},${B} L${L},${(T+B)/2}`;
  const p2=`M${L},${(T+B)/2} L${L},${T} L${M},${T} L${M},${B} L${L},${B} L${L},${(T+B)/2}`;
  [p1,p2].forEach((p,bi)=>{for(let d=0;d<2;d++)svg+=`<circle class="cur" r="3.4"><animateMotion dur="${5+bi}s" begin="${-d*(2.5+bi/2)}s" repeatCount="indefinite" path="${p}"/></circle>`});
 }else{
  const slots=[[L+58,T],[L+104,T],[L+150,T],[Rt,(T+B)/2-16],[Rt,(T+B)/2+22],[L+104,B],[L+58,B],[L+150,B]];
  const rot=i=>i===3||i===4?90:0;
  const order=[0,1,2,3,5,6,7,4];
  comps.slice(0,8).forEach((c,i)=>{const s=slots[order[i]];place(c,s[0],s[1],rot(order[i]))});
  svg+=`<path class="wire loopwire" d="${loop}"/>`;
  for(let d=0;d<3;d++)svg+=`<circle class="cur" r="3.4"><animateMotion dur="5s" begin="${-d*1.66}s" repeatCount="indefinite" path="${loop}"/></circle>`;
 }
 svg+='</svg>';
 el.innerHTML=svg;
}
function buildChart(el,v){
 const W=300,H=176,padL=34,padB=26,padT=26,cw=W-padL-14,ch=H-padT-padB;
 const max=Math.max(...v.values,1);
 let svg=`<svg viewBox="0 0 ${W} ${H}" role="img"><text class="cti" x="${W/2}" y="14" text-anchor="middle">${esc(v.title||'')}</text>`;
 svg+=`<line class="ax" x1="${padL}" y1="${padT}" x2="${padL}" y2="${padT+ch}"/><line class="ax" x1="${padL}" y1="${padT+ch}" x2="${W-10}" y2="${padT+ch}"/>`;
 if(v.style==='line'){
  const pts=v.values.map((val,i)=>[padL+18+i*(cw-30)/Math.max(1,v.values.length-1),padT+ch-(val/max)*(ch-12)]);
  const d='M'+pts.map(p=>p[0].toFixed(1)+','+p[1].toFixed(1)).join(' L');
  svg+=`<path class="cline" d="${d}"/>`;
  pts.forEach((p,i)=>{svg+=`<circle class="cdot" style="animation-delay:${.5+i*.3}s" cx="${p[0]}" cy="${p[1]}" r="3.4"/><text class="cv" style="animation-delay:${.5+i*.3}s" x="${p[0]}" y="${p[1]-8}" text-anchor="middle">${v.values[i]}</text><text class="cx" x="${p[0]}" y="${padT+ch+16}" text-anchor="middle">${esc(v.labels[i])}</text>`});
  if(v.unit)svg+=`<text class="cx" x="${W-10}" y="14" text-anchor="end">${esc(v.unit)}</text>`;
 }else{
  const n=v.values.length,bw=Math.min(38,(cw-20)/n*.62);
  v.values.forEach((val,i)=>{const x=padL+14+i*(cw-20)/n+((cw-20)/n-bw)/2,h=(val/max)*(ch-14),y=padT+ch-h;
   svg+=`<rect class="bar" style="animation-delay:${.2+i*.28}s" x="${x}" y="${y}" width="${bw}" height="${h}" rx="4"/><text class="cv" style="animation-delay:${.35+i*.28}s" x="${x+bw/2}" y="${y-6}" text-anchor="middle">${val}</text><text class="cx" x="${x+bw/2}" y="${padT+ch+16}" text-anchor="middle">${esc(v.labels[i])}</text>`});
  if(v.unit)svg+=`<text class="cx" x="${W-10}" y="14" text-anchor="end">${esc(v.unit)}</text>`;
 }
 el.innerHTML=svg+'</svg>';
}
async function fetchImage(q){
 if(q in IMG_CACHE)return IMG_CACHE[q];
 try{
  const r=await fetch('/api/stock?q='+encodeURIComponent(q));const j=await r.json();
  if(j&&j.src){IMG_CACHE[q]={src:j.src,lic:j.lic||'',art:j.art||'',from:j.from||''};return IMG_CACHE[q]}
 }catch(e){}
 try{
  const ctl=new AbortController(),tt=setTimeout(()=>ctl.abort(),3000);
  const u='https://commons.wikimedia.org/w/api.php?action=query&format=json&origin=*&generator=search&gsrsearch='+encodeURIComponent(q)+'&gsrnamespace=6&gsrlimit=6&prop=imageinfo&iiprop=url%7Cextmetadata%7Cmime&iiurlwidth=900';
  let r,j;try{r=await fetch(u,{signal:ctl.signal});j=await r.json()}finally{clearTimeout(tt)}
  const pages=Object.values((j.query&&j.query.pages)||{});
  for(const p of pages){const ii=p.imageinfo&&p.imageinfo[0];if(!ii)continue;
   if(!/^image\/(jpeg|png|webp)/.test(ii.mime||''))continue;
   const em=ii.extmetadata||{};
   const lic=(em.LicenseShortName&&em.LicenseShortName.value)||'';
   let art=(em.Artist&&em.Artist.value)||'';art=art.replace(/<[^>]*>/g,'').trim().slice(0,60);if(/unknown|not provided/i.test(art))art='';
   IMG_CACHE[q]={src:ii.thumburl||ii.url,lic,art};return IMG_CACHE[q];
  }
 }catch(e){}
 IMG_CACHE[q]=null;return null;
}
async function fetchVideo(q){
 const k='v:'+q;if(k in IMG_CACHE)return IMG_CACHE[k];
 try{
  const u='https://commons.wikimedia.org/w/api.php?action=query&format=json&origin=*&generator=search&gsrsearch='+encodeURIComponent(q+' filetype:video')+'&gsrnamespace=6&gsrlimit=10&prop=imageinfo&iiprop=url%7Cextmetadata%7Cmime%7Csize%7Cderivatives&iiurlwidth=640';
  const r=await fetch(u),j=await r.json();
  const pages=Object.values((j.query&&j.query.pages)||{});
  for(const p of pages){const ii=p.imageinfo&&p.imageinfo[0];if(!ii)continue;
   if(!/^video\/(webm|mp4|ogg)$/.test(ii.mime||''))continue;
   const cands=[];
   const ders=(ii.derivatives||[]).filter(d=>d.src&&/video\/(webm|mp4)/.test(d.format||'')).sort((a,b)=>(a.width||9999)-(b.width||9999));
   for(const d of ders){if(d.width&&d.width<=640){cands.push(d.src);break}}
   const fn=(p.title||'').replace(/^File:/,'').replace(/ /g,'_');
   const hm=/^https:\/\/upload\.wikimedia\.org\/wikipedia\/commons\/([0-9a-f])\/([0-9a-f]{2})\//.exec((ii.url||'').split('?')[0]);
   if(/\.(webm|ogv|ogg|mp4)$/i.test(fn)&&hm){
    const enc=encodeURIComponent(fn);
    for(const suf of['480p.vp9.webm','360p.webm','240p.vp9.webm'])
     cands.push(`https://upload.wikimedia.org/wikipedia/commons/transcoded/${hm[1]}/${hm[2]}/${enc}/${enc}.${suf}`)}
   const orig=(ii.url||'').split('?')[0];
   if(/\.(mp4|webm)$/i.test(orig)&&(ii.size||0)<=26214400)cands.push(orig);
   if(!cands.length)continue;
   const em=ii.extmetadata||{};const lic=(em.LicenseShortName&&em.LicenseShortName.value)||'';
   let art=(em.Artist&&em.Artist.value)||'';art=art.replace(/<[^>]*>/g,'').trim().slice(0,60);if(/unknown|not provided/i.test(art))art='';
   IMG_CACHE[k]={cands,poster:(ii.thumburl||'').split('?')[0],lic,art,from:'Wikimedia Commons'};return IMG_CACHE[k]}
 }catch(e){}
 IMG_CACHE[k]=null;return null;
}
const PLAY_SVG='<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M8 5.5v13l11-6.5z"/></svg>';
const SPK_ON='<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M4 9v6h4l5 4V5L8 9H4z"/><path d="M16.5 8.6a4.4 4.4 0 0 1 0 6.8M18.8 6a8 8 0 0 1 0 12" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"/></svg>';
const SPK_OFF='<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M4 9v6h4l5 4V5L8 9H4z"/><path d="M16 9.5l5 5m0-5l-5 5" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"/></svg>';
const IC_PAUSE='<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M7 5h4v14H7zM13 5h4v14h-4z"/></svg>';
function vidOverlay(){return ''}
function wireVidTap(w,vid){
 // progress bar only; mute/pause gestures live on the reel surface (IG-style)
 if(vid){const bar=w.querySelector('.vprog i');if(bar)vid.addEventListener('timeupdate',()=>{if(vid.duration)bar.style.width=(vid.currentTime/vid.duration*100)+'%'})}
 else{const ov=w.querySelector('.vytov');if(ov)ov.addEventListener('click',e=>{e.stopPropagation();const f=w.querySelector('iframe');ytMuted=!ytMuted;if(f&&f.contentWindow)f.contentWindow.postMessage(JSON.stringify({event:'command',func:ytMuted?'mute':'unMute',args:''}),'*');flashMute(ytMuted)})}
}
let ytMuted=true;
async function hydrateVis(s){
 s.querySelectorAll('.vcir[data-cir]').forEach(el=>{try{buildCircuit(el,JSON.parse(decodeURIComponent(el.dataset.cir)))}catch(e){el.innerHTML=''}});
 s.querySelectorAll('.vchart[data-chart]').forEach(el=>{try{buildChart(el,JSON.parse(decodeURIComponent(el.dataset.chart)))}catch(e){el.innerHTML=''}});
 s.querySelectorAll('.vvid[data-vid]').forEach(async el=>{
  let v={};try{v=JSON.parse(decodeURIComponent(el.dataset.vid))}catch(e){}
  const ph=el.querySelector('.vimgph');
  if(v.yt){if(ph)ph.outerHTML=`<div class="vwrap"><iframe class="vyt" src="https://www.youtube-nocookie.com/embed/${esc(v.yt)}?autoplay=1&mute=1&controls=0&loop=1&playlist=${esc(v.yt)}&playsinline=1&rel=0&modestbranding=1&enablejsapi=1" title="Video" allow="autoplay; encrypted-media; picture-in-picture" loading="lazy"></iframe><div class="vytov" aria-label="Pause or play the clip"></div>${vidOverlay()}</div>`;
   const w=el.querySelector('.vwrap');if(w)wireVidTap(w,null);const cr=el.querySelector('.vimgcr');if(cr)cr.textContent='YouTube';return}
  const vid=v.q?await fetchVideo(v.q):null;
  if(vid&&ph){ph.outerHTML=`<div class="vwrap"><video class="vclip" src="${vid.cands[0]}"${vid.poster?` poster="${vid.poster}"`:''} muted loop playsinline autoplay preload="auto"></video>${vidOverlay()}<div class="vprog"><i></i></div></div>`;
   const w=el.querySelector('.vwrap');const vv=w&&w.querySelector('video');
   if(w)wireVidTap(w,vv);
   let ci=0;
   const vidFail=()=>{const reel=w.closest('.reel');if(reel)reel.classList.remove('immersive');w.outerHTML=`<div class="vkey"><span>${esc(v.q||'Video')}</span></div>`;const cr0=el.querySelector('.vimgcr');if(cr0)cr0.remove()};
   const next=()=>{ci++;if(ci<vid.cands.length&&document.contains(vv)){vv.src=vid.cands[ci];vv.load();vv.play().catch(()=>{});arm()}else vidFail()};
   const arm=()=>setTimeout(()=>{if(vv.readyState===0&&document.contains(vv))next()},9000);
   if(vv){vv.addEventListener('error',next);arm()}
   const cr=el.querySelector('.vimgcr');if(cr)cr.textContent=(vid.art?vid.art+' / ':'')+(vid.lic?vid.lic+' / ':'')+vid.from;}
  else if(ph){const rl=el.closest('.reel');if(rl)rl.classList.remove('immersive');ph.outerHTML=`<div class="vkey"><span>${esc(v.q||'Video')}</span></div>`;const cr=el.querySelector('.vimgcr');if(cr)cr.remove()}
 });
 s.querySelectorAll('.vimg[data-q]').forEach(async el=>{
  const q=el.dataset.q,ph=el.querySelector('.vimgph');
  const img=await fetchImage(q);
  if(img&&ph){ph.outerHTML=`<img class="vphoto" src="${img.src}" alt="${esc(q)}" loading="lazy">`;
   const cr=el.querySelector('.vimgcr');if(cr)cr.textContent=(img.art?img.art+' / ':'')+(img.lic?img.lic+' / ':'')+(img.from||'Wikimedia Commons');}
  else if(ph){const rl=el.closest('.reel');if(rl)rl.classList.remove('immersive');ph.outerHTML=`<div class="vkey"><span>${esc(q)}</span></div>`;const cr=el.querySelector('.vimgcr');if(cr)cr.remove()}
 });
}
function demoHTML(d){
 if(!d)return '';
 if(d.kind==='pipeline')return `<div class="demo"><span class="badge">${esc(d.badge||'')}</span><div class="pipe">`+d.stages.map(x=>`<div class="stg">${esc(x)}</div>`).join('')+`</div><div class="cap"></div></div>`;
 if(d.kind==='tree')return `<div class="demo"><span class="badge">${esc(d.badge)}</span> <span style="font-size:13px;opacity:.85;color:#fff">${esc(d.who)}</span><div class="tree"><div class="stg root">${esc(d.root)}</div><div class="kids">`+d.kids.map(k=>`<div class="stg kid">${esc(k)}</div>`).join('')+`</div></div><div class="cap"></div></div>`;
 if(d.kind==='tokens')return `<div class="demo"><div style="padding-top:14px">`+d.tokens.map(t=>`<span class="tok ${t[1]}"><small>${t[1]==='symbol'||t[1]==='number'?'':t[1]}</small>${esc(t[0])}</span>`).join('')+`</div><div class="qcode" style="margin-top:12px">${esc(d.bad)}</div><div class="errbox">${esc(d.err)}</div><div class="cap"></div></div>`;
 return `<div class="demo"><div class="code">`+d.code.map((l,k)=>`<div class="ln${(d.dim||[]).includes(k)?' dim':''}">${esc(l)||' '}</div>`).join('')+`</div><div class="mem"></div><div class="term"></div><div class="cap"></div></div>`;
}
const nSteps=d=>d.kind==='tree'?d.kids.length+2:d.kind==='pipeline'?d.stages.length+1:d.kind==='tokens'?d.tokens.length+3:d.steps.length;
function applyStep(s,d,k){const cap=s.querySelector('.demo .cap');if(!cap)return;
 if(d.kind==='pipeline'){s.querySelectorAll('.stg').forEach((e,j)=>e.classList.toggle('on',j<=k));cap.textContent=['Source code you write','The compiler translates it','A runnable program','The program prints output','Done'][Math.min(k,4)];return}
 if(d.kind==='tree'){s.querySelector('.root').classList.toggle('on',k>=1);s.querySelectorAll('.kid').forEach((e,j)=>e.classList.toggle('on',k>=j+2));cap.textContent=k<1?'Made in 1972':k===1?'C is the root':'Other languages borrowed its ideas';return}
 if(d.kind==='tokens'){s.querySelectorAll('.tok').forEach((e,j)=>e.classList.toggle('show',j<=k));const n=d.tokens.length;
  if(k===n){s.querySelector('.errbox').classList.remove('show');cap.textContent='Now name a variable "return"'}else if(k>n){s.querySelector('.errbox').classList.add('show');cap.textContent='return is reserved, so the compiler stops'}else cap.textContent=d.tokens[k][1]==='keyword'?'Keyword: belongs to C':d.tokens[k][1]==='identifier'?'Identifier: a name you choose':'';return}
 const p=d.steps[k];s.querySelectorAll('.code .ln').forEach((e,j)=>{e.classList.toggle('show',j<p.reveal);e.classList.toggle('hl',j===p.hl)});
 s.querySelector('.mem').innerHTML=p.mem.map(m=>`<div class="box${m.c?' c':''}"${m.w?` style="min-width:${40+m.w*14}px"`:''}><b>${esc(m.t)}</b><i>${esc(m.n)}${m.v!==undefined&&!m.w?' = '+esc(m.v):''}</i>${m.w?`<small>${esc(m.v)}</small>`:''}</div>`).join('');
 s.querySelector('.term').textContent=p.term||'';cap.textContent=p.cap||'';fitStage(s)}
let dtState=null;
function startDemo(s,r,ms){clearInterval(dt);dt=null;const d=r.demo;if(!d)return;const n=nSteps(d);dtState={s,d,ms,k:0,n};applyStep(s,d,0);const qd=dtState;dt=setInterval(()=>{qd.k++;if(qd.k<n)applyStep(s,d,qd.k);else{clearInterval(dt);if(dtState===qd)dt=null}},ms)}
function demoPause(){if(dt){clearInterval(dt);dt=null}}
function demoResume(){if(!dtState||dt||dtState.k>=dtState.n)return;const{s,d,ms,n}=dtState;const qd=dtState;dt=setInterval(()=>{qd.k++;if(qd.k<n)applyStep(s,d,qd.k);else{clearInterval(dt);if(dtState===qd)dt=null}},ms)}
function wordPause(){if(wt){clearInterval(wt);wt=null}}
function wordResume(){if(!wtState||wt)return;if(wtState.n>=wtState.ws.length)return;const q=wtState;wt=setInterval(()=>{if(q.n<q.ws.length)q.ws[q.n++].classList.add('on');else{clearInterval(wt);if(wtState===q)wt=null}},q.step)}

/* widgets */
function widgetHTML(w){
 if(w.kind==='counter')return `<div class="wid"><div class="row2">int ${w.name} = <b class="v">${w.start}</b>;</div><div class="mem"><div class="box c"><b>int</b><i>${w.name} = <span class="v">${w.start}</span></i></div></div><button data-a="-1">-1</button><button data-a="1">+1</button><button data-a="x2">x2</button><button data-a="r">reset</button></div>`;
 if(w.kind==='scanf')return `<div class="wid"><div class="row2">scanf("%d", &amp;age);</div><input type="number" inputmode="numeric" placeholder="17" value="17" aria-label="Age input"><div class="term" style="margin-top:4px"></div></div>`;
 if(w.kind==='calc')return `<div class="wid"><input type="number" class="a" value="10" aria-label="First number"> <input type="number" class="b" value="3" aria-label="Second number"><div class="out"></div></div>`;
 if(w.kind==='ifelse')return `<div class="wid"><label>age = <input type="number" value="20"></label><div class="code"><div class="ln show">if (age &gt;= 18) {</div><div class="ln show">  printf("Adult");</div><div class="ln show">} else {</div><div class="ln show">  printf("Minor");</div><div class="ln show">}</div></div><div class="term" style="margin-top:6px"></div></div>`;
 if(w.kind==='while')return `<div class="wid"><div class="code"><div class="ln show">int n = <b class="n">3</b>;</div><div class="ln show">while (n &gt; 0) {</div><div class="ln show">  printf("%d\\n", n);</div><div class="ln show">  n--;</div><div class="ln show">}</div></div><input type="range" min="1" max="8" value="3" aria-label="Starting n"><div class="hint2">Starts at 3, like the narration. Slide to change it.</div><div class="term"></div></div>`;
 if(w.kind==='switch')return `<div class="wid"><label>day = <input type="number" min="0" max="9" value="2"></label><div class="code"><div class="ln show">switch (day) {</div><div class="ln show">  case 1: printf("Monday"); break;</div><div class="ln show">  case 2: printf("Tuesday"); break;</div><div class="ln show">  default: printf("Other day");</div><div class="ln show">}</div></div><div class="hint2">Starts at 2, like the narration. Try 1, 2 or any other number.</div><div class="term" style="margin-top:6px"></div></div>`;
 if(w.kind==='loop')return `<div class="wid"><div class="row2">for (int i = 1; i &lt;= <b class="n">3</b>; i++) printf("%d\\n", i);</div><input type="range" min="1" max="10" value="3" aria-label="Loop count"><div class="hint2">Starts at 3, like the narration. Slide to change it.</div><div class="term"></div></div>`;
 if(w.kind==='lookup'){const ins=w.inputs.map(inp=>inp.type==='range'
   ?`<label>${esc(inp.label||inp.id)} <input type="range" data-id="${esc(inp.id)}" min="${inp.min}" max="${inp.max}" value="${inp.value}" aria-label="${esc(inp.label||inp.id)}"></label>`
   :`<label>${esc(inp.label||inp.id)} <select data-id="${esc(inp.id)}" aria-label="${esc(inp.label||inp.id)}">`+inp.options.map(o=>`<option${String(o)===String(inp.value)?' selected':''}>${esc(o)}</option>`).join('')+`</select></label>`).join(' ');
  return `<div class="wid"><div class="lrow">${ins}</div><div class="code"></div><div class="term"></div><div class="hint2">${esc(w.hint||'')}</div></div>`}
 return '';
}
function wireWidget(s,w){const q=x=>s.querySelector('.wid '+x);
 if(w.kind==='counter'){let v=w.start;const set=()=>s.querySelectorAll('.wid .v').forEach(e=>e.textContent=v);s.querySelectorAll('.wid button').forEach(b=>b.onclick=()=>{const a=b.dataset.a;v=a==='r'?w.start:a==='x2'?v*2:v+ +a;set()})}
 if(w.kind==='scanf'){const i=q('input'),t=q('.term'),u=()=>{const v=parseInt(i.value);t.textContent='Enter your age: '+(i.value||'')+'\n'+(isNaN(v)?'(scanf got no number)':'You are '+v)};i.oninput=u;u()}
 if(w.kind==='calc'){const a=q('.a'),b=q('.b'),o=q('.out'),u=()=>{const x=parseInt(a.value),y=parseInt(b.value);if(isNaN(x)||isNaN(y)){o.textContent='';return}
  o.innerHTML=[['+',x+y],['-',x-y],['*',x*y],['/',y===0?'crash (divide by zero)':Math.trunc(x/y)],['%',y===0?'crash (divide by zero)':x%y]].map(r=>`<div class="row2">${x} ${r[0]} ${y} = <b>${r[1]}</b></div>`).join('')};a.oninput=u;b.oninput=u;u()}
 if(w.kind==='ifelse'){const i=q('input'),t=q('.term'),ls=s.querySelectorAll('.wid .ln'),u=()=>{const v=parseInt(i.value);if(isNaN(v)){t.textContent='';return}const ad=v>=18;t.textContent=ad?'Adult':'Minor';ls.forEach((e,j)=>e.classList.toggle('hl',ad?(j===0||j===1):(j===0||j===2||j===3)))};i.oninput=u;u()}
 if(w.kind==='while'){const i=q('input'),t=q('.term'),n=q('.n'),u=()=>{const v=+i.value;n.textContent=v;t.textContent=Array.from({length:v},(_,k)=>v-k).join('\n')+'\n(loop ran '+v+' times, then n is 0 and it stops)'};i.oninput=u;u()}
 if(w.kind==='switch'){const i=q('input'),t=q('.term'),ls=s.querySelectorAll('.wid .ln'),u=()=>{const v=parseInt(i.value);if(isNaN(v)){t.textContent='';return}const k=v===1?1:v===2?2:3;t.textContent=['','Monday','Tuesday','Other day'][k];ls.forEach((e,j)=>e.classList.toggle('hl',j===k))};i.oninput=u;u()}
 if(w.kind==='loop'){const i=q('input'),t=q('.term'),n=q('.n'),u=()=>{const v=+i.value;n.textContent=v;t.textContent=Array.from({length:v},(_,k)=>k+1).join('\n')+'\n('+v+' times)'};i.oninput=u;u()}
 if(w.kind==='lookup'){const ctrls=[...s.querySelectorAll('.wid [data-id]')];
  const key=()=>w.inputs.map(inp=>ctrls.find(c=>c.dataset.id===inp.id).value).join(',');
  const u=()=>{const k=key(),lines=w.codes[k]||[],hl=w.hl[k]||[];
   s.querySelector('.wid .code').innerHTML=lines.map((l,j)=>`<div class="ln show${hl.includes(j)?' hl':''}">${esc(l)||' '}</div>`).join('');
   s.querySelector('.wid .term').textContent=w.out[k]||''};
  ctrls.forEach(c=>c.oninput=u);u()}
}

/* narration: Kokoro mp3 only - pre-rendered clips for the built-in course (including
   inside For-you/custom sets). Reels without a clip play silent with captions:
   no system voices anywhere (Sai, 6 Dec). */
let CIDS=null;
function courseIds(){if(!CIDS){CIDS=new Set();try{(COURSE?COURSE.chapters:[]).forEach(ch=>ch.reels.forEach(r=>{if(r.id)CIDS.add(r.id)}))}catch(e){}}return CIDS}
function hasMp3(r){return !!(r&&r.id&&courseIds().has(r.id))}
function stopSpeak(){try{if(window.speechSynthesis)speechSynthesis.cancel()}catch(e){}}
function deviceVoiceLang(){return store.get('ss:lang','en')==='hi'?'hi-IN':'en-IN'}
function pickDeviceVoice(lang){
 try{
  const vs=(window.speechSynthesis&&speechSynthesis.getVoices())||[];
  const want=String(lang||'en').toLowerCase().slice(0,2);
  const same=vs.filter(v=>String(v.lang||'').toLowerCase().replace('_','-').startsWith(want));
  if(!same.length)return null;
  const score=v=>{const n=String(v.name||'');let s=0;
   if(/natural|neural|enhanced|premium/i.test(n))s+=4;
   if(/google/i.test(n))s+=3;
   if(/microsoft|samsung|apple/i.test(n))s+=2;
   if(v.localService)s+=1;
   if(/compact|espeak/i.test(n))s-=2;
   return s};
  return same.slice().sort((a,b)=>score(b)-score(a))[0]||same[0];
 }catch(e){return null}
}
function speakOnDevice(txt){
 try{
  if(!window.speechSynthesis||!window.SpeechSynthesisUtterance)return false;
  const u=new SpeechSynthesisUtterance(String(txt||'').slice(0,600));
  u.lang=deviceVoiceLang();
  const v=pickDeviceVoice(u.lang);if(v)u.voice=v;
  u.rate=1;u.pitch=1;
  speechSynthesis.cancel();
  speechSynthesis.speak(u);
  return true;
 }catch(e){return false}
}

function buildReader(jumpTo){
 load();R=(CUST?CUST.reels:CH.reels);const F=feed();F.innerHTML='';
 $('#chTitle').textContent=CUST?CUST.title:('Chapter '+(CHI+1)+': '+CH.short);
 const sty=(CUST&&CUST.style)||'',styName=sty?(STYLE_LABEL[sty]||''):'';
 R.forEach((r,i)=>{const p=pal[i%pal.length],s=document.createElement('section');s.className='reel';
 if(r.type==='concept'&&!hasMp3(r)&&r.vis&&(r.vis.type==='video'||(r.vis.type==='image'&&!sty))&&r.en&&r.en.script)r.vis={type:'concept'};
 if(r.type==='concept'&&r.vis&&(r.vis.type==='video'||(r.vis.type==='image'&&!sty)))s.classList.add('immersive');if(r.type==='concept')s.classList.add('cr');if(r.type==='concept')s.classList.add('vb');if(sty)s.dataset.style=sty;else s.style.cssText=`--a:${p[0]};--b:${p[1]};--c:${p[2]};--d:${p[3]}`;
  let h='<div class="bg"></div><div class="in">';
  if(r.type==='concept'&&r.scene&&Array.isArray(r.scene.pieces)&&r.scene.pieces.length<6&&!r.demo&&!r.widget&&typeof autoScene==='function'&&r.en&&r.en.script&&String(r.id||'').charAt(0)==='u')r.scene=null;
  if(r.type==='concept'&&!r.scene&&!r.demo&&!r.widget&&(!r.vis||r.vis.type==='concept'||r.vis.type==='code')&&typeof autoScene==='function'&&r.en&&r.en.script)r.scene=autoScene(r.title,r.en.script,r.vis&&r.vis.type==='code'?r.vis.code:null,r.keys);
  if(r.type==='concept'){h+=`<div class="tag">Concept ${i+1}${styName?`<span class="stn">${esc(styName)}</span>`:''}</div><h2>${esc(r.title)}</h2>`+(r.widget?`<div class="pill"><button class="on" data-m="w">Watch</button><button data-m="t">Try it</button></div>`:'')+`<div class="stage">${r.scene?sceneHTML(r.scene,r.title):(r.demo?demoHTML(r.demo):visHTML(r.vis,!!sty,r))}</div>${r.scene?`<div class="sc sc1">${r.scene.steps?'<div class="scpath">'+r.scene.steps.map(st=>'<span class="scstep" data-t="'+st.t+'"><i></i>'+esc(st.label)+'</span>').join('')+'</div>':''}<span class="w1"></span></div>`:`<div class="sc sc1">${esc(shortLine(r)).split(' ').map(w=>`<span class="w">${w} </span>`).join('')}</div>`}`+(!hasMp3(r)?'<div class="novoice">'+(r.en&&r.en.script&&voice?'Preparing voice\u2026':'Voice not available for this reel')+'</div>':'')+(r.id?`<div class="rail2"><button class="r2" data-share aria-label="Send this reel to a friend"><span class="ric">${ic('share',27)}</span></button><button class="r2${isSaved(lid(r.id))?' saved':''}" data-save="${lid(r.id)}" aria-label="Save this reel"><span class="ric">${ic('bm',27)}</span></button></div>`:'')}
  else{const o=r.en.options,retried=retryMap()[r.id];h+=`<div class="tag">Quick check${retried?' <span class="retrytag">&middot; retrying</span>':''}</div><h2>${esc(r.en.question)}</h2>`+(r.code?`<div class="qcode">${esc(r.code)}</div>`:'')+o.map((x,k)=>`<button class="opt" data-k="${k}">${esc(x)}</button>`).join('')+`<div class="ex">${esc(r.en.explain||'')}</div><div class="lock">Answer to continue</div>`}
  h+=`<button class="rep" data-rep="${i}">Report a mistake</button></div>`+(i===0?'<div class="hint">Swipe up for the next reel. Tap to pause, double-tap to like, hold to freeze.</div>':'');
  s.innerHTML=h;F.appendChild(s);hydrateVis(s);fitStage(s);if(r.type==='concept'){try{decorateStage(s,r)}catch(e){}}
  if(r.type==='mcq'){if(st.a[r.id]!==undefined)reveal(s,r,st.a[r.id]);s.querySelectorAll('.opt').forEach(b=>b.onclick=()=>{
   if(st.a[r.id]===r.answer)return;
   const k=+b.dataset.k;
   if(k===r.answer){st.a[r.id]=k;save();clearRetry(r.id);const tg=s.querySelector('.retrytag');if(tg)tg.remove();reveal(s,r,k);prog();completeReel(r);const rc=b.getBoundingClientRect();confetti(rc.left+rc.width/2,rc.top+rc.height/2)}
   else{markRetry(r.id);revealWrong(s,r,k);const tg=s.querySelector('.tag');if(tg&&!tg.querySelector('.retrytag')){const sp=document.createElement('span');sp.className='retrytag';sp.textContent=' \u00b7 retrying';tg.appendChild(sp)}}
  });s.querySelector('[data-rep]').onclick=()=>openReport(r)}
  else{const stage=s.querySelector('.stage');
   const sh=s.querySelector('[data-share]');if(sh)sh.onclick=()=>{sh.classList.add('press');setTimeout(()=>sh.classList.remove('press'),420);const pl={id:r.id?lid(r.id):'',title:r.title||'A study reel',chapter:CUST?CUST.title:('Chapter '+(CHI+1)+': '+CH.short)};if(window.__ssOpenShare)window.__ssOpenShare(pl);else toast('Sign in and make a profile to send reels to friends')};
   const sv=s.querySelector('[data-save]');if(sv)sv.onclick=()=>{const on=!isSaved(sv.dataset.save);setSave(sv.dataset.save,on);sv.classList.toggle('saved',on);sv.classList.add('press');setTimeout(()=>sv.classList.remove('press'),420);toast(on?'Saved':'Removed from saved')};
   s.querySelectorAll('.pill button').forEach(b=>b.onclick=()=>{r.__w=b.dataset.m==='t';s.querySelectorAll('.pill button').forEach(x=>x.classList.toggle('on',x===b));
    if(r.__w){clearInterval(dt);stage.innerHTML=widgetHTML(r.widget);wireWidget(s,r.widget);fitStage(s)}else{stage.innerHTML=demoHTML(r.demo);fitStage(s);play(i)}});
   s.querySelector('[data-rep]').onclick=()=>openReport(r)}
 });
 const fin=document.createElement('section');fin.className='reel fin';fin.style.cssText='--a:#0f3d2e;--b:#1b6b4a;--c:#43e97b;--d:#38f9d7';fin.innerHTML='<div class="bg"></div><div class="in"><h2 id="fh"></h2><div class="sc" id="fs"></div><button class="btn" id="nx"></button><div class="sw" id="fv"></div></div>';F.appendChild(fin);
 fin.querySelector('#nx').onclick=()=>{
  if(CUST){leaveToMain();return}
  if(CHI<COURSE.chapters.length-1)startReader(COURSE.chapters[CHI+1],CHI+1);
  else{leaveToMain()}
 };
 [...F.children].forEach((c,i)=>{c.dataset.i=i;io.observe(c)});
 if(F.children[0])F.children[0].classList.add('live');
 F.scrollTop=0;cur=0;prog();renderStreak();
 $('#vkb').style.display='none';
 updateSpd();
 if(jumpTo>0){setTimeout(()=>{const t=Math.min(jumpTo,F.children.length-1);F.scrollTop=F.children[t].offsetTop},60)}
 // prefetch this chapter's clips into the service-worker cache for offline use
 setTimeout(()=>{R.forEach(r=>{if(!hasMp3(r))return;try{fetch('audio/'+vk+'/'+r.id+'.mp3')}catch(e){}})},1500);
}
function reveal(s,r,k){s.querySelectorAll('.opt').forEach((b,j)=>{b.disabled=true;if(j===r.answer)b.classList.add('ok')});s.querySelector('.ex').classList.add('on');s.querySelector('.lock').textContent=k===r.answer?'Correct':'Not quite. Tap the right answer to continue.'}
function revealWrong(s,r,k){s.__miss=(s.__miss||0)+1;s.querySelectorAll('.opt').forEach((b,j)=>{if(j===k){b.classList.add('no');b.disabled=true}});const lk=s.querySelector('.lock');if(s.__miss>=2){s.querySelectorAll('.opt').forEach((b,j)=>{if(j===r.answer)b.classList.add('ok')});s.querySelector('.ex').classList.add('on');lk.textContent='Not quite. Here is the answer, tap it to continue.'}else{lk.textContent='Not quite. Almost everyone picks that. Look again and try another option.'}}
const allowed=()=>{for(let i=0;i<R.length;i++)if(R[i].type==='mcq'&&st.a[R[i].id]===undefined)return i;return R.length};
function prog(){
 $('#cnt').textContent=Math.min(cur+1,R.length)+'/'+R.length;
 const rpi=$('#rprog i');if(rpi){const Fn=feed().children.length;rpi.style.width=(Fn>1?(Math.min(cur,Fn-1)/(Fn-1)*100):0)+'%'}
 const seen=R.filter((r,i)=>r.type==='concept'?st.seen>i:st.a[r.id]!==undefined).length;
 const done=seen===R.length,q=R.filter(r=>r.type==='mcq'),ok=q.filter(r=>st.a[r.id]===r.answer).length;
 $('#fh').textContent=done?(CUST?'Set complete':'Chapter complete'):'Not finished yet';
 $('#fs').textContent=done?('You finished all '+R.length+' reels.'+(q.length?' Quiz score: '+ok+' of '+q.length+'.':'')):'Finish every reel and answer every quiz to complete this.';
 $('#nx').textContent=CUST?'Back home':(CHI<COURSE.chapters.length-1?'Next: '+COURSE.chapters[CHI+1].short:'Back home');
 $('#fv').textContent=CUST?(R.some(hasMp3)?'Voice: Kokoro TTS (Apache-2.0)':'Voice: auto free TTS (Aura)'):'Voice: Kokoro TTS (Apache-2.0)';
}
function noteLast(){if(CUST&&/^(rev|fy|pl):/.test(String(CUST._id||'')))return;store.set('ss:last',CUST?{kind:'set',id:CUST._id,idx:cur,title:CUST.title+' · card '+(cur+1)}:{kind:'course',chi:CHI,idx:cur,title:'Chapter '+(CHI+1)+': '+CH.short+' · reel '+(cur+1)})}
const ttsP={};let ttsCapHit=false,ttsAiLimit=false;
function ttsGet(txt){txt=String(txt||'').trim();if(!txt)return Promise.resolve(null);const key=txt.length+':'+txt.slice(0,48);
 if(ttsP[key])return ttsP[key];
 ttsP[key]=(async()=>{for(let t=0;t<2;t++){try{const res=await fetch('api/tts',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({text:txt.slice(0,1200),u:aiUid(),voice:vk,lang:(store.get('ss:lang','en')||'en')})});
   if(res.status===429){ttsCapHit=true;delete ttsP[key];return null}
   if(!res.ok){const j=await res.json().catch(()=>({}));if(j.error==='ailimit'){ttsCapHit=true;ttsAiLimit=true;delete ttsP[key];return null}throw new Error('tts')}const b=await res.blob();if(!b||b.size<100)throw new Error('tts');return URL.createObjectURL(b)}catch(e){await new Promise(r=>setTimeout(r,700))}}
  delete ttsP[key];return null})().then(u=>{if(!u)delete ttsP[key];return u});
 return ttsP[key]}
function ttsFor(r,s,i){const txt=((r.en&&r.en.script)||'').trim();if(!txt)return;
 for(let j=i+1;j<=i+3&&j<R.length;j++){const n=R[j];if(n&&n.en&&n.en.script&&!hasMp3(n))ttsGet(n.en.script)}
 ttsGet(txt).then(u=>{const lbl=s&&s.querySelector('.novoice');
  if(!u){if(speakOnDevice(txt)){if(lbl)lbl.remove();return}if(lbl)lbl.textContent='Voice not available for this reel';return}
  if(cur!==i||R[cur]!==r)return;if(lbl)lbl.remove();au.playbackRate=speed;au.onloadedmetadata=null;au.onerror=null;au.onended=()=>{if(cur===i)autoNext(i,150)};au.src=u;au.play().catch(()=>{needSoundTap=true;if(!soundToastShown){soundToastShown=true;toast('Tap anywhere for sound')}});if(s)s.__scTTS=true})}
// A reel card shows a few words, not its script. The script is what the voice
// says; on screen only a short line names the idea.
function shortLine(r){
 const v=(r&&r.vis)||{};
 const ttl=String((r&&r.title)||'').trim();
 if(ttl)return ttl.split(/\s+/).slice(0,5).join(' ');
 if(v.keyword)return String(v.keyword).slice(0,42);
 if(v.type==='diagram'&&Array.isArray(v.nodes)&&v.nodes.length){
  const n=v.nodes[0];const t=(typeof n==='string')?n:(n&&n.t);
  if(t)return String(t).slice(0,42);
 }
 if(v.type==='process'&&Array.isArray(v.items)&&v.items.length)return String(v.items[0]).slice(0,42);
 if(v.type==='comparison'&&v.a)return String(v.a).slice(0,42);
 const t=String((r&&r.title)||'').trim();
 return t.split(/\s+/).slice(0,5).join(' ');
}

// Beat timeline for a reel card: the camera drifts toward the part the card is
// about, labels pop in one at a time, and the short line rises word by word.
function decorateStage(s,r){
 if(!s)return;
 const svg=s.querySelector('.stage svg');
 if(svg){
  let fx=50,fy=50;
  try{
   const focus=svg.querySelector('circle,rect,polygon');
   const vb=svg.viewBox&&svg.viewBox.baseVal;
   if(focus&&vb&&vb.width&&vb.height){
    const b=focus.getBBox();
    fx=((b.x+b.width/2-vb.x)/vb.width)*100;
    fy=((b.y+b.height/2-vb.y)/vb.height)*100;
    if(!isFinite(fx)||!isFinite(fy)){fx=50;fy=50}
    fx=Math.min(88,Math.max(12,fx));fy=Math.min(88,Math.max(12,fy));
   }
  }catch(e){}
  svg.style.setProperty('--fx',fx.toFixed(1)+'%');
  svg.style.setProperty('--fy',fy.toFixed(1)+'%');
  const title=String((r&&r.title)||'').trim().toLowerCase();
  [...svg.querySelectorAll('text')].forEach(t=>{if(title&&t.textContent.trim().toLowerCase()===title)t.remove()});
  // Animate the scene's own shapes in document order: strokes draw themselves,
  // filled shapes scale up in place, labels pop. The subject stays drawn.
  let step=0;
  [...svg.children].forEach(el=>{
   const tag=(el.tagName||'').toLowerCase();
   if(tag==='defs'||tag==='marker')return;
   const delay=(0.15+step*0.32).toFixed(2)+'s';
   if(tag==='text'){el.style.animationDelay=delay;el.classList.add('pop');}
   else if(tag==='line'||tag==='polyline'||tag==='polygon'||tag==='path'){el.style.animationDelay=delay;el.classList.add('draw');}
   else {el.style.animationDelay=delay;el.classList.add('pop');}
   step++;
  });
 }
 [...s.querySelectorAll('.sc .w')].forEach((w,i)=>{w.style.animationDelay=(0.1+i*0.22).toFixed(2)+'s';w.classList.add('rise')});
}

function fitStage(s){const st=s&&s.querySelector('.stage');if(!st)return;const d=st.querySelector('.demo,.wid');if(!d)return;d.style.transform='';const sw=st.clientWidth,sh=st.clientHeight,dw=d.offsetWidth,dh=d.offsetHeight;if(!sw||!sh||!dw||!dh)return;const k=Math.min(1.14,sw/dw,sh/dh);if(k<0.995)d.style.transform='scale('+k.toFixed(3)+')'}
window.addEventListener('resize',()=>{document.querySelectorAll('.reel.cr').forEach(fitStage)});
let atT=null;
// Hands-off playback: a reel moves on by itself when its voice ends, or after
// a timed read of the script when no voice is available.
function autoNext(i,ms){
 clearTimeout(atT);
 atT=setTimeout(()=>{
  if(cur!==i)return;
  const F=feed(),nx=F&&F.children[i+1];
  if(nx)nx.scrollIntoView({behavior:'smooth',block:'start'});
 },Math.max(2000,ms||0));
}
function speechMs(r){
 const txt=String((r&&r.en&&r.en.script)||'').trim();
 const words=txt?txt.split(/\s+/).length:8;
 return Math.min(26000,Math.max(4000,words*430+900));
}
function play(i){clearTimeout(atT);clearInterval(wt);clearInterval(dt);wt=null;dt=null;wtState=null;dtState=null;tapPaused=false;au.pause();stopSpeak();const F=feed(),s=F.children[i];if(!s||i>=R.length)return;const r=R[i];cur=i;
 noteLast();
 if(r.type==='concept'){const ws=[...s.querySelectorAll('.w')];ws.forEach(w=>w.classList.remove('on'));
  const timerStart=ms=>{if(r.demo&&!r.__w)startDemo(s,r,Math.max(ms*Math.max(ws.length,1)/Math.max(nSteps(r.demo),1),1100));wtState={ws,n:0,step:ms/speed};const q=wtState;wt=setInterval(()=>{if(q.n<q.ws.length)q.ws[q.n++].classList.add('on');else{clearInterval(wt);if(wtState===q)wt=null}},ms/speed)};
  const dur=speechMs(r);s.style.setProperty('--cdur',(dur/1000).toFixed(1)+'s');
  if(voice&&hasMp3(r)){
   au.playbackRate=speed;
   au.onended=()=>{if(cur===i)autoNext(i,150)};
   au.onloadedmetadata=()=>{timerStart(Math.max(au.duration-1.5,2)*1000/Math.max(ws.length,1));const ms=Math.max(2000,(au.duration/speed)*1000+250);s.style.setProperty('--cdur',(ms/1000).toFixed(1)+'s');autoNext(i,ms+150)};
   au.onerror=()=>{timerStart(300);autoNext(i,dur)};au.src='audio/'+vk+'/'+r.id+'.mp3';au.play().catch(()=>{needSoundTap=true;if(!soundToastShown){soundToastShown=true;toast('Tap anywhere for sound')}timerStart(300);autoNext(i,dur)})
  }else{timerStart(300);autoNext(i,dur);if(voice&&r.en&&r.en.script)ttsFor(r,s,i)}
  if(st.seen<i+1){st.seen=i+1;save();completeReel(r)}
  if(r.scene&&!r.__w&&typeof scenePlay==='function'){s.__scData=r.scene;s.__scSent=undefined;s.__scHasAudio=hasMp3(r);scenePlay(s)}}
 else if(voice&&hasMp3(r)){au.playbackRate=speed;au.onloadedmetadata=null;au.onerror=null;au.src='audio/'+vk+'/'+r.id+'.mp3';au.play().catch(()=>{needSoundTap=true;if(!soundToastShown){soundToastShown=true;toast('Tap anywhere for sound')}})}
 /* preload the next reel: hydrate its visuals and prefetch its narration clip */
 if(i+1<R.length){const nxS=F.children[i+1];if(nxS){try{hydrateVis(nxS)}catch(e){}}const nr=R[i+1];if(nr&&hasMp3(nr)){try{fetch('audio/'+vk+'/'+nr.id+'.mp3')}catch(e){}}}
}
const io=new IntersectionObserver(es=>es.forEach(e=>{const on=e.isIntersecting&&e.intersectionRatio>.6;e.target.classList.toggle('live',on);e.target.querySelectorAll('video.vclip').forEach(v=>{if(on)v.play().catch(()=>{});else v.pause()});if(on){const i=+e.target.dataset.i;if(isNaN(i))return;const lim=allowed();if(i>lim){feed().children[lim].scrollIntoView({behavior:'smooth'});return}cur=i;prog();play(i)}}),{root:$('#feed'),threshold:[.6]});
function startReader(chapter,idx,custom,jumpTo){
 stopAll();
 if(typeof custom==='number'){jumpTo=custom;custom=false}
 if(custom){CUST=chapter;CH=null;CHI=0}else{CUST=null;CH=chapter;CHI=idx}
 REVIEW=!!(custom&&CUST&&String(CUST._id||'').startsWith('rev:'));
 show('reader');buildReader(jumpTo||0);
}
function stopAll(){clearInterval(wt);clearInterval(dt);au.pause();stopSpeak()}
function leaveToMain(fromPop){
 if(!fromPop){const vis=[...document.querySelectorAll('.view')].find(v=>!v.hidden);navBack(vis?{view:vis.id}:null);return}
 const sid=CUST?String(CUST._id||''):'';
 stopAll();closeSheets();show('main',true);renderHomeTab();setTab(curTab,true);
 if(sid.startsWith('pl:')){
  const p=store.get('ss:p:'+sid,{a:{}});
  let placed=COURSE.chapters.length-1;
  for(let i=0;i<COURSE.chapters.length;i++){const q=COURSE.chapters[i].reels.find(r=>r.type==='mcq');if(q&&p.a[q.id]!==q.answer){placed=i;break}}
  store.set('ss:placed',{chi:placed,ts:Date.now()});
  renderHomeTab();
  setTimeout(()=>toast('Placement: start with Chapter '+(placed+1)),300);
 }
}

/* centre flash for pause/mute */
function flashIcon(svg){let f=$('#mflash');if(!f)return;f.innerHTML=svg;f.classList.add('on');clearTimeout(flashIcon.t);flashIcon.t=setTimeout(()=>f.classList.remove('on'),700)}
function flashMute(muted){flashIcon(muted?SPK_OFF:SPK_ON)}
function flashPause(paused){flashIcon(paused?IC_PAUSE:IC_PLAY)}
function narrationPause(){au.pause()}
function narrationResume(){if(!voice)return;if(au.src&&!au.ended)au.play().catch(()=>{})}
/* IG-style gestures on the feed, on Pointer Events so real Android touch works:
   tap = pause/play (centre icon flash), double-tap = like with heart burst,
   long-press = hold (pause + hide UI), vertical swipe = native scroll (touch-action: pan-y).
   Sound is controlled only by the speaker icon, top right. */
function buzz(ms){try{if(navigator.vibrate)navigator.vibrate(ms)}catch(e){}}
let holdT=null,holding=false,tapPaused=false,pdX=0,pdY=0,pMoved=false,tapTimer=null,lastTapT=0,lastTapX=0,lastTapY=0,needSoundTap=false,soundToastShown=false;
const readerEl=$('#reader');
function interactiveTap(t){return !!(t.closest('button,input,select,textarea,a,.wid,.opt,.pill,label,.vwrap'))}
function pauseAll(){const s=feed().children[cur];if(s){const v=s.querySelector('video.vclip');if(v)v.pause()}au.pause();wordPause();demoPause()}
function resumeIfClear(){if(holding||tapPaused)return;const s=feed().children[cur];if(s){const v=s.querySelector('video.vclip');if(v)v.play().catch(()=>{})}narrationResume();wordResume();demoResume()}
function holdPauseOn(){
 holding=true;
 pauseAll();
 readerEl.classList.add('holding');
 buzz(8);
}
function holdPauseOff(){
 if(!holding)return;
 holding=false;
 readerEl.classList.remove('holding');
 resumeIfClear();
}
feed().addEventListener('contextmenu',e=>e.preventDefault());
feed().addEventListener('pointerdown',e=>{
 if(e.button>0)return;
 pdX=e.clientX;pdY=e.clientY;pMoved=false;
 clearTimeout(holdT);holdT=null;
 if(interactiveTap(e.target))return;
 holdT=setTimeout(holdPauseOn,350);
});
feed().addEventListener('pointermove',e=>{
 if(holding&&(Math.abs(e.clientX-pdX)>12||Math.abs(e.clientY-pdY)>12))holdPauseOff();
 if(holdT&&(Math.abs(e.clientX-pdX)>12||Math.abs(e.clientY-pdY)>12)){pMoved=true;clearTimeout(holdT);holdT=null}
});
feed().addEventListener('pointerup',e=>{
 clearTimeout(holdT);holdT=null;
 if(holding){holdPauseOff();return}
 if(pMoved)return;
 if(Math.abs(e.clientX-pdX)>12||Math.abs(e.clientY-pdY)>12)return;
 if(interactiveTap(e.target))return;
 if(needSoundTap){needSoundTap=false;tapPaused=false;play(cur);return}
 const now=Date.now(),cx=e.clientX,cy=e.clientY;
 if(now-lastTapT<300&&Math.abs(cx-lastTapX)<44&&Math.abs(cy-lastTapY)<66){
  lastTapT=0;clearTimeout(tapTimer);likeCurrent(cx,cy);buzz(15);return}
 lastTapT=now;lastTapX=cx;lastTapY=cy;
 tapTimer=setTimeout(()=>{tapPaused=!tapPaused;flashPause(tapPaused);if(tapPaused)pauseAll();else resumeIfClear();buzz(6)},280);
});
feed().addEventListener('pointercancel',()=>{clearTimeout(holdT);holdT=null;if(holding)holdPauseOff()});
feed().addEventListener('dragstart',e=>e.preventDefault());

/* reader chrome */
$('#bk').onclick=leaveToMain;
/* thin progress bar with drag-to-scrub across the reel set */
const rprogEl=$('#rprog');
let scrubbing=false;
function scrubTo(x){const F=feed(),n=F.children.length;if(n<2)return;const rc=rprogEl.getBoundingClientRect();const ratio=Math.min(1,Math.max(0,(x-rc.left)/rc.width));const idx=Math.round(ratio*(n-1));const t=F.children[idx];if(t&&idx!==cur)F.scrollTop=t.offsetTop}
rprogEl.addEventListener('pointerdown',e=>{scrubbing=true;try{rprogEl.setPointerCapture(e.pointerId)}catch(err){}buzz(4);scrubTo(e.clientX)});
rprogEl.addEventListener('pointermove',e=>{if(scrubbing)scrubTo(e.clientX)});
rprogEl.addEventListener('pointerup',()=>{scrubbing=false});
rprogEl.addEventListener('pointercancel',()=>{scrubbing=false});
const sndB=$('#snd');
const paintSnd=()=>{sndB.classList.toggle('on',voice);sndB.innerHTML=voice?SPK_ON:SPK_OFF;sndB.setAttribute('aria-label',voice?'Voice on':'Voice off')};
paintSnd();
sndB.onclick=()=>{voice=!voice;store.set('ss:snd',voice?1:0);paintSnd();if(!voice){au.pause();stopSpeak()}else play(cur)};
const vkb=$('#vkb');vkb.textContent=vk==='mi'?'Michael':'Heart';
vkb.onclick=()=>{vk=vk==='mi'?'en':'mi';store.set('ss:vk',vk);vkb.textContent=vk==='mi'?'Michael':'Heart';syncSeg();if(voice&&!CUST)play(cur)};
const spdb=$('#spd');
function updateSpd(){spdb.textContent=speed+'\u00d7';syncSeg()}
spdb.onclick=()=>{speed=speed===0.75?1:speed===1?1.25:0.75;store.set('ss:speed',speed);au.playbackRate=speed;updateSpd();if(voice&&!CUST)play(cur)};

/* comments (on-device) */
let curComLid=null;
function comCount(l){return store.get('ss:com:'+l,[]).length}
function renderComments(){
 const list=store.get('ss:com:'+curComLid,[]);
 $('#comList').innerHTML=list.length?list.map(c=>`<div class="com"><b>You</b><span>${esc(c.t)}</span><small>${new Date(c.ts).toLocaleDateString()}</small></div>`).join(''):'<p class="note">No comments yet. Comments stay on this device.</p>';
}
function openComments(l){curComLid=l;renderComments();openSheet('#comSheet')}
$('#comSend').onclick=()=>{
 const v=$('#comIn').value.trim();if(!v||!curComLid)return;
 const list=store.get('ss:com:'+curComLid,[]);list.unshift({t:v,ts:Date.now()});
 store.set('ss:com:'+curComLid,list.slice(0,100));
 $('#comIn').value='';renderComments();
 document.querySelectorAll('[data-com]').forEach(b=>{if(b.dataset.com===curComLid){const c=b.querySelector('.cc');if(c){const n=comCount(curComLid);c.hidden=!n;c.textContent=n}}});
};
/* sheets */
function openSheet(id){$(id).hidden=false;navPush({kind:'sheet',id})}
function closeSheets(){document.querySelectorAll('.sheet').forEach(s=>{if(s.id!=='onboard')s.hidden=true})}
document.querySelectorAll('[data-close]').forEach(b=>b.onclick=()=>{const sh=b.closest('.sheet');navBack(sh?{sheet:sh.id}:null)});
document.querySelectorAll('.sheet').forEach(s=>{if(s.id!=='onboard')s.addEventListener('click',e=>{if(e.target===s)navBack({sheet:s.id})})});
$('#chTitle').onclick=()=>{
 if(CUST)return;
 $('#chSheetList').innerHTML=COURSE.chapters.map((ch,i)=>{const pct=chapterProg(ch);
  return `<button class="shrow${i===CHI?' cur':''}" data-ch="${i}"><span class="num">${i+1}</span><span style="flex:1;min-width:0"><b>${esc(ch.short)}</b><small>${ch.reels.length} reels</small></span><span class="pct">${pct}%</span></button>`}).join('');
 $('#chSheetList').querySelectorAll('[data-ch]').forEach(b=>b.onclick=()=>{closeSheets();startReader(COURSE.chapters[+b.dataset.ch],+b.dataset.ch)});
 openSheet('#chSheet');
};
$('#cnt').onclick=()=>{
 const lim=allowed();
 $('#reelSheetList').innerHTML=R.map((r,i)=>{
  const locked=i>lim,title=r.type==='mcq'?'Quick check':r.title;
  return `<button class="shrow${i===cur?' cur':''}" data-r="${i}"${locked?' disabled style="opacity:.5"':''}><span class="num">${i+1}</span><span style="flex:1;min-width:0"><b>${esc(title)}</b></span>${retryMap()[r.id]?'<span class="rt">retrying</span>':''}${locked?'<span class="lk">locked</span>':''}</button>`}).join('');
 $('#reelSheetList').querySelectorAll('[data-r]').forEach(b=>b.onclick=()=>{const i=+b.dataset.r;if(i>allowed())return;closeSheets();feed().children[i].scrollIntoView({behavior:'smooth'})});
 openSheet('#reelSheet');
};

/* profile settings */
function syncSeg(){
 document.querySelectorAll('#segVoice button').forEach(b=>b.classList.toggle('on',b.dataset.v===vk));
 document.querySelectorAll('#segSpeed button').forEach(b=>b.classList.toggle('on',+b.dataset.v===speed));
}
document.querySelectorAll('#segVoice button').forEach(b=>b.onclick=()=>{vk=b.dataset.v;store.set('ss:vk',vk);vkb.textContent=vk==='mi'?'Michael':'Heart';syncSeg()});
function syncLang(){document.querySelectorAll('#segLang button').forEach(b=>b.classList.toggle('on',(store.get('ss:lang','en')||'en')===b.dataset.v))}
document.querySelectorAll('#segLang button').forEach(b=>b.onclick=()=>{store.set('ss:lang',b.dataset.v);syncLang();if(voice&&!CUST){stopSpeak();if(cur>=0)play(cur)}});
syncLang();
document.querySelectorAll('#segSpeed button').forEach(b=>b.onclick=()=>{speed=+b.dataset.v;store.set('ss:speed',speed);au.playbackRate=speed;updateSpd()});
$('#wipe').onclick=()=>{if(confirm('Delete all progress, saved reels and settings from this device?')){localStorage.clear();location.reload()}};
$('#repSend').onclick=()=>{
 const reason=(document.querySelector('input[name=rep]:checked')||{}).value||REASONS[0];
 const note=$('#repNote').value.trim();
 const list=store.get('ss:reports',[]);
 list.unshift({id:'r'+Date.now().toString(36),reel:repTarget?(repTarget.type==='mcq'?'Quick check':repTarget.title):'',where:CUST?(CUST.title||'My reels'):('Chapter '+(CHI+1)+': '+CH.short),reason,note,ts:Date.now()});
 store.set('ss:reports',list.slice(0,100));
 closeSheets();toast('Report saved on this device.');renderReports();
};

/* offline badge */
function netState(){$('#offbadge').hidden=navigator.onLine}
addEventListener('online',netState);addEventListener('offline',netState);

/* onboarding */
const ART1=`<div class="obart"><svg viewBox="0 0 120 120" fill="none" aria-hidden="true"><g class="float"><rect x="38" y="12" width="58" height="84" rx="13" stroke="#1d1d1f" stroke-width="2.5" opacity=".22"/><rect x="24" y="24" width="58" height="84" rx="13" fill="#fff" stroke="#1d1d1f" stroke-width="2.5"/><path d="M45 54l20 12-20 12z" fill="#0071e3"/><path class="draw" d="M34 92h38" stroke="#1d1d1f" stroke-width="2.5" stroke-linecap="round" opacity=".3"/></g><circle class="pulse" cx="100" cy="26" r="6" fill="#0071e3"/></svg></div>`;
const ART2=`<div class="obart"><svg viewBox="0 0 120 120" fill="none" aria-hidden="true"><g class="float"><path d="M36 16h32l18 18v64a8 8 0 0 1-8 8H36a8 8 0 0 1-8-8V24a8 8 0 0 1 8-8z" fill="#fff" stroke="#1d1d1f" stroke-width="2.5"/><path d="M68 16v18h18" stroke="#1d1d1f" stroke-width="2.5"/><path class="draw" d="M40 58h34" stroke="#0071e3" stroke-width="2.5" stroke-linecap="round"/><path class="draw d2" d="M40 70h34" stroke="#1d1d1f" stroke-width="2.5" stroke-linecap="round" opacity=".35"/><path class="draw d3" d="M40 82h22" stroke="#1d1d1f" stroke-width="2.5" stroke-linecap="round" opacity=".35"/></g></svg></div>`;
const ART3=`<div class="obart"><svg viewBox="0 0 120 120" fill="none" aria-hidden="true"><g class="float"><rect x="16" y="26" width="84" height="54" rx="16" fill="#fff" stroke="#1d1d1f" stroke-width="2.5"/><path d="M38 80l-5 16 17-16" fill="#fff" stroke="#1d1d1f" stroke-width="2.5" stroke-linejoin="round"/><circle class="dt" cx="42" cy="53" r="4.5" fill="#0071e3"/><circle class="dt d2" cx="58" cy="53" r="4.5" fill="#0071e3"/><circle class="dt d3" cx="74" cy="53" r="4.5" fill="#0071e3"/></g></svg></div>`;
const OB=[{auth:true},{acct:true},{profile:true}];
let obi=0;
let obUsePhoto=true,obUnState='';
let obAuthBlocked=false;
function obEmailHTML(){
 return '<div id="obEmailBox" hidden style="margin-top:14px">'
  +'<div class="obf"><label for="obEm">Email</label><input id="obEm" type="email" inputmode="email" autocomplete="email" placeholder="you@example.com" autocapitalize="none" spellcheck="false"></div>'
  +'<div class="obf"><label for="obPw">Password</label><input id="obPw" type="password" autocomplete="current-password" placeholder="At least 6 characters"></div>'
  +'<div class="obf" id="obNmWrap" hidden><label for="obNm">Your name</label><input id="obNm" maxlength="40" placeholder="Your name"></div>'
  +'<div class="oberr" id="obEmErr" aria-live="polite"></div>'
  +'<button class="btn" id="obEmGo" style="width:100%;margin-top:8px">Sign in</button>'
  +'<button class="btn g" id="obEmNew" style="position:static;width:100%;margin-top:8px">Create account</button>'
  +'</div>'
  +'<p class="note" style="text-align:center;margin-top:14px"><button id="obEmToggle" style="background:none;border:0;color:#0071e3;font:inherit;min-height:44px;padding:10px 14px;display:inline-flex;align-items:center">Use email and password instead</button></p>';
}
function wireObEmail(){
 const tg=$('#obEmToggle');if(!tg)return;
 const box=$('#obEmailBox'),err=$('#obEmErr'),go=$('#obEmGo'),nw=$('#obEmNew'),nmW=$('#obNmWrap');
 const say=t=>{if(err)err.textContent=t||''};
 const busy=b=>{if(go){go.disabled=b;go.textContent=b?'Please wait\u2026':'Sign in'}if(nw)nw.disabled=b};
 tg.onclick=()=>{box.hidden=!box.hidden;tg.style.display=box.hidden?'inline-flex':'none';if(!box.hidden){const f=$('#obEm');if(f)f.focus()}};
 go.onclick=async()=>{
  const em=(($('#obEm')||{}).value||'').trim(),pw=(($('#obPw')||{}).value||'');
  say('');
  if(!em||!pw){say('Add your email and password.');return}
  if(!window.__ssEmailSignIn){say('Sign-in is not available right now.');return}
  busy(true);const e=await window.__ssEmailSignIn(em,pw);busy(false);
  if(e)say(e);
 };
 nw.onclick=async()=>{
  const em=(($('#obEm')||{}).value||'').trim(),pw=(($('#obPw')||{}).value||''),nm=(($('#obNm')||{}).value||'').trim();
  say('');
  if(nmW.hidden){nmW.hidden=false;nw.textContent='Create my account';nw.className='btn';nw.style.cssText='position:static;width:100%;margin-top:8px';go.className='btn g';go.style.cssText='position:static;width:100%;margin-top:8px;background:#e8e8ed;color:#1d1d1f';go.textContent='Sign in instead';say('Add your name, then tap Create my account.');const n=$('#obNm');if(n)n.focus();return}
  if(!em||!pw||nm.length<2){say('Add your name, email and password.');return}
  if(!window.__ssEmailSignUp){say('Sign-up is not available right now.');return}
  busy(true);const e=await window.__ssEmailSignUp(em,pw,nm);busy(false);
  if(e)say(e);
 };
}
function renderObAuth(){
 const u=window.__ssUser?window.__ssUser():null;
 $('#obAuth').innerHTML=u
  ?`<p class="obok">Signed in as <b>${esc(u.displayName||u.email||'you')}</b></p>`
  :`<button class="btn gbtn" id="obSignIn" style="width:100%"><svg width="18" height="18" viewBox="0 0 48 48" aria-hidden="true"><path fill="#EA4335" d="M24 9.5c3.5 0 6.6 1.2 9.1 3.6l6.8-6.8C35.8 2.4 30.3 0 24 0 14.6 0 6.5 5.4 2.6 13.2l7.9 6.1C12.4 13.6 17.7 9.5 24 9.5z"/><path fill="#4285F4" d="M46.5 24.5c0-1.6-.1-3.1-.4-4.5H24v9h12.7c-.6 3-2.3 5.5-4.8 7.2l7.5 5.8c4.4-4.1 7.1-10.1 7.1-17.5z"/><path fill="#FBBC05" d="M10.5 28.7a14.5 14.5 0 0 1 0-9.4l-7.9-6.1a24 24 0 0 0 0 21.6l7.9-6.1z"/><path fill="#34A853" d="M24 48c6.5 0 11.9-2.1 15.9-5.8l-7.5-5.8c-2.1 1.4-4.9 2.3-8.4 2.3-6.3 0-11.6-4.1-13.5-9.9l-7.9 6.1C6.5 42.6 14.6 48 24 48z"/></svg>Continue with Google</button>`+(!u?`${obAuthBlocked?'<p class="note" style="text-align:center;margin-top:14px">Sign-in is not working on this web address right now. You can still look around; progress stays on this device.</p>':''}<button class="btn" id="obSkip" style="position:static;display:flex;align-items:center;justify-content:center;width:100%;min-height:48px;margin-top:4px;background:transparent;border:0;color:#0071e3;font-weight:500;box-shadow:none">Look around without an account</button>`:'');
 const b=$('#obSignIn');if(b)b.onclick=()=>{if(window.__ssSignIn)window.__ssSignIn()};
 const sk=$('#obSkip');if(sk)sk.onclick=()=>{store.set('ss:onboarded',1);$('#onboard').hidden=true;if(window.__ssRenderProfile)window.__ssRenderProfile()};
 if(!u&&!$('#obEmailBox')){$('#obAuth').insertAdjacentHTML('beforeend',obEmailHTML());wireObEmail()}
}
window.__ssAuthBlocked=()=>{obAuthBlocked=true;if(!$('#onboard').hidden)renderObAuth()};
function renderObAcct(){
 const body=$('#obBody');
 const u=window.__ssUser?window.__ssUser():null;
 const pf=store.get('ss:profile',{});
 const nm=pf.name||(u&&u.displayName)||'';
 const hasPh=!!(u&&u.photoURL);
 body.innerHTML=`<h2>Set up your profile</h2><p>Pick how you show up. Only your username, name, photo and bio are public. Never your email or phone.</p>
  <div class="obphoto"><div id="obAv" class="igav ph"></div><div><button type="button" class="chip2" id="obPhotoBtn" ${hasPh?'':'hidden'}></button><div class="note" style="margin-top:4px">Photo is optional</div></div></div>
  <div class="obf"><label for="obUser">Username</label><input id="obUser" maxlength="20" placeholder="e.g. sai.c" autocapitalize="none" autocomplete="off" spellcheck="false"><div class="unst" id="obUst"></div></div>
  <div class="obf"><label for="obName">Name</label><input id="obName" maxlength="40" placeholder="Your name" value="${esc(nm)}"></div>
  <div class="obf"><label for="obBio">Bio <span class="opt2">optional</span></label><textarea id="obBio" maxlength="150" rows="2" placeholder="A line about you"></textarea></div>
  <div class="oberr" id="obErr" aria-live="polite"></div>`;
 const paint=()=>{
  const av=$('#obAv');
  const nameV=($('#obName').value||'?').trim().slice(0,1).toUpperCase()||'?';
  if(hasPh&&obUsePhoto){av.className='igav';av.innerHTML=`<img src="${esc(u.photoURL)}" alt="" referrerpolicy="no-referrer">`}
  else{av.className='igav ph';av.textContent=nameV}
  $('#obPhotoBtn').textContent=obUsePhoto?'Remove photo':'Use Google photo';
 };
 $('#obPhotoBtn').onclick=()=>{obUsePhoto=!obUsePhoto;paint()};
 $('#obName').addEventListener('input',()=>{if(!(hasPh&&obUsePhoto))paint()});
 obUnState='';
 if(window.__ssWireUsername)window.__ssWireUsername($('#obUser'),$('#obUst'),st=>{obUnState=st;$('#obErr').textContent=''});
 paint();obClearErrOnEdit(body);
}
function renderOb(back){
 const s=OB[obi];
 const body=$('#obBody');
 if(s.auth){
  body.innerHTML=`<div class="authart"><img class="obimg" src="icons/icon-192.png" alt=""></div><h2 class="obh">Snapstudy</h2><p class="obsub">Study anything, one reel at a time.</p><div id="obAuth"></div><p class="note obdisc">Your photo or file goes to Google (Gemma), which reads it and writes the reels. Saved reels stay on this device.</p>`;
  renderObAuth();
  if(window.__ssUser&&window.__ssUser())setTimeout(()=>obAfterAuth(window.__ssUser()),0);
 }else if(s.acct){
  renderObAcct();
 }else if(s.profile){
  const pf=store.get('ss:profile',{});
  const u=window.__ssUser?window.__ssUser():null;
  const dn=pf.name||(u&&u.displayName)||'';
  body.innerHTML=`<h2>About you</h2><p>This shapes how Snapstudy explains things to you. Saved on your device, backed up with your account.</p>
   <div class="obf"><label>I am in</label><div class="obchips" id="obStage"><button type="button" class="chip2" data-s="School">School</button><button type="button" class="chip2" data-s="College">College</button><button type="button" class="chip2" data-s="Working">Working</button></div></div>
   <div class="obf" id="obGradeWrap" hidden><label id="obGradeLabel">Class</label><div class="obchips" id="obGrade"></div></div>
   <div class="obf"><label for="obField" id="obFieldLabel">Field or stream</label><input id="obField" maxlength="60" placeholder="e.g. Computer science, Medicine" value="${esc(pf.field||'')}"></div>
   <div class="obf"><label for="obInst">School or college <span class="opt2">optional</span></label><input id="obInst" maxlength="80" placeholder="e.g. Narayana Junior College" value="${esc(pf.institution||'')}"></div>
   <div class="obf"><label for="obGoal">Goal or exam <span class="opt2">optional</span></label><input id="obGoal" maxlength="80" placeholder="e.g. Semester exams, JEE, placements" value="${esc(pf.goal||'')}"></div>
   <div class="obf"><label>My English is</label><div class="obchips" id="obLevel"><button type="button" class="chip2" data-l="Just starting">Just starting</button><button type="button" class="chip2" data-l="Comfortable">Comfortable</button><button type="button" class="chip2" data-l="Fluent">Fluent</button></div></div>
   <div class="obf"><label>I can study daily for</label><div class="obchips" id="obMin"><button type="button" class="chip2" data-m="15 min">15 min</button><button type="button" class="chip2" data-m="30 min">30 min</button><button type="button" class="chip2" data-m="1 hour">1 hour</button><button type="button" class="chip2" data-m="2+ hours">2+ hours</button></div></div>
   <div class="oberr" id="obErr" aria-live="polite"></div>`;
  const gradeWrap=$('#obGradeWrap'),gradeBox=$('#obGrade'),stageBox=$('#obStage');
  const paintGrade=()=>{
   const st=(stageBox.querySelector('.chip2.on')||{}).dataset;
   if(st&&st.s==='School'){$('#obGradeLabel').textContent='Class';gradeBox.innerHTML=Array.from({length:12},(_,i)=>`<button type="button" class="chip2" data-g="Class ${i+1}">${i+1}</button>`).join('');gradeWrap.hidden=false}
   else if(st&&st.s==='College'){$('#obGradeLabel').textContent='Year of degree';gradeBox.innerHTML=['1st year','2nd year','3rd year','4th year'].map(y=>`<button type="button" class="chip2" data-g="${y}">${y}</button>`).join('');gradeWrap.hidden=false}
   else{gradeBox.innerHTML='';gradeWrap.hidden=true}
   gradeBox.querySelectorAll('[data-g]').forEach(b=>b.onclick=()=>{const was=b.classList.contains('on');gradeBox.querySelectorAll('.chip2').forEach(x=>x.classList.remove('on'));if(!was)b.classList.add('on')});
  };
  stageBox.querySelectorAll('[data-s]').forEach(b=>b.onclick=()=>{stageBox.querySelectorAll('.chip2').forEach(x=>x.classList.remove('on'));b.classList.add('on');$('#obFieldLabel').textContent=b.dataset.s==='Working'?'What do you work on?':'Field or stream';paintGrade()});
  const oneTap=id=>{const bx=$(id);bx.querySelectorAll('.chip2').forEach(b=>b.onclick=()=>{const was=b.classList.contains('on');bx.querySelectorAll('.chip2').forEach(x=>x.classList.remove('on'));if(!was)b.classList.add('on')})};
  oneTap('#obLevel');oneTap('#obMin');
  if(pf.stage){const b=stageBox.querySelector(`[data-s="${pf.stage}"]`);if(b){b.classList.add('on');paintGrade();if(pf.classYear){const g=gradeBox.querySelector(`[data-g="${pf.classYear}"]`);if(g)g.classList.add('on')}}}
  if(pf.level){const b=$('#obLevel').querySelector(`[data-l="${pf.level}"]`);if(b)b.classList.add('on')}
  if(pf.minutes){const b=$('#obMin').querySelector(`[data-m="${pf.minutes}"]`);if(b)b.classList.add('on')}
  obWireSuggests();obClearErrOnEdit(body);
 }else{
  body.innerHTML=`${s.art}<h2>${esc(s.t)}</h2><p>${esc(s.p)}</p>`;
 }
 body.classList.remove('obpage','back');void body.offsetWidth;body.classList.add('obpage');if(back)body.classList.add('back');
 $('#obDots').innerHTML=OB.map((_,i)=>`<i class="${i===obi?'on':''}"></i>`).join('');
 $('#obNext').textContent=obi===OB.length-1?'Get started':'Next';
 $('#onboard').dataset.step=s.auth?'auth':(s.acct?'acct':'about');
}
function obValidateProfile(){
 const name=(store.get('ss:profile',{}).name||'').trim();
 const st=(document.querySelector('#obStage .chip2.on')||{}).dataset;
 const g=(document.querySelector('#obGrade .chip2.on')||{}).dataset;
 const field=(($('#obField')||{}).value||'').trim();
 const lvl=(document.querySelector('#obLevel .chip2.on')||{}).dataset;
 const min=(document.querySelector('#obMin .chip2.on')||{}).dataset;
 if(name.length<2)return 'Add your name (at least 2 letters).';
 if(!st||!st.s)return 'Pick School, College or Working.';
 if(st.s!=='Working'&&(!g||!g.g))return st.s==='School'?'Pick your class.':'Pick your year of degree.';
 if(field.length<2)return st.s==='Working'?'Add what you work on.':'Add your field or stream.';
 if(!lvl||!lvl.l)return 'Pick your English comfort level.';
 if(!min||!min.m)return 'Pick your daily study time.';
 return '';
}
/* ---- searchable pick-lists (institutions + fields) ---- */
const FIELD_LIST=['Computer science','Information technology','Artificial intelligence','Data science','Electronics and communication','Electrical engineering','Mechanical engineering','Civil engineering','Chemical engineering','Biotechnology','Medicine (MBBS)','Dentistry (BDS)','Nursing','Pharmacy','Physiotherapy','Ayurveda (BAMS)','Homeopathy (BHMS)','Commerce','Accounting and finance','Business administration (BBA/MBA)','Economics','Law','Physics','Chemistry','Mathematics','Statistics','Biology','Zoology','Botany','Microbiology','Biochemistry','Psychology','Sociology','Political science','History','Geography','English literature','Hindi literature','Journalism and mass communication','Design','Architecture','Fine arts','Music','Physical education','Hotel management','Fashion design','Agriculture','Veterinary science','Forensic science','Environmental science','Geology','Astronomy','Aerospace engineering','Automobile engineering','Robotics','Mechatronics','Marine engineering','Mining engineering','Textile engineering','Food technology','Nanotechnology','Quantum computing','Cyber security','Game design','Animation','Chartered accountancy (CA)','Company secretary (CS)','Teaching (B.Ed)','Social work','Public administration','Philosophy','Linguistics','Anthropology','Archaeology','Library science','Sports science','Film and television','Photography','Culinary arts','MPC (Maths, Physics, Chemistry)','BiPC (Biology, Physics, Chemistry)','MEC (Maths, Economics, Commerce)','CEC (Civics, Economics, Commerce)','HEC (History, Economics, Civics)','Arts / Humanities','Science','General'];
const SCHOOL_LIST=['Kendriya Vidyalaya','Jawahar Navodaya Vidyalaya','Delhi Public School (DPS)','DAV Public School','Narayana School','Sri Chaitanya School','Chaitanya Techno School','Ryan International School','Bharatiya Vidya Bhavan','St. Mary\'s School','St. Xavier\'s School','Little Flower School','Montfort School','Don Bosco School','Oakridge International School','Chirec International School','Meridian School','Gitanjali School','Hyderabad Public School','FIITJEE World School','Vidyamandir School','Army Public School','Air Force School','Bal Bharati Public School','Amity International School','Lotus Valley International','Sanskriti School','Modern School','Vasant Valley School','Springdales School','CBSE school','ICSE school','State board school','IB school','Homeschool'];
let INST_LIST=null,instLoading=null;
function loadInstitutions(){
 if(INST_LIST)return Promise.resolve(INST_LIST);
 if(instLoading)return instLoading;
 instLoading=fetch('data/institutions.json').then(r=>r.json()).then(a=>{INST_LIST=a.concat(SCHOOL_LIST);return INST_LIST}).catch(()=>{INST_LIST=SCHOOL_LIST;return INST_LIST});
 return instLoading;
}
function attachSuggest(input,listFn){
 if(!input||input.__sug)return;
 input.__sug=true;
 input.setAttribute('autocomplete','off');
 const box=document.createElement('div');box.className='sugs';box.hidden=true;
 input.parentElement.style.position='relative';
 input.after(box);
 let items=[];
 const hide=()=>{box.hidden=true};
 const pick=v=>{input.value=v;hide();input.dispatchEvent(new Event('input',{bubbles:true}))};
 const paint=()=>{
  const q=input.value.trim().toLowerCase();
  if(q.length<1){hide();return}
  const list=listFn();
  const starts=[],has=[];
  for(const n of list){const ln=n.toLowerCase();
   if(ln.startsWith(q))starts.push(n);else if(ln.includes(q))has.push(n);
   if(starts.length>=8)break}
  items=starts.concat(has).slice(0,8);
  if(!items.length){hide();return}
  box.innerHTML=items.map(n=>`<button type="button" class="sug">${esc(n)}</button>`).join('');
  box.hidden=false;
  box.querySelectorAll('.sug').forEach(b=>{b.onpointerdown=e=>{e.preventDefault();pick(b.textContent)}});
 };
 input.addEventListener('input',paint);
 input.addEventListener('focus',()=>{if(listFn()===undefined)paint();else paint()});
 input.addEventListener('blur',()=>setTimeout(hide,150));
 input.addEventListener('keydown',e=>{
  if(box.hidden)return;
  const cur=box.querySelector('.sug.on');
  if(e.key==='ArrowDown'||e.key==='ArrowUp'){e.preventDefault();
   const bs=[...box.querySelectorAll('.sug')];
   let i=bs.indexOf(cur)+(e.key==='ArrowDown'?1:-1);
   i=(i+bs.length)%bs.length;
   bs.forEach(b=>b.classList.remove('on'));bs[i].classList.add('on');}
  else if(e.key==='Enter'&&cur){e.preventDefault();pick(cur.textContent)}
  else if(e.key==='Escape')hide();
 });
}
function obWireSuggests(){
 attachSuggest($('#obField'),()=>FIELD_LIST);
 const instInput=$('#obInst');
 if(instInput&&!instInput.__sug){attachSuggest(instInput,()=>INST_LIST||[]);loadInstitutions()}
}
function obClearErrOnEdit(body){
 const clear=()=>{const e=$('#obErr');if(e)e.textContent=''};
 body.querySelectorAll('.chip2').forEach(b=>b.addEventListener('click',clear));
 body.querySelectorAll('input').forEach(i=>i.addEventListener('input',clear));
}
function obNudge(){const b=$('#obNext');b.classList.remove('nudge');void b.offsetWidth;b.classList.add('nudge')}
function obSaveProfile(){
 const st=document.querySelector('#obStage .chip2.on');
 const g=document.querySelector('#obGrade .chip2.on');
 const pf={
  name:(store.get('ss:profile',{}).name||'').trim(),
  stage:st?st.dataset.s:'',
  classYear:st&&st.dataset.s==='Working'?'Working':(g?g.dataset.g:''),
  field:(($('#obField')||{}).value||'').trim(),
  institution:(($('#obInst')||{}).value||'').trim(),
  goal:(($('#obGoal')||{}).value||'').trim(),
  level:(document.querySelector('#obLevel .chip2.on')||{dataset:{}}).dataset.l||'',
  minutes:(document.querySelector('#obMin .chip2.on')||{dataset:{}}).dataset.m||'',
  ts:Date.now()};
 store.set('ss:profile',pf);
 if(window.__ssDirty)window.__ssDirty();
}
let obBusy=false;
async function obNextStep(){
 if(obBusy)return;
 const s=OB[obi];
 if(s&&s.auth){
  const u=window.__ssUser?window.__ssUser():null;
  if(!u){obNudge();const sb=$('#obSignIn');if(sb)sb.focus();return}
  return obAfterAuth(u);
 }
 if(s&&s.acct){
  const un=(($('#obUser')||{}).value||'').trim().toLowerCase();
  const nm=(($('#obName')||{}).value||'').trim();
  const err=$('#obErr');
  if(!/^[a-z0-9._]{3,20}$/.test(un)){err.textContent='Pick a username: 3-20 letters, numbers, dots or underscores.';obNudge();return}
  if(nm.length<2){err.textContent='Add your name (at least 2 letters).';obNudge();return}
  if(obUnState==='bad'){err.textContent='Pick a different username.';obNudge();return}
  obBusy=true;$('#obNext').disabled=true;
  const u=window.__ssUser();
  const e=window.__ssCreateProfile?await window.__ssCreateProfile({username:un,displayName:nm,bio:(($('#obBio')||{}).value||''),avatarUrl:(obUsePhoto&&u&&u.photoURL)||''}):'Profiles are not available right now.';
  obBusy=false;$('#obNext').disabled=false;
  if(e){err.textContent=e;obNudge();return}
  const pf=store.get('ss:profile',{});pf.name=nm;store.set('ss:profile',pf);
  if(window.__ssDirty)window.__ssDirty();
  if(window.__ssRenderProfile)window.__ssRenderProfile();
  obi++;renderOb();return;
 }
 if(s&&s.profile){
  const err=obValidateProfile();
  if(err){$('#obErr').textContent=err;obNudge();return}
  obSaveProfile();
 }
 if(obi<OB.length-1){obi++;renderOb()}else{store.set('ss:onboarded',1);$('#onboard').hidden=true;if(window.__ssRenderProfile)window.__ssRenderProfile()}
}
async function obAfterAuth(u){
 if(obBusy||$('#onboard').hidden||!OB[obi]||!OB[obi].auth)return;
 obBusy=true;
 let has=null;
 try{has=window.__ssHasProfile?await window.__ssHasProfile():null}catch(e){}
 obBusy=false;
 if($('#onboard').hidden||!OB[obi]||!OB[obi].auth)return;
 if(has){
  // returning user: wait briefly for the backup restore to mark them onboarded
  for(let k=0;k<14&&!store.get('ss:onboarded',0);k++)await new Promise(r=>setTimeout(r,300));
  if(store.get('ss:onboarded',0)){$('#onboard').hidden=true;return}
  const pf=store.get('ss:profile',{});if(!pf.name&&u.displayName){pf.name=u.displayName;store.set('ss:profile',pf)}
  obi=OB.findIndex(x=>x.profile);renderOb();return;
 }
 obi=OB.findIndex(x=>x.acct);renderOb();
}
$('#obNext').onclick=obNextStep;
window.__ssAuthChanged=u=>{
 if(!$('#onboard').hidden&&OB[obi]&&OB[obi].auth){renderObAuth();if(u)obAfterAuth(u);return}
 if(!u){
  // sign-in is mandatory: a signed-out app always returns to the sign-in step
  const ai=OB.findIndex(s=>s.auth);
  if(store.get('ss:onboarded',0)||$('#onboard').hidden){obi=ai;renderOb();$('#onboard').hidden=false}
 }
};
let obx0=null;
const OBE=$('#onboard');
OBE.addEventListener('touchstart',e=>{obx0=e.touches[0].clientX},{passive:true});
OBE.addEventListener('touchend',e=>{if(obx0==null)return;if(!(OB[obi]&&OB[obi].profile)){obx0=null;return}const dx=e.changedTouches[0].clientX-obx0;obx0=null;if(dx<-56)obNextStep();else if(dx>56&&obi>0){obi--;renderOb(true)}},{passive:true});

/* home upload + chat wiring */
wireFlash();
$('#searchIn').oninput=e=>runSearch(e.target.value);
$('#searchIn').onkeydown=e=>{if(e.key==='Enter')e.target.blur()};
$('#topicGo').onclick=reelsFromTopic;
$('#topicIn').addEventListener('keydown',e=>{if(e.key==='Enter'){e.preventDefault();reelsFromTopic()}});
$('#fileIn').onchange=async e=>{const f=e.target.files[0];e.target.value='';if(!f)return;const ok=await ssDialog('Your file text is sent to Google (Gemma) to make reels. Don\'t upload private or sensitive documents.',[{t:'Continue',v:1},{t:'Cancel',v:0,alt:1}]);if(ok)handleFile(f)};
$('#askGo').onclick=()=>askChat();
$('#askIn').onkeydown=e=>{if(e.key==='Enter')askChat()};

/* ---------- boot ---------- */
(async()=>{
 $('#homeBrand').innerHTML=brandHTML();$('#mkBrand').innerHTML=brandHTML();
 syncSeg();updateSpd();netState();renderStreak();renderReports();
 $('#courseArea').innerHTML='<div class="card"><div class="skrow"><span class="skn"></span><span class="skt"></span></div><div class="skrow"><span class="skn"></span><span class="skt"></span></div><div class="skrow"><span class="skn"></span><span class="skt"></span></div></div>';
 try{
  const r=await fetch('data/course-c.json');
  if(!r.ok)throw new Error('load');
  COURSE=await r.json();
  renderHomeTab();renderChat();buildSearch();renderTags();
 }catch(e){
  $('#courseArea').innerHTML='<div class="card"><p>Could not load the course. Check your connection and try again.</p><button class="btn g" id="retry">Retry</button></div>';
  const b=$('#retry');if(b)b.onclick=()=>location.reload();
 }
 show('main');setTab('home');
 navStack.push({kind:'root'});try{history.pushState({ss:1},'')}catch(e){}
 if(!store.get('ss:onboarded',0)&&COURSE){obi=0;renderOb();$('#onboard').hidden=false}
 window.__ssRerender=()=>{try{renderHomeTab();renderChat();buildSearch();renderTags();renderStreak();renderReports();syncSeg();updateSpd()}catch(e){}};
 if('serviceWorker' in navigator){
  navigator.serviceWorker.register('sw.js').catch(()=>{});
  if(navigator.serviceWorker.controller){
   let reloading=false;
   navigator.serviceWorker.addEventListener('controllerchange',()=>{if(reloading)return;reloading=true;location.reload()});
  }
 }
})();
