/* Final feedback pass for the Dotis user dashboard prototype. */
(function () {
  'use strict';
  const KEY = {
    recipients: 'dotis-demo-donation-recipients',
    fallback: 'dotis-user-recipient-fallback',
    contactEmail: 'dotis-user-contact-email',
    notificationPrefs: 'dotis-user-notification-prefs',
    campaigns: 'dotis-demo-campaign-applications',
    charities: 'dotis-demo-charity-applications'
  };
  const read = (key, fallback) => { try { const value = JSON.parse(dotisStore.getItem(key)); return value == null ? fallback : value; } catch (_) { return fallback; } };
  const write = (key, value) => { try { dotisStore.setItem(key, JSON.stringify(value)); return true; } catch (_) { return false; } };
  const esc = value => String(value == null ? '' : value).replace(/[&<>"']/g, ch => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[ch]));
  const toast = message => window.showToast ? window.showToast(message) : console.info(message);
  const accountEmail = () => window.MOCK && window.S && MOCK[S.key] && MOCK[S.key].user && MOCK[S.key].user.email || '';
  const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

  (window.DONATIONS||[]).forEach(d=>{
    if(d.proof && !d.proofFile){d.proofFile='assets/dotis-demo-proof-'+d.ref+'.pdf';d.proofDemo=true;}
  });

  function donationCampaign(donation) {
    const items = typeof dotisState !== 'undefined' ? dotisState?.items : [];
    const item = items?.find(record => record.id === donation.item);
    return item?.kind === 'campaign' ? item.name : '';
  }

  function matchesDonationSearch(record, query) {
    if (!query) return true;
    const donation = (window.DONATIONS || []).find(item =>
      String(item.ref).toLowerCase() === String(record.ref).toLowerCase()
    ) || record;
    return [record.ref, record.name, donation.name, donationCampaign(donation)]
      .filter(Boolean)
      .some(value => String(value).toLocaleLowerCase().includes(query));
  }
  window.matchesDonationSearch = matchesDonationSearch;

  function donationSearchQuery() {
    return (document.getElementById('donation-search')?.value || '').trim().toLocaleLowerCase();
  }

  function renderDonationHistory() {
    const host = document.getElementById('history-list');
    if (!host || !Array.isArray(window.DONATIONS)) return;
    const query = donationSearchQuery();
    const donations = DONATIONS.filter(donation => matchesDonationSearch(donation, query));
    if (!donations.length) {
      host.innerHTML = '<p class="dotis-search-empty" role="status">'+(query ? 'No donation records match your search. Try another term or clear the search.' : 'No donation records are available yet.')+'</p>';
      return;
    }
    host.innerHTML = donations.map(donation => {
      const hasFile = !!donation.proof;
      const pending = (window.PROOF_REQS || []).some(item => String(item.ref).toLowerCase() === String(donation.ref).toLowerCase() && !/complete|verified/i.test(item.status));
      const text = donation.proofDemo ? 'Illustrative proof available' : donation.proof ? 'Proof available' : 'Proof is not available yet';
      let action = '';
      if (hasFile) action = '<button class="proof-btn" type="button" data-ref="'+esc(donation.ref)+'" data-has="true" onclick="handleProofBtn(this)">View proof <span aria-hidden="true">→</span></button>';
      else if (donation.charity==="unallocated") action = '<button class="proof-btn is-disabled" type="button" disabled aria-disabled="true" title="Proof is not available for this record yet">Proof not available</button>';
      else if (pending) action = '<button class="proof-btn is-disabled" type="button" disabled aria-disabled="true">Request submitted</button>';
      else action = '<button class="proof-btn" type="button" data-ref="'+esc(donation.ref)+'" data-has="false" onclick="handleProofBtn(this)">Request proof <span aria-hidden="true">→</span></button>';
      const points = typeof window.fmt2 === 'function' ? fmt2(donation.points).replace(/\s*pts$/i, '') : Number(donation.points || 0).toFixed(2);
      const badge = donation.proof ? 'Verified' : 'Pending';
      return '<div class="proof-item"><div class="proof-ico" style="background:'+(donation.proof?'var(--green-dim)':'var(--amber-dim)')+';color:'+(donation.proof?'var(--leaf)':'var(--amber)')+'"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M22 11.08a10 10 0 11-5.93-9.14"/><polyline points="22 4 12 14.01 9 11.01"/></svg></div><div class="user-proof-main"><div class="proof-name">'+esc(donation.name)+'<span class="proof-ref">'+esc(donation.ref)+'</span></div><div class="proof-desc">'+esc(donation.date)+' · '+esc(donation.cause)+' · +'+points+' pts · '+esc(text)+'</div>'+action+'</div><span class="badge '+(donation.proof?'badge-green':'badge-amber')+'">'+badge+'</span></div>';
    }).join('');
  }
  window.renderHistory = renderDonationHistory;

  function installDonationSearch() {
    const page = document.getElementById('page-history');
    if (!page || document.getElementById('donation-search')) return;
    const host = page.querySelector('#history-list');
    const title = host?.closest('.card')?.querySelector('.card-head .card-title');
    if (!title) return;
    title.insertAdjacentHTML('afterend', '<div class="dotis-search-control dotis-donation-search"><div class="dotis-search-input"><svg class="dotis-search-icon" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><circle cx="11" cy="11" r="7"></circle><path d="m16 16 4 4"></path></svg><input id="donation-search" type="search" autocomplete="off" aria-label="Search donations and proof by reference, charity, or campaign" aria-controls="history-list req-status-list" placeholder="Reference, charity, or campaign"><button type="button" class="dotis-search-clear" aria-label="Clear donation search" hidden><span aria-hidden="true">&times;</span></button></div></div>');
    const search = document.getElementById('donation-search');
    const clear = search.parentElement.querySelector('.dotis-search-clear');
    search.addEventListener('input', () => {
      clear.hidden = !search.value;
      renderDonationHistory();
      if (typeof window.renderProofReqs === 'function') window.renderProofReqs();
    });
    clear.addEventListener('click', () => {
      search.value = '';
      clear.hidden = true;
      renderDonationHistory();
      if (typeof window.renderProofReqs === 'function') window.renderProofReqs();
      search.focus();
    });
  }

  function selectedRecipientNames() {
    const keys = read(KEY.recipients, ['charity:Animal Rescue PK']);
    if (!Array.isArray(keys)) return [];
    return keys.slice(0, 5).map(key => {
      const text = String(key), split = text.indexOf(':'), type = text.slice(0, split), id = text.slice(split + 1);
      if (type === 'charity') return (window.CHARITIES || []).find(item => item.name === id)?.name || id;
      if (type === 'campaign') return (window.CAMPAIGNS || []).find(item => item.slug === id)?.name || id;
      return '';
    }).filter(Boolean);
  }
  function syncCurrentRecipients() {
    const page = document.getElementById('page-charities');
    if (!page) return;
    const title = page.querySelector('.card:first-of-type .card-head .card-title');
    const tag = page.querySelector('.card:first-of-type .card-head .card-tag');
    const name = document.getElementById('selected-charity-name');
    const category = document.getElementById('selected-charity-category');
    const names = selectedRecipientNames();
    if (title) title.textContent = 'Current charities & campaigns';
    if (tag) tag.textContent = 'Monthly donation recipients';
    if (name) { name.textContent = names.length ? names.join(' · ') : 'No recipients selected'; name.title = names.join(', '); }
    if (category) category.textContent = names.length ? 'Equal monthly split · '+names.length+' selected' : 'Choose up to five verified recipients';
  }

  function profileEmail() {
    const verifiedEmail=dotisState?.profile?.verified?String(dotisState.profile.email||'').trim():'';
    if(verifiedEmail)return verifiedEmail;
    const id=window.MOCK?.[window.S?.key]?.user?.id;
    try {
      const raw=id ? dotisStore.getItem('dotis-recovery-demo-v1:user:account-email:'+id) : null;
      return raw === null ? accountEmail() : String(JSON.parse(raw) ?? '').trim();
    } catch (_) { return accountEmail(); }
  }
  function installProfileEmail() {
    const grid = document.querySelector('#page-profile .card .card-head .card-title');
    const contactCard = [...document.querySelectorAll('#page-profile .card')].find(card => card.querySelector('.card-title')?.textContent.trim() === 'Contact details');
    const formGrid = contactCard?.querySelector('.form-grid');
    if (!formGrid) return;
    if (!document.getElementById('contact-email')) {
      formGrid.insertAdjacentHTML('afterbegin', '<div class="form-full"><label class="fl-label" for="contact-email">Email for updates (optional)</label><input class="fl-input" id="contact-email" type="email" autocomplete="email" placeholder="you@example.com"></div>');
    }
    const box=document.getElementById('contact-email');
    if(box&&!document.getElementById('verify-mail')){
      box.insertAdjacentHTML('afterend','<div id="verify-mail"><button type="button" class="btn-ink">Verify email</button> <span class="verify-entry" hidden><input type="text" inputmode="numeric" autocomplete="one-time-code" maxlength="6" aria-label="Verification code" placeholder="6-digit code"><button type="button" class="btn-ink">Confirm</button></span><small role="status"></small></div>');
      const wrap=document.getElementById('verify-mail'), [send,confirm]=wrap.querySelectorAll('button'), entry=wrap.querySelector('span'), code=entry.querySelector('input'), status=wrap.querySelector('small');
      function reset(){
        const email=box.value.trim().toLowerCase();
        const done=!!dotisState?.profile?.verified&&String(dotisState.profile.email||'').trim().toLowerCase()===email;
        status.textContent=done?'Email verified':'';
        send.hidden=!!done;entry.hidden=true;code.value='';send.textContent='Verify email';
      }
      box.addEventListener('input',reset);
      window.addEventListener('dotis-ready',()=>{if(entry.hidden)reset()});
      queueMicrotask(reset);
      async function verify(confirming){
        const email=box.value.trim().toLowerCase();
        send.disabled=confirm.disabled=box.disabled=true;
        try{
          const result=await dotisCall(confirming?'email-confirm':'email-send',{email,code:code.value});
          if(!confirming){entry.hidden=false;status.textContent='Code sent. Expires in 10 minutes.';send.textContent='Resend code';code.focus()}
          else if(result.verified){dotisState.profile.email=email;dotisState.profile.verified=1;dotisStore.setItem(KEY.contactEmail,email);reset();window.dispatchEvent(new Event('dotis-ready'))}
          else status.textContent='Incorrect code';
        }catch(e){status.textContent=e.message}
        finally{send.disabled=confirm.disabled=box.disabled=false}
      }
      send.onclick=()=>verify(false);confirm.onclick=()=>verify(true);
    }
    if (!document.getElementById('profile-email-notifications')) {
      formGrid.insertAdjacentHTML('beforeend', '<div class="form-full dotis-email-pref"><label class="dotis-email-toggle"><input id="profile-email-notifications" type="checkbox"><span><strong>Email me account updates</strong><small id="dotis-email-help">In-app updates stay on. Add an email to enable email notifications.</small></span></label></div>');
    }
    const input = document.getElementById('contact-email'), toggle = document.getElementById('profile-email-notifications'), help = document.getElementById('dotis-email-help');
    if (input) {
      const accountId=window.MOCK?.[window.S?.key]?.user?.id || '';
      if (input.dataset.accountId !== accountId) {
        input.value=profileEmail(); input.dataset.accountId=accountId;
        input.dispatchEvent(new Event('input',{bubbles:true}));
      }
    }
    const sync = () => {
      const email = String(input?.value || '').trim().toLowerCase();
      const valid = emailPattern.test(email);
      const verified = valid && typeof dotisState !== 'undefined' && !!dotisState?.profile?.verified && String(dotisState.profile.email || '').toLowerCase() === email;
      const prefs = read(KEY.notificationPrefs, {inApp:true,email:false});
      if (toggle) { toggle.disabled = !verified; if (!verified) toggle.checked = false; else toggle.checked = !!prefs.email; }
      if (help) help.textContent = !valid ? 'In-app updates stay on. Add a valid email to enable email notifications.' : !verified ? 'Verify this email address before enabling email notifications.' : 'In-app updates remain available. Email updates can be turned off any time.';
    };
    if (input && input.dataset.dotisEmailSync !== 'true') {
      input.dataset.dotisEmailSync = 'true';
      window.addEventListener('dotis-ready', sync);
    }
    if (input && input.dataset.dotisEmailBound !== 'true') { input.dataset.dotisEmailBound = 'true'; input.addEventListener('input', sync); }
    if (toggle && toggle.dataset.dotisEmailBound !== 'true') {
      toggle.dataset.dotisEmailBound = 'true';
      toggle.addEventListener('change', () => {
        const current = read(KEY.notificationPrefs, {inApp:true,email:false});
        current.email = !!toggle.checked && emailPattern.test(String(input?.value || '').trim());
        write(KEY.notificationPrefs, current);
        toast(current.email ? 'Email updates enabled.' : 'Email updates disabled. In-app updates remain available.');
      });
    }
    sync();
    if (grid) grid.dataset.dotisProfileEmail = 'ready';
  }
  function wrapContactSave() {
    const original = window.saveContactDetails;
    if (typeof original !== 'function' || original.__feedbackWrapped) return;
    const wrapped = async function () {
      const input = document.getElementById('contact-email'), email = String(input?.value || '').trim();
      if (email && !emailPattern.test(email)) { input?.focus(); toast('Enter a valid email address or leave it blank.'); return; }
      try{await dotisCall('personal',{k:'social',v:Object.fromEntries(['instagram','x','tiktok'].map(k=>[k,document.getElementById('contact-'+k)?.value||'']))});await dotisCall('profile',{name:document.getElementById('contact-name').value.trim()||S.key,email})}catch(e){toast(e.message);return}
      const result = original.apply(this, arguments);
      try { if (email) dotisStore.setItem(KEY.contactEmail, email); else dotisStore.removeItem(KEY.contactEmail);
        const id=window.MOCK?.[window.S?.key]?.user?.id;
        if(id) dotisStore.setItem('dotis-recovery-demo-v1:user:account-email:'+id, JSON.stringify(email)); } catch (_) {}
      const toggle = document.getElementById('profile-email-notifications');
      const prefs = read(KEY.notificationPrefs, {inApp:true,email:false});
      prefs.email = !!toggle?.checked && !!email;
      write(KEY.notificationPrefs, prefs);
      return result;
    };
    wrapped.__feedbackWrapped = true;
    window.saveContactDetails = wrapped;
  }

  function renderFallbackSettings() {
    const page = document.getElementById('page-settings');
    const cols = page?.querySelector('.cols');
    if (!cols) return;
    document.querySelector('#page-charities #dotis-fallback-settings')?.remove();
    let host = document.getElementById('dotis-fallback-settings');
    if (!host) { cols.insertAdjacentHTML('beforeend', '<section class="card dotis-fallback-settings" id="dotis-fallback-settings"></section>'); host = document.getElementById('dotis-fallback-settings'); }
    const saved = read('dotis-user-recipient-fallback', {}), verified = (window.CHARITIES || []).filter(item => item.verified);
    const options = [['notify','Notify me','Ask me to choose a replacement.'],['hold','Hold my points','Keep my share on hold until I decide.'],['backup','Use my backup charity','Use only the verified charity selected below.']];
    host.innerHTML = '<div class="card-head"><span class="card-title">Fallback preference</span><span class="card-tag">Monthly allocation</span></div><div class="card-body"><p class="dotis-fallback-intro">Choose what should happen if a selected recipient becomes unavailable. Dotis will not silently redirect your share.</p><div class="dotis-fallback-options">'+options.map(([value,title,copy])=>'<label class="dotis-fallback-choice '+(saved.mode===value?'is-selected':'')+'"><input type="radio" name="dotis-profile-fallback" value="'+value+'" '+(saved.mode===value?'checked':'')+'><span><strong>'+title+'</strong><small>'+copy+'</small></span></label>').join('')+'</div><label class="dotis-backup-label" for="dotis-backup-choice">Backup charity <select id="dotis-backup-choice">'+verified.map(item=>'<option value="'+esc(item.name)+'" '+(saved.backup===item.name?'selected':'')+'>'+esc(item.name)+'</option>').join('')+'</select></label><div class="dotis-fallback-actions"><span id="dotis-fallback-status">'+(saved.mode?'Saved preference: '+esc(options.find(item=>item[0]===saved.mode)?.[1] || ''):'No preference saved yet.')+'</span><button type="button" class="btn-flare" id="dotis-save-fallback">Save preference</button></div></div>';
    host.querySelectorAll('[name="dotis-profile-fallback"]').forEach(radio => radio.addEventListener('change', () => host.querySelectorAll('.dotis-fallback-choice').forEach(card => card.classList.toggle('is-selected', card.querySelector('input')?.checked))));
    host.querySelector('#dotis-save-fallback')?.addEventListener('click', () => {
      const mode = host.querySelector('[name="dotis-profile-fallback"]:checked')?.value, backup = host.querySelector('#dotis-backup-choice')?.value || '';
      if (!mode) { toast('Choose a fallback preference first.'); return; }
      if (mode === 'backup' && !backup) { toast('Choose a verified backup charity.'); return; }
      if (!write('dotis-user-recipient-fallback', {mode,backup,updatedAt:new Date().toISOString()})) { toast('The preference could not be saved.'); return; }
      renderFallbackSettings(); toast('Fallback preference saved in Settings.');
    });
  }

  function submissionRecords() {
    const email=accountEmail(), campaigns=read(KEY.campaigns,[]), charities=read(KEY.charities,[]);
    const own=[...(Array.isArray(campaigns)?campaigns:[]).filter(item=>item.ownerEmail===email && !!email).map(item=>({type:'campaign',item})), ...(Array.isArray(charities)?charities:[]).filter(item=>item.ownerEmail===email && !!email).map(item=>({type:'charity',item}))];
    // The original dashboard list supplies the two seeded submissions.
    const seeds=(email==='member@dotis.ai'?window.MY_SUBS||[]:[]).map(item=>{
      const profile=(window.CHARITIES||[]).find(c=>c.name===item.name)||{};
      return {type:'charity',item:{...profile,...item,submitted:item.date,location:profile.loc}};
    });
    const seen=new Set();
    return [...own,...seeds].filter(({type,item})=>{const key=type+':'+String(item.id||item.name).toLowerCase();if(seen.has(key))return false;seen.add(key);return true;}).sort(({item:a},{item:b})=>(Date.parse(b.createdAt||b.submitted||b.date)||0)-(Date.parse(a.createdAt||a.submitted||a.date)||0)||a.name.localeCompare(b.name));
  }
  function submissionWebsite(value) {
    const text=String(value||'').trim();
    if (!text) return '';
    if (/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(text)) return 'mailto:'+text;
    try { const url=new URL(/^https?:\/\//i.test(text)?text:'https://'+text); return ['http:','https:'].includes(url.protocol)?url.href:''; } catch (_) { return ''; }
  }
  function openSubmissionDetails(type,id,name) {
    const item = submissionRecords().find(record => record.type===type && ((id && record.item.id===id) || record.item.name===name))?.item || {};
    const rawStatus = item.status || 'Submitted';
    const status = rawStatus.charAt(0).toUpperCase()+rawStatus.slice(1);
    const website = submissionWebsite(item.website), image = item.coverImage || item.image || '';
    let overlay = document.getElementById('dotis-profile-submission-modal');
    if (!overlay) { document.body.insertAdjacentHTML('beforeend', '<div class="dotis-user-feedback-modal" id="dotis-profile-submission-modal" role="dialog" aria-modal="true" aria-labelledby="dotis-profile-submission-title" hidden><section><header><div><span class="impact-lbl">Submission details</span><h2 id="dotis-profile-submission-title"></h2></div><button type="button" data-close-submission aria-label="Close">×</button></header><div class="dotis-user-feedback-modal-body"></div></section></div>'); overlay=document.getElementById('dotis-profile-submission-modal'); overlay.addEventListener('click',event=>{if(event.target===overlay||event.target.closest('[data-close-submission]'))overlay.hidden=true;}); }
    overlay.querySelector('h2').textContent = item.name || name || 'Submission';
    const body=overlay.querySelector('.dotis-user-feedback-modal-body');
    body.innerHTML=(image?'<img class="dotis-submission-cover" src="'+esc(image)+'" alt="Header image for '+esc(item.name||name)+'">':'')+'<div class="dotis-submission-status"><strong>Status</strong><span class="badge '+(/approved|verified/i.test(status)?'badge-green':/reject/i.test(status)?'badge-red':'badge-amber')+'">'+esc(status)+'</span></div><dl><div><dt>Submitted</dt><dd>'+esc(item.submitted||item.date||(item.createdAt ? new Date(item.createdAt).toLocaleDateString('en-US',{month:'short',day:'numeric',year:'numeric'}) : 'Date not available'))+'</dd></div><div><dt>'+(type==='charity'?'Cause':'Supporting charity')+'</dt><dd>'+esc(item.charity||item.cause||'—')+'</dd></div><div><dt>Location</dt><dd>'+esc([item.city,item.country].filter(Boolean).join(', ')||item.location||'—')+'</dd></div><div><dt>Website or contact</dt><dd>'+(website?'<a href="'+esc(website)+'" target="_blank" rel="noopener noreferrer">'+esc(item.website)+' ↗</a>':esc(item.website||item.contact||'—'))+'</dd></div></dl>'+(item.description||item.desc?'<div class="dotis-review-note"><strong>Description</strong><p>'+esc(item.description||item.desc)+'</p></div>':'')+(item.target||item.pointsTarget?'<div class="dotis-review-note"><strong>Points goal</strong><p>'+esc(item.target||item.pointsTarget)+'</p></div>':'')+(item.reviewNote?'<div class="dotis-review-note"><strong>Update from Dotis</strong><p>'+esc(item.reviewNote)+'</p></div>':'')+(item.reviewReason?'<div class="dotis-review-note"><strong>Review reason</strong><p>'+esc(item.reviewReason)+'</p></div>':'');
    overlay.hidden=false;
    overlay.querySelector('[data-close-submission]')?.focus();
  }
  function submissionRow(type,item,date,attribute){
    const state=String(item.status||'Pending').replace(/_/g,' ');
    const tone=/approved|verified/i.test(state)?'good':/reject/i.test(state)?'bad':'';
    return '<button type="button" class="dotis-submission-row" aria-label="'+esc(type+' submission: '+(item.name||'Submission')+', '+state)+'" '+attribute+'><span class="submission-kind">'+(type==='campaign'?'Campaign':'Charity')+'</span><span class="submission-state '+tone+'">'+esc(state.charAt(0).toUpperCase()+state.slice(1))+'</span><strong class="submission-name">'+esc(item.name||'Submission')+'</strong><small class="submission-date">Submitted '+esc(date)+'</small></button>';
  }
  function renderProfileSubmissions() {
    const page=document.getElementById('page-profile'),host=page?.querySelector('#dotis-profile-submissions-list');
    if(!host)return;
    const rows=submissionRecords();
    host.innerHTML=rows.length?rows.map(({type,item})=>{
      const date=item.submitted||item.date||(item.createdAt?new Date(item.createdAt).toLocaleDateString('en-US',{month:'short',day:'numeric',year:'numeric'}):'recently');
      const status=String(item.status||'Pending');
      return submissionRow(type,item,date,'data-profile-submission="'+esc(type)+'|'+esc(item.id||'')+'|'+esc(item.name||'')+'"');
    }).join(''):'<p class="dotis-no-submissions">Your submitted campaigns and charities will appear here.</p>';
  }
  function installProfileSubmissions() {
    const stack=document.querySelector('#page-profile .cols > .col-stack');
    if(!stack)return;
    if(!document.getElementById('dotis-profile-submissions')) stack.insertAdjacentHTML('beforeend','<section class="card" id="dotis-profile-submissions"><div class="card-head"><span class="card-title">My submissions</span><span class="card-tag">Review updates</span></div><div class="card-body" id="dotis-profile-submissions-list"></div></section>');
    renderProfileSubmissions();
    const host=document.getElementById('dotis-profile-submissions-list');
    if(host&&host.dataset.dotisBound!=='true'){host.dataset.dotisBound='true';host.addEventListener('click',event=>{const button=event.target.closest('[data-profile-submission]');if(!button)return;const [type,id,name]=button.dataset.profileSubmission.split('|');openSubmissionDetails(type,id,name);});}
  }
  function decorateExistingSubmissions() {
    document.querySelectorAll('#my-submissions .list-item,#my-submissions .dotis-user-charity-submission').forEach(row=>{
      row.classList.add('dotis-clickable-submission'); row.setAttribute('role','button'); row.setAttribute('tabindex','0');
      if(row.dataset.dotisBound)return; row.dataset.dotisBound='true';
      const open=()=>{const name=row.querySelector('.item-name,.proof-name')?.textContent.trim()||'Submission';const match=submissionRecords().find(record=>record.item.name===name);openSubmissionDetails(match?.type||'charity',match?.item.id||'',name);};
      row.addEventListener('click',event=>{if(event.target.closest('button,input,label,a'))return;open();});
      row.addEventListener('keydown',event=>{if((event.key==='Enter'||event.key===' ')&&!event.target.closest('button,input,label,a')){event.preventDefault();open();}});
    });
  }
  function wrapSubmissions() {
    const original=window.renderSubmissions;
    if(typeof original==='function'&&!original.__feedbackWrapped){
      const wrapped=function(){
        const host=document.getElementById('my-submissions');
        if(host){
          const rows=submissionRecords();
          host.innerHTML=rows.length?rows.map(({type,item},index)=>{
            const date=item.submitted||item.date||(item.createdAt?new Date(item.createdAt).toLocaleDateString('en-US',{month:'short',day:'numeric',year:'numeric'}):'Date not available');
            const status=String(item.status||'Pending');const label=status.charAt(0).toUpperCase()+status.slice(1);
            return submissionRow(type,item,date,'data-submission-index="'+index+'"');
          }).join(''):'<p class="dotis-no-submissions">Your submitted campaigns and charities will appear here.</p>';
          host.querySelectorAll('[data-submission-index]').forEach(button=>button.addEventListener('click',()=>{
            const row=submissionRecords()[Number(button.dataset.submissionIndex)];
            if(row)openSubmissionDetails(row.type,row.item.id||'',row.item.name);
          }));
        }
        renderProfileSubmissions();
      };
      wrapped.__feedbackWrapped=true;window.renderSubmissions=wrapped;
    }
    const originalRender=window.goPage;
    if(typeof originalRender==='function'&&!originalRender.__feedbackWrapped){
      const wrapped=function(page){const result=originalRender.apply(this,arguments);if(page==='profile'){installProfileEmail();installProfileSubmissions();renderProfileSubmissions();}if(page==='charities')syncCurrentRecipients();if(page==='settings')renderFallbackSettings();return result;};
      wrapped.__feedbackWrapped=true;window.goPage=wrapped;
    }
    ['chooseCharity','toggleCampaignRecipient'].forEach(name=>{const original=window[name];if(typeof original==='function'&&!original.__feedbackWrapped){const wrapped=function(){const result=original.apply(this,arguments);setTimeout(syncCurrentRecipients,0);return result;};wrapped.__feedbackWrapped=true;window[name]=wrapped;}});
  }

  function installStyles() {
    if(document.getElementById('dotis-feedback-final-styles'))return;
    const style=document.createElement('style');style.id='dotis-feedback-final-styles';style.textContent=`
      .user-proof-main{min-width:0;flex:1}.proof-btn.is-disabled{opacity:.55;cursor:not-allowed;pointer-events:none}.proof-item .proof-btn{margin-top:8px}.dotis-recover-link{display:block;margin:8px 0 15px;padding:0;border:0;background:transparent;color:var(--flare);font:500 14px var(--font-b);text-decoration:underline;text-underline-offset:3px;cursor:pointer}.dotis-recover-link:hover{color:var(--ink)}
      .dotis-email-pref{padding-top:2px}.dotis-email-toggle{display:flex;align-items:flex-start;gap:10px;cursor:pointer}.dotis-email-toggle input{margin-top:3px;accent-color:var(--flare)}.dotis-email-toggle span{display:grid;gap:4px}.dotis-email-toggle strong{color:var(--ink);font-size:14px}.dotis-email-toggle small{color:var(--ink-50);font-size:14px;line-height:1.5}.dotis-email-toggle input:disabled{cursor:not-allowed}
      .dotis-fallback-settings{grid-column:1/-1;margin-top:4px}.dotis-fallback-intro{margin:0 0 14px;color:var(--ink-50);font-size:14px;line-height:1.6}.dotis-fallback-options{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:10px}.dotis-fallback-choice{display:flex;gap:10px;align-items:flex-start;padding:13px;border:1px solid var(--border);border-radius:12px;background:var(--surface);cursor:pointer}.dotis-fallback-choice.is-selected{border-color:var(--flare);background:var(--flare-dim)}.dotis-fallback-choice input{margin-top:3px;accent-color:var(--flare)}.dotis-fallback-choice span{display:grid;gap:4px}.dotis-fallback-choice strong{font-size:14px;color:var(--ink)}.dotis-fallback-choice small{font-size:14px;line-height:1.45;color:var(--ink-50)}.dotis-backup-label{display:grid;gap:7px;max-width:430px;margin-top:14px;color:var(--ink-70);font-size:14px}.dotis-backup-label select{height:40px;padding:0 10px;border:1px solid var(--border-mid);border-radius:9px;background:var(--surface);color:var(--ink)}.dotis-fallback-actions{display:flex;align-items:center;justify-content:space-between;gap:12px;margin-top:15px;padding-top:13px;border-top:1px solid var(--border);color:var(--ink-50);font-size:14px}.dotis-no-submissions{color:var(--ink-50);font-size:14px;line-height:1.5}.dotis-clickable-submission{cursor:pointer}.dotis-clickable-submission:hover{background:var(--paper)}.dotis-user-feedback-modal{position:fixed;inset:0;z-index:1000;display:grid;place-items:center;padding:20px;background:rgba(16,12,10,.58)}.dotis-user-feedback-modal[hidden]{display:none!important}.dotis-user-feedback-modal>section{width:min(560px,100%);max-height:min(88vh,760px);overflow:auto;border:1px solid var(--border);border-radius:17px;background:var(--surface);color:var(--ink);box-shadow:0 24px 80px rgba(0,0,0,.3)}.dotis-user-feedback-modal header{display:flex;justify-content:space-between;align-items:flex-start;gap:16px;padding:19px 20px;border-bottom:1px solid var(--border)}.dotis-user-feedback-modal h2{margin:5px 0 0;font:600 22px/1.2 var(--font-b)}.dotis-user-feedback-modal header button{width:32px;height:32px;border:1px solid var(--border);border-radius:9px;background:transparent;color:var(--ink);font-size:21px}.dotis-user-feedback-modal-body{padding:19px 20px}.dotis-user-feedback-modal-body>p{color:var(--ink-50);font-size:14px;line-height:1.6;margin:0 0 14px}.dotis-user-feedback-modal-body dl{display:grid;gap:10px;margin:15px 0 0}.dotis-user-feedback-modal-body dl>div{display:grid;grid-template-columns:140px minmax(0,1fr);gap:10px;padding-bottom:9px;border-bottom:1px solid var(--border)}.dotis-user-feedback-modal-body dt{color:var(--ink-50);font-size:14px}.dotis-user-feedback-modal-body dd{margin:0;color:var(--ink);font-size:14px;overflow-wrap:anywhere}.dotis-user-feedback-modal-body a{color:var(--flare);text-decoration:underline}.dotis-submission-cover{display:block;width:100%;max-height:220px;object-fit:cover;border-radius:11px;margin-bottom:14px}.dotis-submission-status{display:flex;align-items:center;justify-content:space-between;gap:12px}.dotis-review-note{margin-top:14px;padding:12px;border-radius:10px;background:var(--paper)}.dotis-review-note strong{font-size:14px}.dotis-review-note p{margin:5px 0 0;color:var(--ink-70);font-size:14px;line-height:1.5}.dotis-user-feedback-modal form{display:grid;gap:9px}.dotis-user-feedback-modal form label{font-size:14px;color:var(--ink-70)}.dotis-user-feedback-modal form input{height:42px;padding:0 11px;border:1px solid var(--border-mid);border-radius:9px;background:var(--surface);color:var(--ink)}.dotis-user-feedback-modal form button{justify-self:start;margin-top:3px}.dotis-recovery-success{display:grid;gap:8px;margin-top:15px;padding:12px;border:1px solid var(--border);border-radius:11px;background:var(--paper)}.dotis-recovery-success code{overflow-wrap:anywhere;color:var(--flare);font-size:14px}.dotis-recovery-success small,.dotis-recovery-empty{font-size:14px;color:var(--ink-50);line-height:1.5}.dotis-recovery-success button{justify-self:start;padding:7px 10px;border:1px solid var(--border-mid);border-radius:8px;background:var(--surface);color:var(--ink);font-size:14px}
      .dotis-recover-link{font:500 14px var(--font-b);text-decoration:none!important;letter-spacing:0}.dotis-recover-link:hover,.dotis-recover-link:focus-visible{color:var(--flare);text-decoration:none!important}.dotis-fallback-settings .card-title,#dotis-profile-submissions .card-title{font:600 14px/1.35 var(--font-b);letter-spacing:0}.dotis-fallback-choice strong,.dotis-submission-copy strong{font-weight:600}
      @media(max-width:700px){.dotis-fallback-options{grid-template-columns:1fr}.dotis-fallback-actions{align-items:flex-start;flex-direction:column}.dotis-user-feedback-modal-body dl>div{grid-template-columns:110px minmax(0,1fr)}}`;
    document.head.appendChild(style);
  }

  function install() {
    installStyles();
    installProfileEmail();wrapContactSave();installProfileSubmissions();renderFallbackSettings();
    installDonationSearch();renderDonationHistory();syncCurrentRecipients();
    const identifierInput=document.getElementById('key-in');
    if(identifierInput&&!document.getElementById('dotis-recover-identifier')){
      const actions=document.querySelector('.dotis-login-key-actions');
      if(actions)actions.insertAdjacentHTML('beforeend','<button type="button" class="dotis-recover-link" id="dotis-recover-identifier">Forgot your identifier?</button>');
    }
    wrapSubmissions();
    const recipientHost=document.getElementById('dotis-selected-recipient-list');
    if(recipientHost&&window.MutationObserver){new MutationObserver(syncCurrentRecipients).observe(recipientHost,{childList:true,subtree:true});}
    window.addEventListener('storage',event=>{if([KEY.recipients,KEY.campaigns,KEY.charities,KEY.contactEmail].includes(event.key)){syncCurrentRecipients();renderProfileSubmissions();}});
    document.addEventListener('keydown',event=>{if(event.key==='Escape')document.querySelectorAll('.dotis-user-feedback-modal:not([hidden])').forEach(modal=>modal.hidden=true);});
    setTimeout(()=>{syncCurrentRecipients();decorateExistingSubmissions();renderProfileSubmissions();},0);
  }
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',install,{once:true});else install();
})();
