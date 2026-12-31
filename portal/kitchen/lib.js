const tfetch=(u,ms=8000)=>{let t;return Promise.race([fetch(u),new Promise((_,rej)=>{t=setTimeout(()=>rej(new Error('timeout')),ms)})]).finally(()=>clearTimeout(t))};
const dayStart=d=>new Date(d.getFullYear(),d.getMonth(),d.getDate());
const icsText=v=>v.replace(/\\n/gi,' ').replace(/\\([,;\\])/g,'$1').trim();
function icsDate(v,p){
  const m=String(v).match(/^(\d{4})(\d{2})(\d{2})(?:T(\d{2})(\d{2})(\d{2})?(Z)?)?/);if(!m)return new Date(NaN);
  const a=[+m[1],+m[2]-1,+m[3],+(m[4]||0),+(m[5]||0),+(m[6]||0)];
  return m[7]?new Date(Date.UTC(...a)):new Date(...a);
}
function icsParse(txt){
  const lines=txt.replace(/\r?\n[ \t]/g,'').split(/\r?\n/),evs=[];let cur=null;
  for(const ln of lines){
    if(ln==='BEGIN:VEVENT'){cur={ex:[]};continue}
    if(ln==='END:VEVENT'){if(cur&&cur.start&&!isNaN(cur.start))evs.push(cur);cur=null;continue}
    if(!cur)continue;
    const i=ln.indexOf(':');if(i<0)continue;
    const [name,...ps]=ln.slice(0,i).split(';'),val=ln.slice(i+1),P=Object.fromEntries(ps.map(x=>x.split('=')));
    if(name==='DTSTART'){cur.start=icsDate(val,P);cur.allDay=P.VALUE==='DATE'||/^\d{8}$/.test(val)}
    else if(name==='DTEND')cur.end=icsDate(val,P);
    else if(name==='SUMMARY')cur.title=icsText(val);
    else if(name==='LOCATION')cur.loc=icsText(val);
    else if(name==='DESCRIPTION'){const d=icsText(val);cur.desc=d.slice(0,600);const L=d.match(/https:\/\/(?:teams\.microsoft\.com\/l\/meetup-join|[\w.-]*zoom\.us\/[jw]|meet\.google\.com)\/[^\s<>"')]+/i);if(L&&!cur.link)cur.link=L[0]}
    else if(name==='X-MICROSOFT-SKYPETEAMSMEETINGURL'||name==='X-MICROSOFT-ONLINEMEETINGEXTERNALLINK'||(name==='URL'&&/teams|zoom|meet\.google/i.test(val)))cur.link=val.trim();
    else if(name==='ATTENDEE'){cur.att=(cur.att||0)+1;const cn=(P.CN||'').replace(/^"|"$/g,'').trim();if(cn&&!/@/.test(cn)){cur.who=cur.who||[];if(cur.who.length<6)cur.who.push(cn.split(/\s+/)[0])}}
    else if(name==='RRULE')cur.rr=Object.fromEntries(val.split(';').map(x=>x.split('=')));
    else if(name==='EXDATE')val.split(',').forEach(x=>cur.ex.push(icsDate(x,P).getTime()));
    else if(name==='RECURRENCE-ID')cur.rid=icsDate(val,P).getTime();
    else if(name==='UID')cur.uid=val;
    else if(name==='STATUS')cur.status=val;
  }
  return evs;
}
function icsExpand(evs,from,to){
  const out=[],over=new Set(),DOW=['SU','MO','TU','WE','TH','FR','SA'];
  evs.forEach(e=>{if(e.rid)over.add(e.uid+'|'+e.rid)});
  for(const e of evs){
    if(/CANCEL/i.test(e.status||''))continue;
    const dur=e.end&&!isNaN(e.end)?e.end-e.start:(e.allDay?864e5:0);
    const add=st=>{const en=new Date(st.getTime()+dur);if(st<to&&(en>from||st>=from))out.push({title:e.title||'(No title)',loc:e.loc||'',desc:e.desc||'',start:st,end:en,allDay:e.allDay})};
    if(!e.rr||e.rid){add(e.start);continue}
    const r=e.rr,iv=+(r.INTERVAL||1),count=r.COUNT?+r.COUNT:Infinity,until=r.UNTIL?icsDate(r.UNTIL):null;
    const byday=r.BYDAY?r.BYDAY.split(','):null,bymd=r.BYMONTHDAY?r.BYMONTHDAY.split(',').map(Number):null,bymon=r.BYMONTH?r.BYMONTH.split(',').map(Number):null;
    const s=e.start,s0=dayStart(s),wk0=new Date(s0);wk0.setDate(wk0.getDate()-((wk0.getDay()+6)%7));
    const nth=(c,d)=>{const m=c.match(/^([+-]?\d+)?([A-Z]{2})$/);if(!m||m[2]!==DOW[d.getDay()])return false;if(!m[1])return true;const k=+m[1];
      if(k>0)return Math.ceil(d.getDate()/7)===k;const dim=new Date(d.getFullYear(),d.getMonth()+1,0).getDate();return Math.ceil((dim-d.getDate()+1)/7)===-k};
    const match=d=>{
      const days=Math.round((d-s0)/864e5);
      if(r.FREQ==='DAILY')return days%iv===0&&(!byday||byday.some(c=>nth(c,d)))&&(!bymon||bymon.includes(d.getMonth()+1));
      if(r.FREQ==='WEEKLY'){const w=Math.floor(Math.round((d-wk0)/864e5)/7);return w%iv===0&&(byday?byday.some(c=>nth(c,d)):d.getDay()===s.getDay())}
      if(r.FREQ==='MONTHLY'){const mo=(d.getFullYear()-s.getFullYear())*12+d.getMonth()-s.getMonth();if(mo%iv)return false;
        if(bymd)return bymd.some(x=>x>0?x===d.getDate():new Date(d.getFullYear(),d.getMonth()+1,0).getDate()+1+x===d.getDate());
        if(byday)return byday.some(c=>nth(c,d));return d.getDate()===s.getDate()}
      if(r.FREQ==='YEARLY'){if((d.getFullYear()-s.getFullYear())%iv)return false;if(!(bymon||[s.getMonth()+1]).includes(d.getMonth()+1))return false;
        if(byday)return byday.some(c=>nth(c,d));if(bymd)return bymd.includes(d.getDate());return d.getDate()===s.getDate()}
      return false};
    let n=0,guard=0;
    for(const d=new Date(s0);d<to&&guard<40000;d.setDate(d.getDate()+1),guard++){
      const st=new Date(d.getFullYear(),d.getMonth(),d.getDate(),s.getHours(),s.getMinutes(),s.getSeconds());
      if(until&&st>until)break;
      if(!match(d))continue;
      if(++n>count)break;
      if(e.ex.includes(st.getTime())||e.ex.includes(dayStart(st).getTime())||over.has(e.uid+'|'+st.getTime()))continue;
      add(st);
    }
  }
  return out.sort((a,b)=>a.start-b.start||(b.allDay-a.allDay));
}
const AUD_RB=['https://de1.api.radio-browser.info','https://nl1.api.radio-browser.info','https://at1.api.radio-browser.info'];
const AUD_ALIAS=[[/\b(?:am ?640|640(?: ?am)?(?: news)?|global news(?: radio)?|cfiq)\b/,'CFIQ'],[/\b(?:cfrb|newstalk ?1010|news ?talk ?1010|1010)\b/,'CFRB'],[/\b(?:680(?: news)?|city ?news ?680|cftr)\b/,'CFTR'],
  [/\bcbc music\b|\bcbc 2\b/,'CBC Music Eastern'],[/\bcbc(?: radio)?(?: one| 1)?\b/,'CBC Radio One - Toronto'],[/\btsn(?: 1050)?\b|\b1050\b/,'CHUM TSN 1050'],[/\bsportsnet ?590|\bthe fan(?: 590)?\b|\bfan ?590\b|\b590\b/,'Sportsnet 590 The Fan'],
  [/\bjazz ?fm\b|\bcjrt\b/,'CJRT'],[/\bclassical(?: ?96(?:\.3)?)?\b/,'CFMZ'],[/\bq ?107\b/,'CILQ'],[/\bchfi\b|\b98\.1\b/,'CHFI'],[/\bthe edge\b|\b102\.1\b|\bcfny\b/,'CFNY'],
  [/\bkiss(?: ?92(?:\.5)?)?\b/,'KISS 92.5'],[/\bz ?103(?:\.5)?\b/,'Z103.5'],[/\bindie ?88\b/,'Indie88'],[/\bboom(?: ?97(?:\.3)?)?\b/,'CHBM'],[/\bfm ?96\b|\b95\.9\b/,'CFPL-FM'],[/\bam ?980\b|\b980\b/,'CFPL-AM']];
async function audRadio(q){q=String(q||'').toLowerCase().replace(/\b(?:the|radio|station|on the|please|some)\b/g,' ').replace(/\s+/g,' ').trim();
  if(!q){const L=NM.get('audlast',null);if(L&&L.url)return audStream(L.url,'radio',L.label,L.sub).then(e=>e||`Here's ${L.label}.`);q='cbc'}
  let name=q;for(const [re,n] of AUD_ALIAS)if(re.test(q)){name=n;break}
  const tryOne=async(base,nm)=>{const r=await tfetch(`${base}/json/stations/search?name=${encodeURIComponent(nm)}&limit=40&hidebroken=true&order=clickcount&reverse=true`,7000);return r.json()};
  let L=[];for(const b of AUD_RB){try{L=await tryOne(b,name);if(!L.length&&name!==q)L=await tryOne(b,q);if(!L.length){const short=name.replace(/\b(?:fm|am|\d+(?:\.\d)?)\b/g,'').trim();if(short&&short!==name)L=await tryOne(b,short)}break}catch(e){}}
  let ok=L.filter(s=>/^https?:/.test(s.url_resolved||''));{const NA=ok.filter(s=>s.countrycode==='CA'||s.countrycode==='US');ok=NA.length||/\b(?:bbc|uk|british|england|ireland|irish|australia|france|french|germany|german|italy|italian|spain|spanish|mexico)\b/.test(q)?(NA.length?NA:ok):[]}const sc=s=>(+s.hls?-6:0)+(/^https:/.test(s.url_resolved)?2:0)+(s.countrycode==='CA'?40:s.countrycode==='US'?10:0)+(/ontario/i.test(s.state||'')?25:0)+(/toronto|london|woodstock|kitchener/i.test(s.name+' '+(s.state||''))?8:0)+(/mp3|aac/i.test(s.codec||'')?5:0)+Math.log10(1+(+s.clickcount||0))*3+Math.log10(1+(+s.votes||0));
  const C=ok.sort((a,b)=>sc(b)-sc(a)).slice(0,3);if(!C.length)return `I couldn't find a station called ${q}. Some stations, like Virgin and Move, aren't in the free station list.`;
  let last='';for(const st of C){
    const url=String(st.url_resolved).replace(/^http:\/\/([^/]+?\.streamtheworld\.com):\d+\//,'https://$1/').replace(/^http:/,'https:');
    const cs=(String(st.name).match(/^(C[A-Z]{3}(?:-[A-Z]{2})?)\b/)||[])[1],FR={CHFI:'CHFI 98.1',CFRB:'Newstalk 1010',CFTR:'CityNews 680',CFIQ:'Global News Radio 640','CFPL-AM':'AM980 London','CFPL-FM':'FM96 London',CILQ:'Q107',CHUM:'TSN 1050',CFNY:'102.1 The Edge',CHBM:'Boom 97.3',CFMZ:'Classical 96.3'};
    const label=FR[cs]||String(st.name).replace(/^C[A-Z]{3}(?:-[A-Z]{2})?\s+/,'').replace(/\s+-\s*(?=[A-Z][a-z]+,\s*ON)/,' ').replace(/^(\d+(?:\.\d)?)-(\w)/,'$1 $2').replace(/"/g,'').replace(/\s*\([^)]*\)\s*$/,'').replace(/,?\s*(?:Toronto|London|Ottawa)?,?\s*ON\s*$/,'').trim().slice(0,40)||st.name,sub=[st.state,st.country].filter(Boolean).join(', ');
    const e=await audStream(url,'radio',label,sub);if(!e){NM.set('audlast',{url,label,sub});return `Here's ${label}.`}last=e}
  return last}
const AUD_SLEEP={snow:'Snowy night',evening:'Evening breeze',rain:'Rain',thunderstorm:'Thunderstorm',ocean:'Ocean waves',stream:'Babbling brook',fireplace:'Fireplace',fan:'Fan',white:'White noise',pink:'Pink noise',brown:'Brown noise'};
function audNoise(c,kind){const n=c.sampleRate*4,b=c.createBuffer(1,n,c.sampleRate),d=b.getChannelData(0);let last=0,p=[0,0,0,0,0,0,0];
  for(let i=0;i<n;i++){const w=Math.random()*2-1;if(kind==='brown'){last=(last+.02*w)/1.02;d[i]=last*3.5}else if(kind==='pink'){p[0]=.99886*p[0]+w*.0555179;p[1]=.99332*p[1]+w*.0750759;p[2]=.969*p[2]+w*.153852;p[3]=.8665*p[3]+w*.3104856;p[4]=.55*p[4]+w*.5329522;p[5]=-.7616*p[5]-w*.016898;d[i]=(p[0]+p[1]+p[2]+p[3]+p[4]+p[5]+p[6]+w*.5362)*.11;p[6]=w*.115926}else d[i]=w*.5}
  const s=c.createBufferSource();s.buffer=b;s.loop=true;return s}
function audSleep(kind,mins,amb){audStop(true);if(!amb)audMusicPause();const A=window.AudioContext||window.webkitAudioContext;if(!A)return "Sound isn't available here.";
  const c=AUD.ctx||(AUD.ctx=new A());if(c.state==='suspended')c.resume();const g=c.createGain();g.gain.value=0;g.connect(c.destination);AUD.g=g;const N=[g];
  const WB=audNoise(c,'white').buffer,hit=()=>{const x=c.createBufferSource();x.buffer=WB;x.loop=true;return x},tk=(f)=>{const x=c.createBiquadFilter();x.type='bandpass';x.frequency.value=f;x.Q.value=.7;return x};
  const chain=(src,...fs)=>{let x=src;fs.forEach(f=>{x.connect(f);x=f});return x};
  const filt=(type,f,q)=>{const x=c.createBiquadFilter();x.type=type;x.frequency.value=f;if(q)x.Q.value=q;N.push(x);return x};
  const lfo=(rate,depth,target,base)=>{const o=c.createOscillator(),og=c.createGain();o.frequency.value=rate;og.gain.value=depth;o.connect(og).connect(target);target.value=base;o.start();N.push(o,og)};
  const layer=(noise,vol,...fs)=>{const s=audNoise(c,noise),lg=c.createGain();lg.gain.value=vol;chain(s,...fs).connect(lg);lg.connect(g);s.start();N.push(s,lg);return lg};
  if(kind==='rain'||kind==='thunderstorm'){layer('pink',.9,filt('highpass',500),filt('lowpass',7000));layer('white',.12,filt('bandpass',3500,.6));
    const dr=()=>{if(!AUD.kind)return;const s=hit(),e=c.createGain(),f=tk(1500+Math.random()*3500);e.gain.value=0;s.connect(f).connect(e).connect(g);const t=c.currentTime;e.gain.setValueAtTime(0,t);e.gain.linearRampToValueAtTime(.14*Math.random(),t+.004);e.gain.exponentialRampToValueAtTime(.001,t+.05);s.start(t,Math.random()*3);s.stop(t+.07)};
    AUD.crk=setInterval(()=>{for(let i=0;i<3;i++)setTimeout(dr,Math.random()*200)},180);
    if(kind==='thunderstorm'){const th=()=>{if(AUD.kind!=='sleep')return;const s=audNoise(c,'brown'),e=c.createGain(),f=filt('lowpass',140);s.connect(f).connect(e).connect(g);const t=c.currentTime,d=3+Math.random()*4;
        e.gain.setValueAtTime(0,t);e.gain.linearRampToValueAtTime(1.6,t+.4+Math.random());e.gain.exponentialRampToValueAtTime(.001,t+d);s.start(t);s.stop(t+d+.1);AUD.thT=setTimeout(th,15000+Math.random()*30000)};AUD.thT=setTimeout(th,4000)}}
  else if(kind==='ocean'){const lg=layer('brown',.9,filt('lowpass',700));lfo(.075,.45,lg.gain,.55);const lg2=layer('pink',.25,filt('highpass',800),filt('lowpass',3000));lfo(.075,.22,lg2.gain,.25)}
  else if(kind==='stream'){const lg=layer('white',.35,filt('bandpass',1800,.7),filt('lowpass',5000));lfo(.9,.08,lg.gain,.35);layer('pink',.4,filt('lowpass',900))}
  else if(kind==='fireplace'){layer('brown',.8,filt('lowpass',400));const cr=()=>{if(!AUD.kind)return;const s=hit(),e=c.createGain(),f=c.createBiquadFilter();f.type='highpass';f.frequency.value=1500;s.connect(f).connect(e).connect(g);const t=c.currentTime;e.gain.setValueAtTime(.4*Math.random(),t);e.gain.exponentialRampToValueAtTime(.001,t+.02+Math.random()*.05);s.start(t,Math.random()*3);s.stop(t+.1)};
    AUD.crk=setInterval(()=>{if(Math.random()<.5)cr();if(Math.random()<.15)setTimeout(cr,60)},120)}
  else if(kind==='snow'){   /* snowy night: low winter wind that gusts, a faint whistle, and a quiet fire crackling inside */
    const w=layer('brown',.7,filt('lowpass',520));lfo(.06,.35,w.gain,.55);
    const wh=layer('pink',.12,filt('bandpass',750,2.5));lfo(.045,.1,wh.gain,.1);
    const cr=()=>{if(!AUD.kind)return;const s=hit(),e=c.createGain(),f=c.createBiquadFilter();f.type='highpass';f.frequency.value=1800;s.connect(f).connect(e).connect(g);const t=c.currentTime;e.gain.setValueAtTime(.12*Math.random(),t);e.gain.exponentialRampToValueAtTime(.001,t+.02+Math.random()*.04);s.start(t,Math.random()*3);s.stop(t+.08)};
    AUD.crk=setInterval(()=>{if(Math.random()<.25)cr()},160)}
  else if(kind==='evening'){   /* sunset: a soft breeze and crickets */
    const w=layer('pink',.35,filt('lowpass',900));lfo(.08,.15,w.gain,.3);
    const ck=()=>{if(!AUD.kind)return;const o=c.createOscillator(),e=c.createGain();o.frequency.value=4300+Math.random()*400;o.connect(e).connect(g);const t=c.currentTime;e.gain.setValueAtTime(0,t);
      for(let i=0;i<3;i++){e.gain.setValueAtTime(.025,t+i*.05);e.gain.setValueAtTime(0,t+i*.05+.025)}o.start(t);o.stop(t+.2)};
    AUD.crk=setInterval(()=>{if(Math.random()<.35)ck()},400)}
  else if(kind==='fan'){layer('brown',1,filt('lowpass',800));layer('pink',.15,filt('bandpass',230,3))}
  else layer(kind,kind==='white'?.5:kind==='brown'?1:.9);
  AUD.nodes=N;AUD.kind='sleep';AUD.label=AUD_SLEEP[kind]||'Sleep sounds';AUD.sub='sleep sounds';AUD.off=mins?Date.now()+mins*60000:0;audLevel();audPill();try{fmDiag('player: sleep '+kind)}catch(e){}
  return `${AUD.label}${mins?` for ${mins>=60&&mins%60===0?(mins/60)+' hour'+(mins>60?'s':''):mins+' minutes'}`:''}. Say stop when you're done.`}
async function audStream(url,kind,label,sub,startAt){audStop(true);audMusicPause();const el=AUD.el||(AUD.el=new Audio());
  if(!el._wired){el._wired=1;el.addEventListener('error',()=>{if(AUD.stopping||!AUD.kind||AUD.kind==='sleep')return;const k=AUD.label;audStop(true);reply(`${k} won't play right now. The stream might be down.`)})}
  AUD.kind=kind;AUD.label=label;AUD.sub=sub||'';AUD.url=url;el.volume=AUD.vol;
  if(/\.m3u8(\?|$)|\/hls\/|playlist\.m3u/i.test(url)&&el.canPlayType('application/vnd.apple.mpegurl')!=='probably'){
    try{if(!window.Hls)await new Promise((ok,no)=>{const sc=document.createElement('script');sc.src='https://cdn.jsdelivr.net/npm/hls.js@1/dist/hls.min.js';sc.onload=ok;sc.onerror=no;document.head.appendChild(sc)});
      const h=new Hls({lowLatencyMode:false});AUD.hls=h;h.on(Hls.Events.ERROR,(x,d)=>{if(d.fatal&&AUD.kind===kind&&!AUD.stopping){const k=AUD.label;audStop(true);reply(`${k} won't play right now. The stream might be down.`)}});h.loadSource(url);h.attachMedia(el)}
    catch(e){audStop(true);return `I couldn't start ${label}.`}}
  else el.src=url;try{if(startAt)el.currentTime=startAt}catch(e){}
  try{await el.play()}catch(e){if(AUD.kind===kind){audStop(true);return `I couldn't start ${label}.`}}
  if(startAt){try{el.currentTime=startAt}catch(e){}}audPill();try{fmDiag(`player: ${kind} ${label}`)}catch(e){}return ''}
const WL_BAD=/\b(eat|eating|prey|kill|killed|carcass|hunt|hunting|dead|death|mating|copulat|skull|bone|bones|skeleton|fossil|blood|wound|nude|naked|crucifi|martyr|execution|battle|war\b|corpse|taxiderm|specimen|museum|zoo)\b/i;
const WL_FOLK=/\b(m[ae]n|wom[ae]n|person|people|boys?|girls?|child|children|kids?|family|portrait|tourists?|hikers?|climbers?|fisherm[ae]n|farmers?|soldiers?|crew|astronauts?|spacecraft|satellite|nasa)\b/i;
const WL_NAT=['Featured pictures of landscapes','Featured pictures of mountains','Featured pictures of lakes','Featured pictures of waterfalls','Featured pictures of sunsets','Featured pictures of forests','Featured pictures of coasts','Featured pictures of flowers'];
const wlPick=a=>a[Math.floor(Math.random()*a.length)];
const wlClean=s=>String(s||'').replace(/<[^>]+>/g,'').replace(/&amp;/g,'&').replace(/&quot;/g,'"').replace(/&#039;/g,"'").replace(/\s+/g,' ').trim();
async function wlCommons(cats){const cat=wlPick(cats),api='https://commons.wikimedia.org/w/api.php?origin=*&format=json&action=query';
  const s=await tfetch(`${api}&list=search&srnamespace=6&srlimit=50&srinfo=totalhits&srsearch=${encodeURIComponent(`deepcat:"${cat}" filetype:bitmap`)}`,9000).then(r=>r.json());
  const tot=(s.query&&s.query.searchinfo.totalhits)||0;let L=(s.query&&s.query.search)||[];
  if(tot>60){const off=Math.floor(Math.random()*Math.min(tot-50,950));const s2=await tfetch(`${api}&list=search&srnamespace=6&srlimit=50&sroffset=${off}&srsearch=${encodeURIComponent(`deepcat:"${cat}" filetype:bitmap`)}`,9000).then(r=>r.json()).catch(()=>null);if(s2&&s2.query&&s2.query.search.length)L=s2.query.search}
  L=L.filter(x=>!WL_BAD.test(x.title)&&!WL_FOLK.test(x.title)&&!WL.seen.includes(x.title));if(!L.length)return null;
  for(let n=0;n<4;n++){const f=wlPick(L);const j=await tfetch(`${api}&titles=${encodeURIComponent(f.title)}&prop=imageinfo&iiprop=url|size|extmetadata&iiurlheight=1920&iiextmetadatafilter=ObjectName|Artist|LicenseShortName|ImageDescription`,9000).then(r=>r.json()).catch(()=>null);
    const ii=j&&Object.values(j.query.pages)[0].imageinfo&&Object.values(j.query.pages)[0].imageinfo[0];if(!ii||ii.width<900||ii.height<700)continue;const M=ii.extmetadata||{};
    const desc=wlClean((M.ImageDescription||{}).value);if(WL_BAD.test(desc)||WL_FOLK.test(desc))continue;
    const name=(wlClean((M.ObjectName||{}).value)||f.title.replace(/^File:/,'').replace(/\.\w+$/,'')).replace(/\s+(?:PP|edit|edited|crop|cropped|\d+)$/i,'')||f.title.replace(/^File:/,'').replace(/\.\w+$/,'').replace(/[_]/g,' ');
    return {url:ii.thumburl||ii.url,title:name.replace(/\s*\((?:[A-Z][a-z]+ ){0,2}[a-z]+\)\s*/,' ').replace(/\s+\d{4}[-\s]\d{2}.*$/,'').replace(/\s{2,}/g,' ').trim().slice(0,70),
      by:`Photo: ${wlClean((M.Artist||{}).value).slice(0,40)||'Wikimedia Commons'}${(M.LicenseShortName||{}).value?' · '+wlClean(M.LicenseShortName.value):''}`,desc:desc.slice(0,400),key:f.title}}
  return null}
class OWWEngine{
  constructor(ort,s){this.ort=ort;this.s=s;this.raw=new Float32Array(480);this.pend=new Float32Array(0);
    this.mel=[];for(let i=0;i<76;i++)this.mel.push(new Float32Array(32).fill(1));this.feat=[];this.ms=[];this.wins=[]}
  static async create(ort,bytes){
    const o={executionProviders:['wasm'],graphOptimizationLevel:'all'};
    const m=await ort.InferenceSession.create(bytes.mel,o),e=await ort.InferenceSession.create(bytes.emb,o),w=await ort.InferenceSession.create(bytes.wake,o);
    return new OWWEngine(ort,{m,e,w});
  }
  async push(samples){
    const p=new Float32Array(this.pend.length+samples.length);p.set(this.pend);p.set(samples,this.pend.length);this.pend=p;
    const out=[];this.wins=[];
    while(this.pend.length>=1280){
      const chunk=this.pend.slice(0,1280);this.pend=this.pend.slice(1280);
      const t0=performance.now();const sc=await this.step(chunk);out.push(sc);this.wins.push(sc===null?null:this.win);
      this.ms.push(performance.now()-t0);if(this.ms.length>100)this.ms.shift();
    }
    return out;
  }
  async step(chunk){
    const T=this.ort.Tensor,s=this.s,buf=new Float32Array(1760);buf.set(this.raw);
    for(let i=0;i<1280;i++)buf[480+i]=chunk[i]*32768;
    this.raw=buf.slice(1280);
    const mo=await s.m.run({[s.m.inputNames[0]]:new T('float32',buf,[1,buf.length])});
    const md=mo[s.m.outputNames[0]].data,n=md.length/32;
    for(let r=0;r<n;r++){const row=new Float32Array(32);for(let c=0;c<32;c++)row[c]=md[r*32+c]/10+2;this.mel.push(row)}
    if(this.mel.length>200)this.mel.splice(0,this.mel.length-200);
    const win=new Float32Array(76*32);for(let r=0;r<76;r++)win.set(this.mel[this.mel.length-76+r],r*32);
    const eo=await s.e.run({[s.e.inputNames[0]]:new T('float32',win,[1,76,32,1])});
    this.feat.push(Float32Array.from(eo[s.e.outputNames[0]].data));if(this.feat.length>20)this.feat.shift();
    if(this.feat.length<16)return null;
    const fin=new Float32Array(16*96);for(let r=0;r<16;r++)fin.set(this.feat[this.feat.length-16+r],r*96);
    const wo=await s.w.run({[s.w.inputNames[0]]:new T('float32',fin,[1,16,96])});
    this.win=fin;return wo[s.w.outputNames[0]].data[0];
  }
  avgMs(){return this.ms.length?this.ms.reduce((a,b)=>a+b,0)/this.ms.length:0}
}
const OWW_WORKLET="class P extends AudioWorkletProcessor{process(i){const c=i[0]&&i[0][0];if(c)this.port.postMessage(c.slice());return true}}registerProcessor('oww-cap',P);";
let kcK=null;
const kcKey=()=>kcK||(kcK=(async()=>{const e=new TextEncoder(),b=await crypto.subtle.importKey('raw',e.encode(SECRETS.calkey),'PBKDF2',false,['deriveKey']);return crypto.subtle.deriveKey({name:'PBKDF2',salt:e.encode('nova-kitchen-camera'),iterations:200000,hash:'SHA-256'},b,{name:'AES-GCM',length:256},false,['encrypt','decrypt'])})());
async function kcSeal(o){const iv=crypto.getRandomValues(new Uint8Array(12)),c=new Uint8Array(await crypto.subtle.encrypt({name:'AES-GCM',iv},await kcKey(),new TextEncoder().encode(JSON.stringify({...o,t:Date.now()}))));let s='';for(const x of iv)s+=String.fromCharCode(x);for(const x of c)s+=String.fromCharCode(x);return btoa(s)}
async function kcOpen(d){try{const b=Uint8Array.from(atob(d),c=>c.charCodeAt(0)),o=JSON.parse(new TextDecoder().decode(await crypto.subtle.decrypt({name:'AES-GCM',iv:b.slice(0,12)},await kcKey(),b.slice(12))));return Math.abs(Date.now()-o.t)<120000?o:null}catch(e){return null}}
const NB={ok:null,wait:null};
const nbBase=()=>String(CFG.bus||'').replace(/\/$/,'');
function nbCheck(){if(NB.ok!==null)return Promise.resolve(NB.ok);if(NB.wait)return NB.wait;const b=nbBase();if(!b){NB.ok=false;return Promise.resolve(false)}
  const ac=new AbortController();setTimeout(()=>ac.abort(),8000);
  NB.wait=fetch(b+'/bus/ping',{signal:ac.signal,cache:'no-store'}).then(r=>r.json()).then(j=>NB.ok=!!(j&&j.ok)).catch(()=>NB.ok=false).finally(()=>{NB.wait=null});return NB.wait}
function nbPub(topic,body){return nbCheck().then(ok=>fetch(ok?`${nbBase()}/bus/${topic}`:`https://ntfy.sh/${topic}`,{method:'POST',body}))}
function nbSub(topic,since,onMsg,onState){nbCheck().then(ok=>{
  if(!ok){if(!window.EventSource)return;const es=new EventSource(`https://ntfy.sh/${topic}/sse${since?'?since='+since:''}`);
    es.onopen=()=>onState&&onState(true);es.onerror=()=>onState&&onState(es.readyState===1);es.onmessage=e=>{let d;try{d=JSON.parse(e.data)}catch(x){return}onMsg(d)};return}
  let ws,back=2000,pinger,last=0,rt;
  const go=()=>{try{ws=new WebSocket(nbBase().replace(/^http/,'ws')+`/bus/${topic}/ws`+(last?'?since='+last:since?'?since='+since:''))}catch(e){rt=setTimeout(go,back);return}
    ws.onopen=()=>{back=2000;onState&&onState(true);clearInterval(pinger);pinger=setInterval(()=>{try{ws.send('ping')}catch(e){}},30000)};
    ws.onmessage=e=>{if(e.data==='pong')return;let d;try{d=JSON.parse(e.data)}catch(x){return}if(d.event==='message'&&d.time)last=Math.max(last,d.time);onMsg(d)};
    ws.onclose=()=>{clearInterval(pinger);onState&&onState(false);clearTimeout(rt);rt=setTimeout(go,back);back=Math.min(30000,Math.round(back*1.6))};
    ws.onerror=()=>{try{ws.close()}catch(e){}}};
  go();
  /* phones pause pages in the background: reconnect straight away when it comes back */
  document.addEventListener('visibilitychange',()=>{if(!document.hidden&&ws&&ws.readyState===3){clearTimeout(rt);back=2000;go()}});
})}
function hmNames(list){const R={'office light':'Hallway Light'};
  try{for(const [k,v] of Object.entries((CFG.home&&CFG.home.rename)||{}))R[String(k).toLowerCase()]=v}catch(e){}
  const have=new Set((list||[]).map(d=>String(d.name||'').toLowerCase()));
  for(const d of list||[]){const to=R[String(d.name||'').toLowerCase()];if(to&&!have.has(String(to).toLowerCase())){d.hbName=d.name;d.name=to}}
  return list||[]}
const hmKind=d=>/\bfan\b/i.test(d.name)?'fan':/roku|\btv\b|television/i.test(d.name)?'tv':d.type;
