/* Runs on music.apple.com inside the Nova app. Finds and plays what was asked for, and says what's on. Never touches the sign-in page. */
(function(){
  if(window.__nt)return;
  var T=window.__nt={err:'',busy:0,duck:0,want:''};
  var LG=[],t0=0;function log(x){LG.push(x+(t0?' after '+((Date.now()-t0)/1000).toFixed(1)+' s':''));if(LG.length>20)LG.shift()}
  function K(){try{return MusicKit.getInstance()}catch(e){return null}}
  function N(s){return String(s||'').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/&/g,' and ').replace(/\(.*?\)|\[.*?\]/g,' ').replace(/^the /,'').replace(/[^a-z0-9 ]/g,'').replace(/\s+/g,' ').trim()}
  function D(r){return (r&&r.data&&r.data.data)||[]}
  /* what to line up for a request: an artist's top songs, one song and then more like it, or a playlist */
  T.pick=async function(q){
    var m=K(),cc='/v1/catalog/'+(m.storefrontId||'ca'),r=(await m.api.music(cc+'/search',{term:q.replace(/ by /i,' '),types:'artists,songs,albums,playlists',limit:8})).data.results||{},L=function(k){return (r[k]&&r[k].data)||[]},n=N(q),by=/^(.+) by (.+)$/.exec(q.toLowerCase());
    var tops=async function(id){return D(await m.api.music(cc+'/artists/'+id+'/view/top-songs',{limit:30})).map(function(x){return x.id})};
    var ar=L('artists').filter(function(x){return N(x.attributes.name)===n})[0];
    var mood=!by&&/(?:^|\b)(?:music|songs|hits|jazz|blues|rock|pop|country|classical|lullabies|lullaby|reggae|metal|punk|soul|folk|disco|hip hop|rap|edm|dance|chill|party|christmas|halloween|oldies)$/.test(n)&&(r.playlists&&r.playlists.data||[])[0];
    if(mood)return {playlist:mood.id,label:mood.attributes.name};
    if(ar&&!by){var t=await tops(ar.id);if(t.length)return {songs:t,label:ar.attributes.name}}
    var S=L('songs'),A=L('albums'),P=L('playlists'),so=null,al=null;
    if(by){var a=N(by[1]),b=N(by[2]),ok=function(x){var z=N(x.attributes.artistName);return z.indexOf(b)>=0||b.indexOf(z)>=0};
      so=S.filter(function(x){return ok(x)&&N(x.attributes.name)===a})[0]||S.filter(function(x){return ok(x)&&N(x.attributes.name).indexOf(a)>=0})[0];al=!so&&A.filter(function(x){return ok(x)&&N(x.attributes.name)===a})[0]}
    else{so=S.filter(function(x){return N(x.attributes.name)===n||N(x.attributes.name+' '+x.attributes.artistName)===n})[0];al=!so&&A.filter(function(x){return N(x.attributes.name)===n})[0]}
    if(al)return {album:al.id,label:al.attributes.name+' by '+al.attributes.artistName};
    if(!so&&!by&&P.length)return {playlist:P[0].id,label:P[0].attributes.name};
    so=so||S[0];if(!so)return null;
    var ids=[so.id];try{var who=D(await m.api.music(cc+'/songs/'+so.id+'/artists'))[0];if(who)ids=ids.concat((await tops(who.id)).filter(function(i){return i!==so.id}))}catch(e){}
    return {songs:ids,label:so.attributes.name+' by '+so.attributes.artistName};
  };
  function why(e){var s=String(e&&(e.errorCode||e.name)||'')+' '+String(e&&(e.description||e.message)||e||'');T.err=/CAPABILITY|SUBSCRIPTION/i.test(s)?'This Apple account has no Apple Music subscription.':/AUTHORIZATION|TOKEN|ACCESS_DENIED/i.test(s)?'Apple Music needs you to sign in again.':/MEDIA_KEY|LICENSE|KeySystem|MEDIA_SESSION/i.test(s)?"This Portal can't unlock Apple's songs. ("+s.trim().slice(0,60)+')':"Apple Music didn't play that. ("+s.trim().slice(0,60)+')'}
  var gen=0;
  T.play=async function(q){
    var m=K(),g=++gen;T.err='';if(!m){T.err="Apple Music hasn't loaded yet.";return}if(!m.isAuthorized){T.err='Sign in to Apple Music first.';return}T.busy=1;t0=Date.now();T.said=0;log('asked, page '+document.visibilityState);
    try{var w=await T.pick(q);if(g!==gen)return;if(!w){T.err="I couldn't find "+q+' on Apple Music.';return}T.want=w.label;log('found it');var o={startPlaying:true};if(w.songs)o.songs=w.songs;if(w.album)o.album=w.album;if(w.playlist)o.playlist=w.playlist;
      T.vol();await m.setQueue(o);log('lined up, state '+m.playbackState);if(g!==gen){return}if(!m.isPlaying)await m.play()}catch(e){if(g===gen)why(e)}finally{if(g===gen)T.busy=0}};
  T.media=async function(k){var m=K();if(!m)return;try{if(k==='next')await m.skipToNextItem();else if(k==='previous')await m.skipToPreviousItem();else if(k==='play'){if(m.queue&&m.queue.length)await m.play();else T.err='Nothing is lined up yet. Ask for a song or an artist.'}else{gen++;T.busy=0;await m.pause()}}catch(e){why(e)}};
  T.vol=function(){var m=K();if(m)try{m.volume=T.duck?.12:1}catch(e){}};
  /* behind the kitchen nobody sees it, so don't draw it: that's what made everything slow */
  /* pictures are most of what this page costs in memory. Dropped while nobody sees it, put back when it's opened */
  var bare=0;function strip(){if(!bare)return;document.querySelectorAll('img[src],img[srcset],source[srcset]').forEach(function(e){['src','srcset'].forEach(function(k){var x=e.getAttribute(k);if(x&&x.indexOf('data:')!==0){e.setAttribute('data-nt-'+k,x);e.removeAttribute(k)}})})}
  function dress(){document.querySelectorAll('[data-nt-src],[data-nt-srcset]').forEach(function(e){['src','srcset'].forEach(function(k){var x=e.getAttribute('data-nt-'+k);if(x){e.setAttribute(k,x);e.removeAttribute('data-nt-'+k)}})})}
  setInterval(strip,3000);
  T.show=function(v){bare=v?0:1;v?dress():strip();var e=document.getElementById('__nts');if(!e){e=document.createElement('style');e.id='__nts';(document.head||document.documentElement).appendChild(e)}e.textContent=v?'':'html,body{background:#000!important}body>*{visibility:hidden!important}*{animation:none!important;transition:none!important}'};
  T.setDuck=function(v){T.duck=v?1:0;T.vol()};
  T.state=function(){var m=K(),i=m&&m.nowPlayingItem;if(m&&t0&&m.playbackState!==T.last){T.last=m.playbackState;log('state '+T.last);if(T.last===2)t0=0}if(m&&!T.hook){T.hook=1;try{m.addEventListener('mediaPlaybackError',why)}catch(e){}}
    return JSON.stringify({log:LG.splice(0),ready:!!m,auth:!!(m&&m.isAuthorized),playing:!!(m&&(m.isPlaying||[1,2,6,8].indexOf(m.playbackState)>=0)),busy:T.busy,song:i?(i.title||(i.attributes&&i.attributes.name)||'')+' by '+(i.artistName||(i.attributes&&i.attributes.artistName)||''):'',err:T.err})};
})();
