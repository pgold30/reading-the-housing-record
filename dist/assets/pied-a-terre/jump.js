(() => {
  function reveal() {
    const target = document.getElementById(location.hash.slice(1));
    const details = target?.closest('details');
    if (details) {
      details.open = true;
      target.scrollIntoView();
    }
  }
  window.addEventListener('hashchange', reveal);
  reveal();
})();
