/* Panelito UI. Talks to the Python side through window.pywebview.api (see app.py). */
{
/* ================= helpers ================= */
const $=(s,r=document)=>r.querySelector(s);
const $$=(s,r=document)=>[...r.querySelectorAll(s)];
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const pad=n=>String(n).padStart(2,'0');
const clk=(d=new Date())=>`${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
const hm=(d=new Date())=>`${pad(d.getHours())}:${pad(d.getMinutes())}`;
const dur=s=>{s=Math.max(0,Math.round(s));const d=Math.floor(s/86400),h=Math.floor(s%86400/3600),m=Math.floor(s%3600/60);return d?`${d}d ${h}h`:h?`${h}h ${pad(m)}m`:m?`${m}m`:`${s}s`};
const size=b=>!b?'—':b>=1e9?(b/1e9).toFixed(1)+' GB':b>=1e6?Math.round(b/1e6)+' MB':Math.max(1,Math.round(b/1e3))+' KB';
const num=n=>n>=1e6?(n/1e6).toFixed(1)+'M':n>=1e3?(n/1e3).toFixed(n>=1e4?0:1)+'k':String(n||0);
const sid=u=>u?u.slice(0,8)+'…'+u.slice(-4):'—';
const MON=['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
const DAY=['Sun','Mon','Tue','Wed','Thu','Fri','Sat'];
const dshort=d=>`${d.getDate()} ${MON[d.getMonth()]}`;
const scenarioGuid=sc=>((sc||'').match(/^\{([0-9A-Fa-f]{16})\}/)||['',''])[1].toUpperCase();
const ago=iso=>{const t=Date.parse(iso);if(!t)return '';const s=(Date.now()-t)/1e3;return s<90?'just now':s<3600?Math.round(s/60)+' min ago':s<86400?Math.round(s/3600)+' h ago':s<86400*45?(n=>n===1?'1 day ago':n+' days ago')(Math.round(s/86400)):dshort(new Date(t))};
const dayOf=iso=>{const d=new Date(iso);if(isNaN(d))return 'Earlier';const t=new Date();const y=new Date(Date.now()-864e5);return d.toDateString()===t.toDateString()?'Today':d.toDateString()===y.toDateString()?'Yesterday':dshort(d)};
const AVC=['#ff8fa3','#b9a3d4','#79e2c0','#ffc46b','#9cc8ff','#f2a6ff','#ffb38a'];
const av=(n,s=30)=>{n=n||'?';const c=AVC[[...n].reduce((a,ch)=>a+ch.charCodeAt(0),0)%AVC.length];return `<span class="av" style="--c:${c};width:${s}px;height:${s}px;font-size:${Math.round(s*.4)}px" aria-hidden="true">${esc((n.replace(/[^A-Za-z]/g,'').slice(0,2)||'?').toUpperCase())}</span>`};
const UUIDRE=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const debounce=(f,ms)=>{let t;return(...a)=>{clearTimeout(t);t=setTimeout(()=>f(...a),ms)}};
const copyText=v=>{try{navigator.clipboard.writeText(v).catch(()=>{})}catch(e){}};

const I={
shuffle:'<path d="M16 3h5v5M4 20 21 3M21 16v5h-5M15 15l6 6M4 4l5 5"/>',grid:'<rect x="3" y="3" width="7" height="9" rx="1.5"/><rect x="14" y="3" width="7" height="5" rx="1.5"/><rect x="14" y="12" width="7" height="9" rx="1.5"/><rect x="3" y="16" width="7" height="5" rx="1.5"/>',
terminal:'<rect x="2" y="4" width="20" height="16" rx="2"/><path d="M6 9l3 3-3 3M12 15h5"/>',
users:'<path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M22 21v-2a4 4 0 0 0-3-3.9M16 3.1a4 4 0 0 1 0 7.8"/>',
package:'<path d="M21 8l-9-5-9 5v8l9 5 9-5z"/><path d="M3.3 7.5L12 12l8.7-4.5M12 22V12M7.5 5.5l9 5"/>',
sliders:'<path d="M4 21v-7M4 10V3M12 21v-9M12 8V3M20 21v-5M20 12V3M1 14h6M9 8h6M17 16h6"/>',
folder:'<path d="M4 20h16a2 2 0 0 0 2-2V8a2 2 0 0 0-2-2h-7.9a2 2 0 0 1-1.7-.9L9.6 3.9A2 2 0 0 0 7.9 3H4a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2z"/>',
clock:'<circle cx="12" cy="12" r="10"/><path d="M12 6v6l4 2"/>',
minus:'<path d="M5 12h14"/>',
power:'<path d="M12 3v9"/><path d="M6.3 7a8 8 0 1 0 11.4 0"/>',
music:'<path d="M9 18V5l12-2v13"/><circle cx="6" cy="18" r="3"/><circle cx="18" cy="16" r="3"/>',
shield:'<path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/>',
history:'<path d="M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8"/><path d="M3 3v5h5M12 7v5l4 2"/>',
search:'<circle cx="11" cy="11" r="7"/><path d="M21 21l-4.3-4.3"/>',
bell:'<path d="M12 2.8c.8 0 1.4.6 1.4 1.4v.6a6.1 6.1 0 0 1 4.7 5.9c0 4.7 1.4 6.3 2.4 7.1H3.5c1-.8 2.4-2.4 2.4-7.1a6.1 6.1 0 0 1 4.7-5.9v-.6c0-.8.6-1.4 1.4-1.4z"/><path d="M9.7 20.3a2.5 2.5 0 0 0 4.6 0"/>',
restart:'<path d="M3 12a9 9 0 0 1 15.5-6.2L21 8"/><path d="M21 3v5h-5M21 12a9 9 0 0 1-15.5 6.2L3 16"/><path d="M8 16H3v5"/>',
stop:'<rect x="5" y="5" width="14" height="14" rx="2"/>',
play:'<path d="M7 4l13 8-13 8z"/>',
pause:'<path d="M8 4v16M16 4v16"/>',
copy:'<rect x="9" y="9" width="13" height="13" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/>',
down:'<path d="M6 9l6 6 6-6"/>',up:'<path d="M18 15l-6-6-6 6"/>',right:'<path d="M9 18l6-6-6-6"/>',
x:'<path d="M18 6L6 18M6 6l12 12"/>',check:'<path d="M20 6L9 17l-5-5"/>',
alert:'<path d="M10.3 3.9L1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z"/><path d="M12 9v4M12 17h.01"/>',
info:'<circle cx="12" cy="12" r="10"/><path d="M12 16v-4M12 8h.01"/>',
expand:'<path d="M15 3h6v6M9 21H3v-6M21 3l-7 7M3 21l7-7"/>',left:'<path d="M15 18l-6-6 6-6"/>',sortdown:'<path d="M7 4v16M3 16l4 4 4-4M14 6h7M14 12h5M14 18h3"/>',sortup:'<path d="M7 20V4M3 8l4-4 4 4M14 6h3M14 12h5M14 18h7"/>',palette:'<circle cx="12" cy="12" r="9"/><circle cx="8" cy="10" r="1.3"/><circle cx="12" cy="7.5" r="1.3"/><circle cx="16" cy="10" r="1.3"/><path d="M12 21a2.5 2.5 0 0 1 0-5h2a3 3 0 0 0 3-3"/>',edit:'<path d="M12 20h9"/><path d="M16.5 3.5a2.12 2.12 0 0 1 3 3L7 19l-4 1 1-4z"/>',upload:'<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4M17 8l-5-5-5 5M12 3v12"/>',
download:'<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4M7 10l5 5 5-5M12 15V3"/>',
lock:'<rect x="4" y="11" width="16" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/>',
grip:'<circle cx="9" cy="6" r="1"/><circle cx="15" cy="6" r="1"/><circle cx="9" cy="12" r="1"/><circle cx="15" cy="12" r="1"/><circle cx="9" cy="18" r="1"/><circle cx="15" cy="18" r="1"/>',
more:'<circle cx="12" cy="12" r="1"/><circle cx="19" cy="12" r="1"/><circle cx="5" cy="12" r="1"/>',
ext:'<path d="M15 3h6v6M10 14L21 3M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"/>',
plus:'<path d="M12 5v14M5 12h14"/>',
trash:'<path d="M3 6h18M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/>',
heart:'<path d="M20.8 4.6a5.5 5.5 0 0 0-7.8 0L12 5.7l-1-1.1a5.5 5.5 0 0 0-7.8 7.8L12 21.2l8.8-8.8a5.5 5.5 0 0 0 0-7.8z"/>',
star:'<path d="M12 2l3.1 6.3 6.9 1-5 4.9 1.2 6.8-6.2-3.2-6.2 3.2L7 14.2 2 9.3l6.9-1z"/>',
msg:'<path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/>',
ban:'<circle cx="12" cy="12" r="10"/><path d="M4.9 4.9l14.2 14.2"/>',
kick:'<path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4M16 17l5-5-5-5M21 12H9"/>',
menu:'<path d="M4 6h16M4 12h16M4 18h16"/>',
userplus:'<path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M19 8v6M22 11h-6"/>',
file:'<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><path d="M14 2v6h6"/>',
cpu:'<rect x="5" y="5" width="14" height="14" rx="2"/><rect x="9" y="9" width="6" height="6"/><path d="M9 2v3M15 2v3M9 19v3M15 19v3M19 9h3M19 15h3M2 9h3M2 15h3"/>',
zap:'<path d="M13 2L3 14h9l-1 8 10-12h-9z"/>',
mem:'<rect x="2" y="6" width="20" height="12" rx="2"/><path d="M6 10v4M10 10v4M14 10v4M18 10v4"/>',
net:'<path d="M12 20h.01M2 8.8a15 15 0 0 1 20 0M5 12.9a10 10 0 0 1 14 0M8.5 16.4a5 5 0 0 1 7 0"/>',
server:'<rect x="2" y="3" width="20" height="8" rx="2"/><rect x="2" y="13" width="20" height="8" rx="2"/><path d="M6 7h.01M6 17h.01"/>',
eye:'<path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>',
save:'<path d="M5 3h11l5 5v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2z"/><path d="M7 3v5h8V3M7 21v-7h10v7"/>',
bolt:'<path d="M13 2L4 14h7l-1 8 9-12h-7z"/>',
undo:'<path d="M3 7v6h6"/><path d="M21 17a9 9 0 0 0-15-6.7L3 13"/>',
layers:'<path d="M12 2L2 7l10 5 10-5z"/><path d="M2 17l10 5 10-5M2 12l10 5 10-5"/>',
globe:'<circle cx="12" cy="12" r="10"/><path d="M2 12h20M12 2a15 15 0 0 1 4 10 15 15 0 0 1-4 10 15 15 0 0 1-4-10 15 15 0 0 1 4-10z"/>',
key:'<circle cx="7.5" cy="15.5" r="5.5"/><path d="M21 2l-9.6 9.6M15.5 7.5l3 3L22 7l-3-3"/>',
map:'<path d="M1 6v16l7-4 8 4 7-4V2l-7 4-8-4-7 4z"/><path d="M8 2v16M16 6v16"/>',
skull:'<circle cx="9" cy="12" r="1.2"/><circle cx="15" cy="12" r="1.2"/><path d="M8 20v2h8v-2M12.5 17l-.5-1.5-.5 1.5"/><path d="M16 20a2 2 0 0 0 1.6-.8A8 8 0 1 0 6.4 19.2 2 2 0 0 0 8 20"/>',
crosshair:'<circle cx="12" cy="12" r="9"/><path d="M22 12h-4M6 12H2M12 6V2M12 22v-4"/>',
heli:'<path d="M3 5h18M12 5v3"/><path d="M6 12a4 4 0 0 1 4-4h5a5 5 0 0 1 0 10h-5a4 4 0 0 1-4-4z"/><path d="M6 12H2M9 18l-1 3M16 18l1 3M7 21h11"/>',
moon:'<path d="M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9z"/>',
radio:'<circle cx="12" cy="12" r="2"/><path d="M16.2 7.8a6 6 0 0 1 0 8.4M7.8 16.2a6 6 0 0 1 0-8.4M19.1 4.9a10 10 0 0 1 0 14.2M4.9 19.1a10 10 0 0 1 0-14.2"/>',
cloud:'<path d="M17.5 19H9a7 7 0 1 1 6.7-9h1.8a4.5 4.5 0 1 1 0 9z"/>',
car:'<path d="M5 17h14v-5l-2-5H7l-2 5z"/><circle cx="8" cy="17" r="2"/><circle cx="16" cy="17" r="2"/><path d="M5 12h14"/>',
cross:'<path d="M9 3h6v6h6v6h-6v6H9v-6H3V9h6z"/>',
box:'<path d="M3 7l9-4 9 4-9 4z"/><path d="M3 7v10l9 4 9-4V7M12 11v10"/>',
tools:'<path d="M14.7 6.3a1 1 0 0 0 0 1.4l1.6 1.6a1 1 0 0 0 1.4 0l3.8-3.8a6 6 0 0 1-7.9 7.9l-6.9 6.9a2.1 2.1 0 0 1-3-3l6.9-6.9a6 6 0 0 1 7.9-7.9z"/>',
eyeoff:'<path d="M17.9 17.9A10 10 0 0 1 12 20c-6.5 0-10-8-10-8a18 18 0 0 1 5.1-5.9M9.9 4.2A9 9 0 0 1 12 4c6.5 0 10 8 10 8a18 18 0 0 1-2.2 3.2M1 1l22 22"/><path d="M14.1 14.1a3 3 0 1 1-4.2-4.2"/>',
pin:'<path d="M12 17v5M9 3h6l-1 7 3 3H7l3-3z"/>',
sun:'<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>',
logout:'<path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4M16 17l5-5-5-5M21 12H9"/>',
};
const ic=(n,s=18,c='')=>`<svg class="i ${c}" width="${s}" height="${s}" viewBox="0 0 24 24" aria-hidden="true">${I[n]||''}</svg>`;
const GLYPHS=['shield','tools','key','box','skull','crosshair','heli','sun','moon','radio','cloud','car','cross','layers'];
const modCol=id=>{const h=[...(id||'x')].reduce((a,c)=>a*31+c.charCodeAt(0)>>>0,7);const c=AVC[h%AVC.length];return [c,'#2a1530',GLYPHS[h%GLYPHS.length]]};
const thumb=(m,s=42,r=10)=>{const[a,b,g]=modCol(m.id||m.modId);return `<span class="thumb" style="width:${s}px;height:${s}px;border-radius:${r}px;--a:${a};--b:${b}">${ic(g,Math.round(s*.45))}${m.thumb?`<img src="${esc(m.thumb)}" alt="" loading="lazy" onerror="this.remove()">`:''}</span>`};

/* ================= api ================= */
let API=null;
const RECORDED=new Set(['kick','ban','unban','rcon_command','apply_mods','save_presets','config_save','config_new_password','save_file','file_new','file_rename','file_delete','file_upload','trash_restore','server_command','save_world','owner_add','owner_remove','owner_set_group','owner_set_active','owner_set_identity','owner_remove_admin_id','owner_rotate','music_new','music_order','music_off','music_move','music_rename','music_delete']);
async function api(name,...a){let r;try{r=await API[name](...a)||{ok:false,error:'No answer'}}catch(e){r={ok:false,error:String(e&&e.message||e)}}if(r.ok&&RECORDED.has(name))setTimeout(pollAudit,150);return r}
async function call(name,...a){const r=await api(name,...a);if(!r.ok){if(r.needs_person)showGate(r.error);else toast(r.error,{k:'bad'})}return r}

/* ================= state ================= */
const S={view:'overview',me:null,a2s:{},peak:0,live:[],hist:{},range:'24',qp:null,qpAt:0,phase:null,
 players:[],playersAt:0,sel:new Set(),pq:'',pF:'all',pTab:'online',bans:null,sessions:[],
 lines:[],conF:'all',conQ:'',follow:true,miniFollow:true,paused:false,cmdHist:[],hi:0,sugI:0,consoleFile:'',
 mods:null,saved:null,info:{},scenario:'',savedScenario:'',presets:[],added:{},favs:{ok:false,me:'',people:[]},fv:{who:'',list:''},modTab:'installed',sbSort:'cost',sbRev:false,mq:'',mf:{st:'all',dep:'',needs:'',by:'',deep:false,sort:'order',rev:false},wq:'',ws:null,wsSort:'popularity',
 cfg:null,cfgVals:null,cfgMode:'form',json:null,
 fsPath:'',fsRows:null,fsOpen:null,fsText:'',
 team:null,tTab:'members',audit:null,aF:'all',aq:'',
 presence:[],susp:{},locks:[],alerts:[],upd:null,dismissed:new Set(),busy:{}};
const isMod=()=>S.me&&S.me.role==='modder';
const isOwner=()=>S.me&&S.me.is_owner&&isMod();
const online=()=>!!(S.a2s&&S.a2s.name);

/* ================= shell ================= */
const NAV=[['Server',[['overview','Overview','grid'],['console','Console','terminal',isMod],['players','Players','users'],['mods','Mods','package',isMod],['config','Server config','sliders',isMod],['files','Files','folder',isMod]]],['Team',[['team','Members & roles','shield',isOwner],['audit','Audit log','history']]]];
const navItems=()=>NAV.flatMap(([,it])=>it).filter(x=>!x[3]||x[3]());
function side(){
 $('#side').innerHTML=`<div class="brand"><img src="logo.png" alt=""><span class="bname"><b>Panelito</b><small>by Piloto</small></span></div>
 <div class="srv"><span data-live="sidedot"></span><span class="grow"><span class="nm" data-live="srvname"></span><span class="dim sm" data-live="sidesub"></span></span></div>
 ${NAV.map(([g,items])=>{const vis=items.filter(x=>!x[3]||x[3]());return vis.length?`<div class="grp">${g}</div>${vis.map(([v,l,i])=>`<button class="nav ${S.view===v?'on':''}" data-a="go" data-v="${v}">${ic(i)}<span>${l}</span>${v==='players'?'<span class="bd" data-live="players"></span>':v==='mods'?'<span class="bd hot" data-live="modsbadge" hidden></span>':''}</button>`).join('')}`:''}).join('')}
 <div class="sidefoot"><div class="grp" style="padding-top:0">Team here now</div><div id="pres"></div>
  <div class="note" id="vnote"></div></div>`;
 paintPresence();
}
function paintPresence(){const el=$('#pres');if(!el)return;const me=S.me?[{user:S.me.user,page:'you',v:S.me.version}]:[];const list=me.concat(S.presence);
 const vk=v=>String(v||'').split('.').map(n=>+n||0),older=(a,b)=>{const x=vk(a),y=vk(b);for(let k=0;k<3;k++){if((x[k]||0)!==(y[k]||0))return (x[k]||0)<(y[k]||0)}return false};
 const newest=[S.upd&&S.upd.latest,...list.map(p=>p.v)].filter(Boolean).reduce((a,b)=>older(a,b)?b:a,'');
 el.innerHTML=list.map(p=>{const old=!p.v||(newest&&older(p.v,newest));const vt=p.v?`v${p.v}`:'old version';
  const tip=!p.v?`${p.user} is on a Panelito version from before 0.4.19`:old?`${p.user} is on Panelito ${p.v}; ${newest} is out`:`${p.user} is on Panelito ${p.v} (up to date)`;
  return `<div class="pres">${av(p.user,26)}<span class="pn"><span class="pu">${esc(p.user)}<span class="dim sm"> · ${esc(lockOf(p.user)||p.page)}</span></span><span class="pv ${old?'old':''}" title="${esc(tip)}">${old?ic('alert',11):''}${esc(vt)}</span></span><span class="st" style="background:var(--ok)"></span></div>`}).join('')||'<div class="dim sm" style="padding:0 8px">Only you.</div>';
 const vn=$('#vnote');if(vn&&S.me)vn.textContent=`v${S.me.version} · ${S.me.role==='modder'?'Modder':'Admin'}${S.me.is_owner?' · owner':''}`}
const lockOf=u=>{const l=S.locks.find(x=>(x.user||'').toLowerCase()===(u||'').toLowerCase());return l?'editing '+l.file.split('/').pop():''};
function topbar(){
 $('.hamb').innerHTML=ic('menu',20);$('.search').insertAdjacentHTML('afterbegin',ic('search',17));
 {const lb=$('#lookbtn');if(lb&&!lb.firstChild)lb.innerHTML=ic('palette',17)+'<span>Theme</span>'} $('#bell').innerHTML=ic('bell',19)+`<span class="cnt" data-live="alerts" hidden></span>`;
 const m=S.me||{user:'…'};$('#mebtn').innerHTML=av(m.user,28)+`<div><b>${esc(m.user)}</b><span>${m.is_owner?'Owner':m.role==='modder'?'Modder':m.role?'Admin':''}</span></div>`;
}
function go(v){if(!VIEWS[v]||!navItems().find(x=>x[0]===v))v='overview';if(S.view==='files'&&v!=='files')saveVS();
 S.view=v;document.documentElement.dataset.view=v;$('#app').classList.remove('open');closePop();closeDrawer();render();try{history.replaceState(null,'','#'+v)}catch(e){}window.scrollTo(0,0);load(v)}
function keep(fn){const a=document.activeElement;if(a&&a.tagName==='SELECT'&&$('#main').contains(a))return false;const id=a&&a.id,st=a&&a.selectionStart,en=a&&a.selectionEnd,y=scrollY;fn();if(id){const n=document.getElementById(id);if(n&&n!==document.activeElement){n.focus();try{n.setSelectionRange(st,en)}catch(e){}}}scrollTo(0,y);return true}
function render(){$('#main').innerHTML=VIEWS[S.view]();{const mc=$('#minicon');if(mc){S.miniFollow=true;mc.scrollTop=mc.scrollHeight}}$$('.nav').forEach(b=>b.classList.toggle('on',b.dataset.v===S.view));after();paint(true)}
function after(){
 if(S.view==='overview'){const sv=$('#pchart');if(sv){chartRO.observe(sv);drawChart();sv.onmousemove=hover;sv.onmouseleave=()=>{S.hov=null;$('#hov')?.setAttribute('style','display:none');const t=$('#ctip');if(t)t.hidden=true}}}
 if(S.view==='console'){const l=$('#log');if(l)l.scrollTop=l.scrollHeight}
 if(S.view==='files')mountEd();
}
/* load what a page needs when it's opened */
function load(v){
 if(v==='overview'){if(!S.qp)qpStatus();if(isMod()&&!S.audit)loadAudit(false);loadHist()}
 if(v==='players'){if(S.pTab==='bans')loadBans();if(S.pTab==='recent')loadSessions()}
 if(v==='mods'&&!S.mods)loadMods().then(()=>{if(S.modTab==='budget')loadBudget()});else if(v==='mods'&&S.modTab==='budget')loadBudget();
 if(v==='config'){if(!S.cfg)loadCfg();if(!S.mods)loadMods(true)}
 if(v==='files'&&!FX.rows)cd(FX.path);
 if(v==='team')loadTeam();
 if(v==='audit')loadAudit(true);
}

/* ================= live painting ================= */
const LIVE={
 players:()=>online()?String(S.a2s.players):'—',pcount:()=>online()?`${S.a2s.players}/${S.a2s.max_players||'—'}`:'—',maxp:()=>String(S.a2s.max_players||'—'),peak:()=>String(S.peak),srvname:()=>S.a2s.name||(S.cfgVals&&S.cfgVals['game.name'])||'Arma Reforger server',
 sidesub:()=>S.phase?S.phase.label+'…':online()?`Online · ${S.a2s.players}/${S.a2s.max_players} players`:'Not answering',
 cpu:()=>{const p=cpuPlan();return p!=null?Math.round(p)+'%':S.qp&&S.qp.cpu!==''?Math.round(+S.qp.cpu)+'%':'—'},ram:()=>{const p=memPlan();return p!=null?Math.round(p)+'%':S.qp&&S.qp.memory_percent!==''?Math.round(+S.qp.memory_percent)+'%':'—'},cpusub:()=>{const c=cpuCores(),sp=qspec();if(c==null)return 'Server process';return `≈${c.toFixed(1)} of ${sp.core_limit} cores`+(S.cpuPk!=null?` · peak ${Math.round(S.cpuPk)}%`:'')},cpuhw:()=>{const h=S.host||{};return [(h.cpu_model||'').replace(/^(AMD|Intel)\s+/,''),ghz(h.cpu_mhz),h.cpu_temp!=null?h.cpu_temp+'°C':''].filter(Boolean).join(' · ')},ramsub:()=>{const q=S.qp,sp=qspec();if(!q||!q.memory_bytes)return '';return gb(+q.memory_bytes)+(sp.mem_limit?' of '+gb(sp.mem_limit):' in use')+(S.memPk?' · peak '+gb(S.memPk):'')},ramhw:()=>{const h=S.host||{};return [h.ram_type&&h.ram_mhz?h.ram_type+'-'+h.ram_mhz:h.ram_type,h.host_ram?'host '+gb(h.host_ram):''].filter(Boolean).join(' · ')},
 ramgb:()=>S.qp&&S.qp.memory_bytes?size(+S.qp.memory_bytes):'',qpAt:()=>S.qpAt?'live · '+Math.max(0,Math.round((Date.now()-S.qpAt)/1e3))+' s ago':'loading…',
 uptime:()=>{const t=S.qp&&Date.parse(S.qp.started);return online()&&t?dur((Date.now()-t)/1e3):'—'},
 alerts:()=>String(S.alerts.filter(a=>!S.dismissed.has(a.id)).length),
 cwarn:()=>String(S.lines.filter(l=>l.k==='warn').length),cerr:()=>String(S.lines.filter(l=>l.k==='err').length),
 'cnt-all':()=>String(S.lines.length),'cnt-warn':()=>String(S.lines.filter(l=>l.k==='warn'||l.k==='err').length),'cnt-join':()=>String(S.lines.filter(l=>l.k==='join').length),'cnt-rcon':()=>String(S.lines.filter(l=>l.k==='rcon'||l.k==='cmd').length),
 savenew:()=>ago((S.saves||{}).newest),logfile:()=>S.consoleFile||'waiting for the log…',
};
function paint(force){
 $$('[data-live]').forEach(el=>{const f=LIVE[el.dataset.live];if(!f)return;const v=f();if(el.textContent!==v){el.textContent=v;if(el.dataset.live==='srvname')el.title=v}});
 const al=$('[data-live=alerts]');if(al)al.hidden=al.textContent==='0';
 const sd=$('[data-live=sidedot]');if(sd)sd.innerHTML=`<span class="dot ${online()&&!S.phase?'pulse':''}" style="color:${S.phase?'var(--warn)':online()?'var(--ok)':'var(--bad)'};width:10px;height:10px"></span>`;
 const mbd=$('[data-live=modsbadge]');if(mbd){const n=S.mods?modDiff().length:0;mbd.hidden=!n;mbd.textContent=n}
 $$('[data-spark]').forEach(s=>{const k=s.dataset.spark,v=k==='cpu'?S.cpuH:k==='mem'?S.memH:S.live.map(p=>p[1]??0);s.innerHTML=v&&v.length>1?spark(v):''});{const h=S.host||{},sp=qspec(),kc=$('.kcpu'),km=$('.kmem');if(kc)kc.title=[h.cpu_model,h.cpu_mhz?'Clock '+ghz(h.cpu_mhz)+(h.cpu_max_mhz?' (max '+ghz(h.cpu_max_mhz)+')':''):'',sp.host_cores?`Host ${sp.host_cores} cores / ${sp.host_threads} threads, load ${h.host_load!=null?Math.round(h.host_load)+'%':'?'}`:'',sp.core_limit?`This server may use ${sp.core_limit} cores`:'','Percent = share of the plan limit'].filter(Boolean).join('\n');if(km)km.title=[sp.mem_limit?'Plan limit '+gb(sp.mem_limit):'',h.host_ram?`Host ${gb(h.host_ram)} ${h.ram_type||''}${h.ram_mhz?'-'+h.ram_mhz:''}`:'',sp.os?'OS '+sp.os:'','Percent = share of the plan limit'].filter(Boolean).join('\n')}[['.kcpu',cpuPlan()],['.kmem',memPlan()]].forEach(([q,v])=>{const el=$(q);if(!el)return;const f=v==null?0:Math.min(100,Math.max(0,v));el.style.setProperty('--fill',f.toFixed(1)+'%');el.style.setProperty('--v',f.toFixed(1));el.dataset.lvl=f>=90?'bad':f>=70?'warn':'ok'});
 {const kp=$('.k-pcount'),kw=$('.k-cwarn');if(kp)kp.style.setProperty('--v',online()&&+S.a2s.max_players?Math.min(100,100*S.a2s.players/S.a2s.max_players).toFixed(1):0);if(kw)kw.dataset.lit=/^[1-9]/.test(LIVE.cwarn())?1:0;document.documentElement.dataset.srv=online()?'on':'off'}
 $$('[data-status]').forEach(e=>e.innerHTML=pill());
 const hc=$('#herochips');if(hc){const h=(S.a2s.map?`<span class="chip">${ic('map',13)}${esc(S.a2s.map)}</span>`:'')+(S.a2s.version?`<span class="chip">Game ${esc(S.a2s.version)}</span>`:'');if(hc.dataset.k!==h){hc.dataset.k=h;hc.innerHTML=h}}
 const pw=$('#power');if(pw&&(force||pw.dataset.k!==powerKey())){pw.dataset.k=powerKey();pw.innerHTML=power()}
 {const lc=$('#livechip'),on=online(),ph=!on&&S.phase;   /* the game server's own answer to status queries (every 5 s) */
 lc.innerHTML=on?`<span class="dot pulse" style="color:var(--ok)"></span>Server online`:ph?`${ic('restart',13,'spin')}Server ${esc(S.phase.label.toLowerCase())}…`:`<span class="dot" style="color:var(--bad)"></span>Server not answering`;
 lc.className='chip '+(on?'ok':ph?'warn':'bad');
 lc.title=on?`The Reforger server answers status queries: ${S.a2s.players} of ${S.a2s.max_players} players. Checked every 5 s.`:ph?'Your start/stop/restart is in progress.':'The Reforger server doesn\'t answer status queries: it may be starting, stopped, or its machine is down. Checked every 5 s.'}
 qzChip();
}
/* ---- Qonzer health: SFTP (from Panelito's back-off state: no extra requests), the qPanel website, the game ---- */
const mss=s=>{s=Math.max(0,Math.ceil(s));return Math.floor(s/60)+':'+String(s%60).padStart(2,'0')};
const qzNext=()=>{const f=S.sftp||{};return f.state==='down'?Math.max(0,(f.retry_in||0)-(Date.now()-(S.sftpAt||Date.now()))/1e3):null};
function qzRows(){const f=S.sftp||{},rows=[],n=qzNext();
 if(f.state&&f.state!=='none')rows.push(f.state==='down'
  ?{k:'bad',name:'File access (SFTP)',st:'Down',txt:`Failed ${f.fails} time${f.fails>1?'s':''} in a row, down for ${dur((f.down_for||0)+(Date.now()-S.sftpAt)/1e3)}. ${n>0?`Next check in ${mss(n)}.`:'Checking on the next poll.'} Panelito waits longer after each failure (up to 5 min) so the host doesn't block your IP.`}
  :{k:f.state==='ok'?'ok':'',name:'File access (SFTP)',st:f.state==='ok'?'Working':'Not checked yet',txt:f.ok_ago!=null?`Last worked ${f.ok_ago<5?'just now':dur(f.ok_ago)+' ago'}.`:'Checked the first time Panelito needs a file.'});
 const qd=S.qpDown&&Date.now()-S.qpDown>15e3;
 rows.push(qd?{k:'bad',name:'qPanel website',st:'Not answering',txt:`No answer for ${dur((Date.now()-S.qpDown)/1e3)}. Start, stop, restart and CPU/RAM need it.`}
  :{k:S.qpAt?'ok':'',name:'qPanel website',st:S.qpAt?'Working':'Not checked yet',txt:S.qpAt?`Last answered ${Math.round((Date.now()-S.qpAt)/1e3)} s ago. Checked every 10 s.`:''});
 rows.push(S.phase?{k:'warn',name:'Reforger server',st:S.phase.label,txt:'Your own start/stop/restart is in progress.'}
  :online()?{k:'ok',name:'Reforger server',st:'Answering',txt:`${S.a2s.players} of ${S.a2s.max_players} players. Checked every 5 s.`}
  :{k:'bad',name:'Reforger server',st:'Not answering',txt:'No answer to status queries: it may be stopped or starting, or Qonzer\'s machine is down.'});
 return rows}
function qzChip(){const c=$('#qzchip');if(!c)return;c.hidden=!S.me;if(!S.me)return;
 const rows=qzRows(),bad=rows.filter(r=>r.k==='bad'&&r.name!=='Reforger server'),n=qzNext();
 const html=bad.length?`<span class="dot pulse" style="color:var(--bad)"></span>Qonzer: ${esc(bad.map(r=>r.name==='File access (SFTP)'?'files down':'qPanel down').join(', '))}${n!=null?` · next check ${n>0?mss(n):'now'}`:''}`
  :`<span class="dot" style="color:var(--ok)"></span>Qonzer OK`;
 if(c.dataset.h!==html){c.dataset.h=html;c.innerHTML=html;c.className='chip '+(bad.length?'bad':'ok');c.title=bad.length?'Qonzer is having problems. Click for details.':'File access and qPanel are working. Click for details.'}
 const b=$('#qzbody');if(b){const h=qzBody();if(b.dataset.h!==h){b.dataset.h=h;b.innerHTML=h}}}
function qzBody(){return qzRows().map(r=>`<div class="qzrow"><span class="dot" style="color:var(--${r.k==='ok'?'ok':r.k==='bad'?'bad':r.k==='warn'?'warn':'mut'})"></span><div><b>${esc(r.name)}</b> · <span class="${r.k==='bad'?'bad':''}">${esc(r.st)}</span><div class="mut sm">${esc(r.txt)}</div></div></div>`).join('')}
function pill(){if(S.phase)return `<span class="chip warn">${ic('restart',13,'spin')}${esc(S.phase.label)}…</span>`;
 return online()?`<span class="chip ok"><span class="dot pulse"></span>Online${S.qp&&Date.parse(S.qp.started)?' · up '+dur((Date.now()-Date.parse(S.qp.started))/1e3):''}</span>`:`<span class="chip bad"><span class="dot"></span>Not answering</span>`}
const spark=a=>{const mn=Math.min(...a),mx=Math.max(...a),r=mx-mn||1,w=120,h=42;const p=a.map((v,i)=>`${(i*w/(a.length-1)).toFixed(1)},${(h-3-(v-mn)/r*(h-10)).toFixed(1)}`).join(' ');return `<polygon points="0,${h} ${p} ${w},${h}" fill="currentColor" opacity=".13"/><polyline points="${p}" fill="none" stroke="currentColor" stroke-width="1.7" vector-effect="non-scaling-stroke" stroke-linejoin="round"/>`};

/* ================= Everdead save checks (mod-specific, team toggle in Panelito features) ================= */
const SAVE_TXT={ok:'World saves are working',warn:'Check the warnings',bad:'Progress is not being saved'};
const SAVE_TIP={ok:'Captured bases, built structures and vehicles are in the saves, so they survive restarts and crashes.',
 warn:'Saving works, but something changed since the save fix was tested. Hover each row for details.',
 bad:'Restarts will lose captured bases and structures. Hover each row for details.'};
function savesHTML(){const v=S.saves;
 const head=`<div class="row between g8"><h2 title="Checks that the Everdead Persistence Fix is doing its job. Runs every 3 minutes while the overview is open, and after a restart.">Saves</h2>${v&&v.enabled&&v.status?`<span class="chip ${v.status}" title="${esc(SAVE_TIP[v.status])}">${v.status==='ok'?'<span class="dot"></span>':ic('alert',13)}${SAVE_TXT[v.status]}</span>`:''}</div>`;
 if(!v)return head+`<div class="dim sm" style="margin-top:10px">Checking the saves…</div>`;
 if(v.error)return head+`<div class="mut sm" style="margin-top:10px">${esc(v.error)}</div><div class="row g8" style="margin-top:12px"><button class="btn sm gh" data-a="savesCheck">${ic('restart',14)}Check again</button></div>`;
 const rows=v.checks.map(c=>`<li class="svr" title="${esc(c.tip)}"><span class="dot" style="color:var(--${c.k==='ok'?'ok':c.k==='warn'?'warn':'bad'})"></span><span class="svn">${esc(c.name)}</span><span class="svs ${c.k}">${esc(c.st)}</span></li>`).join('');
 const nw=v.newest?`${v.points} save point${v.points===1?'':'s'} · newest <span data-live="savenew">${esc(ago(v.newest))}</span>`:'No saves yet';
 return head+`<ul class="plain svl">${rows}</ul><div class="row between wrap g8" style="margin-top:12px"><span class="dim sm" title="Save points are kept on the server in profile/.save/game. ${v.interval===0?'Timed saves are turned off in the server config.':`The server saves every ${v.interval||10} minutes.`} Change it under Server config.">${nw}</span><span class="row g8"><button class="btn sm gh" data-a="savesCheck" title="Run the checks again now, including a fresh look at the Workshop versions.">${ic('restart',14)}Check again</button><button class="btn sm gh" data-a="featDlg" title="Turn these Everdead-specific checks on or off for the whole team." aria-label="Save check settings">${ic('sliders',14)}</button></span></div>`}
async function loadSaves(fresh){if(!isMod()||S.busy.sv)return;S.busy.sv=1;const r=await api('save_health',!!fresh);S.busy.sv=0;S.savesAt=Date.now();
 S.saves=r.ok?r:{enabled:true,status:'warn',checks:[],error:r.error||'Couldn\'t run the checks.'};buildAlerts();
 if(S.view==='overview'){const c=$('#savec');if(c&&S.saves.enabled)c.innerHTML=savesHTML();else if(!!c!==!!S.saves.enabled)render()}}

/* ================= polling ================= */
function every(ms,f){f();return setInterval(f,ms)}
async function pollDash(){if(S.busy.dash)return;S.busy.dash=1;const r=await api('dashboard');S.busy.dash=0;if(!r.ok)return;
 S.a2s=r.a2s||{};S.peak=r.peak;S.sftp=r.sftp||{};S.sftpAt=Date.now();S.live.push([Date.now()/1e3,online()?S.a2s.players:null]);if(S.live.length>180)S.live.shift();
 phaseTick();paint();if(S.view==='overview'&&S.range==='live')drawChart();
 if(S.view==='overview'&&isMod()&&(!S.savesAt||Date.now()-S.savesAt>180e3))loadSaves()}
async function pollPlayers(){if(S.busy.pl||!S.me)return;S.busy.pl=1;const r=await api('players');S.busy.pl=0;
 if(!r.ok){if(r.needs_person)showGate(r.error);return}S.players=r.rows;S.playersAt=Date.now();for(const id of [...S.sel])if(!S.players.find(p=>p.id===id))S.sel.delete(id);
 if(S.view==='overview'){const o=$('#ovpl');if(o){const h=ovPlayersHTML();if(o.dataset.h!==h){o.dataset.h=h;o.innerHTML=h}}}if(S.view==='players'&&S.pTab==='online'){const b=$('#pbody');if(b)b.innerHTML=pRows();const bk=$('#bulk');if(bk)bk.innerHTML=bulk()}buildAlerts();paint()}
async function pollConsole(){if(!isMod()||S.busy.con||!['console','overview'].includes(S.view))return;S.busy.con=1;const r=await api('console_tail');S.busy.con=0;if(!r.ok)return;
 if(r.reset){S.lines=[];S.consoleFile=r.file}if(r.text)addText(r.text);paint()}
async function pollPresence(){if(!isMod())return;const[p,l]=await Promise.all([api('presence',S.view),api('locks')]);if(p.ok)S.presence=p.rows;if(l.ok)S.locks=l.rows.filter(x=>(x.user||'').toLowerCase()!==S.me.user.toLowerCase());paintPresence();buildAlerts();paint()}
setInterval(()=>{paint();if(S.view==='players'&&S.pTab==='online')$$('[data-sess]').forEach(td=>{const p=S.players.find(x=>x.id===td.dataset.sess);if(p)td.textContent=dur(p.session+(Date.now()-S.playersAt)/1e3)})},1000);

/* restart / stop / start: follow the server through the public status */
function phaseTick(){const p=S.phase;if(!p||p.kind==='saving')return;const up=online();const el=(Date.now()-p.t0)/1e3;
 if(!up&&!p.down){p.down=true;p.downAt=Date.now()}
 if(p.kind==='fresh'){freshTick(p,up);return}
 if(p.kind==='stop'&&p.down){S.phase=null;toast('Server stopped.');return}
 if(p.kind!=='stop'&&p.down&&up){S.phase=null;S.savesAt=0;toast('Server is back online.');S.qp=null;qpStatus();return}
 if(p.kind==='start'&&up&&el>20){S.phase=null;toast('Server is online.');return}
 p.label=p.kind==='stop'?'Stopping':!p.down?(p.kind==='start'?'Starting':'Restarting'):'Starting up';
 if(el>900){S.phase=null;toast('The server took longer than 15 minutes. Check the console or qPanel.',{k:'bad'})}}
const powerKey=()=>(S.phase?S.phase.kind+(S.phase.down?1:0)+(S.phase.archived?1:0)+(S.phase.started?1:0)+(S.phase.label||''):online()?'up':'down')+(S.me&&S.me.can_control?'c':'')+(isMod()?'m':'')+(canSave()?'s':'');
/* Fresh start: stop, wait for the shutdown save to finish, move the scenario's saves to panel/save-archive, start */
const FRESH_WAIT=25;   // seconds after the server stops answering, so its shutdown save is written before the move
async function freshTick(p,up){const el=(Date.now()-p.t0)/1e3;
 if(p.started){if(up){S.phase=null;toast('Server is back online with a fresh campaign.');S.qp=null;qpStatus();loadSaves(true)}else if(el>1200){S.phase=null;toast('The server took too long to come back. Check the console or qPanel.',{k:'bad'})}return}
 if(!p.down){p.label='Stopping';if(el>300){S.phase=null;toast('The server didn\'t stop within 5 minutes. Nothing was moved.',{k:'bad'})}return}
 if(p.archiving||p.archived)return;
 const wait=FRESH_WAIT-(Date.now()-p.downAt)/1e3;if(wait>0){p.label=`Waiting ${Math.ceil(wait)} s for the last save`;return}
 p.archiving=true;p.label='Moving the saves';paint(true);
 const r=await call('fresh_start_archive');p.archiving=false;
 if(!r.ok){S.phase=null;paint(true);toast('Fresh start stopped: the saves were not moved, so nothing was lost. The server is stopped. Start it when ready.',{k:'bad'});return}
 p.archived=true;toast(r.message);p.label='Starting';
 const s=await call('server_command','start');if(!s.ok){S.phase=null;paint(true);toast('The saves were moved, but the server didn\'t start. Press Start.',{k:'bad'});return}
 p.started=true;p.label='Starting up';paint(true)}
function power(){
 if(!S.me||!S.me.can_control)return `<div class="pmeta mut">Your qPanel account can't start or stop the server.</div>`;
 if(S.phase){const steps=S.phase.kind==='stop'?[['Sent to qPanel',1],['Server stopping',S.phase.down?1:0]]:[['Sent to qPanel',1],[S.phase.kind==='start'?'Server starting':'Server stopping',S.phase.down||S.phase.kind==='start'?1:0],['Loading the world',0]];
  if(S.phase.kind==='saving'){steps.length=0;steps.push(['Saving the world',0],...(S.phase.then==='stop'?[['Stop sent to qPanel',0],['Server stopping',0]]:[['Restart sent to qPanel',0],['Server stopping',0],['Loading the world',0]]))}
  else if(S.phase.saved)steps.unshift(['World saved',1]);
  if(S.phase.kind==='fresh'){const f=S.phase;steps.length=0;steps.push(['Stop sent to qPanel',1],['Server stopping',f.down?1:0],['Saves moved to panel/save-archive',f.archived?1:0],['Server starting',f.started?1:0],['Loading the world',0])}
  const cur=steps.findIndex(s=>!s[1]);return `<div class="pbox"><b>${S.phase.kind==='fresh'?'Fresh start · '+esc(S.phase.label):S.phase.kind==='saving'?`Saving the world before ${S.phase.then==='stop'?'stopping':'the restart'}`:esc(S.phase.label)+' the server'}</b><div class="steps">${steps.map((s,i)=>`<div class="${s[1]?'done':i===cur?'cur':''}">${s[1]?ic('check',16):i===cur?ic('restart',16,'spin'):ic('clock',16)}${s[0]}</div>`).join('')}</div><div class="dim sm">Followed live through the public server status.</div></div>`}
 const on=online(),b=(k,a,icon,l,tip)=>`<button class="pk pk-${k}" data-a="${a}" title="${tip}">${ic(icon,17)}${l}</button>`;
 return `<div class="deck" role="group" aria-label="Server power">${on?'':b('go','startSrv','play','Start',isMod()?'Start the server: carry on from the newest save or start a fresh campaign. You choose in the next step.':'Start the server.')}${b('re','restartDlg','restart','Restart','Restart the server: save first, restart right away or start a fresh campaign. You choose in the next step.')}${b('stop','stopDlg','stop','Stop','Stop the server until someone starts it again: save first or stop right away. You choose in the next step.')}</div>${on?'':'<div class="pmeta mut">Not answering: it may be stopped, starting or stuck.</div>'}`}
async function srvCmd(what,saved){const r=await call('server_command',what,!!saved);if(r.ok){S.phase={kind:what,saved,t0:Date.now(),down:false,label:what==='stop'?'Stopping':what==='start'?'Starting':'Restarting'};paint(true);toast(r.message)}return r.ok}
/* Save, then restart or stop: it is only sent once the server says the save finished */
const canSave=()=>online()&&!(S.saves&&S.saves.enabled===false);
async function saveThen(what){if(S.phase)return;const stop=what==='stop';S.phase={kind:'saving',then:what,t0:Date.now(),down:false,label:'Saving the world'};paint(true);
 const r=await api('save_world',what);
 if(!r.ok){S.phase=null;paint(true);if(r.needs_person){showGate(r.error);return}
  modal(`<header><span class="mi warn">${ic('alert',20)}</span><div><h2>The world wasn't saved</h2><div class="mut sm">${esc(r.error)} The server was not ${stop?'stopped':'restarted'}.<br><br>If you ${stop?'stop it':'restart'} anyway, ${stop?'the next start goes':'you go'} back to the newest save. The server also saves on a timer and whenever a base is captured.</div></div></header>
 <footer><button class="btn gh" data-a="closeModal">Cancel</button><button class="btn dan solid" data-a="${stop?'doStop':'doRestart'}">${stop?'Stop':'Restart'} without saving</button></footer>`);return}
 toast(r.message);if(!await srvCmd(what,true)){S.phase=null;paint(true)}}
async function qpStatus(quiet){if(S.busy.qp)return;S.busy.qp=1;const r=quiet?await api('qpanel_status'):await call('qpanel_status');S.busy.qp=0;if(!r.ok&&!r.needs_person)S.qpDown=S.qpDown||Date.now();else S.qpDown=0;if(r.ok){S.qp=r;S.qpAt=Date.now();const c=cpuPlan(),m=memPlan();S.cpuH=S.cpuH||[];S.memH=S.memH||[];if(c!=null){S.cpuH.push(c);S.cpuPk=Math.max(S.cpuPk||0,c)}if(m!=null){S.memH.push(m);S.memPk=Math.max(S.memPk||0,+r.memory_bytes)}S.cpuH=S.cpuH.slice(-60);S.memH=S.memH.slice(-60);if(!S.hostAt||Date.now()-S.hostAt>15e3){S.hostAt=Date.now();api('host_stats').then(h=>{if(h&&h.ok){S.host=h;paint()}})}paint()}else if(r.needs_person)showGate(r.error)}
/* qPanel's CPU and memory % are shares of the whole host machine; show them against this server's plan instead */
const qspec=()=>(S.qp&&S.qp.specs)||{};
const cpuCores=()=>{const q=S.qp,sp=qspec();return q&&q.cpu!==''&&q.cpu!=null&&sp.host_threads?(+q.cpu)*sp.host_threads/100:null};
const cpuPlan=()=>{const c=cpuCores(),sp=qspec();return c!=null&&sp.core_limit?c/sp.core_limit*100:null};
const memPlan=()=>{const q=S.qp,sp=qspec();return q&&q.memory_bytes&&sp.mem_limit?(+q.memory_bytes)/sp.mem_limit*100:null};
const ghz=m=>m?(m/1000).toFixed(1)+' GHz':'';
const gb=b=>{const g=b/1073741824;return (g>=10?Math.round(g):g.toFixed(1))+' GB'};
async function pollQp(){if(!S.me||document.hidden)return;qpStatus(true)}

/* live refresh of whatever page is open; drafts and typing are never overwritten */
const modsNorm=r=>r.mods.map(m=>({modId:m.modId,name:m.name||(r.info[m.modId]||{}).name||m.modId,version:m.version||'',on:m.on}));
async function liveMods(){const r=await api('mods_state',false);if(!r.ok||!S.saved)return;Object.assign(S.info,r.info);const saved=modsNorm(r),ach=JSON.stringify(r.added||{})!==JSON.stringify(S.added);S.added=r.added||{};
 const changed=JSON.stringify(saved)!==JSON.stringify(S.saved)||r.scenario!==S.savedScenario,pch=JSON.stringify(r.presets||[])!==JSON.stringify(S.presets);if(!changed&&!pch){if(ach)refreshMods();return}
 const clean=JSON.stringify(S.mods)===JSON.stringify(S.saved)&&S.scenario===S.savedScenario;S.presets=r.presets||[];
 if(changed){S.saved=saved;S.savedScenario=r.scenario;if(clean){S.mods=saved.map(m=>({...m}));S.scenario=r.scenario}else toast('Someone else changed the mods. Your draft is kept and now compared with their list.',{k:'info'})}
 if(S.view==='mods'){const t=$('.tabs');if(t)keep(()=>{t.outerHTML=t.outerHTML.replace(/(Presets<span class="n">)\d+/,'$1'+S.presets.length)})}refreshMods()}
async function liveCfg(){if(S.cfgMode!=='form'||!S.cfg)return;const r=await api('config_form');if(!r.ok)return;if(JSON.stringify([r.values,r.admins])===JSON.stringify([S.cfg.values,S.cfg.admins]))return;
 const dirty=cfgKeys().length;S.cfg=r;if(!dirty){S.cfgVals=JSON.parse(JSON.stringify(r.values));if(S.view==='config')keep(render)}else{toast('Someone else saved the config. Your unsaved changes are kept.',{k:'info'});if(S.view==='config')cfgMark()}}
async function liveTeam(){const r=await api('owner_overview');if(!r.ok)return;const k=JSON.stringify([r.users,r.other_admin_ids,r.rcon_in_sync]);if(k===S.teamK&&S.team&&JSON.stringify([S.team.users,S.team.other_admin_ids,S.team.rcon_in_sync])===k)return;S.teamK=k;S.team=r;buildAlerts();if(S.view==='team'&&!$('#modal').innerHTML)keep(render)}
let tick=0;
async function pollView(){if(!S.me||document.hidden||S.busy.view)return;S.busy.view=1;tick++;const v=S.view;
 try{if(v==='overview'){if(isMod()&&tick%6===0)await liveMods()}
 else if(v==='players'){if(S.pTab==='bans')await loadBans(true);else if(S.pTab==='recent')await loadSessions()}
 else if(v==='mods'){await liveMods();if(tick%6===0&&S.modTab!=='budget')loadSbT();if(S.modTab==='budget'&&(tick%6===0||S.sbK!==sbKey()))loadBudget();if(S.modTab==='saved'||tick%6===0)await loadFavs(true)}
 else if(v==='config'){await liveCfg();if(tick%6===0)await liveMods()}
 else if(v==='files')await liveFiles();
 else if(v==='team')await liveTeam();
 
 if(isOwner()&&v!=='team'&&tick%18===0)await liveTeam()}finally{S.busy.view=0}}

/* ================= OVERVIEW ================= */
const TOPO=(()=>{let o='';const ring=(cx,cy,k0,k1,sx,ph)=>{for(let k=k0;k<=k1;k++){const r=k*19;let d='';for(let a=0;a<=72;a++){const t=a/72*Math.PI*2;const rr=r*(1+.16*Math.sin(3*t+k*.5+ph)+.07*Math.sin(7*t-k*.3));d+=(a?'L':'M')+(cx+Math.cos(t)*rr*sx).toFixed(1)+' '+(cy+Math.sin(t)*rr).toFixed(1)}o+=`<path d="${d}Z"/>`}};ring(470,150,1,12,1.45,0);ring(170,330,1,6,1.2,2);return o})();
const kpi=(l,i,live,sub,unit='',sp=false,c='',x='')=>`<div class="card kpi k-${live} ${c}"><div class="kl">${ic(i,16)}${l}</div><i class="gauge" aria-hidden="true"></i><div class="kv"><span data-live="${live}"></span>${unit}</div><div class="ks">${sub}</div>${x?`<div class="ks kx">${x}</div>`:''}${sp?`<svg class="spark" data-spark="${sp===true?'players':sp}" viewBox="0 0 120 42" preserveAspectRatio="none" aria-hidden="true"></svg>`:'<div style="height:18px"></div>'}</div>`;
function vOverview(){const al=S.alerts.filter(a=>!S.dismissed.has(a.id));return `
 <section class="hero" aria-label="Server status"><svg class="topo" viewBox="0 0 700 420" aria-hidden="true">${TOPO}</svg>
  <div class="hero-in"><div class="row wrap g8"><span data-status></span><span class="row wrap g8" id="herochips"></span></div>
   <h1 class="hname" data-live="srvname"></h1>
   <div class="addr"><button class="addrb" data-a="copy" data-v="74.63.225.58:2000" aria-label="Copy server address">${ic('server',16)}<span class="mono">74.63.225.58:2000</span>${ic('copy',14)}</button><span class="mut sm">Query 2001 · RCON 19989 · SFTP 8822</span></div></div>
  <div class="power" id="power"></div></section>
 <div class="kpis">
  ${kpi('Players','users','pcount',`Peak <span data-live="peak"></span> today`,'',true)}
  ${kpi('Uptime','clock','uptime','Since the last start','',false,'k2')}
  ${kpi('CPU','cpu','cpu','<span data-live="cpusub"></span>','','cpu','use kcpu','<span data-live="cpuhw"></span>')}
  ${kpi('Memory','mem','ram','<span data-live="ramsub"></span>','','mem','k2 use kmem','<span data-live="ramhw"></span>')}
  ${kpi('Log problems','alert','cwarn',isMod()?'warnings · <span data-live="cerr"></span> errors since the panel opened':'Needs a Modder account')}
 </div>
 <div class="ovg"><section class="card chartc"><div class="row wrap g12 between"><div><h2>Players online</h2><div class="sub sm">Recorded by this panel while it's open</div></div>
   <div class="seg" role="group" aria-label="Time range">${[['live','Live'],['6','6 h'],['24','24 h'],['168','7 days']].map(([r,l])=>`<button class="${S.range===r?'on':''}" data-a="range" data-v="${r}" aria-pressed="${S.range===r}">${l}</button>`).join('')}</div></div>
   <div class="figs" style="margin-top:16px"><div><span>Now</span><b data-live="pcount"></b></div><div><span>Peak today</span><b data-live="peak"></b></div><div><span>Uptime</span><b data-live="uptime"></b></div></div>
   <div class="cwrap"><svg id="pchart" role="img" aria-label="Players online over time"></svg><div id="ctip" class="ctip" hidden></div></div></section>
  <section class="card attnc" id="attn">${attnHTML(al)}</section></div>
 <div class="ovg ovb"><section class="card"><div class="row between"><h2>Online now <span class="chip" data-live="pcount"></span></h2><button class="btn sm gh" data-a="go" data-v="players">Players ${ic('right',14)}</button></div><div class="ovpl" id="ovpl">${ovPlayersHTML()}</div></section>${isMod()?`<section class="card"><div class="row between"><h2>Files open</h2><button class="btn sm gh" data-a="go" data-v="files">Files ${ic('right',14)}</button></div><div style="margin-top:10px" id="lockl">${locksHTML()}</div></section>`:''}<section class="card"><div class="row between"><h2>Team activity</h2><button class="btn sm gh" data-a="go" data-v="audit">Audit log ${ic('right',14)}</button></div><ul class="plain feed" style="margin-top:12px" id="feed">${feedHTML()}</ul></section></div>
 ${isMod()&&(!S.saves||S.saves.enabled)?`<section class="card savec" id="savec">${savesHTML()}</section>`:''}
 ${isMod()?`<section class="card conc"><div class="row between"><h2>Console</h2><span class="grow"></span><button class="btn sm" id="minifol" data-a="miniFollow" hidden>${ic('down',14)}Paused · jump to latest</button><button class="btn sm gh" data-a="go" data-v="console">Open console ${ic('right',14)}</button></div><div class="minicon" id="minicon">${S.lines.slice(-200).map(lineH).join('')||'<div class="dim" style="padding:0 16px">Waiting for the log…</div>'}</div></section>`:''}
`}
const attnHTML=al=>`<div class="row between"><h2>Needs attention</h2><span class="chip">${al.length}</span></div>${al.length?`<ul class="plain att" style="margin-top:12px">${al.map(a=>`<li><span class="ai ${a.k}">${ic(a.i,16)}</span><div class="grow"><b style="font-weight:600">${esc(a.t)}</b><div class="mut sm">${esc(a.s)}</div><div class="row g6" style="margin-top:8px">${a.b?`<button class="btn sm" data-a="${a.a}" data-v="${esc(a.v||'')}">${a.b}</button>`:''}<button class="btn sm gh" data-a="dismiss" data-v="${a.id}">Dismiss</button></div></div></li>`).join('')}</ul>`:`<div class="empty sm">${ic('check',22)}<div>All clear.</div></div>`}`;
const ovPlayersHTML=()=>!online()?'<div class="dim sm">The server isn\'t answering.</div>':!S.players.length?'<div class="dim sm">Nobody is online right now.</div>':[...S.players].sort((a,b)=>(b.session||0)-(a.session||0)).map(p=>`<button class="ovp" data-a="openPlayer" data-v="${esc(p.id)}" title="Open ${esc(p.name)}">${av(p.name,24)}<b>${esc(p.name)}</b>${p.note?`<span class="chip warn" title="${esc(p.note)}">note</span>`:''}<span class="dim sm grow" style="text-align:right">${p.session!=null?dur(p.session):''}</span></button>`).join('');
const locksHTML=()=>S.locks.length?S.locks.map(l=>`<div class="lockrow">${av(l.user,24)}<b style="font-weight:500">${esc(l.user)}</b><span class="mut mono grow" style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${esc(l.file.split('/').pop())}</span><span class="dim sm">${dur(Date.now()/1e3-l.since)}</span></div>`).join(''):'<div class="dim sm">Nobody else is editing a file.</div>';
const feedHTML=()=>!S.audit?'<li class="dim">Loading…</li>':S.audit.slice(0,30).map(a=>`<li class="click" data-a="auditDet" data-v="${S.audit.indexOf(a)}" title="Show details"><span class="tm">${esc(timeOf(a.time))}</span>${av(a.user,26)}<div><b style="font-weight:600">${esc(a.user)}</b> <span class="mut" title="${esc(actText(a))}">${esc(actText(a,true))}</span></div></li>`).join('')||'<li class="dim">Nothing yet.</li>';
function buildAlerts(){const al=[];
 if(S.mods){const n=S.mods.filter(m=>m.version&&S.info[m.modId]&&S.info[m.modId].version&&S.info[m.modId].version!==m.version).length;if(n)al.push({id:'upd',k:'rose',i:'package',t:`${n} pinned mod${n>1?'s have':' has'} a newer version`,s:'Pinned mods stay on their version until you change it.',b:'Review',a:'go',v:'mods'})}
 S.locks.forEach(l=>al.push({id:'lock-'+l.file,k:'warn',i:'lock',t:`${l.user} is editing ${l.file.split('/').pop()}`,s:`Open for ${dur(Date.now()/1e3-l.since)}. Others can read it but not save.`,b:'Open',a:'openFile',v:l.file}));
 if(S.team){S.team.users.filter(u=>!u.identity).forEach(u=>al.push({id:'noid-'+u.name,k:'dusk',i:'key',t:`${u.name} has no in-game admin ID`,s:'They can use the panel but not #login in game without the password.',b:'Link ID',a:'go',v:'team'}));if(!S.team.rcon_in_sync)al.push({id:'sync',k:'bad',i:'alert',t:'RCON password differs from qPanel',s:'The config and qPanel show different RCON passwords. A restart usually fixes it.'})}
 if(S.saves&&S.saves.enabled&&S.saves.status==='bad')al.push({id:'saves-bad',k:'bad',i:'alert',t:'Everdead progress is not being saved',s:(S.saves.checks||[]).filter(c=>c.k==='bad').map(c=>c.name+': '+c.st).join(' · ')||'See the Saves card.',b:'Details',a:'go',v:'overview'});
 else if(S.saves&&S.saves.enabled&&S.saves.status==='warn'&&!S.saves.error)al.push({id:'saves-warn-'+(S.saves.checks||[]).filter(c=>c.k==='warn').map(c=>c.st).join('|'),k:'warn',i:'alert',t:'Save fix: something changed since it was tested',s:(S.saves.checks||[]).filter(c=>c.k==='warn').map(c=>c.name+': '+c.st).join(' · '),b:'Details',a:'go',v:'overview'});
 if(S.upd&&S.upd.available)al.push({id:'appupd',k:'rose',i:'download',t:`Panel update ${S.upd.latest} is ready`,s:'Installs in a few seconds; the window restarts.',b:'Update',a:'updNow'});
 if(S.crash&&S.crash.kind)al.unshift({id:'crash-'+S.crash.log,k:'bad',i:'alert',t:S.crash.kind==='limit'?'The server crashed at startup: likely too many scripts':S.crash.kind==='statics'?'The server can\'t start: too many script starting values':'The server can\'t start: a mod has a script error',s:S.crash.kind==='compile'?S.crash.line||'See the console log.':`${(S.crash.new||[]).length?S.crash.new.length+' mod'+(S.crash.new.length>1?'s are':' is')+' new since the last start that worked. ':''}See what each mod costs and decide what to turn off.`,b:'Open Script budget',a:'goBudget'});
 S.alerts=al;const at=$('#attn');if(at)at.innerHTML=attnHTML(al.filter(a=>!S.dismissed.has(a.id)));const ll=$('#lockl');if(ll)ll.innerHTML=locksHTML()}
/* chart */
const chartRO=new ResizeObserver(()=>drawChart());
async function loadHist(){if(S.range==='live')return drawChart();const r=await api('player_history',+S.range);if(r.ok){S.hist[S.range]=r.points;drawChart()}}
function series(){const pts=S.range==='live'?S.live:(S.hist[S.range]||[]);return pts.map(([t,v])=>({t:new Date(t*1e3),v:v??0,gap:v==null}))}
const tl=t=>S.range==='live'?clk(t):S.range==='168'?DAY[t.getDay()]+' '+pad(t.getHours())+':00':hm(t);
function drawChart(){const sv=$('#pchart');if(!sv)return;const d=series(),n=d.length;const W=Math.max(280,sv.clientWidth||600),H=Math.max(140,sv.clientHeight||260),L=34,R=12,T=22,B=28;sv.setAttribute('viewBox',`0 0 ${W} ${H}`);
 if(n<2){sv.innerHTML=`<text x="${W/2}" y="${H/2}" text-anchor="middle" class="ax">${S.range==='live'?'Collecting… a point every 5 seconds':'No history yet. The panel records player counts while it is open.'}</text>`;sv._c=null;return}
 const mx0=Math.max(10,...d.map(p=>p.v)),st=mx0<=40?10:mx0<=80?20:50,mx=Math.ceil(mx0/st)*st;const t0=d[0].t,t1=d[n-1].t,span=(t1-t0)||1;const x=i=>L+((d[i].t-t0)/span)*(W-L-R),y=v=>T+(H-T-B)*(1-v/mx);
 let g='';for(let v=0;v<=mx;v+=st){const yy=y(v).toFixed(1);g+=`<line x1="${L}" x2="${W-R}" y1="${yy}" y2="${yy}" class="gl"/><text x="${L-8}" y="${+yy+4}" text-anchor="end" class="ax">${v}</text>`}
 const tk=W<520?3:5;for(let k=0;k<tk;k++){const i=Math.round(k*(n-1)/(tk-1));g+=`<text x="${x(i).toFixed(1)}" y="${H-8}" text-anchor="${k===0?'start':k===tk-1?'end':'middle'}" class="ax">${tl(d[i].t)}</text>`}
 let mk='',lx=-99;d.forEach((p,i)=>{if(p.gap&&(i===0||!d[i-1].gap)&&x(i)-lx>60){lx=x(i);mk+=`<line x1="${x(i).toFixed(1)}" x2="${x(i).toFixed(1)}" y1="${T}" y2="${H-B}" class="mk bad"/><text x="${(x(i)+5).toFixed(1)}" y="${T-6}" class="mkt bad">Down ${hm(p.t)}</text>`}});
 const kind=cssv('--chart').trim()||'line',end=`<circle cx="${x(n-1)}" cy="${y(d[n-1].v)}" r="4.5" fill="var(--rose)"/>`;
 let pts=d.map((p,i)=>`${x(i).toFixed(1)},${y(p.v).toFixed(1)}`).join(' ');
 if(kind==='step')pts=d.map((p,i)=>i?`${x(i).toFixed(1)},${y(d[i-1].v).toFixed(1)} ${x(i).toFixed(1)},${y(p.v).toFixed(1)}`:`${x(i).toFixed(1)},${y(p.v).toFixed(1)}`).join(' ');
 const area=f=>`<polygon points="${x(0)},${H-B} ${pts} ${x(n-1)},${H-B}" fill="${f}"/>`,line=(w,q='')=>`<polyline points="${pts}" fill="none" stroke="var(--rose)" stroke-width="${w}" stroke-linejoin="round" ${q}/>`;
 let body=area('url(#pgr)')+line(2.2)+end;
 if(kind==='bars'){const nb=Math.max(12,Math.floor((W-L-R)/15)),bw=(W-L-R)/nb;body='';for(let k=0;k<nb;k++){const a=+t0+span*k/nb,z=+t0+span*(k+1)/nb,q=d.filter(p=>p.t>=a&&p.t<=z).map(p=>p.v);const v=q.length?Math.max(...q):d.reduce((m,p)=>Math.abs(p.t-(a+z)/2)<Math.abs(m.t-(a+z)/2)?p:m).v;body+=`<rect x="${(L+k*bw+1.5).toFixed(1)}" width="${(bw-3).toFixed(1)}" y="${y(v).toFixed(1)}" height="${Math.max(0,H-B-y(v)).toFixed(1)}" fill="var(--rose)" opacity="${k===nb-1?1:.62}"/>`}}
 if(kind==='pencil')body=area('url(#phat)')+`<g filter="url(#prough)">${line(2.4)}${line(1,'opacity=".5" transform="translate(1.5 1.5)"')}<circle cx="${x(n-1)}" cy="${y(d[n-1].v)}" r="8" fill="none" stroke="var(--rose)" stroke-width="2"/></g>`;
 if(kind==='step')body=area('url(#pscan)')+line(1.6)+end;
 if(kind==='scope'){let v='';for(let k=0;k<=24;k++){const q=(L+(W-L-R)*k/24).toFixed(1);v+=`<line x1="${q}" x2="${q}" y1="${T}" y2="${H-B}" class="gl"/>`}body=v+`${line(6,'opacity=".25"')}${line(2)}`+end}
 sv.innerHTML=`<defs><linearGradient id="pgr" x1="0" x2="0" y1="0" y2="1"><stop offset="0" style="stop-color:var(--rose);stop-opacity:.32"/><stop offset="1" style="stop-color:var(--rose);stop-opacity:0"/></linearGradient><pattern id="phat" width="7" height="7" patternUnits="userSpaceOnUse" patternTransform="rotate(-52)"><path d="M0 3.5h7" stroke="var(--rose)" stroke-width="1" opacity=".32"/></pattern><pattern id="pscan" width="4" height="4" patternUnits="userSpaceOnUse"><path d="M0 1h4" stroke="var(--rose)" stroke-width="1" opacity=".34"/></pattern><filter id="prough" x="-5%" y="-10%" width="110%" height="120%"><feTurbulence type="fractalNoise" baseFrequency=".035" numOctaves="2" seed="4"/><feDisplacementMap in="SourceGraphic" scale="4"/></filter></defs>${g}${mk}${body}<g id="hov" style="display:none"><line id="hl" y1="${T}" y2="${H-B}" class="hl"/><circle id="hc" r="5.5" fill="var(--bg)" stroke="var(--rose)" stroke-width="2.2"/></g>`;
 sv._c={d,x,y,W,L,R,n};if(S.hov!=null)showHov(S.hov)}
function hover(e){const sv=$('#pchart'),c=sv._c;if(!c)return;const r=sv.getBoundingClientRect();const px=(e.clientX-r.left)*(c.W/r.width);let best=0,bd=1e9;for(let i=0;i<c.n;i++){const dd=Math.abs(c.x(i)-px);if(dd<bd){bd=dd;best=i}}S.hov=best;showHov(best)}
function showHov(i){const sv=$('#pchart'),c=sv&&sv._c;if(!c)return;i=Math.min(i,c.n-1);const p=c.d[i];const X=c.x(i),Y=c.y(p.v);$('#hov').style.display='';$('#hl').setAttribute('x1',X);$('#hl').setAttribute('x2',X);$('#hc').setAttribute('cx',X);$('#hc').setAttribute('cy',Y);
 const tip=$('#ctip'),r=sv.getBoundingClientRect(),sx=r.width/c.W;tip.hidden=false;tip.innerHTML=p.gap?`<b>No answer</b><div class="dim">${hm(p.t)}</div>`:`<b>${p.v}</b> players<div class="dim">${S.range==='168'?DAY[p.t.getDay()]+' '+dshort(p.t)+', ':''}${S.range==='live'?clk(p.t):hm(p.t)}</div>`;tip.style.left=Math.max(60,Math.min(r.width-60,X*sx))+'px';tip.style.top=Math.max(0,Y*sx-62)+'px'}

/* ================= CONSOLE ================= */
const LRE=/^(\d\d:\d\d:\d\d)(?:\.\d+)?\s+([A-Z][A-Z_ ]*?)\s*(?:\((\w)\))?\s*:\s?(.*)$/;
function addText(text){const out=[];for(const raw of text.split(/\r?\n/)){if(!raw.trim())continue;const m=LRE.exec(raw);let l;
  if(m){const tag=m[2].trim(),lv=m[3],msg=m[4];const k=lv==='E'||/\berror\b/i.test(tag)?'err':lv==='W'?'warn':/RCON|BATTLEYE/i.test(tag)?'rcon':/player\b.*\b(connect|disconnect|join|left)|(connect|disconnect)ed/i.test(msg)?'join':'info';l={t:m[1],tag,m:msg,k}}
  else l={t:'',tag:'',m:raw,k:/error/i.test(raw)?'err':'info'};out.push(l)}
 if(!out.length)return;S.lines.push(...out);if(S.lines.length>3000)S.lines.splice(0,S.lines.length-3000);
 if(S.view==='console'&&!S.paused){const g=$('#log');if(g){const f=out.filter(passF);if(f.length){if(g.querySelector('.empty'))g.innerHTML='';g.insertAdjacentHTML('beforeend',f.map(lineH).join(''));while(g.children.length>800)g.firstChild.remove();if(S.follow)g.scrollTop=g.scrollHeight}}}
 if(S.view==='overview'){const mc=$('#minicon');if(mc){const top=mc.scrollTop;mc.innerHTML=S.lines.slice(-200).map(lineH).join('')||'<div class="dim" style="padding:0 16px">Waiting for the log…</div>';mc.scrollTop=S.miniFollow?mc.scrollHeight:top}}}
const CF=[['all','All'],['warn','Problems'],['join','Joins'],['rcon','RCON']];
const passF=l=>{const f=S.conF;const okF=f==='all'||(f==='warn'?l.k==='warn'||l.k==='err':f==='rcon'?l.k==='rcon'||l.k==='cmd':l.k===f);return okF&&(!S.conQ||(l.m+' '+l.tag).toLowerCase().includes(S.conQ.toLowerCase()))};
const hl=t=>{const e=esc(t);if(!S.conQ)return e;const q=esc(S.conQ).replace(/[.*+?^${}()|[\]\\]/g,'\\$&');return e.replace(new RegExp(q,'gi'),m=>`<mark>${m}</mark>`)};
/* RCON chatter (panels polling the player list, logins and drops) is hidden unless asked for */
const RCN=/\[RCON\].*(Authorized as Client|Received Game Command: *(#players)?\s*$|Process Command: *#players|Dropped client|Connected clients)/;
const noise=l=>!S.showRcon&&RCN.test(l.m||'');
/* Follow turns itself off when you scroll up in the console and back on when you scroll to the bottom */
const atBottom=el=>el.scrollHeight-el.scrollTop-el.clientHeight<24;
document.addEventListener('scroll',e=>{const g=e.target;if(g&&g.id==='minicon'){const f=atBottom(g);if(f!==S.miniFollow){S.miniFollow=f;const b=$('#minifol');if(b)b.hidden=f}return}if(!g||g.id!=='log')return;const f=atBottom(g);if(f===S.follow)return;S.follow=f;const b=$('[data-a=follow]');if(b){b.classList.toggle('on',f);b.setAttribute('aria-pressed',f)}},true);
const lineH=l=>noise(l)?'':l.tag||l.k==='cmd'?`<div class="ln k-${l.k}"><span class="ts">${l.t}</span><span class="tg">${esc(l.tag)}</span><span class="msg">${hl(l.m)}</span></div>`:`<div class="ln raw k-${l.k}"><span class="ts">${l.t}</span><span class="msg">${hl(l.m)}</span></div>`;
const conLines=()=>{const ls=S.lines.filter(passF).slice(-800);return ls.length?ls.map(lineH).join(''):`<div class="empty">${S.lines.length?'No lines match.':'Waiting for the log…'}</div>`};
const CMDS=[['#players','List everyone online with their Identity IDs'],['#kick','#kick <player #> — remove a player'],['#ban create','#ban create <player #> <seconds> <reason>'],['#ban list','Show bans, one page at a time'],['#ban remove','#ban remove <Identity ID>'],['#shutdown','Restart the server: it stops, and the host starts it again'],['#cocsaves','List the saves on the server'],['#cocload','#cocload <save> — go back to an older save'],['#logout','Log the panel out of RCON admin']];
function vConsole(){return `
 <div class="ph"><div class="grow"><h1>Console</h1><div class="sub"><span class="mono" data-live="logfile"></span> · new lines every 2 seconds</div></div>
  <div class="cstat cstat2" aria-label="This session"><div><b data-live="cnt-all"></b><span>Lines</span></div><div><b data-live="cwarn" style="color:var(--warn)"></b><span>Warnings</span></div><div><b data-live="cerr" style="color:var(--bad)"></b><span>Errors</span></div></div></div>
 <div class="conwrap full"><div class="conmain">
  <div class="tb"><div class="seg" role="group" aria-label="Show">${CF.map(([k,l])=>`<button class="${S.conF===k?'on':''}" data-a="conF" data-v="${k}" aria-pressed="${S.conF===k}">${l}<span class="cnt" data-live="cnt-${k}"></span></button>`).join('')}</div>
   <label class="srch">${ic('search',16)}<input class="in" id="conq" data-in="conq" placeholder="Filter lines" value="${esc(S.conQ)}" aria-label="Filter lines"></label>
   <button class="btn sm ${S.follow?'on':''}" data-a="follow" aria-pressed="${S.follow}">${ic('down',15)}Follow</button>
   <button class="btn sm ${S.showRcon?'on':''}" data-a="showRcon" aria-pressed="${!!S.showRcon}" title="RCON logins, drops and the panels' player-list checks">${ic(S.showRcon?'eye':'eyeoff',15)}RCON lines</button>
   <button class="btn sm" data-a="pauseCon" aria-pressed="${S.paused}">${S.paused?ic('play',14)+'Resume':ic('pause',14)+'Pause'}</button></div>
  <div class="log" id="log" role="log" tabindex="0" aria-label="Server console">${conLines()}</div>
  <div class="cmdbar"><span class="pr" aria-hidden="true">›</span><input class="in" id="cmd" data-in="cmd" placeholder="RCON command, e.g. #players" autocomplete="off" aria-label="RCON command"><button class="btn pri" data-a="sendCmd">Send</button>${['#players','#ban list'].map(c=>`<button class="btn" data-a="qcmd" data-v="${c}" title="Run ${c}">${c}</button>`).join('')}<div class="sugg" id="sugg" hidden></div></div>
  <div class="dim sm">Tab completes · ↑ ↓ history · every command is logged with your name. Passwords in the log are hidden.</div>
 </div></div>`}
// Two commands change the world for everyone, so they ask first. #restart started a new, empty world on this server once.
function cmdAsk(c){const ld=c.match(/^#?cocload\s+(\d\S*)/i);if(!ld&&!/^#?restart\b/i.test(c))return false;S.askCmd=c;
 if(ld)modal(`<header><span class="mi warn">${ic('alert',20)}</span><div><h2>Go back to save ${esc(ld[1])}?</h2><div class="mut sm">The world restarts for everyone, and anything done since that save is undone.<br><br>If it's the wrong one, you can load another from <b>#cocsaves</b>, but the server only keeps the newest saves.</div></div></header><footer><button class="btn gh" data-a="closeModal">Cancel</button><button class="btn dan solid" data-a="cmdAnyway">Load this save</button></footer>`);
 else modal(`<header><span class="mi warn">${ic('alert',20)}</span><div><h2>#restart can wipe the world</h2><div class="mut sm">It can start a new, empty world, without the captured bases and structures.<br><br>To restart the server and keep the world, use <b>#shutdown</b>. The host starts it again by itself.</div></div></header><footer><button class="btn dan" data-a="cmdAnyway">Send #restart anyway</button><button class="btn pri" data-a="closeModal">Cancel</button></footer>`);
 return true}
async function runCmd(c,sure){c=c.trim();if(!c)return;if(!sure&&cmdAsk(c))return;S.cmdHist.push(c);S.hi=S.cmdHist.length;addText('');S.lines.push({t:clk(),tag:'YOU',m:c,k:'cmd'});if(S.view==='console'){const g=$('#log');g.insertAdjacentHTML('beforeend',lineH(S.lines[S.lines.length-1]));g.scrollTop=1e9}
 const r=await call('rcon_command',c);if(r.ok){const out=(r.output||'(no answer)').split(/\r?\n/).filter(Boolean).map(m=>({t:clk(),tag:'RCON',m,k:'rcon'}));S.lines.push(...out);if(S.view==='console'){const g=$('#log');g.insertAdjacentHTML('beforeend',out.map(lineH).join(''));g.scrollTop=1e9}}}

/* ================= PLAYERS ================= */
function vPlayers(){return `
 <div class="ph"><div class="grow"><h1>Players</h1><div class="sub"><span data-live="players"></span> online · peak <span data-live="peak"></span> today · live</div></div>
  <div class="row g8"><button class="btn" data-a="refreshPlayers">${ic('restart',16)}Refresh</button><button class="btn" data-a="copyAll">${ic('copy',16)}Copy all IDs</button></div></div>
 <div class="tabs" role="tablist">${[['online','Online'],['bans','Bans'],['recent','Recent sessions']].map(([k,l])=>`<button role="tab" class="${S.pTab===k?'on':''}" aria-selected="${S.pTab===k}" data-a="pTab" data-v="${k}">${l}${k==='online'?' <span class="n" data-live="players"></span>':k==='bans'&&S.bans?` <span class="n">${S.bans.length}</span>`:''}</button>`).join('')}</div>
 <div id="ptab">${S.pTab==='online'?pOnline():S.pTab==='bans'?pBans():pRecent()}</div>`}
function pOnline(){return `
 <div class="tb"><label class="srch">${ic('search',16)}<input class="in" id="pq" data-in="pq" placeholder="Search name or Identity ID" value="${esc(S.pq)}" aria-label="Search players"></label>
  <div class="seg" role="group" aria-label="Filter">${[['all','Everyone'],['new','New today'],['flag','Has notes']].map(([k,l])=>`<button class="${S.pF===k?'on':''}" data-a="pF" data-v="${k}">${l}</button>`).join('')}</div>
  <div class="row g8 grow" id="bulk" style="justify-content:flex-end">${bulk()}</div></div>
 <div class="card flush"><div class="tw"><table class="t stack"><thead><tr><th class="cb"><input type="checkbox" data-ch="selAll" aria-label="Select all"></th><th>Player</th><th>Identity ID</th><th>This session</th><th>Visits</th><th>First seen</th><th class="acts"><span class="sr">Actions</span></th></tr></thead><tbody id="pbody">${pRows()}</tbody></table></div></div>
 <div class="dim sm">Session time, visits and first seen are counted by this panel while it's open, on this PC.</div>`}
const today=()=>new Date().toISOString().slice(0,10);
function pRows(){if(!S.playersAt)return `<tr><td colspan="7"><div class="loading">${ic('restart',16,'spin')}Asking the server…</div></td></tr>`;
 const q=S.pq.trim().toLowerCase();let l=S.players;if(S.pF==='new')l=l.filter(p=>p.first===today()&&p.visits<=1);if(S.pF==='flag')l=l.filter(p=>p.note);if(q)l=l.filter(p=>p.name.toLowerCase().includes(q)||(p.identity||'').includes(q));
 if(!l.length)return `<tr><td colspan="7"><div class="empty">${S.players.length?'No players match.':online()?'Nobody is online.':'The server is not answering.'}</div></td></tr>`;
 const team=new Set((S.team?S.team.users.map(u=>u.identity):[]).filter(Boolean));
 return l.map(p=>`<tr class="click ${S.sel.has(p.id)?'sel':''}" data-a="openPlayer" data-v="${esc(p.id)}"><td class="cb" data-a="noop"><input type="checkbox" data-ch="sel" data-v="${esc(p.id)}" ${S.sel.has(p.id)?'checked':''} aria-label="Select ${esc(p.name)}"></td>
  <td><div class="who">${av(p.name)}<div><b>${esc(p.name)}</b> <span class="dim sm">#${esc(p.id)}</span> ${team.has(p.identity)?'<span class="chip rose">Team</span>':''}${p.first===today()&&p.visits<=1?' <span class="chip ok">New</span>':''}${p.note?` <span class="chip warn">${ic('info',12)}Notes</span>`:''}</div></div></td>
  <td>${p.identity?`<button class="idb mono" data-a="copy" data-v="${esc(p.identity)}" aria-label="Copy Identity ID">${sid(p.identity)}${ic('copy',13)}</button>`:'<span class="dim">—</span>'}</td>
  <td data-sess="${esc(p.id)}">${dur(p.session)}</td><td>${p.visits}</td><td>${p.first===today()?'Today':esc(p.first)}</td>
  <td class="acts"><button class="btn sm gh" data-a="kickDlg" data-v="${esc(p.id)}">${ic('kick',15)}Kick</button><button class="btn sm dan" data-a="banDlg" data-v="${esc(p.id)}">${ic('ban',15)}Ban</button></td></tr>`).join('')}
function bulk(){const n=S.sel.size;if(!n)return '';return `<span class="mut sm"><b style="color:var(--ink)">${n}</b> selected</span><button class="btn sm" data-a="copySel">${ic('copy',14)}Copy IDs</button><button class="btn sm" data-a="kickSel">${ic('kick',14)}Kick</button><button class="btn sm dan" data-a="banSel">${ic('ban',14)}Ban</button><button class="btn sm gh ico" data-a="clearSel" aria-label="Clear selection">${ic('x',15)}</button>`}
function pBans(){return `<div class="tb"><label class="srch">${ic('search',16)}<input class="in" placeholder="Search bans" aria-label="Search bans" data-in="bq" id="bq"></label><div class="grow"></div><button class="btn" data-a="loadBans">${ic('restart',16)}Refresh</button></div>
 <div class="card flush"><div class="tw"><table class="t stack"><thead><tr><th>Player</th><th>Identity ID</th><th class="acts"><span class="sr">Actions</span></th></tr></thead><tbody id="bbody">${banRows('')}</tbody></table></div></div><div class="dim sm">From the server's own ban list (#ban list).</div>`}
const banRows=q=>{if(!S.bans)return `<tr><td colspan="3"><div class="loading">${ic('restart',16,'spin')}Loading bans…</div></td></tr>`;const l=S.bans.filter(b=>!q||(b.name+b.uid).toLowerCase().includes(q.toLowerCase()));return l.length?l.map(b=>`<tr><td><div class="who">${av(b.name||'?',26)}<b>${esc(b.name||'—')}</b></div></td><td><button class="idb mono" data-a="copy" data-v="${esc(b.uid)}">${esc(b.uid)}${ic('copy',13)}</button></td><td class="acts"><button class="btn sm" data-a="unban" data-v="${esc(b.uid)}">Unban</button></td></tr>`).join(''):`<tr><td colspan="3"><div class="empty">No bans.</div></td></tr>`};
async function loadBans(quiet){const r=quiet?await api('bans'):await call('bans');if(r.ok){if(quiet&&JSON.stringify(r.rows)===JSON.stringify(S.bans))return;S.bans=r.rows;const b=$('#bbody');if(b)b.innerHTML=banRows($('#bq')?.value||'')}}
async function loadSessions(){const r=await api('recent_sessions');if(r.ok){if(JSON.stringify(r.rows)===JSON.stringify(S.sessions))return;S.sessions=r.rows;if(S.view==='players'&&S.pTab==='recent')$('#ptab').innerHTML=pRecent()}}
function pRecent(){return `<div class="card flush"><div class="tw"><table class="t stack"><thead><tr><th>Player</th><th>Joined</th><th>Played</th><th>Identity ID</th></tr></thead><tbody>${S.sessions.length?S.sessions.map(s=>`<tr><td><div class="who">${av(s.name,26)}<b>${esc(s.name)}</b></div></td><td>${hm(new Date(s.start*1e3))}</td><td>${dur(s.seconds)}</td><td>${s.identity?`<button class="idb mono" data-a="copy" data-v="${esc(s.identity)}">${sid(s.identity)}${ic('copy',13)}</button>`:'—'}</td></tr>`).join(''):'<tr><td colspan="4"><div class="empty">No one has left since the panel opened.</div></td></tr>'}</tbody></table></div></div>`}
const P=id=>S.players.find(p=>p.id===String(id));
function openPlayer(id){const p=P(id);if(!p)return;drawer(`
 <header class="dh">${av(p.name,52)}<div class="grow"><h2 style="font-size:22px">${esc(p.name)}</h2><div class="row g6 wrap" style="margin-top:6px"><span class="chip ok"><span class="dot"></span>Online · player #${esc(p.id)}</span></div></div><button class="btn ico gh" data-a="closeDrawer" aria-label="Close">${ic('x')}</button></header>
 <div class="bdy">
  <div class="st4"><div><span>This session</span><b data-sess="${esc(p.id)}">${dur(p.session)}</b></div><div><span>Played (seen by panel)</span><b>${p.play_hours} h</b></div><div><span>Visits</span><b>${p.visits}</b></div><div><span>First seen</span><b>${p.first===today()?'Today':esc(p.first)}</b></div></div>
  <div class="fld"><label>Identity ID</label>${p.identity?`<div class="copyrow"><code>${esc(p.identity)}</code><button class="btn sm" data-a="copy" data-v="${esc(p.identity)}">${ic('copy',14)}Copy</button></div>`:'<div class="dim sm">Not reported by the server for this player.</div>'}</div>
  ${p.names&&p.names.length>1?`<div class="fld"><label>Names used with this ID</label><div class="chips">${p.names.map(n=>`<span class="chip">${esc(n)}</span>`).join('')}</div></div>`:''}
  ${p.identity?`<div class="fld"><label for="pnote">Notes</label><textarea class="in" id="pnote" rows="4" data-in="pnote" data-v="${esc(p.identity)}" placeholder="${isMod()?'Shared with the team':'Kept on this PC'}">${esc(p.note||'')}</textarea><div class="help" id="pnoteh">${isMod()?'Saves as you type · shared with the team':'Saves as you type · on this PC only'}</div></div>`:''}
 </div>
 <footer><button class="btn" data-a="kickDlg" data-v="${esc(p.id)}">${ic('kick',16)}Kick</button><button class="btn dan" data-a="banDlg" data-v="${esc(p.id)}">${ic('ban',16)}Ban…</button><div class="grow"></div>${isOwner()&&p.identity?`<button class="btn gh" data-a="addDlg" data-v="${esc(p.identity)}">${ic('userplus',16)}Add to team</button>`:''}</footer>`)}
const DURS=[['900','15 min'],['1800','30 min'],['3600','1 hour'],['10800','3 hours'],['21600','6 hours'],['43200','12 hours'],['86400','1 day'],['259200','3 days'],['604800','7 days'],['1209600','14 days'],['2592000','30 days'],['7776000','90 days'],['15552000','6 months'],['31536000','1 year'],['0','Permanent']];
const UNITS=[['1','seconds'],['60','minutes'],['3600','hours'],['86400','days'],['604800','weeks']];
const durLabel=sec=>{sec=+sec;if(!sec)return 'permanently';const d=DURS.find(x=>+x[0]===sec);if(d)return 'for '+d[1];const u=[...UNITS].reverse().find(([k])=>sec%+k===0)||UNITS[0];const n=sec/+u[0];return `for ${n} ${n===1?u[1].slice(0,-1):u[1]}`};
const REAS=['Team killing','Cheating','Toxic chat','Griefing','Ignoring admins'];
function banDlg(ids){const ps=ids.map(P).filter(Boolean);if(!ps.length)return;S.bf={ids:ps.map(p=>p.id),d:'86400',r:''};
 modal(`<header><span class="mi bad">${ic('ban',20)}</span><div><h2>Ban ${ps.length>1?ps.length+' players':esc(ps[0].name)}</h2><div class="mut sm">${ps.length>1?ps.map(p=>esc(p.name)).join(', ')+'. ':''}They're removed now and can't rejoin until the ban ends.</div></div></header>
 <div class="bdy"><div class="fld"><label>How long</label><div class="chips">${DURS.map(([v,l])=>`<button class="pill ${v===S.bf.d?'on':''}" data-a="bdur" data-v="${v}">${l}</button>`).join('')}</div>
  <div class="row g8 wrap" style="align-items:center"><span class="mut sm">Or exactly</span><input class="in" id="bnum" type="number" min="1" step="any" placeholder="e.g. 45" style="max-width:110px" data-in="bcust" aria-label="Custom ban length"><select class="in auto" id="bunit" data-ch="bcust" aria-label="Unit">${UNITS.map(([v,l])=>`<option value="${v}" ${v==='3600'?'selected':''}>${l}</option>`).join('')}</select></div></div>
  <div class="fld"><label for="breason">Reason</label><input class="in" id="breason" data-in="breason" maxlength="120" placeholder="Shown to them when they try to join"><div class="chips">${REAS.map(r=>`<button class="pill" data-a="brea" data-v="${r}">${r}</button>`).join('')}</div></div>
  <div class="copyrow"><span class="dim sm">Sends</span><code id="bcmd"></code></div></div>
 <footer><button class="btn gh" data-a="closeModal">Cancel</button><button class="btn dan solid" data-a="doBan" id="bgo">Ban</button></footer>`);updBan()}
function custBan(){const raw=$('#bnum').value.trim();S.bf.bad=null;if(raw===''){S.bf.d=S.bf.pill||'86400'}else{const sec=Math.round(parseFloat(raw.replace(',','.'))*+$('#bunit').value);if(!(sec>=1))S.bf.bad='At least 1 second';else if(sec>315360000)S.bf.bad='At most 10 years';else S.bf.d=String(sec)}updBan()}
function updBan(){const f=S.bf,ps=f.ids.map(P).filter(Boolean),l=durLabel(f.d);$('#bcmd').textContent=ps.map(p=>`#ban create ${p.id} ${f.d} ${f.r||'…'}`).join('  ');const g=$('#bgo'),n=$('#bnum');g.disabled=!!f.bad;n&&n.setAttribute('aria-invalid',!!f.bad);n&&(n.style.borderColor=f.bad?'var(--bad)':'');g.textContent=f.bad?f.bad:`Ban ${ps.length>1?ps.length+' players':ps[0].name} ${l}`;if(f.bad)$('#bcmd').textContent='—';$$('[data-a=bdur]').forEach(b=>b.classList.toggle('on',!f.bad&&b.dataset.v===f.d))}
function kickDlg(ids){const ps=ids.map(P).filter(Boolean);if(!ps.length)return;S.kf={ids:ps.map(p=>p.id)};
 modal(`<header><span class="mi rose">${ic('kick',20)}</span><div><h2>Kick ${ps.length>1?ps.length+' players':esc(ps[0].name)}</h2><div class="mut sm">They can rejoin straight away. Use a ban to keep them out.</div></div></header>
 <footer><button class="btn gh" data-a="closeModal">Cancel</button><button class="btn pri" data-a="doKick">Kick ${ps.length>1?ps.length+' players':esc(ps[0].name)}</button></footer>`)}

/* ================= MODS ================= */
const minfo=id=>S.info[id]||{};
/* ---- favorites and lists: one file per person on the server; everyone can look, only the owner edits ---- */
const favMe=()=>S.favs.people.find(p=>p.user.toLowerCase()===S.favs.me.toLowerCase())||{user:S.favs.me,favs:[],lists:[]};
const favIn=id=>{const me=favMe();return [...(me.favs.some(m=>m.id===id)?['Favorites']:[]),...me.lists.filter(l=>l.mods.some(m=>m.id===id)).map(l=>l.name)]};
const favCount=()=>{const me=favMe();return new Set([...me.favs,...me.lists.flatMap(l=>l.mods)].map(m=>m.id)).size};
const favTip=id=>{const w=favIn(id);return w.length?`Saved in ${w.join(', ')}`:'Save to favorites or a list'};
const heart=(id,cls='btn sm ico gh',label='')=>`<button class="${cls} fvh ${favIn(id).length?'on':''}" data-a="favMenu" data-v="${id}" data-heart="${id}" title="${esc(favTip(id))}" aria-label="${esc(favTip(id))}">${ic('heart',16)}${label?`<span>${label}</span>`:''}</button>`;
function favPaint(){$$('[data-heart]').forEach(b=>{const id=b.dataset.heart;b.classList.toggle('on',!!favIn(id).length);b.dataset.tip=favTip(id);b.removeAttribute('title');b.setAttribute('aria-label',favTip(id))});const n=$('[data-a=modTab][data-v=saved] .n');if(n)n.textContent=favCount();if(S.view==='mods'&&(S.modTab==='saved'||(S.modTab==='installed'&&S.mf.st==='saved')))refreshMods()}
async function loadFavs(quiet){if(S.favBusy)return;const r=quiet?await api('saved_lists'):await call('saved_lists');if(!r.ok||S.favBusy)return;const k=JSON.stringify([r.me,r.people]);if(k===S.favK&&S.favs.ok)return;S.favK=k;S.favs={ok:true,me:r.me,people:r.people};favPaint()}
/* shown at once, then confirmed by the server; if saving fails the real state is loaded again */
async function favEdit(op,args,local){if(local){let me=S.favs.people.find(p=>p.user.toLowerCase()===S.favs.me.toLowerCase());if(!me){me={user:S.favs.me,favs:[],lists:[]};S.favs.people.push(me)}local(me);favPaint()}
 S.favBusy=(S.favBusy||0)+1;const r=await call('saved_edit',op,args);S.favBusy--;S.favK='';
 if(!r.ok){if(!S.favBusy)await loadFavs(true)}else if(!S.favBusy){const i=S.favs.people.findIndex(p=>p.user.toLowerCase()===S.favs.me.toLowerCase());if(i<0)S.favs.people.push(r.mine);else S.favs.people[i]=r.mine;favPaint()}return r}
function favSnap(id){const i=S.info[id]||{},w=((S.ws&&S.ws.rows)||[]).find(x=>x.id===id)||{},m=(S.mods||[]).find(x=>x.modId===id)||{},o=S.favs.people.flatMap(p=>[...p.favs,...p.lists.flatMap(l=>l.mods)]).find(x=>x.id===id)||{};
 return{id,name:i.name||w.name||m.name||o.name||id,author:i.author||w.author||o.author||'',thumb:i.thumb||w.thumb||o.thumb||''}}
function favMenuH(id){const me=favMe(),row=(k,n,on,c)=>`<button class="mitem fvi" role="menuitemcheckbox" aria-checked="${on}" data-a="favTog" data-v="${id}" data-l="${esc(k)}"><span class="fvck">${on?ic('check',14):''}</span><span class="grow">${esc(n)}</span><span class="dim sm">${c}</span></button>`;
 return `<div class="fvhd dim sm">Save to</div>${row('','Favorites',me.favs.some(m=>m.id===id),me.favs.length)}${me.lists.map(l=>row(l.id,l.name,l.mods.some(m=>m.id===id),l.mods.length)).join('')}<div class="msep"></div><div class="fvnew"><input class="in" id="fvnew" maxlength="60" data-v="${id}" placeholder="New list name" aria-label="New list name"><button class="btn sm" data-a="favNewWith" data-v="${id}">Create</button></div>`}
const favView=()=>{const v=S.fv,p=S.favs.people.find(x=>x.user===v.who),mine=!p||p.user.toLowerCase()===S.favs.me.toLowerCase(),who=mine?favMe():p,l=who.lists.find(x=>x.id===v.list)||null;return{mine,who,l,name:l?l.name:'Favorites',mods:l?l.mods:who.favs}};
function mFav(){if(!S.favs.ok)return `<div class="loading">${ic('restart',16,'spin')}Reading everyone's lists…</div>`;const v=favView(),others=S.favs.people.filter(p=>p.user.toLowerCase()!==S.favs.me.toLowerCase()&&(p.favs.length||p.lists.length));
 const have={};S.mods.forEach(m=>have[m.modId]=m);const todo=v.mods.filter(m=>!have[m.id]||!have[m.id].on),rows=[...v.mods].sort((a,b)=>String(b.at).localeCompare(String(a.at)));
 const whoB=(u,l,on)=>`<button class="${on?'on':''}" data-a="favWho" data-v="${esc(u)}" aria-pressed="${on}">${esc(l)}</button>`,gB=(id,n,c,on)=>`<button class="fvg ${on?'on':''}" data-a="favList" data-v="${esc(id)}" aria-pressed="${on}">${ic(id?'layers':'heart',15)}<span>${esc(n)}</span><span class="n">${c}</span></button>`;
 return `<div class="fvtop"><span class="dim sm">Show lists from</span><div class="seg mseg" role="group" aria-label="Whose lists">${whoB('','Me',v.mine)}${others.map(p=>whoB(p.user,p.user,!v.mine&&p.user===v.who.user)).join('')}</div>${others.length?'':'<span class="dim sm">Teammates show up here once they save a mod.</span>'}</div>
 <div class="fvgs">${gB('','Favorites',v.who.favs.length,!v.l)}${v.who.lists.map(l=>gB(l.id,l.name,l.mods.length,v.l===l)).join('')}${v.mine?`<button class="btn sm" data-a="favNew">${ic('plus',14)}New list</button>`:''}</div>
 <section class="card flush"><header class="fvh2"><div class="grow"><h2>${esc(v.name)}</h2><div class="dim sm">${v.mine?'Yours. Teammates can see it.':`Saved by ${esc(v.who.user)}`} · ${v.mods.length} mod${v.mods.length===1?'':'s'}</div></div>
  <div class="row g8 wrap">${v.mods.length?`<button class="btn sm pri" data-a="favAddAll" ${todo.length?'':'disabled'}>${ic('plus',14)}${todo.length?`Add ${todo.length===v.mods.length?'all':'the other'} ${todo.length} to the mod list`:'All in the mod list'}</button>`:''}${!v.mine&&v.mods.length?`<button class="btn sm" data-a="favCopy">${ic('copy',14)}Copy to my lists</button>`:''}${v.mine&&v.l?`<button class="btn sm" data-a="favRename">${ic('edit',14)}Rename</button><button class="btn sm gh" data-a="favDel">${ic('trash',14)}Delete</button>`:''}</div></header>
 ${rows.map(m=>{const h=have[m.id];return `<div class="fvr">${thumb(m,40,9)}<div class="mcell"><button class="mname" data-a="openMod" data-v="${m.id}"><b>${esc(m.name)}</b><span class="dim sm">${m.author?esc(m.author)+' · ':''}saved ${esc(ago(m.at))}</span></button></div>
  <div class="row g4">${h&&h.on?`<span class="chip ok">${ic('check',12)}In the mod list</span>`:`<button class="btn sm" data-a="favAdd" data-v="${m.id}">${ic('plus',14)}${h?'Turn on':'Add'}</button>`}${heart(m.id)}${v.mine?`<button class="btn sm ico gh" data-a="favDrop" data-v="${m.id}" title="Remove from ${esc(v.name)}" aria-label="Remove ${esc(m.name)} from ${esc(v.name)}">${ic('x',16)}</button>`:''}</div></div>`}).join('')||`<div class="empty">${v.mine?`Nothing here yet. Press the heart ${ic('heart',14)} on any mod, in Installed or Workshop, to save it.`:'Nothing in this list.'}</div>`}</section>`}
async function addMany(list){const have=id=>S.mods.find(m=>m.modId===id);const todo=list.filter(m=>!have(m.id)||!have(m.id).on);if(!todo.length)return;toast('Looking up what these mods need…',{k:'info'});
 const names={};todo.forEach(m=>names[m.id]=m.name);const order=[],seen=new Set();let wave=todo.map(m=>m.id);
 while(wave.length){wave.forEach(i=>seen.add(i));const miss=wave.filter(i=>!S.info[i]||S.info[i].error||!S.info[i].deps);if(miss.length){const r=await call('workshop_many',miss);if(!r.ok)return;Object.assign(S.info,r.info)}
  order.unshift(...wave);wave=[...new Set(wave.flatMap(i=>(minfo(i).deps||[]).map(d=>{names[d.id]=names[d.id]||d.name;return d.id})))].filter(i=>!seen.has(i)&&!(have(i)&&have(i).on))}
 const prev=S.mods,want=new Set(order),fresh=order.filter(i=>!have(i)),extra=order.filter(i=>!todo.some(t=>t.id===i)).length,bad=todo.filter(m=>minfo(m.id).error).length;
 S.mods=S.mods.map(m=>want.has(m.modId)?{...m,on:true}:m).concat(fresh.map(i=>({modId:i,name:minfo(i).name||names[i]||i,version:'',on:true})));refreshMods();
 toast(`${todo.length} mod${todo.length>1?'s':''} added to the draft${extra?`, plus ${extra} they need`:''}`,{undo:()=>{S.mods=prev;refreshMods()}});if(bad)toast(`Couldn't read ${bad} of them from the Workshop, so check what they need.`,{k:'bad'})}
function favNameDlg(title,sub,val,btn,act){modal(`<header><span class="mi rose">${ic('heart',20)}</span><div><h2>${esc(title)}</h2><div class="mut sm">${esc(sub)}</div></div></header><div class="bdy"><div class="fld"><label for="fvname">Name</label><input class="in" id="fvname" maxlength="60" value="${esc(val)}" placeholder="e.g. Weapons to try"></div></div><footer><button class="btn gh" data-a="closeModal">Cancel</button><button class="btn pri" id="fvgo" data-a="${act}">${btn}</button></footer>`)}
/* when each mod joined the list */
const addedAt=id=>{const a=S.added[id];return !S.saved.some(m=>m.modId===id)?'9':a?a.at||'':''};
const addedTxt=id=>{if(!S.saved.some(m=>m.modId===id))return ['not applied yet','In your draft, not on the server yet'];const a=S.added[id];if(!a)return null;const full=t=>{const d=new Date(t);return `${dshort(d)} ${d.getFullYear()}`};return a.at?[`added ${ago(a.at)}`,`Added ${full(a.at)}${a.by?' by '+a.by:''}`]:[`added before ${full(a.before)}`,'Already there in the oldest config backup, so the exact date isn\'t known']};
function modDiff(){if(!S.mods||!S.saved)return[];const a=S.saved,b=S.mods,out=[];const ai={},bi={};a.forEach((m,i)=>ai[m.modId]={...m,i});b.forEach((m,i)=>bi[m.modId]={...m,i});
 b.forEach(m=>{const o=ai[m.modId],n=m.name||minfo(m.modId).name||m.modId;if(!o)out.push({t:'add',s:'+',x:`Add ${n}`,b:minfo(m.modId).size||0});else{if(o.on!==m.on)out.push({t:m.on?'add':'del',s:m.on?'+':'−',x:`Turn ${m.on?'on':'off'} ${n}`});if((o.version||'')!==(m.version||''))out.push({t:'ver',s:'↑',x:`${n}: ${o.version||'latest'} → ${m.version||'latest'}`})}});
 a.forEach(m=>{if(!bi[m.modId])out.push({t:'del',s:'−',x:`Remove ${m.name||m.modId}`})});
 const ao=a.filter(m=>m.on&&bi[m.modId]&&bi[m.modId].on).map(m=>m.modId).join(),bo=b.filter(m=>m.on&&ai[m.modId]&&ai[m.modId].on).map(m=>m.modId).join();if(ao!==bo)out.push({t:'mod',s:'⇅',x:'Change load order'});
 if(S.scenario!==S.savedScenario)out.push({t:'mod',s:'•',x:'Change scenario'});return out}
function issues(){if(!S.mods)return[];const out=[],ids={};S.mods.forEach(m=>ids[m.modId]=m);
 S.mods.forEach(m=>{if(!m.on)return;(minfo(m.modId).deps||[]).forEach(d=>{if(!ids[d.id])out.push({k:'bad',x:`${m.name} needs ${d.name}, which isn't in the list. The server downloads it anyway, but listing it keeps things clear.`,b:'Add it',a:'addDep',v:d.id+'|'+d.name});else if(!ids[d.id].on)out.push({k:'bad',x:`${m.name} needs ${d.name}, which is turned off.`,b:'Turn it on',a:'modOn',v:d.id})})});
 const scenMod=S.mods.find(m=>(minfo(m.modId).scenarios||[]).some(s=>s.id===S.scenario));if(scenMod&&!scenMod.on)out.push({k:'bad',x:`The scenario comes from ${scenMod.name}, which is turned off. The server won't start.`,b:'Turn it on',a:'modOn',v:scenMod.modId});
 S.mods.forEach(m=>{const i=minfo(m.modId);if(m.on&&i.obsolete)out.push({k:'warn',x:`${m.name} is marked obsolete by its author.`});if(m.on&&i.error)out.push({k:'warn',x:`Couldn't read ${m.name} from the Workshop (${i.error}).`})});return out}
const modStats=()=>{const on=S.mods.filter(m=>m.on);return{on:on.length,total:S.mods.length,size:on.reduce((a,m)=>a+(minfo(m.modId).size||0),0),upd:S.mods.filter(m=>m.version&&minfo(m.modId).version&&minfo(m.modId).version!==m.version).length,iss:issues().filter(i=>i.k==='bad').length}};
async function loadMods(quiet,fresh){const r=quiet?await api('mods_state',!!fresh):await call('mods_state',!!fresh);if(!r.ok){if(!quiet&&S.view==='mods')$('#main').innerHTML=`<div class="card empty">${esc(r.error)}</div>`;return}
 S.info=r.info;S.saved=r.mods.map(m=>({modId:m.modId,name:m.name||minfo(m.modId).name||m.modId,version:m.version||'',on:m.on}));S.mods=S.saved.map(m=>({...m}));S.scenario=S.savedScenario=r.scenario;S.presets=r.presets||[];S.added=r.added||{};buildAlerts();if(S.view==='mods'||S.view==='config')render();else paint();if(!S.favs.ok)loadFavs(true);loadSbT()}
const mBody=()=>({workshop:mWs,saved:mFav,presets:mPre,budget:mBudget}[S.modTab]||mInst)();
function vMods(){if(!S.mods)return `<div class="ph"><div class="grow"><h1>Mods</h1></div></div><div class="loading">${ic('restart',16,'spin')}Reading the server config and the Workshop…</div>`;return `
 <div class="ph"><div class="grow"><h1>Mods</h1><div class="sub">Changes stay a draft until you apply them. Applying writes the server config, keeps a backup, and they load at the next restart.</div></div>
  <div class="row wrap g8"><button class="btn" data-a="checkUpd">${ic('restart',16)}Check the Workshop</button><button class="btn pri" data-a="updAll" ${modStats().upd?'':'disabled'}>${ic('download',16)}Update pinned${modStats().upd?' · '+modStats().upd:''}</button></div></div>
 <div class="stats" id="mstats">${mStats()}</div>
 <div class="tabs" role="tablist">${[['installed','Installed',S.mods.length],['workshop','Workshop',''],['saved','Saved',favCount()],['presets','Presets',S.presets.length],['budget','Script budget','']].map(([k,l,n])=>`<button role="tab" class="${S.modTab===k?'on':''}" aria-selected="${S.modTab===k}" data-a="modTab" data-v="${k}">${l}${n!==''?`<span class="n">${n}</span>`:''}</button>`).join('')}</div>
 <div id="mbody" style="display:flex;flex-direction:column;gap:16px">${mBody()}</div>
 <div id="pbarw">${pbar()}</div>`}
function mStats(){const st=modStats();return `<div class="stat"><span>Turned on</span><b>${st.on} <span class="dim" style="font-size:18px">of ${st.total}</span></b></div><div class="stat"><span>Download size</span><b>${size(st.size)}</b></div><div class="stat ${st.upd?'hl':''}"><span>Pinned, newer exists</span><b>${st.upd}</b></div><div class="stat"><span>Problems</span><b style="color:${st.iss?'var(--bad)':'var(--ok)'}">${st.iss||'None'}</b></div>`}
const depIds=id=>(minfo(id).deps||[]).map(d=>d.id);
function depClosure(id){const seen=new Set(),st=[...depIds(id)];while(st.length){const x=st.pop();if(seen.has(x))continue;seen.add(x);st.push(...depIds(x))}return seen}
function modNames(){const n={};(S.mods||[]).forEach(m=>n[m.modId]=m.name);(S.mods||[]).forEach(m=>(minfo(m.modId).deps||[]).forEach(d=>{if(!n[d.id])n[d.id]=d.name}));return n}
const MST=[['all','All','Every mod in the list'],['on','On','Turned on'],['off','Off','Turned off (kept by the panel, not in the config)'],['changed','Pending','Changed here but not applied yet'],
 ['pinned','Pinned','Pinned to one version'],['latest','Latest','Not pinned: always downloads the newest version'],['update','Updates','Pinned, and a newer version exists'],
 ['problem','Problems','Has a problem, like a missing or turned-off required mod'],['obsolete','Obsolete','Marked obsolete by its author'],['scen','Scenarios','Adds scenarios'],['saved','Saved','In your favorites or one of your lists'],
 ];
const MSTD=[['','Any','Don\'t filter by dependencies'],['nodeps','Standalone','Needs no other mods'],['hasdeps','Needs mods','Needs at least one other mod'],['lib','Dependency','Other mods in the list need it'],['unused','Not a dependency','No other mod in the list needs it']];
function modMatch(m,sv,iss,f=S.mf,qq=S.mq){const i=minfo(m.modId),id=m.modId,o=sv[id];
 if(f.dep&&!modMatch(m,sv,iss,{st:f.dep},''))return false;
 if(f.needs&&!(f.deep?depClosure(id).has(f.needs):depIds(id).includes(f.needs)))return false;
 if(f.by&&!(f.deep?depClosure(f.by):new Set(depIds(f.by))).has(id))return false;
 switch(f.st){case'on':if(!m.on)return false;break;case'off':if(m.on)return false;break;
  case'changed':if(o&&o.on===m.on&&(o.version||'')===(m.version||''))return false;break;case'pinned':if(!m.version)return false;break;case'latest':if(m.version)return false;break;case'obsolete':if(!i.obsolete)return false;break;case'hasdeps':if(!depIds(id).length)return false;break;case'unused':if(S.mods.some(x=>depIds(x.modId).includes(id)))return false;break;
  case'update':if(!(m.version&&i.version&&i.version!==m.version))return false;break;
  case'problem':if(!iss.some(x=>x.x.startsWith(m.name+' ')||x.v===id))return false;break;
  case'saved':if(!favIn(id).length)return false;break;
  case'scen':if(!(i.scenarios||[]).length)return false;break;case'nodeps':if(depIds(id).length)return false;break;
  case'lib':if(!S.mods.some(x=>depIds(x.modId).includes(id)))return false;break}
 const q=qq.trim().toLowerCase();if(!q)return true;
 return q.split(/\s+/).every(t=>{const[k,...r]=t.split(':'),v=r.join(':');
  if(v&&k==='needs')return (i.deps||[]).some(d=>d.name.toLowerCase().includes(v));
  if(v&&(k==='neededby'||k==='by'))return S.mods.some(x=>x.name.toLowerCase().includes(v)&&depIds(x.modId).includes(id));
  if(v&&k==='author')return (i.author||'').toLowerCase().includes(v);
  if(v&&k==='tag')return (i.tags||[]).some(g=>g.toLowerCase().includes(v));
  if(v&&k==='is')return ({on:m.on,off:!m.on,pinned:!!m.version,latest:!m.version}[v])??true;
  return [m.name,i.author,id,...(i.tags||[])].join(' ').toLowerCase().includes(t)})}
function mSorted(list){const r=mSorted0(list);return S.mf.rev?[...r].reverse():r}
function mSorted0(list){const k=S.mf.sort;if(k==='order')return list;const c=[...list],users=id=>S.mods.filter(x=>depIds(x.modId).includes(id)).length;
 if(k==='name')c.sort((a,b)=>a.name.localeCompare(b.name));else if(k==='size')c.sort((a,b)=>(minfo(b.modId).size||0)-(minfo(a.modId).size||0));
 else if(k==='updated')c.sort((a,b)=>String(minfo(b.modId).updated||'').localeCompare(String(minfo(a.modId).updated||'')));
 else if(k==='added')c.sort((a,b)=>addedAt(b.modId).localeCompare(addedAt(a.modId)));
 else if(k==='deps')c.sort((a,b)=>users(b.modId)-users(a.modId));return c}
function mFilterBar(shown,sv,iss,canDrag){const f=S.mf,names=modNames(),opts=(sel,lab)=>`<option value="">${lab}: any mod</option>`+Object.entries(names).sort((a,b)=>a[1].localeCompare(b[1])).map(([id,n])=>`<option value="${id}" ${sel===id?'selected':''}>${lab}: ${esc(n)}</option>`).join('');
 const active=f.st!=='all'||f.dep||f.needs||f.by||S.mq.trim()||f.sort!=='order'||f.rev;
 const DIRL={order:['Top loads first','Bottom first'],name:['A to Z','Z to A'],size:['Largest first','Smallest first'],updated:['Newest first','Oldest first'],added:['Newest first','Oldest first'],deps:['Most needed first','Least needed first']}[f.sort],dl=DIRL[f.rev?1:0];
 const help=(canDrag?'Drag rows to change load order. Top loads first.':'Sorted view: set Sort to Load order (top first) to drag rows.')+' Turned-off mods are kept by the panel, not in the config. Search also understands needs:x, by:x, author:x, tag:x, is:on/off/pinned.';
 return `<div class="mfb"><div class="mfr"><label class="srch">${ic('search',15)}<input class="in" id="mq" data-in="mq" placeholder="Search mods, or needs:x  by:x  author:x" value="${esc(S.mq)}" aria-label="Search installed mods"></label>
  <label class="mfl mfc2"><select class="in" data-ch="mfNeeds" aria-label="Show mods that need this mod">${opts(f.needs,'Needs')}</select></label>
  <label class="mfl mfc2"><select class="in" data-ch="mfBy" aria-label="Show mods that this mod needs">${opts(f.by,'Needed by')}</select></label>
  <label class="mfc" title="Also count mods needed through other mods"><input type="checkbox" data-ch="mfDeep" ${f.deep?'checked':''}>Indirect</label>
  <span class="mfg"><label class="mfl"><span>Sort</span><select class="in" data-ch="mfSort" aria-label="Sort">${[['order','Load order'],['name','Name'],['size','Size'],['added','Date added'],['updated','Recently updated'],['deps','Most needed']].map(([k,l])=>`<option value="${k}" ${f.sort===k?'selected':''}>${l}</option>`).join('')}</select></label><button class="btn sm ico sdir" data-a="mfDir" title="${dl} (click to reverse)" aria-label="Sort direction: ${dl}. Click to reverse">${ic(f.rev?'sortup':'sortdown',16)}</button></span>
  <span class="grow"></span><span class="dim sm nowrap">${shown} of ${S.mods.length}</span>${active?(()=>{const n=[f.st!=='all',!!f.dep,!!f.needs,!!f.by,!!S.mq.trim(),f.sort!=='order'||f.rev].filter(Boolean).length;return `<button class="btn sm mfclr" data-a="mfClear" title="Show every mod again: resets the search, filters and sort">${ic('x',14)}Clear ${n} filter${n>1?'s':''}</button>`})():''}<span class="hint" tabindex="0" title="${esc(help)}" aria-label="${esc(help)}">${ic('info',16)}</span></div>
 <div class="seg mseg" role="group" aria-label="Show">${MST.map(([k,l,tip])=>{const n=S.mods.filter(m=>modMatch(m,sv,iss,{st:k,dep:f.dep},'')).length;return k!=='all'&&!n&&f.st!==k?'':`<button class="${f.st===k?'on':''}" data-a="mfSt" data-v="${k}" aria-pressed="${f.st===k}" title="${esc(tip)}">${l}<span class="n">${n}</span></button>`}).join('')}</div><div class="row g8 mdrow"><span class="dim sm">Dependencies</span><div class="seg mseg" role="group" aria-label="Dependencies">${MSTD.map(([k,l,tip])=>{const n=S.mods.filter(m=>modMatch(m,sv,iss,{st:f.st,dep:k},'')).length;return k&&!n&&f.dep!==k?'':`<button class="${(f.dep||'')===k?'on':''}" data-a="mfDep" data-v="${k}" aria-pressed="${(f.dep||'')===k}" title="${esc(tip)}">${l}<span class="n">${n}</span></button>`}).join('')}</div></div></div>`}
function mInst(){const iss=issues(),sv={};S.saved.forEach(m=>sv[m.modId]=m);const list=mSorted(S.mods.filter(m=>modMatch(m,sv,iss))),canDrag=S.mf.sort==='order'&&!S.mf.rev;
 const issShown=iss.length>3&&!S.issOpen?iss.slice(0,2):iss;
 return `${iss.length?`<div class="issues">${issShown.map(i=>`<div class="issue ${i.k}">${ic(i.k==='bad'?'alert':'info',18)}<span>${esc(i.x)}</span>${i.b?`<button class="btn sm" data-a="${i.a}" data-v="${esc(i.v)}">${i.b}</button>`:''}</div>`).join('')}${iss.length>3?`<div class="row g8 issmore"><button class="btn sm gh" data-a="issToggle">${ic(S.issOpen?'up':'down',14)}${S.issOpen?'Show fewer':'Show '+(iss.length-2)+' more problems'}</button>${iss.filter(i=>i.a==='addDep').length>1?`<button class="btn sm" data-a="addAllDeps">${ic('plus',14)}Add all ${iss.filter(i=>i.a==='addDep').length} missing mods</button>`:''}</div>`:''}</div>`:''}
 ${mFilterBar(list.length,sv,iss,canDrag)}
 <div class="card flush" id="mlist">${list.map(m=>{const i=minfo(m.modId),o=sv[m.modId],ch=!o||o.on!==m.on||(o.version||'')!==(m.version||''),newer=m.version&&i.version&&i.version!==m.version;
  return `<div class="mrow ${m.on?'':'off'}" draggable="${canDrag}" data-mid="${m.modId}"><span class="grip" title="${canDrag?'Drag to reorder':'Sorted view: set Sort to Load order to drag'}" style="${canDrag?'':'opacity:.25'}">${ic('grip',16)}</span>
  <button class="sw" role="switch" aria-checked="${m.on}" aria-label="${esc(m.name)} on" data-a="modTog" data-v="${m.modId}"></button>
  ${thumb({...i,modId:m.modId})}
  <div class="mcell"><button class="mname" data-a="openMod" data-v="${m.modId}"><b>${esc(m.name)}${ch?'<span class="chg" title="Changed, not applied yet"></span>':''}</b><span class="dim sm">${esc(i.author||'')}${i.size?' · '+size(i.size):''}${(()=>{const t=addedTxt(m.modId);return t?` · <span title="${esc(t[1])}">${esc(t[0])}</span>`:''})()}</span></button>${(i.deps||[]).length?`<div class="mdeps sm dim" title="Needs ${esc(i.deps.map(d=>d.name).join(', '))}">needs ${i.deps.slice(0,3).map(d=>`<a href="#" class="mdl" data-a="modDet" data-v="${d.id}" title="Open ${esc(d.name)} in the Workshop details">${esc(d.name)}</a>`).join(', ')}${i.deps.length>3?` <a href="#" data-a="openMod" data-v="${m.modId}">+${i.deps.length-3} more</a>`:''}</div>`:''}${(()=>{const u=S.mods.filter(x=>x.modId!==m.modId&&depIds(x.modId).includes(m.modId));return u.length?`<div class="mdeps sm dim" title="Needed by ${esc(u.map(x=>x.name).join(', '))}">needed by ${u.slice(0,3).map(x=>`<a href="#" class="mdl" data-a="modDet" data-v="${x.modId}" title="Open ${esc(x.name)} in the Workshop details">${esc(x.name)}</a>`).join(', ')}${u.length>3?` <a href="#" data-a="mfByGo" data-v="${m.modId}" title="Show all ${u.length} mods that need ${esc(m.name)}">+${u.length-3} more</a>`:''}</div>`:''})()}</div>
  <div class="mver">${m.version?`<span class="chip" title="Pinned to this version">${ic('pin',12)}${esc(m.version)}</span>`:`<span class="chip" title="Always downloads the newest version at restart">Latest${i.version?' · '+esc(i.version):''}</span>`}${newer?`<button class="chip rose" data-a="modUpd" data-v="${m.modId}">${ic('download',12)}${esc(i.version)}</button>`:''}</div>
  <div class="row g4">${heart(m.modId)}<button class="btn sm ico gh" data-a="wsOpen" data-v="${m.modId}" title="Open on the Workshop" aria-label="Open ${esc(m.name)} on the Workshop">${ic('ext',16)}</button><button class="btn sm ico gh" data-a="modMove" data-v="${m.modId}" data-d="-1" aria-label="Move ${esc(m.name)} up">${ic('up',16)}</button><button class="btn sm ico gh" data-a="modMove" data-v="${m.modId}" data-d="1" aria-label="Move ${esc(m.name)} down">${ic('down',16)}</button><button class="btn sm ico gh" data-a="modMenu" data-v="${m.modId}" aria-label="More for ${esc(m.name)}">${ic('more',16)}</button></div></div>`}).join('')||`<div class="empty">No mods match these filters. <button class="btn sm" data-a="mfClear">Clear filters</button></div>`}</div>`}
const WS_SORTS=[['popularity','Most popular'],['newest','Newest'],['subscribers','Most subscribers'],['version_size','Smallest size']];
function mWs(){return `<div class="tb"><label class="srch" style="max-width:560px">${ic('search',16)}<input class="in" id="wq" data-in="wq" placeholder="Search the Arma Reforger Workshop" value="${esc(S.wq)}" aria-label="Search the Workshop"></label><label class="mfl"><span>Sort</span><select class="in" data-ch="wsSort" aria-label="Sort Workshop results">${WS_SORTS.map(([k,l])=>`<option value="${k}" ${S.wsSort===k?'selected':''}>${l}</option>`).join('')}</select></label><span class="dim sm">${S.ws?num(S.ws.count)+' results':''}</span></div><div class="wsg" id="wsg">${wsCards()}</div><div id="wspg">${wsPager()}</div>`}
function wsCards(){if(!S.ws)return `<div class="loading">${ic('restart',16,'spin')}Searching…</div>`;const ids=new Set(S.mods.map(m=>m.modId));
 return S.ws.rows.length?S.ws.rows.map(c=>{const[a,b,g]=modCol(c.id);return `<div class="wsc" role="button" tabindex="0" data-a="openMod" data-v="${c.id}"><div class="art" style="--a:${a};--b:${b}">${ic(g,44)}${c.thumb?`<img src="${esc(c.thumb)}" alt="" loading="lazy" onerror="this.remove()">`:''}</div><div class="wsb"><b>${esc(c.name)}</b><span class="dim sm">${esc(c.author)}${c.tags.length?' · '+esc(c.tags.slice(0,2).join(', ').toLowerCase()):''}</span><span class="mut sm">${esc(c.summary).slice(0,140)}</span><div class="wsf"><span class="sm mut wst">${ic('star',13)} ${c.rating}% · ${num(c.subs)} subs · ${size(c.size)}</span><span class="row g4 wsa">${heart(c.id)}<button class="btn sm ico gh" data-a="wsOpen" data-v="${c.id}" title="Open on the Workshop" aria-label="Open ${esc(c.name)} on the Workshop">${ic('ext',15)}</button>${ids.has(c.id)?'<span class="chip ok">'+ic('check',12)+'Added</span>':'<span class="chip rose">'+ic('plus',12)+'Add</span>'}</span></div></div></div>`}).join(''):`<div class="empty">Nothing found.</div>`}
const WS_PER=16;
const wsPages=()=>S.ws?Math.max(1,Math.ceil((S.ws.count||0)/WS_PER)):1;
function wsPager(){if(!S.ws||wsPages()<2)return '';const n=wsPages(),p=S.ws.page||1;const want=new Set([1,n,p-2,p-1,p,p+1,p+2].filter(x=>x>=1&&x<=n));const list=[...want].sort((a,b)=>a-b);let out='',prev=0;
 for(const x of list){if(x-prev>1)out+='<span class="dim wsdots">…</span>';out+=`<button class="btn sm ${x===p?'pri':'gh'}" data-a="wsPage" data-v="${x}" ${x===p?'aria-current="page"':''} aria-label="Page ${x}">${num(x)}</button>`;prev=x}
 return `<nav class="wspg" aria-label="Workshop pages"><button class="btn sm" data-a="wsPage" data-v="${p-1}" ${p<=1?'disabled':''}>${ic('left',15)}Previous</button><div class="row g4 wrap wsnums">${out}</div><button class="btn sm" data-a="wsPage" data-v="${p+1}" ${p>=n?'disabled':''}>Next${ic('right',15)}</button>
 <label class="row g8 sm dim wsjump">Page<input class="in" type="number" min="1" max="${n}" value="${p}" data-ch="wsJump" aria-label="Go to page"><span>of ${num(n)}</span></label></nav>`}
function wsShow(){if($('#wsg'))$('#wsg').innerHTML=wsCards();if($('#wspg'))$('#wspg').innerHTML=wsPager();const c=$('#mbody .tb .dim');if(c)c.textContent=S.ws?`${num(S.ws.count)} results · page ${num(S.ws.page||1)} of ${num(wsPages())}`:''}
async function wsLoad(q,page){S.wsReq=(S.wsReq||0)+1;const me=S.wsReq;const g=$('#wsg');if(g&&S.ws)g.classList.add('wsbusy');
 const r=await call('workshop_search',q,page,S.wsSort);if(me!==S.wsReq)return;if(g)g.classList.remove('wsbusy');if(r.ok){S.ws={...r,page};wsShow()}}
const wsSearch=debounce(q=>wsLoad(q,1),450);
function wsGo(page){const n=wsPages();page=Math.min(n,Math.max(1,page|0));if(!S.ws||page===(S.ws.page||1))return;wsLoad(S.wq||'',page);const t=$('#wq');if(t)t.closest('.tb').scrollIntoView({block:'start',behavior:'smooth'})}
function mPre(){const cur=JSON.stringify(S.mods.filter(m=>m.on).map(m=>m.modId));return `<div class="tb"><span class="mut">A preset is a saved mod list, shared with the team. Loading one makes a draft you check before applying.</span><div class="grow"></div><button class="btn" data-a="savePreset">${ic('plus',16)}Save current as preset</button></div>
 ${S.presets.length?`<div class="pset">${S.presets.map((p,pi)=>{const ids=new Set(p.mods.filter(m=>m.on!==false).map(m=>m.modId)),cids=new Set(S.mods.filter(m=>m.on).map(m=>m.modId));const add=[...ids].filter(i=>!cids.has(i)).length,rem=[...cids].filter(i=>!ids.has(i)).length;const same=JSON.stringify(p.mods.filter(m=>m.on!==false).map(m=>m.modId))===cur;
  return `<section class="card" style="display:flex;flex-direction:column;gap:12px"><div class="row between g8"><h2>${esc(p.name)}</h2>${same?'<span class="chip ok">In use</span>':''}</div><div class="mut sm">Saved by ${esc(p.by||'?')}${p.at?' · '+esc(ago(p.at)):''}</div>
   <div class="row g6 wrap">${p.mods.slice(0,8).map(m=>thumb({...minfo(m.modId),modId:m.modId},28,7)).join('')}${p.mods.length>8?`<span class="chip">+${p.mods.length-8}</span>`:''}</div>
   <div class="sm mut">${ids.size} mods${same?'':` · <span style="color:var(--ok)">+${add}</span> <span style="color:var(--rose2)">−${rem}</span> vs now`}</div>
   <div class="row g8" style="margin-top:auto"><button class="btn sm ${same?'':'pri'}" data-a="loadPreset" data-v="${pi}" ${same?'disabled':''}>Load as draft</button><button class="btn sm gh" data-a="delPreset" data-v="${pi}">${ic('trash',14)}Delete</button></div></section>`}).join('')}</div>`:'<div class="card empty">No presets yet. Save the current list to start.</div>'}`}
function pbar(){const d=modDiff();if(!d.length)return '';const dl=d.reduce((a,x)=>a+(x.b||0),0);return `<div class="pbar" role="region" aria-label="Unsaved mod changes"><span class="pdot"></span><div class="grow"><b>${d.length} change${d.length>1?'s':''} not applied yet</b><div class="mut sm">${esc(d.slice(0,3).map(x=>x.x).join(' · '))}${d.length>3?' · and more':''}${dl?` · about ${size(dl)} to download`:''}</div></div><button class="btn gh" data-a="discardMods">${ic('undo',16)}Discard</button><button class="btn pri" data-a="reviewMods">Review and apply</button></div>`}
function refreshMods(){buildAlerts();if(S.view!=='mods'||!$('#mbody')){paint();return}keep(()=>{$('#mbody').innerHTML=mBody();$('#pbarw').innerHTML=pbar();$('#mstats').innerHTML=mStats();sbMark()});paint();toastPlace()}
const setMod=(id,f)=>{S.mods=S.mods.map(m=>m.modId===id?{...m,...f}:m);refreshMods()};
async function addMod(id,name){if(S.mods.find(m=>m.modId===id)){setMod(id,{on:true});return}let i=S.info[id];if(!i){const r=await call('workshop_mod',id);if(!r.ok)return;i=S.info[id]=r.mod}
 const miss=(i.deps||[]).filter(d=>!S.mods.find(m=>m.modId===d.id));miss.forEach(d=>S.mods.push({modId:d.id,name:d.name,version:'',on:true}));S.mods.push({modId:id,name:name||i.name,version:'',on:true});
 if(miss.length)call('workshop_mod',miss[0].id).then(()=>{});toast(`${i.name} added to the draft${miss.length?' with '+miss.map(d=>d.name).join(', '):''}`,{undo:()=>{S.mods=S.mods.filter(m=>m.modId!==id&&!miss.find(d=>d.id===m.modId));refreshMods()}});refreshMods()}
async function openMod(id){let i=S.info[id];drawer(`<div class="loading">${ic('restart',16,'spin')}Loading from the Workshop…</div>`);if(!i||!i.images){const r=await call('workshop_mod',id);if(!r.ok){closeDrawer();return}i=S.info[id]=r.mod}
 const m=S.mods.find(x=>x.modId===id);const req=S.mods.filter(x=>(minfo(x.modId).deps||[]).some(d=>d.id===id));const[a,b]=modCol(id);
 drawer(`<header class="dh artd mdh" style="--a:${a};--b:${b}">${i.thumb?`<img class="bgimg" src="${esc(i.thumb)}" alt="">`:''}${thumb({...i},46,11)}<div class="grow"><h2>${esc(i.name)}</h2><div style="opacity:.85" class="sm">${esc(i.author)} · ${ic('star',12)} ${i.rating}% · ${num(i.subs)} subscribers</div></div><div class="dhb">${heart(id,'btn ico')}<button class="btn dfull" data-a="modFull" data-v="${id}" title="Open the wide view with full description and all images">${ic('expand',15)}<span>Full view</span></button><button class="btn ico" data-a="closeDrawer" title="Close" aria-label="Close">${ic('x',16)}</button></div></header>
 <div class="bdy cmp">${(i.images||[]).length?`<div class="gstrip">${i.images.slice(0,6).map((g,k)=>`<button class="gth" data-a="lbOpen" data-v="${id}" data-i="${k}" aria-label="View image ${k+1}"><img src="${esc(g.thumb)}" alt="" loading="lazy"></button>`).join('')}${i.images.length>6?`<button class="gth more" data-a="modFull" data-v="${id}">+${i.images.length-6}</button>`:''}</div>`:''}
  <div class="desc clamp${descOf(i).length<350?' short':''}">${linkify(descOf(i))}</div><button class="btn sm gh more" data-a="modFull" data-v="${id}">${ic('expand',14)}Read more · ${(i.images||[]).length} images</button>
  <div class="facts"><div><span>Size</span><b>${size(i.size)}</b></div><div><span>Latest</span><b class="mono">${esc(i.version)}</b></div><div><span>Updated</span><b>${esc(ago(i.updated))}</b></div><div><span>Game</span><b class="mono">${esc(i.game_version||'—')}</b></div></div>
  ${isMod()?`<div class="fld"><label>Script cost</label><div class="mcost" data-mc="${id}"></div></div>`:''}
  <div class="idrow"><span class="dim">Workshop ID</span><code>${esc(id)}</code><button class="btn sm ico gh" data-a="copy" data-v="${esc(id)}" title="Copy Workshop ID" aria-label="Copy Workshop ID">${ic('copy',14)}</button></div>
  ${m?`<div class="fld"><label>Version</label><ul class="plain vers"><li class="${!m.version?'cur':''}"><input type="radio" name="mv" id="mv-latest" data-ch="modVer" data-v="${id}" value="" ${!m.version?'checked':''}><label for="mv-latest" class="grow"><b>Always the newest</b> <span class="dim sm">· downloads updates at each restart</span></label></li>${(i.versions||[]).slice(0,8).map(v=>`<li class="${m.version===v.version?'cur':''}"><input type="radio" name="mv" id="mv-${esc(v.version)}" data-ch="modVer" data-v="${id}" value="${esc(v.version)}" ${m.version===v.version?'checked':''}><label for="mv-${esc(v.version)}" class="grow"><b class="mono">${esc(v.version)}</b> <span class="dim sm">· ${esc(ago(v.date))}</span></label>${v.version===i.version?'<span class="chip ok">Latest</span>':''}</li>`).join('')}</ul><div class="help">Picking a number pins the mod to it.</div></div>`:''}
  <div class="fld"><label>Needs</label>${(i.deps||[]).length?`<ul class="plain deps">${i.deps.map(d=>{const dm=S.mods.find(x=>x.modId===d.id);return `<li>${thumb({...minfo(d.id),modId:d.id},28,7)}<span class="grow">${esc(d.name)}</span>${dm?dm.on?'<span class="chip ok">On</span>':'<span class="chip bad">Off</span>':'<span class="chip warn">Added with it</span>'}</li>`}).join('')}</ul>`:'<div class="dim sm">Nothing. Works on its own.</div>'}</div>
  ${req.length?`<div class="fld"><label>Needed by</label><div class="chips">${req.map(r=>`<span class="chip">${esc(r.name)}</span>`).join('')}</div></div>`:''}
  ${(i.scenarios||[]).length?`<div class="fld"><label>Scenarios it adds</label><div class="chips">${i.scenarios.map(s=>`<span class="chip dusk">${ic('map',12)}${esc(s.name)}</span>`).join('')}</div></div>`:''}
 </div>
 <footer><button class="btn gh" data-a="wsOpen" data-v="${id}">${ic('ext',16)}Open in browser</button>${m?`<div class="grow"></div><button class="btn dan" data-a="modDel" data-v="${id}">${ic('trash',16)}Remove</button>`:`<span class="mut sm grow">${(i.deps||[]).filter(d=>!S.mods.find(x=>x.modId===d.id)).length?'Also adds '+esc(i.deps.filter(d=>!S.mods.find(x=>x.modId===d.id)).map(d=>d.name).join(', ')):'No extra mods needed'}</span><button class="btn pri" data-a="addMod" data-v="${id}">${ic('plus',16)}Add to server</button>`}</footer>`);mcLoad(id)}
const descOf=i=>{const s=(i.summary||'').trim(),d=(i.description||'').trim();return d&&d!==s?(s&&!d.startsWith(s.slice(0,40))?s+'\n\n':'')+d:s||'No description.'};
const linkify=t=>esc(t).replace(/https?:\/\/[^\s<>"')\]]+/g,u=>`<a href="#" data-a="openLink" data-v="${u}">${u}</a>`);
async function modFull(id){closeDrawer();let i=S.info[id];if(!i||!i.images){const r=await call('workshop_mod',id);if(!r.ok)return;i=S.info[id]=r.mod}S.full=id;modal(fullH(id),'mxl');mcLoad(id);const sc=$('.mxl .mxb');if(sc)sc.scrollTop=0}
function fullH(id){const i=S.info[id],m=S.mods&&S.mods.find(x=>x.modId===id),req=(S.mods||[]).filter(x=>(minfo(x.modId).deps||[]).some(d=>d.id===id)),imgs=i.images||[],hero=imgs[0],[a,b]=modCol(id);
 const st=m?(m.on?'<span class="chip ok">'+ic('check',12)+'On this server</span>':'<span class="chip">Turned off</span>'):'';
 return `<div class="mxhero" style="--a:${a};--b:${b}">${hero?`<img src="${esc(hero.full)}" alt="">`:''}<div class="mxhin"><div class="row g8 wrap">${st}${(i.tags||[]).slice(0,6).map(t=>`<span class="chip">${esc(t)}</span>`).join('')}${i.obsolete?'<span class="chip bad">Obsolete</span>':''}</div>
   <h2 class="mxt">${esc(i.name)}</h2><div class="mxs">by <b>${esc(i.author)}</b> · ${ic('star',14)} ${i.rating}% (${num(i.ratings)} ratings) · ${num(i.subs)} subscribers · ${size(i.size)}</div>
   <div class="row g8 wrap" style="margin-top:14px">${m?`<button class="btn dan" data-a="modDel" data-v="${id}">${ic('trash',16)}Remove from server</button>${m.on?'':`<button class="btn pri" data-a="modOnFull" data-v="${id}">Turn on</button>`}`:`<button class="btn pri" data-a="addModFull" data-v="${id}">${ic('plus',16)}Add to server</button>`}${heart(id,'btn','Save')}<button class="btn" data-a="wsOpen" data-v="${id}">${ic('ext',16)}Open in browser</button><button class="btn" data-a="copy" data-v="${id}">${ic('copy',16)}Copy ID</button></div></div>
   <button class="btn ico mxx" data-a="closeModal" aria-label="Close">${ic('x')}</button></div>
 <div class="mxb"><div class="mxmain">
  ${imgs.length?`<section><h3>Images <span class="dim">${imgs.length}</span></h3><div class="gal">${imgs.map((g,k)=>`<button class="gi ${k===0&&imgs.length>2?'big':''}" data-a="lbOpen" data-v="${id}" data-i="${k}" aria-label="View image ${k+1} of ${imgs.length}"><img src="${esc(g.thumb)}" alt="" loading="lazy"></button>`).join('')}</div></section>`:''}
  <section><h3>Description</h3><div class="desc">${linkify(descOf(i))}</div></section>
  ${i.license_text?`<section><details class="lic"><summary>${ic('info',15)}License: ${esc(i.license||'Custom')}</summary><div class="desc sm">${linkify(i.license_text)}</div></details></section>`:''}
 </div><aside class="mxside">
  <div class="card mxcard"><h3>Details</h3><dl class="kv2"><dt>Latest version</dt><dd class="mono">${esc(i.version||'—')}</dd><dt>Size</dt><dd>${size(i.size)}</dd><dt>Updated</dt><dd>${esc(ago(i.updated))}</dd><dt>First released</dt><dd>${i.created?esc(dshort(new Date(i.created))+' '+new Date(i.created).getFullYear()):'—'}</dd><dt>Built for game</dt><dd class="mono">${esc(i.game_version||'—')}</dd><dt>License</dt><dd>${esc(i.license||'—')}</dd>${(i.contributors||[]).length?`<dt>Contributors</dt><dd>${i.contributors.map(esc).join(', ')}</dd>`:''}${m&&addedTxt(id)?`<dt>Added to this server</dt><dd>${esc(addedTxt(id)[1])}</dd>`:''}<dt>Workshop ID</dt><dd class="mono sm">${esc(id)}</dd></dl></div>
  ${m?`<div class="card mxcard"><h3>Version on this server</h3><ul class="plain vers"><li class="${!m.version?'cur':''}"><input type="radio" name="fv" id="fv-latest" data-ch="modVer" data-v="${id}" value="" ${!m.version?'checked':''}><label for="fv-latest" class="grow"><b>Always the newest</b></label></li>${(i.versions||[]).slice(0,10).map(v=>`<li class="${m.version===v.version?'cur':''}"><input type="radio" name="fv" id="fv-${esc(v.version)}" data-ch="modVer" data-v="${id}" value="${esc(v.version)}" ${m.version===v.version?'checked':''}><label for="fv-${esc(v.version)}" class="grow"><b class="mono">${esc(v.version)}</b> <span class="dim sm">· ${esc(ago(v.date))}${v.size?' · '+size(v.size):''}</span></label>${v.version===i.version?'<span class="chip ok">Latest</span>':''}</li>`).join('')}</ul><div class="help">Picking a number pins the mod to it. Changes are a draft until you apply them.</div></div>`
   :`<div class="card mxcard"><h3>Versions</h3><ul class="plain vlist">${(i.versions||[]).slice(0,8).map(v=>`<li><b class="mono">${esc(v.version)}</b><span class="dim sm">${esc(ago(v.date))}${v.size?' · '+size(v.size):''}</span></li>`).join('')}</ul></div>`}
  ${isMod()?`<div class="card mxcard"><h3>Script cost</h3><div class="mcost" data-mc="${id}"></div></div>`:''}
  <div class="card mxcard"><h3>Needs</h3>${(i.deps||[]).length?`<ul class="plain deps">${i.deps.map(d=>{const dm=(S.mods||[]).find(x=>x.modId===d.id);return `<li><button class="dlink" data-a="modFullGo" data-v="${d.id}">${thumb({...minfo(d.id),modId:d.id},28,7)}<span class="grow">${esc(d.name)}</span></button>${dm?dm.on?'<span class="chip ok">On</span>':'<span class="chip bad">Off</span>':m?'<span class="chip warn">Missing</span>':'<span class="chip">Added with it</span>'}</li>`}).join('')}</ul>`:'<div class="dim sm">Nothing. Works on its own.</div>'}</div>
  ${req.length?`<div class="card mxcard"><h3>Needed by</h3><div class="chips">${req.map(r=>`<button class="chip" data-a="modFullGo" data-v="${r.modId}">${esc(r.name)}</button>`).join('')}</div></div>`:''}
  ${(i.scenarios||[]).length?`<div class="card mxcard"><h3>Scenarios it adds</h3><div class="chips">${i.scenarios.map(x=>`<span class="chip dusk">${ic('map',12)}${esc(x.name)}</span>`).join('')}</div></div>`:''}
 </aside></div>`}
function lbShow(){const L=S.lb;if(!L)return;let el=$('#lb');if(!el){el=document.createElement('div');el.id='lb';document.body.appendChild(el)}const g=L.imgs[L.i];
 el.innerHTML=`<div class="lbov" data-a="lbBg"><button class="btn ico lbx" data-a="lbClose" aria-label="Close">${ic('x')}</button>${L.imgs.length>1?`<button class="lbnav prev" data-a="lbStep" data-d="-1" aria-label="Previous image">${ic('left',26)}</button><button class="lbnav next" data-a="lbStep" data-d="1" aria-label="Next image">${ic('right',26)}</button>`:''}
  <figure class="lbfig"><img src="${esc(g.full)}" alt="Image ${L.i+1} of ${L.imgs.length}"><figcaption>${L.i+1} / ${L.imgs.length}${g.w?` · ${g.w}×${g.h}`:''}</figcaption></figure>
  <div class="lbstrip">${L.imgs.map((x,k)=>`<button class="${k===L.i?'on':''}" data-a="lbGo" data-i="${k}" aria-label="Image ${k+1}"><img src="${esc(x.thumb)}" alt="" loading="lazy"></button>`).join('')}</div></div>`;
 const on=el.querySelector('.lbstrip .on');on&&on.scrollIntoView({block:'nearest',inline:'center'});const n=L.imgs[(L.i+1)%L.imgs.length];if(n)new Image().src=n.full}
function lbClose(){S.lb=null;const el=$('#lb');if(el)el.remove()}
function reviewMods(){const d=modDiff(),iss=issues().filter(i=>i.k==='bad');
 modal(`<header><span class="mi rose">${ic('package',20)}</span><div><h2>Apply mod changes</h2><div class="mut sm">Writes server_config.json and keeps a backup you can restore from Files.</div></div></header>
 <div class="bdy"><ul class="plain dl">${d.map(x=>`<li><span class="dg ${x.t}">${x.s}</span>${esc(x.x)}</li>`).join('')}</ul>
  <div class="checks">${iss.length?iss.map(i=>`<div class="bad">${ic('x',16)}${esc(i.x)}</div>`).join(''):`<div class="ok">${ic('check',16)}Every mod has what it needs</div>`}<div class="ok">${ic('check',16)}Config is checked as valid JSON before it's written</div></div>
  <div class="fld"><label for="mnote">Note for the audit log</label><input class="in" id="mnote" placeholder="e.g. Weekend event mods"></div>
  <div class="fld"><label>When</label>
   <label class="radio"><input type="radio" name="when" value="later" checked><span><b>At the next restart</b><span class="dim sm">Saved now; loads whenever the server next restarts</span></span></label>
   ${S.me.can_control?`<label class="radio"><input type="radio" name="when" value="now"><span><b>Restart now</b><span class="dim sm"><span data-live="players"></span> players are disconnected straight away</span></span></label>`:''}</div></div>
 <footer><button class="btn gh" data-a="closeModal">Back</button><button class="btn pri" data-a="applyMods" ${iss.length?'disabled title="Fix the problems first"':''}>Apply changes</button></footer>`,'wide');paint()}

/* ================= CONFIG ================= */
const CF2={name:'game.name',password:'game.password',maxPlayers:'game.maxPlayers',visible:'game.visible',crossPlatform:'game.crossPlatform',scenario:'game.scenarioId',viewDist:'game.gameProperties.serverMaxViewDistance',netDist:'game.gameProperties.networkViewDistance',noThird:'game.gameProperties.disableThirdPerson',fastVal:'game.gameProperties.fastValidation',battleye:'game.gameProperties.battlEye',lobbySync:'operating.lobbyPlayerSynchronise',saveTime:'operating.playerSaveTime',aiLimit:'operating.aiLimit',platforms:'game.supportedPlatforms',admins:'game.admins',grass:'game.gameProperties.serverMinGrassDistance',vonUi:'game.gameProperties.VONDisableUI',vonDirect:'game.gameProperties.VONDisableDirectSpeechUI',vonCross:'game.gameProperties.VONCanTransmitCrossFaction',autoSave:'game.gameProperties.persistence.autoSaveInterval',queue:'operating.joinQueue.maxSize',slotRes:'operating.slotReservationTimeout',keepUp:'operating.disableServerShutdown',navmesh:'operating.disableNavmeshStreaming',modsReq:'game.modsRequiredByDefault'};
async function loadCfg(){const r=await call('config_form');if(!r.ok){if(S.view==='config')$('#main').innerHTML=`<div class="card empty">${esc(r.error)}</div>`;return}S.cfg=r;S.cfgVals=JSON.parse(JSON.stringify(r.values));if(S.view==='config')render()}
const cv=k=>S.cfgVals[CF2[k]];const cs=k=>S.cfg.values[CF2[k]];
const cfgKeys=()=>S.cfg?Object.keys(CF2).filter(k=>JSON.stringify(cv(k)??null)!==JSON.stringify(cs(k)??null)):[];
const cg=k=>cfgKeys().includes(k)?'cg':'';
const fT=(k,l,h='',o={})=>`<div class="fld ${cg(k)}" data-k="${k}"><label for="cf-${k}">${l}<span class="cd"></span></label><input class="in" id="cf-${k}" data-in="cf" data-k="${k}" ${o.type?`type="${o.type}" min="${o.min}" max="${o.max}"`:''} value="${esc(cv(k)??'')}" placeholder="${o.ph||''}">${h?`<div class="help">${h}</div>`:''}</div>`;
const fS=(k,l,h)=>`<div class="fsw ${cg(k)}" data-k="${k}"><div><div class="fl">${l}<span class="cd"></span></div><div class="help">${h}</div></div><button class="sw" role="switch" aria-checked="${!!cv(k)}" aria-label="${l}" data-a="cfSw" data-k="${k}"></button></div>`;
const fR=(k,l,min,max,st,h)=>`<div class="fld ${cg(k)}" data-k="${k}"><div class="row between"><label for="cf-${k}">${l}<span class="cd"></span></label><b class="mono" id="rv-${k}">${cv(k)??'—'} m</b></div><input type="range" id="cf-${k}" min="${min}" max="${max}" step="${st}" value="${cv(k)??min}" data-in="cfr" data-k="${k}"><div class="help">${h}</div></div>`;
function vConfig(){return `
 <div class="ph"><div class="grow"><h1>Server config</h1><div class="sub row wrap g8"><span class="mono">server_config.json</span><span class="dim sm">Saving locks the file for a moment, keeps a backup and writes it. Changes apply at the next restart.</span></div></div>
  <div class="row wrap g8"><button class="btn" data-a="cfgJson">${ic('file',16)}Edit as JSON</button><button class="btn" data-a="cfgHist">${ic('history',16)}Backups</button></div></div>
 ${!S.cfg?`<div class="loading">${ic('restart',16,'spin')}Reading the config…</div>`:cfgForm()}
 <div id="cbarw">${cbar()}</div>`}
function scenOptions(){const list=[];const seen=new Set();(S.mods||[]).filter(m=>m.on).forEach(m=>(minfo(m.modId).scenarios||[]).forEach(s=>{if(s.id&&!seen.has(s.id)){seen.add(s.id);list.push([s.id,s.name,m.name])}}));const cur=cv('scenario');if(cur&&!seen.has(cur))list.unshift([cur,cur.replace(/^\{[^}]+\}/,''),'current']);return list}
function cfgForm(){const plats=cv('platforms')||[];return `<div class="cfgg">
 <section class="card sec"><h2>${ic('server',18)}Server listing</h2>
  ${fT('name','Server name','Shown in the server browser.')}
  <div class="two">${fT('maxPlayers','Max players','1 to 128.',{type:'number',min:1,max:128})}${fT('password','Join password','Leave empty for a public server.',{ph:'None'})}</div>
  ${fS('visible','Show in the server browser','Off means players join by IP only.')}
  ${fS('crossPlatform','Cross-platform play','Let console players join.')}
  <div class="row wrap g16 sm ${cg('platforms')}" data-k="platforms" style="margin-top:-6px">${[['PLATFORM_PC','PC'],['PLATFORM_XBL','Xbox'],['PLATFORM_PSN','PlayStation']].map(([k,l])=>`<label class="row g8"><input type="checkbox" data-ch="plat" value="${k}" ${plats.includes(k)?'checked':''}>${l}</label>`).join('')}<span class="cd"></span></div>
 </section>
 <section class="card sec"><h2>${ic('map',18)}Scenario & view</h2>
  <div class="fld ${cg('scenario')}" data-k="scenario"><label for="cf-scenario">Scenario<span class="cd"></span></label><select class="in" id="cf-scenario" data-ch="cfs" data-k="scenario">${scenOptions().map(s=>`<option value="${esc(s[0])}" ${cv('scenario')===s[0]?'selected':''}>${esc(s[1])} — ${esc(s[2])}</option>`).join('')}</select><div class="help">${S.mods?'Scenarios from turned-on mods. Base-game scenarios need their ID pasted in the JSON view.':'Loading the mods\' scenarios…'}</div></div>
  ${fR('viewDist','View distance',500,10000,250,'The furthest view distance players may set in their own game (terrain, buildings, trees). It costs the players\' own FPS, not the server. Default 1600 m.')}
  ${fR('netDist','Network view distance',500,5000,250,'How far other players, vehicles and objects are sent to each player. This is what costs server CPU and bandwidth. Things beyond it are not shown, even inside the view distance. Default 1500 m.')}
  ${fR('grass','Minimum grass distance',0,150,10,'Grass every player must draw at least this far, so nobody can turn grass off to spot people. 0 lets players choose; otherwise 50 to 150 m.')}
 </section>
 <section class="card sec"><h2>${ic('key',18)}Access</h2>
  <div class="fld ${cg('admins')}" data-k="admins"><label>In-game admins (no password needed)<span class="cd"></span></label><ul class="plain adm">${(cv('admins')||[]).map(id=>{const n=(S.cfg.admins.find(a=>a.id===id)||{}).name||(S.players.find(p=>p.identity===id)||{}).name||'';return `<li>${av(n||'?',28)}<div class="grow"><b style="font-weight:500">${esc(n||'Unknown name')}</b><div class="dim mono" style="font-size:12.5px">${esc(id)}</div></div><button class="btn sm ico gh" data-a="admRm" data-v="${esc(id)}" aria-label="Remove from admins">${ic('x',15)}</button></li>`}).join('')||'<li class="dim">Nobody yet.</li>'}</ul><button class="btn sm" style="align-self:flex-start" data-a="admAdd">${ic('plus',15)}Add from players online</button><div class="help">These Identity IDs get admin with #login. Team members are added and removed here automatically.</div></div>
  ${[['admin','Admin password',S.cfg.has_password_admin],['rcon','RCON password',S.cfg.has_rcon]].map(([k,l,has])=>`<div class="fld"><label>${l}</label><div class="pw"><input class="in mono" id="pw-${k}" type="password" value="${has?'••••••••••••':''}" readonly aria-label="${l}"><button class="btn ico" data-a="pwEye" data-v="${k}" aria-label="Show password">${ic('eye',17)}</button>${isOwner()?`<button class="btn" data-a="pwRot" data-v="${k}">${ic('restart',16)}New</button>`:''}</div></div>`).join('')}
 </section>
 <section class="card sec"><h2>${ic('sliders',18)}Gameplay & performance</h2>
  ${fS('noThird','First person only','Turns off the third-person camera for everyone.')}
  ${fS('battleye','BattlEye anti-cheat','Leave on for public servers.')}
  ${fS('fastVal','Fast validation','Quicker joins; recommended.')}
  ${fS('lobbySync','Sync lobby players','Keeps the player list in sync before spawning.')}
  <div class="two">${fT('aiLimit','AI limit','-1 means no limit.',{type:'number',min:-1,max:500})}${fT('saveTime','Save players every (s)','How often progress is saved.',{type:'number',min:30,max:3600})}</div>
  ${fT('autoSave','World autosave every (minutes)','0 turns autosave off. Empty uses the game default (10). Only for scenarios that save.',{type:'number',min:0,max:60,ph:'10'})}
  ${fS('navmesh','Keep AI navigation in memory','Smoother, quicker AI movement at the cost of more memory (up to a few hundred MB). Off streams it in as needed.')}
 </section>
 <section class="card sec"><h2>${ic('users',18)}Voice chat</h2>
  ${fS('vonUi','Hide voice chat indicators','Players don\'t see who is talking on screen.')}
  ${fS('vonDirect','Hide direct speech indicators','Hides the on-screen icon for nearby (direct) speech only.')}
  ${fS('vonCross','Talk on other factions\' radios','Off means players can only listen on enemy radio channels.')}
 </section>
 <section class="card sec"><h2>${ic('clock',18)}Joining & uptime</h2>
  <div class="two">${fT('queue','Join queue size','People who can wait in line when the server is full. 0 turns the queue off.',{type:'number',min:0,max:50,ph:'0'})}${fT('slotRes','Hold slot after a disconnect (s)','How long a dropped player\'s slot is kept for them. 5 to 300; game default 60.',{type:'number',min:5,max:300,ph:'60'})}</div>
  ${fS('modsReq','Mods must download to start','On: if any mod can\'t be downloaded from the Workshop, the server won\'t start. Off: that mod is skipped with a warning in the log. A mod\'s own "required" setting in the JSON overrides this.')}
  ${fS('keepUp','Keep running if Bohemia\'s backend drops','The server stays up instead of shutting down when it loses its connection to the backend.')}
 </section>
 <section class="card sec"><h2>${ic('net',18)}Network</h2><div class="ro"><div><span>Game port</span><b>${esc(S.cfg.ports.game||'—')}</b></div><div><span>Query (A2S)</span><b>${esc(S.cfg.ports.a2s||'—')}</b></div><div><span>RCON</span><b>${esc(S.cfg.ports.rcon||'—')}</b></div></div><div class="help">Set by your host.</div></section></div>`}
function cbar(){const k=cfgKeys();if(!k.length)return '';return `<div class="pbar"><span class="pdot"></span><div class="grow"><b>${k.length} unsaved change${k.length>1?'s':''}</b><div class="mut sm">Applies at the next restart.</div></div><button class="btn gh" data-a="cfgDiscard">${ic('undo',16)}Discard</button><button class="btn pri" data-a="cfgReview">Review and save</button></div>`}
function cfgMark(){$$('[data-k]').forEach(el=>{if(/fld|fsw|row/.test(el.className))el.classList.toggle('cg',cfgKeys().includes(el.dataset.k))});$('#cbarw').innerHTML=cbar()}
const cfgVal=k=>({maxPlayers:1,viewDist:1,netDist:1,saveTime:1,aiLimit:1,grass:1,autoSave:1,queue:1,slotRes:1})[k];
function lineDiff(a,b){a=a.split('\n');b=b.split('\n');if(a.length*b.length>4e6)return[['c','(too large to compare)']];const n=a.length,m=b.length,L=Array.from({length:n+1},()=>new Uint16Array(m+1));for(let i=n-1;i>=0;i--)for(let j=m-1;j>=0;j--)L[i][j]=a[i]===b[j]?L[i+1][j+1]+1:Math.max(L[i+1][j],L[i][j+1]);
 const out=[];let i=0,j=0;while(i<n&&j<m){if(a[i]===b[j]){out.push(['c',a[i]]);i++;j++}else if(L[i+1][j]>=L[i][j+1])out.push(['d',a[i++]]);else out.push(['a',b[j++]])}while(i<n)out.push(['d',a[i++]]);while(j<m)out.push(['a',b[j++]]);
 const keep=out.map((x,k)=>x[0]!=='c'||out.slice(Math.max(0,k-2),k+3).some(y=>y[0]!=='c'));const res=[];let gap=false;out.forEach((x,k)=>{if(keep[k]){res.push(x);gap=false}else if(!gap){res.push(['c','…']);gap=true}});return res}
const diffH=d=>`<pre class="diff">${d.map(([k,t])=>`<div class="${k}">${k==='a'?'+ ':k==='d'?'- ':'  '}${esc(t)}</div>`).join('')}</pre>`;
const mask=t=>t.replace(/("(?:password|passwordAdmin)"\s*:\s*")[^"]*(")/gi,'$1(hidden)$2');
/* ================= FILES ================= */
const ROOT='74.63.225.58_2000';
const SRV_CFG=ROOT+'/server_config.json';
const FX=S.fx={path:ROOT,rows:null,tree:{[ROOT]:{open:true,rows:null}},sort:'name',dir:1,q:'',tabs:[],active:-1};
const base=p=>p.split('/').pop();
const parent=p=>p.slice(0,p.lastIndexOf('/'))||ROOT;
const extOf=n=>{const m=/\.([^.\/]+)$/.exec(n);return m?m[1].toLowerCase():''};
const LANG={json:'json',jsonc:'json',c:'csharp',cpp:'cpp',h:'cpp',conf:'cpp',et:'cpp',layout:'cpp',meta:'cpp',ini:'ini',cfg:'ini',properties:'ini',toml:'ini',xml:'xml',yml:'yaml',yaml:'yaml',md:'markdown',sh:'shell',bat:'bat',cmd:'bat',ps1:'powershell',js:'javascript',log:'rlog',txt:'plaintext'};
const LANGNAME={json:'JSON',csharp:'Enforce Script',cpp:'Enfusion config',ini:'INI',xml:'XML',yaml:'YAML',markdown:'Markdown',shell:'Shell',bat:'Batch',powershell:'PowerShell',javascript:'JavaScript',rlog:'Log',plaintext:'Plain text'};
const EXTC={json:'var(--warn)',c:'var(--info)',conf:'var(--dusk)',et:'var(--dusk)',layout:'var(--dusk)',log:'var(--dim)',txt:'var(--dim)',xml:'var(--ok)',cfg:'var(--rose)',ini:'var(--rose)',md:'var(--info)'};
const langOf=n=>LANG[extOf(n)]||'plaintext';
const fileIc=(f,s=16)=>f.dir?`<span class="fic" style="color:var(--warn)">${ic('folder',s)}</span>`:`<span class="fic" style="color:${EXTC[extOf(f.name)]||'var(--mut)'}">${ic('file',s)}</span>`;
const readonlyPath=p=>p===ROOT+'/panel'||p.startsWith(ROOT+'/panel/');
const roTab=t=>!!t.part||readonlyPath(t.path);

/* ---- Monaco ---- */
let MONP=null,ED=null,HOST=null;
function monaco(){if(MONP)return MONP;MONP=new Promise((res,rej)=>{const s=document.createElement('script');s.src='vendor/monaco/vs/loader.js';s.onerror=()=>rej(new Error('Editor files missing'));
 s.onload=()=>{const vs=new URL('vendor/monaco/vs',location.href).href;window.require.config({paths:{vs}});
  window.MonacoEnvironment={getWorkerUrl:()=>URL.createObjectURL(new Blob([`self.MonacoEnvironment={baseUrl:'${vs}/../'};importScripts('${vs}/base/worker/workerMain.js');`],{type:'text/javascript'}))};
  window.require(['vs/editor/editor.main'],()=>{setupMonaco(window.monaco);res(window.monaco)},e=>rej(e))};document.head.appendChild(s)});return MONP}
function setupMonaco(m){
 monTheme(m);
 m.languages.register({id:'rlog'});
 m.languages.setMonarchTokensProvider('rlog',{tokenizer:{root:[[/^\d\d:\d\d:\d\d(\.\d+)?/,'log.time'],[/\(E\).*$/,'log.err'],[/\(W\).*$/,'log.warn'],[/\b(ERROR|Error|error|FATAL|failed|Failed)\b.*$/,'log.err'],[/\b(WARNING|Warning)\b/,'log.warn'],[/\b[A-Z][A-Z_]{2,}\b(?=\s*(\(\w\))?\s*:)/,'log.tag'],[/"[^"]*"/,'string'],[/\b\d+(\.\d+)?\b/,'number']]}});
 m.languages.json.jsonDefaults.setDiagnosticsOptions({validate:true,allowComments:false,trailingCommas:'error'});
 HOST=document.createElement('div');HOST.id='mhost';
 ED=m.editor.create(HOST,{theme:'reforger',automaticLayout:true,fontFamily:"'JetBrains Mono',Consolas,monospace",fontSize:13.5,lineHeight:21,fontLigatures:true,minimap:{enabled:true,renderCharacters:false,scale:1},
  tabSize:2,insertSpaces:true,detectIndentation:true,renderWhitespace:'selection',bracketPairColorization:{enabled:true},guides:{bracketPairs:'active',indentation:true},smoothScrolling:true,cursorBlinking:'smooth',
  cursorSmoothCaretAnimation:'on',scrollBeyondLastLine:false,stickyScroll:{enabled:true},padding:{top:10,bottom:10},fixedOverflowWidgets:true,mouseWheelZoom:true,linkedEditing:true,folding:true,showFoldingControls:'mouseover',
  renderLineHighlight:'all',roundedSelection:true,contextmenu:true,'semanticHighlighting.enabled':false});
 ED.addCommand(m.KeyMod.CtrlCmd|m.KeyCode.KeyS,()=>saveTab());
 ED.addCommand(m.KeyMod.CtrlCmd|m.KeyCode.KeyW,()=>closeTab(FX.active));
 ED.onDidChangeModelContent(()=>{dirtyMarks();stat()});ED.onDidChangeCursorSelection(()=>stat());ED.onDidChangeModel(()=>stat());
 m.editor.onDidChangeMarkers(()=>stat());
}
const curTab=()=>FX.tabs[FX.active]||null;
const isDirty=t=>t&&t.model&&t.model.getAlternativeVersionId()!==t.savedVer;
function dirtyMarks(){FX.tabs.forEach((t,i)=>{const el=$(`.ftab[data-i="${i}"]`);if(el)el.classList.toggle('dirty',!!isDirty(t))});const t=curTab(),b=$('#fxsave');if(b&&t)b.disabled=!isDirty(t)||!!t.locked_by||t.lost}
function stat(){const el=$('#fxstat'),t=curTab();if(!el||!t||!t.model||!ED)return;const p=ED.getPosition()||{lineNumber:1,column:1},sel=ED.getSelection(),selN=sel?t.model.getValueInRange(sel).length:0;
 const mk=window.monaco.editor.getModelMarkers({resource:t.model.uri}),er=mk.filter(x=>x.severity>=8).length,wa=mk.filter(x=>x.severity===4).length,o=t.model.getOptions();
 el.innerHTML=`<span>${er||wa?`<button class="sbtn ${er?'bad':'warn'}" data-a="fxProblems">${ic('alert',13)}${er} error${er===1?'':'s'}${wa?`, ${wa} warning${wa===1?'':'s'}`:''}</button>`:t.lang==='json'?`<span style="color:var(--ok)">${ic('check',13)} Valid JSON</span>`:''}</span><span class="grow"></span>
  <span>Ln ${p.lineNumber}, Col ${p.column}${selN?` (${selN} selected)`:''}</span><span>${o.insertSpaces?'Spaces':'Tabs'}: ${o.tabSize}</span><span>UTF-8</span><span>${LANGNAME[t.lang]||t.lang}</span><span>${size(new Blob([t.model.getValue()]).size)}</span>`}

/* ---- data ---- */
async function fxList(path,quiet){const r=quiet?await api('list_dir',path):await call('list_dir',path);if(!r.ok)return null;FX.tree[path]=Object.assign(FX.tree[path]||{open:false},{rows:r.rows});return r.rows}
async function cd(p){p=p||ROOT;FX.path=p;FX.q='';FX.active=-1;FX.rows=null;let a=p;while(a.length>=ROOT.length){(FX.tree[a]=FX.tree[a]||{rows:null}).open=true;if(a===ROOT)break;a=parent(a)}
 if(S.view==='files')renderFx();FX.rows=await fxList(p);for(let x=p;x!==ROOT;x=parent(x)){const px=parent(x);if(!FX.tree[px].rows)await fxList(px,true)}if(S.view==='files')renderFx()}
async function liveFiles(){if(document.hidden)return;const r=await api('list_dir',FX.path);if(r.ok&&JSON.stringify(r.rows)!==JSON.stringify(FX.rows)){FX.rows=r.rows;FX.tree[FX.path]=Object.assign(FX.tree[FX.path]||{open:true},{rows:r.rows});if(S.view==='files'){const l=$('#fxlist');if(l&&FX.active<0)l.innerHTML=listH();const t=$('#fxtree');if(t)t.innerHTML=treeH(ROOT,0)}}}

/* ---- view ---- */
function vFiles(){return `
 <div class="ph"><div class="grow"><h1>Files</h1><div class="sub row wrap g8"><span class="chip ok"><span class="dot"></span>SFTP</span><span class="dim sm">74.63.225.58:8822 · server key checked on every connect · every save keeps a backup</span></div></div>
  <div class="row wrap g8"><button class="btn" data-a="fxNew" data-v="file">${ic('plus',16)}New file</button><button class="btn" data-a="fxNew" data-v="folder">${ic('folder',16)}New folder</button><button class="btn" data-a="fxUpload">${ic('upload',16)}Upload</button><button class="btn" data-a="fxTrash">${ic('trash',16)}Trash</button></div></div>
 <div class="fx"><aside class="card flush fxside"><div class="fxh">Explorer<button class="btn sm ico gh" data-a="fxCollapse" title="Collapse all" aria-label="Collapse all">${ic('up',15)}</button></div><div class="fxtree" id="fxtree" role="tree">${treeH(ROOT,0)}</div></aside>
 <section class="card flush fxmain" id="fxmain">${mainH()}</section></div>`}
function renderFx(){if(S.view!=='files')return;const m=$('#fxmain');if(!m){render();return}saveVS();m.innerHTML=mainH();const t=$('#fxtree');if(t)t.innerHTML=treeH(ROOT,0);mountEd()}
function treeH(path,d){const n=FX.tree[path];if(!n||!n.open)return '';if(!n.rows)return `<div class="tnode dim" style="--d:${d}">${ic('restart',13,'spin')}Loading…</div>`;
 const act=curTab()?curTab().path:FX.path;
 return n.rows.map(f=>{const p=path+'/'+f.name,open=f.dir&&FX.tree[p]&&FX.tree[p].open,dirty=FX.tabs.some(t=>t.path===p&&isDirty(t)),lk=S.locks.find(l=>l.file===p);
  return `<button class="tnode ${act===p?'on':''}" style="--d:${d}" role="treeitem" ${f.dir?`aria-expanded="${!!open}"`:''} data-a="${f.dir?'fxTree':'fxOpen'}" data-v="${esc(p)}" data-ctx="${esc(p)}" data-dir="${f.dir?1:0}" title="${esc(p)}"><span class="car">${f.dir?ic(open?'down':'right',13):''}</span>${fileIc(f,15)}<span class="tn">${esc(f.name)}</span>${lk?ic('lock',12,'lk'):''}${dirty?'<span class="dd"></span>':''}</button>${open?treeH(p,d+1):''}`}).join('')||`<div class="tnode dim" style="--d:${d}">Empty</div>`}
function tabsH(){return `<div class="fxtabs" role="tablist"><button class="ftab ${FX.active<0?'on':''}" data-a="fxTab" data-i="-1" role="tab">${ic('folder',14)}<span>${esc(base(FX.path))}</span></button>${FX.tabs.map((t,i)=>`<div class="ftab ${FX.active===i?'on':''} ${isDirty(t)?'dirty':''}" data-a="fxTab" data-i="${i}" role="tab" title="${esc(t.path)}">${fileIc({name:t.path},14)}<span>${esc(base(t.path))}</span>${t.locked_by||t.lost?ic('lock',12,'lk'):''}<button class="tx" data-a="fxClose" data-i="${i}" aria-label="Close ${esc(base(t.path))}">${ic('x',13)}</button></div>`).join('')}</div>`}
function mainH(){return tabsH()+(FX.active<0?browseH():edH())}
function crumbsFx(p,file){const rel=p.slice(ROOT.length+1),parts=rel?rel.split('/'):[];return `<button data-a="cd" data-v="${ROOT}">${ic('server',14)}${ROOT}</button>${parts.map((x,i)=>{const pp=ROOT+'/'+parts.slice(0,i+1).join('/'),last=i===parts.length-1;return `${ic('right',13,'dim')}${last&&file?`<span class="cur">${esc(x)}</span>`:`<button data-a="cd" data-v="${esc(pp)}">${esc(x)}</button>`}`}).join('')}`}
function browseH(){return `<div class="fxbar"><div class="crumbs fxcr">${crumbsFx(FX.path)}</div><label class="srch fxq">${ic('search',15)}<input class="in" id="fxq" data-in="fxq" placeholder="Filter this folder" value="${esc(FX.q)}" aria-label="Filter this folder"></label></div>
 <div class="fxlist" id="fxlist">${listH()}</div>`}
function sortRows(rows){const k=FX.sort,d=FX.dir;return rows.slice().sort((a,b)=>(b.dir-a.dir)||(k==='size'?(a.size-b.size)*d:k==='mtime'?(a.mtime-b.mtime)*d:a.name.localeCompare(b.name,undefined,{numeric:true,sensitivity:'base'})*d))}
const th=(k,l)=>`<th><button class="thb ${FX.sort===k?'on':''}" data-a="fxSort" data-v="${k}">${l}${FX.sort===k?ic(FX.dir>0?'up':'down',13):''}</button></th>`;
function listH(){if(!FX.rows)return `<div class="loading">${ic('restart',16,'spin')}Loading…</div>`;const q=FX.q.trim().toLowerCase();const rows=sortRows(FX.rows.filter(f=>!q||f.name.toLowerCase().includes(q)));
 const up=FX.path!==ROOT?`<tr class="click" data-a="cd" data-v="${esc(parent(FX.path))}"><td colspan="4"><span class="fname">${ic('up',16)}<span class="mut">..</span></span></td></tr>`:'';
 return `<table class="t fxt"><thead><tr>${th('name','Name')}${th('size','Size')}${th('mtime','Changed')}<th class="acts"><span class="sr">Actions</span></th></tr></thead><tbody>${up}${rows.map(f=>{const p=FX.path+'/'+f.name,lk=S.locks.find(l=>l.file===p);
  return `<tr class="click" data-a="${f.dir?'cd':'fxOpen'}" data-v="${esc(p)}" data-ctx="${esc(p)}" data-dir="${f.dir?1:0}"><td><span class="fname">${fileIc(f,17)}<span>${esc(f.name)}</span>${lk?` <span class="chip warn">${ic('lock',11)}${esc(lk.user)}</span>`:''}${FX.tabs.some(t=>t.path===p)?' <span class="chip">Open</span>':''}</span></td><td class="mut mono sm">${f.dir?'':size(f.size)}</td><td class="mut sm" title="${f.mtime?new Date(f.mtime*1e3).toLocaleString():''}">${f.mtime?esc(ago(new Date(f.mtime*1e3).toISOString())):''}</td><td class="acts"><button class="btn sm ico gh" data-a="fxMenu" data-v="${esc(p)}" data-dir="${f.dir?1:0}" aria-label="More for ${esc(f.name)}">${ic('more',16)}</button></td></tr>`}).join('')||`<tr><td colspan="4"><div class="empty">${q?'Nothing matches.':'Empty folder.'}</div></td></tr>`}</tbody></table>`}
function edH(){const t=curTab();if(t.loading)return `<div class="loading" style="flex:1">${ic('restart',16,'spin')}Opening ${esc(base(t.path))}…</div>`;
 return `<div class="fxbar"><div class="crumbs fxcr">${crumbsFx(t.path,true)}</div><div class="row g6 fxacts">
  <button class="btn sm gh" data-a="fxAct" data-v="actions.find" title="Find (Ctrl F)">${ic('search',15)}Find</button><button class="btn sm gh" data-a="fxAct" data-v="editor.action.startFindReplaceAction" title="Replace (Ctrl H)">Replace</button>
  ${t.lang==='json'?`<button class="btn sm gh" data-a="fxAct" data-v="editor.action.formatDocument" title="Format (Shift Alt F)">Format</button>`:''}<button class="btn sm gh" data-a="fxWrap" title="Word wrap (Alt Z)">Wrap</button>
  <button class="btn sm gh" data-a="fxDiff">Compare</button><button class="btn sm gh" data-a="fxHist">${ic('history',15)}Backups</button><button class="btn sm gh ico" data-a="fxMenu" data-v="${esc(t.path)}" data-dir="0" aria-label="More">${ic('more',16)}</button>
  ${t.path===SRV_CFG?`<button class="btn sm" data-a="go" data-v="config">Form view</button>`:''}</div></div>
 ${t.locked_by?`<div class="lockb fxlock">${ic('lock',17)}<span class="grow"><b>${esc(t.locked_by)}</b> has this file open, so it's read-only for you. Saving is blocked so nobody's work is lost.</span><button class="btn sm dan" data-a="takeOver">Take over</button></div>`:t.lost?`<div class="lockb fxlock">${ic('lock',17)}<span class="grow">Someone took over this file. Your edits are still here: copy them, then reopen the file.</span></div>`:t.part?`<div class="lockb fxlock" style="--c:var(--dusk)">${ic('info',17)}<span class="grow">This file is ${size(t.part.size)}, too big to edit here. You see the last ${size(t.part.shown)}, read-only.</span><button class="btn sm" data-a="fxDownload" data-v="${esc(t.path)}">${ic('download',14)}Download all</button></div>`:readonlyPath(t.path)?`<div class="lockb fxlock" style="--c:var(--dusk)">${ic('info',17)}<span class="grow">Shared panel data. Read it here; the panel manages these files itself.</span></div>`:''}
 <div class="fxed" id="mslot"></div>
 <div class="fxfoot"><div class="fxstat" id="fxstat"></div><input class="in fxnote" id="fxnote" placeholder="Change note for the audit log (optional)" ${t.locked_by||t.lost||t.part?'disabled':''} value="${esc(t.note||'')}" data-in="fxnote"><button class="btn sm pri" id="fxsave" data-a="fxSave" ${isDirty(t)&&!t.locked_by&&!t.lost?'':'disabled'}>Save <kbd>Ctrl S</kbd></button></div>`}
function saveVS(){const t=curTab();if(ED&&t&&t.model&&ED.getModel()===t.model)t.vs=ED.saveViewState()}
async function mountEd(){const t=curTab(),slot=$('#mslot');if(!t||!slot||t.loading)return;try{await monaco()}catch(e){slot.innerHTML=`<div class="empty">Couldn't load the editor: ${esc(e.message||e)}</div>`;return}
 if(curTab()!==t||!$('#mslot'))return;$('#mslot').appendChild(HOST);if(ED.getModel()!==t.model)ED.setModel(t.model);if(t.vs)ED.restoreViewState(t.vs);ED.updateOptions({readOnly:!!(t.locked_by||t.lost||roTab(t))});ED.layout();ED.focus();stat();dirtyMarks()}

/* ---- tabs ---- */
let renewT=null;
function renewAll(){clearInterval(renewT);renewT=setInterval(async()=>{for(const t of FX.tabs){if(t.loading||t.locked_by||t.lost||roTab(t))continue;const r=await api('renew_lock',t.path);if(r.ok&&!r.held){t.lost=true;toast(`Someone took over ${base(t.path)}. Your edits are kept: copy them, then reopen it.`,{k:'bad'});if(S.view==='files'&&curTab()===t)renderFx()}}},20000)}
async function openFile(path,take){let i=FX.tabs.findIndex(t=>t.path===path);
 if(i>=0&&!take){FX.active=i;if(S.view!=='files')go('files');else renderFx();return}
 if(i<0){FX.tabs.push({path,loading:true});i=FX.tabs.length-1}else{FX.tabs[i].loading=true}FX.active=i;
 if(S.view!=='files'){S.view='files';try{history.replaceState(null,'','#files')}catch(e){}render()}else renderFx();
 const [r,m]=await Promise.all([call('open_file',path,!!take),monaco().catch(()=>null)]);const ti=FX.tabs.findIndex(t=>t.path===path);
 if(!r.ok||!m){if(ti>=0){const old=FX.tabs[ti];if(old.model)old.loading=false;else{FX.tabs.splice(ti,1);if(FX.active>=FX.tabs.length)FX.active=FX.tabs.length-1}}renderFx();return}
 const t=FX.tabs[ti],lang=langOf(path);if(t.model){t.model.setValue(r.text)}else{t.model=m.editor.createModel(r.text,lang==='rlog'?'rlog':lang,m.Uri.parse('file:///'+encodeURI(path)+'?'+Date.now()))}
 Object.assign(t,{loading:false,lang,part:r.part||null,fp:r.fp,locked_by:readonlyPath(path)?null:r.locked_by,orig:r.text,lost:false,savedVer:t.model.getAlternativeVersionId()});if(readonlyPath(path)&&!r.locked_by)api('close_file',path);
 renewAll();if(S.view==='files'&&curTab()===t)renderFx()}
function closeTab(i,force){const t=FX.tabs[i];if(!t)return;
 if(!force&&isDirty(t)){modal(`<header><span class="mi warn">${ic('alert',20)}</span><div><h2>Close ${esc(base(t.path))} without saving?</h2><div class="mut sm">Your unsaved changes to this file are lost.</div></div></header><footer><button class="btn gh" data-a="closeModal">Keep editing</button><button class="btn dan solid" data-a="fxCloseForce" data-i="${i}">Close without saving</button></footer>`);return}
 if(!t.loading&&!t.locked_by&&!t.lost&&!roTab(t))api('close_file',t.path);if(t.model)t.model.dispose();FX.tabs.splice(i,1);
 if(FX.active>=i)FX.active=FX.active===i?Math.min(i,FX.tabs.length-1):FX.active-1;if(!FX.tabs.length){FX.active=-1;clearInterval(renewT)}if(FX.active<0&&!FX.rows)cd(FX.path);renderFx()}
async function closeAllTabs(){clearInterval(renewT);for(const t of FX.tabs)if(!t.loading&&!t.locked_by&&!t.lost&&!roTab(t))await api('close_file',t.path)}
async function saveTab(){const t=curTab();if(!t||!isDirty(t)||t.locked_by||t.lost||t.part)return;const note=($('#fxnote')?.value||'').trim(),text=t.model.getValue(),ver=t.model.getAlternativeVersionId();
 if(t.lang==='json'&&window.monaco.editor.getModelMarkers({resource:t.model.uri}).some(x=>x.severity>=8)){toast('Fix the JSON errors first (see the red marks). Nothing was saved.',{k:'bad'});return}
 const b=$('#fxsave');if(b){b.disabled=true;b.textContent='Saving…'}const r=await call('save_file',t.path,text,t.fp,note);
 if(r.ok){t.fp=r.fp;t.orig=text;t.savedVer=ver;t.note='';const n=$('#fxnote');if(n)n.value='';toast(`${base(t.path)} saved · backup kept`);if(t.path===SRV_CFG)S.cfg=null;fxList(parent(t.path),true).then(()=>{if(parent(t.path)===FX.path)FX.rows=FX.tree[FX.path].rows})}
 if(b){b.innerHTML='Save <kbd>Ctrl S</kbd>'}dirtyMarks()}

/* ---- diff views (Monaco diff editor in a modal) ---- */
let DIFF=null;
async function diffModal(title,sub,origText,modModel,lang,foot=''){const m=await monaco();modal(`<header><span class="mi dusk">${ic('file',20)}</span><div class="grow"><h2>${title}</h2><div class="mut sm">${sub}</div></div><div class="seg" role="group"><button class="on" data-a="dfMode" data-v="1">Side by side</button><button data-a="dfMode" data-v="0">Inline</button></div></header><div class="dslot" id="dslot"></div><footer>${foot}<button class="btn pri" data-a="closeModal">Close</button></footer>`,'xwide');
 const o=m.editor.createModel(origText,lang==='rlog'?'rlog':lang);DIFF={o,ed:m.editor.createDiffEditor($('#dslot'),{theme:'reforger',automaticLayout:true,readOnly:true,originalEditable:false,renderSideBySide:true,fontFamily:"'JetBrains Mono',Consolas,monospace",fontSize:13,minimap:{enabled:false},scrollBeyondLastLine:false,renderOverviewRuler:true,ignoreTrimWhitespace:false,hideUnchangedRegions:{enabled:true}})};
 DIFF.ed.setModel({original:o,modified:modModel})}
function disposeDiff(){if(DIFF){DIFF.ed.setModel(null);DIFF.ed.dispose();DIFF.o.dispose();if(DIFF.tmp)DIFF.tmp.dispose();DIFF=null}}
async function backupsDrawer(path){drawer(`<div class="loading">${ic('restart',16,'spin')}Loading backups…</div>`);const r=await call('list_backups',path);if(!r.ok){closeDrawer();return}
 drawer(`<header class="dh"><span class="mi dusk">${ic('history',20)}</span><div class="grow"><h2>Backups</h2><div class="dim sm mono">${esc(base(path))}</div></div><button class="btn ico gh" data-a="closeDrawer" aria-label="Close">${ic('x')}</button></header><div class="bdy">${r.rows.length?`<div class="mut sm">A copy is kept before every save. Compare one with the file as it is now, or restore it into the editor and save.</div><ul class="plain tl">${r.rows.slice(0,60).map(n=>{const m=/^(\d{4})(\d\d)(\d\d)-(\d\d)(\d\d)(\d\d)-(.+)$/.exec(n);const when=m?`${+m[3]} ${MON[+m[2]-1]} ${m[1]}, ${m[4]}:${m[5]}`:n;return `<li><span class="ai dusk" style="width:30px;height:30px;border-radius:9px;display:grid;place-items:center">${ic('file',14)}</span><div class="grow"><b style="font-weight:500">${esc(when)}</b><div class="dim sm">before a save by ${esc(m?m[7]:'?')}</div></div><button class="btn sm" data-a="bkView" data-v="${esc(n)}" data-p="${esc(path)}">Compare</button></li>`}).join('')}</ul>`:'<div class="empty">No backups yet. One is made before every save.</div>'}</div>`)}

/* ---- trash ---- */
const stampTxt=st=>{const m=/^(\d{4})(\d\d)(\d\d)-(\d\d)(\d\d)/.exec(st);return m?`${+m[3]} ${MON[+m[2]-1]} ${m[1]}, ${m[4]}:${m[5]}`:st};
async function trashDrawer(){drawer(`<div class="loading">${ic('restart',16,'spin')}Loading the trash…</div>`);const r=await call('trash_list');if(!r.ok){closeDrawer();return}S.trash=r.rows;
 drawer(`<header class="dh"><span class="mi bad">${ic('trash',20)}</span><div class="grow"><h2>Trash</h2><div class="dim sm">${r.rows.length} deleted file${r.rows.length===1?'':'s'} · kept on the server in panel/trash</div></div><button class="btn ico gh" data-a="closeDrawer" aria-label="Close">${ic('x')}</button></header>
 <div class="bdy">${r.rows.length?`<label class="srch">${ic('search',15)}<input class="in" id="trq" data-in="trq" placeholder="Search deleted files" aria-label="Search deleted files"></label><ul class="plain tl" id="trl">${trashRows('')}</ul>`:'<div class="empty">Nothing deleted yet. Files deleted in the panel land here, so they can be brought back.</div>'}</div>`)}
const trashRows=q=>{const l=(S.trash||[]).filter(t=>!q||t.path.toLowerCase().includes(q.toLowerCase()));return l.map(t=>`<li><span class="fic" style="color:${EXTC[extOf(t.path)]||'var(--mut)'}">${ic('file',18)}</span><div class="grow" style="min-width:0"><b style="font-weight:500;word-break:break-all">${esc(base(t.path))}</b><div class="dim sm" style="word-break:break-all">${esc(t.path.slice(ROOT.length+1))}</div><div class="dim sm">Deleted ${esc(stampTxt(t.stamp))} by ${esc(t.user)} · ${size(t.size)}</div></div><div class="row g4" style="flex:none"><button class="btn sm gh" data-a="trView" data-v="${esc(t.name)}">View</button><button class="btn sm" data-a="trRestore" data-v="${esc(t.name)}">${ic('undo',14)}Restore</button></div></li>`).join('')||'<li class="dim">Nothing matches.</li>'};
async function trRestore(name,replace){const r=await call('trash_restore',name,!!replace);if(!r.ok)return;
 if(r.exists){modal(`<header><span class="mi warn">${ic('alert',20)}</span><div><h2>${esc(base(r.path))} exists again</h2><div class="mut sm">A file with this name is in that folder now. Replace it with the deleted version? The current one gets a backup first, so nothing is lost.</div></div></header><footer><button class="btn gh" data-a="closeModal">Cancel</button><button class="btn pri" data-a="trReplace" data-v="${esc(name)}">Replace it</button></footer>`);return}
 toast(`${base(r.path)} restored to ${parent(r.path).slice(ROOT.length+1)||'the top folder'}`);S.trash=(S.trash||[]).filter(t=>t.name!==name);const l=$('#trl');if(l)l.innerHTML=trashRows($('#trq')?.value||'');
 const pp=parent(r.path);if(FX.tree[pp]&&FX.tree[pp].rows){await fxList(pp,true);if(pp===FX.path)FX.rows=FX.tree[pp].rows;renderFx()}}

/* ---- context menu ---- */
function fxMenuH(p,dir){const ro=readonlyPath(p)||p===ROOT;return `${dir?mitem('cd',p,'folder','Open folder'):mitem('fxOpen',p,'file','Open in editor')}${dir?'':mitem('fxDownload',p,'download','Download to this PC')}${mitem('copy',p,'copy','Copy path')}${ro||p===SRV_CFG?'':`<div class="msep"></div>${mitem('fxRename',p,'edit','Rename…')}${mitem('fxDelete',p,'trash',dir?'Delete folder…':'Delete…','dng')}`}`}

/* ================= TEAM ================= */
const CAPS=[['See status, players and the audit log',1,1,1],['Restart, stop and start the server',1,1,1],['Kick and ban players',1,1,1],['Console and RCON commands',1,1,0],['Edit config and files (SFTP)',1,1,0],['Manage mods',1,1,0],['Add and remove team members',1,0,0]];
async function loadTeam(){const r=await call('owner_overview');if(r.ok){S.team=r;S.teamK=JSON.stringify([r.users,r.other_admin_ids,r.rcon_in_sync]);buildAlerts();if(S.view==='team')render()}}
function vTeam(){const t=S.team;return `
 <div class="ph"><div class="grow"><h1>Members & roles</h1><div class="sub">Each person has their own qPanel login. Removing someone ends their access at once.</div></div><button class="btn pri" data-a="addDlg">${ic('userplus',16)}Add person</button></div>
 <div class="tabs" role="tablist">${[['members','Members'],['roles','What each role can do']].map(([k,l])=>`<button role="tab" class="${S.tTab===k?'on':''}" data-a="tTab" data-v="${k}">${l}${k==='members'&&t?`<span class="n">${t.users.length}</span>`:''}</button>`).join('')}</div>
 ${S.tTab==='roles'?`<div class="card flush"><div class="tw"><table class="t matrix"><thead><tr><th>Can…</th><th>Owner</th><th>Modder</th><th>Admin</th></tr></thead><tbody>${CAPS.map(r=>`<tr><td>${r[0]}</td>${r.slice(1).map(v=>`<td>${v?`<span class="y" aria-label="Yes">${ic('check',18)}</span>`:`<span class="n" aria-label="No">${ic('x',16)}</span>`}</td>`).join('')}</tr>`).join('')}</tbody></table></div></div>`
 :!t?`<div class="loading">${ic('restart',16,'spin')}Reading qPanel sub-users…</div>`:`
 ${t.rcon_in_sync?'':`<div class="issue bad">${ic('alert',18)}<span>qPanel shows a different RCON password than the config. A restart usually brings them in line.</span></div>`}
 <div class="card flush"><div class="tw"><table class="t stack"><thead><tr><th>Person</th><th>Role</th><th>In-game admin</th><th>Status</th><th class="acts"><span class="sr">Actions</span></th></tr></thead><tbody>
  <tr><td><div class="who">${av(S.me.user,32)}<div><b>${esc(S.me.user)}</b> <span class="dim sm">(you)</span></div></div></td><td><span class="chip rose">Owner</span></td><td class="dim">—</td><td><span class="chip ok">Active</span></td><td></td></tr>
  ${t.users.map(u=>`<tr><td><div class="who">${av(u.name,32)}<b>${esc(u.name)}</b></div></td>
  <td><select class="in auto" style="min-height:34px;padding-top:4px;padding-bottom:4px" data-ch="role" data-v="${esc(u.id)}" data-n="${esc(u.name)}" aria-label="Role for ${esc(u.name)}">${t.groups.map(g=>`<option value="${g}" ${u.group===g?'selected':''}>${g[0].toUpperCase()+g.slice(1)}</option>`).join('')}${u.group?'':'<option selected value="">Not set</option>'}</select></td>
  <td>${u.identity?`<span class="chip ${u.in_admins?'ok':'warn'}">${ic(u.in_admins?'check':'alert',12)}${u.in_admins?'On the list':'Not on the list'}</span> <span class="dim mono" style="font-size:12.5px">${sid(u.identity)}</span>`:`<button class="chip warn" data-a="linkDlg" data-v="${esc(u.name)}">${ic('alert',12)}No ID · link</button>`}</td>
  <td>${S.susp[u.id]?'<span class="chip">Suspended</span>':'<span class="chip ok">Active</span>'}</td>
  <td class="acts"><button class="btn sm gh" data-a="suspend" data-v="${esc(u.id)}" data-n="${esc(u.name)}" data-on="${S.susp[u.id]?1:0}">${S.susp[u.id]?'Activate':'Suspend'}</button><button class="btn sm dan" data-a="rmDlg" data-v="${esc(u.id)}" data-n="${esc(u.name)}">Remove</button></td></tr>`).join('')}</tbody></table></div></div>
 ${t.other_admin_ids.length?`<section class="card"><h2>Other IDs on the admins list</h2><div class="sub sm">On the in-game admins list but not linked to anyone in the team.</div><ul class="plain adm" style="margin-top:12px">${t.other_admin_ids.map(id=>`<li><div class="grow mono sm">${esc(id)}</div><button class="btn sm dan" data-a="rmAdminId" data-v="${esc(id)}">Remove</button></li>`).join('')}</ul></section>`:''}`}`}
function addDlg(identity){modal(`<header><span class="mi rose">${ic('userplus',20)}</span><div><h2>Add a person</h2><div class="mut sm">Creates their own qPanel login with only the rights of their role.</div></div></header>
 <div class="bdy" id="addb"><div class="fld"><label for="nu">qPanel user name</label><input class="in" id="nu" placeholder="Letters, numbers and _"></div>
  <div class="fld"><label>Role</label><div class="rolec"><label class="radio"><input type="radio" name="nr" value="admin" checked><span><b>Admin</b><span class="dim sm">Restart, players, kick and ban</span></span></label><label class="radio"><input type="radio" name="nr" value="modder"><span><b>Modder</b><span class="dim sm">Everything, incl. files, mods and config</span></span></label></div></div>
  <div class="fld"><label for="nid">In-game Identity ID</label><select class="in" id="nid"><option value="">None for now</option>${S.players.filter(p=>p.identity).map(p=>`<option value="${esc(p.identity)}" ${p.identity===identity?'selected':''}>${esc(p.name)} — ${sid(p.identity)}</option>`).join('')}</select><div class="help">Puts them on the admins list, so #login in game works without a password.</div></div></div>
 <footer id="addf"><button class="btn gh" data-a="closeModal">Cancel</button><button class="btn pri" data-a="doAdd">Create login</button></footer>`)}
function linkDlg(name){modal(`<header><span class="mi dusk">${ic('key',20)}</span><div><h2>Link ${esc(name)}'s Identity ID</h2><div class="mut sm">Adds them to the in-game admins list.</div></div></header>
 <div class="bdy"><div class="fld"><label for="lid">Pick them from players online</label><select class="in" id="lid"><option value="">Choose…</option>${S.players.filter(p=>p.identity).map(p=>`<option value="${esc(p.identity)}" ${p.name.toLowerCase()===name.toLowerCase()?'selected':''}>${esc(p.name)} — ${sid(p.identity)}</option>`).join('')}</select></div><div class="fld"><label for="lid2">Or paste it</label><input class="in mono" id="lid2" placeholder="xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx"></div></div>
 <footer><button class="btn gh" data-a="closeModal">Cancel</button><button class="btn pri" data-a="doLink" data-v="${esc(name)}">Link</button></footer>`)}
function rmDlg(id,name){modal(`<header><span class="mi bad">${ic('trash',20)}</span><div><h2>Remove ${esc(name)}</h2><div class="mut sm">This happens at once:</div></div></header>
 <div class="bdy"><div class="checks"><div class="ok">${ic('check',16)}Their qPanel login is deleted (panel and SFTP access end)</div><div class="ok">${ic('check',16)}Their Identity ID comes off the admins list</div></div>
  <label class="radio"><input type="checkbox" id="rot"><span><b>Also write new RCON and admin passwords</b><span class="dim sm">Only if they ever saw them. Turn on once everyone's ID is on the admins list.</span></span></label></div>
 <footer><button class="btn gh" data-a="closeModal">Cancel</button><button class="btn dan solid" data-a="doRm" data-v="${esc(id)}" data-n="${esc(name)}">Remove ${esc(name)}</button></footer>`)}

/* ================= AUDIT ================= */
const AK={all:'Everything',server:'Server',players:'Players',files:'Files, config & mods',team:'Team'};
const kindOf=a=>{const x=(a.action||'').toLowerCase();return /^music-/.test(x)?'files':/start|stop|restart|rcon|world|^map-/.test(x)?'server':/kick|ban|unban/.test(x)?'players':/save|mods|config|preset|lock|password|file|folder|rename|delete|upload|restore/.test(x)?'files':/person|group|identity|suspend|activate|admin/.test(x)?'team':'server'};
const KIC={server:['restart','rose'],players:['ban','warn'],files:['file','ok'],team:['shield','dusk']};
const actText=(a,short)=>{const x=(a.action||'').toLowerCase(),s=a.source||'';const M={start:'started the server',stop:'stopped the server',restart:'restarted the server','world-save':'saved the world',kick:'kicked',ban:'banned',unban:'unbanned',rcon:'ran an RCON command',save:'saved a file',mods:'changed the mods',config:'changed the server config','add-person':'added a person','remove-person':'removed a person','change-group':'changed a role','set-identity':'linked an Identity ID','lock-takeover':'took over a file',presets:'saved mod presets','new-password':'made a new password','rotate-passwords':'made new passwords',suspend:'suspended someone',activate:'activated someone',restore:'restored a deleted file','new-file':'created a file','new-folder':'created a folder',rename:'renamed a file',delete:'deleted a file',upload:'uploaded a file','music-add':'added a song to the radio','music-channel':'made a radio channel','music-station':'added a live radio station','music-rename':'renamed radio music','music-radio':'changed the in-game radios','music-order':'changed the song order','music-move':'moved radio songs','music-shuffle':'changed the shuffle of a radio channel','music-off':'switched radio songs off','music-on':'switched radio songs on','music-delete':'deleted radio music',logout:'logged out of the panel'};let d=s;const C=a.changes||[];if(short&&C.length){const c=C[0],k=c.k.split('.').pop();d=(c.from?`${k}: ${c.from} → ${c.to}`:`${k} ${c.to}`).replace(/\s+/g,' ');if(d.length>70)d=d.slice(0,68)+'…';if(C.length>1)d+=` (+${C.length-1} more)`}else if(short&&d){const f=/(?:^|,\s*)(?:file|path|name):\s*([^,]+)/.exec(d);d=f?f[1].trim().split('/').pop():d.length>48?d.slice(0,46)+'…':d}return (a.fields&&a.fields.saved===true&&M[x]?'saved the world, then ':'')+(M[x]||x)+(d?' — '+d:'')};
const timeOf=t=>{const d=new Date(t);if(!isNaN(d))return hm(d);const m=/(\d\d:\d\d)/.exec(t||'');return m?m[1]:''};
const isoOf=t=>{const d=new Date(t);if(!isNaN(d))return d.toISOString();const m=/^(\d\d)\/(\d\d)\/(\d{4}) (\d\d:\d\d:\d\d)/.exec(t||'');return m?new Date(`${m[3]}-${m[1]}-${m[2]}T${m[4]}`).toISOString():''};
function auditMerge(qp){const rows=[...(S.panelLog||[]),...(qp?S.qpLog||[]:[])];const k=JSON.stringify(rows.map(a=>a.time+a.action+a.user));if(S.audit&&k===S.auditK)return;S.auditK=k;S.audit=rows.map(a=>({...a,iso:isoOf(a.time)})).sort((a,b)=>(b.iso||'').localeCompare(a.iso||''));const f=$('#feed');if(f)f.innerHTML=feedHTML();if(S.view==='audit'){const l=$('#alist');if(l)l.innerHTML=aList()}}
async function loadAudit(qp,quiet){
 if(qp&&!S.busy.qpl&&(!quiet||Date.now()-(S.qpLogAt||0)>=30000)){S.busy.qpl=1;api('activity_qpanel').then(q=>{S.busy.qpl=0;if(q.ok){S.qpLog=q.rows;S.qpLogAt=Date.now();auditMerge(S.view==='audit')}else if(!quiet)toast(q.error,{k:'bad'})})}
 const r=await api('activity',false);if(!r.ok){if(qp&&!quiet)toast(r.error,{k:'bad'});return}S.panelLog=r.rows;auditMerge(qp)}
async function pollAudit(){if(!S.me||document.hidden||S.busy.aud||!['overview','audit'].includes(S.view))return;S.busy.aud=1;try{await loadAudit(S.view==='audit',true)}finally{S.busy.aud=0}}
function vAudit(){return `
 <div class="ph"><div class="grow"><h1>Audit log</h1><div class="sub">Panel actions${isMod()?' from the whole team':' from this PC'} and qPanel's own start, stop and restart log.</div></div><button class="btn" data-a="auditRefresh">${ic('restart',16)}Refresh</button></div>
 <div class="tb"><label class="srch">${ic('search',16)}<input class="in" id="aq" data-in="aq" placeholder="Search actions or people" value="${esc(S.aq)}" aria-label="Search the audit log"></label><div class="seg" role="group">${Object.entries(AK).map(([k,l])=>`<button class="${S.aF===k?'on':''}" data-a="aF" data-v="${k}">${l}</button>`).join('')}</div></div>
 <div id="alist">${aList()}</div>`}
const chgLi=c=>`<li><code>${esc(c.k)}</code><span class="chv">${c.from?`<span class="cf${/^\(.*\)$/.test(c.from)?' ph':''}">${esc(c.from)}</span><span class="car" aria-label="changed to">→</span>`:''}<span class="ct">${esc(c.to)}</span></span></li>`;
const chgList=C=>!C||!C.length?'':`<ul class="achg">${C.slice(0,6).map(chgLi).join('')}</ul>${C.length>6?`<details class="achgm"><summary>Show ${C.length-6} more</summary><ul class="achg">${C.slice(6).map(chgLi).join('')}</ul></details>`:''}`;
/* ---- audit details ---- */
const FLD={player:'Player',seconds:'Ban length',reason:'Reason',command:'Command',note:'Note',file:'File',to:'New name',folder:'Was a folder',kept:'Copy kept in the trash',bytes:'Size',replaced:'Replaced a file that was there',person:'Person',group:'Role',identity:'Identity ID linked',passwords_changed:'Passwords changed',which:'Which password',on:'Mods on',off:'Mods off',count:'Presets saved',scenario:'Scenario changed',from_user:'Taken over from',fields:'Settings',saved:'World saved first'};
const fval=(k,v)=>v===true?'Yes':v===false?'No':k==='seconds'?(+v?dur(+v):'Permanent'):k==='bytes'?size(+v):typeof v==='object'?JSON.stringify(v):String(v);
function auditDetails(a){const d=a.iso?new Date(a.iso):null;const when=d&&!isNaN(d)?d.toLocaleString(undefined,{weekday:'long',day:'numeric',month:'long',year:'numeric',hour:'2-digit',minute:'2-digit',second:'2-digit'}):a.time;
 const F=[['Who',a.user||'?'],['Recorded by',a.origin==='qPanel'?'qPanel (its own service log)':'Panelito']];
 if(a.origin==='qPanel'&&a.source)F.push(['Details from qPanel',a.source]);
 Object.entries(a.fields||{}).forEach(([k,v])=>{if(v===''||v==null)return;F.push([FLD[k]||k.replace(/_/g,' ').replace(/^./,c=>c.toUpperCase()),fval(k,v)])});
 if(a.backup)F.push(['Backup taken before',a.backup.split('/').pop()]);
 const C=a.changes||[];
 modal(`<header><span class="mi ${KIC[kindOf(a)][1]}">${ic(KIC[kindOf(a)][0],20)}</span><div class="grow"><h2>${esc(a.user||'?')} ${esc(actText({...a,source:''}))}</h2><div class="mut sm">${esc(when)}</div></div></header>
  <div class="bdy adet"><dl class="adl">${F.map(([k,v])=>`<dt>${esc(k)}</dt><dd>${esc(v)}</dd>`).join('')}</dl>
  <h3>What changed</h3><div id="adchg">${C.length?`<ul class="achg">${C.map(chgLi).join('')}</ul>`:a.backup?`<div class="loading">${ic('restart',16,'spin')}Working out the changes from the backups…</div>`:'<div class="dim sm">This action doesn\'t change any file, so there\'s nothing more to show.</div>'}</div><div class="dim sm" id="adnote"></div></div>
  <footer><button class="btn gh" data-a="auditCopy" data-v="${S.audit.indexOf(a)}">${ic('copy',15)}Copy details</button><div class="grow"></div>${a.backup&&a.file?`<button class="btn" data-a="auditCmp" data-p="${esc(a.file)}" data-v="${esc(a.backup)}" data-l="${esc(a.backup_last||'')}" data-t="${esc(a.iso||'')}" data-u="${esc(a.user||'')}">${ic('file',15)}Compare before / after</button>`:''}<button class="btn pri" data-a="closeModal">Close</button></footer>`,'wide');
 if(!C.length&&a.backup&&a.file)api('audit_compare',a.file,a.backup,a.backup_last||'').then(r=>{const el=$('#adchg');if(!el)return;if(!r.ok){el.innerHTML=`<div class="dim sm">${esc(r.error)}</div>`;return}
  a.changes=r.changes||[];el.innerHTML=a.changes.length?`<ul class="achg">${a.changes.map(chgLi).join('')}</ul>`:'<div class="dim sm">No difference between the two versions.</div>';if(!r.exact){const n=$('#adnote');if(n)n.textContent='Worked out from the backups. This save is from before Panelito kept an exact copy, so this may include later changes made outside Panelito.'}})}

/* ---- audit compare: GitHub-style line diff (split or unified) ---- */
let CMP=null;const CMP_CTX=3;
function cmpWords(x,y){let p=0;while(p<x.length&&p<y.length&&x[p]===y[p])p++;let q=0;while(q<x.length-p&&q<y.length-p&&x[x.length-1-q]===y[y.length-1-q])q++;const w=c=>/[\w.]/.test(c||'');while(p>0&&(w(x[p-1])&&w(x[p])||w(y[p-1])&&w(y[p])))p--;while(q>0&&(w(x[x.length-q])&&w(x[x.length-q-1])||w(y[y.length-q])&&w(y[y.length-q-1])))q--;
 const m=(s,a,b)=>esc(s.slice(0,a))+(b>a?`<mark>${esc(s.slice(a,b))}</mark>`:'')+esc(s.slice(b));return [m(x,p,x.length-q),m(y,p,y.length-q)]}
function cmpRender(){if(!CMP)return;const{a,b,ops,mode,exp}=CMP;let add=0,del=0,H='';
 const ln=n=>n==null?'<td class="cln"></td>':`<td class="cln">${n+1}</td>`;
 const eq=(i,j)=>mode==='split'?`<tr>${ln(i)}<td class="cc"><span class="cs"> </span>${esc(a[i])}</td>${ln(j)}<td class="cc"><span class="cs"> </span>${esc(b[j])}</td></tr>`:`<tr>${ln(i)}${ln(j)}<td class="cc"><span class="cs"> </span>${esc(a[i])}</td></tr>`;
 const gap=(k,n)=>`<tr class="cgap"><td colspan="${mode==='split'?4:3}"><button class="btn sm gh" data-a="cmpExp" data-v="${k}">${ic('down',14)}Show ${n} unchanged line${n>1?'s':''}</button></td></tr>`;
 ops.forEach(([tag,i1,i2,j1,j2],k)=>{
  if(tag==='equal'){const n=i2-i1,first=k===0,last=k===ops.length-1;const head=first?0:CMP_CTX,tail=last?0:CMP_CTX;
   if(exp.has(k)||n<=head+tail+2||ops.length===1&&false){for(let x=0;x<n;x++)H+=eq(i1+x,j1+x);return}
   for(let x=0;x<head;x++)H+=eq(i1+x,j1+x);H+=gap(k,n-head-tail);for(let x=n-tail;x<n;x++)H+=eq(i1+x,j1+x);return}
  const A=a.slice(i1,i2),B=b.slice(j1,j2);del+=A.length;add+=B.length;
  if(mode==='split'){for(let x=0;x<Math.max(A.length,B.length);x++){const l=A[x],r=B[x];let L=l==null?'':esc(l),R=r==null?'':esc(r);if(l!=null&&r!=null)[L,R]=cmpWords(l,r);
    H+=`<tr>${l==null?'<td class="cln ce"></td><td class="cc ce"></td>':`${ln(i1+x).replace('cln','cln cdl')}<td class="cc cdel"><span class="cs">-</span>${L}</td>`}${r==null?'<td class="cln ce"></td><td class="cc ce"></td>':`${ln(j1+x).replace('cln','cln cal')}<td class="cc cadd"><span class="cs">+</span>${R}</td>`}</tr>`}}
  else{const W=A.map((l,x)=>B[x]!=null?cmpWords(l,B[x]):[esc(l),null]);A.forEach((l,x)=>H+=`<tr>${ln(i1+x).replace('cln','cln cdl')}<td class="cln cdl"></td><td class="cc cdel"><span class="cs">-</span>${W[x][0]}</td></tr>`);
   B.forEach((r,x)=>H+=`<tr><td class="cln cal"></td>${ln(j1+x).replace('cln','cln cal')}<td class="cc cadd"><span class="cs">+</span>${A[x]!=null?cmpWords(A[x],r)[1]:esc(r)}</td></tr>`)}});
 const none=!add&&!del;
 $('#cmpw').innerHTML=none?'<div class="card empty">No difference between the two versions.</div>':`<table class="cmpt ${mode}">${mode==='split'?'<colgroup><col class="cnw"><col><col class="cnw"><col></colgroup>':'<colgroup><col class="cnw"><col class="cnw"><col></colgroup>'}<tbody>${H}</tbody></table>`;
 $('#cmpsub').innerHTML=`<span class="cmpst"><b class="cadd-t">+${add}</b> <b class="cdel-t">−${del}</b></span> ${mode==='split'?'Left: before':'Red: before'}${CMP.when?` (${CMP.when})`:''}. ${mode==='split'?'Right':'Green'}: right after it.`;
 $('#cmpmode').innerHTML=[['split','Split'],['unified','Unified']].map(([k,l])=>`<button class="${mode===k?'on':''}" data-a="cmpMode" data-v="${k}">${l}</button>`).join('');
 $('#cmpnote').textContent=[CMP.normalized?'JSON is shown in one tidy layout, so spacing and line breaks don\'t count as changes.':'',CMP.exact?'':'This save is from before Panelito kept an exact copy, so the right side is the next saved version and may include later changes.'].filter(Boolean).join(' ')}
function aList(){if(!S.audit)return `<div class="loading">${ic('restart',16,'spin')}Loading the log…</div>`;const q=S.aq.toLowerCase();const l=S.audit.filter(a=>(S.aF==='all'||kindOf(a)===S.aF)&&(!q||(a.user+' '+a.action+' '+a.source+' '+JSON.stringify(a.changes||[])).toLowerCase().includes(q)));if(!l.length)return '<div class="card empty">Nothing matches.</div>';const g={};l.slice(0,400).forEach(a=>{const d=a.iso?dayOf(a.iso):'Earlier';(g[d]=g[d]||[]).push(a)});
 return Object.entries(g).map(([d,arr])=>`<div class="agrp"><h3>${d}</h3><div class="card flush">${arr.map(a=>{const[i,k]=KIC[kindOf(a)];return `<div class="ae"><span class="ai ${k}">${ic(i,16)}</span><div class="grow"><div><b style="font-weight:600">${esc(a.user||'?')}</b> <span class="mut">${esc(actText(a))}</span></div><div class="dim sm">${esc(timeOf(a.time))} · ${esc(a.origin==='qPanel'?'qPanel':'Panel')}</div>${chgList(a.changes)}<div class="row g6 wrap aacts"><button class="btn sm gh" data-a="auditDet" data-v="${S.audit.indexOf(a)}">${ic('search',14)}Details</button>${a.backup&&a.file?`<button class="btn sm gh acmp" data-a="auditCmp" data-p="${esc(a.file)}" data-v="${esc(a.backup)}" data-l="${esc(a.backup_last||'')}" data-t="${esc(a.iso||'')}" data-u="${esc(a.user||'')}">${ic('file',14)}Compare before / after</button>`:''}</div></div></div>`}).join('')}</div></div>`).join('')}

const VIEWS={overview:vOverview,console:vConsole,players:vPlayers,mods:vMods,config:vConfig,files:vFiles,team:vTeam,audit:vAudit};

/* ================= layers ================= */
/* ================= SCRIPT BUDGET (a tab on the Mods page) ================= */
const sbKey=()=>JSON.stringify((S.mods||[]).map(m=>[m.modId,sbVer(m)]));
const sbVer=m=>m.version||minfo(m.modId).version||'';
const sbArgs=(on)=>S.mods.filter(m=>!on||m.on).map(m=>({id:m.modId,name:m.name,version:sbVer(m),pin:!!m.version}));
/* What a test would download, after asking the Workshop for the newest versions this minute */
async function sbAsk(l){const n=await call('script_need',l);if(n.ok)Object.entries(n.latest||{}).forEach(([i,v])=>{if(S.info[i])S.info[i]={...S.info[i],version:v}});return n}
let sbT=0;
async function loadBudget(fresh){if(!isMod()||!S.mods||S.busy.sb)return;S.busy.sb=1;clearTimeout(sbT);const k=sbKey(),r=await api('script_budget',sbArgs(),!!fresh);S.busy.sb=0;
 const was=JSON.stringify(S.sb);if(r.ok){S.sb=r;S.sbK=k;S.sbT=r.tests||{}}else S.sb={...(S.sb||{rows:{},busy:{},test:{},tests:{},limit:4557,overlap:1}),error:r.error};
 if(JSON.stringify(S.sb)!==was&&S.view==='mods'&&S.modTab==='budget')refreshMods();
 const live=r.ok&&(r.busy.running||r.test.running);if((live||(r.ok&&k!==sbKey()))&&S.view==='mods'&&S.modTab==='budget')sbT=setTimeout(loadBudget,700)}
const sbCost=id=>{const r=S.sb&&S.sb.rows[id];return r&&r.cost!=null?r.cost:null};
/* The whole list. A finished test is the anchor: only what changed since then is estimated. */
function sbTotal(mods){const on=mods.filter(m=>m.on),ov=S.sb.overlap,fit=(S.sb.tests||{}).fit;let sum=0,unk=0;on.forEach(m=>{const c=sbCost(m.modId);c==null?unk++:sum+=c});
 const plain={used:Math.round(sum*ov),pm:Math.round(sum*ov*.1),unk,changed:null};
 if(!fit||fit.room==null)return plain;
 const old={};fit.mods.forEach(m=>old[m.id]=m);let d=0,abs=0,n=0,un=0;
 on.forEach(m=>{const o=old[m.modId],c=sbCost(m.modId);if(o&&(o.version===sbVer(m)||!sbVer(m)))return;n++;if(c==null){un++;return}const x=o?c-o.cost:c;d+=x;abs+=o?Math.max(Math.abs(x),c*.1):c});
 const now=new Set(on.map(m=>m.modId));fit.mods.forEach(m=>{if(!now.has(m.id)){n++;d-=m.cost;abs+=m.cost}});
 if(abs>sum*.5)return plain;
 return {used:Math.max(0,Math.round(S.sb.limit-fit.room+d*ov)),pm:Math.round(8+abs*.35),unk:un,changed:n}}
const sbUsers=id=>S.mods.filter(x=>x.on&&x.modId!==id&&depClosure(x.modId).has(id));
/* What is different between the list now and a tested one */
function sbDiff(t){const old=new Map(t.mods.map(m=>[m.id,m.version])),on=S.mods.filter(m=>m.on),now=new Set(on.map(m=>m.modId)),nm=i=>(S.mods.find(m=>m.modId===i)||{}).name||minfo(i).name||i,out=[];
 on.forEach(m=>{const v=sbVer(m);if(!old.has(m.modId))out.push({k:'add',n:m.name});else if(v&&old.get(m.modId)!==v)out.push({k:'ver',n:m.name,x:`${old.get(m.modId)||'?'} → ${v}`})});
 old.forEach((_,i)=>{if(!now.has(i))out.push({k:'del',n:nm(i)})});return out}
const sbSame=t=>!!t&&!sbDiff(t).length;
/* Has exactly this list passed? pass, part (some mods were left out), fail, changed (since the last tested list) or none */
function sbState(){const T=S.sbT;if(!T||!S.mods)return null;const runs=[T.last,T.quick,T.fit].filter(Boolean).sort((a,b)=>new Date(b.at)-new Date(a.at)),same=runs.filter(sbSame);
 if(same.length){const r=same[0];if(!r.starts)return{k:'fail',r};const full=same.find(x=>x.starts&&x.exact!==false);if(!full)return{k:'part',r};const un=S.mods.filter(m=>m.on&&!sbVer(m)).length;return un?{k:'unk',r:full,un}:{k:'pass',r:full}}
 if(!runs.length)return{k:'none'};const r=runs.find(x=>x.starts&&x.exact!==false)||runs[0];return{k:'changed',r,d:sbDiff(r),failed:!runs[0].starts}}
async function loadSbT(){if(!isMod())return;const r=await api('script_tests');if(!r.ok)return;S.sbT=r.tests||{};sbMark()}
function sbMark(){const e=$('[data-a=modTab][data-v=budget]');if(!e||!S.mods)return;const s=sbState(),m=s&&{pass:['ok','check','Passed'],fail:['bad','x','Failed'],none:['warn','alert','Not tested'],changed:['warn','alert','Test needed'],part:['warn','alert','Test needed'],unk:['warn','alert','Check']}[s.k],h=m?`<span class="sbm ${m[0]}">${ic(m[1],13)}${m[2]}</span>`:'';
 const o=e.querySelector('.sbm');if((o?o.outerHTML:'')===h)return;if(o)o.remove();e.insertAdjacentHTML('beforeend',h)}
function sbBand(){const s=sbState(),t=S.sb.test||{};if(!s||t.running)return '';const r=s.r,by=r?`${esc(r.by)} · ${esc(ago(r.at))}`:'',n=s.d?s.d.length:0,room=[S.sb.tests.fit].filter(sbSame).map(x=>x.room)[0];
 const [c,i,h,p,b]={pass:['ok','check','Passed: this exact list starts',`${room!=null?`${sbN(room)} script units left. `:'Only the start was checked, not how much room is left. '}Tested by ${by}`,room!=null?'Test again':'Run the exact test'],
  fail:['bad','x','Failed: this exact list does not start',`${esc(SB_WHY[r&&r.why]||'')}${r&&r.line?' '+esc(r.line):''} Tested by ${by}`,'Test again'],
  part:['warn','alert','Not fully tested',`This list started, but ${r&&r.skipped?`${r.skipped} mod${r.skipped>1?'s were':' was'}`:'some mods were'} missing or had another version in that test. Tested by ${by}`,'Run the full test'],
  unk:['warn','alert','Can\'t confirm this list',`It passed, but the Workshop didn't tell the current version of ${s.un} mod${s.un>1?'s':''}. Tested by ${by}`,'Test again'],
  changed:['warn','alert','List changed: run a new test',`${n} change${n>1?'s':''} since the last ${r&&r.starts&&r.exact!==false?'list that passed':'tested list'} (${by}).${s.failed?' The last tested list did not start.':''}`,'Test this list'],
  none:['warn','alert','Not tested yet','Nobody on the team has tested a list, so the numbers below are only an estimate.','Run the exact test']}[s.k];
 const T={add:['+','Added or turned on'],del:['−','Removed or turned off'],ver:['↑','Different version']};
 return `<div class="sbd ${c}" role="status"><span class="sbi">${ic(i,24)}</span><div class="grow"><b class="sbdh">${h}</b><div class="sm">${p}</div>${s.d?`<div class="sbx">${s.d.slice(0,6).map(x=>`<span class="${x.k}" title="${T[x.k][1]}${x.x?': '+esc(x.x):''}"><i>${T[x.k][0]}</i>${esc(x.n)}</span>`).join('')}${n>6?`<span>and ${n-6} more</span>`:''}</div>`:''}</div><button class="btn ${s.k==='pass'&&room!=null?'':'pri'}" data-a="sbTest" ${S.sb.tool?'':'disabled'}>${ic('play',16)}${b}</button></div>`}
const sbN=n=>Math.round(n).toLocaleString('en-US');
const SB_WHY={limit:'It went over the script limit.',statics:'It went over the game\'s second script limit (too many starting values), which this page can\'t count.',compile:'One mod has a script error, which is not about the limit.',failed:'The test server closed for another reason.'};
function sbVerdict(t){const L=S.sb.limit;
 if(t.changed===0)return{k:t.used/L>.97?'warn':'ok',h:'This list fits',s:'Measured with exactly these mods.'};
 if(t.used-t.pm>L)return{k:'bad',h:'Too much: this list will likely crash at startup',s:`Turn off about ${sbN(t.used-L)} units' worth of mods.`};
 if(t.used+t.pm>L)return{k:'warn',h:'Too close to call',s:'The estimate can\'t decide this one. Run the exact test.'};
 return{k:'ok',h:'This list should fit',s:t.unk?`Without ${t.unk} mod${t.unk>1?'s':''} that can't be counted yet. Run the exact test to be sure.`:t.used/L>.9?'There is little room left for new script mods.':'There is room left.'}}
function sbTestCard(){const t=S.sb.test||{},r=t.result&&t.result.missing&&!t.result.tried?t.result:null;
 if(t.running&&t.get)return sbGet(t);
 if(t.running){const p=Math.min(97,Math.max(4,(t.step-.5)/Math.max(1,t.steps)*100));return `<div class="sbt"><div class="row between g8"><b>${ic('restart',15,'spin')} ${esc(t.text||'Testing')}</b><button class="btn sm" data-a="sbStop">Stop</button></div><div class="sbp" role="progressbar" aria-valuenow="${Math.round(p)}" aria-valuemin="0" aria-valuemax="100"><i style="width:${p}%"></i></div><div class="dim sm">Start ${t.step} of about ${t.steps}, a few seconds each. This runs on your PC only.</div></div>`}
 const names=a=>a.slice(0,4).map(m=>esc(m.name||m.id)).join(', ')+(a.length>4?` and ${a.length-4} more`:'');
 let note='';
 if(t.error)note=`<div class="issue bad">${ic('alert',18)}<span>${esc(t.error)}</span></div>`;
 else if(t.stopped)note='<div class="dim sm">Test stopped.</div>';
 else if(r)note=(r.missing.length?`<div class="issue warn">${ic('info',18)}<span>Tested without ${r.missing.length} mod${r.missing.length>1?'s':''} that ${r.missing.length>1?'are':'is'} not on your PC: ${names(r.missing)}. ${r.missing.length>1?'Their costs are':'Its cost is'} added as an estimate.</span></div>`:'')+(r.other.length?`<div class="issue warn">${ic('info',18)}<span>${r.other.length} mod${r.other.length>1?'s have':' has'} a different version on your PC than the server will use: ${names(r.other)}.</span></div>`:'');
 return `<div class="sbt"><div class="row wrap g8"><button class="btn sm" data-a="sbQuick" ${S.sb.tool?'':'disabled'}>Only check that it starts</button><span class="dim sm grow">Tests run on your PC, up to a minute. The live server isn't touched.</span><button class="btn sm gh" data-a="sbHelp" aria-expanded="${!!S.sbHelp}">${ic('info',15)}How it works${ic(S.sbHelp?'up':'down',14)}</button></div>
 ${S.sb.tool?'':`<div class="issue warn">${ic('info',18)}<span><b>To run the test you need the free Arma Reforger Server tool from Steam.</b><br>Just install it, there is nothing to set up. Everything else on this page works without it, and you still see the tests your team runs.</span><button class="btn sm" data-a="sbTool">${ic('download',14)}Install with Steam</button></div>`}
 ${S.sbHelp?`<ul class="sbh sm mut"><li><b>The live server is not affected.</b> No restart, players notice nothing, and your draft is not applied.</li><li><b>What it does:</b> it starts a small temporary server on your PC a few times, always with every mod that is turned on here, to find out how much room is left. Nobody can join it, and it closes by itself.</li><li><b>What you need:</b> the free Arma Reforger Server tool from Steam, and nothing else. Mods that aren't on your PC yet are downloaded from the Workshop first, only for the test. Panelito asks before it does that.</li><li><b>Shared:</b> the team sees the result of a full test, so one person testing after a change to the mod list is enough.</li><li><b>While it runs</b> your PC is busier, so it's best not to play Arma at the same time.</li></ul>`:''}
 ${note}${S.sb.kept?`<div class="dim sm row g8 wrap"><span>Mods downloaded for testing use ${size(S.sb.kept)} on this PC.</span><button class="btn sm gh" data-a="sbClear">${ic('trash',14)}Delete them</button></div>`:''}</div>`}
const sbGet=t=>{const g=t.get,p=Math.min(98,Math.max(2,g.done/Math.max(1,g.size)*100));return `<div class="sbt"><div class="row between g8"><b>${ic('download',15)} ${esc(t.text)}</b><button class="btn sm" data-a="sbStop">Stop</button></div><div class="sbp" role="progressbar" aria-valuenow="${Math.round(p)}" aria-valuemin="0" aria-valuemax="100"><i style="width:${p}%"></i></div><div class="dim sm">${g.done?size(g.done):'0 MB'} of about ${size(g.size)}. Only to your PC, the server isn't touched.</div></div>`};
function sbCrashNote(){const c=S.crash;if(!c||!c.kind)return '';const nm=id=>{const m=S.mods.find(x=>x.modId===id);return esc(m?m.name:minfo(id).name||id)};
 const t={limit:'The server\'s last start crashed while loading scripts. That is what going over the script limit looks like.',statics:'The server\'s last start failed at the game\'s second script limit (too many starting values). This page can\'t count that one; newly added mods are the first to suspect.',compile:'The server\'s last start failed on a script error in a mod: '+esc(c.line||'')}[c.kind];
 return `<div class="issue bad">${ic('alert',18)}<span><b>${t}</b>${(c.new||[]).length?`<br>New since the last start that worked: ${c.new.map(nm).join(', ')}.`:''}</span></div>`}
const SB_SORT=[['cost','Cost',['Most first','Least first']],['frees','Frees most',['Most first','Least first']],['name','Name',['A to Z','Z to A']],['added','Date added',['Newest first','Oldest first']]];
function sbSorted(rows){const k=S.sbSort,cost=(x,y)=>(y.c??1e9)-(x.c??1e9),f={cost,frees:(x,y)=>y.all-x.all,name:()=>0,added:(x,y)=>addedAt(y.m.modId).localeCompare(addedAt(x.m.modId))}[k];
 rows.sort((x,y)=>f(x,y)||x.m.name.localeCompare(y.m.name));if(S.sbRev)rows.reverse();return rows.sort((x,y)=>y.m.on-x.m.on)}
/* One colored piece per mod, biggest first. The 8 most expensive mods of the whole list have their own color, the same as in the rows below,
   and keep it when others are switched on or off; the rest share a quiet one. Pieces too thin to point at are put together. */
function sbColors(){const c={};S.mods.map(m=>[m.modId,sbCost(m.modId)||0]).filter(x=>x[1]).sort((a,b)=>b[1]-a[1]||(a[0]<b[0]?-1:1)).slice(0,8).forEach((x,i)=>c[x[0]]=`var(--c${i+1})`);return c}
function sbBar(t,scale,L,col){const on=S.mods.filter(m=>m.on&&sbCost(m.modId)).map(m=>({m,c:sbCost(m.modId)})).sort((a,b)=>b.c-a.c||a.m.name.localeCompare(b.m.name)),sum=on.reduce((a,x)=>a+x.c,0)||1;
 const w=c=>c/sum*t.used/L*100/scale*100,pct=c=>(c/L*100).toFixed(1)+'% of the limit',small=on.filter(x=>w(x.c)<.5),big=small.length>1?on.filter(x=>w(x.c)>=.5):on,sc=small.reduce((a,x)=>a+x.c,0);
 const src={measured:'measured',near:'measured on another version',count:'estimate'};
 return big.map(({m,c})=>`<b style="width:${w(c)}%${col[m.modId]?`;--c:${col[m.modId]}`:''}" data-a="sbJump" data-v="${m.modId}" data-tip="${esc(m.name)}\n${sbN(c)} script units · ${pct(c)} · ${src[(S.sb.rows[m.modId]||{}).src]||''}"></b>`).join('')
  +(small.length>1?`<b class="rest" style="width:${w(sc)}%" data-a="sbJump" data-v="${small[0].m.modId}" data-tip="${small.length} small mods together\n${sbN(sc)} script units · ${pct(sc)}\n${esc(small.slice(0,6).map(x=>x.m.name+' ('+sbN(x.c)+')').join(', '))}${small.length>6?` and ${small.length-6} more`:''}"></b>`:'')}
function mBudget(){if(!S.sb||!S.sb.limit)return `<div class="loading">${ic('restart',16,'spin')}Adding up the mods…</div>`;
 const b=S.sb.busy||{},L=S.sb.limit,t=sbTotal(S.mods),wait=b.running,v=sbVerdict(t),pc=t.used/L*100,scale=Math.max(100,pc*1.04),free=L-t.used,ov=S.sb.overlap;
 const rows=S.mods.map(m=>({m,c:sbCost(m.modId),r:S.sb.rows[m.modId]})),max=Math.max(1,...rows.map(x=>x.c||0)),col=sbColors();
 rows.forEach(x=>{x.us=x.m.on?sbUsers(x.m.modId):[];x.all=x.c==null?1e9:x.c+x.us.reduce((a,u)=>a+(sbCost(u.modId)||0),0)});sbSorted(rows);const dl=SB_SORT.find(x=>x[0]===S.sbSort)[2][S.sbRev?1:0];const show=rows.filter(x=>x.c!==0),none=rows.length-show.length,ch={};S.saved.forEach(m=>ch[m.modId]=m.on);
 const SRC={measured:['Measured','This exact version was measured by other server owners'],near:['Older measurement','Another version of this mod was measured'],count:['Estimate','Counted from the mod\'s scripts. Usually within 20%, sometimes a third off'],none:['Unknown','Not on the server or on your PC yet. Download it to count it']};
 return `${sbCrashNote()}${S.sb.error?`<div class="issue bad">${ic('alert',18)}<span>${esc(S.sb.error)}</span></div>`:''}${b.error?`<div class="issue warn">${ic('info',18)}<span>${esc(b.error)}</span></div>`:''}
 <section class="card sbc ${wait?'':v.k}">${sbBand()}<div class="row between g8 wrap"><div><h2>${wait?'Counting the mods\' scripts…':v.h}</h2><div class="mut sm">${wait?`${b.done} of ${b.total} mods. Only new or updated mods are counted, and the result is shared with the team.`:v.s}</div></div>
  <div class="sbn"><b>${t.changed===0?'':'≈ '}${Math.round(pc)}%</b><span class="dim sm">${sbN(t.used)} of ${sbN(L)} units</span></div></div>
  ${wait?`<div class="sbp"><i style="width:${b.done/Math.max(1,b.total)*100}%"></i></div>`:`<div class="sbg" role="img" aria-label="${Math.round(pc)} percent of the script limit used"><div class="sbs">${sbBar(t,scale,L,col)}</div>${t.changed===0?'':`<em style="left:${t.used/L*100/scale*100}%;right:${Math.max(0,100-(t.used+t.pm)/L*100/scale*100)}%"></em>`}<u style="left:${100/scale*100}%"></u></div>
  <div class="row between g8 sm mut"><span>${free>=0?`${sbN(free)} units free`:`${sbN(-free)} units over`}${t.changed===0?'':`, give or take ${sbN(t.pm)}`}</span><span>${t.changed?`${t.changed} change${t.changed>1?'s':''} since the last exact test`:t.unk?`${t.unk} mod${t.unk>1?'s':''} not counted`:''}</span></div>`}
  ${sbTestCard()}</section>
 ${t.unk&&!wait&&S.sb.tool&&!(S.sb.test||{}).running?`<div class="issue warn">${ic('info',18)}<span>${t.unk} mod${t.unk>1?'s aren\'t':' isn\'t'} counted yet, because ${t.unk>1?'they are':'it is'} neither on the server nor on your PC. The total leaves ${t.unk>1?'them':'it'} out.</span><button class="btn sm" data-a="sbCount">${ic('download',14)}Download and count</button></div>`:''}
 <div class="row between g8 wrap"><div class="mut sm">All scripts of the game and the mods share one limit. Over it, the server crashes at startup. Turning mods on or off here only changes your draft.</div><span class="mfg"><label class="mfl"><span>Sort</span><select class="in" data-ch="sbSort" aria-label="Sort by">${SB_SORT.map(([k,l])=>`<option value="${k}" ${S.sbSort===k?'selected':''}>${l}</option>`).join('')}</select></label><button class="btn sm ico sdir" data-a="sbDir" title="${dl} (click to reverse)" aria-label="Sort direction: ${dl}. Click to reverse">${ic(S.sbRev?'sortup':'sortdown',16)}</button><button class="btn sm" data-a="sbFresh" ${wait?'disabled':''}>${ic('restart',14)}Count again</button></span></div>
 <div class="card flush">${show.map(({m,c,r,us,all},i)=>{const s=SRC[r?r.src:'none'];
  return `${!m.on&&(!i||show[i-1].m.on)?`<div class="sboff sm">Turned off <span class="dim">· ${show.length-i} mod${show.length-i>1?'s':''}, not part of the total</span></div>`:''}<div class="mrow sbr ${m.on?'':'off'}" data-sbr="${m.modId}"><button class="sw" role="switch" aria-checked="${m.on}" aria-label="${esc(m.name)} on" data-a="modTog" data-v="${m.modId}"></button>${thumb({...minfo(m.modId),modId:m.modId})}
  <div class="mcell"><button class="mname" data-a="openMod" data-v="${m.modId}"><b>${esc(m.name)}${ch[m.modId]!==m.on?'<span class="chg" title="Changed, not applied yet"></span>':''}</b></button><div class="sbb"><i style="width:${(c||0)/max*100}%${col[m.modId]?`;--c:${col[m.modId]}`:''}"></i></div>
  <div class="dim sm">${c==null?(r||!wait?s[1]:'Not counted yet'):us.length?`Turning it off frees about ${sbN(all*ov)}, because ${us.slice(0,2).map(x=>esc(x.name)).join(' and ')}${us.length>2?` and ${us.length-2} more`:''} need${us.length===1?'s':''} it and must go too`:m.on?`Turning it off frees about ${sbN(c*ov)}`:`Turning it on adds about ${sbN(c*ov)}`}</div></div>
  <div class="sbv"><b>${c==null?'?':sbN(c)}</b><span class="dim sm">${c==null?'':(c/L*100).toFixed(1)+'%'}</span></div><span class="chip" title="${esc(s[1]+(r&&r.src!=='measured'&&r.ver&&r.ver!==sbVer(m)?`. Counted version: ${r.ver}`:''))}">${s[0]}</span></div>`}).join('')}${none?`<div class="empty sm">${none} more mod${none>1?'s have':' has'} no scripts and cost${none>1?'':'s'} nothing.</div>`:''}</div>`}
async function sbRun(quick,get){let l=sbArgs(true);if(get==null){toast('Checking the newest versions on the Workshop…',{k:'info'});const n=await sbAsk(l);if(!n.ok)return;if(n.mods.length){S.sbNeed=quick;
  const nm=n.mods.slice(0,6).map(m=>esc(m.name||m.id)).join(', ')+(n.mods.length>6?` and ${n.mods.length-6} more`:'');
  return modal(`<header style="padding-bottom:18px"><span class="mi rose">${ic('download',20)}</span><div><h2>Download ${n.mods.length} mod${n.mods.length>1?'s':''} for the test?</h2><div class="mut sm">Your PC doesn't have the right version of ${nm}.<br><br>About ${size(n.size)}, only to your PC. The server and its mod list stay as they are, and you can delete the files afterwards.</div></div></header><footer><button class="btn gh" data-a="closeModal">Cancel</button><button class="btn" data-a="sbGo" data-v="">Test without downloading</button><button class="btn pri" data-a="sbGo" data-v="1">Download and test</button></footer>`)}}
 l=sbArgs(true);const t=sbTotal(S.mods),r=await call('script_test',l,Math.max(0,S.sb.limit-t.used),t.pm,quick,!!get);if(r.ok){S.sb.test={running:true,step:0,steps:quick?1:7,text:'Starting the test server'};refreshMods();loadBudget()}}
/* Script cost of one mod, in its details: counted before it is ever added to the server */
const mcList=id=>{const out=[],add=(i,name)=>{if(out.some(m=>m.id===i))return;const f=S.info[i]||{};out.push({id:i,name:name||f.name||i,version:f.version||''});(f.deps||[]).forEach(d=>{if(!(S.mods||[]).some(m=>m.modId===d.id&&m.on))add(d.id,d.name)})};
 const m=(S.mods||[]).find(x=>x.modId===id);if(m)return[{id,name:m.name,version:sbVer(m),pin:!!m.version}];add(id);return out};
let mcT=0;
async function mcLoad(id){if(!isMod()||!S.mods)return;clearTimeout(mcT);const miss=mcList(id).filter(m=>!m.version).map(m=>m.id);for(const i of miss){const r=await api('workshop_mod',i);if(r.ok)S.info[i]=r.mod}
 if(!S.sb||!S.sb.limit||S.sbK!==sbKey())await loadBudget();const l=mcList(id),r=await api('script_budget',l);if(!$(`[data-mc="${id}"]`))return;S.mc={id,l,...r};mcPaint();
 if(r.ok&&(r.busy.running||r.test.running))mcT=setTimeout(()=>mcLoad(id),800)}
const mcPaint=()=>$$('.mcost').forEach(e=>{if(S.mc&&S.mc.id===e.dataset.mc)keep(()=>{e.innerHTML=mcH()})});
function mcH(){const c=S.mc;if(!c.ok)return `<div class="dim sm">${esc(c.error||'Could not be counted.')}</div>`;const t=c.test||{};
 if(t.running&&t.get)return sbGet(t);if(t.running)return `<div class="sm">${ic('restart',15,'spin')} ${esc(t.text)}…</div>`;
 if(c.busy.running)return `<div class="sm mut">${ic('restart',15,'spin')} Counting…</div>`;
 const inList=S.mods.some(m=>m.modId===c.id),rows=c.l.map(m=>c.rows[m.id]||{}),unk=c.l.filter((m,k)=>rows[k].cost==null),sum=rows.reduce((a,x)=>a+(x.cost||0),0),me=rows[0],T=S.sb&&S.sb.limit?sbTotal(S.mods):null,free=T?S.sb.limit-T.used:null;
 const tried=S.mcTry===c.id&&!t.running?(t.error?`<div class="issue bad">${ic('alert',18)}<span>${esc(t.error)}</span></div>`:t.stopped?'<div class="dim sm">Stopped.</div>':t.result&&t.result.quick&&t.result.mods?t.result.starts?`<div class="issue ok">${ic('check',18)}<span>Your list starts with this mod in it.</span></div>`:`<div class="issue bad">${ic('alert',18)}<span><b>Your list does not start with this mod in it.</b> ${esc(SB_WHY[t.result.why]||'')} ${esc(t.result.line||'')}</span></div>`:''):'';
 if(unk.length)return `<div class="sm mut">${unk.length===1&&c.l.length===1?'Not counted yet.':`${unk.length} of ${c.l.length} mods not counted yet, with what it needs.`} It can be counted without adding it to the server.</div>${c.tool?`<button class="btn sm" data-a="mcGet" data-v="${c.id}">${ic('download',14)}Download and count</button>`:`<button class="btn sm" data-a="sbTool">${ic('download',14)}Install the free test tool</button>`}${tried}`;
 const src=c.l.length===1?{measured:'measured',near:'measured on another version',count:'estimate'}[me.src]:'with what it needs';
 return `<div><b>${sum?`${sbN(sum)} units`:'Nothing'}</b> <span class="dim sm">${sum?src:'it has no scripts'}</span></div>${free!=null&&!inList?`<div class="sm ${sum>free?'bad-t':'mut'}">${sum>free?`More than the ${sbN(Math.max(0,free))} units your list has left`:`Your list has ${T.changed===0?'':'about '}${sbN(free)} units left`}</div>`:''}${inList?'':c.tool?`<button class="btn sm" data-a="mcTry" data-v="${c.id}">${ic('play',14)}Try it with my list</button><div class="dim sm">Starts your list with this mod on your PC, to see if they work together. Nothing changes on the server.</div>`:''}${tried}`}
async function mcRun(id,kind){const l=mcList(id),ids=new Set(l.map(m=>m.id)),all=[...sbArgs(true).filter(m=>!ids.has(m.id)),...l];S.mcTry=id;
 if(kind==='try'){const n=await sbAsk(all);if(!n.ok)return;if(n.size>2e8&&!S.mcBig){S.mcBig=1;toast(`This downloads about ${size(n.size)} to your PC first. Click again to start.`,{k:'info'});return}S.mcBig=0}
 const r=kind==='try'?await call('script_test',all,0,0,true,true,false):await call('script_get',l);if(r.ok){S.mc={...S.mc,test:{running:true,text:'Starting'}};mcPaint();mcT=setTimeout(()=>mcLoad(id),500)}}
/* crashes at startup */
async function pollCrash(){if(!isMod()||document.hidden)return;const r=await api('script_crash');if(!r.ok)return;const a=JSON.stringify(S.crash),b=JSON.stringify(r);S.crash=r;if(a===b)return;buildAlerts();paint();
 if(r.kind&&S.crashSaid!==r.log){S.crashSaid=r.log;if(!(S.view==='mods'&&S.modTab==='budget'))toast(r.kind==='limit'?'The server crashed while starting, likely because of the script limit.':'The server failed to start because of mod scripts.',{k:'bad',btn:{a:'goBudget',label:'Open Script budget'}})}
 if(S.view==='mods'&&S.modTab==='budget')refreshMods()}
function modal(html,cls=''){$('#modal').innerHTML=`<div class="ov" data-a="ovClick"><div class="mdl ${cls}" role="dialog" aria-modal="true">${html}</div></div>`;setTimeout(()=>{const f=$('#modal input:not([type=radio]):not([type=checkbox]),#modal textarea')||$('#modal .btn.pri,#modal .btn.solid');f&&f.focus()},30)}
const cssv=n=>getComputedStyle(document.documentElement).getPropertyValue(n).trim();
function hx(c){if(!c)return'#000000';const x=document.createElement('canvas').getContext('2d');x.fillStyle=c;return x.fillStyle}
function monTheme(m){m=m||window.monaco;if(!m||!m.editor)return;const v=n=>hx(cssv(n)),t=n=>v(n).slice(1),light=cssv('color-scheme')==='light';
 m.editor.defineTheme('reforger',{base:light?'vs':'vs-dark',inherit:true,rules:[
  {token:'',foreground:t('--ink')},{token:'comment',foreground:t('--dim'),fontStyle:'italic'},{token:'string',foreground:t('--ok')},{token:'string.key.json',foreground:t('--rose')},{token:'string.value.json',foreground:t('--ok')},
  {token:'number',foreground:t('--warn')},{token:'keyword',foreground:t('--dusk')},{token:'keyword.json',foreground:t('--dusk')},{token:'type',foreground:t('--info')},{token:'delimiter',foreground:t('--mut')},{token:'tag',foreground:t('--rose')},{token:'attribute.name',foreground:t('--warn')},{token:'attribute.value',foreground:t('--ok')},
  {token:'log.time',foreground:t('--dim')},{token:'log.tag',foreground:t('--dusk')},{token:'log.err',foreground:t('--bad')},{token:'log.warn',foreground:t('--warn')},{token:'log.ok',foreground:t('--ok')}],
  colors:{'editor.background':v('--bg3'),'editor.foreground':v('--ink'),'editorLineNumber.foreground':v('--dim'),'editorLineNumber.activeForeground':v('--rose'),'editor.lineHighlightBackground':v('--s1'),'editor.lineHighlightBorder':'#00000000',
  'editor.selectionBackground':v('--rose')+'40','editor.inactiveSelectionBackground':v('--rose')+'22','editorCursor.foreground':v('--rose'),'editorIndentGuide.background1':v('--s2'),'editorIndentGuide.activeBackground1':v('--ln2'),
  'editorWhitespace.foreground':v('--ln'),'editorWidget.background':v('--s1'),'editorWidget.border':v('--ln2'),'input.background':v('--bg2'),'input.border':v('--ln'),'focusBorder':v('--rose'),
  'minimap.background':v('--bg3'),'scrollbarSlider.background':v('--ln2')+'66','scrollbarSlider.hoverBackground':v('--ln2')+'AA','editorGutter.background':v('--bg3'),'editorBracketMatch.background':v('--rose')+'22','editorBracketMatch.border':v('--rose'),
  'diffEditor.insertedTextBackground':v('--ok')+'22','diffEditor.removedTextBackground':v('--bad')+'26','diffEditor.insertedLineBackground':v('--ok')+'14','diffEditor.removedLineBackground':v('--bad')+'18',
  'editorStickyScroll.background':v('--bg2'),'diffEditor.unchangedRegionBackground':v('--s2'),'diffEditor.unchangedRegionForeground':v('--mut'),'diffEditor.unchangedRegionShadow':'#00000066','diffEditor.unchangedCodeBackground':'#00000000','diffEditor.diagonalFill':v('--ln')+'88','list.hoverBackground':v('--row'),'list.activeSelectionBackground':v('--s3'),'editorSuggestWidget.selectedBackground':v('--s3')}});
 m.editor.setTheme('reforger')}
const THEMES=[['midnight','Midnight'],['plum','Plum'],['violet','Violet'],['ocean','Ocean'],['forest','Forest'],['ember','Ember'],['graphite','Graphite'],['oled','Pure black'],['light','Light'],['paper','Paper']];
const MIL=[['everon','Everon'],['fieldset','Field Set'],['opsmap','Ops Table'],['bunker','Bunker'],['nightops','Night Optic']];
function setLook(k,v){const d=document.documentElement;d.dataset[k]=v;try{localStorage.setItem('rp.'+k,v)}catch(e){}api('ui_prefs',k,v);if(k==='theme'){monTheme();S.view==='overview'&&drawChart()}if(window.Chart||S.view==='overview')paint&&paint()}
/* Everon's scene follows this PC's clock unless a time is picked. */
const TOD=[['auto','Follow the clock'],['dawn','Dawn'],['day','Day'],['dusk','Dusk'],['night','Night']];
function setTod(){let t='auto';try{t=localStorage.getItem('rp.tod')||'auto'}catch(e){}const h=new Date().getHours();document.documentElement.dataset.tod=t!=='auto'?t:h>=5&&h<9?'dawn':h>=9&&h<17?'day':h>=17&&h<21?'dusk':'night';return t}
setTod();setInterval(setTod,60000);
function themeVars(t){const el=document.createElement('div');el.style.display='none';document.documentElement.appendChild(el);const keep=document.documentElement.dataset.theme;document.documentElement.dataset.theme=t;const c=getComputedStyle(document.documentElement),o={b:c.getPropertyValue('--bg').trim(),s:c.getPropertyValue('--s1').trim(),l:c.getPropertyValue('--ln2').trim(),a:c.getPropertyValue('--rose').trim()};document.documentElement.dataset.theme=keep;el.remove();return o}
const thGrid=list=>{const cur=document.documentElement.dataset.theme;return `<div class="thg">${list.map(([k,l])=>{const c=themeVars(k);return `<button class="thc ${cur===k?'on':''}" data-a="lookTheme" data-v="${k}" aria-pressed="${cur===k}" style="--tb:${c.b};--ts:${c.s};--tl:${c.l};--ta:${c.a}"><div class="thp"><i></i><b><span></span><span></span><span></span></b></div><div class="thn">${l}${cur===k?ic('check',14):''}</div></button>`}).join('')}</div>`};
function lookDlg(){closePop();const cur=document.documentElement.dataset.theme,den=document.documentElement.dataset.density;
 modal(`<header><span class="mi rose">${ic('palette',20)}</span><div><h2>Appearance</h2><div class="mut sm">Saved on this computer only.</div></div></header>
 <div class="bdy"><div class="fld"><label>Layout</label><div class="seg" role="group" aria-label="Layout density">${[['compact','Compact'],['normal','Normal']].map(([k,l])=>`<button class="${den===k?'on':''}" aria-pressed="${den===k}" data-a="lookDen" data-v="${k}">${l}</button>`).join('')}</div><div class="help">Compact fits more on screen. Normal is roomier and easier to click.</div></div>
 <div class="fld"><label>Military themes</label><div class="thg arts">${MIL.map(([k,l])=>`<button class="thc ${cur===k?'on':''}" data-a="lookTheme" data-v="${k}" aria-pressed="${cur===k}" style="--pic:url(art/${k}.webp)"><div class="thp"></div><div class="thn">${l}${cur===k?ic('check',14):''}</div></button>`).join('')}</div>${cur==='everon'?`<div class="row wrap g8" style="margin-top:4px"><span class="mut sm">Time of day</span><div class="seg" role="group" aria-label="Time of day in the Everon theme">${TOD.map(([k,l])=>`<button class="${setTod()===k?'on':''}" aria-pressed="${setTod()===k}" data-a="lookTod" data-v="${k}">${l}</button>`).join('')}</div></div>`:''}</div><div class="fld"><label>Standard themes</label>${thGrid(THEMES)}</div></div>
 <footer><button class="btn pri" data-a="closeModal">Done</button></footer>`,'look')}
function closeModal(){disposeDiff();S.full=null;$('#modal').innerHTML=''}
function drawer(html){$('#drawer').innerHTML=`<div class="dscrim" data-a="closeDrawer"></div><aside class="drw" role="dialog" aria-modal="true">${html}</aside>`}
function closeDrawer(){$('#drawer').innerHTML=''}
function pop(anchor,html,w=300){const P=$('#pop');P.innerHTML=html;P.hidden=false;P.style.width=Math.min(w,innerWidth-16)+'px';const r=anchor.getBoundingClientRect();let l=Math.min(r.right-P.offsetWidth,innerWidth-P.offsetWidth-8);l=Math.max(8,l);let t=r.bottom+6;if(t+P.offsetHeight>innerHeight-8)t=Math.max(8,r.top-P.offsetHeight-6);P.style.left=l+'px';P.style.top=t+'px';S.popA=anchor}
function closePop(){$('#pop').hidden=true;S.popA=null}
/* messages stay clear of the "not applied yet" bar with its Apply button */
function toastPlace(){const t=$('#toasts');if(!t||!t.firstChild)return;let up=20;$$('.pbar,.mubar').forEach(p=>{const r=p.getBoundingClientRect();if(r.height&&r.top<innerHeight&&r.bottom>innerHeight-20-t.offsetHeight)up=Math.max(up,innerHeight-r.top+12)});t.style.bottom=Math.max(20,Math.min(up,innerHeight-t.offsetHeight-8))+'px'}
addEventListener('scroll',toastPlace,{passive:true,capture:true});addEventListener('resize',toastPlace);
function toast(msg,o={}){const el=document.createElement('div');el.className='toast '+(o.k||'');el.innerHTML=`${ic(o.k==='bad'?'alert':o.k==='info'?'info':'check',18)}<span>${esc(msg)}</span>${o.undo?'<button>Undo</button>':''}${o.btn?`<button data-a="${o.btn.a}">${esc(o.btn.label)}</button>`:''}`;if(o.undo)el.querySelector('button').onclick=()=>{o.undo();el.remove()};$('#toasts').appendChild(el);requestAnimationFrame(toastPlace);setTimeout(()=>el.remove(),o.k==='bad'?12000:o.btn?15000:o.undo?7000:4500)}
function updBtn(){const b=$('#updbtn');if(!b)return;const on=!!(S.upd&&S.upd.available);b.hidden=!on;b.classList.toggle('pulse',on);if(on)b.title=`Install Panelito ${S.upd.latest} (you have ${S.upd.current})`;updBanner()}
function updBanner(){const el=$('#updban');if(!el)return;const u=S.upd;let later='';try{later=localStorage.getItem('rp.updLater')||''}catch(e){}
 const show=!!(u&&u.available&&later!==u.latest);el.hidden=!show;if(!show){el.innerHTML='';return}
 el.innerHTML=`<div class="updban" role="status"><span class="ubic">${ic('download',20)}</span><div class="grow"><b>Panelito ${esc(u.latest)} is ready</b><div class="sm">You have ${esc(u.current)}. Updating takes about a minute; Panelito closes and opens again by itself.</div></div><button class="btn sm gh" data-a="updLater">Later</button><button class="btn pri" data-a="updNow">${ic('download',16)}Update now</button></div>`}
function updPoll(){S.updAt=Date.now();api('update_check').then(u=>{if(!u.ok)return;const was=S.upd&&S.upd.latest;S.upd=u;buildAlerts();updBtn();if(u.available&&was!==u.latest)toast(`Panelito ${u.latest} is ready.`,{k:'info',btn:{label:'Update now',a:'updNow'}})})}
const mitem=(a,v,i,l,c='')=>`<button class="mitem ${c}" data-a="${a}" data-v="${esc(v)}">${ic(i,16)}${l}</button>`;
function palette(){S.pal={q:'',i:0};$('#modal').innerHTML=`<div class="ov" data-a="ovClick" style="padding-top:12vh"><div class="pal" role="dialog" aria-modal="true" aria-label="Search and commands"><label class="palin">${ic('search',20)}<input id="palq" data-in="palq" placeholder="Search pages, players, mods, actions…" autocomplete="off" aria-label="Search"><kbd>Esc</kbd></label><div class="palr" id="palr" role="listbox"></div></div></div>`;palR();setTimeout(()=>$('#palq').focus(),20)}
function palItems(){const q=S.pal.q.trim().toLowerCase();const A=[];navItems().forEach(([v,l,i])=>A.push({g:'Go to',l,i,run:()=>go(v)}));A.push({g:'Appearance',l:'Theme and layout',i:'palette',run:()=>lookDlg()});A.push({g:'Appearance',l:document.documentElement.dataset.density==='compact'?'Switch to normal layout':'Switch to compact layout',i:'palette',run:()=>setLook('density',document.documentElement.dataset.density==='compact'?'normal':'compact')});THEMES.forEach(([k,l])=>A.push({g:'Appearance',l:'Theme: '+l,i:'palette',run:()=>setLook('theme',k)}));
 if(S.me&&S.me.can_control)A.push({g:'Actions',l:'Restart the server',i:'restart',run:restartDlg});
 A.push({g:'Actions',l:'Refresh CPU and memory',i:'cpu',run:qpStatus});if(isMod())A.push({g:'Actions',l:'Open server_config.json',i:'file',run:()=>openFile(SRV_CFG)},{g:'Actions',l:'Browse the Workshop',i:'globe',run:()=>{S.modTab='workshop';go('mods')}});if(isOwner())A.push({g:'Actions',l:'Add a team member',i:'userplus',run:()=>addDlg()});A.push({g:'Actions',l:'Show the qPanel window',i:'ext',run:()=>api('show_qpanel')});
 const res=q?A.filter(x=>x.l.toLowerCase().includes(q)):A;
 if(q){S.players.filter(p=>p.name.toLowerCase().includes(q)||(p.identity||'').includes(q)).slice(0,6).forEach(p=>res.push({g:'Players online',l:p.name,sub:sid(p.identity),av:p.name,run:()=>{go('players');openPlayer(p.id)}}));(S.mods||[]).filter(m=>m.name.toLowerCase().includes(q)).slice(0,6).forEach(m=>res.push({g:'Mods',l:m.name,sub:m.on?'On':'Off',i:'package',run:()=>{go('mods');openMod(m.modId)}}))}return res}
function palR(){const it=palItems();S.pal.items=it;S.pal.i=Math.min(S.pal.i,Math.max(0,it.length-1));let g='',h='';it.forEach((x,i)=>{if(x.g!==g){g=x.g;h+=`<div class="palg">${g}</div>`}h+=`<button class="palo ${i===S.pal.i?'on':''}" role="option" aria-selected="${i===S.pal.i}" data-a="palRun" data-v="${i}">${x.av?av(x.av,24):ic(x.i,17)}${esc(x.l)}${x.sub?`<small>${esc(x.sub)}</small>`:''}</button>`});$('#palr').innerHTML=h||'<div class="empty">No results.</div>';$('#palr .palo.on')?.scrollIntoView({block:'nearest'})}
/* One choice in the restart and stop popups */
const opt=(k,icon,l,txt,o={})=>`<label class="ropt r-${k}"${o.tip?` title="${o.tip}"`:''}><input type="radio" name="${o.name||'rs'}" value="${k}" data-ch="${o.name||'rs'}Pick"${o.on?' checked':''}><span class="ropt-i">${ic(icon,20)}</span><span class="ropt-t"><b>${l}${o.tag?`<em>${o.tag}</em>`:''}</b><span>${txt}</span></span><span class="ropt-d" aria-hidden="true"></span></label>`;
const backTo=()=>{const sv=S.saves||{};return sv.newest?`the newest save (<span data-live="savenew">${esc(ago(sv.newest))}</span>)`:'the newest save'};
/* Restart popup: one choice per way to restart. Fresh start opens its warning and needs the box ticked */
function restartDlg(){if(S.phase){toast('The server is already busy: '+S.phase.label.toLowerCase()+'.');return}
 closeDrawer();const d=S.mods?modDiff().length:0,on=online(),save=canSave();
 modal(`<header><span class="mi rose">${ic('restart',20)}</span><div><h2>Restart the server</h2><div class="mut sm">${on?'<b data-live="players"></b> players online will be disconnected.':'The server isn\'t answering right now.'}</div></div></header>
 <div class="bdy rs">${d?`<div class="rsnote">${ic('alert',16)}<span>${d} mod change${d>1?'s are':' is'} not applied yet and won't be included.</span></div>`:''}
  <div class="ropts" role="radiogroup" aria-label="How to restart">
  ${save?opt('save','save','Save, then restart','Keeps all progress. If the save fails, nothing restarts.',{on:true,tag:'Recommended',tip:'Asks the server to save the world and restarts it once the save is confirmed.'}):''}
  ${opt('now','bolt',save?'Restart without saving':'Restart',`Goes back to ${backTo()}.`,{on:!save,tip:'Sends the restart right away.'})}
  ${isMod()?opt('fresh','undo','Fresh start','Begins a brand-new campaign. The current saves are archived.',{tip:'Stops the server, waits for its last save, moves this scenario\'s saves to panel/save-archive and starts it again.'}):''}</div>
  <div class="rsfresh" id="rsfresh" hidden></div></div>
 <footer><button class="btn gh" data-a="closeModal">Cancel</button><button class="btn pri" data-a="rsGo" id="rsgo"></button></footer>`);rsSync();paint()}
/* Start popup, for modders: carry on from the newest save or begin a new campaign. Admins have no choice to make */
function startDlg(){if(S.phase){toast('The server is already busy: '+S.phase.label.toLowerCase()+'.');return}
 if(!isMod()){srvCmd('start');return}
 closeDrawer();modal(`<header><span class="mi rose">${ic('play',20)}</span><div><h2>Start the server</h2><div class="mut sm">The server isn't answering right now.</div></div></header>
 <div class="bdy rs"><div class="ropts" role="radiogroup" aria-label="How to start">
  ${opt('start','play','Start',`Carries on from ${backTo()}.`,{on:true,tip:'Sends the start right away.'})}
  ${opt('fresh','undo','Fresh start','Begins a brand-new campaign. The current saves are archived.',{tip:'Makes sure the server is stopped, moves this scenario\'s saves to panel/save-archive and starts it.'})}</div>
  <div class="rsfresh" id="rsfresh" hidden></div></div>
 <footer><button class="btn gh" data-a="closeModal">Cancel</button><button class="btn pri" data-a="rsGo" id="rsgo"></button></footer>`);rsSync();paint()}
function rsSync(){const k=($('input[name=rs]:checked')||{}).value,f=$('#rsfresh'),b=$('#rsgo');if(!f||!b)return;const fr=k==='fresh';f.hidden=!fr;if(fr&&!f.innerHTML)rsFresh();
 b.textContent=k==='save'?'Save and restart':fr?'Start fresh campaign':k==='start'?'Start server':'Restart now';b.className='btn '+(fr?'dan solid':'pri');b.disabled=fr&&!$('#rsok')?.checked}
/* Stop popup: save first when the server can, otherwise a plain confirmation */
function stopDlg(){if(S.phase){toast('The server is already busy: '+S.phase.label.toLowerCase()+'.');return}
 closeDrawer();const save=canSave();
 modal(`<header><span class="mi bad">${ic('stop',20)}</span><div><h2>Stop the server</h2><div class="mut sm">${online()?'<b data-live="players"></b> players online will be disconnected. ':''}It stays off until someone starts it or a scheduled restart runs.</div></div></header>
 ${save?`<div class="bdy rs"><div class="ropts" role="radiogroup" aria-label="How to stop">
  ${opt('save','save','Save, then stop','Keeps all progress. If the save fails, the server keeps running.',{name:'st',on:true,tag:'Recommended',tip:'Asks the server to save the world and stops it once the save is confirmed.'})}
  ${opt('now','bolt','Stop without saving',`The next start goes back to ${backTo()}.`,{name:'st',tip:'Sends the stop right away.'})}</div></div>`:''}
 <footer><button class="btn gh" data-a="closeModal">Cancel</button><button class="btn dan solid" data-a="stGo" id="stgo">Stop server</button></footer>`);stSync();paint()}
function stSync(){const k=($('input[name=st]:checked')||{}).value,b=$('#stgo');if(b)b.textContent=k==='save'?'Save and stop':'Stop server'}
async function rsFresh(){const f=$('#rsfresh');f.innerHTML='<div class="mut sm">Looking up the saves…</div>';const r=await call('fresh_start_info');if(!f.isConnected)return;
 if(!r.ok){f.innerHTML=`<div class="mut sm">Couldn't look up the saves. ${esc(r.error||'')}</div>`;return}
 const name=(r.scenario||'').replace(/^\{[0-9A-Fa-f]{16}\}/,'').split('/').pop().replace(/\.conf$/,'')||'this scenario';
 f.innerHTML=`<b>${ic('alert',17)}Everyone loses this campaign's progress</b><div>Bases, structures, vehicles and supplies in <b>${esc(name)}</b> start over.</div>
 <div class="mut" title="To undo it, stop the server and move the folder from panel/save-archive back to profile/profile/.save/game.">${r.points?`${r.points} save point${r.points===1?'':'s'} (newest ${esc(ago(r.newest))}) will be moved to <span class="mono">panel/save-archive</span>, not deleted.`:'There are no saves yet, so nothing will be moved.'}</div>
 <label><input type="checkbox" id="rsok" data-ch="freshOk"> I understand the campaign starts over for everyone</label>`}
function showGate(msg){$('#gate').hidden=false;if(msg)$('#gatemsg').textContent=msg}

/* ================= actions ================= */
const A2={
 qzInfo:()=>{closePop();modal(`<header><span class="mi">${ic('info',20)}</span><div><h2>Qonzer status</h2><div class="mut sm">What Panelito can reach right now.</div></div></header><div class="qzbody" id="qzbody">${qzBody()}</div><footer><button class="btn gh" data-a="closeModal">Close</button><button class="btn pri" data-a="qzCheck" id="qzcheck">Check now</button></footer>`)},
 qzCheck:async()=>{const b=$('#qzcheck');if(b){b.disabled=true;b.textContent='Checking…'}
  const [r]=await Promise.all([api('qonzer_check_now'),qpStatus(true)]);
  if(r.ok){S.sftp=r.sftp||{};S.sftpAt=Date.now();S.a2s=r.a2s||{}}
  paint();const bad=qzRows().filter(x=>x.k==='bad');
  toast(!r.ok?r.error:bad.length?`Still down: ${bad.map(x=>x.name).join(', ')}.`:'Everything answers.',{k:!r.ok||bad.length?'bad':''});
  if(b){b.disabled=false;b.textContent='Check now'}},
 noop(){},go:t=>go(t.dataset.v),openSide:()=>$('#app').classList.add('open'),closeSide:()=>$('#app').classList.remove('open'),
 palette,palRun:t=>{const x=S.pal.items[+t.dataset.v];closeModal();x&&x.run()},
 ovClick:(t,e)=>{if(e.target===t)closeModal()},closeModal,closeDrawer,
 showQp:()=>api('show_qpanel'),reconnect:()=>connect(),
 copy:t=>{copyText(t.dataset.v);toast('Copied '+(t.dataset.v.length>44?t.dataset.v.slice(0,44)+'…':t.dataset.v))},
 notifs:t=>{const al=S.alerts.filter(a=>!S.dismissed.has(a.id));pop(t,`<div style="padding:8px 10px"><b>Needs attention</b></div>${al.length?al.map(a=>`<button class="ntf unr" data-a="${a.a||'noop'}" data-v="${esc(a.v||'')}"><span class="ai ${a.k}">${ic(a.i,16)}</span><span><b style="font-weight:600">${esc(a.t)}</b><div class="mut sm">${esc(a.s)}</div></span></button>`).join(''):'<div class="empty sm">All clear.</div>'}`,380)},
 meMenu:t=>pop(t,`<div style="padding:10px"><b>${esc(S.me?S.me.user:'')}</b><div class="dim sm">${S.me?(S.me.is_owner?'Owner':S.me.role==='modder'?'Modder':'Admin')+' · v'+esc(S.me.version):''}</div></div><div class="msep"></div>${mitem('palette','','search','Search and commands')}${mitem('lookDlg','','palette','Appearance: theme and layout')}${isMod()?mitem('featDlg','','sliders','Panelito features'):''}${mitem('updCheck','','download','Check for panel updates')}${mitem('shortcut','','ext','Create desktop shortcut')}${mitem('showQp','','globe','Show the qPanel window')}${mitem('reconnect','','restart','Reconnect')}<div class="msep"></div>${mitem('logoutDlg','','logout','Log out / switch account','dng')}`,270),
 logoutDlg:()=>{closePop();modal(`<header><span class="mi rose">${ic('logout',20)}</span><div><h2>Log out of ${esc(S.me?S.me.user:'qPanel')}?</h2><div class="mut sm">The panel forgets this qPanel login on this PC. The qPanel window opens so you, or someone else, can log in with another account. Unsaved drafts are lost.</div></div></header><footer><button class="btn gh" data-a="closeModal">Cancel</button><button class="btn pri" data-a="doLogout">Log out</button></footer>`)},
 doLogout:async()=>{closeModal();timers.forEach(clearInterval);timers=[];await closeAllTabs();FX.tabs=[];const r=await call('logout');if(r.ok)location.replace(location.pathname+'?loggedout')},
 updCheck:async()=>{closePop();const r=await call('update_check');if(r.ok){S.upd=r;buildAlerts();updBtn();toast(r.available?`Version ${r.latest} is ready.`:r.message||'You have the newest version.',{k:'info',btn:r.available?{label:'Update now',a:'updNow'}:null})}},
 updNow:async()=>{const b=$('#updbtn');if(b){b.disabled=true;b.lastChild.textContent='Updating…'}$$('#updban .btn').forEach(x=>x.disabled=true);const r=await call('update_now');if(r.ok)toast(r.message);else if(b){b.disabled=false;b.lastChild.textContent='Update'}},
 shortcut:async()=>{closePop();const r=await call('make_shortcut');if(r.ok)toast(r.message)},
 range:t=>{S.range=t.dataset.v;S.hov=null;$$('[data-a=range]').forEach(b=>{b.classList.toggle('on',b.dataset.v===S.range);b.setAttribute('aria-pressed',b.dataset.v===S.range)});$('#ctip').hidden=true;loadHist()},
 dismiss:t=>{S.dismissed.add(t.dataset.v);buildAlerts();paint()},
 qpRefresh:()=>qpStatus(),
 restartDlg,doRestart:()=>{closeModal();srvCmd('restart')},
 stopDlg,stGo:()=>{const k=($('input[name=st]:checked')||{}).value;closeModal();if(k==='save')saveThen('stop');else srvCmd('stop')},
 doStop:()=>{closeModal();srvCmd('stop')},startSrv:startDlg,
 /* fresh start + Everdead save checks */
 rsGo:()=>{const k=($('input[name=rs]:checked')||{}).value;if($('#rsgo')?.disabled)return;if(k==='fresh'){A2.doFresh();return}closeModal();if(k==='save')saveThen('restart');else srvCmd(k==='start'?'start':'restart')},
 doFresh:async()=>{closeModal();const up=online();const r=await call('server_command','stop');if(!r.ok)return;
  S.phase={kind:'fresh',t0:Date.now(),down:!up,downAt:up?0:Date.now(),label:up?'Stopping':'Waiting for the last save'};paint(true);toast('Fresh start: stopping the server.')},
 savesCheck:async t=>{if(t){t.disabled=true}S.savesAt=0;await loadSaves(true);toast(S.saves&&S.saves.error?S.saves.error:S.saves&&S.saves.enabled?({ok:'Checked: world saves are working.',warn:'Checked: see the warnings on the card.',bad:'Checked: progress is not being saved.'})[S.saves.status]:'Save checks are off.',{k:S.saves&&S.saves.status==='bad'?'bad':'info'})},
 featDlg:async()=>{closePop();const r=await call('features');if(!r.ok)return;const v=r.everdead_saves;const cur=v===true?'on':v===false?'off':'auto';
  const opt=(k,l,d)=>`<label class="fopt"><input type="radio" name="fevd" value="${k}" ${cur===k?'checked':''} data-ch="featPick"><span><b>${l}</b><span class="mut sm">${d}</span></span></label>`;
  modal(`<header><span class="mi">${ic('sliders',20)}</span><div><h2>Panelito features</h2><div class="mut sm">Mod-specific extras. Shared by the whole team.</div></div></header>
  <div class="bdy" style="gap:0"><h3 class="fh" title="The Saves card on the overview, its alerts and the version checks for Project Outbreak Everdead and the Everdead Persistence Fix mod.">Everdead save checks</h3>
  ${opt('auto','Automatic','On while the server runs Everdead or has the save fix in its mod list. Off otherwise.')}${opt('on','Always on','Show the Saves card even when the server runs another scenario.')}${opt('off','Off','Hide the Saves card and its alerts. Use this if you no longer play Everdead.')}
  <div class="dim sm" style="margin-top:10px">Fresh start isn't affected: it works with any scenario.</div></div>
  <footer><button class="btn gh" data-a="closeModal">Close</button></footer>`)},
 /* console */
 conF:t=>{S.conF=t.dataset.v;$$('[data-a=conF]').forEach(b=>b.classList.toggle('on',b.dataset.v===S.conF));$('#log').innerHTML=conLines();$('#log').scrollTop=1e9},
 follow:t=>{S.follow=!S.follow;t.classList.toggle('on',S.follow);t.setAttribute('aria-pressed',S.follow);if(S.follow)$('#log').scrollTop=1e9},
 pauseCon:t=>{S.paused=!S.paused;t.innerHTML=S.paused?ic('play',14)+'Resume':ic('pause',14)+'Pause';if(!S.paused){$('#log').innerHTML=conLines();$('#log').scrollTop=1e9}},
 sendCmd:()=>{const i=$('#cmd');runCmd(i.value);i.value='';$('#sugg').hidden=true},qcmd:t=>runCmd(t.dataset.v),cmdAnyway:()=>{const c=S.askCmd;S.askCmd='';closeModal();if(c)runCmd(c,true)},
 sug:t=>{const i=$('#cmd');i.value=t.dataset.v+' ';i.focus();$('#sugg').hidden=true},
 /* players */
 pTab:t=>{S.pTab=t.dataset.v;render();if(S.pTab==='bans')loadBans();if(S.pTab==='recent')loadSessions()},
 pF:t=>{S.pF=t.dataset.v;$$('[data-a=pF]').forEach(b=>b.classList.toggle('on',b.dataset.v===S.pF));$('#pbody').innerHTML=pRows()},
 refreshPlayers:()=>pollPlayers(),openPlayer:t=>openPlayer(t.dataset.v),
 kickDlg:t=>kickDlg([t.dataset.v]),banDlg:t=>banDlg([t.dataset.v]),kickSel:()=>kickDlg([...S.sel]),banSel:()=>banDlg([...S.sel]),
 copySel:()=>{copyText([...S.sel].map(id=>P(id)?.identity).filter(Boolean).join('\n'));toast(`Copied ${S.sel.size} Identity IDs`)},
 clearSel:()=>{S.sel.clear();$('#pbody').innerHTML=pRows();$('#bulk').innerHTML=bulk()},
 copyAll:()=>{copyText(S.players.map(p=>`${p.name}\t${p.identity}`).join('\n'));toast(`Copied ${S.players.length} names and Identity IDs`)},
 bdur:t=>{S.bf.d=S.bf.pill=t.dataset.v;S.bf.bad=null;const n=$('#bnum');if(n)n.value='';updBan()},brea:t=>{S.bf.r=t.dataset.v;$('#breason').value=t.dataset.v;updBan()},
 doBan:async()=>{const f=S.bf;if(f.bad)return;if(!f.r.trim()){$('#breason').focus();toast('Write a reason first.',{k:'bad'});return}closeModal();closeDrawer();let ok=0;for(const id of f.ids){const p=P(id);const r=await call('ban',id,f.d,f.r,p?p.name:id);if(r.ok)ok++}if(ok)toast(`Banned ${ok} player${ok>1?'s':''}.`);S.sel.clear();S.bans=null;pollPlayers()},
 doKick:async()=>{closeModal();closeDrawer();let ok=0;for(const id of S.kf.ids){const p=P(id);const r=await call('kick',id,p?p.name:id);if(r.ok)ok++}if(ok)toast(`Kicked ${ok} player${ok>1?'s':''}.`);S.sel.clear();pollPlayers()},
 loadBans:()=>loadBans(),
 unban:async t=>{const uid=t.dataset.v;modal(`<header><span class="mi rose">${ic('ban',20)}</span><div><h2>Unban?</h2><div class="mut sm mono">${esc(uid)}</div></div></header><footer><button class="btn gh" data-a="closeModal">Cancel</button><button class="btn pri" data-a="doUnban" data-v="${esc(uid)}">Unban</button></footer>`)},
 doUnban:async t=>{closeModal();const r=await call('unban',t.dataset.v);if(r.ok){toast('Unbanned.');loadBans()}},
 addDlg:t=>addDlg(t&&t.dataset?t.dataset.v:''),
 /* mods */
 modTab:t=>{S.modTab=t.dataset.v;$$('[data-a=modTab]').forEach(b=>{b.classList.toggle('on',b.dataset.v===S.modTab);b.setAttribute('aria-selected',b.dataset.v===S.modTab)});refreshMods();if(S.modTab==='workshop'&&!S.ws)wsSearch(S.wq);if(S.modTab==='saved')loadFavs(S.favs.ok);if(S.modTab==='budget')loadBudget()},
 favMenu:t=>{if(!S.favs.ok){loadFavs().then(()=>{if(S.favs.ok)pop(t,favMenuH(t.dataset.v),270)});return}pop(t,favMenuH(t.dataset.v),270)},
 favFromMenu:t=>{const id=t.dataset.v,b=$(`.mrow [data-heart="${id}"]`);closePop();if(b)A2.favMenu(b)},
 favTog:t=>{const id=t.dataset.v,l=t.dataset.l,on=t.getAttribute('aria-checked')==='true',snap=favSnap(id);const box=me=>l?(me.lists.find(x=>x.id===l)||{mods:[]}):{get mods(){return me.favs},set mods(v){me.favs=v}};
  favEdit(on?'drop':'put',on?{list:l,ids:[id]}:{list:l,mods:[snap]},me=>{const b=box(me);b.mods=on?b.mods.filter(m=>m.id!==id):b.mods.concat({...snap,at:new Date().toISOString()})});$('#pop').innerHTML=favMenuH(id)},
 favNewWith:async t=>{const id=t.dataset.v,n=$('#fvnew').value.trim();if(!n){$('#fvnew').focus();return}const r=await favEdit('new',{name:n,mods:[favSnap(id)]});if(r.ok){closePop();toast(`Saved to the new list "${n}"`)}},
 favWho:t=>{S.fv={who:t.dataset.v,list:''};refreshMods()},favList:t=>{S.fv.list=t.dataset.v;refreshMods()},
 favNew:()=>{S.favSeed=null;favNameDlg('New list','A group of mods to look at or add later. Teammates can see it.','','Create list','favNewGo')},
 favNewGo:async()=>{const n=$('#fvname').value.trim();if(!n){$('#fvname').focus();return}const r=await favEdit('new',{name:n,mods:S.favSeed||[]});if(r.ok){S.favSeed=null;S.fv={who:'',list:r.list};closeModal();refreshMods();toast(`List "${n}" created`)}},
 favRename:()=>{const v=favView();favNameDlg('Rename list','',v.l.name,'Rename','favRenameGo')},
 favRenameGo:async()=>{const n=$('#fvname').value.trim(),v=favView();if(!n||!v.l)return;const r=await favEdit('rename',{list:v.l.id,name:n});if(r.ok)closeModal()},
 favDel:async()=>{const l=favView().l;S.fv.list='';const r=await favEdit('delete',{list:l.id},me=>{me.lists=me.lists.filter(x=>x.id!==l.id)});if(r.ok)toast(`List "${l.name}" deleted`,{undo:()=>favEdit('new',{name:l.name,mods:l.mods})})},
 favDrop:async t=>{const v=favView(),id=t.dataset.v,m=v.mods.find(x=>x.id===id),l=v.l?v.l.id:'';const r=await favEdit('drop',{list:l,ids:[id]},me=>{if(l){const b=me.lists.find(x=>x.id===l);b.mods=b.mods.filter(x=>x.id!==id)}else me.favs=me.favs.filter(x=>x.id!==id)});if(r.ok)toast(`${m.name} removed from ${v.name}`,{undo:()=>favEdit('put',{list:l,mods:[m]})})},
 favCopy:()=>{const v=favView();S.favSeed=v.mods.map(({at,...m})=>m);favNameDlg('Copy to my lists',`${v.mods.length} mods from ${v.who.user}. Your copy won't change when theirs does.`,v.l?v.l.name:`${v.who.user}'s favorites`,'Copy list','favNewGo')},
 favAdd:t=>{const m=favView().mods.find(x=>x.id===t.dataset.v);addMany([m])},favAddAll:()=>addMany(favView().mods),
 wsPage:t=>wsGo(+t.dataset.v),
 updLater:()=>{try{localStorage.setItem('rp.updLater',S.upd.latest)}catch(e){}updBanner();toast('OK. The Update button stays in the top bar.',{k:'info'})},
 sbHelp:()=>{S.sbHelp=!S.sbHelp;refreshMods();$('[data-a=sbHelp]')?.focus()},sbTool:async()=>{const r=await call('get_test_tool');if(r.ok)toast('Steam opens the install window. The test buttons turn on by themselves when it is done.',{k:'info'})},sbJump:t=>{const r=$(`[data-sbr="${t.dataset.v}"]`);if(!r)return;r.scrollIntoView({block:'center',behavior:'smooth'});r.classList.remove('hit');void r.offsetWidth;r.classList.add('hit')},sbDir:()=>{S.sbRev=!S.sbRev;document.activeElement?.blur?.();refreshMods();$('.sdir')?.focus()},goBudget:()=>{S.modTab='budget';go('mods');loadBudget()},sbTest:()=>sbRun(false),sbQuick:()=>sbRun(true),sbGo:t=>{closeModal();sbRun(S.sbNeed,!!t.dataset.v)},sbClear:async()=>{const r=await call('script_clear');if(r.ok){toast('Deleted',{k:'ok'});loadBudget()}},sbCount:async()=>{const l=S.mods.filter(m=>m.on&&sbCost(m.modId)==null).map(m=>({id:m.modId,name:m.name,version:sbVer(m),pin:!!m.version})),n=await sbAsk(l);if(!n.ok)return;const r=await call('script_get',l);if(r.ok){S.sb.test={running:true,text:'Contacting the Workshop',get:{done:0,size:n.size}};refreshMods();loadBudget()}},mcGet:t=>mcRun(t.dataset.v,'get'),mcTry:t=>mcRun(t.dataset.v,'try'),sbStop:async()=>{await call('script_test_stop');loadBudget()},sbFresh:()=>loadBudget(true),
 modTog:t=>{const m=S.mods.find(x=>x.modId===t.dataset.v);setMod(m.modId,{on:!m.on})},
 modOn:t=>setMod(t.dataset.v,{on:true}),addDep:t=>{const[id,name]=t.dataset.v.split('|');addMod(id,name)},
 modUpd:t=>setMod(t.dataset.v,{version:minfo(t.dataset.v).version}),
 updAll:()=>{S.mods=S.mods.map(m=>m.version&&minfo(m.modId).version?{...m,version:minfo(m.modId).version}:m);refreshMods();toast('Pinned mods moved to their newest version in the draft.')},
 checkUpd:async()=>{toast('Checking the Workshop…',{k:'info'});const keep=S.mods;await loadMods(false,true);if(keep&&S.saved){S.mods=keep;refreshMods()}toast('Workshop info is up to date.')},
 modMove:t=>{const i=S.mods.findIndex(m=>m.modId===t.dataset.v),j=i+ +t.dataset.d;if(j<0||j>=S.mods.length)return;const a=S.mods.slice();[a[i],a[j]]=[a[j],a[i]];S.mods=a;refreshMods()},
 modMenu:t=>{const m=S.mods.find(x=>x.modId===t.dataset.v);pop(t,`${mitem('openMod',m.modId,'info','Details and versions')}${m.version&&minfo(m.modId).version!==m.version?mitem('modUpd',m.modId,'download','Pin to '+minfo(m.modId).version):''}${m.version?mitem('modUnpin',m.modId,'pin','Unpin: always newest'):''}${mitem('favFromMenu',m.modId,'heart','Save to a list')}${mitem('mfNeedsOf',m.modId,'package','Show what it needs')}${mitem('mfUsersOf',m.modId,'package','Show what needs it')}${mitem('wsOpen',m.modId,'ext','Open on the Workshop')}${mitem('copy',m.modId,'copy','Copy Workshop ID')}<div class="msep"></div>${mitem('modDel',m.modId,'trash','Remove','dng')}`,250)},
 modUnpin:t=>{closePop();setMod(t.dataset.v,{version:''})},
 modDel:t=>{closePop();closeDrawer();if(S.full===t.dataset.v&&$('.mxl'))closeModal();const id=t.dataset.v,prev=S.mods.slice(),n=(S.mods.find(m=>m.modId===id)||{}).name;S.mods=S.mods.filter(m=>m.modId!==id);refreshMods();toast(`${n} removed from the draft`,{undo:()=>{S.mods=prev;refreshMods()}})},
 openMod:t=>{closePop();openMod(t.dataset.v)},modDet:(t,e)=>{e&&e.preventDefault();e&&e.stopPropagation();closePop();openMod(t.dataset.v)},addMod:t=>{closeDrawer();addMod(t.dataset.v)},
 discardMods:()=>{const prev=S.mods,ps=S.scenario;S.mods=S.saved.map(m=>({...m}));S.scenario=S.savedScenario;refreshMods();toast('Draft discarded',{undo:()=>{S.mods=prev;S.scenario=ps;refreshMods()}})},
 reviewMods,
 applyMods:async()=>{const w=$('input[name=when]:checked').value,note=$('#mnote').value.trim();closeModal();const r=await call('apply_mods',S.mods,S.scenario!==S.savedScenario?S.scenario:'',note);if(!r.ok)return;toast(r.message);await loadMods(true);if(w==='now')srvCmd('restart')},
 loadPreset:t=>{const p=S.presets[+t.dataset.v];const prev=S.mods;S.mods=p.mods.map(m=>({modId:m.modId,name:m.name,version:m.version||'',on:m.on!==false}));S.modTab='installed';render();toast(`"${p.name}" loaded as a draft`,{undo:()=>{S.mods=prev;refreshMods()}});const miss=S.mods.filter(m=>!S.info[m.modId]).map(m=>m.modId);miss.slice(0,10).forEach(id=>api('workshop_mod',id).then(r=>{if(r.ok){S.info[id]=r.mod;refreshMods()}}))},
 delPreset:async t=>{const i=+t.dataset.v,p=S.presets[i];const next=S.presets.filter((_,k)=>k!==i);const r=await call('save_presets',next);if(r.ok){S.presets=next;refreshMods();toast(`Preset "${p.name}" deleted`)}},
 savePreset:()=>modal(`<header><span class="mi rose">${ic('layers',20)}</span><div><h2>Save as preset</h2><div class="mut sm">${S.mods.length} mods, in this order, with their versions. Shared with the team.</div></div></header><div class="bdy"><div class="fld"><label for="pn">Name</label><input class="in" id="pn" placeholder="e.g. Weekend event"></div></div><footer><button class="btn gh" data-a="closeModal">Cancel</button><button class="btn pri" data-a="doPreset">Save preset</button></footer>`),
 doPreset:async()=>{const n=$('#pn').value.trim()||'New preset';const next=S.presets.concat([{name:n,by:S.me.user,at:new Date().toISOString(),mods:S.mods.map(m=>({...m}))}]);closeModal();const r=await call('save_presets',next);if(r.ok){S.presets=next;refreshMods();toast(`Preset "${n}" saved`)}},
 /* config */
 cfgJson:()=>{if(cfgKeys().length){toast('Save or discard the form changes first.',{k:'bad'});return}openFile(SRV_CFG)},
 cfSw:t=>{const k=t.dataset.k;S.cfgVals[CF2[k]]=!cv(k);t.setAttribute('aria-checked',!!cv(k));cfgMark()},
 pwEye:async t=>{const k=t.dataset.v,i=$('#pw-'+k);if(i.type==='text'){i.type='password';i.value='••••••••••••';t.innerHTML=ic('eye',17);return}const r=await call('config_reveal',k);if(r.ok){i.type='text';i.value=r.value;t.innerHTML=ic('eyeoff',17)}},
 pwRot:t=>{const k=t.dataset.v;modal(`<header><span class="mi rose">${ic('key',20)}</span><div><h2>New ${k==='admin'?'admin':'RCON'} password</h2><div class="mut sm">${k==='admin'?'Anyone using #login with the old password loses admin. People on the admins list are not affected.':'The panel reads the RCON password from qPanel. If qPanel keeps showing the old one after the restart, the panel loses RCON until they match.'} Applies at the next restart.</div></div></header><footer><button class="btn gh" data-a="closeModal">Cancel</button><button class="btn pri" data-a="doRot" data-v="${k}">Write a new password</button></footer>`)},
 doRot:async t=>{closeModal();const r=await call('config_new_password',t.dataset.v);if(r.ok)toast(r.message)},
 admRm:t=>{S.cfgVals[CF2.admins]=(cv('admins')||[]).filter(x=>x!==t.dataset.v);render()},
 admAdd:t=>{const have=new Set(cv('admins')||[]);const l=S.players.filter(p=>p.identity&&!have.has(p.identity));pop(t,`<div class="palg">Players online</div>${l.length?l.slice(0,14).map(p=>`<button class="mitem" data-a="admPick" data-v="${esc(p.identity)}">${av(p.name,22)}${esc(p.name)}<span class="dim mono" style="margin-left:auto;font-size:12px">${sid(p.identity)}</span></button>`).join(''):'<div class="empty sm">No one to add.</div>'}`,330)},
 admPick:t=>{S.cfgVals[CF2.admins]=(cv('admins')||[]).concat([t.dataset.v]);closePop();render()},
 cfgDiscard:()=>{S.cfgVals=JSON.parse(JSON.stringify(S.cfg.values));render();toast('Changes discarded')},
 cfgReview:()=>{const ks=cfgKeys();const before={},after={};ks.forEach(k=>{before[CF2[k]]=cs(k);after[CF2[k]]=cv(k)});modal(`<header><span class="mi rose">${ic('sliders',20)}</span><div><h2>Save server_config.json</h2><div class="mut sm">${ks.length} change${ks.length>1?'s':''} · a backup of the current file is kept</div></div></header><div class="bdy">${diffH(lineDiff(mask(JSON.stringify(before,null,2)),mask(JSON.stringify(after,null,2))))}<div class="fld"><label for="cnote">Note for the audit log</label><input class="in" id="cnote" placeholder="e.g. More slots for the weekend"></div></div><footer><button class="btn gh" data-a="closeModal">Back</button><button class="btn pri" data-a="cfgSave">Save</button></footer>`,'wide')},
 cfgSave:async()=>{const ch={};cfgKeys().forEach(k=>ch[CF2[k]]=cv(k));const note=$('#cnote').value.trim();closeModal();const r=await call('config_save',ch,note);if(r.ok){toast(r.message);S.cfg=null;render();loadCfg()}},
 cfgHist:()=>backupsDrawer(SRV_CFG),
 auditCmp:async t=>{const path=t.dataset.p;t.disabled=true;const r=await call('audit_compare',path,t.dataset.v,t.dataset.l||'');t.disabled=false;if(!r.ok)return;
  const d=t.dataset.t?new Date(t.dataset.t):null;CMP={...r,path,exp:new Set(),mode:localStorage.getItem('rp.cmpMode')||'split',who:t.dataset.u,when:d&&!isNaN(d)?`${d.getDate()} ${MON[d.getMonth()]} ${hm(d)}`:''};
  modal(`<header><span class="mi dusk">${ic('file',20)}</span><div class="grow"><h2>${esc(base(path))} · ${esc(CMP.who)}'s change</h2><div class="mut sm" id="cmpsub"></div></div><div class="seg" role="group" id="cmpmode"></div></header><div class="cmpw" id="cmpw"></div><footer><span class="dim sm grow" id="cmpnote"></span><button class="btn pri" data-a="closeModal">Close</button></footer>`,'xwide');cmpRender()},
 auditDet:t=>{const a=S.audit&&S.audit[+t.dataset.v];if(a)auditDetails(a)},
 auditCopy:t=>{const a=S.audit[+t.dataset.v];if(!a)return;copyText(JSON.stringify({time:a.time,user:a.user,action:a.action,origin:a.origin,...(a.fields||{}),source:a.origin==='qPanel'?a.source:undefined,backup:a.backup||undefined,changes:a.changes},null,2));toast('Details copied')},
 cmpMode:t=>{CMP.mode=t.dataset.v;localStorage.setItem('rp.cmpMode',CMP.mode);cmpRender()},
 cmpExp:t=>{CMP.exp.add(+t.dataset.v);cmpRender()},
 bkView:async t=>{const path=t.dataset.p,name=t.dataset.v;const r=await call('read_backup',path,name);if(!r.ok)return;const tab=FX.tabs.find(x=>x.path===path&&x.model);let mod;
  if(tab)mod=tab.model;else{const o=await call('open_file',path,false);if(!o.ok)return;if(o.part){toast('This file is too big to compare here.',{k:'bad'});return}if(!o.locked_by)api('close_file',path);const m=await monaco();const l=langOf(path);mod=m.editor.createModel(o.text,l)}
  closeDrawer();const mm=/^(\d{4})(\d\d)(\d\d)-(\d\d)(\d\d)/.exec(name);await diffModal('Backup vs now',`Left: the backup${mm?` from ${+mm[3]} ${MON[+mm[2]-1]} ${mm[4]}:${mm[5]}`:''}. Right: ${tab?'your editor':'the file as it is now'}.`,r.text,mod,langOf(path),`<button class="btn gh" data-a="bkCopy" data-v="${esc(name)}" data-p="${esc(path)}">${ic('copy',15)}Copy backup</button><button class="btn" data-a="bkRestore" data-v="${esc(name)}" data-p="${esc(path)}">${ic('undo',15)}Restore into editor</button><div class="grow"></div>`);if(!tab&&DIFF)DIFF.tmp=mod},
 bkRestore:async t=>{const path=t.dataset.p;const r=await call('read_backup',path,t.dataset.v);if(!r.ok)return;closeModal();await openFile(path);const tab=FX.tabs.find(x=>x.path===path);if(!tab||!tab.model)return;if(tab.part){toast('This file is too big to edit here, so the backup can\'t be loaded into it.',{k:'bad'});return}if(tab.locked_by||tab.lost){toast('Someone else has this file open, so it can\'t be changed now.',{k:'bad'});return}
  tab.model.pushEditOperations([],[{range:tab.model.getFullModelRange(),text:r.text}],()=>null);renderFx();toast('Backup loaded into the editor. Check it, then Save.')},
 bkCopy:async t=>{const r=await call('read_backup',t.dataset.p,t.dataset.v);if(r.ok){copyText(r.text);toast('Backup text copied')}},
 /* files */
 cd:t=>{closePop();cd(t.dataset.v)},openFile:t=>{closePop();openFile(t.dataset.v)},fxOpen:t=>{closePop();openFile(t.dataset.v)},
 fxTree:t=>{const p=t.dataset.v,n=FX.tree[p]=FX.tree[p]||{rows:null};if(n.open){n.open=false;$('#fxtree').innerHTML=treeH(ROOT,0)}else cd(p)},
 fxCollapse:()=>{Object.keys(FX.tree).forEach(k=>{if(k!==ROOT)FX.tree[k].open=false});$('#fxtree').innerHTML=treeH(ROOT,0)},
 fxTab:t=>{saveVS();FX.active=+t.dataset.i;if(FX.active<0&&!FX.rows)cd(FX.path);renderFx()},
 fxClose:t=>closeTab(+t.dataset.i),fxCloseForce:t=>{closeModal();closeTab(+t.dataset.i,true)},
 fxSort:t=>{const k=t.dataset.v;FX.dir=FX.sort===k?-FX.dir:1;FX.sort=k;$('#fxlist').innerHTML=listH()},
 fxMenu:t=>pop(t,fxMenuH(t.dataset.v,t.dataset.dir==='1'),240),
 fxAct:t=>{if(!ED)return;ED.focus();const a=ED.getAction(t.dataset.v);a&&a.run()},
 fxWrap:()=>{if(!ED)return;const w=ED.getRawOptions().wordWrap;ED.updateOptions({wordWrap:w==='on'?'off':'on'});ED.focus()},
 fxDiff:()=>{const t=curTab();if(!t||!t.model)return;if(!isDirty(t)){toast('No changes yet.',{k:'info'});return}diffModal('Your changes',`${esc(base(t.path))} · left: as saved on the server, right: your version`,t.orig,t.model,t.lang)},
 fxHist:()=>{const t=curTab();if(t)backupsDrawer(t.path)},fxProblems:()=>{if(!ED)return;ED.focus();const a=ED.getAction('editor.action.marker.next');a&&a.run()},
 fxSave:()=>saveTab(),
 takeOver:()=>{const t=curTab();modal(`<header><span class="mi bad">${ic('lock',20)}</span><div><h2>Take over ${esc(base(t.path))}?</h2><div class="mut sm">${esc(t.locked_by)} can't save until they reopen it. Their unsaved edits stay on their screen only.</div></div></header><footer><button class="btn gh" data-a="closeModal">Cancel</button><button class="btn dan solid" data-a="doTake">Take over</button></footer>`)},
 doTake:()=>{closeModal();openFile(curTab().path,true)},
 fxNew:t=>{const k=t.dataset.v;modal(`<header><span class="mi rose">${ic(k==='folder'?'folder':'file',20)}</span><div><h2>New ${k}</h2><div class="mut sm">In ${esc(FX.path.slice(ROOT.length)||'/')}</div></div></header><div class="bdy"><div class="fld"><label for="fxname">Name</label><input class="in mono" id="fxname" placeholder="${k==='folder'?'my-folder':'notes.txt'}"></div></div><footer><button class="btn gh" data-a="closeModal">Cancel</button><button class="btn pri" data-a="doFxNew" data-v="${k}">Create</button></footer>`)},
 doFxNew:async t=>{const n=$('#fxname').value.trim();if(!n){$('#fxname').focus();return}if(readonlyPath(FX.path)){toast('The panel/ folder is managed by the panel.',{k:'bad'});return}closeModal();const r=await call('file_new',FX.path,n,t.dataset.v);if(!r.ok)return;FX.rows=await fxList(FX.path);renderFx();if(t.dataset.v==='file')openFile(r.path);else toast(`Folder ${n} created`)},
 fxUpload:async()=>{if(readonlyPath(FX.path)){toast('The panel/ folder is managed by the panel.',{k:'bad'});return}toast('Pick the files to upload…',{k:'info'});const r=await call('file_upload',FX.path);if(r.ok&&r.paths.length){toast(`Uploaded ${r.paths.length} file${r.paths.length>1?'s':''} to ${base(FX.path)}${' · files that were replaced have a backup'}`);FX.rows=await fxList(FX.path);renderFx()}},
 wsOpen:(t,e)=>{e&&e.stopPropagation();closePop();api('open_workshop',t.dataset.v).then(r=>{if(r.ok)toast('Opened in your browser',{k:'info'});else toast(r.error,{k:'bad'})})},
 issToggle:()=>{S.issOpen=!S.issOpen;refreshMods()},
 addAllDeps:async()=>{const l=issues().filter(i=>i.a==='addDep');for(const i of l){const[id,name]=i.v.split("|");await addMod(id,name)}toast(`Added ${l.length} mods to the draft`,{k:'ok'})},
 mfSt:t=>{S.mf.st=t.dataset.v;refreshMods()},mfDep:t=>{S.mf.dep=t.dataset.v;refreshMods()},mfDir:()=>{S.mf.rev=!S.mf.rev;document.activeElement?.blur?.();refreshMods();$('.sdir')?.focus()},mfClear:()=>{S.mf={st:'all',dep:'',needs:'',by:'',deep:S.mf.deep,sort:'order',rev:false};S.mq='';refreshMods()},
 mfByGo:(t,e)=>{e&&e.preventDefault();S.mf.needs=t.dataset.v;S.mf.by='';refreshMods()},
 mfNeedsOf:(t,e)=>{e&&e.preventDefault();closePop();S.mf={...S.mf,st:'all',dep:'',needs:'',by:t.dataset.v};refreshMods()},mfUsersOf:t=>{closePop();S.mf={...S.mf,st:'all',dep:'',by:'',needs:t.dataset.v};refreshMods()},
 modFull:t=>modFull(t.dataset.v),modFullGo:t=>modFull(t.dataset.v),
 addModFull:async t=>{await addMod(t.dataset.v);if(S.full===t.dataset.v)modal(fullH(t.dataset.v),'mxl')},
 modOnFull:t=>{setMod(t.dataset.v,{on:true});modal(fullH(t.dataset.v),'mxl')},
 openLink:(t,e)=>{e&&e.preventDefault();api('open_link',t.dataset.v).then(r=>{if(r.ok)toast('Opened in your browser',{k:'info'})})},
 lbOpen:t=>{const i=S.info[t.dataset.v];if(!i||!i.images)return;S.lb={imgs:i.images,i:+t.dataset.i};lbShow()},
 lbStep:t=>{const L=S.lb;L.i=(L.i+ +t.dataset.d+L.imgs.length)%L.imgs.length;lbShow()},lbGo:t=>{S.lb.i=+t.dataset.i;lbShow()},
 lbClose:()=>lbClose(),lbBg:(t,e)=>{if(e.target===t||e.target.classList.contains('lbfig'))lbClose()},
 miniFollow:()=>{S.miniFollow=true;const mc=$('#minicon');if(mc)mc.scrollTop=mc.scrollHeight;$('#minifol').hidden=true},
 showRcon:()=>{S.showRcon=!S.showRcon;render()},
 lookDlg:()=>lookDlg(),lookTod:t=>{try{localStorage.setItem('rp.tod',t.dataset.v)}catch(e){}api('ui_prefs','tod',t.dataset.v);setTod();lookDlg()},lookTheme:t=>{setLook('theme',t.dataset.v);lookDlg()},lookDen:t=>{setLook('density',t.dataset.v);lookDlg()},
 fxTrash:()=>trashDrawer(),trRestore:t=>trRestore(t.dataset.v),trReplace:t=>{closeModal();trRestore(t.dataset.v,true)},trView:t=>{closeDrawer();openFile(ROOT+'/panel/trash/'+t.dataset.v)},
 fxDownload:async t=>{closePop();const r=await call('file_download',t.dataset.v);if(r.ok&&r.saved)toast(`Saved to ${r.saved}${r.size!=null?` (${size(r.size)})`:''}`)},
 fxRename:t=>{closePop();const p=t.dataset.v;if(FX.tabs.some(x=>x.path===p)){toast('Close the file\'s tab first.',{k:'bad'});return}modal(`<header><span class="mi rose">${ic('edit',20)}</span><div><h2>Rename</h2><div class="mut sm mono">${esc(p.slice(ROOT.length))}</div></div></header><div class="bdy"><div class="fld"><label for="fxname">New name</label><input class="in mono" id="fxname" value="${esc(base(p))}"></div></div><footer><button class="btn gh" data-a="closeModal">Cancel</button><button class="btn pri" data-a="doFxRename" data-v="${esc(p)}">Rename</button></footer>`);setTimeout(()=>{const i=$('#fxname');if(i){const d=i.value.lastIndexOf('.');i.setSelectionRange(0,d>0?d:i.value.length)}},40)},
 doFxRename:async t=>{const n=$('#fxname').value.trim();if(!n||n===base(t.dataset.v)){closeModal();return}closeModal();const r=await call('file_rename',t.dataset.v,n);if(r.ok){toast(`Renamed to ${n}`);const pp=parent(t.dataset.v);await fxList(pp);if(pp===FX.path)FX.rows=FX.tree[pp].rows;renderFx()}},
 fxDelete:t=>{closePop();const p=t.dataset.v,dir=(FX.rows||[]).concat(...Object.values(FX.tree).map(n=>n.rows||[])).find(f=>parent(p)&&f.name===base(p)&&f.dir);if(FX.tabs.some(x=>x.path===p)){toast('Close the file\'s tab first.',{k:'bad'});return}
  modal(`<header><span class="mi bad">${ic('trash',20)}</span><div><h2>Delete ${esc(base(p))}?</h2><div class="mut sm">${dir?'Only empty folders can be deleted.':'A copy is kept in panel/trash on the server, so it can be brought back.'}</div></div></header><footer><button class="btn gh" data-a="closeModal">Cancel</button><button class="btn dan solid" data-a="doFxDelete" data-v="${esc(p)}">Delete</button></footer>`)},
 doFxDelete:async t=>{closeModal();const p=t.dataset.v,r=await call('file_delete',p);if(r.ok){toast(`${base(p)} deleted${r.kept?' · copy kept in panel/trash':''}`);const pp=parent(p);await fxList(pp);if(pp===FX.path)FX.rows=FX.tree[pp].rows;if(FX.tree[p])delete FX.tree[p];renderFx()}},
 dfMode:t=>{if(!DIFF)return;DIFF.ed.updateOptions({renderSideBySide:t.dataset.v==='1'});$$('[data-a=dfMode]').forEach(b=>b.classList.toggle('on',b===t))},
 /* team */
 tTab:t=>{S.tTab=t.dataset.v;render()},linkDlg:t=>linkDlg(t.dataset.v),
 doLink:async t=>{const id=($('#lid2').value.trim()||$('#lid').value).trim();if(!UUIDRE.test(id)){toast('Pick a player or paste a full Identity ID.',{k:'bad'});return}closeModal();const r=await call('owner_set_identity',t.dataset.v,id);if(r.ok){toast(r.message);loadTeam()}},
 suspend:async t=>{const on=t.dataset.on==='1';const r=await call('owner_set_active',t.dataset.v,t.dataset.n,on);if(r.ok){S.susp[t.dataset.v]=!on;toast(`${t.dataset.n} ${on?'can log in again':'is suspended'}.`);loadTeam()}},
 rmDlg:t=>rmDlg(t.dataset.v,t.dataset.n),
 doRm:async t=>{const rot=$('#rot').checked;closeModal();const r=await call('owner_remove',t.dataset.v,t.dataset.n,rot);if(r.ok){toast(r.message);loadTeam()}},
 rmAdminId:async t=>{const r=await call('owner_remove_admin_id',t.dataset.v);if(r.ok){toast(r.message);loadTeam()}},
 doAdd:async()=>{const n=$('#nu').value.trim();if(!/^\w{3,30}$/.test(n)){$('#nu').focus();toast('Use 3 to 30 letters, numbers or _.',{k:'bad'});return}const g=$('input[name=nr]:checked').value,id=$('#nid').value;$('#addf').innerHTML=`<span class="loading" style="padding:0">${ic('restart',16,'spin')}Creating in qPanel…</span>`;const r=await call('owner_add',n,g,id);
  if(!r.ok){$('#addf').innerHTML=`<button class="btn gh" data-a="closeModal">Close</button>`;return}
  $('#addb').innerHTML=`<div class="checks"><div class="ok">${ic('check',16)}${esc(r.message)}</div>${r.warning?`<div class="warn">${ic('alert',16)}${esc(r.warning)}</div>`:''}</div><div class="fld"><label>Their password</label><div class="pwshow"><code>${esc(r.password)}</code><button class="btn sm" data-a="copy" data-v="${esc(r.password)}">${ic('copy',14)}Copy</button></div><div class="help">Shown once. Send it to them privately; they can change it in qPanel.</div></div>`;
  $('#addf').innerHTML=`<button class="btn pri" data-a="closeModal">Done</button>`;loadTeam()},
 aF:t=>{S.aF=t.dataset.v;$$('[data-a=aF]').forEach(b=>b.classList.toggle('on',b.dataset.v===S.aF));$('#alist').innerHTML=aList()},
 auditRefresh:async t=>{if(t.disabled)return;t.disabled=true;t.classList.add('spinning');try{
   const [p,q]=await Promise.all([api('activity',false,true),api('activity_qpanel')]);
   if(q.ok){S.qpLog=q.rows;S.qpLogAt=Date.now()}if(p.ok)S.panelLog=p.rows;S.audit=null;auditMerge(true);
   const bad=[!p.ok&&p.error,!q.ok&&('qPanel log: '+q.error)].filter(Boolean);toast(bad.length?bad.join(' · '):`Audit log refreshed · ${S.audit.length} entries`,{k:bad.length?'bad':'info'})}
  finally{t.disabled=false;t.classList.remove('spinning')}},
};

/* ================= events ================= */
/* ---- tooltips: every title="" shows as a styled tip (the browser's own is plain and small) ---- */
(()=>{let cur=null,timer=0;const tip=document.getElementById('tip');if(!tip)return;
 const hide=()=>{clearTimeout(timer);if(cur){cur.removeAttribute('aria-describedby');cur=null}tip.hidden=true;tip.classList.remove('on')};
 const place=el=>{const r=el.getBoundingClientRect(),W=innerWidth,H=innerHeight;tip.hidden=false;tip.style.left='0px';tip.style.top='0px';const t=tip.getBoundingClientRect();
  let top=r.top-t.height-10,below=false;if(top<8){top=r.bottom+10;below=true}if(top+t.height>H-8)top=Math.max(8,H-t.height-8);
  let left=r.left+r.width/2-t.width/2;left=Math.max(8,Math.min(left,W-t.width-8));
  tip.style.left=left+'px';tip.style.top=top+'px';tip.classList.toggle('below',below);tip.style.setProperty('--ax',Math.max(14,Math.min(t.width-14,r.left+r.width/2-left))+'px');requestAnimationFrame(()=>tip.classList.add('on'))};
 const show=(el,delay)=>{const t=el.getAttribute('title');if(t){el.dataset.tip=t;el.removeAttribute('title')}const text=el.dataset.tip;if(!text||el.closest('.monaco-editor'))return;
  hide();cur=el;timer=setTimeout(()=>{if(cur!==el||!el.isConnected)return;tip.textContent=text;el.setAttribute('aria-describedby','tip');place(el)},delay)};
 const target=e=>e.target.closest&&e.target.closest('[title],[data-tip]');
 document.addEventListener('mouseover',e=>{const el=target(e);if(el&&el!==cur)show(el,el.dataset.a==='sbJump'?40:350);else if(!el&&cur)hide()},true);
 document.addEventListener('mouseout',e=>{if(cur&&(!e.relatedTarget||!cur.contains(e.relatedTarget)))hide()},true);
 document.addEventListener('focusin',e=>{const el=target(e);if(el&&e.target.matches(':focus-visible'))show(el,150)});
 document.addEventListener('focusout',hide);['mousedown','wheel','keydown'].forEach(ev=>document.addEventListener(ev,hide,true));
 /* scroll hides the tip only when the scrolled area holds the hovered element: the live console scrolls itself every few seconds */
 document.addEventListener('scroll',e=>{if(!cur)return;const t=e.target;if(t===document||t===document.documentElement||t===document.body||(t.contains&&t.contains(cur)))hide()},true);
 new MutationObserver(()=>{if(cur&&!cur.isConnected)hide()}).observe(document.body,{childList:true,subtree:true})})();
document.addEventListener('click',e=>{if(S.popA&&!e.target.closest('#pop')&&!S.popA.contains(e.target))closePop();const t=e.target.closest('[data-a]');if(!t)return;const f=A2[t.dataset.a];if(!f)return;if(t.tagName==='TR'&&e.target.closest('button,input,a,label'))return;f(t,e)});
const saveNote=debounce(async(id,text)=>{const r=await call('set_player_note',id,text);if(r.ok){const h=$('#pnoteh');if(h)h.textContent=r.shared?'Saved · shared with the team':'Saved on this PC';const p=S.players.find(x=>x.identity===id);if(p)p.note=text}},800);
document.addEventListener('input',e=>{const t=e.target,k=t.dataset.in;if(!k)return;
 if(k==='pq'){S.pq=t.value;$('#pbody').innerHTML=pRows()}
 else if(k==='bq')$('#bbody').innerHTML=banRows(t.value);
 else if(k==='conq'){S.conQ=t.value;$('#log').innerHTML=conLines();if(S.follow)$('#log').scrollTop=1e9}
 else if(k==='mq'){S.mq=t.value;const pos=t.selectionStart;refreshMods();const n=$('#mq');n.focus();n.setSelectionRange(pos,pos)}
 else if(k==='wq'){S.wq=t.value;wsSearch(t.value)}
 else if(k==='aq'){S.aq=t.value;$('#alist').innerHTML=aList()}
 else if(k==='palq'){S.pal.q=t.value;S.pal.i=0;palR()}
 else if(k==='pnote'){$('#pnoteh').textContent='Saving…';saveNote(t.dataset.v,t.value)}
 else if(k==='bcust'){custBan()}
 else if(k==='breason'){S.bf.r=t.value;updBan()}
 else if(k==='cf'){const key=t.dataset.k;S.cfgVals[CF2[key]]=cfgVal(key)?(t.value===''?'':+t.value):t.value;cfgMark()}
 else if(k==='cfr'){const key=t.dataset.k;if(key==='grass'&&+t.value>0&&+t.value<50)t.value=+t.value<25?0:50;S.cfgVals[CF2[key]]=+t.value;$('#rv-'+key).textContent=(key==='grass'&&+t.value===0)?'Off':t.value+' m';cfgMark()}
 else if(k==='trq'){$('#trl').innerHTML=trashRows(t.value)}
 else if(k==='fxq'){FX.q=t.value;$('#fxlist').innerHTML=listH()}
 else if(k==='fxnote'){const c=curTab();if(c)c.note=t.value}
 else if(k==='cmd'){const v=t.value.trim().toLowerCase(),sg=$('#sugg');const m=v?CMDS.filter(c=>c[0].startsWith(v)&&c[0]!==v):[];S.sugI=0;if(!m.length){sg.hidden=true;return}sg.hidden=false;sg.innerHTML=m.map((c,i)=>`<button class="${i?'':'on'}" data-a="sug" data-v="${c[0]}"><code>${c[0]}</code><span>${esc(c[1])}</span></button>`).join('')}});
document.addEventListener('change',e=>{const t=e.target,k=t.dataset.ch;if(!k)return;if(k==='freshOk'||k==='rsPick'){rsSync();return}if(k==='stPick'){stSync();return}if(k==='featPick'){const v=t.value;call('set_feature','everdead_saves',v==='auto'?'auto':v==='on').then(r=>{if(r.ok){toast(r.message);S.savesAt=0;S.saves=null;loadSaves(true)}});return}if(k==='wsJump'){wsGo(+t.value);return}if(k==='wsSort'){S.wsSort=t.value;wsLoad(S.wq||'',1);return}
 if(k==='sel'){const id=t.dataset.v;t.checked?S.sel.add(id):S.sel.delete(id);t.closest('tr').classList.toggle('sel',t.checked);$('#bulk').innerHTML=bulk()}
 else if(k==='selAll'){S.players.forEach(p=>t.checked?S.sel.add(p.id):S.sel.delete(p.id));$('#pbody').innerHTML=pRows();$('#bulk').innerHTML=bulk()}
 else if(k==='bcust'){custBan()}
 else if(k==='sbSort'){S.sbSort=t.value;S.sbRev=false;t.blur();refreshMods();$('[data-ch=sbSort]')?.focus()}
 else if(k==='mfNeeds'||k==='mfBy'||k==='mfSort'||k==='mfDeep'){S.mf[{mfNeeds:'needs',mfBy:'by',mfSort:'sort',mfDeep:'deep'}[k]]=k==='mfDeep'?t.checked:t.value;t.blur();refreshMods();const n=$(`[data-ch=${k}]`);n&&n.focus()}
 else if(k==='modVer'){setMod(t.dataset.v,{version:t.value});if($('.mxl')){const sc=$('.mxl .mxb').scrollTop;modal(fullH(t.dataset.v),'mxl');$('.mxl .mxb').scrollTop=sc}else openMod(t.dataset.v)}
 else if(k==='plat'){S.cfgVals[CF2.platforms]=$$('[data-ch=plat]').filter(c=>c.checked).map(c=>c.value);cfgMark()}
 else if(k==='cfs'){S.cfgVals[CF2[t.dataset.k]]=t.value;cfgMark()}
 else if(k==='role'){(async()=>{if(!t.value)return;const r=await call('owner_set_group',t.dataset.v,t.dataset.n,t.value);if(r.ok){toast(`${t.dataset.n} is now ${t.value}. qPanel rights updated.`);loadTeam()}})()}});
document.addEventListener('keydown',e=>{
 if(e.key==='Enter'&&e.target.matches?.('[role=button][data-a]')){e.preventDefault();e.target.click();return}
 if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='k'&&!e.target.closest?.('.monaco-editor')){e.preventDefault();palette();return}
 if(e.target.closest?.('.monaco-editor'))return;
 if(S.lb){if(e.key==='Escape')lbClose();else if(e.key==='ArrowRight'||e.key==='ArrowLeft'){S.lb.i=(S.lb.i+(e.key==='ArrowRight'?1:-1)+S.lb.imgs.length)%S.lb.imgs.length;lbShow()}e.preventDefault();return}
 if(e.key==='Escape'){if(!$('#pop').hidden)closePop();else if($('#modal').innerHTML)closeModal();else if($('#drawer').innerHTML)closeDrawer();else $('#app').classList.remove('open');return}
 if(e.key==='Enter'&&e.target.id==='fvnew'){e.preventDefault();A2.favNewWith(e.target);return}
 if(e.key==='Enter'&&e.target.id==='fvname'){e.preventDefault();$('#fvgo').click();return}
 if(e.target.id==='palq'){const it=S.pal.items||[];if(e.key==='ArrowDown'){e.preventDefault();S.pal.i=Math.min(it.length-1,S.pal.i+1);palR()}else if(e.key==='ArrowUp'){e.preventDefault();S.pal.i=Math.max(0,S.pal.i-1);palR()}else if(e.key==='Enter'){const x=it[S.pal.i];closeModal();x&&x.run()}return}
 if(e.target.id==='cmd'){const sg=$('#sugg'),bs=sg.hidden?[]:$$('button',sg);
  if((e.key==='Tab'||e.key==='Enter')&&bs.length){e.preventDefault();const b=bs[S.sugI]||bs[0];e.target.value=b.dataset.v+' ';sg.hidden=true;return}
  if(bs.length&&(e.key==='ArrowDown'||e.key==='ArrowUp')){e.preventDefault();S.sugI=(S.sugI+(e.key==='ArrowDown'?1:bs.length-1))%bs.length;bs.forEach((b,i)=>b.classList.toggle('on',i===S.sugI));return}
  if(e.key==='Enter'){A2.sendCmd();return}
  if(e.key==='ArrowUp'&&S.cmdHist.length){e.preventDefault();S.hi=Math.max(0,S.hi-1);e.target.value=S.cmdHist[S.hi]||''}
  if(e.key==='ArrowDown'&&S.cmdHist.length){e.preventDefault();S.hi=Math.min(S.cmdHist.length,S.hi+1);e.target.value=S.cmdHist[S.hi]||''}}
});
document.addEventListener('dragstart',e=>{const r=e.target.closest?.('.mrow');if(!r)return;S.drag=r.dataset.mid;r.classList.add('drag');e.dataTransfer.effectAllowed='move';try{e.dataTransfer.setData('text/plain',S.drag)}catch(x){}});
document.addEventListener('dragover',e=>{const r=e.target.closest?.('.mrow');if(!r||!S.drag)return;e.preventDefault();$$('.mrow.over').forEach(x=>x.classList.remove('over'));r.classList.add('over')});
document.addEventListener('drop',e=>{const r=e.target.closest?.('.mrow');if(!r||!S.drag)return;e.preventDefault();const from=S.mods.findIndex(m=>m.modId===S.drag),a=S.mods.slice(),[it]=a.splice(from,1);const to=a.findIndex(m=>m.modId===r.dataset.mid);a.splice(to<0?a.length:to,0,it);S.mods=a;S.drag=null;refreshMods()});
document.addEventListener('dragend',()=>{S.drag=null;$$('.mrow.drag,.mrow.over').forEach(x=>x.classList.remove('drag','over'))});
window.addEventListener('beforeunload',e=>{closeAllTabs()});
document.addEventListener('contextmenu',e=>{const r=e.target.closest?.('[data-ctx]');if(!r)return;e.preventDefault();pop(r.querySelector('[data-a=fxMenu]')||r,fxMenuH(r.dataset.ctx,r.dataset.dir==='1'),240)});

/* ================= unsaved work survives a browser crash =================
   The page hands its unsaved work to Python (memory only) whenever it changes. If the browser inside the window
   stops, Python opens this page again (see recover.py) and the work is put back here. */
let draftT=null,draftK='';
function draftNow(){const files=FX.tabs.filter(isDirty),mods=S.mods&&S.saved&&(JSON.stringify(S.mods)!==JSON.stringify(S.saved)||S.scenario!==S.savedScenario),cfg=S.cfg&&cfgKeys().length;
 return {key:JSON.stringify([files.map(t=>[t.path,t.model.getAlternativeVersionId(),t.fp]),mods?[S.mods,S.scenario]:0,cfg?S.cfgVals:0]),
  get:()=>files.length||mods||cfg?{view:S.view,files:files.map(t=>({path:t.path,text:t.model.getValue(),fp:t.fp})),mods:mods?{mods:S.mods,scenario:S.scenario}:null,config:cfg?S.cfgVals:null}:null}}
async function draftKeep(){const d=draftNow();if(d.key===draftK)return;const r=await api('keep_draft',d.get());if(r.ok)draftK=d.key}
async function draftBack(modsLoaded){clearInterval(draftT);const r=await api('take_draft'),d=r.ok&&r.draft,left={files:[]};let back=0;
 if(d){await modsLoaded;
  if(d.mods){if(S.saved){S.mods=d.mods.mods;S.scenario=d.mods.scenario;refreshMods();back++}else left.mods=d.mods}
  if(d.config){await loadCfg();if(S.cfg){S.cfgVals=d.config;back++}else left.config=d.config}
  for(const f of d.files||[]){await openFile(f.path);const t=FX.tabs.find(t=>t.path===f.path);if(t&&t.model&&!t.locked_by&&!t.part){t.model.setValue(f.text);t.fp=f.fp;back++}else left.files.push(f)}
  go(d.view)}
 if(r.ok&&r.crashed){let m='The browser part of Panelito stopped and was started again.'+(back?' Your unsaved changes are back, still unsaved.':'')+(r.hint?' '+r.hint:''),bad=false;
  if(left.files.length||left.mods||left.config){bad=true;const w=await api('draft_to_disk',left);m+=w.ok?` Some changes couldn't be put back. They are kept in ${w.folder}`:` Some changes couldn't be put back and are lost: ${w.error}`}
  toast(m,{k:bad?'bad':'info'})}
 draftK='';await draftKeep();draftT=setInterval(draftKeep,1500)}

/* ================= boot ================= */
let timers=[];
async function connect(){$('#gatebtn').disabled=true;const r=await api('connect');$('#gatebtn').disabled=false;
 if(!r.ok){showGate(r.needs_person?'qPanel needs you to log in first.':r.error);return}
 S.me=r;$('#gate').hidden=true;api('hide_qpanel');topbar();side();
 timers.forEach(clearInterval);timers=[every(5000,pollDash),every(5000,pollPlayers),every(2000,pollConsole),every(10000,pollPresence),every(10000,pollQp),setInterval(pollView,5000),every(30000,pollCrash),setInterval(pollAudit,2000)];
 const h=location.hash.slice(1);go(VIEWS[h]?h:S.view);if(isOwner())liveTeam();draftBack(isMod()?loadMods(true):null);updPoll();setInterval(updPoll,150*1000);addEventListener('focus',()=>{if(Date.now()-(S.updAt||0)>60000)updPoll()})}
/* ================= CUSTOM TITLE BAR =================
   The main window has no Windows frame, so Windows high contrast can't restyle it. Moving, resizing and
   snapping still go through Windows itself (see winframe.py); we only tell it where the mouse grabbed. */
function winInit(){const d=document.documentElement;d.classList.add('frameless');
 $('.top').insertAdjacentHTML('beforeend',`<div class="wctl"><button data-w="min" aria-label="Minimise" title="Minimise"><svg viewBox="0 0 10 10"><path d="M0 5.5h10"/></svg></button><button data-w="max" aria-label="Maximise" title="Maximise"><svg class="i-max" viewBox="0 0 10 10"><rect x=".5" y=".5" width="9" height="9" rx="1"/></svg><svg class="i-res" viewBox="0 0 10 10"><path d="M2.5 2.5V1.3c0-.5.3-.8.8-.8h5.4c.5 0 .8.3.8.8v5.4c0 .5-.3.8-.8.8H7.5"/><rect x=".5" y="2.5" width="7" height="7" rx="1"/></svg></button><button data-w="close" class="wx" aria-label="Close" title="Close"><svg viewBox="0 0 10 10"><path d="M.5.5l9 9M9.5.5l-9 9"/></svg></button></div>`);
 document.body.insertAdjacentHTML('beforeend',['t','b','l','r','tl','tr','bl','br'].map(k=>`<div class="rz rz-${k}" data-rz="${k}" aria-hidden="true"></div>`).join(''));
 const setMax=r=>{if(r&&r.ok){d.classList.toggle('wmax',!!r.max);const b=$('[data-w=max]');if(b){b.title=b.ariaLabel=r.max?'Restore':'Maximise'}}};
 const W=(...a)=>Promise.resolve(API.win?API.win(...a):null);
 W('state').then(setMax);
 const dragArea=t=>t.closest('.top,.brand')&&!t.closest('button,a,input,select,textarea,label,kbd,[data-a],[data-w],.chip');
 let last=0;
 document.addEventListener('mousedown',e=>{if(e.button!==0)return;const rz=e.target.closest('[data-rz]');if(rz){e.preventDefault();W('grab',rz.dataset.rz);return}
  if(!dragArea(e.target))return;e.preventDefault();const now=Date.now();if(now-last<450){last=0;W('max').then(setMax);return}last=now;W('grab','drag')},true);
 document.addEventListener('click',e=>{const b=e.target.closest('[data-w]');if(b)W(b.dataset.w).then(setMax)});
 let rt;window.addEventListener('resize',()=>{clearTimeout(rt);rt=setTimeout(()=>W('state').then(setMax),120)})}
function boot(){API=window.pywebview?window.pywebview.api:window.DEMO_API;if(!API){$('#main').innerHTML='<div class="card empty">Open this through the Panelito app.</div>';return}if(window.pywebview||/[?&]frame/.test(location.search))winInit();api('ui_prefs').then(r=>{if(!r||!r.ok)return;const d=document.documentElement;['theme','density'].forEach(k=>{const v=r.prefs[k];if(v&&d.dataset[k]!==v){d.dataset[k]=v;try{localStorage.setItem('rp.'+k,v)}catch(e){}if(k==='theme')monTheme()}});if(r.prefs.tod){try{localStorage.setItem('rp.tod',r.prefs.tod)}catch(e){}setTod()}});topbar();side();if(/[?&]loggedout\b/.test(location.search)){$('#main').innerHTML='';showGate('Logged out. Log in to qPanel in the qPanel window with the account you want to use, then click Connect.');return}connect()}
addEventListener('hashchange',()=>{const v=location.hash.slice(1);if(S.me&&VIEWS[v]&&v!==S.view)go(v)});
window.PANEL={$,esc,dur,av,ic,S,NAV,VIEWS,A2,side,go,toast,api,call,isMod,kickDlg,modal,closeModal,size,pop,closePop}; // for the live map (map.js) and music (music.js)
if(window.pywebview&&window.pywebview.api)boot();else if(window.DEMO_API)boot();else window.addEventListener('pywebviewready',boot);
}
