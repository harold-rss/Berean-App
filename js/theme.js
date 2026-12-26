// Runs before the page is drawn, so Night never flashes Day first. Kept as its own small file
// (not inline) so the page's security policy can refuse every inline script.
(function () {
  try {
    var t = localStorage.theme || (localStorage.night === '1' ? 'night' : localStorage.night === '0' ? 'day' : 'system');
    if (t === 'night' || (t === 'system' && matchMedia('(prefers-color-scheme: dark)').matches)) {
      document.documentElement.classList.add('night');
      document.getElementById('color-scheme').content = 'dark';
      document.getElementById('theme-color').content = '#0F2238';
    }
    var z = parseFloat(localStorage.bereanZoom);
    if (z > 0.8 && z < 1.5) document.documentElement.style.fontSize = z * 100 + '%';
  } catch (e) { /* private mode */ }
})();
