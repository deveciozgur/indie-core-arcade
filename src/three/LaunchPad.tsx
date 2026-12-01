import { useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { Spring } from './anim';
import { frame, PALETTE } from './frame';

const PAD_TOP = -1.74;

/** 3D silindirik fırlatma platformu + kalkışta dışa açılan 3 kenetleme kolu */
export function LaunchPad() {
  const arms = useRef<(THREE.Group | null)[]>([]);
  // az sönümlü yay: sertçe savrulur, aşar ve yerine oturur
  const open = useRef(new Spring(0, 260, 7));
  const armG = useMemo(() => new RoundedBoxGeometry(0.14, 0.78, 0.2, 3, 0.05), []);
  const clawG = useMemo(() => new RoundedBoxGeometry(0.2, 0.12, 0.2, 3, 0.045), []);

  useFrame(() => {
    const v = frame.v;
    // geri sayım "0" (ATEŞLE) ile kollar açılır; oyun yokken kapalı
    const target = v && !(v.phase === 'countdown' && v.countdownN > 0) ? 1 : 0;
    const o = open.current;
    const a = o.step(target, frame.dt);
    // kollar kapalıyken robotik değil: hafif "tutma" nabzı
    const grip = target === 0 ? Math.sin(frame.time * 2.4) * 0.015 : 0;
    for (const g of arms.current) if (g) g.rotation.z = 0.06 - a * 1.05 + grip;
  });

  return (
    <group>
      {/* platform: kat kat silindir + parlak kenar */}
      {/* platform: saten metal gövde (ortam yansıması) + parlak lake kenar halkası */}
      <mesh position={[0, PAD_TOP - 0.2, 0]} receiveShadow castShadow>
        <cylinderGeometry args={[1.75, 1.95, 0.4, 48]} />
        <meshStandardMaterial color="#e9edf7" roughness={0.32} metalness={0.45} envMapIntensity={1.3} />
      </mesh>
      <mesh position={[0, PAD_TOP + 0.01, 0]} rotation={[Math.PI / 2, 0, 0]}>
        <torusGeometry args={[1.72, 0.06, 12, 64]} />
        <meshPhysicalMaterial color={PALETTE.coral} roughness={0.3} clearcoat={0.8} clearcoatRoughness={0.08} envMapIntensity={1.2} />
      </mesh>
      <mesh position={[0, PAD_TOP + 0.005, 0]} rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
        <circleGeometry args={[1.66, 48]} />
        <meshStandardMaterial color="#f6f8fd" roughness={0.6} />
      </mesh>
      {/* sarı-mercan uyarı halkası */}
      {Array.from({ length: 16 }).map((_, i) => {
        const a = (i / 16) * Math.PI * 2;
        return (
          <mesh key={i} position={[Math.cos(a) * 1.3, PAD_TOP + 0.02, Math.sin(a) * 1.3]} rotation={[-Math.PI / 2, 0, -a]}>
            <planeGeometry args={[0.32, 0.12]} />
            <meshStandardMaterial color={i % 2 ? PALETTE.gold : PALETTE.coral} roughness={0.5} />
          </mesh>
        );
      })}
      <mesh position={[0, PAD_TOP - 0.55, 0]} receiveShadow>
        <cylinderGeometry args={[2.1, 2.3, 0.35, 48]} />
        <meshStandardMaterial color="#c9d1ea" roughness={0.4} metalness={0.35} envMapIntensity={1.2} />
      </mesh>

      {/* kenetleme kolları */}
      {[0, 1, 2].map((k) => (
        <group key={k} rotation={[0, (k * Math.PI * 2) / 3 + Math.PI / 2, 0]}>
          <group position={[0.6, PAD_TOP, 0]}>
            <group
              ref={(el) => {
                arms.current[k] = el;
              }}
            >
              {/* menteşe */}
              <mesh rotation={[Math.PI / 2, 0, 0]} castShadow>
                <cylinderGeometry args={[0.09, 0.09, 0.24, 16]} />
                <meshStandardMaterial color={PALETTE.titanium} metalness={0.9} roughness={0.22} envMapIntensity={1.6} />
              </mesh>
              <mesh geometry={armG} position={[0, 0.39, 0]} castShadow>
                <meshStandardMaterial color="#f2f4fb" roughness={0.3} metalness={0.1} />
              </mesh>
              <mesh geometry={clawG} position={[-0.1, 0.74, 0]} castShadow>
                <meshStandardMaterial color={PALETTE.coral} roughness={0.3} />
              </mesh>
            </group>
          </group>
        </group>
      ))}
    </group>
  );
}
