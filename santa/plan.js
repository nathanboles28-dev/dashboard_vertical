/* Santa's flight plan: one place both the dashboard (spoken answers) and the tracker page (pictures) read from.
   Everything is worked out from the clock, so it needs no server and never drifts. Times are UTC. */
(function(g){
const H=36e5,M=6e4,HOME={n:'Woodstock',lat:43.13,lon:-80.75};
/* name, place it's in, lat, lon, arrival (hours after Dec 24 00:00 UTC), the time zone there, and a line for when he lands */
const S=[
['Christmas Island','Kiribati, in the Pacific',1.87,-157.4,10.55,'Pacific/Kiritimati','The very first stop. It really is called Christmas Island!'],
['Auckland','New Zealand',-36.85,174.76,11.05,'Pacific/Auckland','It\'s summer here, so kids spend Christmas at the beach.'],
['Wellington','New Zealand',-41.29,174.78,11.35,'Pacific/Auckland','One of the windiest cities in the world. Hang on to your hat!'],
['Fiji','the South Pacific',-17.8,178,12.05,'Pacific/Fiji','Palm trees instead of pine trees here.'],
['Sydney','Australia',-33.87,151.21,13.05,'Australia/Sydney','Santa sometimes gets drawn on a surfboard here.'],
['Melbourne','Australia',-37.81,144.96,13.35,'Australia/Melbourne','No snow here. It\'s the middle of summer.'],
['Brisbane','Australia',-27.47,153.03,14.05,'Australia/Brisbane','In one song from here, kangaroos pull the sleigh.'],
['Tokyo','Japan',35.68,139.69,15.05,'Asia/Tokyo','Strawberry shortcake is the Christmas cake here.'],
['Sapporo','Japan',43.06,141.35,15.3,'Asia/Tokyo','So snowy that people build giant snow sculptures.'],
['Seoul','South Korea',37.57,126.98,15.6,'Asia/Seoul','Santa sometimes wears a blue suit here.'],
['Perth','Australia',-31.95,115.86,16.1,'Australia/Perth','Warm enough to sleep with the windows open.'],
['Singapore','Singapore',1.35,103.82,16.6,'Asia/Singapore','It never snows here, so they make pretend snow out of foam.'],
['Siberia','the snowy north of Russia',56.0,92.9,17.05,'Asia/Krasnoyarsk','One of the coldest places Santa visits. The reindeer love it.'],
['Omsk','Siberia',54.99,73.37,18.05,'Asia/Omsk','Real reindeer live in the forests north of here.'],
['Ural Mountains','Russia',56.84,60.6,19.05,'Asia/Yekaterinburg','He flies high to get over these mountains.'],
['Dubai','the United Arab Emirates',25.2,55.27,20.05,'Asia/Dubai','There\'s a ski hill inside a shopping mall here.'],
['Istanbul','Turkey',41.01,28.98,21.05,'Europe/Istanbul','The first Saint Nicholas lived in this country, long ago.'],
['Bucharest','Romania',44.43,26.1,22.02,'Europe/Bucharest','Carol singers here carry a big shiny star.'],
['Athens','Greece',37.98,23.73,22.14,'Europe/Athens','People here decorate little boats with lights.'],
['Cairo','Egypt',30.04,31.24,22.27,'Africa/Cairo','He flies right over the pyramids.'],
['Helsinki','Finland',60.17,24.94,22.44,'Europe/Helsinki','Reindeer live in this country for real.'],
['Lapland','the top of Finland',66.5,25.73,22.58,'Europe/Helsinki','The reindeer have cousins here.'],
['Stockholm','Sweden',59.33,18.07,22.76,'Europe/Stockholm','Kids here get a visit from a Christmas gnome, too.'],
['Oslo','Norway',59.91,10.75,22.88,'Europe/Oslo','People here hide their brooms on Christmas Eve, just for fun.'],
['Copenhagen','Denmark',55.68,12.57,23.0,'Europe/Copenhagen','Families here dance around the Christmas tree.'],
['Berlin','Germany',52.52,13.4,23.12,'Europe/Berlin','Christmas trees started in this country.'],
['Vienna','Austria',48.21,16.37,23.24,'Europe/Vienna','Snow globes were invented here.'],
['Rome','Italy',41.9,12.5,23.38,'Europe/Rome','A kind witch named Befana brings treats here in January.'],
['Madrid','Spain',40.42,-3.7,23.54,'Europe/Madrid','Kids here get presents from the Three Kings, too.'],
['Paris','France',48.86,2.35,23.7,'Europe/Paris','He does one loop around the Eiffel Tower.'],
['London','England',51.51,-.13,23.95,'Europe/London','Big Ben is ringing in Christmas.'],
['Edinburgh','Scotland',55.95,-3.19,24.12,'Europe/London','There\'s a castle on a hill right in the middle of town.'],
['Dublin','Ireland',53.35,-6.26,24.27,'Europe/Dublin','Some families here leave a candle in the window.'],
['Reykjavik','Iceland',64.15,-21.94,24.6,'Atlantic/Reykjavik','Thirteen silly Santas called the Yule Lads live here.'],
['The Azores','islands in the Atlantic Ocean',37.74,-25.67,25.05,'Atlantic/Azores','Tiny islands in the middle of the ocean.'],
['Greenland','the biggest island in the world',64.18,-51.72,26.05,'America/Nuuk','Almost all of it is covered in ice.'],
['Rio de Janeiro','Brazil',-22.91,-43.17,27.05,'America/Sao_Paulo','There\'s a giant Christmas tree that floats on the water.'],
['St. John\'s','Newfoundland',47.56,-52.71,27.6,'America/St_Johns','His first stop in Canada!'],
['Halifax','Nova Scotia',44.65,-63.57,28.05,'America/Halifax','Nova Scotia sends a huge Christmas tree to Boston every year.'],
['Charlottetown','Prince Edward Island',46.24,-63.13,28.22,'America/Halifax','The smallest province gets a very big visit.'],
['Moncton','New Brunswick',46.09,-64.77,28.36,'America/Moncton','Getting closer to our house now.'],
['Quebec City','Quebec',46.81,-71.21,28.6,'America/Toronto','There\'s a hotel here made completely out of ice.'],
['Ottawa','Ontario',45.42,-75.7,28.84,'America/Toronto','You can skate right through the middle of the city.'],
['Woodstock','Ontario',43.13,-80.75,29.05,'America/Toronto','He\'s at our house! Shhh, eyes closed!'],
['Toronto','Ontario',43.65,-79.38,29.3,'America/Toronto','He waves at the CN Tower on the way by.'],
['New York','the United States',40.71,-74.01,29.5,'America/New_York','The big tree here has fifty thousand lights.'],
['Miami','Florida',25.76,-80.19,29.72,'America/New_York','Warm sand and Christmas lights on the palm trees.'],
['Chicago','the United States',41.88,-87.63,30.05,'America/Chicago','It\'s nicknamed the Windy City.'],
['Winnipeg','Manitoba',49.9,-97.14,30.3,'America/Winnipeg','So cold here that people skate on the river.'],
['Dallas','Texas',32.78,-96.8,30.55,'America/Chicago','Santa gets to try on a cowboy hat.'],
['Calgary','Alberta',51.05,-114.07,31.05,'America/Edmonton','He can see the Rocky Mountains from here.'],
['Denver','Colorado',39.74,-104.99,31.35,'America/Denver','A mile up in the sky, even on the ground.'],
['Vancouver','British Columbia',49.28,-123.12,32.05,'America/Vancouver','Mountains on one side and the ocean on the other.'],
['Los Angeles','California',34.05,-118.24,32.35,'America/Los_Angeles','Movie stars get presents, too.'],
['Anchorage','Alaska',61.22,-149.9,33.1,'America/Anchorage','Moose sometimes walk right down the street here.'],
['Honolulu','Hawaii',21.31,-157.86,34.1,'Pacific/Honolulu','The last stop. In Hawaii he says Mele Kalikimaka!']
].map(a=>({n:a[0],in:a[1],lat:a[2],lon:a[3],h:a[4],tz:a[5],fun:a[6]}));
const POLE={n:'the North Pole',in:'home',lat:89.5,lon:-90,h:10,pole:1};
const FIRST=10,LAST=35.6;            /* leaves the North Pole at 5:00 AM Eastern on the 24th, home by 6:36 AM on the 25th */
const TOTAL=2184306521;
const DWELL=75000;                       /* on the ground at each stop */
let shift=0;                             /* test flight: pretend it's another time */
const now=()=>Date.now()+shift;
const base=t=>{const d=new Date(t||now());let y=d.getUTCFullYear();return Date.UTC(y,11,24)};
const r=Math.PI/180;
const km=(a,b)=>{const x=Math.sin((b.lat-a.lat)*r/2)**2+Math.cos(a.lat*r)*Math.cos(b.lat*r)*Math.sin((b.lon-a.lon)*r/2)**2;return 12742*Math.asin(Math.min(1,Math.sqrt(x)))};
const vec=p=>[Math.cos(p.lat*r)*Math.cos(p.lon*r),Math.sin(p.lat*r),Math.cos(p.lat*r)*Math.sin(p.lon*r)];
const mix=(a,b,k)=>{const A=vec(a),B=vec(b),w=Math.acos(Math.max(-1,Math.min(1,A[0]*B[0]+A[1]*B[1]+A[2]*B[2])));if(w<1e-6)return{lat:a.lat,lon:a.lon};const s=Math.sin(w),p=Math.sin((1-k)*w)/s,q=Math.sin(k*w)/s,v=A.map((x,i)=>x*p+B[i]*q);return{lat:Math.asin(Math.max(-1,Math.min(1,v[1])))/r,lon:Math.atan2(v[2],v[0])/r}};
/* presents at each stop, always the same split */
const W=S.map((s,i)=>i===43?.0004:.6+((i*7919)%100)/100),WT=W.reduce((a,b)=>a+b,0);let acc=0;const CUM=[0,...W.map(w=>(acc+=w)/WT)];
function state(t){t=t==null?now():t;const b=base(t),first=b+FIRST*H,last=b+LAST*H,d=new Date(t),mo=d.getMonth(),y=d.getFullYear();
  const o={t,home:HOME,takeoff:first,total:TOTAL};
  if(t>=last&&(mo===11||(mo===0&&d.getDate()<=1))||(mo===0&&d.getDate()<=1)){o.phase='done';o.presents=TOTAL;return o}
  if(t<first){o.phase='before';const x=new Date(y,11,25),td=new Date(y,mo,d.getDate());o.sleeps=Math.round((x-td)/864e5);return o}
  o.phase='flying';let i=S.findIndex(s=>b+s.h*H+DWELL>t);if(i<0)i=S.length;
  const prev=i?S[i-1]:POLE,next=i<S.length?S[i]:Object.assign({},POLE,{h:LAST});const dep=i?b+prev.h*H+DWELL:first,arr=b+next.h*H;
  o.i=i;o.prev=prev;o.next=next;o.arr=arr;o.stops=i;o.of=S.length;
  o.landed=t>=arr;const k=Math.max(0,Math.min(1,(t-dep)/(arr-dep)));o.k=k;o.pos=o.landed?{lat:next.lat,lon:next.lon}:mix(prev,next,k);
  o.mins=Math.max(0,Math.ceil((arr-t)/M));o.km=km(o.pos,HOME);o.speed=km(prev,next)/((arr-dep)/H);
  o.inDwell=o.landed?(t-arr)/DWELL:0;
  /* a few drops along the way, and most of a stop's presents while he's there */
  const c=i<S.length?CUM[i]+(CUM[i+1]-CUM[i])*(o.landed?.12+.88*o.inDwell:.12*k):1;o.presents=Math.floor(TOTAL*c);
  const wi=S.findIndex(s=>s.n==='Woodstock');o.homeAt=b+S[wi].h*H;o.beenHome=i>wi;o.atHome=o.landed&&i===wi;o.nextHome=i===wi;o.minsHome=Math.ceil((o.homeAt-t)/M);return o}
const clock=ms=>new Date(ms).toLocaleTimeString('en-CA',{timeZone:'America/Toronto',hour:'numeric',minute:'2-digit'}).replace(/\./g,'').toUpperCase().replace(/\s/,' ');
const minSay=m=>m<=0?'any second now':m===1?'in about a minute':m<60?`in ${m} minutes`:m<90?'in about an hour':`in about ${Math.round(m/60)} hours`;
const place=s=>s.pole?s.n:s.n===s.in?s.n:`${s.n}, ${/^the (top|biggest|snowy)|^islands/.test(s.in)?s.in:s.in}`;
/* what Nova says out loud */
function say(kind,t){const s=state(t),n=x=>Math.round(x).toLocaleString('en-CA');
  const sl=s.sleeps,sleeps=sl===0?'It\'s Christmas!':sl===1?'Just one more sleep until Christmas':`${sl} more sleeps until Christmas`;
  const day=s.takeoff?new Date(s.takeoff).toLocaleDateString('en-CA',{timeZone:'America/Toronto',weekday:'long'}):'';
  if(s.phase==='before'){const eve=new Date(s.t).getMonth()===11&&new Date(s.t).getDate()===24;
    if(kind==='presents')return 'None yet. The sleigh is still being loaded.';
    if(sl>40)return `Santa's at the North Pole, and the elves are busy making toys. ${sleeps}.`;
    return `Santa's still at the North Pole, getting ready. ${eve?'He takes off at 5 this morning.':`He takes off early ${sl<=6?day:'on Christmas Eve'} morning.`} ${sleeps}.`}
  if(s.phase==='done')return kind==='presents'?`He delivered more than two billion presents. Every single one.`:`Santa's finished! Every present is delivered, and he's back home at the North Pole with his feet up.`;
  if(kind==='presents'){const m=s.presents/1e6;return m<1?'Just the first few so far. He only started a little while ago.':m<1000?`So far he's delivered about ${n(m)} million presents.`:`So far he's delivered about ${(m/1000).toFixed(1).replace('.0','')} billion presents.`};
  if(kind==='next')return s.landed?`He's in ${place(s.next)} right now.`:s.next.pole?'He\'s all done, and heading home to the North Pole.':`Next stop is ${place(s.next)}, ${minSay(s.mins)}.`;
  if(kind==='when')return s.atHome?'He\'s here right now! Quick, eyes closed!':s.beenHome?'He\'s already been here! Better go check under the tree in the morning.':`He should get to Woodstock around midnight, but only if everyone's asleep. Right now he's ${n(s.km/10)*1===0?'very close':n(Math.round(s.km/10)*10)+' kilometres away'}.`;
  if(s.atHome)return 'Shhh! Santa\'s in Woodstock right now. Everybody close your eyes!';
  const tail=s.beenHome?'He\'s already been to our house.':s.nextHome?'We\'re next! Get to bed!':'';
  if(s.landed)return `Santa just landed in ${place(s.next)}! ${tail}`.trim();
  if(s.next.pole)return 'Santa\'s all done, and he\'s flying home to the North Pole.';
  return `Santa just left ${s.prev.n}, and he's on his way to ${place(s.next)}. He'll land ${minSay(s.mins)}. ${tail}`.trim()}
const DEER={
Rudolph:['Flies out front. His nose lights the way in fog.',['Warm noses','Real reindeer noses heat up freezing air as they breathe.'],['Loves','Foggy nights, and being told his nose looks nice.']],
Dasher:['The fastest one off the ground.',['Speedy','Real reindeer can run as fast as a car drives in town.'],['Loves','Racing the wind, and winning.']],
Dancer:['Never misses a step, even on an icy roof.',['Snowshoes','Wide hooves spread out so they don\'t sink into deep snow.'],['Loves','Twirling when nobody\'s looking.']],
Prancer:['Always holds his head up high.',['Big antlers','Reindeer grow a brand new set of antlers every year.'],['Loves','Shiny bells. The more, the better.']],
Vixen:['Clever, and a little bit cheeky.',['Girls, too','Girl reindeer grow antlers. No other kind of deer does that.'],['Loves','Hide and seek in the snow.']],
Comet:['Leaves a trail of sparkles behind him.',['Blue eyes','Their eyes turn from gold in summer to blue in winter, to see in the dark.'],['Loves','Wishing on shooting stars.']],
Cupid:['The kindest one. Checks on everybody.',['Baby calves','A baby reindeer can stand up and run on the day it\'s born.'],['Loves','Big reindeer hugs.']],
Donner:['His name means thunder.',['Click, click','Reindeer ankles click when they walk, so the herd can hear each other.'],['Loves','Stomping. Loudly.']],
Blitzen:['His name means lightning.',['Warm coat','Their hair is hollow inside, so it keeps them warm and helps them float.'],['Loves','Zooming past Donner.']]};
const FACTS=['Santa follows midnight around the world, so it\'s always night where he lands.','Reindeer and caribou are the same animal. Canada has lots of them!','Reindeer love to eat lichen, a crunchy little plant they dig out of the snow.','Santa\'s sack is bigger on the inside. That\'s how everything fits.','Reindeer can swim. Their fluffy hair works like a life jacket.','At the North Pole the sun goes down in the fall and doesn\'t come up again until spring.','The North Pole is floating ice on top of an ocean. There\'s no land under it.','A letter to Santa in Canada goes to the postal code H0H 0H0.','A group of reindeer is called a herd. Some herds have thousands and thousands of reindeer.','Every snowflake has six sides. Look closely at your mitten!','Carrots for the reindeer are always a good idea.','Santa checks his list twice. That takes a while.','Up as high as the sleigh flies, it\'s colder than your freezer.','Reindeer have a really good nose. They can smell food under the snow.'];
g.SANTA_PLAN={S,HOME,POLE,DEER,FACTS,DWELL,LAST,FIRST,state,say,km,mix,clock,minSay,place,now,setNow:t=>{shift=t==null?0:t-Date.now()},get shift(){return shift}};
})(typeof window!=='undefined'?window:globalThis);
