import {readFileSync} from 'node:fs'
import {runInNewContext} from 'node:vm'
import assert from 'node:assert/strict'
const js=readFileSync('public/user-dashboard/extra-improvements.js','utf8')
const els={'di-global-unread-count':{},'di-unread-count':{},'page-dotis-hub':{style:{display:'none'}}}
let refresh,seen=[],updates=[],choices=[]
runInNewContext(js.slice(js.indexOf('function refreshGlobalNotifications'),js.indexOf('  function renderInbox'))+js.slice(js.indexOf('function causeCount'),js.indexOf('  function installWideScreen')),{
window:{addEventListener:(k,f)=>refresh=f},document:{getElementById:k=>els[k]},dotisStore:{getItem:()=>JSON.stringify(choices)},KEY:{},read:()=>seen,notificationItems:()=>updates,savedItems:()=>[]})
for(const n of [0,10,14,1,0]){
 choices=['a','b'];updates=Array.from({length:n},(_,id)=>({id}));seen=[];refresh()
 assert.equal(els['di-unread-count'].textContent,'2')
 assert.equal(els['di-global-unread-count'].textContent,String(n))
 assert.equal(els['di-global-unread-count'].hidden,!n)
 seen=updates.map(m=>m.id);refresh()
 assert.equal(els['di-unread-count'].textContent,'2')
 assert.equal(els['di-global-unread-count'].hidden,true)
}
