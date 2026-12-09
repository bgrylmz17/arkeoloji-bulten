/* Arkix — video oynatıcı ve yönetim › Videolar
 * Oynatıcı (dikey dizi bölümleri): dokun → oynat/duraklat ve denetimleri göster; basılı tut → bırakana kadar 2x;
 * hız düğmesi 1x · 1,5x · 2x (HIZLAR, uygulama.js); 10 sn geri/ileri; ilerleme çubuğu; tam ekran.
 * Videolar Firebase Storage'da `videolar/` altında; kural (mobil/storage.rules) okuma ve yazmayı yalnız yöneticiye açar.
 * Yayın öncesi deneme içindir: kullanıcıya açılacak videolar için ayrı bir yer ve sayfa gerekecek. */
"use strict";

function videoOynatici(adres, baslik) {
  const ik = d => `<svg viewBox="0 0 24 24" aria-hidden="true">${d}</svg>`;
  const OYNAT = ik('<path class="dolu" d="M8 5l11 7-11 7z"/>'), DUR = ik('<path class="dolu" d="M7 5h3.5v14H7zM13.5 5H17v14h-3.5z"/>');
  const k = document.createElement("div");
  k.className = "vid acik";
  k.innerHTML = `<video playsinline preload="metadata" src="${esc(adres)}"></video>
    <div class="vid-2x" aria-hidden="true">2x ▸▸</div>
    <div class="vid-denetim">
      <div class="vid-ust"><span class="vid-baslik">${esc(baslik || "")}</span></div>
      <div class="vid-orta">
        <button data-v="g" aria-label="${tx("10 saniye geri")}">${ik('<path d="M4 12a8 8 0 1 0 2.4-5.7M4 4v4h4"/><text x="12" y="15.5" text-anchor="middle">10</text>')}</button>
        <button data-v="o" class="vid-ana" aria-label="${tx("Oynat")}">${OYNAT}</button>
        <button data-v="i" aria-label="${tx("10 saniye ileri")}">${ik('<path d="M20 12a8 8 0 1 1-2.4-5.7M20 4v4h-4"/><text x="12" y="15.5" text-anchor="middle">10</text>')}</button>
      </div>
      <div class="vid-alt">
        <span class="vid-sure">0:00</span>
        <input type="range" class="vid-ilerle" min="0" max="1000" step="1" value="0" aria-label="${tx("Konum")}">
        <button data-v="h" class="vid-hiz" aria-label="${tx("Oynatma hızı")}">1x</button>
        <button data-v="t" aria-label="${tx("Tam ekran")}">${ik('<path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5"/>')}</button>
      </div>
    </div>`;
  const v = k.querySelector("video"), r = k.querySelector(".vid-ilerle"), ana = k.querySelector(".vid-ana");
  let hiz = 1, gizle = null;
  const z = n => `${Math.floor(n / 60)}:${String(Math.floor(n % 60)).padStart(2, "0")}`;
  const goster = () => {
    k.classList.add("acik"); clearTimeout(gizle);
    if (!v.paused) gizle = setTimeout(() => k.classList.remove("acik"), 2800);
  };
  const oynatDurdur = () => { if (v.paused) v.play().catch(() => {}); else v.pause(); };
  const sar = sn => { v.currentTime = Math.max(0, Math.min((v.duration || 0) - 0.3, v.currentTime + sn)); goster(); };
  v.addEventListener("play", () => { ana.innerHTML = DUR; ana.setAttribute("aria-label", tx("Duraklat")); goster(); });
  v.addEventListener("pause", () => { ana.innerHTML = OYNAT; ana.setAttribute("aria-label", tx("Oynat")); goster(); });
  v.addEventListener("ended", () => { k.classList.remove("hizli"); v.playbackRate = hiz; });
  v.addEventListener("timeupdate", () => {
    const d = v.duration || 0;
    if (d > 0 && !r.matches(":active")) r.value = String(v.currentTime / d * 1000);
    k.querySelector(".vid-sure").textContent = d > 0 ? `${z(v.currentTime)} / ${z(d)}` : z(v.currentTime);
  });
  r.oninput = () => { if (v.duration) v.currentTime = Number(r.value) / 1000 * v.duration; goster(); };
  k.querySelector('[data-v="o"]').onclick = e => { e.stopPropagation(); oynatDurdur(); };
  k.querySelector('[data-v="g"]').onclick = e => { e.stopPropagation(); sar(-10); };
  k.querySelector('[data-v="i"]').onclick = e => { e.stopPropagation(); sar(10); };
  k.querySelector('[data-v="h"]').onclick = e => {
    e.stopPropagation();
    hiz = HIZLAR[(HIZLAR.indexOf(hiz) + 1) % HIZLAR.length];
    v.playbackRate = hiz; v.defaultPlaybackRate = hiz;
    e.currentTarget.textContent = hizYazi(hiz); goster();
  };
  k.querySelector('[data-v="t"]').onclick = e => {
    e.stopPropagation();
    if (document.fullscreenElement) { document.exitFullscreen(); return; }
    if (k.requestFullscreen) k.requestFullscreen().catch(() => {});
    else if (k.webkitRequestFullscreen) k.webkitRequestFullscreen();
    else if (v.webkitEnterFullscreen) v.webkitEnterFullscreen();   // iPhone Safari: yalnız videonun kendi tam ekranı
  };
  k.querySelectorAll(".vid-denetim button, .vid-ilerle").forEach(b => b.addEventListener("pointerdown", e => e.stopPropagation()));
  // Videonun yüzeyi: dokun → oynat/duraklat (denetimler kapalıysa önce onları aç), basılı tut → 2x
  basiliTut(k, {
    tikla: e => {
      if (e && e.target && e.target.closest(".vid-denetim button, .vid-ilerle")) return;
      if (!k.classList.contains("acik") && !v.paused) { goster(); return; }
      oynatDurdur();
    },
    tut: () => { if (v.paused) return; v.playbackRate = 2; k.classList.add("hizli"); },
    birak: () => { v.playbackRate = hiz; k.classList.remove("hizli"); },
  });
  return k;
}

/* ---------------------------------------------------------------- yönetim › Videolar (Firebase Storage) */
async function storageYukle() {
  const [app, st] = await Promise.all([import(`${FB_CDN}/firebase-app.js`), import(`${FB_CDN}/firebase-storage.js`)]);
  return { st, depo: st.getStorage(app.getApp()) };
}
const mbYazi = b => (b / 1048576).toLocaleString(DIL === "en" ? "en-GB" : "tr-TR", { maximumFractionDigits: 1 }) + " MB";

let yerelAdres = null;   // "Bu cihazdan oynat": seçilen dosyanın blob adresi (yeni seçimde bırakılır)

async function videoYonetimHtml(kutu) {
  kutu.innerHTML = `<div class="yon-kart" style="margin:16px 16px 12px"><p class="yon-ust"><b>${tx("Bu cihazdan oynat")}</b></p>
      <p class="aciklama">${tx("Dosya yüklenmez, yalnız bu cihazda oynatılır. Oynatıcıyı ve hızları denemek için.")}</p>
      <label class="satir">${tx("Video seç")} <input type="file" id="vid-yerel" accept="video/*"></label><div class="vid-yer" id="vid-yerel-yer"></div></div>
    <div id="vid-depo"><p class="aciklama" style="margin:16px">${tx("Yükleniyor…")}</p></div>`;
  $("#vid-yerel", kutu).onchange = e => {
    const f = e.target.files[0]; if (!f) return;
    if (yerelAdres) URL.revokeObjectURL(yerelAdres);
    yerelAdres = URL.createObjectURL(f);
    const yer = $("#vid-yerel-yer", kutu); yer.innerHTML = "";
    yer.appendChild(videoOynatici(yerelAdres, f.name.replace(/\.[^.]+$/, "")));
  };
  kutu = $("#vid-depo", kutu);
  let st, depo;
  try { ({ st, depo } = await storageYukle()); }
  catch (e) { kutu.innerHTML = bosHtml(tx("Depolama açılamadı"), esc(e.message || "")); return; }
  kutu.innerHTML = `<p class="aciklama" style="margin:16px">${tx("Yalnız yönetici görür. Videolar Firebase Storage › videolar/ klasöründe. Dikey (9:16) MP4 yükleyin.")}</p>
    <div class="yon-kart" style="margin:0 16px 12px"><label class="satir">${tx("Video seç")} <input type="file" id="vid-dosya" accept="video/mp4,video/quicktime"></label>
      <p class="yon-eylem"><button id="vid-yukle" disabled>${tx("Yükle")}</button> <span id="vid-durum" class="aciklama"></span></p>
      <progress id="vid-ilerleme" max="100" value="0" hidden style="width:100%"></progress></div>
    <ul class="yon-liste" id="vid-liste"><li class="aciklama" style="margin:16px">${tx("Yükleniyor…")}</li></ul>`;
  const dosya = $("#vid-dosya", kutu), yukle = $("#vid-yukle", kutu), durum = $("#vid-durum", kutu), bar = $("#vid-ilerleme", kutu);
  dosya.onchange = () => { yukle.disabled = !dosya.files.length; durum.textContent = dosya.files.length ? mbYazi(dosya.files[0].size) : ""; };
  yukle.onclick = () => {
    const f = dosya.files[0]; if (!f) return;
    const ad = f.name.normalize("NFC").replace(/[^\w.\-]+/g, "-");
    const is = st.uploadBytesResumable(st.ref(depo, `videolar/${ad}`), f, { contentType: f.type || "video/mp4", cacheControl: "private, max-age=86400" });
    yukle.disabled = true; bar.hidden = false;
    is.on("state_changed",
      s => { const o = s.bytesTransferred / s.totalBytes * 100; bar.value = o; durum.textContent = `%${Math.floor(o)} · ${mbYazi(s.bytesTransferred)} / ${mbYazi(s.totalBytes)}`; },
      e => { bar.hidden = true; yukle.disabled = false; durum.textContent = tx("Yüklenemedi: {h}", { h: e.code || e.message }); },
      () => { bar.hidden = true; durum.textContent = tx("Yüklendi."); dosya.value = ""; liste(); });
  };
  async function liste() {
    const ul = $("#vid-liste", kutu);
    let ogeler;
    try { ogeler = (await st.listAll(st.ref(depo, "videolar"))).items; }
    catch (e) { ul.innerHTML = `<li>${bosHtml(tx("Liste alınamadı"), tx("Firebase konsolunda Storage açık ve storage.rules yayımlanmış olmalı. ({h})", { h: esc(e.code || e.message) }))}</li>`; return; }
    if (!ogeler.length) { ul.innerHTML = `<li>${bosHtml(tx("Video yok"), tx("Yukarıdan bir MP4 yükleyin."))}</li>`; return; }
    const bilgi = await Promise.all(ogeler.map(o => st.getMetadata(o).catch(() => ({}))));
    ul.innerHTML = ogeler.map((o, i) => `<li class="yon-kart vid-kart" data-i="${i}">
      <p class="yon-ust"><b>${esc(o.name)}</b> <small>${bilgi[i].size ? mbYazi(bilgi[i].size) : ""}</small></p>
      <div class="vid-yer"></div>
      <p class="yon-eylem"><button data-vk="oynat">${tx("Oynat")}</button><button data-vk="sil">${tx("Sil")}</button></p></li>`).join("");
    ul.querySelectorAll(".vid-kart").forEach(li => {
      const o = ogeler[Number(li.dataset.i)];
      li.querySelector('[data-vk="oynat"]').onclick = async e => {
        e.currentTarget.hidden = true;
        try {
          const adres = await st.getDownloadURL(o);
          const yer = li.querySelector(".vid-yer"); yer.innerHTML = "";
          const p = videoOynatici(adres, o.name.replace(/\.[^.]+$/, "")); yer.appendChild(p);
          p.querySelector("video").play().catch(() => {});
        } catch (h) { bildir(tx("Video açılamadı: {h}", { h: h.code || h.message })); }
      };
      li.querySelector('[data-vk="sil"]').onclick = async () => {
        if (!confirm(tx("\"{ad}\" silinsin mi?", { ad: o.name }))) return;
        try { await st.deleteObject(o); liste(); } catch (h) { bildir(tx("Silinemedi: {h}", { h: h.code || h.message })); }
      };
    });
  }
  liste();
}
