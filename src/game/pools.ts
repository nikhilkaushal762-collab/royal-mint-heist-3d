import * as THREE from 'three';

interface Tracer {
  mesh: THREE.Mesh;
  active: boolean;
  life: number;
  maxLife: number;
  vx: number;
  vy: number;
  vz: number;
}

interface Particle {
  mesh: THREE.Mesh;
  active: boolean;
  life: number;
  maxLife: number;
  vx: number;
  vy: number;
  vz: number;
  gravity: number;
  baseScale: number;
}

interface SmokeSprite {
  sprite: THREE.Sprite;
  mat: THREE.SpriteMaterial;
  active: boolean;
  life: number;
  maxLife: number;
  vx: number;
  vy: number;
  vz: number;
  baseScale: number;
}

interface Flash {
  sprite: THREE.Sprite;
  active: boolean;
  life: number;
  maxLife: number;
  baseScale: number;
}

/**
 * Strict pre-allocated object pool for bullet tracers, shell casings,
 * muzzle flashes, impact/drill sparks, and soft billboard smoke puffs.
 */
export class EffectsPool {
  private tracers: Tracer[] = [];
  private sparks: Particle[] = [];
  private casings: Particle[] = [];
  private smoke: SmokeSprite[] = [];
  private flashes: Flash[] = [];
  private group = new THREE.Group();

  private tracerGeo: THREE.BoxGeometry;
  private sparkGeo: THREE.BoxGeometry;
  private casingGeo: THREE.CylinderGeometry;
  private flashMatPool: THREE.SpriteMaterial[] = [];

  private tracerCursor = 0;
  private sparkCursor = 0;
  private casingCursor = 0;
  private smokeCursor = 0;
  private flashCursor = 0;

  private readonly tmpDir = new THREE.Vector3();
  private readonly up = new THREE.Vector3(0, 0, 1);
  private maxActiveSparks = 72;

  constructor(scene: THREE.Scene, glowTex: THREE.Texture) {
    this.group.name = 'effectsPool';
    scene.add(this.group);

    this.tracerGeo = new THREE.BoxGeometry(0.055, 0.055, 1.35);
    this.sparkGeo = new THREE.BoxGeometry(0.085, 0.085, 0.085);
    this.casingGeo = new THREE.CylinderGeometry(0.018, 0.018, 0.07, 5);

    const tracerPlayerMat = new THREE.MeshBasicMaterial({ color: 0xffdf80 });
    const tracerEnemyMat = new THREE.MeshBasicMaterial({ color: 0x60a5fa });
    for (let i = 0; i < 48; i++) {
      const mesh = new THREE.Mesh(this.tracerGeo, i < 28 ? tracerPlayerMat : tracerEnemyMat);
      mesh.visible = false;
      this.group.add(mesh);
      this.tracers.push({ mesh, active: false, life: 0, maxLife: 0.12, vx: 0, vy: 0, vz: 0 });
    }

    const sparkMat = new THREE.MeshBasicMaterial({ color: 0xffb347 });
    for (let i = 0; i < 96; i++) {
      const mesh = new THREE.Mesh(this.sparkGeo, sparkMat);
      mesh.visible = false;
      this.group.add(mesh);
      this.sparks.push({
        mesh,
        active: false,
        life: 0,
        maxLife: 0.35,
        vx: 0,
        vy: 0,
        vz: 0,
        gravity: -14,
        baseScale: 1,
      });
    }

    const casingMat = new THREE.MeshStandardMaterial({
      color: 0xd9a74a,
      metalness: 0.88,
      roughness: 0.25,
    });
    for (let i = 0; i < 40; i++) {
      const mesh = new THREE.Mesh(this.casingGeo, casingMat);
      mesh.visible = false;
      this.group.add(mesh);
      this.casings.push({
        mesh,
        active: false,
        life: 0,
        maxLife: 1.1,
        vx: 0,
        vy: 0,
        vz: 0,
        gravity: -18,
        baseScale: 1,
      });
    }

    for (let i = 0; i < 28; i++) {
      const mat = new THREE.SpriteMaterial({
        map: glowTex,
        color: 0x9ca3af,
        transparent: true,
        opacity: 0.32,
        depthWrite: false,
      });
      const sprite = new THREE.Sprite(mat);
      sprite.visible = false;
      this.group.add(sprite);
      this.smoke.push({
        sprite,
        mat,
        active: false,
        life: 0,
        maxLife: 0.6,
        vx: 0,
        vy: 0,
        vz: 0,
        baseScale: 1.3,
      });
    }

    for (let i = 0; i < 16; i++) {
      const mat = new THREE.SpriteMaterial({
        map: glowTex,
        color: 0xffd27a,
        transparent: true,
        opacity: 0.9,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      this.flashMatPool.push(mat);
      const sprite = new THREE.Sprite(mat);
      sprite.visible = false;
      this.group.add(sprite);
      this.flashes.push({ sprite, active: false, life: 0, maxLife: 0.06, baseScale: 0.8 });
    }
  }

  setMaxSparks(count: number): void {
    this.maxActiveSparks = Math.max(16, Math.min(this.sparks.length, count));
  }

  spawnTracer(
    ax: number,
    ay: number,
    az: number,
    bx: number,
    by: number,
    bz: number,
    enemy: boolean
  ): void {
    const startIdx = enemy ? 28 : 0;
    const span = enemy ? 20 : 28;
    const slot = this.tracers[startIdx + (this.tracerCursor++ % span)];

    const dx = bx - ax;
    const dy = by - ay;
    const dz = bz - az;
    const len = Math.sqrt(dx * dx + dy * dy + dz * dz);
    if (len < 0.05) return;

    slot.active = true;
    slot.life = 0;
    slot.maxLife = Math.min(0.11, Math.max(0.045, len / 120));
    slot.mesh.visible = true;
    slot.mesh.position.set(ax + dx * 0.25, ay + dy * 0.25, az + dz * 0.25);
    this.tmpDir.set(dx / len, dy / len, dz / len);
    slot.mesh.quaternion.setFromUnitVectors(this.up, this.tmpDir);
    slot.mesh.scale.set(1, 1, Math.min(3.2, len * 0.45));
    slot.vx = (dx / len) * 95;
    slot.vy = (dy / len) * 95;
    slot.vz = (dz / len) * 95;
  }

  spawnFlash(x: number, y: number, z: number, scale = 0.85, tint = 0xffd27a): void {
    const slot = this.flashes[this.flashCursor++ % this.flashes.length];
    slot.active = true;
    slot.life = 0;
    slot.maxLife = 0.065;
    slot.baseScale = scale;
    slot.sprite.material.color.setHex(tint);
    slot.sprite.position.set(x, y, z);
    slot.sprite.scale.set(scale, scale, 1);
    slot.sprite.visible = true;
  }

  spawnSparks(x: number, y: number, z: number, count: number, speed = 5.5, nx = 0, nz = 0): void {
    const limit = Math.min(count, 16);
    for (let i = 0; i < limit; i++) {
      const slot = this.sparks[this.sparkCursor++ % this.maxActiveSparks];
      slot.active = true;
      slot.life = 0;
      slot.maxLife = 0.18 + Math.random() * 0.26;
      slot.baseScale = 0.65 + Math.random() * 0.85;
      slot.mesh.position.set(x, y, z);
      slot.mesh.scale.setScalar(slot.baseScale);
      slot.mesh.visible = true;
      slot.vx = nx * 2.5 + (Math.random() - 0.5) * speed * 2;
      slot.vy = 1.5 + Math.random() * speed * 0.9;
      slot.vz = nz * 2.5 + (Math.random() - 0.5) * speed * 2;
    }
  }

  spawnCasing(x: number, y: number, z: number, rightX: number, rightZ: number): void {
    const slot = this.casings[this.casingCursor++ % this.casings.length];
    slot.active = true;
    slot.life = 0;
    slot.maxLife = 0.95;
    slot.mesh.position.set(x, y, z);
    slot.mesh.visible = true;
    slot.vx = rightX * (1.8 + Math.random() * 1.4) + (Math.random() - 0.5) * 0.8;
    slot.vy = 2.6 + Math.random() * 1.2;
    slot.vz = rightZ * (1.8 + Math.random() * 1.4) + (Math.random() - 0.5) * 0.8;
  }

  spawnSmoke(x: number, y: number, z: number, count: number, scale = 1.4): void {
    for (let i = 0; i < count; i++) {
      const slot = this.smoke[this.smokeCursor++ % this.smoke.length];
      slot.active = true;
      slot.life = 0;
      slot.maxLife = 0.48 + Math.random() * 0.42;
      slot.baseScale = scale * (0.85 + Math.random() * 0.65);
      slot.sprite.position.set(
        x + (Math.random() - 0.5) * 0.65,
        y + Math.random() * 0.35,
        z + (Math.random() - 0.5) * 0.65
      );
      slot.sprite.scale.set(slot.baseScale, slot.baseScale, 1);
      slot.mat.opacity = 0.34;
      slot.sprite.visible = true;
      slot.vx = (Math.random() - 0.5) * 1.6;
      slot.vy = 0.7 + Math.random() * 1.1;
      slot.vz = (Math.random() - 0.5) * 1.6;
    }
  }

  spawnExplosion(x: number, y: number, z: number): void {
    this.spawnFlash(x, y + 0.6, z, 4.6, 0xff9b38);
    this.spawnSparks(x, y + 0.5, z, 22, 12, 0, 0);
    this.spawnSmoke(x, y + 0.4, z, 8, 2.8);
  }

  update(dt: number): void {
    for (let i = 0; i < this.tracers.length; i++) {
      const t = this.tracers[i];
      if (!t.active) continue;
      t.life += dt;
      if (t.life >= t.maxLife) {
        t.active = false;
        t.mesh.visible = false;
        continue;
      }
      t.mesh.position.x += t.vx * dt;
      t.mesh.position.y += t.vy * dt;
      t.mesh.position.z += t.vz * dt;
    }

    for (let i = 0; i < this.sparks.length; i++) {
      const p = this.sparks[i];
      if (!p.active) continue;
      p.life += dt;
      if (p.life >= p.maxLife) {
        p.active = false;
        p.mesh.visible = false;
        continue;
      }
      p.vy += p.gravity * dt;
      p.mesh.position.x += p.vx * dt;
      p.mesh.position.y += p.vy * dt;
      p.mesh.position.z += p.vz * dt;
      if (p.mesh.position.y < 0.04) {
        p.mesh.position.y = 0.04;
        p.vy *= -0.35;
      }
      const s = p.baseScale * (1 - p.life / p.maxLife);
      p.mesh.scale.setScalar(Math.max(0.05, s));
    }

    for (let i = 0; i < this.casings.length; i++) {
      const c = this.casings[i];
      if (!c.active) continue;
      c.life += dt;
      if (c.life >= c.maxLife) {
        c.active = false;
        c.mesh.visible = false;
        continue;
      }
      c.vy += c.gravity * dt;
      c.mesh.position.x += c.vx * dt;
      c.mesh.position.y += c.vy * dt;
      c.mesh.position.z += c.vz * dt;
      c.mesh.rotation.x += 12 * dt;
      c.mesh.rotation.z += 9 * dt;
      if (c.mesh.position.y < 0.03) {
        c.mesh.position.y = 0.03;
        c.vy *= -0.38;
        c.vx *= 0.65;
        c.vz *= 0.65;
      }
    }

    for (let i = 0; i < this.smoke.length; i++) {
      const s = this.smoke[i];
      if (!s.active) continue;
      s.life += dt;
      if (s.life >= s.maxLife) {
        s.active = false;
        s.sprite.visible = false;
        continue;
      }
      const u = s.life / s.maxLife;
      s.sprite.position.x += s.vx * dt;
      s.sprite.position.y += s.vy * dt;
      s.sprite.position.z += s.vz * dt;
      const sc = s.baseScale * (0.75 + u * 1.15);
      s.sprite.scale.set(sc, sc, 1);
      s.mat.opacity = 0.34 * (1 - u);
    }

    for (let i = 0; i < this.flashes.length; i++) {
      const f = this.flashes[i];
      if (!f.active) continue;
      f.life += dt;
      if (f.life >= f.maxLife) {
        f.active = false;
        f.sprite.visible = false;
        continue;
      }
      const k = 1 - f.life / f.maxLife;
      f.sprite.scale.setScalar(f.baseScale * (0.6 + k * 0.65));
      f.sprite.material.opacity = k;
    }
  }

  clearAll(): void {
    for (const t of this.tracers) {
      t.active = false;
      t.mesh.visible = false;
    }
    for (const s of this.sparks) {
      s.active = false;
      s.mesh.visible = false;
    }
    for (const c of this.casings) {
      c.active = false;
      c.mesh.visible = false;
    }
    for (const s of this.smoke) {
      s.active = false;
      s.sprite.visible = false;
    }
    for (const f of this.flashes) {
      f.active = false;
      f.sprite.visible = false;
    }
  }

  dispose(): void {
    this.tracerGeo.dispose();
    this.sparkGeo.dispose();
    this.casingGeo.dispose();
    for (const s of this.smoke) s.mat.dispose();
    for (const m of this.flashMatPool) m.dispose();
    this.group.parent?.remove(this.group);
  }
}
