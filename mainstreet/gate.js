(function(){
'use strict';
var $=function(i){return document.getElementById(i);};
var KEY='vmsk';
var page=location.pathname.split('/').pop()||'index.html';if(!/\.html$/.test(page))page='index.html';
function b64(s){var r=atob(s),u=new Uint8Array(r.length);for(var i=0;i<r.length;i++)u[i]=r.charCodeAt(i);return u;}
var payload=null;
function getPayload(){if(payload)return Promise.resolve(payload);return fetch('bundle.enc.json').then(function(r){if(!r.ok)throw new Error('bundle');return r.json();}).then(function(j){payload=j;return j;});}
function decryptWith(key,pl){
  return crypto.subtle.decrypt({name:'AES-GCM',iv:b64(pl.iv),additionalData:new TextEncoder().encode(pl.aad)},key,b64(pl.ct)).then(function(pt){
    var s=new Response(new Blob([pt]).stream().pipeThrough(new DecompressionStream('gzip')));return s.text();}).then(function(t){return JSON.parse(t);});
}
function unlock(pw){
  return getPayload().then(function(pl){
    return crypto.subtle.importKey('raw',new TextEncoder().encode(pw),'PBKDF2',false,['deriveKey']).then(function(base){
      return crypto.subtle.deriveKey({name:'PBKDF2',hash:'SHA-256',salt:b64(pl.salt),iterations:pl.iter},base,{name:'AES-GCM',length:256},true,['decrypt']);
    }).then(function(key){return decryptWith(key,pl).then(function(data){
      return crypto.subtle.exportKey('raw',key).then(function(raw){try{sessionStorage.setItem(KEY,btoa(String.fromCharCode.apply(null,new Uint8Array(raw))));}catch(e){}return data;});
    });});
  });
}
function saved(){
  var k=null;try{k=sessionStorage.getItem(KEY);}catch(e){}if(!k)return Promise.resolve(null);
  return getPayload().then(function(pl){return crypto.subtle.importKey('raw',b64(k),{name:'AES-GCM'},false,['decrypt']).then(function(key){return decryptWith(key,pl);});}).catch(function(){try{sessionStorage.removeItem(KEY);}catch(e){}return null;});
}
function bin(b){var s=atob(b),u=new Uint8Array(s.length);for(var i=0;i<s.length;i++)u[i]=s.charCodeAt(i);return u;}
function render(data){
  var files=data.files,urls={},k;
  for(k in files){if(files[k].b)urls[k]=URL.createObjectURL(new Blob([bin(files[k].b)],{type:files[k].t}));}
  for(k in files){if(/\.css$/.test(k)){var dir=k.replace(/[^\/]*$/,'');urls[k]=URL.createObjectURL(new Blob([files[k].s.replace(/url\(\s*(['"]?)([^'")]+)\1\s*\)/g,function(m,q,u){var f=dir+u;return urls[f]?'url('+urls[f]+')':m;})],{type:'text/css'}));}}
  for(k in files){if(/\.js$/.test(k))urls[k]=URL.createObjectURL(new Blob([files[k].s],{type:'text/javascript'}));}
  var f=files[page]||files['index.html'];
  var h=f.s.replace(/(["'(])(assets\/[^"')]+)/g,function(m,q,p){return urls[p]?q+urls[p]:m;});
  h=h.replace(/<head>/i,'<head><script>window.__ASSET='+JSON.stringify(urls).replace(/</g,'\\u003c')+';<\/script>');
  document.open();document.write(h);document.close();
}
var form=$('gf');
function show(){$('boot').hidden=true;form.hidden=false;$('pw').focus();}
saved().then(function(d){if(d)render(d);else show();},show);
form.addEventListener('submit',function(e){
  e.preventDefault();var m=$('msg'),b=$('go');m.textContent='Opening\u2026';b.disabled=true;
  unlock($('pw').value).then(function(d){$('pw').value='';render(d);},function(){m.textContent='That password did not open it. Try again.';b.disabled=false;$('pw').select();});
});
})();
