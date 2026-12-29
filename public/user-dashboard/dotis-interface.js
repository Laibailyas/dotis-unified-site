/* Give icon-only close controls a consistent, accessible cross. */
(function () {
  'use strict';
  const selector = 'button[aria-label^="Close" i]:not(#closeNav),button[data-close-submission],button[data-close-recovery],button.modal-close,button.di-modal-close,button.report-close,button.dr-close';
  function decorate(button) {
    if (button.hasAttribute('data-dotis-close')) return;
    const text = button.textContent.trim();
    if (text && !/^[×✕✖x]$/i.test(text)) return;
    if (!text && !button.querySelector('svg')) return;
    button.setAttribute('data-dotis-close', '');
    if (!button.getAttribute('aria-label')) button.setAttribute('aria-label', 'Close');
    const ns = 'http://www.w3.org/2000/svg';
    const svg = document.createElementNS(ns, 'svg');
    svg.setAttribute('viewBox', '0 0 24 24');
    svg.setAttribute('aria-hidden', 'true');
    const path = document.createElementNS(ns, 'path');
    path.setAttribute('d', 'M6 6l12 12M18 6 6 18');
    svg.appendChild(path);
    button.textContent = ''; button.appendChild(svg);
  }
  function scan(root) {
    if (root.nodeType !== 1 && root.nodeType !== 9) return;
    if (root.matches && root.matches(selector)) decorate(root);
    root.querySelectorAll(selector).forEach(decorate);
  }
  scan(document);
  new MutationObserver(records => records.forEach(record => record.addedNodes.forEach(scan)))
    .observe(document.body, {childList:true, subtree:true});
})();
