// Run before styles load so signed-out pages start in the last appearance used here.
function applyReaderAppearance(appearance, remember = true) {
  const mode = appearance === 'dark' ? 'dark' : 'light';
  document.documentElement.dataset.appearance = mode;
  const chrome = document.querySelector('meta[name="theme-color"]');
  if (chrome) {
    chrome.dataset.light ??= chrome.content;
    chrome.content = mode === 'dark' ? '#301317' : chrome.dataset.light;
  }
  if (remember) {
    try { localStorage.setItem('dudian.appearance', mode); } catch { /* Storage may be disabled. */ }
  }
}
try { applyReaderAppearance(localStorage.getItem('dudian.appearance'), false); }
catch { applyReaderAppearance('light', false); }
