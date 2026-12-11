/* Arkix — Arkix Orijinal (#izle): dikey video dizileri.
 * Videolar GitHub Pages'te docs/video/ altında (720p web kodlaması, bölüm başına ~30 MB; 100 MB dosya sınırı,
 * aylık ~100 GB esnek bant kotası). İzlenme artarsa Cloudflare R2'ye taşınacak: yalnız DIZILER'deki adresler değişir.
 * Servis çalışanı .mp4'e dokunmaz (iOS Safari parça/Range isteği ister). Oynatıcı video.js › videoOynatici.
 * Taslak ve kaynak dosyalar yalnız yerelde (hikaye-taslak/video/); buraya yalnız yayına onaylı bölüm girer.
 * İzlenme: trafik sayacında v_bas (bölüm başlatıldı), v_bit (sonuna kadar izlendi).
 * Yeni bölüm: diziler.json'a video + t (yayın günü) ile ekle. O gün açılır, açılışta bir kez duyurulur (izleDuyurusu,
 * D.izleGorulen) ve toplayici/bildirim_gonder.py "dizi" kategorisindeki abonelere bir kez bildirim atar. */
"use strict";

let DIZILER = [];   // video/diziler.json (bildirim gönderici de okur)

const IZ_GUN = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Istanbul", year: "numeric", month: "2-digit", day: "2-digit" });
/** Bölüm açık mı: videosu var ve yayın günü (t, Türkiye) geldi. */
function bolumAcik(b) { return !!b.video && (!b.t || b.t <= IZ_GUN.format(new Date())); }

async function izleYukle() {
  try {
    const y = await fetch("video/diziler.json", { cache: "no-cache" });
    if (y.ok) DIZILER = (await y.json()).diziler || [];
  } catch (e) { /* çevrimdışı: servis çalışanının kopyası ya da boş */ }
  return DIZILER;
}


function izleDil() { return typeof DIL !== "undefined" && DIL === "en" ? "en" : "tr"; }

/* Keşfet kutusundaki satır */
function izleOzet() {
  const d = DIZILER[0];
  if (!d) return tx("Video dizileri");
  const acik = d.bolumler.filter(bolumAcik).length;
  return `${d.ad[izleDil()]} · ${tx("{n}. bölüm yayında", { n: acik })}`;
}

async function sayfaIzle(arg) {
  if (!DIZILER.length) { $("#sayfa").innerHTML = `<p class="aciklama" style="margin:16px">${tx("Yükleniyor…")}</p>`; await izleYukle(); }
  if (!location.hash.startsWith("#izle")) return;
  if (!DIZILER.length) { $("#sayfa").innerHTML = bosHtml(tx("Bağlantı yok"), tx("Diziler yüklenemedi; internet bağlantınızı kontrol edin.")); return; }
  const dil = izleDil();
  const [did, bno] = (arg || "").split("/");
  const d = DIZILER.find(x => x.id === did) || DIZILER[0];
  const secili = d.bolumler.find(b => String(b.n) === bno && bolumAcik(b)) || null;
  const ikon = '<svg viewBox="0 0 24 24" aria-hidden="true"><path class="dolu" d="M8 5l11 7-11 7z"/></svg>';
  $("#sayfa").innerHTML = `<div class="iz-sayfa">
    <div class="iz-ust"><span class="iz-rozet">ARKIX ${tx("ORİJİNAL")}</span><span class="iz-yz">${tx("Yapay zekâ ile canlandırma")}</span></div>
    <h2 class="iz-dizi">${esc(d.ad[dil])}</h2>
    <p class="iz-ozet">${esc(d.ozet[dil])}</p>
    ${dil === "en" ? `<p class="aciklama iz-not">${tx("Türkçe anlatım, Türkçe altyazı. İngilizce sürüm daha sonra gelecek.")}</p>` : ""}
    <div id="iz-oynatici"></div>
    <ol class="iz-liste">${d.bolumler.map(b => bolumAcik(b)
      ? `<li><a class="iz-bolum${secili === b ? " secili" : ""}" href="#izle/${d.id}/${b.n}">
          <span class="iz-kapak" style="background-image:url('${esc(b.kapak)}')">${ikon}<small>${esc(b.sure)}</small></span>
          <span class="iz-yazi"><small>${tx("{n}. bölüm", { n: b.n })}</small><b>${esc(b.ad[dil])}</b><span>${esc(b.ozet[dil])}</span></span></a></li>`
      : `<li><div class="iz-bolum kilitli"><span class="iz-kapak bos"><small>${tx("Yakında")}</small></span>
          <span class="iz-yazi"><small>${tx("{n}. bölüm", { n: b.n })}</small><b>${esc(b.ad[dil])}</b><span>${tx("Yakında")}</span></span></div></li>`).join("")}</ol>
    ${secili && secili.kaynaklar ? `<details class="iz-kaynak"><summary>${tx("Kaynaklar")}</summary><ul>${secili.kaynaklar.map(k => `<li>${esc(k)}</li>`).join("")}</ul></details>` : ""}
    <p class="aciklama">${tx("Görüntüler yapay zekâ ile üretilmiş canlandırmalardır; anlatım akademik kaynaklara dayanır. Gerçek kişiler canlandırılmaz.")}</p>
  </div>`;
  if (secili) {
    const k = videoOynatici(secili.video, `${tx("{n}. bölüm", { n: secili.n })} · ${secili.ad[dil]}`);
    const v = k.querySelector("video");
    v.poster = secili.kapak;
    let basladi = false, bitti = false;
    v.addEventListener("play", () => {
      if (typeof SES !== "undefined" && SES && typeof SES.durdur === "function") SES.durdur();   // sesli okuma açıksa sustur
      if (!basladi && typeof trafikYaz === "function") { basladi = true; trafikYaz(["v_bas"], ["trafik", oyunGunu()]); }
    });
    v.addEventListener("timeupdate", () => {
      if (!bitti && v.duration && v.currentTime / v.duration > 0.9 && typeof trafikYaz === "function") { bitti = true; trafikYaz(["v_bit"], ["trafik", oyunGunu()]); }
    });
    $("#iz-oynatici").appendChild(k);
    k.scrollIntoView({ block: "start" });
    v.play().catch(() => {});   // dokunuşla gelindiği için çoğu tarayıcı sesli başlatır; olmazsa oynat düğmesi görünür
  }
}

/* Açılışta yeni bölüm duyurusu: en son açılan bölüm, cihaz başına bir kez (D.izleGorulen). true: gösterildi. */
function izleDuyurusu() {
  const son = DIZILER.flatMap(d => d.bolumler.filter(bolumAcik).map(b => ({ d, b, k: `${d.id}-${b.n}` })))
    .sort((x, y) => (y.b.t || "").localeCompare(x.b.t || ""))[0];
  const gorulen = D.izleGorulen || [];
  if (!son || gorulen.includes(son.k)) return Promise.resolve(false);
  D.izleGorulen = [...gorulen, son.k].slice(-50); kaydet();
  const dil = izleDil();
  return new Promise(tamam => {
    const k = document.createElement("div");
    k.className = "onay-kapi cikis-kapi"; k.setAttribute("role", "dialog"); k.setAttribute("aria-modal", "true"); k.setAttribute("aria-labelledby", "izd-baslik");
    k.innerHTML = `<div class="cikis-kutu izd-kutu">
      <div class="izd-kapak" style="background-image:url('${esc(son.b.kapak || "")}')"><span class="iz-rozet">ARKIX ${tx("ORİJİNAL")}</span></div>
      <div class="cikis-kunye">${tx("YENİ BÖLÜM")}</div>
      <p class="cikis-ust">${esc(son.d.ad[dil])}</p>
      <h2 id="izd-baslik" class="izd-ad">${tx("{n}. bölüm", { n: son.b.n })} · ${esc(son.b.ad[dil])}</h2>
      ${son.b.ozet ? `<p class="cikis-metin">${esc(son.b.ozet[dil])}</p>` : ""}
      <p class="cikis-not">${son.b.sure ? esc(son.b.sure) + " · " : ""}${tx("Ücretsiz")} · ${tx("Yapay zekâ ile canlandırma")}</p>
      <button class="cikis-dugme" id="izd-izle">${tx("Şimdi izle")}</button>
      <button class="izd-sonra" id="izd-sonra">${tx("Sonra")}</button>
    </div>`;
    const bitir = git => { k.remove(); document.removeEventListener("keydown", tus); if (git) location.hash = `#izle/${son.d.id}/${son.b.n}`; tamam(true); };
    const tus = e => { if (e.key === "Escape") bitir(false); };
    k.querySelector("#izd-izle").onclick = () => bitir(true);
    k.querySelector("#izd-sonra").onclick = () => bitir(false);
    document.addEventListener("keydown", tus);
    document.body.appendChild(k);
    k.querySelector("#izd-izle").focus();
  });
}
