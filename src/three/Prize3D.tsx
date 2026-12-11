import { useEffect, useMemo, useRef } from 'react';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import { webglAvailable } from '../lib/recovery';
import { buildPedestal, buildPrize } from './prizes';
import { StudioEnv } from './Scene3D';

/** Bir nesne ağacındaki tüm geometri, materyal ve dokuları serbest bırak */
export function disposeTree(root: THREE.Object3D) {
  root.traverse((o) => {
    const m = o as THREE.Mesh;
    if (m.geometry) m.geometry.dispose();
    const mats = Array.isArray(m.material) ? m.material : m.material ? [m.material] : [];
    for (const mat of mats) {
      for (const v of Object.values(mat)) if (v instanceof THREE.Texture) v.dispose();
      mat.dispose();
    }
  });
}

function Spinner({ index, pedestal, speed }: { index: number; pedestal: boolean; speed: number }) {
  const g = useRef<THREE.Group>(null);
  const model = useMemo(() => buildPrize(index), [index]);
  const ped = useMemo(() => (pedestal ? buildPedestal() : null), [pedestal]);
  // <primitive> nesneleri R3F tarafından otomatik temizlenmez → unmount'ta GPU kaynaklarını bırak
  useEffect(
    () => () => {
      for (const root of [model, ped]) root && disposeTree(root);
    },
    [model, ped],
  );
  useFrame((s) => {
    if (!g.current) return;
    const t = s.clock.elapsedTime;
    // levitasyon: ağırlık merkezi etrafında süzülme + yavaş, nefes alan dönüş
    g.current.position.y = Math.sin(t * 1.3) * 0.08 + Math.sin(t * 2.9) * 0.015;
    g.current.rotation.y = Math.sin(t * speed * 0.8) * 0.7 + t * speed * 0.25;
    g.current.rotation.x = Math.sin(t * 1.1 + 0.5) * 0.08;
    g.current.rotation.z = Math.sin(t * 0.9) * 0.06;
  });
  return (
    <group>
      <group ref={g}>
        <primitive object={model} />
      </group>
      {ped && <primitive object={ped} />}
    </group>
  );
}

/**
 * İsteğe bağlı çizim saati: küçük ödül modeli saniyede ~30 kare çizilir (yavaş dönüşte fark edilmez).
 * Bu canvas ikinci bir WebGL bağlamıdır ve sağ paneldeki kartta tüm gün açıktır: ana sahneyle aynı hızda
 * çizmek GPU'yu boşuna iki kat yorardı. Sekme gizliyse çizilmez.
 */
function Ticker30() {
  const invalidate = useThree((s) => s.invalidate);
  useEffect(() => {
    const iv = setInterval(() => {
      if (!document.hidden) invalidate();
    }, 33);
    return () => clearInterval(iv);
  }, [invalidate]);
  return null;
}

/** Kendi küçük canvas'ında yavaşça dönen 3D ödül modeli (PS5 kartı ve zafer ekranı) */
export function Prize3D({ index, size, pedestal = false, speed = 0.6 }: { index: number; size: number; pedestal?: boolean; speed?: number }) {
  // WebGL2 yoksa boş yer tutucu (yerleşim bozulmaz)
  if (!webglAvailable()) return <div style={{ width: size, height: size }} className="shrink-0" />;
  return (
    <div style={{ width: size, height: size }} className="shrink-0">
      <Canvas frameloop="demand" resize={{ offsetSize: true }} dpr={[1, 1.5]} gl={{ antialias: true, alpha: true, toneMapping: THREE.ACESFilmicToneMapping }} camera={{ fov: 30, position: [0, pedestal ? 0.35 : 0.2, pedestal ? 5.6 : 4.6] }} style={{ pointerEvents: 'none' }}>
        <StudioEnv intensity={0.8} />
        <hemisphereLight args={['#ffffff', '#8f7dff', 0.8]} />
        <directionalLight position={[3, 4, 5]} intensity={2.2} color="#fff1d6" />
        <directionalLight position={[-3, 2, -4]} intensity={2.4} color="#bff6ff" />
        <Spinner index={index} pedestal={pedestal} speed={speed} />
        <Ticker30 />
      </Canvas>
    </div>
  );
}
