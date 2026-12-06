// Ören Yeri Defteri web saf yardımcıları. Çalıştırma: node --test mobil/test/defter.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";

const kod = readFileSync(new URL("../docs/defter.js", import.meta.url), "utf8");
const ctx = vm.createContext({ Math });
vm.runInContext(kod + "\n;globalThis.__ = { mesafeKm, enYakinAlan, defterBirlestir, defterSayac, dfKisa };", ctx);
const { mesafeKm, enYakinAlan, defterBirlestir, defterSayac } = ctx.__;
const alanlar = JSON.parse(readFileSync(new URL("../docs/defter/alanlar.json", import.meta.url), "utf8")).alanlar;
const j = x => JSON.parse(JSON.stringify(x));

test("mesafe: Efes – Göbeklitepe yaklaşık 1050 km", () => {
  const km = mesafeKm([37.9395, 27.3417], [37.2231, 38.9225]);
  assert.ok(km > 1000 && km < 1060, String(km));
  assert.equal(mesafeKm([1, 1], [1, 1]), 0);
});

test("en yakın alan ve yarıçap", () => {
  const e = enYakinAlan(alanlar, [37.9410, 27.3400]);
  assert.equal(e.alan.i, "efes"); assert.equal(e.yakin, true);
  const u = enYakinAlan(alanlar, [39.92, 32.85]);   // Ankara merkez
  assert.equal(u.yakin, false);
});

test("liste: kimlikler tekil, koordinat geçerli", () => {
  assert.equal(new Set(alanlar.map(a => a.i)).size, alanlar.length);
  for (const a of alanlar) {
    assert.ok(Math.abs(a.k[0]) <= 90 && Math.abs(a.k[1]) <= 180, a.i);
    assert.ok(a.ad.tr && a.ad.en && a.yer.tr && a.yer.en && a.d.tr && a.d.en, a.i);
  }
});

test("birleştirme: son değişiklik kazanır, altın ve en erken gün korunur", () => {
  const a = { efes: { g: "2026-05-01", t: 10 }, troya: { g: "2026-01-01", t: 5 } };
  const b = { efes: { g: "2026-12-06", a: 1, t: 20 }, troya: { s: 1, t: 9 }, ani: { g: "2025-08-01", t: 3 } };
  const o = j(defterBirlestir(a, b));
  assert.deepEqual(o.efes, { g: "2026-05-01", a: 1, t: 20 });
  assert.deepEqual(o.troya, { s: 1, t: 9 });
  assert.deepEqual(o.ani, { g: "2025-08-01", t: 3 });
  // silindikten sonra yeniden eklenen kayıt eski altını taşımaz
  const c = j(defterBirlestir({ efes: { g: "2026-12-07", t: 40 } }, { efes: { s: 1, t: 30 } }));
  assert.deepEqual(c.efes, { g: "2026-12-07", t: 40 });
  assert.deepEqual(j(defterBirlestir(null, undefined)), {});
});

test("sayaç silinenleri ve listede olmayanları saymaz", () => {
  const s = defterSayac({ efes: { g: "x", a: 1 }, troya: { s: 1 }, yok: { g: "x" } }, alanlar);
  assert.equal(s.gidilen, 1); assert.equal(s.altin, 1); assert.equal(s.toplam, alanlar.length);
});
