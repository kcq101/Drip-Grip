// A slouchy Santa hat: creased velvet, strands of fur on the brim and pompom, and a tip that swings.
import * as THREE from 'three';

const RX = 0.1, RZ = 0.12;          // brim radius, side to side and front to back (m)
let seed = 11;
const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);

// The path of the cloth: up over the crown, folding over, hanging beside the ear.
const PATH = [[0, -0.012, 0], [0.002, 0.03, -0.004], [0.014, 0.064, -0.008], [0.046, 0.086, -0.006], [0.088, 0.08, 0.004], [0.121, 0.047, 0.014], [0.136, 0.002, 0.02], [0.14, -0.045, 0.024]];
const WIDTH = [[0, 1], [0.16, 0.95], [0.32, 0.74], [0.5, 0.5], [0.7, 0.31], [0.88, 0.17], [1, 0.09]];
function widthAt(u) {
  let i = 1; while (i < WIDTH.length - 1 && u > WIDTH[i][0]) i++;
  const [a, x] = WIDTH[i - 1], [b, y] = WIDTH[i], t = (u - a) / (b - a);
  return x + (y - x) * t * t * (3 - 2 * t) * 0.5 + (y - x) * t * 0.5;
}

function clothBump() {
  const c = document.createElement('canvas'); c.width = c.height = 128;
  const g = c.getContext('2d'), d = g.createImageData(128, 128);
  for (let i = 0; i < d.data.length; i += 4) { const v = 110 + rnd() * 90; d.data[i] = d.data[i + 1] = d.data[i + 2] = v; d.data[i + 3] = 255; }
  g.putImageData(d, 0, 0);
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(7, 5);
  return t;
}

// density scales the number of fur strands: 1 for the game, more for close-ups.
export function makeHat(density = 1) {
  const hat = new THREE.Group(), swing = { value: V() };
  const curve = new THREE.CatmullRomCurve3(PATH.map(p => V(...p)));

  const RINGS = 72, SIDES = 48, pos = [], uv = [], bend = [], index = [];
  for (let i = 0; i <= RINGS; i++) {
    const u = i / RINGS, o = curve.getPointAt(u), t = curve.getTangentAt(u);
    const x = V().crossVectors(t, V(0, 0, 1)).normalize(), z = V().crossVectors(x, t).normalize(), w = widthAt(u);
    const loose = Math.min(1, Math.max(0, (u - 0.1) * 3.5));
    for (let j = 0; j <= SIDES; j++) {
      const a = j / SIDES * Math.PI * 2;
      const crease = 1 + loose * (0.05 * Math.sin(u * 31 + Math.sin(a * 2) * 1.8) + 0.045 * Math.sin(a * 5 + u * 11) + 0.03 * Math.sin(a * 9 - u * 23));
      const p = o.clone().addScaledVector(x, Math.cos(a) * RX * w * crease).addScaledVector(z, Math.sin(a) * RZ * w * crease * (1 - loose * 0.12));
      pos.push(p.x, p.y, p.z); uv.push(j / SIDES, u); bend.push(u * u);
      if (i < RINGS && j < SIDES) { const k = i * (SIDES + 1) + j; index.push(k, k + 1, k + SIDES + 1, k + 1, k + SIDES + 2, k + SIDES + 1); }
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geo.setAttribute('bend', new THREE.Float32BufferAttribute(bend, 1));
  geo.setIndex(index); geo.computeVertexNormals();
  const velvet = new THREE.MeshPhysicalMaterial({ color: 0xa30d18, roughness: 0.95, side: THREE.DoubleSide, sheen: 1, sheenRoughness: 0.45, sheenColor: new THREE.Color(0xff5a55), bumpMap: clothBump(), bumpScale: 0.7 });
  velvet.onBeforeCompile = s => {
    s.uniforms.swing = swing;
    s.vertexShader = 'attribute float bend; uniform vec3 swing;\n' + s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n transformed += swing * bend;');
  };
  hat.add(new THREE.Mesh(geo, velvet));

  // fur: thin tapered strands over a soft core
  const wool = new THREE.MeshStandardMaterial({ color: 0xe9e2d8, roughness: 1 });
  const strandMat = new THREE.MeshStandardMaterial({ color: 0xfffaf2, roughness: 1 });
  const strand = new THREE.ConeGeometry(0.5, 1, 3, 1, true); strand.translate(0, 0.5, 0);
  function fur(parent, n, place) {
    const m = new THREE.InstancedMesh(strand, strandMat, n), d = new THREE.Object3D(), up = V(0, 1, 0), tint = new THREE.Color();
    for (let i = 0; i < n; i++) {
      const dir = V(); place(d.position, dir);
      dir.normalize().add(V(rnd() - 0.5, rnd() - 0.75, rnd() - 0.5).multiplyScalar(1.1)).normalize();
      d.quaternion.setFromUnitVectors(up, dir);
      const w = 0.0021 + rnd() * 0.0016; d.scale.set(w, 0.007 + rnd() * 0.008, w); d.updateMatrix(); m.setMatrixAt(i, d.matrix);
      const s = 0.84 + rnd() * 0.16; m.setColorAt(i, tint.setRGB(s, s * 0.985, s * 0.96));
    }
    m.frustumCulled = false; parent.add(m);
  }
  const TUBE = 0.0135;
  const core = new THREE.Mesh(new THREE.TorusGeometry(1, 0.125, 12, 48), wool);
  core.rotation.x = Math.PI / 2; core.scale.set(RX + 0.004, RZ + 0.004, 0.135); core.position.y = -0.008; hat.add(core);
  fur(hat, Math.round(3200 * density), (p, dir) => {
    const a = rnd() * Math.PI * 2, b = rnd() * Math.PI * 2, wob = 1 + 0.12 * Math.sin(a * 7) + 0.08 * Math.sin(a * 13);
    dir.set(Math.cos(a) * Math.cos(b), Math.sin(b) * 1.1, Math.sin(a) * Math.cos(b));
    p.set(Math.cos(a) * (RX + 0.004), -0.008, Math.sin(a) * (RZ + 0.004)).addScaledVector(dir, TUBE * wob * 0.8);
  });
  const pom = new THREE.Group(), end = curve.getPointAt(1).add(V(0, -0.012, 0)); pom.position.copy(end); hat.add(pom);
  pom.add(new THREE.Mesh(new THREE.SphereGeometry(0.0175, 16, 12), wool));
  fur(pom, Math.round(1300 * density), (p, dir) => { dir.set(rnd() - 0.5, rnd() - 0.5, rnd() - 0.5).normalize(); p.copy(dir).multiplyScalar(0.0155); });

  // Swing the loose tip: x and z are sideways and forward offsets in metres.
  hat.userData.swing = (x, y, z) => { swing.value.set(x, y, z); pom.position.copy(end).add(swing.value); };
  return hat;
}

// Seat the hat on a head bone while the model stands in its bind pose at the origin.
export function wearHat(hat, head) {
  head.updateWorldMatrix(true, false);
  const p = head.getWorldPosition(V());
  head.add(hat);
  hat.quaternion.copy(head.getWorldQuaternion(new THREE.Quaternion()).invert()).multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(-0.2, 0, 0.06)));
  hat.position.copy(head.worldToLocal(V(p.x, p.y + 0.198, p.z + 0.03)));
}
