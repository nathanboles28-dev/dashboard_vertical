/* Nova on the Portal: runs inside the normal Nova page (view-only mode).
   Keeps only the pages below, and shrinks any page that would run off the bottom of the screen. */
(function(){
  if(window.__novaPortal||!document.body||typeof CFG==='undefined')return; window.__novaPortal=1;
  var KEEP=['wall','echo','np','forecast','coming','week','local','news','home','gameday','live','hub','standings','photos'];
  var st=document.createElement('style'); st.textContent=['@media (orientation:landscape){',
    /* main page: clock + weather + month on top, hours + radar + coming up under it, next game along the bottom */
    '#pEcho .em{display:grid!important;grid-template-columns:1.1fr 1fr 1fr;grid-template-rows:auto 27vw auto;gap:2vw;align-content:start}',
    '#pEcho .em>*{margin:0!important}',
    '#pEcho .em-fx,#pEcho .em-row{display:contents!important}',
    '#pEcho .em-top{grid-column:1/3;grid-row:1}',
    '#pEcho .em-cal,#pEcho .em-npc{grid-column:3;grid-row:1}',
    '#pEcho .em-hr{grid-column:1;grid-row:2;height:auto!important}',
    '#pEcho .em-rad{grid-column:2;grid-row:2;height:auto!important}',
    '#pEcho .em-up{grid-column:3;grid-row:2;height:auto!important}',
    '#pEcho .em-g{grid-column:1/-1;grid-row:3}',
    /* forecast: today on the left, the 7 days on the right */
    '#pFc .gl-card{display:grid!important;grid-template-columns:minmax(0,1.1fr) minmax(0,1fr);grid-template-rows:auto auto auto auto 1fr auto;column-gap:3vw}',
    '#pFc .gl-card>*{grid-column:1}',
    '#pFc .gl-hours~.gl-hr{display:none}',
    '#pFc .gl-hours~.gl-k{grid-column:2;grid-row:1;align-self:start}',
    '#pFc .gl-day{grid-template-columns:auto 7vw minmax(0,1fr) auto!important}',
    '.nv-title{padding-bottom:.12em;margin-bottom:-.12em}',
    '#pFc .gl-days{grid-column:2;grid-row:1/6;margin-top:5vh;min-height:0}',
    '#pFc .gl-days~*{grid-column:1/-1;grid-row:6}',
    /* standings: room for the team names */
    '#standBody .str{grid-template-columns:4vh 5vh 1fr 5vh 5vh 5vh 5vh 6.5vh!important}','}',
    '@media (orientation:portrait){.nv-hero .nv-title{font-size:6.2vw!important}}'
  ].join('\n'); (document.head||document.documentElement).appendChild(st);
  function pages(){try{
    var l=CFG.pages||[]; if(l.some(function(p){return KEEP.indexOf(p.type)<0}))CFG.pages=l.filter(function(p){return KEEP.indexOf(p.type)>=0});
  }catch(e){}}
  var MIN=.45;
  function targets(P){return [].slice.call(P.querySelectorAll('.em,.nv,#pHome>div:not(.jf-title)')).filter(function(e){return e.getClientRects().length&&!(e.parentElement&&e.parentElement.closest('.em,.nv'))})}
  /* lowest visible thing in the box, following content that spills out of its card */
  function bottom(C){var lim=0;[].forEach.call(C.querySelectorAll('*'),function(e){
      if(e.closest('svg')&&e.tagName.toLowerCase()!=='svg'&&e.tagName.toLowerCase()!=='text')return;
      var r=e.getBoundingClientRect(); if(!r.width||!r.height)return;
      var s=getComputedStyle(e); if(s.visibility==='hidden'||s.display==='none')return;
      var moving=e.closest('[class*="marq"],[class*="tick"]'); if(moving)return;
      if(r.bottom>lim)lim=r.bottom});return lim}
  /* a card whose own text is cut off by its bottom edge */
  function cut(C){return [].some.call(C.querySelectorAll('.nv-t,.nv-hero,.em-up,.em-cal,.gl-card'),function(c){
      var b=c.getBoundingClientRect().bottom;
      return [].some.call(c.querySelectorAll('*'),function(e){if(e.tagName==='svg'||(e.closest('svg')&&e.tagName!=='text')||!e.textContent.trim())return false;
        var r=e.getBoundingClientRect();return r.height&&r.top<b+200&&r.bottom>b+1})})}
  /* writing that runs off the right-hand side of its box */
  function wide(C){var R=C.getBoundingClientRect().right;return [].some.call(C.querySelectorAll('*'),function(e){
      if(e.closest('svg')||e.closest('[class*="marq"],[class*="tick"]')||!e.textContent.trim())return false;
      var r=e.getBoundingClientRect();return r.height&&r.right>R+3})}
  function fit(){try{
    var P=document.querySelector('.page.on'); if(!P)return;
    var floor=innerHeight-innerHeight*.055;            /* leave the page-dots strip clear */
    targets(P).forEach(function(C){
      var h=C.textContent.length+'|'+C.children.length+'|'+innerWidth+'x'+innerHeight+'|'+C.querySelectorAll('*').length;
      if(C.__fit===h)return; C.__fit=h;
      var z=1; C.style.zoom='';
      while(z>MIN&&(bottom(C)>Math.max(floor,C.getBoundingClientRect().bottom)+2||cut(C)||wide(C))){z=Math.round((z-.05)*100)/100;C.style.zoom=z}
      C.__z=z;
    })}catch(e){}}

  /* ---------- Smart home: a touch page. Commands go to the dashboard Mac over your private channel, the same way the phone remote does it. ---------- */
  var PV={pend:{},drag:0,touch:0,note:'',sig:'',nt:0};
  function send(o,bad){post({hm:o},bad)}
  function post(o,bad){var T=(SECRETS||{}).topic;if(!T){bad();return}
    Promise.resolve(nbCheck()).then(function(ok){var x=new XMLHttpRequest();x.open('POST',ok?nbBase()+'/bus/'+T:'https://ntfy.sh/'+T);x.timeout=8000;
      x.onload=function(){if(x.status<200||x.status>299)bad()};x.onerror=x.ontimeout=bad;x.send(JSON.stringify(o))}).catch(bad)}
  function note(t){if(PV.say){PV.say(t);return}PV.note=t;clearTimeout(PV.nt);PV.nt=setTimeout(function(){PV.note='';draw()},7000);draw()}
  function set(name,v){var id=Date.now()+Math.random();PV.pend[name]={v:v,id:id};draw();
    var mine=function(){return PV.pend[name]&&PV.pend[name].id===id};
    send({n:name,v:v},function(){if(mine()){delete PV.pend[name];note("Couldn't reach Nova. "+name+" wasn't changed.")}});
    setTimeout(function(){if(mine()){delete PV.pend[name];note(name+" didn't answer.")}},12000)}
  function same(d,v){return (v.on==null||!!d.on===v.on)&&(v.bri==null||Math.abs((d.bri||0)-v.bri)<=3)}
  function devs(){return (HM.devs||[]).map(function(d){var q=PV.pend[d.name];if(!q)return d;if(same(d,q.v)){delete PV.pend[d.name];return d}
    var c={};for(var k in d)c[k]=d[k];if(q.v.on!=null)c.on=q.v.on;if(q.v.bri!=null){c.bri=q.v.bri;c.on=true}c.wait=1;return c})}
  function light(d){return hmKind(d)==='light'}
  function draw(){try{var b=document.getElementById('hmBody');if(!b)return;var L=devs();
    if(!L.length){if(PV.sig!=='none'||!b.querySelector('.pvh')){PV.sig='none';b.innerHTML='<div class="pvh"><div class="pv-msg">Getting your devices from the dashboard Mac…</div></div>'}return}
    if(PV.drag)return;
    var used={},R=((CFG.home||{}).rooms||[]).map(function(r){return {name:r.name,d:(r.devices||[]).map(function(n){var f=hmFind(n);return f&&L.filter(function(x){return x.name===f.name})[0]}).filter(function(x){if(!x||used[x.name])return false;return used[x.name]=1})}}).filter(function(r){return r.d.length});
    var rest=L.filter(function(d){return !used[d.name]});if(rest.length)R.push({name:R.length?'Other':'Devices',d:rest});
    var on=L.filter(function(d){return light(d)&&d.on&&d.reach}).length;
    var sig=JSON.stringify([R.map(function(r){return [r.name,r.d.map(function(d){return [d.name,d.on,d.bri,d.reach,d.wait]})]}),PV.note]);
    if(sig===PV.sig&&b.querySelector('.pvh .pv-top'))return;PV.sig=sig;
    b.innerHTML='<div class="pvh"><div class="pv-top"><h2>Home</h2><span>'+esc(PV.note||(on?on+(on===1?' light on':' lights on'):'All lights are off'))+'</span>'+(on?'<button class="pv-off">All lights off</button>':'')+'</div><div class="pv-rooms">'+
      R.map(function(r){return '<div class="pv-room"><h3>'+esc(r.name)+'</h3><div class="pv-g">'+r.d.map(function(d){var lit=d.on&&d.reach;
        return '<div class="pv-d'+(lit?' on':'')+(d.reach?'':' gone')+(d.wait?' wait':'')+'" data-n="'+esc(d.name).replace(/"/g,'&quot;')+'"><div class="pv-r">'+ghS(ghDevIc(d))+'<div><b>'+esc(d.name)+'</b><small>'+(!d.reach?'No power':lit?(light(d)&&d.bri!=null?d.bri+'%':'On'):'Off')+'</small></div><i></i></div>'+
          (lit&&light(d)&&d.bri!=null?'<input type="range" min="1" max="100" value="'+d.bri+'">':'')+'</div>'}).join('')+'</div></div>'}).join('')+'</div></div>';
  }catch(e){}}
  function wire(){var b=document.getElementById('hmBody');if(!b||b.__pv)return;b.__pv=1;
    b.addEventListener('click',function(e){PV.touch=Date.now();if(e.target.closest('input'))return;
      if(e.target.closest('.pv-off')){devs().forEach(function(d){if(light(d)&&d.on&&d.reach)set(d.name,{on:false})});return}
      var c=e.target.closest('.pv-d');if(!c)return;var d=devs().filter(function(x){return x.name===c.dataset.n})[0];if(!d)return;
      if(!d.reach){note(d.name+' has no power or is offline.');return}set(d.name,{on:!d.on})});
    /* sliding a slider must not also swipe to the next page */
    ['touchstart','touchmove','touchend'].forEach(function(t){b.addEventListener(t,function(e){PV.touch=Date.now();if(e.target.closest&&e.target.closest('input'))e.stopPropagation()},{passive:true})});
    b.addEventListener('input',function(e){PV.drag=1;PV.touch=Date.now();var s=e.target.closest('.pv-d').querySelector('small');if(s)s.textContent=e.target.value+'%'});
    b.addEventListener('change',function(e){PV.drag=0;PV.touch=Date.now();set(e.target.closest('.pv-d').dataset.n,{bri:+e.target.value})});
    b.addEventListener('touchcancel',function(){PV.drag=0;draw()})}
  try{window.renderHome=function(){wire();draw()};
    /* stay on the page while someone is using it; a swipe still leaves */
    var np0=window.nextPage,wt=0;window.nextPage=function(f,h){clearTimeout(wt);
      if(arguments.length<2&&!f&&f!==0&&window._curPage==='home'&&Date.now()-PV.touch<60000){wt=setTimeout(function(){window.nextPage()},10000);return}
      var r=np0.apply(this,arguments);try{hb.style.display=window._curPage==='home'?'none':''}catch(e){}return r};
    var hb=document.createElement('button');hb.id='pvHomeBtn';hb.innerHTML=ghS('home');hb.setAttribute('aria-label','Smart home');document.body.appendChild(hb);
    ['touchstart','touchend'].forEach(function(t){hb.addEventListener(t,function(e){e.stopPropagation()},{passive:true})});
    hb.addEventListener('click',function(){PV.touch=Date.now();window.nextPage('home',90)});
    var s2=document.createElement('style');s2.textContent=[
      '#pvHomeBtn{position:fixed;right:14px;bottom:14px;width:60px;height:60px;border-radius:50%;border:0;background:#1f354d;color:#fff;box-shadow:0 4px 16px rgba(0,0,0,.35);z-index:900;display:grid;place-items:center;padding:0}',
      '#pvHomeBtn svg{width:28px;height:28px;fill:none;stroke:currentColor;stroke-width:1.8;stroke-linejoin:round}',
      'html body #pHome #hmBody{left:28px;right:28px;top:52px;bottom:64px;display:block!important}',
      '.pvh{color:#fff;font-family:Inter,Roboto,sans-serif}.pv-msg{font-size:26px;text-align:center;padding-top:30vh}',
      '.pv-top{display:flex;align-items:center;gap:18px;min-height:56px;margin-bottom:12px}.pv-top h2{font-size:36px;font-weight:700;margin:0;color:#fff}.pv-top span{font-size:19px;flex:1}',
      '.pv-off{font:600 18px Inter,Roboto,sans-serif;color:#fff;background:#1f354d!important;border:0;border-radius:16px;padding:0 22px;height:54px}',
      '.pv-room h3{font-size:18px;font-weight:600;margin:0 0 8px 2px;color:#fff}.pv-room{margin-bottom:14px;min-width:0}',
      '.pv-rooms{display:grid;grid-template-columns:1fr 1fr;column-gap:20px;align-items:start}@media (orientation:portrait){.pv-rooms{grid-template-columns:1fr}.pv-g{grid-template-columns:1fr 1fr!important}}',
      '.pv-g{display:grid;grid-template-columns:1fr;gap:10px}',
      'html:not(#_e) body #pHome #hmBody .pv-d{background:#1f354d!important;color:#fff}html:not(#_e) body #pHome #hmBody .pv-d.on{background:#7a5226!important}.pv-d.on svg{color:#ffd9a3}.pv-d{border-radius:18px;padding:0 18px;min-height:72px;min-width:0;cursor:pointer;-webkit-tap-highlight-color:transparent;transition:background .15s}.pv-d.gone{opacity:.55}.pv-d.wait i{opacity:.5}.pv-d:active{filter:brightness(1.12)}',
      '.pv-r{display:flex;align-items:center;gap:14px;height:72px}.pv-r svg{width:30px;height:30px;flex:none;fill:none;stroke:currentColor;stroke-width:1.7;stroke-linecap:round;stroke-linejoin:round}.pv-r>div{flex:1;min-width:0}',
      '.pv-r b{display:block;font-size:20px;font-weight:600;color:inherit;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}.pv-r small{font-size:16px;color:inherit;opacity:.85}',
      '.pv-r i{flex:none;width:52px;height:30px;border-radius:15px;background:rgba(255,255,255,.2);position:relative}.pv-r i:after{content:"";position:absolute;left:3px;top:3px;width:24px;height:24px;border-radius:50%;background:#fff;transition:left .15s}.pv-d.on i{background:#e8a45c}.pv-d.on i:after{left:25px}',
      '.pv-d input{-webkit-appearance:none;appearance:none;display:block;width:100%;height:34px;margin:0 0 14px;border-radius:17px;background:rgba(0,0,0,.3);overflow:hidden;touch-action:none}',
      '.pv-d input::-webkit-slider-thumb{-webkit-appearance:none;width:34px;height:34px;border-radius:50%;background:#fff;box-shadow:-1000px 0 0 983px #e8a45c}'
    ].join('\n');document.head.appendChild(s2);
    if(window._curPage==='home'){hb.style.display='none';window.renderHome()}
    setInterval(function(){if(window._curPage==='home')draw()},1000);
  }catch(e){}
  /* pick up a new version of this file by itself, once nobody has touched the screen for a few minutes */
  addEventListener('touchstart',function(){PV.any=Date.now()},{passive:true,capture:true});
  if(window.__novaPortalSrc)setInterval(function(){if(Date.now()-(PV.any||0)<180000||AUD.kind||(TT.timers||[]).length||(window.__nk&&/listen|think|speak/.test(EAR.mode)))return;
    fetch('portal/assets/portal.js?t='+Date.now(),{cache:'no-store'}).then(function(r){return r.ok?r.text():''}).then(function(t){if(t.indexOf('__novaPortal')>=0&&t!==window.__novaPortalSrc)location.reload()}).catch(function(){})},600000);
  /* ---------- Kitchen screen: its own page (portal/kitchen) laid over Nova, fed by Nova's own data. Set KITCHEN to 0 for regular Nova only. ---------- */
  var KITCHEN=1,TT={list:[],timers:[],ring:[],at:0},JB=[];
  function kEl(){return document.getElementById('pvKitchen')}
  function kOpen(){if(kEl())return;var f=document.createElement('iframe');f.id='pvKitchen';f.src='portal/kitchen/index.html?t='+Date.now();
    f.style.cssText='position:fixed;inset:0;width:100%;height:100%;border:0;z-index:2147483000;background:#17324d';document.body.appendChild(f)}
  if(KITCHEN){
    window.__nk={
      tasks:function(){return TT},
      tk:function(o,bad){post({tk:o},bad||function(){})},
      data:function(){return {wx:WXD,calOk:!!calAt,calErr:calErr,events:(calEvents||[]).map(function(e){return {t:e.title,start:+e.start,end:+(e.end||e.start),all:!!e.allDay}}),audio:{kind:AUD.kind,label:AUD.label,vol:AUD.vol}}},
      photo:function(){return wlFetch()},
      pics:function(){return Promise.resolve(photosOn()?loadPhotos():0).then(function(){var n=0,w=function(ok){if(photos.length||photoMsg||n++>40)ok({ids:photos.map(function(f){return f.id}),msg:photosOn()?photoMsg:'No photo folder is set up in Nova.'});else setTimeout(function(){w(ok)},500)};return new Promise(w)})},
      play:function(q){return Promise.resolve(q.charAt(0)==='~'?audSleep(q.slice(1),0):audRadio(q)).then(function(m){return AUD.kind?'':(m||"That didn't start. Try another one.")}).catch(function(){return "That didn't start. Try another one."})},
      stop:function(){audStop(true)},
      vol:function(d){AUD.vol=Math.max(.1,Math.min(1,Math.round((AUD.vol+d)*10)/10));audSave();audLevel()},
      jar:function(ok,bad){var d=0,o={f:function(j){if(!d){d=1;ok(j)}}};JB=[o];post({tk:{bank:1}},function(){if(!d){d=1;bad()}});setTimeout(function(){if(!d){d=1;bad()}},8000)},
      home:function(){var R=((CFG.home||{}).rooms||[]),of={};R.forEach(function(r){(r.devices||[]).forEach(function(n){var f=hmFind(n);if(f&&!of[f.name])of[f.name]=r.name})});
        var L=devs().map(function(d){return {n:d.name,k:hmKind(d),on:!!d.on,ok:d.reach!==false,b:d.bri,r:of[d.name]||(R.length?'Other':'Lights')}}),o=R.map(function(r){return r.name});
        return L.sort(function(x,y){var i=o.indexOf(x.r),j=o.indexOf(y.r);return (i<0?99:i)-(j<0?99:j)})},
      set:function(n,v,say){PV.say=say;set(n,v)}
    };
    /* Cameras: ask the dashboard Mac for the picture. Same sealed messages as in Nova (kcSeal/kcOpen there). */
    var CC=[];window.__nk.camAsk=function(o,bad){kcSeal(o).then(function(d){post({tk:{cam:d}},bad||function(){})}).catch(bad||function(){})};window.__nk.camOn=function(f){CC=[f]};
    if(SECRETS.topic){
      nbSub(SECRETS.topic+'-cam','',function(d){if(d.event&&d.event!=='message')return;kcOpen(d.message).then(function(m){if(m)CC.forEach(function(f){f(m)})})});
      nbSub(SECRETS.topic+'-tasks','latest',function(d){if(d.event&&d.event!=='message')return;try{var j=JSON.parse(d.message);TT={list:j.list||[],timers:j.timers||[],ring:j.ring||[],at:j.at||Date.now()}}catch(e){}},function(ok){if(ok)post({tk:{ping:1}},function(){})});
      nbSub(SECRETS.topic+'-bank','',function(d){if(d.event&&d.event!=='message')return;try{var j=JSON.parse(d.message);JB.forEach(function(o){o.f(j)})}catch(e){}});
    }
    /* ---------- "Hey Nova" in the kitchen. The wake word runs right here on the Portal (Nova's own trained one); no sound leaves it until she hears her name.
       Then the few seconds after it go to Whisper on Nathan's relay, and the kitchen page works out what was asked. ---------- */
    var EAR={mode:'off',why:'',ctx:null,ring:[],rn:0,rec:null,log:[],eng:null,acc:[],an:0,busy:0,last:0,asks:[],peak:0,pt:0,h:null,on:1,loud:0,quiet:0,fl:.004,lv:[],slow:0,gen:0},THR=.85,MAYBE=.35;   /* under THR she double-checks with Whisper before lighting up */
    try{EAR.on=localStorage.getItem('nk-mic')!=='0'?1:0}catch(e){}
    function elog(t){EAR.log.push([Date.now(),t]);if(EAR.log.length>60)EAR.log.shift()}
    function emode(m,why){EAR.mode=m;EAR.why=why||'';if(EAR.h)EAR.h.state(m,EAR.why)}
    function relay(path,body,type,rt,ms){return new Promise(function(ok,no){var x=new XMLHttpRequest();x.open('POST',relayBase()+path);x.setRequestHeader('X-Nova-Key',SECRETS.calkey);x.setRequestHeader('Content-Type',type);x.responseType=rt;x.timeout=ms;
      x.onload=function(){x.status>=200&&x.status<300?ok(x.response):no(new Error('said '+x.status))};x.onerror=function(){no(new Error('no connection'))};x.ontimeout=function(){no(new Error('too slow'))};x.send(body)})}
    function wav(L){var n=0,o=44;L.forEach(function(b){n+=b.length});var v=new DataView(new ArrayBuffer(44+n*2)),w=function(p,t){for(var i=0;i<t.length;i++)v.setUint8(p+i,t.charCodeAt(i))};
      w(0,'RIFF');v.setUint32(4,36+n*2,true);w(8,'WAVEfmt ');v.setUint32(16,16,true);v.setUint16(20,1,true);v.setUint16(22,1,true);v.setUint32(24,16000,true);v.setUint32(28,32000,true);v.setUint16(32,2,true);v.setUint16(34,16,true);w(36,'data');v.setUint32(40,n*2,true);
      L.forEach(function(b){for(var i=0;i<b.length;i++,o+=2)v.setInt16(o,Math.max(-1,Math.min(1,b[i]))*32767,true)});return new Blob([v.buffer],{type:'audio/wav'})}
    function hear(L){return relay('/stt?who=Rosemary',wav(L),'audio/wav','json',12000).then(function(j){if(!j||j.error){elog('hearing: '+(j&&j.error||'nothing back'));throw new Error(j&&j.capped?'capped':'stt')}return String(j.text||'').trim()})}
    var HN=/\b(?:hey|hay|hi|ok|okay|a)?[,.!\s]*(?:n[ou]va|nover|innova|anova|no va)\b[,.!?\s]*/i;
    function tail(ms){var n=ms*16,o=[],i=EAR.ring.length;while(n>0&&i>0){var b=EAR.ring[--i];o.unshift(b);n-=b.length}return o}
    function duck(on){window._macSpeaking=on?1:0;try{NovaApp.duck(window.__novaTok,!!on)}catch(e){}}
    /* listen for a request. pre: also use the last moment before the wake word was noticed, so "hey Nova add milk" in one breath isn't cut */
    function arm(pre){if(EAR.mode==='off')return;EAR.gen++;EAR.rec=pre?tail(1300):[];EAR.t0=Date.now();EAR.loud=0;EAR.quiet=0;EAR.said=0;var s=EAR.lv.slice().sort(function(a,b){return a-b});EAR.fl=Math.max(.0025,s.length?s[Math.floor(s.length*.3)]:.004);duck(1);emode('listen')}
    function rest(){EAR.rec=null;duck(0);EAR.last=Date.now();if(EAR.mode!=='off')emode('idle')}
    function strip(t){var m=t.match(HN),c=m&&m.index<14?t.slice(m.index+m[0].length):t;return c.replace(/^[\s,.!?-]+/,'').trim()}
    function finish(){var L=EAR.rec;EAR.rec=null;run(hear(L))}
    function run(P){var g=EAR.gen;emode('think');
      P.then(function(t){if(g!==EAR.gen)return;var c=strip(t);elog('heard "'+t.slice(0,90)+'"');
        if(!c||/^(?:you|thank you\.?|thanks for watching.*|bye\.?|\.+)$/i.test(c)){EAR.h.answer("Sorry, I didn't catch that.",0).then(rest,rest);return}
        return EAR.h.cmd(c).then(function(a){if(g!==EAR.gen)return;elog('said "'+String(a&&a.say||'').slice(0,90)+'"');emode('speak');return EAR.h.answer(a&&a.say||'',a&&a.show).then(function(){if(g!==EAR.gen)return;a&&a.ask?arm(0):rest();if(a&&a.after)a.after()})})
      }).catch(function(e){if(g!==EAR.gen)return;elog('problem: '+(e&&e.message));emode('speak');EAR.h.answer(e&&e.message==='capped'?"I've used up today's free hearing. I'll be back tomorrow.":"I couldn't reach the internet just now.",0).then(rest,rest)})}
    function maybe(sc){var now=Date.now();EAR.asks=EAR.asks.filter(function(t){return now-t<36e5});if(EAR.asks.length>=15||now-(EAR.askAt||0)<2500)return;EAR.askAt=now;EAR.asks.push(now);var g=EAR.gen;
      setTimeout(function(){if(EAR.mode!=='idle')return;hear(tail(2600)).then(function(t){var hit=/\b(?:hey|hay|hi|ok|okay)[,.!\s]+(?:nova|innova|anova|nover)\b/i.test(t);elog('maybe '+sc.toFixed(2)+', heard "'+t.slice(0,50)+'"'+(hit?', yes':', no'));if(!hit||EAR.mode!=='idle'||g!==EAR.gen)return;
          /* they may have said the whole thing already: use it if they've stopped talking, otherwise keep everything heard so far and listen on */
          var c=strip(t.slice(t.search(HN))),lv=EAR.lv.slice(-9),s=EAR.lv.slice().sort(function(a,b){return a-b}),fl=Math.max(.0025,s[Math.floor(s.length*.3)]||.004),talking=lv.some(function(x){return x>Math.max(.006,fl*2.6)});
          if(c.split(/\s+/).length>1&&!talking){EAR.gen++;duck(1);run(Promise.resolve(t.slice(t.search(HN))))}else{arm(1);if(c){EAR.rec=tail(3000);EAR.said=1}}}).catch(function(){})},350)}
    function onAudio(b){var e=0,i;for(i=0;i<b.length;i++)e+=b[i]*b[i];EAR.ring.push(b);EAR.rn+=b.length;while(EAR.rn>48000)EAR.rn-=EAR.ring.shift().length;
      EAR.sq=(EAR.sq||0)+e;EAR.sn=(EAR.sn||0)+b.length;
      if(EAR.sn>=1280){var rms=Math.sqrt(EAR.sq/EAR.sn);EAR.sq=EAR.sn=0;if(EAR.mode==='idle'){EAR.lv.push(rms);if(EAR.lv.length>60)EAR.lv.shift()}
        if(rms>1e-6)EAR.alive=Date.now();var dead=Date.now()-(EAR.alive||0)>8000;if(dead!==!!EAR.dead){EAR.dead=dead;elog(dead?'the mic is silent (switch on top of the Portal?)':'the mic is back');if(EAR.h)EAR.h.state(EAR.mode,dead?'silent':'')}
        if(EAR.mode==='listen'){var dt=Date.now()-EAR.t0,on=rms>Math.max(.006,EAR.fl*2.6);if(on&&dt>250){EAR.loud++;EAR.quiet=0}else EAR.quiet++;if(EAR.h)EAR.h.level(Math.min(1,rms*12));
          if(EAR.loud>=3)EAR.said=1;if((EAR.said&&EAR.quiet>=11)||dt>10000){finish()}else if(!EAR.said&&dt>5500){elog('nobody said anything');rest()}}}
      if(EAR.mode==='listen'&&EAR.rec)EAR.rec.push(b);
      EAR.acc.push(b);EAR.an+=b.length;if(EAR.an>48000){EAR.acc=[];EAR.an=0;elog('fell behind, skipped some sound');return}if(!EAR.busy&&EAR.an>=1280)drain()}
    async function drain(){EAR.busy=1;try{while(EAR.an>=1280&&EAR.eng){var a=new Float32Array(EAR.an),o=0;EAR.acc.forEach(function(x){a.set(x,o);o+=x.length});EAR.acc=[];EAR.an=0;var S=await EAR.eng.push(a);
        for(var i=0;i<S.length;i++){var sc=S[i],now=Date.now();if(sc==null)continue;if(sc>=.3){if(now-EAR.pt>2500&&EAR.peak)elog('best guess '+EAR.peak.toFixed(2));if(now-EAR.pt>2500)EAR.peak=0;EAR.peak=Math.max(EAR.peak,sc);EAR.pt=now}
          if(EAR.mode!=='idle'||now-EAR.last<1200)continue;if(sc>=THR){EAR.last=now;elog('woke '+sc.toFixed(2));arm(1)}else if(sc>=MAYBE)maybe(sc)}
        if(EAR.eng.ms.length>=100&&EAR.eng.avgMs()>70){if(++EAR.slow>40){elog('too slow: '+EAR.eng.avgMs().toFixed(0)+' ms for every 80');earStop('slow')}}else EAR.slow=0}}catch(e){elog('stopped: '+(e&&e.message));earStop('error');setTimeout(earStart,60000)}EAR.busy=0}
    function earStop(why){EAR.gen++;try{EAR.stream&&EAR.stream.getTracks().forEach(function(t){t.stop()})}catch(e){}try{EAR.ctx&&EAR.ctx.close()}catch(e){}EAR.ctx=EAR.stream=EAR.eng=EAR.rec=null;EAR.acc=[];EAR.an=0;EAR.ring=[];EAR.rn=0;duck(0);emode('off',why)}
    async function earStart(){if(EAR.mode!=='off'||EAR.starting||!EAR.on)return;EAR.starting=1;try{
        var st=await MediaDevices.prototype.getUserMedia.call(navigator.mediaDevices,{audio:{channelCount:1,echoCancellation:true,noiseSuppression:true,autoGainControl:true}});
        await owwLoadOrt();ort.env.wasm.wasmPaths='https://cdn.jsdelivr.net/npm/onnxruntime-web@1.20.1/dist/';ort.env.wasm.numThreads=1;
        EAR.eng=await OWWEngine.create(ort,{mel:owwBytes('owwMel'),emb:owwBytes('owwEmb'),wake:owwBytes('owwWake')});
        var c=EAR.ctx=new AudioContext({sampleRate:16000});EAR.stream=st;var src=c.createMediaStreamSource(st);
        await c.audioWorklet.addModule(URL.createObjectURL(new Blob([OWW_WORKLET],{type:'application/javascript'})));var nd=EAR.node=new AudioWorkletNode(c,'oww-cap');nd.port.onmessage=function(e){onAudio(e.data)};src.connect(nd);
        if(c.state!=='running')await c.resume();st.getAudioTracks()[0].onended=function(){elog('the mic went away');earStop('mic');setTimeout(earStart,15000)};EAR.alive=Date.now();EAR.dead=false;elog('listening');emode('idle')
      }catch(e){elog("couldn't start: "+(e&&(e.name+' '+e.message)));earStop(/NotAllowed|denied|Permission/i.test(e&&(e.name+e.message))?'mic':'error');if(EAR.on)setTimeout(earStart,/NotAllowed/.test(e&&e.name)?60000:30000)}EAR.starting=0}
    window.__nk.ear={use:function(h){EAR.h=h;h.state(EAR.mode,EAR.why);if(window.NovaApp||window.__earTest)earStart()},talk:function(){if(EAR.mode==='speak'||EAR.mode==='think'||EAR.mode==='listen'){EAR.gen++;rest()}else arm(0)},hush:function(){if(EAR.mode==='speak'||EAR.mode==='think'||EAR.mode==='listen'){EAR.gen++;rest()}},
      on:function(){return !!EAR.on},set:function(v){EAR.on=v?1:0;try{localStorage.setItem('nk-mic',v?'1':'0')}catch(e){}v?earStart():earStop('off')},log:function(){return EAR.log.slice(-14)},app:function(){return !!window.NovaApp}};
    window.__nk.tts=function(t){return relay('/tts',JSON.stringify({t:t}),'text/plain','blob',9000).catch(function(e){elog('no voice: '+(e&&e.message));throw e})};
    window.__nk.ask=function(q,ctx){return relay('/ask',JSON.stringify({q:q,ctx:ctx,who:''}),'text/plain','json',35000).then(function(j){if(!j||!j.answer)throw new Error('no answer');return j.answer})};
    /* the app's own abilities (Apple Music, the Portal's volume). The token keeps other sites' frames from using them */
    window.__nk.app=function(f){try{var a=[window.__novaTok].concat([].slice.call(arguments,1));return window.NovaApp?NovaApp[f].apply(NovaApp,a):null}catch(e){return null}};
    /* the family only ever sees the kitchen screen: Nova underneath is hidden and silent */
    try{localStorage.setItem('nova-kitchen','1')}catch(e){}
    var ks=document.createElement('style');ks.textContent='html.nvKitchen,html.nvKitchen body{background:#17324d!important}html.nvKitchen body>*:not(#pvKitchen){visibility:hidden!important}';document.head.appendChild(ks);document.documentElement.classList.add('nvKitchen');
    var pl0=HTMLMediaElement.prototype.play;HTMLMediaElement.prototype.play=function(){return this===AUD.el?pl0.apply(this,arguments):Promise.reject(new DOMException('kitchen','NotAllowedError'))};
    /* sounds Nova makes itself (goal horn, chimes, New Year's) never reach the speakers; only rain and the like started from the kitchen screen do */
    try{muted=true}catch(e){}
    if(window.AudioNode){var cn0=AudioNode.prototype.connect;AudioNode.prototype.connect=function(d){if(window.AudioDestinationNode&&d instanceof AudioDestinationNode&&this.context!==AUD.ctx&&this.context!==EAR.ctx){window.__nkMuted=(window.__nkMuted||0)+1;return d}return cn0.apply(this,arguments)}}
    try{hmLoad()}catch(e){}
    /* Nova's own pages don't need to keep turning underneath */
    var np1=window.nextPage,kt=0;window.nextPage=function(){clearTimeout(kt);if(kEl()&&arguments.length<2&&!arguments[0]&&arguments[0]!==0){kt=setTimeout(function(){window.nextPage()},60000);return}return np1.apply(this,arguments)};
    kOpen();
  }
  if(!KITCHEN){try{localStorage.removeItem('nova-kitchen')}catch(e){}document.documentElement.classList.remove('nvKitchen')}
  if(KITCHEN)return;
  pages(); setInterval(pages,2000); setInterval(fit,400);
  window.novaFit=fit;
})();
