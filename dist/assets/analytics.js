// Public Cloudflare site token, not an account credential. Respect browser opt-outs.
if (['nychousingdata.com', 'www.nychousingdata.com'].includes(location.hostname)
    && navigator.doNotTrack !== '1' && !navigator.globalPrivacyControl) {
  const beacon = document.createElement('script');
  beacon.type = 'module';
  beacon.src = 'https://static.cloudflareinsights.com/beacon.min.js';
  beacon.dataset.cfBeacon = JSON.stringify({token:'d1216bcae9cb43de89f821d3bb3bf65f'});
  document.body.append(beacon);
}

// Collapsible mobile navigation menu & tax-guide subnav disclosure (kept here so all pages load it).
(() => {
  const compactScreen = window.matchMedia('(max-width: 650px)');
  function addDisclosure(selector, label, id) {
    const links = document.querySelector(selector);
    if (!links || !getComputedStyle(links).getPropertyValue('--nyhd-menu')) return;
    if (links.previousElementSibling && links.previousElementSibling.classList.contains('mobile-disclosure')) return;
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'mobile-disclosure';
    button.textContent = label;
    links.id ||= id;
    button.setAttribute('aria-controls', links.id);
    const show = (open) => button.setAttribute('aria-expanded', String(open));
    show(false);
    links.before(button);
    button.addEventListener('click', () => show(button.getAttribute('aria-expanded') !== 'true'));
    links.addEventListener('click', (event) => {
      if (event.target.closest('a')) show(false);
    });
    document.addEventListener('keydown', (event) => {
      if (event.key === 'Escape' && compactScreen.matches && button.getAttribute('aria-expanded') === 'true') {
        show(false);
        button.focus();
      }
    });
    document.addEventListener('click', (event) => {
      if (!button.contains(event.target) && !links.contains(event.target)) show(false);
    });
  }
  addDisclosure('.site-nav', 'Menu', 'primary-links');
  addDisclosure('.hub-subnav-inner', 'Second-home tax guides', 'tax-guide-links');
})();
