/* Draw-on scene engine: full-screen SVG scenes whose pieces draw in, one by one,
   in sync with the pre-rendered narration clip. Snapstudy's own style.
   v2: Today's Path steps, per-beat quick checks with feedback script,
   pen cursor, key-phrase highlight in the caption. */
function scEsc(s){return String(s).replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]))}
function sceneHTML(sc,ttl){
 const P=[];
 const txt=(x,y,t,cls,anchor)=>`<text class="sct ${cls||''}" x="${x}" y="${y}"${anchor?` text-anchor="${anchor}"`:''}>${scEsc(t)}</text>`;
 for(const p of sc.pieces){
  const at=` data-at="${p.at}"`+(p.off!==undefined?` data-off="${p.off}"`:'');
  if(p.k==='code'){P.push(`<g class="scp scfade"${at} data-px="${p.x}" data-py="${p.y}">${p.lines.map((l,j)=>txt(p.x,p.y+j*6.4,l,'scmono')).join('')}</g>`)}
  else if(p.k==='label'){P.push(`<g class="scp scfade"${at} data-px="${p.x}" data-py="${p.y}">${txt(p.x,p.y,p.text,'sclabel'+(p.big?' scbig':''),p.c?'middle':'')}</g>`)}
  else if(p.k==='box'){
   P.push(`<g class="scp"${at}${p.dim?' opacity="0.35"':''} data-px="${p.x+p.w/2}" data-py="${p.y+p.h/2}"><rect class="scdraw scbox scfill" x="${p.x}" y="${p.y}" width="${p.w}" height="${p.h}" rx="2.5" pathLength="1"/>${p.name!==undefined?txt(p.x+p.w/2,p.y-2.6,p.name,'scname','middle'):''}${p.addr?txt(p.x+p.w/2,p.y+p.h+4.6,p.addr,'scaddr','middle'):''}</g>`);
   if(p.value!==undefined)P.push(`<g class="scp scfade" data-at="${p.valAt!==undefined?p.valAt:p.at}"${p.valOff!==undefined?` data-off="${p.valOff}"`:''} data-px="${p.x+p.w/2}" data-py="${p.y+p.h/2}">${txt(p.x+p.w/2,p.y+p.h/2+2.6,p.value,'scval','middle')}</g>`);
  }
  else if(p.k==='val'){P.push(`<g class="scp scfade"${at} data-px="${p.x+p.w/2}" data-py="${p.y+p.h/2}">${txt(p.x+p.w/2,p.y+p.h/2+2.6,p.value,'scval','middle')}</g>`)}
  else if(p.k==='arrow'){P.push(`<g class="scp"${at} data-px="${p.x2}" data-py="${p.y2}"><line class="scdraw scarrow" x1="${p.x1}" y1="${p.y1}" x2="${p.x2}" y2="${p.y2}" pathLength="1" marker-end="url(#scAH)"/>${p.label?txt(p.lx!==undefined?p.lx:(p.x1+p.x2)/2,p.ly!==undefined?p.ly:Math.min(p.y1,p.y2)-3,p.label,'scaddr','middle'):''}</g>`)}
  else if(p.k==='ring'){P.push(`<g class="scp"${at} data-px="${p.x}" data-py="${p.y}"><ellipse class="scdraw scring" cx="${p.x}" cy="${p.y}" rx="${p.rx}" ry="${p.ry}" pathLength="1"/></g>`)}
  else if(p.k==='line'){P.push(`<g class="scp"${at} data-px="${(p.x1+p.x2)/2}" data-py="${p.y1}"><line class="scdraw ${p.cls||'scstreet'}" x1="${p.x1}" y1="${p.y1}" x2="${p.x2}" y2="${p.y2}" pathLength="1"/></g>`)}
  else if(p.k==='txt'){P.push(`<g class="scp scfade"${at} data-px="${p.x}" data-py="${p.y}">${txt(p.x,p.y,p.text,p.cls,p.anchor)}</g>`)}
  else if(p.k==='house'){
   const cx=p.cx,y=p.y,sc2=p.s||1,dim=p.dim?' opacity="0.3"':'';
   let g=`<g class="scp"${at}${dim} data-px="${cx}" data-py="${y+8*sc2}"><ellipse class="scfade2" style="--fo:.32" cx="${cx}" cy="${y+31.5*sc2}" rx="${15*sc2}" ry="${2.6*sc2}" fill="#000"/>`
 +`<rect class="scdraw scbox scfill" x="${cx-12*sc2}" y="${y}" width="${24*sc2}" height="${17*sc2}" rx="2" pathLength="1" filter="url(#scSh)"/>`
 +`<path class="scdraw scroof" d="M ${cx-14*sc2} ${y} L ${cx} ${y-12*sc2} L ${cx+14*sc2} ${y} z" pathLength="1" filter="url(#scSh)"/>`
 +`<rect class="scfade2" style="--fo:.22" x="${cx-9.5*sc2}" y="${y+4.5*sc2}" width="${19*sc2}" height="${9*sc2}" rx="1.4" fill="#000"/>`
 +`<line class="scdraw scstreet" x1="${cx}" y1="${y+17*sc2}" x2="${cx}" y2="${y+21*sc2}" pathLength="1"/>`;
   if(p.plate!=='later')g+=`<rect class="scdraw scplate" x="${cx-7*sc2}" y="${y+21*sc2}" width="${14*sc2}" height="${8*sc2}" rx="1" pathLength="1" filter="url(#scSh)"/>${txt(cx,y+(25.4)*sc2,p.addr,'scplatetxt','middle')}`;
   g+='</g>';P.push(g);
   if(p.plate==='later')P.push(`<g class="scp" data-at="${p.plateAt}" data-px="${cx}" data-py="${y+25*sc2}"><rect class="scdraw scplate" x="${cx-7*sc2}" y="${y+21*sc2}" width="${14*sc2}" height="${8*sc2}" rx="1" pathLength="1" filter="url(#scSh)"/>${txt(cx,y+(25.4)*sc2,p.addr,'scplatetxt','middle')}</g>`);
   if(p.name)P.push(`<g class="scp scfade" data-at="${p.nameAt!==undefined?p.nameAt:p.at}" data-px="${cx}" data-py="${y-13.5*sc2}">${txt(cx,y-13.5*sc2,p.name,'scname','middle')}</g>`);
   if(p.value!==undefined)P.push(`<g class="scp scfade" data-at="${p.valAt!==undefined?p.valAt:p.at}"${p.valOff!==undefined?` data-off="${p.valOff}"`:''} data-px="${cx}" data-py="${y+11.5*sc2}">${txt(cx,y+11.5*sc2,p.value,'scval','middle')}</g>`);
  }
  else if(p.k==='note'){
   P.push(`<g class="scp"${at} data-px="${p.x+p.w/2}" data-py="${p.y+p.h/2}"><rect class="scdraw scnote" x="${p.x}" y="${p.y}" width="${p.w}" height="${p.h}" rx="2.5" pathLength="1" filter="url(#scSh)"/><path class="scdraw scnotefold" d="M ${p.x+p.w-5} ${p.y} L ${p.x+p.w} ${p.y+5} L ${p.x+p.w-5} ${p.y+5} z" pathLength="1"/></g>`);
   if(p.label)P.push(`<g class="scp scfade" data-at="${p.labelAt!==undefined?p.labelAt:p.at}" data-px="${p.x+p.w/2}" data-py="${p.y-2.6}">${txt(p.x+p.w/2,p.y-2.6,p.label,'scname','middle')}</g>`);
   if(p.text)P.push(`<g class="scp scfade" data-at="${p.txtAt!==undefined?p.txtAt:p.at}" data-px="${p.x+p.w/2}" data-py="${p.y+p.h/2}">${txt(p.x+p.w/2,p.y+p.h/2+2.2,p.text,p.tcls||'scnotetxt','middle')}</g>`);
  }
  else if(p.k==='term'){P.push(`<g class="scp scfade"${at} data-px="${p.x+p.w/2}" data-py="${p.y+p.h/2}"><rect class="scterm" x="${p.x}" y="${p.y}" width="${p.w}" height="${p.h}" rx="2.5"/>${p.lines.map((l,j)=>`<g class="scp scfade" data-at="${l.at}" data-px="${p.x+3}" data-py="${p.y+6.5+j*6}">${txt(p.x+3,p.y+6.5+j*6,l.t,'sctermtxt')}</g>`).join('')}</g>`)}
 }
 {const fa=Math.min(...sc.pieces.map(q=>+q.at));if((ttl||(sc.sents&&sc.sents[0]))&&fa>0.6)P.unshift(`<g class="scp scfade" data-at="0.1" data-off="${fa}" data-px="50" data-py="70">${txt(50,72,ttl||sc.sents[0].txt,'sclabel scbig','middle')+`<rect class="scline" x="30" y="77" width="40" height="1.2" rx="0.6" fill="#fff" opacity=".55"/>`}</g>`)}
 return `<div class="scene"><svg viewBox="0 0 100 160" preserveAspectRatio="xMidYMid meet" aria-hidden="true"><defs><marker id="scAH" markerWidth="8" markerHeight="8" refX="6" refY="3" orient="auto"><path class="scah" d="M0,0 L7,3 L0,6 z"/></marker><linearGradient id="scGBody" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#ffffff" stop-opacity="0.34"/><stop offset="0.55" stop-color="#ffffff" stop-opacity="0.14"/><stop offset="1" stop-color="#ffffff" stop-opacity="0.05"/></linearGradient><linearGradient id="scGRoof" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="var(--c,#ffd75e)" stop-opacity="0.95"/><stop offset="1" stop-color="var(--c,#ffd75e)" stop-opacity="0.55"/></linearGradient><linearGradient id="scGNote" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#ffffff" stop-opacity="0.92"/><stop offset="1" stop-color="#e9e4ff" stop-opacity="0.8"/></linearGradient><filter id="scPaint" x="-8%" y="-8%" width="116%" height="116%"><feTurbulence type="fractalNoise" baseFrequency="0.9" numOctaves="2" seed="7" result="n"/><feDisplacementMap in="SourceGraphic" in2="n" scale="1.4"/></filter><filter id="scSh" x="-40%" y="-40%" width="180%" height="180%"><feDropShadow dx="0" dy="1.2" stdDeviation="1.4" flood-color="#000" flood-opacity="0.4"/></filter></defs>${P.join('')}<circle class="scpen" r="1.9" cx="-10" cy="-10"/></svg>${sc.checks?'<div class="scq"></div>':''}</div>`;
}
function scCheck(section,c,st){
 st.active=c;
 if(section.__scHasAudio===false||!section.__scAudioOk){const w=st.wall;if(w.running){w.acc+=(performance.now()-w.base)/1000;w.running=false}}
 try{if(typeof au!=='undefined'&&au)au.pause()}catch(e){}
 const box=section.querySelector('.scq');if(!box){st.done.add(c.at);st.active=null;return}
 box.innerHTML=`<div class="scqcard"><div class="scqk">Quick check</div><div class="scqq">${scEsc(c.q)}</div>${c.options.map((o,i)=>`<button class="opt scqopt" data-i="${i}">${scEsc(o)}</button>`).join('')}<div class="scqfb"></div></div>`;
 box.classList.add('on');box.__done=false;
 box.querySelectorAll('.scqopt').forEach(b=>b.onclick=()=>{
  if(box.__done)return;
  const i=+b.dataset.i,ok=i===c.correct;
  b.classList.add(ok?'ok':'no');
  if(!ok){b.disabled=true;box.__miss=(box.__miss||0)+1;
   if(box.__miss<c.options.length-1){const hint=String(c.wrong||'').split('. ')[0].replace(/\.$/,'');box.querySelector('.scqfb').innerHTML=`<div class="scqfbtxt">${scEsc(hint)}. Look at the board and try again.</div>`;return}
   const r=box.querySelector(`[data-i="${c.correct}"]`);if(r)r.classList.add('ok')}
  box.__done=true;
  box.querySelectorAll('.scqopt').forEach(x=>x.disabled=true);
  box.querySelector('.scqfb').innerHTML=`<div class="scqfbtxt">${scEsc(ok?c.right:c.wrong)}</div><button class="btn scqgo">Keep going</button>`;
  box.querySelector('.scqgo').onclick=()=>{
   box.classList.remove('on');box.innerHTML='';
   st.done.add(c.at);st.active=null;
   if(section.__scHasAudio===false||!section.__scAudioOk){const w=st.wall;w.base=performance.now();w.running=true}
   try{if((section.__scHasAudio!==false||section.__scTTS)&&typeof au!=='undefined'&&au){st.last=au.currentTime;const pr=au.play();if(pr&&pr.catch)pr.catch(()=>{})}}catch(e){}
  };
 });
}
function scenePlay(section){
 const svg=section&&section.querySelector('.scene svg');if(!svg)return;
 const sc=section.__scData;const cap=section.querySelector('.sc1 .w1');
 if(section.__scRaf)cancelAnimationFrame(section.__scRaf);
 const pieces=[...svg.querySelectorAll('.scp')];
 const pen=svg.querySelector('.scpen');
 const steps=sc&&sc.steps?[...section.querySelectorAll('.scstep')]:[];
 pieces.forEach(p=>p.classList.remove('on'));
 const st=section.__scChk=section.__scChk||{done:new Set(),active:null,last:-1,wall:{base:0,acc:0,running:true}};
 if(section.__scHasAudio!==false){section.__scAudioOk=false;st.wall.base=0;st.wall.acc=0;st.wall.running=true}
 const tick=()=>{
  section.__scRaf=null;
  if(!section.isConnected||!section.classList.contains('live'))return;
  let t=0;
  let useWall=section.__scHasAudio===false;
  if(!useWall){try{if(!section.__scAudioOk&&typeof au!=='undefined'&&au&&au.currentTime>0.3&&!au.paused)section.__scAudioOk=true}catch(e){}if(!section.__scAudioOk)useWall=true}
  if(useWall){
   const w=st.wall;if(!w.base)w.base=performance.now();
   t=w.acc+(w.running?(performance.now()-w.base)/1000:0);
  }else{try{t=(typeof au!=='undefined'&&au)?au.currentTime:0;if(sc&&sc.est>1&&au&&isFinite(au.duration)&&au.duration>1)t=t*(sc.est/au.duration)}catch(e){}}
  for(const p of pieces){const a=+p.dataset.at,o=p.dataset.off!==undefined?+p.dataset.off:1/0;p.classList.toggle('on',t>=a&&t<o)}
  if(sc&&sc.sents&&cap){let cur='';for(const sn of sc.sents){if(t>=sn.t)cur=sn.txt}
   if(section.__scSent!==cur){section.__scSent=cur;cap.innerHTML=scEsc(cur).replace(/«([^»]+)»/g,'<em class="sch">$1</em>')}}
  for(const s of steps)s.classList.toggle('done',t>=+s.dataset.t);
  if(pen){let last=null;for(const p of pieces){const a=+p.dataset.at;if(t>=a&&p.classList.contains('on')&&(!last||a>+last.dataset.at))last=p}
   if(last&&last.dataset.px!==undefined){pen.setAttribute('cx',last.dataset.px);pen.setAttribute('cy',last.dataset.py);pen.classList.add('on')}else pen.classList.remove('on')}
  if(sc&&sc.checks&&st.active===null){
   for(const c of sc.checks){
    if(st.done.has(c.at))continue;
    if(st.last>-1&&st.last<c.at&&t>=c.at&&(t-c.at)<0.9){scCheck(section,c,st);break}
    if(t>=c.at+0.9)st.done.add(c.at);
   }
  }
  st.last=t;
  section.__scRaf=requestAnimationFrame(tick);
 };
 tick();
}

/* Fallback board: any concept reel without scene data still gets a drawn diagram (title, one box per sentence, arrows). */
function autoScene(title,script,codeLines,keys){
 const raw=String(script||'').replace(/\s+/g,' ').trim();
 const ss=(raw.match(/[^.!?]+[.!?]*/g)||[]).map(s=>s.trim()).filter(Boolean).slice(0,4);
 if(!ss.length)ss.push(String(title||'Idea'));
 const stop=new Set('about after again because before being could every first from have into just like make more most much only other over really same should some than that their them then there these they this those through very what when where which while will with would your you are and the for not but can its has was were'.split(' '));
 const tl=String(title||'').toLowerCase(),cl=(codeLines||[]).join(' ').toLowerCase();
 const key=s=>{const w=s.replace(/[^A-Za-z0-9' -]/g,' ').split(/\s+/).filter(x=>x.length>2&&!stop.has(x.toLowerCase()));let b=w[0]||s.split(' ')[0]||'',bs=-1;for(const x of w){const l=x.toLowerCase();const sc2=Math.min(x.length,9)+(tl.indexOf(l)>=0?6:0)+(cl.indexOf(l)>=0?8:0);if(sc2>bs){bs=sc2;b=x}}return b.length>14?b.slice(0,13)+'.':b};
 const sents=[];let t=0;
 const hasCode=Array.isArray(codeLines)&&codeLines.length;
 const n=ss.length,gap=hasCode?(n>3?22:26):(n>3?30:34),y0=hasCode?(n>3?56:62):(n>3?38:46);
 const pieces=hasCode?[{k:'code',x:6,y:9,lines:codeLines.slice(0,3).map(l=>String(l).slice(0,30)),at:0.2}]:[{k:'txt',x:50,y:20,text:String(title||'').slice(0,26),cls:'sclabel scbig',anchor:'middle',at:0.2}];
 ss.forEach((s,i)=>{
  const at=Math.round(t*100)/100;sents.push({t:at,txt:s});
  const y=y0+i*gap;
  if(i>0)pieces.push({k:'arrow',x1:50,y1:y-gap+18,x2:50,y2:y-1,at:at+0.2});
  pieces.push({k:'box',x:12,y:y,w:76,h:16,value:(keys&&keys[i]?String(keys[i]).slice(0,18):key(s)),at:at+0.3,valAt:at+0.7});
  t+=Math.max(2.2,s.split(' ').length/2.8);
 });
 return {pieces,sents,steps:null,checks:[],est:Math.round(t*100)/100};
}
