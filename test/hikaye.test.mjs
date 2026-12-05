// Arkix Hikâyeler web saf yardımcıları. Çalıştırma: node --test mobil/test/hikaye.test.mjs
// hikaye.js tarayıcı betiğidir; yalnız tanımlar yüklenir (yükleme anında DOM'a dokunmaz).
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";

const kod = readFileSync(new URL("../docs/hikaye.js", import.meta.url), "utf8");
const ctx = vm.createContext({ Intl, Date });
vm.runInContext(kod + "\n;globalThis.__ = { trGunu, gunEkle, bugunkuHikaye, acikMi, bolumAcikMi, hikayeBirlestir };", ctx);
const { trGunu, gunEkle, bugunkuHikaye, acikMi, bolumAcikMi, hikayeBirlestir } = ctx.__;

test("trGunu gece yarısı Türkiye günü", () => {
  assert.equal(trGunu(new Date("2026-12-19T21:30:00Z")), "2026-12-20");
  assert.equal(trGunu(new Date("2026-12-19T20:30:00Z")), "2026-12-19");
});

test("gunEkle ay ve yıl geçişi", () => {
  assert.equal(gunEkle("2026-12-30", 3), "2027-01-02");
  assert.equal(gunEkle("2026-12-20", -6), "2026-12-14");
});

test("acikMi ücretsiz pencere", () => {
  assert.equal(acikMi({ g: "2026-12-14" }, "2026-12-20", false), true);
  assert.equal(acikMi({ g: "2026-12-20" }, "2026-12-20", false), true);
  assert.equal(acikMi({ g: "2026-12-13" }, "2026-12-20", false), false);
  assert.equal(acikMi({ g: "2026-12-21" }, "2026-12-20", false), false);
  assert.equal(acikMi({ g: "2026-01-01" }, "2026-12-20", true), true);
  assert.equal(acikMi({ g: "2026-12-21" }, "2026-12-20", true), false);
});

test("bolumAcikMi yalnız Pro ve açılmış bölüm", () => {
  assert.equal(bolumAcikMi({ n: 1, i: "d-01", g: "2026-12-13" }, "2026-12-20", true), true);
  assert.equal(bolumAcikMi({ n: 1, i: "d-01", g: "2026-12-13" }, "2026-12-20", false), false);
  assert.equal(bolumAcikMi({ n: 3, g: "2026-12-27" }, "2026-12-20", true), false);
});

test("bugunkuHikaye", () => {
  const v = { takvim: [{ g: "2026-12-20", i: "a", y: 0 }, { g: "2026-12-21", i: "b", y: 0 }], h: { a: {}, b: {} } };
  assert.equal(bugunkuHikaye(v, "2026-12-20").i, "a");
  assert.equal(bugunkuHikaye(v, "2026-12-22"), null);
  assert.equal(bugunkuHikaye({ takvim: [{ g: "2026-12-20", i: "silinmis", y: 0 }], h: {} }, "2026-12-20"), null);
  assert.equal(bugunkuHikaye(null, "2026-12-20"), null);
});

test("hikayeBirlestir iki cihazın dinleme durumunu birleştirir", () => {
  const a = { d: { x: 1 }, k: { x: 30, y: 10 }, dz: { d: 2 } };
  const b = { d: { y: 1 }, k: { y: 50 }, dz: { d: 1, e: 3 } };
  assert.deepEqual(JSON.parse(JSON.stringify(hikayeBirlestir(a, b))), { d: { x: 1, y: 1 }, k: { x: 30, y: 50 }, dz: { d: 2, e: 3 } });
  assert.deepEqual(JSON.parse(JSON.stringify(hikayeBirlestir(undefined, null))), { d: {}, k: {}, dz: {} });
});

test("hikayeBirlestir biten hikâyenin konumu geri gelmez", () => {
  const telefon = { d: { x: 1 }, k: { x: 0 }, dz: {} };
  const tablet = { d: {}, k: { x: 120 }, dz: {} };
  assert.equal(hikayeBirlestir(tablet, telefon).k.x, 0);
  assert.equal(hikayeBirlestir(telefon, tablet).k.x, 0);
});
