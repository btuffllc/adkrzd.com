(()=>{'use strict';
const $=s=>document.querySelector(s);
const SRC={ 'FinaLatourGenDom.ged':"Brian's MyHeritage tree (Dec 5, 2026)", 'Fina-Family-Tree.ged':"Brian's Ancestry tree (May 2026)",
  'Fina_Latour_Tree_2026-12-06.ged':"Saranac Lake Historian's corrected tree (Dec 6, 2026)"};
const srcLabel=s=>{ if(!s) return ''; if(Array.isArray(s)) return s.map(srcLabel).join(' + '); return String(s).split(' + ').map(x=>SRC[x]||x).join(' + '); };
const esc=s=>String(s==null?'':s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
let DB=null, P=null, IMG=null;
const st={root:null,layout:'vertical',up:4,down:2,branch:'both',dates:true,places:true,photos:true,badges:true,living:true,scale:1,tx:0,ty:0,hl:null};
const W=208,H=74,GX=26,GY=74;

/* ---------- gate: PBKDF2 -> AES-GCM ---------- */
const b64=s=>Uint8Array.from(atob(s),c=>c.charCodeAt(0));
async function getPayload(){ const r=await fetch('./data.enc.json',{cache:'no-store'}); if(!r.ok) throw new Error('missing'); return r.json(); }
async function decryptWithKey(key,pl){
  const pt=await crypto.subtle.decrypt({name:'AES-GCM',iv:b64(pl.iv),additionalData:new TextEncoder().encode(pl.aad)},key,b64(pl.ct));
  return JSON.parse(new TextDecoder().decode(pt));
}
async function unlock(pw){
  const pl=await getPayload();
  const base=await crypto.subtle.importKey('raw',new TextEncoder().encode(pw),'PBKDF2',false,['deriveKey']);
  const key=await crypto.subtle.deriveKey({name:'PBKDF2',hash:'SHA-256',salt:b64(pl.salt),iterations:pl.iter},base,{name:'AES-GCM',length:256},true,['decrypt']);
  const data=await decryptWithKey(key,pl);
  try{ const raw=await crypto.subtle.exportKey('raw',key); sessionStorage.setItem('flk',btoa(String.fromCharCode(...new Uint8Array(raw)))); }catch(e){}
  return data;
}
async function tryResume(){
  const k=sessionStorage.getItem('flk'); if(!k) return null;
  try{ const pl=await getPayload(); const key=await crypto.subtle.importKey('raw',b64(k),{name:'AES-GCM'},false,['decrypt']); return await decryptWithKey(key,pl);}catch(e){ sessionStorage.removeItem('flk'); return null; }
}
$('#gate-form').addEventListener('submit',async e=>{
  e.preventDefault(); const msg=$('#gate-msg'); msg.textContent='Opening…'; $('#unlock').disabled=true;
  try{ start(await unlock($('#pw').value)); msg.textContent=''; }
  catch(err){ msg.textContent= err.message==='missing'?'The tree data file is missing.':'That password did not open the tree.'; }
  finally{ $('#unlock').disabled=false; $('#pw').value=''; }
});
$('#btn-lock').addEventListener('click',()=>{ sessionStorage.removeItem('flk'); location.reload(); });
tryResume().then(d=>{ if(d) start(d); else $('#pw').focus(); });

/* ---------- helpers ---------- */
const yrs=p=>{ if(!p) return ''; const b=p.birthYear, d=p.deathYear; if(!b&&!d) return p.living?'Living':''; return (b||'?')+(d?' – '+d:(p.living?'':' – ?')); };
const initials=p=>{ const t=(p.given||p.name||'?').replace(/\(.*?\)|".*?"/g,'').trim().split(/\s+/); const s=(p.surname||'').trim(); return ((t[0]||'?')[0]+(s?s[0]:(t[1]||'')[0]||'')).toUpperCase(); };
const brClass=p=>p.branch.includes('fina')&&p.branch.includes('latour')?'both':(p.branch[0]==='other'?'':p.branch[0]);
const shortPlace=s=>s?String(s).split(',')[0].trim():'';
function visible(id){ const p=P[id]; if(!p) return false;
  if(!st.living && p.living) return false;
  if(st.branch!=='both' && id!==st.root && !p.branch.includes(st.branch) && !(p.branch.includes('fina')&&p.branch.includes('latour'))) return false;
  return true; }
function parentsOf(id){ const ps=(P[id].parents||[]).filter(visible); const m=ps.filter(x=>P[x].sex==='M'), f=ps.filter(x=>P[x].sex==='F'), o=ps.filter(x=>P[x].sex!=='M'&&P[x].sex!=='F');
  return [m[0],f[0]].concat(o).filter(Boolean).slice(0,2); }
const childrenOf=id=>(P[id].children||[]).filter(visible).sort((a,b)=>(P[a].birthYear||9999)-(P[b].birthYear||9999));

/* ---------- start ---------- */
function start(data){
  DB=data; P=data.people; IMG=data.images||{};
  st.root=data.meta.root; $('#gate').hidden=true; $('#app').hidden=false;
  const L=$('#legend'); L.innerHTML='<i style="background:var(--lake)"></i>Fina side<i style="background:var(--balsam)"></i>Latour side<i style="background:var(--ochre)"></i>Both<i style="background:var(--rule)"></i>Married in or other';
  bindUI(); render(true);
}

/* ---------- layout: hourglass ---------- */
function hourglass(){
  const nodes=[], edges=[]; let slotA=0, slotD=0; const seen=new Map();
  function placeA(id,g,key){ const ps= g<st.up? parentsOf(id):[]; let x;
    if(ps.length){ const xs=ps.map((p,i)=>{ const r=placeA(p,g+1,key+'.'+i); edges.push([r.key,key]); return r.x; }); x=(Math.min(...xs)+Math.max(...xs))/2; }
    else { x=slotA++; }
    const more=g>=st.up && parentsOf(id).length>0;
    nodes.push({id,g:-g,x,key,more:more?'up':null}); return {x,key}; }
  function placeD(id,g,key){ const cs= g<st.down? childrenOf(id):[]; let x;
    if(cs.length){ const xs=cs.map((c,i)=>{ const r=placeD(c,g+1,key+'/'+i); edges.push([key,r.key]); return r.x; }); x=(Math.min(...xs)+Math.max(...xs))/2; }
    else { x=slotD++; }
    if(g>0){ const more=g>=st.down && childrenOf(id).length>0; nodes.push({id,g,x,key,more:more?'down':null}); }
    return {x,key}; }
  const rA=placeA(st.root,0,'r'); const nA=nodes.length; const rD=placeD(st.root,0,'r');
  const off=rA.x-rD.x; for(let i=nA;i<nodes.length;i++) nodes[i].x+=off;
  // spouses beside root
  const sp=(P[st.root].spouses||[]).map(s=>s.id).filter(visible);
  const rowMax=nodes.filter(n=>n.g===0).reduce((m,n)=>Math.max(m,n.x),rA.x);
  sp.forEach((s,i)=>{ nodes.push({id:s,g:0,x:rowMax+1+i,key:'s'+i,spouse:true}); edges.push(['r','s'+i,'sp']); });
  return {nodes,edges};
}
function posOf(n){ return st.layout==='horizontal' ? {x:n.g*(W+90), y:n.x*(H+22)} : {x:n.x*(W+GX), y:n.g*(H+GY)}; }

/* ---------- render ---------- */
const cardsEl=()=>$('#cards'), linksEl=()=>$('#links');
let current={nodes:[],edges:[]};
function render(fit){
  hidePop(); $('#root-name').textContent=P[st.root].name;
  if(st.layout==='fan') return renderFan(fit);
  const g=hourglass(); current=g; const byKey=new Map();
  let minX=1e9,minY=1e9,maxX=-1e9,maxY=-1e9;
  g.nodes.forEach(n=>{ const p=posOf(n); n.px=p.x; n.py=p.y; byKey.set(n.key,n); minX=Math.min(minX,p.x);minY=Math.min(minY,p.y);maxX=Math.max(maxX,p.x+W);maxY=Math.max(maxY,p.y+H); });
  const pad=60; const ox=-minX+pad, oy=-minY+pad; g.nodes.forEach(n=>{n.px+=ox;n.py+=oy;});
  const svg=linksEl(); svg.setAttribute('width',maxX-minX+pad*2); svg.setAttribute('height',maxY-minY+pad*2); svg.classList.remove('fan');
  let d='';
  g.edges.forEach(([a,b,t])=>{ const A=byKey.get(a), B=byKey.get(b); if(!A||!B) return;
    if(t==='sp'){ if(st.layout==='horizontal'){ const x=A.px+W/2; d+=`<path d="M${x} ${A.py+H} V${B.py}" stroke-dasharray="4 4"/>`; } else { const y=A.py+H/2; d+=`<path d="M${A.px+W} ${y} H${B.px}" stroke-dasharray="4 4"/>`; } return; }
    if(st.layout==='horizontal'){ const x1=A.px+W, y1=A.py+H/2, x2=B.px, y2=B.py+H/2, mx=(x1+x2)/2; d+=`<path data-a="${A.id}" data-b="${B.id}" d="M${x1} ${y1} H${mx} V${y2} H${x2}"/>`; }
    else { const x1=A.px+W/2, y1=A.py+H, x2=B.px+W/2, y2=B.py, my=(y1+y2)/2; d+=`<path data-a="${A.id}" data-b="${B.id}" d="M${x1} ${y1} V${my} H${x2} V${y2}"/>`; } });
  svg.innerHTML=d;
  const frag=document.createDocumentFragment();
  g.nodes.forEach(n=>frag.appendChild(cardEl(n)));
  const ce=cardsEl(); ce.innerHTML=''; ce.appendChild(frag);
  world.w=maxX-minX+pad*2; world.h=maxY-minY+pad*2;
  if(fit) fitView(); else applyTx();
  if(st.hl) highlight(st.hl,false);
}
function cardEl(n){
  const p=P[n.id]; const b=document.createElement('button'); b.type='button';
  b.className='pc '+brClass(p)+(n.id===st.root?' root':''); b.style.left=n.px+'px'; b.style.top=n.py+'px'; b.dataset.id=n.id;
  const yl=[st.dates?yrs(p):'', st.places&&p.facts&&p.facts.birth&&p.facts.birth.place?shortPlace(p.facts.birth.place):''].filter(Boolean).join(' · ');
  const av=st.photos&&p.avatar?`<img src="${p.avatar}" alt="">`:esc(initials(p));
  const nPh=(p.photos||[]).length, disp=(p.conflicts||[]).some(c=>!c.resolved);
  const bd=st.badges?`<span class="badges">${nPh?`<span class="badge" title="${nPh} family photo${nPh>1?'s':''}">${nPh} photo${nPh>1?'s':''}</span>`:''}${disp?'<span class="badge disp" title="Sources disagree">Disputed</span>':''}</span>`:'';
  b.innerHTML=`<span class="av">${av}</span><span class="tx"><span class="nm">${esc(p.name)}</span><span class="yr">${esc(yl)}</span></span>${bd}`;
  b.setAttribute('aria-label',`${p.name}${yrs(p)?', '+yrs(p):''}. Press Enter for details.`);
  b.addEventListener('mouseenter',()=>showPop(n.id,b)); b.addEventListener('mouseleave',schedHide);
  b.addEventListener('focus',()=>showPop(n.id,b)); b.addEventListener('blur',schedHide);
  b.addEventListener('click',e=>{ if(moved) return; openDetail(n.id); });
  if(n.more){ const m=document.createElement('span'); m.className='more'; m.setAttribute('role','button'); m.tabIndex=0;
    m.textContent='+'; m.title=n.more==='up'?'Center on this person to see their parents':'Center on this person to see their children';
    m.setAttribute('aria-label',m.title);
    const H2=H/2-13; if(st.layout==='horizontal'){ m.style.cssText=n.more==='up'?`left:-14px;top:${H2}px`:`right:-14px;top:${H2}px`; } else { m.style.cssText=n.more==='up'?`left:${W/2-13}px;top:-14px`:`left:14px;bottom:-14px`; }
    const go=e=>{ e.stopPropagation(); reroot(n.id); }; m.addEventListener('click',go); m.addEventListener('keydown',e=>{ if(e.key==='Enter'||e.key===' '){ e.preventDefault(); go(e);} });
    b.appendChild(m); }
  return b;
}

/* ---------- fan chart ---------- */
function renderFan(fit){
  const gens=Math.min(st.up,7), R0=128, RW=gens>5?74:92, span=240, a0=-210;
  const svg=linksEl(); svg.classList.add('fan'); const size=2*(R0+gens*RW)+80; const c=size/2;
  const hh=c+Math.max(R0,(R0+gens*RW)*0.5)+30; svg.setAttribute('width',size); svg.setAttribute('height',hh);
  const col={fina:'#2F5468',latour:'#2E4B3C',both:'#8F6114',other:'#6F6A5F'};
  const rad=d=>d*Math.PI/180, pt=(r,a)=>[c+r*Math.cos(rad(a)), c+r*Math.sin(rad(a))];
  let out=''; const slots=[[st.root]];
  for(let g=1; g<=gens; g++){ const prev=slots[g-1], row=[];
    prev.forEach(id=>{ if(!id){row.push(null,null);return;} const ps=parentsOf(id); const f=ps.find(x=>P[x].sex==='M')||null, m=ps.find(x=>P[x].sex==='F')||null;
      const rest=ps.filter(x=>x!==f&&x!==m); row.push(f||rest[0]||null, m||rest[1]||null); }); slots.push(row);
    const n=row.length, step=span/n, ri=R0+(g-1)*RW, ro=ri+RW-3;
    row.forEach((id,i)=>{ if(!id) return; const p=P[id]; const s=a0+i*step, e=s+step, large=step>180?1:0;
      const [x1,y1]=pt(ro,s),[x2,y2]=pt(ro,e),[x3,y3]=pt(ri,e),[x4,y4]=pt(ri,s);
      const k=brClass(p)||'other'; const op=Math.max(.55,1-g*.07);
      out+=`<path class="seg" tabindex="0" role="button" data-id="${id}" aria-label="${esc(p.name)} ${esc(yrs(p))}" style="fill:${col[k]};fill-opacity:${op}" d="M${x1} ${y1} A${ro} ${ro} 0 ${large} 1 ${x2} ${y2} L${x3} ${y3} A${ri} ${ri} 0 ${large} 0 ${x4} ${y4}Z"/>`;
      const mid=(s+e)/2, rm=(ri+ro)/2, arcLen=rad(step)*rm; let txt='';
      if(g<=4 && arcLen>70){ // tangential text
        const [tx,ty]=pt(rm,mid); let rot=mid+90; if(rot>90&&rot<270) rot+=180;
        const max=Math.floor(arcLen/7.2); const nm=p.name.length>max?p.name.slice(0,max-1)+'…':p.name;
        txt=`<text x="${tx}" y="${ty}" text-anchor="middle" dominant-baseline="middle" transform="rotate(${rot} ${tx} ${ty})">${esc(nm)}${st.dates&&yrs(p)?`<tspan x="${tx}" dy="15" font-size="11">${esc(yrs(p))}</tspan>`:''}</text>`;
      } else if(arcLen>11){ // radial text
        const [tx,ty]=pt(rm,mid); let rot=mid; let anchor='middle'; if(mid<-90||mid>90){ rot=mid+180; }
        const max=Math.floor((RW-10)/6.4); const nm=(p.given||p.name).split(' ')[0]+' '+(p.surname||''); const t=nm.length>max?nm.slice(0,max-1)+'…':nm;
        txt=`<text x="${tx}" y="${ty}" text-anchor="${anchor}" dominant-baseline="middle" font-size="11" transform="rotate(${rot} ${tx} ${ty})">${esc(t)}</text>`; }
      out+=txt; }); }
  svg.innerHTML=out;
  svg.querySelectorAll('path.seg').forEach(el=>{ const id=el.dataset.id;
    el.addEventListener('mouseenter',()=>showPop(id,el)); el.addEventListener('mouseleave',schedHide);
    el.addEventListener('focus',()=>showPop(id,el)); el.addEventListener('blur',schedHide);
    el.addEventListener('click',()=>{ if(!moved) openDetail(id); }); el.addEventListener('keydown',e=>{ if(e.key==='Enter'){ openDetail(id);} }); });
  const ce=cardsEl(); ce.innerHTML=''; const n={id:st.root,px:c-W/2,py:c-H/2,key:'r'}; ce.appendChild(cardEl(n));
  world.w=size; world.h=hh; current={nodes:[n],edges:[]};
  if(fit) fitView(); else applyTx();
}

/* ---------- pan / zoom ---------- */
const world={w:1000,h:800};
function applyTx(){ $('#world').style.transform=`translate(${st.tx}px,${st.ty}px) scale(${st.scale})`; }
function fitView(all){ const s=$('#stage').getBoundingClientRect(); const f=Math.min(s.width/world.w,s.height/world.h);
  const k=Math.min(1.1,Math.max(all===true?.2:(st.layout==='fan'?.45:.62),f)); st.scale=k;
  st.tx=(s.width-world.w*k)/2; st.ty=Math.max(8,(s.height-world.h*k)/2);
  if(all!==true && world.w*k>s.width){ const r=current.nodes.find(n=>n.key==='r'); if(r){ st.tx=s.width/2-(r.px+W/2)*k; } }
  if(all!==true && world.h*k>s.height){ const r=current.nodes.find(n=>n.key==='r'); if(r){ st.ty=s.height/2-(r.py+H/2)*k; } }
  applyTx(); }
function zoomAt(f,cx,cy){ const s=$('#stage').getBoundingClientRect(); cx=cx==null?s.width/2:cx; cy=cy==null?s.height/2:cy;
  const k=Math.min(2.2,Math.max(.2,st.scale*f)); st.tx=cx-(cx-st.tx)*(k/st.scale); st.ty=cy-(cy-st.ty)*(k/st.scale); st.scale=k; applyTx(); }
function centerOn(px,py,k){ const s=$('#stage').getBoundingClientRect(); if(k) st.scale=k; const d=$('#detail'); let cx=s.width/2; if(d&&!d.hidden&&!matchMedia('(max-width:760px)').matches){ const r=d.getBoundingClientRect(); cx=(r.right+s.width)/2; } st.tx=cx-px*st.scale; st.ty=s.height/2-py*st.scale; applyTx(); }
let moved=false;
function bindPan(){
  const stage=$('#stage'); const pts=new Map(); let last=null, pinch=null;
  stage.addEventListener('pointerdown',e=>{ if(e.target.closest('.more')) return; pts.set(e.pointerId,{x:e.clientX,y:e.clientY}); moved=false; last={x:e.clientX,y:e.clientY};
    if(pts.size===2){ const [a,b]=[...pts.values()]; pinch={d:Math.hypot(a.x-b.x,a.y-b.y)}; } });
  stage.addEventListener('pointermove',e=>{ if(!pts.has(e.pointerId)) return; pts.set(e.pointerId,{x:e.clientX,y:e.clientY});
    if(pts.size===2&&pinch){ const [a,b]=[...pts.values()]; const d=Math.hypot(a.x-b.x,a.y-b.y); const r=stage.getBoundingClientRect(); zoomAt(d/pinch.d,(a.x+b.x)/2-r.left,(a.y+b.y)/2-r.top); pinch.d=d; moved=true; return; }
    const dx=e.clientX-last.x, dy=e.clientY-last.y; if(Math.abs(dx)+Math.abs(dy)>3){ if(!moved){ moved=true; stage.classList.add('dragging'); try{stage.setPointerCapture(e.pointerId);}catch(_){} } }
    if(moved){ st.tx+=dx; st.ty+=dy; applyTx(); hidePop(); } last={x:e.clientX,y:e.clientY}; });
  const up=e=>{ pts.delete(e.pointerId); if(pts.size<2) pinch=null; stage.classList.remove('dragging'); setTimeout(()=>{moved=false;},0); };
  stage.addEventListener('pointerup',up); stage.addEventListener('pointercancel',up);
  stage.addEventListener('wheel',e=>{ e.preventDefault(); const r=stage.getBoundingClientRect(); zoomAt(e.deltaY<0?1.12:1/1.12,e.clientX-r.left,e.clientY-r.top); },{passive:false});
  stage.addEventListener('keydown',e=>{ if(e.target!==stage) return; const k=e.key, s=60;
    if(k==='ArrowLeft'){st.tx+=s;applyTx();} else if(k==='ArrowRight'){st.tx-=s;applyTx();} else if(k==='ArrowUp'){st.ty+=s;applyTx();} else if(k==='ArrowDown'){st.ty-=s;applyTx();}
    else if(k==='+'||k==='='){zoomAt(1.15);} else if(k==='-'){zoomAt(1/1.15);} else return; e.preventDefault(); });
  $('#z-in').onclick=()=>zoomAt(1.2); $('#z-out').onclick=()=>zoomAt(1/1.2); $('#z-fit').onclick=()=>fitView(true);
  window.addEventListener('resize',()=>applyTx());
}

/* ---------- expanded card ---------- */
function factRow(label,f){ if(!f||(!f.date&&!f.place)) return '';
  return `<dt>${label}</dt><dd>${esc([f.date,f.place].filter(Boolean).join(', '))}<span class="cite">Source: ${esc(srcLabel(f.source))}${f.cites&&f.cites.length?' · '+esc(f.cites.slice(0,2).join('; ')):''}</span></dd>`; }
function relList(ids,extra){ return '<ul class="rel">'+ids.map(id=>{ const p=P[id]; if(!p) return ''; return `<li><button type="button" data-goto="${id}">${esc(p.name)}</button> <span class="cite" style="display:inline">${esc(yrs(p))}${extra?extra(id):''}</span></li>`; }).join('')+'</ul>'; }
function cardHTML(id,full){
  const p=P[id]; const f=p.facts||{};
  const av=p.avatar?`<img src="${p.avatar}" alt="Photo of ${esc(p.name)}">`:esc(initials(p));
  let h=`<div class="xc-head"><span class="av">${av}</span><div><h3>${esc(p.name)}</h3><div class="sub">${esc(yrs(p))}${p.living&&yrs(p)!=='Living'?' · living':''}</div>${p.role?`<span class="role">${esc(p.role)}</span>`:''}${p.aka?`<div class="sub">Also known as ${esc(p.aka)}</div>`:''}</div></div><div class="xc-body">`;
  const rows=factRow('Born',f.birth)+factRow('Baptized',f.baptism||f.christening)+factRow('Died',f.death)+factRow('Buried',f.burial);
  h+= rows?`<dl class="facts">${rows}</dl>`:'<p class="needs">[NEEDS: birth and death details]</p>';
  (p.corrections||[]).forEach(c=>{ h+=`<div class="fix-box"><strong>Corrected:</strong> ${esc(c.text)}<span class="cite">Source: ${esc(c.source)}</span></div>`; });
  (p.conflicts||[]).filter(c=>!c.resolved).forEach(c=>{ h+=`<div class="disp-box"><strong>Disputed ${esc(c.field)}:</strong><ul class="plist">`+c.values.map(v=>`<li>${esc(v.value||[v.date,v.place].filter(Boolean).join(', ')||'(blank)')} <span class="cite" style="display:inline">(${esc(srcLabel(v.source))})</span></li>`).join('')+'</ul>'+(c.note?`<span class="cite">${esc(c.note)} (${esc(c.note_source||'')})</span>`:'')+'</div>'; });
  if(p.name_in_gedcom) h+=`<p class="cite">Name in the GEDCOM files: ${esc(p.name_in_gedcom)}</p>`;
  const sp=p.spouses||[], par=p.parents||[], ch=p.children||[], step=p.stepparents||[];
  if(par.length||sp.length||ch.length){ h+='<h4>Family</h4>';
    if(par.length) h+='<div class="cite">'+(p.parents_unproven?'Parents (unproven tree link, no record)':'Parents')+'</div>'+relList(par);
    if(step.length) h+='<div class="cite">Step-parent</div>'+relList(step);
    if(sp.length){ h+='<div class="cite">Spouses and partners</div><ul class="rel">'+sp.map(s=>{ const q=P[s.id]; if(!q) return ''; const m=s.marriage; const t=s.type==='partner'?' · not married':(m&&m.date?' · married '+m.date+(m.place?', '+m.place:''):'');
      return `<li><button type="button" data-goto="${s.id}">${esc(q.name)}</button> <span class="cite" style="display:inline">${esc(yrs(q)+t)}${m&&m.disputed?' (disputed)':''}</span>${m&&m.note?`<span class="cite">${esc(m.note)}</span>`:''}${m&&full?`<span class="cite">Source: ${esc(srcLabel(m.source))}</span>`:''}</li>`; }).join('')+'</ul>'; }
    if(ch.length) h+='<div class="cite">Children</div>'+relList(ch); }
  const ph=p.photos||[]; if(ph.length){ h+='<h4>Family photos</h4>';
    const em=ph.filter(x=>x.image); if(em.length) h+='<div class="thumbs">'+em.map(x=>`<button type="button" data-img="${x.image}" data-cap="${esc(x.title)}" data-src="${esc(x.source)}" aria-label="Open photo: ${esc(x.title)}"><img src="${IMG[x.image]}" alt="${esc(x.title)}"></button>`).join('')+'</div>';
    const dr=ph.filter(x=>!x.image&&x.url), an=ph.filter(x=>!x.image&&!x.url); const lim=full?dr.length:4;
    if(dr.length) h+=`<ul class="plist">`+dr.slice(0,lim).map(x=>`<li><a href="${esc(x.url)}" target="_blank" rel="noopener noreferrer">${esc(x.title.replace(/\.(jpe?g|png)$/i,''))}</a></li>`).join('')+(dr.length>lim?`<li>and ${dr.length-lim} more in the full card</li>`:'')+'</ul><span class="cite">Photo links open in Tuffy\'s shared Google Drive folder.</span>';
    if(an.length&&full) h+='<ul class="plist">'+an.map(x=>`<li>${esc(x.title)} <span class="cite" style="display:inline">(Ancestry tree photo; image not in the export)</span></li>`).join('')+'</ul>';
    else if(an.length) h+=`<span class="cite">${an.length} more photo${an.length>1?'s':''} listed in the Ancestry tree.</span>`; }
  if(full){
    const res=p.residences||[]; if(res.length) h+='<h4>Lived in</h4><ul class="plist">'+res.slice(0,8).map(r=>`<li>${esc(r.place)}${r.date?' ('+esc(r.date)+')':''}</li>`).join('')+'</ul>';
    const oth=(p.other||[]).filter(o=>o.value||o.place); if(oth.length) h+='<h4>Life events</h4><ul class="plist">'+oth.slice(0,8).map(o=>`<li>${esc(o.type)}${o.value?': '+esc(o.value):''}${o.date?', '+esc(o.date):''}${o.place?', '+esc(o.place):''}</li>`).join('')+'</ul>';
    if((p.notes||[]).length) h+='<h4>Notes</h4><div class="notes">'+p.notes.map(n=>`<p>${esc(n.text)}<span class="cite">Source: ${n.url?`<a href="${esc(n.url)}" target="_blank" rel="noopener noreferrer">${esc(srcLabel(n.source))}</a>`:esc(srcLabel(n.source))}</span></p>`).join('')+'</div>';
    if((p.needs||[]).length) h+='<h4>Gaps</h4><p class="needs">'+p.needs.map(n=>'[NEEDS: '+esc(n)+']').join(' ')+'</p>';
    h+='<h4>Sources</h4><p class="cite">'+[...new Set(p.sources)].map(srcLabel).map(esc).join('<br>')+'</p>';
  } else if((p.notes||[]).length){ h+=`<h4>Notes</h4><div class="notes"><p>${esc(p.notes[0].text.slice(0,220))}${p.notes[0].text.length>220?'…':''}<span class="cite">Source: ${esc(srcLabel(p.notes[0].source))}</span></p></div>`; }
  return h+'</div>';
}
let hideT=null;
function showPop(id,anchor){ if(matchMedia('(max-width:760px)').matches) return; clearTimeout(hideT); const pop=$('#pop'); pop.innerHTML=cardHTML(id,false); pop.hidden=false; pop.dataset.id=id;
  const r=anchor.getBoundingClientRect(), pw=pop.offsetWidth, ph=pop.offsetHeight, vw=innerWidth, vh=innerHeight;
  let x=r.right+12; if(x+pw>vw-8) x=r.left-pw-12; if(x<8) x=Math.min(vw-pw-8,Math.max(8,r.left)); let y=Math.min(Math.max(72,r.top-20),vh-ph-8);
  pop.style.left=x+'px'; pop.style.top=y+'px'; wireCard(pop); }
function schedHide(){ clearTimeout(hideT); hideT=setTimeout(hidePop,220); }
function hidePop(){ const p=$('#pop'); if(p) p.hidden=true; }
function wireCard(root){ root.querySelectorAll('[data-goto]').forEach(b=>b.onclick=()=>openDetail(b.dataset.goto));
  root.querySelectorAll('[data-img]').forEach(b=>b.onclick=()=>lightbox(b.dataset.img,b.dataset.cap,b.dataset.src)); }
function openDetail(id){ hidePop(); const d=$('#detail'); d.dataset.id=id;
  d.innerHTML=cardHTML(id,true)+`<div class="actions"><button class="btn" id="see">See in tree</button>${id!==st.root?'<button class="btn alt" id="ctr">Center tree here</button>':''}<button class="btn alt close" id="cls">Close</button></div>`;
  d.hidden=false; d.scrollTop=0; wireCard(d); $('#see').onclick=()=>seeInTree(id); const c=$('#ctr'); if(c) c.onclick=()=>reroot(id); $('#cls').onclick=()=>{ d.hidden=true; };
  $('#see').focus({preventScroll:true}); }
function seeInTree(id){ const inView=[...document.querySelectorAll('#cards .pc')].some(el=>el.dataset.id===id) || (st.layout==='fan'&&document.querySelector(`#links [data-id="${id}"]`));
  if(!inView){ st.root=id; st.hl=id; render(true); } highlight(id,true);
  if(matchMedia('(max-width:760px)').matches) $('#detail').hidden=true; }
function highlight(id,center){ st.hl=id; document.querySelectorAll('.pc.hl').forEach(e=>e.classList.remove('hl'));
  const el=[...document.querySelectorAll('#cards .pc')].find(e=>e.dataset.id===id);
  if(el){ el.classList.add('hl'); if(center) centerOn(parseFloat(el.style.left)+W/2,parseFloat(el.style.top)+H/2,Math.max(st.scale,.8)); return; }
  const seg=document.querySelector(`#links [data-id="${id}"]`); if(seg&&center){ const b=seg.getBBox(); seg.style.filter='brightness(1.25)'; centerOn(b.x+b.width/2,b.y+b.height/2); } }
function reroot(id){ st.root=id; st.hl=id; const d=$('#detail'); if(!d.hidden) openDetail(id); render(true); }
function lightbox(iid,cap,src){ const lb=$('#lightbox'); lb.innerHTML=`<figure><img src="${IMG[iid]}" alt="${esc(cap)}"><figcaption>${esc(cap)}<br><small>${esc(src)}</small></figcaption></figure><button class="btn alt" style="background:#FFFFFF" id="lbx">Close</button>`;
  lb.hidden=false; const c=$('#lbx'); c.focus(); c.onclick=()=>lb.hidden=true; lb.onclick=e=>{ if(e.target===lb) lb.hidden=true; }; }

/* ---------- search ---------- */
let INDEX=[];
function norm(s){ return String(s).normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase(); }
function bindSearch(){
  INDEX=Object.values(P).map(p=>({id:p.id,t:norm(p.name+' '+(p.aka||'')+' '+(p.birthYear||'')+' '+(p.deathYear||''))}));
  const q=$('#q'), list=$('#q-list'); let sel=-1, res=[];
  const draw=()=>{ list.innerHTML=res.map((id,i)=>`<li role="option" id="qo${i}" aria-selected="${i===sel}" data-id="${id}"><span>${esc(P[id].name)}</span><span class="yrs">${esc(yrs(P[id]))}</span></li>`).join('');
    list.hidden=!res.length; q.setAttribute('aria-expanded',String(!!res.length)); if(sel>=0) q.setAttribute('aria-activedescendant','qo'+sel); else q.removeAttribute('aria-activedescendant'); };
  q.addEventListener('input',()=>{ const toks=norm(q.value).split(/\s+/).filter(Boolean); sel=-1;
    res= toks.length? INDEX.filter(x=>toks.every(t=>x.t.includes(t))).map(x=>x.id).sort((a,b)=>{ const sa=norm(P[a].name).startsWith(toks[0])?0:1, sb=norm(P[b].name).startsWith(toks[0])?0:1; return sa-sb || (P[a].birthYear||0)-(P[b].birthYear||0); }).slice(0,12):[]; draw(); });
  q.addEventListener('keydown',e=>{ if(e.key==='ArrowDown'){ sel=Math.min(res.length-1,sel+1); draw(); e.preventDefault(); } else if(e.key==='ArrowUp'){ sel=Math.max(0,sel-1); draw(); e.preventDefault(); }
    else if(e.key==='Enter'){ const id=res[sel>=0?sel:0]; if(id){ pick(id); } e.preventDefault(); } else if(e.key==='Escape'){ res=[]; draw(); } });
  list.addEventListener('mousedown',e=>{ const li=e.target.closest('li'); if(li){ e.preventDefault(); pick(li.dataset.id); } });
  q.addEventListener('blur',()=>setTimeout(()=>{ list.hidden=true; q.setAttribute('aria-expanded','false'); },150));
  function pick(id){ q.value=P[id].name; list.hidden=true; res=[]; openDetail(id); }
  document.addEventListener('keydown',e=>{ if(e.key==='/'&&document.activeElement!==q&&!/input|textarea/i.test(document.activeElement.tagName)){ e.preventDefault(); q.focus(); }
    if(e.key==='Escape'){ hidePop(); $('#lightbox').hidden=true; } });
}

/* ---------- options ---------- */
function bindUI(){
  bindPan(); bindSearch();
  const opt=$('#options'), bv=$('#btn-view');
  bv.onclick=()=>{ opt.hidden=!opt.hidden; bv.setAttribute('aria-expanded',String(!opt.hidden)); };
  $('#btn-close-options').onclick=()=>{ opt.hidden=true; bv.setAttribute('aria-expanded','false'); bv.focus(); };
  document.querySelectorAll('input[name=layout]').forEach(r=>r.onchange=()=>{ st.layout=r.value; render(true); });
  document.querySelectorAll('input[name=branch]').forEach(r=>r.onchange=()=>{ st.branch=r.value; render(true); });
  const rng=(id,k)=>{ const el=$(id); el.oninput=()=>{ st[k]=+el.value; $(id+'-o').textContent=el.value; render(true); }; }; rng('#g-up','up'); rng('#g-down','down');
  [['#t-dates','dates'],['#t-places','places'],['#t-photos','photos'],['#t-badges','badges'],['#t-living','living']].forEach(([s,k])=>{ $(s).onchange=e=>{ st[k]=e.target.checked; render(false); }; });
  $('#root-me').onclick=()=>reroot(DB.meta.root);
  $('#pop').addEventListener('mouseenter',()=>clearTimeout(hideT)); $('#pop').addEventListener('mouseleave',schedHide);
}
})();
