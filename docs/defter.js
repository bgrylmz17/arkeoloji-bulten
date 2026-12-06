/* Arkix — Ören Yeri Defteri (#defter): gezilen ören yerleri ve damgalar. ArkeoPasaport'un ilk adımı.
 * Liste defter/alanlar.json (native aynı dosyayı okur). Kullanıcı "Gittim" der → damga (beyan). Alandayken konumla
 * doğrularsa → altın damga. Konumun kendisi hiçbir yere yazılmaz; yalnız "doğrulandı" bilgisi saklanır.
 * D.defter = { alanKimligi: { g: "AAAA-AA-GG" ziyaret günü, a: 1 altın (yerinde doğrulandı), t: ms son değişiklik, s: 1 silindi } }
 * Silinen kayıt { s: 1, t } olarak kalır ki öbür cihazdaki eski kayıt geri gelmesin. Hesapta kitaplik.defter (native ile aynı şekil).
 * Yükleme anında DOM'a dokunulmaz: saf yardımcılar node testinde (mobil/test/defter.test.mjs) ayrı yüklenir. */

/* ---------------------------------------------------------------- saf yardımcılar (native: src/utils/defter.ts ile aynı) */
const YAKIN_KM = 3;            // alan merkezine bu uzaklıkta altın damga
const KONUM_HASSASIYET_M = 1500;   // daha kaba konum (ör. yalnız baz istasyonu) doğrulamaz

function mesafeKm(a, b) {
  const r = x => x * Math.PI / 180;
  const dLat = r(b[0] - a[0]), dLon = r(b[1] - a[1]);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(r(a[0])) * Math.cos(r(b[0])) * Math.sin(dLon / 2) ** 2;
  return 2 * 6371 * Math.asin(Math.min(1, Math.sqrt(h)));
}
/** Konuma en yakın alan ve uzaklığı; yarıçap içindeyse yakin: true. */
function enYakinAlan(alanlar, konum) {
  let en = null;
  for (const a of alanlar || []) {
    const km = mesafeKm(konum, a.k);
    if (!en || km < en.km) en = { alan: a, km };
  }
  if (en) en.yakin = en.km <= (en.alan.r || YAKIN_KM);
  return en;
}
/** İki cihazın defteri: kayıt başına son değişiklik (t) kazanır; altın damga ve en erken ziyaret günü kaybolmaz. */
function defterBirlestir(a, b) {
  a = a || {}; b = b || {};
  const o = {};
  for (const id of new Set([...Object.keys(a), ...Object.keys(b)])) {
    const x = a[id], y = b[id];
    if (!x || !y) { o[id] = { ...(x || y) }; continue; }
    const yeni = (y.t || 0) > (x.t || 0) ? y : x, eski = yeni === x ? y : x;
    if (yeni.s) { o[id] = { ...yeni }; continue; }
    const k = { ...yeni };
    if (!eski.s) {
      if (eski.a) k.a = 1;
      if (eski.g && (!k.g || eski.g < k.g)) k.g = eski.g;
    }
    o[id] = k;
  }
  return o;
}
const defterGitti = (kayit) => !!(kayit && !kayit.s);
function defterSayac(defter, alanlar) {
  const ids = new Set((alanlar || []).map(a => a.i));
  const gidilen = Object.entries(defter || {}).filter(([id, k]) => ids.has(id) && defterGitti(k));
  return { gidilen: gidilen.length, altin: gidilen.filter(([, k]) => k.a).length, toplam: ids.size };
}

/* ---------------------------------------------------------------- veri */
const DF = { alanlar: null, suz: "", arama: "" };
const dfDil = () => (typeof DIL !== "undefined" && DIL === "en" ? "en" : "tr");
const dfDefter = () => (D.defter = D.defter || {});
async function defterYukle() {
  if (DF.alanlar) return DF.alanlar;
  try { DF.alanlar = (await (await fetch("defter/alanlar.json")).json()).alanlar || []; } catch (e) { DF.alanlar = null; }
  return DF.alanlar;
}
function dfIsaretle(id, degisiklik) {
  const d = dfDefter(), eski = defterGitti(d[id]) ? d[id] : {};
  d[id] = { ...eski, ...degisiklik, t: Date.now() };
  delete d[id].s;
  kaydet();
}
function dfSil(id) { dfDefter()[id] = { s: 1, t: Date.now() }; kaydet(); }
const dfBugun = () => (typeof trGunu === "function" ? trGunu() : new Date().toISOString().slice(0, 10));
function dfTarih(g) {
  try { return new Date(g + "T12:00:00Z").toLocaleDateString(dfDil() === "en" ? "en-GB" : "tr-TR", { day: "numeric", month: "long", year: "numeric" }); }
  catch (e) { return g; }
}
/** Damgadaki kısaltma: iki kelimeyse baş harfleri, tek kelimeyse ilk iki harf. */
function dfKisa(ad) {
  const k = String(ad).replace(/\(.*?\)/g, "").trim().split(/\s+/).filter(Boolean);
  return (k.length > 1 ? k[0][0] + k[1][0] : k[0].slice(0, 2)).toLocaleUpperCase(dfDil());
}

/** Tarayıcı konumu (bir kez). Konum yalnız bu karşılaştırmada kullanılır, saklanmaz. */
function dfKonum() {
  return new Promise((tamam, hata) => {
    if (!navigator.geolocation) { hata(new Error(tx("Bu tarayıcı konum vermiyor."))); return; }
    navigator.geolocation.getCurrentPosition(p => {
      if (p.coords.accuracy > KONUM_HASSASIYET_M) { hata(new Error(tx("Konum yeterince kesin değil; açık alanda yeniden dene."))); return; }
      tamam([p.coords.latitude, p.coords.longitude]);
    }, e => hata(new Error(e.code === 1 ? tx("Konum izni verilmedi.") : tx("Konum alınamadı; yeniden dene."))),
    { enableHighAccuracy: true, timeout: 15000, maximumAge: 60000 });
  });
}

/* ---------------------------------------------------------------- görünüm */
function sayfaDefter() {
  if (!DF.alanlar) {
    $("#sayfa").innerHTML = `<p class="aciklama" style="margin:16px">${tx("Yükleniyor…")}</p>`;
    defterYukle().then(() => { if (location.hash.startsWith("#defter")) { if (DF.alanlar) sayfaDefter(); else $("#sayfa").innerHTML = bosHtml(tx("Defter yüklenemedi"), tx("İnternet bağlantını denetleyip yeniden dene.")); } });
    return;
  }
  const dil = dfDil(), d = dfDefter(), say = defterSayac(d, DF.alanlar);
  const ara = (DF.arama || "").toLocaleLowerCase("tr");
  const liste = DF.alanlar.filter(a => (DF.suz === "gittim" ? defterGitti(d[a.i]) : !DF.suz || a.b === DF.suz)
    && (!ara || `${a.ad.tr} ${a.ad.en} ${a.yer[dil]}`.toLocaleLowerCase("tr").includes(ara)));
  const suz = [["", tx("Hepsi")], ["tr", tx("Türkiye")], ["dunya", tx("Dünya")], ["gittim", tx("Gittiklerim")]]
    .map(([k, ad]) => `<button class="hk-suz" data-suz="${k}" aria-pressed="${DF.suz === k}">${ad}</button>`).join("");
  $("#sayfa").innerHTML = `<div class="df-sayfa">
    <section class="df-ozet">
      <div><small>${tx("Ören Yeri Defteri")}</small><b>${tx("{n}/{t} ören yeri", { n: say.gidilen, t: say.toplam })}</b>
        <span>${say.altin ? tx("{n} altın damga", { n: say.altin }) : tx("Alanda konumunla doğrula, altın damga al")}</span></div>
      <div class="df-cubuk" role="progressbar" aria-valuemin="0" aria-valuemax="${say.toplam}" aria-valuenow="${say.gidilen}"><i style="width:${say.toplam ? (100 * say.gidilen / say.toplam).toFixed(1) : 0}%"></i></div>
      <button class="hk-dinle df-buradayim" id="df-buradayim">📍 ${tx("Şu an bir ören yerindeyim")}</button>
    </section>
    <div class="hk-suzgec">${suz}</div>
    <div class="arama-kutu df-arama"><input id="df-ara" type="search" placeholder="${tx("Ören yeri ara")}" value="${esc(DF.arama)}" enterkeyhint="search"></div>
    ${liste.length ? `<div class="df-izgara">${liste.map(a => dfDamgaHtml(a, d[a.i])).join("")}</div>`
      : bosHtml(DF.suz === "gittim" ? tx("Defterin boş") : tx("Sonuç yok"), DF.suz === "gittim" ? tx("Gittiğin bir ören yerine dokun, “Gittim” de.") : "")}
    <p class="aciklama df-not">${tx("Konumun yalnız alanın yakınında olup olmadığına bakmak için kullanılır; hiçbir yere kaydedilmez.")}</p></div>`;
  document.querySelectorAll("[data-suz]").forEach(b => { b.onclick = () => { DF.suz = b.dataset.suz; sayfaDefter(); }; });
  document.querySelectorAll(".df-damga").forEach(b => { b.onclick = () => dfLevha(b.dataset.i); });
  const g = $("#df-ara");
  g.oninput = () => { DF.arama = g.value; const k = g.selectionStart; sayfaDefter(); const y = $("#df-ara"); y.focus(); y.setSelectionRange(k, k); };
  $("#df-buradayim").onclick = dfBuradayim;
}

function dfDamgaHtml(a, k) {
  const dil = dfDil(), durum = !defterGitti(k) ? "yok" : k.a ? "altin" : "gitti";
  return `<button class="df-damga durum-${durum}" data-i="${esc(a.i)}" aria-label="${esc(a.ad[dil])}${durum === "yok" ? "" : " · " + (durum === "altin" ? tx("Altın damga") : tx("Gittim"))}">
    <span class="df-muhur" aria-hidden="true"><b>${esc(dfKisa(a.ad[dil]))}</b>${durum === "altin" ? "<i>★</i>" : ""}</span>
    <span class="df-ad">${esc(a.ad[dil])}</span><small>${durum === "yok" ? esc(a.yer[dil]) : esc(k.g ? dfTarih(k.g) : tx("Gittim"))}</small></button>`;
}

function dfLevha(id) {
  const a = DF.alanlar.find(x => x.i === id); if (!a) return;
  const dil = dfDil(), k = dfDefter()[id], gitti = defterGitti(k);
  levhaAc(`<div class="df-levha">
    <span class="df-muhur buyuk ${!gitti ? "" : k.a ? "altin" : "gitti"}" aria-hidden="true"><b>${esc(dfKisa(a.ad[dil]))}</b>${gitti && k.a ? "<i>★</i>" : ""}</span>
    <h3>${esc(a.ad[dil])}</h3><p class="aciklama">${esc(a.yer[dil])} · ${esc(a.d[dil])}</p>
    ${gitti ? `<p>${k.a ? "★ " + tx("Altın damga: alanda doğrulandı.") : tx("Defterinde.")}</p>` : ""}
    <label class="df-tarih">${tx("Ziyaret günü")} <input type="date" id="df-gun" max="${dfBugun()}" value="${esc((gitti && k.g) || dfBugun())}"></label>
    <p style="margin:12px 0 0"><button class="buyuk-dugme" id="df-gittim">${gitti ? tx("Kaydet") : tx("Gittim")}</button></p>
    ${gitti && k.a ? "" : `<p style="margin:8px 0 0"><button class="ikincil-dugme" id="df-dogrula">📍 ${tx("Buradayım, konumumla doğrula")}</button></p>`}
    ${gitti ? `<p style="text-align:center;margin:8px 0 0"><button class="ikincil-dugme" id="df-sil">${tx("Defterden çıkar")}</button></p>` : ""}</div>`, lv => {
    lv.querySelector("#df-gittim").onclick = () => {
      const g = lv.querySelector("#df-gun").value;
      if (!/^\d{4}-\d{2}-\d{2}$/.test(g) || g > dfBugun()) { bildir(tx("Ziyaret gününü seç")); return; }
      dfIsaretle(id, { g }); levhaKapat(); titres(12); bildir(tx("Deftere eklendi: {ad}", { ad: a.ad[dil] })); sayfaDefter();
    };
    const dg = lv.querySelector("#df-dogrula");
    if (dg) dg.onclick = async () => {
      dg.disabled = true; dg.textContent = tx("Konum alınıyor…");
      try {
        const km = mesafeKm(await dfKonum(), a.k);
        if (km <= (a.r || YAKIN_KM)) {
          dfIsaretle(id, { a: 1, g: (gitti && k.g && k.g < dfBugun()) ? k.g : dfBugun() });
          levhaKapat(); titres(30); bildir("★ " + tx("Altın damga: {ad}", { ad: a.ad[dil] })); sayfaDefter();
        } else { bildir(tx("Alana {n} km uzaktasın; altın damga için alanın içinde ol.", { n: km < 100 ? km.toFixed(1) : Math.round(km) })); dg.disabled = false; dg.textContent = "📍 " + tx("Yeniden dene"); }
      } catch (e) { bildir(e.message); dg.disabled = false; dg.textContent = "📍 " + tx("Yeniden dene"); }
    };
    const sl = lv.querySelector("#df-sil");
    if (sl) sl.onclick = () => { dfSil(id); levhaKapat(); bildir(tx("Defterden çıkarıldı")); sayfaDefter(); };
  });
}

/** "Şu an bir ören yerindeyim": en yakın alanı bulur; yarıçap içindeyse altın damga levhası açılır. */
async function dfBuradayim() {
  const b = $("#df-buradayim"); b.disabled = true; b.textContent = tx("Konum alınıyor…");
  try {
    const en = enYakinAlan(DF.alanlar, await dfKonum());
    if (en && en.yakin) dfLevha(en.alan.i);
    else bildir(en ? tx("En yakın ören yeri {ad}, {n} km uzakta.", { ad: en.alan.ad[dfDil()], n: Math.round(en.km) }) : tx("Ören yeri bulunamadı"));
  } catch (e) { bildir(e.message); }
  b.disabled = false; b.textContent = "📍 " + tx("Şu an bir ören yerindeyim");
}
