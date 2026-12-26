(() => {
  'use strict';
  const normalize = value => String(value || '').toLowerCase().trim().replace(/\s+/g, ' ');
  function control(label, placeholder, compact = false) {
    const wrap = document.createElement('div');
    wrap.className = 'dotis-list-search';
    const input = document.createElement('input');
    input.type = 'search';
    input.placeholder = placeholder;
    input.setAttribute('aria-label', label);
    const count = document.createElement('span');
    count.className = 'dotis-search-count';
    count.setAttribute('role','status');
    if (compact) {
      wrap.classList.add('is-header-search');
      wrap.append(input, count);
    } else {
      const field = document.createElement('label');
      field.textContent = label;
      field.append(input);
      wrap.append(field, count);
    }
    return {wrap,input,count};
  }
  function connect(input, count, getRows) {
    function filter() {
      const query = normalize(input.value);
      const rows = [...getRows()];
      let matches = 0;
      rows.forEach(row => {
        const match = !query || normalize(row.textContent).includes(query);
        row.classList.toggle('search-excluded', !match);
        if (match) matches++;
      });
      count.textContent = query ? matches + ' of ' + rows.length + ' shown' : '';
    }
    input.addEventListener('input', filter);
    return filter;
  }
  window.dotisAttachOpsSearch = function(host, tab) {
    let existing = host.previousElementSibling;
    if (!existing || !existing.classList.contains('dotis-ops-search')) {
      const ui = control('Search Action Center','Search this section...');
      ui.wrap.classList.add('dotis-ops-search');
      host.before(ui.wrap);
      existing = ui.wrap;
    }
    const old = existing.querySelector('input');
    const input = old.cloneNode(true);
    old.replaceWith(input);
    input.value = '';
    const count = existing.querySelector('[role=status]');
    count.textContent = '';
    connect(input,count,()=>host.querySelectorAll('.di-action-row,.di-review-queue-row,.di-exception-row,.di-flag-card,.di-audit-table tbody tr'));
  };
  function scan() {
    const root = document.getElementById('page-content');
    if (!root) return;
    // Categories & settings has add-category and add-country fields, not record search.
    if (root.querySelector('.page-head h1')?.textContent.trim() === 'Categories & settings') {
      root.querySelectorAll('input[type="search"]').forEach(input => {
        const control = input.closest('.dotis-list-search, .searchbox, label');
        if (control) control.remove();
        else input.remove();
      });
    }
    root.querySelectorAll('.di-proof-panel').forEach(panel=>{
      if (panel.querySelector('.dotis-list-search')) return;
      const evidence = panel.classList.contains('di-proof-records-card');
      const head = panel.querySelector('.card-head');
      if (!head) return;
      const label = evidence ? 'Search uploaded evidence' : 'Search proof requests';
      const placeholder = evidence ? 'Reference, charity or file...' : 'Request, user or charity...';
      const ui = control(label,placeholder,true);
      head.classList.add('has-inline-search');
      head.append(ui.wrap);
      connect(ui.input,ui.count,()=>panel.querySelectorAll('tbody tr'));
    });
  }
  new MutationObserver(scan).observe(document.getElementById('page-content'),{childList:true,subtree:true});
  scan();
})();
