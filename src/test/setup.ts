import { afterEach, beforeEach, vi } from 'vitest';
import { registerPinSuccess } from '../lib/pinGuard';
import { acknowledgeStorageFault } from '../lib/store';

/**
 * Testler için bellek içi localStorage (jsdom gerekmez). `failWrites` ile kota dolu durumu,
 * `failKeys` ile yalnızca belirli anahtarların yazılamadığı kısmi kota dolumu taklit edilir.
 */
export class MemoryStorage implements Storage {
  private map = new Map<string, string>();
  failWrites = false;
  failKeys = new Set<string>();
  get length() {
    return this.map.size;
  }
  clear() {
    this.map.clear();
  }
  getItem(key: string) {
    return this.map.has(key) ? this.map.get(key)! : null;
  }
  key(i: number) {
    return [...this.map.keys()][i] ?? null;
  }
  removeItem(key: string) {
    this.map.delete(key);
  }
  setItem(key: string, value: string) {
    if (this.failWrites || this.failKeys.has(key)) throw new DOMException('quota', 'QuotaExceededError');
    this.map.set(key, String(value));
  }
}

export const storage = new MemoryStorage();
vi.stubGlobal('localStorage', storage);

beforeEach(() => {
  storage.clear();
  storage.failWrites = false;
  storage.failKeys.clear();
  registerPinSuccess(); // PIN deneme sayacının bellekteki kopyası da sıfırlansın
  acknowledgeStorageFault(); // modül düzeyindeki kayıt arızası testler arasında taşınmasın (depolama boş → temizlenir)
});

afterEach(() => {
  vi.useRealTimers();
});
