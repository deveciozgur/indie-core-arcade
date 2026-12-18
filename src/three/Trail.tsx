import { useMemo, useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import { frame } from './frame';
import { power } from './power';

const N = 64; // iz örnek sayısı
const SAMPLE = 1 / 60; // kare hızından bağımsız örnekleme aralığı (sn)

/**
 * 3D Ribbon / Trail: nozülün geçmiş konumlarından kameraya bakan, yumuşakça incelerek
 * kaybolan HDR plazma şeridi. Geometri bir kez ayrılır, her karede yerinde güncellenir (sıfır GC).
 */
export function Trail() {
  const { camera } = useThree();
  const hist = useMemo(() => new Float32Array(N * 3), []);
  const st = useRef({ acc: 0, filled: 0, intensity: 0 });
  const tmp = useMemo(() => ({ a: new THREE.Vector3(), b: new THREE.Vector3(), tan: new THREE.Vector3(), view: new THREE.Vector3(), side: new THREE.Vector3() }), []);

  const geo = useMemo(() => {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(N * 2 * 3), 3).setUsage(THREE.DynamicDrawUsage));
    const tAttr = new Float32Array(N * 2);
    const sAttr = new Float32Array(N * 2);
    for (let i = 0; i < N; i++) {
      tAttr[i * 2] = tAttr[i * 2 + 1] = i / (N - 1);
      sAttr[i * 2] = -1;
      sAttr[i * 2 + 1] = 1;
    }
    g.setAttribute('aT', new THREE.BufferAttribute(tAttr, 1));
    g.setAttribute('aS', new THREE.BufferAttribute(sAttr, 1));
    const idx: number[] = [];
    for (let i = 0; i < N - 1; i++) {
      const a = i * 2;
      idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
    }
    g.setIndex(idx);
    g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e6);
    return g;
  }, []);

  const mat = useMemo(
    () =>
      new THREE.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        // toplamalı + örtücü karışım: alfa 0 iken yalnızca ışık ekler; kombo arttıkça arka planı örter, böylece kademe
        // rengi aydınlık / turuncu gökyüzünde beyaza karışmaz. Tampon alfasına dokunulmaz.
        blending: THREE.CustomBlending,
        blendSrc: THREE.OneFactor,
        blendDst: THREE.OneMinusSrcAlphaFactor,
        blendSrcAlpha: THREE.ZeroFactor,
        blendDstAlpha: THREE.OneFactor,
        side: THREE.DoubleSide,
        toneMapped: false,
        uniforms: { uInt: { value: 0 }, uTime: { value: 0 }, uTint: { value: new THREE.Color() }, uK: { value: 0 } },
        vertexShader: `
          attribute float aT; attribute float aS; varying float vT; varying float vS;
          void main(){ vT = aT; vS = aS; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
        fragmentShader: `
          uniform float uInt; uniform float uTime; uniform vec3 uTint; uniform float uK; varying float vT; varying float vS;
          void main(){
            float edge = 1.0 - smoothstep(0.35, 1.0, abs(vS));          // yumuşak kenar
            float fade = pow(1.0 - vT, 1.6);                              // kuyruğa doğru sönüm
            float flick = 0.85 + 0.15 * sin(vT * 40.0 - uTime * 30.0);   // enerji akışı
            vec3 hot = mix(vec3(6.0, 5.2, 3.2), uTint * 0.75 + 0.25, uK); // beyaz-sarı çekirdek; kombo arttıkça kademe rengi
            vec3 warm = uTint;                                            // kombo kademesinin rengi
            vec3 cool = uTint * 0.3 + vec3(0.1, 0.02, 0.12);              // kuyrukta koyulaşır
            vec3 c = mix(hot, warm, smoothstep(0.0, 0.35, vT));
            c = mix(c, cool, smoothstep(0.4, 1.0, vT));
            float core = 1.0 - smoothstep(0.0, 0.45, abs(vS));
            c += mix(vec3(2.0), vec3(0.35), uK) * core * (1.0 - vT);
            gl_FragColor = vec4(c * edge * fade * flick * uInt * mix(1.0, 0.7, uK), min(1.0, edge * fade * 1.3) * min(1.0, uInt) * uK * 0.9);
          }`,
      }),
    [],
  );

  useFrame(() => {
    const s = st.current;
    const nz = frame.nozzle;
    const v = frame.v;
    // yoğunluk: oyunda itki + uçuş; bekleme/yanma sırasında söner
    const flying = !!v && (v.phase === 'approach' || v.phase === 'hit' || v.phase === 'summit' || (v.phase === 'countdown' && v.countdownN === 0));
    const target = flying ? 0.55 + Math.min(1, v!.thrust) * 0.45 + frame.warp * 0.4 : 0;
    s.intensity += (target - s.intensity) * Math.min(1, frame.dt * (flying ? 6 : 3));
    mat.uniforms.uInt.value = s.intensity;
    mat.uniforms.uTime.value = frame.shaderTime;
    (mat.uniforms.uTint.value as THREE.Color).copy(power.color);
    mat.uniforms.uK.value = Math.min(1, power.level);

    // sabit aralıklı örnekleme (hit-stop'ta durur)
    s.acc += frame.mdt;
    if (s.filled === 0) {
      for (let i = 0; i < N; i++) {
        hist[i * 3] = nz.x;
        hist[i * 3 + 1] = nz.y;
        hist[i * 3 + 2] = nz.z;
      }
      s.filled = 1;
    }
    // kombo arttıkça örnekler seyrekleşir → iz uzar (x8'de ~1,6 kat)
    const sample = SAMPLE * (1 + power.level * 0.2);
    while (s.acc >= sample) {
      s.acc -= sample;
      hist.copyWithin(3, 0, (N - 1) * 3);
    }
    hist[0] = nz.x;
    hist[1] = nz.y - 0.05;
    hist[2] = nz.z;

    // kameraya bakan şerit
    const pos = geo.attributes.position as THREE.BufferAttribute;
    const arr = pos.array as Float32Array;
    const { a, b, tan, view, side } = tmp;
    const width = 0.2 + frame.warp * 0.12 + (v ? v.combo : 0) * 0.015 + power.pop * 0.12;
    for (let i = 0; i < N; i++) {
      a.set(hist[i * 3], hist[i * 3 + 1], hist[i * 3 + 2]);
      const j = i < N - 1 ? i + 1 : i - 1;
      b.set(hist[j * 3], hist[j * 3 + 1], hist[j * 3 + 2]);
      tan.subVectors(i < N - 1 ? b : a, i < N - 1 ? a : b);
      if (tan.lengthSq() < 1e-8) tan.set(0, -1, 0);
      view.subVectors(camera.position, a);
      side.crossVectors(tan, view).normalize();
      const w = width * Math.pow(1 - i / N, 1.2);
      arr[i * 6] = a.x - side.x * w;
      arr[i * 6 + 1] = a.y - side.y * w;
      arr[i * 6 + 2] = a.z - side.z * w;
      arr[i * 6 + 3] = a.x + side.x * w;
      arr[i * 6 + 4] = a.y + side.y * w;
      arr[i * 6 + 5] = a.z + side.z * w;
    }
    pos.needsUpdate = true;
  });

  return <mesh geometry={geo} material={mat} frustumCulled={false} renderOrder={5} />;
}
