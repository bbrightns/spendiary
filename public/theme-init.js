// Apply theme before React loads to prevent flash of wrong theme.
// A file instead of an inline script, so the Content-Security-Policy can allow scripts from 'self' only.
;(function () {
  var t = 'light'
  var look = 'classic'
  try {
    t = localStorage.getItem('spendiary.theme') || 'light'
    look = localStorage.getItem('spendiary.look') || 'classic'
  } catch (e) {
    // Storage blocked (private mode, site data off): keep the light Classic theme
  }
  var dark = t === 'dark' || (t === 'system' && window.matchMedia('(prefers-color-scheme: dark)').matches)
  var mochi = look === 'mochi'
  if (dark) document.documentElement.classList.add('dark')
  if (mochi) document.documentElement.classList.add('look-mochi')
  var meta = document.querySelector('meta[name="theme-color"]')
  if (meta) meta.setAttribute('content', mochi ? (dark ? '#1c1526' : '#fff5f2') : dark ? '#0f1117' : '#fbfbfd')
})()
