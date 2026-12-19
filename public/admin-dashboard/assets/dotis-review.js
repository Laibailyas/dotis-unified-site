/* Overview reports use the same contribution records as the detail views. */
function reviewAnalyticsMarkup(exportRows = false) {
  let conversion={rate:1,currency:'USD'};
  try { conversion=JSON.parse(localStorage.getItem('dotis-admin-impact-conversion')||'null')||conversion; } catch (_) {}
  const rate=Number(conversion.rate)>0?Number(conversion.rate):1, currency=conversion.currency||'USD';
  const records=D.contributions, charities=new Map(), campaigns=new Map(), contributors=new Map(), countries=new Map(), payout=new Map();
  const dates=records.map(r=>new Date(r.date)).filter(d=>!Number.isNaN(d.getTime()));
  const latest=dates.length?new Date(Math.max(...dates.map(d=>d.getTime()))):new Date();
  const month=latest.toLocaleDateString('en-US',{month:'long',year:'numeric'});
  const add=(map,key,amount)=>map.set(key,(map.get(key)||0)+amount);
  const countryOf=user=>String(user?.country||user?.geo?.split(',').slice(-1)[0]||'Unknown').trim();
  D.users.forEach(user=>{const key=countryOf(user);if(!countries.has(key))countries.set(key,{users:0,points:0});countries.get(key).users++;});
  records.forEach(r=>{
    const n=Number(r.points)||0, user=D.users.find(u=>u.email===r.email), key=countryOf(user), date=new Date(r.date);
    add(charities,r.charity||'Unknown',n);
    if(r.campaign&&r.campaign!=='—')add(campaigns,r.campaign,n);
    add(contributors,r.user||'Unknown',n);
    if(!countries.has(key))countries.set(key,{users:0,points:0});
    countries.get(key).points+=n;
    if(date.getFullYear()===latest.getFullYear()&&date.getMonth()===latest.getMonth()){
      const p=payout.get(r.charity)||{recorded:0,pending:0};
      p[r.status==='Recorded'?'recorded':'pending']+=n;payout.set(r.charity,p);
    }
  });
  const ranked=map=>[...map].sort((a,b)=>b[1]-a[1]);
  const pts=n=>Number(n).toLocaleString('en-US',{maximumFractionDigits:2})+' pts';
  const money=n=>{try{return new Intl.NumberFormat('en-US',{style:'currency',currency}).format(n*rate)}catch(_){return (n*rate).toFixed(2)+' '+currency}};
  const bars=(title,map,limit)=>{const rows=ranked(map).slice(0,limit),max=rows[0]?.[1]||1;return '<section class="review-analytics-card"><h2>'+esc(title)+'</h2><div class="review-analytics-list">'+rows.map(([name,n])=>'<div class="review-analytics-row"><div><span>'+esc(name)+'</span><strong>'+pts(n)+'</strong></div><span class="review-analytics-track"><i style="width:'+Math.min(100,n/max*100)+'%"></i></span></div>').join('')+'</div></section>'};
  const countryRows=[...countries].sort((a,b)=>b[1].points-a[1].points).map(([name,c])=>'<tr><td>'+esc(name)+'</td><td>'+c.users+'</td><td>'+pts(c.points)+'</td></tr>').join('');
  const payoutRows=[...payout].sort((a,b)=>b[1].recorded-a[1].recorded).map(([name,p])=>'<tr><td>'+esc(name)+'</td><td>'+money(p.recorded)+'</td><td>'+money(p.pending)+'</td></tr>').join('');
  const table=(title,sub,heads,rows)=>'<section class="review-analytics-card"><h2>'+esc(title)+'</h2><p>'+esc(sub)+'</p><div class="review-analytics-table"><table><thead><tr>'+heads.map(h=>'<th>'+esc(h)+'</th>').join('')+'</tr></thead><tbody>'+rows+'</tbody></table></div></section>';
  const palette=['#e12612','#bd8250','#527b60','#657ab0','#9b769d','#a59b78','#759da2'];
  const charityRanks=ranked(charities), total=charityRanks.reduce((sum,row)=>sum+row[1],0);
  if (exportRows) {
    const pointsRows = map => ranked(map).map(([title,value])=>({title,value:pts(value)}));
    return [
      {title:'Points per charity',meta:pts(total)+' · '+records.length+' contributions',rows:charityRanks.map(([title,n])=>({title,value:pts(n),progress:total?n/total*100:0,tag:(total?n/total*100:0).toFixed(1)+'%',tone:'green'}))},
      {title:'Top campaigns',meta:'Contribution points',rows:pointsRows(campaigns)},
      {title:'Top contributors',meta:'Contribution points',rows:pointsRows(contributors)},
      {title:'Users and points by country',meta:'All contribution records',rows:[...countries].sort((a,b)=>b[1].points-a[1].points).map(([title,c])=>({title,value:pts(c.points),tag:c.users+(c.users===1?' user':' users'),tone:'green'}))},
      {title:'Month-end payout by charity',meta:month+' · '+rate+' '+currency+' per point',rows:[...payout].sort((a,b)=>b[1].recorded-a[1].recorded).map(([title,v])=>({title,subtitle:'Pending review · '+money(v.pending),value:money(v.recorded),tag:'Recorded',tone:'green'}))}
    ];
  }
  let offset=0;
  const segments=charityRanks.map(([name,n],i)=>{
    const start=offset;offset+=total?n/total*100:0;
    return palette[i%palette.length]+' '+start+'% '+offset+'%';
  });
  const donut='<section class="review-analytics-card"><h2>Points per charity</h2><p>Share of all recorded points</p><div class="review-donut-layout"><div class="review-donut" role="img" aria-label="'+esc('Total '+pts(total))+'" style="background:'+(total?'conic-gradient('+segments.join(',')+')':'var(--border)')+'"><span><strong>'+fmt(total)+'</strong><small>Points</small></span></div><div class="review-donut-legend">'+charityRanks.map(([name,n],i)=>'<div><i style="background:'+palette[i%palette.length]+'"></i><span>'+esc(name)+'</span><strong>'+pts(n)+'</strong></div>').join('')+'</div></div></section>';
  const rankedList='<section class="review-analytics-card"><h2>Top contributors</h2><p>By contribution points</p><div class="review-ranked-list">'+ranked(contributors).slice(0,5).map(([name,n],i)=>'<div><span class="review-rank">'+(i+1)+'</span><span>'+esc(name)+'</span><strong>'+pts(n)+'</strong></div>').join('')+'</div></section>';
  const countryTable=table('Users and points by country','Account locations and all contribution records, including those awaiting review.',['Country','Users','Points'],countryRows);
  const payoutTable=table('Month-end payout by charity',month+' · Estimated at '+rate+' '+currency+' per point. Pending amounts require review.',['Charity','Recorded value','Pending value'],payoutRows);
  return '<section class="review-analytics" aria-label="Impact breakdown"><div class="review-analytics-heading"><h2>Impact breakdown</h2><p>All available contribution records · '+records.length+' records</p></div><div class="review-analytics-grid">'+
    '<div class="review-analytics-column">'+donut+rankedList+'</div><div class="review-analytics-column">'+bars('Top campaigns',campaigns,5)+countryTable+'</div>'+payoutTable.replace('review-analytics-card','review-analytics-card review-payout-card')+'</div></section>';
}
