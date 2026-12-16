// Applies the saved colour theme before the first paint so dark-mode users
// never see a flash of the light theme. Kept in sync with ThemeProvider.
(function () {
  try {
    var t = localStorage.getItem('Noooste/garage-ui-theme') || 'system';
    if (t === 'system') t = matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
    document.documentElement.classList.add(t);
    document.documentElement.style.colorScheme = t;
  } catch (e) {
    /* storage unavailable: React applies the theme once it starts */
  }
})();
