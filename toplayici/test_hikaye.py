"""hikaye.py testleri. Çalıştırma: cd mobil/toplayici && python3 -m unittest test_hikaye -v"""
from __future__ import annotations

import datetime as dt
import tempfile
import unittest
from pathlib import Path

import hikaye as H

UTC = dt.timezone.utc


def yaz_hikaye(kok: Path, kimlik: str, tur: str = "oren_yeri", yayin: str = "evet", alt: str = "gunluk",
               eksik: str = "", ek: str = "") -> Path:
    alanlar = {
        "kimlik": kimlik, "tur": tur, "bolge": "anadolu",
        "baslik_tr": f"{kimlik} başlık", "baslik_en": f"{kimlik} title",
        "ozet_tr": "Kısa özet.", "ozet_en": "Short summary.",
        "foto": '"Çeken, CC BY-SA 4.0, Wikimedia Commons"', "yayin": yayin,
    }
    alanlar.pop(eksik, None)
    ust = "\n".join(f"{a}: {v}" for a, v in alanlar.items())
    metin = (f"---\n{ust}\nkaynaklar:\n  - \"Kaynak, A. (2020). Bir. Dergi.\"\n  - \"Kaynak, B. (2021). İki.\"\n{ek}---\n"
             f"## tr\nTürkçe paragraf bir.\n\nTürkçe paragraf iki.\n## en\nEnglish paragraph.\n")
    yol = kok / alt / f"{kimlik}.md"
    yol.parent.mkdir(parents=True, exist_ok=True)
    yol.write_text(metin, encoding="utf-8")
    return yol


def yaz_dizi(kok: Path, dizi: str, toplam: int, onayli: int, baslangic: str, yayin: str = "evet", dizi_yayin: str = "") -> None:
    d = kok / "dizi" / dizi
    d.mkdir(parents=True, exist_ok=True)
    (d / "_dizi.md").write_text(
        f"---\nkimlik: {dizi}\nbaslik_tr: Dizi\nbaslik_en: Series\nozet_tr: Ö\nozet_en: S\n"
        f"toplam: {toplam}\nbaslangic: {baslangic}\n" + (f"yayin: {dizi_yayin}\n" if dizi_yayin else "") + "---\n", encoding="utf-8")
    for n in range(1, onayli + 1):
        yaz_hikaye(kok, f"{dizi}-{n:02d}", tur="donem", alt=f"dizi/{dizi}", yayin=yayin)


class Temel(unittest.TestCase):
    def setUp(self):
        self._g = tempfile.TemporaryDirectory()
        self.kok = Path(self._g.name)

    def tearDown(self):
        self._g.cleanup()


class GunTesti(unittest.TestCase):
    def test_tr_gunu_gece_yarisi(self):
        self.assertEqual(H.tr_gunu(dt.datetime(2026, 12, 19, 21, 30, tzinfo=UTC)), "2026-12-20")


class OkumaTesti(Temel):
    def test_onaysiz_atlanir(self):
        yaz_hikaye(self.kok, "a", yayin="hayir")
        gunluk, _ = H.onayli_hikayeler(self.kok, [])
        self.assertNotIn("a", gunluk)

    def test_eksik_alan_uyari(self):
        yol = yaz_hikaye(self.kok, "a", eksik="baslik_en")
        uyari: list[str] = []
        self.assertIsNone(H.hikaye_oku(yol, uyari))
        self.assertTrue(uyari)

    def test_kaynaklar_ve_govdeler(self):
        h = H.hikaye_oku(yaz_hikaye(self.kok, "a"), [])
        self.assertEqual(h["kaynaklar"], ["Kaynak, A. (2020). Bir. Dergi.", "Kaynak, B. (2021). İki."])
        self.assertIn("paragraf iki", h["govde"]["tr"])
        self.assertIn("English", h["govde"]["en"])
        self.assertNotIn("English", h["govde"]["tr"])


def _hikayeler(**turler) -> dict:
    out = {}
    for tur, adet in turler.items():
        for n in range(adet):
            out[f"{tur}-{n}"] = {"kimlik": f"{tur}-{n}", "tur": tur}
    return out


class TakvimTesti(unittest.TestCase):
    def test_tur_sirasi(self):
        t = H.takvim_kur([], _hikayeler(oren_yeri=2, donem=2, kisi=2), "2026-12-20", ileri=5)
        turler = [e["i"].rsplit("-", 1)[0] for e in t]
        self.assertEqual(turler, ["oren_yeri", "donem", "kisi", "oren_yeri", "donem", "kisi"])
        self.assertEqual(t[0]["g"], "2026-12-20")
        self.assertEqual(t[-1]["g"], "2026-12-25")

    def test_eski_takvim_degismez(self):
        hk = _hikayeler(oren_yeri=3, donem=3, kisi=3)
        eski = [{"g": "2026-12-17", "i": "kisi-2", "y": 0}, {"g": "2026-12-18", "i": "donem-1", "y": 0},
                {"g": "2026-12-19", "i": "oren_yeri-2", "y": 0}]
        t = H.takvim_kur(eski, hk, "2026-12-20", ileri=1)
        self.assertEqual(t[:3], eski)
        self.assertEqual([e["g"] for e in t[3:]], ["2026-12-20", "2026-12-21"])
        self.assertEqual(t[3]["i"], "donem-0")   # oren_yeri'nden sonra donem

    def test_tur_bitince_sonraki(self):
        t = H.takvim_kur([], _hikayeler(oren_yeri=2, kisi=2), "2026-12-20", ileri=2)
        self.assertEqual([e["i"] for e in t], ["oren_yeri-0", "kisi-0", "oren_yeri-1"])

    def test_stok_bitince_yeniden(self):
        t = H.takvim_kur([], _hikayeler(oren_yeri=1, donem=1), "2026-12-20", ileri=4)
        self.assertEqual(len(t), 5)
        self.assertEqual([e["y"] for e in t], [0, 0, 1, 1, 1])
        self.assertEqual(len({e["g"] for e in t}), 5)

    def test_yeniden_en_eski(self):
        hk = _hikayeler(oren_yeri=1, donem=1)
        eski = [{"g": "2026-12-18", "i": "donem-0", "y": 0}, {"g": "2026-12-19", "i": "oren_yeri-0", "y": 0}]
        t = H.takvim_kur(eski, hk, "2026-12-20", ileri=0)
        self.assertEqual(t[-1], {"g": "2026-12-20", "i": "donem-0", "y": 1})

    def test_hikaye_yoksa_bos(self):
        self.assertEqual(H.takvim_kur([], {}, "2026-12-20"), [])

    def test_stok(self):
        hk = _hikayeler(oren_yeri=12)
        self.assertEqual(H.stok([{"g": "2026-12-20", "i": "oren_yeri-0", "y": 0}], hk), 11)


class DiziTesti(Temel):
    def test_eksik_dizi_yayinlanmaz(self):
        yaz_dizi(self.kok, "d", toplam=3, onayli=2, baslangic="2026-12-01")
        uyari: list[str] = []
        veri = H.hikaye_json(None, self.kok, "2026-11-20", uyari)
        self.assertEqual(veri["diziler"], [])
        self.assertTrue(any("d" in u for u in uyari))

    def test_baslamis_dizi_bozuk_bolumle_kalir(self):
        yaz_dizi(self.kok, "d", toplam=3, onayli=3, baslangic="2026-12-01")
        (self.kok / "dizi" / "d" / "d-02.md").unlink()   # 2. bölüm sonradan bozuldu/silindi
        uyari: list[str] = []
        veri = H.hikaye_json(None, self.kok, "2026-12-16", uyari)
        dz = veri["diziler"][0]
        self.assertEqual(dz["bolumler"][0], {"n": 1, "i": "d-01", "g": "2026-12-01"})
        self.assertEqual(dz["bolumler"][1], {"n": 2, "g": "2026-12-08"})
        self.assertEqual(dz["bolumler"][2], {"n": 3, "i": "d-03", "g": "2026-12-15"})
        self.assertIn("d-03", veri["h"])
        self.assertTrue(any("d" in u for u in veri["uyarilar"]))

    def test_uyarilar_jsonda(self):
        yaz_hikaye(self.kok, "a", eksik="baslik_en")
        veri = H.hikaye_json(None, self.kok, "2026-12-20", [])
        self.assertTrue(veri["uyarilar"])

    def test_dizi_haftalik_acilis(self):
        yaz_dizi(self.kok, "d", toplam=3, onayli=3, baslangic="2026-12-01")
        veri = H.hikaye_json(None, self.kok, "2026-12-09", [])
        dz = veri["diziler"][0]
        self.assertEqual(dz["toplam"], 3)
        self.assertEqual(dz["bolumler"][0], {"n": 1, "i": "d-01", "g": "2026-12-01"})
        self.assertEqual(dz["bolumler"][1], {"n": 2, "i": "d-02", "g": "2026-12-08"})
        self.assertEqual(dz["bolumler"][2], {"n": 3, "g": "2026-12-15"})
        self.assertIn("d-02", veri["h"])
        self.assertNotIn("d-03", veri["h"])

    def test_durdurulan_dizi_yayinlanmaz(self):
        yaz_dizi(self.kok, "d", toplam=2, onayli=2, baslangic="2026-12-01", dizi_yayin="durdu")
        uyari: list[str] = []
        veri = H.hikaye_json(None, self.kok, "2026-12-09", uyari)
        self.assertEqual(veri["diziler"], [])
        self.assertNotIn("d-01", veri["h"])
        self.assertTrue(any("durduruldu" in u for u in veri["uyarilar"]))
        dz = H.onizleme_json(veri, self.kok, "2026-12-09")["diziler"][0]
        self.assertEqual(dz["durum"], "onizleme")


class JsonTesti(Temel):
    def test_json_ses_yokken(self):
        for i, tur in enumerate(["oren_yeri", "donem", "kisi"]):
            yaz_hikaye(self.kok, f"h{i}", tur=tur)
        veri = H.hikaye_json(None, self.kok, "2026-12-20", [])
        self.assertEqual(len(veri["h"]), 3)
        for h in veri["h"].values():
            self.assertNotIn("s", h)
            self.assertEqual(set(h["b"]), {"tr", "en"})
            self.assertIn("<p>", h["m"]["tr"])
        self.assertEqual(veri["takvim"][0]["g"], "2026-12-20")
        self.assertEqual(veri["stok"], 0)
        self.assertEqual(veri["stok_uyari"], 1)

    def test_eski_takvim_korunur(self):
        for i, tur in enumerate(["oren_yeri", "donem", "kisi"]):
            yaz_hikaye(self.kok, f"h{i}", tur=tur)
        ilk = H.hikaye_json(None, self.kok, "2026-12-20", [])
        sonra = H.hikaye_json(ilk, self.kok, "2026-12-21", [])
        self.assertEqual(sonra["takvim"][:len(ilk["takvim"])], ilk["takvim"])


class SesTesti(Temel):
    def _veri(self, ay=None, karakter=0):
        yaz_hikaye(self.kok, "h0")
        veri = H.hikaye_json(None, self.kok, "2026-12-20", [])
        veri["tts_ay"] = {"ay": ay or H.tr_gunu()[:7], "karakter": karakter}
        return veri

    def _sahte(self, bayt=b"x" * 48000):
        cagri = []

        def uret(metin, dil):
            cagri.append((metin, dil))
            return bayt
        return uret, cagri

    def test_anahtar_yoksa_ses_yok(self):
        import os
        eski = {k: os.environ.pop(k) for k in ("AZURE_TTS_ANAHTAR", "AZURE_TTS_BOLGE") if k in os.environ}
        try:
            self.assertIsNone(H.azure_ses("<speak/>"))
        finally:
            os.environ.update(eski)

    def test_uretilen_ses_yazilir(self):
        veri = self._veri()
        uret, cagri = self._sahte()
        klasor = self.kok / "ses"
        H.sesleri_uret(veri, None, klasor, uret)
        self.assertEqual(len(cagri), 2)
        h = veri["h"]["h0"]
        self.assertEqual(h["s"], {"tr": "veri/hikaye/h0-tr.mp3", "en": "veri/hikaye/h0-en.mp3"})
        self.assertTrue((klasor / "h0-tr.mp3").is_file())
        self.assertGreater(veri["tts_ay"]["karakter"], 0)

    def test_imza_ayniysa_uretmez(self):
        veri = self._veri()
        klasor = self.kok / "ses"
        H.sesleri_uret(veri, None, klasor, self._sahte()[0])
        yeni = self._veri()
        uret, cagri = self._sahte()
        H.sesleri_uret(yeni, veri, klasor, uret)
        self.assertEqual(cagri, [])
        self.assertEqual(yeni["h"]["h0"]["s"], veri["h"]["h0"]["s"])

    def test_aylik_sinir(self):
        veri = self._veri(karakter=449_990)
        uret, cagri = self._sahte()
        H.sesleri_uret(veri, None, self.kok / "ses", uret)
        self.assertEqual(cagri, [])
        self.assertNotIn("s", veri["h"]["h0"])

    def test_ay_degisince_sifir(self):
        veri = self._veri(ay="2000-01", karakter=449_990)
        H.sesleri_uret(veri, None, self.kok / "ses", self._sahte()[0])
        self.assertEqual(veri["tts_ay"]["ay"], H.tr_gunu()[:7])
        self.assertIn("s", veri["h"]["h0"])
        self.assertLess(veri["tts_ay"]["karakter"], 10_000)

    def test_uretim_hatasi_ses_yok(self):
        veri = self._veri()
        H.sesleri_uret(veri, None, self.kok / "ses", lambda m, d: None)
        self.assertNotIn("s", veri["h"]["h0"])

    def test_calisma_basina_sinir(self):
        for i in range(1, 4):
            yaz_hikaye(self.kok, f"h{i}")
        veri = H.hikaye_json(None, self.kok, "2026-12-20", [])
        uret, cagri = self._sahte()
        H.sesleri_uret(veri, None, self.kok / "ses", uret, en_cok=3)
        self.assertEqual(len(cagri), 3)

    def test_azure_yoksa_edge(self):
        import os
        eski = {k: os.environ.pop(k) for k in ("AZURE_TTS_ANAHTAR", "AZURE_TTS_BOLGE") if k in os.environ}
        asil = H.edge_ses
        try:
            H.edge_ses = lambda metin, dil: b"edge:" + dil.encode()
            self.assertEqual(H.ses_uret("Merhaba.", "tr"), b"edge:tr")
        finally:
            H.edge_ses = asil
            os.environ.update(eski)

    def test_edge_yeniden_dener(self):
        cagri = []

        def bir_kez(metin, dil):
            cagri.append(1)
            if len(cagri) < 3:
                raise RuntimeError("NoAudioReceived")
            return b"x" * 2000
        asil, bekle = H._edge_bir_kez, H.EDGE_BEKLE
        try:
            H._edge_bir_kez, H.EDGE_BEKLE = bir_kez, 0
            self.assertEqual(H.edge_ses("Metin.", "en"), b"x" * 2000)
            self.assertEqual(len(cagri), 3)
            cagri.clear()
            H._edge_bir_kez = lambda m, d: (cagri.append(1), (_ for _ in ()).throw(RuntimeError("x")))
            self.assertIsNone(H.edge_ses("Metin.", "en"))
            self.assertEqual(len(cagri), H.EDGE_DENEME)
        finally:
            H._edge_bir_kez, H.EDGE_BEKLE = asil, bekle

    def test_edge_metni_temiz(self):
        self.assertEqual(H.edge_metni("Başlık\n\n**Kalın** ve *eğik*  metin."), "Başlık\n\nKalın ve eğik metin.")

    def test_sure(self):
        veri = self._veri()
        H.sesleri_uret(veri, None, self.kok / "ses", self._sahte()[0])
        self.assertEqual(veri["h"]["h0"]["sn"], {"tr": 8, "en": 8})

    def test_ssml_kacis(self):
        from xml.dom import minidom
        s = H.ssml("Çatal & Höyük <\n\nİkinci **paragraf**.", "tr")
        self.assertIn("&amp;", s)
        self.assertIn("&lt;", s)
        self.assertNotIn("**", s)
        self.assertIn("tr-TR-EmelNeural", s)
        minidom.parseString(s)


class BildirimTesti(unittest.TestCase):
    HK = {"takvim": [{"g": "2026-12-20", "i": "a", "y": 0}],
          "h": {"a": {"b": {"tr": "Göbeklitepe", "en": "Gobekli Tepe"}}, "d-02": {"b": {"tr": "Bölüm iki", "en": "Episode two"}}},
          "diziler": [{"i": "d", "b": {"tr": "Dizi", "en": "Series"},
                       "bolumler": [{"n": 1, "i": "d-01", "g": "2026-12-13"}, {"n": 2, "i": "d-02", "g": "2026-12-20"}]}]}
    SABAH = dt.datetime(2026, 12, 20, 5, 30, tzinfo=UTC)   # 08.30 TR

    def setUp(self):
        import bildirim_gonder as B
        self.B = B

    def test_kategori_acik_eski_abone(self):
        self.assertTrue(self.B.kategori_acik({"kategoriler": ["ozel"]}, "hikaye"))
        self.assertTrue(self.B.kategori_acik({"kategoriler": ["ozel"]}, "dizi"))
        self.assertFalse(self.B.kategori_acik({"kategoriler": ["ozel"]}, "kazi"))

    def test_kategori_acik_yeni_abone(self):
        self.assertFalse(self.B.kategori_acik({"ks": 2, "kategoriler": ["ozel"]}, "hikaye"))
        self.assertTrue(self.B.kategori_acik({"ks": 2, "kategoriler": ["hikaye"]}, "hikaye"))

    def test_hikaye_sabah_bir_kez(self):
        olaylar, durum = self.B.hikaye_olaylari(self.HK, {}, self.SABAH)
        self.assertEqual([o[0] for o in olaylar], ["hikaye", "dizi"])
        self.assertEqual(olaylar[0][2], "Göbeklitepe")
        self.assertEqual(olaylar[0][4], "Gobekli Tepe")
        self.assertEqual(olaylar[0][5], "./#dinle/a")
        self.assertEqual(olaylar[1][5], "./#dinle/d-02")
        self.assertEqual(durum, {"hikaye_gun": "2026-12-20", "dizi_gun": "2026-12-20"})
        self.assertEqual(self.B.hikaye_olaylari(self.HK, durum, self.SABAH)[0], [])

    def test_hikaye_sabah_once_yok(self):
        erken = dt.datetime(2026, 12, 20, 4, 30, tzinfo=UTC)   # 07.30 TR
        self.assertEqual(self.B.hikaye_olaylari(self.HK, {}, erken)[0], [])

    def test_hikaye_verisi_yoksa_bos(self):
        self.assertEqual(self.B.hikaye_olaylari(None, {}, self.SABAH), ([], {}))


if __name__ == "__main__":
    unittest.main()


class OnizlemeTesti(Temel):
    def test_onizleme_kullaniciya_gitmez(self):
        yaz_hikaye(self.kok, "a")
        yaz_hikaye(self.kok, "b", yayin="onizleme")
        yaz_dizi(self.kok, "d", toplam=2, onayli=2, baslangic="2026-12-01", yayin="onizleme")
        veri = H.hikaye_json(None, self.kok, "2026-12-09", [])
        self.assertNotIn("b", {e["i"] for e in veri["takvim"]})
        self.assertNotIn("b", veri["h"])
        self.assertEqual(veri["diziler"], [])

    def test_onizleme_json_hepsini_gosterir(self):
        yaz_hikaye(self.kok, "a")
        yaz_hikaye(self.kok, "b", yayin="onizleme")
        yaz_hikaye(self.kok, "c", yayin="hayir")
        yaz_dizi(self.kok, "d", toplam=2, onayli=2, baslangic="2026-12-10", yayin="onizleme")
        veri = H.hikaye_json(None, self.kok, "2026-12-09", [])
        oz = H.onizleme_json(veri, self.kok, "2026-12-09")
        durum = {g["i"]: g["durum"] for g in oz["gunluk"]}
        self.assertEqual(durum, {"a": "yayinda", "b": "onizleme"})
        a = next(g for g in oz["gunluk"] if g["i"] == "a")
        self.assertEqual(a["g"], "2026-12-09")
        self.assertIn("Türkçe paragraf", a["m"]["tr"])
        dz = oz["diziler"][0]
        self.assertEqual(dz["durum"], "onizleme")
        self.assertEqual([(b["n"], b["g"], b["durum"]) for b in dz["bolumler"]],
                         [(1, "2026-12-10", "onizleme"), (2, "2026-12-17", "onizleme")])
        self.assertIn("Türkçe paragraf", dz["bolumler"][1]["m"]["tr"])

    def test_onizleme_yayindaki_dizi(self):
        yaz_dizi(self.kok, "d", toplam=2, onayli=2, baslangic="2026-12-01")
        veri = H.hikaye_json(None, self.kok, "2026-12-03", [])
        dz = H.onizleme_json(veri, self.kok, "2026-12-03")["diziler"][0]
        self.assertEqual(dz["durum"], "yayinda")
        self.assertEqual([b["durum"] for b in dz["bolumler"]], ["acik", "bekliyor"])
