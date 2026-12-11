/**
 * Boş yer tutucu: @react-three/postprocessing, kullanılmayan N8AO efekti için n8ao paketini (≈43 KB) içe aktarır.
 * vite.config.ts bu modülü n8ao yerine bağlar; oyunda N8AO kullanılmaz. Kullanılırsa açık bir hata verir.
 */
export class N8AOPostPass {
  constructor() {
    throw new Error('N8AO bu derlemede devre dışı (src/stubs/n8ao.ts)');
  }
}
