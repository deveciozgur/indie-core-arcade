import { useEffect, useMemo, useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import { frame } from './frame';

const N = 90;
const rand = (a: number, b: number) => a + Math.random() * (b - a);

/**
 * Anime / arcade "warp streak" hız çizgileri: kameranın etrafındaki silindirde, kenarlardan içeri doğru
 * akan, uçları sivrilen ince 3D çizgiler. Her durak geçişinde (warp) ve hızla tetiklenir; durak yükseldikçe sıklık
 * ve hız artar. Roketin ve hedef halkasının çevresi boş bırakılır; isabet anında renk isabet kalitesini gösterir
 * (frame.warpTint). Tek InstancedMesh, sıfır GC.
 */
export function SpeedLines() {
  const ref = useRef<THREE.InstancedMesh>(null);
  const { camera } = useThree();
  const data = useMemo(() => {
    const ang = new Float32Array(N);
    const rad = new Float32Array(N);
    const off = new Float32Array(N);
    const spd = new Float32Array(N);
    const tint = new Uint8Array(N);
    for (let i = 0; i < N; i++) {
      // ekran kenarlarında yoğun, merkez boş (roket görünür kalsın)
      const left = i % 2 === 0;
      ang[i] = (left ? Math.PI : 0) + rand(-0.6, 0.6);
      rad[i] = rand(1.95, 3.4);
      off[i] = rand(-9, 9);
      spd[i] = rand(0.7, 1.4);
      tint[i] = Math.random() < 0.45 ? 1 : 0;
    }
    return { ang, rad, off, spd, tint };
  }, []);
  const cache = useMemo(() => ({ dummy: new THREE.Object3D(), color: new THREE.Color(), zero: new THREE.Matrix4().makeScale(0, 0, 0), idle: true }), []);
  const inten = useRef(0);

  useEffect(() => {
    const m = ref.current!;
    for (let i = 0; i < N; i++) m.setMatrixAt(i, cache.zero);
    m.instanceMatrix.needsUpdate = true;
  }, [cache]);

  useFrame(() => {
    const m = ref.current!;
    const v = frame.v;
    const dt = frame.dt;
    const stage = v ? v.stageIdx : 0;
    const flying = !!v && (v.phase === 'approach' || v.phase === 'hit');
    // hıza ve warp darbesine bağlı yoğunluk
    const target = flying ? Math.min(1, frame.speed * 0.04 + frame.warp * 0.75 + stage * 0.04) : 0;
    inten.current += (target - inten.current) * Math.min(1, dt * 5);
    const I = inten.current;
    const active = Math.floor(N * Math.min(1, 0.2 + stage * 0.07 + frame.warp * 0.35) * (I > 0.02 ? 1 : 0));
    const fall = (10 + stage * 3 + frame.speed * 0.8) * dt;
    const cy = camera.position.y;
    const cz = camera.position.z;
    const { dummy, color, zero } = cache;
    // hiçbiri görünmüyor ve önceki karede de sıfırlanmıştı → GPU'ya yeniden yükleme yok
    if (active === 0 && cache.idle) return;
    cache.idle = active === 0;
    for (let i = 0; i < N; i++) {
      if (i >= active) {
        m.setMatrixAt(i, zero);
        continue;
      }
      data.off[i] -= fall * data.spd[i];
      if (data.off[i] < -9) data.off[i] += 18;
      // içeri doğru akış: aşağı inerken yarıçap hafifçe daralır
      const k = (data.off[i] + 9) / 18;
      const r = data.rad[i] * (0.9 + 0.1 * k);
      const a = data.ang[i];
      dummy.position.set(Math.cos(a) * r, cy + data.off[i], cz - 7.5 + Math.sin(a) * r * 0.6);
      dummy.rotation.set(0, 0, 0);
      const len = 0.6 + I * (1.8 + stage * 0.25);
      dummy.scale.set(0.022, len, 0.022);
      dummy.updateMatrix();
      m.setMatrixAt(i, dummy.matrix);
      const e = I * (0.35 + 0.65 * Math.sin(k * Math.PI));
      // isabetten hemen sonra kalite rengi, sönerken nötr beyaza döner
      color.setRGB(0.75, 0.8, 0.95).lerp(frame.warpTint, data.tint[i] ? Math.min(1, 0.35 + frame.warp) : frame.warp * 0.6).multiplyScalar(e * 0.8);
      m.setColorAt(i, color);
    }
    m.instanceMatrix.needsUpdate = true;
    if (m.instanceColor) m.instanceColor.needsUpdate = true;
  });

  return (
    <instancedMesh ref={ref} args={[undefined, undefined, N]} frustumCulled={false} renderOrder={6}>
      <octahedronGeometry args={[0.5, 0]} />
      <meshBasicMaterial toneMapped={false} fog={false} transparent blending={THREE.AdditiveBlending} depthWrite={false} />
    </instancedMesh>
  );
}
