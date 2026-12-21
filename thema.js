// Farbwelt vor dem ersten Zeichnen setzen (eigene Datei wegen der Content-Security-Policy: keine Inline-Skripte)
(function () {
  var t = 'lapis';
  try { t = localStorage.getItem('thema') || 'lapis'; } catch (e) { /* z. B. privater Modus */ }
  if (!/^(lapis|smaragd|isfahan|nacht)$/.test(t)) t = 'lapis';
  document.documentElement.dataset.thema = t;
  var f = { lapis: '#1d3b72', smaragd: '#0f5a46', isfahan: '#1f4e9c', nacht: '#070b1c' }[t];
  var m = document.querySelector('meta[name=theme-color]');
  if (f && m) m.content = f;
})();
