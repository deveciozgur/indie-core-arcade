import { useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import { Bloom, BrightnessContrast, EffectComposer, HueSaturation, SMAA, ToneMapping, Vignette } from '@react-three/postprocessing';
import { BlendFunction, ToneMappingMode, type BloomEffect, type VignetteEffect } from 'postprocessing';
import { HalfFloatType } from 'three';
import { frame } from './frame';
import { heartbeatPulse } from './tension';

/**
 * Post-processing hattı (HDR, half-float):
 * 1) Seçici Bloom – eşik 1.2: yalnızca toneMapped=false + HDR (>1) renkli öğeler parlar
 *    (alev, plazma, kıvılcım, kapı enerji şeritleri, PS5 altın ışıkları). Aydınlatılmış beyaz yüzeyler eşiğin altında kalır.
 *    UI metinleri DOM katmanındadır, efektten etkilenmez.
 * 2) Khronos PBR Neutral tone mapping (doygunluğu korur)
 * 3) Renk düzeltme: hafif doygunluk + kontrast
 * 4) Sinematik vinyet: gözü orta sahneye odaklar
 *
 * Tempo eğrisi: Durak 4–6 hedefe yaklaşırken odak vinyeti derinleşir; Durak 7–8'de kalp atışıyla altın bloom parlamaları.
 */
export function Effects() {
  const vig = useRef<VignetteEffect>(null);
  const bloom = useRef<BloomEffect>(null);
  const cur = useRef({ dark: 0.55, bloom: 0.85 });

  useFrame(() => {
    const v = frame.v;
    let dark = 0.55;
    let bl = 0.85;
    if (v && (v.phase === 'approach' || v.phase === 'countdown')) {
      const st = v.stageIdx;
      const prox = v.phase === 'approach' ? Math.min(1, v.phaseT / 1600) : 0;
      if (st >= 3) dark = 0.62 + prox * 0.22 + (st >= 6 ? 0.08 : 0); // odak vinyeti
      if (st >= 6) {
        const p = heartbeatPulse(frame.time, st);
        dark += p * 0.06;
        bl = 0.85 + p * 0.75; // altın ışık parlamaları
      }
    }
    const c = cur.current;
    c.dark += (dark - c.dark) * Math.min(1, frame.dt * 5);
    c.bloom += (bl - c.bloom) * Math.min(1, frame.dt * 14);
    // yalnızca değer değişince yaz (gereksiz uniform güncellemesi yok)
    if (vig.current && Math.abs(vig.current.darkness - c.dark) > 0.002) vig.current.darkness = c.dark;
    if (bloom.current && Math.abs(bloom.current.intensity - c.bloom) > 0.002) bloom.current.intensity = c.bloom;
  });

  return (
    // multisampling={0}: MSAA'lı HalfFloat render hedefi (renderbuffer çözümlemesi / blit) bazı GPU sürücülerinde
    // ara sıra TAMAMEN SİYAH kare üretiyordu → ekran pır pır yapıyor, arka plan gidip geliyordu. Kenar yumuşatma SMAA ile.
    <EffectComposer multisampling={0} frameBufferType={HalfFloatType} enableNormalPass={false}>
      <Bloom ref={bloom as never} mipmapBlur intensity={0.85} luminanceThreshold={1.2} luminanceSmoothing={0.15} radius={0.72} />
      <ToneMapping mode={ToneMappingMode.NEUTRAL} />
      <HueSaturation saturation={0.16} blendFunction={BlendFunction.NORMAL} />
      <BrightnessContrast brightness={0.0} contrast={0.06} />
      <Vignette ref={vig as never} offset={0.32} darkness={0.55} eskil={false} />
      <SMAA />
    </EffectComposer>
  );
}
