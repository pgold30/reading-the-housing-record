// Manual Bat-Signal dark/light theme toggle, respecting OS preference unless chosen explicitly.
(() => {
  const KEY = 'nyhd-theme';
  const root = document.documentElement;
  const mql = window.matchMedia('(prefers-color-scheme: dark)');

  function effectiveTheme() {
    const t = root.dataset.theme;
    if (t === 'dark' || t === 'light') return t;
    return mql.matches ? 'dark' : 'light';
  }

  function syncButtons() {
    const dark = effectiveTheme() === 'dark';
    document.querySelectorAll('[data-theme-toggle]').forEach((btn) => {
      btn.setAttribute('aria-pressed', String(dark));
      btn.setAttribute('aria-label', dark ? 'Switch to light mode' : 'Switch to dark mode');
      btn.title = dark ? 'Switch to light mode' : 'Switch to dark mode';
    });
  }

  function handleClick(btn) {
    const next = effectiveTheme() === 'dark' ? 'light' : 'dark';
    root.dataset.theme = next;
    try {
      localStorage.setItem(KEY, next);
    } catch {}
    syncButtons();
    if (next === 'dark') {
      btn.classList.remove('is-beaming');
      void btn.offsetWidth;
      btn.classList.add('is-beaming');
    }
  }

  document.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-theme-toggle]');
    if (btn) handleClick(btn);
  });

  if (typeof mql.addEventListener === 'function') {
    mql.addEventListener('change', syncButtons);
  }
  syncButtons();
})();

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
