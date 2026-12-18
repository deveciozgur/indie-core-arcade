import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import { sceneBus } from '../game/bus';
import type { Settings } from '../lib/types';
import { Spring } from './anim';
import { frame, gateY, PALETTE, U } from './frame';

const R = 1.25;
const BOLTS = 6; // elektrik kıvılcımı sayısı
const SEGS = 7; // kıvılcım başına kırık çizgi parçası
const SHOCKS = 3;

// sabit renkler (kare döngüsünde string ayrıştırma / nesne üretimi yok)
const C = {
  lime: new THREE.Color(PALETTE.lime),
  gold: new THREE.Color(PALETTE.gold),
  teal: new THREE.Color(PALETTE.teal),
  white: new THREE.Color('#ffffff'),
  coral: new THREE.Color(PALETTE.coral),
  flame: new THREE.Color(PALETTE.flame),
  /** ilk duraklar: açık mavi gökyüzünde okunan turuncu halka */
  early: new THREE.Color('#ff5a1f'),
  // açık gökyüzünde beyaza patlamayan kenar rengi (HDR değil)
  edgeDay: new THREE.Color(1.05, 0.42, 0.02),
  // HDR (bloom için >1)
  eLime: new THREE.Color(0.6, 3.6, 1.4),
  eGold: new THREE.Color(3.8, 2.8, 0.5),
  eFlame: new THREE.Color(3.6, 1.6, 0.2),
  eCoral: new THREE.Color(3.6, 0.5, 0.6),
  eBolt: new THREE.Color(2.2, 3.8, 4.2),
  eCyan: new THREE.Color(0.4, 3.4, 4.2),
};

// etiket konumu için ortak geçici vektörler (kare döngüsünde nesne üretimi yok)
const LV = { obj: new THREE.Vector3(), cam: new THREE.Vector3(), dir: new THREE.Vector3() };

/**
 * Durak etiketi: tuvalin üstünde düz bir DOM öğesi; her karede kapının ekran konumuna taşınır.
 * drei <Html> yerine kullanılır: o her etiket için ayrı bir React kökü açıp kapatıyordu
 * (React 19'da "synchronously unmount a root" hatası). Burada React kökü yok, DOM elle kurulur.
 */
function GateLabel({ position, text, gold, soldOut, playing }: { position: [number, number, number]; text: string; gold: boolean; soldOut: boolean; playing: boolean }) {
  const group = useRef<THREE.Group>(null);
  const { gl, camera, size, events } = useThree();
  const target = (events.connected as HTMLElement | undefined) ?? gl.domElement.parentElement;
  const [dom] = useState(() => {
    const el = document.createElement('div');
    el.style.cssText = 'position:absolute;top:0;left:0;z-index:0;transform-origin:0 0;';
    const box = document.createElement('div');
    box.style.cssText = 'position:absolute;transform:translate3d(-50%,-50%,0);pointer-events:none;transition:opacity .3s;';
    const pill = document.createElement('div');
    pill.className = 'whitespace-nowrap rounded-full px-3 py-1 font-display text-[20px] font-bold';
    pill.style.color = '#1e1b4b';
    pill.style.boxShadow = '0 4px 0 rgba(30,27,75,.25)';
    const label = document.createElement('span');
    const badge = document.createElement('span');
    badge.className = 'ml-2 rounded-full bg-coral px-2 text-[14px] text-white';
    badge.textContent = 'TÜKENDİ';
    pill.append(label, badge);
    box.append(pill);
    el.append(box);
    // x/y ilk karede mutlaka güncellensin diye ekran dışı bir değerle başlar (NaN karşılaştırması hep false döner)
    return { el, box, pill, label, badge, x: -1e9, y: -1e9, shown: true };
  });

  useLayoutEffect(() => {
    if (!target) return;
    target.appendChild(dom.el);
    return () => dom.el.remove();
  }, [target, dom]);

  useLayoutEffect(() => {
    dom.label.textContent = text;
    dom.pill.style.background = gold ? '#ffd32a' : '#ffffff';
    dom.badge.style.display = soldOut ? '' : 'none';
    dom.box.style.opacity = playing ? '1' : '0';
  }, [dom, text, gold, soldOut, playing]);

  useFrame(() => {
    const g = group.current;
    // bekleme ekranında etiketler görünmez (opacity 0): kamera salınımı için her karede konum yazmaya gerek yok
    if (!g || !playing) return;
    g.updateWorldMatrix(true, false);
    const obj = LV.obj.setFromMatrixPosition(g.matrixWorld);
    // kameranın arkasındaysa gizle (drei Html ile aynı kural)
    // zirve sahnesinde son kapının etiketi ödülün önünden çekilir (konum project() ile bozulmadan önce okunur)
    const atSummit = frame.victoryY !== null && Math.abs(obj.y - frame.victoryY) < 2;
    const behind = atSummit || LV.cam.setFromMatrixPosition(camera.matrixWorld).subVectors(obj, LV.cam).angleTo(camera.getWorldDirection(LV.dir)) > Math.PI / 2;
    if (behind === dom.shown) {
      dom.shown = !behind;
      dom.el.style.display = behind ? 'none' : 'block';
    }
    obj.project(camera);
    const x = (obj.x + 1) * size.width * 0.5;
    const y = (1 - obj.y) * size.height * 0.5;
    if (Math.abs(x - dom.x) > 0.001 || Math.abs(y - dom.y) > 0.001) {
      dom.x = x;
      dom.y = y;
      dom.el.style.transform = `translate3d(${x}px,${y}px,0)`;
    }
  });

  return <group ref={group} position={position} />;
}

/** Kapı üzerinde akan enerji şeritleri (GLSL): torus uv.x boyunca kayan, keskin uçlu ışık paketleri */
function energyMaterial(dir: number) {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    toneMapped: false,
    fog: false,
    uniforms: { uTime: { value: 0 }, uFlow: { value: 0 }, uColor: { value: new THREE.Color() }, uAmp: { value: 0 }, uDir: { value: dir } },
    vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
    fragmentShader: `
      uniform float uTime; uniform float uFlow; uniform vec3 uColor; uniform float uAmp; uniform float uDir; varying vec2 vUv;
      void main(){
        float x = vUv.x * 9.0 - uFlow * uDir;
        float pk = fract(x);
        float head = smoothstep(0.0, 0.08, pk) * (1.0 - smoothstep(0.08, 0.7, pk));   // keskin baş, uzun kuyruk
        float core = 1.0 - smoothstep(0.0, 0.5, abs(vUv.y - 0.5) * 2.0);              // tüp ortası parlak
        float shimmer = 0.75 + 0.25 * sin(vUv.x * 80.0 + uTime * 20.0);
        float a = (head * 1.4 + 0.18) * core * shimmer * uAmp;
        gl_FragColor = vec4(uColor * a, 1.0);
      }`,
  });
}

/** Genişleyen şok dalgası diski: kenarı parlak, içi saydam halka profili */
function shockDiscMaterial() {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
    toneMapped: false,
    fog: false,
    uniforms: { uColor: { value: new THREE.Color() }, uFade: { value: 0 }, uThick: { value: 0.12 } },
    vertexShader: 'varying vec2 vP; void main(){ vP = position.xy; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
    fragmentShader: `
      uniform vec3 uColor; uniform float uFade; uniform float uThick; varying vec2 vP;
      void main(){
        float r = length(vP);
        float ring = smoothstep(1.0 - uThick, 1.0 - uThick * 0.35, r) * (1.0 - smoothstep(1.0 - uThick * 0.35, 1.0, r));
        float inner = smoothstep(0.2, 1.0, r) * 0.07;
        gl_FragColor = vec4(uColor * (ring * 0.9 + inner) * uFade * uFade, 1.0);
      }`,
  });
}

/**
 * Durak kapıları:
 * - her durakta 3D torus geçit + hale; geçildiğinde yavaş sönen ışık izi
 * - aktif kapıda iki zıt yönlü GLSL enerji akımı (roket yaklaştıkça hızlanır)
 * - hedef bölgesine girince halka içinde manyetik elektrik kıvılcımları
 * - tam isabette 3D şok dalgası diski + torus dalgası
 */
export function Gates({ settings, playing }: { settings: Settings; playing: boolean }) {
  const n = settings.stages.length;
  const rings = useRef<(THREE.Mesh | null)[]>([]);
  const halos = useRef<(THREE.Mesh | null)[]>([]);
  const arcA = useRef<THREE.Mesh>(null);
  const arcB = useRef<THREE.Mesh>(null);
  const zone = useRef<THREE.Mesh>(null);
  const zoneEdgeT = useRef<THREE.Mesh>(null);
  const zoneEdgeB = useRef<THREE.Mesh>(null);
  const boltRef = useRef<THREE.LineSegments>(null);
  const discRefs = useRef<(THREE.Mesh | null)[]>([]);
  const torusShockRefs = useRef<(THREE.Mesh | null)[]>([]);

  const snaps = useMemo(() => Array.from({ length: n }, () => new Spring(1, 520, 11)), [n]);
  const passedAt = useRef<number[]>(Array(n).fill(-10));
  const flow = useRef({ a: 0, b: 0, boltT: 0 });
  // şok dalgaları: sabit havuz
  const shocks = useMemo(() => ({ y: new Float32Array(SHOCKS), t0: new Float32Array(SHOCKS).fill(-10), gold: new Uint8Array(SHOCKS), next: 0 }), []);

  const ringMats = useMemo(
    () =>
      Array.from({ length: n }, (_, i) =>
        new THREE.MeshStandardMaterial({ color: i >= 6 ? PALETTE.gold : '#ffffff', emissive: i >= 6 ? PALETTE.gold : PALETTE.teal, emissiveIntensity: 0.6, roughness: 0.25, metalness: 0.3 }),
      ),
    [n],
  );
  const haloMats = useMemo(() => Array.from({ length: n }, () => new THREE.MeshBasicMaterial({ color: PALETTE.teal, transparent: true, opacity: 0.25, blending: THREE.AdditiveBlending, depthWrite: false, fog: false })), [n]);
  const energyA = useMemo(() => energyMaterial(1), []);
  const energyB = useMemo(() => energyMaterial(-1), []);
  const zoneMat = useMemo(() => new THREE.MeshBasicMaterial({ color: PALETTE.gold, transparent: true, opacity: 0.22, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, depthWrite: false, fog: false }), []);
  const edgeMat = useMemo(() => new THREE.MeshBasicMaterial({ color: PALETTE.gold, toneMapped: false, fog: false }), []);
  const discMats = useMemo(() => Array.from({ length: SHOCKS }, () => shockDiscMaterial()), []);
  const torusShockMats = useMemo(() => Array.from({ length: SHOCKS }, () => new THREE.MeshBasicMaterial({ transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false, fog: false })), []);
  const boltGeo = useMemo(() => {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(BOLTS * SEGS * 2 * 3), 3).setUsage(THREE.DynamicDrawUsage));
    return g;
  }, []);
  const boltMat = useMemo(() => new THREE.LineBasicMaterial({ color: C.eBolt, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false, fog: false }), []);

  useEffect(
    () =>
      sceneBus.on((e) => {
        if (e.type !== 'hit') return;
        passedAt.current[e.index] = frame.time;
        snaps[e.index]?.kick(9);
        const k = shocks.next;
        shocks.next = (k + 1) % SHOCKS;
        shocks.y[k] = gateY(e.index);
        shocks.t0[k] = frame.time;
        shocks.gold[k] = e.grade === 'perfect' ? 1 : e.grade === 'close' ? 2 : 0; // 1 altın · 0 yeşil · 2 turuncu
      }),
    [snaps, shocks],
  );

  useFrame(() => {
    const v = frame.v;
    const t = frame.time;
    const dt = frame.dt;
    for (let i = 0; i < n; i++) {
      const m = ringMats[i];
      const h = haloMats[i];
      const passed = v ? i < v.passed : false;
      const cur = v ? i === v.stageIdx && v.phase !== 'hit' && v.phase !== 'decision' && v.phase !== 'done' : i === 0;
      const big = i >= 6;
      const lock = cur && !!v && v.inZone;
      const early = i < 3; // aydınlık gökyüzü durakları
      const near = cur && v ? Math.max(0, 1 - Math.abs(gateY(i) - frame.rocketY) / 5.6) : 0;
      const base = passed || lock ? C.lime : big ? C.gold : early ? C.early : C.teal;
      m.emissive.copy(base);
      m.color.copy(passed || lock ? C.lime : big ? C.gold : early ? C.early : C.white);
      m.emissiveIntensity = lock ? 2.6 : passed ? 0.9 : cur ? 0.7 + near * 1.3 + Math.sin(t * 6) * 0.15 : 0.35;
      h.color.copy(base);
      const trail = Math.exp(-(t - passedAt.current[i]) * 1.1);
      h.opacity = lock ? 0.55 + Math.sin(t * 20) * 0.1 : cur ? 0.15 + near * 0.3 : passed ? 0.12 + trail * 0.6 : 0.06;
      const aligned = lock && Math.abs(gateY(i) - frame.rocketY) < 0.35;
      if (aligned) m.emissiveIntensity = 3.6;
      const sc = snaps[i].step(aligned ? 0.86 : lock ? 0.95 : 1, dt);
      const ring = rings.current[i];
      const halo = halos.current[i];
      // zirve sahnesi: son kapı ödülün önünden çekilir
      const hide = frame.victoryY !== null && i === n - 1;
      if (ring) ring.visible = !hide;
      if (halo) halo.visible = !hide;
      if (ring) ring.scale.setScalar(sc);
      if (halo) halo.scale.setScalar(sc * (1 + trail * 0.35) + Math.sin(t * 3 + i) * 0.02);
    }

    // ---- aktif kapı: GLSL enerji akımları
    const idx = v ? v.stageIdx : 0;
    const active = !!v && (v.phase === 'approach' || v.phase === 'countdown' || v.phase === 'fail');
    const a = arcA.current!;
    const b = arcB.current!;
    a.visible = b.visible = active;
    const f = flow.current;
    if (active) {
      const gy = gateY(idx);
      const near = Math.max(0, 1 - Math.abs(gy - frame.rocketY) / 5.6);
      a.position.y = b.position.y = gy;
      const spin = 1 + near * near * 7 + (v!.inZone ? 4 : 0);
      f.a += dt * spin * 0.9;
      f.b += dt * spin * 1.15;
      a.rotation.z = f.a * 0.6;
      b.rotation.z = -f.b * 0.6;
      const s = 0.82 + near * 0.06;
      a.scale.setScalar(s);
      b.scale.setScalar(s * 0.86);
      const col = v!.inZone ? C.eLime : v!.phase === 'fail' ? C.eCoral : idx >= 6 ? C.eGold : C.eFlame;
      const amp = 0.35 + near * 0.9 + (v!.inZone ? 0.6 : 0);
      (energyA.uniforms.uColor.value as THREE.Color).copy(col);
      (energyB.uniforms.uColor.value as THREE.Color).copy(col);
      energyA.uniforms.uAmp.value = energyB.uniforms.uAmp.value = amp;
      energyA.uniforms.uTime.value = energyB.uniforms.uTime.value = frame.shaderTime;
      energyA.uniforms.uFlow.value = f.a * 2;
      energyB.uniforms.uFlow.value = f.b * 2;
    }

    // ---- manyetik elektrik kıvılcımları (hedef bölgesindeyken)
    const bolts = boltRef.current!;
    const zap = active && v!.inZone;
    bolts.visible = zap;
    if (zap) {
      f.boltT -= dt;
      if (f.boltT <= 0) {
        f.boltT = 0.045; // ~22 Hz yeniden çakma
        const arr = (boltGeo.attributes.position as THREE.BufferAttribute).array as Float32Array;
        const gy = gateY(idx);
        const ry = frame.rocketY - 0.55;
        let o = 0;
        for (let k = 0; k < BOLTS; k++) {
          const ang = Math.random() * Math.PI * 2;
          const x0 = Math.cos(ang) * R * 0.92;
          const z0 = Math.sin(ang) * R * 0.92;
          const x1 = Math.cos(ang) * 0.34;
          const z1 = Math.sin(ang) * 0.34;
          let px = x0;
          let py = gy;
          let pz = z0;
          for (let sgm = 1; sgm <= SEGS; sgm++) {
            const u = sgm / SEGS;
            const jit = sgm === SEGS ? 0 : 0.14;
            const nx = x0 + (x1 - x0) * u + (Math.random() - 0.5) * jit;
            const ny = gy + (ry - gy) * u + (Math.random() - 0.5) * jit;
            const nzv = z0 + (z1 - z0) * u + (Math.random() - 0.5) * jit;
            arr[o++] = px;
            arr[o++] = py;
            arr[o++] = pz;
            arr[o++] = nx;
            arr[o++] = ny;
            arr[o++] = nzv;
            px = nx;
            py = ny;
            pz = nzv;
          }
        }
        boltGeo.attributes.position.needsUpdate = true;
      }
      boltMat.opacity = 0.55 + Math.random() * 0.45;
    }

    // ---- hedef bölgesi silindiri (zamanlama penceresi)
    const z = zone.current!;
    const showZone = !!v && v.zoneTop !== null && v.zoneBot !== null;
    z.visible = zoneEdgeT.current!.visible = zoneEdgeB.current!.visible = showZone;
    if (showZone) {
      const top = -v!.zoneTop! * U;
      const bot = -v!.zoneBot! * U;
      const h = Math.max(0.04, top - bot);
      z.position.y = (top + bot) / 2;
      zoneEdgeT.current!.position.y = top;
      zoneEdgeB.current!.position.y = bot;
      const col = v!.inZone ? C.lime : v!.phase === 'fail' ? C.coral : idx < 3 ? C.early : C.gold;
      zoneMat.color.copy(col);
      edgeMat.color.copy(v!.inZone ? C.eLime : v!.phase === 'fail' ? C.eCoral : idx < 3 ? C.edgeDay : C.eGold);
      // aydınlık gökyüzünde toplamalı karışım görünmez olur → normal karışım, daha yüksek opaklık
      zoneMat.blending = idx < 3 ? THREE.NormalBlending : THREE.AdditiveBlending;
      zoneMat.opacity = (v!.inZone ? 0.45 + Math.sin(t * 24) * 0.08 : 0.2 + Math.sin(t * 4) * 0.04) * (idx < 3 ? 1.6 : 1);
      const br = 1 + Math.sin(t * 4) * 0.02;
      z.scale.set(br, h, br);
    }

    // ---- şok dalgaları: disk + torus
    for (let k = 0; k < SHOCKS; k++) {
      const disc = discRefs.current[k];
      const tor = torusShockRefs.current[k];
      if (!disc || !tor) continue;
      const age = t - shocks.t0[k];
      if (age < 0 || age > 0.8) {
        disc.visible = tor.visible = false;
        continue;
      }
      const u = age / 0.8;
      const e = 1 - Math.pow(1 - u, 3);
      disc.visible = tor.visible = true;
      disc.position.y = tor.position.y = shocks.y[k];
      disc.scale.setScalar(R * (1 + e * 2.4));
      tor.scale.setScalar(1 + e * 1.5);
      const dm = discMats[k];
      const perfect = shocks.gold[k] === 1;
      const sc = perfect ? C.eGold : shocks.gold[k] === 2 ? C.eFlame : C.eLime;
      // PERFECT: çift renkli şok dalgası — camgöbeği disk + altın halka (daha geniş yayılır)
      (dm.uniforms.uColor.value as THREE.Color).copy(perfect ? C.eCyan : sc);
      dm.uniforms.uFade.value = 1 - u;
      dm.uniforms.uThick.value = 0.25 - u * 0.15;
      if (perfect) disc.scale.setScalar(R * (1 + e * 3.2));
      torusShockMats[k].color.copy(sc);
      torusShockMats[k].opacity = (1 - u) * (1 - u) * 0.6;
    }
  });

  return (
    <group>
      {settings.stages.map((st, i) => (
        <group key={i} position={[0, gateY(i), 0]}>
          <mesh
            ref={(el) => {
              rings.current[i] = el;
            }}
            rotation={[Math.PI / 2, 0, 0]}
            material={ringMats[i]}
          >
            <torusGeometry args={[R, i >= 6 ? 0.1 : 0.075, 16, 48]} />
          </mesh>
          <mesh
            ref={(el) => {
              halos.current[i] = el;
            }}
            rotation={[Math.PI / 2, 0, 0]}
            material={haloMats[i]}
          >
            <torusGeometry args={[R, 0.22, 12, 48]} />
          </mesh>
          <GateLabel position={[-R - 0.35, 0.05, 0]} text={i === n - 1 ? '👑 ZİRVE' : `DURAK ${i + 1}`} gold={i >= 6} soldOut={st.stock <= 0} playing={playing} />
        </group>
      ))}

      <mesh ref={arcA} rotation-x={Math.PI / 2} material={energyA} visible={false}>
        <torusGeometry args={[R, 0.075, 10, 96]} />
      </mesh>
      <mesh ref={arcB} rotation-x={Math.PI / 2} material={energyB} visible={false}>
        <torusGeometry args={[R, 0.06, 10, 96]} />
      </mesh>

      <lineSegments ref={boltRef} geometry={boltGeo} material={boltMat} visible={false} frustumCulled={false} />

      <mesh ref={zone} material={zoneMat} visible={false}>
        <cylinderGeometry args={[R * 0.98, R * 0.98, 1, 40, 1, true]} />
      </mesh>
      <mesh ref={zoneEdgeT} rotation-x={Math.PI / 2} material={edgeMat} visible={false}>
        <torusGeometry args={[R * 0.98, 0.025, 6, 48]} />
      </mesh>
      <mesh ref={zoneEdgeB} rotation-x={Math.PI / 2} material={edgeMat} visible={false}>
        <torusGeometry args={[R * 0.98, 0.025, 6, 48]} />
      </mesh>

      {discMats.map((m, k) => (
        <mesh
          key={`d${k}`}
          ref={(el) => {
            discRefs.current[k] = el;
          }}
          rotation-x={-Math.PI / 2}
          material={m}
          visible={false}
        >
          <circleGeometry args={[1, 64]} />
        </mesh>
      ))}
      {torusShockMats.map((m, k) => (
        <mesh
          key={`t${k}`}
          ref={(el) => {
            torusShockRefs.current[k] = el;
          }}
          rotation-x={Math.PI / 2}
          material={m}
          visible={false}
        >
          <torusGeometry args={[R, 0.06, 8, 48]} />
        </mesh>
      ))}
    </group>
  );
}
