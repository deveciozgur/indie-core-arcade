import { describe, expect, it, vi } from 'vitest';
import { audio } from './audio';

describe('ses: aygıt yoksa', () => {
  it('AudioContext kurulamazsa unlock hata fırlatmaz, ses çağrıları sessizce atlanır ve her tuşta yeniden denenmez', () => {
    let built = 0;
    class BrokenContext {
      constructor() {
        built++;
        throw new Error('ses aygıtı yok');
      }
    }
    vi.stubGlobal('window', { AudioContext: BrokenContext });
    vi.spyOn(console, 'error').mockImplementation(() => {});
    // App'in tuş dinleyicisi her tuşta ilk iş unlock() çağırır: istisna tüm tuşları (SPACE/ESC/Ctrl+Shift+A) kilitlerdi
    expect(() => audio.unlock()).not.toThrow();
    expect(() => audio.unlock()).not.toThrow();
    expect(built).toBe(1); // 30 sn içinde tekrar denenmez
    expect(() => {
      audio.uiBlip();
      audio.fanfare(true);
      audio.engineIntensity(1);
      audio.engineStop();
    }).not.toThrow();
  });
});
