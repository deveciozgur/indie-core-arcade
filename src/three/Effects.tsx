import { useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import { Bloom, BrightnessContrast, DepthOfField, EffectComposer, HueSaturation, SMAA, ToneMapping, Vignette } from '@react-three/postprocessing';
import { BlendFunction, ToneMappingMode, type BloomEffect, type DepthOfFieldEffect, type VignetteEffect } from 'postprocessing';
import { HalfFloatType, Vector3 } from 'three';
import { frame } from './frame';
import { useCinematic } from './quality';
import { heartbeatPulse } from './tension';

/**
 * Post-processing hattı (HDR, half-float):
 * 1) Seçici neon Bloom – eşik 1.2: yalnızca toneMapped=false + HDR (>1) renkli öğeler parlar
 *    (alev, plazma, kıvılcım, kapı enerji şeritleri, şok dalgaları, PS5 altın ışıkları). Aydınlatılmış beyaz yüzeyler
 *    eşiğin altında kalır. UI metinleri (HUD, "PERFECT!") DOM katmanındadır → efektten hiç etkilenmez, bulanıklaşmaz.
 * 2) Sinematik: alan derinliği (DOF) — odak rokette; uzak gezegen / nebula ve ön plandaki toz hafifçe bulanır.
 * 3) ACES Filmic tone mapping (pozlama: Canvas `toneMappingExposure`) — HDR parlamaları yumuşakça sıkıştırır.
 * 4) Renk düzeltme: ACES'in yuttuğu doygunluk geri verilir + hafif kontrast
 * 5) Sinematik vinyet: gözü orta sahneye odaklar
 *
 * Grafik Modu "Standart" (veya FPS koruması): DOF yok, bloom daha hafif.
 * Tempo eğrisi: Durak 4–6 hedefe yaklaşırken odak vinyeti derinleşir; Durak 7–8'de kalp atışıyla altın bloom parlamaları.
 */
export function Effects() {
  const cinematic = useCinematic();
  const vig = useRef<VignetteEffect>(null);
  const bloom = useRef<BloomEffect>(null);
  const dof = useRef<DepthOfFieldEffect>(null);
  const focus = useMemo(() => new Vector3(), []);
  const cur = useRef({ dark: 0.55, bloom: 0.9 });
  const baseBloom = cinematic ? 0.95 : 0.8;

  useFrame(() => {
    const v = frame.v;
    let dark = 0.55;
    let bl = baseBloom;
    if (v && (v.phase === 'approach' || v.phase === 'countdown')) {
      const st = v.stageIdx;
      const prox = v.phase === 'approach' ? Math.min(1, v.phaseT / 1600) : 0;
      if (st >= 3) dark = 0.62 + prox * 0.22 + (st >= 6 ? 0.08 : 0); // odak vinyeti
      if (st >= 6) {
        const p = heartbeatPulse(frame.time, st);
        dark += p * 0.06;
        bl = baseBloom + p * 0.75; // altın ışık parlamaları
      }
    }
    const c = cur.current;
    c.dark += (dark - c.dark) * Math.min(1, frame.dt * 5);
    c.bloom += (bl - c.bloom) * Math.min(1, frame.dt * 14);
    // yalnızca değer değişince yaz (gereksiz uniform güncellemesi yok)
    if (vig.current && Math.abs(vig.current.darkness - c.dark) > 0.002) vig.current.darkness = c.dark;
    if (bloom.current && Math.abs(bloom.current.intensity - c.bloom) > 0.002) bloom.current.intensity = c.bloom;
    // DOF otomatik odak: roketin (ya da zafer sahnesinin) üzerinde
    const d = dof.current;
    if (d) {
      focus.set(0, frame.focusY, 0);
      d.target = focus;
    }
  });

  return (
    // multisampling={0}: MSAA'lı HalfFloat render hedefi (renderbuffer çözümlemesi / blit) bazı GPU sürücülerinde
    // ara sıra TAMAMEN SİYAH kare üretiyordu → ekran pır pır yapıyor, arka plan gidip geliyordu. Kenar yumuşatma SMAA ile.
    // key: mod değişince geçiş zinciri baştan kurulur (eski geçişler composer tarafından dispose edilir)
    <EffectComposer key={cinematic ? 'cin' : 'std'} multisampling={0} frameBufferType={HalfFloatType} enableNormalPass={false}>
      {cinematic ? <DepthOfField ref={dof as never} focusDistance={11} focusRange={7} bokehScale={1.6} resolutionScale={0.5} /> : <></>}
      <Bloom ref={bloom as never} mipmapBlur intensity={baseBloom} luminanceThreshold={1.2} luminanceSmoothing={0.15} radius={cinematic ? 0.78 : 0.68} levels={cinematic ? 8 : 5} />
      <ToneMapping mode={ToneMappingMode.ACES_FILMIC} />
      <HueSaturation saturation={0.24} blendFunction={BlendFunction.NORMAL} />
      <BrightnessContrast brightness={0.0} contrast={0.08} />
      <Vignette ref={vig as never} offset={0.32} darkness={0.55} eskil={false} />
      <SMAA />
    </EffectComposer>
  );
}
