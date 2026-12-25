import * as THREE from 'three';

interface ActiveParticle {
  mesh: THREE.Mesh;
  velocity: THREE.Vector3;
  age: number;
  maxLife: number;
  startScale: number;
  endScale: number;
  fadeOpacity: boolean;
  gravity: number;
}

export class EffectsManager {
  public readonly group = new THREE.Group();
  private particles: ActiveParticle[] = [];

  private readonly puffGeom = new THREE.IcosahedronGeometry(1, 0);
  private readonly boxGeom = new THREE.BoxGeometry(1, 1, 1);

  public spawnExplosion(pos: THREE.Vector3, radiusM: number, isAir: boolean = false): void {
    const coreScale = Math.max(10, radiusM * 0.65);

    // Bright orange/yellow fireball
    const fireMat = new THREE.MeshBasicMaterial({
      color: 0xffaa22,
      transparent: true,
      opacity: 0.95,
    });
    const fireMesh = new THREE.Mesh(this.puffGeom, fireMat);
    fireMesh.position.copy(pos);
    this.group.add(fireMesh);
    this.particles.push({
      mesh: fireMesh,
      velocity: new THREE.Vector3(0, isAir ? 4 : 18, 0),
      age: 0,
      maxLife: 0.85,
      startScale: coreScale * 0.35,
      endScale: coreScale * 1.55,
      fadeOpacity: true,
      gravity: 0,
    });

    // Expanding dark smoke puffs
    const smokeCount = isAir ? 7 : 10;
    for (let i = 0; i < smokeCount; i++) {
      const smokeMat = new THREE.MeshLambertMaterial({
        color: i % 2 === 0 ? 0x33302e : 0x58504a,
        flatShading: true,
        transparent: true,
        opacity: 0.82,
      });
      const m = new THREE.Mesh(this.puffGeom, smokeMat);
      m.position.copy(pos);
      const ang = (i / smokeCount) * Math.PI * 2 + Math.random() * 0.4;
      const spd = (12 + Math.random() * 34) * (coreScale / 24);
      this.group.add(m);
      this.particles.push({
        mesh: m,
        velocity: new THREE.Vector3(
          Math.cos(ang) * spd,
          (isAir ? -5 : 15) + Math.random() * 38,
          Math.sin(ang) * spd
        ),
        age: 0,
        maxLife: 1.5 + Math.random() * 1.1,
        startScale: coreScale * 0.25,
        endScale: coreScale * 1.35,
        fadeOpacity: true,
        gravity: isAir ? 6 : -3,
      });
    }

    // Flying glowing debris shards
    for (let i = 0; i < 8; i++) {
      const shardMat = new THREE.MeshBasicMaterial({
        color: i % 2 === 0 ? 0xff6611 : 0xffee77,
      });
      const shard = new THREE.Mesh(this.boxGeom, shardMat);
      shard.position.copy(pos);
      const a = Math.random() * Math.PI * 2;
      const spd = 35 + Math.random() * 85;
      this.group.add(shard);
      this.particles.push({
        mesh: shard,
        velocity: new THREE.Vector3(
          Math.cos(a) * spd,
          25 + Math.random() * 75,
          Math.sin(a) * spd
        ),
        age: 0,
        maxLife: 0.9 + Math.random() * 0.6,
        startScale: Math.max(1.5, coreScale * 0.09),
        endScale: 0.4,
        fadeOpacity: false,
        gravity: 65,
      });
    }
  }

  public spawnSmokePuff(pos: THREE.Vector3, scale: number = 3.2, tint: number = 0xdce2e8): void {
    const mat = new THREE.MeshBasicMaterial({
      color: tint,
      transparent: true,
      opacity: 0.58,
    });
    const m = new THREE.Mesh(this.puffGeom, mat);
    m.position.copy(pos);
    this.group.add(m);
    this.particles.push({
      mesh: m,
      velocity: new THREE.Vector3(
        (Math.random() - 0.5) * 4,
        2 + Math.random() * 3,
        (Math.random() - 0.5) * 4
      ),
      age: 0,
      maxLife: 0.95,
      startScale: scale * 0.5,
      endScale: scale * 2.4,
      fadeOpacity: true,
      gravity: 0,
    });
  }

  public spawnContrail(pos: THREE.Vector3): void {
    const mat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.25,
    });
    const m = new THREE.Mesh(this.puffGeom, mat);
    m.position.copy(pos);
    this.group.add(m);
    this.particles.push({
      mesh: m,
      velocity: new THREE.Vector3(0, 0, 0),
      age: 0,
      maxLife: 1.2,
      startScale: 0.4,
      endScale: 1.8,
      fadeOpacity: true,
      gravity: 0,
    });
  }

  public spawnExhaust(pos: THREE.Vector3): void {
    const mat = new THREE.MeshBasicMaterial({
      color: 0xaa9988,
      transparent: true,
      opacity: 0.15,
    });
    const m = new THREE.Mesh(this.puffGeom, mat);
    m.position.copy(pos);
    this.group.add(m);
    this.particles.push({
      mesh: m,
      velocity: new THREE.Vector3(0, 0, 0),
      age: 0,
      maxLife: 0.4,
      startScale: 0.6,
      endScale: 1.5,
      fadeOpacity: true,
      gravity: 0,
    });
  }

  public spawnFlakBurst(pos: THREE.Vector3): void {
    const flashMat = new THREE.MeshBasicMaterial({ color: 0xffaa33 });
    const flash = new THREE.Mesh(this.puffGeom, flashMat);
    flash.position.copy(pos);
    this.group.add(flash);
    this.particles.push({
      mesh: flash,
      velocity: new THREE.Vector3(),
      age: 0,
      maxLife: 0.2,
      startScale: 4,
      endScale: 9,
      fadeOpacity: false,
      gravity: 0,
    });

    const flakSmokeMat = new THREE.MeshBasicMaterial({
      color: 0x262626,
      transparent: true,
      opacity: 0.78,
    });
    const puff = new THREE.Mesh(this.puffGeom, flakSmokeMat);
    puff.position.copy(pos);
    this.group.add(puff);
    this.particles.push({
      mesh: puff,
      velocity: new THREE.Vector3(0, 2, 0),
      age: 0,
      maxLife: 1.6,
      startScale: 6,
      endScale: 19,
      fadeOpacity: true,
      gravity: 0,
    });
  }

  public update(dt: number): void {
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.age += dt;
      if (p.age >= p.maxLife) {
        this.group.remove(p.mesh);
        (p.mesh.material as THREE.Material).dispose();
        this.particles.splice(i, 1);
        continue;
      }

      const t = p.age / p.maxLife;
      p.velocity.y -= p.gravity * dt;
      p.mesh.position.addScaledVector(p.velocity, dt);
      p.mesh.rotation.x += dt * 1.8;
      p.mesh.rotation.y += dt * 2.1;

      const s = p.startScale + (p.endScale - p.startScale) * t;
      p.mesh.scale.setScalar(Math.max(0.05, s));

      if (p.fadeOpacity) {
        const mat = p.mesh.material as THREE.MeshBasicMaterial;
        mat.opacity = (1 - t) * 0.85;
      }
    }
  }

  public clear(): void {
    for (const p of this.particles) {
      this.group.remove(p.mesh);
      (p.mesh.material as THREE.Material).dispose();
    }
    this.particles = [];
  }
}
