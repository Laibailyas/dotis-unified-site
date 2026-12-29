/* Keep monospace restricted to standalone identifiers and numeric values. */
(function () {
  'use strict';
  const candidates = '.mono, .proof-ref, .key-val';
  const code = /^(?:[a-z]{2,8}[-_][a-z0-9_-]+|dts_[\w.…-]+|(?:\d{1,3}\.){3}\d{1,3}|[+-]?\d[\d,.]*(?:\s*(?:pts|%))?)$/i;
  function update(element) {
    if (!element || !element.matches(candidates)) return;
    const value = element.textContent.trim();
    if (!element.children.length && code.test(value)) element.setAttribute('data-dotis-code', '');
    else element.removeAttribute('data-dotis-code');
  }
  function scan(root) {
    if (root.nodeType !== 1 && root.nodeType !== 9) return;
    if (root.matches && root.matches(candidates)) update(root);
    root.querySelectorAll(candidates).forEach(update);
  }
  scan(document);
  new MutationObserver(records => {
    records.forEach(record => {
      const parent = record.target.nodeType === 1 ? record.target : record.target.parentElement;
      if (parent) update(parent.closest(candidates));
      record.addedNodes.forEach(scan);
    });
  }).observe(document.body, {childList:true, subtree:true, characterData:true});
})();
