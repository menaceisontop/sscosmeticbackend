'use strict';
const $=id=>document.getElementById(id);
let auth=null, credentials=null, catalog=[], busy=false;
function log(s){$('logs').textContent=(new Date().toLocaleTimeString()+'  '+s+'\n'+$('logs').textContent).slice(0,14000);}
async function api(title,method,body,ticket){
 const headers={'Content-Type':'application/json'};if(ticket)headers['X-Authorization']=ticket;
 const res=await fetch('https://'+title+'.playfabapi.com/Client/'+method,{method:'POST',headers,body:JSON.stringify(body),cache:'no-store',credentials:'omit',redirect:'error'});
 const json=await res.json();if(!res.ok||json.code!==200){const e=new Error(json.errorMessage||json.error||'PlayFab request failed');e.code=json.error;throw e;}return json.data;
}
function titleId(){const t=$('title').value.trim().toUpperCase();if(!/^[A-Z0-9]{1,16}$/.test(t))throw Error('Enter a valid title ID');return t;}
function storageKey(t){return 'ss-operator-v2:'+t;}
function randomHex(n){return Array.from(crypto.getRandomValues(new Uint8Array(n)),x=>x.toString(16).padStart(2,'0')).join('');}
function getSaved(t){const raw=localStorage.getItem(storageKey(t));if(!raw)return null;const c=JSON.parse(raw);if(!c.username||!c.password||c.title!==t)throw Error('Saved operator login is invalid');return c;}
function setAuth(data){if(!data.SessionTicket||!data.PlayFabId)throw Error('PlayFab did not return a session');auth={title:credentials.title,id:data.PlayFabId,ticket:data.SessionTicket};}
async function login(){const c=credentials;setAuth(await api(c.title,'LoginWithPlayFab',{TitleId:c.title,Username:c.username,Password:c.password}));}
async function call(name,args={},retry=true){
 let r;try{r=await api(auth.title,'ExecuteCloudScript',{FunctionName:name,FunctionParameter:args,RevisionSelection:'Live'},auth.ticket);}catch(e){if(retry&&['InvalidSessionTicket','SessionTicketExpired','NotAuthenticated'].includes(e.code)){await login();return call(name,args,false);}throw e;}
 if(r.Error)throw Error(r.Error.Message||r.Error.Error||'CloudScript failed');if(r.FunctionResultTooLarge||!r.FunctionResult)throw Error('Missing CloudScript result');return r.FunctionResult;
}
function disconnect(){auth=null;credentials=null;catalog=[];$('tools').hidden=true;$('logout').hidden=true;$('identity').textContent='';$('status').textContent='Offline';$('inventory').replaceChildren();$('inventoryOwner').textContent='Select a player to load items.';$('catalog').replaceChildren();}
async function run(fn){if(busy)return;busy=true;document.querySelectorAll('button, input, select').forEach(b=>b.disabled=true);try{await fn();}catch(e){log('Error: '+e.message);}finally{busy=false;document.querySelectorAll('button, input, select').forEach(b=>b.disabled=false);}}
function target(){const id=$('target').value.trim();if(!/^[0-9a-f]{1,32}$/i.test(id))throw Error('Enter a valid PlayFab player ID');return id;}
function renderCatalog(){const q=$('search').value.toLowerCase(),sel=$('catalog');sel.replaceChildren();for(const item of catalog){if((item.name+' '+item.id).toLowerCase().includes(q)){const o=document.createElement('option');o.value=item.id;o.textContent=item.name+' · '+item.id;sel.append(o);}}}
async function loadCatalog(){const data=await call('SS_Catalog');catalog=data.items||[];renderCatalog();log('Loaded '+catalog.length+' catalog items');}
async function inventory(id){const data=await call('SS_Inventory',{target:id});const list=$('inventory');list.replaceChildren();$('inventoryOwner').textContent='Inventory: '+id;for(const item of data.items||[]){const li=document.createElement('li'),text=document.createElement('span'),button=document.createElement('button');text.textContent=item.name+' · '+item.id;button.textContent='Revoke';button.className='secondary';button.onclick=()=>run(async()=>{if(!confirm('Revoke '+item.name+' from '+id+'?'))return;const r=await call('SS_Revoke',{target:id,instance:item.instance},false);log(r.message);await inventory(id);});li.append(text,button);list.append(li);}if(!list.children.length){const li=document.createElement('li');li.textContent='No items in this catalog.';list.append(li);}}
async function activate(){
 $('identity').textContent='Operator PlayFab ID: '+auth.id+' (not the recipient ID)';$('logout').hidden=false;$('status').textContent='Session ready';
 try{const status=await call('SS_Status');$('status').textContent='Connected · '+status.catalog;$('tools').hidden=false;}
 catch(e){$('tools').hidden=true;$('status').textContent='Setup required';log('Operator ID: '+auth.id+'. If not already authorized, add it to SS_OWNER_IDS in your live CloudScript. '+e.message);return;}
 log('Session ticket obtained automatically.');await loadCatalog();await inventory(target());
}
$('loginForm').onsubmit=e=>{e.preventDefault();run(async()=>{const t=titleId();target();disconnect();credentials=getSaved(t);if(!credentials)throw Error('First time? Click Create operator account.');await login();await activate();});};
$('setup').onclick=()=>run(async()=>{const t=titleId();if(getSaved(t))throw Error('An operator login is already saved for this title. Click Connect.');if(!confirm('Create one dedicated operator account in your own title? Its generated login is saved on this browser.'))return;disconnect();credentials={title:t,username:'ssop'+randomHex(8),password:randomHex(32)+'Aa!'};localStorage.setItem(storageKey(t),JSON.stringify(credentials));try{setAuth(await api(t,'RegisterPlayFabUser',{TitleId:t,Username:credentials.username,Password:credentials.password,RequireBothUsernameAndEmail:false}));}catch(e){log('Registration not confirmed. Try Connect if the account was created. If registration was rejected, check your title settings and forget the saved login before retrying.');throw e;}await activate();});
$('forget').onclick=()=>run(async()=>{const t=titleId();if(!confirm('Forget this browser login? You may lose access to the operator account. Remove its ID from the CloudScript allowlist if retiring it.'))return;disconnect();localStorage.removeItem(storageKey(t));log('Saved login removed from this browser.');});
$('title').oninput=()=>{if(auth&&$('title').value.trim().toUpperCase()!==auth.title)disconnect();};
$('logout').onclick=()=>{disconnect();log('Disconnected; private operator login remains saved on this browser.');};$('search').oninput=renderCatalog;$('reload').onclick=()=>run(loadCatalog);$('refresh').onclick=()=>run(()=>inventory(target()));$('grant').onclick=()=>run(async()=>{const id=target(),item=$('catalog').value;if(!item)throw Error('Choose a cosmetic');if(!confirm('Grant '+item+' to '+id+'?'))return;await call('SS_Status');const r=await call('SS_Grant',{target:id,item},false);log(r.message);await inventory(id);});
