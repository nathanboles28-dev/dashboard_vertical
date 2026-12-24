/* Christmas Eve: time left until the kids' bedtime (7:30 PM), where the clock usually is. The real clock, even on a pretend flight. After that it says so till midnight */
(()=>{const st=document.getElementById('st'),ck=document.getElementById('ck'),d=document.createElement('div');d.id='bd';d.innerHTML='<span></span><b></b>';
const c=document.createElement('style');c.textContent='#bd{position:absolute;right:44px;top:22px;text-align:right;z-index:5;text-shadow:0 2px 20px rgba(2,5,15,.8);display:none}#bd span{display:block;font-size:30px;line-height:1.1;color:#f4c67c}#bd b{display:block;font-size:84px;line-height:1;font-weight:500;letter-spacing:-.02em;font-variant-numeric:tabular-nums}#bd.z b{font:400 62px/1.05 YS,serif;letter-spacing:0;color:#f4c67c}';
document.head.append(c);st.append(d);
const p=n=>String(n).padStart(2,'0'),tick=()=>{const n=new Date(),on=n.getMonth()===11&&n.getDate()===24,s=Math.ceil((new Date(n.getFullYear(),11,24,19,30)-n)/1000);
d.style.display=on?'block':'none';ck.style.visibility=on?'hidden':'';if(!on)return;const z=s<=0,h=Math.floor(s/3600),m=Math.floor(s/60)%60;d.className=z?'z':'';
d.firstChild.textContent=z?'':'Bedtime in';d.lastChild.textContent=z?'Time for bed!':h?`${h}:${p(m)}:${p(s%60)}`:`${m}:${p(s%60)}`};tick();setInterval(tick,250)})();
