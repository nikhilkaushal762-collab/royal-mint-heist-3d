import * as THREE from 'three';
import type { AABB, CoverNode } from './types';
import type { MaterialLibrary } from './textures';
import { buildGetawayVan, buildLootBundle, buildPoliceCruiser, buildThermalDrill, type SharedGeoBank } from './models';

export interface LootNode {
  id: number;
  kind: 'gold' | 'cash';
  value: number;
  x: number;
  y: number;
  z: number;
  collected: boolean;
  mesh: THREE.Group;
}

export interface WorldRefs {
  group: THREE.Group;
  colliders: AABB[];
  coverNodes: CoverNode[];
  vaultDoorPivot: THREE.Group;
  vaultDoorCollider: AABB;
  garageDoorMesh: THREE.Mesh;
  garageDoorCollider: AABB;
  lockdownShutter: THREE.Mesh;
  terminalPos: THREE.Vector3;
  terminalBeacon: THREE.Mesh;
  drillAnchorPos: THREE.Vector3;
  drillMesh: THREE.Group;
  drillLampMat: THREE.MeshBasicMaterial;
  lootNodes: LootNode[];
  vanGroup: THREE.Group;
  vanWheels: THREE.Mesh[];
  cruiserLights: { red: THREE.Mesh; blue: THREE.Mesh }[];
  alarmBarMats: THREE.MeshBasicMaterial[];
  alarmPointLights: THREE.PointLight[];
  coneGroup: THREE.Group;
  exitBeacon: THREE.Mesh;
  exitZoneZ: number;
  dispose: () => void;
}

export function buildRoyalMintMap(
  scene: THREE.Scene,
  mats: MaterialLibrary,
  geos: SharedGeoBank
): WorldRefs {
  const group = new THREE.Group();
  group.name = 'royalMintMap';
  scene.add(group);

  const colliders: AABB[] = [];
  const coverNodes: CoverNode[] = [];
  const disposableGeos: THREE.BufferGeometry[] = [];
  const disposableMats: THREE.Material[] = [];

  const addWall = (
    cx: number,
    cy: number,
    cz: number,
    sx: number,
    sy: number,
    sz: number,
    mat: THREE.Material,
    tag = 'wall',
    blocksBullets = true
  ): THREE.Mesh => {
    const m = new THREE.Mesh(geos.box, mat);
    m.scale.set(sx, sy, sz);
    m.position.set(cx, cy, cz);
    m.castShadow = sy > 2.2;
    m.receiveShadow = true;
    group.add(m);
    colliders.push({
      minX: cx - sx * 0.5,
      maxX: cx + sx * 0.5,
      minZ: cz - sz * 0.5,
      maxZ: cz + sz * 0.5,
      minY: cy - sy * 0.5,
      maxY: cy + sy * 0.5,
      blocksMove: true,
      blocksBullets,
      active: true,
      tag,
    });
    return m;
  };

  const addFloor = (
    cx: number,
    cz: number,
    w: number,
    d: number,
    mat: THREE.Material
  ): THREE.Mesh => {
    const g = new THREE.PlaneGeometry(w, d);
    g.rotateX(-Math.PI / 2);
    disposableGeos.push(g);
    const m = new THREE.Mesh(g, mat);
    m.position.set(cx, 0, cz);
    m.receiveShadow = true;
    group.add(m);
    return m;
  };

  const addCeiling = (cx: number, cz: number, w: number, d: number, y: number): void => {
    const g = new THREE.PlaneGeometry(w, d);
    g.rotateX(Math.PI / 2);
    disposableGeos.push(g);
    const m = new THREE.Mesh(g, mats.ceilingDark);
    m.position.set(cx, y, cz);
    group.add(m);
  };

  // ==================== 1. FLOORS & CEILINGS ====================
  // Grand Lobby & Security Corridor (x:-16..16, z:-18..20)
  addFloor(0, 1, 32, 38, mats.marbleFloor);
  addCeiling(0, 8, 32, 24, 6.2); // Lobby ceiling
  addCeiling(0, -11, 32, 14, 4.4); // Security corridor ceiling

  // Main Vault Room (x:-14..14, z:-36..-18)
  addFloor(0, -27, 28, 18, mats.vaultSteel);
  addCeiling(0, -27, 28, 18, 4.4);

  // Connecting Vault->Garage Alcove (x:-16..-14, z:-31.5..-26.5)
  addFloor(-15, -29, 2.2, 5.2, mats.concreteFloor);
  addCeiling(-15, -29, 2.2, 5.2, 4.0);

  // Underground Garage (x:-40..-16, z:-36..14)
  addFloor(-28, -11, 24, 50, mats.concreteFloor);
  addCeiling(-28, -11, 24, 50, 4.8);

  // Exit Tunnel (x:-33..-21, z:14..50)
  addFloor(-27, 32, 12, 36, mats.concreteFloor);
  addCeiling(-27, 32, 12, 36, 4.8);

  // Gold lobby center emblem inlay
  const inlayGeo = new THREE.RingGeometry(2.6, 3.05, 32);
  inlayGeo.rotateX(-Math.PI / 2);
  disposableGeos.push(inlayGeo);
  const inlay = new THREE.Mesh(inlayGeo, mats.goldTrim);
  inlay.position.set(0, 0.015, 7);
  group.add(inlay);

  // Garage painted yellow centerline guiding toward exit tunnel
  for (let z = -22; z <= 42; z += 6) {
    const stripe = new THREE.Mesh(geos.box, mats.hazardYellow);
    stripe.scale.set(0.28, 0.02, 2.8);
    stripe.position.set(-27, 0.015, z);
    group.add(stripe);
  }

  // ==================== 2. GRAND LOBBY & SECURITY WALLS ====================
  const H_LOBBY = 6.2;
  const H_LOW = 4.4;
  // South Entrance Wall (z = 20)
  addWall(-9.5, H_LOBBY / 2, 20, 13, H_LOBBY, 0.7, mats.lobbyWall, 'wall');
  addWall(9.5, H_LOBBY / 2, 20, 13, H_LOBBY, 0.7, mats.lobbyWall, 'wall');
  addWall(0, 4.9, 20, 6.2, 2.6, 0.7, mats.lobbyWall, 'wall');
  // Entrance glass facade locked from outside
  const frontGlass = new THREE.Mesh(geos.box, mats.glassPartition);
  frontGlass.scale.set(6, 3.6, 0.25);
  frontGlass.position.set(0, 1.8, 19.9);
  group.add(frontGlass);
  colliders.push({
    minX: -3.2,
    maxX: 3.2,
    minZ: 19.6,
    maxZ: 20.3,
    blocksMove: true,
    blocksBullets: true,
    active: true,
    tag: 'frontGlass',
  });

  // Lockdown blast shutter (drops smoothly on Stage 1 complete)
  const lockdownShutter = new THREE.Mesh(geos.box, mats.shutterMat);
  lockdownShutter.scale.set(6.2, 3.8, 0.22);
  lockdownShutter.position.set(0, 5.4, 19.45);
  group.add(lockdownShutter);

  // East Lobby/Security Wall (x = 16, z = -18..20)
  addWall(16, H_LOBBY / 2, 1, 0.7, H_LOBBY, 38, mats.lobbyWall, 'wall');
  // West Lobby/Security Wall (x = -16, z = -18..20)
  addWall(-16, H_LOBBY / 2, 1, 0.7, H_LOBBY, 38, mats.lobbyWall, 'wall');

  // Lobby->Security Dividing Wall (z = -4) with central 9m arch (-4.5..4.5)
  addWall(-10.25, H_LOBBY / 2, -4, 11.5, H_LOBBY, 0.7, mats.lobbyWall, 'wall');
  addWall(10.25, H_LOBBY / 2, -4, 11.5, H_LOBBY, 0.7, mats.lobbyWall, 'wall');
  addWall(0, 5.2, -4, 9.2, 2.0, 0.7, mats.goldTrim, 'wall');

  // Lobby Fluted Columns (InstancedMesh for low draw calls!)
  const colPositions: [number, number][] = [
    [-8, 12],
    [8, 12],
    [-8, 3],
    [8, 3],
  ];
  const colGeo = new THREE.CylinderGeometry(0.68, 0.76, H_LOBBY, 14);
  disposableGeos.push(colGeo);
  const colInst = new THREE.InstancedMesh(colGeo, mats.marbleColumn, colPositions.length);
  colInst.castShadow = true;
  colInst.receiveShadow = true;
  const baseGeo = new THREE.BoxGeometry(1.75, 0.42, 1.75);
  disposableGeos.push(baseGeo);
  const baseInst = new THREE.InstancedMesh(baseGeo, mats.goldTrim, colPositions.length * 2);
  const dummy = new THREE.Object3D();

  colPositions.forEach(([px, pz], i) => {
    dummy.position.set(px, H_LOBBY / 2, pz);
    dummy.rotation.set(0, 0, 0);
    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    colInst.setMatrixAt(i, dummy.matrix);

    dummy.position.set(px, 0.21, pz);
    dummy.updateMatrix();
    baseInst.setMatrixAt(i * 2, dummy.matrix);
    dummy.position.set(px, H_LOBBY - 0.21, pz);
    dummy.updateMatrix();
    baseInst.setMatrixAt(i * 2 + 1, dummy.matrix);

    colliders.push({
      minX: px - 0.85,
      maxX: px + 0.85,
      minZ: pz - 0.85,
      maxZ: pz + 0.85,
      minY: 0,
      maxY: H_LOBBY,
      blocksMove: true,
      blocksBullets: true,
      active: true,
      tag: 'pillar',
    });

    coverNodes.push(
      { x: px, z: pz + 1.55, normalX: 0, normalZ: 1, zone: 'lobby' },
      { x: px, z: pz - 1.55, normalX: 0, normalZ: -1, zone: 'lobby' },
      { x: px + 1.55, z: pz, normalX: 1, normalZ: 0, zone: 'lobby' },
      { x: px - 1.55, z: pz, normalX: -1, normalZ: 0, zone: 'lobby' }
    );
  });
  colInst.instanceMatrix.needsUpdate = true;
  baseInst.instanceMatrix.needsUpdate = true;
  group.add(colInst, baseInst);

  // Reception desk (low waist-high tactical cover)
  addWall(0, 0.56, 10, 6.2, 1.12, 1.2, mats.darkWood, 'desk', true);
  addWall(0, 1.15, 10, 6.35, 0.08, 1.32, mats.goldTrim, 'desk', false);
  coverNodes.push(
    { x: -1.8, z: 11.4, normalX: 0, normalZ: 1, zone: 'lobby' },
    { x: 1.8, z: 11.4, normalX: 0, normalZ: 1, zone: 'lobby' },
    { x: -1.8, z: 8.6, normalX: 0, normalZ: -1, zone: 'lobby' },
    { x: 1.8, z: 8.6, normalX: 0, normalZ: -1, zone: 'lobby' }
  );

  // Decorative side marble benches in Lobby
  addWall(-12.5, 0.45, 7, 1.4, 0.9, 3.6, mats.darkWood, 'bench', false);
  addWall(12.5, 0.45, 7, 1.4, 0.9, 3.6, mats.darkWood, 'bench', false);

  // ==================== 3. SECURITY CONTROL WING & CORRIDOR ====================
  // Left partition wall x = -5 (doorway z = -13..-8)
  addWall(-5, H_LOW / 2, -6, 0.55, H_LOW, 4.2, mats.lobbyWall, 'wall');
  addWall(-5, H_LOW / 2, -15.5, 0.55, H_LOW, 5.2, mats.lobbyWall, 'wall');
  // Right partition wall x = 5 (doorway z = -13..-8)
  addWall(5, H_LOW / 2, -6, 0.55, H_LOW, 4.2, mats.lobbyWall, 'wall');
  addWall(5, H_LOW / 2, -15.5, 0.55, H_LOW, 5.2, mats.lobbyWall, 'wall');

  // Security Room CCTV console bank + interactive terminal
  addWall(-14.6, 1.15, -11, 1.2, 2.3, 6.2, mats.harnessBlack, 'console');
  const screenMesh = new THREE.Mesh(geos.box, mats.monitorMat);
  screenMesh.scale.set(0.08, 1.65, 5.6);
  screenMesh.position.set(-13.95, 1.45, -11);
  group.add(screenMesh);

  addWall(-11.8, 0.58, -11, 1.2, 1.16, 2.4, mats.gunMetal, 'desk', true);
  const terminalPos = new THREE.Vector3(-10.2, 0, -11);
  const terminalBeaconGeo = new THREE.RingGeometry(0.95, 1.18, 24);
  terminalBeaconGeo.rotateX(-Math.PI / 2);
  disposableGeos.push(terminalBeaconGeo);
  const terminalBeaconMat = new THREE.MeshBasicMaterial({
    color: 0x38bdf8,
    side: THREE.DoubleSide,
    transparent: true,
    opacity: 0.85,
  });
  disposableMats.push(terminalBeaconMat);
  const terminalBeacon = new THREE.Mesh(terminalBeaconGeo, terminalBeaconMat);
  terminalBeacon.position.set(terminalPos.x, 0.05, terminalPos.z);
  group.add(terminalBeacon);

  // Armory cover crates (Right Wing)
  addWall(10.5, 0.65, -10.5, 2.2, 1.3, 1.4, mats.gunMetal, 'crate', true);
  addWall(13.5, 0.85, -14.5, 1.8, 1.7, 1.6, mats.shutterMat, 'crate', true);
  coverNodes.push(
    { x: 9.0, z: -10.5, normalX: -1, normalZ: 0, zone: 'security' },
    { x: -7.5, z: -8.0, normalX: 1, normalZ: 0, zone: 'security' },
    { x: 3.4, z: -11.5, normalX: -1, normalZ: 0, zone: 'security' },
    { x: -3.4, z: -11.5, normalX: 1, normalZ: 0, zone: 'security' }
  );

  // ==================== 4. MAIN VAULT WALL & STEEL DOOR ====================
  // North Vault Dividing Wall (z = -18), central opening x = -2.6..2.6
  addWall(-9.3, H_LOW / 2, -18, 13.4, H_LOW, 0.9, mats.vaultSteel, 'wall');
  addWall(9.3, H_LOW / 2, -18, 13.4, H_LOW, 0.9, mats.vaultSteel, 'wall');
  addWall(0, 3.85, -18, 5.4, 1.1, 1.0, mats.vaultSteel, 'wall');

  // Circular Steel Vault Door hinged on right edge (2.5, 0, -18)
  const vaultDoorPivot = new THREE.Group();
  vaultDoorPivot.position.set(2.5, 0, -18);
  const doorSlab = new THREE.Mesh(geos.box, mats.vaultDoorMetal);
  doorSlab.scale.set(5.0, 3.3, 0.52);
  doorSlab.position.set(-2.5, 1.65, 0);
  doorSlab.castShadow = true;
  doorSlab.receiveShadow = true;
  vaultDoorPivot.add(doorSlab);

  const ringGeo = new THREE.CylinderGeometry(1.15, 1.15, 0.65, 22);
  ringGeo.rotateX(Math.PI / 2);
  disposableGeos.push(ringGeo);
  const vaultDisc = new THREE.Mesh(ringGeo, mats.goldTrim);
  vaultDisc.position.set(-2.5, 1.65, 0.08);
  vaultDoorPivot.add(vaultDisc);

  // Locking wheel spokes
  for (let i = 0; i < 4; i++) {
    const spoke = new THREE.Mesh(geos.box, mats.gunMetal);
    spoke.scale.set(1.5, 0.12, 0.14);
    spoke.position.set(-2.5, 1.65, 0.44);
    spoke.rotation.z = (i * Math.PI) / 4;
    vaultDoorPivot.add(spoke);
  }
  group.add(vaultDoorPivot);

  const vaultDoorCollider: AABB = {
    minX: -2.6,
    maxX: 2.6,
    minZ: -18.55,
    maxZ: -17.45,
    minY: 0,
    maxY: 3.4,
    blocksMove: true,
    blocksBullets: true,
    active: true,
    tag: 'vaultDoor',
  };
  colliders.push(vaultDoorCollider);

  // Thermal drill mount anchor (front of vault door)
  const drillAnchorPos = new THREE.Vector3(0, 0, -16.8);
  const drillMesh = buildThermalDrill(mats, geos);
  drillMesh.position.set(0, 0, -16.95);
  drillMesh.visible = false;
  group.add(drillMesh);
  const drillLamp = drillMesh.getObjectByName('drillLamp') as THREE.Mesh;
  const drillLampMat = new THREE.MeshBasicMaterial({ color: 0x22c55e });
  disposableMats.push(drillLampMat);
  if (drillLamp) drillLamp.material = drillLampMat;

  // ==================== 5. INSIDE MAIN VAULT ROOM ====================
  // North, East walls
  addWall(0, H_LOW / 2, -36, 28.4, H_LOW, 0.8, mats.vaultSteel, 'wall');
  addWall(14, H_LOW / 2, -27, 0.8, H_LOW, 18.4, mats.vaultSteel, 'wall');
  // West wall x = -14 with Escape Garage doorway z = -31.5..-26.5
  addWall(-14, H_LOW / 2, -22.25, 0.8, H_LOW, 8.5, mats.vaultSteel, 'wall');
  addWall(-14, H_LOW / 2, -33.75, 0.8, H_LOW, 4.5, mats.vaultSteel, 'wall');

  // Dynamic Garage Escape Door at x = -14, z = -29
  const garageDoorMesh = new THREE.Mesh(geos.box, mats.shutterMat);
  garageDoorMesh.scale.set(0.5, 3.6, 5.2);
  garageDoorMesh.position.set(-14, 1.8, -29);
  group.add(garageDoorMesh);
  const garageDoorCollider: AABB = {
    minX: -14.4,
    maxX: -13.6,
    minZ: -31.6,
    maxZ: -26.4,
    blocksMove: true,
    blocksBullets: true,
    active: true,
    tag: 'garageDoor',
  };
  colliders.push(garageDoorCollider);

  // Connecting Vault->Garage alcove walls
  addWall(-15.3, H_LOW / 2, -31.5, 2.8, H_LOW, 0.5, mats.concreteWall, 'wall');
  addWall(-15.3, H_LOW / 2, -26.5, 2.8, H_LOW, 0.5, mats.concreteWall, 'wall');

  // 6 Loot Bundles on low vault steel tables
  const lootDefs: { kind: 'gold' | 'cash'; value: number; x: number; z: number }[] = [
    { kind: 'gold', value: 1250000, x: -5.5, z: -24.5 },
    { kind: 'cash', value: 750000, x: 5.5, z: -24.5 },
    { kind: 'gold', value: 1350000, x: 0, z: -27.5 },
    { kind: 'cash', value: 750000, x: -5.5, z: -31.5 },
    { kind: 'gold', value: 1250000, x: 5.5, z: -31.5 },
    { kind: 'cash', value: 850000, x: 0, z: -33.2 },
  ];
  const lootNodes: LootNode[] = lootDefs.map((d, id) => {
    addWall(d.x, 0.42, d.z, 1.5, 0.84, 1.2, mats.gunMetal, 'table', false);
    const mesh = buildLootBundle(d.kind, mats, geos);
    mesh.position.set(d.x, 0.84, d.z);
    group.add(mesh);
    return {
      id,
      kind: d.kind,
      value: d.value,
      x: d.x,
      y: 0.84,
      z: d.z,
      collected: false,
      mesh,
    };
  });

  // Cover tables inside vault doorway
  coverNodes.push(
    { x: -3.8, z: -21.2, normalX: 0, normalZ: 1, zone: 'vault' },
    { x: 3.8, z: -21.2, normalX: 0, normalZ: 1, zone: 'vault' },
    { x: 0, z: -25.0, normalX: 0, normalZ: 1, zone: 'vault' }
  );

  // ==================== 6. UNDERGROUND GARAGE & EXIT TUNNEL ====================
  const H_GAR = 4.8;
  // Garage West Wall (x = -40, z = -36..14)
  addWall(-40, H_GAR / 2, -11, 0.8, H_GAR, 50, mats.concreteWall, 'wall');
  // Garage North Wall (z = -36, x = -40..-14)
  addWall(-27, H_GAR / 2, -36, 26, H_GAR, 0.8, mats.concreteWall, 'wall');
  // Garage East Wall shifted cleanly west (x = -16.85) so zero z-fighting with Lobby West Wall!
  addWall(-16.85, H_GAR / 2, -33.75, 0.7, H_GAR, 4.5, mats.concreteWall, 'wall');
  addWall(-16.85, H_GAR / 2, -6.25, 0.7, H_GAR, 40.5, mats.concreteWall, 'wall');

  // Garage South Wall (z = 14) leaving wide 12m tunnel opening x = -33..-21
  addWall(-36.5, H_GAR / 2, 14, 7.2, H_GAR, 0.9, mats.concreteWall, 'wall');
  addWall(-18.5, H_GAR / 2, 14, 5.2, H_GAR, 0.9, mats.concreteWall, 'wall');

  // Exit Tunnel (x: -33..-21, z: 14..50)
  addWall(-33, H_GAR / 2, 32, 0.8, H_GAR, 36, mats.concreteWall, 'wall');
  addWall(-21, H_GAR / 2, 32, 0.8, H_GAR, 36, mats.concreteWall, 'wall');
  addWall(-27, H_GAR / 2, 50, 12.8, H_GAR, 0.8, mats.emissiveWarm, 'wall');

  // Garage structural concrete pillars (clear of center driving lane -31..-23!)
  const garCols: [number, number][] = [
    [-35, -14],
    [-20, -14],
    [-35, 1],
    [-20, 1],
  ];
  for (const [gx, gz] of garCols) {
    addWall(gx, H_GAR / 2, gz, 1.4, H_GAR, 1.4, mats.concreteWall, 'pillar', true);
    coverNodes.push(
      { x: gx, z: gz - 1.6, normalX: 0, normalZ: -1, zone: 'garage' },
      { x: gx + 1.6, z: gz, normalX: 1, normalZ: 0, zone: 'garage' }
    );
  }

  // Jersey tactical barriers (easy to shoot over or weave around!)
  addWall(-30.5, 0.52, -3.5, 2.8, 1.04, 0.65, mats.hazardYellow, 'barrier', true);
  addWall(-23.2, 0.52, 22.0, 2.6, 1.04, 0.65, mats.hazardYellow, 'barrier', true);

  // Getaway Van facing +Z straight toward Exit Tunnel!
  const vanBuilt = buildGetawayVan(mats, geos);
  vanBuilt.root.position.set(-27, 0, -21);
  group.add(vanBuilt.root);

  // Flashing Police Cruisers (lobby exterior ambiance + garage barricade)
  const cruiserLights: { red: THREE.Mesh; blue: THREE.Mesh }[] = [];
  const garageCruiser = buildPoliceCruiser(mats, geos);
  garageCruiser.root.position.set(-23.2, 0, 10.5);
  garageCruiser.root.rotation.y = -0.35;
  group.add(garageCruiser.root);
  colliders.push({
    minX: -24.8,
    maxX: -21.5,
    minZ: 8.2,
    maxZ: 12.8,
    blocksMove: true,
    blocksBullets: true,
    active: true,
    tag: 'cruiser',
  });
  cruiserLights.push({ red: garageCruiser.redBar, blue: garageCruiser.blueBar });

  const outsideCruiser = buildPoliceCruiser(mats, geos);
  outsideCruiser.root.position.set(2.5, 0, 24.5);
  outsideCruiser.root.rotation.y = 0.6;
  group.add(outsideCruiser.root);
  cruiserLights.push({ red: outsideCruiser.redBar, blue: outsideCruiser.blueBar });

  // Bright Exit Tunnel Daylight Beacon Arch
  const exitBeaconMat = new THREE.MeshBasicMaterial({
    color: 0xfef08a,
    transparent: true,
    opacity: 0.72,
    side: THREE.DoubleSide,
  });
  disposableMats.push(exitBeaconMat);
  const exitBeacon = new THREE.Mesh(geos.box, exitBeaconMat);
  exitBeacon.scale.set(11.4, 4.4, 0.4);
  exitBeacon.position.set(-27, 2.2, 42);
  group.add(exitBeacon);

  // ==================== 7. SILKY VOLUMETRIC CONES & FLOOR POOLS ====================
  const coneGroup = new THREE.Group();
  const coneGeo = new THREE.CylinderGeometry(0.32, 3.5, 5.9, 20, 1, true);
  disposableGeos.push(coneGeo);
  const makeConeMat = (hex: number, strength: number) =>
    new THREE.ShaderMaterial({
      uniforms: {
        uColor: { value: new THREE.Color(hex) },
        uStrength: { value: strength },
      },
      vertexShader: `
        varying vec2 vUv;
        varying vec3 vNormal;
        varying vec3 vViewPos;
        void main() {
          vUv = uv;
          vNormal = normalize(normalMatrix * normal);
          vec4 mv = modelViewMatrix * vec4(position, 1.0);
          vViewPos = -mv.xyz;
          gl_Position = projectionMatrix * mv;
        }
      `,
      fragmentShader: `
        uniform vec3 uColor;
        uniform float uStrength;
        varying vec2 vUv;
        varying vec3 vNormal;
        varying vec3 vViewPos;
        void main() {
          float fres = abs(dot(normalize(vNormal), normalize(vViewPos)));
          float edge = pow(fres, 2.1);
          float vert = smoothstep(0.0, 0.72, vUv.y) * smoothstep(1.0, 0.86, vUv.y);
          float alpha = edge * vert * uStrength;
          gl_FragColor = vec4(uColor * alpha, alpha);
        }
      `,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
    });
  const coneMatWarm = makeConeMat(0xffe0a3, 0.2);
  const coneMatRed = makeConeMat(0xff2e2e, 0.18);
  disposableMats.push(coneMatWarm, coneMatRed);

  const floorPoolGeo = new THREE.PlaneGeometry(7.2, 7.2);
  floorPoolGeo.rotateX(-Math.PI / 2);
  disposableGeos.push(floorPoolGeo);
  const floorPoolWarm = new THREE.MeshBasicMaterial({
    map: mats.glowTexture,
    color: 0xffdfa8,
    transparent: true,
    opacity: 0.22,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const floorPoolRed = new THREE.MeshBasicMaterial({
    map: mats.glowTexture,
    color: 0xff3b3b,
    transparent: true,
    opacity: 0.18,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  disposableMats.push(floorPoolWarm, floorPoolRed);

  const coneSpots: [number, number, number, boolean][] = [
    [0, 3.1, 11.5, false],
    [0, 3.1, 2.5, true],
    [-10.5, 2.3, -11, false],
    [0, 2.3, -15, true],
    [0, 2.3, -27, false],
    [-27, 2.5, -21, false],
    [-27, 2.5, 24, false],
  ];
  for (const [cx, cy, cz, isRed] of coneSpots) {
    const c = new THREE.Mesh(coneGeo, isRed ? coneMatRed : coneMatWarm);
    c.position.set(cx, cy, cz);
    coneGroup.add(c);
    const pool = new THREE.Mesh(floorPoolGeo, isRed ? floorPoolRed : floorPoolWarm);
    pool.position.set(cx, 0.02, cz);
    coneGroup.add(pool);
  }
  group.add(coneGroup);

  // Hanging ceiling light strips & red alarm beacon bars
  const alarmBarMats: THREE.MeshBasicMaterial[] = [];
  const alarmCoords: [number, number, number][] = [
    [0, 5.95, 6],
    [0, 4.18, -14],
    [0, 4.18, -26],
    [-27, 4.6, -12],
    [-27, 4.6, 10],
  ];
  for (const [ax, ay, az] of alarmCoords) {
    const mat = new THREE.MeshBasicMaterial({ color: 0xff2222 });
    disposableMats.push(mat);
    alarmBarMats.push(mat);
    const bar = new THREE.Mesh(geos.box, mat);
    bar.scale.set(1.6, 0.14, 0.3);
    bar.position.set(ax, ay, az);
    group.add(bar);
  }

  // Max 2 dynamic flickering PointLights for Mali-G615 fragment budget
  const lobbyAlarmLight = new THREE.PointLight(0xff2e2e, 4.5, 26, 1.5);
  lobbyAlarmLight.position.set(0, 4.6, 4);
  group.add(lobbyAlarmLight);

  const vaultAlarmLight = new THREE.PointLight(0xffa733, 5.0, 22, 1.5);
  vaultAlarmLight.position.set(0, 3.6, -24);
  group.add(vaultAlarmLight);

  // Decorative warm overhead emissive strips (zero dynamic light cost)
  for (const [lx, ly, lz] of [
    [-8, 6.08, 12],
    [8, 6.08, 12],
    [-10, 4.3, -11],
    [10, 4.3, -11],
    [-5.5, 4.3, -27],
    [5.5, 4.3, -27],
    [-27, 4.7, 26],
  ]) {
    const strip = new THREE.Mesh(geos.box, mats.emissiveWarm);
    strip.scale.set(2.4, 0.08, 0.4);
    strip.position.set(lx, ly, lz);
    group.add(strip);
  }

  return {
    group,
    colliders,
    coverNodes,
    vaultDoorPivot,
    vaultDoorCollider,
    garageDoorMesh,
    garageDoorCollider,
    lockdownShutter,
    terminalPos,
    terminalBeacon,
    drillAnchorPos,
    drillMesh,
    drillLampMat,
    lootNodes,
    vanGroup: vanBuilt.root,
    vanWheels: vanBuilt.wheels,
    cruiserLights,
    alarmBarMats,
    alarmPointLights: [lobbyAlarmLight, vaultAlarmLight],
    coneGroup,
    exitBeacon,
    exitZoneZ: 34,
    dispose() {
      for (const g of disposableGeos) g.dispose();
      for (const m of disposableMats) m.dispose();
      group.parent?.remove(group);
    },
  };
}
