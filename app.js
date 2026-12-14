'use strict';
// Offline camera demo. Data: data.js (written by engine.py), services.js (texts).
// Pages are chosen by the address hash: #cameras/zone, #cameras/zone/37, #services/shop, #services/shelf ...
const $ = i => document.getElementById(i), D = window.SCENES, OR = '#FF4400', DARK = '#2E3038', INK = '#14151A';
const calm = matchMedia('(prefers-reduced-motion: reduce)');
let route = { page: '' };

/* ---------- Arabic counting and small helpers ---------- */
const plural = (n, zero, one, two, few, many) =>
  n === 0 ? zero : n === 1 ? one : n === 2 ? two : `${n} ${n % 100 >= 3 && n % 100 <= 10 ? few : many}`;
const seconds = n => plural(n, 'أقل من ثانية', 'ثانية واحدة', 'ثانيتين', 'ثوانٍ', 'ثانية');
const pieces = n => plural(n, 'لا قطع', 'قطعة واحدة', 'قطعتان', 'قطع', 'قطعة');
const clock = t => `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, '0')}`;
const signed = n => `<bdi dir="ltr">${n < 0 ? '−' : ''}${Math.abs(n)}</bdi>`;
const icon = name => glyph(ICONS[name].split('/')), pixel = name => glyph(PIXELS.icons[name]); // the services' icons, and the brochure's icons
function glyph(rows) {
  const cells = rows.flatMap((row, y) => [...row].map((q, i) => q === '.' || q === ' ' ? '' :
    `<rect x="${i * 10 + .8}" y="${y * 10 + .8}" width="8.4" height="8.4" rx="1.2"${q === 'o' ? ' class="o"' : ''}/>`));
  return `<svg class="px" viewBox="0 0 ${rows[0].length * 10} ${rows.length * 10}" aria-hidden="true">${cells.join('')}</svg>`;
}
// A number drawn in pixels, as in the brochure; the plain number stays in the page for screen readers.
const numeral = n => { const rows = Array.from({ length: 7 }, (_, r) => [...String(n)].map(q => PIXELS.digits[q][r]).join(' ')); return `<span class="sr">${n}</span>${glyph(rows).replace(' class="px"', '')}`; };

/* ---------- Cameras: texts, main numbers and events of each clip ---------- */
const HEALTH = { ok: 'سليمة', covered: 'العدسة مغطاة', moved: 'تحركت الكاميرا', dirty: 'الصورة غير واضحة', frozen: 'الصورة متوقفة' };
const share = s => s.left + s.right ? Math.round(100 * s.right / (s.left + s.right)) : 0;
// kpi: [label, value] pairs, the first is the big one. event: [text, is it an alert?]. people: the clip shows people (their faces are covered inside the video file, see hide_faces.py).
const CAMS = {
  store: {
    tab: 'المعرض', title: 'المعرض: كم زائرًا دخل، وأين وقف', service: 'visitors', people: true,
    note: 'يُعدّ كل من يظهر في المقطع، واستثناء الموظفين يُضبط في موقعكم.',
    kpi: s => [['زوار دخلوا المعرض', s.total], ['داخل المعرض الآن', s.now], ['حصة الممر الأيمن من وقت الزوار', `${share(s)}%`]],
    event: e => [`دخول الزائر ${e[2]}`, false],
  },
  zone: {
    tab: 'المستودع', title: 'المستودع: دخول منطقة مقيّدة، ومعدات الوقاية', service: 'zone', people: true,
    note: 'العدد لأشخاص مختلفين، ومن خرج ثم عاد لا يُعدّ مرتين.',
    kpi: s => [['أشخاص دخلوا المنطقة المقيّدة', s.entries], ['داخل المنطقة الآن', s.now], ['مجموع الوقت داخلها (ث)', s.sec]],
    event: () => ['دخول المنطقة المقيّدة', true],
  },
  shelf: {
    tab: 'الرف', title: 'الرف: الموجود مقابل المسجَّل', service: 'shelf',
    note: 'الكمية المسجَّلة مُدخلة يدويًا في هذا العرض. والمقطع لثلاث عبوات على طاولة، لا لرف متجر.',
    kpi: s => [['الفرق عن المسجَّل', signed(s.diff)], ['على الرف الآن', s.count], ['الكمية المسجَّلة', s.book]],
    event: e => e[1] === 'out' ? [`سُحبت ${pieces(e[2])}، والمتبقي ${e[3]}`, true] : [`أُعيدت ${pieces(e[2])}، والموجود ${e[3]}`, false],
  },
  counter: {
    tab: 'نقطة الخدمة', title: 'نقطة الخدمة: عدد الواقفين ومدة الوقوف', service: 'counter', people: true,
    note: 'المقطع لأشخاص يقفون عند طاولة، لا عند نقطة بيع.',
    kpi: s => [['أشخاص وقفوا عند النقطة', s.served], [s.busy ? 'مدة الوقوف الحالية (ث)' : 'النقطة خالية منذ (ث)', Math.floor(s.dur)], ['متوسط مدة الوقوف (ث)', s.avg]],
    event: e => e[1] === 'start' ? [`وصول الشخص ${e[2]}`, false] : e[1] === 'end' ? [`انتهى الوقوف بعد ${seconds(e[3])}`, false] : [`النقطة خالية منذ ${seconds(e[2])}`, true],
  },
  seats: {
    tab: 'المكاتب', title: 'المكاتب: مقعد مشغول أم خالٍ، ومنذ متى', service: 'reception', people: true,
    note: 'المتابعة للمكان، لا للموظف.',
    kpi: s => [['مقاعد مشغولة من 4', s.used], ['تنبيهات خلوّ المقعد', s.alerts], ['أطول خلوّ حالي (ث)', Math.floor(Math.max(...s.seats.map(q => q[1])))]],
    event: e => e[1] === 'away' ? [`المقعد ${e[2]} خالٍ منذ ${seconds(e[3])}`, true] : [`عاد المقعد ${e[2]} مشغولًا بعد ${seconds(e[3])}`, false],
  },
  line: {
    tab: 'خط الإنتاج', title: 'خط الإنتاج: عدّ القطع عند خط محدّد', service: 'output',
    note: 'يتجاهل العدّ وصلات السير. وعدّ الكراتين على بابكم يعتمد على الفكرة نفسها، ويُقاس مقابل العدّ اليدوي قبل الاعتماد عليه.',
    kpi: s => [['قطع عبرت الخط', s.count], ['آخر قطعة قبل (ث)', s.count ? Math.floor(s.since) : '—'], ['قطعة كل (ث)', s.pace || '—']],
    event: e => e[1] === 'idle' ? [`لم تعبر أي قطعة منذ ${seconds(e[2])}`, true] : [`عبور القطعة ${e[2]}`, false],
  },
  health: {
    tab: 'صحة الكاميرات', title: 'صحة الكاميرات: هل الصورة سليمة الآن؟', service: 'health',
    note: 'الأعطال الأربعة أُضيفت إلى المقطع عمدًا لاختبار الرصد.',
    kpi: s => [['حالة الكاميرا', HEALTH[s.state]], ['أعطال رُصدت', s.faults], ['مدة الحالة الحالية (ث)', Math.floor(s.since)]],
    event: e => e[1] === 'ok' ? ['عادت الصورة سليمة', false] : [HEALTH[e[1]], true],
  },
};
const KEYS = Object.keys(CAMS), last = k => D[k].frames.at(-1)[2];

/* ---------- Review of alerts (kept in this browser only) ---------- */
const reviews = (() => { try { return JSON.parse(localStorage.getItem('mada-reviews')) || {}; } catch { return {}; } })();
const keep = () => { try { localStorage.setItem('mada-reviews', JSON.stringify(reviews)); } catch { /* storage blocked: kept until the page closes */ } };
const eventsOf = k => D[k].events.map((e, i) => { const [text, hot] = CAMS[k].event(e); return { id: `${k}:${i}`, t: e[0], text, hot }; });

/* ---------- Player ---------- */
const v = $('v'), c = $('c'), x = c.getContext('2d');
let cam = null, heat = false, logged = '', still = false;
let zone = null, drawing = null; // area drawn on the showroom picture: finished, and in progress (points as fractions)

function load(key, t) {
  if (cam !== key) { cam = key; heat = false; v.src = `media/${D[key].src}.mp4`; setZone(null); }
  const s = D[key];
  c.width = 1280; c.height = Math.round(1280 * s.h / s.w);
  $('seek').max = s.dur - .1; logged = '';
  if (t != null) v.currentTime = t;
  v.loop = route.page === 'home'; // on the camera page the clip stops at its end, so the log stays for review
  if (!still && !(calm.matches && route.page === 'home')) v.play().catch(() => {}); // the browser may refuse; the button then shows «تشغيل»
  buttons();
}
function buttons() {
  $('play').textContent = $('heroPlay').textContent = v.ended ? 'إعادة التشغيل' : v.paused ? 'تشغيل' : 'إيقاف مؤقت';
  $('hidden').textContent = CAMS[cam].people ? 'أُضيف التحليل وأُخفيت الوجوه.' : 'أُضيف التحليل.';
  $('heat').setAttribute('aria-pressed', heat); $('heat').hidden = $('draw').hidden = cam !== 'store';
  $('draw').setAttribute('aria-pressed', !!drawing); $('draw').textContent = drawing ? 'إنهاء الرسم' : 'ارسموا منطقة';
  $('view').classList.toggle('drawing', !!drawing);
}
const repaint = () => { buttons(); if (v.readyState > 1) paint(); };
v.onplay = v.onpause = () => cam && buttons();
v.onerror = () => { $('note').textContent = 'تعذّر تشغيل المقطع. يُرجى التأكد من وجود مجلد media بجوار الصفحة.'; };
$('play').onclick = $('heroPlay').onclick = () => v.paused ? v.play() : v.pause();
$('heat').onclick = () => { heat = !heat; repaint(); };
$('seek').oninput = e => { v.currentTime = +e.target.value; };

/* ---------- Drawing on the picture ---------- */
const labels = []; // boxes of the labels already drawn in this frame, so the next one moves up instead of covering them
function label(text, a, b, bg = OR) {
  const k = Math.min(2, Math.max(1, 760 / (c.clientWidth || 760))), H = 36 * k; // larger on small screens, so it stays readable
  x.font = `700 ${23 * k}px S`; x.direction = 'rtl'; x.textAlign = 'center'; x.textBaseline = 'middle';
  const w = x.measureText(text).width + 24 * k, l = Math.max(4, Math.min(c.width - w - 4, a - w / 2)), y0 = Math.max(4, Math.min(c.height - H - 4, b - H - 2));
  const free = y => y >= 4 && y + H <= c.height && !labels.some(q => l < q[0] + q[2] && q[0] < l + w && y < q[1] + H + 2 && q[1] < y + H + 2);
  const y = [0, -1, 1, -2, 2, -3, 3].map(n => y0 + n * (H + 4)).find(free) ?? y0;
  labels.push([l, y, w]);
  x.fillStyle = bg; x.fillRect(l, y, w, H); x.fillStyle = '#fff'; x.fillText(text, l + w / 2, y + H * .53);
}
function corners([a, b, q, d], col = OR, w = 4) {
  const L = Math.min(34, (q - a) / 3, (d - b) / 3);
  x.strokeStyle = col; x.lineWidth = w; x.beginPath();
  for (const [X, Y, i, j] of [[a, b, 1, 1], [q, b, -1, 1], [a, d, 1, -1], [q, d, -1, -1]]) { x.moveTo(X + i * L, Y); x.lineTo(X, Y); x.lineTo(X, Y + j * L); }
  x.stroke();
}
const trace = (points, close) => { points.forEach(([a, b], i) => x[i ? 'lineTo' : 'moveTo'](a * c.width, b * c.height)); if (close) x.closePath(); };
const middle = b => (b[1] + b[3]) / 2;

const PICTURE = {
  store(st, boxes, s) {
    if (!heat) { for (const b of boxes) if (b[0]) { corners(b.slice(1, 5)); label(`زائر ${b[0]}`, middle(b), b[2]); } return; }
    const spots = {}, r = c.width * .055; // only what has happened up to this moment
    for (const [t, a, b] of s.heat) if (t <= v.currentTime) (spots[`${a},${b}`] ??= [a, b, 0])[2]++;
    const top = Math.max(30, ...Object.values(spots).map(q => q[2]));
    x.save(); x.beginPath(); for (const f of s.floor) trace(f, true); x.clip(); // warm spots on the floor only, never on the goods
    for (const [a, b, n] of Object.values(spots)) {
      const X = a * c.width, Y = b * c.height, g = x.createRadialGradient(X, Y, 0, X, Y, r);
      g.addColorStop(0, `rgba(255,68,0,${.04 + .66 * n / top})`); g.addColorStop(1, 'rgba(255,68,0,0)');
      x.fillStyle = g; x.fillRect(X - r, Y - r, 2 * r, 2 * r);
    }
    x.restore(); label('حتى هذه اللحظة: اللون الأقوى = وقوف أطول', c.width / 2, 60, INK);
  },
  zone(st, boxes, s) {
    x.beginPath(); trace(s.poly, true);
    x.fillStyle = st.now ? 'rgba(255,68,0,.30)' : 'rgba(255,255,255,.10)'; x.fill();
    x.strokeStyle = st.now ? OR : '#fff'; x.lineWidth = 4; x.stroke();
    for (const b of boxes) { corners(b.slice(1, 5), b[5] ? OR : '#fff'); label(`${b[6] ? 'خوذة ✓' : 'خوذة ؟'}  ${b[7] ? 'سترة ✓' : 'سترة ؟'}`, middle(b), b[2], b[5] ? OR : DARK); }
  },
  shelf(st, boxes) {
    for (const b of boxes) corners(b.slice(1, 5), '#fff');
    if (st.diff < 0) label(`ناقص ${plural(-st.diff, '', 'قطعة واحدة', 'قطعتين', 'قطع', 'قطعة')} عن المسجَّل`, c.width / 2, c.height * .97);
  },
  counter(st, boxes) {
    for (const b of boxes) { corners(b.slice(1, 5)); label(st.busy ? `مدة الوقوف ${Math.floor(st.dur)} ث` : 'شخص', middle(b), Math.max(b[2], 42)); }
    if (!st.busy && st.dur >= 3) label(`النقطة خالية منذ ${Math.floor(st.dur)} ث`, c.width * .575, c.height * .5);
  },
  seats(st, boxes, s) {
    s.ref.forEach((r, i) => {
      const [busy, away] = st.seats[i], X = [r[0] * c.width, r[1] * c.height, r[2] * c.width, r[3] * c.height];
      corners(X, busy ? '#fff' : OR, busy ? 3 : 6);
      label(busy ? `مقعد ${i + 1}` : `خالٍ منذ ${Math.floor(away)} ث`, (X[0] + X[2]) / 2, X[3] + 40, busy ? DARK : OR);
    });
  },
  line(st, boxes, s) {
    const X = s.x * c.width, hot = st.count > 0 && st.since < .6;
    x.strokeStyle = hot ? OR : '#fff'; x.lineWidth = hot ? 9 : 4; x.setLineDash([18, 12]);
    x.beginPath(); x.moveTo(X, 0); x.lineTo(X, c.height); x.stroke(); x.setLineDash([]);
    label('خط العدّ', X, 46, hot ? OR : DARK);
    for (const b of boxes) { const done = middle(b) <= X; corners(b.slice(1, 5), done ? OR : '#fff', 5); if (done) label(`القطعة ${st.count}`, middle(b), b[2] - 6); }
  },
  health(st) {
    if (st.state === 'ok') return label('الصورة مطابقة للصورة المعتمدة', c.width / 2, 60, DARK);
    x.strokeStyle = OR; x.lineWidth = 14; x.strokeRect(7, 7, c.width - 14, c.height - 14);
    label(`تنبيه: ${HEALTH[st.state]}`, c.width / 2, 70);
  },
};

function paint() {
  const s = D[cam], t = v.currentTime, i = Math.min(s.frames.length - 1, Math.max(0, Math.round(t * 10)));
  const [, raw, st] = s.frames[i], scale = b => [b[0], b[1] * c.width, b[2] * c.height, b[3] * c.width, b[4] * c.height, ...b.slice(5)];
  x.drawImage(v, 0, 0, c.width, c.height);
  labels.length = 0;
  PICTURE[cam](st, raw.map(scale), s);
  if (zone || drawing) {
    x.beginPath(); trace(zone || drawing, !!zone);
    if (zone) { x.fillStyle = 'rgba(255,255,255,.22)'; x.fill(); }
    x.strokeStyle = '#fff'; x.lineWidth = 5; x.stroke();
    for (const [a, b] of drawing || []) { x.fillStyle = OR; x.fillRect(a * c.width - 9, b * c.height - 9, 18, 18); }
  }
  numbers(st, t);
}
const fill = (el, html) => { if (el.dataset.html !== html) { el.innerHTML = html; el.dataset.html = html; } };
function numbers(st, t) {
  const kpi = CAMS[cam].kpi(st);
  if (route.page === 'home') return fill($('heroK'), kpi.slice(0, 2).map(([a, b]) => `<div><dt>${a}</dt><dd>${b}</dd></div>`).join(''));
  fill($('k'), kpi.map(([a, b], i) => `<div><b${cam === 'health' && !i ? ' class="txt"' : ''}>${b}</b><span>${a}</span></div>`).join(''));
  const seen = eventsOf(cam).filter(e => e.t <= t + .05), mark = cam + seen.length;
  if (mark !== logged) { logged = mark; showLog(seen); }
  if (document.activeElement !== $('seek') || !v.paused) $('seek').value = t;
  $('seek').setAttribute('aria-valuetext', clock(t));
}
const REVIEW = { ok: 'مؤكد', no: 'تنبيه خاطئ' };
const logItem = e => `<li><button class="go" data-t="${e.t}"><time>${clock(e.t)}</time><span${e.hot ? ' class="hot"' : ''}>${e.text}</span></button>${e.hot
  ? `<div class="rv" role="group" aria-label="مراجعة تنبيه ${clock(e.t)}" data-id="${e.id}">${Object.entries(REVIEW).map(([r, n]) => `<button data-r="${r}" aria-pressed="${reviews[e.id] === r}">${n}</button>`).join('')}</div>` : ''}</li>`;
// New events are added at the end and nothing above them moves, so a press never lands on another alert.
function showLog(seen) {
  const box = $('log');
  if (box.dataset.cam !== cam) { box.innerHTML = ''; box.dataset.cam = cam; }
  while (box.children.length > seen.length) box.lastChild.remove();
  for (const e of seen.slice(box.children.length)) box.insertAdjacentHTML('beforeend', logItem(e));
  $('none').hidden = seen.length > 0;
  if (!box.matches(':hover, :focus-within')) box.scrollTop = box.scrollHeight;
}
$('log').onclick = e => {
  const go = e.target.closest('[data-t]'), r = e.target.closest('[data-r]');
  if (go) v.currentTime = +go.dataset.t;
  if (!r) return;
  const box = r.parentElement, id = box.dataset.id;
  if (reviews[id] === r.dataset.r) delete reviews[id]; else reviews[id] = r.dataset.r;
  for (const b of box.children) b.setAttribute('aria-pressed', reviews[id] === b.dataset.r);
  keep();
};
v.onseeked = v.onloadeddata = () => { if (!still) paint(); };
(function loop() {
  if (!still && !v.paused && v.readyState > 1 && (route.page === 'home' || route.page === 'cameras')) paint();
  requestAnimationFrame(loop);
})();

/* ---------- Draw your own area: counted at once from the boxes of the whole clip ---------- */
const inside = ([a, b], p) => p.reduce((r, [x1, y1], i) => {
  const [x0, y0] = p[(i || p.length) - 1];
  return (y0 > b) !== (y1 > b) && a < (x1 - x0) * (b - y0) / (y1 - y0) + x0 ? !r : r;
}, false);
function countIn(p) {
  const stay = {}, first = {};
  for (const [t, boxes] of D.store.frames) for (const b of boxes) if (b[0] && inside([middle(b), b[4] - .005], p)) {
    stay[b[0]] = (stay[b[0]] || 0) + .1; first[b[0]] ??= t;
  }
  return Object.keys(stay).filter(i => stay[i] >= 1).map(i => ({ who: i, sec: Math.round(stay[i]), t: first[i] })).sort((a, b) => a.t - b.t);
}
function setZone(p) {
  zone = p; drawing = null; $('mine').hidden = !p;
  if (p) {
    const r = countIn(p), all = r.reduce((a, b) => a + b.sec, 0);
    $('mineB').innerHTML = r.length
      ? `<p>${plural(r.length, '', 'دخلها زائر واحد', 'دخلها زائران', 'زوار دخلوها', 'زائرًا دخلوها')}. مجموع الوقوف: ${seconds(all)}.</p><ul>${r.map(q => `<li><button data-t="${q.t}">الزائر ${q.who}: ${seconds(q.sec)}، من ${clock(q.t)}</button></li>`).join('')}</ul>`
      : '<p>لم يقف أحد في هذه المنطقة خلال المقطع.</p>';
  }
  repaint();
}
const cancelDraw = () => { setZone(null); v.play().catch(() => {}); };
$('draw').onclick = () => {
  if (drawing) return drawing.length > 2 ? setZone(drawing) : cancelDraw();
  v.pause(); heat = false; zone = null; drawing = []; $('mine').hidden = false;
  $('mineB').innerHTML = '<p>انقروا على أرضية المعرض لوضع ثلاث نقاط أو أكثر، ثم اضغطوا «إنهاء الرسم». أو اختاروا منطقة جاهزة:</p><div class="pre"><button data-f="1">الممر الأيمن</button><button data-f="0">الممر الأيسر</button></div>';
  repaint();
};
$('mineX').onclick = cancelDraw;
$('mineB').onclick = e => {
  const { f, t } = e.target.dataset;
  if (f) { setZone(D.store.floor[f]); v.play().catch(() => {}); }
  if (t) v.currentTime = +t;
};
c.onclick = e => {
  if (!drawing) return;
  const r = c.getBoundingClientRect(), k = Math.min(r.width / c.width, r.height / c.height), w = c.width * k, h = c.height * k;
  const p = [(e.clientX - r.left - (r.width - w) / 2) / w, (e.clientY - r.top - (r.height - h) / 2) / h];
  if (p.every(q => q >= 0 && q <= 1)) { drawing.push(p); paint(); }
};

/* ---------- Home: the story of one shipment (illustrative) ---------- */
const STEPS = [['2:00 م', 'يفتح الموظف إذن الصرف: 40 كرتونًا'], ['2:03 م', 'تعبر الكراتين الباب واحدًا بعد آخر، والكاميرا تعدّ'],
  ['2:15 م', 'تُغلق الشحنة عند 42 كرتونًا، ويصل التنبيه'], ['2:20 م', 'يراجع المشرف التسجيل، فيجد كرتونين عليهما ملصق شحنة أخرى'],
  ['2:30 م', 'يعيد الكرتونين إلى شحنتهما قبل تحرّك الشاحنة']];
const sc = $('story'), sx = sc.getContext('2d'), DOOR = 430, GAP = 100, TOTAL = 42, Z = 7.4, FLOOR = 318;
const SICON = ['receipt', 'camera', 'bell', 'search', 'flag'];
let step = 0, crossed = -2, timer = 0;
$('steps').innerHTML = STEPS.map(([t, s], i) => `<li><button data-i="${i}"><span class="ib">${pixel(SICON[i])}</span><time>${t}</time><span>${s}</span></button></li>`).join('');

// The scene is drawn with the brochure's cells: # white, d w s greys, o orange.
const CELL = { '#': '#fff', o: OR, w: DARK, d: '#70737D', s: '#B8BBC3' }, HOT = { '#': OR, d: '#fff' }, PLAIN = { '#': '#E4E6EA', d: '#70737D' }, POST = { '#': '#D9DBE0' };
function cells(rows, a, b, pal = CELL) {
  rows.forEach((row, y) => [...row].forEach((q, i) => { if (q === ' ') return; sx.fillStyle = pal[q]; sx.beginPath(); sx.roundRect(a + i * Z, b + y * Z, Z * .84, Z * .84, Z * .12); sx.fill(); }));
}
function aim(a, b, w, h) { // detection corners
  sx.fillStyle = OR;
  for (let k = 0; k < 3; k++) for (const [i, j] of [[k, 0], [0, k], [w - 1 - k, 0], [w - 1, k], [k, h - 1], [0, h - 1 - k], [w - 1 - k, h - 1], [w - 1, h - 1 - k]]) sx.fillRect(a + i * Z, b + j * Z, Z * .84, Z * .84);
}
const carton = (a, hot) => { cells(PIXELS.carton, a - 5 * Z, FLOOR - 9 * Z, hot ? HOT : PLAIN); if (hot) aim(a - 7 * Z, FLOOR - 11 * Z, 14, 11); };
const feet = Array.from({ length: 130 }, (_, i) => [3, 4].includes(i % 18) ? '#' : ' ').join('');
const BELT = ['#'.repeat(130), Array.from({ length: 130 }, (_, i) => i % 3 ? 'd' : 's').join(''), '#'.repeat(130), feet, feet];
const RAYS = (() => { // what the camera sees: a fan of cells that fades with distance, the same on every visit
  let n = 7; const rnd = () => (n = n * 16807 % 2147483647) / 2147483647;
  return Array.from({ length: 130 }, () => { const t = Math.sqrt(rnd()), g = 2.42 + (rnd() - .5) * .75; return [Math.round(t * 270 * Math.cos(g) / Z) * Z, Math.round(t * 270 * Math.sin(g) / Z) * Z, t]; }).filter(r => r[2] > .1);
})();
function drawStory() {
  const n = step >= 2 ? TOTAL : Math.max(0, Math.floor(crossed)), L = DOOR - 15.5 * Z, shut = step >= 2;
  sx.clearRect(0, 0, sc.width, sc.height);
  for (let r = 0; r < (shut ? 26 : 8); r++) cells([(r % 2 ? 'd' : 'w').repeat(27)], L + 2 * Z, FLOOR - (27 - r) * Z, { w: '#22242B', d: DARK }); // the door: rolled up while the cartons pass, closed with the shipment
  if (!shut) for (const [a, b, t] of RAYS) { sx.globalAlpha = .75 * (1 - t) + .08; cells(['o'], DOOR + 205 + a, 66 + b); }
  sx.globalAlpha = 1;
  if (!shut) for (let i = 0; i < TOTAL; i++) { const X = DOOR - (crossed - i - .5) * GAP; if (X > -60 && X < sc.width + 60) carton(X, Math.abs(X - DOOR) < GAP / 2); } // carton i is under the camera when crossed = i + .5
  else for (let i = 0; i < 9; i++) { const odd = i === 6 || i === 7; if (step < 4 || !odd) carton(56 + i * GAP, step === 3 && odd); }
  cells(BELT, 0, FLOOR + 2);
  for (let y = 0; y < 27; y++) for (const X of [L, L + 29 * Z]) cells(['##'], X, FLOOR - (27 - y) * Z, POST);
  for (let y = 0; y < 3; y++) cells(['#'.repeat(31)], L, FLOOR - (30 - y) * Z, POST);
  cells(PIXELS.camera, DOOR + 200, 22);
  if (step === 4) cells(['          oo', '         ooo', '        ooo ', 'oo     ooo  ', 'ooo   ooo   ', ' ooo ooo    ', '  ooooo     ', '   ooo      '], 706 - 6 * Z, FLOOR - 9 * Z);
  fill($('sBook'), numeral(40)); fill($('sDoor'), numeral(n)); fill($('sDiff'), shut ? numeral(2) : '<i>؟</i>');
}
function setStep(i, play = false) {
  cancelAnimationFrame(timer); timer = 0; step = i; crossed = [-2, play ? -2 : 12][i] ?? TOTAL;
  $('steps').querySelectorAll('button').forEach((b, j) => j === i ? b.setAttribute('aria-current', 'step') : b.removeAttribute('aria-current'));
  $('storyPlay').textContent = play ? 'إيقاف' : 'شغّلوا القصة'; drawStory();
  if (!play) return;
  const t0 = performance.now(), length = i === 1 ? 9000 : 3400;
  const tick = now => {
    if (i === 1) { crossed = Math.min(TOTAL, Math.max(0, now - t0) / 1000 * 5.1 - 2); drawStory(); }
    if (now - t0 < length) timer = requestAnimationFrame(tick);
    else if (i < 4) setStep(i + 1, true);
    else { timer = 0; $('storyPlay').textContent = 'أعيدوا القصة'; }
  };
  timer = requestAnimationFrame(tick);
}
$('steps').onclick = e => { const b = e.target.closest('[data-i]'); if (b) setStep(+b.dataset.i); };
$('storyPlay').onclick = () => timer ? setStep(step) : calm.matches ? setStep((step + 1) % 5) : setStep(0, true); // reduced motion: one step per press
$('three').innerHTML = [['wh', 'هل ما خرج من المستودع يطابق المسجَّل؟'], ['shop', 'كم زائرًا دخل، وكم فاتورة صدرت؟'], ['office', 'هل يوجد من يستقبل الزائر طوال الدوام؟']]
  .map(([p, q]) => `<a href="#services/${p}"><img src="media/art/q-${p}.svg" alt=""><h3>${PLACES[p]}</h3><p>${q}</p><span>خدمات ${PLACES[p]}</span></a>`).join('');

const rowOf = ([i, a, b]) => `<li><span class="ib">${pixel(i)}</span><div><h3>${a}</h3><p>${b}</p></div></li>`;
$('stay').insertAdjacentHTML('afterbegin', pixel('camera'));
$('get').innerHTML = [['board', 'لوحة واحدة', 'تنتقلون فيها بين مواقعكم'], ['bell', 'تنبيه نصي', 'يصل إلى مسؤول الموقع'], ['play', 'مراجعة', 'يفتح المسؤول تسجيل الحدث، ويؤكده أو يستبعده'], ['list', 'تقرير كل صباح', 'ملخص اليوم السابق لكل موقع']].map(rowOf).join('');
$('priv').innerHTML = [['people', 'دون تعرّف على الوجوه', 'يسجّل البرنامج الحدث والمكان والمدة، لا الأسماء.'], ['lock', 'الفيديو يبقى في موقعكم', 'التحليل على جهاز لديكم، والتسجيل الأصلي يفتحه من تخوّلونه فقط، والتنبيه رسالة نصية دون فيديو.'],
  ['shield', 'تشغيل نظامي', 'يبدأ تحليل كاميرات المراقبة بعد موافقة مديرية الأمن العام وإبلاغ الموظفين.']].map(rowOf).join('');
$('faq').innerHTML = [['camera', 'هل نغيّر كاميراتنا؟', 'نفحصها في المعاينة. نستخدم ما يصلح منها، ونذكر ما يحتاج إلى تغيير قبل أي التزام.'], ['people', 'هل يُعرف الموظفون من وجوههم؟', 'لا. نرصد الحدث والمكان والمدة.'],
  ['lock', 'هل يتغيّر شيء في نظام&nbsp;SAP؟', 'لا. صلاحيتنا قراءة فقط.'], ['search', 'وإذا أخطأ البرنامج؟', 'يراجع المسؤول كل تنبيه قبل أي قرار، ونذكر عدد التنبيهات الخاطئة في التقرير.'],
  ['stack', 'هل نحتاج إلى أجهزة جديدة؟', 'يعمل التحليل على جهاز في موقعكم. نحدّد مواصفاته في المعاينة، وتظهر تكلفته في العرض المكتوب.'], ['gauge', 'وإن لم تنجح التجربة؟', 'تستلمون تقريرًا بالأرقام، ثم تقرّرون التوسع أو التوقف.']]
  .map(([i, a, b]) => `<div><dt>${pixel(i)}${a}</dt><dd>${b}</dd></div>`).join('');

/* ---------- Services ---------- */
const status = s => `<span class="st${s.live ? ' on' : ''}">${s.live ? 'الرصد جاهز للعرض' : 'نبنيها لكم'}</span>`;
const tri = ([a, b, g]) => `<dl class="tri"><div><dt>ما تراه الكاميرا</dt><dd>${a}</dd></div><div><dt>يُقارن مع</dt><dd>${b}</dd></div><div class="hot"><dt>النتيجة</dt><dd>${g}</dd></div></dl>`;
let place = 'any', onlyLive = false, shown = SERVICES;
$('chips').innerHTML = [['any', 'كل الأماكن'], ...Object.keys(CHAPTERS).map(k => [k, PLACES[k]])].map(([k, n]) => `<button data-p="${k}">${n}</button>`).join('') + '<span class="sep"></span><button data-p="live">الرصد جاهز للعرض</button>';
$('chips').onclick = e => {
  const p = e.target.dataset.p; if (!p) return;
  if (p === 'live') { onlyLive = !onlyLive; showServices(); } else location.hash = p === 'any' ? 'services' : `services/${p}`;
};
function showServices() {
  const here = s => place === 'any' || s.places.includes(place) || (place !== 'phone' && s.places.includes('all'));
  shown = SERVICES.filter(s => here(s) && (!onlyLive || s.live));
  for (const b of $('chips').querySelectorAll('button')) b.setAttribute('aria-pressed', b.dataset.p === 'live' ? onlyLive : b.dataset.p === place);
  const row = s => `<li><button class="svc" data-id="${s.id}"><span class="th"><img src="media/ex/${s.id}.jpg" alt="" width="720" height="396" loading="lazy"></span><div><div class="hd"><h3>${s.name}</h3>${status(s)}</div><p>${s.line}</p></div></button></li>`;
  const home = s => s.places[0] === 'all' ? 'office' : s.places[0];
  $('cards').innerHTML = Object.entries(CHAPTERS).map(([k, u]) => {
    const list = place === 'any' ? shown.filter(s => home(s) === k) : place === k ? shown : [];
    return list.length && `<section class="chap ${k}" aria-labelledby="h-${k}"><div class="col"><div class="no"><img src="media/art/n${u.no}.svg" alt="">${pixel(u.icon)}</div><h2 id="h-${k}">${PLACES[k]}</h2><p class="lead">${u.lead}</p><ul>${list.map(row).join('')}</ul>
      ${u.more ? `<p class="eye sp">${u.more[0]}</p>${tri(u.more.slice(1))}` : ''}${u.foot ? `<p class="cap">${u.foot}</p>` : ''}</div>
      <div class="pan"><div class="stick"><img src="media/art/${k}.svg" alt="${u.art}"><div class="alert">${pixel(u.card[0])}<div><h3>${u.card[1]}</h3><p>${u.card[2]}</p></div></div><p class="quote">${u.quote}</p></div></div></section>`;
  }).filter(Boolean).join('') || '<div class="wrap"><p class="lead">الرصد في خدمات هذا المكان نبنيه لكم. يمكنكم إلغاء هذه التصفية لعرضها.</p></div>';
  $('count').textContent = shown.map(s => s.name).join('، ');
}
$('cards').onclick = e => { const b = e.target.closest('[data-id]'); if (b) openService(b.dataset.id); };
const dlg = $('dlg');
// The example clip on top of a service: its texts follow the clip. Numbers of our analysed clips are read from data.js.
const lastOf = (list, t) => list.filter(q => q[0] <= t + .05).at(-1);
function example(id, t) {
  const e = EXAMPLES[id];
  if (!e.cam) { const [, out, hot] = lastOf(e.out, t); return [['ما تراه الكاميرا', lastOf(e.see, t)[1]], ['يُقارن مع', e.vs], ['النتيجة', out, hot]]; }
  const [k, from] = e.cam, at = from + t, f = D[k].frames[Math.min(D[k].frames.length - 1, Math.round(at * 10))], ev = eventsOf(k).filter(q => q.t <= at + .05).at(-1);
  if (id === 'ppe') { const n = i => `${f[1].filter(b => b[i]).length} من ${f[1].length}`; return f[1].length ? [['أشخاص في الصورة', f[1].length], ['يرتدون الخوذة', n(6)], ['يرتدون السترة', n(7)]] : [['أشخاص في الصورة', 0], ['يرتدون الخوذة', '—'], ['يرتدون السترة', '—']]; }
  const kpi = CAMS[k].kpi(f[2]); if (id === 'dwell') return [kpi[2], kpi[1], kpi[0]];
  return [kpi[0], kpi[1], ['آخر حدث', ev ? ev.text : 'لا أحداث بعد', ev?.hot]];
}
function follow(id) {
  const m = $('exV'), draw = () => m.isConnected && fill($('exT'), example(id, m.currentTime).map(([a, b, hot]) => `<div${hot ? ' class="hot"' : ''}><dt>${a}</dt><dd>${b}</dd></div>`).join(''));
  m.ontimeupdate = m.onseeked = draw; draw(); if (!calm.matches) m.play().catch(() => {});
}
const MADE = 'مثال توضيحي: المشهد مصنوع بالذكاء الاصطناعي، والأرقام للتوضيح.', REAL = p => `من مقطع فيديو عام للعرض، أُضيف التحليل${p ? ' وأُخفيت الوجوه' : ''}. <span dir="ltr">Intel IoT DevKit, CC BY 4.0</span>`;
function openService(id) {
  const s = SERVICES.find(q => q.id === id), list = shown.includes(s) ? shown : SERVICES, at = list.indexOf(s);
  const prev = list[(at + list.length - 1) % list.length], next = list[(at + 1) % list.length];
  const rows = [['المشكلة', s.problem], ['ما تراه الكاميرا', s.sees], ['يُقارن مع', s.vs], ['ما تحصلون عليه', s.gets, 'hot'], ['القرار', s.act], ['ما يلزم، وحدود الخدمة', s.need]];
  const watch = s.live ? ['شاهدوها على المقطع', s.live] : s.near ? ['شاهدوا مثالًا قريبًا: عدّ القطع على السير', s.near] : null;
  $('exV')?.pause();
  $('dB').innerHTML = `<div class="d"><div class="dh">${icon(s.icon)}<div><h2 id="dT">${s.name}</h2>${status(s)}</div><button class="x" data-x aria-label="إغلاق">×</button></div>
    <p class="quote">${s.q}</p><figure class="ex"><video id="exV" src="media/ex/${s.id}.mp4" poster="media/ex/${s.id}.jpg" muted loop playsinline controls controlslist="nodownload noremoteplayback" disablepictureinpicture aria-label="مقطع مثال: ${s.name}"></video><dl id="exT"></dl><figcaption>${EXAMPLES[s.id].cam ? REAL(CAMS[EXAMPLES[s.id].cam[0]].people) : MADE}</figcaption></figure>
    <dl class="tri">${rows.map(([a, b, k]) => `<div${k ? ` class="${k}"` : ''}><dt>${a}</dt><dd>${b}</dd></div>`).join('')}</dl>${s.note ? `<p class="nt">${s.note}</p>` : ''}
    <div class="dn">${watch ? `<button class="btn" data-cam="${watch[1]}" data-heat="${s.heat || ''}">${watch[0]}</button>` : ''}${list.length > 1 ? `<button data-id="${prev.id}" aria-label="الخدمة السابقة: ${prev.name}">السابقة</button><button data-id="${next.id}" aria-label="الخدمة التالية: ${next.name}">التالية</button>` : ''}</div></div>`;
  if (!dlg.open) dlg.showModal();
  follow(s.id);
  dlg.scrollTop = 0; $('dB').querySelector('[data-x]').focus();
}
dlg.onclose = () => { if (!dlg.open) $('exV')?.pause(); };
dlg.onclick = e => {
  const id = e.target.closest('[data-id]'), go = e.target.closest('[data-cam]');
  if (e.target === dlg || e.target.closest('[data-x]')) dlg.close();
  else if (id) openService(id.dataset.id);
  else if (go) location.hash = `cameras/${go.dataset.cam}${go.dataset.heat ? '/60/heat' : ''}`;
};
$('along').innerHTML = ALONGSIDE.map(a => `<div>${icon(a.icon)}<div><h3>${a.name}</h3><p>${a.line}</p></div></div>`).join('');
$('feat').innerHTML = FEATURES.map(f => `<li><h3>${f.name}</h3><p>${f.line}</p>${f.on ? `<a href="#${f.on}">جرّبوها هنا</a>` : '<span class="st">نبنيها في التجربة</span>'}</li>`).join('');

/* ---------- Report ---------- */
const HEAD = ['الكاميرا', 'أهم رقم', 'تنبيهات', 'مؤكدة', 'خاطئة', 'لم تُراجع'];
function showReport() {
  const rows = KEYS.map(k => {
    const a = eventsOf(k).filter(e => e.hot), n = r => a.filter(e => reviews[e.id] === r).length, [name, value] = CAMS[k].kpi(last(k))[['shelf', 'seats', 'health'].includes(k) ? 1 : 0];
    return { k, name, value, all: a.length, ok: n('ok'), no: n('no') };
  });
  const sum = f => rows.reduce((a, r) => a + r[f], 0), cells = r => [r.all, r.ok, r.no, r.all - r.ok - r.no].map((n, i) => `<td data-h="${HEAD[i + 2]}">${n}</td>`).join('');
  $('table').innerHTML = `<thead><tr>${HEAD.map(h => `<th scope="col">${h}</th>`).join('')}</tr></thead>
    <tbody>${rows.map(r => `<tr><td><a href="#cameras/${r.k}">${CAMS[r.k].tab}</a></td><td>${r.name}: ${r.value}</td>${cells(r)}</tr>`).join('')}</tbody>
    <tfoot><tr><td>المجموع</td><td></td>${cells({ all: sum('all'), ok: sum('ok'), no: sum('no') })}</tr></tfoot>`;
}
$('clear').onclick = () => { for (const k in reviews) delete reviews[k]; keep(); showReport(); };
$('xlsx').onclick = () => {
  const rows = [['الكاميرا', 'الوقت في المقطع', 'الحدث', 'النوع', 'المراجعة'],
    ...KEYS.flatMap(k => eventsOf(k).map(e => [CAMS[k].tab, clock(e.t), e.text, e.hot ? 'تنبيه' : 'حدث', e.hot ? REVIEW[reviews[e.id]] || 'لم يُراجع' : '']))];
  const a = document.createElement('a'); a.href = URL.createObjectURL(makeXlsx(rows, 'الأحداث', [16, 18, 42, 12, 16]));
  a.download = 'تقرير-الكاميرات.xlsx'; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000);
};
(function questions() {
  const top = (k, kind, i) => D[k].events.filter(e => e[1] === kind).sort((a, b) => b[i] - a[i])[0];
  const st = last('store'), co = last('counter'), out = top('shelf', 'out', 2), away = top('seats', 'back', 3), long = top('counter', 'end', 3), froze = top('health', 'frozen', 0);
  $('qa').innerHTML = [
    ['كم زائرًا دخل المعرض؟', `${plural(st.total, 'لم يدخل أحد', 'دخل زائر واحد', 'دخل زائران', 'زوار دخلوا', 'زائرًا دخلوا')} خلال ${seconds(Math.round(D.store.dur))}، وقضوا ${share(st)}% من وقتهم في الممر الأيمن.`, 'store', 64],
    ['متى كان أكبر سحب من الرف؟', `سُحبت ${pieces(out[2])} دفعة واحدة عند ${clock(out[0])}، وبقيت على الرف ${pieces(out[3])} من ${last('shelf').book}.`, 'shelf', out[0]],
    ['أي مقعد بقي خاليًا مدة أطول؟', `المقعد ${away[2]}، وبقي خاليًا ${seconds(away[3])}.`, 'seats', away[0] - 3],
    ['كم يطول الوقوف عند النقطة؟', `المتوسط ${seconds(co.avg)}، وأطول وقوف ${seconds(long[3])}. وبقيت النقطة خالية ${seconds(co.empty)} في المجموع.`, 'counter', long[0] - 5],
    ['هل تعطلت صورة أي كاميرا؟', `${plural(last('health').faults, 'لم يُرصد عطل', 'رُصد عطل واحد', 'رُصد عطلان', 'أعطال رُصدت', 'عطلًا رُصدت')} في مقطع الاختبار، وقد أُضيفت إليه عمدًا. آخرها توقف الصورة عند ${clock(froze[0])}.`, 'health', froze[0]],
  ].map(([q, a, k, t]) => `<details><summary>${q}</summary><p>${a} <a href="#cameras/${k}/${Math.ceil(t)}">افتحوا الدليل: ${CAMS[k].tab}، ${clock(Math.ceil(t))}</a></p></details>`).join('');
})();

/* ---------- Calculator ---------- */
// Reads 50,000,000 · 50.000.000 · ٥٠٬٠٠٠ as whole numbers, and 1,5 · 1.5 · ١٫٥ as one and a half in the percentage fields.
function read(i) {
  const el = $(i), text = el.value.replace(/[٠-٩]/g, d => d.charCodeAt(0) - 1632).replace(/[−–]/g, '-').trim();
  if (text.startsWith('-')) return 0;
  const plain = el.inputMode === 'decimal' ? text.replace(/[,،٫]/g, '.') : text.replace(/[.,،٬\s](?=\d{3}(\D|$))/g, '').replace(/[,،٫]/g, '.');
  return Math.min(parseFloat(plain.replace(/[^\d.]/g, '')) || 0, el.inputMode === 'decimal' ? 100 : 1e12);
}
function calc() {
  const riyal = n => `${Math.round(n).toLocaleString('en-US')} ريال`;
  $('o1').textContent = riyal(read('s') * read('l') * read('r') / 1e4);
  $('o2').textContent = riyal(read('n') * read('g') / 100 * read('b') * 360);
}
for (const i of document.querySelectorAll('.calc input')) { i.oninput = calc; i.onchange = () => { i.value = read(i.id).toLocaleString('en-US'); }; } // on leaving the field, show the number as it was read

/* ---------- Pages ---------- */
const TITLES = { home: 'كاميراتكم تفهم ما تراه', services: 'الخدمات', cameras: 'الكاميرات', report: 'التقرير', calc: 'احسبوا الأثر', start: 'كيف نبدأ' };
$('rail').innerHTML = KEYS.map(k => `<button data-k="${k}">${CAMS[k].tab}</button>`).join('');
$('rail').onclick = e => { const k = e.target.dataset.k; if (k) location.hash = `cameras/${k}`; };
function show() {
  const [p, sub, t, mode] = location.hash.slice(1).split('/'), page = TITLES[p] ? p : 'home';
  if (page !== route.page) { $('main').scrollTop = 0; scrollTo(0, 0); }
  route = { page };
  if (dlg.open) dlg.close();
  if (timer) setStep(step);
  for (const s of document.querySelectorAll('main > .page')) s.hidden = s.id !== `p-${page}`;
  for (const a of $('nav').children) a.hash === `#${page}` ? a.setAttribute('aria-current', 'page') : a.removeAttribute('aria-current');
  const here = $('nav').querySelector('[aria-current]'); $('nav').scrollLeft += here.getBoundingClientRect().left - $('nav').getBoundingClientRect().left - 40;
  document.body.dataset.page = page; $('end').hidden = page === 'cameras';
  document.title = `${TITLES[page]} · مدى ديجيتال`;
  if (page === 'home') {
    $('heroSlot').append($('view')); const fresh = cam !== 'store';
    load('store', fresh ? 26 : null); heat = false; if (zone || drawing) setZone(null);
  } else if (page === 'cameras') {
    const k = CAMS[sub] ? sub : cam || 'store', u = CAMS[k];
    $('camSlot').append($('view')); load(k, +t || null); if (!drawing) { heat = mode === 'heat'; buttons(); }
    $('ttl').textContent = u.title; $('note').textContent = u.note; $('svc').href = `#services/${u.service}`;
    for (const b of $('rail').children) b.setAttribute('aria-pressed', b.dataset.k === k);
  } else v.pause();
  if (page === 'services') {
    const s = SERVICES.find(q => q.id === sub);
    if (!s) place = CHAPTERS[sub] ? sub : 'any';
    showServices(); if (s) openService(s.id);
  }
  if (page === 'report') showReport();
}
window.onhashchange = show;

// For screenshots and recordings: await at('zone', 37) shows that exact moment without playing.
window.at = async (key, t) => {
  still = true; location.hash = `cameras/${key}`; await new Promise(r => setTimeout(r, 60)); v.pause();
  if (v.readyState < 2) await new Promise(r => v.addEventListener('loadeddata', r, { once: true }));
  if (Math.abs(v.currentTime - t) > .001) await new Promise(r => { v.addEventListener('seeked', r, { once: true }); v.currentTime = t; });
  paint();
};
calc();
Promise.allSettled(['400 26px S', '700 23px S', '400 26px D'].map(f => document.fonts.load(f, 'أ'))).then(() => { show(); setStep(0); });
