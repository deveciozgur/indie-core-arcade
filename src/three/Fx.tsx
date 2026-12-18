import { useEffect, useMemo, useRef, type RefObject } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { sceneBus } from '../game/bus';
import { frame, gateY, hitStopFor } from './frame';
import { power } from './power';

const rand = (a: number, b: number) => a + Math.random() * (b - a);

/**
 * Sabit boyutlu nesne havuzu (struct-of-arrays). Ölen partikül silinmez: ölçeği 0 yapılır ve
 * slot tekrar kullanılır. Kare döngüsünde hiç nesne/dizi üretilmez (sıfır GC).
 */
class Pool {
  alive: Uint8Array;
  zeroed: Uint8Array;
  x: Float32Array;
  y: Float32Array;
  z: Float32Array;
  vx: Float32Array;
  vy: Float32Array;
  vz: Float32Array;
  life: Float32Array;
  max: Float32Array;
  size: Float32Array;
  rx: Float32Array;
  ry: Float32Array;
  vrx: Float32Array;
  vry: Float32Array;
  col: Float32Array;
  cursor = 0;
  constructor(public n: number) {
    this.alive = new Uint8Array(n);
    this.zeroed = new Uint8Array(n);
    this.x = new Float32Array(n);
    this.y = new Float32Array(n);
    this.z = new Float32Array(n);
    this.vx = new Float32Array(n);
    this.vy = new Float32Array(n);
    this.vz = new Float32Array(n);
    this.life = new Float32Array(n);
    this.max = new Float32Array(n);
    this.size = new Float32Array(n);
    this.rx = new Float32Array(n);
    this.ry = new Float32Array(n);
    this.vrx = new Float32Array(n);
    this.vry = new Float32Array(n);
    this.col = new Float32Array(n * 3);
  }
  /** boş slot bul (yoksa en eskiyi geri dönüştür) */
  spawn(x: number, y: number, z: number, vx: number, vy: number, vz: number, max: number, size: number) {
    let i = this.cursor;
    for (let k = 0; k < this.n; k++) {
      const j = (this.cursor + k) % this.n;
      if (!this.alive[j]) {
        i = j;
        break;
      }
    }
    this.cursor = (i + 1) % this.n;
    this.alive[i] = 1;
    this.zeroed[i] = 0;
    this.x[i] = x;
    this.y[i] = y;
    this.z[i] = z;
    this.vx[i] = vx;
    this.vy[i] = vy;
    this.vz[i] = vz;
    this.life[i] = 0;
    this.max[i] = max;
    this.size[i] = size;
    this.rx[i] = Math.random() * 6;
    this.ry[i] = Math.random() * 6;
    this.vrx[i] = rand(-9, 9);
    this.vry[i] = rand(-9, 9);
    return i;
  }
  setColor(i: number, r: number, g: number, b: number) {
    this.col[i * 3] = r;
    this.col[i * 3 + 1] = g;
    this.col[i * 3 + 2] = b;
  }
}

// HDR plazma rengi: beyaz-sarı çekirdek → turuncu → kırmızı → sönüm (additive: siyah = görünmez)
const PLASMA = [
  [7.0, 6.2, 4.2],
  [5.2, 3.4, 0.7],
  [3.4, 1.15, 0.18],
  [1.3, 0.18, 0.08],
  [0.0, 0.0, 0.0],
];
const CONFETTI_RGB = [
  [1, 0.28, 0.34],
  [1, 0.65, 0.01],
  [1, 0.83, 0.16],
  [0.18, 0.84, 0.45],
  [0, 0.82, 0.83],
  [0.42, 0.36, 0.91],
  [0.96, 0.45, 0.71],
  [0.95, 0.95, 1],
];

const FIRE = 0;
const RING = 1;
const SMOKE = 2;
const SPARK = 3;
const CONF = 4;

/**
 * VFX katmanı (her biri tek InstancedMesh havuzu):
 * - çok katmanlı plazma egzozu (HDR çekirdek → turuncu → kırmızı) + genişleyen egzoz halkaları
 * - yumuşak duman küreleri, HDR kıvılcımlar
 * - ışık yansıtan, çift taraflı metalik 3D konfeti şeritleri (fizikle dönerek düşer)
 */
export function Fx() {
  const fireRef = useRef<THREE.InstancedMesh>(null);
  const ringRef = useRef<THREE.InstancedMesh>(null);
  const smokeRef = useRef<THREE.InstancedMesh>(null);
  const sparkRef = useRef<THREE.InstancedMesh>(null);
  const confRef = useRef<THREE.InstancedMesh>(null);
  const P = useMemo(() => ({ fire: new Pool(320), ring: new Pool(24), smoke: new Pool(160), spark: new Pool(260), conf: new Pool(480) }), []);
  const cache = useMemo(() => ({ dummy: new THREE.Object3D(), zero: new THREE.Matrix4().makeScale(0, 0, 0), color: new THREE.Color(), tint: new THREE.Color() }), []);
  const acc = useRef({ fire: 0, ring: 0, smoke: 0, summit: 0 });
  const sparkColor = useMemo(() => new THREE.Color(5, 4.2, 1.6), []);

  const confettiGeo = useMemo(() => {
    // hafif kıvrık şerit: metalik yansımalar yüzey boyunca akar
    const g = new THREE.PlaneGeometry(0.24, 0.07, 8, 1);
    const pos = g.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < pos.count; i++) pos.setZ(i, Math.sin((pos.getX(i) / 0.24) * Math.PI * 1.2) * 0.025);
    g.computeVertexNormals();
    return g;
  }, []);

  useEffect(() => {
    const burstConfetti = (x: number, y: number, n: number, speed: number) => {
      const pool = P.conf;
      for (let k = 0; k < n; k++) {
        const a = rand(0, Math.PI * 2);
        const s = rand(0.4, 1) * speed;
        const i = pool.spawn(x + Math.cos(a) * 1.2, y, Math.sin(a) * 1.2, Math.cos(a) * s, rand(0.3, 1) * speed * 0.9, Math.sin(a) * s, rand(2.2, 3.4), rand(0.85, 1.3));
        const c = CONFETTI_RGB[k % CONFETTI_RGB.length];
        pool.setColor(i, c[0], c[1], c[2]);
      }
    };
    const burstSparks = (x: number, y: number, n: number, speed: number, z = 0) => {
      for (let k = 0; k < n; k++) {
        const th = rand(0, Math.PI * 2);
        const ph = rand(-1, 1);
        const s = rand(0.5, 1) * speed;
        const r = Math.sqrt(1 - ph * ph);
        P.spark.spawn(x, y, z, Math.cos(th) * s * r, ph * s, Math.sin(th) * s * r, rand(0.35, 0.9), rand(0.6, 1.2));
      }
    };
    const burstSmoke = (x: number, y: number, n: number, speed: number, size: number) => {
      for (let k = 0; k < n; k++) {
        const a = rand(0, Math.PI * 2);
        const s = rand(0.4, 1) * speed;
        P.smoke.spawn(x, y, 0, Math.cos(a) * s, rand(-0.4, 0.6), Math.sin(a) * s, rand(0.9, 1.5), rand(0.25, 0.45) * size);
      }
    };
    return sceneBus.on((e) => {
      if (e.type === 'countdown' && e.n === 0) {
        burstSmoke(0, -1.7, 40, 5, 1.4);
        // rampadan yanlara yayılan hacimsel duman halkası (yere yapışık, iri, uzun ömürlü) + zeminde seken kıvılcımlar
        for (let k = 0; k < 34; k++) {
          const a = (k / 34) * Math.PI * 2 + rand(-0.08, 0.08);
          const s = rand(4.5, 8.5);
          P.smoke.spawn(Math.cos(a) * 0.6, -1.85 + rand(-0.05, 0.1), Math.sin(a) * 0.6, Math.cos(a) * s, rand(0.1, 0.6), Math.sin(a) * s, rand(1.4, 2.1), rand(0.38, 0.6));
        }
        for (let k = 0; k < 40; k++) {
          const a = rand(0, Math.PI * 2);
          const s = rand(5, 10);
          P.spark.spawn(Math.cos(a) * 0.4, -1.8, Math.sin(a) * 0.4, Math.cos(a) * s, rand(0.5, 2.5), Math.sin(a) * s, rand(0.3, 0.6), rand(0.5, 0.9));
        }
        // kenetleme kolu menteşelerinden kıvılcım
        for (let k = 0; k < 3; k++) {
          const a = (k * Math.PI * 2) / 3 + Math.PI / 2;
          const hx = Math.cos(a) * 0.6;
          const hz = -Math.sin(a) * 0.6;
          for (let i = 0; i < 18; i++) P.spark.spawn(hx, -1.3, hz, hx * rand(3, 7) + rand(-1, 1), rand(1, 5), hz * rand(3, 7) + rand(-1, 1), rand(0.35, 0.7), rand(0.6, 1.1));
        }
        frame.launchAt = frame.time;
      }
      if (e.type === 'hit') {
        burstConfetti(0, gateY(e.index), e.grade === 'perfect' ? 80 : e.grade === 'great' ? 50 : 30, 6);
        burstSparks(0, frame.rocketY - 0.8, e.grade === 'close' ? 25 : 40, 7);
        // MÜKEMMEL: ekstra altın kıvılcım patlaması (daha geniş, daha hızlı)
        if (e.grade === 'perfect') {
          burstSparks(0, gateY(e.index), 90, 12);
          // PERFECT itiş patlaması: nozülden uzun, hızlı plazma jeti + şok halkaları (hit-stop bitince fışkırır)
          const nz = frame.nozzle;
          for (let k = 0; k < 70; k++) {
            const core = k % 3 === 0;
            P.fire.spawn(nz.x + rand(-0.08, 0.08), nz.y - rand(0, 0.1), nz.z + rand(-0.08, 0.08), rand(-1.2, 1.2), -rand(9, 16), rand(-1.2, 1.2), rand(0.25, 0.55), core ? rand(0.12, 0.18) : rand(0.2, 0.34));
          }
          for (let k = 0; k < 3; k++) P.ring.spawn(nz.x, nz.y - 0.2 - k * 0.25, nz.z, 0, -rand(6, 9), 0, 0.5, 0.2 + k * 0.05);
        }
        frame.rollAt = frame.time + hitStopFor(e.grade); // tonoz hit-stop bitince başlar
        frame.warp = 1;
        if (e.grade === 'perfect') frame.warpTint.setRGB(2.0, 1.5, 0.35);
        else if (e.grade === 'great') frame.warpTint.setRGB(0.35, 1.8, 0.75);
        else frame.warpTint.setRGB(1.9, 0.85, 0.15);
      }
      if (e.type === 'fail') {
        burstSmoke(0, frame.rocketY - 0.9, 26, 3.2, 1.2);
        frame.failAt = frame.time;
      }
      // Şampiyon ekranı havai fişeği: altın kıvılcım küresi + neon konfeti
      if (e.type === 'firework') {
        burstSparks(e.x, e.y, 70, 6.5, e.z);
        burstConfetti(e.x, e.y, 26, 4.5);
      }
      if (e.type === 'summit') {
        burstConfetti(0, frame.rocketY, 140, 9);
        burstSparks(0, frame.rocketY, 90, 10);
        frame.warp = 1;
      }
    });
  }, [P]);

  // başlangıçta tüm slotlar sıfır ölçek
  useEffect(() => {
    // renkli havuzlar (fire/ring/konfeti) siyah başlar; duman ve kıvılcım malzeme rengini kullanır
    // (instanceColor oluşturulmaz → çarpan siyah olmaz)
    const refs: [RefObject<THREE.InstancedMesh | null>, number, boolean][] = [
      [fireRef, P.fire.n, true],
      [ringRef, P.ring.n, true],
      [smokeRef, P.smoke.n, false],
      [sparkRef, P.spark.n, false],
      [confRef, P.conf.n, true],
    ];
    for (const [ref, n, colored] of refs) {
      const m = ref.current;
      if (!m) continue;
      cache.color.setRGB(0, 0, 0);
      for (let i = 0; i < n; i++) {
        m.setMatrixAt(i, cache.zero);
        if (colored) m.setColorAt(i, cache.color);
      }
      m.instanceMatrix.needsUpdate = true;
      if (m.instanceColor) m.instanceColor.needsUpdate = true;
    }
  }, [P, cache]);

  // simülasyon + instance yazımı: bir kez oluşturulan fonksiyon (kare başına closure tahsisi yok)
  const step = useMemo(() => {
    // ---- simülasyon + instance yazımı (sıfır tahsis)
    const dummy = cache.dummy;
    const zero = cache.zero;
    const color = cache.color;
    const step = (pool: Pool, mesh: THREE.InstancedMesh | null, kind: number, dt: number) => {
      if (!mesh) return;
      let colorDirty = false;
      const tintK = Math.min(1, power.level);
      let dirty = false; // canlı parçacık yoksa ve sıfırlanacak bir şey kalmadıysa GPU'ya yükleme yapılmaz
      for (let i = 0; i < pool.n; i++) {
        if (!pool.alive[i]) {
          if (!pool.zeroed[i]) {
            mesh.setMatrixAt(i, zero);
            pool.zeroed[i] = 1;
            dirty = true;
          }
          continue;
        }
        dirty = true;
        pool.life[i] += dt;
        const u = pool.life[i] / pool.max[i];
        if (u >= 1) {
          pool.alive[i] = 0;
          continue;
        }
        if (kind === FIRE) pool.vy[i] -= 6 * dt;
        else if (kind === SMOKE) {
          const d = 1 - dt * 1.6;
          pool.vx[i] *= d;
          pool.vz[i] *= d;
          pool.vy[i] = pool.vy[i] * (1 - dt * 1.2) - 0.4 * dt;
        } else if (kind === SPARK) {
          pool.vy[i] -= 9 * dt;
          pool.vx[i] *= 1 - dt * 2;
          pool.vz[i] *= 1 - dt * 2;
        } else if (kind === CONF) {
          pool.vy[i] = Math.max(-2.6, pool.vy[i] - 7 * dt);
          pool.vx[i] = pool.vx[i] * (1 - dt * 1.6) + Math.sin(pool.life[i] * 7 + i) * 0.6 * dt;
          pool.vz[i] *= 1 - dt * 1.6;
          pool.rx[i] += pool.vrx[i] * dt;
          pool.ry[i] += pool.vry[i] * dt;
        }
        pool.x[i] += pool.vx[i] * dt;
        pool.y[i] += pool.vy[i] * dt;
        pool.z[i] += pool.vz[i] * dt;

        let s = pool.size[i];
        if (kind === FIRE) s *= 1 - u * 0.8;
        else if (kind === RING) s *= 1 + u * 3.2;
        else if (kind === SMOKE) s *= u < 0.8 ? 0.6 + u * 1.6 : (1 - u) * 9.4;
        else if (kind === SPARK) s *= 1 - u;
        else if (kind === CONF && u > 0.85) s *= (1 - u) / 0.15;

        dummy.position.set(pool.x[i], pool.y[i], pool.z[i]);
        if (kind === RING) dummy.rotation.set(Math.PI / 2, 0, 0);
        else dummy.rotation.set(pool.rx[i], pool.ry[i], 0);
        dummy.scale.setScalar(Math.max(0.0001, s));
        dummy.updateMatrix();
        mesh.setMatrixAt(i, dummy.matrix);

        if (kind === FIRE) {
          const f = Math.min(3.999, u * 4);
          const k = Math.floor(f);
          const w = f - k;
          const c0 = PLASMA[k];
          const c1 = PLASMA[k + 1];
          color.setRGB(c0[0] + (c1[0] - c0[0]) * w, c0[1] + (c1[1] - c0[1]) * w, c0[2] + (c1[2] - c0[2]) * w);
          // kombo kademesi: plazma kademe rengine döner; parlaklık düşürülür, yoksa üst üste binen parçacıklar beyaza patlar
          if (tintK > 0.01) color.lerp(cache.tint.copy(power.color).multiplyScalar(Math.max(color.r, color.g, color.b) / 9), tintK * Math.min(1, 0.75 + u));
          mesh.setColorAt(i, color);
          colorDirty = true;
        } else if (kind === RING) {
          const f = (1 - u) * (1 - u);
          color.copy(power.color).multiplyScalar(f * (1 - 0.4 * tintK));
          mesh.setColorAt(i, color);
          colorDirty = true;
        } else if (kind === CONF) {
          color.setRGB(pool.col[i * 3], pool.col[i * 3 + 1], pool.col[i * 3 + 2]);
          mesh.setColorAt(i, color);
          colorDirty = true;
        }
      }
      if (dirty) mesh.instanceMatrix.needsUpdate = true;
      if (colorDirty && mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    };
    return step;
  }, [cache]);

  useFrame(() => {
    const dt = frame.mdt; // hit-stop: partiküller donar
    const v = frame.v;
    const nz = frame.nozzle;
    const thrust = frame.victoryY !== null ? 0.45 : v ? v.thrust : 0.3;
    const level = v ? v.stageIdx : 0;

    // ---- emisyon
    const a = acc.current;
    a.fire += dt * (38 + level * 16) * thrust;
    while (a.fire > 1) {
      a.fire--;
      const core = Math.random() < 0.35;
      P.fire.spawn(nz.x + rand(-0.06, 0.06), nz.y - rand(0, 0.08), nz.z + rand(-0.06, 0.06), rand(-0.5, 0.5), -rand(4, 8) * (0.5 + thrust), rand(-0.5, 0.5), core ? rand(0.12, 0.2) : rand(0.22, 0.46), (core ? rand(0.08, 0.12) : rand(0.13, 0.23)) * (0.7 + thrust * 0.5));
    }
    a.ring += dt * 9 * thrust;
    while (a.ring > 1) {
      a.ring--;
      P.ring.spawn(nz.x, nz.y - 0.15, nz.z, 0, -rand(3, 5) * (0.5 + thrust), 0, 0.42, 0.14);
    }
    // zirve turunda duman yok: ödülün önünü kapatmasın
    if (frame.victoryY === null) a.smoke += dt * 9 * thrust;
    while (a.smoke > 1) {
      a.smoke--;
      P.smoke.spawn(nz.x + rand(-0.15, 0.15), nz.y - rand(0.6, 1.2), nz.z + rand(-0.15, 0.15), rand(-1.2, 1.2), -rand(1, 2.5), rand(-1.2, 1.2), rand(0.9, 1.5), rand(0.18, 0.32));
    }
    if ((v && v.phase === 'summit') || sceneBus.champion) {
      a.summit += dt * 70;
      while (a.summit > 1) {
        a.summit--;
        const i = P.conf.spawn(rand(-6, 6), frame.focusY + rand(3, 6), rand(-2, 3), rand(-0.5, 0.5), rand(-1, 0), rand(-0.5, 0.5), rand(2.5, 3.5), rand(0.85, 1.3));
        const c = CONFETTI_RGB[i % CONFETTI_RGB.length];
        P.conf.setColor(i, c[0], c[1], c[2]);
      }
    }

    step(P.fire, fireRef.current, FIRE, dt);
    step(P.ring, ringRef.current, RING, dt);
    step(P.smoke, smokeRef.current, SMOKE, dt);
    step(P.spark, sparkRef.current, SPARK, dt);
    step(P.conf, confRef.current, CONF, dt);

    frame.warp = Math.max(0, frame.warp - dt * 0.9);
  });

  return (
    <group>
      <instancedMesh ref={fireRef} args={[undefined, undefined, P.fire.n]} frustumCulled={false}>
        <sphereGeometry args={[1, 10, 8]} />
        <meshBasicMaterial toneMapped={false} fog={false} transparent blending={THREE.AdditiveBlending} depthWrite={false} />
      </instancedMesh>
      <instancedMesh ref={ringRef} args={[undefined, undefined, P.ring.n]} frustumCulled={false}>
        <torusGeometry args={[1, 0.08, 6, 28]} />
        <meshBasicMaterial toneMapped={false} fog={false} transparent blending={THREE.AdditiveBlending} depthWrite={false} />
      </instancedMesh>
      <instancedMesh ref={smokeRef} args={[undefined, undefined, P.smoke.n]} frustumCulled={false}>
        <icosahedronGeometry args={[1, 2]} />
        <meshStandardMaterial color="#f4f6ff" roughness={1} metalness={0} />
      </instancedMesh>
      <instancedMesh ref={sparkRef} args={[undefined, undefined, P.spark.n]} frustumCulled={false}>
        <octahedronGeometry args={[0.07, 0]} />
        <meshBasicMaterial color={sparkColor} toneMapped={false} fog={false} />
      </instancedMesh>
      <instancedMesh ref={confRef} args={[undefined, undefined, P.conf.n]} geometry={confettiGeo} frustumCulled={false}>
        <meshStandardMaterial metalness={0.85} roughness={0.22} side={THREE.DoubleSide} envMapIntensity={1.4} />
      </instancedMesh>
    </group>
  );
}
