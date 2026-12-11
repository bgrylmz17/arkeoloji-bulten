/* Arkix — Keşfet (#kesfet): bütün özellikler tek sayfada (native: app/(tabs)/kesfet.tsx).
 * Her kutuda tek satır canlı bilgi; yeni özelliklerde, kullanıcı bir kez açana dek "Yeni" rozeti (D.kesfetGorulen). */
const KESFET_YENI = ["izle", "defter", "dinle"];   // bir sürüm sonra listeden çıkarılır

function sayfaKesfet() {
  const dil = typeof DIL !== "undefined" && DIL === "en" ? "en" : "tr";
  const bugun = typeof trGunu === "function" ? trGunu() : new Date().toISOString().slice(0, 10);
  const gh = typeof bugunkuHikaye === "function" && HK.veri ? bugunkuHikaye(HK.veri, bugun) : null;
  const say = typeof defterSayac === "function" && DF.alanlar ? defterSayac(D.defter, DF.alanlar) : null;
  const et = VERI.etkinlikler || [];
  const yaklasan = et.filter(e => e.du === "etkinlik" && (e.t || "") >= bugun).length;
  const kazi = et.filter(e => e.du === "kazi").length;
  const ikon = d => `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${d}"/></svg>`;
  const kutular = [
    { id: "izle", yol: "#izle", ad: "Arkix " + tx("Orijinal"), genis: true, ikon: ikon("M4 5h16v14H4zM10 9l5 3-5 3z"),
      bilgi: typeof izleOzet === "function" ? izleOzet() : tx("Video dizileri") },
    { id: "dinle", yol: "#dinle", ad: tx("Hikâyeler"), ikon: ikon("M4 14v-2a8 8 0 0 1 16 0v2M4 14h3v6H4zM17 14h3v6h-3z"),
      bilgi: gh ? HK.veri.h[gh.i].b[dil] : tx("Her gün yeni bir hikâye") },
    { id: "defter", yol: "#defter", ad: tx("Ören Yeri Defteri"), ikon: ikon("M12 3a6 6 0 1 1 0 12 6 6 0 0 1 0-12zM8.5 14L7 21l5-3 5 3-1.5-7"),
      bilgi: say ? tx("{n}/{t} ören yeri", { n: say.gidilen, t: say.toplam }) + (say.altin ? ` · ★${say.altin}` : "") : tx("Gezdiğin ören yerlerini damgala") },
    { id: "oyunlar", yol: "#oyunlar", ad: tx("Oyunlar"), ikon: ikon("M6 9h12a3 3 0 0 1 3 3v3a3 3 0 0 1-5 2l-1-1H9l-1 1a3 3 0 0 1-5-2v-3a3 3 0 0 1 3-3zM8 11v3M6.5 12.5h3"),
      bilgi: tx("Günün Açması seni bekliyor") },
    { id: "ozel", yol: "#ozel", ad: tx("Etkinlikler"), ikon: ikon("M4 6h16v14H4zM4 10h16M8 3v5M16 3v5"),
      bilgi: yaklasan ? tx("{n} yaklaşan etkinlik", { n: yaklasan }) : tx("Sempozyum, konferans, sergi") },
    { id: "kazi", yol: "#ozel/kazi", ad: tx("Kazı duyuruları"), genis: true, ikon: ikon("M4 10v4h3l6 4V6L7 10zM16 9.5a3.5 3.5 0 0 1 0 5"),
      bilgi: kazi ? tx("{n} çağrı · gönüllü ve öğrenci ilanları", { n: kazi }) : tx("Gönüllü ve öğrenci ilanları") },
  ];
  const gorulen = D.kesfetGorulen || {};
  $("#sayfa").innerHTML = `<div class="ks-sayfa"><p class="aciklama">${tx("Arkix'te okumanın ötesinde neler var?")}</p>
    <div class="ks-izgara">${kutular.map(k => `<a class="ks-kutu${k.genis ? " genis" : ""}" href="${k.yol}" data-ks="${k.id}">
      <span class="ks-ust"><span class="ks-ikon">${k.ikon}</span>${KESFET_YENI.includes(k.id) && !gorulen[k.id] ? `<b class="ks-yeni">${tx("YENİ")}</b>` : ""}</span>
      <b>${esc(k.ad)}</b><small>${esc(k.bilgi)}</small></a>`).join("")}</div></div>`;
  document.querySelectorAll("[data-ks]").forEach(a => a.addEventListener("click", () => {
    if (KESFET_YENI.includes(a.dataset.ks) && !gorulen[a.dataset.ks]) { D.kesfetGorulen = { ...gorulen, [a.dataset.ks]: 1 }; kaydet(); }
  }));
}
