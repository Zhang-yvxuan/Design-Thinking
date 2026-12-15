/* RideFollow landing page interactions: sticky nav state, lightbox for figures */
(function () {
  'use strict';

  const nav = document.querySelector('.site-nav');
  if (nav) {
    const paint = () => nav.toggleAttribute('data-stuck', window.scrollY > 8);
    window.addEventListener('scroll', paint, { passive: true });
    paint();
  }

  const dialog = document.getElementById('lightbox');
  if (!dialog) return;
  const img = document.getElementById('lightboxImg');
  const cap = document.getElementById('lightboxCap');
  const closeBtn = document.getElementById('lightboxClose');
  let opener = null;

  document.addEventListener('click', (event) => {
    const trigger = event.target.closest('[data-full]');
    if (!trigger) return;
    opener = trigger;
    const source = trigger.querySelector('img');
    img.src = trigger.dataset.full;
    img.alt = source ? source.alt : trigger.dataset.caption || '';
    cap.textContent = trigger.dataset.caption || '';
    if (typeof dialog.showModal === 'function') dialog.showModal();
    else dialog.setAttribute('open', '');
  });

  function close() {
    if (typeof dialog.close === 'function') dialog.close();
    else dialog.removeAttribute('open');
  }

  closeBtn.addEventListener('click', close);
  dialog.addEventListener('click', (event) => { if (event.target === dialog) close(); });
  dialog.addEventListener('close', () => {
    img.removeAttribute('src');
    img.alt = '';
    if (opener) { opener.focus({ preventScroll: true }); opener = null; }
  });
})();
