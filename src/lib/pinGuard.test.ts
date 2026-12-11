import { describe, expect, it } from 'vitest';
import { storage } from '../test/setup';
import { BASE_LOCK_MS, FREE_ATTEMPTS, MAX_LOCK_MS, RESET_AFTER_MS, lockMsFor, pinLockLeftMs, registerPinFailure, registerPinSuccess } from './pinGuard';

const T0 = 1_800_000_000_000;

function failTimes(n: number, now = T0) {
  let last = 0;
  for (let i = 0; i < n; i++) last = registerPinFailure(now);
  return last;
}

describe('pinGuard', () => {
  it('bekleme süresi 5 hatadan sonra başlar, ikiye katlanır ve üst sınırda durur', () => {
    expect(lockMsFor(FREE_ATTEMPTS - 1)).toBe(0);
    expect(lockMsFor(FREE_ATTEMPTS)).toBe(BASE_LOCK_MS);
    expect(lockMsFor(FREE_ATTEMPTS + 1)).toBe(BASE_LOCK_MS * 2);
    expect(lockMsFor(FREE_ATTEMPTS + 20)).toBe(MAX_LOCK_MS);
  });

  it('ilk 4 hatalı deneme kilitlemez, 5. hata kilitler', () => {
    expect(failTimes(4)).toBe(0);
    expect(pinLockLeftMs(T0)).toBe(0);
    expect(registerPinFailure(T0)).toBe(BASE_LOCK_MS);
    expect(pinLockLeftMs(T0 + 1000)).toBe(BASE_LOCK_MS - 1000);
    expect(pinLockLeftMs(T0 + BASE_LOCK_MS)).toBe(0);
  });

  it('kilit bitince bir sonraki hata daha uzun kilitler', () => {
    failTimes(5);
    expect(registerPinFailure(T0 + BASE_LOCK_MS + 1)).toBe(BASE_LOCK_MS * 2);
  });

  it('doğru PIN sayacı sıfırlar', () => {
    failTimes(4);
    registerPinSuccess();
    expect(failTimes(4, T0 + 1)).toBe(0);
  });

  it('uzun süre hatasız geçerse sayaç sıfırlanır', () => {
    failTimes(5);
    const later = T0 + RESET_AFTER_MS + BASE_LOCK_MS + 1;
    expect(registerPinFailure(later)).toBe(0);
  });

  it('saat geri alınsa bile kilit en fazla üst sınır kadar sürer; bozuk kayıt kilitlemez', () => {
    failTimes(30);
    expect(pinLockLeftMs(T0 - 3_600_000)).toBeLessThanOrEqual(MAX_LOCK_MS);
  });

  it('bozuk kayıt tek başına kilitlemez', () => {
    storage.setItem('ic-launchpad-pin-guard', '{bozuk');
    expect(pinLockLeftMs(T0)).toBe(0);
  });

  it('depolama doluyken de sayaç artar; kayıt silinse de bellekteki kilit sürer', () => {
    storage.failWrites = true;
    expect(failTimes(5)).toBe(BASE_LOCK_MS);
    expect(pinLockLeftMs(T0 + 1000)).toBe(BASE_LOCK_MS - 1000);
    storage.failWrites = false;
    storage.removeItem('ic-launchpad-pin-guard');
    expect(pinLockLeftMs(T0 + 1000)).toBe(BASE_LOCK_MS - 1000);
  });
});
