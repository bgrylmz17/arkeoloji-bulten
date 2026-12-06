"""Arkix Hikâyeler — günlük sesli/yazılı arkeoloji hikâyeleri ve haftalık diziler.

Kaynak: docs/hikaye/gunluk/<kimlik>.md ve docs/hikaye/dizi/<dizi>/{_dizi.md, NN-*.md}
(biçim ve yazım kuralları: docs/hikaye/_ornek.md). Yalnız 'yayin: evet' olanlar okunur; taslaklar
public repoya hiç girmez (Arkeoloji Bülteni/hikaye-taslak/, yerelde).

Çıktı docs/veri/hikaye.json (alanlar HIKAYELER-TASARIM.md ve planda):
  takvim   [{g: gün, i: kimlik, y: 0|1 (yeniden)}] — bir kez atanan gün değişmez; gün = Türkiye takvim günü
  h        {kimlik: {t, bo, b, o, m, kay, gv, foto, s?, sn?, imza?}}
  diziler  [{i, b, o, gv, foto, toplam, bolumler: [{n, i, g} | {n, g}]}] — bölüm n, baslangic + 7·(n−1) günü açılır
  stok, stok_uyari, tts_ay
"""
from __future__ import annotations

import asyncio
import datetime as dt
import hashlib
import html
import os
import re
import time
import urllib.request
from pathlib import Path
from xml.sax.saxutils import escape
from zoneinfo import ZoneInfo

import topla

TR = ZoneInfo("Europe/Istanbul")
TUR_SIRASI = ["oren_yeri", "donem", "kisi"]
ILERI_GUN = 7          # bildirimler için takvim birkaç gün önceden kurulur
STOK_ESIGI = 14
ZORUNLU = ("kimlik", "tur", "baslik_tr", "baslik_en")
KIMLIK = re.compile(r"^[a-z0-9][a-z0-9-]*$")


def tr_gunu(an: dt.datetime | None = None) -> str:
    an = an or dt.datetime.now(dt.timezone.utc)
    return an.astimezone(TR).date().isoformat()


def gun_ekle(gun: str, n: int) -> str:
    return (dt.date.fromisoformat(gun) + dt.timedelta(days=n)).isoformat()


def _tirnaksiz(v: str) -> str:
    v = v.strip()
    if len(v) >= 2 and v[0] == v[-1] and v[0] in "\"'":
        v = v[1:-1]
    return v


def _ayristir(metin: str) -> tuple[dict, str]:
    """Ön bilgi ('anahtar: değer', 'kaynaklar:' altında '  - "…"' listesi) ve kalan gövde."""
    if not metin.startswith("---"):
        return {}, metin
    _, ust, govde = (metin.split("---", 2) + ["", ""])[:3]
    bilgi: dict = {}
    liste = None
    for satir in ust.splitlines():
        if liste is not None and satir.lstrip().startswith("- "):
            bilgi[liste].append(_tirnaksiz(satir.lstrip()[2:]))
            continue
        liste = None
        if ":" not in satir or satir.lstrip().startswith("#"):
            continue
        a, v = satir.split(":", 1)
        a = a.strip().lower()
        v = v.split(" #", 1)[0].strip()
        if not v:
            bilgi[a] = []
            liste = a
        else:
            bilgi[a] = _tirnaksiz(v)
    return bilgi, govde


def _govdeler(govde: str) -> dict[str, str]:
    """'## tr' ve '## en' başlıkları arasındaki metinler."""
    out: dict[str, str] = {}
    parcalar = re.split(r"^##\s*(tr|en)\s*$", govde, flags=re.M | re.I)
    for i in range(1, len(parcalar) - 1, 2):
        out[parcalar[i].lower()] = parcalar[i + 1].strip()
    return out


def hikaye_oku(yol: Path, uyari: list[str], kabul: tuple[str, ...] = ("evet",)) -> dict | None:
    """kabul: okunacak 'yayin' değerleri. Kullanıcıya yalnız 'evet'; yönetim önizlemesi 'onizleme'yi de okur."""
    try:
        bilgi, govde = _ayristir(yol.read_text(encoding="utf-8"))
    except OSError as e:
        uyari.append(f"{yol.name}: okunamadı ({e})")
        return None
    yayin = str(bilgi.get("yayin", "")).lower()
    if yayin not in kabul:
        return None
    eksik = [a for a in ZORUNLU if not bilgi.get(a)]
    govdeler = _govdeler(govde)
    eksik += [f"## {d}" for d in ("tr", "en") if not govdeler.get(d)]
    if bilgi.get("gorsel") and not bilgi.get("foto"):
        eksik.append("foto (görsel künyesi)")
    if eksik:
        uyari.append(f"{yol.name}: eksik alan: {', '.join(eksik)}")
        return None
    if not KIMLIK.match(bilgi["kimlik"]):
        uyari.append(f"{yol.name}: kimlik yalnız küçük harf, rakam ve tire olmalı")
        return None
    if bilgi["tur"] not in TUR_SIRASI:
        uyari.append(f"{yol.name}: tur {TUR_SIRASI} içinden olmalı")
        return None
    kay = bilgi.get("kaynaklar")
    return {
        "kimlik": bilgi["kimlik"], "tur": bilgi["tur"], "bolge": bilgi.get("bolge") or "dunya",
        "baslik": {"tr": bilgi["baslik_tr"], "en": bilgi["baslik_en"]},
        "ozet": {"tr": bilgi.get("ozet_tr", ""), "en": bilgi.get("ozet_en", "")},
        "gorsel": bilgi.get("gorsel", ""), "foto": bilgi.get("foto", ""),
        "kaynaklar": kay if isinstance(kay, list) else [],
        "govde": govdeler, "yayin": yayin,
    }


def _md_dosyalari(klasor: Path) -> list[Path]:
    if not klasor.is_dir():
        return []
    return sorted(p for p in klasor.glob("*.md") if not p.name.startswith(("_", ".")))


def onayli_hikayeler(kok: Path, uyari: list[str], kabul: tuple[str, ...] = ("evet",)) -> tuple[dict[str, dict], list[dict]]:
    gunluk: dict[str, dict] = {}
    for yol in _md_dosyalari(kok / "gunluk"):
        h = hikaye_oku(yol, uyari, kabul)
        if h:
            gunluk[h["kimlik"]] = h
    diziler: list[dict] = []
    dizi_kok = kok / "dizi"
    for d in sorted(dizi_kok.iterdir()) if dizi_kok.is_dir() else []:
        if not d.is_dir() or d.name.startswith((".", "_")):
            continue
        try:
            bilgi, _ = _ayristir((d / "_dizi.md").read_text(encoding="utf-8"))
        except OSError:
            uyari.append(f"dizi {d.name}: _dizi.md yok")
            continue
        bolumler = [h for h in (hikaye_oku(y, uyari, kabul) for y in _md_dosyalari(d)) if h]
        diziler.append({"kimlik": bilgi.get("kimlik") or d.name, "bilgi": bilgi, "bolumler": bolumler})
    return gunluk, diziler


def _sonraki_tur(tur: str | None) -> str:
    if tur not in TUR_SIRASI:
        return TUR_SIRASI[0]
    return TUR_SIRASI[(TUR_SIRASI.index(tur) + 1) % len(TUR_SIRASI)]


def takvim_kur(eski: list[dict], hikayeler: dict, bugun: str, ileri: int = ILERI_GUN) -> list[dict]:
    takvim = [dict(e) for e in eski]
    if not hikayeler:
        return takvim
    son_gosterim = {e["i"]: e["g"] for e in takvim}
    son_tur = next((hikayeler[e["i"]]["tur"] for e in reversed(takvim) if e["i"] in hikayeler), None)
    gun = gun_ekle(takvim[-1]["g"], 1) if takvim else bugun
    bitis = gun_ekle(bugun, ileri)
    sirali = sorted(hikayeler)
    while gun <= bitis:
        istenen = _sonraki_tur(son_tur)
        secim, yeniden = None, 0
        for k in range(len(TUR_SIRASI)):
            tur = TUR_SIRASI[(TUR_SIRASI.index(istenen) + k) % len(TUR_SIRASI)]
            secim = next((i for i in sirali if hikayeler[i]["tur"] == tur and i not in son_gosterim), None)
            if secim:
                break
        if not secim:   # stok bitti: en uzun süredir gösterilmeyen yeniden
            secim, yeniden = min(sirali, key=lambda i: (son_gosterim.get(i, ""), i)), 1
        takvim.append({"g": gun, "i": secim, "y": yeniden})
        son_gosterim[secim] = gun
        son_tur = hikayeler[secim]["tur"]
        gun = gun_ekle(gun, 1)
    return takvim


def stok(takvim: list[dict], hikayeler: dict) -> int:
    kullanilan = {e["i"] for e in takvim}
    return sum(1 for i in hikayeler if i not in kullanilan)


def _gorsel_yolu(ad: str) -> str:
    return f"hikaye/gorsel/{ad}" if ad and "/" not in ad else ""


def _cikti(h: dict, uyari: list[str]) -> dict:
    return {
        "t": h["tur"], "bo": h["bolge"], "b": h["baslik"], "o": h["ozet"],
        "m": {d: topla.md_html(h["govde"][d], uyari) for d in ("tr", "en")},
        "kay": h["kaynaklar"], "gv": _gorsel_yolu(h["gorsel"]), "foto": h["foto"],
    }


def diziler_kur(diziler: list[dict], bugun: str, uyari: list[str]) -> tuple[list[dict], dict[str, dict]]:
    """Yayına hazır diziler ve açılmış bölümlerin içerikleri (kimlik → kaynak hikâye)."""
    out, acik = [], {}
    for d in diziler:
        b = d["bilgi"]
        if str(b.get("yayin") or "evet").strip() != "evet":
            # _dizi.md › yayin: durdu → dizi kullanıcıya hiç gitmez (sekme gizlenir, bildirim yok).
            # Yeniden açarken baslangic'i yeni güne çek; yoksa aradaki haftaların bölümleri birden açılır.
            uyari.append(f"dizi {d['kimlik']}: durduruldu (yayin: {b.get('yayin')})")
            continue
        try:
            toplam = int(b.get("toplam") or 0)
            baslangic = dt.date.fromisoformat(str(b.get("baslangic"))).isoformat()
        except ValueError:
            uyari.append(f"dizi {d['kimlik']}: toplam ya da baslangic (AAAA-AA-GG) hatalı")
            continue
        numarali: dict[int, dict] = {}
        for h in d["bolumler"]:
            m = re.search(r"-(\d+)$", h["kimlik"])
            if m and 1 <= int(m.group(1)) <= toplam:
                numarali[int(m.group(1))] = h
            else:
                uyari.append(f"dizi {d['kimlik']}: bölüm kimliği '<dizi>-NN' (1–{toplam}) olmalı: {h['kimlik']}")
        eksik = [n for n in range(1, toplam + 1) if n not in numarali]
        if toplam < 1 or (eksik and (baslangic > bugun or not numarali)):
            # henüz başlamamış dizi: bütün bölümler onaylı olmadan yayımlanmaz
            uyari.append(f"dizi {d['kimlik']}: {len(numarali)}/{toplam} bölüm onaylı; dizi yayımlanmadı")
            continue
        if eksik:
            # başlamış dizi kalkmaz (dinleyenler ortada kalmasın); eksik bölüm boş görünür
            uyari.append(f"dizi {d['kimlik']}: yayındaki dizide eksik/bozuk bölüm: {', '.join(map(str, eksik))}")
        bolumler = []
        for n in range(1, toplam + 1):
            g = gun_ekle(baslangic, 7 * (n - 1))
            h = numarali.get(n)
            if h and g <= bugun:
                bolumler.append({"n": n, "i": h["kimlik"], "g": g})
                acik[h["kimlik"]] = h
            else:
                bolumler.append({"n": n, "g": g})
        out.append({
            "i": d["kimlik"], "b": {"tr": b.get("baslik_tr", ""), "en": b.get("baslik_en", "")},
            "o": {"tr": b.get("ozet_tr", ""), "en": b.get("ozet_en", "")},
            "gv": _gorsel_yolu(b.get("gorsel", "")), "foto": b.get("foto", ""), "toplam": toplam, "bolumler": bolumler,
        })
    return out, acik


def hikaye_json(eski: dict | None, kok: Path, bugun: str, uyari: list[str]) -> dict:
    eski = eski or {}
    gunluk, ham_diziler = onayli_hikayeler(kok, uyari)
    takvim = takvim_kur(eski.get("takvim") or [], gunluk, bugun)
    diziler, acik_bolumler = diziler_kur(ham_diziler, bugun, uyari)
    gosterilen = {e["i"] for e in takvim}
    h = {i: _cikti(x, uyari) for i, x in gunluk.items() if i in gosterilen}
    h.update({i: _cikti(x, uyari) for i, x in acik_bolumler.items()})
    kalan = stok(takvim, gunluk)
    return {
        "uretim": topla.simdi(), "takvim": takvim, "h": h, "diziler": diziler,
        "stok": kalan, "stok_uyari": 1 if kalan < STOK_ESIGI else 0,
        "tts_ay": eski.get("tts_ay") or {"ay": bugun[:7], "karakter": 0},
        "uyarilar": list(uyari),   # Atölye ve #yonetim gösterir
    }


def onizleme_json(veri: dict, kok: Path, bugun: str) -> dict:
    """Yönetim paneli önizlemesi (veri/hikaye-onizleme.json): 'evet' ve 'onizleme' hikâyelerin tamamı, durumlarıyla.
    gunluk durum: yayinda (günü geldi) | planli (takvimde, ileri gün) | stokta | onizleme.
    Dizi durum: yayinda | onizleme; bölüm durum: acik | bekliyor | onizleme | eksik."""
    uyari: list[str] = []
    gunluk, diziler = onayli_hikayeler(kok, uyari, ("evet", "onizleme"))
    gun: dict[str, str] = {}
    for e in veri.get("takvim") or []:
        gun.setdefault(e["i"], e["g"])
    gl = []
    for i, h in gunluk.items():
        g = gun.get(i, "")
        durum = "onizleme" if h["yayin"] == "onizleme" else ("yayinda" if g and g <= bugun else "planli" if g else "stokta")
        gl.append({"i": i, "durum": durum, "g": g, **_cikti(h, uyari)})
    sira = {"yayinda": 0, "planli": 1, "stokta": 2, "onizleme": 3}
    gl.sort(key=lambda x: (sira[x["durum"]], x["g"] or "9", x["b"]["tr"]))
    yayinda = {d["i"] for d in veri.get("diziler") or []}
    dl = []
    for d in diziler:
        b = d["bilgi"]
        try:
            toplam = int(b.get("toplam") or 0)
            baslangic = dt.date.fromisoformat(str(b.get("baslangic"))).isoformat()
        except ValueError:
            continue
        numarali = {}
        for h in d["bolumler"]:
            m = re.search(r"-(\d+)$", h["kimlik"])
            if m:
                numarali[int(m.group(1))] = h
        dy = "yayinda" if d["kimlik"] in yayinda else "onizleme"
        bolumler = []
        for n in range(1, toplam + 1):
            g, h = gun_ekle(baslangic, 7 * (n - 1)), numarali.get(n)
            if not h:
                bolumler.append({"n": n, "g": g, "durum": "eksik"})
                continue
            durum = "onizleme" if h["yayin"] == "onizleme" else ("acik" if dy == "yayinda" and g <= bugun else "bekliyor")
            bolumler.append({"n": n, "g": g, "i": h["kimlik"], "durum": durum, **_cikti(h, uyari)})
        dl.append({"i": d["kimlik"], "durum": dy, "baslangic": baslangic, "toplam": toplam,
                   "b": {"tr": b.get("baslik_tr", ""), "en": b.get("baslik_en", "")},
                   "o": {"tr": b.get("ozet_tr", ""), "en": b.get("ozet_en", "")},
                   "gv": _gorsel_yolu(b.get("gorsel", "")), "foto": b.get("foto", ""), "bolumler": bolumler})
    return {"uretim": veri.get("uretim"), "bugun": bugun, "gunluk": gl, "diziler": dl}


# ---------------------------------------------------------------- ses (Microsoft Neural sesleri)
# Varsayılan edge-tts (anahtarsız; iş akışı kurar). GitHub secret AZURE_TTS_ANAHTAR + AZURE_TTS_BOLGE varsa Azure.
# İkisi de olmazsa ya da hata olursa ses üretilmez; uygulama metni cihazın sesiyle okur. AYLIK_SINIR'da durulur.
SESLER = {"tr": "tr-TR-EmelNeural", "en": "en-US-AndrewNeural"}
DIL_KODU = {"tr": "tr-TR", "en": "en-US"}
AYLIK_SINIR = 450_000
BIT_HIZI = 48_000      # audio-24khz-48kbitrate-mono-mp3
SES_YOLU = "veri/hikaye"
CALISMA_BASINA = 12    # yavaş denemelerde dosya başı ~1 dk; iş akışı 30 dk sınırı. Kalanı sonraki çalışmada


def okunur_metin(baslik: str, govde_html: str) -> str:
    """Başlık + gövde; HTML etiketsiz, paragraflar boş satırla ayrık."""
    metin = re.sub(r"</(p|h3|li|blockquote)>", "\n\n", govde_html)
    metin = html.unescape(re.sub(r"<[^>]+>", "", metin))
    paragraflar = [re.sub(r"\s+", " ", p).strip() for p in metin.split("\n\n")]
    return "\n\n".join([baslik.strip()] + [p for p in paragraflar if p])


def ssml(metin: str, dil: str) -> str:
    temiz = re.sub(r"\*\*|__|(?<!\w)\*|\*(?!\w)", "", metin)
    parcalar = [escape(re.sub(r"\s+", " ", p).strip()) for p in re.split(r"\n\s*\n", temiz) if p.strip()]
    ic = '<break time="700ms"/>'.join(parcalar)
    return (f'<speak version="1.0" xmlns="http://www.w3.org/2001/10/synthesis" xml:lang="{DIL_KODU[dil]}">'
            f'<voice name="{SESLER[dil]}">{ic}</voice></speak>')


def azure_ses(ssml_metni: str) -> bytes | None:
    anahtar, bolge = os.environ.get("AZURE_TTS_ANAHTAR", ""), os.environ.get("AZURE_TTS_BOLGE", "")
    if not anahtar or not bolge or not re.fullmatch(r"[a-z0-9]+", bolge):
        return None
    istek = urllib.request.Request(
        f"https://{bolge}.tts.speech.microsoft.com/cognitiveservices/v1", data=ssml_metni.encode("utf-8"), method="POST",
        headers={"Ocp-Apim-Subscription-Key": anahtar, "Content-Type": "application/ssml+xml",
                 "X-Microsoft-OutputFormat": "audio-24khz-48kbitrate-mono-mp3", "User-Agent": "arkix-toplayici"})
    try:
        with urllib.request.urlopen(istek, timeout=60) as y:
            veri = y.read()
        return veri or None
    except Exception as e:   # ağ, 4xx/5xx: ses yok, metin cihaz sesiyle okunur
        print(f"Azure ses üretilemedi: {type(e).__name__}", flush=True)
        return None


def edge_metni(metin: str) -> str:
    """edge-tts SSML almaz: düz metin, işaretsiz, paragraflar boş satırla ayrık."""
    temiz = re.sub(r"\*\*|__|(?<!\w)\*|\*(?!\w)", "", metin)
    return "\n\n".join(re.sub(r"\s+", " ", p).strip() for p in re.split(r"\n\s*\n", temiz) if p.strip())


EDGE_DENEME = 4      # servis ara sıra boş döner (NoAudioReceived); yeniden denenir
EDGE_BEKLE = 3       # saniye; her denemede artar


def _edge_bir_kez(metin: str, dil: str) -> bytes:
    import edge_tts

    async def al() -> bytes:
        veri = bytearray()
        async for p in edge_tts.Communicate(edge_metni(metin), SESLER[dil]).stream():
            if p["type"] == "audio":
                veri += p["data"]
        return bytes(veri)
    veri = asyncio.run(asyncio.wait_for(al(), 180))
    if len(veri) < 1000:
        raise RuntimeError("boş ses")
    return veri


def edge_ses(metin: str, dil: str) -> bytes | None:
    try:
        import edge_tts  # noqa: F401
    except ImportError:
        print("edge-tts kurulu değil; hikâye sesi üretilmedi.", flush=True)
        return None
    for deneme in range(EDGE_DENEME):
        try:
            return _edge_bir_kez(metin, dil)
        except Exception as e:   # ağ, servis değişikliği: ses yok, metin cihaz sesiyle okunur
            hata = e
            time.sleep(EDGE_BEKLE * (deneme + 1))
    print(f"edge-tts ses üretilemedi: {type(hata).__name__}", flush=True)
    return None


def ses_uret(metin: str, dil: str) -> bytes | None:
    if os.environ.get("AZURE_TTS_ANAHTAR") and os.environ.get("AZURE_TTS_BOLGE"):
        return azure_ses(ssml(metin, dil))
    return edge_ses(metin, dil)


def sesleri_uret(veri: dict, eski: dict | None, ses_klasoru: Path, uret=None, en_cok: int = CALISMA_BASINA) -> None:
    """uret(metin, dil) -> mp3 baytları ya da None. en_cok: bir çalışmada üretilecek en çok dosya (iş akışı süresi)."""
    uret = uret or ses_uret
    yeni = 0
    eski_h = (eski or {}).get("h") or {}
    ay = tr_gunu()[:7]
    sayac = veri.get("tts_ay") or {}
    if sayac.get("ay") != ay:
        sayac = {"ay": ay, "karakter": 0}
    for kimlik, h in veri["h"].items():
        for dil in ("tr", "en"):
            metin = okunur_metin(h["b"][dil], h["m"][dil])
            imza = hashlib.sha256((SESLER[dil] + metin).encode("utf-8")).hexdigest()[:16]
            dosya = ses_klasoru / f"{kimlik}-{dil}.mp3"
            onceki = eski_h.get(kimlik) or {}
            if (onceki.get("imza") or {}).get(dil) == imza and dosya.is_file() and (onceki.get("s") or {}).get(dil):
                bayt_sayisi = dosya.stat().st_size
            else:
                if sayac["karakter"] + len(metin) > AYLIK_SINIR or yeni >= en_cok:
                    continue
                yeni += 1
                bayt = uret(metin, dil)
                if not bayt:
                    continue
                sayac["karakter"] += len(metin)
                ses_klasoru.mkdir(parents=True, exist_ok=True)
                gecici = dosya.with_suffix(".tmp")
                gecici.write_bytes(bayt)
                os.replace(gecici, dosya)
                bayt_sayisi = len(bayt)
            h.setdefault("s", {})[dil] = f"{SES_YOLU}/{dosya.name}"
            h.setdefault("sn", {})[dil] = round(bayt_sayisi * 8 / BIT_HIZI)
            h.setdefault("imza", {})[dil] = imza
    veri["tts_ay"] = sayac
