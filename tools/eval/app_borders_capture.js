// Runtime capture of the deployed app's finder outlines, no build or deploy needed.
// Paste into the page (execute-js) BEFORE uploading a photo, then read window.__paths.
window.__paths = []; window.__draws = [];
const P = CanvasRenderingContext2D.prototype;
let cur = [];
const om = P.moveTo, ol = P.lineTo, ob = P.bezierCurveTo, os = P.stroke, obg = P.beginPath;
P.beginPath = function () { cur = []; return obg.apply(this, arguments); };
P.moveTo = function (x, y) { cur.push([x, y]); return om.apply(this, arguments); };
P.lineTo = function (x, y) { cur.push([x, y]); return ol.apply(this, arguments); };
P.bezierCurveTo = function (a, b, c, d, e, f) { cur.push([e, f]); return ob.apply(this, arguments); };
P.stroke = function () { try { if (cur.length > 4) window.__paths.push({ p: cur.slice(), c: String(this.strokeStyle) }); } catch (e) {} return os.apply(this, arguments); };
const od = P.drawImage;
P.drawImage = function () { const a = [...arguments]; if (a.length >= 9) window.__draws.push([a[1], a[2], a[3], a[4], a[5], a[6], a[7], a[8]]); return od.apply(this, arguments); };
