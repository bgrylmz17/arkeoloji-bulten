/* Arkix — Arkix Orijinal (#izle): dikey video dizileri.
 * Videolar GitHub Pages'te docs/video/ altında (720p web kodlaması, bölüm başına ~30 MB; 100 MB dosya sınırı,
 * aylık ~100 GB esnek bant kotası). İzlenme artarsa Cloudflare R2'ye taşınacak: yalnız DIZILER'deki adresler değişir.
 * Servis çalışanı .mp4'e dokunmaz (iOS Safari parça/Range isteği ister). Oynatıcı video.js › videoOynatici.
 * Taslak ve kaynak dosyalar yalnız yerelde (hikaye-taslak/video/); buraya yalnız yayına onaylı bölüm girer.
 * İzlenme: trafik sayacında v_bas (bölüm başlatıldı), v_bit (sonuna kadar izlendi). */
"use strict";

const DIZILER = [{
  id: "gobeklitepe",
  ad: { tr: "Göbeklitepe'nin hikâyesi", en: "The story of Göbekli Tepe" },
  ozet: { tr: "Tarımdan önce dikilen taşlar; bulunuşundan bugüne Göbeklitepe, sesli ve görüntülü dört bölümde.",
          en: "Stones raised before farming; Göbekli Tepe from its discovery to today, in four illustrated episodes." },
  bolumler: [
    { n: 1, ad: { tr: "Tepedeki taşlar", en: "The stones on the hill" },
      ozet: { tr: "Bir yüzey araştırmasının kısa notundan dünyanın en eski anıtsal yapılarına; Göbeklitepe nasıl bulundu?",
              en: "From a brief note in a 1963 survey to one of the oldest monuments on Earth; how Göbekli Tepe was found." },
      video: "video/gobeklitepe-01-tr.mp4", kapak: "video/gobeklitepe-01.jpg", sure: "3:20",
      kaynaklar: [
        "Schmidt, K. (2006). Sie bauten die ersten Tempel: Das rätselhafte Heiligtum der Steinzeitjäger. C. H. Beck.",
        "Schmidt, K. (2010). Göbekli Tepe – the Stone Age sanctuaries: New results of ongoing excavations with a special focus on sculptures and high reliefs. Documenta Praehistorica, 37, 239–256.",
        "Benedict, P. (1980). Survey work in southeastern Anatolia. In H. Çambel & R. J. Braidwood (Eds.), Prehistoric research in Southeastern Anatolia I. İstanbul Üniversitesi Edebiyat Fakültesi.",
        "Hauptmann, H. (1993). Ein Kultgebäude in Nevalı Çori. In M. Frangipane et al. (Eds.), Between the rivers and over the mountains (pp. 37–69). Università di Roma La Sapienza.",
        "UNESCO World Heritage Centre. (2018). Göbekli Tepe (No. 1572). https://whc.unesco.org/en/list/1572",
      ] },
    { n: 2, ad: { tr: "Taşların dili", en: "The language of the stones" } },
    { n: 3, ad: { tr: "Kimler, neden?", en: "Who, and why?" } },
    { n: 4, ad: { tr: "Taş Tepeler", en: "The Stone Hills" } },
  ],
}];

function izleDil() { return typeof DIL !== "undefined" && DIL === "en" ? "en" : "tr"; }

/* Keşfet kutusundaki satır */
function izleOzet() {
  const d = DIZILER[0], acik = d.bolumler.filter(b => b.video).length;
  return `${d.ad[izleDil()]} · ${tx("{n}. bölüm yayında", { n: acik })}`;
}

function sayfaIzle(arg) {
  const dil = izleDil();
  const [did, bno] = (arg || "").split("/");
  const d = DIZILER.find(x => x.id === did) || DIZILER[0];
  const secili = d.bolumler.find(b => String(b.n) === bno && b.video) || null;
  const ikon = '<svg viewBox="0 0 24 24" aria-hidden="true"><path class="dolu" d="M8 5l11 7-11 7z"/></svg>';
  $("#sayfa").innerHTML = `<div class="iz-sayfa">
    <div class="iz-ust"><span class="iz-rozet">ARKIX ${tx("ORİJİNAL")}</span><span class="iz-yz">${tx("Yapay zekâ ile canlandırma")}</span></div>
    <h2 class="iz-dizi">${esc(d.ad[dil])}</h2>
    <p class="iz-ozet">${esc(d.ozet[dil])}</p>
    ${dil === "en" ? `<p class="aciklama iz-not">${tx("Türkçe anlatım, Türkçe altyazı. İngilizce sürüm daha sonra gelecek.")}</p>` : ""}
    <div id="iz-oynatici"></div>
    <ol class="iz-liste">${d.bolumler.map(b => b.video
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
