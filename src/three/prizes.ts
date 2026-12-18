import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';

/**
 * 8 ödül için prosedürel 3D modeller (saf three.js – hem anlık görüntü hem R3F içinde kullanılır).
 * Her model ~1.6 birim yüksekliğinde, orijinde ortalanmış.
 */

const std = (color: string, roughness = 0.35, metalness = 0.1, extra: Partial<THREE.MeshStandardMaterialParameters> = {}) => new THREE.MeshStandardMaterial({ color, roughness, metalness, ...extra });
const mesh = (g: THREE.BufferGeometry, m: THREE.Material, p: [number, number, number] = [0, 0, 0], r: [number, number, number] = [0, 0, 0], s: number | [number, number, number] = 1) => {
  const o = new THREE.Mesh(g, m);
  o.position.set(...p);
  o.rotation.set(...r);
  if (typeof s === 'number') o.scale.setScalar(s);
  else o.scale.set(...s);
  o.castShadow = true;
  return o;
};
const rbox = (w: number, h: number, d: number, r: number) => new RoundedBoxGeometry(w, h, d, 4, r);
const lathe = (pts: [number, number][], seg = 32) => new THREE.LatheGeometry(pts.map(([x, y]) => new THREE.Vector2(x, y)), seg);

function starShape(r1: number, r2: number) {
  const s = new THREE.Shape();
  for (let i = 0; i < 10; i++) {
    const r = i % 2 ? r2 : r1;
    const a = Math.PI / 2 + (i * Math.PI) / 5;
    if (i === 0) s.moveTo(Math.cos(a) * r, Math.sin(a) * r);
    else s.lineTo(Math.cos(a) * r, Math.sin(a) * r);
  }
  s.closePath();
  return s;
}
const starGeo = (r1: number, r2: number, depth: number) => {
  const g = new THREE.ExtrudeGeometry(starShape(r1, r2), { depth, bevelEnabled: true, bevelThickness: depth * 0.4, bevelSize: depth * 0.4, bevelSegments: 3 });
  g.center();
  return g;
};

export function buildPrize(i: number): THREE.Group {
  const g = new THREE.Group();
  const gold = std('#ffd32a', 0.25, 0.6);
  switch (i) {
    case 0: {
      // sticker paketi: yuvarlatılmış kart + kabartma yıldız + kıvrık köşe
      g.add(mesh(rbox(1.3, 1.3, 0.14, 0.12), std('#6c5ce7', 0.4)));
      g.add(mesh(starGeo(0.42, 0.2, 0.08), gold, [0, 0.02, 0.12]));
      g.add(mesh(rbox(0.5, 0.5, 0.1, 0.08), std('#ff4757', 0.35), [-0.55, 0.62, -0.1], [0, 0, 0.3], 0.9));
      g.add(mesh(rbox(0.42, 0.42, 0.08, 0.06), std('#00d2d3', 0.35), [0.58, -0.55, -0.12], [0, 0, -0.4], 0.9));
      g.rotation.set(-0.15, 0.35, 0.05);
      break;
    }
    case 1: {
      // kahve kupası
      const cup = lathe([
        [0, -0.6],
        [0.42, -0.6],
        [0.5, -0.5],
        [0.56, 0.4],
        [0.6, 0.55],
        [0.52, 0.55],
        [0.48, 0.42],
        [0, 0.42],
      ]);
      g.add(mesh(cup, std('#ffa502', 0.3)));
      g.add(mesh(new THREE.CylinderGeometry(0.5, 0.5, 0.02, 32), std('#7a4126', 0.2), [0, 0.43, 0]));
      g.add(mesh(new THREE.TorusGeometry(0.24, 0.07, 12, 24), std('#ffa502', 0.3), [0.62, -0.02, 0], [0, 0, 0]));
      g.add(mesh(new THREE.TorusGeometry(0.565, 0.04, 8, 40), std('#ffffff', 0.3), [0, 0.15, 0], [Math.PI / 2, 0, 0]));
      for (let k = 0; k < 2; k++) g.add(mesh(new THREE.SphereGeometry(0.09, 12, 8), std('#ffffff', 0.6, 0, { transparent: true, opacity: 0.85 }), [-0.12 + k * 0.24, 0.72 + k * 0.14, 0]));
      g.rotation.set(0.2, -0.5, 0);
      break;
    }
    case 2: {
      // madalya / rozet: kurdele + altın disk + yıldız
      g.add(mesh(rbox(0.28, 0.9, 0.05, 0.03), std('#ff4757', 0.4), [-0.2, 0.5, -0.06], [0, 0, 0.35]));
      g.add(mesh(rbox(0.28, 0.9, 0.05, 0.03), std('#00d2d3', 0.4), [0.2, 0.5, -0.06], [0, 0, -0.35]));
      g.add(mesh(new THREE.CylinderGeometry(0.55, 0.55, 0.14, 40), gold, [0, -0.3, 0], [Math.PI / 2, 0, 0]));
      g.add(mesh(new THREE.TorusGeometry(0.55, 0.05, 10, 40), std('#ffa502', 0.25, 0.6), [0, -0.3, 0]));
      g.add(mesh(starGeo(0.3, 0.14, 0.06), std('#fff3b0', 0.2, 0.5), [0, -0.3, 0.1]));
      g.rotation.set(0, -0.35, 0);
      break;
    }
    case 3: {
      // mousepad
      g.add(mesh(rbox(1.8, 0.08, 1.2, 0.04), std('#00d2d3', 0.6)));
      g.add(mesh(rbox(1.7, 0.02, 0.36, 0.01), std('#38bdf8', 0.5), [0, 0.05, 0.25]));
      g.add(mesh(new THREE.SphereGeometry(0.2, 24, 16), std('#ffffff', 0.3), [0.45, 0.14, -0.2], [0, 0, 0], [1, 0.5, 1.4]));
      g.rotation.set(0.55, -0.5, 0);
      break;
    }
    case 4: {
      // oyuncu faresi
      const body = mesh(new THREE.SphereGeometry(0.5, 32, 24), std('#ff4757', 0.25), [0, 0, 0], [0, 0, 0], [0.75, 0.45, 1.1]);
      g.add(body);
      g.add(mesh(new THREE.CylinderGeometry(0.06, 0.06, 0.1, 16), std('#1e1b4b', 0.4), [0, 0.22, -0.2], [0, 0, Math.PI / 2]));
      g.add(mesh(rbox(0.02, 0.05, 0.4, 0.01), std('#1e1b4b', 0.4), [0, 0.2, -0.3]));
      g.add(mesh(rbox(0.12, 0.03, 0.3, 0.015), std('#00d2d3', 0.2, 0, { emissive: '#00d2d3', emissiveIntensity: 0.6 }), [0.32, 0.02, 0.05], [0, 0, -0.6]));
      g.rotation.set(0.55, -0.6, 0);
      g.scale.setScalar(1.35);
      break;
    }
    case 5: {
      // kulaklık
      const band = new THREE.TorusGeometry(0.62, 0.07, 12, 40, Math.PI);
      g.add(mesh(band, std('#6c5ce7', 0.3), [0, 0.05, 0]));
      for (const sx of [-1, 1]) {
        g.add(mesh(new THREE.CylinderGeometry(0.3, 0.3, 0.22, 32), std('#6c5ce7', 0.3), [sx * 0.62, -0.18, 0], [0, 0, Math.PI / 2]));
        g.add(mesh(new THREE.CylinderGeometry(0.24, 0.24, 0.06, 32), std('#2ed573', 0.4), [sx * 0.5, -0.18, 0], [0, 0, Math.PI / 2]));
        g.add(mesh(new THREE.TorusGeometry(0.26, 0.05, 10, 32), std('#1e1b4b', 0.6), [sx * 0.48, -0.18, 0], [0, Math.PI / 2, 0]));
      }
      g.rotation.set(0.1, -0.5, 0);
      break;
    }
    case 6: {
      // yıldız sandık (sürpriz kutu)
      g.add(mesh(rbox(1.3, 0.75, 0.9, 0.08), std('#ff4757', 0.35), [0, -0.3, 0]));
      const lid = mesh(rbox(1.36, 0.36, 0.96, 0.12), std('#ff6b78', 0.3), [0, 0.25, 0]);
      g.add(lid);
      g.add(mesh(rbox(0.18, 1.2, 0.98, 0.03), gold, [0, -0.08, 0]));
      g.add(mesh(rbox(1.4, 0.1, 0.98, 0.03), gold, [0, 0.05, 0]));
      g.add(mesh(starGeo(0.24, 0.11, 0.06), std('#fff3b0', 0.2, 0.5, { emissive: '#ffd32a', emissiveIntensity: 0.5 }), [0, -0.25, 0.5]));
      g.rotation.set(0.25, -0.55, 0);
      break;
    }
    case 7: {
      // PS5 benzeri konsol: kavisli beyaz paneller, siyah çekirdek, mavi LED, yanında kontrolcü
      const core = mesh(rbox(0.28, 1.7, 0.85, 0.06), std('#14122e', 0.35, 0.3));
      g.add(core);
      const panel = new THREE.Shape();
      panel.moveTo(0, -0.88);
      panel.lineTo(0.28, -0.88);
      panel.bezierCurveTo(0.42, -0.4, 0.34, 0.3, 0.46, 0.95);
      panel.bezierCurveTo(0.25, 0.98, 0.08, 0.92, 0, 0.86);
      panel.closePath();
      const pg = new THREE.ExtrudeGeometry(panel, { depth: 0.78, bevelEnabled: true, bevelThickness: 0.04, bevelSize: 0.04, bevelSegments: 4, curveSegments: 16 });
      pg.translate(0, 0, -0.39);
      const white = std('#f7f8fc', 0.22, 0.05);
      g.add(mesh(pg, white, [0.14, 0, 0]));
      const left = mesh(pg, white, [-0.14, 0, 0], [0, 0, 0], [-1, 1, 1]);
      g.add(left);
      g.add(mesh(rbox(0.05, 1.5, 0.04, 0.015), std('#38bdf8', 0.2, 0, { emissive: '#38bdf8', emissiveIntensity: 2.2 }), [0, 0, 0.43]));
      // kontrolcü
      const pad = new THREE.Group();
      pad.add(mesh(new THREE.CapsuleGeometry(0.16, 0.42, 6, 16), white, [0, 0, 0], [0, 0, Math.PI / 2]));
      pad.add(mesh(new THREE.CapsuleGeometry(0.12, 0.14, 6, 12), white, [-0.24, -0.14, 0], [0, 0, 0.4]));
      pad.add(mesh(new THREE.CapsuleGeometry(0.12, 0.14, 6, 12), white, [0.24, -0.14, 0], [0, 0, -0.4]));
      pad.add(mesh(rbox(0.2, 0.12, 0.05, 0.02), std('#14122e', 0.3), [0, 0.02, 0.14]));
      pad.add(mesh(new THREE.SphereGeometry(0.04, 10, 8), std('#38bdf8', 0.2, 0, { emissive: '#38bdf8', emissiveIntensity: 1.5 }), [0.16, 0.04, 0.15]));
      pad.position.set(0.95, -0.68, 0.35);
      pad.rotation.set(-0.9, -0.4, 0);
      pad.scale.setScalar(0.85);
      g.add(pad);
      g.rotation.set(0.05, -0.55, 0);
      break;
    }
  }
  return g;
}

/** PS5 için döner altın kaide */
export function buildPedestal(): THREE.Group {
  const g = new THREE.Group();
  const gold = std('#ffd32a', 0.22, 0.75);
  g.add(mesh(new THREE.CylinderGeometry(1.05, 1.2, 0.22, 48), gold, [0, -1.08, 0]));
  g.add(mesh(new THREE.TorusGeometry(1.05, 0.05, 10, 48), std('#fff3b0', 0.2, 0.6), [0, -0.97, 0], [Math.PI / 2, 0, 0]));
  return g;
}

// ------------------------------------------------------------- anlık görüntüler
let snapshots: string[] | null = null;
let pending: Promise<string[]> | null = null;
const listeners = new Set<() => void>();

/**
 * Ödül stüdyosu: ikonları çizen WebGL bağlamı, iş bitince atılmaz. Sonuç / şampiyon ekranındaki dönen ödül modeli
 * (PrizeStage) aynı bağlamı ve derlenmiş programları kullanır: oyun biterken yeni bağlam kurup shader derlemek
 * 55–90 ms'lik bir takılma yaratıyordu.
 */
export interface PrizeStudio {
  canvas: HTMLCanvasElement;
  renderer: THREE.WebGLRenderer;
  scene: THREE.Scene;
  cam: THREE.PerspectiveCamera;
}
let studio: PrizeStudio | null = null;
/** Hazır stüdyo; ikonlar henüz çizilmediyse ya da bağlam kaybedildiyse null (çağıran Prize3D'ye düşer) */
export const prizeStudio = () => (studio && !studio.renderer.getContext().isContextLost() ? studio : null);

/** 8 ödülü bir kez offscreen render edip "3D render" ikonlarına dönüştürür (bağlam prizeStudio() için saklanır) */
export function getPrizeSnapshots(): Promise<string[]> {
  if (snapshots) return Promise.resolve(snapshots);
  if (pending) return pending;
  pending = new Promise((resolve) => {
    requestAnimationFrame(() => {
      const size = 256;
      const canvas = document.createElement('canvas');
      const renderer = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: true, preserveDrawingBuffer: true });
      renderer.setSize(size, size, false);
      renderer.toneMapping = THREE.ACESFilmicToneMapping;
      renderer.shadowMap.enabled = false;
      const scene = new THREE.Scene();
      const pmrem = new THREE.PMREMGenerator(renderer);
      scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
      scene.add(new THREE.HemisphereLight('#ffffff', '#8f7dff', 0.8));
      const key = new THREE.DirectionalLight('#fff1d6', 2.2);
      key.position.set(3, 4, 5);
      scene.add(key);
      const rim = new THREE.DirectionalLight('#bff6ff', 2);
      rim.position.set(-3, 2, -4);
      scene.add(rim);
      const cam = new THREE.PerspectiveCamera(30, 1, 0.1, 50);
      const out: string[] = [];
      for (let i = 0; i < 8; i++) {
        const m = buildPrize(i);
        scene.add(m);
        const box = new THREE.Box3().setFromObject(m);
        const c = box.getCenter(new THREE.Vector3());
        const r = box.getSize(new THREE.Vector3()).length() / 2;
        const dist = r / Math.sin((cam.fov * Math.PI) / 360) * 1.02;
        cam.position.set(c.x, c.y + r * 0.15, c.z + dist);
        cam.lookAt(c);
        renderer.render(scene, cam);
        out.push(canvas.toDataURL('image/png'));
        scene.remove(m);
        // materyaller bilerek bırakılır: derlenmiş programlar bellekte kalsın (stüdyo yeniden kullanılıyor)
        m.traverse((o) => {
          if (o instanceof THREE.Mesh) o.geometry.dispose();
        });
      }
      // kaide de bir kez çizilir (programı hazır olsun); ikonlara girmez
      const ped = buildPedestal();
      scene.add(ped);
      renderer.render(scene, cam);
      scene.remove(ped);
      pmrem.dispose();
      // sonuç ekranındaki ışıklandırma (Prize3D ile aynı)
      scene.environmentIntensity = 0.8;
      rim.intensity = 2.4;
      canvas.addEventListener('webglcontextlost', () => (studio = null));
      studio = { canvas, renderer, scene, cam };
      snapshots = out;
      for (const l of listeners) l();
      resolve(out);
    });
  });
  return pending;
}

export function subscribeSnapshots(cb: () => void) {
  listeners.add(cb);
  return () => {
    listeners.delete(cb);
  };
}
export const readSnapshots = () => snapshots;
