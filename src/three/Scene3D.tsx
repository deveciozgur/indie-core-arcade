import { useEffect, useMemo, useRef } from 'react';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { sceneBus } from '../game/bus';
import { telemetry } from '../game/engine';
import type { Settings } from '../lib/types';
import { clamp01, DampedShake, easeInOut, easeOutBack, Spring } from './anim';
import { Effects } from './Effects';
import { Fx } from './Fx';
import { frame, hitStopFor, U } from './frame';
import { Gates } from './Gates';
import { LaunchPad } from './LaunchPad';
import { buildPedestal, buildPrize } from './prizes';
import { heartbeatPulse } from './tension';
import { Rocket } from './Rocket';
import { SpeedLines } from './SpeedLines';
import { Trail } from './Trail';
import { World } from './World';

/** Çevrimdışı "stüdyo HDRI": RoomEnvironment → PMREM (PBR yansımaları için) */
export function StudioEnv({ intensity = 0.8 }: { intensity?: number }) {
  const { gl, scene } = useThree();
  useEffect(() => {
    const pmrem = new THREE.PMREMGenerator(gl);
    const env = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    scene.environment = env;
    scene.environmentIntensity = intensity;
    return () => {
      scene.environment = null;
      env.dispose();
      pmrem.dispose();
    };
  }, [gl, scene, intensity]);
  return null;
}

/**
 * Shader ön-derleme: gizli nesneler (zafer sahnesi, şok dalgaları, kıvılcımlar, iz...) ilk kez
 * göründüğünde GPU program derlemesi kare takılmasına yol açar. Açılışta hepsini geçici olarak
 * görünür yapıp derliyoruz → oyun sırasında takılma olmaz.
 */
function Precompile() {
  const { gl, scene, camera } = useThree();
  useEffect(() => {
    const id = requestAnimationFrame(() => {
      const hidden: THREE.Object3D[] = [];
      scene.traverse((o) => {
        if (!o.visible) {
          hidden.push(o);
          o.visible = true;
        }
      });
      try {
        gl.compile(scene, camera);
      } finally {
        for (const o of hidden) o.visible = false;
      }
    });
    return () => cancelAnimationFrame(id);
  }, [gl, scene, camera]);
  return null;
}

/** GPU sürücüsü sıfırlanırsa (WebGL context lost) siyah ekranda kalma: 3 sn sonra kontrollü yeniden yükle */
function ContextGuard() {
  const { gl } = useThree();
  useEffect(() => {
    const el = gl.domElement;
    let timer: number | null = null;
    const lost = (e: Event) => {
      e.preventDefault();
      console.error('WebGL bağlamı kaybedildi; sayfa yeniden yüklenecek');
      timer = window.setTimeout(() => location.reload(), 3000);
    };
    const restored = () => {
      if (timer) clearTimeout(timer);
      timer = null;
    };
    el.addEventListener('webglcontextlost', lost);
    el.addEventListener('webglcontextrestored', restored);
    return () => {
      el.removeEventListener('webglcontextlost', lost);
      el.removeEventListener('webglcontextrestored', restored);
      if (timer) clearTimeout(timer);
    };
  }, [gl]);
  return null;
}

/** Motor durumunu kare başına okur (tüm bileşenlerden önce) */
function FrameSync() {
  useEffect(
    () =>
      sceneBus.on((e) => {
        if (e.type === 'summit') {
          frame.victoryY = frame.rocketY;
          frame.victoryAt = frame.time;
        }
        if (e.type === 'countdown' && e.n === 3) frame.victoryY = null;
        // Hit-Stop: 35 ms (≈2 kare) hareket dondurma; PERFECT'te 40 ms
        if (e.type === 'hit') frame.hitStopUntil = frame.time + hitStopFor(e.grade);
      }),
    [],
  );
  useFrame((_, dt) => {
    frame.dt = Math.min(0.05, dt);
    frame.time += frame.dt;
    const e = sceneBus.engine;
    const v = e ? e.view : null;
    frame.v = v;
    if (!v) frame.victoryY = null;
    const wasFrozen = frame.frozen;
    frame.frozen = frame.time < frame.hitStopUntil;
    if (wasFrozen && !frame.frozen) frame.releasedAt = frame.time;
    frame.mdt = frame.frozen ? 0 : frame.dt;
    const prev = frame.rocketY;
    // donma sırasında roket yerinde kalır; bitince motorun gerçek konumuna "fırlar" (zamanlama motor tarafında, etkilenmez)
    if (!frame.frozen) frame.rocketY = v ? -v.rocketY * U : 0;
    const sp = Math.abs(frame.rocketY - prev) / Math.max(0.001, frame.dt);
    frame.speed += (Math.min(sp, 40) - frame.speed) * Math.min(1, frame.dt * 6);
    frame.focusY = frame.victoryY ?? frame.rocketY;
  }, -2);
  return null;
}

/**
 * Sinematograf kamera:
 * - yaylı takip + hızla artan gecikme (roket hızlanınca kamera geride kalır, yavaşlayınca yakalar)
 * - her başarılı durakta FOV 50 → 62 → 50 "speed boost" darbesi
 * - ateşlemede dikey, yanmada yatay sönümlü harmonik sarsıntı
 * - zirvede roket ve PS5 etrafında yörünge (victory orbit)
 */
function CameraRig() {
  const { camera } = useThree();
  const rig = useRef({
    y: new Spring(0, 34, 9.5),
    z: new Spring(7, 16, 8),
    x: new Spring(0, 20, 9),
    fov: new Spring(50, 70, 11),
    look: new Spring(0, 40, 11),
    boostUntil: -10,
    boostFov: 62,
    orbit: 0,
  });
  const shakeV = useMemo(() => new DampedShake(14, 6), []);
  const shakeH = useMemo(() => new DampedShake(11, 4.5), []);

  useEffect(
    () =>
      sceneBus.on((e) => {
        const t = frame.time;
        // kalkış: hafif titreşim
        if (e.type === 'countdown' && e.n === 0) shakeV.hit(t, 0.12);
        if (e.type === 'hit') {
          // kaliteye göre kamera darbesi: MÜKEMMEL en güçlü
          const hs = hitStopFor(e.grade);
          rig.current.boostUntil = t + hs + (e.grade === 'perfect' ? 0.16 : 0.12);
          rig.current.boostFov = e.grade === 'perfect' ? 65 : e.grade === 'great' ? 62 : 59;
          // kademeli sarsıntı: yüksek duraklarda (6–8) daha tok darbe
          const heavy = e.index >= 5 ? 1.25 + (e.index - 5) * 0.2 : 1;
          shakeV.hit(t + hs, (e.grade === 'perfect' ? 0.15 : e.grade === 'great' ? 0.08 : 0.05) * heavy);
          if (e.grade === 'close') shakeH.hit(t + hs, 0.06);
          if (e.index >= 5) shakeH.hit(t + hs, 0.03 * heavy);
        }
        if (e.type === 'fail') shakeH.hit(t, 0.28);
        if (e.type === 'summit') shakeV.hit(t, 0.2);
      }),
    [shakeV, shakeH],
  );

  useFrame(() => {
    const cam = camera as THREE.PerspectiveCamera;
    const dt = frame.mdt; // hit-stop sırasında kamera da donar
    const t = frame.time;
    const r = rig.current;
    const playing = !!frame.v;
    const victory = frame.victoryY !== null;

    let ty: number;
    let tz: number;
    let tx = 0;
    let lookY: number;
    let fovT = 50;

    if (victory) {
      // yörünge çekimi: zirve noktasının etrafında yavaş pan
      const vt = t - frame.victoryAt;
      r.orbit += dt * (0.25 + Math.min(1, vt) * 0.2);
      const R = 9.5;
      tx = Math.sin(r.orbit) * R;
      tz = Math.cos(r.orbit) * R;
      ty = frame.victoryY! + 1.1;
      lookY = frame.victoryY! + 0.25;
      fovT = 46;
    } else if (playing) {
      // gecikme: hız arttıkça kamera geride kalır, yavaşlayınca yakalar
      const lag = Math.min(0.8, frame.speed * 0.045);
      ty = frame.rocketY + 1.6 - lag;
      lookY = ty;
      tz = 12;
      r.orbit = 0;
      fovT = 50 + Math.min(4, frame.speed * 0.25);
      if (sceneBus.demo) {
        // Attract demo: yavaş salınan sinematik yan açılar (oyunda kamera sabit kalır)
        tx = Math.sin(t * 0.32) * 2.6;
        tz = 11 + Math.cos(t * 0.23) * 1.8;
        fovT += Math.sin(t * 0.41) * 2;
      } else {
        // Kritik duraklar (7 & 8): dramatik yakınlaşma — yaklaşırken kamera rokete sokulur (Durak 8 daha yakın)
        const cv = frame.v!;
        if (cv.stageIdx >= 6 && (cv.phase === 'approach' || cv.phase === 'decision')) {
          tz = cv.stageIdx >= 7 ? 9.2 : 10.2;
          fovT -= 2;
        }
      }
    } else {
      // bekleme: kahraman çekimi
      ty = frame.rocketY - 0.5;
      lookY = ty;
      tz = 6.8;
      tx = Math.sin(t * 0.35) * 0.9;
      r.orbit = 0;
    }
    if (t < r.boostUntil && t >= r.boostUntil - 0.2) fovT = r.boostFov;
    // Durak 7–8 gerilimi: kalp atışı ritminde hafif kamera nabzı (FOV içeri çekilir)
    let pulse = 0;
    // + hedefe yaklaştıkça artan mikro titreşim (el kamerası hissi; birkaç piksel, hit-stop'ta donar)
    let jx = 0;
    let jy = 0;
    if (frame.v && frame.v.phase === 'approach' && frame.v.stageIdx >= 6) {
      pulse = heartbeatPulse(t, frame.v.stageIdx);
      if (!sceneBus.demo && !frame.frozen) {
        const st = sceneBus.runtime?.[frame.v.stageIdx];
        const prox = st ? Math.min(1, frame.v.phaseT / st.speedMs) : 0;
        const amp = (frame.v.stageIdx >= 7 ? 0.028 : 0.018) * (0.35 + 0.65 * prox * prox);
        jx = (Math.sin(t * 47.3) * 0.6 + Math.sin(t * 83.1 + 1.7) * 0.4) * amp;
        jy = (Math.sin(t * 53.9 + 0.6) * 0.6 + Math.sin(t * 71.7 + 2.9) * 0.4) * amp;
      }
    }

    const y = r.y.step(ty, dt);
    const ly = r.look.step(lookY, dt);
    const z = r.z.step(tz, dt);
    const x = r.x.step(tx, dt);
    const sv = shakeV.value(t);
    const sh = shakeH.value(t);
    cam.position.set(x + sh + jx, y - (playing && !victory ? 0.8 : 0.15) + sv + jy, z);
    cam.lookAt(victory ? 0 : x * 0.15 + sh * 0.5, ly + sv * 0.5, 0);
    const f = r.fov.step(fovT, dt) - pulse * 1.1;
    if (Math.abs(cam.fov - f) > 0.005) {
      cam.fov = f;
      cam.updateProjectionMatrix();
    }
  });
  return null;
}

/** Zirve: 3D PS5 kavisli yörüngeyle merkeze uçar, gururla döner; etrafında altın halkalar ve yıldızlar */
function VictoryPrize() {
  const root = useRef<THREE.Group>(null);
  const model = useRef<THREE.Group>(null);
  // ışık sayısı değişirse tüm materyaller yeniden derlenir → ışık hep sahnede, yalnız yoğunluğu değişir
  const vLight = useRef<THREE.PointLight>(null);
  const rings = useRef<THREE.Group>(null);
  const stars = useRef<THREE.Group>(null);
  const ps5 = useMemo(() => {
    const g = new THREE.Group();
    g.add(buildPrize(7));
    g.add(buildPedestal());
    return g;
  }, []);
  const starGeo = useMemo(() => {
    const s = new THREE.Shape();
    for (let i = 0; i < 10; i++) {
      const r = i % 2 ? 0.07 : 0.16;
      const a = Math.PI / 2 + (i * Math.PI) / 5;
      if (i === 0) s.moveTo(Math.cos(a) * r, Math.sin(a) * r);
      else s.lineTo(Math.cos(a) * r, Math.sin(a) * r);
    }
    const g = new THREE.ExtrudeGeometry(s, { depth: 0.04, bevelEnabled: true, bevelSize: 0.015, bevelThickness: 0.015, bevelSegments: 2 });
    g.center();
    return g;
  }, []);
  const bez = useMemo(() => new THREE.QuadraticBezierCurve3(new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()), []);
  const pt = useMemo(() => new THREE.Vector3(), []);
  const goldMat = useMemo(() => new THREE.MeshStandardMaterial({ color: '#ffd32a', metalness: 0.8, roughness: 0.2, emissive: '#ffb300', emissiveIntensity: 2.4 }), []);
  const starMat = useMemo(() => new THREE.MeshStandardMaterial({ color: '#fff3b0', metalness: 0.5, roughness: 0.25, emissive: '#ffd32a', emissiveIntensity: 3.2 }), []);

  useFrame(() => {
    const g = root.current!;
    const show = frame.victoryY !== null && !(sceneBus.runtime?.[7]?.soldOut ?? false);
    g.visible = show;
    const L = vLight.current!;
    L.intensity = show ? 10 : 0;
    if (!show) return;
    const t = frame.time;
    const vt = t - frame.victoryAt;
    const Y = frame.victoryY!;
    // kavisli uçuş (arc trajectory): sağ alttan yukarı yay çizip merkeze
    bez.v0.set(7, Y - 5, 4);
    bez.v1.set(6, Y + 3.5, 2);
    bez.v2.set(0, Y + 0.15, 0);
    const u = clamp01(vt / 1.5);
    g.position.copy(bez.getPoint(easeInOut(u), pt));
    L.position.set(g.position.x, g.position.y + 1.5, g.position.z + 2);
    g.scale.setScalar(Math.max(0.01, 0.15 + easeOutBack(u) * 0.62));
    const m = model.current!;
    m.rotation.y = vt * (u < 1 ? 5 : 1.1) + Math.sin(vt * 1.3) * 0.15;
    m.position.y = u >= 1 ? Math.sin((vt - 1.5) * 1.6) * 0.08 : 0;
    const rg = rings.current!;
    rg.children[0].rotation.z = t * 1.4;
    rg.children[1].rotation.z = -t * 1.1;
    rg.children[2].rotation.y = t * 0.8;
    rg.scale.setScalar(Math.max(0.001, easeOutBack(clamp01((vt - 0.9) / 0.5))));
    const sg = stars.current!;
    sg.rotation.y = t * 1.2;
    for (let i = 0; i < sg.children.length; i++) {
      const c = sg.children[i];
      c.rotation.set(t * 2 + i, t * 3 + i, 0);
      c.position.y = Math.sin(t * 2 + i) * 0.35;
    }
    sg.scale.setScalar(Math.max(0.001, easeOutBack(clamp01((vt - 1.1) / 0.5))));
  });

  return (
    <>
    <pointLight ref={vLight} color="#ffd32a" intensity={0} distance={8} />
    <group ref={root} visible={false}>
      <group ref={model}>
        <primitive object={ps5} />
      </group>
      <group ref={rings}>
        <mesh material={goldMat} rotation={[1.2, 0, 0]}>
          <torusGeometry args={[1.9, 0.045, 12, 64]} />
        </mesh>
        <mesh material={goldMat} rotation={[1.9, 0.5, 0]}>
          <torusGeometry args={[2.2, 0.035, 12, 64]} />
        </mesh>
        <mesh material={goldMat} rotation={[0.3, 0, 1.2]}>
          <torusGeometry args={[2.5, 0.03, 12, 64]} />
        </mesh>
      </group>
      <group ref={stars}>
        {Array.from({ length: 10 }).map((_, i) => {
          const a = (i / 10) * Math.PI * 2;
          return <mesh key={i} geometry={starGeo} material={starMat} position={[Math.cos(a) * 2.2, 0, Math.sin(a) * 2.2]} />;
        })}
      </group>
    </group>
    </>
  );
}

/** Şampiyon ekranı: roketin çevresinde dönen altın HDR halkalar + yumuşak parıltı (bloom ile parlar; ek ışık yok) */
function ChampionHalo() {
  const g = useRef<THREE.Group>(null);
  const k = useRef(0);
  const ringMat = useMemo(() => new THREE.MeshBasicMaterial({ color: new THREE.Color(3.2, 2.3, 0.5), transparent: true, opacity: 0.9, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false, fog: false }), []);
  const glowMat = useMemo(() => new THREE.MeshBasicMaterial({ color: new THREE.Color(1.6, 1.1, 0.2), transparent: true, opacity: 0.22, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false, fog: false }), []);
  useFrame(() => {
    const o = g.current!;
    k.current += ((sceneBus.champion ? 1 : 0) - k.current) * Math.min(1, frame.dt * 3);
    o.visible = k.current > 0.01;
    if (!o.visible) return;
    const t = frame.time;
    // zirvede PS5'in yanında değil, roketin üzerinde parlasın
    o.position.set(0, frame.rocketY + 0.1, 0);
    o.scale.setScalar(k.current * (1 + Math.sin(t * 3) * 0.04));
    o.children[0].rotation.set(1.25, 0, t * 1.6);
    o.children[1].rotation.set(1.85, t * 0.9, 0.4);
    o.children[2].rotation.set(0.35, t * 1.2, 1.1);
    ringMat.opacity = 0.9 * k.current;
    glowMat.opacity = (0.18 + Math.sin(t * 4) * 0.06) * k.current;
  });
  return (
    <group ref={g} visible={false}>
      <mesh material={ringMat}>
        <torusGeometry args={[1.35, 0.035, 10, 72]} />
      </mesh>
      <mesh material={ringMat}>
        <torusGeometry args={[1.6, 0.025, 10, 72]} />
      </mesh>
      <mesh material={ringMat}>
        <torusGeometry args={[1.85, 0.02, 10, 72]} />
      </mesh>
      <mesh material={glowMat}>
        <sphereGeometry args={[1.25, 24, 16]} />
      </mesh>
    </group>
  );
}

const _f = new THREE.Vector3();
const _r = new THREE.Vector3();
const _u = new THREE.Vector3();
const _p = new THREE.Vector3();
const _up = new THREE.Vector3(0, 1, 0);

// irtifa ışık paleti: yer (gündüz) → yörünge (karanlık ortam + neon kenar ışığı)
const L_LOW = { hemiSky: new THREE.Color('#dbeafe'), hemiGround: new THREE.Color('#6d5bd0'), rim: new THREE.Color('#bff6ff'), fill: new THREE.Color('#8f7dff') };
const L_HIGH = { hemiSky: new THREE.Color('#3a3f8f'), hemiGround: new THREE.Color('#2a1656'), rim: new THREE.Color('#3ee8ff'), fill: new THREE.Color('#d24dff') };

/** Key (sıcak) + Fill (mavi-mor) + Rim (kontur) ışıkları; key ışığı gölgeyi rokete odaklar.
 *  Yükseldikçe ortam ışığı kararır, rim ışığı neon camgöbeğine, fill ışığı neon pembeye döner (yörünge siluet ışığı).
 *  Yalnızca renk / yoğunluk değişir (ışık sayısı sabit → materyaller yeniden derlenmez). */
function Lights() {
  const key = useRef<THREE.DirectionalLight>(null);
  const rim = useRef<THREE.DirectionalLight>(null);
  const fill = useRef<THREE.DirectionalLight>(null);
  const hemi = useRef<THREE.HemisphereLight>(null);
  const altS = useRef(0);
  const { scene } = useThree();
  useEffect(() => {
    const tgt = new THREE.Object3D();
    scene.add(tgt);
    if (key.current) key.current.target = tgt;
    if (rim.current) rim.current.target = tgt;
    if (fill.current) fill.current.target = tgt;
    return () => {
      scene.remove(tgt);
    };
  }, [scene]);
  useFrame(() => {
    const y = frame.focusY - 0.8;
    const k = key.current!;
    // Gölge kamerasını gölge haritası texel ızgarasına kilitle: ışık roketi takip ederken
    // gölge kenarları her karede alt-texel kayıp titremez (shadow shimmering).
    const tx = 8 / 1024; // gölge kamerası genişliği (±4) / harita çözünürlüğü
    _f.set(-5, -7, -7).normalize();
    _r.crossVectors(_f, _up).normalize();
    _u.crossVectors(_r, _f);
    _p.set(0, y, 0);
    const dr = _p.dot(_r);
    const du = _p.dot(_u);
    _p.addScaledVector(_r, Math.round(dr / tx) * tx - dr).addScaledVector(_u, Math.round(du / tx) * tx - du);
    k.target.position.copy(_p);
    k.position.set(_p.x + 5, _p.y + 7, _p.z + 7);
    k.target.updateMatrixWorld();
    rim.current!.position.set(-3, y + 4, -8);
    fill.current!.position.set(-7, y + 1, 4);
    // irtifa ışığı (yumuşak geçiş)
    const target = telemetry.active ? telemetry.altitude : 0;
    altS.current += (target - altS.current) * Math.min(1, frame.dt * 2);
    const s = Math.max(0, Math.min(1, (altS.current - 0.45) / 0.45));
    const e = s * s * (3 - 2 * s);
    const h = hemi.current!;
    h.color.copy(L_LOW.hemiSky).lerp(L_HIGH.hemiSky, e);
    h.groundColor.copy(L_LOW.hemiGround).lerp(L_HIGH.hemiGround, e);
    h.intensity = 0.7 - 0.25 * e;
    rim.current!.color.copy(L_LOW.rim).lerp(L_HIGH.rim, e);
    rim.current!.intensity = 3.2 + 2.6 * e;
    fill.current!.color.copy(L_LOW.fill).lerp(L_HIGH.fill, e);
    fill.current!.intensity = 1.1 + 0.6 * e;
    k.intensity = 2.4 - 0.5 * e;
  });
  return (
    <>
      <hemisphereLight ref={hemi} args={['#dbeafe', '#6d5bd0', 0.7]} />
      <directionalLight
        ref={key}
        color="#fff1d6"
        intensity={2.4}
        castShadow
        shadow-mapSize-width={1024}
        shadow-mapSize-height={1024}
        shadow-camera-left={-4}
        shadow-camera-right={4}
        shadow-camera-top={4}
        shadow-camera-bottom={-4}
        shadow-camera-near={1}
        shadow-camera-far={25}
        shadow-bias={-0.0004}
        shadow-normalBias={0.02}
      />
      <directionalLight ref={fill} color="#8f7dff" intensity={1.1} />
      <directionalLight ref={rim} color="#bff6ff" intensity={3.2} />
    </>
  );
}

/** ESC menüsü: render döngüsünü durdur (son kare ekranda donar, GPU boşta kalır) / devam ettir */
function FrameloopControl({ paused }: { paused: boolean }) {
  const setFrameloop = useThree((s) => s.setFrameloop);
  useEffect(() => {
    setFrameloop(paused ? 'never' : 'always');
  }, [paused, setFrameloop]);
  return null;
}

/** Tam ekran gerçek zamanlı 3D sahne (HUD'un arkasında) */
export function Scene3D({ settings, playing, paused = false }: { settings: Settings; playing: boolean; paused?: boolean }) {
  return (
    <Canvas
      className="!absolute inset-0"
      style={{ pointerEvents: 'none' }}
      resize={{ offsetSize: true }}
      dpr={[1, 1.5]}
      shadows="soft"
      // alpha:false → canvas opak; olası boş/yarı saydam bir karede arkadaki sayfa (siyah) görünmez
      gl={{ antialias: false, alpha: false, powerPreference: 'high-performance', toneMapping: THREE.NoToneMapping, stencil: false }}
      camera={{ fov: 50, near: 0.1, far: 2000, position: [0, -0.65, 6.8] }}
    >
      <color attach="background" args={['#070913']} />
      <FrameloopControl paused={paused} />
      <FrameSync />
      <CameraRig />
      <Precompile />
      <ContextGuard />
      <StudioEnv intensity={0.7} />
      <Lights />
      <World />
      <LaunchPad />
      <Gates settings={settings} playing={playing} />
      <Rocket />
      <Trail />
      <Fx />
      <SpeedLines />
      <VictoryPrize />
      <ChampionHalo />
      {/* HDR bloom + ACES + renk düzeltme + vinyet */}
      <Effects />
    </Canvas>
  );
}
