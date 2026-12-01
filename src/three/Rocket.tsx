import { useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { clamp01, easeInOut, Spring } from './anim';
import { frame, PALETTE } from './frame';

/** Lathe profili: alttan üste (y artan) noktalar */
const lathe = (pts: [number, number][], seg = 32) => new THREE.LatheGeometry(pts.map(([x, y]) => new THREE.Vector2(x, y)), seg);

/** Roket tabanı (nozül altı) – ezilme/uzama bu noktaya göre yapılır, roket rampadan kopmaz */
const BASE = -1.66;
/** Paraşüt kubbesi = sarkaç pivotu (burnun üstü) */
const PIVOT = 1.05;

/**
 * Hero asset: karakter gibi davranan stilize 3D roket.
 * Animasyon prensipleri: idle nefes + kanat refleksi (secondary), kalkış öncesi çökme (anticipation),
 * kalkışta uzama (stretch), vuruşta varil tonosu + kanatların geriye yatması (follow-through),
 * durakta aşma ve oturma (overshoot & settle), yüksek irtifada mikro titreşim, yanmada tekleme + asılı kalma +
 * 35° yana yatış + yaylı paraşüt + sarkaç salınımı.
 *
 * NOT: Yalnızca görsel katman. Yaklaşma sırasında roketin dikey konumu motorla birebir aynıdır (zamanlama bozulmaz).
 */
export function Rocket() {
  const pivot = useRef<THREE.Group>(null);
  const squashG = useRef<THREE.Group>(null);
  const body = useRef<THREE.Group>(null);
  const fins = useRef<(THREE.Group | null)[]>([]);
  const flameOuter = useRef<THREE.Mesh>(null);
  const flameInner = useRef<THREE.Mesh>(null);
  const flameHalo = useRef<THREE.Mesh>(null);
  const nozzleGlow = useRef<THREE.MeshBasicMaterial>(null);
  const light = useRef<THREE.PointLight>(null);
  const chute = useRef<THREE.Group>(null);
  const nose = useRef<THREE.Group>(null);
  const flameRoot = useRef<THREE.Group>(null);

  const st = useRef({
    sy: new Spring(1, 320, 14), // dikey ölçek (ezilme/uzama), hafif aşmalı
    tilt: new Spring(0, 90, 7), // yana yatış (aşmalı → komik sallanma)
    fin: new Spring(0, 260, 12), // kanat açısı
    chute: new Spring(0, 170, 9), // paraşüt açılma (yaylı, aşmalı)
    nose: new Spring(1, 300, 16),
    lastPhase: '',
    lastCount: 4,
    nextFlick: 3,
    flickUntil: 0,
    releaseKick: false,
  });

  const geo = useMemo(() => {
    const bodyG = lathe([
      [0.0, -1.46],
      [0.26, -1.46],
      [0.33, -1.41],
      [0.365, -1.28],
      [0.378, -1.0],
      [0.375, -0.72],
      [0.36, -0.5],
      [0.335, -0.36],
    ]);
    const noseG = lathe([
      [0.335, 0],
      [0.3, 0.11],
      [0.24, 0.21],
      [0.16, 0.29],
      [0.07, 0.345],
      [0.0, 0.36],
    ]);
    const nozzleG = lathe(
      [
        [0.17, -1.46],
        [0.2, -1.5],
        [0.25, -1.6],
        [0.27, -1.68],
        [0.24, -1.69],
        [0.15, -1.52],
      ],
      28,
    );
    const fin = new THREE.Shape();
    fin.moveTo(0, 0);
    fin.quadraticCurveTo(0.32, -0.12, 0.42, -0.42);
    fin.lineTo(0.44, -0.6);
    fin.quadraticCurveTo(0.3, -0.56, 0, -0.5);
    fin.closePath();
    const finG = new THREE.ExtrudeGeometry(fin, { depth: 0.05, bevelEnabled: true, bevelThickness: 0.025, bevelSize: 0.025, bevelSegments: 3, curveSegments: 12 });
    finG.translate(0, 0, -0.025);
    const flameG = new THREE.ConeGeometry(0.2, 1, 20, 1, true);
    flameG.rotateX(Math.PI);
    flameG.translate(0, -0.5, 0);
    return { bodyG, noseG, nozzleG, finG, flameG };
  }, []);

  const mats = useMemo(
    () => ({
      white: new THREE.MeshStandardMaterial({ color: PALETTE.white, roughness: 0.25, metalness: 0.1 }),
      coral: new THREE.MeshStandardMaterial({ color: PALETTE.coral, roughness: 0.3, metalness: 0.05 }),
      titanium: new THREE.MeshStandardMaterial({ color: PALETTE.titanium, roughness: 0.3, metalness: 0.85, side: THREE.DoubleSide }),
      glass: new THREE.MeshPhysicalMaterial({ color: '#0d2b45', roughness: 0.05, metalness: 0.2, clearcoat: 1, clearcoatRoughness: 0.03 }),
      // HDR (>1) renkler → bloom yalnızca alevi parlatır
      flameOuter: new THREE.MeshBasicMaterial({ color: new THREE.Color(3.2, 1.1, 0.25), transparent: true, opacity: 0.85, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, toneMapped: false, fog: false }),
      flameInner: new THREE.MeshBasicMaterial({ color: new THREE.Color(5, 4.4, 2.6), transparent: true, opacity: 0.95, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, toneMapped: false, fog: false }),
      // dış neon hale: geniş, kısa, camgöbeği plazma kılıfı (iç çekirdek beyaz-sarı · gövde turuncu · hale cyan)
      flameHalo: new THREE.MeshBasicMaterial({ color: new THREE.Color(0.35, 1.9, 2.6), transparent: true, opacity: 0.32, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, toneMapped: false, fog: false }),
    }),
    [],
  );
  const glowCold = useMemo(() => new THREE.Color(1.6, 0.9, 0.35), []);
  const glowHot = useMemo(() => new THREE.Color(4.5, 1.4, 0.1), []);

  useFrame(() => {
    const v = frame.v;
    const t = frame.time;
    const dt = frame.mdt; // hit-stop sırasında poz donar
    const s = st.current;
    const pv = pivot.current!;
    const b = body.current!;

    let y = frame.rocketY;
    let x = 0;
    let syTarget = 1;
    let tiltTarget = 0;
    let finTarget = 0;
    let noseTarget = 1;
    let chuteTarget = 0;
    let thrust = v ? v.thrust : 0.3;
    let glow = thrust;
    let hot = 0;
    let roll = 0;
    let pitch = 0;
    let sway = 0;

    const phase = v?.phase ?? 'idle';

    if (!v) {
      // ---- IDLE: nefes alma + eksenel salınım + periyodik kanat refleksi
      y = 0.1 + Math.sin(t * 1.7) * 0.06;
      syTarget = 1 + Math.sin(t * 1.7 + 0.6) * 0.025;
      tiltTarget = Math.sin(t * 0.9) * 0.035;
      pitch = Math.sin(t * 0.7) * 0.03;
      b.rotation.y = Math.sin(t * 0.45) * 0.35;
      if (t > s.nextFlick) {
        s.flickUntil = t + 0.28;
        s.nextFlick = t + 3 + Math.random();
      }
      finTarget = t < s.flickUntil ? 0.32 : 0;
      thrust = 0.25;
      glow = 0.25;
    } else {
      // ---- ANTICIPATION: geri sayımın son 0.25 sn'si çök + nozül kızar; "ATEŞLE" ile yay gibi uza
      if (phase === 'countdown') {
        const ct = v.phaseT;
        y = 0;
        if (v.countdownN >= 1) {
          const crouch = clamp01((ct - 2000) / 250);
          syTarget = 1 - 0.18 * easeInOut(crouch);
          hot = crouch;
          glow = 0.15 + crouch * 0.85;
          finTarget = -0.15 * crouch;
        }
        if (v.countdownN === 0) {
          syTarget = 1.25;
          hot = 1;
          finTarget = -0.22;
        }
      }
      if (phase === 'approach') {
        syTarget = 1.08; // hızlanırken hafif uzama
        finTarget = -0.08;
        // yüksek irtifa gerilimi: yüksek frekanslı mikro titreşim (yalnız yatay/rotasyonel)
        if (v.stageIdx >= 5) {
          const a = 0.008 + (v.stageIdx - 5) * 0.006;
          x = (Math.sin(t * 91) + Math.sin(t * 57)) * a;
          tiltTarget = Math.sin(t * 73) * a * 2.2;
        }
      }
      if (phase === 'hit') {
        // varil tonosu + kanatlar geriye yatar + burun uzar; durakta aşıp oturur
        const u = clamp01(v.phaseT / 650);
        roll = (1 - Math.pow(1 - u, 3)) * Math.PI * 2;
        finTarget = -0.55 * Math.sin(Math.PI * Math.min(1, u * 1.3));
        noseTarget = 1.22;
        syTarget = 1.14;
        y += 0.42 * Math.pow(Math.sin(Math.PI * u), 2) * u; // aşma, u=1'de tam durak hizası
      }
      if (phase === 'decision') {
        syTarget = 1 + Math.sin(t * 5) * 0.03;
      }
      if (phase === 'summit') {
        syTarget = 1.3;
        noseTarget = 1.25;
        finTarget = -0.4;
        roll = t * 9;
      }
      if (phase === 'fail' || (phase === 'done' && t - frame.failAt < 4)) {
        // tekleme → asılı kalma → 35° yatış → yaylı paraşüt → sarkaç
        const ft = t - frame.failAt;
        const dir = v.failReason === 'early' ? -1 : 1;
        const sput = ft < 0.4 ? (Math.floor(ft * 22) % 2 ? 0.6 : 0) : 0;
        thrust = sput;
        glow = sput;
        if (ft < 0.35) syTarget = 0.9;
        tiltTarget = dir * (35 * Math.PI) / 180;
        chuteTarget = ft > 0.45 ? 1 : 0;
        if (ft > 0.45) {
          // paraşüt açıldıktan sonra sarkaç: genlik zamanla söner
          const k = ft - 0.45;
          tiltTarget = dir * 0.61 * Math.exp(-k * 1.4);
          sway = Math.sin(k * 2.6) * 0.28 * Math.exp(-k * 0.35);
        }
        finTarget = 0.2;
      }
    }

    // ---- hit-stop bitti: büyük ivmeyle ileri fırlama (uzama darbesi)
    if (s.releaseKick && !frame.frozen && t - frame.releasedAt < 0.1) {
      s.releaseKick = false;
      s.sy.kick(5.5);
      s.nose.kick(3);
    }

    // ---- yay entegrasyonları
    const sy = s.sy.step(syTarget, dt);
    const sxz = 1 / Math.sqrt(Math.max(0.5, sy)); // hacim korunumu: 0.82 → ~1.10–1.15
    s.tilt.step(tiltTarget, dt);
    s.fin.step(finTarget, dt);
    s.nose.step(noseTarget, dt);
    const ch = s.chute.step(chuteTarget, dt);
    if (phase !== s.lastPhase) {
      if (phase === 'approach' && s.lastPhase === 'countdown') s.sy.kick(3.2); // kalkış fırlatması
      if (phase === 'hit') s.sy.kick(-2.4);
      if (phase === 'hit') s.releaseKick = true;
      if (phase === 'fail') s.tilt.kick(0);
      s.lastPhase = phase;
    }

    // ---- transformlar
    pv.position.set(x, y + PIVOT, 0);
    pv.rotation.z = s.tilt.x + sway;
    pv.rotation.x = pitch;
    squashG.current!.scale.set(sxz, sy, sxz);
    if (phase !== 'idle') {
      const ry = roll + Math.sin(t * 0.9) * 0.06;
      // tonoz sırasında doğrudan, diğer durumlarda yumuşak geçiş (ani sıçrama yok)
      if (roll === 0) b.rotation.y = Math.atan2(Math.sin(b.rotation.y), Math.cos(b.rotation.y)); // 2π sarma: geri dönme olmasın
      b.rotation.y = roll !== 0 ? ry : b.rotation.y + (ry - b.rotation.y) * Math.min(1, dt * 6);
    }
    for (const f of fins.current) if (f) f.rotation.z = s.fin.x;
    nose.current!.scale.set(1, s.nose.x, 1);

    // alev (tekleme dahil)
    const flick = 1 + Math.sin(t * 38) * 0.08 + Math.sin(t * 23) * 0.06;
    const L = thrust > 0.02 ? (0.35 + thrust * 1.1) * flick : 0.0001;
    flameOuter.current!.scale.set(1 + thrust * 0.25, L, 1 + thrust * 0.25);
    flameInner.current!.scale.set(0.55, L * 0.62, 0.55);
    // neon hale: gövdeden geniş, daha kısa; itki arttıkça (yüksek duraklar, vuruş) parlar ve titrer
    const hf = 1 + Math.sin(t * 17 + 1.3) * 0.1;
    flameHalo.current!.scale.set((1.55 + thrust * 0.35) * hf, L * 0.78, (1.55 + thrust * 0.35) * hf);
    mats.flameHalo.opacity = Math.min(0.55, 0.12 + thrust * 0.3) * (0.85 + Math.sin(t * 29) * 0.15);
    flameOuter.current!.visible = flameInner.current!.visible = flameHalo.current!.visible = thrust > 0.02;
    const ng = nozzleGlow.current!;
    ng.opacity = Math.min(1, Math.max(glow, hot));
    ng.color.copy(glowCold).lerp(glowHot, hot);
    light.current!.intensity = Math.max(thrust * 14, hot * 9);

    // nozülün dünya konumu (egzoz partikülleri ve plazma izi buradan çıkar) – nesne üretmeden
    flameRoot.current!.updateWorldMatrix(true, false);
    frame.nozzle.setFromMatrixPosition(flameRoot.current!.matrixWorld);

    // paraşüt: yaylı açılma (aşmalı ölçek)
    const c = chute.current!;
    c.visible = ch > 0.02;
    const cs = Math.max(0.001, ch);
    c.scale.set(cs, Math.max(0.001, 0.4 + ch * 0.6), cs);
  });

  return (
    <group ref={pivot}>
      {/* pivot = paraşüt noktası; roket bunun altında sarkar */}
      <group position-y={-PIVOT}>
        <group position-y={BASE}>
          <group ref={squashG}>
            <group position-y={-BASE}>
              <group ref={body} scale={[0.86, 1, 0.86]}>
                <mesh geometry={geo.bodyG} material={mats.white} castShadow receiveShadow />
                <group ref={nose} position-y={-0.36}>
                  <mesh geometry={geo.noseG} material={mats.coral} castShadow />
                </group>
                <mesh position={[0, -0.45, 0]} rotation={[Math.PI / 2, 0, 0]} material={mats.coral} castShadow>
                  <torusGeometry args={[0.366, 0.028, 12, 40]} />
                </mesh>
                <mesh position={[0, -1.22, 0]} rotation={[Math.PI / 2, 0, 0]} material={mats.coral} castShadow>
                  <torusGeometry args={[0.378, 0.034, 12, 40]} />
                </mesh>
                <mesh position={[0, -1.3, 0]} rotation={[Math.PI / 2, 0, 0]} material={mats.coral}>
                  <torusGeometry args={[0.372, 0.018, 10, 40]} />
                </mesh>
                {[0, 1, 2].map((k) => (
                  <group key={k} rotation={[0, (k * Math.PI * 2) / 3 + Math.PI / 2, 0]}>
                    <group
                      position={[0.3, -1.0, 0]}
                      ref={(el) => {
                        fins.current[k] = el;
                      }}
                    >
                      <mesh geometry={geo.finG} material={mats.coral} castShadow />
                    </group>
                  </group>
                ))}
                <group position={[0, -0.78, 0.352]}>
                  <mesh material={mats.titanium} castShadow>
                    <torusGeometry args={[0.15, 0.032, 12, 32]} />
                  </mesh>
                  <mesh material={mats.glass} scale={[1, 1, 0.45]}>
                    <sphereGeometry args={[0.14, 24, 16]} />
                  </mesh>
                </group>
                <mesh geometry={geo.nozzleG} material={mats.titanium} castShadow />
                <mesh position={[0, -1.62, 0]} rotation={[-Math.PI / 2, 0, 0]}>
                  <circleGeometry args={[0.2, 24]} />
                  <meshBasicMaterial ref={nozzleGlow} color="#ffb347" transparent opacity={0.5} depthWrite={false} toneMapped={false} />
                </mesh>
              </group>
              <group ref={flameRoot} position={[0, -1.66, 0]}>
                <mesh ref={flameHalo} geometry={geo.flameG} material={mats.flameHalo} />
                <mesh ref={flameOuter} geometry={geo.flameG} material={mats.flameOuter} />
                <mesh ref={flameInner} geometry={geo.flameG} material={mats.flameInner} />
                <pointLight ref={light} color="#ff9a3c" distance={6} decay={2} position={[0, -0.3, 0]} />
              </group>
            </group>
          </group>
        </group>
      </group>

      {/* paraşüt: kubbe pivotta, ipler buruna iner */}
      <group ref={chute} visible={false}>
        {[0, 1, 2, 3, 4, 5].map((k) => (
          <mesh key={k} scale={[0.95, 0.6, 0.95]} castShadow>
            <sphereGeometry args={[1, 6, 8, (k * Math.PI) / 3, Math.PI / 3, 0, Math.PI / 2]} />
            <meshStandardMaterial color={k % 2 ? '#ffffff' : k === 2 ? PALETTE.gold : PALETTE.coral} roughness={0.6} side={THREE.DoubleSide} />
          </mesh>
        ))}
        {[0, 1, 2, 3].map((k) => {
          const a = (k * Math.PI) / 2 + Math.PI / 4;
          const x = Math.cos(a) * 0.9;
          const z = Math.sin(a) * 0.9;
          const dir = new THREE.Vector3(-x, -PIVOT, -z);
          const len = dir.length();
          return (
            <mesh key={k} position={[x / 2, -PIVOT / 2, z / 2]} quaternion={new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize())}>
              <cylinderGeometry args={[0.008, 0.008, len, 4]} />
              <meshBasicMaterial color="#cfd6ea" />
            </mesh>
          );
        })}
      </group>
    </group>
  );
}
