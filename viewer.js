'use strict';
(() => {
  const find = id => document.getElementById(id);
  const secret = find('secret'), form=find('unlock'), progress=document.querySelector('progress');
  const state = find('state'), viewer=find('viewer');
  const keyText = new URLSearchParams(location.hash.slice(1)).get('key');
  if(location.hash) history.replaceState(null, '', location.pathname);
  let pending = false, payload;
  function status(text, error=false) {
    state.textContent=text;
    state.className=error?'error':'';
  }
  async function fetchBytes(){
    const response=await fetch('./snapshot.bin',{credentials:'omit',referrerPolicy:'no-referrer',redirect:'error',cache:'no-store'});
    if(!response.ok)throw new Error('fetch');
    const total=Number(response.headers.get('content-length'));
    const reader=response.body.getReader(), buffers=[];
    let size=0;
    while(true) {
      const {value,done}=await reader.read(); if(done) break;
      buffers.push(value); size+=value.byteLength;
      if(total>0)progress.value=Math.min(size/total,1);
      status('已接收 '+(size/1048576).toFixed(1)+' MB'+(total?' / '+(total/1048576).toFixed(1)+' MB':''));
    }
    if(size<32||(total&&size!==total))throw new Error('fetch');
    return new Uint8Array(await new Blob(buffers).arrayBuffer());
  }
  async function unlock(text){
    if(pending) return;
    pending=true;
    form.hidden=true;
    find('heading').textContent='正在打开报告';
    find('intro').textContent='正在安全读取内容，请保留此页面。';
    try {
      if(!globalThis.crypto?.subtle||!globalThis.DecompressionStream)throw new Error('unsupported');
      if(!/^[A-Za-z0-9_-]{43}$/.test(text))throw new Error('key');
      const raw=Uint8Array.from(atob(text.replaceAll('-','+').replaceAll('_','/')+'='),c=>c.charCodeAt(0));
      const key=await crypto.subtle.importKey('raw',raw,{name:'AES-GCM'},false,['decrypt']);
      raw.fill(0);
      if(!payload){
        progress.hidden=false; progress.removeAttribute('value'); status('正在下载加密报告…');
        payload=await fetchBytes();
      }
      status('正在本地解密…');
      const decrypted=await crypto.subtle.decrypt({name:'AES-GCM',iv:payload.subarray(0,12),tagLength:128},key,payload.subarray(12));
      const plain=new Blob([decrypted]).stream().pipeThrough(new DecompressionStream('gzip'));
      const blob=new Blob([await new Response(plain).blob()],{type:'text/html;charset=utf-8'});
      const url=URL.createObjectURL(blob);
      viewer.addEventListener('load',()=>{
        find('gate').hidden=true; viewer.hidden=false;
        document.title=viewer.contentDocument?.title||'评测报告';
        viewer.focus(); URL.revokeObjectURL(url);
      },{once:true});
      viewer.src=url; payload=null;
    }catch(e){
      find('heading').textContent='打开报告';find('intro').textContent='请使用分享者提供的完整链接，或在下方输入访问密钥。';
      progress.hidden=true;
      status(e.message==='unsupported'?'请使用新版 Chrome、Edge 或 Safari 打开。':e.message==='key'||e.name==='OperationError'?'密钥不匹配，请检查是否复制完整。':'读取失败，请检查网络后重新打开完整链接。',true);
      form.hidden=false;secret.focus();
    }finally{pending=false;}
  }
  form.addEventListener('submit',e=>{e.preventDefault();const text=secret.value.trim();secret.value='';unlock(text);});
  if(keyText)unlock(keyText);
})();
