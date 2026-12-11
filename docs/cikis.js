/* Arkix — çıkış duyurusu
 * Yayın haftasında (CIKIS_BAS … CIKIS_BIT, Türkiye günü) uygulamayı açan herkese bir kez gösterilir.
 * Görüldü bilgisi D.cikisGoruldu. Hafta bitince kendiliğinden çıkmaz; dosya sonra silinebilir.
 * Gömülü (native WebView) açılışta gösterilmez: orada "mobil uygulama yakında" demek tutarsız olur. */
const CIKIS_BAS = "2026-12-11";
const CIKIS_BIT = "2026-12-17";
const CIKIS_GUN = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Istanbul", year: "numeric", month: "2-digit", day: "2-digit" });

function cikisZamani() {
  const g = CIKIS_GUN.format(new Date());
  return g >= CIKIS_BAS && g <= CIKIS_BIT;
}

function cikisDuyurusu() {
  return new Promise(tamam => {
    const k = document.createElement("div");
    k.className = "onay-kapi cikis-kapi"; k.setAttribute("role", "dialog"); k.setAttribute("aria-modal", "true"); k.setAttribute("aria-labelledby", "cikis-baslik");
    k.innerHTML = `<div class="cikis-kutu">
      <div class="cikis-isik" aria-hidden="true"></div>
      <div class="cikis-kunye">${tx("HARRIX SUNAR")}</div>
      <p class="cikis-ust">${tx("Toprak açıldı.")}</p>
      <h2 id="cikis-baslik" class="cikis-ad">ARKIX</h2>
      <div class="cikis-yayinda">${tx("BUGÜNDEN İTİBAREN YAYINDA")}</div>
      <p class="cikis-metin">${tx("Arkeoloji haberleri, makaleler, tezler, kazı duyuruları, sesli hikâyeler, oyunlar ve Ören Yeri Defteri. Hepsi ücretsiz, hepsi tek yerde.")}</p>
      <div class="cikis-magaza">
        <span><b>iOS</b> ${tx("yakında")}</span><span><b>Android</b> ${tx("yakında")}</span>
      </div>
      <p class="cikis-not">${tx("Şimdilik ana ekrana ekleyip uygulama gibi kullanabilirsin.")}</p>
      <button class="cikis-dugme" id="cikis-tamam">${tx("Keşfetmeye başla")}</button>
      <div class="cikis-imza">@harrixapp</div>
    </div>`;
    const bitir = () => { k.remove(); document.removeEventListener("keydown", tus); tamam(); };
    const tus = e => { if (e.key === "Escape") bitir(); };
    k.querySelector("#cikis-tamam").onclick = bitir;
    document.addEventListener("keydown", tus);
    document.body.appendChild(k);
    k.querySelector("#cikis-tamam").focus();
  });
}
