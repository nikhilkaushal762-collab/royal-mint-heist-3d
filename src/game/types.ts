export type GraphicsPreset = 'low' | 'balanced' | 'high';

export type GameMode = 'boot' | 'title' | 'playing' | 'paused' | 'victory' | 'busted';

export type MissionStage = 1 | 2 | 3 | 4;

export interface PresetConfig {
  id: GraphicsPreset;
  maxPixelRatio: number;
  shadows: boolean;
  shadowMapSize: number;
  softShadows: boolean;
  antialias: boolean;
  conesEnabled: boolean;
  maxSparks: number;
  maxAlarmLights: number;
}

export const GRAPHICS_PRESETS: Record<GraphicsPreset, PresetConfig> = {
  low: {
    id: 'low',
    maxPixelRatio: 0.9,
    shadows: false,
    shadowMapSize: 512,
    softShadows: false,
    antialias: false,
    conesEnabled: false,
    maxSparks: 32,
    maxAlarmLights: 0,
  },
  balanced: {
    id: 'balanced',
    maxPixelRatio: 1.25,
    shadows: true,
    shadowMapSize: 1024,
    softShadows: false,
    antialias: true,
    conesEnabled: true,
    maxSparks: 72,
    maxAlarmLights: 2,
  },
  high: {
    id: 'high',
    maxPixelRatio: 1.5,
    shadows: true,
    shadowMapSize: 1024,
    softShadows: true,
    antialias: true,
    conesEnabled: true,
    maxSparks: 96,
    maxAlarmLights: 2,
  },
};

export interface WeaponSpec {
  id: 'pistol' | 'shotgun' | 'rifle';
  name: string;
  magSize: number;
  maxReserve: number;
  fireRate: number; // shots per second
  reloadTime: number; // seconds
  damage: number;
  pellets: number;
  spreadRad: number;
  adsSpreadRad: number;
  recoilPitch: number;
  range: number;
  speed: number;
  tracerColor: number;
  suppressed?: boolean;
}

export interface CrewSpec {
  id: number;
  codeName: string;
  role: string;
  maxHp: number;
  moveSpeed: number;
  sprintSpeed: number;
  damageTakenMult: number;
  hackSpeedMult: number;
  drillSpeedMult: number;
  skillName: string;
  skillCooldown: number;
  accentColor: number;
  weapon: WeaponSpec;
}

export const CREW_SPECS: CrewSpec[] = [
  {
    id: 0,
    codeName: 'PROFESSOR',
    role: 'Tactician',
    maxHp: 115,
    moveSpeed: 5.5,
    sprintSpeed: 8.1,
    damageTakenMult: 1.0,
    hackSpeedMult: 1.65,
    drillSpeedMult: 1.5,
    skillName: 'PULSE',
    skillCooldown: 12,
    accentColor: 0x38bdf8,
    weapon: {
      id: 'pistol',
      name: 'SUPPRESSED PISTOL',
      magSize: 15,
      maxReserve: 105,
      fireRate: 5.4,
      reloadTime: 1.2,
      damage: 34,
      pellets: 1,
      spreadRad: 0.018,
      adsSpreadRad: 0.005,
      recoilPitch: 0.011,
      range: 46,
      speed: 85,
      tracerColor: 0xffe4a1,
      suppressed: true,
    },
  },
  {
    id: 1,
    codeName: 'PALERMO',
    role: 'Breacher',
    maxHp: 165,
    moveSpeed: 4.9,
    sprintSpeed: 7.2,
    damageTakenMult: 0.65,
    hackSpeedMult: 0.9,
    drillSpeedMult: 1.15,
    skillName: 'BREACH',
    skillCooldown: 16,
    accentColor: 0xf97316,
    weapon: {
      id: 'shotgun',
      name: 'BREACHER SHOTGUN',
      magSize: 8,
      maxReserve: 48,
      fireRate: 1.35,
      reloadTime: 1.75,
      damage: 20,
      pellets: 6,
      spreadRad: 0.085,
      adsSpreadRad: 0.048,
      recoilPitch: 0.036,
      range: 24,
      speed: 70,
      tracerColor: 0xffa657,
    },
  },
  {
    id: 2,
    codeName: 'BERLIN',
    role: 'Assault',
    maxHp: 130,
    moveSpeed: 5.25,
    sprintSpeed: 7.8,
    damageTakenMult: 0.85,
    hackSpeedMult: 1.0,
    drillSpeedMult: 1.0,
    skillName: 'ARMOR',
    skillCooldown: 18,
    accentColor: 0xfacc15,
    weapon: {
      id: 'rifle',
      name: 'ASSAULT RIFLE',
      magSize: 30,
      maxReserve: 150,
      fireRate: 8.6,
      reloadTime: 1.5,
      damage: 24,
      pellets: 1,
      spreadRad: 0.025,
      adsSpreadRad: 0.008,
      recoilPitch: 0.014,
      range: 52,
      speed: 92,
      tracerColor: 0xffdf7e,
    },
  },
];

export interface AABB {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  minY?: number;
  maxY?: number;
  blocksBullets?: boolean;
  blocksMove?: boolean;
  active: boolean;
  tag?: string;
}

export interface CoverNode {
  x: number;
  z: number;
  normalX: number;
  normalZ: number;
  zone: 'lobby' | 'security' | 'vault' | 'garage';
}

export interface MinimapEntity {
  x: number;
  z: number;
  kind: 'player' | 'crew' | 'police' | 'loot' | 'objective' | 'van' | 'pickup';
  yaw?: number;
  highlighted?: boolean;
}

export interface HudSnapshot {
  mode: GameMode;
  stage: MissionStage;
  objectiveText: string;
  waveText: string;
  lootTotal: number;
  lootCollected: number;
  lootNeeded: number;
  drillActive: boolean;
  drillProgress: number;
  drillJammed: boolean;
  activeCrewIdx: number;
  crewHpPct: [number, number, number];
  crewArmorPct: number;
  weaponName: string;
  ammoMag: number;
  ammoReserve: number;
  reloading: boolean;
  crouching: boolean;
  ads: boolean;
  skillLabel: string;
  skillCooldownPct: number;
  skillCooldownSec: number;
  inVan: boolean;
  vanSpeedKmh: number;
  vanHpPct: number;
  contextLabel: string;
  contextProgress: number;
  fps: number;
  resScale: number;
  preset: GraphicsPreset;
  elapsedSec: number;
  kills: number;
  hitMarkerAlpha: number;
  damageFlash: number;
  pulseActive: boolean;
  armorAuraActive: boolean;
  waypoint: {
    visible: boolean;
    screenX: number;
    screenY: number;
    distanceM: number;
    label: string;
    clamped: boolean;
  };
  minimapEntities: MinimapEntity[];
  playerX: number;
  playerZ: number;
  playerYaw: number;
  drawCalls: number;
  triangles: number;
}

export interface RadioMessage {
  speaker: string;
  text: string;
  duration: number;
}

export interface SettingsState {
  sensitivity: number;
  aimAssist: boolean;
  preset: GraphicsPreset;
  sfxEnabled: boolean;
  debugOverlay: boolean;
}

export interface InputState {
  moveX: number; // -1..1
  moveY: number; // -1..1 (forward positive)
  sprint: boolean;
  lookDeltaX: number;
  lookDeltaY: number;
  firing: boolean;
  ads: boolean;
  crouch: boolean;
  actionHeld: boolean;
  steerLeft: boolean;
  steerRight: boolean;
  gas: boolean;
  brake: boolean;
}

export type BootLogger = (stepIndex: number, totalSteps: number, label: string, detail?: string) => void;
