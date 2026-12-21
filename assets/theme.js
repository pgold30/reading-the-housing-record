// Light-only stub retained for cached pages; dark mode has been removed.
document.documentElement.removeAttribute("data-theme");
try {
  localStorage.removeItem("nyhd-theme");
  localStorage.removeItem("nch_theme");
} catch {}

// Keep the links available if JavaScript fails or the viewport changes.
const compactScreen = window.matchMedia('(max-width: 650px)');
function addDisclosure(selector, label, id) {
  const links = document.querySelector(selector);
  if (!links || !getComputedStyle(links).getPropertyValue('--nyhd-menu')) return;
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'mobile-disclosure';
  button.textContent = label;
  links.id ||= id;
  button.setAttribute('aria-controls', links.id);
  const show = open => button.setAttribute('aria-expanded', String(open));
  show(false);
  links.before(button);
  button.addEventListener('click', () => show(button.getAttribute('aria-expanded') !== 'true'));
  links.addEventListener('click', event => {
    if (event.target.closest('a')) show(false);
  });
  document.addEventListener('keydown', event => {
    if (event.key === 'Escape' && compactScreen.matches && button.getAttribute('aria-expanded') === 'true') {
      show(false);
      button.focus();
    }
  });
  document.addEventListener('click', event => {
    if (!button.contains(event.target) && !links.contains(event.target)) show(false);
  });
}
addDisclosure('.site-nav', 'Menu', 'primary-links');
addDisclosure('.hub-subnav-inner', 'Second-home tax guides', 'tax-guide-links');
