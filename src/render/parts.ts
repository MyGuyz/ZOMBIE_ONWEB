import * as THREE from 'three';

/** ต่อชิ้นส่วนเรขาคณิตง่าย ๆ เป็น BufferGeometry ก้อนเดียว (สี + เรืองแสงต่อจุดยอด) */

export interface PartOpts {
  rx?: number;
  ry?: number;
  rz?: number;
  /** ความเรืองแสง */
  glow?: number;
  /** ไล่เงาโคนให้ดูติดพื้น */
  ao?: boolean;
}

const m = new THREE.Matrix4();
const e = new THREE.Euler();
const qt = new THREE.Quaternion();
const v = new THREE.Vector3();
const one = new THREE.Vector3(1, 1, 1);
const c = new THREE.Color();
const nm = new THREE.Matrix3();

export class Parts {
  private readonly pos: number[] = [];
  private readonly nor: number[] = [];
  private readonly col: number[] = [];
  private readonly glow: number[] = [];
  /** ออฟเซ็ตที่ใช้กับทุกชิ้นถัดไป */
  ox = 0;
  oy = 0;
  oz = 0;
  orot = 0;

  add(geo: THREE.BufferGeometry, x: number, y: number, z: number, color: number, o: PartOpts = {}): this {
    const g = geo.index ? geo.toNonIndexed() : geo;
    e.set(o.rx ?? 0, o.ry ?? 0, o.rz ?? 0);
    qt.setFromEuler(e);
    m.compose(v.set(x, y, z), qt, one);
    if (this.orot) m.premultiply(new THREE.Matrix4().makeRotationY(this.orot));
    m.premultiply(new THREE.Matrix4().makeTranslation(this.ox, this.oy, this.oz));
    nm.getNormalMatrix(m);
    const p = g.attributes.position as THREE.BufferAttribute;
    const n = g.attributes.normal as THREE.BufferAttribute;
    c.set(color);
    for (let i = 0; i < p.count; i++) {
      v.fromBufferAttribute(p, i).applyMatrix4(m);
      this.pos.push(v.x, v.y, v.z);
      const k = o.ao === false || o.glow ? 1 : Math.min(1, 0.6 + Math.max(0, v.y) * 0.55);
      this.col.push(c.r * k, c.g * k, c.b * k);
      this.glow.push(o.glow ?? 0);
      v.fromBufferAttribute(n, i).applyMatrix3(nm).normalize();
      this.nor.push(v.x, v.y, v.z);
    }
    g.dispose();
    geo.dispose();
    return this;
  }
  box(w: number, h: number, d: number, x: number, y: number, z: number, color: number, o?: PartOpts): this {
    return this.add(new THREE.BoxGeometry(w, h, d), x, y, z, color, o);
  }
  cyl(r0: number, r1: number, h: number, x: number, y: number, z: number, color: number, o?: PartOpts & { seg?: number }): this {
    return this.add(new THREE.CylinderGeometry(r1, r0, h, o?.seg ?? 12), x, y, z, color, o);
  }
  ball(r: number, x: number, y: number, z: number, color: number, o?: PartOpts & { sx?: number; sy?: number; sz?: number }): this {
    const g = new THREE.SphereGeometry(r, 10, 8);
    g.scale(o?.sx ?? 1, o?.sy ?? 1, o?.sz ?? 1);
    return this.add(g, x, y, z, color, o);
  }
  torus(r: number, t: number, x: number, y: number, z: number, color: number, o?: PartOpts): this {
    return this.add(new THREE.TorusGeometry(r, t, 7, 14), x, y, z, color, o);
  }
  /** กล่องหน้าตัดสี่เหลี่ยมคางหมู: ด้านบนหดตาม tx,tz (ใช้กับห้องโดยสารรถ หลังคา) */
  wedge(w: number, h: number, d: number, tx: number, tz: number, x: number, y: number, z: number, color: number, o?: PartOpts & { shift?: number }): this {
    const g = new THREE.BoxGeometry(w, h, d).toNonIndexed();
    const p = g.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < p.count; i++) {
      if (p.getY(i) > 0) p.setXYZ(i, p.getX(i) * tx, p.getY(i), p.getZ(i) * tz + (o?.shift ?? 0));
    }
    g.computeVertexNormals();
    return this.add(g, x, y, z, color, o);
  }

  build(): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.nor, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3));
    g.setAttribute('aGlow', new THREE.Float32BufferAttribute(this.glow, 1));
    return g;
  }
}
