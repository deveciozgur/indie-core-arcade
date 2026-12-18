import { useEffect, useRef, useState } from 'react';
import { disposeTree, Prize3D } from './Prize3D';
import { buildPedestal, buildPrize, prizeStudio } from './prizes';

interface Props {
  index: number;
  size: number;
  pedestal?: boolean;
  speed?: number;
}

/**
 * Sonuç / şampiyon ekranındaki dönen ödül modeli. Açılışta hazırlanan ödül stüdyosunun tuvalini ekrana taşır
 * (yeni WebGL bağlamı ve shader derlemesi yok → ekran açılırken takılma olmaz). Stüdyo yoksa Prize3D kullanılır.
 * Aynı anda tek örnek olabilir (iki ekran birlikte gösterilmez).
 */
export function PrizeStage(props: Props) {
  const [ready] = useState(() => prizeStudio() !== null);
  return ready ? <StudioPrize {...props} /> : <Prize3D {...props} />;
}

function StudioPrize({ index, size, pedestal = false, speed = 0.6 }: Props) {
  const host = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const s = prizeStudio();
    const el = host.current;
    if (!s || !el) return;
    const { renderer, scene, cam, canvas } = s;
    let stop = () => {};
    // ekran açılış karesine yük bindirmemek için kısa süre sonra kurulur (model zaten ~0,35 sn sonra büyüyerek belirir)
    const timer = window.setTimeout(() => {
      const model = buildPrize(index);
      const ped = pedestal ? buildPedestal() : null;
      scene.add(model);
      if (ped) scene.add(ped);
      renderer.setPixelRatio(Math.min(1.5, Math.max(1, window.devicePixelRatio)));
      renderer.setSize(size, size);
      cam.position.set(0, pedestal ? 0.35 : 0.2, pedestal ? 5.6 : 4.6);
      cam.lookAt(0, 0, 0);
      const draw = (t: number) => {
        // levitasyon: ağırlık merkezi etrafında süzülme + yavaş, nefes alan dönüş (Prize3D ile aynı)
        model.position.y = Math.sin(t * 1.3) * 0.08 + Math.sin(t * 2.9) * 0.015;
        model.rotation.set(Math.sin(t * 1.1 + 0.5) * 0.08, Math.sin(t * speed * 0.8) * 0.7 + t * speed * 0.25, Math.sin(t * 0.9) * 0.06);
        renderer.render(scene, cam);
      };
      draw(0);
      el.appendChild(canvas);
      const t0 = performance.now();
      let last = t0;
      let raf = requestAnimationFrame(function loop(now) {
        raf = requestAnimationFrame(loop);
        if (now - last < 30) return; // ~30 FPS: yavaş dönüşte fark edilmez
        last = now;
        draw((now - t0) / 1000);
      });
      stop = () => {
        cancelAnimationFrame(raf);
        scene.remove(model);
        disposeTree(model);
        if (ped) {
          scene.remove(ped);
          disposeTree(ped);
        }
        // StrictMode / hızlı ekran değişimi: tuval bu arada başka örneğe geçtiyse ona dokunma
        if (canvas.parentElement === el) canvas.remove();
      };
    }, 180);
    return () => {
      clearTimeout(timer);
      stop();
    };
  }, [index, size, pedestal, speed]);
  return <div ref={host} style={{ width: size, height: size }} className="pointer-events-none shrink-0" />;
}
