import { memo, useEffect, useMemo, useRef } from 'react';
import { advance, Canvas, useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { sceneBus } from '../game/bus';
import { telemetry } from '../game/engine';
import { guardTick, useCinematic } from './quality';
import { horizonInto, skyInto, starVisibility } from './sky';
import { scheduleReload, webglAvailable } from '../lib/recovery';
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
import { stepPower } from './power';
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
 * Dinamik yansıma ortamı (PBR envMap): küçük bir "ortam sahnesi" — irtifaya göre renklenen gökyüzü kubbesi,
 * ufuk ışıltısı, 3 stüdyo softbox'ı (beyaz parlama) ve neon halka ışıkları — küp kameraya çizilir ve three.js'in
 * PMREM dönüşümüyle çevre haritası olur. Roket yükseldikçe (16 irtifa basamağı) yeniden çizilir: gökyüzü ve neon
 * renkleri gövdede yansır. Standart modda ilk harita donar. Hedefler sabittir (yeniden ayırma yok → sızıntı / takılma yok).
 */
function DynamicEnv() {
  const { gl, scene } = useThree();
  const cinematic = useCinematic();
  const st = useMemo(() => {
    const envScene = new THREE.Scene();
    const skyMat = new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      uniforms: { top: { value: new THREE.Color() }, bot: { value: new THREE.Color() }, band: { value: new THREE.Color() }, glow: { value: 0 } },
      vertexShader: 'varying vec3 vP; void main(){ vP = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
      fragmentShader: `uniform vec3 top; uniform vec3 bot; uniform vec3 band; uniform float glow; varying vec3 vP;
        void main(){ vec3 c = mix(bot, top, smoothstep(-0.35, 0.65, vP.y)); c += band * glow * exp(-pow((vP.y + 0.05) * 5.0, 2.0)) * 1.6; gl_FragColor = vec4(c, 1.0); }`,
    });
    const geos: THREE.BufferGeometry[] = [];
    const mats: THREE.Material[] = [skyMat];
    const sphere = new THREE.SphereGeometry(20, 32, 16);
    geos.push(sphere);
    envScene.add(new THREE.Mesh(sphere, skyMat));
    // stüdyo softbox'ları: clearcoat / metal yüzeylerde net beyaz parlama çizgileri
    const panel = new THREE.PlaneGeometry(1, 1);
    geos.push(panel);
    const softMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(5, 5, 5), side: THREE.DoubleSide });
    mats.push(softMat);
    for (const [w, h, x, y, z] of [
      [10, 4, 0, 14, 2],
      [5, 9, 13, 3, 8],
      [3, 10, -14, 2, -6],
    ]) {
      const m = new THREE.Mesh(panel, softMat);
      m.scale.set(w, h, 1);
      m.position.set(x, y, z);
      m.lookAt(0, 0, 0);
      envScene.add(m);
    }
    // neon halka ışıkları (durak kapılarının yansıması): camgöbeği alt halka + altın üst halka
    const ringGeo = new THREE.TorusGeometry(9, 0.35, 8, 64);
    geos.push(ringGeo);
    const ringA = new THREE.MeshBasicMaterial({ color: new THREE.Color() });
    const ringB = new THREE.MeshBasicMaterial({ color: new THREE.Color() });
    mats.push(ringA, ringB);
    const r1 = new THREE.Mesh(ringGeo, ringA);
    r1.rotation.x = Math.PI / 2;
    r1.position.y = -3;
    const r2 = new THREE.Mesh(ringGeo, ringB);
    r2.rotation.x = Math.PI / 2;
    r2.position.y = 5;
    r2.scale.setScalar(0.8);
    envScene.add(r1, r2);
    const fog = new THREE.Color();
    // sabit küp hedef + küp kamera: her güncellemede yeni bellek ayrılmaz; three.js PMREM dönüşümünü önbellekli
    // hedefine yeniden yazar (needsPMREMUpdate) → irtifa değişiminde kare takılması olmaz
    const cubeRT = new THREE.WebGLCubeRenderTarget(128, { type: THREE.HalfFloatType });
    const cubeCam = new THREE.CubeCamera(0.1, 100, cubeRT);
    return { envScene, skyMat, ringA, ringB, fog, geos, mats, cubeRT, cubeCam, bucket: -1 };
  }, [gl]);

  useEffect(() => {
    scene.environment = st.cubeRT.texture;
    scene.environmentIntensity = 0.75;
    return () => {
      scene.environment = null;
      st.cubeRT.dispose();
      for (const g of st.geos) g.dispose();
      for (const m of st.mats) m.dispose();
    };
  }, [st, scene]);

  useFrame(() => {
    const alt = telemetry.active ? telemetry.altitude : 0;
    const bucket = Math.round(alt * 16);
    if (bucket === st.bucket) return;
    if (!cinematic && st.bucket >= 0) return; // Standart: harita donar (yeniden üretim maliyeti yok)
    st.bucket = bucket;
    const a = bucket / 16;
    const u = st.skyMat.uniforms;
    skyInto(a, u.top.value as THREE.Color, u.bot.value as THREE.Color, st.fog);
    u.glow.value = horizonInto(a, u.band.value as THREE.Color);
    // neon yansımalar uzayda güçlenir (yörünge kenar ışığı hissi)
    const neon = 0.6 + a * 2.2;
    st.ringA.color.setRGB(0.2 * neon, 1.6 * neon, 2.0 * neon);
    st.ringB.color.setRGB(2.0 * neon * 0.7, 1.4 * neon * 0.7, 0.3 * neon * 0.7);
    st.cubeCam.update(gl, st.envScene);
    st.cubeRT.texture.needsPMREMUpdate = true;
  });
  return null;
}

/**
 * 3 katmanlı paralaks uzay tozu: ön planda çok seyrek ve soluk (alan derinliğiyle bulanır), ortada orta,
 * arkada yoğun. Katmanlar kameranın etrafında dikey olarak sarılır (her irtifada vardır); kamera yükseldikçe
 * derinlik farkından gerçek paralaks oluşur. Uzayda (Durak 4+) belirginleşir. Tek tampon, kare başına tahsis yok.
 */
function SpaceDust() {
  const { camera } = useThree();
  const layers = useMemo(() => {
    const dot = document.createElement('canvas');
    dot.width = dot.height = 32;
    const g = dot.getContext('2d')!;
    const grad = g.createRadialGradient(16, 16, 0, 16, 16, 16);
    grad.addColorStop(0, 'rgba(255,255,255,1)');
    grad.addColorStop(0.4, 'rgba(255,255,255,.55)');
    grad.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = grad;
    g.fillRect(0, 0, 32, 32);
    const tex = new THREE.CanvasTexture(dot);
    const H = 36;
    const spec: [count: number, z0: number, z1: number, w: number, size: number, opacity: number, color: string, drift: number][] = [
      [50, 4, 8.5, 6, 0.11, 0.16, '#d6ecff', 0.35], // ön plan: seyrek, iri, çok soluk
      [220, -4, 2, 14, 0.06, 0.34, '#bcd4ff', 0.18],
      [650, -30, -12, 40, 0.07, 0.6, '#ffffff', 0.06], // arka plan: yoğun
    ];
    return {
      tex,
      H,
      list: spec.map(([count, z0, z1, w, size, opacity, color, drift]) => {
        const base = new Float32Array(count * 3);
        for (let i = 0; i < count; i++) {
          base[i * 3] = (Math.random() * 2 - 1) * w;
          base[i * 3 + 1] = Math.random() * H;
          base[i * 3 + 2] = z0 + Math.random() * (z1 - z0);
        }
        const geo = new THREE.BufferGeometry();
        const pos = new THREE.BufferAttribute(new Float32Array(count * 3), 3).setUsage(THREE.DynamicDrawUsage);
        geo.setAttribute('position', pos);
        const mat = new THREE.PointsMaterial({ size, map: tex, color, transparent: true, opacity, depthWrite: false, blending: THREE.AdditiveBlending, sizeAttenuation: true, fog: false, toneMapped: false });
        return { base, geo, mat, pos, count, opacity, drift, off: 0 };
      }),
    };
  }, []);
  useEffect(
    () => () => {
      layers.tex.dispose();
      for (const l of layers.list) {
        l.geo.dispose();
        l.mat.dispose();
      }
    },
    [layers],
  );
  useFrame(() => {
    const cy = camera.position.y;
    const alt = telemetry.active ? telemetry.altitude : 0;
    const vis = 0.3 + 0.7 * starVisibility(alt);
    const H = layers.H;
    for (const l of layers.list) {
      l.off += frame.mdt * l.drift; // yavaş aşağı süzülme
      const arr = l.pos.array as Float32Array;
      for (let i = 0; i < l.count; i++) {
        const k = i * 3;
        let y = (l.base[k + 1] - l.off - cy) % H;
        if (y < 0) y += H;
        arr[k] = l.base[k];
        arr[k + 1] = cy - H / 2 + y;
        arr[k + 2] = l.base[k + 2];
      }
      l.pos.needsUpdate = true;
      l.mat.opacity = l.opacity * vis;
    }
  });
  return (
    <>
      {layers.list.map((l, i) => (
        <points key={i} geometry={l.geo} material={l.mat} frustumCulled={false} />
      ))}
    </>
  );
}

/**
 * Shader ön-derleme: gizli nesneler (zafer sahnesi, şok dalgaları, kıvılcımlar, iz, yüksek irtifa gökyüzü...) ilk kez
 * göründüğünde GPU program derlemesi oyunu 60–130 ms dondurur. Açılışta tüm sahne malzemeleri derlenir.
 *
 * Program anahtarı çizim hedefine bağlıdır (çıkış renk uzayı): sahne doğrudan ekrana değil postprocessing zincirinin
 * ara hedefine çizildiği için derleme de bir ara hedef bağlıyken yapılmalı. Hedefsiz (ekrana) derlenen programlar
 * hiç kullanılmaz; gerçek programlar yine uçuş sırasında derlenirdi (yüksek irtifadaki donmaların nedeni buydu).
 * compile() gizli nesneleri de dolaşır; görünürlükleri değiştirilmez (gizli bir ışık görünür sayılırsa ışık sayısı,
 * dolayısıyla program anahtarı değişir). Ortam haritası grafik moduna göre değiştiği için mod değişince yinelenir.
 */
function Precompile() {
  const { gl, scene, camera } = useThree();
  const cinematic = useCinematic();
  useEffect(() => {
    const rt = new THREE.WebGLRenderTarget(1, 1);
    const compile = () => {
      const prev = gl.getRenderTarget();
      gl.setRenderTarget(rt);
      try {
        gl.compile(scene, camera); // engellemez: derleme sürücüde paralel yürür (KHR_parallel_shader_compile)
      } catch {
        /* derleme hatası çizimde zaten görünür; ön-derleme sessizce atlanır */
      } finally {
        gl.setRenderTarget(prev);
      }
    };
    // ilk karelerden sonra (tüm bileşenler ve ortam haritası yerleşsin), bir de geç bağlananlar için 1,5 sn sonra
    const id = requestAnimationFrame(() => requestAnimationFrame(compile));
    const late = window.setTimeout(compile, 1500);
    return () => {
      cancelAnimationFrame(id);
      clearTimeout(late);
      rt.dispose();
    };
  }, [gl, scene, camera, cinematic]);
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
      // bağlam geri gelirse (restored) yeniden yükleme iptal edilir; gelmezse artan beklemeyle yüklenir
      timer = scheduleReload('WebGL bağlamı kaybedildi').timer;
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
  // motor, çizimden hemen önce FrameloopControl'de ilerletilir (sahne aynı karede motorun güncel durumunu çizer)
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
    guardTick(dt); // Auto-FPS Guard (gerçek kare süresi)
    frame.dt = Math.min(0.05, dt);
    frame.time += frame.dt;
    frame.shaderTime = frame.time % (Math.PI * 2000);
    const e = sceneBus.engine;
    const v = e ? e.view : null;
    frame.v = v;
    if (!v) frame.victoryY = null;
    stepPower(v ? v.combo : 0, frame.dt); // kombo → roketin gelişimi
    const wasFrozen = frame.frozen;
    frame.frozen = frame.time < frame.hitStopUntil;
    if (wasFrozen && !frame.frozen) frame.releasedAt = frame.time;
    frame.mdt = frame.frozen ? 0 : frame.dt;
    const prev = frame.rocketY;
    // donma sırasında roket yerinde kalır; bitince motorun gerçek konumuna "fırlar" (zamanlama motor tarafında, etkilenmez)
    if (!frame.frozen) frame.rocketY = v ? -v.rocketY * U : 0;
    // zirve: roket ekran dışına çıkmaz, ödülün çevresinde tur atar (yalnızca görsel; motor kendi zamanlamasını sürdürür)
    if (frame.victoryY !== null && v) {
      const vt = frame.time - frame.victoryAt;
      const k = easeInOut(clamp01(vt / 1.1));
      const a = vt * 1.1 + Math.PI * 0.75;
      // ödül tükendiyse sahnede model yok: roket ortada kalır
      const R = (sceneBus.runtime?.[7]?.soldOut ?? false) ? 0 : 1.95 * k;
      frame.rocketX = Math.cos(a) * R;
      frame.rocketZ = Math.sin(a) * R;
      frame.rocketY = frame.victoryY + k * (1.1 + Math.sin(vt * 1.7) * 0.25);
    } else frame.rocketX = frame.rocketZ = 0;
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
  // ödülün arkasındaki perde: koyu lacivert hale (beyaz model net seçilsin) + yavaş dönen altın ışınlar
  const backMat = useMemo(
    () =>
      new THREE.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        fog: false,
        uniforms: { uT: { value: 0 }, uK: { value: 0 } },
        vertexShader: 'varying vec2 vP; void main(){ vP = position.xy / 6.5; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
        fragmentShader: `uniform float uT; uniform float uK; varying vec2 vP;
          void main(){
            float r = length(vP); float a = atan(vP.y, vP.x);
            float fall = 1.0 - smoothstep(0.25, 1.0, r);
            float ray = smoothstep(0.25, 0.85, 0.5 + 0.5 * sin(a * 12.0 + uT * 0.6)) * smoothstep(0.12, 0.4, r) * (1.0 - smoothstep(0.4, 1.0, r));
            vec3 c = mix(vec3(0.012, 0.01, 0.06), vec3(0.75, 0.42, 0.06), ray * 0.6);
            gl_FragColor = vec4(c, fall * 0.88 * uK);
          }`,
      }),
    [],
  );
  const back = useRef<THREE.Mesh>(null);
  const { camera } = useThree();
  const bez = useMemo(() => new THREE.QuadraticBezierCurve3(new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()), []);
  const pt = useMemo(() => new THREE.Vector3(), []);
  const goldMat = useMemo(() => new THREE.MeshStandardMaterial({ color: '#ffd32a', metalness: 0.8, roughness: 0.2, emissive: '#ffb300', emissiveIntensity: 1.1 }), []);
  const starMat = useMemo(() => new THREE.MeshStandardMaterial({ color: '#fff3b0', metalness: 0.5, roughness: 0.25, emissive: '#ffd32a', emissiveIntensity: 1.4 }), []);

  useFrame(() => {
    const g = root.current!;
    const show = frame.victoryY !== null && !(sceneBus.runtime?.[7]?.soldOut ?? false);
    g.visible = show;
    const L = vLight.current!;
    L.intensity = show ? 2.2 : 0;
    const bk = back.current!;
    bk.visible = show;
    if (!show) return;
    const t = frame.time;
    const vt = t - frame.victoryAt;
    const Y = frame.victoryY!;
    backMat.uniforms.uT.value = frame.shaderTime;
    backMat.uniforms.uK.value = clamp01(vt / 0.6);
    // perde her zaman kameraya bakar ve ödülün 4 birim arkasında durur
    bk.position.set(-camera.position.x, 0, -camera.position.z).normalize().multiplyScalar(4);
    bk.position.y = Y + 0.2;
    bk.quaternion.copy(camera.quaternion);
    // kavisli uçuş (arc trajectory): sağ alttan yukarı yay çizip merkeze
    bez.v0.set(7, Y - 5, 4);
    bez.v1.set(6, Y + 3.5, 2);
    bez.v2.set(0, Y + 0.15, 0);
    const u = clamp01(vt / 1.5);
    g.position.copy(bez.getPoint(easeInOut(u), pt));
    L.position.set(g.position.x, g.position.y + 1.5, g.position.z + 2);
    g.scale.setScalar(Math.max(0.01, 0.15 + easeOutBack(u) * 0.8));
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
    <pointLight ref={vLight} color="#ffe3a0" intensity={0} distance={8} />
    <mesh ref={back} material={backMat} visible={false} renderOrder={-5}>
      <planeGeometry args={[13, 13]} />
    </mesh>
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
    // zirve sahnesinde ödülün kendi halkaları var
    o.visible = k.current > 0.01 && (frame.victoryY === null || (sceneBus.runtime?.[7]?.soldOut ?? false));
    if (!o.visible) return;
    const t = frame.time;
    // zirvede PS5'in yanında değil, roketin üzerinde parlasın
    o.position.set(frame.rocketX, frame.rocketY + 0.1, frame.rocketZ);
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

/**
 * Çizim hızı: sahne ekran yenilemesinin tam böleninde, en az 60 FPS'te çizilir (60 Hz → her kare, 120/144/165 Hz → 2'de 1;
 * bölme lib/frameCap.ts'de). Yüksek yenilemeli ekranlarda her yenilemede çizmek GPU'yu 2–3 kat yorar ve yetişemeyince kareler
 * düzensizleşir; tam bölen sayesinde kare aralıkları eşit kalır. Oyun zamanlaması etkilenmez (tuşlar kendi zaman
 * damgasıyla değerlendirilir, motorun kendi döngüsü de aynı hızda çalışır).
 * ESC menüsü / yönetici katmanı: döngü durur (son kare ekranda donar, GPU boşta kalır).
 */
function FrameloopControl({ paused }: { paused: boolean }) {
  const get = useThree((s) => s.get);
  useEffect(() => {
    // R3F kendi döngüsünde bu sahneyi çizmez (frameloop="never"); her kare buradan, tam bölen hızında çizilir.
    // invalidate() kullanılmıyor: React prop güncellemeleri ek kare isteyebiliyor, sayım kayıyordu.
    if (paused) return;
    // Kare hızı burada ayrıca bölünmez: rAF zaten lib/frameCap.ts tarafından ekran hızının tam böleninde çağrılıyor.
    // İkinci bir bölen, açılışta / ekran değişince sahneyi kısa süre 41 FPS'e düşürüyordu.
    let first = true;
    let raf = requestAnimationFrame(function loop(t) {
      raf = requestAnimationFrame(loop);
      // motoru önce ilerlet: sahne aynı karede motorun güncel durumunu çizer (motor ms zaman damgası bekler)
      sceneBus.engine?.tick(t);
      const state = get();
      // ilk karede (açılış / ESC'den dönüş) saat buradan başlar: useFrame'e dev bir delta gitmez
      if (first) state.clock.elapsedTime = t / 1000;
      first = false;
      advance(t / 1000, false, state);
    });
    return () => cancelAnimationFrame(raf);
  }, [paused, get]);
  return null;
}

/** Tam ekran gerçek zamanlı 3D sahne (HUD'un arkasında) */
// App her durum değişikliğinde yeniden çizilir; sahne yalnızca kendi girdileri değişince güncellensin
export const Scene3D = memo(function Scene3D({ settings, playing, paused = false }: { settings: Settings; playing: boolean; paused?: boolean }) {
  const cinematic = useCinematic();
  // WebGL2 yoksa (sürücü / kara liste) sahne kurulmaz: oyun HUD ile sürer, sonsuz yeniden yükleme döngüsü olmaz
  if (!webglAvailable()) return null;
  return (
    <Canvas
      className="!absolute inset-0"
      style={{ pointerEvents: 'none' }}
      resize={{ offsetSize: true }}
      // Sinematik: 1.5 piksel yoğunluğu · Standart / FPS koruması: 1.0
      dpr={cinematic ? [1, 1.5] : [1, 1]}
      // yumuşak gölgeler: PCFSoftShadowMap (ana "key" ışığı roket + rampa gölgesi)
      shadows={{ type: THREE.PCFSoftShadowMap }}
      // alpha:false → canvas opak; olası boş/yarı saydam bir karede arkadaki sayfa (siyah) görünmez.
      // Tone mapping postprocessing zincirinde (ACES Filmic); pozlama buradan okunur.
      gl={{ antialias: false, alpha: false, powerPreference: 'high-performance', toneMapping: THREE.NoToneMapping, toneMappingExposure: 1.25, stencil: false }}
      camera={{ fov: 50, near: 0.1, far: 2000, position: [0, -0.65, 6.8] }}
      frameloop="never"
    >
      <color attach="background" args={['#070913']} />
      <FrameloopControl paused={paused} />
      <FrameSync />
      <CameraRig />
      <Precompile />
      <ContextGuard />
      <DynamicEnv />
      <Lights />
      <World />
      <SpaceDust />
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
});
