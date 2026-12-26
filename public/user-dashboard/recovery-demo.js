/* Account recovery UI. Email recovery and account checks use the API service. */
(() => {
  'use strict';
  const role = document.currentScript.dataset.role;
  const admin = role === 'admin';
  const prefix = 'dotis-recovery-demo-v1:' + role;
  const $ = (s, root = document) => root.querySelector(s);
  const read = (key, fallback) => { try { return JSON.parse(dotisStore.getItem(prefix + ':' + key)) ?? fallback; } catch { return fallback; } };
  const save = (key, value) => { dotisStore.setItem(prefix + ':' + key, JSON.stringify(value)); };
  const bytes = n => crypto.getRandomValues(new Uint8Array(n));
  const hex = a => Array.from(a, x => x.toString(16).padStart(2, '0')).join('');
  const digest = async value => hex(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value))));
  const normalize = value => value.toUpperCase().replace(/[^A-F0-9]/g, '');
  async function passwordRecord(password, salt = hex(bytes(16))) {
    const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(password), 'PBKDF2', false, ['deriveBits']);
    const result = await crypto.subtle.deriveBits({name:'PBKDF2', salt:new TextEncoder().encode(salt), iterations:150000, hash:'SHA-256'}, key, 256);
    return {salt, hash:hex(new Uint8Array(result))};
  }
  window.DotisRecoveryDemo = {
    async verifyAdminPassword(password) {
      const saved = read('password', null);
      return saved ? (await passwordRecord(password, saved.salt)).hash === saved.hash : false;
    }
  };
  const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  function demoAccounts() {
    if (admin) return [{id:'admin', email:'admin@dotis.ai'}];
    if (!window.MOCK) return [];
    return Object.entries(window.MOCK).map(([identifier, data]) => {
      const saved = read('account-email:' + data.user.id, null);
      return {id:data.user.id, identifier, email:saved === null ? data.user.email : saved};
    });
  }
  function currentAccount() {
    if (admin) return demoAccounts()[0];
    return demoAccounts().find(a => a.identifier === window.S?.key);
  }
  let dialog, body, state = {};
  function close() { if (dialog?.open) dialog.close(); }
  function show(title, html) {
    if (!dialog) {
      dialog = document.createElement('dialog');
      dialog.className = 'dr-dialog';
      dialog.setAttribute('aria-labelledby','dr-title');
      dialog.innerHTML = '<header class="dr-head"><h2 id="dr-title"></h2><button type="button" class="dr-close" aria-label="Close">×</button></header><div class="dr-body"></div>';
      document.body.append(dialog);
      body = $('.dr-body', dialog);
      $('.dr-close', dialog).onclick = close;
      dialog.addEventListener('click', e => { if (e.target === dialog) close(); });
      dialog.addEventListener('close', () => { state = {}; body.innerHTML = ''; });
    }
    $('#dr-title',dialog).textContent = title;
    body.innerHTML = html;
    if (!dialog.open) dialog.showModal();
    const input = $('input:not([type=hidden])',body);
    if (input) input.focus(); else $('.dr-close',dialog).focus();
  }
  function message(text) { const el = $('.dr-message', body); if (el) el.textContent = text; }
  function bindForm(handler) {
    const form = $('form',body);
    form.addEventListener('submit', async e => {
      e.preventDefault();
      const button = $('button[type=submit]',form);
      if (button.disabled) return;
      button.disabled = true;
      try { await handler(new FormData(form)); }
      catch (error) { console.error('Recovery demo:', error); message(error instanceof Error ? error.message : 'Recovery could not be completed. Please try again.'); }
      finally { button.disabled = false; }
    });
  }
  const back = '<button type="button" class="dr-link" data-dr-back>Back to sign in</button>';
  function bindBack() { const button = $('[data-dr-back]',body); if (button) button.onclick = options; }
  function options() {
    state = {};
    show(admin ? 'Reset admin password' : 'Recover your identifier',
      '<p>Choose how to recover your account.</p><div class="dr-options">' +
      '<button type="button" data-dr-email><strong>Email recovery</strong><small>Use your account email address.</small></button>' +
      '<button type="button" data-dr-code><strong>Use a recovery code</strong><small>Enter the code saved from your account settings.</small></button></div>');
    $('[data-dr-email]',body).onclick = emailForm;
    $('[data-dr-code]',body).onclick = codeForm;
  }
  function emailForm() {
    if (admin) {
      show('Email unavailable', '<p>Email recovery is not available for this account. Please use a saved recovery code.</p>' + back);
      bindBack(); return;
    }
    show('Email recovery', '<p>Enter your account email address to request recovery.</p><form><label>Email address<input type="email" name="email" required autocomplete="email" placeholder="you@example.com"></label><button class="dr-primary" type="submit">Request recovery</button><p class="dr-message" role="status"></p></form>' + back);
    bindBack();
    bindForm(async data => {
      const email = String(data.get('email')).trim();
      await recoveryRequest('recovery-send', {email});
      recoveryCodeForm(email);
    });
  }
  async function recoveryRequest(route, data) {
    const response = await fetch('/api/' + route, {
      method: 'POST',
      headers: {'Content-Type':'application/json', 'x-dotis-panel':'user'},
      body: JSON.stringify(data),
      credentials: 'same-origin'
    });
    const result = await response.json();
    if (!response.ok) throw new Error(result.error || 'Recovery could not be completed. Please try again.');
    return result;
  }
  function recoveryCodeForm(email) {
    show('Check your email', '<p>If a verified account matches this address, a 6-digit code will be sent. Enter it below to recover your identifier.</p><form><label>6-digit code<input name="code" type="text" inputmode="numeric" autocomplete="one-time-code" pattern="[0-9]{6}" maxlength="6" required placeholder="123456"></label><button class="dr-primary" type="submit">Confirm code</button><p class="dr-message" role="status"></p></form><button type="button" class="dr-link" data-dr-resend>Resend code</button>' + back);
    bindBack();
    $('[data-dr-resend]',body).onclick = async event => {
      const button = event.currentTarget;
      button.disabled = true;
      try {
        await recoveryRequest('recovery-send', {email});
        message('If this address belongs to a verified account, a code has been sent. You can request another after one minute.');
      } catch (error) {
        message(error instanceof Error ? error.message : 'Unable to resend the code. Please try again.');
      } finally {
        button.disabled = false;
      }
    };
    bindForm(async data => {
      const result = await recoveryRequest('recovery-confirm', {
        email,
        code: String(data.get('code')).trim()
      });
      if (!result.verified) {
        message('The code is incorrect or expired. Request a new code and try again.');
        return;
      }
      showRecoveredIdentifier(result.identifier);
    });
  }
  function codeForm() {
    show('Use a recovery code', '<p>Enter the recovery code you previously saved in your account settings.</p><form><label>Recovery code<input name="code" required autocomplete="off" spellcheck="false" placeholder="XXXX-XXXX-XXXX-XXXX-XXXX-XXXX-XXXX-XXXX"></label><button class="dr-primary" type="submit">Verify code</button><p class="dr-message" role="status"></p></form>' + back);
    bindBack();
    bindForm(async data => {
      const code=String(data.get('code')).replace(/[-\s]/g,'').toLowerCase();
      const r=await dotisCall('recover',{code,identify:true})
      if(Boolean(r.admin)!==admin){message('Use the correct dashboard.');return}
      state={account:{id:r.uid,identifier:r.identifier},serverCode:code};
      finish();
    });
  }
  function consumeCode() {
    if (!state.codeId) return;
    const records = read('codes', {}); delete records[state.codeId]; save('codes', records);
    delete state.codeId;
  }
  function finish() {
    const account = state.account;
    if (!account) return;
    if (!admin) {
      consumeCode();
      showRecoveredIdentifier(account.identifier);
    } else {
      show('Choose a new password', '<form><label>New password<input name="password" type="password" minlength="12" required autocomplete="new-password"></label><label>Confirm password<input name="confirm" type="password" minlength="12" required autocomplete="new-password"></label><button class="dr-primary" type="submit">Save password</button><p class="dr-message" role="status"></p></form>' + back);
      bindBack();
      bindForm(async data => {
        const password = String(data.get('password'));
        if (password.length < 12 || password !== data.get('confirm')) { message('Use at least 12 characters and make both passwords match.'); return; }
        await dotisCall('recover',{uid:account.id,code:state.serverCode,password});
        show('Password updated', '<p>Your password has been updated. Sign in with the new password.</p><button type="button" class="dr-primary" data-dr-done>Back to sign in</button>');
        $('[data-dr-done]',body).onclick = close;
      });
    }
  }
  function showRecoveredIdentifier(identifier) {
    show('Identifier recovered', '<p>Your account identifier is ready to copy. Previous sessions have been signed out.</p><label>Account identifier<input readonly id="dr-identifier" value="' + esc(identifier) + '"></label><button type="button" class="dr-primary" data-dr-copy>Copy identifier</button><p class="dr-message" role="status"></p><button type="button" class="dr-link" data-dr-done>Done</button>');
    copyButton('#dr-identifier'); $('[data-dr-done]',body).onclick = close;
  }
  if (admin) {
    window.openPasswordModal = () => {
      show('Change admin password', '<form><label>Current password<input name="current" type="password" required autocomplete="current-password"></label><label>New password<input name="password" type="password" minlength="12" required autocomplete="new-password"></label><label>Confirm password<input name="confirm" type="password" minlength="12" required autocomplete="new-password"></label><button class="dr-primary" type="submit">Save password</button><p class="dr-message" role="status"></p></form>');
      bindForm(async data => {

        const password = String(data.get('password'));
        if (password.length < 12 || password !== data.get('confirm')) { message('Use at least 12 characters and make both passwords match.'); return; }
        await dotisCall('security',{current:data.get('current'),password});
        show('Password updated', '<p>Your password has been updated.</p><button type="button" class="dr-primary" data-dr-done>Done</button>');
        $('[data-dr-done]',body).onclick = close;
      });
    };
  }
  function copyButton(selector) {
    $('[data-dr-copy]',body).onclick = async () => {
      const input = $(selector,body);
      try { await navigator.clipboard.writeText(input.value); message('Copied.'); }
      catch { if(input.select){input.focus();input.select();}else{const range=document.createRange();range.selectNodeContents(input);const selection=window.getSelection();selection.removeAllRanges();selection.addRange(range);} message('Select and copy the text.'); }
    };
  }
  function setup() {
    const account = currentAccount();
    if (!account) return;
    const existing = !!read('codes', {})[account.id];
    show('Recovery code', '<p>' + (existing ? 'A recovery code is already set. Generating a new one replaces it.' : (admin ? 'Save this code privately to recover your admin password.' : 'Save this code privately. Using it replaces your identifier.')) + '</p><label>' + (admin ? 'Current password' : 'Identifier') + '<input type="password" id="confirm-identifier" autocomplete="' + (admin ? 'current-password' : 'off') + '"></label><button type="button" class="dr-primary" data-dr-generate>' + (existing ? 'Replace recovery code' : 'Generate recovery code') + '</button><p class="dr-message" role="status"></p><p class="dr-note">Save the code somewhere private before closing.</p>');
    $('[data-dr-generate]',body).onclick = async () => {
      const button = $('[data-dr-generate]',body); button.disabled = true;
      try {
        const raw=(await dotisCall('security',{current:$('#confirm-identifier',body).value.trim()})).code;
        const records = read('codes', {}); records[account.id] = await digest(raw); save('codes', records);
        const code = raw.match(/.{4}/g).join('-');
        show('Save your recovery code', '<p>Copy or download this code now. It will be hidden when you close this window.</p><label>Recovery code<output id="dr-new-code">' + code + '</output></label><div class="dr-actions"><button type="button" class="dr-primary" data-dr-copy>Copy code</button><button type="button" class="dr-secondary" data-dr-download>Download .txt</button></div><p class="dr-message" role="status"></p><button type="button" class="dr-link" data-dr-done>Done</button>');
        copyButton('#dr-new-code');
        $('[data-dr-download]',body).onclick = () => {
          const url = URL.createObjectURL(new Blob(['Dotis recovery code\n' + code + '\n'],{type:'text/plain'}));
          const link = document.createElement('a'); link.href = url; link.download = 'dotis-recovery-code.txt'; link.click(); setTimeout(() => URL.revokeObjectURL(url),1000);
        };
        $('[data-dr-done]',body).onclick = close;
      } catch(e) { message(e.message||'Unable to generate code.'); button.disabled = false; }
    };
  }
  function mount() {
    const host = admin ? (window.currentPage === 'settings' ? $('#page-content') : null) : $('#page-profile .cols > .col-stack');
    // currentPage is a global lexical binding in the admin dashboard.
    const target = admin ? (typeof currentPage !== 'undefined' && currentPage === 'settings' ? $('#page-content') : null) : host;
    if (!target || $('.dr-settings-card',target)) return;
    const card = document.createElement('section'); card.className = 'dr-settings-card';
    card.innerHTML = '<div><h3>Account recovery</h3><p>Set up a private recovery code for your account.</p></div><button type="button" class="dr-secondary" data-dr-setup>Manage recovery code</button>';
    target.append(card);
    $('[data-dr-setup]',card).onclick = setup;
  }
  document.addEventListener('click', e => {
    if (e.target.closest(admin ? '#di-admin-forgot-password' : '#dotis-recover-identifier')) {
      e.preventDefault(); e.stopImmediatePropagation(); options();
    }
  }, true);
  const init = () => {
    mount();
    if (admin) {
      const host = $('#page-content');
      if (host) new MutationObserver(mount).observe(host,{childList:true});
    }
  };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded',init,{once:true}); else init();
})();
