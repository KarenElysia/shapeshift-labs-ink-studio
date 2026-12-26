#!/usr/bin/env node
// Puts each page together as one file: the toolkit bundle, the engine, then that page's own scripts.
//   node game/build.js            writes game/dist/<page>.html, and game/dist/<page>.inner.html without the outer tags
const fs = require('fs'),
  path = require('path'),
  studio = require('../index.js');
const src = f => fs.readFileSync(path.join(__dirname, f), 'utf8').replace(/\nif \(typeof module[^\n]*\n?$/, '\n'),
  ENGINE = ['engine/paint.js', 'engine/things.js', 'engine/ink.js', 'engine/renderer.js', 'engine/sound.js', 'town.js', 'kid.js', 'life.js'],
  PAGES = {
    street: {
      search: 'A painted street seen from behind a kid with a bat. Tap to hit back the balls that fly in, with a flash, speed lines and comic words at each hit. Brush-stroke, pixel-art look in a bright town, by day or at dusk.',
      title: 'Street Slugger', files: ['street/scene.js', 'street/main.js'], hint: '画面をタップ / スペースキーで打ち返す', tally: 'HIT' },
    tennis: {
      search: 'A tennis score attack on a court chalked on a painted street. Drag to move, tap to swing, flick up, down, left or right for a drive, lob, slice or topspin, hold to charge a smash; hit back balls, ducks, melons and bombs, build combos and a fever. Brush-stroke look with a moving town, a broadcast-style watching camera and day or dusk.',
      title: 'Street Tennis',
      files: ['tennis/court.js', 'tennis/main.js'],
      hint: 'ドラッグで移動、タップで打つ',
      extra: `<div id="cams" role="group" aria-label="カメラ">${['俯瞰', '背中', '鑑賞']
        .map((l, i) => `<button type="button" data-cam="${i}" aria-pressed="false" title="${i + 1}キー"><b>${i + 1}</b>${l}</button>`)
        .join('')}<button type="button" id="sound" aria-pressed="true">音 ON</button></div>
<button type="button" id="look" class="look" title="Vキー">画風</button>
<div id="status" class="hud"><span id="lives"></span><span id="lv"></span></div>
<div id="gauge" aria-label="フィーバーゲージ"><i></i><b>FEVER</b></div>
<div id="combo" class="hud"></div>
<div id="watch" class="hud" hidden></div>
<div id="panel" hidden><p id="pk"></p><h1 id="ph"></h1><div id="pb"></div><p id="pg"></p></div>`,
      css: `
  #status { left: max(16px, env(safe-area-inset-left)); top: calc(max(12px, env(safe-area-inset-top)) + 64px); display: flex; gap: 10px;
    align-items: baseline; font-size: 13px; }
  #lives i { font-style: normal; font-size: 18px; color: rgba(255, 250, 240, 0.35); }
  #lives i.on { color: #e23a4e; }
  #gauge { position: fixed; z-index: 2; left: max(16px, env(safe-area-inset-left)); top: calc(max(12px, env(safe-area-inset-top)) + 92px);
    width: min(42vw, 190px); height: 12px; background: var(--paper); border: 3px solid var(--ink); box-shadow: 3px 3px 0 var(--ink); }
  #gauge i { display: block; height: 100%; width: 0; background: var(--sun); transition: width 0.15s; }
  #gauge b { position: absolute; left: 4px; top: -1px; font-size: 9px; line-height: 12px; color: var(--ink); letter-spacing: 0.1em; }
  #gauge.fever i { background: repeating-linear-gradient(-45deg, #f58a2c 0 6px, #e23a4e 6px 12px); animation: fev 0.4s linear infinite; }
  @keyframes fev { to { background-position: 17px 0; } }
  #combo { left: max(16px, env(safe-area-inset-left)); top: calc(max(12px, env(safe-area-inset-top)) + 114px); font-size: 14px; color: #f77fb0; }
  body:not(.playing) #status, body:not(.playing) #gauge, body:not(.playing) #combo { visibility: hidden; }
  #panel { position: fixed; z-index: 3; left: 50%; top: 52%; transform: translate(-50%, -50%); width: min(340px, calc(100vw - 32px));
    box-sizing: border-box; padding: 18px 20px 16px; background: var(--paper); color: var(--ink); border: 4px solid var(--ink);
    box-shadow: 7px 7px 0 var(--ink); pointer-events: none; font-family: "Hiragino Kaku Gothic ProN", "Noto Sans JP", system-ui, sans-serif; }
  #panel[hidden] { display: none; }
  #watch { left: 16px; right: 16px; bottom: max(24px, env(safe-area-inset-bottom)); text-align: center; font-size: 14px;
    letter-spacing: 0.06em; pointer-events: none; }
  #watch[hidden] { display: none; }
  #pk { margin: 0; font: 900 italic 13px/1 "Arial Black", sans-serif; letter-spacing: 0.14em; color: #d83a8c; }
  #ph { margin: 6px 0 12px; font: 900 italic 38px/1.05 "Arial Black", "Hiragino Kaku Gothic ProN", "Noto Sans JP", sans-serif; }
  #pb { font-size: 13px; line-height: 1.5; }
  .how { list-style: none; margin: 0; padding: 0; display: grid; gap: 6px; }
  .how { gap: 4px; font-size: 12px; line-height: 1.4; }
  .how b { display: inline-block; min-width: 7em; margin-right: 6px; padding: 0 5px; background: var(--ink); color: var(--paper); font-weight: 700; }
  .keys { margin: 10px 0 0; font-size: 11px; opacity: 0.75; }
  .best { margin: 10px 0 0; } .best b { font: 900 italic 18px "Arial Black", sans-serif; }
  .res { display: grid; grid-template-columns: auto 1fr; gap: 4px 14px; margin: 0; }
  .res dt { opacity: 0.7; } .res dd { margin: 0; font-weight: 700; font-variant-numeric: tabular-nums; }
  .res em { font-style: normal; color: #e23a4e; }
  #pg { margin: 14px 0 0; text-align: center; font: 900 italic 16px "Arial Black", "Hiragino Kaku Gothic ProN", sans-serif;
    animation: blink 1.1s steps(2, start) infinite; }
  @keyframes blink { to { visibility: hidden; } }
  @media (prefers-reduced-motion: reduce) { #pg, #gauge.fever i { animation: none; } }`,
      tally: 'SCORE'
    }
  };
const out = path.join(__dirname, 'dist');
fs.mkdirSync(out, { recursive: true });
for (const [name, page] of Object.entries(PAGES)) {
  if (!page.files.every(f => fs.existsSync(path.join(__dirname, f)))) continue;
  const code = [studio.bundle(), ...ENGINE.map(src), ...page.files.map(src)].join('\n').replace(/<\/script/gi, '<\\/script');
  const html = `<!doctype html>
<html lang="ja">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, maximum-scale=1, user-scalable=no, viewport-fit=cover">
<title>${page.title}</title>
<meta name="claude:search" content="${page.search}">
<style>
  :root { --ink: #2a4478; --paper: #fffaf0; --sun: #ffd23c; }
  html, body { margin: 0; height: 100%; overflow: hidden; background: #7ccdea; touch-action: none; user-select: none; -webkit-user-select: none; }
  body { font-family: "Arial Black", "Hiragino Kaku Gothic ProN", "Noto Sans JP", system-ui, sans-serif; color: var(--paper); }
  canvas { position: fixed; left: 0; top: 0; image-rendering: pixelated; image-rendering: crisp-edges; }
  #ink { pointer-events: none; }
  .hud { position: fixed; z-index: 2; text-shadow: 2px 2px 0 var(--ink), -2px 2px 0 var(--ink), 2px -2px 0 var(--ink), -2px -2px 0 var(--ink); }
  #tally { left: max(16px, env(safe-area-inset-left)); top: max(12px, env(safe-area-inset-top)); font-size: 15px; letter-spacing: 0.08em; }
  #score { font-size: 44px; line-height: 1; color: var(--sun); display: block; font-style: italic; }
  #hour { position: fixed; z-index: 2; right: max(16px, env(safe-area-inset-right)); top: max(14px, env(safe-area-inset-top));
    font: inherit; font-size: 13px; color: var(--ink); background: var(--paper); border: 3px solid var(--ink); border-radius: 0;
    padding: 8px 12px; box-shadow: 4px 4px 0 var(--ink); cursor: pointer; }
  #hour:active { transform: translate(2px, 2px); box-shadow: 2px 2px 0 var(--ink); }
  #hint { left: 16px; right: 16px; bottom: max(28px, env(safe-area-inset-bottom)); text-align: center; font-size: 14px; transition: opacity 0.4s; }
  #cams { position: fixed; z-index: 2; right: max(16px, env(safe-area-inset-right)); top: calc(max(14px, env(safe-area-inset-top)) + 50px);
    display: flex; gap: 6px; }
  #cams button { font: inherit; font-size: 12px; color: var(--ink); background: var(--paper); border: 3px solid var(--ink); border-radius: 0;
    padding: 5px 7px; box-shadow: 3px 3px 0 var(--ink); cursor: pointer; display: flex; gap: 4px; align-items: baseline; }
  #cams button b { font-size: 10px; opacity: 0.6; }
  .look { position: fixed; z-index: 2; right: max(16px, env(safe-area-inset-right)); top: calc(max(14px, env(safe-area-inset-top)) + 88px);
    font: inherit; font-size: 12px; color: var(--ink); background: var(--paper); border: 3px solid var(--ink); border-radius: 0;
    padding: 5px 8px; box-shadow: 3px 3px 0 var(--ink); cursor: pointer; }
  .look:active { transform: translate(2px, 2px); box-shadow: 1px 1px 0 var(--ink); }
  .look:focus-visible { outline: 3px solid var(--sun); outline-offset: 2px; }
  #cams button[aria-pressed="true"] { background: var(--sun); }
  #cams button:active { transform: translate(2px, 2px); box-shadow: 1px 1px 0 var(--ink); }
  #cams button:focus-visible, #hour:focus-visible { outline: 3px solid var(--sun); outline-offset: 2px; }
  #fps { left: 16px; bottom: 8px; font-size: 11px; font-family: ui-monospace, monospace; }
  #wait { position: fixed; inset: 0; display: grid; place-items: center; background: #7ccdea; z-index: 3; font-size: 18px; }
${page.css || ''}
</style>
</head>
<body>
<canvas id="view"></canvas>
<canvas id="ink"></canvas>
<div id="tally" class="hud">${page.tally}<span id="score">0</span></div>
<button id="hour" type="button"></button>
${page.extra || ''}
<div id="hint" class="hud">${page.hint}</div>
<div id="fps" class="hud"></div>
<div id="wait" class="hud">まちを描いています…</div>
<script>
window.addEventListener('load', () => setTimeout(() => {
  try {
${code}
    document.getElementById('wait').remove();
  } catch (e) {
    document.getElementById('wait').textContent = 'この端末では表示できませんでした: ' + e.message;
    throw e;
  }
}, 30));
</script>
</body>
</html>
`;
  fs.writeFileSync(path.join(out, name + '.html'), html);
  // the same page without its outer tags, for a host that wraps what it is given in a document of its own
  const inner = html
    .replace(/^[\s\S]*?<title>/, '<title>')
    .replace('</head>\n<body>\n', '')
    .replace(/<\/body>\n<\/html>\n$/, '');
  fs.writeFileSync(path.join(out, name + '.inner.html'), inner);
  console.log('wrote game/dist/' + name + '.html', (html.length / 1024).toFixed(0) + ' KB');
}
