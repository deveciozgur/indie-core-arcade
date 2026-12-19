import { useEffect, useMemo, useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import { telemetry } from '../game/engine';
import { frame } from './frame';
import { horizonInto, nebulaVisibility, skyInto, starVisibility } from './sky';

const rand = (a: number, b: number) => a + Math.random() * (b - a);

/**
 * Gökyüzü kubbesi (GLSL) + sahne sisi: irtifaya göre gündüz → gün batımı → uzay moru → altın zirve.
 * Ufukta altın parıltı bandı zirvede güçlenir. Kare döngüsünde yeni nesne üretilmez.
 */
function SkyAndFog() {
  const ref = useRef<THREE.Mesh>(null);
  const { camera, scene } = useThree();
  const alt = useRef(0);
  const cache = useMemo(() => ({ top: new THREE.Color(), bot: new THREE.Color(), fog: new THREE.Color() }), []);
  const mat = useMemo(
    () =>
      new THREE.ShaderMaterial({
        side: THREE.BackSide,
        depthWrite: false,
        fog: false,
        uniforms: { top: { value: new THREE.Color() }, bot: { value: new THREE.Color() }, glow: { value: 0 }, bandColor: { value: new THREE.Color() }, t: { value: 0 } },
        vertexShader: 'varying vec3 vP; void main(){ vP = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
        fragmentShader: `
          uniform vec3 top; uniform vec3 bot; uniform float glow; uniform vec3 bandColor; uniform float t; varying vec3 vP;
          void main(){
            float h = smoothstep(-0.35, 0.65, vP.y);
            vec3 c = mix(bot, top, h);
            // ufuk parıltısı: alçakta güneş yansıması, stratosferde kızıl/amber gün batımı, zirvede altın aurora tabanı
            float band = exp(-pow((vP.y + 0.08) * 9.0, 2.0));
            float halo = exp(-pow((vP.y + 0.02) * 3.2, 2.0)) * 0.35; // geniş, yumuşak hale
            c += bandColor * (band + halo) * glow * (0.85 + 0.15 * sin(t * 0.7 + vP.x * 4.0));
            gl_FragColor = vec4(c, 1.0);
          }`,
      }),
    [],
  );
  const fog = useMemo(() => new THREE.Fog('#a5d8ff', 38, 160), []);
  useEffect(() => {
    scene.fog = fog;
    return () => {
      scene.fog = null;
    };
  }, [scene, fog]);

  useFrame(() => {
    const target = telemetry.active ? telemetry.altitude : 0;
    alt.current += (target - alt.current) * Math.min(1, frame.dt * (telemetry.active ? 3 : 1.2));
    skyInto(alt.current, cache.top, cache.bot, cache.fog);
    (mat.uniforms.top.value as THREE.Color).copy(cache.top);
    (mat.uniforms.bot.value as THREE.Color).copy(cache.bot);
    mat.uniforms.glow.value = horizonInto(alt.current, mat.uniforms.bandColor.value as THREE.Color);
    mat.uniforms.t.value = frame.shaderTime;
    fog.color.copy(cache.fog);
    ref.current!.position.copy(camera.position);
  });
  return (
    <mesh ref={ref} material={mat} renderOrder={-10}>
      <sphereGeometry args={[150, 32, 16]} />
    </mesh>
  );
}

interface Puff {
  x: number;
  y: number;
  z: number;
  s: number;
  drift: number;
}

/** Puf bulutlar: tek InstancedMesh içinde küre kümeleri; alçak irtifada + rampa altında bulut tabanı */
function Clouds() {
  const ref = useRef<THREE.InstancedMesh>(null);
  const puffs = useMemo(() => {
    const out: Puff[] = [];
    const cloud = (cx: number, cy: number, cz: number, size: number, drift: number) => {
      const k = 5 + Math.floor(Math.random() * 3);
      for (let i = 0; i < k; i++) out.push({ x: cx + rand(-1.2, 1.2) * size, y: cy + rand(-0.15, 0.35) * size, z: cz + rand(-0.4, 0.4) * size, s: rand(0.55, 0.95) * size, drift });
    };
    for (let i = 0; i < 24; i++) cloud(rand(-16, 16), -3.1 + rand(-0.3, 0.2), rand(-14, 1.5), rand(1.1, 1.8), 0);
    for (let i = 0; i < 18; i++) cloud((i % 2 ? -1 : 1) * rand(5, 13), rand(3, 24), rand(-18, -7), rand(0.8, 1.5), rand(0.1, 0.35));
    for (let i = 0; i < 6; i++) cloud((i % 2 ? -1 : 1) * rand(3.2, 4.4), rand(6, 20), rand(1.5, 3), rand(0.5, 0.75), 0.2);
    return out;
  }, []);
  const dummy = useMemo(() => new THREE.Object3D(), []);
  useFrame(() => {
    const m = ref.current!;
    const t = frame.time;
    for (let i = 0; i < puffs.length; i++) {
      const p = puffs[i];
      dummy.position.set(p.x + Math.sin(t * p.drift + i) * p.drift * 2, p.y, p.z);
      dummy.scale.setScalar(p.s * (1 + Math.sin(t * 0.8 + i) * 0.02));
      dummy.updateMatrix();
      m.setMatrixAt(i, dummy.matrix);
    }
    m.instanceMatrix.needsUpdate = true;
  });
  return (
    <instancedMesh ref={ref} args={[undefined, undefined, puffs.length]} receiveShadow frustumCulled={false}>
      <icosahedronGeometry args={[1, 3]} />
      <meshStandardMaterial color="#dfeaff" roughness={0.95} metalness={0} emissive="#8fb6ff" emissiveIntensity={0.08} />
    </instancedMesh>
  );
}

/** Stilize halkalı gezegenler ve köşeli asteroitler (orta irtifa) */
function Planets() {
  const planets = useRef<THREE.Group>(null);
  const astRef = useRef<THREE.InstancedMesh>(null);
  const asteroids = useMemo(
    () => Array.from({ length: 18 }, () => ({ x: (Math.random() < 0.5 ? -1 : 1) * rand(3.5, 10), y: rand(12, 34), z: rand(-14, -4), s: rand(0.25, 0.7), rx: rand(0, 6), ry: rand(0, 6), v: rand(0.2, 0.8), color: new THREE.Color(['#8c7ae6', '#b9a8ff', '#7f8fa6', '#a29bfe'][Math.floor(Math.random() * 4)]) })),
    [],
  );
  const dummy = useMemo(() => new THREE.Object3D(), []);
  useEffect(() => {
    const m = astRef.current!;
    for (let i = 0; i < asteroids.length; i++) m.setColorAt(i, asteroids[i].color);
    if (m.instanceColor) m.instanceColor.needsUpdate = true;
  }, [asteroids]);
  useFrame(() => {
    const t = frame.time;
    const m = astRef.current!;
    for (let i = 0; i < asteroids.length; i++) {
      const a = asteroids[i];
      dummy.position.set(a.x, a.y + Math.sin(t * 0.5 + i) * 0.2, a.z);
      dummy.rotation.set(a.rx + t * a.v, a.ry + t * a.v * 0.7, 0);
      dummy.scale.setScalar(a.s);
      dummy.updateMatrix();
      m.setMatrixAt(i, dummy.matrix);
    }
    m.instanceMatrix.needsUpdate = true;
    const g = planets.current;
    if (g) for (let i = 0; i < g.children.length; i++) g.children[i].rotation.y = t * (0.08 + i * 0.01);
  });
  return (
    <group>
      <group ref={planets}>
        <Planet pos={[-7, 20, -22]} r={2.6} color="#a78bfa" ring="#fde68a" />
        <Planet pos={[8.5, 28, -26]} r={3.2} color="#fb7185" ring="#7ee8fa" />
        <Planet pos={[5, 14, -18]} r={1.2} color="#34d399" />
        <Planet pos={[-5, 38, -20]} r={1.6} color="#60a5fa" ring="#ffffff" />
      </group>
      <instancedMesh ref={astRef} args={[undefined, undefined, asteroids.length]} frustumCulled={false}>
        <dodecahedronGeometry args={[1, 0]} />
        <meshStandardMaterial roughness={0.8} flatShading />
      </instancedMesh>
    </group>
  );
}

function Planet({ pos, r, color, ring }: { pos: [number, number, number]; r: number; color: string; ring?: string }) {
  const band = useMemo(() => new THREE.Color(color).offsetHSL(0, 0, 0.12), [color]);
  return (
    <group position={pos} rotation={[0.35, 0, 0.25]}>
      <mesh>
        <sphereGeometry args={[r, 32, 24]} />
        <meshStandardMaterial color={color} roughness={0.55} metalness={0.05} />
      </mesh>
      <mesh rotation-x={Math.PI / 2} scale={[1, 1, 0.3]}>
        <torusGeometry args={[r * 0.995, r * 0.06, 8, 48]} />
        <meshStandardMaterial color={band} roughness={0.6} />
      </mesh>
      {ring && (
        <mesh rotation-x={Math.PI / 2 - 0.1}>
          <ringGeometry args={[r * 1.35, r * 1.85, 48]} />
          <meshStandardMaterial color={ring} roughness={0.4} side={THREE.DoubleSide} transparent opacity={0.85} depthWrite={false} />
        </mesh>
      )}
    </group>
  );
}

/** Parlayan 3D yıldız kümeleri (yüksek irtifa) – HDR renk → bloom */
function Stars() {
  const ref = useRef<THREE.InstancedMesh>(null);
  const stars = useMemo(() => Array.from({ length: 220 }, () => ({ x: rand(-26, 26), y: rand(24, 80), z: rand(-34, -10), s: rand(0.06, 0.2), ph: rand(0, 6) })), []);
  const dummy = useMemo(() => new THREE.Object3D(), []);
  const mat = useMemo(() => {
    const m = new THREE.MeshBasicMaterial({ toneMapped: false, fog: false });
    m.color.setRGB(2.4, 2.1, 1.3);
    return m;
  }, []);
  const glow = useRef(0.35);
  useFrame(() => {
    const m = ref.current!;
    const t = frame.time;
    // derin uzayda yıldızlar parlar: alçakta soluk, Durak 3–4'te belirmeye başlar, Durak 6'dan sonra tam parlaklık
    const alt = telemetry.active ? telemetry.altitude : 0;
    const target = 0.3 + 0.7 * starVisibility(alt);
    glow.current += (target - glow.current) * Math.min(1, frame.dt * 2);
    const k = glow.current;
    if (Math.abs(mat.color.r - 2.4 * k) > 0.002) mat.color.setRGB(2.4 * k, 2.1 * k, 1.3 * k);
    for (let i = 0; i < stars.length; i++) {
      const s = stars[i];
      dummy.position.set(s.x, s.y, s.z);
      dummy.rotation.set(t * 0.6 + s.ph, t * 0.4 + s.ph, 0);
      // parıldama: derin uzayda biraz daha büyük ve canlı
      dummy.scale.setScalar(s.s * (0.75 + 0.25 * k) * (0.7 + 0.3 * Math.sin(t * 3 + s.ph)));
      dummy.updateMatrix();
      m.setMatrixAt(i, dummy.matrix);
    }
    m.instanceMatrix.needsUpdate = true;
  });
  return (
    <instancedMesh ref={ref} args={[undefined, undefined, stars.length]} material={mat} frustumCulled={false}>
      <octahedronGeometry args={[1, 0]} />
    </instancedMesh>
  );
}

/** Zirvede altın aurora perdeleri (GLSL, additive, HDR) */
function Aurora() {
  const make = (c1: string, c2: string, seed: number) =>
    new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      fog: false,
      toneMapped: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
      uniforms: { t: { value: 0 }, c1: { value: new THREE.Color(c1) }, c2: { value: new THREE.Color(c2) }, seed: { value: seed } },
      vertexShader:
        'uniform float t; uniform float seed; varying vec2 vUv; void main(){ vUv = uv; vec3 p = position; p.z += sin(p.x*0.35 + t*0.8 + seed)*1.6; p.y += sin(p.x*0.2 + t*0.5 + seed)*0.8; gl_Position = projectionMatrix * modelViewMatrix * vec4(p,1.0); }',
      fragmentShader:
        'uniform float t; uniform vec3 c1; uniform vec3 c2; uniform float seed; varying vec2 vUv; void main(){ float band = smoothstep(0.0,0.35,vUv.y) * (1.0 - smoothstep(0.55,1.0,vUv.y)); float wave = 0.55 + 0.45*sin(vUv.x*18.0 + t*1.5 + seed*3.0); float side = smoothstep(0.0, 0.3, vUv.x) * (1.0 - smoothstep(0.7, 1.0, vUv.x)); vec3 col = mix(c1, c2, vUv.y) * 1.25; gl_FragColor = vec4(col, band * side * wave * 0.38); }', // side: zirvede kamera dönerken düzlemin kesik kenarı görünmesin
    });
  const m1 = useMemo(() => make('#ffd32a', '#2ed573', 0.3), []);
  const m2 = useMemo(() => make('#ffa502', '#00d2d3', 2.1), []);
  useFrame(() => {
    m1.uniforms.t.value = frame.shaderTime;
    m2.uniforms.t.value = frame.shaderTime;
  });
  return (
    <group>
      <mesh position={[0, 52, -24]} material={m1}>
        <planeGeometry args={[60, 14, 60, 1]} />
      </mesh>
      <mesh position={[0, 60, -30]} material={m2} rotation-y={0.2}>
        <planeGeometry args={[70, 16, 60, 1]} />
      </mesh>
    </group>
  );
}

/**
 * Uzak nebula ışıltısı (GLSL, additive): yalnızca yörüngede (Durak 7–8) belirir. Kameranın arkasındaki
 * gökyüzü kubbesinin önünde, kamerayla birlikte yükselen tek bir düzlem; ucuz değer-gürültüsü (fbm) ile
 * mor / camgöbeği / pembe bulutsu. Bloom eşiğinin altında kalır (arka plan, dikkat çekmez).
 */
function Nebula() {
  const ref = useRef<THREE.Mesh>(null);
  const { camera } = useThree();
  const vis = useRef(0);
  const mat = useMemo(
    () =>
      new THREE.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        fog: false,
        toneMapped: false,
        blending: THREE.AdditiveBlending,
        uniforms: { t: { value: 0 }, amp: { value: 0 } },
        vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
        fragmentShader: `
          uniform float t; uniform float amp; varying vec2 vUv;
          float h(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
          float n(vec2 p){ vec2 i = floor(p); vec2 f = fract(p); f = f*f*(3.0-2.0*f);
            return mix(mix(h(i), h(i+vec2(1,0)), f.x), mix(h(i+vec2(0,1)), h(i+vec2(1,1)), f.x), f.y); }
          float fbm(vec2 p){ float s = 0.0; float a = 0.5; for (int k = 0; k < 4; k++){ s += a * n(p); p *= 2.03; a *= 0.5; } return s; }
          void main(){
            vec2 p = vUv * vec2(4.0, 2.2) + vec2(t * 0.01, 0.0);
            float d = fbm(p + fbm(p * 0.7 + 3.1));
            float edge = smoothstep(0.0, 0.25, vUv.x) * smoothstep(1.0, 0.75, vUv.x) * smoothstep(0.0, 0.3, vUv.y) * smoothstep(1.0, 0.6, vUv.y);
            vec3 col = mix(vec3(0.42, 0.12, 0.85), vec3(0.0, 0.75, 0.95), smoothstep(0.35, 0.75, d));
            col = mix(col, vec3(0.95, 0.25, 0.7), smoothstep(0.62, 0.9, fbm(p * 1.7 - 5.0)) * 0.6);
            float a = smoothstep(0.38, 0.85, d) * edge * amp;
            gl_FragColor = vec4(col * a * 0.55, 1.0);
          }`,
      }),
    [],
  );
  useFrame(() => {
    const m = ref.current!;
    const target = telemetry.active ? nebulaVisibility(telemetry.altitude) : 0;
    vis.current += (target - vis.current) * Math.min(1, frame.dt * 1.5);
    m.visible = vis.current > 0.01;
    if (!m.visible) return;
    mat.uniforms.amp.value = vis.current;
    mat.uniforms.t.value = frame.shaderTime;
    m.position.set(camera.position.x * 0.3, camera.position.y + 10, camera.position.z - 120);
  });
  return (
    <mesh ref={ref} material={mat} renderOrder={-9} visible={false} frustumCulled={false}>
      <planeGeometry args={[280, 150, 1, 1]} />
    </mesh>
  );
}

/**
 * Yörünge çevresi (Durak 6–8 civarı): yavaşça dönen halkalı uzay istasyonu, süzülen uydular ve
 * uzakta kenar ışığı (fresnel) ile ayrışan dev gezegen silüeti. Seyir lambaları HDR (bloom) ve
 * paylaşılan materyallerle yanıp söner — kare başına yalnızca birkaç renk/dönüş güncellemesi.
 */
function Orbital() {
  const station = useRef<THREE.Group>(null);
  const ring = useRef<THREE.Group>(null);
  const sats = useRef<(THREE.Group | null)[]>([]);
  const giant = useRef<THREE.Group>(null);
  const m = useMemo(
    () => ({
      hull: new THREE.MeshStandardMaterial({ color: '#dfe4f2', roughness: 0.35, metalness: 0.75, envMapIntensity: 1.3 }),
      panel: new THREE.MeshStandardMaterial({ color: '#1d3a8a', emissive: '#0b2a6b', emissiveIntensity: 0.6, roughness: 0.25, metalness: 0.6 }),
      red: new THREE.MeshBasicMaterial({ toneMapped: false, fog: false }),
      green: new THREE.MeshBasicMaterial({ toneMapped: false, fog: false }),
      white: new THREE.MeshBasicMaterial({ toneMapped: false, fog: false }),
      windows: new THREE.MeshBasicMaterial({ color: new THREE.Color(2.2, 1.7, 0.8), toneMapped: false, fog: false }),
      giantBody: new THREE.MeshBasicMaterial({ color: '#120d2e', fog: false }), // ışıksız: saf silüet
      giantRim: new THREE.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        fog: false,
        toneMapped: false,
        blending: THREE.AdditiveBlending,
        uniforms: { c: { value: new THREE.Color(0.15, 0.6, 1.1) } },
        vertexShader: 'varying vec3 vN; varying vec3 vV; void main(){ vec4 mv = modelViewMatrix * vec4(position,1.0); vN = normalize(normalMatrix * normal); vV = normalize(-mv.xyz); gl_Position = projectionMatrix * mv; }',
        fragmentShader: 'uniform vec3 c; varying vec3 vN; varying vec3 vV; void main(){ float f = pow(1.0 - max(dot(vN, vV), 0.0), 3.0); float side = 0.45 + 0.55 * smoothstep(-0.4, 0.8, vN.x + vN.y * 0.4); gl_FragColor = vec4(c * f * side, 1.0); }',
      }),
    }),
    [],
  );
  useEffect(() => () => Object.values(m).forEach((x) => x.dispose()), [m]);
  const satDefs = useMemo(
    () => [
      { pos: [7.5, 33, -19] as const, spin: 0.35, ph: 0 },
      { pos: [-11, 47, -27] as const, spin: -0.25, ph: 0.4 },
      { pos: [13, 50, -31] as const, spin: 0.2, ph: 0.75 },
    ],
    [],
  );

  useFrame(() => {
    const t = frame.time;
    if (station.current) station.current.rotation.y = t * 0.05;
    if (ring.current) ring.current.rotation.z = t * 0.12;
    for (let i = 0; i < sats.current.length; i++) {
      const s = sats.current[i];
      if (!s) continue;
      const d = satDefs[i];
      s.rotation.set(Math.sin(t * 0.2 + i) * 0.3, t * d.spin, 0.25);
      s.position.y = d.pos[1] + Math.sin(t * 0.3 + i * 2) * 0.4;
    }
    if (giant.current) giant.current.rotation.y = t * 0.015;
    // seyir lambaları: kırmızı/yeşil çift çakma, beyaz strob
    const p = (t * 0.8) % 1;
    const rg = p < 0.08 || (p > 0.16 && p < 0.24) ? 1 : 0.05;
    m.red.color.setRGB(4 * rg, 0.3 * rg, 0.2 * rg);
    m.green.color.setRGB(0.2 * rg, 3.6 * rg, 0.8 * rg);
    const w = (t * 1.3 + 0.5) % 1 < 0.06 ? 1 : 0.08;
    m.white.color.setRGB(4 * w, 4 * w, 4.4 * w);
  });

  return (
    <group>
      {/* uzay istasyonu */}
      <group ref={station} position={[-9.5, 41, -24]} rotation={[0.35, 0, 0.2]}>
        <mesh material={m.hull}>
          <cylinderGeometry args={[0.45, 0.45, 2.6, 16]} />
        </mesh>
        <mesh material={m.windows} position={[0, 0.4, 0]}>
          <cylinderGeometry args={[0.46, 0.46, 0.08, 16]} />
        </mesh>
        <group ref={ring}>
          <group rotation-x={Math.PI / 2}>
            <mesh material={m.hull}>
              <torusGeometry args={[2.3, 0.2, 10, 48]} />
            </mesh>
            {[0, 1, 2, 3].map((k) => (
              <mesh key={k} material={m.hull} rotation-z={(k * Math.PI) / 2}>
                <boxGeometry args={[4.6, 0.08, 0.08]} />
              </mesh>
            ))}
          </group>
          <mesh material={m.red} position={[2.3, 0, 0]}>
            <sphereGeometry args={[0.12, 8, 6]} />
          </mesh>
          <mesh material={m.green} position={[-2.3, 0, 0]}>
            <sphereGeometry args={[0.12, 8, 6]} />
          </mesh>
        </group>
        {[-1, 1].map((sgn) => (
          <mesh key={sgn} material={m.panel} position={[0, sgn * 1.7, 0]} rotation-y={0.3}>
            <boxGeometry args={[3.6, 0.04, 1.1]} />
          </mesh>
        ))}
        <mesh material={m.white} position={[0, 1.45, 0]}>
          <sphereGeometry args={[0.1, 8, 6]} />
        </mesh>
      </group>

      {/* uydular */}
      {satDefs.map((d, i) => (
        <group
          key={i}
          position={[d.pos[0], d.pos[1], d.pos[2]]}
          ref={(el) => {
            sats.current[i] = el;
          }}
        >
          <mesh material={m.hull}>
            <boxGeometry args={[0.5, 0.5, 0.7]} />
          </mesh>
          {[-1, 1].map((sgn) => (
            <mesh key={sgn} material={m.panel} position={[sgn * 1.0, 0, 0]}>
              <boxGeometry args={[1.4, 0.03, 0.55]} />
            </mesh>
          ))}
          <mesh material={i % 2 ? m.green : m.red} position={[0, 0.34, 0]}>
            <sphereGeometry args={[0.07, 8, 6]} />
          </mesh>
        </group>
      ))}

      {/* uzak dev gezegen silüeti: sol üstte, hedef halkalardan uzakta; koyu gövde + camgöbeği atmosfer kenarı */}
      <group ref={giant} position={[-30, 72, -85]}>
        <mesh material={m.giantBody}>
          <sphereGeometry args={[12, 40, 28]} />
        </mesh>
        <mesh material={m.giantRim} scale={1.025}>
          <sphereGeometry args={[12, 40, 28]} />
        </mesh>
      </group>
    </group>
  );
}

export function World() {
  return (
    <>
      <SkyAndFog />
      <Nebula />
      <Orbital />
      <Clouds />
      <Planets />
      <Stars />
      <Aurora />
    </>
  );
}
