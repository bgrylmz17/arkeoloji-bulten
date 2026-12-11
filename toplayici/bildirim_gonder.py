"""Telefona bildirim (GitHub Actions: saatte bir, .github/workflows/yonetici.yml içinde).

Abonelikler: Firestore bildirim_abonelik/{id} { token, platform: web|ios|android, kategoriler, uid, dil }.
  web     → Firebase Cloud Messaging HTTP v1 (hizmet hesabı, firebase.messaging kapsamı)
  ios/android → Expo push (https://exp.host/--/api/v2/push/send; jeton ExponentPushToken[...])
Kategoriler ve sıklık (az ve öz):
  ozel      yeni Arkix Özel yazısı (her biri)
  sondakika "flash" işaretli yeni haber; çalışma başına en çok 1, günde en çok 2
  kazi      yeni onaylanan kazı duyurusu (en çok 2 / çalışma)
  etkinlik  takip edilen etkinliğe 7 gün, 1 gün kala ve o gün (kitaplik.takip › tur "etkinlik"; uid gerekir; kategoriden bağımsız)
  onemli    Kazı, Araştırma ve Arkeometri Sempozyumu (UKAAS) duyurusu ya da bildiri kitapları: kategoriden bağımsız HERKESE,
            yayın tarihi son 14 gün, çalışma başına en çok 1 (bulten.json › etkinlikler, onemli: 1)
  takip     takip ettiklerinden son 24 saatte yeni kayıt sayısı; günde bir, 06 UTC sonrası (uid gerekir)
  hikaye    Günün Hikâyesi (docs/veri/hikaye.json); günde bir, 08.00 TR sonrası ilk çalışma
  dizi      dizide o gün açılan bölüm; aynı saatte (sunucu Pro'yu bilmez: abone herkese)
            + yeni Arkix Orijinal video bölümü (docs/video/diziler.json; video ve t ≤ bugün): her bölüm bir kez,
            09.00–22.00 TR arası, çalışma başına en çok 1 (durum › video)
  Abonelikte ks (kategori sürümü) yoksa hikaye/dizi açık sayılır: eski aboneler yeni kategorileri de alır.
Durum: sistem/push_durum { son, kazi, sd_gun, sd_sayi, takip_gun, hikaye_gun, dizi_gun, video }. İlk çalışmada yalnız durum yazılır (eski içerik yağmuru olmasın).
Geçersiz jetonun aboneliği silinir. KURU=1: göndermez, yazar.
"""
from __future__ import annotations

import datetime as dt
import json
import os
import sys
import urllib.error
import urllib.request
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import eposta_ortak as E  # noqa: E402
from haftalik import eslesir  # noqa: E402

KOK = Path(__file__).resolve().parents[1]
BULTEN = KOK / "docs" / "veri" / "bulten.json"
HIKAYE = KOK / "docs" / "veri" / "hikaye.json"
DIZILER = KOK / "docs" / "video" / "diziler.json"
YENI_KATEGORILER = {"hikaye", "dizi"}   # ks: 2 ile gelen kategoriler
PROJE = "harrix-bulten"


def baslik(r: dict, en: bool) -> str:
    if en: return r.get("be") or r["b"]
    return (r.get("bt") or r["b"]) if r.get("l") not in ("tr", "", None) else r["b"]


def kategori_acik(abone: dict, kategori: str) -> bool:
    if not abone.get("ks") and kategori in YENI_KATEGORILER:
        return True
    return kategori in (abone.get("kategoriler") or [])


def hikaye_olaylari(hk: dict | None, durum: dict, simdi: dt.datetime) -> tuple[list[tuple], dict]:
    """Günün hikâyesi ve o gün açılan dizi bölümü; 08.00 TR sonrası, günde bir. (olaylar, durum güncellemesi)"""
    if not hk:
        return [], {}
    tr = simdi.astimezone(dt.timezone(dt.timedelta(hours=3)))   # Türkiye 2016'dan beri sabit UTC+3
    gun = tr.date().isoformat()
    if tr.hour < 8:
        return [], {}
    olaylar, yeni = [], {}
    h = hk.get("h") or {}
    if durum.get("hikaye_gun") != gun:
        e = next((e for e in hk.get("takvim") or [] if e.get("g") == gun and e.get("i") in h), None)
        if e:
            b = h[e["i"]]["b"]
            olaylar.append(("hikaye", "🎧 Günün hikâyesi", b["tr"], "🎧 Today's story", b["en"], f"./#dinle/{e['i']}", f"hikaye-{gun}"))
        yeni["hikaye_gun"] = gun
    if durum.get("dizi_gun") != gun:
        for d in hk.get("diziler") or []:
            bol = next((x for x in d.get("bolumler") or [] if x.get("g") == gun and x.get("i") in h), None)
            if bol:
                olaylar.append(("dizi", f"Yeni bölüm · {d['b']['tr']}", h[bol["i"]]["b"]["tr"],
                                f"New episode · {d['b']['en']}", h[bol["i"]]["b"]["en"], f"./#dinle/{bol['i']}", f"dizi-{bol['i']}"))
        yeni["dizi_gun"] = gun
    return olaylar, yeni


def video_olaylari(dz: dict | None, durum: dict, simdi: dt.datetime) -> tuple[list[tuple], list[str]]:
    """Yeni açılan Arkix Orijinal bölümü (video + t ≤ bugün TR); her bölüm bir kez, 09–22 TR, çalışmada en çok 1.
    (olaylar, gönderilmiş bölüm kimlikleri)"""
    gonderilen = list(durum.get("video") or [])
    if not dz:
        return [], gonderilen
    tr = simdi.astimezone(dt.timezone(dt.timedelta(hours=3)))
    if not 9 <= tr.hour < 22:
        return [], gonderilen
    gun = tr.date().isoformat()
    for d in dz.get("diziler") or []:
        for b in d.get("bolumler") or []:
            kim = f"{d['id']}-{b['n']}"
            if not b.get("video") or (b.get("t") or "") > gun or kim in gonderilen:
                continue
            olay = ("dizi", f"🎬 Yeni bölüm · {d['ad']['tr']}", f"{b['n']}. bölüm: {b['ad']['tr']} · Arkix Orijinal'de şimdi izle",
                    f"🎬 New episode · {d['ad']['en']}", f"Episode {b['n']}: {b['ad']['en']} · watch now on Arkix Original",
                    f"./#izle/{d['id']}/{b['n']}", f"video-{kim}")
            return [olay], gonderilen + [kim]
    return [], gonderilen


def fcm_gonder(token: str, veri: dict) -> str:
    """'' başarılı, 'sil' geçersiz jeton, diğer: hata metni."""
    govde = {"message": {"token": token, "data": {k: str(v) for k, v in veri.items()},
                         "webpush": {"headers": {"Urgency": "normal", "TTL": "86400"}}}}
    r = urllib.request.Request(f"https://fcm.googleapis.com/v1/projects/{PROJE}/messages:send", method="POST",
                               data=json.dumps(govde).encode(),
                               headers={"Authorization": f"Bearer {E.erisim_jetonu()}", "Content-Type": "application/json"})
    try:
        urllib.request.urlopen(r, timeout=20).read()
        return ""
    except urllib.error.HTTPError as h:
        metin = h.read().decode(errors="ignore")
        if h.code == 404 or "UNREGISTERED" in metin or ("INVALID_ARGUMENT" in metin and "token" in metin.lower()):
            return "sil"
        return f"{h.code} {metin[:160]}"


def expo_gonder(iletiler: list[dict]) -> list[str]:
    if not iletiler: return []
    r = urllib.request.Request("https://exp.host/--/api/v2/push/send", method="POST", data=json.dumps(iletiler).encode(),
                               headers={"Content-Type": "application/json", "Accept": "application/json"})
    try:
        sonuc = json.loads(urllib.request.urlopen(r, timeout=30).read()).get("data", [])
    except Exception as h:  # noqa: BLE001
        return [str(h)] * len(iletiler)
    return ["sil" if (s.get("details") or {}).get("error") == "DeviceNotRegistered" else ("" if s.get("status") == "ok" else s.get("message", "hata"))
            for s in sonuc]


def main() -> int:
    kuru = bool(os.environ.get("KURU"))
    simdi = dt.datetime.now(dt.timezone.utc).replace(microsecond=0)
    simdi_iso = simdi.isoformat().replace("+00:00", "Z")
    bugun = simdi.date().isoformat()
    durum = E.oku("sistem/push_durum")
    veri = json.loads(BULTEN.read_text(encoding="utf-8"))
    onayli = [k for k in E.sorgu("kazi_duyurulari", E.esit("durum", "onayli"))]
    if not durum:
        if not kuru:
            E.yaz("sistem/push_durum", {"son": simdi_iso, "kazi": [k["_id"] for k in onayli][-300:], "sd_gun": bugun, "sd_sayi": 0, "takip_gun": bugun})
        print("İlk çalışma: durum yazıldı, gönderim yok.")
        return 0
    son = durum.get("son") or simdi_iso
    gonderilen_kazi = set(durum.get("kazi") or [])
    sd_sayi = durum.get("sd_sayi", 0) if durum.get("sd_gun") == bugun else 0

    # olaylar: (kategori, tr_baslik, tr_metin, en_baslik, en_metin, url, tag)
    olaylar = []
    for r in veri["kayitlar"]:
        if r.get("oz") and (r.get("g") or "") > son:
            olaylar.append(("ozel", "Arkix Özel", baslik(r, False), "Arkix Special", baslik(r, True), f"./#k/{r['i']}", f"ozel-{r['i']}"))
    flash = [r for r in veri["kayitlar"] if r.get("flash") and r.get("k") == "Haber" and (r.get("g") or "") > son]
    if flash and sd_sayi < 2:
        r = max(flash, key=lambda x: x.get("ks", 0))
        ks = r.get("ks") or 0
        olaylar.append(("sondakika", "Son dakika" + (f" · {ks} kaynakta" if ks else ""), baslik(r, False),
                        "Breaking" + (f" · {ks} sources" if ks else ""), baslik(r, True), f"./#k/{r['i']}", "sondakika"))
        sd_sayi += 1
    yeni_kazi = [k for k in onayli if k["_id"] not in gonderilen_kazi][:2]
    for k in yeni_kazi:
        yer = " · ".join(x for x in (k.get("kazi"), k.get("il")) if x)
        olaylar.append(("kazi", "Kazı duyurusu" + (f" · {yer}" if yer else ""), k.get("baslik", ""),
                        "Excavation notice" + (f" · {yer}" if yer else ""), k.get("baslik", ""), "./#ozel/kazi", f"kazi-{k['_id']}"))
    sinir14 = (simdi.date() - dt.timedelta(days=14)).isoformat()
    onemliler = [d for d in veri.get("etkinlikler", []) if d.get("onemli") and (d.get("g") or "") > son and (d.get("yt") or d.get("t") or "") >= sinir14]
    for d in onemliler[:1]:
        yayin = d.get("du") == "yayin"
        olaylar.append(("onemli", "📚 Yayımlandı" if yayin else "📣 Önemli duyuru", d["b"], "📚 Published" if yayin else "📣 Important", d["b"],
                        "./#ozel", f"onemli-{d['i']}"))
    takip_zamani = durum.get("takip_gun") != bugun and simdi.hour >= 6
    try:
        hk = json.loads(HIKAYE.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        hk = None
    hk_olaylar, hk_durum = hikaye_olaylari(hk, durum, simdi)
    olaylar += hk_olaylar
    try:
        dz = json.loads(DIZILER.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        dz = None
    vd_olaylar, vd_gonderilen = video_olaylari(dz, durum, simdi)
    olaylar += vd_olaylar

    gonderilen_etk = set(durum.get("etk") or [])
    yeni_etk: set[str] = set()
    abonelikler = E.sorgu("bildirim_abonelik")
    print(f"Abonelik: {len(abonelikler)} · olay: {len(olaylar)} · takip turu: {takip_zamani}")
    sinir24 = (simdi - dt.timedelta(hours=24)).isoformat()
    takip_onbellek: dict[str, list] = {}
    sayac = {"gonderildi": 0, "silindi": 0, "hata": 0}
    expo_kuyruk: list[tuple[dict, dict]] = []

    def gonder(a: dict, b: str, m: str, url: str, tag: str):
        if kuru:
            print(f"[kuru] {a.get('platform')} {b}: {m[:60]}")
            return
        if a.get("platform") == "web":
            s = fcm_gonder(a["token"], {"baslik": b, "metin": m, "url": url, "tag": tag})
            sonuc(a, s)
        else:
            expo_kuyruk.append((a, {"to": a["token"], "title": b, "body": m, "data": {"url": url.replace("./#", "/")}, "sound": "default"}))

    def sonuc(a: dict, s: str):
        if s == "":
            sayac["gonderildi"] += 1
        elif s == "sil":
            sayac["silindi"] += 1
            E.sil(f"bildirim_abonelik/{a['_id']}")
        else:
            sayac["hata"] += 1
            print(f"Gönderilemedi ({a.get('platform')}): {s}")

    for a in abonelikler:
        kat = set(a.get("kategoriler") or [])
        en = a.get("dil") == "en"
        for (k, tb, tm, eb, em, url, tag) in olaylar:
            if k in kat or k == "onemli" or (k in YENI_KATEGORILER and kategori_acik(a, k)):   # önemli duyurular herkese
                gonder(a, eb if en else tb, em if en else tm, url, tag)
        if a.get("uid"):   # takip edilen etkinlik yaklaşıyor
            uid = a["uid"]
            if uid not in takip_onbellek:
                kul = E.oku(f"kullanicilar/{uid}") or {}
                takip_onbellek[uid] = (kul.get("kitaplik") or {}).get("takip") or []
            for e in takip_onbellek[uid]:
                if e.get("tur") != "etkinlik" or not e.get("t"):
                    continue
                try:
                    kalan = (dt.date.fromisoformat(e["t"][:10]) - simdi.date()).days
                except ValueError:
                    continue
                anahtar = f"{a['_id'][:12]}:{e.get('deger')}:{kalan}"
                if kalan in (7, 1, 0) and anahtar not in gonderilen_etk and simdi.hour >= 6:
                    ne = {7: ("Bir hafta kaldı", "One week to go"), 1: ("Yarın", "Tomorrow"), 0: ("Bugün", "Today")}[kalan]
                    gonder(a, "📅 " + (ne[1] if en else ne[0]), e.get("ad", ""), "./#takip", f"etk-{e.get('deger')}-{kalan}")
                    yeni_etk.add(anahtar)
        if takip_zamani and "takip" in kat and a.get("uid"):
            uid = a["uid"]
            if uid not in takip_onbellek:
                kul = E.oku(f"kullanicilar/{uid}") or {}
                takip_onbellek[uid] = (kul.get("kitaplik") or {}).get("takip") or []
            takip = takip_onbellek[uid]
            yeni = [r for r in veri["kayitlar"] if (r.get("g") or "") >= sinir24 and any(eslesir(r, t) for t in takip)] if takip else []
            if yeni:
                gonder(a, f"{len(yeni)} new for you" if en else f"Takip ettiklerinden {len(yeni)} yeni kayıt", baslik(yeni[0], en), "./#takip", "takip")

    for i in range(0, len(expo_kuyruk), 100):
        parca = expo_kuyruk[i:i + 100]
        for (a, _), s in zip(parca, expo_gonder([m for _, m in parca])):
            sonuc(a, s)

    if not kuru:
        E.yaz("sistem/push_durum", {"son": simdi_iso, "kazi": sorted(gonderilen_kazi | {k["_id"] for k in yeni_kazi})[-300:],
                                    "etk": sorted(gonderilen_etk | yeni_etk)[-2000:],
                                    "sd_gun": bugun, "sd_sayi": sd_sayi, "takip_gun": bugun if takip_zamani else durum.get("takip_gun", ""),
                                    "hikaye_gun": hk_durum.get("hikaye_gun", durum.get("hikaye_gun", "")),
                                    "dizi_gun": hk_durum.get("dizi_gun", durum.get("dizi_gun", "")),
                                    "video": vd_gonderilen[-200:]})
    print(f"Bitti: {sayac}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
