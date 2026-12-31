/* ===== Nathan's desk panel: an extension of his main Nova. Weather, calendar, radio and Apple Music are its own; the page on the big screen, the game,
   the Xbox, the Macs, the lights, timers and lists come from the main Nova over the private channel. No microphone: the main one already listens in this room. ===== */
const ls=(k,v)=>{try{if(v===undefined)return localStorage.getItem(k);v===null?localStorage.removeItem(k):localStorage.setItem(k,v)}catch(e){return null}};
const SECRETS=(()=>{const h=new URLSearchParams(location.hash.slice(1)),o={};['calkey','topic','relay','bus'].forEach(k=>{const v=h.get(k);if(v)ls('nova-'+k,v.trim());o[k]=(v||ls('nova-'+k)||'').trim()});return o})();
const CFG=Object.assign({lat:0,lon:0,home:{rooms:[]}},(()=>{try{return JSON.parse(ls('nk-cfg')||'{}')}catch(e){return {}}})());CFG.bus=SECRETS.bus;
const NM={get:(k,d)=>{try{const v=ls('nk-'+k);return v==null?d:JSON.parse(v)}catch(e){return d}},set:(k,v)=>ls('nk-'+k,JSON.stringify(v))};
const WL={seen:NM.get('seen',[])},AUD={kind:'',label:'',sub:'',vol:NM.get('vol',.6),nodes:[],el:null,ctx:null,g:null,off:0};
const relayBase=()=>SECRETS.relay.replace(/\/+$/,''),fmDiag=()=>{},audPill=()=>{},audMusicPause=()=>{},reply=t=>{if(window.__toast)window.__toast(t)};
const get=(p,ms)=>{const c=new AbortController(),t=setTimeout(()=>c.abort(),ms||20000);return fetch(relayBase()+p,{cache:'no-store',headers:{'X-Nova-Key':SECRETS.calkey},signal:c.signal}).finally(()=>clearTimeout(t))};
/*LIB*/
function audStop(){AUD.stopping=true;try{AUD.hls&&AUD.hls.destroy()}catch(e){}AUD.hls=null;try{if(AUD.el){AUD.el.pause();AUD.el.removeAttribute('src');AUD.el.load()}}catch(e){}AUD.nodes.forEach(n=>{try{n.stop&&n.stop()}catch(e){}try{n.disconnect()}catch(e){}});clearInterval(AUD.crk);clearTimeout(AUD.thT);AUD.nodes=[];AUD.g=null;AUD.kind=AUD.label=AUD.sub='';setTimeout(()=>{AUD.stopping=false},300);return ''}
function audLevel(){const v=Math.max(0,Math.min(1,AUD.vol*(window._duck?.18:1)));if(AUD.el&&AUD.kind!=='sleep')AUD.el.volume=v;if(AUD.g&&AUD.ctx)AUD.g.gain.setTargetAtTime(v,AUD.ctx.currentTime,.15)}
const audSave=()=>NM.set('vol',AUD.vol);setInterval(()=>{if(AUD.kind)audLevel()},400);
/* ---- its own weather, calendar and settings ---- */
let WXD=null,EV=[],calAt=0,calErr='';
async function loadCfg(){try{const r=await get('/config');if(!r.ok)return;const j=await r.json(),o={lat:j.lat||0,lon:j.lon||0,home:{rooms:(j.home&&j.home.rooms)||[],rename:(j.home&&j.home.rename)||{}}},t=JSON.stringify(o),n=!CFG.lat;ls('nk-cfg',t);Object.assign(CFG,o);if(n)loadWx()}catch(e){}}
async function loadWx(){if(!CFG.lat)return;try{const d=await (await tfetch(`https://api.open-meteo.com/v1/forecast?latitude=${CFG.lat}&longitude=${CFG.lon}&current=temperature_2m,apparent_temperature,weather_code,is_day&hourly=temperature_2m,precipitation_probability,weather_code,is_day,snowfall&daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max,snowfall_sum&forecast_days=10&timezone=auto`,15000)).json();if(d.current&&d.daily)WXD={c:d.current,dl:d.daily,hr:d.hourly}}catch(e){setTimeout(loadWx,60000)}}
async function loadCal(){try{const r=await get('/calendar');const t=await r.text();if(r.status===403)throw new Error('The calendar key is wrong');if(!r.ok||!/BEGIN:VCALENDAR/.test(t))throw new Error("The calendar isn't answering");
  EV=icsExpand(icsParse(t),new Date(dayStart(new Date()).getTime()-2*864e5),new Date(dayStart(new Date()).getTime()+45*864e5)).map(e=>({t:e.title,start:+e.start,end:+(e.end||e.start),all:!!e.allDay}));calAt=Date.now();calErr=''}catch(e){calErr=/^The cal/.test(e.message)?e.message:"The calendar isn't answering";setTimeout(loadCal,120000)}}
/* ---- messages to the house ---- */
const T=SECRETS.topic,LIST={list:[],at:0},LT={devs:[],at:0,pend:{}};let JB=null,CC=null;
function post(o,bad){if(!T){bad&&bad();return}nbPub(T,JSON.stringify(o)).then(r=>{if(r&&r.ok===false)throw 0}).catch(()=>bad&&bad())}
const each=(k,since,f,st)=>nbSub(T+k,since,d=>{if(d.event&&d.event!=='message')return;try{f(d.message)}catch(e){}},st);
if(T){each('-tasks','latest',m=>{const j=JSON.parse(m);LIST.list=j.list||[];TM=j.timers||[];RING=j.ring||[];LIST.at=j.at||Date.now()},ok=>{if(ok)post({tk:{ping:1}})});
  each('-home','latest',m=>{const j=JSON.parse(m);LT.sc=(j.scenes||[]).map(x=>x.n);LT.devs=hmNames((j.devices||[]).map(x=>({name:x.n,type:x.t,on:!!x.on,bri:x.b,reach:x.r!==false,col:x.c||''})));LT.at=Date.now()},ok=>{if(ok)post({hm:{ping:1}})});
  each('-desk','',m=>{DESK=JSON.parse(m);DESK.got=Date.now();if(DB)DB()},ok=>{if(ok)post({tk:{desk:{ping:1}}})});setInterval(()=>{post({tk:{desk:{ping:1}}});if(!DESK||Date.now()-DESK.got>12e4)post({tk:{ping:1}})},45000);document.addEventListener('visibilitychange',()=>{if(!document.hidden)post({tk:{desk:{ping:1}}})});each('-cam','',m=>{kcOpen(m).then(o=>{if(o&&CC)CC(o)})})}
/* ---- timers and lists are the main Nova's ---- */
let TM=[],RING=[],DESK=null,DB=null;const tk=(o,bad)=>post({tk:o},bad);
/* ---- lights: shown right away, put back if the house doesn't confirm ---- */
function devs(){return LT.devs.map(d=>{const q=LT.pend[d.name];if(!q)return d;const v=q.v;if((v.on==null||d.on===v.on)&&(v.bri==null||Math.abs((d.bri||0)-v.bri)<=3)){delete LT.pend[d.name];return d}return {...d,on:v.bri!=null?true:v.on,bri:v.bri!=null?v.bri:d.bri}})}
function setLight(n,v,say){const id=Math.random(),undo=t=>{if(LT.pend[n]&&LT.pend[n].id===id){delete LT.pend[n];say&&say(t)}};LT.pend[n]={v,id};post({hm:{n,v}},()=>undo("Couldn't reach the house. "+n+" wasn't changed."));setTimeout(()=>undo(n+" didn't answer."),12000)}
const lights=()=>{const R=CFG.home.rooms||[],of={},c=s=>String(s).toLowerCase();R.forEach(r=>(r.devices||[]).forEach(n=>{const f=LT.devs.find(d=>c(d.name)===c(n)||(d.hbName&&c(d.hbName)===c(n)));if(f&&!of[f.name])of[f.name]=r.name}));const o=R.map(r=>r.name),ix=x=>{const i=o.indexOf(x);return i<0?99:i};
  return devs().map(d=>({n:d.name,k:hmKind(d),on:!!d.on,ok:d.reach!==false,b:d.bri,c:d.col||'',r:of[d.name]||(R.length?'Other':'Lights')})).sort((x,y)=>ix(x.r)-ix(y.r))};
/* ---- pictures ---- */
async function scenery(){for(let i=0;i<3;i++){let r=null;try{const j=await (await get('/wall?orient=wide&theme='+(Math.random()<.75?'nature':'animals')+'&seen='+encodeURIComponent(WL.seen.filter(x=>/pexels|pixabay/.test(x)).slice(-40).join(',')),12000)).json();if(j&&j.photo)r={url:j.photo.url,key:j.photo.link}}catch(e){}
  if(!r)try{r=await wlCommons(WL_NAT)}catch(e){}if(r&&r.url){WL.seen=WL.seen.concat(r.key||r.url).slice(-120);NM.set('seen',WL.seen);return r}}return null}
let PICS=null;async function pics(){if(PICS&&Date.now()-PICS.at<18e5)return PICS;try{const j=await (await get('/photos')).json();if(j.error)throw 0;PICS={ids:[...new Set((j.files||[]).map(f=>f.id))],msg:j.note||'No photos in the family folder yet.',at:Date.now()};return PICS}catch(e){return PICS||{ids:[],msg:"The photos aren't loading right now."}}}
window.__nk={
  tasks:()=>({list:LIST.list,at:LIST.at,timers:TM,ring:RING}),tk,
  data:()=>({wx:WXD,calOk:!!calAt,calErr,events:EV,audio:{kind:AUD.kind,label:AUD.label,vol:AUD.vol}}),
  photo:scenery,pics,play:q=>Promise.resolve(q[0]==='~'?audSleep(q.slice(1),0):audRadio(q)).then(m=>AUD.kind?'':(m||"That didn't start. Try another one.")).catch(()=>"That didn't start. Try another one."),
  stop:audStop,vol:d=>{AUD.vol=Math.max(.1,Math.min(1,Math.round((AUD.vol+d)*10)/10));audSave();audLevel()},
  home:lights,set:setLight,camAsk:(o,bad)=>{kcSeal(o).then(d=>post({tk:{cam:d}},bad)).catch(bad||(()=>{}))},camOn:f=>{CC=f},desk:()=>DESK,onDesk:f=>{DB=f},go:(o,bad)=>post({tk:{desk:o}},bad),cmd:(t,bad)=>{if(!T){bad&&bad();return}nbPub(T,t).catch(()=>bad&&bad())},pc:(c,bad)=>{if(!T){bad&&bad();return}nbPub(T+'-mcmd',c).catch(()=>bad&&bad())},scenes:()=>LT.sc||[],scene:(n,bad)=>post({hm:{scene:n}},bad),
  kpub:o=>{if(T)nbPub(T+'-kstate',JSON.stringify(o)).catch(()=>{})},kon:f=>{if(T)each('-kitchen','',m=>{try{f(JSON.parse(m))}catch(e){}})}};
    /* the app's own abilities (Apple Music, the Portal's volume). The token keeps other sites' frames from using them */
    window.__nk.app=function(f){try{var a=[window.__novaTok].concat([].slice.call(arguments,1));return window.NovaApp?NovaApp[f].apply(NovaApp,a):null}catch(e){return null}};

if(SECRETS.calkey&&SECRETS.relay){loadCfg();loadWx();loadCal();setInterval(loadCfg,6*36e5);setInterval(loadWx,15*6e4);setInterval(loadCal,10*6e4)}else calErr='This screen needs its link. Hold the top left corner, then Change the Nova link';
if(CFG.lat)loadWx();
/* Apple's own page is open on top: don't draw behind it */
setInterval(()=>{const o=!!__nk.app('musicOpen'),v=o?'hidden':'';if(document.documentElement.style.visibility!==v)document.documentElement.style.visibility=v},1000);
/* a newer panel? load it once nobody's around, and never over music */
let seenPg=null,lastT=0;addEventListener('touchstart',()=>{lastT=Date.now()},{passive:true,capture:true});
const look=()=>fetch(location.pathname+'?t='+Date.now(),{cache:'no-store'}).then(r=>r.ok?r.text():'').then(t=>{if(!/Nova desk/.test(t))return;if(seenPg&&t!==seenPg&&Date.now()-lastT>12e4&&!AUD.kind&&!__nk.app('playing')&&!__nk.app('musicOpen'))location.reload();else if(!seenPg)seenPg=t}).catch(()=>{});
look();setInterval(look,3e5);
