import assert from 'node:assert/strict';
import { spawn, execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { randomBytes } from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
const dir=mkdtempSync(tmpdir()+'/dotis-app-'), key=()=>randomBytes(32).toString('hex'), identifier=()=>'DOTIS-'+key().toUpperCase();
const password=key(),meter=key(),env={...process.env,DB:dir+'/test.sqlite',PORT:'18788',ADMIN_EMAIL:'admin@test.invalid',ADMIN_PASSWORD:password,DOTIS_METERING_KEY:meter,ALLOW_APP_SIGNUP:'no',ALLOW_TEST_USAGE:'no'};
execFileSync(process.execPath,['backend/api.mjs','init'],{env});
let server=spawn(process.execPath,['backend/api.mjs'],{env,stdio:'inherit'});
const wait=ms=>new Promise(r=>setTimeout(r,ms));
try{
 await wait(750);
 async function api(path,secret='',body={},expected=200){
   const response=await fetch('http://127.0.0.1:18788/api/'+path,{method:'POST',headers:{'content-type':'application/json',authorization:'Bearer '+secret},body:JSON.stringify(body)});
   const data=await response.json();assert.equal(response.status,expected,path+' '+JSON.stringify(data));return data;
 }
 const admin=(await api('login','',{uid:env.ADMIN_EMAIL,password})).token;
 const app=key(),ident=identifier();
 await api('app-register',app,{identifier:ident},403);
 const invite=(await api('invite',admin)).invite;
 const registered=await api('app-register',app,{identifier:ident,invite,label:'QA Windows'});
 assert.equal(registered.allowed,false);assert.equal(registered.points,0);
 assert.equal((await api('app-register',app,{identifier:ident,invite})).device,registered.device);
 await api('app-register',key(),{identifier:identifier(),invite},403);
 const session=(await api('login','',{identifier:ident})).token;
 await api('state',app,{},401);
 await api('app-status',session,{},400);
 // Exercise the real built Amplify proxy (after a local test-origin build).
 if(process.argv.includes('--proxy')){
   const proxy=(await import('../.amplify-hosting/compute/default/_ssr/ssr.mjs')).default;
   const request=(path,body,cookie='',panel='user',site='same-origin')=>proxy.fetch(new Request('http://dotis.test/api/'+path,{method:'POST',headers:{'content-type':'application/json','x-dotis-panel':panel,'sec-fetch-site':site,cookie},body:JSON.stringify(body)}),{},{});
   const handoff=(await api('app-handoff',app)).code;
   assert.equal((await request('app-exchange',{code:handoff},'','admin')).status,403);
   assert.equal((await request('app-exchange',{code:handoff},'','user','cross-site')).status,403);
   const signed=await request('app-exchange',{code:handoff});
   assert.equal(signed.status,200);assert.equal((await signed.json()).token,undefined);
   const cookie=signed.headers.get('set-cookie');assert.match(cookie,/HttpOnly/i);assert.match(cookie,/SameSite=Strict/i);
   const account=await request('state',{},cookie.split(';')[0]);
   assert.equal((await account.json()).uid,registered.uid);
   assert.equal((await request('app-exchange',{code:handoff})).status,403);
   const proof=key(),pair=(await api('app-pair-start',proof)).code;
   assert.equal((await request('app-pair-approve',{code:pair},cookie.split(';')[0])).status,200);
   assert.equal((await api('app-pair-poll',proof,{code:pair})).uid,registered.uid);
   await api('app-disconnect',proof);
   console.log('PASS: actual built proxy SSO cookie, no token disclosure, panel/origin isolation, browser pairing.');
 }
 const code=(await api('app-handoff',app)).code;
 const web=(await api('app-exchange','',{code})).token;
 assert.equal((await api('state',web)).uid,registered.uid);
 await api('app-exchange','',{code},403);
 // Existing user pairing: only authenticated user may approve, only holder
 // of native proof may poll, and the same user is returned.
 const second=key(),pair=(await api('app-pair-start',second,{label:'Second Windows'})).code;
 assert.equal((await api('app-pair-poll',second,{code:pair})).pending,true);
 await api('app-pair-approve','',{code:pair},401);
 await api('app-pair-approve',admin,{code:pair},401);
 await api('app-pair-poll',key(),{code:pair},404);
 const approved=await api('app-pair-approve',session,{code:pair});
 await api('app-pair-approve',session,{code:pair},409);
 const paired=await api('app-pair-poll',second,{code:pair});
 assert.equal(paired.device,approved.device);assert.equal(paired.uid,registered.uid);
 assert.equal((await api('state',session)).devices.filter(d=>!d.revoked).length,2);
 // no consent bypass, synthetic points, or ordinary client metering.
 const payload={device:registered.device,event:'meter-1',bytes:2000000000,points:20,occurredAt:new Date().toISOString()};
 await api('provider-usage',app,payload,401);
 await api('usage',app,{event:'x',bytes:1,points:1,sharing:true},403);
 await api('provider-usage',meter,payload,403);
 assert.equal((await api('provider-permission',meter,{device:registered.device})).enabled,false);
 assert.equal((await api('app-consent',app,{enabled:true})).allowed,true);
 assert.equal((await api('app-status',app)).sharing,false);
 await api('provider-status',meter,{device:registered.device,sharing:true});
 assert.equal((await api('app-status',app)).sharing,true);
 payload.occurredAt=new Date().toISOString();
 await api('provider-usage',meter,payload);
 assert.equal((await api('provider-usage',meter,payload)).duplicate,true);
 await api('provider-usage',meter,{...payload,points:21},409);
 assert.equal((await api('app-status',app)).points,20);
 assert.equal((await api('state',web)).trend.reduce((n,x)=>n+x.points,0),20);
 await api('consent',admin,{device:registered.device,enabled:false});
 assert.equal((await api('provider-permission',meter,{device:registered.device})).enabled,false);
 await api('app-consent',app,{enabled:true},403);
 await api('provider-usage',meter,{...payload,event:'meter-2'},403);
 assert.equal((await api('app-status',app)).sharing,false);
 await api('consent',admin,{device:registered.device,enabled:true});
 await api('app-consent',app,{enabled:false});
 assert.equal((await api('app-status',app)).allowed,false);
 // Different browser account is not silently replaced.
 const freshInvite=(await api('invite',admin)).invite,otherApp=key(),otherIdent=identifier();
 await api('app-register',otherApp,{identifier:otherIdent,invite:freshInvite});
 const otherSession=(await api('login','',{identifier:otherIdent})).token;
 const switchCode=(await api('app-handoff',app)).code;
 await api('app-exchange',otherSession,{code:switchCode},409);
 assert.notEqual((await api('state',otherSession)).uid,registered.uid);
 // Expiry, revocation, durable storage across API restart.
 const exp=(await api('app-handoff',app)).code;
 const db=new DatabaseSync(env.DB);db.exec('update app_handoffs set expires=0');db.close();
 await api('app-exchange','',{code:exp},403);
 const session2=(await api('app-exchange','',{code:(await api('app-handoff',second)).code})).token;
 await api('revoke',session,{device:paired.device});
 await api('state',session2,{},401);
 await api('app-status',second,{},401);
 await api('app-handoff',second,{},401);
 server.kill();await new Promise(r=>server.once('exit',r));server=spawn(process.execPath,['backend/api.mjs'],{env,stdio:'inherit'});await wait(750);
 assert.equal((await api('app-status',app)).points,20);
 await api('app-disconnect',app);
 await api('app-status',app,{},401);
 await api('state',web,{},401);
 assert.equal((await api('state',session)).uid,registered.uid);
 console.log('PASS: invited registration, same-account linking, SSO, replay/expiry/isolation, consent, trusted usage, duplicates, revocation, restart and disconnect.');
}finally{server.kill();await new Promise(r=>server.once('exit',r));rmSync(dir,{recursive:true,force:true});}
