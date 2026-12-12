// Theme cycle: System -> Light -> Dark. Runs in <head> so the saved theme applies before first paint.
(function () {
  var modes = ['system', 'light', 'dark'];
  var labels = { system: 'System', light: 'Light', dark: 'Dark' };
  var root = document.documentElement;
  var mode = 'system';
  try { mode = localStorage.getItem('theme') || 'system'; } catch (e) {}
  if (modes.indexOf(mode) < 0) mode = 'system';

  function apply() {
    root.classList.remove('light', 'dark');
    if (mode !== 'system') root.classList.add(mode);
    root.dataset.theme = mode;
    var button = document.getElementById('theme-toggle');
    if (button) button.setAttribute('aria-label', 'Theme: ' + labels[mode]);
  }

  apply();
  document.addEventListener('DOMContentLoaded', function () {
    apply();
    document.getElementById('theme-toggle').addEventListener('click', function () {
      mode = modes[(modes.indexOf(mode) + 1) % modes.length];
      try { localStorage.setItem('theme', mode); } catch (e) {}
      apply();
    });
  });
})();
