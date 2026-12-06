'use strict';
window.floorSync=(()=>{
  const cfg=window.FLOOR_BOARD_CONFIG||{}, storageKey='floor-board-session:'+location.pathname;
  const ready=/^https:\/\/[a-z0-9-]+\.supabase\.co\/?$/.test(cfg.url||'')&&/^sb_publishable_[A-Za-z0-9_-]+$/.test(cfg.publishableKey||'');
  let session=null, generation=0, refreshing=null;
  try{if(ready)session=JSON.parse(sessionStorage.getItem(storageKey)||'null')}catch{}
  function keep(s){session=s;try{if(s)sessionStorage.setItem(storageKey,JSON.stringify(s));else sessionStorage.removeItem(storageKey)}catch{}}
  async function request(path,{method='GET',body,token,representation=false}={}){
    if(!ready)throw Object.assign(new Error('not configured'),{status:503});
    const headers={apikey:cfg.publishableKey,Accept:'application/json'};
    if(body!==undefined)headers['Content-Type']='application/json';
    if(token)headers.Authorization='Bearer '+token;
    if(representation)headers.Prefer='return=representation';
    const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),12000);
    try{const r=await fetch(cfg.url.replace(/\/$/,'')+path,{method,headers,body:body===undefined?undefined:JSON.stringify(body),cache:'no-store',signal:controller.signal});
      if(!r.ok)throw Object.assign(new Error('request rejected'),{status:r.status});
      return r.status===204?null:await r.json();
    }finally{clearTimeout(timer)}
  }
  function credentials(data){return {access_token:data.access_token,refresh_token:data.refresh_token,expires_at:data.expires_at||Math.floor(Date.now()/1000)+data.expires_in};}
  async function login(email,password){const g=++generation;keep(null);const data=await request('/auth/v1/token?grant_type=password',{method:'POST',body:{email,password}});if(g===generation)keep(credentials(data));}
  async function logout(){const token=session?.access_token;++generation;keep(null);if(token)await request('/auth/v1/logout?scope=local',{method:'POST',token}).catch(()=>{});}
  async function access(){
    if(!session)throw Object.assign(new Error('sign in required'),{status:401});
    if(session.expires_at>Date.now()/1000+60)return session.access_token;
    if(!refreshing){const g=generation;const promise=request('/auth/v1/token?grant_type=refresh_token',{method:'POST',body:{refresh_token:session.refresh_token}}).then(data=>{if(g!==generation)throw Object.assign(new Error('signed out'),{status:401});const next=credentials(data);keep(next);return next.access_token;});refreshing=promise;promise.finally(()=>{if(refreshing===promise)refreshing=null}).catch(()=>{});}
    return refreshing;
  }
  async function rest(path,options={}){const g=generation;const token=await access();if(g!==generation)throw Object.assign(new Error('signed out'),{status:401});return request('/rest/v1/'+path,{...options,token});}
  async function write(table,filter,method,body){const rows=await rest(table+filter,{method,body,representation:true});if(!Array.isArray(rows)||rows.length!==1)throw Object.assign(new Error('stale version or access changed'),{status:409});return rows[0];}
  return {ready,hasSession:()=>!!session,login,logout,forget:()=>{++generation;keep(null)},
    snapshot:known=>rest('rpc/floor_board_snapshot',{method:'POST',body:{known_image_version:known}}),
    savePositions:changes=>rest('rpc/floor_board_save_positions',{method:'POST',body:{changes}}),
    add:p=>write('floor_board_pins','','POST',p),
    update:(p,changes)=>write('floor_board_pins',`?id=eq.${encodeURIComponent(p.id)}&version=eq.${p.version}`,'PATCH',changes),
    remove:p=>write('floor_board_pins',`?id=eq.${encodeURIComponent(p.id)}&version=eq.${p.version}`,'DELETE'),
    image:(version,data)=>write('floor_board_background',`?id=eq.1&version=eq.${version}`,'PATCH',{data})};
})();
