/* ===== The kitchen's own Nova. It never loads the office dashboard. It fetches its own weather, calendar and photos from the family relay, keeps its own timers,
   plays its own radio and has its own ears. Four things belong to the house and are asked for over the private channel: the lights, the hallway camera,
   Rosemary's jar, and the grocery list that's also on the phones. ===== */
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
if(T){each('-tasks','latest',m=>{const j=JSON.parse(m);LIST.list=j.list||[];LIST.at=j.at||Date.now()},ok=>{if(ok)post({tk:{ping:1}})});
  each('-home','latest',m=>{const j=JSON.parse(m);LT.devs=hmNames((j.devices||[]).map(x=>({name:x.n,type:x.t,on:!!x.on,bri:x.b,reach:x.r!==false})));LT.at=Date.now()},ok=>{if(ok)post({hm:{ping:1}})});
  each('-bank','',m=>{if(JB)JB(JSON.parse(m))});each('-cam','',m=>{kcOpen(m).then(o=>{if(o&&CC)CC(o)})})}
/* ---- its own timers: they ring here and nowhere else ---- */
let TM=NM.get('timers',[]).filter(x=>x.end>Date.now()-9e4);const tsave=()=>NM.set('timers',TM);
function tk(o,bad){if(o.timer){TM.push({id:Date.now()+Math.floor(Math.random()*999),name:o.name||'',end:Date.now()+o.timer,dur:o.timer});tsave();return}if(o.cancel){TM=TM.filter(x=>x.id!==o.cancel);tsave();return}if(o.dismiss)return;post({tk:o},bad)}
/* ---- lights: shown right away, put back if the house doesn't confirm ---- */
function devs(){return LT.devs.map(d=>{const q=LT.pend[d.name];if(!q)return d;const v=q.v;if((v.on==null||d.on===v.on)&&(v.bri==null||Math.abs((d.bri||0)-v.bri)<=3)){delete LT.pend[d.name];return d}return {...d,on:v.bri!=null?true:v.on,bri:v.bri!=null?v.bri:d.bri}})}
function setLight(n,v,say){const id=Math.random(),undo=t=>{if(LT.pend[n]&&LT.pend[n].id===id){delete LT.pend[n];say&&say(t)}};LT.pend[n]={v,id};post({hm:{n,v}},()=>undo("Couldn't reach the house. "+n+" wasn't changed."));setTimeout(()=>undo(n+" didn't answer."),12000)}
const lights=()=>{const R=CFG.home.rooms||[],of={},c=s=>String(s).toLowerCase();R.forEach(r=>(r.devices||[]).forEach(n=>{const f=LT.devs.find(d=>c(d.name)===c(n)||(d.hbName&&c(d.hbName)===c(n)));if(f&&!of[f.name])of[f.name]=r.name}));const o=R.map(r=>r.name),ix=x=>{const i=o.indexOf(x);return i<0?99:i};
  return devs().map(d=>({n:d.name,k:hmKind(d),on:!!d.on,ok:d.reach!==false,b:d.bri,r:of[d.name]||(R.length?'Other':'Lights')})).sort((x,y)=>ix(x.r)-ix(y.r))};
/* ---- pictures ---- */
async function scenery(){for(let i=0;i<3;i++){let r=null;try{const j=await (await get('/wall?orient=wide&theme='+(Math.random()<.75?'nature':'animals')+'&seen='+encodeURIComponent(WL.seen.filter(x=>/pexels|pixabay/.test(x)).slice(-40).join(',')),12000)).json();if(j&&j.photo)r={url:j.photo.url,key:j.photo.link}}catch(e){}
  if(!r)try{r=await wlCommons(WL_NAT)}catch(e){}if(r&&r.url){WL.seen=WL.seen.concat(r.key||r.url).slice(-120);NM.set('seen',WL.seen);return r}}return null}
let PICS=null;async function pics(){if(PICS&&Date.now()-PICS.at<18e5)return PICS;try{const j=await (await get('/photos')).json();if(j.error)throw 0;PICS={ids:[...new Set((j.files||[]).map(f=>f.id))],msg:j.note||'No photos in the family folder yet.',at:Date.now()};return PICS}catch(e){return PICS||{ids:[],msg:"The photos aren't loading right now."}}}
window.__nk={
  tasks:()=>({list:LIST.list,at:LIST.at,timers:TM,ring:[1]}),tk,
  data:()=>({wx:WXD,calOk:!!calAt,calErr,events:EV,audio:{kind:AUD.kind,label:AUD.label,vol:AUD.vol}}),
  photo:scenery,pics,play:q=>Promise.resolve(q[0]==='~'?audSleep(q.slice(1),0):audRadio(q)).then(m=>AUD.kind?'':(m||"That didn't start. Try another one.")).catch(()=>"That didn't start. Try another one."),
  stop:audStop,vol:d=>{AUD.vol=Math.max(.1,Math.min(1,Math.round((AUD.vol+d)*10)/10));audSave();audLevel()},
  jar:(ok,bad)=>{let d=0;const end=f=>x=>{if(!d){d=1;JB=null;f(x)}};JB=end(ok);post({tk:{bank:1}},end(bad));setTimeout(end(bad),8000)},
  home:lights,set:setLight,camAsk:(o,bad)=>{kcSeal(o).then(d=>post({tk:{cam:d}},bad)).catch(bad||(()=>{}))},camOn:f=>{CC=f}};
    var EAR={mode:'off',why:'',ctx:null,ring:[],rn:0,rec:null,log:[],eng:null,acc:[],an:0,busy:0,last:0,asks:[],peak:0,pt:0,h:null,on:1,loud:0,quiet:0,fl:.004,lv:[],slow:0,gen:0},SURE=.85,THR=.5,MAYBE=.14;   /* under THR she double-checks with Whisper before lighting up */
    try{EAR.on=localStorage.getItem('nk-mic')!=='0'?1:0}catch(e){}
    function elog(t){if(window.NovaApp)console.log('NOVAEAR '+t);EAR.log.push([Date.now(),t]);if(EAR.log.length>60)EAR.log.shift()}
    function emode(m,why){EAR.mode=m;EAR.why=why||'';if(EAR.h)EAR.h.state(m,EAR.why)}
    function relay(path,body,type,rt,ms){return new Promise(function(ok,no){var x=new XMLHttpRequest();x.open('POST',relayBase()+path);x.setRequestHeader('X-Nova-Key',SECRETS.calkey);x.setRequestHeader('Content-Type',type);x.responseType=rt;x.timeout=ms;
      x.onload=function(){x.status>=200&&x.status<300?ok(x.response):no(new Error('said '+x.status))};x.onerror=function(){no(new Error('no connection'))};x.ontimeout=function(){no(new Error('too slow'))};x.send(body)})}
    function wav(L){var n=0,o=44;L.forEach(function(b){n+=b.length});var v=new DataView(new ArrayBuffer(44+n*2)),w=function(p,t){for(var i=0;i<t.length;i++)v.setUint8(p+i,t.charCodeAt(i))};
      w(0,'RIFF');v.setUint32(4,36+n*2,true);w(8,'WAVEfmt ');v.setUint32(16,16,true);v.setUint16(20,1,true);v.setUint16(22,1,true);v.setUint32(24,16000,true);v.setUint32(28,32000,true);v.setUint16(32,2,true);v.setUint16(34,16,true);w(36,'data');v.setUint32(40,n*2,true);
      var pk=0;L.forEach(function(b){for(var i=0;i<b.length;i++)pk=Math.max(pk,Math.abs(b[i]))});var up=pk>0?Math.max(1,Math.min(20,.6/pk)):1;
      L.forEach(function(b){for(var i=0;i<b.length;i++,o+=2)v.setInt16(o,Math.max(-1,Math.min(1,b[i]*up))*32767,true)});return new Blob([v.buffer],{type:'audio/wav'})}
    function hear(L){return relay('/stt?who=Rosemary',wav(L),'audio/wav','json',12000).then(function(j){if(!j||j.error){elog('hearing: '+(j&&j.error||'nothing back'));throw new Error(j&&j.capped?'capped':'stt')}return String(j.text||'').trim()})}
    var HN=/\b(?:hey|hay|hi|ok|okay|a)?[,.!\s]*(?:n[ou]va|nover|innova|anova|no va)\b[,.!?\s]*/i;
    var NAME=/\b(?:n[ou]v[aeo]\w{0,2}|nover|i+n+ova|an+ova|han+ova|no va|noah|nora|nola)\b/i,HEY=/\b(?:hey|hay|hi|ok|okay|a)[,.!\s]+(?:nova|nover|innova|anova|no va)\b[,.!?\s]*/ig;
    function tail(ms){var n=ms*16,o=[],i=EAR.ring.length;while(n>0&&i>0){var b=EAR.ring[--i];o.unshift(b);n-=b.length}return o}
    function duck(on){window._duck=on?1:0;audLevel();try{NovaApp.duck(window.__novaTok,!!on)}catch(e){}}
    /* listen for a request. pre: also use the last moment before the wake word was noticed, so "hey Nova add milk" in one breath isn't cut */
    function arm(pre,sc){if(EAR.mode==='off')return;EAR.gen++;EAR.rec=pre?tail(3200):[];EAR.pre=pre?1:0;EAR.probed=0;EAR.unsure=pre&&sc<SURE?1:0;EAR.t0=Date.now();EAR.loud=0;EAR.quiet=0;EAR.said=0;var s=EAR.lv.slice().sort(function(a,b){return a-b});EAR.fl=Math.max(.0008,s.length?s[Math.floor(s.length*.2)]:.004);duck(1);emode('listen')}
    function rest(){EAR.rec=null;EAR.ring=[];EAR.rn=0;/* what's been dealt with is never heard again */duck(0);EAR.last=Date.now();if(EAR.mode!=='off')emode('idle')}
    function strip(t){var x,last=null;HEY.lastIndex=0;while((x=HEY.exec(t)))last=x;if(last)return t.slice(last.index+last[0].length).replace(/^[\s,.!?-]+/,'').trim();   /* she may have caught two tries in one go: the last one counts */
      var m=t.match(HN)||t.match(NAME),c=m&&m.index<14?t.slice(m.index+m[0].length):t;return c.replace(/^[\s,.!?-]+/,'').trim()}
    function finish(){var L=EAR.rec,u=EAR.unsure;EAR.rec=null;run(hear(L).then(function(t){if(u&&!NAME.test(t)){elog('not for me: "'+t.slice(0,40)+'"');var e=new Error('notme');throw e}return t}))}
    /* said in one breath, the question can be over before she lights up. If it goes quiet, check what she already has */
    function probe(){EAR.probed=1;var g=EAR.gen;hear(EAR.rec.slice()).then(function(t){if(g!==EAR.gen||EAR.mode!=='listen'||EAR.said)return;var c=NAME.test(t)?strip(t):'';elog('already said: "'+t.slice(0,60)+'"');if(c&&/\w{2}/.test(c)){EAR.rec=null;EAR.gen++;run(Promise.resolve(t))}}).catch(function(){})}
    function run(P){var g=EAR.gen;emode('think');
      P.then(function(t){if(g!==EAR.gen)return;var c=strip(t);elog('heard "'+t.slice(0,90)+'"');
        if(!c||/^(?:you|thank you\.?|thanks for watching.*|bye\.?|\.+)$/i.test(c)){EAR.h.answer("Sorry, I didn't catch that.",0).then(rest,rest);return}
        return EAR.h.cmd(c).then(function(a){if(g!==EAR.gen)return;elog('said "'+String(a&&a.say||'').slice(0,90)+'"');emode('speak');return EAR.h.answer(a&&a.say||'',a&&a.show).then(function(){if(g!==EAR.gen)return;a&&a.ask?arm(0):rest();if(a&&a.after)a.after()})})
      }).catch(function(e){if(g!==EAR.gen)return;if(e&&e.message==='notme'){rest();return}elog('problem: '+(e&&e.message));emode('speak');EAR.h.answer(e&&e.message==='capped'?"I've used up today's free hearing. I'll be back tomorrow.":"I couldn't reach the internet just now.",0).then(rest,rest)})}
    function maybe(sc){var now=Date.now();EAR.asks=EAR.asks.filter(function(t){return now-t<36e5});/* weak guesses are capped lower, so a noisy evening can't use up the free hearing (400 a day) */
      if(EAR.asks.length>=(sc>=.35?30:20)){if(now-(EAR.capAt||0)>6e5){EAR.capAt=now;elog('enough double-checks for this hour')}return}if(now-(EAR.askAt||0)<2500)return;EAR.askAt=now;EAR.asks.push(now);var g=EAR.gen;
      setTimeout(function(){if(EAR.mode!=='idle')return;hear(tail(2600)).then(function(t){var hit=/\b(?:hey|hay|hi|ok|okay)[,.!\s]+(?:nova|innova|anova|nover)\b/i.test(t)||/^\W*(?:a |an |in |i )?(?:i?n+ova|an+ova|han+ova)\b/i.test(t)||(sc>=.35&&NAME.test(t));elog('maybe '+sc.toFixed(2)+', heard "'+t.slice(0,50)+'"'+(hit?', yes':', no'));if(!hit||EAR.mode!=='idle'||g!==EAR.gen)return;
          /* they may have said the whole thing already: use it if they've stopped talking, otherwise keep everything heard so far and listen on */
          var c=strip(t),lv=EAR.lv.slice(-9),s=EAR.lv.slice().sort(function(a,b){return a-b}),fl=Math.max(.0008,s[Math.floor(s.length*.2)]||.004),talking=lv.some(function(x){return x>Math.max(.0022,fl*2.6)});
          if(c.split(/\s+/).length>1&&!talking){EAR.gen++;duck(1);run(Promise.resolve(t))}else{arm(1,1);if(c)EAR.said=1}}).catch(function(){})},350)}
    function info(){return 'Mic level '+((EAR.now||0)*1000).toFixed(1)+', loudest '+((EAR.top||0)*1000).toFixed(1)+', boost x'+(EAR.gain||1).toFixed(1)+' | thinking '+(EAR.eng?EAR.eng.avgMs().toFixed(0):'?')+' of 80 ms | last score '+(EAR.sc||0).toFixed(2)+', best '+(EAR.best||0).toFixed(2)}
    function onAudio(b){var e=0,i;for(i=0;i<b.length;i++)e+=b[i]*b[i];EAR.ring.push(b);EAR.rn+=b.length;while(EAR.rn>72000)EAR.rn-=EAR.ring.shift().length;
      EAR.sq=(EAR.sq||0)+e;EAR.sn=(EAR.sn||0)+b.length;
      if(EAR.sn>=1280){var rms=Math.sqrt(EAR.sq/EAR.sn);EAR.sq=EAR.sn=0;if(EAR.mode==='idle'){EAR.lv.push(rms);if(EAR.lv.length>250)EAR.lv.shift()}
        EAR.top=Math.max(rms,(EAR.top||0)*.996);EAR.gain=Math.max(1,Math.min(14,.11/Math.max(.004,EAR.top)));EAR.now=rms;
        if(rms>1e-6)EAR.alive=Date.now();var dead=Date.now()-(EAR.alive||0)>8000;if(dead!==!!EAR.dead){EAR.dead=dead;elog(dead?'the mic is silent (switch on top of the Portal?)':'the mic is back');if(EAR.h)EAR.h.state(EAR.mode,dead?'silent':'')}
        if(EAR.mode==='listen'){var dt=Date.now()-EAR.t0,on=rms>Math.max(.0022,EAR.fl*2.6);if(on&&dt>250){EAR.loud++;EAR.quiet=0}else EAR.quiet++;if(EAR.h)EAR.h.level(Math.min(1,rms*12));
          if(EAR.loud>=3)EAR.said=1;if((EAR.said&&EAR.quiet>=11)||dt>10000){finish()}else if(!EAR.said&&EAR.pre&&!EAR.probed&&EAR.quiet>=7&&dt>600){probe()}else if(!EAR.said&&dt>7500){elog('nobody said anything');rest()}}}
      if(EAR.mode==='listen'&&EAR.rec)EAR.rec.push(b);
      EAR.acc.push(b);EAR.an+=b.length;if(EAR.an>48000){EAR.acc=[];EAR.an=0;elog('fell behind, skipped some sound');return}if(!EAR.busy&&EAR.an>=1280)drain()}
    async function drain(){EAR.busy=1;var E0=EAR.eng;try{while(EAR.an>=1280&&EAR.eng&&EAR.eng===E0){var a=new Float32Array(EAR.an),o=0;EAR.acc.forEach(function(x){a.set(x,o);o+=x.length});EAR.acc=[];EAR.an=0;var g=EAR.gain||1;if(g>1.05)for(var k=0;k<a.length;k++)a[k]=Math.max(-1,Math.min(1,a[k]*g));var S=await E0.push(a);if(EAR.eng!==E0)break;
        for(var i=0;i<S.length;i++){var sc=S[i],now=Date.now();if(sc==null)continue;EAR.sc=sc;EAR.best=Math.max(sc,(EAR.best||0)*.998);if(sc>=.12){if(now-EAR.pt>2500&&EAR.peak)elog('best guess '+EAR.peak.toFixed(2));if(now-EAR.pt>2500)EAR.peak=0;EAR.peak=Math.max(EAR.peak,sc);EAR.pt=now}
          if(EAR.mode!=='idle'||now-EAR.last<1200)continue;if(sc>=THR){EAR.last=now;elog('woke '+sc.toFixed(2));arm(1,sc)}else if(sc>=MAYBE)maybe(sc)}
        if(E0.avgMs()>74){if(++EAR.slow>40){elog('too slow: '+E0.avgMs().toFixed(0)+' ms for every 80, trying again soon');EAR.slow=0;earStop('slow');setTimeout(earStart,20000)}}else EAR.slow=0}}catch(e){if(EAR.eng===E0){elog('stopped: '+(e&&e.message));earStop('error');setTimeout(earStart,5000)}}if(!EAR.eng||EAR.eng===E0)EAR.busy=0}
    function earStop(why){EAR.gen++;try{EAR.stream&&EAR.stream.getTracks().forEach(function(t){t.stop()})}catch(e){}try{EAR.ctx&&EAR.ctx.close()}catch(e){}try{EAR.eng&&EAR.eng.end()}catch(e){}EAR.ctx=EAR.stream=EAR.eng=EAR.rec=null;EAR.busy=0;EAR.acc=[];EAR.an=0;EAR.ring=[];EAR.rn=0;duck(0);emode('off',why)}
    /* the wake word runs in its own thread, so the page being busy can't make her deaf */
    function engine(){return new Promise(function(ok,no){
      var src="var E=null,Q=Promise.resolve();onmessage=function(e){var d=e.data;if(d.init){Q=(async function(){try{importScripts('https://cdn.jsdelivr.net/npm/onnxruntime-web@1.20.1/dist/ort.min.js');ort.env.wasm.wasmPaths='https://cdn.jsdelivr.net/npm/onnxruntime-web@1.20.1/dist/';ort.env.wasm.numThreads=1;E=await OWWEngine.create(ort,d.init);postMessage({ready:1})}catch(x){postMessage({bad:String(x&&x.message||x)})}})();return}Q=Q.then(async function(){try{var s=await E.push(d.pcm);postMessage({s:s,ms:E.avgMs()})}catch(x){postMessage({s:[],err:String(x&&x.message||x)})}})};\n"+OWWEngine.toString();
      var w=new Worker(URL.createObjectURL(new Blob([src],{type:'application/javascript'}))),wait=null,t=setTimeout(function(){no(new Error('the wake word took too long to load'))},60000);
      var eng={ms:[],avg:0,avgMs:function(){return eng.avg},push:function(a){return new Promise(function(y,n){var t=setTimeout(function(){wait=null;n(new Error('the wake word froze'))},10000);wait={y:function(v){clearTimeout(t);y(v)},n:function(v){clearTimeout(t);n(v)}};w.postMessage({pcm:a},[a.buffer])})},end:function(){try{w.terminate()}catch(e){}var q=wait;wait=null;if(q)q.y([])}};
      w.onmessage=function(e){var d=e.data;if(d.ready){clearTimeout(t);ok(eng)}else if(d.bad){clearTimeout(t);no(new Error(d.bad))}else{eng.avg=d.ms||eng.avg;var q=wait;wait=null;if(q)d.err?q.n(new Error(d.err)):q.y(d.s)}};
      w.onerror=function(e){clearTimeout(t);no(new Error('thread: '+(e.message||'failed')))};
      Promise.all(['mel','emb','wake'].map(function(n){return fetch('ear/'+n+'.onnx').then(function(r){if(!r.ok)throw new Error('ear file '+n);return r.arrayBuffer()}).then(function(b){return new Uint8Array(b)})})).then(function(m){w.postMessage({init:{mel:m[0],emb:m[1],wake:m[2]}})},function(e){clearTimeout(t);no(e)})})}
    /* some devices never answer: give up after 12 seconds, and close the mic if it turns up late */
    function mic(o){return new Promise(function(ok,no){var over=0,t=setTimeout(function(){over=1;no(new Error('the mic never answered'))},12000);MediaDevices.prototype.getUserMedia.call(navigator.mediaDevices,{audio:o}).then(function(s){clearTimeout(t);over?s.getTracks().forEach(function(x){x.stop()}):ok(s)},function(e){clearTimeout(t);over||no(e)})})}
    async function earStart(){if(EAR.mode!=='off'||EAR.starting||!EAR.on)return;EAR.starting=1;try{
        elog('asking for the mic');var st=await mic({channelCount:1,echoCancellation:true,noiseSuppression:true,autoGainControl:true}).catch(function(e){if(/NotAllowed/.test(e&&e.name))throw e;elog('mic, first try: '+(e&&(e.name+' '+e.message)));return mic(true)});
        EAR.stream=st;elog('mic is open, loading the wake word');EAR.eng=await engine();EAR.busy=0;EAR.slow=0;
        var c=EAR.ctx=new AudioContext({sampleRate:16000});EAR.stream=st;var src=c.createMediaStreamSource(st);
        await c.audioWorklet.addModule(URL.createObjectURL(new Blob([OWW_WORKLET],{type:'application/javascript'})));var nd=EAR.node=new AudioWorkletNode(c,'oww-cap');nd.port.onmessage=function(e){onAudio(e.data)};src.connect(nd);
        if(c.state!=='running')await c.resume();st.getAudioTracks()[0].onended=function(){elog('the mic went away');earStop('mic');setTimeout(earStart,15000)};EAR.alive=Date.now();EAR.dead=false;elog('listening');EAR.last=Date.now()+1300;emode('idle')
      }catch(e){elog("couldn't start: "+(e&&(e.name+' '+e.message)));earStop(/NotAllowed|denied|Permission/i.test(e&&(e.name+e.message))?'mic':'error');if(EAR.on)setTimeout(earStart,/NotAllowed/.test(e&&e.name)?60000:30000)}EAR.starting=0;if(!EAR.on&&EAR.mode!=='off')earStop('off')}
    setInterval(function(){if(window.NovaApp){if(EAR.ctx&&EAR.ctx.state==='suspended')EAR.ctx.resume();console.log('NOVAEAR status '+EAR.mode+' '+(EAR.why||'')+' on='+EAR.on+' starting='+(EAR.starting||0)+' sound='+(EAR.ctx?EAR.ctx.state:'none')+' page='+document.visibilityState+' | '+info()+' | '+(window.__fit||''))}},10000);
    window.__nk.ear={use:function(h){EAR.h=h;h.state(EAR.mode,EAR.why);if(window.NovaApp||window.__earTest)earStart()},talk:function(){if(EAR.mode==='speak'||EAR.mode==='think'||EAR.mode==='listen'){EAR.gen++;rest()}else arm(0)},hush:function(){if(EAR.mode==='speak'||EAR.mode==='think'||EAR.mode==='listen'){EAR.gen++;rest()}},
      on:function(){return !!EAR.on},set:function(v){EAR.on=v?1:0;try{localStorage.setItem('nk-mic',v?'1':'0')}catch(e){}v?earStart():earStop('off')},log:function(){return EAR.log.slice(-14)},info:info,app:function(){return !!window.NovaApp}};
    window.__nk.tts=function(t){return relay('/tts',JSON.stringify({t:t}),'text/plain','blob',9000).catch(function(e){elog('no voice: '+(e&&e.message));throw e})};
    window.__nk.ask=function(q,ctx){return relay('/ask',JSON.stringify({q:q,ctx:ctx,who:''}),'text/plain','json',35000).then(function(j){if(!j||!j.answer)throw new Error('no answer');return j.answer})};
    /* the app's own abilities (Apple Music, the Portal's volume). The token keeps other sites' frames from using them */
    window.__nk.app=function(f){try{var a=[window.__novaTok].concat([].slice.call(arguments,1));return window.NovaApp?NovaApp[f].apply(NovaApp,a):null}catch(e){return null}};

if(SECRETS.calkey&&SECRETS.relay){loadCfg();loadWx();loadCal();setInterval(loadCfg,6*36e5);setInterval(loadWx,15*6e4);setInterval(loadCal,10*6e4)}else calErr='This screen needs its link. Hold the top left corner, then Change the Nova link';
if(CFG.lat)loadWx();
/* a newer kitchen? load it once nobody's around */
let seenPg=null,lastT=0;addEventListener('touchstart',()=>{lastT=Date.now()},{passive:true,capture:true});
setInterval(()=>{fetch(location.pathname+'?t='+Date.now(),{cache:'no-store'}).then(r=>r.ok?r.text():'').then(t=>{if(!/Nova kitchen/.test(t))return;if(seenPg&&t!==seenPg&&Date.now()-lastT>18e4&&!AUD.kind&&!TM.length&&!/listen|think|speak/.test(EAR.mode))location.reload();else if(!seenPg)seenPg=t}).catch(()=>{})},3e5);
fetch(location.pathname+'?t='+Date.now(),{cache:'no-store'}).then(r=>r.ok?r.text():'').then(t=>{if(/Nova kitchen/.test(t))seenPg=t}).catch(()=>{});
