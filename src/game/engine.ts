import * as THREE from 'three';
import {
  CREW_SPECS,
  GRAPHICS_PRESETS,
  type BootLogger,
  type GameMode,
  type GraphicsPreset,
  type HudSnapshot,
  type InputState,
  type MinimapEntity,
  type MissionStage,
  type RadioMessage,
  type SettingsState,
} from './types';
import {
  clamp,
  damp,
  dampAngle,
  distSq2D,
  hasLineOfSight,
  normalizeAngle,
  raycastColliders,
  resolveCircleCollisions,
} from './math';
import { createMaterialLibrary, type MaterialLibrary } from './textures';
import { buildCrewModel, buildPoliceModel, createSharedGeoBank, type CharacterRig, type SharedGeoBank } from './models';
import { buildRoyalMintMap, type WorldRefs } from './map';
import { EffectsPool } from './pools';
import { ProceduralAudio } from './audio';

interface CrewEntity {
  id: number;
  rig: CharacterRig;
  x: number;
  y: number;
  z: number;
  vx: number;
  vz: number;
  yaw: number;
  hp: number;
  maxHp: number;
  mag: number;
  reserve: number;
  reloadTimer: number;
  fireTimer: number;
  skillCd: number;
  crouchBlend: number;
  walkPhase: number;
  recoilKick: number;
  flashTimer: number;
  aiShootTimer: number;
  aiTargetCoverIdx: number;
  recoveringTimer: number;
}

interface PoliceEntity {
  id: number;
  rig: CharacterRig;
  isHeavy: boolean;
  active: boolean;
  x: number;
  z: number;
  vx: number;
  vz: number;
  yaw: number;
  hp: number;
  maxHp: number;
  state: 'advance' | 'cover' | 'shoot' | 'flank';
  stateTimer: number;
  fireTimer: number;
  burstLeft: number;
  walkPhase: number;
  targetX: number;
  targetZ: number;
  flashTimer: number;
}

interface PickupEntity {
  active: boolean;
  kind: 'health' | 'ammo';
  x: number;
  z: number;
  life: number;
  mesh: THREE.Mesh;
}

function yieldTick(): Promise<void> {
  return new Promise((r) => requestAnimationFrame(() => setTimeout(r, 0)));
}

export class HeistGameEngine {
  private canvas: HTMLCanvasElement;
  private renderer!: THREE.WebGLRenderer;
  private scene!: THREE.Scene;
  private camera!: THREE.PerspectiveCamera;
  private dirLight!: THREE.DirectionalLight;
  private hemiLight!: THREE.HemisphereLight;
  private mats!: MaterialLibrary;
  private geos!: SharedGeoBank;
  private world!: WorldRefs;
  private pool!: EffectsPool;
  public audio = new ProceduralAudio();

  private crew: CrewEntity[] = [];
  private policePool: PoliceEntity[] = [];
  private pickups: PickupEntity[] = [];
  private pickupGroup = new THREE.Group();

  private mode: GameMode = 'boot';
  private stage: MissionStage = 1;
  private activeCrewIdx = 0;

  private settings: SettingsState = {
    sensitivity: 1.0,
    aimAssist: true,
    preset: 'balanced',
    sfxEnabled: true,
    debugOverlay: false,
  };

  // Player camera angles (yaw=0 looks along -Z north)
  private camYaw = 0;
  private camPitch = 0.08;
  private currentRecoilPitch = 0;
  private shakeIntensity = 0;
  private switchAnimT = 1;
  private switchFromPos = new THREE.Vector3();
  private switchFromLook = new THREE.Vector3();
  private readonly camPos = new THREE.Vector3(0, 3, 20);
  private readonly camLook = new THREE.Vector3(0, 1.5, 10);

  // Dynamic resolution scaling & perf telemetry
  private resScale = 1.0;
  private frameTimes: number[] = [];
  private fpsAccumTime = 0;
  private fpsFrames = 0;
  private currentFps = 60;
  private lastResAdjust = 0;
  private lastHudPush = 0;

  // Mission state
  private elapsedSec = 0;
  private kills = 0;
  private lootCollected = 0;
  private lootTotal = 0;
  private hackProgress = 0;
  private hackCompleted = false;
  private drillPlanted = false;
  private drillProgress = 0;
  private drillJammed = false;
  private drillWave = 0;
  private stage3WaveSpawned = false;
  private stage4WaveSpawned = false;
  private vaultDoorAngle = 0;
  private shutterY = 5.4;
  private garageDoorY = 1.8;

  // Abilities & FX
  private pulseTimer = 0;
  private armorAuraTimer = 0;
  private armorBonusPool = 0;
  private hitMarkerAlpha = 0;
  private damageFlash = 0;
  private alarmIntensity = 0.25;
  private animTime = 0;

  // Vehicle (Getaway Van)
  private inVan = false;
  private vanX = -27;
  private vanZ = -21;
  private vanYaw = 0; // 0 = facing +Z toward exit tunnel
  private vanSpeed = 0;
  private vanHp = 100;

  // Context interaction
  private contextLabel = '';
  private contextProgress = 0;
  private contextActionId: '' | 'hack' | 'plantDrill' | 'restartDrill' | 'loot' | 'enterVan' = '';
  private contextLootId = -1;
  private actionEdgePrev = false;
  private autoHackActive = false;

  // Reusable scratch objects (zero per-frame GC)
  private readonly tmpVecA = new THREE.Vector3();
  private readonly tmpVecB = new THREE.Vector3();
  private readonly tmpMuzzle = new THREE.Vector3();
  private readonly tmpProj = new THREE.Vector3();
  private readonly tmpCircle = { x: 0, z: 0 };

  private rafId = 0;
  private lastFrameMs = 0;
  private disposed = false;

  private onHudUpdate: (snap: HudSnapshot) => void;
  private onRadio: (msg: RadioMessage) => void;
  private onError: (errText: string) => void;
  private inputRef: () => InputState;

  private webglInfo = '';
  private nextPoliceId = 1;

  constructor(
    canvas: HTMLCanvasElement,
    inputRef: () => InputState,
    onHudUpdate: (snap: HudSnapshot) => void,
    onRadio: (msg: RadioMessage) => void,
    onError: (errText: string) => void
  ) {
    this.canvas = canvas;
    this.inputRef = inputRef;
    this.onHudUpdate = onHudUpdate;
    this.onRadio = onRadio;
    this.onError = onError;
  }

  getWebGLInfo(): string {
    return this.webglInfo;
  }

  getSettings(): SettingsState {
    return { ...this.settings };
  }

  async init(
    initialPreset: GraphicsPreset,
    logStep: BootLogger,
    checkWatchdog?: () => void
  ): Promise<void> {
    this.settings.preset = initialPreset;

    // 1/6 Check WebGL2 & create renderer
    logStep(1, 6, '1/6 Checking WebGL2...', 'Probing GPU context');
    await yieldTick();
    checkWatchdog?.();

    const presetCfg = GRAPHICS_PRESETS[this.settings.preset];
    const attrs: WebGLContextAttributes = {
      antialias: presetCfg.antialias,
      powerPreference: 'high-performance',
      alpha: false,
      depth: true,
      stencil: false,
      preserveDrawingBuffer: false,
    };
    let gl: WebGLRenderingContext | WebGL2RenderingContext | null = null;
    try {
      gl = this.canvas.getContext('webgl2', attrs) as WebGL2RenderingContext | null;
      if (!gl) {
        gl = this.canvas.getContext('webgl', attrs) as WebGLRenderingContext | null;
      }
    } catch (e) {
      throw new Error(`WebGL context probe failed: ${String(e)}`);
    }
    if (!gl) {
      throw new Error('No WebGL2/WebGL context available in this WebView.');
    }

    this.renderer = new THREE.WebGLRenderer({
      canvas: this.canvas,
      context: gl,
      antialias: presetCfg.antialias,
      powerPreference: 'high-performance',
      alpha: false,
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.28;

    const dbg = gl.getExtension('WEBGL_debug_renderer_info');
    const gpuName = dbg ? String(gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL)) : 'WebGL GPU';
    const maxTex = gl.getParameter(gl.MAX_TEXTURE_SIZE);
    this.webglInfo = `${this.renderer.capabilities.isWebGL2 ? 'WebGL2' : 'WebGL1'} | ${gpuName} | maxTex ${maxTex}`;
    logStep(1, 6, '1/6 Checking WebGL2...', this.webglInfo);

    this.canvas.addEventListener(
      'webglcontextlost',
      (ev) => {
        ev.preventDefault();
        this.onError('WebGL context lost — reducing to Low graphics preset.');
        this.applyPreset('low');
      },
      false
    );

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x111520);
    this.scene.fog = new THREE.FogExp2(0x121724, 0.0125);

    this.camera = new THREE.PerspectiveCamera(62, window.innerWidth / Math.max(1, window.innerHeight), 0.25, 110);

    // 2/6 Generate PBR textures asynchronously in small chunks
    logStep(2, 6, '2/6 Generating PBR textures...', 'Creating procedural 512px marble, steel & mask maps');
    await yieldTick();
    checkWatchdog?.();
    const maxAniso = this.renderer.capabilities.getMaxAnisotropy();
    this.mats = await createMaterialLibrary(maxAniso);

    // 3/6 Build Royal Mint Map
    logStep(3, 6, '3/6 Building Royal Mint map...', 'Lobby, Security Wing, Vault & Escape Garage');
    await yieldTick();
    checkWatchdog?.();
    this.geos = createSharedGeoBank();
    this.world = buildRoyalMintMap(this.scene, this.mats, this.geos);

    // 4/6 Lights, Object Pools & Shader Pre-Warm
    logStep(4, 6, '4/6 Pre-warming shaders...', '1 shadow light, object pools & GPU compile');
    await yieldTick();
    checkWatchdog?.();

    this.hemiLight = new THREE.HemisphereLight(0xeef3ff, 0x3b2f28, 1.48);
    this.scene.add(this.hemiLight);

    // Strictly ONE shadow-casting directional light for Mali-G615 MC2
    this.dirLight = new THREE.DirectionalLight(0xfff0d4, 1.55);
    this.dirLight.position.set(14, 24, 18);
    this.dirLight.castShadow = true;
    this.dirLight.shadow.mapSize.set(1024, 1024);
    this.dirLight.shadow.camera.near = 2;
    this.dirLight.shadow.camera.far = 78;
    const sc = 34;
    this.dirLight.shadow.camera.left = -sc;
    this.dirLight.shadow.camera.right = sc;
    this.dirLight.shadow.camera.top = sc;
    this.dirLight.shadow.camera.bottom = -sc;
    this.dirLight.shadow.bias = -0.0008;
    this.scene.add(this.dirLight);

    this.pool = new EffectsPool(this.scene, this.mats.glowTexture);
    this.scene.add(this.pickupGroup);

    this.applyPreset(this.settings.preset);
    this.resize();

    try {
      this.renderer.compile(this.scene, this.camera);
      this.renderer.render(this.scene, this.camera);
    } catch (e) {
      // Non-fatal fallback
      this.onError(`Shader pre-warm note: ${String(e)}`);
    }

    // 5/6 Spawn Crew, Police Pool & Pickups
    logStep(5, 6, '5/6 Spawning crew & police AI...', 'Professor, Palermo, Berlin & SWAT pool');
    await yieldTick();
    checkWatchdog?.();

    this.spawnCrewEntities();
    this.allocatePolicePool();
    this.allocatePickups();
    this.resetMissionState(false);

    // 6/6 Ready
    logStep(6, 6, '6/6 Ready', 'Royal Mint Heist 3D booted cleanly.');
    await yieldTick();

    this.mode = 'title';
    this.exposeDebugHook();
    this.startLoop();
  }

  private spawnCrewEntities(): void {
    for (const spec of CREW_SPECS) {
      const rig = buildCrewModel(spec.id, this.mats, this.geos);
      this.scene.add(rig.root);
      this.crew.push({
        id: spec.id,
        rig,
        x: 0,
        y: 0,
        z: 15,
        vx: 0,
        vz: 0,
        yaw: Math.PI, // facing -Z north
        hp: spec.maxHp,
        maxHp: spec.maxHp,
        mag: spec.weapon.magSize,
        reserve: spec.weapon.maxReserve,
        reloadTimer: 0,
        fireTimer: 0,
        skillCd: 0,
        crouchBlend: 0,
        walkPhase: 0,
        recoilKick: 0,
        flashTimer: 0,
        aiShootTimer: 0.4,
        aiTargetCoverIdx: -1,
        recoveringTimer: 0,
      });
    }
  }

  private allocatePolicePool(): void {
    // Pre-allocate 14 police rigs (12 standard + 2 heavy riot-shield units)
    for (let i = 0; i < 14; i++) {
      const isHeavy = i >= 12;
      const rig = buildPoliceModel(isHeavy, this.mats, this.geos);
      rig.root.visible = false;
      this.scene.add(rig.root);
      this.policePool.push({
        id: this.nextPoliceId++,
        rig,
        isHeavy,
        active: false,
        x: 0,
        z: 0,
        vx: 0,
        vz: 0,
        yaw: 0,
        hp: isHeavy ? 210 : 88,
        maxHp: isHeavy ? 210 : 88,
        state: 'advance',
        stateTimer: 0,
        fireTimer: 0.6,
        burstLeft: 0,
        walkPhase: 0,
        targetX: 0,
        targetZ: 0,
        flashTimer: 0,
      });
    }
  }

  private allocatePickups(): void {
    const geo = new THREE.BoxGeometry(0.45, 0.28, 0.45);
    for (let i = 0; i < 12; i++) {
      const kind: 'health' | 'ammo' = i % 2 === 0 ? 'health' : 'ammo';
      const mesh = new THREE.Mesh(geo, kind === 'health' ? this.mats.emissiveGreen : this.mats.emissiveAmber);
      mesh.visible = false;
      this.pickupGroup.add(mesh);
      this.pickups.push({ active: false, kind, x: 0, z: 0, life: 0, mesh });
    }
  }

  public applyPreset(preset: GraphicsPreset): void {
    this.settings.preset = preset;
    const cfg = GRAPHICS_PRESETS[preset];
    this.renderer.shadowMap.enabled = cfg.shadows;
    this.renderer.shadowMap.type = cfg.softShadows ? THREE.PCFSoftShadowMap : THREE.PCFShadowMap;
    this.dirLight.castShadow = cfg.shadows;
    if (cfg.shadows && this.dirLight.shadow.mapSize.x !== cfg.shadowMapSize) {
      this.dirLight.shadow.mapSize.set(cfg.shadowMapSize, cfg.shadowMapSize);
      this.dirLight.shadow.map?.dispose();
      this.dirLight.shadow.map = null;
    }
    this.world.coneGroup.visible = cfg.conesEnabled;
    this.pool.setMaxSparks(cfg.maxSparks);
    this.world.alarmPointLights.forEach((l, idx) => {
      l.visible = idx < cfg.maxAlarmLights;
    });
    this.resScale = 1.0;
    this.resize();
  }

  public updateSettings(partial: Partial<SettingsState>): void {
    if (partial.preset && partial.preset !== this.settings.preset) {
      this.applyPreset(partial.preset);
    }
    if (typeof partial.sensitivity === 'number') {
      this.settings.sensitivity = clamp(partial.sensitivity, 0.4, 2.5);
    }
    if (typeof partial.aimAssist === 'boolean') {
      this.settings.aimAssist = partial.aimAssist;
    }
    if (typeof partial.sfxEnabled === 'boolean') {
      this.settings.sfxEnabled = partial.sfxEnabled;
      this.audio.setEnabled(partial.sfxEnabled);
    }
    if (typeof partial.debugOverlay === 'boolean') {
      this.settings.debugOverlay = partial.debugOverlay;
    }
  }

  public resize(): void {
    if (!this.renderer || !this.camera) return;
    const w = Math.max(1, window.innerWidth);
    const h = Math.max(1, window.innerHeight);
    const cfg = GRAPHICS_PRESETS[this.settings.preset];
    const baseDpr = Math.min(window.devicePixelRatio || 1, cfg.maxPixelRatio);
    this.renderer.setPixelRatio(Math.max(0.6, baseDpr * this.resScale));
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
  }

  public startMission(): void {
    this.audio.unlock();
    this.resetMissionState(true);
    this.mode = 'playing';
  }

  public pause(): void {
    if (this.mode === 'playing') this.mode = 'paused';
  }

  public resume(): void {
    if (this.mode === 'paused') this.mode = 'playing';
  }

  public restartMission(): void {
    this.audio.unlock();
    this.resetMissionState(true);
    this.mode = 'playing';
  }

  private resetMissionState(announce: boolean): void {
    this.stage = 1;
    this.activeCrewIdx = 0;
    this.elapsedSec = 0;
    this.kills = 0;
    this.lootCollected = 0;
    this.lootTotal = 0;
    this.hackProgress = 0;
    this.hackCompleted = false;
    this.drillPlanted = false;
    this.drillProgress = 0;
    this.drillJammed = false;
    this.drillWave = 0;
    this.stage3WaveSpawned = false;
    this.stage4WaveSpawned = false;
    this.vaultDoorAngle = 0;
    this.shutterY = 5.4;
    this.garageDoorY = 1.8;
    this.world.vaultDoorPivot.rotation.y = 0;
    this.world.vaultDoorCollider.active = true;
    this.world.garageDoorMesh.position.y = 1.8;
    this.world.garageDoorCollider.active = true;
    this.world.lockdownShutter.position.y = 5.4;
    this.world.drillMesh.visible = false;
    this.world.terminalBeacon.visible = true;
    this.autoHackActive = false;

    for (const ln of this.world.lootNodes) {
      ln.collected = false;
      ln.mesh.visible = true;
    }

    this.inVan = false;
    this.vanX = -27;
    this.vanZ = -21;
    this.vanYaw = 0;
    this.vanSpeed = 0;
    this.vanHp = 100;
    this.world.vanGroup.position.set(this.vanX, 0, this.vanZ);
    this.world.vanGroup.rotation.y = this.vanYaw;

    this.pulseTimer = 0;
    this.armorAuraTimer = 0;
    this.armorBonusPool = 0;
    this.hitMarkerAlpha = 0;
    this.damageFlash = 0;
    this.alarmIntensity = 0.25;
    this.currentRecoilPitch = 0;
    this.shakeIntensity = 0;
    this.switchAnimT = 1;

    // Reset crew formation in Grand Marble Lobby facing -Z north
    const spawns: [number, number][] = [
      [0, 15.6],
      [-2.8, 13.8],
      [2.8, 13.8],
    ];
    this.crew.forEach((c, i) => {
      const spec = CREW_SPECS[i];
      c.x = spawns[i][0];
      c.z = spawns[i][1];
      c.y = 0;
      c.vx = 0;
      c.vz = 0;
      c.yaw = Math.PI;
      c.hp = spec.maxHp;
      c.maxHp = spec.maxHp;
      c.mag = spec.weapon.magSize;
      c.reserve = spec.weapon.maxReserve;
      c.reloadTimer = 0;
      c.fireTimer = 0;
      c.skillCd = 0;
      c.crouchBlend = 0;
      c.recoilKick = 0;
      c.recoveringTimer = 0;
      c.rig.root.visible = true;
      c.rig.root.position.set(c.x, 0, c.z);
      c.rig.root.rotation.y = c.yaw;
      if (c.rig.armorHalo) c.rig.armorHalo.visible = false;
    });

    this.camYaw = 0; // looking along -Z north
    this.camPitch = 0.08;

    // Clear police & pickups & FX pool
    for (const p of this.policePool) {
      p.active = false;
      p.rig.root.visible = false;
      if (p.rig.pulseBox) p.rig.pulseBox.visible = false;
    }
    for (const pk of this.pickups) {
      pk.active = false;
      pk.mesh.visible = false;
    }
    this.pool.clearAll();

    // Stage 1 initial security guards in Lobby / Security Corridor
    this.spawnPolice(-4.2, -1.5, false);
    this.spawnPolice(4.5, 1.5, false);
    this.spawnPolice(-9.0, -7.2, false);
    this.spawnPolice(9.0, -8.5, false);

    if (announce) {
      this.onRadio({
        speaker: 'PROFESSOR',
        text: 'We are inside the Royal Mint. Clear the lobby and hack the Security Control Room to lock the doors.',
        duration: 5.5,
      });
    }
    this.pushHud(true);
  }

  private spawnPolice(x: number, z: number, heavy: boolean): PoliceEntity | null {
    const slot = this.policePool.find((p) => !p.active && p.isHeavy === heavy) ??
      this.policePool.find((p) => !p.active);
    if (!slot) return null;
    slot.active = true;
    slot.x = x;
    slot.z = z;
    slot.vx = 0;
    slot.vz = 0;
    slot.yaw = 0;
    slot.maxHp = slot.isHeavy ? 210 : 88;
    slot.hp = slot.maxHp;
    slot.state = 'advance';
    slot.stateTimer = 0.5 + Math.random() * 1.2;
    slot.fireTimer = 0.8 + Math.random() * 0.7;
    slot.burstLeft = 0;
    slot.flashTimer = 0;
    slot.rig.root.position.set(x, 0, z);
    slot.rig.root.visible = true;
    if (slot.rig.pulseBox) slot.rig.pulseBox.visible = this.pulseTimer > 0;
    return slot;
  }

  private spawnPickup(x: number, z: number, kind: 'health' | 'ammo'): void {
    const slot = this.pickups.find((p) => !p.active && p.kind === kind) ??
      this.pickups.find((p) => !p.active);
    if (!slot) return;
    slot.active = true;
    slot.x = x;
    slot.z = z;
    slot.life = 28;
    slot.mesh.position.set(x, 0.35, z);
    slot.mesh.visible = true;
  }

  public switchCrew(targetIdx: number): void {
    if (this.mode !== 'playing' || this.inVan) return;
    if (targetIdx < 0 || targetIdx >= this.crew.length || targetIdx === this.activeCrewIdx) return;
    this.audio.unlock();
    this.switchFromPos.copy(this.camPos);
    this.switchFromLook.copy(this.camLook);
    this.activeCrewIdx = targetIdx;
    this.switchAnimT = 0;
    this.autoHackActive = false;
    // Align look smoothly toward target crew facing
    const c = this.crew[targetIdx];
    this.camYaw = normalizeAngle(c.yaw + Math.PI);
    this.audio.playSwitch();
    this.onRadio({
      speaker: CREW_SPECS[targetIdx].codeName,
      text: targetIdx === 0 ? 'Taking point — cameras & systems locked.' :
        targetIdx === 1 ? 'Heavy firepower online. Stand back!' :
        'On my mark. Hold your line!',
      duration: 2.2,
    });
  }

  public triggerReload(): void {
    if (this.mode !== 'playing' || this.inVan) return;
    const c = this.crew[this.activeCrewIdx];
    const w = CREW_SPECS[c.id].weapon;
    if (c.reloadTimer > 0 || c.mag >= w.magSize || c.reserve <= 0) return;
    c.reloadTimer = w.reloadTime;
    this.audio.playReload();
  }

  public triggerSkill(): void {
    if (this.mode !== 'playing' || this.inVan) return;
    this.audio.unlock();
    const c = this.crew[this.activeCrewIdx];
    const spec = CREW_SPECS[c.id];
    if (c.skillCd > 0) return;
    c.skillCd = spec.skillCooldown;

    if (c.id === 0) {
      // Professor: PULSE highlighting police through walls
      this.pulseTimer = 7.0;
      this.audio.playSkill('pulse');
      for (const p of this.policePool) {
        if (p.active && p.rig.pulseBox) p.rig.pulseBox.visible = true;
      }
      this.onRadio({ speaker: 'PROFESSOR', text: 'Thermal pulse active — hostiles tagged through walls.', duration: 3.0 });
    } else if (c.id === 1) {
      // Palermo: Explosive Breach Charge thrown forward along camera look
      const fwdX = -Math.sin(this.camYaw);
      const fwdZ = -Math.cos(this.camYaw);
      const hit = raycastColliders(c.x, 1.3, c.z, fwdX, 0, fwdZ, 7.5, this.world.colliders);
      const ex = c.x + fwdX * Math.max(2.0, hit.dist - 0.6);
      const ez = c.z + fwdZ * Math.max(2.0, hit.dist - 0.6);
      this.pool.spawnExplosion(ex, 0.2, ez);
      this.audio.playSkill('breach');
      this.shakeIntensity = Math.max(this.shakeIntensity, 0.55);
      for (const p of this.policePool) {
        if (!p.active) continue;
        const dSq = distSq2D(ex, ez, p.x, p.z);
        if (dSq < 6.8 * 6.8) {
          const dmg = 165 * (1 - Math.sqrt(dSq) / 8.0);
          this.damagePolice(p, dmg, true);
        }
      }
      this.onRadio({ speaker: 'PALERMO', text: 'Breach charge out! Boom!', duration: 2.2 });
    } else {
      // Berlin: Armor Aura & squad vitality boost
      this.armorAuraTimer = 8.5;
      this.armorBonusPool = 55;
      for (const mate of this.crew) {
        mate.hp = Math.min(mate.maxHp, mate.hp + mate.maxHp * 0.35);
        mate.recoveringTimer = 0;
        if (mate.rig.armorHalo) mate.rig.armorHalo.visible = true;
      }
      this.audio.playSkill('armor');
      this.onRadio({ speaker: 'BERLIN', text: 'Armor boost engaged — stay fearless!', duration: 2.6 });
    }
  }

  public triggerContextAction(): void {
    if (this.mode !== 'playing') return;
    this.audio.unlock();
    if (this.inVan) {
      this.exitVan();
      return;
    }
    if (!this.contextActionId) return;

    if (this.contextActionId === 'hack') {
      this.autoHackActive = true;
    } else if (this.contextActionId === 'plantDrill') {
      this.drillPlanted = true;
      this.drillJammed = false;
      this.world.drillMesh.visible = true;
      this.world.drillLampMat.color.setHex(0x22c55e);
      this.drillWave = 1;
      this.spawnWave(1);
      this.alarmIntensity = 0.85;
      this.audio.playHackComplete();
      this.onRadio({
        speaker: 'PALERMO',
        text: 'Thermal drill is biting steel! Police wave incoming — hold the corridor!',
        duration: 4.5,
      });
    } else if (this.contextActionId === 'restartDrill') {
      this.drillJammed = false;
      this.world.drillLampMat.color.setHex(0x22c55e);
      this.audio.playHackComplete();
      this.onRadio({ speaker: 'PROFESSOR', text: 'Thermal drill back online!', duration: 2.2 });
    } else if (this.contextActionId === 'loot' && this.contextLootId >= 0) {
      this.collectLoot(this.contextLootId);
    } else if (this.contextActionId === 'enterVan') {
      this.enterVan();
    }
  }

  public exitVan(): void {
    if (!this.inVan) return;
    this.inVan = false;
    this.vanSpeed = 0;
    const active = this.crew[this.activeCrewIdx];
    active.x = this.vanX - Math.cos(this.vanYaw) * 2.5;
    active.z = this.vanZ + Math.sin(this.vanYaw) * 2.5;
    this.crew.forEach((c) => {
      c.rig.root.visible = true;
    });
    this.audio.playSwitch();
  }

  private enterVan(): void {
    this.inVan = true;
    this.crew.forEach((c) => {
      c.rig.root.visible = false;
    });
    this.audio.playSwitch();
    this.onRadio({
      speaker: 'BERLIN',
      text: 'Everyone in! Floor it straight through the exit tunnel!',
      duration: 3.5,
    });
  }

  private collectLoot(id: number): void {
    const node = this.world.lootNodes.find((l) => l.id === id);
    if (!node || node.collected) return;
    node.collected = true;
    node.mesh.visible = false;
    this.lootCollected++;
    this.lootTotal += node.value;
    this.audio.playLootPickup();
    this.pool.spawnSparks(node.x, node.y + 0.3, node.z, 10, 4);

    if (this.lootCollected === 3 && !this.stage3WaveSpawned) {
      this.stage3WaveSpawned = true;
      this.spawnPolice(-2, -16, false);
      this.spawnPolice(2, -15, false);
      this.spawnPolice(0, -13, false);
      this.onRadio({ speaker: 'PALERMO', text: 'Halfway loaded — cops pushing the vault door!', duration: 3.0 });
    }

    if (this.lootCollected >= this.world.lootNodes.length && this.stage === 3) {
      this.stage = 4;
      this.world.garageDoorCollider.active = false;
      this.pool.spawnExplosion(-14.2, 1.4, -29);
      this.audio.playExplosion();
      if (!this.stage4WaveSpawned) {
        this.stage4WaveSpawned = true;
        this.spawnPolice(-22, -14, false);
        this.spawnPolice(-31, -6, false);
        this.spawnPolice(-25, 2, false);
        this.spawnPolice(-29, 12, false);
        this.spawnPolice(-24, 19, false);
      }
      this.onRadio({
        speaker: 'PROFESSOR',
        text: 'All gold secured! Escape blast door is open — reach the black van in the underground garage!',
        duration: 5.0,
      });
    }
  }

  private spawnWave(wave: 1 | 2): void {
    if (wave === 1) {
      this.spawnPolice(-2.5, 4, false);
      this.spawnPolice(2.5, 5, false);
      this.spawnPolice(-10, -2, false);
      this.spawnPolice(10, -2, false);
      this.spawnPolice(0, 12, false);
    } else {
      this.spawnPolice(-3, 2, true); // heavy shield officer!
      this.spawnPolice(3.5, 3, false);
      this.spawnPolice(-11, -9, false);
      this.spawnPolice(11, -9, false);
      this.spawnPolice(-1, 10, false);
      this.spawnPolice(2, 13, false);
    }
  }

  private startLoop(): void {
    this.lastFrameMs = performance.now();
    const tick = (now: number) => {
      if (this.disposed) return;
      this.rafId = requestAnimationFrame(tick);

      const rawDtMs = now - this.lastFrameMs;
      this.lastFrameMs = now;
      const dt = clamp(rawDtMs / 1000, 0.001, 0.05);

      this.trackPerformance(rawDtMs, now);
      this.animTime += dt;

      if (this.mode === 'title') {
        this.updateTitleCamera();
        this.updateAmbientVisuals(dt);
      } else if (this.mode === 'playing') {
        this.stepGameplay(dt);
      }

      this.renderer.render(this.scene, this.camera);

      if (now - this.lastHudPush > 48) {
        this.lastHudPush = now;
        this.pushHud(false);
      }
    };
    this.rafId = requestAnimationFrame(tick);
  }

  private trackPerformance(rawDtMs: number, now: number): void {
    this.fpsAccumTime += rawDtMs;
    this.fpsFrames++;
    if (this.fpsAccumTime >= 500) {
      this.currentFps = Math.round((this.fpsFrames * 1000) / this.fpsAccumTime);
      this.fpsAccumTime = 0;
      this.fpsFrames = 0;
    }

    if (this.mode !== 'playing') return;
    this.frameTimes.push(rawDtMs);
    if (this.frameTimes.length > 24) this.frameTimes.shift();
    if (this.frameTimes.length >= 20 && now - this.lastResAdjust > 1200) {
      const avg = this.frameTimes.reduce((a, b) => a + b, 0) / this.frameTimes.length;
      let nextScale = this.resScale;
      if (avg > 22 && this.resScale > 0.75) {
        nextScale = Math.max(0.75, +(this.resScale - 0.05).toFixed(2));
      } else if (avg < 15.2 && this.resScale < 1.0) {
        nextScale = Math.min(1.0, +(this.resScale + 0.05).toFixed(2));
      }
      if (nextScale !== this.resScale) {
        this.resScale = nextScale;
        this.lastResAdjust = now;
        this.resize();
      }
    }
  }

  private updateTitleCamera(): void {
    const t = this.animTime * 0.22;
    this.camera.position.set(Math.sin(t) * 10.5, 4.1 + Math.sin(t * 1.4) * 0.35, 11.5 + Math.cos(t) * 4.5);
    this.camera.lookAt(0, 1.5, -10);
  }

  private stepGameplay(dt: number): void {
    const input = this.inputRef();
    this.elapsedSec += dt;

    this.pulseTimer = Math.max(0, this.pulseTimer - dt);
    this.armorAuraTimer = Math.max(0, this.armorAuraTimer - dt);
    this.hitMarkerAlpha = Math.max(0, this.hitMarkerAlpha - dt * 4.2);
    this.damageFlash = Math.max(0, this.damageFlash - dt * 2.8);
    this.shakeIntensity = Math.max(0, this.shakeIntensity - dt * 2.4);

    if (this.armorAuraTimer <= 0) {
      this.armorBonusPool = 0;
      for (const c of this.crew) {
        if (c.rig.armorHalo) c.rig.armorHalo.visible = false;
      }
    }
    if (this.pulseTimer <= 0) {
      for (const p of this.policePool) {
        if (p.rig.pulseBox) p.rig.pulseBox.visible = false;
      }
    }

    // Look input processing
    const sensMult = this.settings.sensitivity * (input.ads && !this.inVan ? 0.58 : 1.0);
    if (!this.inVan) {
      this.camYaw = normalizeAngle(this.camYaw - input.lookDeltaX * 0.0052 * sensMult);
      this.camPitch = clamp(this.camPitch + input.lookDeltaY * 0.0042 * sensMult, -0.45, 0.55);
      input.lookDeltaX = 0;
      input.lookDeltaY = 0;
      this.currentRecoilPitch = damp(this.currentRecoilPitch, 0, 11, dt);
    } else {
      input.lookDeltaX = 0;
      input.lookDeltaY = 0;
    }

    if (input.actionHeld && !this.actionEdgePrev) {
      this.triggerContextAction();
    }
    this.actionEdgePrev = input.actionHeld;

    if (this.inVan) {
      this.stepGetawayVan(dt, input);
    } else {
      this.stepActivePlayer(dt, input);
      this.stepCompanions(dt);
    }

    this.stepPoliceAI(dt);
    this.stepPickups(dt);
    this.stepMissionProgression(dt);
    this.stepDoorsAndWorld(dt);
    this.updateAmbientVisuals(dt);
    this.pool.update(dt);
    this.updateCamera(dt, input.ads);

    this.audio.updateLoops(
      this.inVan,
      Math.abs(this.vanSpeed),
      this.drillPlanted && !this.drillJammed && this.stage === 2,
      this.drillJammed,
      this.alarmIntensity
    );
  }

  private stepActivePlayer(dt: number, input: InputState): void {
    const c = this.crew[this.activeCrewIdx];
    const spec = CREW_SPECS[c.id];
    const w = spec.weapon;

    c.skillCd = Math.max(0, c.skillCd - dt);
    c.fireTimer = Math.max(0, c.fireTimer - dt);
    c.recoilKick = damp(c.recoilKick, 0, 14, dt);

    if (c.reloadTimer > 0) {
      c.reloadTimer -= dt;
      if (c.reloadTimer <= 0) {
        const take = Math.min(w.magSize - c.mag, c.reserve);
        c.mag += take;
        c.reserve -= take;
      }
    }

    // Move basis from camYaw (forward = -sin(yaw), -cos(yaw))
    const fwdX = -Math.sin(this.camYaw);
    const fwdZ = -Math.cos(this.camYaw);
    const rightX = Math.cos(this.camYaw);
    const rightZ = -Math.sin(this.camYaw);

    let mx = rightX * input.moveX + fwdX * input.moveY;
    let mz = rightZ * input.moveX + fwdZ * input.moveY;
    const len = Math.sqrt(mx * mx + mz * mz);
    if (len > 1) {
      mx /= len;
      mz /= len;
    }

    const sprinting = input.sprint && !input.ads && !input.crouch && len > 0.45 && !input.firing;
    const baseSpeed = input.crouch
      ? spec.moveSpeed * 0.6
      : sprinting
        ? spec.sprintSpeed
        : input.ads
          ? spec.moveSpeed * 0.72
          : spec.moveSpeed;

    c.vx = damp(c.vx, mx * baseSpeed, 14, dt);
    c.vz = damp(c.vz, mz * baseSpeed, 14, dt);

    this.tmpCircle.x = c.x + c.vx * dt;
    this.tmpCircle.z = c.z + c.vz * dt;
    resolveCircleCollisions(this.tmpCircle, 0.42, this.world.colliders);
    c.x = this.tmpCircle.x;
    c.z = this.tmpCircle.z;

    // Face camera aim direction while aiming/firing, else follow movement
    if (input.firing || input.ads || len < 0.12) {
      const targetYaw = Math.atan2(fwdX, fwdZ);
      c.yaw = dampAngle(c.yaw, targetYaw, 18, dt);
    } else {
      const moveYaw = Math.atan2(mx, mz);
      c.yaw = dampAngle(c.yaw, moveYaw, 12, dt);
    }

    c.crouchBlend = damp(c.crouchBlend, input.crouch ? 1 : 0, 12, dt);
    this.animateRig(c.rig, Math.hypot(c.vx, c.vz), c.crouchBlend, c.recoilKick, dt, c);
    c.rig.root.position.set(c.x, 0, c.z);
    c.rig.root.rotation.y = c.yaw;

    // Auto soft aim-assist while firing
    if (this.settings.aimAssist && (input.firing || input.ads)) {
      this.applySoftAimAssist(dt);
    }

    // Firing
    const fireRateMult = this.armorAuraTimer > 0 ? 1.25 : 1.0;
    if (input.firing && c.reloadTimer <= 0 && c.fireTimer <= 0) {
      if (c.mag > 0) {
        c.mag--;
        c.fireTimer = 1 / (w.fireRate * fireRateMult);
        c.recoilKick = 0.25;
        this.currentRecoilPitch = clamp(this.currentRecoilPitch + w.recoilPitch, 0, 0.16);
        this.shakeIntensity = Math.max(this.shakeIntensity, w.id === 'shotgun' ? 0.24 : 0.06);
        this.firePlayerWeapon(c, w, input.ads);
        if (c.mag === 0 && c.reserve > 0) {
          c.reloadTimer = w.reloadTime;
          this.audio.playReload();
        }
      } else if (c.reserve > 0) {
        c.reloadTimer = w.reloadTime;
        this.audio.playReload();
      }
    }
  }

  private applySoftAimAssist(dt: number): void {
    const camDirX = -Math.sin(this.camYaw);
    const camDirZ = -Math.cos(this.camYaw);
    let bestDot = 0.94; // ~20 deg cone
    let bestAngle = 0;
    let found = false;
    const player = this.crew[this.activeCrewIdx];

    for (const p of this.policePool) {
      if (!p.active) continue;
      const dx = p.x - player.x;
      const dz = p.z - player.z;
      const dist = Math.hypot(dx, dz);
      if (dist > 34 || dist < 1.2) continue;
      const dot = (dx / dist) * camDirX + (dz / dist) * camDirZ;
      if (dot > bestDot && hasLineOfSight(player.x, 1.4, player.z, p.x, 1.2, p.z, this.world.colliders)) {
        bestDot = dot;
        bestAngle = Math.atan2(-dx, -dz);
        found = true;
      }
    }
    if (found) {
      this.camYaw = dampAngle(this.camYaw, bestAngle, 5.2, dt);
    }
  }

  private firePlayerWeapon(c: CrewEntity, w: (typeof CREW_SPECS)[number]['weapon'], ads: boolean): void {
    c.rig.gunMuzzle.getWorldPosition(this.tmpMuzzle);
    this.audio.playShot(w.id, 0.95);
    this.pool.spawnFlash(this.tmpMuzzle.x, this.tmpMuzzle.y, this.tmpMuzzle.z, w.id === 'shotgun' ? 1.3 : 0.72);
    const rx = Math.cos(this.camYaw);
    const rz = -Math.sin(this.camYaw);
    this.pool.spawnCasing(this.tmpMuzzle.x, this.tmpMuzzle.y, this.tmpMuzzle.z, rx, rz);

    // Compute camera center ray world target
    const pitch = -(this.camPitch - this.currentRecoilPitch);
    const cosP = Math.cos(pitch);
    const dirX = -Math.sin(this.camYaw) * cosP;
    const dirY = Math.sin(pitch);
    const dirZ = -Math.cos(this.camYaw) * cosP;

    const spread = ads ? w.adsSpreadRad : w.spreadRad;
    const camWall = raycastColliders(
      this.camera.position.x,
      this.camera.position.y,
      this.camera.position.z,
      dirX,
      dirY,
      dirZ,
      w.range,
      this.world.colliders
    );
    const aimX = this.camera.position.x + dirX * camWall.dist;
    const aimY = this.camera.position.y + dirY * camWall.dist;
    const aimZ = this.camera.position.z + dirZ * camWall.dist;

    for (let pel = 0; pel < w.pellets; pel++) {
      let sx = aimX - this.tmpMuzzle.x;
      let sy = aimY - this.tmpMuzzle.y;
      let sz = aimZ - this.tmpMuzzle.z;
      const sl = Math.max(0.01, Math.hypot(sx, sy, sz));
      sx = sx / sl + (Math.random() - 0.5) * spread * 2;
      sy = sy / sl + (Math.random() - 0.5) * spread * 1.4;
      sz = sz / sl + (Math.random() - 0.5) * spread * 2;
      const nl = Math.hypot(sx, sy, sz);
      sx /= nl;
      sy /= nl;
      sz /= nl;

      const wallHit = raycastColliders(
        this.tmpMuzzle.x,
        this.tmpMuzzle.y,
        this.tmpMuzzle.z,
        sx,
        sy,
        sz,
        w.range,
        this.world.colliders
      );

      let bestT = wallHit.dist;
      let hitPolice: PoliceEntity | null = null;
      let hitShield = false;

      for (const p of this.policePool) {
        if (!p.active) continue;
        // Ray vs cylinder approximation around police actor (radius 0.55, height 0..1.9)
        const ox = p.x - this.tmpMuzzle.x;
        const oz = p.z - this.tmpMuzzle.z;
        const proj = ox * sx + oz * sz;
        if (proj < 0 || proj > bestT) continue;
        const py = this.tmpMuzzle.y + sy * proj;
        if (py < 0.05 || py > 1.95) continue;
        const perpSq = (ox - sx * proj) ** 2 + (oz - sz * proj) ** 2;
        if (perpSq < 0.56 * 0.56) {
          bestT = proj;
          hitPolice = p;
          if (p.isHeavy) {
            const toAttackerX = -sx;
            const toAttackerZ = -sz;
            const pfX = Math.sin(p.yaw);
            const pfZ = Math.cos(p.yaw);
            hitShield = toAttackerX * pfX + toAttackerZ * pfZ > 0.35;
          }
        }
      }

      const endX = this.tmpMuzzle.x + sx * bestT;
      const endY = this.tmpMuzzle.y + sy * bestT;
      const endZ = this.tmpMuzzle.z + sz * bestT;
      this.pool.spawnTracer(this.tmpMuzzle.x, this.tmpMuzzle.y, this.tmpMuzzle.z, endX, endY, endZ, false);

      if (hitPolice) {
        const dmg = hitShield ? w.damage * 0.42 : w.damage * (pyBonus(endY));
        this.damagePolice(hitPolice, dmg, false);
        this.hitMarkerAlpha = 1.0;
        this.audio.playHitMarker();
        this.pool.spawnSparks(endX, endY, endZ, hitShield ? 5 : 2, hitShield ? 6 : 3);
      } else if (wallHit.hit) {
        this.pool.spawnSparks(endX, endY, endZ, 3, 4, wallHit.nx, wallHit.nz);
      }
    }
  }

  private damagePolice(p: PoliceEntity, dmg: number, explosive: boolean): void {
    p.hp -= dmg;
    p.flashTimer = 0.09;
    if (p.hp <= 0) {
      p.active = false;
      p.rig.root.visible = false;
      if (p.rig.pulseBox) p.rig.pulseBox.visible = false;
      this.kills++;
      this.pool.spawnSmoke(p.x, 0.8, p.z, explosive ? 6 : 3, 1.3);
      // Drop health or ammo pickups
      if (Math.random() < 0.48) {
        this.spawnPickup(p.x, p.z, Math.random() < 0.55 ? 'health' : 'ammo');
      }
    }
  }

  private stepCompanions(dt: number): void {
    const leader = this.crew[this.activeCrewIdx];
    let slotIdx = 0;

    for (let i = 0; i < this.crew.length; i++) {
      if (i === this.activeCrewIdx) continue;
      const c = this.crew[i];
      const spec = CREW_SPECS[c.id];
      c.skillCd = Math.max(0, c.skillCd - dt);
      c.recoilKick = damp(c.recoilKick, 0, 12, dt);

      // Slow auto-recovery when out of active focus
      if (c.hp < c.maxHp) {
        c.hp = Math.min(c.maxHp, c.hp + dt * 2.2);
      }

      const side = slotIdx === 0 ? -2.9 : 2.9;
      slotIdx++;
      const lRightX = Math.cos(this.camYaw);
      const lRightZ = -Math.sin(this.camYaw);
      const lBackX = Math.sin(this.camYaw);
      const lBackZ = Math.cos(this.camYaw);
      const formX = leader.x + lRightX * side + lBackX * 0.25;
      const formZ = leader.z + lRightZ * side + lBackZ * 0.25;

      const dx = formX - c.x;
      const dz = formZ - c.z;
      const dist = Math.hypot(dx, dz);

      if (dist > 1.2) {
        const sp = dist > 9 ? spec.sprintSpeed * 1.1 : spec.moveSpeed * 0.92;
        c.vx = damp(c.vx, (dx / dist) * sp, 10, dt);
        c.vz = damp(c.vz, (dz / dist) * sp, 10, dt);
      } else {
        c.vx = damp(c.vx, 0, 10, dt);
        c.vz = damp(c.vz, 0, 10, dt);
      }

      // Teleport safety if companion gets separated far behind vault door
      if (dist > 26) {
        c.x = leader.x + lBackX * 1.8;
        c.z = leader.z + lBackZ * 1.8;
      } else {
        this.tmpCircle.x = c.x + c.vx * dt;
        this.tmpCircle.z = c.z + c.vz * dt;
        resolveCircleCollisions(this.tmpCircle, 0.4, this.world.colliders);
        c.x = this.tmpCircle.x;
        c.z = this.tmpCircle.z;
      }

      // Companion target acquisition & covering fire
      let target: PoliceEntity | null = null;
      let bestDistSq = 22 * 22;
      for (const p of this.policePool) {
        if (!p.active) continue;
        const dSq = distSq2D(c.x, c.z, p.x, p.z);
        if (dSq < bestDistSq && hasLineOfSight(c.x, 1.35, c.z, p.x, 1.2, p.z, this.world.colliders)) {
          bestDistSq = dSq;
          target = p;
        }
      }

      if (target) {
        c.yaw = dampAngle(c.yaw, Math.atan2(target.x - c.x, target.z - c.z), 12, dt);
        c.aiShootTimer -= dt;
        if (c.aiShootTimer <= 0) {
          c.aiShootTimer = c.id === 1 ? 1.15 : c.id === 2 ? 0.45 : 0.72;
          c.recoilKick = 0.16;
          c.rig.gunMuzzle.getWorldPosition(this.tmpMuzzle);
          this.pool.spawnFlash(this.tmpMuzzle.x, this.tmpMuzzle.y, this.tmpMuzzle.z, 0.55);
          this.pool.spawnTracer(
            this.tmpMuzzle.x,
            this.tmpMuzzle.y,
            this.tmpMuzzle.z,
            target.x,
            1.15,
            target.z,
            false
          );
          this.damagePolice(target, c.id === 1 ? 26 : 12, false);
          this.audio.playShot(spec.weapon.id, 0.25);
        }
      } else if (Math.hypot(c.vx, c.vz) > 0.3) {
        c.yaw = dampAngle(c.yaw, Math.atan2(c.vx, c.vz), 10, dt);
      }

      c.crouchBlend = damp(c.crouchBlend, target ? 0.55 : 0, 8, dt);
      this.animateRig(c.rig, Math.hypot(c.vx, c.vz), c.crouchBlend, c.recoilKick, dt, c);
      c.rig.root.position.set(c.x, 0, c.z);
      c.rig.root.rotation.y = c.yaw;
    }
  }

  private stepPoliceAI(dt: number): void {
    const targetRef = this.inVan
      ? { x: this.vanX, z: this.vanZ }
      : this.crew[this.activeCrewIdx];

    for (const p of this.policePool) {
      if (!p.active) continue;
      p.stateTimer -= dt;
      p.fireTimer -= dt;
      p.flashTimer = Math.max(0, p.flashTimer - dt);

      const dx = targetRef.x - p.x;
      const dz = targetRef.z - p.z;
      const dist = Math.hypot(dx, dz);
      const canSee = dist < 29 && hasLineOfSight(p.x, 1.35, p.z, targetRef.x, 1.2, targetRef.z, this.world.colliders);

      if (p.stateTimer <= 0) {
        if (this.stage === 2 && this.drillPlanted && !this.drillJammed && Math.random() < 0.28) {
          p.targetX = this.world.drillAnchorPos.x + (Math.random() - 0.5) * 2.5;
          p.targetZ = this.world.drillAnchorPos.z + 2.5;
          p.state = 'advance';
          p.stateTimer = 3.2;
        } else if (canSee && dist > 6.5 && Math.random() < 0.55) {
          p.state = 'shoot';
          p.stateTimer = 1.6 + Math.random() * 1.1;
        } else {
          // Pick flank / cover offset
          const ang = Math.atan2(dz, dx) + (Math.random() < 0.5 ? 1.15 : -1.15);
          p.targetX = targetRef.x - Math.cos(ang) * (7 + Math.random() * 5);
          p.targetZ = targetRef.z - Math.sin(ang) * (7 + Math.random() * 5);
          p.state = dist > 11 ? 'advance' : 'flank';
          p.stateTimer = 2.0 + Math.random() * 1.5;
        }
      }

      let moveX = 0;
      let moveZ = 0;
      const spd = p.isHeavy ? 2.5 : 3.45;
      if (p.state === 'advance' && dist > 5.5) {
        moveX = dx / dist;
        moveZ = dz / dist;
      } else if (p.state === 'flank') {
        const fx = p.targetX - p.x;
        const fz = p.targetZ - p.z;
        const fl = Math.hypot(fx, fz);
        if (fl > 0.8) {
          moveX = fx / fl;
          moveZ = fz / fl;
        }
      }

      p.vx = damp(p.vx, moveX * spd, 8, dt);
      p.vz = damp(p.vz, moveZ * spd, 8, dt);
      this.tmpCircle.x = p.x + p.vx * dt;
      this.tmpCircle.z = p.z + p.vz * dt;
      resolveCircleCollisions(this.tmpCircle, 0.44, this.world.colliders);
      p.x = this.tmpCircle.x;
      p.z = this.tmpCircle.z;

      // Police jam thermal drill if they reach right beside it
      if (
        this.stage === 2 &&
        this.drillPlanted &&
        !this.drillJammed &&
        distSq2D(p.x, p.z, this.world.drillAnchorPos.x, this.world.drillAnchorPos.z) < 3.6 * 3.6
      ) {
        this.drillJammed = true;
        this.world.drillLampMat.color.setHex(0xff2b2b);
        this.onRadio({ speaker: 'PROFESSOR', text: 'Drill jammed! Clear the officer and restart it!', duration: 3.2 });
      }

      if (canSee) {
        p.yaw = dampAngle(p.yaw, Math.atan2(dx, dz), 9, dt);
        if (p.fireTimer <= 0) {
          p.fireTimer = p.isHeavy ? 1.55 : 1.05 + Math.random() * 0.65;
          p.rig.gunMuzzle.getWorldPosition(this.tmpMuzzle);
          this.pool.spawnFlash(this.tmpMuzzle.x, this.tmpMuzzle.y, this.tmpMuzzle.z, 0.6, 0x93c5fd);
          const spread = 0.085;
          const sx = dx / Math.max(0.1, dist) + (Math.random() - 0.5) * spread;
          const sz = dz / Math.max(0.1, dist) + (Math.random() - 0.5) * spread;
          this.pool.spawnTracer(
            this.tmpMuzzle.x,
            this.tmpMuzzle.y,
            this.tmpMuzzle.z,
            targetRef.x + sx * 2,
            1.15,
            targetRef.z + sz * 2,
            true
          );
          this.audio.playShot('enemy', Math.max(0.15, 0.55 - dist * 0.015));

          // Balanced hit chance so combat is exciting & fair
          const hitProb = p.isHeavy ? 0.36 : 0.38;
          if (Math.random() < hitProb) {
            if (this.inVan) {
              this.vanHp = Math.max(0, this.vanHp - 3.2);
              this.damageFlash = Math.min(1, this.damageFlash + 0.35);
              if (this.vanHp <= 0) {
                this.triggerEnd(false);
              }
            } else {
              this.damagePlayer(p.isHeavy ? 10 : 7.5);
            }
          }
        }
      } else if (Math.hypot(p.vx, p.vz) > 0.3) {
        p.yaw = dampAngle(p.yaw, Math.atan2(p.vx, p.vz), 8, dt);
      }

      this.animateRig(p.rig, Math.hypot(p.vx, p.vz), p.state === 'shoot' ? 0.2 : 0, 0, dt);
      p.rig.root.position.set(p.x, 0, p.z);
      p.rig.root.rotation.y = p.yaw;
    }
  }

  private damagePlayer(rawDmg: number): void {
    const c = this.crew[this.activeCrewIdx];
    const spec = CREW_SPECS[c.id];
    const auraMult = this.armorAuraTimer > 0 ? 0.6 : 1.0;
    let dmg = rawDmg * spec.damageTakenMult * auraMult;
    if (this.armorBonusPool > 0) {
      const absorbed = Math.min(this.armorBonusPool, dmg * 0.65);
      this.armorBonusPool -= absorbed;
      dmg -= absorbed;
    }
    c.hp = Math.max(0, c.hp - dmg);
    this.damageFlash = Math.min(1, this.damageFlash + 0.55);
    this.shakeIntensity = Math.max(this.shakeIntensity, 0.14);

    if (c.hp <= 0) {
      this.triggerEnd(false);
    }
  }

  private stepGetawayVan(dt: number, input: InputState): void {
    const accel = input.gas ? 16.5 : input.brake ? -14 : 0;
    if (accel !== 0) {
      this.vanSpeed += accel * dt;
    } else {
      this.vanSpeed *= Math.exp(-3.4 * dt);
    }
    this.vanSpeed = clamp(this.vanSpeed, -8.5, 21.5);

    const steer = (input.steerLeft ? 1 : 0) - (input.steerRight ? 1 : 0);
    if (Math.abs(this.vanSpeed) > 0.35) {
      const dirSign = this.vanSpeed >= 0 ? 1 : -1;
      this.vanYaw = normalizeAngle(this.vanYaw + steer * 2.15 * dirSign * Math.min(1, Math.abs(this.vanSpeed) / 7) * dt);
    }

    const fx = Math.sin(this.vanYaw);
    const fz = Math.cos(this.vanYaw);
    const prevX = this.vanX;
    const prevZ = this.vanZ;
    this.tmpCircle.x = this.vanX + fx * this.vanSpeed * dt;
    this.tmpCircle.z = this.vanZ + fz * this.vanSpeed * dt;
    const hit = resolveCircleCollisions(this.tmpCircle, 1.55, this.world.colliders);
    this.vanX = this.tmpCircle.x;
    this.vanZ = this.tmpCircle.z;
    if (hit) {
      this.vanSpeed *= 0.62;
      this.shakeIntensity = Math.max(this.shakeIntensity, 0.14);
    }

    // Roadkill knockback on police inside garage/tunnel!
    if (Math.abs(this.vanSpeed) > 4) {
      for (const p of this.policePool) {
        if (!p.active) continue;
        if (distSq2D(this.vanX, this.vanZ, p.x, p.z) < 2.35 * 2.35) {
          this.damagePolice(p, 220, true);
          this.shakeIntensity = Math.max(this.shakeIntensity, 0.28);
        }
      }
    }

    this.world.vanGroup.position.set(this.vanX, 0, this.vanZ);
    this.world.vanGroup.rotation.y = this.vanYaw;

    const travel = Math.hypot(this.vanX - prevX, this.vanZ - prevZ) * (this.vanSpeed >= 0 ? 1 : -1);
    for (const w of this.world.vanWheels) {
      w.rotation.x += travel / 0.46;
    }

    // Escape Victory check!
    if (this.stage === 4 && this.vanZ >= this.world.exitZoneZ && this.vanX > -34 && this.vanX < -20) {
      this.triggerEnd(true);
    }
  }

  private stepPickups(dt: number): void {
    const c = this.crew[this.activeCrewIdx];
    for (const pk of this.pickups) {
      if (!pk.active) continue;
      pk.life -= dt;
      pk.mesh.rotation.y += dt * 2.4;
      pk.mesh.position.y = 0.34 + Math.sin(this.animTime * 4 + pk.x) * 0.08;
      if (pk.life <= 0) {
        pk.active = false;
        pk.mesh.visible = false;
        continue;
      }
      if (!this.inVan && distSq2D(c.x, c.z, pk.x, pk.z) < 1.85 * 1.85) {
        if (pk.kind === 'health') {
          c.hp = Math.min(c.maxHp, c.hp + 38);
        } else {
          const w = CREW_SPECS[c.id].weapon;
          c.reserve = Math.min(w.maxReserve, c.reserve + Math.round(w.magSize * 1.5));
        }
        this.audio.playLootPickup();
        pk.active = false;
        pk.mesh.visible = false;
      }
    }
  }

  private stepMissionProgression(dt: number): void {
    const c = this.crew[this.activeCrewIdx];
    const spec = CREW_SPECS[c.id];
    this.contextActionId = '';
    this.contextLabel = '';
    this.contextProgress = 0;
    this.contextLootId = -1;

    if (this.stage === 1) {
      const distSq = distSq2D(c.x, c.z, this.world.terminalPos.x, this.world.terminalPos.z);
      if (distSq < 3.4 * 3.4) {
        this.contextActionId = 'hack';
        this.contextLabel = this.autoHackActive ? 'HACKING...' : 'HACK TERMINAL';
        this.contextProgress = clamp(this.hackProgress, 0, 1);
        if (this.autoHackActive) {
          this.hackProgress += (dt / 4.2) * spec.hackSpeedMult;
          if (this.hackProgress >= 1) {
            this.hackProgress = 1;
            this.hackCompleted = true;
            this.autoHackActive = false;
            this.stage = 2;
            this.world.terminalBeacon.visible = false;
            this.alarmIntensity = 0.65;
            this.audio.playHackComplete();
            this.onRadio({
              speaker: 'PROFESSOR',
              text: 'Security lockdown active! Front shutters sealed. Plant the thermal drill on the Main Vault door.',
              duration: 4.8,
            });
          }
        }
      } else {
        this.autoHackActive = false;
      }
    } else if (this.stage === 2) {
      const dSq = distSq2D(c.x, c.z, this.world.drillAnchorPos.x, this.world.drillAnchorPos.z);
      if (!this.drillPlanted && dSq < 3.6 * 3.6) {
        this.contextActionId = 'plantDrill';
        this.contextLabel = 'PLANT THERMAL DRILL';
      } else if (this.drillPlanted && this.drillJammed && dSq < 3.6 * 3.6) {
        this.contextActionId = 'restartDrill';
        this.contextLabel = 'RESTART DRILL';
      }

      if (this.drillPlanted && !this.drillJammed) {
        const boost = dSq < 5.0 * 5.0 ? spec.drillSpeedMult : 1.0;
        this.drillProgress += (dt / 34) * boost;
        // Sizzling thermal sparks
        if (Math.random() < 0.55) {
          this.pool.spawnSparks(0, 1.25, -17.45, 2, 4.5, 0, 1);
        }
        if (this.drillProgress >= 0.48 && this.drillWave === 1) {
          this.drillWave = 2;
          this.spawnWave(2);
          this.onRadio({
            speaker: 'BERLIN',
            text: 'Wave 2 breaching with riot shields! Flank them or use Palermo’s breach charge!',
            duration: 4.2,
          });
        }
        if (this.drillProgress >= 1) {
          this.drillProgress = 1;
          this.stage = 3;
          this.world.drillMesh.visible = false;
          this.world.vaultDoorCollider.active = false;
          this.pool.spawnExplosion(0, 1.5, -17.6);
          this.audio.playExplosion();
          this.shakeIntensity = 0.6;
          this.onRadio({
            speaker: 'PALERMO',
            text: 'Steel vault breached! Grab all 6 gold bars & cash stacks inside!',
            duration: 4.5,
          });
        }
      }
    } else if (this.stage === 3) {
      let nearestId = -1;
      let nearestSq = 3.2 * 3.2;
      for (const ln of this.world.lootNodes) {
        if (ln.collected) continue;
        const dSq = distSq2D(c.x, c.z, ln.x, ln.z);
        // Auto-pickup when walking very close for crisp mobile flow
        if (dSq < 1.95 * 1.95) {
          this.collectLoot(ln.id);
          continue;
        }
        if (dSq < nearestSq) {
          nearestSq = dSq;
          nearestId = ln.id;
        }
      }
      if (nearestId >= 0) {
        this.contextActionId = 'loot';
        this.contextLootId = nearestId;
        this.contextLabel = 'GRAB LOOT';
      }
    } else if (this.stage === 4 && !this.inVan) {
      if (distSq2D(c.x, c.z, this.vanX, this.vanZ) < 4.8 * 4.8) {
        this.contextActionId = 'enterVan';
        this.contextLabel = 'ENTER GETAWAY VAN';
      }
    }
  }

  private stepDoorsAndWorld(dt: number): void {
    // Slam down lockdown shutter after hack
    if (this.hackCompleted) {
      this.shutterY = damp(this.shutterY, 1.9, 5.5, dt);
      this.world.lockdownShutter.position.y = this.shutterY;
    }
    // Swing Main Vault Door wide open when Stage >= 3
    if (this.stage >= 3) {
      this.vaultDoorAngle = damp(this.vaultDoorAngle, 1.82, 2.5, dt);
      this.world.vaultDoorPivot.rotation.y = this.vaultDoorAngle;
    }
    // Slide Garage escape blast door upward in Stage 4
    if (this.stage >= 4) {
      this.garageDoorY = damp(this.garageDoorY, 5.2, 4.0, dt);
      this.world.garageDoorMesh.position.y = this.garageDoorY;
    }
  }

  private updateAmbientVisuals(dt: number): void {
    const pulse = 0.5 + 0.5 * Math.sin(this.animTime * (this.alarmIntensity > 0.5 ? 7.5 : 3.2));
    for (const mat of this.world.alarmBarMats) {
      mat.color.setRGB(0.25 + pulse * 0.75, 0.04, 0.04);
    }
    if (this.world.alarmPointLights[0]?.visible) {
      this.world.alarmPointLights[0].intensity = 1.6 + pulse * 4.5 * this.alarmIntensity;
    }
    if (this.world.alarmPointLights[1]?.visible) {
      this.world.alarmPointLights[1].intensity =
        this.stage >= 3 ? 6.5 : 2.2 + 0.5 * Math.sin(this.animTime * 4.5);
    }

    // Police cruiser red/blue strobe bars
    const rb = Math.floor(this.animTime * 8) % 2 === 0;
    for (const cr of this.world.cruiserLights) {
      cr.red.visible = rb;
      cr.blue.visible = !rb;
    }

    // Subtle beacon pulse on terminal & loot rings
    if (this.world.terminalBeacon.visible) {
      const s = 1 + Math.sin(this.animTime * 5) * 0.14;
      this.world.terminalBeacon.scale.setScalar(s);
    }
    for (const ln of this.world.lootNodes) {
      if (ln.collected) continue;
      const ring = ln.mesh.getObjectByName('lootRing');
      if (ring) {
        ring.scale.setScalar(1 + Math.sin(this.animTime * 4.5 + ln.id) * 0.1);
      }
    }
    if (this.stage === 4) {
      this.world.exitBeacon.position.y = 2.2 + Math.sin(this.animTime * 3) * 0.08;
    }

    // Rotate van wheels slowly idle glow not needed; just clamp delta
    void dt;
  }

  private animateRig(
    rig: CharacterRig,
    speed: number,
    crouch: number,
    recoil: number,
    dt: number,
    crewState?: CrewEntity
  ): void {
    const moving = speed > 0.25;
    if (moving) {
      const freq = 6 + speed * 1.45;
      if (crewState) crewState.walkPhase += dt * freq;
      const ph = crewState ? crewState.walkPhase : this.animTime * freq;
      const swing = Math.sin(ph) * Math.min(0.65, speed * 0.095);
      rig.leftLeg.rotation.x = swing;
      rig.rightLeg.rotation.x = -swing;
    } else {
      rig.leftLeg.rotation.x = damp(rig.leftLeg.rotation.x, 0, 12, dt);
      rig.rightLeg.rotation.x = damp(rig.rightLeg.rotation.x, 0, 12, dt);
    }

    rig.bodyGroup.position.y = -crouch * 0.28;
    rig.rightArm.rotation.x = -1.15 - recoil * 0.9;
  }

  private updateCamera(dt: number, ads: boolean): void {
    const desiredFov = this.inVan ? 68 + Math.min(10, Math.abs(this.vanSpeed) * 0.45) : ads ? 46 : 62;
    this.camera.fov = damp(this.camera.fov, desiredFov, 10, dt);
    this.camera.updateProjectionMatrix();

    if (this.inVan) {
      const backX = -Math.sin(this.vanYaw);
      const backZ = -Math.cos(this.vanYaw);
      this.tmpVecA.set(this.vanX + backX * 9.0, 4.1, this.vanZ + backZ * 9.0);
      this.tmpVecB.set(this.vanX - backX * 5.0, 1.4, this.vanZ - backZ * 5.0);
      this.camPos.lerp(this.tmpVecA, 1 - Math.exp(-8 * dt));
      this.camLook.lerp(this.tmpVecB, 1 - Math.exp(-10 * dt));
    } else {
      const c = this.crew[this.activeCrewIdx];
      const backX = Math.sin(this.camYaw);
      const backZ = Math.cos(this.camYaw);
      const rightX = Math.cos(this.camYaw);
      const rightZ = -Math.sin(this.camYaw);

      const shoulder = ads ? 0.56 : 0.78;
      const targetDist = ads ? 2.15 : 4.35;
      const headY = 1.72 - c.crouchBlend * 0.34;
      const pitch = this.camPitch - this.currentRecoilPitch;

      const pivotX = c.x + rightX * shoulder;
      const pivotZ = c.z + rightZ * shoulder;
      const idealDirX = backX * Math.cos(pitch);
      const idealDirY = Math.sin(pitch) * 0.85 + 0.16;
      const idealDirZ = backZ * Math.cos(pitch);

      // Spring-arm camera collision prevents clipping inside walls!
      const rayLen = Math.hypot(idealDirX, idealDirY, idealDirZ);
      const rx = idealDirX / rayLen;
      const ry = idealDirY / rayLen;
      const rz = idealDirZ / rayLen;
      const wall = raycastColliders(pivotX, headY, pivotZ, rx, ry, rz, targetDist, this.world.colliders);
      const safeDist = Math.max(0.85, wall.hit ? wall.dist - 0.35 : targetDist);

      this.tmpVecA.set(pivotX + rx * safeDist, clamp(headY + ry * safeDist, 0.7, 4.9), pivotZ + rz * safeDist);
      this.tmpVecB.set(pivotX - backX * 14, headY - Math.sin(pitch) * 9, pivotZ - backZ * 14);

      if (this.switchAnimT < 1) {
        // GTA-style elevated smooth switch arc!
        this.switchAnimT = Math.min(1, this.switchAnimT + dt / 0.44);
        const e = 1 - Math.pow(1 - this.switchAnimT, 3);
        const arc = Math.sin(this.switchAnimT * Math.PI) * 2.4;
        this.camPos.lerpVectors(this.switchFromPos, this.tmpVecA, e);
        this.camPos.y += arc;
        this.camLook.lerpVectors(this.switchFromLook, this.tmpVecB, e);
      } else {
        this.camPos.lerp(this.tmpVecA, 1 - Math.exp(-18 * dt));
        this.camLook.lerp(this.tmpVecB, 1 - Math.exp(-22 * dt));
      }
    }

    const sx = (Math.random() - 0.5) * this.shakeIntensity * 0.45;
    const sy = (Math.random() - 0.5) * this.shakeIntensity * 0.35;
    this.camera.position.set(this.camPos.x + sx, this.camPos.y + sy, this.camPos.z);
    this.camera.lookAt(this.camLook);
  }

  private getObjectiveInfo(): { text: string; wpX: number; wpY: number; wpZ: number; wpLabel: string } {
    if (this.stage === 1) {
      return {
        text: 'Hack the Security Control Room terminal',
        wpX: this.world.terminalPos.x,
        wpY: 1.9,
        wpZ: this.world.terminalPos.z,
        wpLabel: 'TERMINAL',
      };
    }
    if (this.stage === 2) {
      return {
        text: !this.drillPlanted
          ? 'Plant the Thermal Drill on the Main Vault Door'
          : this.drillJammed
            ? 'RESTART the jammed Thermal Drill!'
            : 'Defend the Thermal Drill against police waves',
        wpX: this.world.drillAnchorPos.x,
        wpY: 2.0,
        wpZ: this.world.drillAnchorPos.z,
        wpLabel: this.drillJammed ? 'JAMMED!' : 'VAULT DRILL',
      };
    }
    if (this.stage === 3) {
      const next = this.world.lootNodes.find((l) => !l.collected);
      return {
        text: `Bag the Gold & Cash (${this.lootCollected}/${this.world.lootNodes.length})`,
        wpX: next ? next.x : -14,
        wpY: 1.7,
        wpZ: next ? next.z : -29,
        wpLabel: next ? (next.kind === 'gold' ? 'GOLD' : 'CASH') : 'ESCAPE',
      };
    }
    if (!this.inVan) {
      return {
        text: 'Reach the Getaway Van in the Underground Garage',
        wpX: this.vanX,
        wpY: 2.6,
        wpZ: this.vanZ,
        wpLabel: 'VAN',
      };
    }
    return {
      text: 'Drive through the Exit Tunnel!',
      wpX: -27,
      wpY: 2.6,
      wpZ: 40,
      wpLabel: 'EXIT',
    };
  }

  private triggerEnd(victory: boolean): void {
    if (this.mode === 'victory' || this.mode === 'busted') return;
    this.mode = victory ? 'victory' : 'busted';
    this.audio.playEndChord(victory);
    this.pushHud(true);
  }

  private pushHud(force: boolean): void {
    if (!force && this.mode === 'boot') return;
    const c = this.crew[this.activeCrewIdx];
    const spec = CREW_SPECS[c.id];
    const obj = this.getObjectiveInfo();

    // Project 3D objective waypoint to screen space
    this.tmpProj.set(obj.wpX, obj.wpY, obj.wpZ).project(this.camera);
    const inFront = this.tmpProj.z < 1;
    let sx = (this.tmpProj.x * 0.5 + 0.5) * window.innerWidth;
    let sy = (-this.tmpProj.y * 0.5 + 0.5) * window.innerHeight;
    if (!inFront) {
      sx = window.innerWidth - sx;
      sy = window.innerHeight - 60;
    }
    const clamped =
      sx < 40 || sx > window.innerWidth - 40 || sy < 72 || sy > window.innerHeight - 70 || !inFront;
    sx = clamp(sx, 48, window.innerWidth - 48);
    sy = clamp(sy, 76, window.innerHeight - 76);

    const refX = this.inVan ? this.vanX : c.x;
    const refZ = this.inVan ? this.vanZ : c.z;
    const distM = Math.round(Math.hypot(obj.wpX - refX, obj.wpZ - refZ));

    const minimapEntities: MinimapEntity[] = [];
    for (let i = 0; i < this.crew.length; i++) {
      const m = this.crew[i];
      minimapEntities.push({
        x: m.x,
        z: m.z,
        kind: i === this.activeCrewIdx ? 'player' : 'crew',
        yaw: this.inVan ? this.vanYaw : m.yaw,
      });
    }
    for (const p of this.policePool) {
      if (!p.active) continue;
      minimapEntities.push({ x: p.x, z: p.z, kind: 'police', highlighted: this.pulseTimer > 0 });
    }
    if (this.stage === 3) {
      for (const ln of this.world.lootNodes) {
        if (!ln.collected) minimapEntities.push({ x: ln.x, z: ln.z, kind: 'loot' });
      }
    }
    minimapEntities.push({ x: this.vanX, z: this.vanZ, kind: 'van' });
    minimapEntities.push({ x: obj.wpX, z: obj.wpZ, kind: 'objective' });

    const snap: HudSnapshot = {
      mode: this.mode,
      stage: this.stage,
      objectiveText: obj.text,
      waveText: this.stage === 2 && this.drillPlanted ? `WAVE ${this.drillWave}/2` : '',
      lootTotal: this.lootTotal,
      lootCollected: this.lootCollected,
      lootNeeded: this.world.lootNodes.length,
      drillActive: this.stage === 2 && this.drillPlanted,
      drillProgress: clamp(this.drillProgress, 0, 1),
      drillJammed: this.drillJammed,
      activeCrewIdx: this.activeCrewIdx,
      crewHpPct: [
        Math.round((this.crew[0].hp / this.crew[0].maxHp) * 100),
        Math.round((this.crew[1].hp / this.crew[1].maxHp) * 100),
        Math.round((this.crew[2].hp / this.crew[2].maxHp) * 100),
      ],
      crewArmorPct: Math.round((this.armorBonusPool / 55) * 100),
      weaponName: spec.weapon.name,
      ammoMag: c.mag,
      ammoReserve: c.reserve,
      reloading: c.reloadTimer > 0,
      crouching: this.inputRef().crouch,
      ads: this.inputRef().ads,
      skillLabel: spec.skillName,
      skillCooldownPct: clamp(c.skillCd / spec.skillCooldown, 0, 1),
      skillCooldownSec: Math.ceil(c.skillCd),
      inVan: this.inVan,
      vanSpeedKmh: Math.round(Math.abs(this.vanSpeed) * 4.2),
      vanHpPct: Math.round(this.vanHp),
      contextLabel: this.contextLabel,
      contextProgress: this.contextProgress,
      fps: this.currentFps,
      resScale: this.resScale,
      preset: this.settings.preset,
      elapsedSec: this.elapsedSec,
      kills: this.kills,
      hitMarkerAlpha: this.hitMarkerAlpha,
      damageFlash: this.damageFlash,
      pulseActive: this.pulseTimer > 0,
      armorAuraActive: this.armorAuraTimer > 0,
      waypoint: {
        visible: this.mode === 'playing',
        screenX: sx,
        screenY: sy,
        distanceM: distM,
        label: obj.wpLabel,
        clamped,
      },
      minimapEntities,
      playerX: refX,
      playerZ: refZ,
      playerYaw: this.inVan ? this.vanYaw + Math.PI : this.camYaw,
      drawCalls: this.renderer.info.render.calls,
      triangles: this.renderer.info.render.triangles,
    };

    this.onHudUpdate(snap);
  }

  private exposeDebugHook(): void {
    (window as unknown as Record<string, unknown>).__heistDebug = () => {
      const c = this.crew[this.activeCrewIdx];
      return {
        mode: this.mode,
        stage: this.stage,
        activeCrewIdx: this.activeCrewIdx,
        crewName: CREW_SPECS[this.activeCrewIdx].codeName,
        x: +c.x.toFixed(2),
        z: +c.z.toFixed(2),
        hp: Math.round(c.hp),
        mag: c.mag,
        reserve: c.reserve,
        enemiesAlive: this.policePool.filter((p) => p.active).length,
        kills: this.kills,
        fps: this.currentFps,
        preset: this.settings.preset,
        resScale: this.resScale,
        webgl: this.webglInfo,
        drawCalls: this.renderer.info.render.calls,
      };
    };
  }

  public dispose(): void {
    this.disposed = true;
    cancelAnimationFrame(this.rafId);
    this.pool?.dispose();
    this.world?.dispose();
    this.geos?.dispose();
    this.mats?.dispose();
    this.audio.dispose();
    this.renderer?.dispose();
  }
}

function pyBonus(y: number): number {
  return y > 1.5 ? 1.45 : 1.0;
}
