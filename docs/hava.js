/* Arkix — Bugün'ün üstünde bulunduğun yerin hava durumu (native: src/services/hava.ts + components/HavaSatiri.tsx).
 * Veri: Open-Meteo (anahtarsız), yer adı: BigDataCloud istemci ters geokodlaması (anahtarsız).
 * Gizlilik: konum ~1 km'ye yuvarlanıp yalnız bu iki servise gider; hiçbir yere kaydedilmez. Sonuç 30 dk saklanır (D.hava).
 * Konum izni hiç istenmeden sorulmaz: izin verilmişse kendiliğinden, değilse satıra dokununca. "Gizle" ile kalkar (Ayarlar'dan geri açılır). */
const HAVA_SURE = 30 * 60 * 1000;
const HAVA = { yukleniyor: false };

/* WMO hava kodu → [ad, simge türü] */
function havaKodu(k, gunduz) {
  if (k === 0) return [gunduz ? tx("Güneşli") : tx("Açık gökyüzü"), "gunes"];
  if (k <= 2) return [tx("Parçalı bulutlu"), "parcali"];
  if (k === 3) return [tx("Çok bulutlu"), "bulut"];
  if (k === 45 || k === 48) return [tx("Sisli"), "sis"];
  if (k >= 51 && k <= 57) return [tx("Çisenti"), "yagmur"];
  if ((k >= 61 && k <= 67) || (k >= 80 && k <= 82)) return [tx("Yağmurlu"), "yagmur"];
  if ((k >= 71 && k <= 77) || k === 85 || k === 86) return [tx("Karlı"), "kar"];
  if (k >= 95) return [tx("Gök gürültülü"), "simsek"];
  return [tx("Bulutlu"), "bulut"];
}
function havaSimge(tur, gunduz) {
  const g = gunduz ? '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>'
    : '<path d="M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5z"/>';
  const bulut = '<path d="M7 18h10a4 4 0 0 0 .6-8A6 6 0 0 0 6 11a3.5 3.5 0 0 0 1 7z"/>';
  const d = { gunes: g, parcali: (gunduz ? '<circle cx="8" cy="8" r="3"/><path d="M8 2v1.5M2 8h1.5M3.8 3.8l1 1M12.2 3.8l-1 1"/>' : '<path d="M12 9.5A5 5 0 0 1 6.5 4a5 5 0 1 0 5.5 5.5z"/>') + '<path d="M9 20h8a3.5 3.5 0 0 0 .5-7A5 5 0 0 0 8 14a3 3 0 0 0 1 6z"/>',
    bulut, sis: '<path d="M4 9h16M3 13h18M5 17h14"/>', yagmur: bulut.replace("18h10", "15h10").replace("1 7z", "1 4z") + '<path d="M8 18l-1 3M12 18l-1 3M16 18l-1 3"/>',
    kar: bulut.replace("18h10", "15h10").replace("1 7z", "1 4z") + '<path d="M8 19h.01M12 20h.01M16 19h.01"/>', simsek: bulut.replace("18h10", "15h10").replace("1 7z", "1 4z") + '<path d="M12 15l-2 4h3l-2 4"/>' }[tur] || bulut;
  return `<svg viewBox="0 0 24 24" aria-hidden="true">${d}</svg>`;
}

async function havaGetir(enlem, boylam) {
  const e = enlem.toFixed(2), b = boylam.toFixed(2);   // ~1 km
  const [h, y] = await Promise.all([
    fetch(`https://api.open-meteo.com/v1/forecast?latitude=${e}&longitude=${b}&current=temperature_2m,weather_code,is_day&daily=temperature_2m_max,temperature_2m_min&timezone=auto&forecast_days=1`).then(r => r.json()),
    fetch(`https://api.bigdatacloud.net/data/reverse-geocode-client?latitude=${e}&longitude=${b}&localityLanguage=${DIL === "en" ? "en" : "tr"}`).then(r => r.json()).catch(() => ({})),
  ]);
  if (!h || !h.current) throw new Error("hava");
  return {
    z: Date.now(), yer: y.locality || y.city || y.principalSubdivision || "",
    s: Math.round(h.current.temperature_2m), k: h.current.weather_code, g: h.current.is_day ? 1 : 0,
    en: Math.round(h.daily.temperature_2m_max[0]), ed: Math.round(h.daily.temperature_2m_min[0]), dil: DIL,
  };
}

function havaKonum() {
  return new Promise((tamam, hata) => {
    if (!navigator.geolocation) return hata(new Error("konum yok"));
    navigator.geolocation.getCurrentPosition(p => tamam([p.coords.latitude, p.coords.longitude]), hata, { enableHighAccuracy: false, timeout: 12000, maximumAge: 20 * 60 * 1000 });
  });
}

async function havaYenile(sor) {
  if (HAVA.yukleniyor) return;
  HAVA.yukleniyor = true; havaCiz();
  try {
    const [e, b] = await havaKonum();
    D.hava = await havaGetir(e, b); D.havaIzin = 1; kaydet();
  } catch (e) {
    if (e && e.code === 1) { D.havaIzin = 0; kaydet(); if (sor) bildir(tx("Konum izni verilmedi; hava durumu gösterilemiyor.")); }
    else if (sor) bildir(tx("Hava durumu şu an alınamadı."));
  }
  HAVA.yukleniyor = false; havaCiz();
}

/* Bugün sayfası açılınca: taze kayıt varsa onu çizer; izin önceden verilmişse sessizce yeniler. */
async function havaBaslat() {
  if (D.havaGizli || GOMULU) return;
  havaCiz();
  const eski = !D.hava || Date.now() - D.hava.z > HAVA_SURE || D.hava.dil !== DIL;
  if (!eski) return;
  let izinli = D.havaIzin === 1;
  try { if (navigator.permissions) izinli = (await navigator.permissions.query({ name: "geolocation" })).state === "granted"; } catch (e) {}
  if (izinli) havaYenile(false);
}

function havaHtml() {
  if (D.havaGizli || GOMULU) return "";
  return `<div id="hava" class="hava"></div>`;
}
function havaCiz() {
  const k = document.getElementById("hava"); if (!k) return;
  const h = D.hava;
  if (!h) {
    k.innerHTML = `<button class="hava-izin" id="hava-izin">${havaSimge("parcali", true)}<span>${HAVA.yukleniyor ? tx("Konum alınıyor…") : tx("Bulunduğun yerin hava durumu")}</span><b>${tx("Göster")}</b></button>
      <button class="hava-gizle" id="hava-gizle" aria-label="${tx("Gizle")}">×</button>`;
    k.querySelector("#hava-izin").onclick = () => havaYenile(true);
  } else {
    const [ad, tur] = havaKodu(h.k, h.g);
    k.innerHTML = `<button class="hava-satir" id="hava-izin" aria-label="${tx("Hava durumunu yenile")}">${havaSimge(tur, h.g)}
      <span class="hava-derece">${h.s}°</span><span class="hava-metin"><b>${esc(h.yer || tx("Bulunduğun yer"))}</b><small title="${tx("En yüksek")} ${h.en}° · ${tx("En düşük")} ${h.ed}°">${esc(ad)} · ↑${h.en}° ↓${h.ed}°</small></span></button>
      <button class="hava-gizle" id="hava-gizle" aria-label="${tx("Gizle")}">×</button>`;
    k.querySelector("#hava-izin").onclick = () => havaYenile(true);
  }
  k.classList.toggle("yukleniyor", HAVA.yukleniyor);
  k.querySelector("#hava-gizle").onclick = () => { D.havaGizli = true; kaydet(); k.remove(); bildir(tx("Hava durumu gizlendi; Ayarlar › Görünüm'den geri açabilirsin.")); };
}
