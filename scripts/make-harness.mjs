// Builds apps/web/public/proto-harness.html from reference/prototype-v2.html: the prototype's own drawing
// code, frozen at a state given in the URL (?s=<json of P and time>), so /art can show it next to the port.
// The prototype file itself is never edited.
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
const src = readFileSync('reference/prototype-v2.html', 'utf8');
const js = src.slice(src.indexOf('<script>') + 8, src.lastIndexOf('</script>'));
const cut = js.indexOf('const hot=window.claude');
if (cut < 0) throw new Error('prototype layout changed');
const body = js.slice(0, cut) + `
const q=JSON.parse(decodeURIComponent(location.search.slice(3)));
P=q.P.map(o=>Object.assign(fresh(o.s),o));time=q.time;mode='over';
cv.width=1040;cv.height=1200;W=520;top=0;K=1;
c.setTransform(2,0,0,2,0,0);
const paint=()=>{c.clearRect(0,0,520,600);room();body(0);body(1);mesob();arm(0);arm(1);bubble(0);bubble(1)};
paint();window.__done=true;
document.fonts.load('900 30px "Noto Sans Ethiopic"').then(paint);
}`;
const html = `<!DOCTYPE html><html><head><meta charset="utf-8"><link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Lilita+One&family=Nunito:wght@700;900&family=Noto+Sans+Ethiopic:wght@900&display=swap"><style>html,body{margin:0;background:#000}canvas{display:block;width:520px;height:600px}</style></head><body>
<canvas id="cv"></canvas><div id="stage" hidden><i id="b0"></i><i id="b1"></i><i id="w0"></i><i id="w1"></i><i id="msg"></i><i id="solo"></i><i id="duo"></i><i id="snd"></i></div>
<script>${body}</script></body></html>`;
mkdirSync('apps/web/public', { recursive: true });
writeFileSync('apps/web/public/proto-harness.html', html);
