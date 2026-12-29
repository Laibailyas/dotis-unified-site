(async () => {
  const status = document.getElementById('status');
  const button = document.getElementById('download');
  const details = document.getElementById('details');
  try {
    const response = await fetch('/download/release.json', { cache: 'no-store', credentials: 'same-origin' });
    if (!response.ok) throw new Error('Unavailable');
    const release = await response.json();
    if (release.available !== true) {
      status.textContent = 'The Windows installer is not available for public download yet.';
      return;
    }
    const url = new URL(release.downloadUrl);
    if (url.protocol !== 'https:' || url.username || url.password || !/\.exe$/i.test(url.pathname)) throw new Error('Invalid installer URL');
    if (typeof release.version !== 'string' || !/^\d+\.\d+\.\d+(?:[-.][a-zA-Z0-9.-]+)?$/.test(release.version)) throw new Error('Invalid version');
    button.href = url.href;
    button.hidden = false;
    status.textContent = 'Available for Windows 10 and 11 (64-bit).';
    details.textContent = 'Version ' + release.version + (typeof release.sha256 === 'string' && /^[a-fA-F0-9]{64}$/.test(release.sha256) ? ' · SHA-256: ' + release.sha256 : '');
    details.style.overflowWrap = 'anywhere';
    details.hidden = false;
  } catch {
    status.textContent = 'Download is temporarily unavailable. Please try again later.';
  }
})();
