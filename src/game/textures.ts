import * as THREE from 'three';

export interface MaterialLibrary {
  marbleFloor: THREE.MeshStandardMaterial;
  marbleColumn: THREE.MeshStandardMaterial;
  lobbyWall: THREE.MeshStandardMaterial;
  goldTrim: THREE.MeshStandardMaterial;
  darkWood: THREE.MeshStandardMaterial;
  vaultSteel: THREE.MeshStandardMaterial;
  vaultDoorMetal: THREE.MeshStandardMaterial;
  concreteFloor: THREE.MeshStandardMaterial;
  concreteWall: THREE.MeshStandardMaterial;
  ceilingDark: THREE.MeshStandardMaterial;
  jumpsuitRed: THREE.MeshStandardMaterial;
  jumpsuitRedDark: THREE.MeshStandardMaterial;
  harnessBlack: THREE.MeshStandardMaterial;
  maskMat: THREE.MeshStandardMaterial;
  skinMat: THREE.MeshStandardMaterial;
  gunMetal: THREE.MeshStandardMaterial;
  policeArmor: THREE.MeshStandardMaterial;
  policeHelmet: THREE.MeshStandardMaterial;
  policeVisor: THREE.MeshStandardMaterial;
  policeHighlightMat: THREE.MeshBasicMaterial;
  shieldGlass: THREE.MeshStandardMaterial;
  goldBar: THREE.MeshStandardMaterial;
  cashStack: THREE.MeshStandardMaterial;
  monitorMat: THREE.MeshBasicMaterial;
  glassPartition: THREE.MeshStandardMaterial;
  shutterMat: THREE.MeshStandardMaterial;
  hazardYellow: THREE.MeshStandardMaterial;
  vanBody: THREE.MeshStandardMaterial;
  vanStripe: THREE.MeshStandardMaterial;
  vanGlass: THREE.MeshStandardMaterial;
  rubber: THREE.MeshStandardMaterial;
  emissiveWarm: THREE.MeshBasicMaterial;
  emissiveRed: THREE.MeshBasicMaterial;
  emissiveBlue: THREE.MeshBasicMaterial;
  emissiveAmber: THREE.MeshBasicMaterial;
  emissiveGreen: THREE.MeshBasicMaterial;
  glowTexture: THREE.CanvasTexture;
  coneFadeTexture: THREE.CanvasTexture;
  textures: THREE.Texture[];
  dispose: () => void;
}

function yieldFrame(): Promise<void> {
  return new Promise((resolve) => {
    requestAnimationFrame(() => setTimeout(resolve, 0));
  });
}

function makeCanvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d')!;
  return [c, ctx];
}

function seededRand(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function finalizeTex(
  canvas: HTMLCanvasElement,
  repeatX: number,
  repeatY: number,
  isColor: boolean,
  aniso: number,
  outList: THREE.Texture[]
): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.anisotropy = aniso;
  if (isColor) {
    tex.colorSpace = THREE.SRGBColorSpace;
  }
  tex.needsUpdate = true;
  outList.push(tex);
  return tex;
}

function buildMarbleSet(aniso: number, outList: THREE.Texture[]) {
  const size = 512;
  const [cCol, ctxC] = makeCanvas(size, size);
  const [cBump, ctxB] = makeCanvas(size, size);
  const rand = seededRand(1337);

  ctxC.fillStyle = '#1b1d24';
  ctxC.fillRect(0, 0, size, size);
  ctxB.fillStyle = '#7f7f7f';
  ctxB.fillRect(0, 0, size, size);

  // Subtle alternating slate marble tiles
  const tile = 128;
  for (let ty = 0; ty < 4; ty++) {
    for (let tx = 0; tx < 4; tx++) {
      const shade = 24 + Math.floor(rand() * 14);
      const warm = (tx + ty) % 2 === 0 ? 5 : 0;
      ctxC.fillStyle = `rgb(${shade + warm},${shade + 2},${shade + 7})`;
      ctxC.fillRect(tx * tile + 2, ty * tile + 2, tile - 4, tile - 4);
      ctxB.fillStyle = '#a0a0a0';
      ctxB.fillRect(tx * tile + 2, ty * tile + 2, tile - 4, tile - 4);
    }
  }

  // Organic gold/ivory veins
  for (let i = 0; i < 42; i++) {
    let x = rand() * size;
    let y = rand() * size;
    const isGold = i % 5 === 0;
    ctxC.strokeStyle = isGold ? 'rgba(218, 178, 92, 0.22)' : 'rgba(215, 220, 232, 0.14)';
    ctxC.lineWidth = isGold ? 1.5 : 0.9 + rand() * 1.4;
    ctxB.strokeStyle = 'rgba(195,195,195,0.22)';
    ctxB.lineWidth = ctxC.lineWidth;
    ctxC.beginPath();
    ctxB.beginPath();
    ctxC.moveTo(x, y);
    ctxB.moveTo(x, y);
    for (let s = 0; s < 14; s++) {
      x += (rand() - 0.35) * 44;
      y += (rand() - 0.5) * 32;
      ctxC.lineTo(x, y);
      ctxB.lineTo(x, y);
    }
    ctxC.stroke();
    ctxB.stroke();
  }

  // Tile grout bevel lines
  ctxC.strokeStyle = 'rgba(6,7,10,0.9)';
  ctxC.lineWidth = 3;
  ctxB.strokeStyle = '#202020';
  ctxB.lineWidth = 4;
  for (let i = 0; i <= size; i += tile) {
    ctxC.beginPath();
    ctxC.moveTo(i, 0);
    ctxC.lineTo(i, size);
    ctxC.moveTo(0, i);
    ctxC.lineTo(size, i);
    ctxC.stroke();

    ctxB.beginPath();
    ctxB.moveTo(i, 0);
    ctxB.lineTo(i, size);
    ctxB.moveTo(0, i);
    ctxB.lineTo(size, i);
    ctxB.stroke();
  }

  // Soft glossy speckle
  for (let i = 0; i < 650; i++) {
    ctxC.fillStyle = rand() > 0.5 ? 'rgba(255,255,255,0.03)' : 'rgba(0,0,0,0.05)';
    ctxC.fillRect(rand() * size, rand() * size, 3, 3);
  }

  return {
    map: finalizeTex(cCol, 6, 5, true, aniso, outList),
    bumpMap: finalizeTex(cBump, 6, 5, false, aniso, outList),
  };
}

function buildLobbyWallSet(aniso: number, outList: THREE.Texture[]) {
  const size = 512;
  const [cCol, ctxC] = makeCanvas(size, size);
  const [cBump, ctxB] = makeCanvas(size, size);
  const rand = seededRand(4242);

  // Classic warm limestone royal mint wall (lifted for crisp readability)
  ctxC.fillStyle = '#5a554f';
  ctxC.fillRect(0, 0, size, size);
  ctxB.fillStyle = '#808080';
  ctxB.fillRect(0, 0, size, size);

  // Architectural marble wainscoting
  ctxC.fillStyle = '#2d2b2e';
  ctxC.fillRect(0, size * 0.66, size, size * 0.34);
  ctxC.fillStyle = '#c9a452';
  ctxC.fillRect(0, size * 0.65, size, 10);
  ctxC.fillStyle = '#c9a452';
  ctxC.fillRect(0, 0, size, 14); // upper crown molding strip
  ctxB.fillStyle = '#d0d0d0';
  ctxB.fillRect(0, size * 0.65, size, 12);

  // Molded recessed wall panels
  for (let i = 0; i < 2; i++) {
    const px = 28 + i * 244;
    ctxC.strokeStyle = 'rgba(240, 224, 188, 0.25)';
    ctxC.lineWidth = 4;
    ctxC.strokeRect(px, 48, 212, 236);
    ctxC.strokeStyle = 'rgba(0, 0, 0, 0.42)';
    ctxC.lineWidth = 2;
    ctxC.strokeRect(px + 8, 56, 196, 220);

    ctxB.strokeStyle = '#c8c8c8';
    ctxB.lineWidth = 5;
    ctxB.strokeRect(px, 48, 212, 236);
  }

  for (let i = 0; i < 1800; i++) {
    const a = rand() * 0.045;
    ctxC.fillStyle = rand() > 0.5 ? `rgba(255,245,220,${a})` : `rgba(0,0,0,${a * 1.4})`;
    ctxC.fillRect(rand() * size, rand() * size, 4, 2);
  }

  return {
    map: finalizeTex(cCol, 4, 1, true, aniso, outList),
    bumpMap: finalizeTex(cBump, 4, 1, false, aniso, outList),
  };
}

function buildConeFadeTex(outList: THREE.Texture[]): THREE.CanvasTexture {
  const w = 64;
  const h = 256;
  const [c, ctx] = makeCanvas(w, h);
  const g = ctx.createLinearGradient(0, 0, 0, h);
  g.addColorStop(0, 'rgba(255,255,255,0.65)');
  g.addColorStop(0.25, 'rgba(255,255,255,0.34)');
  g.addColorStop(0.75, 'rgba(255,255,255,0.08)');
  g.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, w, h);
  const tex = new THREE.CanvasTexture(c);
  outList.push(tex);
  return tex;
}

function buildBrushedSteelSet(aniso: number, outList: THREE.Texture[]) {
  const size = 512;
  const [cCol, ctxC] = makeCanvas(size, size);
  const [cBump, ctxB] = makeCanvas(size, size);
  const rand = seededRand(8888);

  const grad = ctxC.createLinearGradient(0, 0, 0, size);
  grad.addColorStop(0, '#5a626d');
  grad.addColorStop(0.5, '#3b414a');
  grad.addColorStop(1, '#262b32');
  ctxC.fillStyle = grad;
  ctxC.fillRect(0, 0, size, size);

  ctxB.fillStyle = '#808080';
  ctxB.fillRect(0, 0, size, size);

  // Horizontal brushed scratches
  for (let i = 0; i < 900; i++) {
    const y = rand() * size;
    const x = rand() * size;
    const len = 30 + rand() * 140;
    const bright = rand() > 0.5;
    ctxC.fillStyle = bright ? 'rgba(220,232,245,0.06)' : 'rgba(0,0,0,0.08)';
    ctxC.fillRect(x, y, len, 1.5);
    ctxB.fillStyle = bright ? 'rgba(210,210,210,0.12)' : 'rgba(40,40,40,0.12)';
    ctxB.fillRect(x, y, len, 1.5);
  }

  // Heavy steel rivets + seam lines
  ctxC.strokeStyle = 'rgba(10,12,16,0.75)';
  ctxC.lineWidth = 4;
  ctxC.strokeRect(8, 8, size - 16, size - 16);
  ctxC.beginPath();
  ctxC.moveTo(0, size / 2);
  ctxC.lineTo(size, size / 2);
  ctxC.moveTo(size / 2, 0);
  ctxC.lineTo(size / 2, size);
  ctxC.stroke();

  for (let x = 28; x < size; x += 64) {
    [22, size / 2 - 14, size / 2 + 14, size - 22].forEach((y) => {
      ctxC.fillStyle = '#8892a0';
      ctxC.beginPath();
      ctxC.arc(x, y, 4.5, 0, Math.PI * 2);
      ctxC.fill();
      ctxB.fillStyle = '#f0f0f0';
      ctxB.beginPath();
      ctxB.arc(x, y, 5, 0, Math.PI * 2);
      ctxB.fill();
    });
  }

  return {
    map: finalizeTex(cCol, 2, 2, true, aniso, outList),
    bumpMap: finalizeTex(cBump, 2, 2, false, aniso, outList),
  };
}

function buildConcreteSet(aniso: number, outList: THREE.Texture[]) {
  const size = 512;
  const [cCol, ctxC] = makeCanvas(size, size);
  const [cBump, ctxB] = makeCanvas(size, size);
  const rand = seededRand(9001);

  ctxC.fillStyle = '#2b2e33';
  ctxC.fillRect(0, 0, size, size);
  ctxB.fillStyle = '#808080';
  ctxB.fillRect(0, 0, size, size);

  // Subtle grime patches / oil stains
  for (let i = 0; i < 16; i++) {
    const cx = rand() * size;
    const cy = rand() * size;
    const r = 35 + rand() * 85;
    const g = ctxC.createRadialGradient(cx, cy, 4, cx, cy, r);
    g.addColorStop(0, 'rgba(12,13,16,0.42)');
    g.addColorStop(1, 'rgba(12,13,16,0)');
    ctxC.fillStyle = g;
    ctxC.beginPath();
    ctxC.arc(cx, cy, r, 0, Math.PI * 2);
    ctxC.fill();
  }

  // Painted worn parking bay stripe hint
  ctxC.fillStyle = 'rgba(220, 174, 42, 0.28)';
  ctxC.fillRect(0, size - 24, size, 10);

  for (let i = 0; i < 2400; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const s = 1 + rand() * 3;
    ctxC.fillStyle = rand() > 0.5 ? 'rgba(255,255,255,0.035)' : 'rgba(0,0,0,0.06)';
    ctxC.fillRect(x, y, s, s);
    ctxB.fillStyle = rand() > 0.5 ? 'rgba(220,220,220,0.18)' : 'rgba(30,30,30,0.18)';
    ctxB.fillRect(x, y, s, s);
  }

  return {
    map: finalizeTex(cCol, 6, 8, true, aniso, outList),
    bumpMap: finalizeTex(cBump, 6, 8, false, aniso, outList),
  };
}

function buildMaskTexture(aniso: number, outList: THREE.Texture[]): THREE.CanvasTexture {
  const s = 256;
  const [c, ctx] = makeCanvas(s, s);
  // Warm porcelain ivory
  const grad = ctx.createRadialGradient(s * 0.5, s * 0.45, 18, s * 0.5, s * 0.5, s * 0.55);
  grad.addColorStop(0, '#f7efe0');
  grad.addColorStop(0.75, '#e8dcc4');
  grad.addColorStop(1, '#c8b698');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, s, s);

  // Sculpted high eyebrows
  ctx.strokeStyle = '#18181d';
  ctx.lineWidth = 10;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(46, 92);
  ctx.quadraticCurveTo(84, 62, 114, 96);
  ctx.moveTo(210, 92);
  ctx.quadraticCurveTo(172, 62, 142, 96);
  ctx.stroke();

  // Dark theatrical eye cutouts
  ctx.fillStyle = '#101015';
  ctx.beginPath();
  ctx.ellipse(84, 116, 22, 11, 0.08, 0, Math.PI * 2);
  ctx.ellipse(172, 116, 22, 11, -0.08, 0, Math.PI * 2);
  ctx.fill();

  // Nose bridge shading
  ctx.strokeStyle = 'rgba(130, 108, 86, 0.45)';
  ctx.lineWidth = 5;
  ctx.beginPath();
  ctx.moveTo(128, 108);
  ctx.lineTo(128, 156);
  ctx.stroke();

  // Iconic sharp upturned surrealist mustache
  ctx.strokeStyle = '#141418';
  ctx.lineWidth = 12;
  ctx.beginPath();
  ctx.moveTo(128, 174);
  ctx.bezierCurveTo(96, 154, 74, 188, 42, 166);
  ctx.moveTo(128, 174);
  ctx.bezierCurveTo(160, 154, 182, 188, 214, 166);
  ctx.stroke();

  // Thin crimson painted lips
  ctx.strokeStyle = '#991b22';
  ctx.lineWidth = 8;
  ctx.beginPath();
  ctx.moveTo(96, 206);
  ctx.quadraticCurveTo(128, 218, 160, 206);
  ctx.stroke();

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = aniso;
  outList.push(tex);
  return tex;
}

function buildJumpsuitTex(aniso: number, outList: THREE.Texture[]): THREE.CanvasTexture {
  const s = 256;
  const [c, ctx] = makeCanvas(s, s);
  const rand = seededRand(77);

  ctx.fillStyle = '#c41e25';
  ctx.fillRect(0, 0, s, s);

  // Subtle fabric weave
  for (let i = 0; i < 600; i++) {
    ctx.fillStyle = rand() > 0.5 ? 'rgba(255,140,140,0.06)' : 'rgba(60,0,0,0.09)';
    ctx.fillRect(rand() * s, rand() * s, 2, 14);
  }
  // Zipper seam down center
  ctx.fillStyle = '#1c1d22';
  ctx.fillRect(s / 2 - 4, 0, 8, s);
  ctx.strokeStyle = '#6c727f';
  ctx.lineWidth = 2;
  ctx.setLineDash([4, 4]);
  ctx.beginPath();
  ctx.moveTo(s / 2, 0);
  ctx.lineTo(s / 2, s);
  ctx.stroke();
  ctx.setLineDash([]);

  // Breast pocket seam
  ctx.strokeStyle = 'rgba(55, 8, 8, 0.55)';
  ctx.lineWidth = 3;
  ctx.strokeRect(42, 62, 54, 40);
  ctx.strokeRect(160, 62, 54, 40);

  return finalizeTex(c, 1, 1, true, aniso, outList);
}

function buildMonitorTex(aniso: number, outList: THREE.Texture[]): THREE.CanvasTexture {
  const [c, ctx] = makeCanvas(256, 128);
  ctx.fillStyle = '#07131e';
  ctx.fillRect(0, 0, 256, 128);

  // 4 fake CCTV tiles
  const labels = ['CAM-01 LOBBY', 'CAM-02 CORR', 'CAM-03 VAULT', 'CAM-04 GARAGE'];
  for (let i = 0; i < 4; i++) {
    const x = (i % 2) * 124 + 6;
    const y = Math.floor(i / 2) * 60 + 6;
    ctx.fillStyle = i === 2 ? '#1f1013' : '#0f2536';
    ctx.fillRect(x, y, 116, 52);
    ctx.strokeStyle = i === 2 ? '#ef4444' : '#38bdf8';
    ctx.lineWidth = 1.5;
    ctx.strokeRect(x, y, 116, 52);
    ctx.fillStyle = i === 2 ? '#fca5a5' : '#bae6fd';
    ctx.font = 'bold 9px monospace';
    ctx.fillText(labels[i], x + 6, y + 14);
    ctx.fillStyle = i === 2 ? 'rgba(239,68,68,0.4)' : 'rgba(56,189,248,0.28)';
    ctx.fillRect(x + 10, y + 26, 42 + (i * 11) % 35, 16);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = aniso;
  outList.push(tex);
  return tex;
}

function buildCashTex(aniso: number, outList: THREE.Texture[]): THREE.CanvasTexture {
  const [c, ctx] = makeCanvas(128, 128);
  ctx.fillStyle = '#3c7c4f';
  ctx.fillRect(0, 0, 128, 128);
  ctx.strokeStyle = '#73c68b';
  ctx.lineWidth = 4;
  ctx.strokeRect(8, 8, 112, 112);
  ctx.fillStyle = '#facc15';
  ctx.fillRect(48, 0, 32, 128);
  ctx.fillStyle = '#1b1c20';
  ctx.font = 'bold 20px sans-serif';
  ctx.fillText('€500', 41, 70);
  return finalizeTex(c, 1, 1, true, aniso, outList);
}

function buildGlowTexture(outList: THREE.Texture[]): THREE.CanvasTexture {
  const s = 128;
  const [c, ctx] = makeCanvas(s, s);
  const g = ctx.createRadialGradient(s / 2, s / 2, 2, s / 2, s / 2, s / 2);
  g.addColorStop(0, 'rgba(255,255,255,1)');
  g.addColorStop(0.28, 'rgba(255,240,200,0.85)');
  g.addColorStop(0.6, 'rgba(255,175,90,0.28)');
  g.addColorStop(1, 'rgba(255,120,40,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, s, s);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  outList.push(tex);
  return tex;
}

/**
 * Generates all procedural PBR textures asynchronously in yielded chunks
 * so Android WebView never blocks the UI thread during boot.
 */
export async function createMaterialLibrary(maxAniso: number): Promise<MaterialLibrary> {
  const aniso = Math.min(4, Math.max(1, maxAniso));
  const textures: THREE.Texture[] = [];

  const marble = buildMarbleSet(aniso, textures);
  await yieldFrame();

  const wall = buildLobbyWallSet(aniso, textures);
  await yieldFrame();

  const steel = buildBrushedSteelSet(aniso, textures);
  await yieldFrame();

  const concrete = buildConcreteSet(aniso, textures);
  await yieldFrame();

  const maskTex = buildMaskTexture(aniso, textures);
  const jumpsuitTex = buildJumpsuitTex(aniso, textures);
  const monitorTex = buildMonitorTex(aniso, textures);
  const cashTex = buildCashTex(aniso, textures);
  const glowTexture = buildGlowTexture(textures);
  const coneFadeTexture = buildConeFadeTex(textures);
  await yieldFrame();

  const lib: MaterialLibrary = {
    marbleFloor: new THREE.MeshStandardMaterial({
      map: marble.map,
      bumpMap: marble.bumpMap,
      bumpScale: 0.025,
      roughness: 0.22,
      metalness: 0.16,
    }),
    marbleColumn: new THREE.MeshStandardMaterial({
      color: 0xd8d2c6,
      bumpMap: marble.bumpMap,
      bumpScale: 0.02,
      roughness: 0.34,
      metalness: 0.08,
    }),
    lobbyWall: new THREE.MeshStandardMaterial({
      map: wall.map,
      bumpMap: wall.bumpMap,
      bumpScale: 0.03,
      roughness: 0.72,
      metalness: 0.05,
    }),
    goldTrim: new THREE.MeshStandardMaterial({
      color: 0xd4a644,
      roughness: 0.28,
      metalness: 0.85,
    }),
    darkWood: new THREE.MeshStandardMaterial({
      color: 0x3a241b,
      roughness: 0.55,
      metalness: 0.08,
    }),
    vaultSteel: new THREE.MeshStandardMaterial({
      map: steel.map,
      bumpMap: steel.bumpMap,
      bumpScale: 0.035,
      roughness: 0.38,
      metalness: 0.78,
    }),
    vaultDoorMetal: new THREE.MeshStandardMaterial({
      color: 0x8f99a6,
      map: steel.map,
      bumpMap: steel.bumpMap,
      bumpScale: 0.045,
      roughness: 0.28,
      metalness: 0.9,
    }),
    concreteFloor: new THREE.MeshStandardMaterial({
      map: concrete.map,
      bumpMap: concrete.bumpMap,
      bumpScale: 0.04,
      roughness: 0.88,
      metalness: 0.04,
    }),
    concreteWall: new THREE.MeshStandardMaterial({
      color: 0x454a52,
      bumpMap: concrete.bumpMap,
      bumpScale: 0.03,
      roughness: 0.9,
      metalness: 0.05,
    }),
    ceilingDark: new THREE.MeshStandardMaterial({
      color: 0x16181f,
      roughness: 0.95,
      metalness: 0.1,
    }),
    jumpsuitRed: new THREE.MeshStandardMaterial({
      map: jumpsuitTex,
      roughness: 0.68,
      metalness: 0.04,
      emissive: 0x220406,
    }),
    jumpsuitRedDark: new THREE.MeshStandardMaterial({
      color: 0x93171d,
      roughness: 0.76,
      metalness: 0.04,
    }),
    harnessBlack: new THREE.MeshStandardMaterial({
      color: 0x1b1d24,
      roughness: 0.72,
      metalness: 0.2,
    }),
    maskMat: new THREE.MeshStandardMaterial({
      map: maskTex,
      roughness: 0.32,
      metalness: 0.04,
    }),
    skinMat: new THREE.MeshStandardMaterial({
      color: 0xd9b394,
      roughness: 0.7,
    }),
    gunMetal: new THREE.MeshStandardMaterial({
      color: 0x262930,
      roughness: 0.35,
      metalness: 0.82,
    }),
    policeArmor: new THREE.MeshStandardMaterial({
      color: 0x182538,
      roughness: 0.62,
      metalness: 0.28,
    }),
    policeHelmet: new THREE.MeshStandardMaterial({
      color: 0x101824,
      roughness: 0.34,
      metalness: 0.52,
    }),
    policeVisor: new THREE.MeshStandardMaterial({
      color: 0x1e3a5f,
      roughness: 0.14,
      metalness: 0.85,
      emissive: 0x0b3668,
      emissiveIntensity: 0.6,
    }),
    policeHighlightMat: new THREE.MeshBasicMaterial({
      color: 0x38bdf8,
      wireframe: true,
      transparent: true,
      opacity: 0.82,
      depthTest: false,
    }),
    shieldGlass: new THREE.MeshStandardMaterial({
      color: 0x60a5fa,
      transparent: true,
      opacity: 0.42,
      roughness: 0.15,
      metalness: 0.3,
    }),
    goldBar: new THREE.MeshStandardMaterial({
      color: 0xf4c430,
      roughness: 0.18,
      metalness: 0.94,
      emissive: 0x332200,
    }),
    cashStack: new THREE.MeshStandardMaterial({
      map: cashTex,
      roughness: 0.78,
      metalness: 0.05,
    }),
    monitorMat: new THREE.MeshBasicMaterial({
      map: monitorTex,
    }),
    glassPartition: new THREE.MeshStandardMaterial({
      color: 0x90b4ce,
      transparent: true,
      opacity: 0.26,
      roughness: 0.1,
      metalness: 0.3,
    }),
    shutterMat: new THREE.MeshStandardMaterial({
      color: 0x363a42,
      bumpMap: steel.bumpMap,
      bumpScale: 0.05,
      roughness: 0.52,
      metalness: 0.75,
    }),
    hazardYellow: new THREE.MeshStandardMaterial({
      color: 0xeab308,
      roughness: 0.48,
      metalness: 0.22,
    }),
    vanBody: new THREE.MeshStandardMaterial({
      color: 0x12141a,
      roughness: 0.28,
      metalness: 0.62,
    }),
    vanStripe: new THREE.MeshStandardMaterial({
      color: 0xc81d25,
      roughness: 0.35,
      metalness: 0.25,
    }),
    vanGlass: new THREE.MeshStandardMaterial({
      color: 0x111924,
      roughness: 0.1,
      metalness: 0.9,
      transparent: true,
      opacity: 0.85,
    }),
    rubber: new THREE.MeshStandardMaterial({
      color: 0x141518,
      roughness: 0.92,
      metalness: 0.05,
    }),
    emissiveWarm: new THREE.MeshBasicMaterial({ color: 0xffe4b0 }),
    emissiveRed: new THREE.MeshBasicMaterial({ color: 0xff2b2b }),
    emissiveBlue: new THREE.MeshBasicMaterial({ color: 0x2b8bff }),
    emissiveAmber: new THREE.MeshBasicMaterial({ color: 0xffb703 }),
    emissiveGreen: new THREE.MeshBasicMaterial({ color: 0x22c55e }),
    glowTexture,
    coneFadeTexture,
    textures,
    dispose() {
      for (const t of textures) t.dispose();
      Object.values(this).forEach((val) => {
        if (val instanceof THREE.Material) val.dispose();
      });
    },
  };

  return lib;
}
