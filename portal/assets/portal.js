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
  pages(); setInterval(pages,2000); setInterval(fit,400);
  window.novaFit=fit;
})();
