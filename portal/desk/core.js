/* ===== Nathan's desk panel: an extension of his main Nova. Weather, calendar, radio and Apple Music are its own; the page on the big screen, the game,
   the Xbox, the Macs, the lights, timers and lists come from the main Nova over the private channel. It listens for hey Nova (when that's turned on) and hands what was said to the main Nova, which does it and answers. ===== */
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
  each('-desk','',m=>{const j=JSON.parse(m);if(j.ev){if(EV0)EV0(j);return}DESK=j;DESK.got=Date.now();if(DB)DB()},ok=>{if(ok)post({tk:{desk:{ping:1,ear:EARON()}}})});setInterval(()=>{post({tk:{desk:{ping:1,ear:EARON()}}});if(!DESK||Date.now()-DESK.got>12e4)post({tk:{ping:1}})},45000);document.addEventListener('visibilitychange',()=>{if(!document.hidden)post({tk:{desk:{ping:1,ear:EARON()}}})});each('-cam','',m=>{kcOpen(m).then(o=>{if(o&&CC)CC(o)})})}
/* ---- timers and lists are the main Nova's ---- */
let EV0=null,EARON=()=>0,TM=[],RING=[],DESK=null,DB=null;const tk=(o,bad)=>post({tk:o},bad);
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
  home:lights,set:setLight,camAsk:(o,bad)=>{kcSeal(o).then(d=>post({tk:{cam:d}},bad)).catch(bad||(()=>{}))},camOn:f=>{CC=f},desk:()=>DESK,onEv:f=>{EV0=f},earOn:f=>{EARON=f},earPing:()=>post({tk:{desk:{ping:1,ear:EARON()}}}),onDesk:f=>{DB=f},go:(o,bad)=>post({tk:{desk:o}},bad),cmd:(t,bad)=>{if(!T){bad&&bad();return}nbPub(T,t).catch(()=>bad&&bad())},pc:(c,bad)=>{if(!T){bad&&bad();return}nbPub(T+'-mcmd',c).catch(()=>bad&&bad())},scenes:()=>LT.sc||[],scene:(n,bad)=>post({hm:{scene:n}},bad),
  kpub:o=>{if(T)nbPub(T+'-kstate',JSON.stringify(o)).catch(()=>{})},kon:f=>{if(T)each('-kitchen','',m=>{try{f(JSON.parse(m))}catch(e){}})}};
    var EAR={mode:'off',why:'',ctx:null,ring:[],rn:0,rec:null,log:[],eng:null,acc:[],an:0,busy:0,last:0,asks:[],peak:0,pt:0,h:null,on:1,loud:0,quiet:0,fl:.004,lv:[],slow:0,gen:0},SURE=.85,THR=.22,MAYBE=.1;   /* under THR she double-checks with Whisper before lighting up */
    try{EAR.on=localStorage.getItem('nk-mic')!=='0'?1:0}catch(e){}
    function elog(t){if(window.NovaApp)console.log('NOVAEAR '+t);EAR.log.push([Date.now(),t]);if(EAR.log.length>60)EAR.log.shift()}
    function emode(m,why){EAR.mode=m;EAR.why=why||'';if(EAR.h)EAR.h.state(m,EAR.why)}
    function relay(path,body,type,rt,ms){return new Promise(function(ok,no){var x=new XMLHttpRequest();x.open('POST',relayBase()+path);x.setRequestHeader('X-Nova-Key',SECRETS.calkey);x.setRequestHeader('Content-Type',type);x.responseType=rt;x.timeout=ms;
      x.onload=function(){x.status>=200&&x.status<300?ok(x.response):no(new Error('said '+x.status))};x.onerror=function(){no(new Error('no connection'))};x.ontimeout=function(){no(new Error('too slow'))};x.send(body)})}
    function wav(L){var n=0,o=44;L.forEach(function(b){n+=b.length});var v=new DataView(new ArrayBuffer(44+n*2)),w=function(p,t){for(var i=0;i<t.length;i++)v.setUint8(p+i,t.charCodeAt(i))};
      w(0,'RIFF');v.setUint32(4,36+n*2,true);w(8,'WAVEfmt ');v.setUint32(16,16,true);v.setUint16(20,1,true);v.setUint16(22,1,true);v.setUint32(24,16000,true);v.setUint32(28,32000,true);v.setUint16(32,2,true);v.setUint16(34,16,true);w(36,'data');v.setUint32(40,n*2,true);
      var pk=0;L.forEach(function(b){for(var i=0;i<b.length;i++)pk=Math.max(pk,Math.abs(b[i]))});var up=pk>0?Math.max(1,Math.min(20,.6/pk)):1;
      L.forEach(function(b){for(var i=0;i<b.length;i++,o+=2)v.setInt16(o,Math.max(-1,Math.min(1,b[i]*up))*32767,true)});return new Blob([v.buffer],{type:'audio/wav'})}
    function hear(L){return relay('/stt?who=Nathan',wav(L),'audio/wav','json',12000).then(function(j){if(!j||j.error){elog('hearing: '+(j&&j.error||'nothing back'));throw new Error(j&&j.capped?'capped':'stt')}return String(j.text||'').trim()})}
    var HN=/\b(?:hey|hay|hi|ok|okay|a)?[,.!\s]*(?:n[ou]va|nover|innova|anova|no va)\b[,.!?\s]*/i;
    var NAME=/\b(?:n[ou]v[aeo]\w{0,2}|nover|\w{0,5}n[oa]v[ao]|no va|noah|nora|nola)\b/i,HEY=/\b(?:hey|hay|hi|ok|okay|a)[,.!\s]+(?:nova|nover|innova|anova|no va)\b[,.!?\s]*/ig;
    /* Dec 31: the TV said "That really helps to drive..." and it was answered. Every wake is now checked against the words: somebody has to have really said hey Nova */
    var CALL=/\b(?:hey|hay|hi|hello|ok|okay|yo|eh|a)[,.!?\s]+(?:n[ou]v[aeo]\w?|nover|inn?ova|anova|no va|nava|noah?|nora|nola|nova\w*)\b|\b(?:heynova|hanover|hannover)\b/i,BARE=/^\W*(?:nova|innova|anova|novah)\b/i,ORDER=/^\W*(?:(?:can|could|would|will) you |please )?(?:play|pause|stop|skip|next|turn|set|show|open|add|put|cancel|start|what(?:'?s)?|when(?:'?s)?|who(?:'?s)?|how|where(?:'?s)?|is it|go|dim|remind|good night|call|tell me)\b/i;
    function isMe(t,sc,loud){t=String(t||'').trim();if(CALL.test(t))return true;if(BARE.test(t))return !loud||sc>=.5;return sc>=.93&&!loud&&t.split(/\s+/).length<=9&&ORDER.test(t)}
    /* is there a TV, music or people talking in the room? steady sound above the quiet spots for a good part of the last 20 seconds */
    function room(){var s=EAR.lv.slice().sort(function(a,b){return a-b}),n=s.length;if(n<100)return {loud:false,bg:0};var f=Math.max(.0008,s[Math.floor(n*.2)]),bg=s[Math.floor(n*.8)];return {loud:s[Math.floor(n*.6)]>Math.max(.002,f*2)||f>.012,bg:bg}}
    function dlog(t){elog(t);try{nbPub(T+'-mcmd','log|desk '+new Date().toLocaleTimeString([],{hour12:false})+' '+String(t).replace(/[|\n"`\\]/g,' ').slice(0,190)).catch(function(){})}catch(e){}}
    function tail(ms){var n=ms*16,o=[],i=EAR.ring.length;while(n>0&&i>0){var b=EAR.ring[--i];o.unshift(b);n-=b.length}return o}
    function duck(on){window._duck=on?1:0;audLevel();try{NovaApp.duck(window.__novaTok,!!on)}catch(e){}}
    /* listen for a request. pre: also use the last moment before the wake word was noticed, so "hey Nova add milk" in one breath isn't cut */
    function arm(pre,sc){if(EAR.mode==='off')return;EAR.gen++;EAR.rec=pre?tail(3200):[];EAR.pre=pre?1:0;EAR.probed=0;var rm=room();EAR.wsc=pre?sc:0;EAR.noisy=rm.loud;EAR.bg=rm.loud?rm.bg:0;EAR.sure=!pre||(sc>=SURE&&!rm.loud);EAR.unsure=pre?1:0;EAR.hid=pre&&rm.loud&&sc<SURE?1:0;EAR.t0=Date.now();EAR.loud=0;EAR.quiet=0;EAR.said=0;EAR.spec=null;EAR.specs=0;EAR.pk=pre?Math.max.apply(null,EAR.lv.slice(-14).concat(0)):(EAR.vp||0)*.7;var s=EAR.lv.slice().sort(function(a,b){return a-b});EAR.fl=Math.max(.0008,s.length?s[Math.floor(s.length*.2)]:.004);if(!EAR.hid)duck(1);emode('listen')}
    function rest(){EAR.rec=null;EAR.ring=[];EAR.rn=0;/* what's been dealt with is never heard again */duck(0);EAR.last=Date.now();if(EAR.mode!=='off')emode('idle')}
    function strip(t){var x,last=null;HEY.lastIndex=0;while((x=HEY.exec(t)))last=x;if(last)return t.slice(last.index+last[0].length).replace(/^[\s,.!?-]+/,'').trim();   /* she may have caught two tries in one go: the last one counts */
      var m=t.match(HN)||t.match(NAME),c=m&&m.index<14?t.slice(m.index+m[0].length):t;return c.replace(/^[\s,.!?-]+/,'').trim()}
    function finish(){var L=EAR.rec,u=EAR.unsure,s=EAR.spec;EAR.rec=null;EAR.spec=null;var sc=EAR.wsc,nz=EAR.noisy;run((s?s.catch(function(){return hear(L)}):hear(L)).then(function(t){if(u&&!isMe(t,sc,nz)){dlog('not for me ('+sc.toFixed(2)+(nz?', TV or talk in the room':'')+'): ['+t.slice(0,60)+']');var e=new Error('notme');throw e}return t}))}
    /* said in one breath, the question can be over before she lights up. If it goes quiet, check what she already has */
    function probe(){EAR.probed=1;var g=EAR.gen;hear(EAR.rec.slice()).then(function(t){if(g!==EAR.gen||EAR.mode!=='listen'||EAR.said)return;if(EAR.unsure&&!isMe(t,EAR.wsc,EAR.noisy)){dlog('not for me ('+EAR.wsc.toFixed(2)+'): ['+t.slice(0,60)+']');rest();return}EAR.unsure=0;if(EAR.hid){EAR.hid=0;duck(1);if(EAR.h)EAR.h.state('listen','')}var c=NAME.test(t)?strip(t):'';elog('already said: "'+t.slice(0,60)+'"');if(c&&/\w{2}/.test(c)){EAR.rec=null;EAR.gen++;run(Promise.resolve(t))}}).catch(function(){})}
    function run(P){var g=EAR.gen;emode('think');
      P.then(function(t){if(g!==EAR.gen)return;var c=strip(t);EAR.hid=0;EAR.vp=EAR.pk;dlog('heard ('+(EAR.wsc||0).toFixed(2)+(EAR.noisy?', TV or talk in the room':'')+'): ['+t.slice(0,90)+']');
        if(!c&&NAME.test(t)&&!EAR.again){EAR.again=1;elog('just the name, still listening');arm(0);return}EAR.again=0;if(!c||/^(?:you|thank you\.?|thanks for watching.*|bye\.?|\.+)$/i.test(c)){EAR.h.answer("Sorry, I didn't catch that.",0).then(rest,rest);return}
        return EAR.h.cmd(c).then(function(a){if(g!==EAR.gen)return;elog('said "'+String(a&&a.say||'').slice(0,90)+'"');emode('speak');return EAR.h.answer(a&&a.say||'',a&&a.show).then(function(){if(g!==EAR.gen)return;a&&a.ask?arm(0):rest();if(a&&a.after)a.after()})})
      }).catch(function(e){if(g!==EAR.gen)return;if(e&&e.message==='notme'){rest();return}elog('problem: '+(e&&e.message));emode('speak');EAR.h.answer(e&&e.message==='capped'?"I've used up today's free hearing. I'll be back tomorrow.":"I couldn't reach the internet just now.",0).then(rest,rest)})}
    function maybe(sc){var now=Date.now();EAR.asks=EAR.asks.filter(function(t){return now-t<36e5});/* weak guesses are capped lower, so a noisy evening can't use up the free hearing (400 a day) */
      if(EAR.asks.length>=(sc>=.35?30:20)){if(now-(EAR.capAt||0)>6e5){EAR.capAt=now;elog('enough double-checks for this hour')}return}if(now-(EAR.askAt||0)<2500)return;EAR.askAt=now;EAR.asks.push(now);var g=EAR.gen;
      setTimeout(function(){if(EAR.mode!=='idle')return;hear(tail(2600)).then(function(t){var hit=isMe(t,sc,true);elog('maybe '+sc.toFixed(2)+', heard "'+t.slice(0,50)+'"'+(hit?', yes':', no'));if(!hit||EAR.mode!=='idle'||g!==EAR.gen)return;
          /* they may have said the whole thing already: use it if they've stopped talking, otherwise keep everything heard so far and listen on */
          var c=strip(t),lv=EAR.lv.slice(-9),s=EAR.lv.slice().sort(function(a,b){return a-b}),fl=Math.max(.0008,s[Math.floor(s.length*.2)]||.004),talking=lv.some(function(x){return x>Math.max(.0014,fl*2.6)});
          if(c.split(/\s+/).length>1&&!talking){EAR.gen++;EAR.wsc=sc;EAR.noisy=room().loud;duck(1);run(Promise.resolve(t))}else{arm(1,sc);EAR.unsure=0;EAR.hid=0;duck(1);if(EAR.h)EAR.h.state('listen','');if(c)EAR.said=1}}).catch(function(){})},350)}
    function info(){return 'Mic level '+((EAR.now||0)*1000).toFixed(1)+', loudest '+((EAR.top||0)*1000).toFixed(1)+', boost x'+(EAR.gain||1).toFixed(1)+' | thinking '+(EAR.eng?EAR.eng.avgMs().toFixed(0):'?')+' of 80 ms, '+(EAR.eng&&EAR.eng.n?EAR.eng.n():0)+' listeners, rested '+(EAR.eng&&EAR.eng.nap?EAR.eng.nap():0)+' | '+(EAR.ec?'music':'plain')+' mic | last score '+(EAR.sc||0).toFixed(2)+', best '+(EAR.best||0).toFixed(2)}
    function onAudio(b){var e=0,i;for(i=0;i<b.length;i++)e+=b[i]*b[i];EAR.ring.push(b);EAR.rn+=b.length;while(EAR.rn>72000)EAR.rn-=EAR.ring.shift().length;
      EAR.sq=(EAR.sq||0)+e;EAR.sn=(EAR.sn||0)+b.length;
      if(EAR.sn>=1280){var rms=Math.sqrt(EAR.sq/EAR.sn);EAR.sq=EAR.sn=0;if(EAR.mode==='idle'){EAR.lv.push(rms);if(EAR.lv.length>250)EAR.lv.shift()}
        if(EAR.mode==='idle'||EAR.mode==='listen')EAR.top=Date.now()-EAR.last<500?(EAR.top||0):Math.max(rms,(EAR.top||0)*.992);EAR.gain=Math.max(1,Math.min(6,.035/Math.max(.004,EAR.top)));EAR.now=rms;
        if(rms>1e-6)EAR.alive=Date.now();var dead=Date.now()-(EAR.alive||0)>8000;if(dead!==!!EAR.dead){EAR.dead=dead;elog(dead?'the mic is silent (switch on top of the Portal?)':'the mic is back');if(EAR.h)EAR.h.state(EAR.mode,dead?'silent':'')}
        if(EAR.mode==='idle'){var B=EAR.bu=EAR.bu||{n:0,q:0,s:0,l:0},ss=EAR.lv.slice().sort(function(a,b){return a-b}),fl=ss[Math.floor(ss.length*.2)]||.004;B.s=Math.max(B.s,EAR.sc||0);if(rms>Math.max(.0014,fl*2.6)){B.n++;B.q=0;B.l=Math.max(B.l,rms)}else if(++B.q>=10){if(B.n>=5)elog('talking, not my name: '+B.s.toFixed(2)+', level '+(B.l*1000).toFixed(1)+', boost x'+(EAR.gain||1).toFixed(1));EAR.bu=null}}else EAR.bu=null;
        if(EAR.mode==='listen'){var dt=Date.now()-EAR.t0,on;EAR.pk=Math.max(rms,(EAR.pk||0)*.985);on=rms>Math.max(.0014,EAR.fl*2.6,EAR.pk*.24,Math.min((EAR.bg||0)*1.3,EAR.pk*.5));if(on&&dt>250){EAR.loud++;EAR.quiet=0;EAR.spec=null}else EAR.quiet++;if(EAR.h)EAR.h.level(Math.min(1,rms*12));
          if(EAR.loud>=3)EAR.said=1;/* start working out the words at the first short pause, and use that if nothing more is said */if(EAR.said&&EAR.quiet===4&&!EAR.spec&&EAR.specs<2&&EAR.rec){EAR.specs++;EAR.spec=hear(EAR.rec.slice());EAR.spec.catch(function(){})}if((EAR.said&&EAR.quiet>=13)||dt>10000){EAR.tq=Date.now()-EAR.quiet*80;finish()}else if(!EAR.said&&EAR.pre&&!EAR.probed&&EAR.quiet>=5&&dt>350){EAR.tq=Date.now()-EAR.quiet*80;probe()}else if(!EAR.said&&dt>7500){elog('nobody said anything');rest()}}}
      if(EAR.mode==='listen'&&EAR.rec)EAR.rec.push(b);
      EAR.acc.push(b);EAR.an+=b.length;if(EAR.an>48000){EAR.acc=[];EAR.an=0;elog('fell behind, skipped some sound');return}if(!EAR.busy&&EAR.an>=1280)drain()}
    async function drain(){EAR.busy=1;var E0=EAR.eng;try{while(EAR.an>=1280&&EAR.eng&&EAR.eng===E0){var a=new Float32Array(EAR.an),o=0;EAR.acc.forEach(function(x){a.set(x,o);o+=x.length});EAR.acc=[];EAR.an=0;var g=EAR.gain||1;if(g>1.05)for(var k=0;k<a.length;k++)a[k]=Math.max(-1,Math.min(1,a[k]*g));var S=await E0.push(a);EAR.wk=(EAR.wk||[]).filter(function(t){return Date.now()-t<36e5});if(EAR.eng!==E0)break;
        for(var i=0;i<S.length;i++){var sc=S[i],now=Date.now();if(sc==null)continue;EAR.sc=sc;EAR.best=Math.max(sc,(EAR.best||0)*.998);if(sc>=.12){if(now-EAR.pt>2500&&EAR.peak)elog('best guess '+EAR.peak.toFixed(2));if(now-EAR.pt>2500)EAR.peak=0;EAR.peak=Math.max(EAR.peak,sc);EAR.pt=now}
          if(EAR.mode!=='idle'||now-EAR.last<1200)continue;if(sc>=(EAR.wk.length<40?THR:.5)){if(sc<SURE)EAR.wk.push(now);EAR.last=now;elog('woke '+sc.toFixed(2));arm(1,sc)}else if(sc>=MAYBE)maybe(sc)}
        if(E0.avgMs()>74){if(++EAR.slow>40){elog('too slow: '+E0.avgMs().toFixed(0)+' ms for every 80, trying again soon');EAR.slow=0;earStop('slow');setTimeout(earStart,20000)}}else EAR.slow=0}}catch(e){if(EAR.eng===E0){elog('stopped: '+(e&&e.message));earStop('error');setTimeout(earStart,5000)}}if(!EAR.eng||EAR.eng===E0)EAR.busy=0}
    function earStop(why){EAR.gen++;try{EAR.stream&&EAR.stream.getTracks().forEach(function(t){t.stop()})}catch(e){}try{EAR.ctx&&EAR.ctx.close()}catch(e){}try{EAR.eng&&EAR.eng.end()}catch(e){}EAR.ctx=EAR.stream=EAR.eng=EAR.rec=null;EAR.busy=0;EAR.acc=[];EAR.an=0;EAR.ring=[];EAR.rn=0;duck(0);emode('off',why)}
    /* Whether she catches her name depends a lot on where the sound happens to be sliced, so three listeners run side by side, each sliced a little differently,
       in their own threads. In a quiet room they skip the heavy part. If the Portal can't keep up, the extra ones are dropped, never the first. */
    function napping(C){return class extends C{
      constructor(o,s){super(o,s);this.fl=.004;this.q=0;this.keep=null;this.age=0;this.sk=0}
      static async create(o,b){var e=await C.create(o,b),x=new this(o,e.s);if(b.two)try{x.two=await o.InferenceSession.create(b.two,{executionProviders:['wasm']})}catch(q){}return x}
      /* two judges of the same sound: the first is better up close and over music, the second far away and in noise. Either can call it, the second only when it's sure */
      async step(c){var a=await this.one(c);if(a==null||!this.two||!this.win)return a;var z=await this.two.run({x:new this.ort.Tensor('float32',this.win,[1,16,96])}),n=z.y.data[0];return Math.max(a,n>.8?n:n*.2)}
      async one(c){var e=0,i;for(i=0;i<c.length;i++)e+=c[i]*c[i];var r=Math.sqrt(e/c.length);this.fl=r<this.fl?this.fl*.7+r*.3:Math.min(this.fl*1.004,.05);
        if(r>Math.max(.0025,this.fl*2)){this.q=0}else this.q++;
        /* 1 s without a peep: every picture of the sound looks the same, so reuse the last one */
        if(this.q>12&&this.keep&&this.age<40){this.age++;this.sk++;var real=this.s.e,k=this.keep;this.s=Object.assign({},this.s,{e:{inputNames:real.inputNames,outputNames:real.outputNames,run:async function(){var o={};o[real.outputNames[0]]={data:k};return o}}});try{var a=await super.step(c)}finally{this.s=Object.assign({},this.s,{e:real})}this.nap=1;return a}
        this.nap=0;var b=await super.step(c);if(this.q>12){this.keep=this.feat[this.feat.length-1];this.age=0}else this.keep=null;return b}
      async push(x){var r=await super.push(x);return r}
      busyMs(){return this.nap?0:this.avgMs()}}}
    function one(m,off){return new Promise(function(ok,no){
      var src="var E=null,Q=Promise.resolve(),T=[];onmessage=function(e){var d=e.data;if(d.init){Q=(async function(){try{importScripts('https://cdn.jsdelivr.net/npm/onnxruntime-web@1.20.1/dist/ort.min.js');ort.env.wasm.wasmPaths='https://cdn.jsdelivr.net/npm/onnxruntime-web@1.20.1/dist/';ort.env.wasm.numThreads=1;E=await NAP.create(ort,d.init);if(d.off)E.pend=new Float32Array(d.off);postMessage({ready:1})}catch(x){postMessage({bad:String(x&&x.message||x)})}})();return}Q=Q.then(async function(){try{var t=performance.now(),k=E.sk,n=d.pcm.length/1280,s=await E.push(d.pcm);if(E.sk===k){T.push((performance.now()-t)/Math.max(1,s.length));if(T.length>40)T.shift()}postMessage({s:s,ms:T.length?T.reduce(function(a,b){return a+b},0)/T.length:0,nap:E.sk})}catch(x){postMessage({s:[],err:String(x&&x.message||x)})}})};\n"+OWWEngine.toString()+"\nvar NAP=("+napping.toString()+")(OWWEngine);";
      var u=URL.createObjectURL(new Blob([src],{type:'application/javascript'})),w=new Worker(u),wait=null,t=setTimeout(function(){w.terminate();no(new Error('the wake word took too long to load'))},60000);
      var g={avg:0,nap:0,push:function(a){return new Promise(function(y,n){var t=setTimeout(function(){wait=null;n(new Error('the wake word froze'))},10000);wait={y:function(v){clearTimeout(t);y(v)},n:function(v){clearTimeout(t);n(v)}};w.postMessage({pcm:a},[a.buffer])})},end:function(){try{w.terminate()}catch(e){}var q=wait;wait=null;if(q)q.y([])}};
      w.onmessage=function(e){var d=e.data;if(d.ready){clearTimeout(t);ok(g)}else if(d.bad){clearTimeout(t);w.terminate();no(new Error(d.bad))}else{g.avg=d.ms;g.nap=d.nap;var q=wait;wait=null;if(q)d.err?q.n(new Error(d.err)):q.y(d.s)}};
      w.onerror=function(e){clearTimeout(t);no(new Error('thread: '+(e.message||'failed')))};
      w.postMessage({init:m,off:off})})}
    async function engine(){
      var m=await Promise.all(['mel','emb','wake','wake2'].map(function(n){return fetch('../kitchen/ear/'+n+'.onnx').then(function(r){if(!r.ok)throw new Error('ear file '+n);return r.arrayBuffer()}).then(function(b){return new Uint8Array(b)})})),k={mel:m[0],emb:m[1],wake:m[2],two:m[3]},G=[await one(k,0)],dead=0,over=0;
      /* the extra two join once the first is already listening */
      var adding=0,quiet=0;async function more(){if(adding||dead||(navigator.hardwareConcurrency||4)<4)return;adding=1;for(var o of [480,800]){if(dead||EAR.ap||G.length>2)break;try{var x=await one(k,o);dead||EAR.ap?x.end():G.push(x)}catch(e){elog('extra listener: '+(e&&e.message));break}}adding=0}
      function less(why){if(G.length<2)return;G.splice(1).forEach(function(g){g.end()});elog(why)}
      more();
      /* Apple Music's page is heavy. While it plays, one listener is enough, or Android runs out of room and closes everything */
      var tm=setInterval(function(){if(dead){clearInterval(tm);return}var p=!!(window.__nk.app&&(__nk.app('playing')||__nk.app('musicOpen')));if(p){quiet=0;if(!EAR.ap){EAR.ap=1;less('music on: down to one listener to save room')}}else if(EAR.ap&&++quiet>60){EAR.ap=0;quiet=0;more()}},1000);
      return {avgMs:function(){return G[0]?G[0].avg:0},n:function(){return G.length},nap:function(){return G[0]?G[0].nap:0},end:function(){dead=1;G.forEach(function(g){g.end()});G=[]},
        push:async function(a){var now=G.slice(),R=await Promise.all(now.map(function(g,i){var p=g.push(a.slice());return i?p.catch(function(e){elog('dropped a listener: '+(e&&e.message));g.end();G=G.filter(function(x){return x!==g});return []}):p})),out=R[0]?R[0].slice():[];
          for(var i=1;i<R.length;i++){var r=R[i],n=Math.max(out.length,r.length);for(var c=0;c<n;c++)if(r[c]!=null)out[c]=Math.max(out[c]==null?0:out[c],r[c])}
          var worst=Math.max.apply(null,G.map(function(g){return g.avg}).concat(0));if(G.length>1&&worst>68){if(++over>30){over=0;var g=G.pop();g.end();elog('Portal is busy: down to '+G.length+' listener'+(G.length>1?'s':''))}}else over=0;
          return out}}}
    /* some devices never answer: give up after 12 seconds, and close the mic if it turns up late */
    function mic(o){return new Promise(function(ok,no){var over=0,t=setTimeout(function(){over=1;no(new Error('the mic never answered'))},12000);MediaDevices.prototype.getUserMedia.call(navigator.mediaDevices,{audio:o}).then(function(s){clearTimeout(t);over?s.getTracks().forEach(function(x){x.stop()}):ok(s)},function(e){clearTimeout(t);over||no(e)})})}
    function music(){return !!(AUD.kind||(window.__nk.app&&__nk.app('hasMusic')&&__nk.app('playing')))}
    function how(){return {channelCount:1,echoCancellation:EAR.ec,noiseSuppression:false,autoGainControl:false}}
    async function swap(){if(EAR.mode!=='idle'||!EAR.ctx||EAR.swapping||music()===EAR.ec)return;EAR.swapping=1;var c=EAR.ctx;EAR.ec=!EAR.ec;try{EAR.stream.getTracks().forEach(function(t){t.onended=null;t.stop()});EAR.src.disconnect();var st=await mic(how());if(EAR.ctx!==c){st.getTracks().forEach(function(t){t.stop()})}else{EAR.stream=st;EAR.src=c.createMediaStreamSource(st);EAR.src.connect(EAR.node);ended(st);EAR.alive=Date.now();elog(EAR.ec?'music on: removing it from what I hear':'music off: plain mic')}}catch(e){if(EAR.ctx===c){elog('mic change: '+(e&&e.message));earStop('error');setTimeout(earStart,2000)}}EAR.swapping=0}
    function ended(st){st.getAudioTracks()[0].onended=function(){if(EAR.stream!==st)return;elog('the mic went away');earStop('mic');setTimeout(earStart,15000)}}
    setInterval(swap,2000);
    async function earStart(){if(EAR.away||EAR.mode!=='off'||EAR.starting||!EAR.on)return;EAR.starting=1;try{
        elog('asking for the mic');EAR.ec=music();var st=await mic(how()).catch(function(e){if(/NotAllowed/.test(e&&e.name))throw e;elog('mic, first try: '+(e&&(e.name+' '+e.message)));return mic(true)});
        EAR.stream=st;elog('mic is open, loading the wake word');EAR.eng=await engine();EAR.busy=0;EAR.slow=0;
        var c;try{c=new AudioContext({sampleRate:16000,sinkId:{type:'none'}})}catch(e){c=new AudioContext({sampleRate:16000})}EAR.ctx=c;/* no speaker for this one: otherwise Android says music is always playing */EAR.stream=st;var src=EAR.src=c.createMediaStreamSource(st);
        await c.audioWorklet.addModule(URL.createObjectURL(new Blob([OWW_WORKLET],{type:'application/javascript'})));var nd=EAR.node=new AudioWorkletNode(c,'oww-cap');nd.port.onmessage=function(e){onAudio(e.data)};src.connect(nd);
        if(c.state!=='running')await c.resume();ended(st);EAR.alive=Date.now();EAR.dead=false;elog('listening');EAR.last=Date.now()+1300;emode('idle')
      }catch(e){elog("couldn't start: "+(e&&(e.name+' '+e.message)));earStop(/NotAllowed|denied|Permission/i.test(e&&(e.name+e.message))?'mic':'error');if(EAR.on)setTimeout(earStart,/NotAllowed/.test(e&&e.name)?60000:30000)}EAR.starting=0;if(!EAR.on&&EAR.mode!=='off')earStop('off')}
    setInterval(function(){if(window.NovaApp){if(EAR.ctx&&EAR.ctx.state==='suspended')EAR.ctx.resume();console.log('NOVAEAR status '+EAR.mode+' '+(EAR.why||'')+' on='+EAR.on+' starting='+(EAR.starting||0)+' sound='+(EAR.ctx?EAR.ctx.state:'none')+' page='+document.visibilityState+' | '+info()+' | '+(window.__fit||''))}},10000);
    /* Apple's page is open on top: give it the whole Portal, and listen again after */
    setInterval(function(){var o=!!(window.__nk.app&&__nk.app('musicOpen'));if(o===!!EAR.away)return;EAR.away=o;document.documentElement.style.visibility=o?'hidden':'';if(o){elog('resting while Apple Music is open');earStop('error')}else earStart()},1000);
    window.__nk.ear={use:function(h){EAR.h=h;h.state(EAR.mode,EAR.why);if(window.NovaApp||window.__earTest)earStart()},talk:function(){if(EAR.mode==='speak'||EAR.mode==='think'||EAR.mode==='listen'){EAR.gen++;rest()}else arm(0)},hush:function(){if(EAR.mode==='speak'||EAR.mode==='think'||EAR.mode==='listen'){EAR.gen++;rest()}},
      hid:function(){return !!EAR.hid},noisy:function(){return room().loud},score:function(){return EAR.wsc||0},judge:isMe,late:function(){return EAR.tq?Date.now()-EAR.tq:0},sure:function(){return !!EAR.sure},on:function(){return !!EAR.on},set:function(v){EAR.on=v?1:0;try{localStorage.setItem('nk-mic',v?'1':'0')}catch(e){}v?earStart():earStop('off')},log:function(){return EAR.log.slice(-15)},info:info,app:function(){return !!window.NovaApp}};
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
