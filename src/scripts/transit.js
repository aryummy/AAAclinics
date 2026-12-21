// Page curtain, leaving. An ordinary click on a link to another page of this site raises the sheet, then navigates.
// The arriving half runs before first paint (inline script in Base.astro); the look is the last block of global.css.
const root = document.documentElement, calm = matchMedia('(prefers-reduced-motion: reduce)');
let dest = '', go = 0, giveBack = 0; // where to, the timer that leaves, the timer that hands the page back
const forget = () => { try { sessionStorage.removeItem('aaa-nav'); } catch {} };
const reset = () => { clearTimeout(go); clearTimeout(giveBack); go = giveBack = 0; dest = ''; delete root.dataset.nav; };

addEventListener('click', (e) => {
  const a = e.target.closest?.('a[href]');
  if (root.dataset.app) return; // run as an app (home screen or the iPhone app): no curtain and no wait, the link just goes
  if (!a || e.defaultPrevented || e.button || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || calm.matches) return;
  if ((a.target && a.target !== '_self') || a.hasAttribute('download') || !/^https?:$/.test(a.protocol)) return; // new tabs, downloads, mailto and tel: this tab stays where it is
  const here = a.origin === location.origin && a.pathname === location.pathname && a.search === location.search; // a #hash jump
  if (here || a.origin !== location.origin || /\.(?!html?$)\w+$/.test(a.pathname) || root.dataset.nav === 'in') { // not ours: this page, another site, a file, or a click while the sheet is still lifting
    if (dest) { forget(); reset(); } // and it overrules a page change that was waiting
    return;
  }
  e.preventDefault();
  if (dest) { if (a.href !== dest) { dest = a.href; if (!go) location.href = dest; } return; } // a second link while the sheet is up: the later one wins
  dest = a.href;
  try { sessionStorage.setItem('aaa-nav', Date.now()); } catch {}
  root.dataset.nav = 'out';
  go = setTimeout(() => { go = 0; location.href = dest; }, 330); // the sheet is all but closed by now. A timer, not animationend: the page always changes
  giveBack = setTimeout(() => { forget(); root.dataset.nav = 'back'; giveBack = setTimeout(reset, 700); }, 5000); // stopped or stalled: the sheet drops and hands the page back
});
addEventListener('pageswap', (e) => { if (root.dataset.nav === 'out') e.viewTransition?.skipTransition(); }); // the sheet replaces the cross-fade
addEventListener('pagehide', (e) => { if (e.persisted) reset(); }); // kept for the back button: store it without the sheet
addEventListener('pageshow', (e) => { if (e.persisted) reset(); });
