import { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { Spring } from './anim';
import { frame, PALETTE } from './frame';

const PAD_TOP = -1.74;

// servis kulesi: rampanın sağ-arkasında kafes kule (tek InstancedMesh), tepesinde yanıp sönen işaret lambası
const TOWER_X = 2.95;
const TOWER_Z = -1.3;
const TOWER_BASE = PAD_TOP - 0.72;
const TOWER_H = 5.1;
const TOWER_W = 0.62;
/** göbek bağlantı kolu yüksekliği (gövde ortası; kanatların üstünde) */
const UMB_Y = -0.55;

/** Kafes kule çubukları: [x, y, z, sx, sy, sz, rotZ, rotX] (kule yerel uzayı) — bir kez hesaplanır */
function towerBeams() {
  const out: number[][] = [];
  const h = TOWER_W / 2;
  const th = 0.07;
  for (const [cx, cz] of [
    [-h, -h],
    [h, -h],
    [-h, h],
    [h, h],
  ])
    out.push([cx, TOWER_H / 2, cz, th, TOWER_H, th, 0, 0]);
  const levels = 7;
  const step = TOWER_H / levels;
  const diag = Math.hypot(TOWER_W, step);
  const ang = Math.atan2(TOWER_W, step);
  for (let i = 0; i <= levels; i++) {
    const y = i * step;
    out.push([0, y, -h, TOWER_W, 0.045, 0.045, 0, 0], [0, y, h, TOWER_W, 0.045, 0.045, 0, 0]);
    out.push([-h, y, 0, 0.045, 0.045, TOWER_W, 0, 0], [h, y, 0, 0.045, 0.045, TOWER_W, 0, 0]);
    if (i === levels) break;
    // ön/arka yüzlerde zikzak çaprazlar, yan yüzlerde ters yönde
    const s = i % 2 ? 1 : -1;
    out.push([0, y + step / 2, h, 0.035, diag, 0.035, s * ang, 0], [0, y + step / 2, -h, 0.035, diag, 0.035, -s * ang, 0]);
    out.push([h, y + step / 2, 0, 0.035, diag, 0.035, 0, s * ang], [-h, y + step / 2, 0, 0.035, diag, 0.035, 0, -s * ang]);
  }
  return out;
}

/** 3D silindirik fırlatma platformu + kalkışta dışa açılan 3 kenetleme kolu + servis kulesi + sinyal lambaları */
export function LaunchPad() {
  const arms = useRef<(THREE.Group | null)[]>([]);
  const umb = useRef<THREE.Group>(null);
  const lattice = useRef<THREE.InstancedMesh>(null);
  // az sönümlü yay: sertçe savrulur, aşar ve yerine oturur
  const open = useRef(new Spring(0, 260, 7));
  // göbek kolu: geri sayım "1"de ayrılır (kollardan biraz önce), daha ağır/yumuşak savrulur
  const umbOpen = useRef(new Spring(0, 90, 9));
  const armG = useMemo(() => new RoundedBoxGeometry(0.14, 0.78, 0.2, 3, 0.05), []);
  const clawG = useMemo(() => new RoundedBoxGeometry(0.2, 0.12, 0.2, 3, 0.045), []);
  const beams = useMemo(towerBeams, []);
  // HDR lamba renkleri (bloom ile parlar); tek materyal = tek renk güncellemesi
  const lamp = useMemo(() => ({ beacon: new THREE.MeshBasicMaterial({ toneMapped: false, fog: false }), signal: new THREE.MeshBasicMaterial({ toneMapped: false, fog: false }), umbTip: new THREE.MeshBasicMaterial({ toneMapped: false }) }), []);
  const towerMat = useMemo(() => new THREE.MeshStandardMaterial({ color: '#d9deeb', roughness: 0.38, metalness: 0.7, envMapIntensity: 1.4 }), []);

  useEffect(() => {
    const m = lattice.current!;
    const d = new THREE.Object3D();
    beams.forEach((b, i) => {
      d.position.set(b[0], b[1], b[2]);
      d.scale.set(b[3], b[4], b[5]);
      d.rotation.set(b[7], 0, b[6]);
      d.updateMatrix();
      m.setMatrixAt(i, d.matrix);
    });
    m.instanceMatrix.needsUpdate = true;
    m.computeBoundingSphere();
  }, [beams]);
  useEffect(
    () => () => {
      armG.dispose();
      clawG.dispose();
      towerMat.dispose();
      for (const k of Object.values(lamp)) k.dispose();
    },
    [armG, clawG, towerMat, lamp],
  );

  useFrame(() => {
    const v = frame.v;
    const t = frame.time;
    // geri sayım "0" (ATEŞLE) ile kollar açılır; oyun yokken kapalı
    const target = v && !(v.phase === 'countdown' && v.countdownN > 0) ? 1 : 0;
    const o = open.current;
    const a = o.step(target, frame.dt);
    // kollar kapalıyken robotik değil: hafif "tutma" nabzı
    const grip = target === 0 ? Math.sin(t * 2.4) * 0.015 : 0;
    for (const g of arms.current) if (g) g.rotation.z = 0.06 - a * 1.05 + grip;

    // göbek kolu: "1"de (veya ateşte) geriye, kuleye doğru ~75° savrulur
    const umbT = v && !(v.phase === 'countdown' && v.countdownN > 1) ? 1 : 0;
    const u = umbOpen.current.step(umbT, frame.dt);
    if (umb.current) umb.current.rotation.y = -u * 1.3;
    // kol ucu: bağlıyken camgöbeği nabız, ayrılınca söner
    const tip = (1 - Math.min(1, u)) * (1.2 + Math.sin(t * 6) * 0.5);
    lamp.umbTip.color.setRGB(0.2 * tip, 1.6 * tip, 2.2 * tip);

    // kule tepesi: havacılık kırmızısı, 1 Hz kısa çakma
    const ph = (t * 1.1) % 1;
    const bk = ph < 0.18 ? 1 : 0.06;
    lamp.beacon.color.setRGB(4.2 * bk, 0.25 * bk, 0.18 * bk);

    // rampa sinyal lambaları: beklemede camgöbeği nefes · geri sayımda amber çakar (her sayımda bir) · ateşte yeşil, sonra söner
    const s = lamp.signal.color;
    if (!v) {
      const k = 0.55 + 0.35 * Math.sin(t * 1.6);
      s.setRGB(0.15 * k, 1.5 * k, 2.1 * k);
    } else if (v.phase === 'countdown' && v.countdownN > 0) {
      const k = (v.phaseT % 1000) < 380 ? 1 : 0.12;
      s.setRGB(3.4 * k, 1.6 * k, 0.1 * k);
    } else {
      const k = Math.max(0.08, 1 - Math.max(0, t - frame.launchAt) / 2.2);
      s.setRGB(0.4 * k, 3.6 * k, 0.9 * k);
    }
  });

  return (
    <group>
      {/* servis kulesi: kafes gövde + kaide + tepe platformu + işaret lambası */}
      <group position={[TOWER_X, TOWER_BASE, TOWER_Z]}>
        <instancedMesh ref={lattice} args={[undefined, undefined, beams.length]} material={towerMat} castShadow>
          <boxGeometry args={[1, 1, 1]} />
        </instancedMesh>
        <mesh position={[0, -0.12, 0]} receiveShadow>
          <boxGeometry args={[TOWER_W + 0.5, 0.24, TOWER_W + 0.5]} />
          <meshStandardMaterial color="#aab3cc" roughness={0.5} metalness={0.5} envMapIntensity={1.1} />
        </mesh>
        <mesh position={[0, TOWER_H + 0.05, 0]} castShadow>
          <boxGeometry args={[TOWER_W + 0.22, 0.1, TOWER_W + 0.22]} />
          <meshStandardMaterial color={PALETTE.coral} roughness={0.35} metalness={0.2} />
        </mesh>
        <mesh position={[0, TOWER_H + 0.38, 0]}>
          <cylinderGeometry args={[0.025, 0.025, 0.5, 6]} />
          <meshStandardMaterial color={PALETTE.titanium} metalness={0.9} roughness={0.3} />
        </mesh>
        <mesh position={[0, TOWER_H + 0.68, 0]} material={lamp.beacon}>
          <sphereGeometry args={[0.09, 12, 8]} />
        </mesh>
        <mesh position={[0, TOWER_H * 0.55, 0]} material={lamp.beacon}>
          <sphereGeometry args={[0.055, 10, 6]} />
        </mesh>
      </group>

      {/* göbek (umbilical) kolu: kuleden roket gövdesine uzanır, geri sayımda kuleye savrulur */}
      <group position={[TOWER_X - TOWER_W / 2, UMB_Y, TOWER_Z]}>
        <group ref={umb}>
          {(() => {
            // menteşeden roket yüzeyine (x≈0.36, z=0) uzanan kol
            const dx = -(TOWER_X - TOWER_W / 2 - 0.4);
            const dz = -TOWER_Z;
            const len = Math.hypot(dx, dz);
            const yaw = Math.atan2(-dz, dx);
            return (
              <group rotation={[0, yaw, 0]}>
                <mesh position={[len / 2, 0, 0]} castShadow>
                  <boxGeometry args={[len, 0.1, 0.16]} />
                  <meshStandardMaterial color="#eef1f8" roughness={0.3} metalness={0.25} envMapIntensity={1.2} />
                </mesh>
                <mesh position={[len / 2, -0.07, 0]}>
                  <boxGeometry args={[len * 0.92, 0.03, 0.05]} />
                  <meshStandardMaterial color={PALETTE.gold} roughness={0.4} />
                </mesh>
                <mesh position={[len - 0.03, 0, 0]} material={lamp.umbTip}>
                  <boxGeometry args={[0.06, 0.13, 0.18]} />
                </mesh>
              </group>
            );
          })()}
        </group>
      </group>

      {/* rampa kenarı sinyal direkleri */}
      {[0.35, 2.45, 3.85, 5.6].map((a, i) => (
        <group key={`sig${i}`} position={[Math.cos(a) * 1.86, PAD_TOP, Math.sin(a) * 1.86]}>
          <mesh position={[0, 0.16, 0]}>
            <cylinderGeometry args={[0.035, 0.05, 0.32, 8]} />
            <meshStandardMaterial color={PALETTE.titanium} metalness={0.85} roughness={0.3} />
          </mesh>
          <mesh position={[0, 0.36, 0]} material={lamp.signal}>
            <sphereGeometry args={[0.065, 12, 8]} />
          </mesh>
        </group>
      ))}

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
