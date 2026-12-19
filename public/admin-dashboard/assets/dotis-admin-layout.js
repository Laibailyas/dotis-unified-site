/* Keep campaign contact details in sync with the selected charity when creating a campaign. */
(() => {
  'use strict';
  const initialized = new WeakSet();
  function initialize() {
    const form = document.querySelector('#edit-form');
    const charity = form?.querySelector('[name="charity"]');
    const website = form?.querySelector('[name="website"]');
    if (!form || !charity || !website || initialized.has(form)) return;
    initialized.add(form);
    let lastSuggested = website.value;
    website.addEventListener('input', () => { lastSuggested = null; });
    charity.addEventListener('change', () => {
      if (lastSuggested === null && website.value.trim()) return;
      const linked = D.charities.find(item => item.name === charity.value);
      website.value = linked?.website || linked?.contact || '';
      lastSuggested = website.value;
    });
  }
  new MutationObserver(initialize).observe(document.getElementById('modal-root'), {childList:true, subtree:true});
})();


/* Preserve table semantics and keep scrolling inside each record card. */
(() => {
  'use strict';
  const prepared = new WeakSet();
  function prepare(card) {
    const scroll = card.querySelector('.table-scroll');
    const table = scroll && scroll.querySelector('table');
    if (!table) return;
    if (prepared.has(card)) return;
    card.dataset.tableKind = typeof currentPage === 'string' ? currentPage : 'records';
    // Preserve the documented column order and all record fields.
    prepared.add(card);
    scroll.tabIndex = 0;
    scroll.setAttribute('role', 'region');
    scroll.setAttribute('aria-label', 'Scrollable ' + card.dataset.tableKind + ' records');
    table.querySelectorAll('td').forEach(cell => {
      // Keep long addresses readable without forcing the entire table wider.
      [...cell.childNodes].forEach(node => {
        if (node.nodeType !== Node.TEXT_NODE) return;
        const value = node.textContent.trim();
        if (!/^(?:[^\s]+@[^\s]+|(?:https?:\/\/)?[a-z0-9.-]+\.[a-z]{2,}(?:\/[^\s]*)?)$/i.test(value)) return;
        const span = document.createElement('span');
        span.className = 'table-short-value'; span.textContent = value; span.title = value;
        node.replaceWith(span);
      });
      cell.querySelectorAll('a, .di-cell-sub, .di-compact-user small').forEach(el => {
        if (el.textContent.trim()) el.title = el.textContent.trim();
      });
    });
  }
  function scan() { document.querySelectorAll('#page-content .table-card').forEach(prepare); }
  new MutationObserver(scan).observe(document.getElementById('page-content'), {childList:true});
  scan();

  document.querySelectorAll('#admin-sidebar .nav-link').forEach(link => {
    [...link.childNodes].forEach(node => {
      if (node.nodeType !== Node.TEXT_NODE || !node.textContent.trim()) return;
      const label = document.createElement('span');
      label.className = 'nav-text'; label.textContent = node.textContent.trim();
      node.replaceWith(label);
    });
  });
})();

// Keep the decision controls visible while the record scrolls behind them.
(() => {
  const root = document.getElementById('page-content');
  const observed = new WeakSet();
  function pinStart(table) {
    const first = table.rows[0]?.cells[0];
    if (!first) return;
    const room = table.parentElement.clientWidth - first.offsetWidth - (table.querySelector('th.pinned-action')?.offsetWidth || 0);
    for (const row of table.rows) if (row.cells.length > 1)
      row.cells[0].classList.toggle('fixed-start',room >= 210 && table.offsetWidth > table.parentElement.clientWidth + 1);
  }
  function pinActions() {
    root.querySelectorAll('.table-scroll table').forEach(table => {
      if (!observed.has(table)) {
        observed.add(table);
        const observer = new ResizeObserver(()=>pinStart(table));
        observer.observe(table.parentElement);
        observer.observe(table);
      }
      pinStart(table);
      const header = table.querySelector('thead th:last-child');
      if (!header || !/^(actions?|decision)$/i.test(header.textContent.trim())) return;
      header.classList.add('pinned-action');
      table.querySelectorAll('tbody tr').forEach(row => {
        if (row.cells.length === header.parentElement.cells.length)
          row.lastElementChild.classList.add('pinned-action');
      });
    });
  }
  new MutationObserver(pinActions).observe(root,{childList:true,subtree:true});
  pinActions();
})();

(() => {
  const panel = document.createElement('div');
  panel.id = 'record-options';
  panel.hidden = true;
  document.body.append(panel);
  let active;
  function close() {
    if (active) active.setAttribute('aria-expanded','false');
    active = null;
    panel.hidden = true;
    panel.textContent = '';
  }
  function scan(){
    if (active && !active.isConnected) close();
    document.querySelectorAll('#page-content .table-scroll tr').forEach(row=>{
      const buttons = [...row.querySelectorAll('button.action-icon')];
      if (buttons.length <= 3 || row.querySelector('.more-record')) return;
      const extra = buttons.slice(2);
      extra.forEach(b=>b.classList.add('secondary-command'));
      const trigger = document.createElement('button');
      trigger.type = 'button';
      trigger.className = 'icon-btn more-record';
      trigger.textContent = '•••';
      trigger.setAttribute('aria-label','More actions for '+row.cells[0].innerText.split('\n')[0]);
      trigger.setAttribute('aria-expanded','false');
      trigger.setAttribute('aria-controls',panel.id);
      buttons[1].after(trigger);
      trigger.onclick = event=>{
        event.stopPropagation();
        const open = active === trigger;
        close();
        if(open) return;
        active = trigger;
        trigger.setAttribute('aria-expanded','true');
        for(const b of extra){
          const item = document.createElement('button');
          item.type='button';
          item.className='dr-control';
          item.textContent=b.title || b.getAttribute('aria-label');
          item.disabled=b.disabled;
          item.onclick=()=>{close(); trigger.focus(); b.click();};
          panel.append(item);
        }
        panel.hidden=false;
        const r=trigger.getBoundingClientRect();
        panel.style.left=Math.max(8,r.right-panel.offsetWidth)+'px';
        panel.style.top=Math.max(8,r.bottom+panel.offsetHeight+8>innerHeight?r.top-panel.offsetHeight-5:r.bottom+5)+'px';
        panel.querySelector('button:not(:disabled)')?.focus();
      };
    });
  }
  document.addEventListener('pointerdown',e=>{if(active&&!panel.contains(e.target)&&!active.contains(e.target))close()});
  document.addEventListener('focusin',e=>{if(active&&!panel.contains(e.target)&&e.target!==active)close()});
  document.addEventListener('keydown',e=>{if(active&&e.key==='Escape'){active.focus();close()}});
  window.addEventListener('scroll',e=>{if(active&&e.target!==panel)close()},true);
  window.addEventListener('resize',close);
  new MutationObserver(scan).observe(document.getElementById('page-content'),{childList:true,subtree:true});
  scan();
})();
