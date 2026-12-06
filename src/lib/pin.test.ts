import { createHash } from 'node:crypto';
import { describe, expect, it, vi } from 'vitest';
import { ADMIN_PIN_SHA256 } from './defaults';
import { __sha256Fallback, sha256Hex, verifyAdminPin } from './pin';

// KURAL: PIN'in düz metni bu dosyada (veya test çıktısında) asla yer almaz; yalnızca özet ve sayım karşılaştırılır.

const nodeSha = (s: string) => createHash('sha256').update(s, 'utf8').digest('hex');
const allPins = () => Array.from({ length: 10_000 }, (_, i) => String(i).padStart(4, '0'));

describe('SHA-256', () => {
  it('yedek (saf JS) uygulama Node crypto ile aynı sonucu verir', () => {
    const samples = ['', 'a', 'abc', '1234', 'ğüşıöç İ 🚀', 'x'.repeat(55), 'y'.repeat(56), 'z'.repeat(64), 'q'.repeat(1000)];
    for (const s of samples) expect(__sha256Fallback(s), JSON.stringify(s.slice(0, 10))).toBe(nodeSha(s));
  });

  it('Web Crypto yolu Node crypto ile aynı sonucu verir', async () => {
    expect(await sha256Hex('indie core')).toBe(nodeSha('indie core'));
  });

  it('kodda geçerli bir SHA-256 özeti tutulur', () => {
    expect(ADMIN_PIN_SHA256).toMatch(/^[0-9a-f]{64}$/);
  });
});

describe('verifyAdminPin', () => {
  it('4 haneli rakam olmayan girişleri reddeder', async () => {
    for (const p of ['', '1', '123', '12345', 'abcd', '12a4', ' 123', '١٢٣٤']) expect(await verifyAdminPin(p)).toBe(false);
  });

  it('10.000 olası PIN içinde tam olarak biri kabul edilir', async () => {
    const results = await Promise.all(allPins().map(verifyAdminPin));
    expect(results.filter(Boolean)).toHaveLength(1);
  });

  it('crypto.subtle yokken (güvensiz http) yedek uygulamayla da tam olarak biri kabul edilir', async () => {
    const original = globalThis.crypto;
    vi.stubGlobal('crypto', undefined);
    try {
      let ok = 0;
      for (const p of allPins()) if (await verifyAdminPin(p)) ok++;
      expect(ok).toBe(1);
    } finally {
      vi.stubGlobal('crypto', original);
    }
  });
});
