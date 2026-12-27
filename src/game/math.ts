import type { AABB } from './types';

export function clamp(v: number, min: number, max: number): number {
  return v < min ? min : v > max ? max : v;
}

export function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

export function damp(current: number, target: number, lambda: number, dt: number): number {
  return lerp(current, target, 1 - Math.exp(-lambda * dt));
}

export function normalizeAngle(a: number): number {
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
}

export function dampAngle(current: number, target: number, lambda: number, dt: number): number {
  const diff = normalizeAngle(target - current);
  return current + diff * (1 - Math.exp(-lambda * dt));
}

export interface CirclePos {
  x: number;
  z: number;
}

/**
 * Fast allocation-free circle vs AABB sliding collision solver.
 */
export function resolveCircleCollisions(
  pos: CirclePos,
  radius: number,
  colliders: readonly AABB[],
  ignoreTag?: string
): boolean {
  let hit = false;
  for (let i = 0; i < colliders.length; i++) {
    const b = colliders[i];
    if (!b.active || b.blocksMove === false) continue;
    if (ignoreTag && b.tag === ignoreTag) continue;

    const closestX = pos.x < b.minX ? b.minX : pos.x > b.maxX ? b.maxX : pos.x;
    const closestZ = pos.z < b.minZ ? b.minZ : pos.z > b.maxZ ? b.maxZ : pos.z;

    const dx = pos.x - closestX;
    const dz = pos.z - closestZ;
    const distSq = dx * dx + dz * dz;

    if (distSq >= radius * radius) continue;
    hit = true;

    if (distSq > 0.000001) {
      const dist = Math.sqrt(distSq);
      const overlap = radius - dist;
      pos.x += (dx / dist) * overlap;
      pos.z += (dz / dist) * overlap;
    } else {
      // Center is inside box; push out along minimum penetration axis
      const left = Math.abs(pos.x - b.minX);
      const right = Math.abs(b.maxX - pos.x);
      const top = Math.abs(pos.z - b.minZ);
      const bottom = Math.abs(b.maxZ - pos.z);
      const minEdge = Math.min(left, right, top, bottom);
      if (minEdge === left) pos.x = b.minX - radius;
      else if (minEdge === right) pos.x = b.maxX + radius;
      else if (minEdge === top) pos.z = b.minZ - radius;
      else pos.z = b.maxZ + radius;
    }
  }
  return hit;
}

/**
 * Ray-vs-AABB intersection returning distance t in [0, maxDist] or maxDist if no hit.
 * Pure slab test with zero heap allocations.
 */
export function raycastColliders(
  ox: number,
  oy: number,
  oz: number,
  dx: number,
  dy: number,
  dz: number,
  maxDist: number,
  colliders: readonly AABB[],
  ignoreTag?: string
): { hit: boolean; dist: number; nx: number; nz: number } {
  let bestT = maxDist;
  let hit = false;
  let hitNx = 0;
  let hitNz = 0;

  const invX = Math.abs(dx) > 1e-6 ? 1 / dx : 1e9;
  const invZ = Math.abs(dz) > 1e-6 ? 1 / dz : 1e9;
  const invY = Math.abs(dy) > 1e-6 ? 1 / dy : 1e9;

  for (let i = 0; i < colliders.length; i++) {
    const b = colliders[i];
    if (!b.active || b.blocksBullets === false) continue;
    if (ignoreTag && b.tag === ignoreTag) continue;

    const minY = b.minY ?? 0;
    const maxY = b.maxY ?? 5.5;

    const tx1 = (b.minX - ox) * invX;
    const tx2 = (b.maxX - ox) * invX;
    let tmin = Math.min(tx1, tx2);
    let tmax = Math.max(tx1, tx2);
    let nx = tx1 < tx2 ? -1 : 1;
    let nz = 0;

    const tz1 = (b.minZ - oz) * invZ;
    const tz2 = (b.maxZ - oz) * invZ;
    const tzmin = Math.min(tz1, tz2);
    const tzmax = Math.max(tz1, tz2);

    if (tzmin > tmin) {
      tmin = tzmin;
      nx = 0;
      nz = tz1 < tz2 ? -1 : 1;
    }
    tmax = Math.min(tmax, tzmax);

    if (tmax < tmin) continue;

    const ty1 = (minY - oy) * invY;
    const ty2 = (maxY - oy) * invY;
    const tymin = Math.min(ty1, ty2);
    const tymax = Math.max(ty1, ty2);

    if (tymin > tmin) {
      tmin = tymin;
      nx = 0;
      nz = 0;
    }
    tmax = Math.min(tmax, tymax);

    if (tmax >= Math.max(0, tmin) && tmin >= 0 && tmin < bestT) {
      bestT = tmin;
      hit = true;
      hitNx = nx;
      hitNz = nz;
    }
  }

  return { hit, dist: bestT, nx: hitNx, nz: hitNz };
}

export function hasLineOfSight(
  ax: number,
  ay: number,
  az: number,
  bx: number,
  by: number,
  bz: number,
  colliders: readonly AABB[]
): boolean {
  const dx = bx - ax;
  const dy = by - ay;
  const dz = bz - az;
  const dist = Math.sqrt(dx * dx + dy * dy + dz * dz);
  if (dist < 0.05) return true;
  const res = raycastColliders(ax, ay, az, dx / dist, dy / dist, dz / dist, dist - 0.15, colliders);
  return !res.hit;
}

export function distSq2D(ax: number, az: number, bx: number, bz: number): number {
  const dx = bx - ax;
  const dz = bz - az;
  return dx * dx + dz * dz;
}

export function formatMoney(amount: number): string {
  if (amount >= 1_000_000) {
    return '$' + (amount / 1_000_000).toFixed(2).replace(/\.00$/, '') + 'M';
  }
  return '$' + amount.toLocaleString('en-US');
}

export function formatTime(sec: number): string {
  const s = Math.max(0, Math.floor(sec));
  const m = Math.floor(s / 60);
  const r = s % 60;
  return `${m}:${r < 10 ? '0' : ''}${r}`;
}
