/* Arkix Hikâyeler — Günün Hikâyesi ve diziler (web). Veri: veri/hikaye.json (toplayici/hikaye.py).
 * Gün Türkiye takvim günüdür; herkes aynı gün aynı hikâyeyi görür. Ücretsiz: bugün ve önceki 6 gün.
 * Arşivin tamamı ve diziler Pro'dur; web'de abonelik yok, kilitli içerik uygulamaya yönlendirir.
 * Dinleme durumu D.hikaye = { d: {kimlik: 1} dinlendi, k: {kimlik: saniye} kalınan yer, dz: {dizi: son bölüm} },
 * kitaplık eşitlemesinde kitaplik.hikaye (native StoreContext ile aynı şekil).
 * Yükleme anında DOM'a dokunulmaz: saf yardımcılar node testinde (mobil/test/hikaye.test.mjs) ayrı yüklenir. */

/* ---------------------------------------------------------------- saf yardımcılar */
const TR_GUN = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Istanbul", year: "numeric", month: "2-digit", day: "2-digit" });
function trGunu(t = new Date()) { return TR_GUN.format(t); }
function gunEkle(g, n) { const d = new Date(g + "T12:00:00Z"); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); }
function bugunkuHikaye(veri, bugun) {
  if (!veri || !veri.takvim) return null;
  const e = veri.takvim.find(x => x.g === bugun);
  return e && veri.h && veri.h[e.i] ? e : null;
}
/** Günlük hikâye açık mı: gelecek hiç; Pro her geçmiş gün; ücretsiz bugün ve önceki 6 gün. */
function acikMi(girdi, bugun, pro) {
  if (!girdi || girdi.g > bugun) return false;
  return pro || girdi.g >= gunEkle(bugun, -6);
}
/** Dizi bölümü: yalnız Pro ve açılış günü gelmiş (kimliği yazılmış) bölüm. */
function bolumAcikMi(b, bugun, pro) { return !!(pro && b && b.i && b.g <= bugun); }
function hikayeBirlestir(a, b) {
  a = a || {}; b = b || {};
  const enCok = (x, y) => { const o = { ...(x || {}) }; for (const [k, v] of Object.entries(y || {})) o[k] = Math.max(o[k] || 0, v || 0); return o; };
  const d = { ...(a.d || {}), ...(b.d || {}) }, k = enCok(a.k, b.k);
  // dinlenmiş hikâyede bir taraf baştan (0) diyorsa o kazanır: biten hikâye eski konumuna dönmesin
  for (const id of Object.keys(k)) if (d[id] && ((a.k || {})[id] === 0 || (b.k || {})[id] === 0)) k[id] = 0;
  return { d, k, dz: enCok(a.dz, b.dz) };
}

/* ---------------------------------------------------------------- veri */
const HK = { veri: null, sekme: "gunluk", suz: "" };
const HK_TUR = { oren_yeri: "Ören yeri", donem: "Dönem", kisi: "Kişi" };
const hkTur = t => tx(HK_TUR[t] || "Hikâye");
const hkDil = () => (DIL === "en" ? "en" : "tr");
const hkBugun = () => trGunu();
const hkDurum = () => (D.hikaye = D.hikaye || { d: {}, k: {}, dz: {} });

async function hikayeYukle() {
  try { HK.veri = await (await fetch("veri/hikaye.json", { cache: "no-cache" })).json(); }
  catch (e) { HK.veri = HK.veri || null; }
}
function hkSure(h) {
  const sn = h.sn && h.sn[hkDil()];
  return sn ? tx("{n} dk", { n: Math.max(1, Math.round(sn / 60)) }) : "";
}
/** Hikâyenin bulunduğu yer: günlük takvim girdisi ya da dizi bölümü. */
function hkBul(kimlik) {
  const v = HK.veri; if (!v) return null;
  const gunler = (v.takvim || []).filter(e => e.i === kimlik && e.g <= hkBugun());
  if (gunler.length) return { tur: "gunluk", girdi: gunler[gunler.length - 1] };
  for (const d of v.diziler || []) {
    const b = (d.bolumler || []).find(x => x.i === kimlik);
    if (b) return { tur: "dizi", dizi: d, bolum: b };
  }
  return null;
}
function hkAcik(yer) {
  if (!yer) return false;
  return yer.tur === "gunluk" ? acikMi(yer.girdi, hkBugun(), false) : bolumAcikMi(yer.bolum, hkBugun(), false);
}

/* ---------------------------------------------------------------- oynatma */
let hkSonYazim = 0;
function hikayeDinle(kimlik) {
  const h = HK.veri && HK.veri.h[kimlik]; if (!h) return;
  const dil = hkDil(), st = hkDurum();
  const yedek = [h.b[dil], ...String(h.m[dil] || "").replace(/<\/(p|h3|li|blockquote)>/g, "\n").replace(/<[^>]+>/g, "").split("\n").filter(x => x.trim())];
  if (!(h.s && h.s[dil])) { SES.oku(yedek, h.b[dil]); return; }
  const bas = st.k[kimlik] || 0;
  SES.mp3(h.s[dil], h.b[dil], yedek, {
    bas: bas,
    ilerle(a) {
      if (!a.duration) return;
      st.k[kimlik] = Math.floor(a.currentTime);
      if (a.currentTime / a.duration >= 0.9 && !st.d[kimlik]) { st.d[kimlik] = 1; hkDiziIlerle(kimlik); kaydet(); return; }
      if (Date.now() - hkSonYazim > 10000) { hkSonYazim = Date.now(); try { localStorage.setItem(DEPO_ANAHTARI, JSON.stringify(D)); } catch (e) {} }
    },
    bitti() { st.k[kimlik] = 0; st.d[kimlik] = 1; hkDiziIlerle(kimlik); kaydet(); },
    durdu() { kaydet(); },
  });
}
function hkDiziIlerle(kimlik) {
  const yer = hkBul(kimlik);
  if (yer && yer.tur === "dizi") { const st = hkDurum(); st.dz[yer.dizi.i] = Math.max(st.dz[yer.dizi.i] || 0, yer.bolum.n); }
}

/* ---------------------------------------------------------------- görünüm */
const hkGorsel = (h, sinif) => h.gv ? `<img class="${sinif}" src="${esc(h.gv)}" alt="" loading="lazy">` : `<span class="${sinif} hk-gorsel-yok" aria-hidden="true">◐</span>`;
const hkKapak = h => h.gv ? `<figure class="hk-kapak">${hkGorsel(h, "hk-kapak-gorsel")}${hkKunye(h)}</figure>` : "";
const hkKunye = h => h.foto ? `<small class="hk-kunye">${tx("Fotoğraf")}: ${esc(h.foto)}</small>` : "";
const hkKilit = () => `<span class="hk-kilit" aria-label="${tx("Kilitli")}">🔒</span>`;

/** Ayrı Günün Hikâyesi kartı: yalnız Günün Ören Yeri verisi yoksa Bugün'de gösterilir. */
function hikayeKartiHtml() {
  const e = bugunkuHikaye(HK.veri, hkBugun()); if (!e) return "";
  const h = HK.veri.h[e.i], dil = hkDil();
  const dinlendi = hkDurum().d[e.i];
  return `<section class="hk-kart" aria-label="${tx("Günün Hikâyesi")}">
    <a class="hk-kart-bag" href="#dinle/${encodeURIComponent(e.i)}">${hkGorsel(h, "hk-kart-gorsel")}
      <span class="hk-kart-ic"><small>${tx("Günün Hikâyesi")} · ${esc(hkTur(h.t))}${e.y ? " · " + tx("Yeniden") : ""}</small>
      <b>${esc(h.b[dil])}</b><span>${esc(h.o[dil] || "")}</span></span></a>
    <div class="hk-kart-alt"><button class="hk-dinle" data-hk-dinle="${esc(e.i)}">▶ ${tx("Dinle")}${hkSure(h) ? " · " + hkSure(h) : ""}</button>
      <a href="#dinle/${encodeURIComponent(e.i)}">${tx("Oku")}</a>${dinlendi ? `<span class="hk-tamam">✓ ${tx("Dinlendi")}</span>` : ""}
      <a class="hk-arsiv" href="#dinle">${tx("Tüm hikâyeler")} ›</a></div></section>`;
}
/** Günün Ören Yeri kartının altına eklenen tek satırlık Günün Hikâyesi şeridi (iki kart tek kart oldu). */
function hikayeSeridiHtml() {
  const e = bugunkuHikaye(HK.veri, hkBugun()); if (!e) return "";
  const h = HK.veri.h[e.i], dil = hkDil(), dinlendi = hkDurum().d[e.i];
  return `<div class="hk-serit">
    <a class="hk-serit-bag" href="#dinle/${encodeURIComponent(e.i)}"><small>${tx("Günün Hikâyesi")} · ${esc(hkTur(h.t))}${dinlendi ? " · ✓ " + tx("Dinlendi") : ""}</small>
      <b>${esc(h.b[dil])}</b></a>
    <button class="hk-serit-dinle" data-hk-dinle="${esc(e.i)}" aria-label="${tx("Dinle")}"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 5l11 7-11 7z"/></svg>${hkSure(h) ? `<span>${hkSure(h)}</span>` : ""}</button></div>`;
}
function hikayeKartiBagla(kok) {
  kok.querySelectorAll("[data-hk-dinle]").forEach(b => { b.onclick = () => hikayeDinle(b.dataset.hkDinle); });
}

function hkSatir(kimlik, acik, alt) {
  const h = HK.veri.h[kimlik]; if (!h) return "";
  const dil = hkDil(), dinlendi = hkDurum().d[kimlik];
  return `<a class="hk-satir${acik ? "" : " kilitli"}" href="#dinle/${encodeURIComponent(kimlik)}">${hkGorsel(h, "hk-satir-gorsel")}
    <span class="hk-satir-ic"><b>${esc(h.b[dil])}</b><small>${alt}${hkSure(h) ? " · " + hkSure(h) : ""}</small></span>
    ${acik ? (dinlendi ? `<span class="hk-tamam" aria-label="${tx("Dinlendi")}">✓</span>` : "") : hkKilit()}</a>`;
}

function sayfaDinle(arg) {
  if (!HK.veri) {
    $("#sayfa").innerHTML = `<p class="aciklama" style="margin:16px">${tx("Yükleniyor…")}</p>`;
    hikayeYukle().then(() => { if (location.hash.startsWith("#dinle")) { if (HK.veri) sayfaDinle(arg); else $("#sayfa").innerHTML = bosHtml(tx("Hikâyeler yüklenemedi"), tx("İnternet bağlantını denetleyip yeniden dene.")); } });
    return;
  }
  if (arg === "diziler") { HK.sekme = "diziler"; return hkArsiv(); }
  if (arg.startsWith("dizi/")) return hkDiziSayfasi(arg.slice(5));
  if (arg) return hkHikayeSayfasi(arg);
  HK.sekme = "gunluk"; hkArsiv();
}

function hkArsiv() {
  const v = HK.veri, bugun = hkBugun();
  // diziler şimdilik durduruldu: yayında dizi yoksa sekme hiç görünmez
  if (!(v.diziler || []).length) HK.sekme = "gunluk";
  const sekmeler = !(v.diziler || []).length ? "" : `<div class="hk-sekmeler" role="tablist">
    <a role="tab" href="#dinle" aria-selected="${HK.sekme === "gunluk"}">${tx("Günlük")}</a>
    <a role="tab" href="#dinle/diziler" aria-selected="${HK.sekme === "diziler"}">${tx("Diziler")} <small>Pro</small></a></div>`;
  let govde;
  if (HK.sekme === "diziler") {
    const d = v.diziler || [];
    govde = d.length ? d.map(z => {
      const acilan = z.bolumler.filter(b => b.i).length;
      return `<a class="hk-satir" href="#dinle/dizi/${encodeURIComponent(z.i)}">${hkGorsel(z, "hk-satir-gorsel")}
        <span class="hk-satir-ic"><b>${esc(z.b[hkDil()])}</b><small>${tx("{a}/{t} bölüm yayında · her hafta yeni bölüm", { a: acilan, t: z.toplam })}</small></span>${hkKilit()}</a>`;
    }).join("") : bosHtml(tx("Dizi yakında"), tx("Bölüm bölüm ilerleyen hikâyeler hazırlanıyor."));
  } else {
    const gorulen = new Set(), liste = [];
    for (const e of [...(v.takvim || [])].reverse()) {
      if (e.g > bugun || gorulen.has(e.i) || !v.h[e.i]) continue;
      gorulen.add(e.i);
      if (!HK.suz || v.h[e.i].t === HK.suz) liste.push(e);
    }
    const suz = ["", "oren_yeri", "donem", "kisi"].map(t => `<button class="hk-suz" data-t="${t}" aria-pressed="${HK.suz === t}">${t ? esc(hkTur(t)) : tx("Hepsi")}</button>`).join("");
    govde = `<div class="hk-suzgec">${suz}</div>` + (liste.length
      ? liste.map(e => hkSatir(e.i, acikMi(e, bugun, false), `${esc(hkTur(v.h[e.i].t))} · ${esc(hkTarih(e.g))}`)).join("")
      : bosHtml(tx("Henüz hikâye yok"), tx("İlk hikâye çok yakında burada.")));
  }
  $("#sayfa").innerHTML = `<div class="hk-sayfa">${sekmeler}${govde}</div>`;
  document.querySelectorAll(".hk-suz").forEach(b => { b.onclick = () => { HK.suz = b.dataset.t; hkArsiv(); }; });
}

function hkKilitHtml(baslik, ozet) {
  return `<div class="hk-kilit-kutu">${hkKilit()}<h2>${esc(baslik)}</h2>${ozet ? `<p>${esc(ozet)}</p>` : ""}
    <p class="aciklama">${tx("Arşivin tamamı ve diziler Arkix Pro'da. Bu hikâyeyi Arkix uygulamasında Pro ile dinleyebilirsin.")}</p>
    <a class="dugme" href="#dinle">${tx("Ücretsiz hikâyelere dön")}</a></div>`;
}

function hkHikayeSayfasi(kimlik) {
  const h = HK.veri.h[kimlik], yer = hkBul(kimlik), dil = hkDil();
  if (!h || !yer) { location.replace("#dinle"); return; }
  $("#baslik").textContent = yer.tur === "dizi" ? yer.dizi.b[dil] : tx("Hikâye");
  if (!hkAcik(yer)) { $("#sayfa").innerHTML = `<div class="hk-sayfa">${hkKilitHtml(h.b[dil], h.o[dil])}</div>`; return; }
  const ust = yer.tur === "dizi" ? tx("Bölüm {n}", { n: yer.bolum.n }) : `${esc(hkTur(h.t))} · ${esc(hkTarih(yer.girdi.g))}${yer.girdi.y ? " · " + tx("Yeniden") : ""}`;
  $("#sayfa").innerHTML = `<article class="hk-sayfa hk-oku">
    ${hkKapak(h)}
    <small class="hk-ust">${ust}</small><h1>${esc(h.b[dil])}</h1>
    <div class="hk-dugmeler"><button class="hk-dinle" data-hk-dinle="${esc(kimlik)}">▶ ${tx("Dinle")}${hkSure(h) ? " · " + hkSure(h) : ""}</button>
      <button class="hk-paylas" id="hk-paylas">${tx("Paylaş")}</button></div>
    <div class="hk-metin">${h.m[dil] || ""}</div>
    ${(h.kay || []).length ? `<h3>${tx("Kaynaklar")}</h3><ol class="hk-kaynaklar">${h.kay.map(k => `<li>${esc(k)}</li>`).join("")}</ol>` : ""}
  </article>`;
  hikayeKartiBagla($("#sayfa"));
  $("#hk-paylas").onclick = () => paylasLevhasi({ baslik: h.b[dil], url: location.origin + location.pathname + "#dinle/" + encodeURIComponent(kimlik),
    metin: `${h.b[dil]} — ${h.o[dil] || tx("Arkix'te dinle")}` });
}

function hkDiziSayfasi(id) {
  const z = (HK.veri.diziler || []).find(x => x.i === id), dil = hkDil(), bugun = hkBugun();
  if (!z) { location.replace("#dinle/diziler"); return; }
  $("#baslik").textContent = z.b[dil];
  const son = hkDurum().dz[z.i] || 0;
  const bolumler = z.bolumler.map(b => b.i
    ? hkSatir(b.i, bolumAcikMi(b, bugun, false), tx("Bölüm {n}", { n: b.n }))
    : `<div class="hk-satir kilitli"><span class="hk-satir-gorsel hk-gorsel-yok" aria-hidden="true">${b.n}</span>
        <span class="hk-satir-ic"><b>${tx("Bölüm {n}", { n: b.n })}</b><small>${tx("{tarih} günü açılıyor", { tarih: esc(hkTarih(b.g)) })}</small></span></div>`).join("");
  $("#sayfa").innerHTML = `<div class="hk-sayfa">
    ${hkKapak(z)}
    <h1>${esc(z.b[dil])}</h1><p>${esc(z.o[dil] || "")}</p>
    ${son ? `<p class="aciklama">${tx("Kaldığın yer: {n}. bölüm", { n: son })}</p>` : ""}
    <p class="aciklama">${tx("Diziler Arkix Pro'da; uygulamada Pro ile dinleyebilirsin.")}</p>${bolumler}</div>`;
}

/* ---------------------------------------------------------------- yönetim önizlemesi (#yonetim › Hikâyeler)
   veri/hikaye-onizleme.json: yayin: evet ve yayin: onizleme olan bütün hikâyeler ve dizi bölümleri, kilitsiz. */
const HK_DURUM = { yayinda: "Yayında", planli: "Takvimde", stokta: "Stokta", onizleme: "Önizlemede", acik: "Açıldı", bekliyor: "Sırada", eksik: "Eksik" };
function hkOnizlemeOge(x, ust) {
  const dil = hkDil();
  return `<details class="yon-kart hk-oniz durum-${esc(x.durum)}"><summary><span class="etiket">${tx(HK_DURUM[x.durum] || x.durum)}</span>
      <b>${esc(x.b ? x.b[dil] : tx("Bölüm {n}", { n: x.n }))}</b> <small>${ust}</small></summary>
    ${x.m ? `<div class="hk-oku">${hkKapak(x)}${x.o && x.o[dil] ? `<p class="aciklama">${esc(x.o[dil])}</p>` : ""}
      <div class="hk-metin">${x.m[dil] || ""}</div>
      ${(x.kay || []).length ? `<h3>${tx("Kaynaklar")}</h3><ol class="hk-kaynaklar">${x.kay.map(k => `<li>${esc(k)}</li>`).join("")}</ol>` : ""}</div>`
      : `<p class="aciklama">${tx("Bu bölümün onaylı dosyası yok.")}</p>`}</details>`;
}
async function hkOnizlemeHtml(kutu) {
  let v = null;
  try { v = await (await fetch("veri/hikaye-onizleme.json", { cache: "no-cache" })).json(); } catch (e) { v = null; }
  if (!v) { kutu.innerHTML = bosHtml(tx("Önizleme henüz yok"), tx("Toplayıcı bir sonraki çalışmasında önizleme dosyasını yazar.")); return; }
  const dil = hkDil(), say = {};
  v.gunluk.forEach(x => { say[x.durum] = (say[x.durum] || 0) + 1; });
  const ozet = ["yayinda", "planli", "stokta", "onizleme"].map(d => `${tx(HK_DURUM[d])}: ${say[d] || 0}`).join(" · ");
  const diziler = (v.diziler || []).map(d => `<h3 style="margin:16px">${esc(d.b[dil])} <small>${tx(HK_DURUM[d.durum] || d.durum)} · ${tx("başlangıç {tarih}", { tarih: esc(hkTarih(d.baslangic)) })}</small></h3>
    <ul class="yon-liste">${d.bolumler.map(b => `<li>${hkOnizlemeOge(b, `${tx("Bölüm {n}", { n: b.n })} · ${esc(hkTarih(b.g))}`)}</li>`).join("")}</ul>`).join("");
  kutu.innerHTML = `<p class="aciklama" style="margin:16px">${ozet}</p>
    <h3 style="margin:16px">${tx("Günlük hikâyeler")}</h3>
    <ul class="yon-liste">${v.gunluk.map(x => `<li>${hkOnizlemeOge(x, `${esc(hkTur(x.t))}${x.g ? " · " + esc(hkTarih(x.g)) : ""}`)}</li>`).join("")}</ul>
    ${diziler}`;
}

function hkTarih(g) {
  try { return new Date(g + "T12:00:00Z").toLocaleDateString(DIL === "en" ? "en-GB" : "tr-TR", { day: "numeric", month: "long" }); }
  catch (e) { return g; }
}
