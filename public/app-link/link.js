(() => {
  const params = new URLSearchParams(location.hash.slice(1));
  const pair = params.get("pair"), handoff = params.get("handoff");
  // Never leave a credential in the address bar, referrer, history or logs.
  history.replaceState(null, "", location.pathname);
  const heading = document.querySelector("#heading"), status = document.querySelector("#status"),
    login = document.querySelector("#login"), approve = document.querySelector("#approve"),
    dashboard = document.querySelector("#dashboard");
  async function call(action, data = {}) {
    const response = await fetch("/api/" + action, {method:"POST", cache:"no-store",
      headers:{"content-type":"application/json","x-dotis-panel":"user"},body:JSON.stringify(data)});
    const result = await response.json();
    if (!response.ok) throw Object.assign(new Error(result.error || "Connection failed"),{status:response.status});
    return result;
  }
  function fail(message){status.textContent=message;dashboard.hidden=false;}
  async function showPair(){
    heading.textContent="Connect Windows app";
    try {
      const state = await call("state");
      if(state.admin)throw new Error("Sign in with a user account.");
      login.hidden=true;approve.hidden=false;
      status.textContent="Connect this app to your Dotis account ("+(state.profile?.email||state.uid)+")? Only approve if you just requested this connection in your Windows app.";
    } catch(e){
      if(e.status!==401){fail(e.message);return;}
      status.textContent="Sign in once to connect your existing account. You won't need to type your identifier when opening the dashboard from the linked app.";
      login.hidden=false;
    }
  }
  login.addEventListener("submit",async e=>{
    e.preventDefault();const input=document.querySelector("#identifier");const button=login.querySelector("button");
    button.disabled=true;
    try { await call("login",{identifier:input.value.trim()}); sessionStorage.setItem("dotis-auth-identifier",input.value.trim());input.value="";await showPair(); }
    catch(e){fail(e.message);}finally{button.disabled=false;}
  });
  approve.addEventListener("click",async ()=>{
    approve.disabled=true;
    try {await call("app-pair-approve",{code:pair});approve.hidden=true;status.textContent="Windows app connected. Return to the app to open your dashboard.";}
    catch(e){fail(e.message);approve.disabled=false;}
  });
  async function init(){
    if(handoff && !pair && /^[a-f0-9]{48}$/.test(handoff)){
      try{
        await call("app-exchange",{code:handoff});
        // An old manual identifier must never be displayed for a newly authenticated account.
        sessionStorage.removeItem("dotis-auth-identifier");
        location.replace("/dashboard");
      }catch(e){fail(e.message+" Return to Dotis and open your dashboard again.");}
    }else if(pair && !handoff && /^[a-f0-9]{48}$/.test(pair)){await showPair();}
    else fail("This connection link is missing or expired. Open the Dotis Windows app and try again.");
  }
  void init();
})();
