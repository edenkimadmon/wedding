const TZ = 'Asia/Jerusalem';
const MAX_LATE_MS = 24 * 3600e3;

function tzOffsetMin(utcMs) {
  const f = new Intl.DateTimeFormat('en-US', { timeZone: TZ, hour12: false, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit' });
  const p = Object.fromEntries(f.formatToParts(new Date(utcMs)).map(x => [x.type, x.value]));
  const asUTC = Date.UTC(+p.year, +p.month - 1, +p.day, (+p.hour) % 24, +p.minute, +p.second);
  return (asUTC - utcMs) / 60000;
}
function dueMs(date, time) {
  const [Y, M, D] = date.split('-').map(Number), [h, m] = (time || '09:00').split(':').map(Number);
  const guess = Date.UTC(Y, M - 1, D, h, m);
  return guess - tzOffsetMin(guess - 2 * 3600e3) * 60000;
}
const keyOf = r => (r.date || '') + ' ' + (r.time || '');
const whoLabel = (r, names) => r.who === 'a' ? names.a : r.who === 'b' ? names.b : names.a + ' ו' + names.b;

async function run(db, messaging, now = Date.now()) {
  const [remSnap, devSnap, setSnap] = await Promise.all([db.collection('reminders').get(), db.collection('devices').get(), db.doc('settings/main').get()]);
  const st = setSnap.exists ? setSnap.data() : {};
  const names = { a: st.nameA || 'כלה', b: st.nameB || 'חתן' };
  const devices = devSnap.docs.map(d => ({ id: d.id, ...d.data() })).filter(d => d.token);
  let sent = 0;
  for (const doc of remSnap.docs) {
    const r = doc.data();
    if (r.done || !r.date || r.notifiedKey === keyOf(r)) continue;
    const due = dueMs(r.date, r.time);
    if (due > now || now - due > MAX_LATE_MS) continue;
    const targets = devices.filter(d => r.who === 'a' ? d.key === 'a' : r.who === 'b' ? d.key === 'b' : true);
    if (!targets.length) continue;
    const res = await messaging.sendEachForMulticast({
      tokens: targets.map(d => d.token),
      data: { title: 'תזכורת: ' + (r.title || ''), body: (r.time ? r.time + ' · ' : '') + whoLabel(r, names) + (r.notes ? ' · ' + r.notes : ''), tag: 'rem-' + doc.id, url: './' },
      webpush: { headers: { Urgency: 'high', TTL: '86400' } },
    });
    await Promise.all(res.responses.map((x, i) => {
      const c = x.error && x.error.code;
      return c === 'messaging/registration-token-not-registered' || c === 'messaging/invalid-registration-token'
        ? db.doc('devices/' + targets[i].id).delete() : null;
    }));
    if (res.successCount > 0) { await doc.ref.update({ notifiedKey: keyOf(r) }); sent++; }
    console.log(`reminder "${r.title}": ${res.successCount}/${targets.length} sent`);
  }
  console.log(`done, ${sent} reminder(s) sent`);
  return sent;
}

module.exports = { run, dueMs };

if (require.main === module) {
  const admin = require('firebase-admin');
  if (!process.env.FIREBASE_SERVICE_ACCOUNT) { console.error('Missing FIREBASE_SERVICE_ACCOUNT secret'); process.exit(1); }
  admin.initializeApp({ credential: admin.credential.cert(JSON.parse(process.env.FIREBASE_SERVICE_ACCOUNT)) });
  run(admin.firestore(), admin.messaging()).catch(e => { console.error(e); process.exit(1); });
}
