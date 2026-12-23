// Tumbling wreckage: a few instanced chunks simulated on the CPU (they bounce on the water).
import { DynamicDrawUsage, IcosahedronGeometry, InstancedMesh, Matrix4, MeshStandardMaterial, Quaternion, Vector3 } from 'three';

export class Debris {
  constructor(count = 28) {
    const geo = new IcosahedronGeometry(0.5, 0);
    geo.scale(1, 0.28, 0.7);
    this.material = new MeshStandardMaterial({ color: 0x3a3d42, roughness: 0.55, metalness: 0.6, emissive: 0xff4a10, emissiveIntensity: 0 });
    this.mesh = new InstancedMesh(geo, this.material, count);
    this.mesh.instanceMatrix.setUsage(DynamicDrawUsage);
    this.mesh.frustumCulled = false;
    this.mesh.visible = false;
    this.items = Array.from({ length: count }, () => ({ p: new Vector3(), v: new Vector3(), q: new Quaternion(), axis: new Vector3(), spin: 0, size: 1 }));
    this.origin = new Vector3();
    this.age = 99;
    this.matrix = new Matrix4();
    this.scale = new Vector3();
    this.turn = new Quaternion();
  }

  burst(position, velocity) {
    this.age = 0;
    this.origin.copy(position);
    this.mesh.position.copy(position);
    for (const d of this.items) {
      d.p.set(0, 0, 0);
      d.v.randomDirection().multiplyScalar(12 + Math.random() * 34);
      d.v.y = Math.abs(d.v.y) * 0.9 + 6;
      d.v.addScaledVector(velocity, 0.25 + Math.random() * 0.45);
      d.q.random();
      d.axis.randomDirection();
      d.spin = 4 + Math.random() * 14;
      d.size = 0.3 + Math.random() ** 2 * 1.4;
    }
  }

  update(dt) {
    this.age += dt;
    this.mesh.visible = this.age < 3.4;
    if (!this.mesh.visible) return;
    this.material.emissiveIntensity = Math.max(0, 0.35 - this.age * 0.5);
    const shrink = Math.min(1, (3.4 - this.age) * 1.5);
    this.items.forEach((d, i) => {
      d.v.y -= 22 * dt;
      d.v.multiplyScalar(1 - 0.5 * dt);
      d.p.addScaledVector(d.v, dt);
      if (d.p.y + this.origin.y < 0 && d.v.y < 0) {
        d.p.y = -this.origin.y;
        d.v.multiplyScalar(0.45);
        d.v.y *= -0.6;
      }
      d.q.premultiply(this.turn.setFromAxisAngle(d.axis, d.spin * dt));
      this.mesh.setMatrixAt(i, this.matrix.compose(d.p, d.q, this.scale.setScalar(d.size * shrink)));
    });
    this.mesh.instanceMatrix.needsUpdate = true;
  }

  dispose() {
    this.mesh.removeFromParent();
    this.mesh.geometry.dispose();
    this.material.dispose();
    this.mesh.dispose();
  }
}
