import * as THREE from 'three';
import type { MaterialLibrary } from './textures';

export interface CharacterRig {
  root: THREE.Group;
  bodyGroup: THREE.Group;
  headGroup: THREE.Group;
  leftLeg: THREE.Group;
  rightLeg: THREE.Group;
  leftArm: THREE.Group;
  rightArm: THREE.Group;
  gunMuzzle: THREE.Object3D;
  pulseBox?: THREE.Mesh;
  armorHalo?: THREE.Mesh;
  hitFlashMeshes: THREE.Mesh[];
}

export interface SharedGeoBank {
  box: THREE.BoxGeometry;
  cyl: THREE.CylinderGeometry;
  sphere: THREE.SphereGeometry;
  dispose: () => void;
}

export function createSharedGeoBank(): SharedGeoBank {
  const box = new THREE.BoxGeometry(1, 1, 1);
  const cyl = new THREE.CylinderGeometry(0.5, 0.5, 1, 10);
  const sphere = new THREE.SphereGeometry(0.5, 10, 8);
  return {
    box,
    cyl,
    sphere,
    dispose() {
      box.dispose();
      cyl.dispose();
      sphere.dispose();
    },
  };
}

function addPart(
  parent: THREE.Object3D,
  geo: THREE.BufferGeometry,
  mat: THREE.Material,
  sx: number,
  sy: number,
  sz: number,
  x: number,
  y: number,
  z: number,
  castShadow = true
): THREE.Mesh {
  const m = new THREE.Mesh(geo, mat);
  m.scale.set(sx, sy, sz);
  m.position.set(x, y, z);
  m.castShadow = castShadow;
  m.receiveShadow = false;
  parent.add(m);
  return m;
}

/**
 * Builds an iconic red-jumpsuit heist crew character facing +Z locally.
 */
export function buildCrewModel(
  crewIdx: number,
  mats: MaterialLibrary,
  geos: SharedGeoBank
): CharacterRig {
  const root = new THREE.Group();
  const bodyGroup = new THREE.Group();
  root.add(bodyGroup);

  const hitFlashMeshes: THREE.Mesh[] = [];

  // Legs (hip pivot at y=0.88)
  const leftLeg = new THREE.Group();
  leftLeg.position.set(-0.14, 0.88, 0);
  addPart(leftLeg, geos.box, mats.jumpsuitRedDark, 0.19, 0.72, 0.21, 0, -0.36, 0);
  addPart(leftLeg, geos.box, mats.harnessBlack, 0.21, 0.16, 0.28, 0, -0.8, 0.04);
  bodyGroup.add(leftLeg);

  const rightLeg = new THREE.Group();
  rightLeg.position.set(0.14, 0.88, 0);
  addPart(rightLeg, geos.box, mats.jumpsuitRedDark, 0.19, 0.72, 0.21, 0, -0.36, 0);
  addPart(rightLeg, geos.box, mats.harnessBlack, 0.21, 0.16, 0.28, 0, -0.8, 0.04);
  bodyGroup.add(rightLeg);

  // Torso (broad for Palermo)
  const bulk = crewIdx === 1 ? 1.16 : crewIdx === 2 ? 1.03 : 0.96;
  const torso = addPart(bodyGroup, geos.box, mats.jumpsuitRed, 0.46 * bulk, 0.62, 0.28, 0, 1.2, 0);
  hitFlashMeshes.push(torso);

  // Tactical harness straps & belt
  addPart(bodyGroup, geos.box, mats.harnessBlack, 0.49 * bulk, 0.09, 0.31, 0, 0.92, 0, false);
  addPart(bodyGroup, geos.box, mats.harnessBlack, 0.07, 0.56, 0.31, -0.14 * bulk, 1.21, 0, false);
  addPart(bodyGroup, geos.box, mats.harnessBlack, 0.07, 0.56, 0.31, 0.14 * bulk, 1.21, 0, false);

  // Distinct crew silhouette gear
  if (crewIdx === 0) {
    // Professor: compact sleek tech pack + earpiece hint
    addPart(bodyGroup, geos.box, mats.harnessBlack, 0.28, 0.36, 0.14, 0, 1.24, -0.2);
    addPart(bodyGroup, geos.box, mats.emissiveBlue, 0.08, 0.03, 0.02, 0, 1.32, -0.28, false);
  } else if (crewIdx === 1) {
    // Palermo: heavy plate carrier + ammo bandolier + bigger duffle
    addPart(bodyGroup, geos.box, mats.harnessBlack, 0.5, 0.36, 0.34, 0, 1.26, 0.02);
    addPart(bodyGroup, geos.box, mats.hazardYellow, 0.07, 0.08, 0.08, -0.16, 1.22, 0.2, false);
    addPart(bodyGroup, geos.box, mats.hazardYellow, 0.07, 0.08, 0.08, 0, 1.22, 0.2, false);
    addPart(bodyGroup, geos.box, mats.hazardYellow, 0.07, 0.08, 0.08, 0.16, 1.22, 0.2, false);
    addPart(bodyGroup, geos.box, mats.harnessBlack, 0.38, 0.28, 0.22, 0, 1.05, -0.23);
  } else {
    // Berlin: crimson collar accent + streamlined duffle bag
    addPart(bodyGroup, geos.box, mats.goldTrim, 0.3, 0.04, 0.3, 0, 1.5, 0.01, false);
    addPart(bodyGroup, geos.box, mats.harnessBlack, 0.34, 0.4, 0.17, 0, 1.22, -0.22);
  }

  // Head + sculpted hood + iconic porcelain surrealist mask facing +Z (front face only!)
  const headGroup = new THREE.Group();
  headGroup.position.set(0, 1.66, 0);
  addPart(headGroup, geos.sphere, mats.jumpsuitRedDark, 0.28, 0.31, 0.28, 0, 0, -0.02);
  const maskGeo = new THREE.CircleGeometry(0.125, 18);
  maskGeo.scale(0.92, 1.15, 1);
  const maskMesh = new THREE.Mesh(maskGeo, mats.maskMat);
  maskMesh.position.set(0, -0.005, 0.135);
  headGroup.add(maskMesh);

  // Subtle dark glasses frame on Professor
  if (crewIdx === 0) {
    addPart(headGroup, geos.box, mats.gunMetal, 0.19, 0.032, 0.025, 0, 0.02, 0.15, false);
  }
  bodyGroup.add(headGroup);

  // Arms (sleeker tucked two-handed tactical ready stance)
  const leftArm = new THREE.Group();
  leftArm.position.set(-0.26 * bulk, 1.44, 0.02);
  addPart(leftArm, geos.cyl, mats.jumpsuitRed, 0.13, 0.44, 0.13, 0, -0.18, 0.1);
  leftArm.rotation.x = -0.82;
  leftArm.rotation.z = 0.28;
  bodyGroup.add(leftArm);

  const rightArm = new THREE.Group();
  rightArm.position.set(0.26 * bulk, 1.44, 0.04);
  addPart(rightArm, geos.cyl, mats.jumpsuitRed, 0.13, 0.42, 0.13, 0, -0.16, 0.12);
  rightArm.rotation.x = -1.08;
  rightArm.rotation.z = -0.12;

  // Weapon model mounted to right hand pointing forward along +Z after arm pitch
  const gunPivot = new THREE.Group();
  gunPivot.position.set(-0.04, -0.32, 0.12);
  gunPivot.rotation.x = 1.08;
  const gunMuzzle = new THREE.Object3D();

  if (crewIdx === 0) {
    // Suppressed tactical pistol
    addPart(gunPivot, geos.box, mats.gunMetal, 0.055, 0.1, 0.26, 0, 0, 0.14, false);
    addPart(gunPivot, geos.cyl, mats.harnessBlack, 0.04, 0.18, 0.04, 0, 0.02, 0.34, false).rotation.x =
      Math.PI / 2;
    gunMuzzle.position.set(0, 0.02, 0.46);
  } else if (crewIdx === 1) {
    // Heavy breacher shotgun
    addPart(gunPivot, geos.box, mats.gunMetal, 0.08, 0.11, 0.66, 0, 0, 0.24, false);
    addPart(gunPivot, geos.box, mats.darkWood, 0.075, 0.08, 0.22, 0, -0.02, 0.26, false);
    gunMuzzle.position.set(0, 0.03, 0.62);
  } else {
    // Precision assault rifle
    addPart(gunPivot, geos.box, mats.gunMetal, 0.065, 0.11, 0.72, 0, 0, 0.28, false);
    addPart(gunPivot, geos.box, mats.harnessBlack, 0.045, 0.18, 0.08, 0, -0.12, 0.26, false);
    addPart(gunPivot, geos.box, mats.emissiveRed, 0.02, 0.02, 0.09, 0, 0.07, 0.24, false);
    gunMuzzle.position.set(0, 0.02, 0.68);
  }
  gunPivot.add(gunMuzzle);
  rightArm.add(gunPivot);
  bodyGroup.add(rightArm);

  // Subtle Berlin Armor Aura ring under feet (hidden until active)
  const armorHalo = new THREE.Mesh(
    new THREE.RingGeometry(0.65, 0.85, 24),
    new THREE.MeshBasicMaterial({
      color: 0xfacc15,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.75,
      depthWrite: false,
    })
  );
  armorHalo.rotation.x = -Math.PI / 2;
  armorHalo.position.y = 0.06;
  armorHalo.visible = false;
  root.add(armorHalo);

  return {
    root,
    bodyGroup,
    headGroup,
    leftLeg,
    rightLeg,
    leftArm,
    rightArm,
    gunMuzzle,
    armorHalo,
    hitFlashMeshes,
  };
}

/**
 * Builds a tactical armored SWAT police unit facing +Z locally.
 */
export function buildPoliceModel(
  isHeavy: boolean,
  mats: MaterialLibrary,
  geos: SharedGeoBank
): CharacterRig {
  const root = new THREE.Group();
  const bodyGroup = new THREE.Group();
  root.add(bodyGroup);
  const scale = isHeavy ? 1.12 : 1.0;
  bodyGroup.scale.setScalar(scale);

  const hitFlashMeshes: THREE.Mesh[] = [];

  const leftLeg = new THREE.Group();
  leftLeg.position.set(-0.14, 0.86, 0);
  addPart(leftLeg, geos.box, mats.policeArmor, 0.19, 0.7, 0.21, 0, -0.35, 0);
  addPart(leftLeg, geos.box, mats.rubber, 0.2, 0.16, 0.26, 0, -0.78, 0.03);
  bodyGroup.add(leftLeg);

  const rightLeg = new THREE.Group();
  rightLeg.position.set(0.14, 0.86, 0);
  addPart(rightLeg, geos.box, mats.policeArmor, 0.19, 0.7, 0.21, 0, -0.35, 0);
  addPart(rightLeg, geos.box, mats.rubber, 0.2, 0.16, 0.26, 0, -0.78, 0.03);
  bodyGroup.add(rightLeg);

  const torso = addPart(bodyGroup, geos.box, mats.policeArmor, 0.48, 0.62, 0.3, 0, 1.19, 0);
  hitFlashMeshes.push(torso);
  addPart(bodyGroup, geos.box, mats.policeHelmet, 0.44, 0.38, 0.34, 0, 1.24, 0.02, false);
  // Subtle police patch accent on shoulder
  addPart(bodyGroup, geos.box, mats.emissiveBlue, 0.07, 0.04, 0.08, -0.25, 1.4, 0, false);

  const headGroup = new THREE.Group();
  headGroup.position.set(0, 1.65, 0);
  addPart(headGroup, geos.sphere, mats.policeHelmet, 0.3, 0.31, 0.31, 0, 0, 0);
  addPart(headGroup, geos.box, mats.policeVisor, 0.24, 0.1, 0.08, 0, 0, 0.14, false);
  bodyGroup.add(headGroup);

  const leftArm = new THREE.Group();
  leftArm.position.set(-0.3, 1.42, 0.02);
  addPart(leftArm, geos.box, mats.policeArmor, 0.14, 0.46, 0.15, 0, -0.18, 0.12);
  leftArm.rotation.x = -0.5;
  if (isHeavy) {
    // Tactical ballistic riot shield
    addPart(leftArm, geos.box, mats.policeHelmet, 0.62, 1.05, 0.05, -0.06, -0.28, 0.38, false);
    addPart(leftArm, geos.box, mats.shieldGlass, 0.44, 0.18, 0.06, -0.06, 0.05, 0.385, false);
  }
  bodyGroup.add(leftArm);

  const rightArm = new THREE.Group();
  rightArm.position.set(0.3, 1.42, 0.04);
  addPart(rightArm, geos.box, mats.policeArmor, 0.14, 0.44, 0.15, 0, -0.15, 0.14);
  rightArm.rotation.x = -1.1;

  const gunPivot = new THREE.Group();
  gunPivot.position.set(-0.04, -0.34, 0.12);
  gunPivot.rotation.x = 1.1;
  addPart(gunPivot, geos.box, mats.gunMetal, 0.06, 0.1, 0.58, 0, 0, 0.24, false);
  const gunMuzzle = new THREE.Object3D();
  gunMuzzle.position.set(0, 0.02, 0.58);
  gunPivot.add(gunMuzzle);
  rightArm.add(gunPivot);
  bodyGroup.add(rightArm);

  // Wireframe silhouette highlight revealed through cover by Professor's PULSE
  const pulseBox = new THREE.Mesh(geos.box, mats.policeHighlightMat);
  pulseBox.scale.set(0.75, 1.9, 0.75);
  pulseBox.position.set(0, 0.96, 0);
  pulseBox.visible = false;
  pulseBox.renderOrder = 10;
  root.add(pulseBox);

  return {
    root,
    bodyGroup,
    headGroup,
    leftLeg,
    rightLeg,
    leftArm,
    rightArm,
    gunMuzzle,
    pulseBox,
    hitFlashMeshes,
  };
}

/**
 * Builds the industrial thermal drill tripod mounted onto the steel vault door.
 */
export function buildThermalDrill(mats: MaterialLibrary, geos: SharedGeoBank): THREE.Group {
  const g = new THREE.Group();
  // Tripod legs
  [-0.36, 0, 0.36].forEach((lx) => {
    const leg = addPart(g, geos.cyl, mats.gunMetal, 0.06, 1.35, 0.06, lx, 0.65, 0.28);
    leg.rotation.x = 0.24;
    leg.rotation.z = -lx * 0.6;
  });
  // Yellow motor housing
  addPart(g, geos.box, mats.hazardYellow, 0.44, 0.38, 0.56, 0, 1.25, 0.04);
  addPart(g, geos.box, mats.gunMetal, 0.28, 0.24, 0.3, 0, 1.25, -0.32);
  // Glowing lance bit into vault steel
  const bit = addPart(g, geos.cyl, mats.emissiveAmber, 0.07, 0.5, 0.07, 0, 1.25, -0.58, false);
  bit.rotation.x = Math.PI / 2;
  // Status beacon lamp
  const lamp = addPart(g, geos.sphere, mats.emissiveGreen, 0.14, 0.14, 0.14, 0, 1.52, 0.08, false);
  lamp.name = 'drillLamp';
  return g;
}

/**
 * Builds a loot bundle (pyramid of brushed gold bars or stacked Euro cash bundles).
 */
export function buildLootBundle(
  kind: 'gold' | 'cash',
  mats: MaterialLibrary,
  geos: SharedGeoBank
): THREE.Group {
  const g = new THREE.Group();
  if (kind === 'gold') {
    const positions = [
      [-0.26, 0.09, -0.14],
      [0, 0.09, -0.14],
      [0.26, 0.09, -0.14],
      [-0.26, 0.09, 0.14],
      [0, 0.09, 0.14],
      [0.26, 0.09, 0.14],
      [-0.13, 0.25, 0],
      [0.13, 0.25, 0],
      [0, 0.41, 0],
    ];
    for (const [x, y, z] of positions) {
      addPart(g, geos.box, mats.goldBar, 0.22, 0.14, 0.4, x, y, z, false);
    }
  } else {
    for (let i = 0; i < 6; i++) {
      addPart(
        g,
        geos.box,
        mats.cashStack,
        0.34,
        0.11,
        0.2,
        ((i % 2) - 0.5) * 0.38,
        0.07 + Math.floor(i / 2) * 0.12,
        ((i % 3) - 1) * 0.04,
        false
      );
    }
  }
  // Subtle pulsing vertical indicator beacon ring
  const ring = new THREE.Mesh(
    new THREE.RingGeometry(0.55, 0.68, 20),
    new THREE.MeshBasicMaterial({
      color: kind === 'gold' ? 0xfacc15 : 0x4ade80,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.72,
      depthWrite: false,
    })
  );
  ring.rotation.x = -Math.PI / 2;
  ring.position.y = 0.03;
  ring.name = 'lootRing';
  g.add(ring);
  return g;
}

/**
 * Builds the armored matte-black getaway van with red heist stripe, wheels & headlights.
 */
export function buildGetawayVan(mats: MaterialLibrary, geos: SharedGeoBank): {
  root: THREE.Group;
  wheels: THREE.Mesh[];
} {
  const root = new THREE.Group();
  // Main cargo chassis (facing +Z)
  addPart(root, geos.box, mats.vanBody, 2.28, 1.56, 4.9, 0, 1.32, -0.25);
  // Sloped hood / front cab
  addPart(root, geos.box, mats.vanBody, 2.22, 0.92, 1.35, 0, 0.98, 2.35);
  // Iconic red heist racing stripe along flanks
  addPart(root, geos.box, mats.vanStripe, 2.32, 0.22, 4.7, 0, 1.12, -0.15, false);
  // Windshield + side windows
  addPart(root, geos.box, mats.vanGlass, 2.02, 0.66, 0.16, 0, 1.62, 2.22, false);
  addPart(root, geos.box, mats.vanGlass, 2.3, 0.56, 1.2, 0, 1.62, 1.45, false);
  // Heavy front bullbar + bumpers
  addPart(root, geos.box, mats.gunMetal, 2.38, 0.26, 0.34, 0, 0.56, 3.04);
  addPart(root, geos.box, mats.gunMetal, 2.36, 0.26, 0.3, 0, 0.56, -2.76);
  // Roof tactical rack
  addPart(root, geos.box, mats.gunMetal, 1.9, 0.12, 3.2, 0, 2.16, -0.5, false);
  // Headlights
  addPart(root, geos.box, mats.emissiveWarm, 0.42, 0.18, 0.08, -0.76, 0.98, 3.03, false);
  addPart(root, geos.box, mats.emissiveWarm, 0.42, 0.18, 0.08, 0.76, 0.98, 3.03, false);
  // Brake lights
  addPart(root, geos.box, mats.emissiveRed, 0.34, 0.26, 0.08, -0.82, 1.1, -2.71, false);
  addPart(root, geos.box, mats.emissiveRed, 0.34, 0.26, 0.08, 0.82, 1.1, -2.71, false);

  // Faint additive headlight ground cones
  const beamGeo = new THREE.ConeGeometry(2.2, 11, 14, 1, true);
  beamGeo.rotateX(Math.PI / 2);
  const beamMat = new THREE.MeshBasicMaterial({
    color: 0xffecc0,
    transparent: true,
    opacity: 0.11,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  [-0.75, 0.75].forEach((bx) => {
    const beam = new THREE.Mesh(beamGeo, beamMat);
    beam.position.set(bx, 0.78, 8.2);
    root.add(beam);
  });

  // 4 rotating wheels
  const wheelGeo = new THREE.CylinderGeometry(0.46, 0.46, 0.32, 14);
  wheelGeo.rotateZ(Math.PI / 2);
  const wheelPos: [number, number, number][] = [
    [-1.12, 0.46, 1.85],
    [1.12, 0.46, 1.85],
    [-1.12, 0.46, -1.65],
    [1.12, 0.46, -1.65],
  ];
  const wheels: THREE.Mesh[] = [];
  for (const [wx, wy, wz] of wheelPos) {
    const w = new THREE.Mesh(wheelGeo, mats.rubber);
    w.position.set(wx, wy, wz);
    w.castShadow = true;
    root.add(w);
    wheels.push(w);
  }

  return { root, wheels };
}

/**
 * Builds a parked police cruiser with rooftop flashing blue/red bar.
 */
export function buildPoliceCruiser(mats: MaterialLibrary, geos: SharedGeoBank): {
  root: THREE.Group;
  redBar: THREE.Mesh;
  blueBar: THREE.Mesh;
} {
  const root = new THREE.Group();
  addPart(root, geos.box, mats.policeHelmet, 2.0, 0.72, 4.4, 0, 0.68, 0);
  addPart(root, geos.box, mats.marbleColumn, 1.82, 0.56, 2.2, 0, 1.28, -0.15);
  addPart(root, geos.box, mats.vanGlass, 1.86, 0.44, 1.85, 0, 1.28, -0.15, false);
  const redBar = addPart(root, geos.box, mats.emissiveRed, 0.56, 0.14, 0.24, -0.32, 1.63, -0.1, false);
  const blueBar = addPart(root, geos.box, mats.emissiveBlue, 0.56, 0.14, 0.24, 0.32, 1.63, -0.1, false);
  const wheelCoords = [
    [-0.98, 0.36, 1.35],
    [0.98, 0.36, 1.35],
    [-0.98, 0.36, -1.35],
    [0.98, 0.36, -1.35],
  ];
  for (const [x, y, z] of wheelCoords) {
    const w = addPart(root, geos.cyl, mats.rubber, 0.72, 0.28, 0.72, x, y, z, false);
    w.rotation.z = Math.PI / 2;
  }
  return { root, redBar, blueBar };
}
