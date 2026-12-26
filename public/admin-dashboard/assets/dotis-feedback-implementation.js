/* Final admin feedback pass: compact tables, explicit actions and editable controls. */
(function () {
  'use strict';
  const KEY = {
    users: 'dotis-admin-user-statuses', audit: 'dotis-admin-audit-history',
    charityProfiles: 'dotis-demo-charity-profiles', charityApps: 'dotis-demo-charity-applications',
    campaignProfiles: 'dotis-demo-campaign-profiles', applications: 'dotis-demo-campaign-applications',
    impact: 'dotis-admin-impact-conversion', proofs: 'dotis-admin-proof-overrides', review: 'dotis-admin-review-meta',
    exceptions: 'dotis-admin-allocation-exceptions', recipients: 'dotis-demo-donation-recipients',
    inbox: 'dotis-demo-updates-inbox', pending: 'dotis-demo-pending-write'
  };
  const esc = value => String(value == null ? '' : value).replace(/[&<>"']/g, ch => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[ch]));
  const read = (key, fallback) => { try { const value=JSON.parse(dotisStore.getItem(key)); return value == null ? fallback : value; } catch (_) { return fallback; } };
  const write = (key, value) => { try { dotisStore.setItem(key, JSON.stringify(value)); return true; } catch (_) { return false; } };
  function writeTransaction(entries) {
    try {
      dotisStore.setItem(KEY.pending, JSON.stringify({id:'TX-'+Date.now().toString(36),createdAt:new Date().toISOString(),entries}));
      entries.forEach(entry => dotisStore.setItem(entry.key, JSON.stringify(entry.value)));
      dotisStore.removeItem(KEY.pending);
      return true;
    } catch (_) { return false; }
  }
  const notify = message => window.toast ? window.toast(message) : console.info(message);
  const parseDate = value => { const date=new Date(value); return Number.isFinite(date.getTime()) ? date : null; };
  const statusLabel = value => value === 'Suspended' || value === 'Blocked' ? 'Blocked' : String(value || '—');
  let userPage = 1, userPageSize = 10;
  const genericPageSize = 10;
  const paginationState = new WeakMap();

  function applyCampaignReviewCovers() {
    const seededApplicationRefs=new Set(['CA-018','CA-016','CA-014','CA-011']);
    const covers={
      'Safe Homes After Floods':'assets/flood-relief-cover.webp',
      'Meals for Every Neighbour':'assets/community-meals-cover.webp',
      'Green Paws First Shelter':'assets/animal-rescue-cover.webp',
      'School Kits for Kisumu':'assets/school-kits-cover.webp'
    };
    const applyCover=(items,map,property)=>items.forEach(item=>{
      if(!item.coverImage&&!item.image&&!item.headerImage&&map[item.name])item[property]=map[item.name];
    });
    // These named images belong only to the four imported preview applications.
    applyCover(D.campaignApplications.filter(item=>seededApplicationRefs.has(item.applicationRef||item.id)),covers,'coverImage');
    D.campaignApplications.forEach(application=>{
      const campaign=D.campaigns.find(item=>item.id===application.campaignId||item.name===application.name);
      if(campaign&&!campaign.coverImage&&!campaign.image&&!campaign.headerImage)campaign.coverImage=application.coverImage;
    });
  }

  function joinedISO(value) { const date=parseDate(value); return date ? date.toISOString().slice(0,10) : ''; }
  function primaryDevice(user) { return (Array.isArray(user.deviceList)?user.deviceList:[]).find(device=>device&&(device.name||device.ip))||{}; }
  function firstIp(user) { return (Array.isArray(user.deviceList)?user.deviceList:[]).map(device=>device&&device.ip).find(Boolean)||'—'; }
  function userConsent(user) {
    const devices=Array.isArray(user.deviceList)?user.deviceList:[];
    if(!devices.length)return 'unrecorded';
    const active=devices.filter(device=>device.consentActive===true).length;
    return active===devices.length?'yes':active===0?'no':'mixed';
  }
  function userLocation(user) { return user.geo || [user.city,user.country].filter(Boolean).join(', ') || user.country || '—'; }
  function userStatusMarkup(user) { const label=statusLabel(user.status),tone=user.status==='Suspended'||user.status==='Blocked'?'red':String(user.status||'').toLowerCase()==='active'?'green':'gray';return '<span class="di-user-state-dot is-'+tone+'" aria-label="Status: '+esc(label)+'" title="'+esc(label)+'"><i aria-hidden="true"></i>'+esc(label)+'</span>'; }
  function userConsentMarkup(consent,label) { const tone=consent==='yes'?'green':consent==='no'?'red':consent==='mixed'?'amber':'gray';return '<span class="di-user-state-dot is-'+tone+'" aria-label="Consent: '+esc(label)+'" title="'+esc(label)+'"><i aria-hidden="true"></i>'+esc(label)+'</span>'; }

  function usersPageCompact() {
    const locations=[...new Set(D.users.map(userLocation).filter(value=>value&&value!=='—'))].sort((a,b)=>a.localeCompare(b));
    const userOptions=D.users.map(user=>'<option value="'+esc(user.id)+'">'+esc(user.name)+' · '+esc(user.id)+'</option>').join('');
    const rows=D.users.map(user=>{
      const consent=userConsent(user),location=userLocation(user),blocked=user.status==='Suspended'||user.status==='Blocked',device=primaryDevice(user),ip=firstIp(user);
      const consentText=consent==='yes'?'Yes':consent==='no'?'No':consent==='mixed'?'Partial':'Not recorded';
      const publicName=user.nameVisible===true?'Shown publicly':user.nameVisible===false?'Hidden publicly':'Not set';
      return '<tr data-user-id="'+esc(user.id)+'" data-status="'+esc(String(user.status).toLowerCase())+'" data-consent="'+consent+'" data-location="'+esc(location.toLowerCase())+'" data-points="'+Number(user.points||0)+'" data-joined="'+joinedISO(user.joined)+'" data-search="'+esc((user.id+' '+user.name+' '+user.email+' '+user.charity+' '+location+' '+ip+' '+device.name).toLowerCase())+'"><td class="mono">'+esc(ip)+'</td><td class="mono">'+esc(user.id)+'</td><td>'+esc(location)+'</td><td class="mono">'+fmt(user.points)+' pts</td><td>'+esc(device.name||'—')+'</td><td>'+esc(user.joined)+'</td><td><div class="di-compact-user"><strong>'+esc(user.name)+'</strong><small>'+esc(user.email)+' · '+publicName+'</small></div></td><td>'+userStatusMarkup(user)+'</td><td>'+userConsentMarkup(consent,consentText)+'</td><td><div class="di-compact-actions">'+actionButton('eye','View user details','viewUser',[user.id])+actionButton(blocked?'userOn':'userOff',blocked?'Unblock user':'Block user','toggleUser',[user.id],blocked?'is-approve':'is-danger')+'</div></td></tr>';
    }).join('');
    const filters='<div class="di-admin-filters di-users-filters"><label>Search<input id="users-search" type="search" placeholder="Name, email, or ID" oninput="filterAdminUsers(1)"></label><label>Status<select id="users-status" onchange="filterAdminUsers(1)"><option value="">All statuses</option><option value="active">Active</option><option value="inactive">Inactive</option><option value="blocked">Blocked</option></select></label><label>Consent<select id="users-consent" onchange="filterAdminUsers(1)"><option value="">All consent</option><option value="yes">Yes</option><option value="mixed">Partial</option><option value="no">No</option><option value="unrecorded">Not recorded</option></select></label><label>Location<select id="users-location" onchange="filterAdminUsers(1)"><option value="">All locations</option>'+locations.map(value=>'<option value="'+esc(value.toLowerCase())+'">'+esc(value)+'</option>').join('')+'</select></label><label>Order by<select id="users-order" onchange="filterAdminUsers(1)"><option value="joined-desc">Newest joined</option><option value="joined-asc">Oldest joined</option><option value="score-desc">Highest impact score</option><option value="score-asc">Lowest impact score</option></select></label></div>';
    return '<div class="di-compact-admin-page di-users-page">'+pageHead('User management','Review account activity, consent, location and impact score. Block or unblock access from this list.', '<span class="role-pill">'+D.users.length+' accounts</span>')+filters+tableCard(['IP address','User ID','GEO','Impact score','Device type','Joined','Name (X)','Status','Consent','Actions'],rows,'One row shows the primary device and first recorded IP; open View user for the full device and consent history.')+'<div id="users-pagination" class="di-pagination" aria-label="User list pages"></div></div>';
  }
  function filterAdminUsers(nextPage) {
    const table=document.querySelector('.di-users-page .table-card tbody'); if(!table)return;
    if(nextPage)userPage=nextPage;
    const query=String(document.getElementById('users-search')?.value||'').trim().toLowerCase();
    const status=document.getElementById('users-status')?.value||'',consent=document.getElementById('users-consent')?.value||'',location=document.getElementById('users-location')?.value||'',order=document.getElementById('users-order')?.value||'joined-desc';
    const rows=[...table.querySelectorAll('tr[data-user-id]')].filter(row=>{
      const matchesStatus=!status||(status==='blocked'?['suspended','blocked'].includes(row.dataset.status):row.dataset.status===status);
      return (!query||row.dataset.search.includes(query))&&matchesStatus&&(!consent||row.dataset.consent===consent)&&(!location||row.dataset.location===location);
    });
    rows.sort((a,b)=>order.startsWith('score')?(Number(a.dataset.points)-Number(b.dataset.points))*(order.endsWith('desc')?-1:1):(String(a.dataset.joined).localeCompare(String(b.dataset.joined)))*(order.endsWith('desc')?-1:1));
    const all=[...table.querySelectorAll('tr[data-user-id]')];all.forEach(row=>{row.hidden=true;});
    const pageCount=Math.max(1,Math.ceil(rows.length/userPageSize));userPage=Math.min(Math.max(1,userPage),pageCount);
    rows.slice((userPage-1)*userPageSize,userPage*userPageSize).forEach(row=>{row.hidden=false;table.appendChild(row);});
    const pager=document.getElementById('users-pagination');if(!pager)return;
    const pages=pageCount>1?'<button type="button" aria-label="Previous page" data-user-page="'+(userPage-1)+'" '+(userPage<=1?'disabled':'')+'>Previous</button>'+Array.from({length:pageCount},(_,i)=>'<button type="button" data-user-page="'+(i+1)+'" class="'+(userPage===i+1?'is-current':'')+'" aria-current="'+(userPage===i+1?'page':'false')+'">'+(i+1)+'</button>').join('')+'<button type="button" aria-label="Next page" data-user-page="'+(userPage+1)+'" '+(userPage>=pageCount?'disabled':'')+'>Next</button>':'<button type="button" data-user-page="1" class="is-current" aria-current="page">1</button>';
    pager.innerHTML='<span>'+ (rows.length?((userPage-1)*userPageSize+1)+'–'+Math.min(userPage*userPageSize,rows.length):'0')+' of '+rows.length+' users</span><div>'+pages+'</div>';
  }
  function installUserPagination() {
    document.getElementById('users-pagination')?.addEventListener('click',event=>{const button=event.target.closest('[data-user-page]');if(!button||button.disabled)return;filterAdminUsers(Number(button.dataset.userPage));});
  }
  function adminListDescriptors() {
    const tables=[...document.querySelectorAll('#page-content .table-card')]
      .filter(card=>!card.closest('.di-users-page'))
      .map(card=>({container:card,rows:[...card.querySelectorAll('.table-scroll tbody tr')].filter(row=>!row.classList.contains('empty-state')&&!row.classList.contains('campaign-filter-empty')),label:'records'}));
    return tables;
  }
  function targetPaginationState(container) {
    let state=paginationState.get(container);
    if(!state){state={page:1,pageSize:genericPageSize};paginationState.set(container,state);}
    return state;
  }
  function paginationButtons(page,pageCount) {
    const visible=new Set([1,pageCount,page-1,page,page+1].filter(value=>value>=1&&value<=pageCount));
    const values=[...visible].sort((a,b)=>a-b);let previous=0;
    return values.map(value=>{const gap=value-previous>1?'<span class="di-pagination-ellipsis" aria-hidden="true">…</span>':'';previous=value;return gap+'<button type="button" data-list-page="'+value+'" '+(page===value?'class="is-current" aria-current="page"':'')+'>'+value+'</button>';}).join('');
  }
  function renderListPagination(descriptor) {
    const {container,rows,label}=descriptor,state=targetPaginationState(container);
    rows.forEach(row=>{if(row.dataset.diPageMatch==null)row.dataset.diPageMatch=String(!row.hidden);});
    const matched=rows.filter(row=>row.dataset.diPageMatch!=='false');
    const pageCount=Math.max(1,Math.ceil(matched.length/state.pageSize));state.page=Math.min(Math.max(1,state.page),pageCount);
    const start=(state.page-1)*state.pageSize,end=Math.min(start+state.pageSize,matched.length),visible=new Set(matched.slice(start,end));
    rows.forEach(row=>{row.hidden=!visible.has(row);});
    let pager=container.nextElementSibling;
    if(!pager?.classList.contains('di-pagination-generated')){pager=document.createElement('div');pager.className='di-pagination di-pagination-generated';pager.setAttribute('aria-label','List pagination');container.insertAdjacentElement('afterend',pager);}
    pager.__diPaginationTarget=container;
    pager.hidden=false;
    const pageLinks=pageCount>1?'<button type="button" data-list-page="'+Math.max(1,state.page-1)+'" aria-label="Previous page" '+(state.page<=1?'disabled':'')+'>Previous</button>'+paginationButtons(state.page,pageCount)+'<button type="button" data-list-page="'+Math.min(pageCount,state.page+1)+'" aria-label="Next page" '+(state.page>=pageCount?'disabled':'')+'>Next</button>':'<button type="button" data-list-page="1" class="is-current" aria-current="page">1</button>';
    const markup='<span>'+((matched.length?start+1:0)+'–'+end+' of '+matched.length+' '+label)+'</span><div>'+pageLinks+'</div>';
    if(pager.innerHTML!==markup)pager.innerHTML=markup;
  }
  function applyAllPagination() { adminListDescriptors().forEach(renderListPagination); }
  function filteredTableForControl(control) {
    if(control.closest('.di-users-page'))return null;
    if(control.closest('.di-contribution-filters'))return document.querySelector('.di-contribution-filters + .table-card');
    if(control.closest('.campaign-toolbar'))return document.querySelector('#campaign-overview-summary + .table-card');
    const toolbar=control.closest('.toolbar');
    return toolbar?.nextElementSibling?.matches('.table-card')?toolbar.nextElementSibling:null;
  }
  function installListPagination() {
    document.addEventListener('click',event=>{
      const button=event.target.closest('.di-pagination-generated [data-list-page]');if(!button||button.disabled)return;
      const container=button.closest('.di-pagination-generated')?.__diPaginationTarget;if(!container)return;
      const state=targetPaginationState(container);state.page=Number(button.dataset.listPage)||1;
      const descriptor=adminListDescriptors().find(item=>item.container===container);if(descriptor)renderListPagination(descriptor);
    });
    const updateFromFilter=event=>{
      const control=event.target.closest('input,select');if(!control)return;
      const card=filteredTableForControl(control);if(!card)return;
      requestAnimationFrame(()=>{
        const descriptor=adminListDescriptors().find(item=>item.container===card);if(!descriptor)return;
        descriptor.rows.forEach(row=>{row.dataset.diPageMatch=String(!row.hidden);});
        targetPaginationState(card).page=1;renderListPagination(descriptor);
      });
    };
    document.addEventListener('input',updateFromFilter);
    document.addEventListener('change',updateFromFilter);
    applyAllPagination();
  }
  function toggleBlockedUser(id) {
    const user=D.users.find(item=>item.id===id);if(!user)return;
    const next=(user.status==='Suspended'||user.status==='Blocked')?'Active':'Suspended';
    openModal(next==='Suspended'?'Block user':'Unblock user','<p class="di-modal-intro">'+esc(user.name)+' will be marked '+(next==='Suspended'?'blocked':'active')+'. Add a short reason for the audit history.</p><form id="di-feedback-user-block-form"><label class="di-required-label" for="di-user-block-reason">Reason</label><textarea id="di-user-block-reason" rows="3" minlength="5" required placeholder="Why is access changing?"></textarea><div class="modal-actions"><button type="button" class="btn" onclick="closeModal()">Cancel</button><button type="submit" class="btn '+(next==='Suspended'?'danger':'primary')+'">'+(next==='Suspended'?'Block user':'Unblock user')+'</button></div></form>');
    document.getElementById('di-feedback-user-block-form')?.addEventListener('submit',async event=>{event.preventDefault();const reason=document.getElementById('di-user-block-reason').value.trim();if(reason.length<5){notify('Add a short reason before changing access.');return;}try{await dotisCall('block',{uid:user.id,blocked:next==='Suspended'})}catch(e){notify(e.message);return}const statuses=read(KEY.users,{});statuses[user.id]=next;const audit=read(KEY.audit,[]);audit.unshift({id:'AUD-'+Date.now().toString(36),actor:'Dotis Admin',at:new Date().toISOString(),entity:user.name,label:'user account',what:next==='Suspended'?'User blocked':'User unblocked',reason,previousStatus:user.status,newStatus:next});if(!write(KEY.users,statuses)||!write(KEY.audit,audit.slice(0,300))){notify('The access change and audit entry could not be saved.');return;}if(user.status==='Active'&&D.summary)D.summary.activeUsers=Math.max(0,D.summary.activeUsers-1);else if(next==='Active'&&D.summary)D.summary.activeUsers+=1;user.status=next;closeModal();window.renderPage('users');notify(user.name+' is now '+(next==='Suspended'?'blocked':'unblocked')+'.');});
  }

  function contributionFilters() {
    const users=[...new Map(D.contributions.map(item=>[item.email,{email:item.email,name:item.user}])).values()].sort((a,b)=>a.name.localeCompare(b.name));
    const charities=[...new Set(D.contributions.map(item=>item.charity))].sort((a,b)=>a.localeCompare(b));
    const campaigns=[...new Set(D.contributions.map(item=>item.campaign).filter(value=>value&&value!=='—'))].sort((a,b)=>a.localeCompare(b));
    return '<div class="di-admin-filters di-contribution-filters"><label>Search<input id="contribution-search" type="search" placeholder="Reference, user or recipient" oninput="filterAdminContributions()"></label><label>User<select id="contribution-user-filter" onchange="filterAdminContributions()"><option value="">All users</option>'+users.map(item=>'<option value="'+esc(item.email)+'">'+esc(item.name)+'</option>').join('')+'</select></label><label>Charity<select id="contribution-charity-filter" onchange="filterAdminContributions()"><option value="">All charities</option>'+charities.map(item=>'<option value="'+esc(item)+'">'+esc(item)+'</option>').join('')+'</select></label><label>Campaign<select id="contribution-campaign-filter" onchange="filterAdminContributions()"><option value="">All campaigns</option>'+campaigns.map(item=>'<option value="'+esc(item)+'">'+esc(item)+'</option>').join('')+'</select></label><div class="di-admin-filter-group"><span class="di-filter-group-title">Date range</span><div class="di-date-pair"><input id="contribution-date-from" type="date" aria-label="From date" onchange="filterAdminContributions()"><input id="contribution-date-to" type="date" aria-label="To date" onchange="filterAdminContributions()"></div></div><label>Status<select id="contribution-status-filter" onchange="filterAdminContributions()"><option value="">All statuses</option><option value="recorded">Recorded</option><option value="awaiting proof">Awaiting proof</option><option value="under review">Under review</option><option value="flagged">Flagged</option></select></label></div>';
  }
  function contributionsPageCompact() {
    const rows=D.contributions.map(record=>{
      const date=joinedISO(record.date),status=String(record.status||'').toLowerCase(),conversion=impactConfig(),converted=(Number(record.points)||0)*conversion.rate,user=D.users.find(item=>item.email===record.email),device=primaryDevice(user||{}),ip=user?firstIp(user):'—',location=user?userLocation(user):'—',identity=(user?.id||'—')+' · '+ip+' · '+location;
      return '<tr data-contribution-ref="'+esc(record.ref)+'" data-status="'+esc(status)+'" data-user="'+esc(record.email)+'" data-charity="'+esc(record.charity)+'" data-campaign="'+esc(record.campaign||'')+'" data-date="'+date+'" data-search="'+esc((record.ref+' '+record.user+' '+record.email+' '+identity+' '+record.charity+' '+record.campaign).toLowerCase())+'" '+recordRowAttrs('contribution',record.ref,'contribution record '+record.ref)+'><td class="mono">'+esc(record.ref)+'</td><td><div class="di-compact-user"><strong>'+esc(record.user)+'</strong><small>'+esc(record.email)+'</small></div></td><td>'+esc(user?.id||'—')+'<small class="di-cell-sub">'+esc(ip)+'</small></td><td>'+esc(device.name||'—')+'<small class="di-cell-sub">'+esc(location)+'</small></td><td><strong>'+esc(record.charity)+'</strong><small class="di-cell-sub">'+esc(record.campaign==='—'?'No campaign':record.campaign)+'</small></td><td class="mono">'+fmt(record.points)+' pts<small class="di-cell-sub">≈ '+converted.toFixed(2)+' '+esc(conversion.currency)+'</small></td><td>'+esc(record.date)+'</td><td><select class="status-select" aria-label="Update status for '+esc(record.ref)+'" onchange="setContributionStatus(\''+esc(record.ref)+'\',this.value);this.closest(\'tr\').dataset.status=this.value.toLowerCase()">'+['Recorded','Awaiting proof','Under review','Flagged'].map(value=>'<option '+(value===record.status?'selected':'')+'>'+value+'</option>').join('')+'</select></td><td>'+(record.proof?'<span class="badge green">Proof attached</span>':'<span class="badge amber">No proof</span>')+'</td></tr>';
    }).join('');
    return '<div class="di-compact-admin-page">'+pageHead('Contributions & impact','Each record links a user ID and account IP to its charity or campaign, with status and proof.', '<button class="btn" onclick="exportContributions()">'+icons.download+' Export CSV</button>')+contributionFilters()+tableCard(['Reference','User','User ID / IP','Device / location','Charity / campaign','Impact score','Date','Status','Proof'],rows,D.contributions.length+' contribution records · Current conversion: '+impactConfig().rate+' '+impactConfig().currency+' per point.')+'</div>';
  }
  function filterAdminContributions() {
    const rows=document.querySelectorAll('.di-contribution-filters + .table-card tbody tr[data-contribution-ref]');if(!rows.length)return;
    const query=String(document.getElementById('contribution-search')?.value||'').trim().toLowerCase(),user=document.getElementById('contribution-user-filter')?.value||'',charity=document.getElementById('contribution-charity-filter')?.value||'',campaign=document.getElementById('contribution-campaign-filter')?.value||'',from=document.getElementById('contribution-date-from')?.value||'',to=document.getElementById('contribution-date-to')?.value||'',status=document.getElementById('contribution-status-filter')?.value||'';
    rows.forEach(row=>{const ok=(!query||row.dataset.search.includes(query))&&(!user||row.dataset.user===user)&&(!charity||row.dataset.charity===charity)&&(!campaign||row.dataset.campaign===campaign)&&(!from||row.dataset.date>=from)&&(!to||row.dataset.date<=to)&&(!status||row.dataset.status===status);row.hidden=!ok;});
  }

  function compactCampaignsPage() {
    const charities=[...new Set(D.campaigns.map(item=>item.charity))].sort((a,b)=>a.localeCompare(b));
    const rows=D.campaigns.map(campaign=>{const progress=campaign.target?Math.min(100,Math.round(campaign.raised/campaign.target*100)):0,conversion=impactConfig(),converted=(Number(campaign.raised)||0)*conversion.rate,verified=D.charities.some(item=>item.name===campaign.charity&&item.status==='Verified'),shareable=campaign.status==='Active'&&verified,shareAction=shareable?'<button type="button" class="icon-btn action-icon" title="Share approved campaign" aria-label="Share approved campaign" onclick="shareAdminCampaignLink(\''+esc(campaign.id)+'\')"><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="18" cy="5" r="3"/><circle cx="6" cy="12" r="3"/><circle cx="18" cy="19" r="3"/><path d="m8.7 10.7 6.6-4.4M8.7 13.3l6.6 4.4"/></svg></button>':'',search=(campaign.id+' '+campaign.name+' '+campaign.charity+' '+campaign.status).toLowerCase();return '<tr '+recordRowAttrs('campaign',campaign.id,'campaign report for '+campaign.name)+' data-campaign-id="'+esc(campaign.id)+'" data-status="'+esc(String(campaign.status).toLowerCase())+'" data-charity="'+esc(campaign.charity.toLowerCase())+'" data-start="'+esc(campaign.start)+'" data-search="'+esc(search)+'"><td><strong>'+esc(campaign.name)+'</strong><small class="di-cell-sub">'+esc(campaign.id)+' · '+esc(campaign.start)+' · '+fmt(campaign.participants)+' supporters</small></td><td>'+esc(campaign.charity)+'</td><td><strong>'+fmt(campaign.raised)+' / '+fmt(campaign.target)+' pts</strong><small class="di-cell-sub">'+progress+'% of target · ≈ '+converted.toFixed(2)+' '+esc(conversion.currency)+'</small></td><td>'+badge(campaign.status)+'</td><td><div class="td-actions">'+actionButton('chart','Open campaign report','openCampaignReport',[campaign.id])+actionButton('edit','Edit campaign','editEntity',['campaign',campaign.id])+(campaign.status==='Active'?actionButton('pause','Pause campaign','toggleCampaign',[campaign.id]):campaign.status==='Paused'?actionButton('play','Resume campaign','toggleCampaign',[campaign.id],'is-approve'):'')+(campaign.status!=='Pending'&&campaign.status!=='Rejected'?actionButton('reject','Reject campaign','rejectCampaign',[campaign.id],'is-danger'):'')+shareAction+'</div></td></tr>';}).join('');
    const controls='<label class="searchbox">'+icons.search+'<input id="campaign-search" type="search" placeholder="Search campaigns..." oninput="filterCampaignOverview()"></label><select id="campaign-status-filter" class="filter-select" aria-label="Filter campaigns by status" onchange="filterCampaignOverview()"><option value="">All statuses</option><option value="active">Running</option><option value="paused">Paused</option><option value="pending">Pending</option><option value="completed">Completed</option></select><select id="campaign-charity-filter" class="filter-select" aria-label="Filter by charity" onchange="filterCampaignOverview()"><option value="">All charities</option>'+charities.map(value=>'<option value="'+esc(value.toLowerCase())+'">'+esc(value)+'</option>').join('')+'</select><select id="campaign-time-filter" class="filter-select" aria-label="Filter by timeframe" onchange="filterCampaignOverview()"><option value="all">All time</option><option value="month">This month</option><option value="30d">Last 30 days</option><option value="90d">Last 90 days</option><option value="year">This year</option></select><select id="campaign-sort-filter" class="filter-select" aria-label="Sort campaigns" onchange="filterCampaignOverview()"><option value="newest">Newest first</option><option value="points">Most points</option><option value="participants">Most participants</option></select>';
    return '<div class="di-compact-admin-page">'+pageHead('Campaign overview','Track campaign participation, points raised, approval status and linked charity.',exportAction('Export CSV','exportCampaignOverviewCsv')+'<button class="btn accent" onclick="editEntity(\'campaign\',\'new\')">'+icons.plus+' Create campaign</button>')+'<div class="toolbar campaign-toolbar">'+controls+'</div><div class="campaign-overview-summary" id="campaign-overview-summary" aria-live="polite"></div>'+tableCard(['Campaign','Charity','Impact progress','Status','Actions'],rows,'Open a campaign report for participants, updates and linked contribution records.')+'</div>';
  }

  function compactCharitiesPage() {
    const rows=D.charities.map(charity=>'<tr data-charity-id="'+esc(charity.id)+'" data-status="'+esc(String(charity.status).toLowerCase())+'" data-search="'+esc((charity.id+' '+charity.name+' '+charity.cause+' '+charity.country+' '+charity.city).toLowerCase())+'" '+recordRowAttrs('charity',charity.id,'charity record for '+charity.name)+'><td><strong>'+esc(charity.name)+'</strong><small class="di-cell-sub">'+esc(charity.cause)+' · '+esc([charity.city,charity.country].filter(Boolean).join(', '))+'</small></td><td>'+esc(charity.contact||'—')+'</td><td>'+((()=>{const link=safeAdminHref(charity.website);return link?'<a class="di-admin-external" href="'+esc(link)+'" target="_blank" rel="noopener noreferrer">'+esc(charity.website)+' ↗</a>':esc(charity.website||'—')})())+'</td><td>'+esc(charity.impact||'—')+'</td><td><select class="di-verification-select" aria-label="Change verification status for '+esc(charity.name)+'" onchange="updateCharityVerification(\''+esc(charity.id)+'\',this.value)">'+['Verified','Under review','Rejected','Archived'].map(status=>'<option '+(status===charity.status?'selected':'')+'>'+status+'</option>').join('')+'</select></td><td><div class="td-actions">'+actionButton('eye','View charity','viewCharity',[charity.id])+actionButton('edit','Edit charity','editEntity',['charity',charity.id])+(charity.status==='Verified'?actionButton('reject','Reject verified charity','updateCharityVerification',[charity.id,'Rejected'],'is-danger'):'')+'</div></td></tr>').join('');
    return '<div class="di-compact-admin-page">'+pageHead('Charities','Review profiles and update verification whenever new evidence is needed.', '<button class="btn-rise-dark charity-add-btn" onclick="editEntity(\'charity\',\'new\')">'+icons.plus+' Add charity</button>')+toolbar('<select class="filter-select" onchange="filterTable(this)"><option value="">All statuses</option><option value="verified">Verified</option><option value="under review">Under review</option><option value="rejected">Rejected</option><option value="archived">Archived</option></select>')+tableCard(['Charity','Contact','Website','Impact','Verification','Actions'],rows,'Use the verification control at any time to set Verified, Under review, Rejected or Archived.')+'</div>';
  }
  function safeAdminHref(value) {
    const text=String(value||'').trim();if(!text)return '';
    if(/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(text))return 'mailto:'+text;
    try{const url=new URL(/^https?:\/\//i.test(text)?text:'https://'+text);return ['http:','https:'].includes(url.protocol)?url.href:'';}catch(_){return '';}
  }
  function updateCharityVerification(id,status) {
    const charity=D.charities.find(item=>item.id===id);if(!charity)return;
    const previousStatus=charity.status,row=[...document.querySelectorAll('tr[data-charity-id]')].find(item=>item.dataset.charityId===String(id)),select=row?.querySelector('.di-verification-select');
    if(status===previousStatus)return;
    if(select)select.value=previousStatus;
    const linked=D.campaigns.filter(item=>item.charity===charity.name),active=linked.filter(item=>item.status==='Active'),campaignNames=new Set(linked.map(item=>item.name));
    const affected=new Set(D.users.filter(user=>user.charity===charity.name||D.contributions.some(record=>record.email===user.email&&(record.charity===charity.name||campaignNames.has(record.campaign)))).map(user=>user.id));
    const recipients=read(KEY.recipients,[]),recipientKeys=['charity:'+charity.name,...active.map(item=>'campaign:'+(item.slug||String(item.name).toLowerCase().trim().replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/,'')))],upcoming=recipientKeys.filter(key=>recipients.includes(key)).length;
    const impact='<div class="di-impact-preview"><div class="di-impact-head"><span class="di-eyebrow">Impact before decision</span><span class="di-impact-action">'+esc(status)+'</span></div><h3>Change '+esc(charity.name)+' verification to '+esc(status)+'</h3><p>Review connected activity before saving this change.</p><div class="di-impact-stats"><div><strong>'+linked.length+'</strong><span>Linked campaigns</span></div><div><strong>'+affected.size+'</strong><span>Affected users</span></div><div><strong>'+upcoming+'</strong><span>Upcoming allocations</span></div></div>'+(linked.length?'<div class="di-impact-linked"><span>Linked campaigns</span><div>'+linked.map(item=>'<span>'+esc(item.name)+(item.status==='Active'&&status!=='Verified'?' · will pause':'')+'</span>').join('')+'</div></div>':'')+'<p class="di-modal-intro">'+(status==='Verified'?'Verification will be updated. Previously paused campaigns will stay paused until an admin resumes them.':active.length+' active linked campaign'+(active.length===1?'':'s')+' will pause. No points will be reassigned automatically.')+'</p></div>';
    openModal('Review verification change',impact+'<form id="di-charity-verification-form"><label class="di-required-label" for="di-charity-verification-reason">Reason for this change</label><textarea id="di-charity-verification-reason" rows="3" required minlength="5" placeholder="For example, new verification evidence received or requested."></textarea><div class="modal-actions"><button type="button" class="btn" onclick="closeModal()">Cancel</button><button type="submit" class="btn primary">Confirm status change</button></div></form>');
    document.getElementById('di-charity-verification-form')?.addEventListener('submit',async event=>{
      event.preventDefault();const reason=document.getElementById('di-charity-verification-reason')?.value.trim()||'';
      if(reason.length<5){notify('Add a reason before changing verification status.');document.getElementById('di-charity-verification-reason')?.focus();return;}
      let lifecycleResult={};try{lifecycleResult=await dotisCall('lifecycle',{id,action:status,reason})}catch(e){notify(e.message);return}
      if(lifecycleResult.id&&lifecycleResult.id!==id){
        const application=D.charitySubmissions.find(item=>item.id===id||item.name===charity.name);
        charity.id=lifecycleResult.id;
        if(application){application.id=lifecycleResult.id;application.charityId=lifecycleResult.id;application.applicationRef=lifecycleResult.applicationRef||application.applicationRef||id;}
      }
      const now=new Date().toISOString(),verified=status==='Verified',applicationStatus=verified?'Approved':status==='Rejected'?'Rejected':status==='Archived'?'Archived':'In Review';
      const profiles=read(KEY.charityProfiles,[]).filter(item=>item.name!==charity.name);
      profiles.unshift({name:charity.name,cause:charity.cause||'Other',country:charity.country||'',city:charity.city||'',lat:Number(charity.lat)||null,lon:Number(charity.lon)||null,website:charity.website||'',image:charity.image||charity.coverImage||'',verified,status});
      const apps=read(KEY.charityApps,[]),review=read(KEY.review,{}),submissions=D.charitySubmissions.filter(item=>item.charityId===id||item.name===charity.name);
      submissions.forEach(item=>{
        const history=[...(item.statusHistory||[]),{status:applicationStatus,at:now,actor:'Dotis Admin',reason}];
        let stored=apps.find(row=>row.id===item.id);if(!stored){stored=Object.assign({},item);apps.unshift(stored);}Object.assign(stored,{status:applicationStatus,reviewReason:reason,updatedAt:now,statusHistory:history});
        review['charity:'+item.id]={status:applicationStatus,note:item.reviewNote||'',reason,history};
      });
      const campaignsToPause=status==='Verified'?[]:active,campaignProfiles=read(KEY.campaignProfiles,[]).filter(row=>!campaignsToPause.some(item=>row.name===item.name));
      campaignsToPause.forEach(item=>campaignProfiles.unshift({id:item.id,name:item.name,charity:item.charity,status:'paused',participants:Number(item.participants)||0,pointsRaised:Number(item.raised)||0,pointsTarget:Number(item.target)||0,slug:item.slug||String(item.name).toLowerCase().trim().replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/,''),description:item.description||'',city:item.city||'',country:item.country||'',coverImage:item.coverImage||'',campaignBy:item.organizer||'',ownCampaign:!!item.ownCampaign}));
      const audit=read(KEY.audit,[]);audit.unshift({id:'AUD-'+Date.now().toString(36),actor:'Dotis Admin',at:now,entity:charity.name,label:'charity verification',what:'Verification status changed',reason,previousStatus,newStatus:status});
      campaignsToPause.forEach(item=>audit.unshift({id:'AUD-'+Date.now().toString(36)+'-'+audit.length,actor:'Dotis Admin',at:now,entity:item.name,label:'campaign',what:'Paused after supporting charity verification changed',reason:'Supporting charity '+charity.name+' is '+status.toLowerCase(),previousStatus:'Active',newStatus:'Paused'}));
      const exceptions=read(KEY.exceptions,[]),selected=read(KEY.recipients,[]),affectedRecipients=status==='Verified'?[]:recipientKeys.filter(key=>selected.includes(key));
      affectedRecipients.forEach((key,index)=>{if(exceptions.some(row=>row.recipientKey===key&&!row.resolved))return;const item=key.startsWith('campaign:')?active.find(campaign=>'campaign:'+(campaign.slug||String(campaign.name).toLowerCase().trim().replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/,''))===key):charity;exceptions.unshift({id:'EXC-'+Date.now().toString(36).toUpperCase()+'-'+index,recipientKey:key,recipient:item?.name||charity.name,recipientType:key.startsWith('campaign:')?'campaign':'charity',user:'Current member',userId:'Current browser account',reason:'Supporting charity verification changed to '+status,status:'Needs user choice',createdAt:now,resolved:false});});
      const inboxValue=read(KEY.inbox,[]),inbox=Array.isArray(inboxValue)?inboxValue:[];inbox.unshift({id:'charity-status-'+id+'-'+Date.now().toString(36),type:'UPDATE',title:'Charity verification updated: '+charity.name,source:charity.name,date:now,copy:reason});
      const transaction=[{key:KEY.charityProfiles,value:profiles},{key:KEY.charityApps,value:apps},{key:KEY.review,value:review},{key:KEY.campaignProfiles,value:campaignProfiles},{key:KEY.audit,value:audit.slice(0,300)},{key:KEY.exceptions,value:exceptions},{key:KEY.inbox,value:inbox}];
      if(!writeTransaction(transaction)){notify('The verification change and linked records could not be saved. Keep this page open and retry.');return;}
      charity.status=status;charity.verified=verified;
      submissions.forEach(item=>{item.status=applicationStatus;item.reviewReason=reason;item.updatedAt=now;item.statusHistory=review['charity:'+item.id].history;});
      campaignsToPause.forEach(item=>item.status='Paused');
      if(D.summary){if(previousStatus==='Verified'&&!verified)D.summary.verifiedCharities=Math.max(0,D.summary.verifiedCharities-1);else if(previousStatus!=='Verified'&&verified)D.summary.verifiedCharities+=1;}
      closeModal();window.renderPage('charities');notify(charity.name+' marked '+status.toLowerCase()+'.');
    });
  }

  function impactConfig() { const current=read(KEY.impact,{rate:1,currency:'USD'});return {rate:Number(current.rate)||1,currency:current.currency||'USD'}; }
  function settingsPageEditable() {
    const original=window.__dotisOriginalSettingsPage;
    const html=original?original.apply(this,arguments):'';
    const config=impactConfig();
    const old='<div class="setting-row"><div><strong>Impact conversion</strong><span>One Dotis Point equals one unit of year-end donation value.</span></div><span class="badge green">1:1 enabled</span></div>';
    const replacement='<div class="setting-row di-impact-conversion-row"><div><strong>Impact conversion</strong><span>Set the donation value credited for each Dotis Point.</span></div><div class="di-impact-controls"><label>Value per point <input id="impact-conversion-rate" type="number" min="0.0001" max="1000" step="0.01" value="'+esc(config.rate)+'"></label><label>Currency <select id="impact-conversion-currency">'+['USD','EUR','GBP','PKR','AUD','CAD'].map(currency=>'<option '+(config.currency===currency?'selected':'')+'>'+currency+'</option>').join('')+'</select></label><button type="button" class="btn small" onclick="saveImpactConversion()">Save conversion</button><span id="impact-conversion-summary" class="badge green">'+esc(config.rate)+' '+esc(config.currency)+' per point</span></div></div>';
    return old&&html.includes(old)?html.replace(old,replacement):html;
  }
  async function saveImpactConversion() {
    const rate=Number(document.getElementById('impact-conversion-rate')?.value),currency=document.getElementById('impact-conversion-currency')?.value||'USD';
    if(!Number.isFinite(rate)||rate<=0||rate>1000){notify('Enter a conversion value greater than 0 and no more than 1,000.');return;}
    try{await dotisCall('settings',{k:'impact',v:{rate,currency}})}catch(e){notify(e.message);return}
    const previous=impactConfig(),now=new Date().toISOString(),auditValue=read(KEY.audit,[]),audit=Array.isArray(auditValue)?auditValue:[];
    audit.unshift({id:'AUD-'+Date.now().toString(36),actor:'Dotis Admin',at:now,entity:'Platform settings',label:'impact conversion',what:'Impact conversion updated',reason:'Changed from '+previous.rate+' '+previous.currency+' to '+rate+' '+currency+' per point.',previousRate:previous.rate,previousCurrency:previous.currency,newRate:rate,newCurrency:currency});
    if(!writeTransaction([{key:KEY.impact,value:{rate,currency,updatedAt:now}},{key:KEY.audit,value:audit.slice(0,300)}])){notify('The conversion setting and audit entry could not be saved.');return;}
    const summary=document.getElementById('impact-conversion-summary');if(summary)summary.textContent=rate+' '+currency+' per point';
    if(typeof currentPage!=='undefined'&&['contributions','campaigns','settings'].includes(currentPage))window.renderPage(currentPage);
    notify('Impact conversion saved.');
  }

  function proofOverrides() { const values=read(KEY.proofs,{});return values&&typeof values==='object'&&!Array.isArray(values)?values:{}; }
  function applyProofOverrides() { const values=proofOverrides();D.contributions.forEach(record=>{const saved=values[record.ref];if(!saved)return;if(saved.revoked){record.proof='';delete record.proofUrl;delete record.proofUpdatedAt;record.status='Awaiting proof';D.proofRequests.filter(request=>request.ref===record.ref).forEach(request=>request.status='Pending');return;}record.proof=saved.name;record.proofUrl=saved.data;record.proofUpdatedAt=saved.updatedAt;D.proofRequests.filter(request=>request.ref===record.ref).forEach(request=>request.status='Completed');}); }
  function proofTableMarkup(headers,rows,foot='') {
    const markup=tableCard(headers,rows,foot);
    return markup.replace(/^<div class="table-card">/,'').replace(/<\/div>$/,'');
  }
  function compactProofsPage() {
    const requestRows=D.proofRequests.map(request=>'<tr '+recordRowAttrs('proof-request',request.id,'proof request '+request.id)+'><td class="mono">'+esc(request.id)+'</td><td class="mono">'+esc(request.ref)+'</td><td>'+esc(request.user)+'</td><td>'+esc(request.charity)+'</td><td>'+esc(request.requested)+'</td><td>'+badge(request.status)+'</td><td><div class="di-proof-actions">'+actionButton('upload','Add or replace proof','openProofUpload',[request.ref])+( /complete/i.test(request.status)?'':actionButton('check','Mark request complete','completeProof',[request.id],'is-approve'))+'</div></td></tr>').join('');
    const evidence=D.contributions.filter(record=>record.proof);
    const proofs=evidence.map(record=>'<tr '+recordRowAttrs('contribution',record.ref,'contribution record '+record.ref)+'><td class="mono">'+esc(record.ref)+'</td><td><strong>'+esc(record.charity)+'</strong><small class="di-cell-sub">'+esc(record.campaign==='—'?'No campaign':record.campaign)+'</small></td><td class="di-proof-filename">'+(record.proofUrl?'<a href="'+esc(record.proofUrl)+'" target="_blank" rel="noopener noreferrer">'+esc(record.proof)+' ↗</a>':esc(record.proof))+'</td><td>'+esc(record.proofUpdatedAt||record.date)+'</td><td><span class="badge green">Attached</span></td><td><div class="di-proof-actions">'+actionButton('upload','Replace proof','openProofUpload',[record.ref])+actionButton('trash','Revoke proof','revokeProof',[record.ref],'is-danger')+'</div></td></tr>').join('');
    const requestCard='<section class="card di-proof-panel"><div class="card-head"><span class="card-title">Proof requests</span><span class="card-tag di-proof-count">'+D.proofRequests.filter(item=>!(/complete/i.test(item.status))).length+' open</span></div>'+proofTableMarkup(['Request','Contribution','User','Charity','Requested','Status','Action'],requestRows,'Add or replace evidence from the request row.')+'</section>';
    const evidenceCard='<section class="card di-proof-panel di-proof-records-card"><div class="card-head"><span class="card-title">Uploaded evidence</span><span class="card-tag di-proof-count">'+evidence.length.toLocaleString()+' '+(evidence.length===1?'file':'files')+'</span></div>'+proofTableMarkup(['Contribution','Charity / campaign','Proof file','Updated','Status','Actions'],proofs,'Change or revoke any attached proof, including completed records.')+'</section>';
    return '<div class="di-compact-admin-page di-proof-page">'+pageHead('Proof & transparency','Manage evidence attached to contributions. Completed proof can still be replaced or revoked.','<span class="badge amber">'+D.proofRequests.filter(item=>!(/complete/i.test(item.status))).length+' open requests</span>')+requestCard+evidenceCard+'</div>';
  }
  function openProofUpload(ref) {
    const record=D.contributions.find(item=>item.ref===ref);if(!record)return;
    const current=record.proof?'<div class="di-current-proof"><strong>Current file</strong><span>'+esc(record.proof)+'</span>'+(record.proofUrl?'<a href="'+esc(record.proofUrl)+'" target="_blank" rel="noopener noreferrer">View current proof ↗</a>':'')+'</div>':'';
    openModal((record.proof?'Change proof · ':'Attach proof · ')+ref,'<p class="di-modal-intro">'+esc(record.charity)+' · '+esc(record.user)+' · '+fmt(record.points)+' Dotis Points</p>'+current+'<label class="file-upload" for="proof-file-input"><span class="file-upload-icon">'+(icons.upload||'<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M12 16V3m-6 6 6-6 6 6M4 15v6h16v-6"/></svg>')+'</span><span class="file-upload-copy"><strong>'+(record.proof?'Choose replacement proof':'Choose proof file')+'</strong><small>PDF, JPG or PNG · up to 1.5 MB per file</small></span><span class="file-upload-action">Browse</span><input id="proof-file-input" type="file" accept="image/*,.pdf" aria-label="Choose proof file"></label><div class="modal-actions"><button type="button" class="btn" onclick="closeModal()">Cancel</button></div>');
    document.getElementById('proof-file-input')?.addEventListener('change',function(){uploadProof(ref,this);});
  }
  function uploadProof(ref,input) {
    const file=input?.files?.[0];if(!file)return;
    if(!(/^image\/(png|jpeg|webp)$/i.test(file.type)||file.type==='application/pdf')){notify('Choose a PDF, JPG, PNG or WebP file.');input.value='';return;}
    if(file.size>1.5*1024*1024){notify('Choose a proof file under 1.5 MB.');input.value='';return;}
    const record=D.contributions.find(item=>item.ref===ref);if(!record)return;
    const reader=new FileReader();reader.onerror=()=>notify('That proof file could not be read.');reader.onload=async ()=>{
      try{await dotisCall('proof',{month:record.month,charity:dotisRows.find(r=>r.ref===ref).charity,pdf:reader.result.split(',')[1]})}catch(e){notify(e.message);return}
      const values=proofOverrides(),previous=record.proof,now=new Date().toISOString(),updatedAt=new Date(now).toLocaleDateString('en-US',{month:'short',day:'numeric',year:'numeric'}),auditValue=read(KEY.audit,[]),audit=Array.isArray(auditValue)?auditValue:[];
      values[ref]={name:file.name,data:String(reader.result||''),updatedAt};
      audit.unshift({id:'AUD-'+Date.now().toString(36),actor:'Dotis Admin',at:now,entity:ref,label:'contribution proof',what:previous?'Proof replaced':'Proof attached',reason:file.name});
      if(JSON.stringify(values).length>3.5*1024*1024||!writeTransaction([{key:KEY.proofs,value:values},{key:KEY.audit,value:audit.slice(0,300)}])){notify('Browser storage is full. Revoke an older proof or use a smaller file.');return;}
      record.proof=file.name;record.proofUrl=String(reader.result||'');record.proofUpdatedAt=values[ref].updatedAt;
      D.proofRequests.filter(request=>request.ref===ref).forEach(request=>request.status='Completed');
      closeModal();window.renderPage('proofs');notify('Proof attached to '+ref+'.');
    };reader.readAsDataURL(file);
  }
  async function revokeProof(ref) {
    const record=D.contributions.find(item=>item.ref===ref);if(!record||!record.proof)return;
    if(!confirm('Revoke the attached proof for '+ref+'? The record will return to Awaiting proof.'))return;
    try{await dotisCall('proof',{month:record.month,charity:dotisRows.find(r=>r.ref===ref).charity,revoke:true})}catch(e){notify(e.message);return}
    const values=proofOverrides(),now=new Date().toISOString(),auditValue=read(KEY.audit,[]),audit=Array.isArray(auditValue)?auditValue:[];
    values[ref]={revoked:true,updatedAt:now};audit.unshift({id:'AUD-'+Date.now().toString(36),actor:'Dotis Admin',at:now,entity:ref,label:'contribution proof',what:'Proof revoked',reason:'Proof withdrawn by administrator.'});
    if(!writeTransaction([{key:KEY.proofs,value:values},{key:KEY.audit,value:audit.slice(0,300)}])){notify('The proof and audit entry could not be saved.');return;}
    record.proof='';delete record.proofUrl;delete record.proofUpdatedAt;record.status='Awaiting proof';
    D.proofRequests.filter(request=>request.ref===ref).forEach(request=>request.status='Pending');
    window.renderPage('proofs');notify('Proof revoked for '+ref+'.');
  }

  function safeReviewHref(value) { return safeAdminHref(value); }
  function submissionByName(name,type) {
    const lists=type==='charity'?[D.charitySubmissions]:type==='campaign'?[D.campaignApplications]:[D.campaignApplications,D.charitySubmissions];
    for(const list of lists){const item=list.find(value=>value.name===name);if(item)return item;}return null;
  }
  function waitTimestamp(item) { const date=parseDate(item?.createdAt)||parseDate(item?.submitted);return date?date.getTime():0; }
  function waitingMarkup(time) { if(!time)return '<span class="di-waiting-pill" aria-label="Waiting time unavailable" data-wait-sort="0"><strong>—</strong></span>';const days=Math.max(0,Math.floor((Date.now()-time)/86400000));return '<span class="di-waiting-pill" aria-label="Waiting '+days+' '+(days===1?'day':'days')+'" data-wait-sort="'+time+'"><strong>'+days+' '+(days===1?'day':'days')+'</strong></span>'; }
  function decorateReviewModal() {
    applyCampaignReviewCovers();
    const root=document.getElementById('modal-root'),body=root?.querySelector('.modal-body');if(!body)return;
    const name=body.querySelector('.di-review-name')?.textContent.trim();if(!name)return;
    const typeText=body.querySelector('.di-review-top .di-type-pill')?.textContent.toLowerCase()||'';
    const item=submissionByName(name,typeText.includes('campaign')?'campaign':typeText.includes('charity')?'charity':'');if(!item)return;
    const rawImage=item.coverImage||item.image||item.headerImage||'';
    const headerImage=/^data:image\/(?:png|jpeg|webp);base64,[a-z\d+/=]+$/i.test(rawImage)?rawImage:'';
    const rawWebsite=String(item.website||'').trim();
    const websiteValue=rawWebsite&&!rawWebsite.includes('@')&&!rawWebsite.includes(' · ')?rawWebsite:'';
    if(headerImage&&!body.querySelector('.di-feedback-review-cover')){const entityLabel=typeText.includes('charity')||D.charitySubmissions.includes(item)?'charity':'campaign',figure=document.createElement('figure');figure.className='di-review-cover';figure.innerHTML='<figcaption><span>'+(entityLabel==='charity'?'CHARITY':'CAMPAIGN')+' HEADER IMAGE</span><a href="'+esc(headerImage)+'" target="_blank" rel="noopener noreferrer">Open full image <span aria-hidden="true">↗</span></a></figcaption>';const link=document.createElement('a');link.href=headerImage;link.target='_blank';link.rel='noopener noreferrer';link.setAttribute('aria-label','Open '+entityLabel+' header image in a new tab');const image=document.createElement('img');image.src=headerImage;image.alt='Submitted '+entityLabel+' header image for '+item.name;image.className='di-feedback-review-cover';image.addEventListener('error',()=>{figure.classList.add('is-missing');link.remove();figure.insertAdjacentHTML('beforeend','<p>'+ (entityLabel==='charity'?'Charity':'Campaign')+' header image is unavailable.</p>');});link.appendChild(image);figure.appendChild(link);body.prepend(figure);}
    let facts=body.querySelector('.di-review-facts');
    if(facts&&websiteValue&&!facts.querySelector('[data-feedback-website]')){
      const websiteRow=[...facts.querySelectorAll('.di-review-fact')].find(row=>/website/i.test(row.querySelector('span')?.textContent||''));
      if(websiteRow){const strong=websiteRow.querySelector('strong'),value=websiteValue,href=safeReviewHref(value);if(strong&&href&&!strong.querySelector('a')){strong.innerHTML='<a class="di-admin-external" href="'+esc(href)+'" target="_blank" rel="noopener noreferrer" data-feedback-website>'+esc(value)+' ↗</a>';}}
      else {const row=document.createElement('div');row.className='di-review-fact';row.dataset.feedbackWebsite='true';const href=safeReviewHref(websiteValue);row.innerHTML='<span>Website / contact</span><strong>'+(href?'<a class="di-admin-external" href="'+esc(href)+'" target="_blank" rel="noopener noreferrer">'+esc(websiteValue)+' ↗</a>':esc(websiteValue))+'</strong>';facts.appendChild(row);}
    }
    if(!body.querySelector('.di-review-decision-help')){const actions=body.querySelector('.di-review-actions');if(actions){const status=body.querySelector('.di-review-top .badge')?.textContent.trim()||'Pending',pending=/pending/i.test(status);const note=document.createElement('p');note.className='di-review-decision-help';note.textContent=pending?'To approve or reject, start the review first. Those decision actions appear as soon as review starts.':'Use Approve or Reject below. Rejections ask you to enter a reason.';actions.parentNode.insertBefore(note,actions);}}
  }
  function submissionWaitByName(name) { const item=submissionByName(name);if(item)return waitTimestamp(item);const exception=read(KEY.exceptions,[]).find(row=>row.recipient===name&&!row.resolved);return waitTimestamp(exception); }
  function sortRowsIfNeeded(container,rows) {
    const sorted=[...rows].sort((a,b)=>Number(a.dataset.waitSort)-Number(b.dataset.waitSort));
    if(sorted.some((row,index)=>row!==rows[index]))sorted.forEach(row=>container.appendChild(row));
  }
  function decorateActionCenter() {
    const host=document.getElementById('di-ops-panel');if(!host)return;
    const actionList=host.querySelector('.di-action-list');
    if(actionList){const rows=[...actionList.querySelectorAll('.di-action-row')];rows.forEach(row=>{const name=row.querySelector(':scope > div strong')?.textContent.trim()||'',time=submissionWaitByName(name);if(!row.querySelector('.di-waiting-pill')){const priority=row.querySelector('.di-priority');priority?.insertAdjacentHTML('afterend',waitingMarkup(time));}row.dataset.waitSort=String(time||Number.MAX_SAFE_INTEGER);});sortRowsIfNeeded(actionList,rows);}
    const queue=host.querySelector('.di-review-queue');
    if(queue){
      const rows=[...queue.querySelectorAll('.di-review-queue-row')];
      rows.forEach(row=>{
        const name=row.querySelector('h3')?.textContent.trim()||'',time=submissionWaitByName(name),slot=row.querySelector('.di-review-queue-waiting');
        if(slot&&!slot.querySelector('.di-waiting-pill'))slot.innerHTML=waitingMarkup(time);
        row.dataset.waitSort=String(time||Number.MAX_SAFE_INTEGER);
      });
      sortRowsIfNeeded(queue,rows);
    }
  }

  function forgotPassword() {
    openModal('Reset admin password','<div class="di-reset-layout"><div class="di-reset-mark" aria-hidden="true"><svg viewBox="0 0 24 24"><rect x="4" y="10" width="16" height="11" rx="2"/><path d="M8 10V7a4 4 0 1 1 8 0v3M12 14v3"/></svg></div><p class="di-reset-intro">Password reset requires an email delivery service. Enter your admin email to check availability.</p><form id="di-admin-reset-form"><label class="di-required-label" for="di-admin-reset-email">Admin email</label><input class="di-reset-email" id="di-admin-reset-email" type="email" autocomplete="email" required value="'+esc(document.getElementById('login-email')?.value||'')+'"><small class="di-reset-hint">Use the address you normally sign in with.</small><div class="modal-actions di-reset-actions"><button type="button" class="di-reset-cancel" onclick="closeModal()">Cancel</button><button type="submit" class="btn primary di-reset-submit">Request reset</button></div></form></div>');
    document.getElementById('di-admin-reset-form')?.addEventListener('submit',event=>{event.preventDefault();const email=document.getElementById('di-admin-reset-email').value.trim();document.querySelector('#modal-root .modal-body').innerHTML='<div class="di-reset-confirmation"><div class="di-reset-mark is-success" aria-hidden="true">✓</div><strong>Reset unavailable</strong><p>Email delivery is not connected in this prototype. No reset email was sent.</p><div class="modal-actions di-reset-actions"><button type="button" class="btn primary di-reset-submit" onclick="closeModal()">Done</button></div></div>';});
  }
  function installLoginControls() {
    const password=document.getElementById('login-password'),form=document.getElementById('login-form');if(!password||!form)return;
    if(!document.getElementById('di-admin-password-toggle')){
      const control=document.createElement('div');control.className='di-admin-password-controls';control.innerHTML='<button class="di-admin-auth-link" type="button" id="di-admin-password-toggle" aria-controls="login-password" aria-pressed="false">Show password</button><button class="di-admin-auth-link" type="button" id="di-admin-forgot-password">Forgot password?</button>';password.insertAdjacentElement('afterend',control);
      control.querySelector('#di-admin-password-toggle').addEventListener('click',event=>{const showing=password.type==='text';password.type=showing?'password':'text';event.currentTarget.textContent=showing?'Show password':'Hide password';event.currentTarget.setAttribute('aria-pressed',String(!showing));});
      control.querySelector('#di-admin-forgot-password').addEventListener('click',forgotPassword);
    }
  }

  function installStyles() {
    if(document.getElementById('dotis-admin-feedback-final-styles'))return;
    const style=document.createElement('style');style.id='dotis-admin-feedback-final-styles';style.textContent=`
      .di-admin-password-controls{display:flex;align-items:center;justify-content:space-between;gap:12px;margin:-9px 0 14px}.di-admin-password-controls button{min-height:0!important;width:auto!important;padding:0!important;border:0!important;border-radius:0!important;background:transparent!important;color:rgba(255,255,255,.72);font:500 14px var(--font-b);text-decoration:none;text-underline-offset:3px;box-shadow:none!important;transform:none!important}.di-admin-password-controls button:hover{color:#fff;text-decoration:underline;box-shadow:none!important;transform:none!important}
      .di-admin-filters{display:grid;grid-template-columns:repeat(auto-fit,minmax(145px,1fr));gap:10px;margin:0 0 14px;padding:13px;border:1px solid var(--border);border-radius:12px;background:var(--surface)}.di-admin-filters label{display:grid;gap:5px;color:var(--ink-50);font:600 14px var(--font-b);letter-spacing:normal;text-transform:none}.di-admin-filters input,.di-admin-filters select{width:100%;min-width:0;height:37px;padding:0 9px;border:1px solid var(--border-mid);border-radius:8px;background:var(--paper);color:var(--ink);font:500 14px var(--font-b);text-transform:none;letter-spacing:0}.di-compact-admin-page{min-width:0}.di-compact-admin-page .table-scroll{overflow-x:auto}.di-compact-admin-page table{width:100%;table-layout:auto}.di-compact-admin-page th,.di-compact-admin-page td{padding:9px 10px!important;vertical-align:middle}.di-compact-admin-page th{white-space:normal;line-height:1.25}.di-compact-admin-page td{font-size:14px;line-height:1.4}.di-cell-sub{display:block;margin-top:3px;color:var(--ink-50);font-size:14px;line-height:1.35}.di-compact-user{display:grid;gap:3px;min-width:140px}.di-compact-user strong{font-size:14px}.di-compact-user small{max-width:220px;overflow-wrap:anywhere;color:var(--ink-50);font-size:14px}.di-compact-actions,.di-proof-actions{display:flex;align-items:center;gap:5px;flex-wrap:wrap}.di-user-block-action{min-height:29px;padding:0 9px;border:1px solid rgba(225,38,18,.3);border-radius:7px;background:var(--flare-dim);color:var(--flare);font:600 14px var(--font-b)}.di-user-block-action.is-unblock{border-color:rgba(61,112,71,.28);background:var(--green-dim);color:var(--leaf)}.di-pagination{display:flex;align-items:center;justify-content:space-between;gap:12px;margin-top:12px;padding:10px 12px;border:1px solid var(--border);border-radius:10px;background:var(--surface);color:var(--ink-50);font-size:14px}.di-pagination>div{display:flex;gap:4px}.di-pagination button{min-width:31px;height:30px;padding:0 8px;border:1px solid var(--border);border-radius:7px;background:var(--surface);color:var(--ink-70);font:500 14px var(--font-b)}.di-pagination button.is-current{border-color:var(--flare);background:var(--flare);color:#fff}.di-pagination button:disabled{opacity:.45;cursor:not-allowed}
      .di-verification-select{max-width:150px;min-height:32px;padding:0 8px;border:1px solid var(--border-mid);border-radius:8px;background:var(--surface);color:var(--ink);font-size:14px}.di-admin-external{color:var(--flare);text-decoration:underline;text-underline-offset:2px;overflow-wrap:anywhere}.di-impact-conversion-row{align-items:flex-start!important}.di-impact-controls{display:flex;align-items:end;gap:8px;flex-wrap:wrap}.di-impact-controls label{display:grid;gap:4px;color:var(--ink-50);font-size:14px}.di-impact-controls input,.di-impact-controls select{height:34px;min-width:96px;padding:0 8px;border:1px solid var(--border-mid);border-radius:7px;background:var(--surface);color:var(--ink);font-size:14px}.di-proof-page{display:grid;gap:14px}.di-proof-page>.card{min-width:0}.di-proof-page .table-card{box-shadow:none}.di-proof-page .table-foot{font-size:14px}.di-proof-actions .mini-action{padding:6px 8px;border:1px solid var(--border-mid);border-radius:7px;background:var(--surface);color:var(--ink-70);font:500 14px var(--font-b);white-space:nowrap}.di-proof-actions .mini-action:hover{border-color:var(--flare);color:var(--flare)}.di-proof-actions .is-revoke{color:var(--flare);border-color:rgba(225,38,18,.28)}.di-proof-filename{max-width:220px;overflow-wrap:anywhere}.di-current-proof{display:grid;gap:5px;margin:0 0 12px;padding:10px;border:1px solid var(--border);border-radius:9px;background:var(--surface-soft);font-size:14px}.di-current-proof span{color:var(--ink-70)}.di-current-proof a{color:var(--flare);font-size:14px}.di-waiting-pill{display:inline-flex;align-items:center;gap:4px;padding:4px 7px;border:1px solid var(--border);border-radius:999px;background:var(--surface-soft);color:var(--ink-50);font:500 14px var(--font-b);white-space:nowrap}.di-waiting-pill strong{color:var(--ink-70);font-size:14px}.di-action-row{grid-template-columns:82px 88px minmax(0,1fr) auto!important}.di-action-row .di-priority{grid-column:1}.di-action-row .di-waiting-pill{grid-column:2;grid-row:1}.di-action-row>div{grid-column:3;grid-row:1}.di-action-row>button{grid-column:4;grid-row:1}.di-review-queue-meta .di-waiting-pill{margin-left:auto}.di-review-decision-help{margin:13px 0 0;padding:10px 12px;border-radius:9px;background:var(--surface-soft);color:var(--ink-70);font-size:14px;line-height:1.5}.di-review-facts a{color:var(--flare);text-decoration:underline;text-underline-offset:2px;overflow-wrap:anywhere}
      @media(max-width:900px){.di-admin-filters{grid-template-columns:repeat(2,minmax(0,1fr))}.di-action-row{grid-template-columns:80px minmax(0,1fr)!important}.di-action-row .di-priority{grid-column:1;grid-row:1}.di-action-row .di-waiting-pill{grid-column:2;grid-row:1;justify-self:start}.di-action-row>div{grid-column:1/-1;grid-row:2}.di-action-row>button{grid-column:1/-1;grid-row:3;justify-self:start}.di-impact-controls{align-items:flex-start}}
      @media(max-width:560px){.di-admin-filters{grid-template-columns:1fr}.di-pagination{align-items:flex-start;flex-direction:column}.di-pagination>div{flex-wrap:wrap}.di-review-queue-meta{flex-wrap:wrap}.di-review-queue-meta .di-waiting-pill{margin-left:0}}
      :root{--font-d:'Anton','Arial Narrow',sans-serif}
      #modal-root .di-text-action{display:inline!important;width:auto!important;min-width:0!important;min-height:0!important;height:auto!important;margin:0!important;padding:2px 0!important;border:0!important;border-radius:0!important;background:transparent!important;color:var(--ink-70)!important;font:500 14px var(--font-b)!important;box-shadow:none!important;transform:none!important;text-decoration:none!important}
      #modal-root .di-text-action:hover{color:var(--ink)!important;text-decoration:underline!important;text-underline-offset:3px;box-shadow:none!important;transform:none!important}
      #modal-root .di-text-action::before,#modal-root .di-text-action::after{display:none!important;content:none!important}
      .di-pagination{align-items:center!important;flex-direction:row!important;gap:14px!important}
      .di-pagination>div{display:flex;align-items:center;gap:10px!important;flex-wrap:wrap}
      .di-pagination button{display:inline!important;width:auto!important;min-width:0!important;height:auto!important;min-height:0!important;margin:0!important;padding:3px 2px!important;border:0!important;border-radius:0!important;background:transparent!important;color:var(--ink-70)!important;font:500 14px var(--font-b)!important;box-shadow:none!important;text-decoration:none;transform:none!important}
      .di-pagination button:hover{color:var(--ink)!important;text-decoration:underline;text-underline-offset:3px;box-shadow:none!important;transform:none!important}
      .di-pagination button.is-current{background:transparent!important;color:var(--ink)!important;font-weight:700!important;text-decoration:underline;text-decoration-color:var(--flare);text-underline-offset:3px}
      .di-pagination button:disabled{opacity:.4;cursor:not-allowed;text-decoration:none}
      .di-pagination button::before,.di-pagination button::after{display:none!important;content:none!important}
      .di-proof-actions .mini-action{display:inline!important;width:auto!important;min-width:0!important;min-height:0!important;height:auto!important;margin:0!important;padding:2px 0!important;border:0!important;border-radius:0!important;background:transparent!important;color:var(--ink-70)!important;font:500 14px var(--font-b)!important;box-shadow:none!important;transform:none!important;text-decoration:none!important}
      .di-proof-actions .mini-action:hover{color:var(--ink)!important;text-decoration:underline!important;text-underline-offset:3px;box-shadow:none!important;transform:none!important}
      .di-proof-actions .mini-action::before,.di-proof-actions .mini-action::after{display:none!important;content:none!important}
      .di-proof-actions .is-revoke{color:var(--flare)!important}
      .di-proof-actions .action-icon,.di-compact-actions .action-icon{width:30px!important;height:30px!important;min-width:30px!important;min-height:30px!important;padding:0!important;border-radius:50%!important}
      .di-waiting-pill{gap:5px!important;letter-spacing:0;font-variant-numeric:tabular-nums}
      .di-waiting-pill strong{margin:0;font-variant-numeric:tabular-nums}
      .di-review-facts a{text-decoration:none!important}
      .di-review-facts a:hover{text-decoration:underline!important;text-underline-offset:3px}
      #app .mini-action,#modal-root .mini-action{display:inline!important;width:auto!important;min-width:0!important;min-height:0!important;height:auto!important;margin:0!important;padding:3px 0!important;border:0!important;border-radius:0!important;background:transparent!important;color:var(--ink-70)!important;font:500 14px var(--font-b)!important;letter-spacing:0!important;text-transform:none!important;box-shadow:none!important;transform:none!important;text-decoration:none!important}
      #app .mini-action:hover,#modal-root .mini-action:hover{color:var(--ink)!important;text-decoration:underline!important;text-underline-offset:3px;box-shadow:none!important;transform:none!important}
      #app .mini-action.approve:hover{color:var(--leaf)!important}
      #app .mini-action::before,#app .mini-action::after,#modal-root .mini-action::before,#modal-root .mini-action::after{display:none!important;content:none!important}
      .di-admin-external{color:var(--flare);text-decoration:none!important}
      .di-admin-external:hover{text-decoration:underline!important;text-underline-offset:3px}
      .di-users-page .table-scroll{max-width:100%;overflow-x:hidden;overscroll-behavior-x:contain}.di-users-page table{width:100%;min-width:0;table-layout:fixed;white-space:normal}.di-users-page th,.di-users-page td{overflow-wrap:anywhere}.di-users-page th:nth-child(1),.di-users-page td:nth-child(1){width:9%}.di-users-page th:nth-child(2),.di-users-page td:nth-child(2){width:8%}.di-users-page th:nth-child(3),.di-users-page td:nth-child(3){width:10%}.di-users-page th:nth-child(4),.di-users-page td:nth-child(4){width:8%}.di-users-page th:nth-child(5),.di-users-page td:nth-child(5){width:12%}.di-users-page th:nth-child(6),.di-users-page td:nth-child(6){width:8%}.di-users-page th:nth-child(7),.di-users-page td:nth-child(7){width:19%}.di-users-page th:nth-child(8),.di-users-page td:nth-child(8){width:7%}.di-users-page th:nth-child(9),.di-users-page td:nth-child(9){width:8%}.di-users-page th:nth-child(10),.di-users-page td:nth-child(10){width:11%}
      `;document.head.appendChild(style);
  }

  function installFinalPolishStyles() {
    if(document.getElementById('dotis-admin-final-polish-styles'))return;
    const style=document.createElement('style');style.id='dotis-admin-final-polish-styles';style.textContent=`
      #login-screen .di-admin-password-controls{display:flex!important;align-items:center!important;justify-content:space-between!important;gap:16px!important;margin:-8px 0 15px!important}
      #login-screen .di-admin-password-controls .di-admin-auth-link{appearance:none!important;display:inline!important;position:static!important;isolation:auto!important;overflow:visible!important;width:auto!important;min-width:0!important;min-height:0!important;height:auto!important;margin:0!important;padding:2px 0!important;border:0!important;border-radius:0!important;background:transparent!important;color:rgba(255,255,255,.72)!important;font:500 14px/1.35 var(--font-b)!important;letter-spacing:0!important;line-height:1.35!important;text-align:left!important;text-decoration:none!important;text-transform:none!important;box-shadow:none!important;transform:none!important;white-space:nowrap!important}
      #login-screen .di-admin-password-controls .di-admin-auth-link:hover{color:#fff!important;text-decoration:underline!important;text-underline-offset:3px!important;box-shadow:none!important;transform:none!important}
      #login-screen .di-admin-password-controls .di-admin-auth-link::before,#login-screen .di-admin-password-controls .di-admin-auth-link::after{display:none!important;content:none!important}
      #login-screen .di-admin-password-controls .di-admin-auth-link:focus-visible{outline:2px solid var(--flare)!important;outline-offset:4px!important;border-radius:2px!important}
      #app .di-contribution-filters{grid-template-columns:minmax(170px,1.5fr) repeat(3,minmax(125px,1fr)) minmax(200px,1.55fr) minmax(130px,1fr)!important;gap:8px!important;padding:11px!important}
      #app .di-contribution-filters label{min-width:0!important;gap:4px!important;font-size:14px!important;letter-spacing:normal!important;white-space:nowrap!important}
      #app .di-contribution-filters .di-admin-filter-group{display:grid!important;grid-template-rows:auto 35px!important;align-content:start!important;gap:4px!important;min-width:0!important;color:var(--ink-50)!important;font:600 14px/1.2 var(--font-b)!important;letter-spacing:normal!important;text-transform:none!important}
      #app .di-contribution-filters .di-date-pair{display:grid!important;grid-template-columns:repeat(2,minmax(0,1fr))!important;gap:6px!important;min-width:0!important}
      #app .di-contribution-filters input,#app .di-contribution-filters select{height:35px!important;padding:0 8px!important;font-size:14px!important}
      #app .di-contribution-filters input[type="date"]{padding-right:6px!important}
      #app .di-impact-conversion-row{display:grid!important;grid-template-columns:minmax(230px,1fr) auto!important;align-items:flex-start!important;gap:16px!important}
      #app .di-impact-controls{display:flex!important;align-items:flex-end!important;flex-wrap:nowrap!important;gap:9px!important;white-space:nowrap!important}
      #app .di-impact-controls label{font-size:14px!important;white-space:nowrap!important}
      #app .di-impact-controls input,#app .di-impact-controls select{height:33px!important;min-width:96px!important;font-size:14px!important}
      #app .di-impact-controls button{min-height:33px!important;padding:0 11px!important;font-size:14px!important;white-space:nowrap!important}
      #app .di-action-row{grid-template-columns:max-content max-content minmax(0,1fr) max-content!important;align-items:center!important;gap:14px!important;padding:13px 15px!important}
      #app .di-action-row .di-priority{grid-column:1!important;grid-row:1!important;white-space:nowrap!important}
      #app .di-action-row .di-waiting-pill{grid-column:2!important;grid-row:1!important;justify-self:start!important}
      #app .di-action-row>div{grid-column:3!important;grid-row:1!important;min-width:0!important}
      #app .di-action-row>button{grid-column:4!important;grid-row:1!important;justify-self:end!important}
      #app .di-waiting-pill{display:inline-flex!important;flex:0 0 auto!important;align-items:center!important;justify-content:center!important;gap:6px!important;min-width:max-content!important;width:max-content!important;max-width:100%!important;padding:6px 10px!important;border:1px solid var(--border)!important;border-radius:999px!important;background:var(--surface-soft)!important;color:var(--ink-50)!important;font:500 14px/1.15 var(--font-b)!important;letter-spacing:0!important;font-variant-numeric:tabular-nums!important;white-space:nowrap!important}
      #app .di-waiting-pill .di-waiting-label{display:inline!important;flex:none!important;color:var(--ink-50)!important;font:500 14px/1.15 var(--font-b)!important;letter-spacing:0!important;white-space:nowrap!important}
      #app .di-waiting-pill strong{display:inline-block!important;flex:none!important;margin:0!important;color:var(--ink-70)!important;font:600 14px/1.15 var(--font-b)!important;letter-spacing:0!important;font-variant-numeric:tabular-nums!important;white-space:nowrap!important}
      #app .di-review-queue-row{grid-template-columns:112px minmax(0,1fr) 100px 182px!important;align-items:center!important;gap:14px!important;padding:15px 18px!important}
      #app .di-review-queue-main{min-width:0!important}
      #app .di-review-queue-meta{display:flex!important;align-items:center!important;gap:7px!important;min-height:24px!important;flex-wrap:nowrap!important}
      #app .di-review-queue-main h3{margin:6px 0 3px!important;font:600 15px/1.25 var(--font-b)!important;letter-spacing:0!important;overflow-wrap:anywhere}
      #app .di-review-queue-main>p{font:400 14px/1.45 var(--font-b)!important;overflow-wrap:anywhere}
      #app .di-review-type-cell{display:flex!important;align-items:center!important;gap:8px!important;min-width:0!important;white-space:nowrap!important}
      #app .di-review-entity-icon{flex:0 0 36px!important;width:36px!important;height:36px!important;border-radius:11px!important}
      #app .di-review-queue-waiting{display:flex!important;align-items:center!important;justify-content:center!important;min-width:0!important}
      #app .di-review-queue-row>.di-waiting-pill,#app .di-review-queue-waiting>.di-waiting-pill{justify-self:center!important}
      #app .di-ops-page .di-review-queue-row>button.di-ops-cta{position:static!important;isolation:auto!important;overflow:visible!important;display:inline-flex!important;align-items:center!important;justify-content:flex-start!important;gap:6px!important;width:max-content!important;min-width:0!important;min-height:30px!important;height:auto!important;margin:0!important;padding:5px 0!important;border:0!important;border-radius:0!important;background:transparent!important;color:var(--flare)!important;font:600 14px/1.2 var(--font-b)!important;letter-spacing:0!important;box-shadow:none!important;transform:none!important;text-decoration:none!important;white-space:nowrap!important}
      #app .di-ops-page .di-review-queue-row>button.di-ops-cta::before,#app .di-ops-page .di-review-queue-row>button.di-ops-cta::after{display:none!important;content:none!important}
      #app .di-ops-page .di-review-queue-row>button.di-ops-cta:hover{background:transparent!important;color:var(--ink)!important;box-shadow:none!important;transform:translateX(2px)!important;text-decoration:underline!important;text-underline-offset:3px!important}
      #app .di-ops-page .di-review-queue-row>button.di-ops-cta:focus-visible{outline:2px solid var(--flare)!important;outline-offset:4px!important}
      @media(max-width:1180px){#app .di-contribution-filters{grid-template-columns:repeat(3,minmax(0,1fr))!important}#app .di-impact-conversion-row{grid-template-columns:1fr!important;align-items:start!important}#app .di-impact-controls{flex-wrap:wrap!important}}
      @media(max-width:900px){#app .di-action-row{grid-template-columns:max-content max-content minmax(0,1fr)!important}#app .di-action-row .di-priority{grid-column:1!important;grid-row:1!important}#app .di-action-row .di-waiting-pill{grid-column:2!important;grid-row:1!important}#app .di-action-row>div{grid-column:1/-1!important;grid-row:2!important}#app .di-action-row>button{grid-column:1/-1!important;grid-row:3!important;justify-self:start!important}#app .di-review-queue-row{grid-template-columns:minmax(110px,auto) minmax(0,1fr)!important;grid-template-rows:auto auto auto!important;align-items:start!important}#app .di-review-type-cell{grid-column:1!important;grid-row:1!important}#app .di-review-queue-main{grid-column:2!important;grid-row:1!important}#app .di-review-queue-waiting{grid-column:2!important;grid-row:2!important;justify-self:start!important;margin-top:7px!important}#app .di-review-queue-row>button.di-ops-cta{grid-column:2!important;grid-row:3!important;justify-self:start!important;margin-top:3px!important}}
      @media(max-width:760px){#app .di-contribution-filters{grid-template-columns:repeat(2,minmax(0,1fr))!important}}
      @media(max-width:560px){#app .di-contribution-filters{grid-template-columns:minmax(0,1fr)!important}#app .di-impact-controls{align-items:flex-start!important;flex-wrap:wrap!important}#app .di-review-queue-row{grid-template-columns:minmax(0,1fr)!important;grid-template-rows:auto auto auto auto!important;gap:7px!important;padding:13px!important}#app .di-review-type-cell{grid-column:1!important;grid-row:1!important}#app .di-review-queue-main{grid-column:1!important;grid-row:2!important}#app .di-review-queue-waiting{grid-column:1!important;grid-row:3!important;justify-self:start!important;margin-top:0!important}#app .di-review-queue-row>button.di-ops-cta{grid-column:1!important;grid-row:4!important;justify-self:start!important;margin-top:0!important;white-space:normal!important}#modal-root .di-review-cover img{height:116px}}
      #app .di-review-queue-head,#app .di-action-list-head{display:grid;align-items:center;color:var(--ink-50);font:700 14px/1.2 var(--font-b);letter-spacing:normal;text-transform:none}
      #app .di-review-queue-head{grid-template-columns:112px minmax(0,1fr) 100px 182px;gap:14px;padding:0 18px 7px}
      #app .di-action-list-head{grid-template-columns:112px 96px minmax(0,1fr) 150px;gap:14px;padding:0 15px 7px}
      #app .di-action-row{grid-template-columns:112px 96px minmax(0,1fr) 150px!important}
      #app .di-action-row>.di-priority{grid-column:1!important;grid-row:1!important}
      #app .di-action-row>.di-waiting-pill{grid-column:2!important;grid-row:1!important;justify-self:start!important}
      #app .di-action-row>div{grid-column:3!important;grid-row:1!important}
      #app .di-action-row>button{grid-column:4!important;grid-row:1!important;justify-self:end!important}
      #app .di-review-type-cell,#app .di-review-queue-main,#app .di-review-queue-waiting,#app .di-review-queue-row>button.di-ops-cta{min-width:0!important}
      #app .di-ops-page .di-review-queue-main h3,#app .di-ops-page .di-exception-copy h3,#app .di-ops-page .di-flag-card h3{font:600 15px/1.28 var(--font-b)!important;letter-spacing:0!important}
      #app .di-ops-page .di-review-queue-main>p,#app .di-ops-page .di-exception-copy p,#app .di-ops-page .di-exception-copy small,#app .di-ops-page .di-action-row p{font:400 14px/1.45 var(--font-b)!important}
      #app .di-ops-page .di-review-queue-head>span,#app .di-ops-page .di-action-list-head>span{min-width:0!important}
      #app .di-ops-tabs{align-items:center!important;min-height:48px!important;gap:4px!important}
      #app .di-ops-tabs button{display:inline-flex!important;flex:0 0 auto!important;align-items:center!important;justify-content:center!important;min-height:38px!important;line-height:1!important}
      #app .di-ops-tabs button b{flex:0 0 18px!important;width:18px!important;height:18px!important;line-height:1!important}
      #app .di-users-page table{width:100%!important;min-width:0!important;max-width:100%!important;table-layout:fixed!important}
      #app .di-users-page th:nth-child(1),#app .di-users-page td:nth-child(1){width:9%!important}
      #app .di-users-page th:nth-child(2),#app .di-users-page td:nth-child(2){width:8%!important}
      #app .di-users-page th:nth-child(3),#app .di-users-page td:nth-child(3){width:9%!important}
      #app .di-users-page th:nth-child(4),#app .di-users-page td:nth-child(4){width:8%!important}
      #app .di-users-page th:nth-child(5),#app .di-users-page td:nth-child(5){width:11%!important}
      #app .di-users-page th:nth-child(6),#app .di-users-page td:nth-child(6){width:8%!important}
      #app .di-users-page th:nth-child(7),#app .di-users-page td:nth-child(7){width:17%!important}
      #app .di-users-page th:nth-child(8),#app .di-users-page td:nth-child(8){width:10%!important;white-space:nowrap!important;overflow-wrap:normal!important}
      #app .di-users-page th:nth-child(9),#app .di-users-page td:nth-child(9){width:8%!important}
      #app .di-users-page th:nth-child(10),#app .di-users-page td:nth-child(10){width:12%!important}
      #app .di-users-page td:nth-child(8) .badge{display:inline-flex!important;min-width:76px!important;justify-content:center!important;white-space:nowrap!important;word-break:keep-all!important}
      #modal-root .di-reset-cancel{appearance:none!important;position:relative!important;z-index:1!important;display:inline-flex!important;align-items:center!important;justify-content:center!important;background:transparent!important;text-decoration:none!important}
      #modal-root .di-reset-cancel::before,#modal-root .di-reset-cancel::after{display:none!important;content:none!important;background:none!important;box-shadow:none!important}
      @media(max-width:1180px){#app .di-action-list-head{grid-template-columns:98px 92px minmax(0,1fr) 145px}#app .di-action-row{grid-template-columns:98px 92px minmax(0,1fr) 145px!important}}
      @media(max-width:900px){#app .di-review-queue-head,#app .di-action-list-head{display:none!important}#app .di-action-row{grid-template-columns:max-content max-content minmax(0,1fr)!important}#app .di-action-row>.di-priority{grid-column:1!important;grid-row:1!important}#app .di-action-row>.di-waiting-pill{grid-column:2!important;grid-row:1!important}#app .di-action-row>div{grid-column:1/-1!important;grid-row:2!important}#app .di-action-row>button{grid-column:1/-1!important;grid-row:3!important;justify-self:start!important}#app .di-contribution-filters{grid-template-columns:repeat(3,minmax(0,1fr))!important}}
      @media(max-width:760px){#app .di-contribution-filters{grid-template-columns:repeat(2,minmax(0,1fr))!important}}
      @media(max-width:560px){#app .di-ops-tabs{min-height:44px!important}#app .di-contribution-filters{grid-template-columns:minmax(0,1fr)!important}#app .di-contribution-filters .di-date-pair{grid-template-columns:repeat(2,minmax(0,1fr))!important}#app .di-action-row{grid-template-columns:1fr!important;gap:7px!important}#app .di-action-row>.di-priority,#app .di-action-row>.di-waiting-pill,#app .di-action-row>div,#app .di-action-row>button{grid-column:1!important;justify-self:start!important}#app .di-action-row>.di-priority{grid-row:1!important}#app .di-action-row>.di-waiting-pill{grid-row:2!important}#app .di-action-row>div{grid-row:3!important}#app .di-action-row>button{grid-row:4!important}}
      #app .di-waiting-pill .di-waiting-label{display:none!important}
      #app .di-review-queue-main h3{font:600 16px/1.25 var(--font-b)!important;letter-spacing:0!important}
      #app .di-review-queue-main>p{font:400 14px/1.45 var(--font-b)!important;color:var(--ink-50)!important}
      #app .di-proof-page .card-head{padding:12px 16px!important}
      #app .di-proof-page .card-head .card-title{font:400 15px/1.2 var(--font-d)!important;letter-spacing:0!important}
      #app .di-proof-page .card-head .di-proof-count{display:inline-flex!important;align-items:center!important;gap:5px!important;margin:0!important;padding:0!important;border:0!important;background:transparent!important;color:var(--ink-70)!important;font:500 14px/1.3 var(--font-b)!important;letter-spacing:0!important;text-transform:none!important;white-space:nowrap!important}
      #app .di-proof-page>.di-proof-panel{overflow:hidden!important;border-radius:var(--r-lg)!important}
      #app .di-proof-panel>.card-head{margin:0!important;border-radius:0!important}
      #app .di-proof-panel>.table-scroll{max-width:100%!important;border:0!important;border-radius:0!important}
      #app .di-proof-panel>.table-scroll table{border-radius:0!important}
      #app .di-proof-panel>.table-foot{border-radius:0!important}
      #app .di-proof-page .table-foot{justify-content:flex-start!important;padding:9px 12px!important;color:var(--ink-50)!important;font:400 14px/1.45 var(--font-b)!important;text-transform:none!important;letter-spacing:0!important}
      #app .di-users-page table{width:100%!important;min-width:0!important;max-width:100%!important;table-layout:fixed!important}
      #app .di-users-page .table-scroll td{white-space:normal!important;overflow-wrap:anywhere!important;word-break:normal!important;vertical-align:middle!important}
      #app .di-users-page .table-scroll td:nth-child(1),#app .di-users-page .table-scroll td:nth-child(2),#app .di-users-page .table-scroll td:nth-child(4),#app .di-users-page .table-scroll td:nth-child(6),#app .di-users-page .table-scroll td:nth-child(10){white-space:nowrap!important}
      #app .di-users-page .di-compact-user{min-width:0!important;gap:3px!important}
      #app .di-users-page .di-compact-user strong{font:600 14px/1.3 var(--font-b)!important}
      #app .di-users-page .di-compact-user small{max-width:none!important;line-height:1.35!important}
      #app .di-users-page .di-compact-actions{flex-wrap:nowrap!important;gap:6px!important}
      #app .di-pagination{min-height:44px!important;align-items:center!important;justify-content:space-between!important;flex-direction:row!important;visibility:visible!important;opacity:1!important;background:var(--surface)!important}
      #app .di-pagination>span{color:var(--ink-50)!important;font:400 14px/1.4 var(--font-b)!important;white-space:nowrap!important}
      #app .di-pagination>div{display:flex!important;align-items:center!important;gap:13px!important;flex-wrap:wrap!important;visibility:visible!important;opacity:1!important}
      #app .di-pagination button{display:inline-flex!important;align-items:center!important;justify-content:center!important;visibility:visible!important;opacity:1!important;width:auto!important;min-width:0!important;min-height:0!important;height:auto!important;padding:4px 2px!important;border:0!important;border-radius:0!important;background:transparent!important;color:var(--ink-70)!important;font:500 14px/1.3 var(--font-b)!important;box-shadow:none!important;text-decoration:none!important;transform:none!important}
      #app .di-pagination button.is-current{color:var(--flare)!important;font-weight:600!important;text-decoration:underline!important;text-decoration-color:var(--flare)!important;text-underline-offset:3px!important}
      #app .di-pagination button:disabled{color:var(--ink-30)!important;opacity:1!important;cursor:not-allowed!important}
      #app .di-pagination button:hover:not(:disabled){color:var(--ink)!important;text-decoration:underline!important;text-underline-offset:3px!important}
      #modal-root .di-review-cover{margin:0 0 14px;padding:0;overflow:hidden;border:1px solid var(--border);border-radius:12px;background:var(--surface-soft)}
      #modal-root .di-review-cover figcaption{display:flex;align-items:center;justify-content:space-between;gap:12px;padding:8px 11px;color:var(--ink-50);font:700 14px/1.3 var(--font-b);letter-spacing:normal}
      #modal-root .di-review-cover figcaption a{color:var(--flare);font:500 14px/1.3 var(--font-b);letter-spacing:0;text-decoration:none;white-space:nowrap}
      #modal-root .di-review-cover figcaption a:hover{text-decoration:underline;text-underline-offset:3px}
      #modal-root .di-review-cover>a{display:block;line-height:0}
      #modal-root .di-review-cover img{display:block;width:100%;height:148px;object-fit:cover;object-position:center 45%}
      #modal-root .di-review-cover.is-missing{padding:10px 12px}
      #modal-root .di-review-cover.is-missing p{margin:0;color:var(--ink-50);font:14px/1.4 var(--font-b)}
      #modal-root .di-review-actions{position:sticky;bottom:0;z-index:3;justify-content:flex-end;margin:15px -20px -20px!important;padding:12px 20px!important;border-top:1px solid var(--border);background:var(--paper);box-shadow:0 -8px 18px -16px rgba(16,12,10,.3)}
      #modal-root .di-review-decision-help{margin:13px 0 0;padding:9px 11px;border:1px solid var(--border);border-radius:9px;background:var(--surface-soft);font-size:14px;line-height:1.45}
      #modal-root .di-reset-layout{display:grid;gap:12px}
      #modal-root .di-reset-mark{display:grid;place-items:center;width:42px;height:42px;border:1px solid rgba(225,38,18,.18);border-radius:13px;background:var(--flare-dim);color:var(--flare)}
      #modal-root .di-reset-mark svg{width:20px;height:20px;fill:none;stroke:currentColor;stroke-width:1.7;stroke-linecap:round;stroke-linejoin:round}
      #modal-root .di-reset-intro{max-width:440px;margin:0 0 4px;color:var(--ink-50);font:400 14px/1.55 var(--font-b)}
      #modal-root #di-admin-reset-form{display:grid;gap:7px}
      #modal-root #di-admin-reset-form .di-required-label{margin:0 0 1px;color:var(--ink-70);font:700 14px/1.3 var(--font-b);letter-spacing:normal}
      #modal-root #di-admin-reset-email{display:block;width:100%;height:43px;padding:0 12px;border:1px solid var(--border-mid);border-radius:9px;background:var(--surface);color:var(--ink);font:400 14px/1.4 var(--font-b);outline:none}
      #modal-root #di-admin-reset-email:focus{border-color:var(--flare);box-shadow:0 0 0 3px var(--flare-dim)}
      #modal-root .di-reset-hint{color:var(--ink-50);font:400 14px/1.4 var(--font-b)}
      #modal-root .di-reset-actions{align-items:center;gap:16px;margin-top:11px}
      #modal-root .di-reset-cancel{min-height:0!important;padding:4px 0!important;border:0!important;border-radius:0!important;background:transparent!important;color:var(--ink-50)!important;font:500 14px/1.3 var(--font-b)!important;box-shadow:none!important}
      #modal-root .di-reset-cancel:hover{color:var(--ink)!important;text-decoration:underline!important;text-underline-offset:3px}
      #modal-root .di-reset-submit{min-height:38px!important;padding:0 15px!important;border-radius:9px!important;font:600 14px/1 var(--font-b)!important;box-shadow:none!important}
      #modal-root .di-reset-confirmation{display:grid;justify-items:start;gap:9px}
      #modal-root .di-reset-mark.is-success{color:var(--leaf);background:var(--green-dim);border-color:transparent;font:600 18px/1 var(--font-b)}
      #modal-root .di-reset-confirmation>strong{font:600 14px/1.3 var(--font-b)}
      #modal-root .di-reset-confirmation>p{max-width:420px;margin:0;color:var(--ink-50);font:400 14px/1.55 var(--font-b)}
      #app .di-users-page .table-scroll{max-width:100%!important;overflow-x:hidden!important;overflow-y:visible!important}
      #app .di-users-page .table-scroll table{display:table!important;width:100%!important;min-width:0!important;max-width:100%!important;table-layout:fixed!important;white-space:normal!important}
      #app .di-users-page .table-scroll th,#app .di-users-page .table-scroll td{min-width:0!important;padding:9px 6px!important;white-space:normal!important;overflow-wrap:anywhere!important;word-break:normal!important}
      #app .di-users-page .table-scroll th{font:600 14px/1.25 var(--font-b)!important;letter-spacing:normal!important}
      #app .di-users-page .table-scroll th:nth-child(1),#app .di-users-page .table-scroll td:nth-child(1){width:9%!important}
      #app .di-users-page .table-scroll th:nth-child(2),#app .di-users-page .table-scroll td:nth-child(2){width:9%!important}
      #app .di-users-page .table-scroll th:nth-child(3),#app .di-users-page .table-scroll td:nth-child(3){width:11%!important}
      #app .di-users-page .table-scroll th:nth-child(4),#app .di-users-page .table-scroll td:nth-child(4){width:8%!important}
      #app .di-users-page .table-scroll th:nth-child(5),#app .di-users-page .table-scroll td:nth-child(5){width:12%!important}
      #app .di-users-page .table-scroll th:nth-child(6),#app .di-users-page .table-scroll td:nth-child(6){width:9%!important}
      #app .di-users-page .table-scroll th:nth-child(7),#app .di-users-page .table-scroll td:nth-child(7){width:20%!important}
      #app .di-users-page .table-scroll th:nth-child(8),#app .di-users-page .table-scroll td:nth-child(8){width:5%!important;text-align:center!important;padding-inline:2px!important}
      #app .di-users-page .table-scroll th:nth-child(9),#app .di-users-page .table-scroll td:nth-child(9){width:5%!important;text-align:center!important;padding-inline:2px!important}
      #app .di-users-page .table-scroll th:nth-child(10),#app .di-users-page .table-scroll td:nth-child(10){width:12%!important}
      #app .di-users-page .table-scroll td:nth-child(1),#app .di-users-page .table-scroll td:nth-child(2){white-space:nowrap!important;overflow-wrap:normal!important;word-break:keep-all!important}
      #app .di-users-page .table-scroll td:nth-child(1),#app .di-users-page .table-scroll td:nth-child(2),#app .di-users-page .table-scroll td:nth-child(4),#app .di-users-page .table-scroll td:nth-child(6),#app .di-users-page .table-scroll td:nth-child(10){padding-inline:8px!important}
      #app .di-user-state-dot{display:inline-grid!important;place-items:center!important;width:14px!important;height:14px!important;min-width:14px!important;padding:0!important;border:0!important;border-radius:50%!important;background:transparent!important;vertical-align:middle!important}
      #app .di-user-state-dot i{display:block!important;width:8px!important;height:8px!important;border-radius:50%!important;background:currentColor!important}
      #app .di-user-state-dot.is-green{color:#438263!important}#app .di-user-state-dot.is-red{color:#d94b3d!important}#app .di-user-state-dot.is-amber{color:#b88319!important}#app .di-user-state-dot.is-gray{color:#918d85!important}
      #app .di-review-queue-row{grid-template-columns:minmax(0,1fr) 100px 182px!important}
      #app .di-review-queue-head{grid-template-columns:minmax(0,1fr) 100px 182px!important}
      #app .di-review-queue-head>span:nth-child(3){justify-self:start!important;text-align:left!important}
      #app .di-review-queue-row>button.di-ops-cta{justify-self:start!important;justify-content:flex-start!important;text-align:left!important}
      #app .di-ops-page .di-action-row>button.di-ops-cta{justify-self:start!important;justify-content:flex-start!important;text-align:left!important}
      #app .di-ops-page .di-action-list-head>span:last-child{justify-self:start!important;text-align:left!important}
      #app .di-ops-page .di-action-row>button.di-ops-cta{justify-self:start!important;justify-content:flex-start!important;text-align:left!important}
      #app .di-ops-page .di-review-queue-row>button.di-ops-cta{justify-self:start!important;justify-content:flex-start!important;text-align:left!important}
      #modal-root .device-consent-table .device-name-cell{display:flex!important;flex-direction:column!important;align-items:flex-start!important;gap:3px!important;min-width:0!important}
      #modal-root .device-consent-table .device-name-cell strong,#modal-root .device-consent-table .device-name-cell span{display:block!important;max-width:100%!important;margin:0!important;line-height:1.4!important;overflow-wrap:anywhere!important}
      #modal-root .di-review-charity-link{display:inline-flex;align-items:center;gap:4px;width:max-content;padding:0;border:0;background:transparent;color:var(--flare);font:500 14px/1.35 var(--font-b);text-decoration:none;text-transform:none;box-shadow:none}
      #modal-root .di-review-charity-link:hover{background:transparent;color:var(--ink);text-decoration:underline;text-underline-offset:3px}
      #modal-root .di-review-charity-link:focus-visible{outline:2px solid var(--flare);outline-offset:3px}
      #app .di-review-queue-main{display:grid!important;grid-template-columns:36px minmax(0,1fr)!important;align-items:start!important;gap:0 12px!important}
      #app .di-review-entity-icon{grid-column:1!important;grid-row:1!important;flex:0 0 36px!important;width:36px!important;height:36px!important;margin-top:1px!important}
      #app .di-review-queue-copy{grid-column:2!important;grid-row:1!important;min-width:0!important}
      #app .di-review-queue-meta{display:flex!important;align-items:center!important;flex-wrap:wrap!important;gap:7px!important;min-height:0!important}
      #app .di-review-queue-waiting{justify-content:flex-start!important}
      #app .di-review-queue-row>.di-review-queue-waiting .di-waiting-pill{justify-self:start!important;margin:0!important}
      #app .di-action-row>button.di-ops-cta{justify-self:start!important;justify-content:flex-start!important}
      @media(max-width:900px){#app .di-review-queue-head,#app .di-action-list-head{display:none!important}}
      @media(max-width:560px){#app .di-pagination{align-items:flex-start!important;flex-direction:column!important;gap:8px!important}#app .di-pagination>div{gap:12px!important}#modal-root .di-review-cover img{height:116px}}
      @media(max-width:900px){#app .di-review-queue-row{grid-template-columns:100px minmax(0,1fr)!important;grid-template-rows:auto auto!important;align-items:start!important}#app .di-review-queue-main{grid-column:1/-1!important;grid-row:1!important}#app .di-review-queue-waiting{grid-column:1!important;grid-row:2!important;margin:0!important}#app .di-ops-page .di-review-queue-row>button.di-ops-cta{grid-column:2!important;grid-row:2!important;justify-self:start!important;justify-content:flex-start!important;margin:3px 0 0!important}}
      @media(max-width:560px){#app .di-review-queue-row{grid-template-columns:minmax(0,1fr)!important;grid-template-rows:auto auto auto!important}#app .di-review-queue-main{grid-column:1!important;grid-row:1!important}#app .di-review-queue-waiting{grid-column:1!important;grid-row:2!important}#app .di-ops-page .di-review-queue-row>button.di-ops-cta{grid-column:1!important;grid-row:3!important;justify-self:start!important;justify-content:flex-start!important}}
      @media(max-width:760px){
        #app .di-users-page .table-scroll{overflow:visible!important}
        #app .di-users-page .table-scroll table{display:block!important;width:100%!important;min-width:0!important;max-width:100%!important;table-layout:auto!important}
        #app .di-users-page .table-scroll thead{display:none!important}
        #app .di-users-page .table-scroll tbody{display:flex!important;flex-direction:column!important;gap:9px!important}
        #app .di-users-page .table-scroll tbody tr{display:grid!important;grid-template-columns:repeat(2,minmax(0,1fr))!important;gap:0 13px!important;width:100%!important;margin:0!important;padding:8px 13px!important;border:1px solid var(--border)!important;border-radius:13px!important;background:var(--surface)!important}
        #app .di-users-page .table-scroll tbody td{display:flex!important;grid-column:auto!important;align-items:flex-start!important;justify-content:space-between!important;gap:8px!important;width:auto!important;min-width:0!important;padding:9px 0!important;border-bottom:1px solid var(--border)!important;white-space:normal!important;overflow-wrap:anywhere!important;word-break:normal!important;text-align:left!important}
        #app .di-users-page .table-scroll tbody td::before{content:attr(data-label)!important;display:block!important;flex:0 0 36%!important;max-width:44%!important;color:var(--ink-50)!important;font:600 14px/1.5 var(--font-b)!important;letter-spacing:normal!important;text-transform:none!important}
        #app .di-users-page .table-scroll tbody td:nth-child(1),#app .di-users-page .table-scroll tbody td:nth-child(2),#app .di-users-page .table-scroll tbody td:nth-child(4),#app .di-users-page .table-scroll tbody td:nth-child(6){padding-inline:0!important;white-space:normal!important;overflow-wrap:anywhere!important;word-break:break-word!important}
        #app .di-users-page .table-scroll tbody td:nth-child(7),#app .di-users-page .table-scroll tbody td:nth-child(10){grid-column:1/-1!important}
        #app .di-users-page .table-scroll tbody td:nth-child(8),#app .di-users-page .table-scroll tbody td:nth-child(9){width:auto!important;padding-inline:0!important;text-align:left!important}
        #app .di-users-page .table-scroll tbody td:nth-child(8) .di-user-state-dot,#app .di-users-page .table-scroll tbody td:nth-child(9) .di-user-state-dot{margin-left:auto!important}
        #app .di-users-page .di-compact-actions{justify-content:flex-end!important}
      }
    `;document.head.appendChild(style);
  }

  function install() {
    installStyles();installFinalPolishStyles();installListPagination();installLoginControls();applyCampaignReviewCovers();applyProofOverrides();
    const savedUserStatuses=read(KEY.users,{});D.users.forEach(user=>{if(savedUserStatuses[user.id])user.status=savedUserStatuses[user.id];});
    window.usersPage=usersPageCompact;window.contributionsPage=contributionsPageCompact;window.campaignsPage=compactCampaignsPage;window.charitiesPage=compactCharitiesPage;window.proofsPage=compactProofsPage;window.toggleUser=toggleBlockedUser;window.filterAdminUsers=filterAdminUsers;window.filterAdminContributions=filterAdminContributions;window.updateCharityVerification=updateCharityVerification;window.saveImpactConversion=saveImpactConversion;window.openProofUpload=openProofUpload;window.uploadProof=uploadProof;window.revokeProof=revokeProof;
    if(!window.__dotisOriginalSettingsPage)window.__dotisOriginalSettingsPage=window.settingsPage;window.settingsPage=settingsPageEditable;
    const originalRender=window.renderPage;
    if(typeof originalRender==='function'&&!originalRender.__feedbackWrapped){const wrapped=function(page){const result=originalRender.apply(this,arguments);if(page==='users'){filterAdminUsers(userPage);installUserPagination();}if(page==='contributions')filterAdminContributions();setTimeout(applyAllPagination,0);if(page==='operations')setTimeout(decorateActionCenter,0);return result;};wrapped.__feedbackWrapped=true;window.renderPage=wrapped;}
    const root=document.getElementById('modal-root');if(root&&window.MutationObserver)new MutationObserver(()=>setTimeout(decorateReviewModal,0)).observe(root,{childList:true,subtree:true});
    const ops=document.getElementById('di-ops-panel');if(ops&&window.MutationObserver)new MutationObserver(()=>setTimeout(decorateActionCenter,0)).observe(ops,{childList:true,subtree:true});
    document.addEventListener('click',event=>{const action=event.target.closest('[data-ops-tab]');if(action)setTimeout(decorateActionCenter,0);});
    setTimeout(()=>{if(window.currentPage==='operations')decorateActionCenter();},0);
  }
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',install,{once:true});else install();
})();
