import { runInNewContext } from "node:vm";
import { readFileSync } from "node:fs";
import assert from "node:assert/strict";
for (const admin of [false, true]) {
  const node = { innerHTML: "", textContent: "", value: "" };
  const window = {};
  window.parent = window;
  const context = {
    window,
    setInterval: () => {},
    location: { pathname: admin ? "/admin-dashboard/" : "/user-dashboard/", search: "" },
    URLSearchParams,
    document: { querySelector: (s) => (s === "main" ? node : {}), querySelectorAll: () => [] },
    assert,
  };
  runInNewContext(
    readFileSync("public/ui.js", "utf8").replace("else restore()", "else login()") +
      `
 assert(root.innerHTML.includes('Sign in'))
 state={uid:'DOT-review',profile:{},devices:[{device:'abc',points:2,bytes:500}],users:[{uid:'DOT-review'}],items:['campaign','charity'].map((kind,i)=>({kind,id:'id'+i,uid:'DOT-review',state:'approved',created:'2026-12-01',parent:i?null:'id1',name:'<test>'})),requests:[],allocations:[{month:'2026-11',uid:'DOT-review',item:'id0',charity:'id1',points:100}],choices:[{item:'id0'}],categories:[],audit:[]}
 scope={range:'all',metric:'allocated'}
 assert.equal(reportData().series[0][1],100)
 scope={range:'all',charity:'missing'}
 assert.equal(reportData().rows.length,0)
 scope={}
 for(tab=0;tab<tabs.length;tab++){render();assert(!root.innerHTML.includes('<test>'));assert(root.innerHTML.includes('<h1>'+tabs[tab]+'</h1>'))}
 `,
    context,
  );
}
console.log("Both roles rendered all tabs in simulated DOM");
