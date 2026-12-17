(function(){var N='254725569984',$=function(s){return document.querySelector(s)};
var h=$('header');$('.burger').onclick=function(){h.classList.toggle('open')};
document.querySelectorAll('.yr').forEach(function(e){e.textContent=new Date().getFullYear()});
// WhatsApp assistant
var S=['Website design','Brand identity & design','App development','Video editing','Copywriting & blogs','Social media management','Not sure yet'];
var w=document.createElement('div');w.id='wap';w.innerHTML='<p><b>How can we help?</b><br>Pick what you need and we’ll open WhatsApp with your message ready.</p>'+S.map(function(s){return '<a target="_blank" rel="noopener" href="https://wa.me/'+N+'?text='+encodeURIComponent('Hi Proof Creation! I’m interested in: '+s+'.')+'">'+s+'</a>'}).join('');
var b=document.createElement('button');b.id='wab';b.setAttribute('aria-label','Chat on WhatsApp');b.textContent='💬';b.onclick=function(){w.classList.toggle('on')};
document.body.append(w,b);
// Prefill service from ?service=
var f=$('#lead'),q=new URLSearchParams(location.search).get('service');
if(f){if(q&&f.service)f.service.value=q;var t0=Date.now();
f.onsubmit=async function(e){e.preventDefault();var m=$('#msg'),btn=f.querySelector('button'),d=Object.fromEntries(new FormData(f));d.ts=t0;d.source=location.href;
btn.disabled=true;btn.textContent='Sending...';m.style.color='';m.textContent='';
try{var r=await fetch('/api/lead',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(d)});var j=await r.json().catch(function(){return{}});
if(!r.ok||!j.ok)throw new Error(j.error||'Something went wrong. Please WhatsApp us instead.');
m.style.color='#6fdc8c';m.textContent='Thank you '+d.name+'! We’ll reply within 24 hours.';f.reset();
}catch(x){m.style.color='#ff8a80';m.textContent=x.message}
btn.disabled=false;btn.textContent='Send Message'}}})();
