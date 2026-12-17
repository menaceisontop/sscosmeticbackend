'use strict';
const $=id=>document.getElementById(id);
let auth=null, credentials=null, catalog=[], busy=false, previewItems=[];
function log(s){$('logs').textContent=(new Date().toLocaleTimeString()+'  '+s+'\n'+$('logs').textContent).slice(0,14000);}
async function api(title,method,body,ticket){
 const headers={'Content-Type':'application/json'};if(ticket)headers['X-Authorization']=ticket;
 let res,json;try{res=await fetch('https://'+title+'.playfabapi.com/Client/'+method,{method:'POST',headers,body:JSON.stringify(body),cache:'no-store',credentials:'omit',redirect:'error',signal:AbortSignal.timeout(12000)});
 json=await res.json();}catch(e){throw Error(method+': '+(e.name==='TimeoutError'?'request timed out; try again': 'network or invalid response; check title ID and browser connection'));}if(!res.ok||json.code!==200){const e=new Error(json.errorMessage||json.error||'PlayFab request failed');e.code=json.error;throw e;}return json.data;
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
function disconnect(){auth=null;credentials=null;catalog=[];previewItems=[];$('preview').hidden=true;$('previewList').replaceChildren();$('previewState').textContent='Not loaded';$('tools').hidden=true;$('scriptSetup').hidden=true;$('logout').hidden=true;$('recheck').hidden=true;$('identity').textContent='';$('status').textContent='Offline';$('inventory').replaceChildren();$('inventoryOwner').textContent='Select a player to load items.';$('catalog').replaceChildren();}
async function run(fn){
 if(busy)return;busy=true;const controls=[...document.querySelectorAll('button, input, select')];const previous=controls.map(b=>b.disabled);controls.forEach(b=>b.disabled=true);$('actionState').textContent='Working…';
 try{await fn();$('actionState').textContent='Finished · '+$('status').textContent+' · see activity log for details.';}
 catch(e){$('actionState').textContent='Error: '+e.message;log('Error: '+e.message);}
 finally{busy=false;controls.forEach((b,i)=>b.disabled=previous[i]);}
}
function target(){const id=$('target').value.trim();if(!/^[0-9a-f]{1,32}$/i.test(id))throw Error('Enter a valid PlayFab player ID');return id;}
function renderCatalog(){const q=$('search').value.toLowerCase(),sel=$('catalog');sel.replaceChildren();for(const item of catalog){if((item.name+' '+item.id).toLowerCase().includes(q)){const o=document.createElement('option');o.value=item.id;o.textContent=item.name+' · '+item.id;sel.append(o);}}}
async function loadCatalog(){const data=await call('SS_Catalog');catalog=data.items||[];renderCatalog();log('Loaded '+catalog.length+' catalog items');}
async function inventory(id){const data=await call('SS_Inventory',{target:id});const list=$('inventory');list.replaceChildren();$('inventoryOwner').textContent='Inventory: '+id;for(const item of data.items||[]){const li=document.createElement('li'),text=document.createElement('span'),button=document.createElement('button');text.textContent=item.name+' · '+item.id;button.textContent='Revoke';button.className='secondary';button.onclick=()=>run(async()=>{if(!confirm('Revoke '+item.name+' from '+id+'?'))return;const r=await call('SS_Revoke',{target:id,instance:item.instance},false);log(r.message);await inventory(id);});li.append(text,button);list.append(li);}if(!list.children.length){const li=document.createElement('li');li.textContent='No items in this catalog.';list.append(li);}}
async function clientRead(method,body){
 try{return await api(auth.title,method,body,auth.ticket);}catch(e){if(!['InvalidSessionTicket','SessionTicketExpired','NotAuthenticated'].includes(e.code))throw e;await login();return api(auth.title,method,body,auth.ticket);}
}
function renderPreview(){const q=$('previewSearch').value.trim().toLowerCase(), list=$('previewList');list.replaceChildren();const filtered=previewItems.filter(i=>(i.id+' '+i.name).toLowerCase().includes(q));for(const i of filtered.slice(0,500)){const li=document.createElement('li');li.textContent=i.name+' · '+i.id;list.append(li);}if(filtered.length>500){const li=document.createElement('li');li.textContent='Showing first 500 matches. Search to narrow results.';list.append(li);}}
async function autoPreview(){
 $('preview').hidden=false;previewItems=[];renderPreview();$('previewState').textContent='Loading DLC…';
 try{const data=await clientRead('GetCatalogItems',{CatalogVersion:'DLC'});if(!Array.isArray(data.Catalog))throw Error('Catalog not returned');previewItems=data.Catalog.map(i=>({id:String(i.ItemId||''),name:String(i.DisplayName||i.ItemId||'')}));renderPreview();$('previewState').textContent=previewItems.length+' DLC items · read only';log('Automatically loaded '+previewItems.length+' DLC items via client API.');}
 catch(e){$('previewState').textContent='DLC unavailable: '+e.message;log('DLC load failed: '+e.message);}
}
$('previewSearch').oninput=renderPreview;$('previewReload').onclick=()=>run(autoPreview);
async function activate(){
 $('identity').textContent='Operator PlayFab ID: '+auth.id+' (not the recipient ID)';$('logout').hidden=false;$('recheck').hidden=false;$('scriptSetup').hidden=false;$('scriptOperator').textContent=auth.id;$('status').textContent='Session ready';
 await autoPreview();
 await checkCloudScript();
}
async function checkCloudScript(){
 if(!auth)throw Error('Connect first');
 try{const status=await call('SS_Status');if(status.ok!==true)throw Error('Operator not authorized');$('status').textContent='Connected · '+status.catalog;$('tools').hidden=false;}
 catch(e){$('tools').hidden=true;$('status').textContent='CloudScript not ready';log('Operator ID: '+auth.id+'. Live SS_Status check failed: '+e.message+'. DLC preview is independent; grants stay locked.');return;}
 log('Session ticket obtained automatically.');await loadCatalog();if($('target').value.trim()){try{await inventory(target());}catch(e){log('Inventory: '+e.message);}}
}
$('recheck').onclick=()=>run(checkCloudScript);
$('loginForm').onsubmit=e=>{e.preventDefault();run(async()=>{const t=titleId();disconnect();credentials=getSaved(t);if(!credentials)throw Error('First time? Click Create operator account.');await login();await activate();});};
$('setup').onclick=()=>run(async()=>{const t=titleId();if(getSaved(t))throw Error('An operator login is already saved for this title. Click Connect.');if(!confirm('Create one dedicated operator account in your own title? Its generated login is saved on this browser.'))return;disconnect();credentials={title:t,username:'ssop'+randomHex(8),password:randomHex(32)+'Aa!'};localStorage.setItem(storageKey(t),JSON.stringify(credentials));try{setAuth(await api(t,'RegisterPlayFabUser',{TitleId:t,Username:credentials.username,Password:credentials.password,RequireBothUsernameAndEmail:false}));}catch(e){log('Registration not confirmed. Try Connect if the account was created. If registration was rejected, check your title settings and forget the saved login before retrying.');throw e;}await activate();});
$('forget').onclick=()=>run(async()=>{const t=titleId();if(!confirm('Forget this browser login? You may lose access to the operator account. Remove its ID from the CloudScript allowlist if retiring it.'))return;disconnect();localStorage.removeItem(storageKey(t));log('Saved login removed from this browser.');});
$('title').oninput=()=>{if(auth&&$('title').value.trim().toUpperCase()!==auth.title)disconnect();};
$('logout').onclick=()=>{disconnect();log('Disconnected; private operator login remains saved on this browser.');};$('search').oninput=renderCatalog;$('reload').onclick=()=>run(loadCatalog);$('refresh').onclick=()=>run(()=>inventory(target()));$('grant').onclick=()=>run(async()=>{const id=target(),item=$('catalog').value;if(!item)throw Error('Choose a cosmetic');if(!confirm('Grant '+item+' to '+id+'?'))return;await call('SS_Status');const r=await call('SS_Grant',{target:id,item},false);log(r.message);await inventory(id);});

const SS_TEMPLATE = "// Append to your existing Legacy CloudScript revision. Do not replace game handlers.\n// Configure these two values before publishing. Use the dedicated operator PlayFab ID shown by the dashboard.\nvar SS_OWNER_IDS = ['REPLACE_WITH_YOUR_PLAYFAB_PLAYER_ID'];\nvar SS_CATALOG = 'DLC';\nfunction ssRequireOwner() {\n    if (SS_OWNER_IDS.indexOf(currentPlayerId) === -1 || currentPlayerId === 'REPLACE_WITH_YOUR_PLAYFAB_PLAYER_ID') throw 'SS_ACCESS_DENIED';\n}\nfunction ssTarget(args) {\n    var id = args && args.target;\n    if (typeof id !== 'string' || !/^[0-9a-fA-F]{1,32}$/.test(id)) throw 'Invalid PlayFab player ID';\n    return id;\n}\nfunction ssCatalog() {\n    return (server.GetCatalogItems({CatalogVersion: SS_CATALOG}).Catalog || []).filter(function(i) {\n        return !i.Bundle && !i.Container && !i.Consumable;\n    });\n}\nfunction ssInventory(id) {\n    return (server.GetUserInventory({PlayFabId:id}).Inventory || []).filter(function(i){return i.CatalogVersion === SS_CATALOG;});\n}\nhandlers.SS_Status = function() { ssRequireOwner(); return {ok:true, catalog:SS_CATALOG}; };\nhandlers.SS_Catalog = function() {\n    ssRequireOwner(); return {items:ssCatalog().map(function(i){return {id:i.ItemId,name:i.DisplayName || i.ItemId};})};\n};\nhandlers.SS_Inventory = function(args) {\n    ssRequireOwner(); return {items:ssInventory(ssTarget(args)).map(function(i){return {id:i.ItemId,name:i.DisplayName || i.ItemId,instance:i.ItemInstanceId};})};\n};\nhandlers.SS_Grant = function(args) {\n    ssRequireOwner(); var id=ssTarget(args), item=args.item;\n    if (typeof item !== 'string' || !ssCatalog().some(function(i){return i.ItemId === item;})) throw 'Item not in configured cosmetic catalog';\n    if (ssInventory(id).some(function(i){return i.ItemId === item;})) return {ok:true,message:'Already owned; no duplicate granted'};\n    var result=server.GrantItemsToUser({PlayFabId:id,CatalogVersion:SS_CATALOG,ItemIds:[item],Annotation:'SS cosmetics dashboard'});\n    var grants=result.ItemGrantResults || [];\n    if (!grants.length || grants[0].Result === false || !grants[0].ItemInstanceId) throw 'Grant not confirmed';\n    log.info('SS grant',{operator:currentPlayerId,target:id,item:item});\n    return {ok:true,message:'Cosmetic granted'};\n};\nhandlers.SS_Revoke = function(args) {\n    ssRequireOwner(); var id=ssTarget(args), instance=args.instance;\n    if (typeof instance !== 'string' || !ssInventory(id).some(function(i){return i.ItemInstanceId === instance;})) throw 'Inventory instance not found in configured catalog';\n    server.RevokeInventoryItem({PlayFabId:id,ItemInstanceId:instance});\n    log.info('SS revoke',{operator:currentPlayerId,target:id,instance:instance});\n    return {ok:true,message:'Cosmetic revoked'};\n};\n";

function buildUpdatedScript(source, operator, catalogName) {
 if (!/^[0-9a-f]{1,32}$/i.test(operator)) throw Error('Invalid authenticated operator ID');
 if (!catalogName || catalogName.length>100 || /[\r\n\x00]/.test(catalogName)) throw Error('Enter the exact cosmetics catalog name');
 const ownerLine='var SS_OWNER_IDS = ['+JSON.stringify(operator)+'];';
 const catalogLine='var SS_CATALOG = '+JSON.stringify(catalogName)+';';
 const ownerPattern=/^var SS_OWNER_IDS = \[(?:'[^'\r\n]*'|"[^"\r\n]*")\];[ \t]*$/m;
 const catalogPattern=/^var SS_CATALOG = (?:'[^'\r\n]*'|"(?:[^"\\\r\n]|\\.)*");[ \t]*$/m;
 const normalize=s=>s.replace(/\r\n/g,'\n');
 const input=normalize(source), template=normalize(SS_TEMPLATE);
 const stripConfig=s=>s.replace(ownerPattern,'__SS_OWNER__').replace(catalogPattern,'__SS_CATALOG__');
 const configured=template.replace(ownerPattern,()=>ownerLine).replace(catalogPattern,()=>catalogLine);
 // For already-installed manager code, only touch the original settings after
 // identifying the exact known handler block. Unknown/customized code is left alone.
 if (/\b(?:SS_OWNER_IDS|SS_CATALOG|SS_Status|SS_Catalog|SS_Inventory|SS_Grant|SS_Revoke|ssRequireOwner|ssTarget|ssCatalog|ssInventory)\b/.test(input)) {
   const oldOwner=input.match(ownerPattern), oldCatalog=input.match(catalogPattern);
   if(!oldOwner||!oldCatalog||!stripConfig(input).includes(stripConfig(template).trim())) throw Error('Existing cosmetics code differs from the original or has multiple owners. No file changed. Review the configuration manually.');
   return input.replace(ownerPattern,()=>ownerLine).replace(catalogPattern,()=>catalogLine);
 }
 return input+(input.endsWith('\n')?'':'\n')+'\n'+configured;
}
$('generateScript').onclick=()=>run(async()=>{
 if(!auth)throw Error('Connect to PlayFab first');
 const file=$('existingScript').files[0];
 if(!file)throw Error('Select a backup of the current live CloudScript (.js). For a brand-new empty revision only, select an empty .js file.');
 if(file.size>5*1024*1024)throw Error('Script too large');
 const id=auth.id, name=$('setupCatalog').value.trim();
 if(!confirm('Generate CloudScript for authenticated operator '+id+' in title '+auth.title+'? If the original manager is installed, this replaces its single configured operator and catalog. Your existing file will not be modified.'))return;
 const updated=buildUpdatedScript(await file.text(),id,name);
 const blob=new Blob([updated],{type:'text/javascript;charset=utf-8'}),url=URL.createObjectURL(blob), a=document.createElement('a');
 a.href=url;a.download='cloudscript-updated.js';document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),1000);
 log('Generated CloudScript for '+id+'. Review and upload it in PlayFab Game Manager; no live revision changed.');
});

$('generateAddon').onclick=()=>run(async()=>{
 if(!auth)throw Error('Connect to PlayFab first');
 if(!confirm('Download a configured ADD-ON only? Append it to your existing live script locally. Do not upload it as a replacement revision or append it if SS handlers already exist.'))return;
 const updated=buildUpdatedScript('',auth.id,$('setupCatalog').value.trim());
 const blob=new Blob([updated],{type:'text/javascript;charset=utf-8'}),url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download='ss-cloudscript-addon.js';document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),1000);
 log('Downloaded configured add-on only. Existing CloudScript source was not requested or sent.');
});

$('actionState').textContent='Dashboard ready. Enter your Title ID and connect or create an operator account.';
