// Styles for the Family Library page, modeled on the Steam store's search page. Controls are
// Steam's own components, lightly restyled to match the store; the result rows and sidebar
// blocks are layout only. Everything is scoped under .flt (or prefixed flt-) so nothing leaks into
// the rest of the Steam client.
export const STYLES = `
.flt-page { height:100%; min-height:0; display:flex; flex-direction:column; }
.flt { --bg:#1b2838; --block:rgba(0,0,0,.2); --line:#2a475e; --text:#c6d4df; --muted:#8f98a0;
  --dim:#56707f; --link:#67c1f5; --field:#16293b; --field-line:#2c4d6a; --hi:#3d8bc9;
  background:var(--bg); color:var(--text);
  font-family:"Motiva Sans", Arial, Helvetica, sans-serif; font-size:13px; font-weight:400; line-height:1.4;
  display:flex; flex-direction:column; height:100%; min-height:0; width:100%; min-width:0; overflow:hidden;
  box-sizing:border-box; }
.flt * { box-sizing:border-box; }
/* No scroll anchoring: when a filter adds games above the ones in view, the browser would keep those
   in place and jump far down the list. The page keeps its scroll position instead. */
.flt, .flt * { overflow-anchor:none; }
.flt b, .flt strong { font-weight:500; }
/* Header band like the store's "All Products": lined up with the results, on a blue band that
   fades out at both ends. */
.flt .top { padding:12px 24px 0; }
/* Big Picture's header bar floats over the top of the page. */
.flt.gamepad .top { padding-top:calc(var(--basicui-header-height, 64px) + 12px); }
.flt .top-inner { display:flex; align-items:center; gap:14px; max-width:1240px; margin:0 auto; padding:16px 0;
  background:linear-gradient(90deg, rgba(35,63,92,0) 0%, #233f5c 25%, #233f5c 75%, rgba(35,63,92,0) 100%); }
.flt .logo { flex:none; }
.flt .titles { flex:1; min-width:0; }
.flt h1 { margin:0; font-size:20px; font-weight:300; color:var(--text); letter-spacing:.2px; }
.flt h2 { margin:0 0 10px; color:#fff; font-size:16px; font-weight:400; }
.flt .sub { color:var(--muted); font-size:12px; }
.flt .body { flex:1; min-width:0; overflow:auto; padding:14px 24px 20px; }
/* Inside Big Picture's library tabs: the tab scrolls the page, pads its sides and shows its name. */
.flt.embedded { height:auto; overflow:visible; background:transparent; }
.flt.embedded .body { flex:none; overflow:visible; padding:8px 0 24px; }
.flt.embedded .footer { margin-top:8px; background:none; }
/* The page with a controller (Big Picture, Game Mode): Steam's button bar covers the bottom of the
   window, so the list ends above it, on a solid strip behind the bar. A margin wherever a game is
   scrolled to keeps part of the games around it in view, a sign that the list goes on. */
.flt.gamepad:not(.embedded) { border-bottom:var(--basicui-footer-height, 42px) solid #000;
  height:calc(100% - var(--flt-overhang, 0px)); }
.flt.gamepad:not(.embedded) .body { scroll-padding:48px 0; }
/* There the footer would sit just above Steam's bar, so it is left out. Its parts are elsewhere: the
   unofficial notice beside the plugin's settings, Support this project in the page's Options menu,
   and the version in the plugin list. */
.flt.gamepad:not(.embedded) .footer { display:none; }
/* Below the banner, the page's tiles sit on the dark background of Steam's own library tabs. */
.flt.tiles:not(.embedded) .body { background:linear-gradient(#080c11, #0d1219); }
.flt .muted { color:var(--muted); }
.flt .spacer { flex:1; }

/* Steam's DialogButton, restyled like the store's buttons. Classes are repeated to outrank
   Steam's own button rules; it also takes no padding outside Steam's dialog containers. */
.flt.flt button.btn.btn { width:auto; flex:none; min-width:0; margin:0; padding:5px 14px; line-height:18px;
  font-size:13px; font-weight:400; text-align:center; border:none; border-radius:2px; box-shadow:none; box-sizing:border-box;
  background:rgba(103,193,245,.2); color:var(--link); }
.flt.flt button.btn.btn:hover:not(:disabled), .flt.flt button.btn.btn.gpfocus {
  background:linear-gradient(-60deg, #417a9b 5%, #67c1f5 95%); color:#fff; }
.flt.flt button.btn.primary.primary { background:linear-gradient(90deg, #06bfff 0%, #2d73ff 100%); color:#fff; }
.flt.flt button.btn.primary.primary:hover:not(:disabled), .flt.flt button.btn.primary.primary.gpfocus {
  background:linear-gradient(90deg, #06bfff 30%, #2d73ff 100%); filter:brightness(1.1); }
.flt.flt button.btn.btn:disabled { opacity:.5; cursor:default; }
.flt.flt button.btn.wide { display:block; width:auto; align-self:stretch; }

/* Steam's TextField and Dropdown, given the store's blue input look. */
.flt .field { display:inline-block; }
.flt.flt .field input { height:30px; padding:0 8px; font-size:13px; color:#fff; background:var(--field);
  border:1px solid var(--field-line); border-radius:3px; box-shadow:inset 1px 1px 2px rgba(0,0,0,.4); }
.flt.flt .field input:focus { border-color:var(--link); outline:none; }
.flt.flt .field input:disabled { opacity:.5; }
.flt .field input::placeholder { color:#55728d; font-style:italic; }
.flt.flt .field.dd > * { height:26px; min-height:0; padding:0 8px; display:flex; align-items:center; overflow:hidden;
  font-size:13px; color:var(--link); background:rgba(103,193,245,.2); border:none; border-radius:2px; box-shadow:none; }
.flt.flt .field.dd > * * { min-height:0; padding-top:0; padding-bottom:0; line-height:26px; }
/* Small number fields use the store's darker bevelled input, like its "search for more tags" box. */
.flt.flt .field.num input { height:26px; color:#c6d4df; background:#16202d; border:1px solid #0e141b; border-radius:3px;
  box-shadow:1px 1px 0 #45556c; }
.flt .field.num { width:64px; }
/* Steam's TextField wrapper has its own minimum width; let the small number fields shrink to fit. */
.flt .field.num * { min-width:0; max-width:100%; }
.flt .field.num input { width:100%; }
.flt .field.mode { width:100px; }
.flt .field.sort { width:150px; }
.flt .field.search { flex:1; max-width:340px; }
.flt .field.grow { flex:1; }

.flt .text-link { display:inline; color:var(--link); cursor:pointer; }
.flt .text-link:hover { text-decoration:underline; }
.flt .note { margin-left:8px; color:var(--muted); font-size:12px; }
.flt .spinner { width:16px; height:16px; flex:none; vertical-align:middle; margin-right:8px; }
.flt .spinner.big { display:block; width:40px; height:40px; margin:0 auto 16px; }

/* Store search page layout: results on the left, filter blocks on the right. */
.flt .layout { display:grid; grid-template-columns:minmax(0,1fr) 300px; gap:12px; max-width:1240px; margin:0 auto; align-items:start; }
@media (max-width: 860px) { .flt .layout { grid-template-columns:minmax(0,1fr); } }
.flt .main { min-width:0; }
.flt .searchbar { display:flex; align-items:center; gap:10px; padding:6px; background:var(--block); }
.flt .resultsbar { display:flex; align-items:center; gap:10px; padding:6px 10px; margin:2px 0 6px; background:var(--block);
  color:#fff; font-size:12px; }
.flt .results { display:flex; flex-direction:column; gap:5px; }
.flt .result { display:flex; align-items:center; gap:12px; min-height:69px; padding-right:12px; background:var(--block);
  cursor:pointer; }
.flt .result:hover, .flt .result.gpfocus { background:linear-gradient(90deg, rgba(103,193,245,.18), rgba(103,193,245,.06)); }
.flt .result img { width:184px; height:69px; object-fit:cover; flex:none; background:rgba(0,0,0,.3); }
.flt .img-missing { visibility:hidden; }
.flt .r-main { flex:1; min-width:0; }
.flt .r-name { font-size:15px; color:var(--text); overflow-wrap:anywhere; }
.flt .result:hover .r-name { color:#fff; }
.flt .r-owners { margin-top:3px; font-size:12px; color:var(--dim); overflow-wrap:anywhere; }
/* The store's green "New" tag after a game's name, and the reason a game can't be borrowed. */
.flt .r-tag { display:inline-block; margin-left:8px; padding:0 5px; border-radius:2px; vertical-align:2px;
  font-size:10px; line-height:16px; text-transform:uppercase; letter-spacing:.3px; }
.flt .r-tag.new { background:#4c6b22; color:#d2efa9; }
.flt .r-reason { margin-top:2px; font-size:12px; color:#c9a45c; overflow-wrap:anywhere; }
.flt .result.excluded img, .flt .result.excluded .r-name, .flt .result.excluded .r-copies { opacity:.5; }
/* Since your last visit: the store's family banner look, with the family tag's blue as an edge. */
.flt .whats-new { display:flex; align-items:center; gap:10px; padding:8px 10px; margin-top:2px; background:var(--block);
  border-left:3px solid #47bfff; font-size:13px; color:#acb2b8; }
.flt .r-size { flex:none; width:70px; text-align:right; font-size:12px; color:var(--dim); white-space:nowrap; }
/* Copies sit where the store puts the price: plain text, right aligned. */
.flt .r-copies { flex:none; width:90px; text-align:right; font-size:14px; color:var(--muted); white-space:nowrap; }
.flt .r-copies b { color:var(--text); font-weight:400; }

.flt .side { display:flex; flex-direction:column; gap:12px; min-width:0; }
/* Sidebar blocks match the store's: a solid header bar over an outlined body, folding up when
   the header is clicked. Checkbox rows sit flush against each other. */
.flt .side-head { padding:5px 8px; background:#323e4c; color:var(--text); font-size:13px; cursor:pointer; }
.flt .side-head:hover, .flt .side-head.gpfocus { color:#fff; }
.flt .side-body { display:flex; flex-direction:column; gap:8px; padding:6px; border:1px solid #2f3b4a; border-top:none; }
.flt .side-body > .cb + .cb { margin-top:-8px; }
/* Steam's checkbox, restyled like the store's on the desktop: a grey outlined square that turns white
   with a blue tick, on a row that lights up blue. With a controller it keeps Steam's own box and tick,
   as in Big Picture's Library Filters. Steam's own spacing is removed so rows stay compact. */
.flt .cb { padding:7px 8px; color:var(--text); cursor:pointer; }
.flt .cb:hover { color:#fff; }
.flt .cb.on { background:linear-gradient(90deg, #65bdf0, #437ea0); color:#fff; }
.flt.flt:not(.gamepad) .cb *, .flt.flt.gamepad .cb *:not(.DialogCheckbox, .DialogCheckbox *) {
  margin:0; padding:0; min-height:0; border-bottom:none; }
.flt.flt .cb > * { display:flex; align-items:center; gap:10px; }
/* The rating icons in the Steam Deck rows are svgs too, so they are left out of the checkbox rules. */
.flt.flt:not(.gamepad) .cb [class*="DialogCheckbox"]:not([class*="Container"]),
.flt.flt:not(.gamepad) .cb *:has(> svg:not(.flt-deck-icon)) {
  flex:none; width:14px; height:14px; padding:1px; border:1px solid #858c94; border-radius:2px; background:transparent;
  box-shadow:none; display:flex; align-items:center; justify-content:center; }
.flt.flt:not(.gamepad) .cb.on [class*="DialogCheckbox"]:not([class*="Container"]),
.flt.flt:not(.gamepad) .cb.on *:has(> svg:not(.flt-deck-icon)) {
  background:#fff; border-color:#fff; }
.flt.flt:not(.gamepad) .cb svg:not(.flt-deck-icon) { width:100%; height:100%; color:#3d8bc9; }
.flt.flt:not(.gamepad) .cb:not(.on) svg:not(.flt-deck-icon) { visibility:hidden; }
.flt.flt.gamepad .cb .DialogCheckbox { flex:none; }
.flt .cb-label { display:inline-flex; align-items:baseline; gap:8px; }
.flt .cb .count { color:var(--dim); font-size:12px; }
.flt .cb.on .count { color:#d8ecfb; }
/* "(?)" after a label that has a tooltip, as on the store's bundle label. */
.flt .info-tip { color:var(--muted); font-size:12px; cursor:default; }
.flt .cb.on .info-tip { color:#d8ecfb; }
.flt .size-row, .flt .custom-row { display:flex; align-items:center; gap:8px; }
.flt .size-row { padding-left:4px; }
.flt .custom { display:flex; flex-direction:column; gap:6px; margin-top:4px; padding-top:8px; border-top:1px solid var(--line); }
.flt .side-link { font-size:12px; margin-top:2px; }
.flt .hint { margin:2px 0 0; font-size:12px; color:var(--muted); }
.flt .progress { display:flex; align-items:center; font-size:12px; }
.flt .flt-deck-label { display:flex; align-items:center; gap:8px; flex:1; min-width:0; }
.flt .flt-deck-label > :first-child { flex:1; min-width:0; }
/* Steam's label box fits its text, so it's stretched to the row, putting the Steam Deck icons at the right edge. */
.flt.flt.gamepad .cb .DialogToggle_Label, .flt.flt.gamepad .cb .DialogToggle_Label > * { display:flex; flex:1; min-width:0; }
.flt .flt-deck-icons { display:inline-flex; gap:2px; flex:none; }
.flt .flt-deck-icon { width:1em; height:1em; flex:none; }
.flt .flt-deck-verified { color:#59bf40; }
.flt .flt-deck-playable { color:#ffc82c; }
.flt .flt-deck-unknown, .flt .flt-deck-unsupported { color:#8f98a0; }
.flt .pick-result { display:flex; flex-direction:column; gap:6px; margin-top:4px; padding-top:10px; border-top:1px solid var(--line); }
.flt .pick-result img { width:100%; aspect-ratio:460/215; object-fit:cover; background:rgba(0,0,0,.3); }
.flt .pick-title { color:#fff; font-size:15px; }
.flt .pick-result .meta { color:var(--muted); font-size:12px; }
.flt .pick-result.msg { flex-direction:row; align-items:center; color:var(--muted); font-size:12px; }

.flt .status { padding:60px 20px; text-align:center; color:var(--muted); font-size:14px; }
.flt .status-actions { display:flex; justify-content:center; gap:12px; margin-top:16px; }
.flt .status .tip { margin:24px auto 0; max-width:520px; font-size:12px; }
.flt .err { color:#ff8b8b; }
.flt .panel { max-width:700px; margin:40px auto; background:var(--block); padding:24px; line-height:1.55; }
.flt .panel .row { display:flex; gap:10px; align-items:center; margin-bottom:8px; }
.flt .footer { display:flex; flex-wrap:wrap; gap:6px 24px; padding:10px 24px; border-top:1px solid var(--line);
  background:rgba(0,0,0,.3); color:var(--muted); font-size:12px; }

/* Big Picture: Steam's controller look instead of the store's. Neutral greys, larger text, white
   focus on buttons and a lighter grey on focused rows, as in Big Picture's own pages. */
.flt.gamepad { --bg:#1a1d23; --block:#23262e; --line:#3d4450; --text:#dcdedf; --muted:#8b929a; --dim:#8b929a;
  --link:#1a9fff; --field:#0e1014; --field-line:#3d4450; font-size:16px; }
.flt.gamepad .top-inner { background:none; }
.flt.gamepad h1 { font-size:26px; font-weight:500; color:#fff; letter-spacing:0; }
.flt.gamepad h2 { font-size:18px; font-weight:500; }
.flt.gamepad .sub { font-size:14px; }
.flt.gamepad .note, .flt.gamepad .hint, .flt.gamepad .progress, .flt.gamepad .pick-result .meta,
.flt.gamepad .pick-result.msg, .flt.gamepad .status .tip, .flt.gamepad .footer { font-size:14px; }
.flt.gamepad button.btn.btn { padding:8px 18px; line-height:20px; font-size:15px; border-radius:2px;
  background:#3d4450; color:#dcdedf; }
.flt.gamepad button.btn.btn:hover:not(:disabled), .flt.gamepad button.btn.btn.gpfocus { background:#fff; color:#0e1014; filter:none; }
.flt.gamepad button.btn.primary.primary { background:#1a9fff; color:#fff; }
.flt.gamepad button.btn.primary.primary:hover:not(:disabled), .flt.gamepad button.btn.primary.primary.gpfocus {
  background:#fff; color:#0e1014; filter:none; }
.flt.gamepad .field input { height:36px; font-size:15px; border-radius:2px; box-shadow:none; }
.flt.gamepad .field input:focus { border-color:#fff; }
.flt.gamepad .field input::placeholder { color:var(--muted); font-style:normal; }
.flt.gamepad .field.dd > * { height:36px; font-size:15px; color:#dcdedf; background:#3d4450; border-radius:2px; }
.flt.gamepad .field.dd > * * { line-height:36px; }
.flt.gamepad .field.num input { height:36px; color:#dcdedf; background:var(--field); border:1px solid var(--field-line);
  box-shadow:none; }
.flt.gamepad .field.num { width:76px; }
.flt.gamepad .field.mode { width:120px; }
.flt.gamepad .field.sort { width:180px; }
.flt.gamepad .searchbar, .flt.gamepad .resultsbar { background:var(--block); font-size:14px; }
.flt.gamepad .result { background:var(--block); }
.flt.gamepad .result:hover, .flt.gamepad .result.gpfocus { background:#3d4450; }
.flt.gamepad .r-name { font-size:17px; }
.flt.gamepad .result:hover .r-name, .flt.gamepad .result.gpfocus .r-name { color:#fff; }
.flt.gamepad .r-owners, .flt.gamepad .r-size { font-size:14px; }
.flt.gamepad .r-copies { font-size:16px; }
.flt.gamepad .side-head { padding:8px 10px; background:var(--block); color:#fff; font-size:16px; font-weight:500; }
.flt.gamepad .side-head.gpfocus { background:#3d4450; }
.flt.gamepad .side-body { border:none; background:rgba(35,38,46,.5); }
.flt.gamepad .cb.on { background:transparent; color:#fff; }
/* The focused checkbox lights up its row. The row's padding sits on Steam's checkbox, which takes the
   focus, so no rule has to look inside the row to find it. */
.flt.flt.gamepad .cb { padding:0; }
.flt.flt.flt.gamepad .cb > * { padding:7px 8px; }
.flt.gamepad .cb > .gpfocus { background:#3d4450; color:#fff; }
.flt.gamepad .cb .count, .flt.gamepad .cb.on .count { color:var(--muted); font-size:14px; }
.flt.gamepad .panel { background:var(--block); }
.flt.gamepad .r-tag { font-size:12px; line-height:18px; }
.flt.gamepad .r-reason, .flt.gamepad .whats-new { font-size:14px; }
.flt.gamepad .whats-new { border-left-color:#1a9fff; color:var(--text); }
.flt.gamepad .info-tip, .flt.gamepad .cb.on .info-tip { color:var(--muted); font-size:14px; }

/* Big Picture tab: a grid of tall game tiles like Steam's own library tabs. A focused tile grows
   and shows the game's name, owners and size over its art. */
.flt .g-bar { display:flex; align-items:center; gap:16px; margin-bottom:20px; }
.flt .g-support { flex:none; font-size:15px; }
.flt .g-summary { color:var(--muted); font-size:15px; min-width:0; overflow-wrap:anywhere; }
/* Steam's own code sets its grid's sizes on the element, so they are copied here (Steam Deck,
   2026-12): fixed 172px columns spread across the row, 42px between rows. Focus motion and shadow
   are Steam's too. The grid is its own stacking layer, so the glow Steam draws behind a focused tile
   (z-index -99) stays above the page background. */
.flt .g-grid { display:grid; grid-template-columns:repeat(auto-fill, 172px); grid-auto-rows:258px;
  justify-content:space-between; gap:42px 16px; padding:0 8px; isolation:isolate; }
.flt .t-cell { position:relative; }
.flt .tile { position:relative; aspect-ratio:2/3; overflow:hidden; background:#23262e; cursor:pointer; }
/* Our own focus motion, for when Steam's tile classes aren't found (with them, Steam's styles move,
   light and shade the tile). */
.flt .tile:not(.steam) { transition:transform .3s cubic-bezier(.16,.86,.43,.99), box-shadow .3s cubic-bezier(.16,.86,.43,.99); }
.flt .tile:not(.steam):hover, .flt .tile:not(.steam).gpfocus { transform:scale(1.04); z-index:1;
  box-shadow:0 16px 24px rgba(0,0,0,.5); }
.flt .t-art { display:block; width:100%; height:100%; object-fit:cover; }
/* No tall art: the wide header art near the top, over a blurred copy that fills the tile. */
.flt .t-wide { position:relative; overflow:hidden; background:#23262e; }
.flt .t-wide .t-blur { position:absolute; inset:0; width:100%; height:100%; object-fit:cover;
  filter:blur(14px) brightness(.7); transform:scale(1.25); }
.flt .t-wide .t-head { position:absolute; left:0; top:18%; width:100%; height:auto; }
.flt .t-noart { display:flex; align-items:center; justify-content:center; padding:16px; text-align:center;
  font-size:18px; color:#dcdedf; background:linear-gradient(#3d4450, #23262e); }
/* Above the details shown over a focused tile, which leave room for it. */
.flt .t-copies { position:absolute; z-index:1; left:8px; bottom:8px; padding:2px 10px; border-radius:12px;
  background:rgba(14,16,20,.85); color:#fff; font-size:13px; line-height:20px; }
.flt .t-info { position:absolute; left:0; right:0; bottom:0; padding:32px 10px 38px; opacity:0;
  background:linear-gradient(rgba(0,0,0,0), rgba(0,0,0,.9) 30%); transition:opacity .15s ease-out; }
.flt .tile:hover .t-info, .flt .tile.gpfocus .t-info { opacity:1; }
.flt .t-name { color:#fff; font-size:15px; font-weight:500; overflow-wrap:anywhere; }
.flt .t-owners { margin-top:2px; color:#dcdedf; font-size:13px; overflow-wrap:anywhere; }
.flt .t-size, .flt .t-date { color:var(--muted); font-size:13px; }
.flt .t-reason { color:#c9a45c; font-size:13px; }
/* New games get Steam's green tag in the corner; games that can't be borrowed are dimmed. */
.flt .t-new { position:absolute; left:8px; top:8px; padding:0 8px; border-radius:2px; background:#4c6b22; color:#d2efa9;
  font-size:12px; line-height:20px; text-transform:uppercase; letter-spacing:.3px; }
.flt .tile.excluded .t-art { opacity:.45; }
.flt .g-new { display:flex; align-items:center; gap:16px; margin:-8px 0 20px; padding:10px 14px; background:#23262e;
  border-left:3px solid #1a9fff; color:#dcdedf; font-size:15px; }

/* The Big Picture tab's Filter and Pick dialogs, which Steam draws outside the page. They use Steam's
   own Library Filters classes when those are found (steam-classes.ts), so they look like Steam's and
   follow themes. The fd- rules below are the fallback look for when they aren't, copied from Steam's:
   a bordered panel, full-width choice rows that turn white when focused, and dark blocks of
   checkboxes. Rules for our extras (counts, hints, icon size) apply either way. */
.flt.flt-dialog { display:contents; }
.flt-dialog .fd-scroll { width:660px; max-width:calc(100vw - 48px); margin:auto; position:relative; overflow-x:hidden;
  scroll-padding-top:80px; scroll-padding-bottom:60px; }
.flt-dialog .fd-box { box-sizing:border-box; margin:24px 0; padding:calc(12px + 2.25vh) 2.8vw;
  background:#0e141b; border:2px solid #23262e; color:#dcdedf; }
.flt-dialog .fd-title { display:block; color:#fff; font-family:"Motiva Sans", Helvetica, sans-serif; font-size:26px;
  font-weight:700; line-height:34px; margin-bottom:8px; }
.flt-dialog .fd-desc { color:#b8bcbf; font-size:14px; margin-bottom:4px; padding-bottom:12px; }
.flt-dialog .fd-body { display:flex; flex-direction:column; gap:16px; }
.flt-dialog .fd-rows { display:flex; flex-direction:column; gap:2px; }
.flt-dialog .fd-radio { box-sizing:border-box; display:flex; align-items:center; width:100%; padding:8px 16px;
  background:#23262e; color:#dcdedf; font-size:16px; cursor:pointer; }
.flt-dialog .fd-radio.gpfocus { background:#fff; color:#0e141b; }
.flt-dialog .fd-dot { flex:none; width:0; height:0; padding:8px; margin-right:16px; border-radius:8px; background:#0e141b;
  transition:background-color .2s, box-shadow .2s; }
.flt-dialog .fd-radio.on .fd-dot,
/* Steam's own fill for the chosen row doesn't reach ours, so the dot is filled here either way. */
.flt-dialog.flt-dialog [role="radio"][aria-checked="true"] > :first-child { background:#fff; box-shadow:inset 0 0 0 4px #1a9fff; }
.flt-dialog .fd-rdesc { color:#8b929a; max-height:0; padding-right:24px; font-size:14px; overflow:hidden; }
.flt-dialog .fd-radio.gpfocus .fd-rdesc { color:#67707b; }
.flt-dialog .fd-radio.last .fd-rdesc { max-height:900px; }
.flt-dialog .fd-icons { display:flex; align-items:center; column-gap:2px; margin-left:auto; margin-right:4px; }
/* Excluded ratings, dimmed as in Steam's dialog. Always ours: Steam's rating icon styles override its own dim. */
.flt.flt svg.flt-deck-icon.off, .flt-dialog.flt-dialog svg.flt-deck-icon.off { opacity:.05; }
.flt-dialog .fd-block { box-sizing:border-box; display:flex; flex-direction:column; padding:12px 16px 16px;
  background:#23262e; transition:background-color .2s; }
.flt-dialog .fd-block.gpfocuswithin, .flt-dialog .fd-block.gpfocus { background:#3d4450; }
.flt-dialog .fd-block-title { color:#fff; font-size:18px; font-weight:500; padding-bottom:8px; }
.flt-dialog .fd-boxes { display:flex; flex-direction:column; }
.flt-dialog .fd-check { box-sizing:border-box; display:flex; align-items:center; width:100%; padding:2px 12px; font-size:16px; }
.flt-dialog .fd-check .DialogCheckbox_Container { flex:1; min-width:0; margin-bottom:0; }
.flt-dialog .fd-check.gpfocuswithin, .flt-dialog .fd-check.gpfocus { background:#fff; color:#0e141b; }
.flt-dialog .fd-check.gpfocuswithin .DialogToggle_Label { color:#0e141b; }
.flt-dialog .fd-label { flex:1; min-width:0; overflow-wrap:anywhere; }
.flt-dialog .fd-count { flex:none; margin-left:auto; padding-left:12px; color:#8b929a; font-size:14px; }
.flt-dialog .gpfocus > .fd-count, .flt-dialog .gpfocuswithin > .fd-count { color:#67707b; }
.flt-dialog .flt-deck-icon { width:20px; height:20px; }
.flt-dialog .fd-action { padding:6px 12px; color:#8b929a; cursor:pointer; }
.flt-dialog .fd-hint { padding:6px 12px 0; color:#8b929a; font-size:14px; }
.flt-dialog .fd-hint .spinner { width:16px; height:16px; margin-right:8px; vertical-align:middle; }
.flt-dialog .field.search { display:block; max-width:none; }
.flt-dialog .custom-row { display:flex; flex-wrap:wrap; align-items:center; gap:10px; }
.flt-dialog .d-actions { display:flex; gap:12px; }
.flt-dialog .pick-result img { max-width:100%; }
`;

// The page's tooltips (see useStoreTips in FamilyLibrary.tsx), like the store's: a light grey box
// with dark text and a soft shadow. They sit on the window's body, outside the page, so nothing
// the page scrolls or clips can cut them off.
export const TIP_STYLES = `
.flt-store-tip { position:fixed; z-index:1500; max-width:275px; padding:5px 8px; border-radius:3px;
  background:#c2c2c2; color:#3d3d3f; font-family:"Motiva Sans", Arial, Helvetica, sans-serif; font-size:12px;
  line-height:1.4; box-shadow:0 0 3px #000; pointer-events:none; overflow-wrap:anywhere; }
.flt-store-tip[hidden] { display:none; }
`;

// Styles for the panel in the host's plugin menu, which renders outside the page above.
// Setting rows keep the switch at the right end of the name. Steam's DialogButton takes its
// padding from Steam's dialog containers, which this panel is not in; the class is repeated
// so it outranks Steam's own button rule.
export const PANEL_STYLES = `
/* A setting's name on the left and its switch at the right edge, as in Steam's own settings. Steam's
   label box fits its text, so it is stretched to the full row for the switch to reach the edge. */
:has(> .flt-setting-row) { flex-grow:1; min-width:0; }
.flt-setting-row { display:flex; align-items:center; gap:16px; width:100%; }
.flt-setting-row > :first-child { flex:1; min-width:0; }
.flt-setting-row > :last-child { flex:none; }
button.flt-open-btn.flt-open-btn { width:auto; min-width:0; max-width:100%; padding:6px 16px; line-height:20px; }
`;

// The Family Library button under the search box in the library's left pane.
export const SIDEBAR_STYLES = `
.flt-sidebar-entry { flex:none; box-sizing:border-box; width:100%; padding:0 8px 8px; }
button.flt-sidebar-btn.flt-sidebar-btn { display:flex; align-items:center; justify-content:center; gap:8px;
  box-sizing:border-box; width:100%; min-width:0; min-height:0; margin:0; padding:4px 12px;
  line-height:20px; font-size:13px; text-align:center; box-shadow:none; }
button.flt-sidebar-btn.flt-sidebar-btn:is(:hover, :focus, .gpfocus) { box-shadow:none; }
/* Steam draws its hover shadow on a ::before overlay that fades in. */
button.flt-sidebar-btn.flt-sidebar-btn::before { display:none; }
button.flt-sidebar-btn > svg { flex:none; display:block; }
button.flt-sidebar-btn > span { display:block; }
`;

// The new games count beside "Family Library" on the library button and Big Picture tab, in
// Steam's family blue like the store's "In Steam Family Library" tag.
export const COUNT_STYLES = `
.flt-count { display:inline-block; flex:none; box-sizing:border-box; min-width:1.6em; padding:0 0.45em;
  border-radius:0.8em; background:#1a9fff; color:#fff; font-size:0.8em; font-weight:700; line-height:1.6em;
  text-align:center; vertical-align:middle; }
.flt-tab-count { display:inline-flex; align-items:center; margin-left:8px; }
`;

// Styles for this page's dropdown menus, which Steam draws outside the page (see markMenu in
// FamilyLibrary.tsx). Modeled on the store's dropdowns: on the desktop a compact blue list with a
// lighter hover. Big Picture keeps Steam's own controller menus, minus the Cancel row (B closes).
// Only menus marked data-flt-* match, and !important is needed to outrank Steam's menu styles.
export const MENU_STYLES = `
[data-flt-menu] { background:transparent !important; box-shadow:none !important; }
[data-flt-root="desktop"], [data-flt-root="desktop"] [data-flt-menu] { border:none !important; border-radius:0 !important;
  padding:0 !important; margin:0 !important; }
[data-flt-root="desktop"] { background:#417a9b !important; box-shadow:0 0 12px #000 !important; padding:2px 0 !important; }
[data-flt-root="desktop"] [data-flt-mi] { background:transparent !important; color:#dcdedf !important; padding:3px 10px !important;
  margin:0 !important; min-height:0 !important; border:none !important; border-radius:0 !important;
  font-family:"Motiva Sans", Arial, Helvetica, sans-serif !important; font-size:13px !important; font-weight:400 !important;
  line-height:16px !important; }
[data-flt-root="desktop"] [data-flt-mi] * { color:inherit !important; font:inherit !important; }
[data-flt-root="desktop"] [data-flt-mi]:is(:hover, :focus, .gpfocus) { background:#67c1f5 !important; color:#fff !important; }
[data-flt-hide] { display:none !important; }
`;
