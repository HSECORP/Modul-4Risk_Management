// ===================== CONFIG =====================
var APP_VERSION = '0.8.0';
var CHANGELOG = [
  { versi: '0.8.0', tanggal: '2026-12-25', isi: 'Mendukung mode offline: paket data dan sinkron tanpa data ganda.' },
  { versi: '0.7.0', tanggal: '2026-12-24', isi: 'JSA diperiksa Foreman/Supervisor sebelum review HSE, lengkap dengan tanda tangan QR.' },
  { versi: '0.6.0', tanggal: '2026-12-23', isi: 'Tanda tangan digital (kode QR) dan verifikasinya untuk IBPR, JSA, dan Izin Kerja.' },
  { versi: '0.5.0', tanggal: '2026-12-23', isi: 'Hapus (disembunyikan) dan tarik ke Draft untuk dokumen, ubah master data, daftar Penyusun dan Site.' },
  { versi: '0.4.0', tanggal: '2026-12-23', isi: 'Peran dan akses mengikuti nama terdaftar (PIN opsional). Risk Register memuat semua level dari IBPR Aktif.' },
  { versi: '0.3.0', tanggal: '2026-12-23', isi: 'Permit to Work, nomor JSA/PTW otomatis, data unduhan Form IBPR dengan filter (termasuk lokasi), daftar nama Supervisor dan HSE, dashboard persetujuan.' },
  { versi: '0.2.0', tanggal: '2026-12-23', isi: 'Mode terbuka tanpa login: nama, peran, dan departemen diisi sendiri. Kode akses opsional.' },
  { versi: '0.1.1', tanggal: '2026-12-23', isi: 'Seluruh back end digabung menjadi satu file Code.gs.' },
  { versi: '0.1.0', tanggal: '2026-12-23', isi: 'Rilis awal: login Google, IBPR & Peluang, review HSE, approval Supervisor, revisi, Risk Register, JSA, dashboard.' }
];

var ROLES = ['ADMIN', 'PENYUSUN', 'HSE', 'SUPERVISOR', 'FOREMAN'];
var KATEGORI = ['QUA', 'OHS', 'ENV'];
var KONDISI = ['Rutin', 'Non-Rutin', 'Normal', 'Abnormal', 'Darurat'];
var HIERARKI = ['Eliminasi', 'Substitusi', 'Rekayasa', 'Administratif', 'APD'];

var SHEETS = {
  Sync_Log: ['rid', 'action', 'data_id', 'waktu'],
  Master: ['jenis', 'kode', 'nama', 'induk', 'pin'],
  IBPR: ['id', 'root_id', 'revisi', 'departemen', 'lokasi', 'status', 'dibuat_oleh', 'direview_oleh', 'direview_pada', 'disetujui_oleh', 'disetujui_pada', 'catatan', 'updated_at', 'reviewer', 'approver'],
  IBPR_Item: ['id', 'ibpr_id', 'item_key', 'urutan', 'jenis', 'proses', 'aktivitas', 'kategori', 'kondisi', 'sumber', 'deskripsi', 'dampak', 'pihak', 'kepatuhan',
    's_awal', 'p_awal', 'nilai_awal', 'level_awal', 's_sisa', 'p_sisa', 'nilai_sisa', 'level_sisa', 'diterima', 's_target', 'p_target', 'nilai_target'],
  Controls: ['id', 'ibpr_id', 'item_id', 'jenis', 'hierarki', 'uraian', 'pic', 'tenggat', 'status'],
  Register: ['id', 'sumber', 'sumber_id', 'jenis', 'departemen', 'uraian', 'kontrol', 's', 'p', 'nilai', 'level', 'pic', 'tanggal_review', 'status', 'updated_at'],
  JSA: ['id', 'no_jsa', 'revisi', 'tanggal', 'nama_pekerjaan', 'nama_jabatan', 'departemen', 'jabatan_superior', 'lokasi', 'apd', 'langkah_json', 'status', 'dibuat_oleh', 'direview_oleh', 'direview_pada', 'disetujui_oleh', 'disetujui_pada', 'catatan', 'updated_at', 'reviewer', 'approver', 'pemeriksa', 'diperiksa_oleh', 'diperiksa_pada'],
  PTW: ['id', 'no_ptw', 'departemen', 'jsa_id', 'jenis', 'uraian', 'lokasi', 'mulai', 'selesai', 'pekerja', 'persyaratan_json', 'log_json', 'status', 'dibuat_oleh', 'direview_oleh', 'direview_pada', 'disetujui_oleh', 'disetujui_pada', 'diterbitkan_oleh', 'ditutup_oleh', 'catatan', 'updated_at', 'reviewer', 'approver'],
  Audit_Log: ['waktu', 'email', 'aksi', 'data_id', 'catatan']
};

/** Level mengikuti matriks perusahaan. jenis: 'R' (risiko) atau 'O' (peluang). */
function hitung(jenis, s, p) {
  s = Number(s); p = Number(p);
  if ([1, 2, 3, 4, 5].indexOf(s) < 0 || [1, 2, 3, 4, 5].indexOf(p) < 0) fail('Keparahan/benefit dan kemungkinan harus 1-5');
  var n = s * p, level;
  if (jenis === 'O') level = n >= 20 ? 'Extreme' : n >= 10 ? 'High' : n >= 5 ? 'Medium' : 'Low';
  else level = n >= 15 ? 'Extreme' : n >= 10 ? 'High' : n >= 5 ? 'Medium' : 'Low';
  return { nilai: n, level: level, diterima: jenis === 'O' ? n > 9 : n <= 9 };
}

// ===================== MAIN =====================
/**
 * API Modul 4 Risk Management.
 * GET  -> cek versi.
 * POST -> body JSON {action, user:{nama,peran,departemen}, kode, data}, header Content-Type: text/plain.
 */
function doGet() {
  return json({ ok: true, data: { app: 'Risk Management', versi: APP_VERSION } });
}

// action: [fungsi, menulis data?, peran yang boleh (null = semua)]
function routes() {
  return {
    'me': [function (u) { return u; }, false, null],
    'version': [function () { return { versi: APP_VERSION, changelog: CHANGELOG }; }, false, null],
    'master.list': [masterList, false, null],
    'master.save': [masterSave, true, ['ADMIN']],
    'master.delete': [masterDelete, true, ['ADMIN']],
    'pending.list': [pendingList, false, null],
    'ibpr.list': [ibprList, false, null],
    'ibpr.export': [ibprExport, false, null],
    'ibpr.get': [ibprGet, false, null],
    'ibpr.save': [ibprSave, true, ['PENYUSUN', 'HSE', 'SUPERVISOR', 'FOREMAN', 'ADMIN']],
    'ibpr.submit': [ibprSubmit, true, ['PENYUSUN', 'HSE', 'SUPERVISOR', 'FOREMAN', 'ADMIN']],
    'ibpr.review': [ibprReview, true, ['HSE']],
    'ibpr.approve': [ibprApprove, true, ['SUPERVISOR']],
    'ibpr.revise': [ibprRevise, true, ['PENYUSUN', 'HSE', 'SUPERVISOR', 'FOREMAN', 'ADMIN']],
    'control.status': [controlStatus, true, null],
    'register.list': [registerList, false, null],
    'register.sync': [registerSync, false, null],
    'register.save': [registerSave, true, ['HSE', 'SUPERVISOR', 'ADMIN']],
    'jsa.list': [jsaList, false, null],
    'jsa.get': [jsaGet, false, null],
    'jsa.save': [jsaSave, true, ['PENYUSUN', 'HSE', 'SUPERVISOR', 'FOREMAN', 'ADMIN']],
    'jsa.submit': [jsaSubmit, true, ['PENYUSUN', 'HSE', 'SUPERVISOR', 'FOREMAN', 'ADMIN']],
    'jsa.revise': [jsaRevise, true, ['PENYUSUN', 'HSE', 'SUPERVISOR', 'FOREMAN', 'ADMIN']],
    'jsa.check': [jsaCheck, true, ['FOREMAN', 'SUPERVISOR']],
    'jsa.review': [jsaReview, true, ['HSE']],
    'jsa.approve': [jsaApprove, true, ['SUPERVISOR']],
    'ptw.jenis': [ptwJenis, false, null],
    'ptw.list': [ptwList, false, null],
    'ptw.get': [ptwGet, false, null],
    'ptw.save': [ptwSave, true, ['PENYUSUN', 'HSE', 'SUPERVISOR', 'FOREMAN', 'ADMIN']],
    'ptw.submit': [ptwSubmit, true, ['PENYUSUN', 'HSE', 'SUPERVISOR', 'FOREMAN', 'ADMIN']],
    'ptw.review': [ptwReview, true, ['HSE']],
    'ptw.approve': [ptwApprove, true, ['SUPERVISOR']],
    'ptw.action': [ptwAction, true, ['PENYUSUN', 'HSE', 'SUPERVISOR', 'FOREMAN', 'ADMIN']],
    'ibpr.delete': [ibprDelete, true, ['PENYUSUN', 'HSE', 'SUPERVISOR', 'FOREMAN', 'ADMIN']],
    'jsa.delete': [jsaDelete, true, ['PENYUSUN', 'HSE', 'SUPERVISOR', 'FOREMAN', 'ADMIN']],
    'ptw.delete': [ptwDelete, true, ['PENYUSUN', 'HSE', 'SUPERVISOR', 'FOREMAN', 'ADMIN']],
    'register.delete': [registerDelete, true, ['HSE', 'ADMIN']],
    'ibpr.withdraw': [ibprWithdraw, true, ['PENYUSUN', 'HSE', 'SUPERVISOR', 'FOREMAN', 'ADMIN']],
    'jsa.withdraw': [jsaWithdraw, true, ['PENYUSUN', 'HSE', 'SUPERVISOR', 'FOREMAN', 'ADMIN']],
    'ptw.withdraw': [ptwWithdraw, true, ['PENYUSUN', 'HSE', 'SUPERVISOR', 'FOREMAN', 'ADMIN']],
    'ttd.get': [ttdGet, false, null],
    'ttd.verify': [ttdVerify, false, null],
    'offline.paket': [offlinePaket, false, null],
    'dashboard': [dashboard, false, null]
  };
}

function doPost(e) {
  var lock = null;
  try {
    var body = JSON.parse(e.postData.contents);
    var route = routes();
    if (!Object.prototype.hasOwnProperty.call(route, body.action)) fail('Action tidak dikenal');
    var r = route[body.action];
    var user = authenticate(body, body.action);
    if (r[1] && !user.nama) fail('Isi nama Anda dulu');
    if (r[2] && r[2].indexOf(user.peran) < 0) fail('Peran Anda tidak boleh melakukan aksi ini');
    if (r[1]) {
      lock = LockService.getScriptLock();
      lock.waitLock(20000);
    }
    // rid: nomor unik dari perangkat, agar kiriman ulang saat sinkron tidak tersimpan dua kali.
    var rid = r[1] ? String(body.rid || '').slice(0, 64) : '';
    if (rid) {
      var sudah = readAll('Sync_Log').filter(function (x) { return x.rid === rid; })[0];
      if (sudah) return json({ ok: true, data: { id: sudah.data_id, sudah: true }, versi: APP_VERSION });
    }
    var result = r[0](user, body.data || {});
    if (rid) insert('Sync_Log', [{ rid: rid, action: body.action, data_id: result && result.id || '', waktu: now() }]);
    if (r[1]) SpreadsheetApp.flush();
    return json({ ok: true, data: result, versi: APP_VERSION });
  } catch (err) {
    if (!err.isApp) console.error(err && err.stack || err);
    return json({ ok: false, error: err.isApp ? err.message : 'Terjadi kesalahan di server', versi: APP_VERSION });
  } finally {
    if (lock) lock.releaseLock();
  }
}

function json(o) {
  return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON);
}

function fail(msg) {
  var e = new Error(msg);
  e.isApp = true;
  throw e;
}

// ===================== AUTH =====================
/**
 * Tanpa login Google. Peran ditentukan server dari daftar nama (Master: ADMIN, HSE, SUPERVISOR).
 * Nama yang punya PIN hanya bisa dipakai dengan PIN itu. Nama yang tidak terdaftar = PENYUSUN.
 * Selama belum ada ADMIN terdaftar, siapa pun boleh memilih ADMIN (untuk pengisian awal).
 */
var PERAN_TERDAFTAR = ['ADMIN', 'HSE', 'SUPERVISOR', 'FOREMAN'];

function hashPin(nama, pin) {
  var b = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, String(nama).trim().toLowerCase() + ':' + pin);
  return Utilities.base64EncodeWebSafe(b);
}

function authenticate(body, action) {
  var kode = PropertiesService.getScriptProperties().getProperty('KODE_AKSES');
  if (kode && body.kode !== kode) fail('Kode akses salah');
  var u = body.user || {};
  var nama = String(u.nama || '').trim().slice(0, 60);
  var departemen = String(u.departemen || '').trim().slice(0, 60);
  var tamu = { email: '', nama: '', peran: 'PENYUSUN', departemen: departemen, daftarPeran: ['PENYUSUN'] };

  var master = readAll('Master');
  var milik = master.filter(function (m) { return PERAN_TERDAFTAR.indexOf(m.jenis) >= 0 && nama && sama(m.nama, nama); });
  var berpin = milik.filter(function (m) { return m.pin; });
  if (berpin.length) {
    var cache = CacheService.getScriptCache();
    var key = 'pin_' + hashPin(nama, 'kunci');
    var gagal = Number(cache.get(key) || 0);
    var pin = String(u.pin || '');
    var cocok = gagal < 5 && pin && berpin.some(function (m) { return m.pin === hashPin(nama, pin); });
    if (!cocok) {
      if (pin && gagal < 5) cache.put(key, String(gagal + 1), 600);
      // Baca data tetap boleh sebagai tamu; menulis dan cek identitas ditolak.
      var tulis = routes()[action] && routes()[action][1];
      if (tulis || action === 'me') fail(gagal >= 5 ? 'PIN salah berkali-kali, coba lagi 10 menit' : pin ? 'PIN salah' : 'Masukkan PIN untuk ' + nama);
      return tamu;
    }
  }

  var daftar = ['PENYUSUN'];
  milik.forEach(function (m) { if (daftar.indexOf(m.jenis) < 0) daftar.push(m.jenis); });
  var adaAdmin = master.some(function (m) { return m.jenis === 'ADMIN'; });
  if (!adaAdmin && nama) daftar.push('ADMIN');
  var peran = daftar.indexOf(u.peran) >= 0 ? u.peran : 'PENYUSUN';
  if (peran === 'SUPERVISOR' || peran === 'FOREMAN') departemen = milik.filter(function (m) { return m.jenis === peran; })[0].induk;
  return { email: milik.length ? milik[0].nama : nama, nama: milik.length ? milik[0].nama : nama, peran: peran, departemen: departemen, daftarPeran: daftar };
}

// ===================== DB =====================
function db() {
  var id = PropertiesService.getScriptProperties().getProperty('SPREADSHEET_ID');
  return id ? SpreadsheetApp.openById(id) : SpreadsheetApp.getActiveSpreadsheet();
}

function sheet(name) {
  var s = db().getSheetByName(name);
  if (!s) {
    s = db().insertSheet(name);
    pastikanUkuran(s, 1, SHEETS[name].length);
    s.getRange(1, 1, 1, SHEETS[name].length).setValues([SHEETS[name]]).setFontWeight('bold');
    s.setFrozenRows(1);
  }
  // Lengkapi judul kolom bila versi baru menambah kolom di akhir.
  var cols = SHEETS[name].length;
  if (s.getMaxColumns() < cols || String(s.getRange(1, cols, 1, 1).getValues()[0][0]) !== SHEETS[name][cols - 1]) {
    pastikanUkuran(s, 1, cols);
    s.getRange(1, 1, 1, cols).setValues([SHEETS[name]]).setFontWeight('bold');
  }
  return s;
}

/** Semua baris sebagai objek; semua nilai berupa teks. */
var MEMO = null; // diisi hanya saat membuat paket offline (tanpa penulisan)
function readAll(name) {
  if (MEMO && MEMO[name]) return MEMO[name].map(function (o) { return Object.assign({}, o); });
  var values = sheet(name).getDataRange().getValues();
  var head = SHEETS[name];
  var hasil = values.slice(1).map(function (row) {
    var o = {};
    head.forEach(function (h, i) { o[h] = row[i] === undefined || row[i] === null ? '' : String(row[i]); });
    return o;
  }).filter(function (o) { return o[head[0]] !== ''; });
  if (MEMO) { MEMO[name] = hasil; return hasil.map(function (o) { return Object.assign({}, o); }); }
  return hasil;
}

/** Cegah formula injection: teks yang diawali = + - @ disimpan sebagai teks biasa. */
function aman(v) {
  if (v === undefined || v === null) return '';
  var s = String(v);
  if (s.length > 45000) fail('Isian terlalu panjang');
  return /^[=+\-@']/.test(s) ? "'" + s : s;
}

function toRows(name, objs) {
  return objs.map(function (o) { return SHEETS[name].map(function (h) { return aman(o[h]); }); });
}

/** setValues tidak menambah ukuran sheet sendiri. */
function pastikanUkuran(s, rows, cols) {
  if (s.getMaxRows() < rows) s.insertRowsAfter(s.getMaxRows(), rows - s.getMaxRows());
  if (s.getMaxColumns() < cols) s.insertColumnsAfter(s.getMaxColumns(), cols - s.getMaxColumns());
}

function writeRows(name, startRow, objs) {
  if (!objs.length) return;
  pastikanUkuran(sheet(name), startRow + objs.length - 1, SHEETS[name].length);
  sheet(name).getRange(startRow, 1, objs.length, SHEETS[name].length).setNumberFormat('@').setValues(toRows(name, objs));
}

function insert(name, objs) {
  writeRows(name, sheet(name).getLastRow() + 1, objs);
}

/** Simpan satu objek berdasarkan kolom kunci (update bila ada, tambah bila belum). */
function upsert(name, obj, key) {
  var all = readAll(name);
  for (var i = 0; i < all.length; i++) {
    if (all[i][key].toLowerCase() === String(obj[key]).toLowerCase()) { writeRows(name, i + 2, [obj]); return; }
  }
  insert(name, [obj]);
}

/** Ganti seluruh baris yang cocok dengan baris baru (dipakai untuk item & kontrol draft). */
function replaceWhere(name, match, objs) {
  var s = sheet(name);
  var keep = readAll(name).filter(function (o) { return !match(o); }).concat(objs);
  var last = s.getLastRow();
  writeRows(name, 2, keep);
  if (last - 1 > keep.length) s.getRange(keep.length + 2, 1, last - 1 - keep.length, SHEETS[name].length).clearContent();
}

function find(name, id) {
  var o = readAll(name).filter(function (x) { return x.id === String(id); })[0];
  if (!o) fail('Data tidak ditemukan');
  return o;
}

function newId(prefix) { return prefix + '-' + Utilities.getUuid().slice(0, 8); }
function now() { return new Date().toISOString(); }

function audit(user, aksi, dataId, catatan) {
  insert('Audit_Log', [{ waktu: now(), email: user.email, aksi: aksi, data_id: dataId, catatan: catatan || '' }]);
}

// ===================== WORKFLOW =====================
/** Aturan status bersama IBPR dan JSA: Draft -> Review HSE -> Approval -> Aktif. */
function cekEdit(user, doc) {
  if (doc.status !== 'Draft') fail('Hanya Draft yang bisa diubah');
  if (doc.dibuat_oleh !== user.email && user.peran !== 'ADMIN') fail('Hanya pembuat dokumen yang bisa mengubah');
}

function cekDepartemen(user, departemen) {
  if (departemen !== user.departemen && ['HSE', 'ADMIN'].indexOf(user.peran) < 0) fail('Dokumen departemen lain');
}

/** PREFIX-KODEDEPT-YYYYMMDD-HHmm; ditambah -2, -3 bila menit yang sama. */
function nomorOtomatis(prefix, departemen, tabel, kolom) {
  var m = readAll('Master').filter(function (x) { return x.jenis === 'DEPARTEMEN' && x.nama.toLowerCase() === departemen.toLowerCase(); })[0];
  var kode = (m ? m.kode : departemen.slice(0, 3)).toUpperCase().replace(/[^A-Z0-9]/g, '') || 'UMUM';
  var dasar = prefix + '-' + kode + '-' + Utilities.formatDate(new Date(), Session.getScriptTimeZone(), 'yyyyMMdd-HHmm');
  var ada = readAll(tabel).map(function (x) { return x[kolom]; });
  var no = dasar, n = 1;
  while (ada.indexOf(no) >= 0) no = dasar + '-' + (++n);
  return no;
}

function cekVersi(doc, data) {
  if (data.updated_at !== doc.updated_at) fail('Data sudah diubah orang lain, muat ulang dulu');
}

function cekBukanSendiri(user, doc) {
  var boleh = PropertiesService.getScriptProperties().getProperty('ALLOW_SELF_APPROVAL') === 'Y';
  if (!boleh && doc.dibuat_oleh === user.email) fail('Tidak boleh memeriksa/menyetujui dokumen sendiri');
}

function keputusan(data) {
  if (data.keputusan !== 'setuju' && data.keputusan !== 'kembalikan') fail("keputusan harus 'setuju' atau 'kembalikan'");
  if (data.keputusan === 'kembalikan' && !String(data.catatan || '').trim()) fail('Catatan wajib diisi saat mengembalikan');
  return data.keputusan === 'setuju';
}

function sama(a, b) { return String(a).trim().toLowerCase() === String(b).trim().toLowerCase(); }

function terdaftar(jenis, nama, departemen) {
  return readAll('Master').some(function (m) { return m.jenis === jenis && sama(m.nama, nama) && (!departemen || sama(m.induk, departemen)); });
}

/** Dipanggil saat diajukan: pemeriksa dan penyetuju harus dipilih dari daftar. */
function cekPejabat(doc) {
  if (!doc.reviewer || !terdaftar('HSE', doc.reviewer)) fail('Pilih Personil HSE dari daftar');
  if (!doc.approver || !terdaftar('SUPERVISOR', doc.approver, doc.departemen)) fail('Pilih Supervisor departemen ' + doc.departemen + ' dari daftar');
  var boleh = PropertiesService.getScriptProperties().getProperty('ALLOW_SELF_APPROVAL') === 'Y';
  if (!boleh && (sama(doc.reviewer, doc.dibuat_oleh) || sama(doc.approver, doc.dibuat_oleh))) fail('Penyusun tidak boleh memeriksa/menyetujui dokumennya sendiri');
}

/** Semua dokumen yang sedang menunggu review HSE atau persetujuan Supervisor. */
function pendingList() {
  var out = [];
  [['IBPR', 'ibpr', function (d) { return d.lokasi; }, function () { return ''; }],
    ['JSA', 'jsa', function (d) { return d.nama_pekerjaan; }, function (d) { return d.no_jsa; }],
    ['PTW', 'ptw', function (d) { return d.uraian; }, function (d) { return d.no_ptw; }]].forEach(function (t) {
    readAll(t[0]).forEach(function (d) {
      if (['Pemeriksaan', 'Review HSE', 'Approval'].indexOf(d.status) < 0) return;
      out.push({ tipe: t[1], id: d.id, nomor: t[3](d), judul: t[2](d), departemen: d.departemen, status: d.status,
        reviewer: d.reviewer, approver: d.approver, pemeriksa: d.pemeriksa || '', pembuat: d.dibuat_oleh, updated_at: d.updated_at });
    });
  });
  return out.sort(function (a, b) { return a.updated_at.localeCompare(b.updated_at); });
}

function prosesReview(user, doc, data) {
  if (doc.status !== 'Review HSE') fail('Status bukan Review HSE');
  if (doc.reviewer && !sama(doc.reviewer, user.nama)) fail('Review ditujukan ke ' + doc.reviewer);
  cekVersi(doc, data);
  cekBukanSendiri(user, doc);
  var ok = keputusan(data);
  doc.status = ok ? 'Approval' : 'Draft';
  doc.direview_oleh = ok ? user.email : '';
  doc.direview_pada = ok ? now() : '';
  if (!ok) { doc.diperiksa_oleh = ''; doc.diperiksa_pada = ''; }
  doc.catatan = data.catatan || '';
  doc.updated_at = now();
}

function prosesApproval(user, doc, data) {
  if (doc.status !== 'Approval') fail('Status bukan Approval');
  if (doc.approver) { if (!sama(doc.approver, user.nama)) fail('Persetujuan ditujukan ke ' + doc.approver); }
  else if (doc.departemen !== user.departemen) fail('Hanya Supervisor departemen ' + doc.departemen + ' yang bisa menyetujui');
  cekVersi(doc, data);
  cekBukanSendiri(user, doc);
  var ok = keputusan(data);
  doc.status = ok ? 'Aktif' : 'Draft';
  doc.disetujui_oleh = ok ? user.email : '';
  doc.disetujui_pada = ok ? now() : '';
  if (!ok) { doc.direview_oleh = ''; doc.direview_pada = ''; doc.diperiksa_oleh = ''; doc.diperiksa_pada = ''; }
  doc.catatan = data.catatan || '';
  doc.updated_at = now();
}

function wajib(obj, fields) {
  fields.forEach(function (f) { if (!String(obj[f] === undefined ? '' : obj[f]).trim()) fail('Field wajib diisi: ' + f); });
}

function pilihan(v, list, label) {
  if (list.indexOf(v) < 0) fail(label + ' harus salah satu dari: ' + list.join(', '));
}

function tanggal(v) {
  if (v && !/^\d{4}-\d{2}-\d{2}$/.test(v)) fail('Format tanggal harus YYYY-MM-DD');
  return v || '';
}

// ===================== IBPR =====================
function ibprList(user, f) {
  return readAll('IBPR').filter(function (d) {
    return d.status !== 'Dihapus' && (!f.status || d.status === f.status) && (!f.departemen || d.departemen === f.departemen);
  });
}

function ibprGet(user, data) {
  var doc = find('IBPR', data.id);
  var controls = readAll('Controls').filter(function (c) { return c.ibpr_id === doc.id; });
  doc.items = readAll('IBPR_Item').filter(function (i) { return i.ibpr_id === doc.id; })
    .sort(function (a, b) { return a.urutan - b.urutan; })
    .map(function (i) {
      i.controls = controls.filter(function (c) { return c.item_id === i.id; });
      return i;
    });
  return doc;
}

/** Baris IBPR lintas dokumen untuk diunduh. Nilai filter: risiko = nilai sisa, peluang = nilai peluang. */
function ibprExport(user, f) {
  var status = f.status === undefined ? 'Aktif' : f.status;
  var docs = {};
  readAll('IBPR').forEach(function (d) {
    if (d.status !== 'Dihapus' && (!status || d.status === status) && (!f.departemen || d.departemen === f.departemen) && (!f.lokasi || d.lokasi === f.lokasi)) docs[d.id] = d;
  });
  var controls = readAll('Controls');
  return readAll('IBPR_Item').filter(function (i) {
    if (!docs[i.ibpr_id] || (f.jenis && i.jenis !== f.jenis)) return false;
    var nilai = Number(i.jenis === 'O' ? i.nilai_awal : i.nilai_sisa);
    var level = i.jenis === 'O' ? i.level_awal : i.level_sisa;
    return (!f.level || level === f.level) && (!f.min || nilai >= Number(f.min)) && (!f.max || nilai <= Number(f.max));
  }).map(function (i) {
    i.doc = docs[i.ibpr_id];
    i.controls = controls.filter(function (c) { return c.item_id === i.id; });
    return i;
  }).sort(function (a, b) { return a.doc.departemen.localeCompare(b.doc.departemen) || a.ibpr_id.localeCompare(b.ibpr_id) || a.urutan - b.urutan; });
}

/** Buat baru (tanpa id) atau simpan ulang Draft. Nilai dan level selalu dihitung server. */
function ibprSave(user, data) {
  var doc;
  if (data.id) {
    doc = find('IBPR', data.id);
    cekEdit(user, doc);
    cekVersi(doc, data);
  } else {
    var id = newId('IBPR');
    doc = { id: id, root_id: id, revisi: '0', status: 'Draft', dibuat_oleh: user.email };
  }
  wajib(data, ['departemen', 'lokasi']);
  cekDepartemen(user, data.departemen);
  if (doc.revisi !== '0' && data.departemen !== doc.departemen) fail('Departemen tidak boleh diubah saat revisi');
  doc.departemen = data.departemen;
  doc.lokasi = data.lokasi;
  doc.reviewer = data.reviewer || '';
  doc.approver = data.approver || '';
  doc.updated_at = now();

  var items = [], controls = [], keys = {};
  (data.items || []).forEach(function (x, n) {
    var jenis = x.jenis || 'R';
    pilihan(jenis, ['R', 'O'], 'jenis');
    pilihan(x.kategori, KATEGORI, 'kategori');
    pilihan(x.kondisi, KONDISI, 'kondisi');
    wajib(x, ['aktivitas', 'deskripsi']);
    var key = x.item_key || newId('K');
    if (keys[key]) fail('item_key ganda');
    keys[key] = true;
    var it = { id: newId('ITM'), ibpr_id: doc.id, item_key: key, urutan: n + 1, jenis: jenis };
    ['proses', 'aktivitas', 'kategori', 'kondisi', 'sumber', 'deskripsi', 'dampak', 'pihak', 'kepatuhan'].forEach(function (k) { it[k] = x[k] || ''; });

    var awal = hitung(jenis, x.s_awal, x.p_awal);
    it.s_awal = x.s_awal; it.p_awal = x.p_awal; it.nilai_awal = awal.nilai; it.level_awal = awal.level;
    var akhir = awal;
    if (jenis === 'R') {
      akhir = hitung(jenis, x.s_sisa, x.p_sisa);
      it.s_sisa = x.s_sisa; it.p_sisa = x.p_sisa; it.nilai_sisa = akhir.nilai; it.level_sisa = akhir.level;
      if (x.s_target || x.p_target) {
        it.s_target = x.s_target; it.p_target = x.p_target; it.nilai_target = hitung(jenis, x.s_target, x.p_target).nilai;
      }
    }
    it.diterima = akhir.diterima ? 'Ya' : 'Tidak';
    items.push(it);

    (x.controls || []).forEach(function (c) {
      pilihan(c.jenis, ['ada', 'tambahan'], 'jenis kontrol');
      if (jenis === 'R') pilihan(c.hierarki, HIERARKI, 'hierarki');
      wajib(c, ['uraian']);
      controls.push({ id: newId('CTL'), ibpr_id: doc.id, item_id: it.id, jenis: c.jenis, hierarki: c.hierarki || '', uraian: c.uraian,
        pic: String(c.pic || '').trim(), tenggat: tanggal(c.tenggat), status: c.status === 'Selesai' ? 'Selesai' : 'Terbuka' });
    });
  });

  upsert('IBPR', doc, 'id');
  replaceWhere('IBPR_Item', function (i) { return i.ibpr_id === doc.id; }, items);
  replaceWhere('Controls', function (c) { return c.ibpr_id === doc.id; }, controls);
  audit(user, 'ibpr.save', doc.id);
  return ibprGet(user, { id: doc.id });
}

function ibprSubmit(user, data) {
  var doc = find('IBPR', data.id);
  cekEdit(user, doc);
  cekVersi(doc, data);
  var full = ibprGet(user, data);
  if (!full.items.length) fail('Isi minimal satu baris IBPR');
  full.items.forEach(function (i) {
    var berPic = i.controls.some(function (c) { return c.jenis === 'tambahan' && c.pic && c.tenggat; });
    if (i.jenis === 'R' && i.diterima === 'Tidak' && (!berPic || !i.nilai_target))
      fail('Baris ' + i.urutan + ': risiko sisa belum diterima, isi pengendalian tambahan (PIC, tenggat) dan target risiko');
    if (i.jenis === 'O' && i.diterima === 'Ya' && !berPic)
      fail('Baris ' + i.urutan + ': peluang High/Extreme wajib punya tindak lanjut dengan PIC dan tenggat');
  });
  cekPejabat(doc);
  doc.status = 'Review HSE';
  doc.updated_at = now();
  upsert('IBPR', doc, 'id');
  audit(user, 'ibpr.submit', doc.id);
  return doc;
}

function ibprReview(user, data) {
  var doc = find('IBPR', data.id);
  prosesReview(user, doc, data);
  upsert('IBPR', doc, 'id');
  audit(user, 'ibpr.review:' + data.keputusan, doc.id, data.catatan);
  return doc;
}

function ibprApprove(user, data) {
  var doc = find('IBPR', data.id);
  prosesApproval(user, doc, data);
  if (doc.status === 'Aktif') {
    readAll('IBPR').filter(function (d) { return d.root_id === doc.root_id && d.id !== doc.id && d.status === 'Aktif'; })
      .forEach(function (d) { d.status = 'Diganti'; d.updated_at = now(); upsert('IBPR', d, 'id'); });
    syncRegister(doc);
  }
  upsert('IBPR', doc, 'id');
  audit(user, 'ibpr.approve:' + data.keputusan, doc.id, data.catatan);
  return doc;
}

/** Dokumen Aktif tidak diubah langsung: buat salinan Draft dengan revisi berikutnya. */
function ibprRevise(user, data) {
  var lama = find('IBPR', data.id);
  if (lama.status !== 'Aktif') fail('Hanya IBPR Aktif yang bisa direvisi');
  cekDepartemen(user, lama.departemen);
  var terbuka = readAll('IBPR').some(function (d) { return d.root_id === lama.root_id && ['Draft', 'Review HSE', 'Approval'].indexOf(d.status) >= 0; });
  if (terbuka) fail('Sudah ada revisi yang sedang berjalan');
  var full = ibprGet(user, data);
  var id = newId('IBPR');
  var baru = { id: id, root_id: lama.root_id, revisi: Number(lama.revisi) + 1, departemen: lama.departemen, lokasi: lama.lokasi,
    status: 'Draft', dibuat_oleh: user.email, updated_at: now(), reviewer: lama.reviewer, approver: lama.approver };
  var items = [], controls = [];
  full.items.forEach(function (i) {
    var itemId = newId('ITM');
    i.controls.forEach(function (c) { c.id = newId('CTL'); c.ibpr_id = id; c.item_id = itemId; controls.push(c); });
    delete i.controls;
    i.id = itemId; i.ibpr_id = id;
    items.push(i);
  });
  insert('IBPR', [baru]);
  insert('IBPR_Item', items);
  insert('Controls', controls);
  audit(user, 'ibpr.revise', id, 'dari ' + lama.id);
  return ibprGet(user, { id: id });
}

/** PIC (atau HSE/Supervisor departemen) menutup tindakan. */
function controlStatus(user, data) {
  pilihan(data.status, ['Terbuka', 'Selesai'], 'status');
  var c = find('Controls', data.id);
  var doc = find('IBPR', c.ibpr_id);
  if (doc.status !== 'Aktif') fail('IBPR belum Aktif');
  var boleh = (c.pic && c.pic.toLowerCase() === user.email.toLowerCase()) || user.peran === 'HSE' || (user.peran === 'SUPERVISOR' && user.departemen === doc.departemen);
  if (!boleh) fail('Hanya PIC, HSE, atau Supervisor departemen');
  c.status = data.status;
  upsert('Controls', c, 'id');
  audit(user, 'control.status:' + data.status, c.id);
  return c;
}

// ===================== REGISTER =====================
/** Melengkapi Register dari IBPR Aktif yang belum masuk (mis. disetujui sebelum versi ini). Tidak mengubah baris yang sudah ada. */
function registerSync() {
  var lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    readAll('IBPR').filter(function (d) { return d.status === 'Aktif'; }).forEach(function (d) { syncRegister(d, true); });
    SpreadsheetApp.flush();
  } finally { lock.releaseLock(); }
  return true;
}

/** Semua risiko dan peluang dari IBPR Aktif masuk Register; kunci root_id + item_key mencegah duplikat. */
function syncRegister(doc, hanyaBaru) {
  var controls = readAll('Controls').filter(function (c) { return c.ibpr_id === doc.id; });
  var reg = readAll('Register');
  var masih = {};
  readAll('IBPR_Item').filter(function (i) {
    return i.ibpr_id === doc.id;
  }).forEach(function (i) {
    var sid = doc.root_id + '/' + i.item_key;
    masih[sid] = true;
    var lama = reg.filter(function (r) { return r.sumber === 'IBPR' && r.sumber_id === sid; })[0];
    if (lama && hanyaBaru) return;
    var row = lama || { id: newId('RSK') };
    var O = i.jenis === 'O';
    var cs = controls.filter(function (c) { return c.item_id === i.id; });
    var pic = cs.filter(function (c) { return c.jenis === 'tambahan' && c.pic; })[0] || cs.filter(function (c) { return c.pic; })[0];
    row.sumber = 'IBPR'; row.sumber_id = sid; row.jenis = i.jenis; row.departemen = doc.departemen;
    row.uraian = i.aktivitas + ': ' + i.deskripsi;
    row.kontrol = cs.map(function (c) { return c.uraian; }).join('; ');
    row.s = O ? i.s_awal : i.s_sisa; row.p = O ? i.p_awal : i.p_sisa; row.nilai = O ? i.nilai_awal : i.nilai_sisa; row.level = O ? i.level_awal : i.level_sisa;
    row.pic = pic ? pic.pic : '';
    row.tanggal_review = pic ? pic.tenggat : '';
    row.status = 'Terbuka'; row.updated_at = now();
    upsert('Register', row, 'id');
  });
  if (hanyaBaru) return;
  // Baris yang sudah tidak ada di revisi terbaru tidak dihapus, tapi ditandai untuk ditinjau.
  reg.filter(function (r) { return r.sumber === 'IBPR' && r.sumber_id.indexOf(doc.root_id + '/') === 0 && !masih[r.sumber_id] && r.status === 'Terbuka'; })
    .forEach(function (r) { r.status = 'Perlu Review'; r.updated_at = now(); upsert('Register', r, 'id'); });
}

function registerList(user, f) {
  return readAll('Register').filter(function (r) {
    return r.status !== 'Dihapus' && (!f.departemen || r.departemen === f.departemen) && (!f.level || r.level === f.level) && (!f.status || r.status === f.status);
  });
}

/** Input manual (inspeksi, insiden, HRA, lingkungan) atau pembaruan data register. */
function registerSave(user, data) {
  var row;
  if (data.id) {
    row = find('Register', data.id);
    cekVersi(row, data);
  } else {
    pilihan(data.sumber, ['Inspeksi', 'Insiden', 'HRA', 'Lingkungan', 'Lainnya'], 'sumber');
    row = { id: newId('RSK'), sumber: data.sumber, sumber_id: data.sumber_id || '', departemen: data.departemen, jenis: data.jenis || 'R', status: 'Terbuka' };
  }
  if (user.peran === 'SUPERVISOR' && row.departemen !== user.departemen) fail('Register departemen lain');
  ['uraian', 'kontrol', 'pic', 'tanggal_review', 'status', 's', 'p'].forEach(function (k) { if (data[k] !== undefined) row[k] = data[k]; });
  wajib(row, ['departemen', 'uraian']);
  pilihan(row.jenis, ['R', 'O'], 'jenis');
  pilihan(row.status, ['Terbuka', 'Perlu Review', 'Ditutup'], 'status');
  tanggal(row.tanggal_review);
  var h = hitung(row.jenis, row.s, row.p);
  row.nilai = h.nilai; row.level = h.level; row.updated_at = now();
  upsert('Register', row, 'id');
  audit(user, 'register.save', row.id);
  return row;
}

function dashboard(user, f) {
  var out = { register_per_level: { Low: 0, Medium: 0, High: 0, Extreme: 0 }, register_per_departemen: {}, ibpr_per_status: {}, tindakan_lewat_tenggat: [] };
  registerList(user, f).filter(function (r) { return r.status !== 'Ditutup' && r.jenis === 'R'; }).forEach(function (r) {
    out.register_per_level[r.level]++;
    out.register_per_departemen[r.departemen] = (out.register_per_departemen[r.departemen] || 0) + 1;
  });
  var aktif = {};
  ibprList(user, f).forEach(function (d) {
    out.ibpr_per_status[d.status] = (out.ibpr_per_status[d.status] || 0) + 1;
    if (d.status === 'Aktif') aktif[d.id] = d.departemen;
  });
  var hariIni = Utilities.formatDate(new Date(), Session.getScriptTimeZone(), 'yyyy-MM-dd');
  out.tindakan_lewat_tenggat = readAll('Controls').filter(function (c) {
    return aktif[c.ibpr_id] && c.status !== 'Selesai' && c.tenggat && c.tenggat < hariIni;
  });
  return out;
}

// ===================== JSA =====================
/** JSA mengikuti form F.01/PROS-SLS-IMS-HSE-05 (tanpa skor risiko). langkah: [{uraian, bahaya:[{uraian, tindakan:[teks]}]}] */
function jsaOut(d) {
  d.langkah = JSON.parse(d.langkah_json || '[]');
  delete d.langkah_json;
  return d;
}

function jsaList(user, f) {
  return readAll('JSA').filter(function (d) { return d.status !== 'Dihapus' && (!f.status || d.status === f.status) && (!f.departemen || d.departemen === f.departemen); }).map(jsaOut);
}

function jsaGet(user, data) { return jsaOut(find('JSA', data.id)); }

function jsaSave(user, data) {
  var doc;
  if (data.id) {
    doc = find('JSA', data.id);
    cekEdit(user, doc);
    cekVersi(doc, data);
  } else {
    doc = { id: newId('JSA'), revisi: '0', status: 'Draft', dibuat_oleh: user.email };
  }
  wajib(data, ['nama_pekerjaan', 'departemen', 'lokasi']);
  cekDepartemen(user, data.departemen);
  if (doc.revisi !== '0' && data.departemen !== doc.departemen) fail('Departemen tidak boleh diubah saat revisi');
  ['nama_pekerjaan', 'nama_jabatan', 'departemen', 'jabatan_superior', 'lokasi', 'apd'].forEach(function (k) { doc[k] = data[k] || ''; });
  doc.tanggal = tanggal(data.tanggal);
  doc.reviewer = data.reviewer || '';
  doc.approver = data.approver || '';
  doc.pemeriksa = data.pemeriksa || '';
  if (!doc.no_jsa) doc.no_jsa = nomorOtomatis('JSA', doc.departemen, 'JSA', 'no_jsa');
  doc.langkah_json = JSON.stringify((data.langkah || []).map(function (l) {
    wajib(l, ['uraian']);
    return { uraian: l.uraian, bahaya: (l.bahaya || []).map(function (b) {
      wajib(b, ['uraian']);
      return { uraian: b.uraian, tindakan: (b.tindakan || []).filter(String) };
    }) };
  }));
  doc.updated_at = now();
  upsert('JSA', doc, 'id');
  audit(user, 'jsa.save', doc.id);
  return jsaGet(user, { id: doc.id });
}

function jsaSubmit(user, data) {
  var doc = find('JSA', data.id);
  cekEdit(user, doc);
  cekVersi(doc, data);
  var langkah = JSON.parse(doc.langkah_json || '[]');
  var lengkap = langkah.length && langkah.every(function (l) {
    return l.bahaya.length && l.bahaya.every(function (b) { return b.tindakan.length; });
  });
  if (!lengkap) fail('Setiap langkah wajib punya bahaya, dan setiap bahaya punya tindakan');
  cekPejabat(doc);
  cekPemeriksa(doc);
  doc.status = 'Pemeriksaan';
  doc.updated_at = now();
  upsert('JSA', doc, 'id');
  audit(user, 'jsa.submit', doc.id);
  return jsaOut(doc);
}

function jsaRevise(user, data) {
  var lama = find('JSA', data.id);
  if (lama.status !== 'Aktif') fail('Hanya JSA Aktif yang bisa direvisi');
  cekDepartemen(user, lama.departemen);
  var terbuka = readAll('JSA').some(function (d) {
    return d.no_jsa === lama.no_jsa && d.departemen === lama.departemen && ['Draft', 'Pemeriksaan', 'Review HSE', 'Approval'].indexOf(d.status) >= 0;
  });
  if (terbuka) fail('Sudah ada revisi yang sedang berjalan');
  var baru = {};
  SHEETS.JSA.forEach(function (k) { baru[k] = lama[k]; });
  baru.id = newId('JSA'); baru.revisi = Number(lama.revisi) + 1; baru.status = 'Draft'; baru.dibuat_oleh = user.email; baru.updated_at = now();
  ['diperiksa_oleh', 'diperiksa_pada', 'direview_oleh', 'direview_pada', 'disetujui_oleh', 'disetujui_pada', 'catatan'].forEach(function (k) { baru[k] = ''; });
  insert('JSA', [baru]);
  audit(user, 'jsa.revise', baru.id, 'dari ' + lama.id);
  return jsaGet(user, { id: baru.id });
}

/** Pemeriksa: Foreman atau Supervisor departemen dokumen. */
function cekPemeriksa(doc) {
  if (!doc.pemeriksa || !(terdaftar('FOREMAN', doc.pemeriksa, doc.departemen) || terdaftar('SUPERVISOR', doc.pemeriksa, doc.departemen)))
    fail('Pilih Pemeriksa (Foreman/Supervisor) departemen ' + doc.departemen + ' dari daftar');
  var boleh = PropertiesService.getScriptProperties().getProperty('ALLOW_SELF_APPROVAL') === 'Y';
  if (!boleh && sama(doc.pemeriksa, doc.dibuat_oleh)) fail('Penyusun tidak boleh memeriksa dokumennya sendiri');
}

function prosesPeriksa(user, doc, data) {
  if (doc.status !== 'Pemeriksaan') fail('Status bukan Pemeriksaan');
  if (!sama(doc.pemeriksa, user.nama)) fail('Pemeriksaan ditujukan ke ' + doc.pemeriksa);
  cekVersi(doc, data);
  cekBukanSendiri(user, doc);
  var ok = keputusan(data);
  doc.status = ok ? 'Review HSE' : 'Draft';
  doc.diperiksa_oleh = ok ? user.email : '';
  doc.diperiksa_pada = ok ? now() : '';
  doc.catatan = data.catatan || '';
  doc.updated_at = now();
}

function jsaCheck(user, data) { return jsaPutuskan(user, data, prosesPeriksa, 'jsa.check'); }
function jsaReview(user, data) { return jsaPutuskan(user, data, prosesReview, 'jsa.review'); }
function jsaApprove(user, data) { return jsaPutuskan(user, data, prosesApproval, 'jsa.approve'); }

function jsaPutuskan(user, data, proses, aksi) {
  var doc = find('JSA', data.id);
  proses(user, doc, data);
  if (doc.status === 'Aktif') {
    readAll('JSA').filter(function (d) { return d.no_jsa === doc.no_jsa && d.departemen === doc.departemen && d.id !== doc.id && d.status === 'Aktif'; })
      .forEach(function (d) { d.status = 'Diganti'; d.updated_at = now(); upsert('JSA', d, 'id'); });
  }
  upsert('JSA', doc, 'id');
  audit(user, aksi + ':' + data.keputusan, doc.id, data.catatan);
  return jsaOut(doc);
}

// ===================== PTW =====================
/** Permit to Work: Draft -> Review HSE (cek persyaratan) -> Approval -> Disetujui -> Terbit <-> Ditangguhkan -> Ditutup.
 *  Daftar persyaratan di bawah adalah contoh awal, sesuaikan dengan form perusahaan. */
var PTW_JENIS = {
  'Pekerjaan Panas': ['APAR siap di lokasi', 'Bahan mudah terbakar disingkirkan', 'Fire watch ditunjuk', 'APD las/panas dipakai'],
  'Bekerja di Ketinggian': ['Full body harness diperiksa', 'Titik angkur memadai', 'Perancah/tangga layak', 'Area bawah dibarikade'],
  'Ruang Terbatas': ['Uji gas dilakukan', 'Ventilasi memadai', 'Attendant berjaga di pintu masuk', 'Rencana penyelamatan tersedia'],
  'Listrik / LOTO': ['Sumber energi diisolasi (LOTO)', 'Uji tidak bertegangan', 'Petugas berkompeten', 'APD listrik dipakai'],
  'Penggalian': ['Utilitas bawah tanah diperiksa', 'Dinding galian diamankan', 'Akses keluar tersedia', 'Area dibarikade'],
  'Pengangkatan': ['Alat angkat tersertifikasi', 'Lifting plan tersedia', 'Rigger dan operator berkompeten', 'Area angkat dibarikade'],
  'Umum': ['JSA disosialisasikan', 'APD sesuai', 'Area kerja aman']
};

/** Waktu setempat (zona waktu project) dengan format input datetime-local. */
function waktuLokal() { return Utilities.formatDate(new Date(), Session.getScriptTimeZone(), "yyyy-MM-dd'T'HH:mm"); }

function ptwOut(d) {
  d.persyaratan = JSON.parse(d.persyaratan_json || '[]');
  d.log = JSON.parse(d.log_json || '[]');
  delete d.persyaratan_json; delete d.log_json;
  d.kedaluwarsa = (d.status === 'Terbit' || d.status === 'Ditangguhkan') && d.selesai < waktuLokal();
  return d;
}

function ptwJenis() { return PTW_JENIS; }
function ptwList(user, f) {
  return readAll('PTW').filter(function (d) { return d.status !== 'Dihapus' && (!f.status || d.status === f.status) && (!f.departemen || d.departemen === f.departemen); }).map(ptwOut);
}
function ptwGet(user, data) { return ptwOut(find('PTW', data.id)); }

function cekJsaAktif(doc) {
  var j = find('JSA', doc.jsa_id);
  if (j.status !== 'Aktif' || j.departemen !== doc.departemen) fail('JSA terkait harus berstatus Aktif dan satu departemen');
}

function ptwSave(user, data) {
  var doc;
  if (data.id) {
    doc = find('PTW', data.id);
    cekEdit(user, doc);
    cekVersi(doc, data);
  } else {
    doc = { id: newId('PTW'), status: 'Draft', dibuat_oleh: user.email, log_json: '[]' };
  }
  wajib(data, ['departemen', 'jsa_id', 'jenis', 'uraian', 'lokasi', 'mulai', 'selesai', 'pekerja']);
  cekDepartemen(user, data.departemen);
  if (!Object.prototype.hasOwnProperty.call(PTW_JENIS, data.jenis)) fail('Jenis izin tidak dikenal');
  var fmt = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/;
  if (!fmt.test(data.mulai) || !fmt.test(data.selesai) || data.selesai <= data.mulai) fail('Waktu selesai harus setelah waktu mulai');
  ['departemen', 'jsa_id', 'jenis', 'uraian', 'lokasi', 'mulai', 'selesai', 'pekerja'].forEach(function (k) { doc[k] = data[k]; });
  doc.reviewer = data.reviewer || '';
  doc.approver = data.approver || '';
  cekJsaAktif(doc);
  if (!doc.no_ptw) doc.no_ptw = nomorOtomatis('PTW', doc.departemen, 'PTW', 'no_ptw');
  var centang = {};
  (data.persyaratan || []).forEach(function (p) { centang[p.teks] = p.ok === true; });
  doc.persyaratan_json = JSON.stringify(PTW_JENIS[doc.jenis].map(function (t) { return { teks: t, ok: !!centang[t] }; }));
  doc.updated_at = now();
  upsert('PTW', doc, 'id');
  audit(user, 'ptw.save', doc.id);
  return ptwGet(user, { id: doc.id });
}

function simpanPtw(user, doc, aksi, catatan) {
  doc.updated_at = now();
  upsert('PTW', doc, 'id');
  audit(user, aksi, doc.id, catatan);
  return ptwOut(doc);
}

function ptwSubmit(user, data) {
  var doc = find('PTW', data.id);
  cekEdit(user, doc);
  cekVersi(doc, data);
  cekJsaAktif(doc);
  if (!JSON.parse(doc.persyaratan_json).every(function (p) { return p.ok; })) fail('Semua persyaratan harus dicentang sebelum diajukan');
  cekPejabat(doc);
  doc.status = 'Review HSE';
  return simpanPtw(user, doc, 'ptw.submit');
}

function ptwReview(user, data) {
  var doc = find('PTW', data.id);
  prosesReview(user, doc, data);
  return simpanPtw(user, doc, 'ptw.review:' + data.keputusan, data.catatan);
}

function ptwApprove(user, data) {
  var doc = find('PTW', data.id);
  if (data.keputusan === 'setuju') cekJsaAktif(doc);
  prosesApproval(user, doc, data);
  if (doc.status === 'Aktif') doc.status = 'Disetujui';
  return simpanPtw(user, doc, 'ptw.approve:' + data.keputusan, data.catatan);
}

/** terbitkan, catat (monitoring), tangguhkan, lanjutkan, tutup */
function ptwAction(user, data) {
  var doc = find('PTW', data.id);
  cekVersi(doc, data);
  var a = data.aksi, catatan = String(data.catatan || '').trim();
  var pengawas = user.peran === 'HSE' || (user.peran === 'SUPERVISOR' && user.departemen === doc.departemen);
  var berjalan = doc.status === 'Terbit' || doc.status === 'Ditangguhkan';
  if (a === 'terbitkan') {
    if (user.peran !== 'HSE') fail('Penerbitan izin dilakukan HSE');
    if (doc.status !== 'Disetujui') fail('Izin belum disetujui');
    if (doc.selesai < waktuLokal()) fail('Masa berlaku sudah lewat, ajukan izin baru');
    cekJsaAktif(doc);
    doc.status = 'Terbit'; doc.diterbitkan_oleh = user.email;
  } else if (a === 'catat') {
    if (!berjalan || !catatan) fail('Isi catatan pada izin yang sudah terbit');
  } else if (a === 'tangguhkan') {
    if (!pengawas || doc.status !== 'Terbit' || !catatan) fail('Penangguhan oleh HSE/Supervisor dan wajib ada alasan');
    doc.status = 'Ditangguhkan';
  } else if (a === 'lanjutkan') {
    if (!pengawas || doc.status !== 'Ditangguhkan' || doc.selesai < waktuLokal()) fail('Izin tidak bisa dilanjutkan');
    doc.status = 'Terbit';
  } else if (a === 'tutup') {
    if (!berjalan || !(pengawas || doc.dibuat_oleh === user.email)) fail('Izin hanya ditutup oleh pemohon, HSE, atau Supervisor');
    if (!catatan) fail('Catatan penutupan wajib (area bersih dan aman)');
    doc.status = 'Ditutup'; doc.ditutup_oleh = user.email;
  } else fail('Aksi tidak dikenal');
  var log = JSON.parse(doc.log_json || '[]');
  log.push({ waktu: waktuLokal(), oleh: user.email, aksi: a, catatan: catatan });
  doc.log_json = JSON.stringify(log);
  return simpanPtw(user, doc, 'ptw.' + a, catatan);
}

// ===================== HAPUS =====================
/** Hapus = status 'Dihapus' (disembunyikan, baris tetap ada di Sheet sehingga bisa dipulihkan).
 *  ADMIN boleh menghapus semua; pembuat hanya boleh menghapus Draft miliknya. */
function bolehHapus(user, doc) {
  if (doc.status === 'Dihapus') fail('Data sudah dihapus');
  if (user.peran !== 'ADMIN' && !(doc.status === 'Draft' && sama(doc.dibuat_oleh, user.nama))) fail('Hanya Admin, atau pembuat untuk Draft-nya, yang boleh menghapus');
}

function tandaiHapus(user, tabel, doc, aksi) {
  doc.status = 'Dihapus';
  doc.updated_at = now();
  upsert(tabel, doc, 'id');
  audit(user, aksi, doc.id);
  return true;
}

function ibprDelete(user, data) {
  var doc = find('IBPR', data.id);
  bolehHapus(user, doc);
  if (doc.status === 'Aktif') {
    readAll('Register').filter(function (r) { return r.sumber === 'IBPR' && r.sumber_id.indexOf(doc.root_id + '/') === 0; })
      .forEach(function (r) { r.status = 'Dihapus'; r.updated_at = now(); upsert('Register', r, 'id'); });
  }
  return tandaiHapus(user, 'IBPR', doc, 'ibpr.delete');
}

function jsaDelete(user, data) {
  var doc = find('JSA', data.id);
  bolehHapus(user, doc);
  var dipakai = readAll('PTW').some(function (p) { return p.jsa_id === doc.id && p.status !== 'Ditutup' && p.status !== 'Dihapus'; });
  if (dipakai) fail('JSA masih dipakai izin kerja yang belum ditutup');
  return tandaiHapus(user, 'JSA', doc, 'jsa.delete');
}

function ptwDelete(user, data) {
  var doc = find('PTW', data.id);
  bolehHapus(user, doc);
  if (doc.status === 'Terbit' || doc.status === 'Ditangguhkan') fail('Tutup izin dulu sebelum dihapus');
  return tandaiHapus(user, 'PTW', doc, 'ptw.delete');
}

function registerDelete(user, data) {
  var row = find('Register', data.id);
  if (user.peran !== 'ADMIN' && user.peran !== 'HSE') fail('Hanya Admin atau HSE');
  return tandaiHapus(user, 'Register', row, 'register.delete');
}

/** Tarik dokumen yang sedang diproses kembali ke Draft supaya bisa direvisi. */
function tarik(user, tabel, id) {
  var doc = find(tabel, id);
  if (['Pemeriksaan', 'Review HSE', 'Approval', 'Disetujui'].indexOf(doc.status) < 0) fail('Status ini tidak bisa ditarik ke Draft');
  if (user.peran !== 'ADMIN' && !sama(doc.dibuat_oleh, user.nama)) fail('Hanya pembuat atau Admin');
  doc.status = 'Draft';
  doc.diperiksa_oleh = doc.diperiksa_pada = doc.direview_oleh = doc.direview_pada = doc.disetujui_oleh = doc.disetujui_pada = '';
  doc.updated_at = now();
  upsert(tabel, doc, 'id');
  audit(user, tabel.toLowerCase() + '.withdraw', doc.id);
  return true;
}
function ibprWithdraw(user, data) { return tarik(user, 'IBPR', data.id); }
function jsaWithdraw(user, data) { return tarik(user, 'JSA', data.id); }
function ptwWithdraw(user, data) { return tarik(user, 'PTW', data.id); }

// ===================== TTD =====================
/** Tanda tangan digital: kode HMAC atas isi dokumen + penanda tangan, dicetak sebagai QR.
 *  Bila isi dokumen diubah setelah ditandatangani, kode tidak cocok lagi. */
var TTD_TABEL = { ibpr: 'IBPR', jsa: 'JSA', ptw: 'PTW' };

function ttdRahasia() {
  var p = PropertiesService.getScriptProperties();
  var k = p.getProperty('TTD_SECRET');
  if (k) return k;
  var lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    k = p.getProperty('TTD_SECRET');
    if (!k) { k = Utilities.getUuid() + Utilities.getUuid(); p.setProperty('TTD_SECRET', k); }
  } finally { lock.releaseLock(); }
  return k;
}

function ttdKode(teks) {
  return Utilities.computeHmacSha256Signature(teks, ttdRahasia(), Utilities.Charset.UTF_8).slice(0, 8)
    .map(function (b) { return ('0' + (b & 255).toString(16)).slice(-2); }).join('');
}

/** Isi yang dikunci oleh tanda tangan. Status, catatan, monitoring, dan status tindakan tidak ikut. */
function ttdIsi(jenis, doc, items, controls) {
  var ambil = function (o, keys) { return keys.map(function (k) { return o[k]; }); };
  if (jenis === 'jsa') return ambil(doc, ['no_jsa', 'revisi', 'tanggal', 'nama_pekerjaan', 'nama_jabatan', 'departemen', 'jabatan_superior', 'lokasi', 'apd', 'langkah_json']);
  if (jenis === 'ptw') return ambil(doc, ['no_ptw', 'departemen', 'jsa_id', 'jenis', 'uraian', 'lokasi', 'mulai', 'selesai', 'pekerja', 'persyaratan_json']);
  return [ambil(doc, ['revisi', 'departemen', 'lokasi']),
    items.filter(function (i) { return i.ibpr_id === doc.id; }).sort(function (a, b) { return a.urutan - b.urutan; }).map(function (i) {
      return [ambil(i, SHEETS.IBPR_Item.slice(3)),
        controls.filter(function (c) { return c.item_id === i.id; }).map(function (c) { return ambil(c, ['jenis', 'hierarki', 'uraian', 'tenggat']); })];
    })];
}

function ttdData(jenis, doc, items, controls) {
  var out = { status: doc.status, departemen: doc.departemen, tanda: [],
    nomor: jenis === 'jsa' ? doc.no_jsa : jenis === 'ptw' ? doc.no_ptw : 'IBPR ' + doc.departemen + ' · ' + doc.lokasi,
    judul: jenis === 'jsa' ? doc.nama_pekerjaan : jenis === 'ptw' ? doc.uraian : doc.lokasi, revisi: doc.revisi || '' };
  if (doc.status === 'Draft' || doc.status === 'Dihapus') return out;
  var isi = JSON.stringify(ttdIsi(jenis, doc, items, controls));
  var tambah = function (peran, label, nama, waktu) {
    if (nama) out.tanda.push({ peran: peran, label: label, nama: nama, waktu: waktu || '', kode: ttdKode([jenis, doc.id, peran, nama, waktu || '', isi].join('|')) });
  };
  tambah('S', jenis === 'ptw' ? 'Pemohon' : 'Disusun oleh', doc.dibuat_oleh, '');
  tambah('P', 'Diperiksa oleh', doc.diperiksa_oleh, doc.diperiksa_pada);
  tambah('R', 'Direview HSE', doc.direview_oleh, doc.direview_pada);
  tambah('A', 'Disetujui Supervisor', doc.disetujui_oleh, doc.disetujui_pada);
  if (jenis === 'ptw') tambah('T', 'Diterbitkan HSE', doc.diterbitkan_oleh, '');
  return out;
}

function ttdBaca(jenis) {
  if (!Object.prototype.hasOwnProperty.call(TTD_TABEL, jenis)) fail('Jenis dokumen tidak dikenal');
  return { docs: readAll(TTD_TABEL[jenis]), items: jenis === 'ibpr' ? readAll('IBPR_Item') : [], controls: jenis === 'ibpr' ? readAll('Controls') : [] };
}

/** {jenis, ids:[...]} -> { id: data tanda tangan } */
function ttdGet(user, data) {
  var t = ttdBaca(data.jenis), ids = (data.ids || []).slice(0, 200), out = {};
  t.docs.forEach(function (d) { if (ids.indexOf(d.id) >= 0) out[d.id] = ttdData(data.jenis, d, t.items, t.controls); });
  return out;
}

/** Dipakai halaman verifikasi saat QR dipindai. */
function ttdVerify(user, data) {
  var t = ttdBaca(data.jenis);
  var doc = t.docs.filter(function (d) { return d.id === String(data.id); })[0];
  if (!doc) return { sah: false, alasan: 'Dokumen tidak ditemukan' };
  var info = ttdData(data.jenis, doc, t.items, t.controls);
  var x = info.tanda.filter(function (s) { return s.peran === data.peran && s.kode === data.kode; })[0];
  var alasan = x ? '' : doc.status === 'Dihapus' ? 'Dokumen sudah dihapus' : doc.status === 'Draft' ? 'Dokumen dikembalikan ke Draft, tanda tangan tidak berlaku lagi'
    : 'Kode tidak cocok dengan isi dokumen saat ini';
  return { sah: !!x, alasan: alasan, nomor: info.nomor, judul: info.judul, departemen: info.departemen, revisi: info.revisi, status: info.status,
    label: x ? x.label : '', nama: x ? x.nama : '', waktu: x ? x.waktu : '' };
}

// ===================== OFFLINE =====================
/** Paket data untuk dipakai tanpa internet. Setiap entri: [action, data, hasil], sama dengan panggilan biasa. */
function offlinePaket(user) {
  var out = [], maks = 30;
  var tambah = function (action, data, fn) { out.push([action, data, fn(user, data)]); return out[out.length - 1][2]; };
  MEMO = {};
  try {
    tambah('version', {}, routes().version[0]);
    tambah('master.list', {}, masterList);
    tambah('ptw.jenis', {}, ptwJenis);
    tambah('pending.list', {}, pendingList);
    tambah('dashboard', {}, dashboard);
    tambah('register.list', {}, registerList);
    tambah('ibpr.export', { jenis: 'R' }, ibprExport);
    tambah('jsa.list', { status: 'Aktif' }, jsaList);
    [['ibpr', ibprList, ibprGet], ['jsa', jsaList, jsaGet], ['ptw', ptwList, ptwGet]].forEach(function (x) {
      var ids = tambah(x[0] + '.list', {}, x[1]).slice(-maks).map(function (d) { return d.id; });
      var ttd = ttdGet(user, { jenis: x[0], ids: ids });
      ids.forEach(function (id) {
        tambah(x[0] + '.get', { id: id }, x[2]);
        var satu = {}; if (ttd[id]) satu[id] = ttd[id];
        out.push(['ttd.get', { jenis: x[0], ids: [id] }, satu]);
      });
    });
  } finally { MEMO = null; }
  return out;
}

// ===================== ADMIN =====================
/** Hash PIN tidak pernah dikirim ke front end. */
function masterList() {
  return readAll('Master').map(function (m) {
    return { jenis: m.jenis, kode: m.kode, nama: m.nama, induk: m.induk, berpin: !!m.pin };
  });
}

function masterSave(user, data) {
  wajib(data, ['jenis', 'kode', 'nama']);
  pilihan(data.jenis, ['DEPARTEMEN', 'SUPERVISOR', 'FOREMAN', 'HSE', 'ADMIN', 'PENYUSUN', 'SITE', 'SUMBER'], 'jenis');
  if ((data.jenis === 'SUPERVISOR' || data.jenis === 'FOREMAN') && !data.induk) fail('Departemen ' + (data.jenis === 'FOREMAN' ? 'Foreman' : 'Supervisor') + ' wajib diisi');
  var cocok = function (m) { return m.jenis === data.jenis && m.kode === data.kode; };
  var lama = readAll('Master').filter(cocok)[0];
  var row = { jenis: data.jenis, kode: data.kode, nama: String(data.nama).trim(), induk: data.induk || '', pin: lama ? lama.pin : '' };
  var gantiNama = lama && lama.nama !== row.nama;
  if (gantiNama && row.pin && !sama(lama.nama, row.nama)) {
    // Hash PIN terikat pada nama, jadi ganti nama wajib mengisi PIN baru.
    if (!String(data.pin || '').trim()) fail('Nama diganti: isi PIN baru');
  }
  var pin = String(data.pin || '').trim();
  if (pin) {
    if (!/^\d{4,8}$/.test(pin)) fail('PIN harus 4-8 angka');
    row.pin = hashPin(row.nama, pin);
  }
  replaceWhere('Master', cocok, [row]);
  if (gantiNama) ubahRujukan(row.jenis, lama.nama, row.nama);
  audit(user, 'master.save', data.jenis + '/' + data.kode);
  return { jenis: row.jenis, kode: row.kode, nama: row.nama, induk: row.induk, berpin: !!row.pin };
}

function masterDelete(user, data) {
  wajib(data, ['jenis', 'kode']);
  var semua = readAll('Master');
  var target = semua.filter(function (m) { return m.jenis === data.jenis && m.kode === data.kode; })[0];
  if (!target) fail('Data tidak ditemukan');
  if (data.jenis === 'ADMIN' && semua.filter(function (m) { return m.jenis === 'ADMIN'; }).length === 1) fail('Admin terakhir tidak boleh dihapus');
  if (['HSE', 'SUPERVISOR', 'FOREMAN'].indexOf(data.jenis) >= 0 && pendingList().some(function (p) {
    if (data.jenis === 'HSE') return p.status !== 'Approval' && sama(p.reviewer, target.nama);
    if (p.status === 'Pemeriksaan' && sama(p.pemeriksa, target.nama)) return true;
    return data.jenis === 'SUPERVISOR' && sama(p.approver, target.nama);
  })) fail(target.nama + ' masih punya pengajuan yang menunggu. Proses atau tarik ke Draft dulu');
  replaceWhere('Master', function (m) { return m.jenis === data.jenis && m.kode === data.kode; }, []);
  audit(user, 'master.delete', data.jenis + '/' + data.kode);
  return true;
}

/** Saat nama diubah, rujukan di data lain ikut diubah. */
function ubahRujukan(jenis, lama, baru) {
  var peta = { HSE: ['reviewer'], SUPERVISOR: ['approver', 'pemeriksa'], FOREMAN: ['pemeriksa'], DEPARTEMEN: ['departemen'], SITE: ['lokasi'] }[jenis];
  if (!peta) return;
  ['IBPR', 'JSA', 'PTW', 'Register'].forEach(function (t) {
    peta.forEach(function (k) {
      if (SHEETS[t].indexOf(k) < 0) return;
      readAll(t).filter(function (d) { return sama(d[k], lama); }).forEach(function (d) { d[k] = baru; upsert(t, d, 'id'); });
    });
  });
  if (jenis === 'DEPARTEMEN') {
    var m = readAll('Master');
    replaceWhere('Master', function () { return true; }, m.map(function (x) { if ((x.jenis === 'SUPERVISOR' || x.jenis === 'FOREMAN') && sama(x.induk, lama)) x.induk = baru; return x; }));
  }
}

// ===================== SETUP =====================
/** Jalankan sekali dari editor Apps Script. Aman dijalankan ulang. */
function setup() {
  var ss = db();
  Object.keys(SHEETS).forEach(function (name) {
    var s = ss.getSheetByName(name) || ss.insertSheet(name);
    pastikanUkuran(s, 1, SHEETS[name].length);
    s.getRange(1, 1, 1, SHEETS[name].length).setValues([SHEETS[name]]).setFontWeight('bold');
    s.setFrozenRows(1);
  });
  if (!readAll('Master').length) {
    var sumber = {
      OHS: ['Bahaya Lingkungan Kerja (fisik dan kimia)', 'Bahaya Ergonomi', 'Bahaya Somatik', 'Bahaya Mekanik', 'Bahaya Biologi (Mikro dan Makro)', 'Bahaya psikososial', 'Bahaya B3', 'Bahaya Kelistrikan', 'Faktor Manusia', 'Faktor Infrastruktur dan Peralatan Kerja', 'Faktor perubahan regulasi', 'Faktor Sosial Budaya', 'Faktor Cuaca'],
      ENV: ['Udara', 'Air', 'Tanah', 'Sumber Daya', 'Flora dan Fauna', 'Manusia dan hubungannya', 'Bahan Berbahaya dan Beracun (B3)', 'Perubahan regulasi', 'Perubahan teknologi'],
      QUA: ['Sumber Daya Manusia', 'Keuangan', 'Infrastruktur', 'Kinerja Supplier/Vendor', 'Internal Proses', 'Kebijakan Pemerintah', 'Kondisi Ekonomi', 'Sosial', 'Teknologi']
    };
    var rows = [];
    Object.keys(sumber).forEach(function (k) {
      sumber[k].forEach(function (nama, i) { rows.push({ jenis: 'SUMBER', kode: k + '-' + (i + 1), nama: nama, induk: k }); });
    });
    insert('Master', rows);
  }
}
