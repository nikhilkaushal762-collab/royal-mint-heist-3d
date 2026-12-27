import type { GraphicsPreset, HudSnapshot, InputState, RadioMessage } from '../game/types';
import { formatMoney, formatTime } from '../game/math';
import type { HeistGameEngine } from '../game/engine';

function makePortraitSvg(idx: number): string {
  const accent = idx === 0 ? '#38bdf8' : idx === 1 ? '#f97316' : '#facc15';
  const glasses =
    idx === 0
      ? `<rect x="7" y="12.5" width="7.5" height="4" rx="1" fill="none" stroke="#111" stroke-width="1.4"/><rect x="17.5" y="12.5" width="7.5" height="4" rx="1" fill="none" stroke="#111" stroke-width="1.4"/><line x1="14.5" y1="14.2" x2="17.5" y2="14.2" stroke="#111" stroke-width="1.2"/>`
      : '';
  return `<svg viewBox="0 0 32 32" width="24" height="24" aria-hidden="true">
    <rect width="32" height="32" rx="6" fill="#2a0f14"/>
    <path d="M5 32c1-5 5-7 11-7s10 2 11 7z" fill="#d62828"/>
    <rect x="12" y="25" width="8" height="2" rx="1" fill="${accent}"/>
    <path d="M16 4c5.5 0 8.5 4.2 8.5 11.2 0 7.3-3.6 12-8.5 12s-8.5-4.7-8.5-12C7.5 8.2 10.5 4 16 4z" fill="#f3e8d5"/>
    <path d="M10.5 11.5c2-1.4 3.8-1 5 .2M21.5 11.5c-2-1.4-3.8-1-5 .2" stroke="#1b1b20" stroke-width="1.4" fill="none" stroke-linecap="round"/>
    <ellipse cx="12.2" cy="14.6" rx="1.9" ry="1.1" fill="#17171b"/>
    <ellipse cx="19.8" cy="14.6" rx="1.9" ry="1.1" fill="#17171b"/>
    ${glasses}
    <path d="M9.5 19.6c2.6.8 4.4-1.6 6.5-.5 2.1-1.1 3.9 1.3 6.5.5" stroke="#18181c" stroke-width="1.6" fill="none" stroke-linecap="round"/>
    <path d="M13 22.8c1.7 1 4.3 1 6 0" stroke="#991b22" stroke-width="1.2" fill="none" stroke-linecap="round"/>
  </svg>`;
}

export class HudController {
  public readonly input: InputState = {
    moveX: 0,
    moveY: 0,
    sprint: false,
    lookDeltaX: 0,
    lookDeltaY: 0,
    firing: false,
    ads: false,
    crouch: false,
    actionHeld: false,
    steerLeft: false,
    steerRight: false,
    gas: false,
    brake: false,
  };

  private engine: HeistGameEngine;
  private radioTimer = 0;
  private radioHideHandle: number | null = null;

  // Multi-touch state
  private joyPtrId: number | null = null;
  private joyOriginX = 0;
  private joyOriginY = 0;
  private lookPtrId: number | null = null;
  private lookLastX = 0;
  private lookLastY = 0;

  // Desktop keyboard state
  private keys = new Set<string>();
  private keyMapDirty = false;

  // Cached DOM refs
  private elTitle = document.getElementById('title-screen')!;
  private elHud = document.getElementById('hud')!;
  private elPause = document.getElementById('pause-menu')!;
  private elEnd = document.getElementById('end-screen')!;
  private elDebug = document.getElementById('debug-overlay')!;
  private elDebugPerf = document.getElementById('debug-perf')!;
  private elFps = document.getElementById('fps-chip')!;
  private elStage = document.getElementById('obj-stage-badge')!;
  private elLoot = document.getElementById('obj-loot')!;
  private elWave = document.getElementById('obj-wave')!;
  private elObjText = document.getElementById('obj-text')!;
  private elDrillWrap = document.getElementById('drill-bar-wrap')!;
  private elDrillFill = document.getElementById('drill-bar-fill')!;
  private elDrillLabel = document.getElementById('drill-bar-label')!;
  private elWeapon = document.getElementById('weapon-name')!;
  private elAmmo = document.getElementById('ammo-display')!;
  private elStance = document.getElementById('stance-tag')!;
  private elSkillBtn = document.getElementById('btn-skill')!;
  private elSkillLabel = document.getElementById('skill-label')!;
  private elSkillCd = document.getElementById('skill-cd')!;
  private elContextBtn = document.getElementById('btn-context')!;
  private elContextLabel = document.getElementById('btn-context-label')!;
  private elContextProg = document.getElementById('btn-context-progress')!;
  private elCombat = document.getElementById('combat-controls')!;
  private elDrive = document.getElementById('drive-controls')!;
  private elVanSpeed = document.getElementById('van-speed')!;
  private elVanHp = document.getElementById('van-hp')!;
  private elCrosshair = document.getElementById('crosshair')!;
  private elHitmarker = document.getElementById('hitmarker')!;
  private elWp = document.getElementById('waypoint-indicator')!;
  private elWpLabel = document.getElementById('waypoint-label')!;
  private elWpDist = document.getElementById('waypoint-dist')!;
  private elVigDmg = document.getElementById('vignette-damage')!;
  private elVigPulse = document.getElementById('vignette-pulse')!;
  private elVigArmor = document.getElementById('vignette-armor')!;
  private elRadio = document.getElementById('radio-banner')!;
  private elRadioSpeaker = document.getElementById('radio-speaker')!;
  private elRadioText = document.getElementById('radio-text')!;
  private elJoyBase = document.getElementById('joystick-base')!;
  private elJoyKnob = document.getElementById('joystick-knob')!;
  private elJoySprint = document.getElementById('joystick-sprint-ring')!;
  private elMinimap = document.getElementById('minimap-canvas') as HTMLCanvasElement;
  private minimapCtx = this.elMinimap.getContext('2d')!;
  private crewBtns = [0, 1, 2].map((i) => document.getElementById(`crew-btn-${i}`)!);
  private crewHpFills = [0, 1, 2].map((i) => document.getElementById(`crew-hp-${i}`)!);

  constructor(engine: HeistGameEngine) {
    this.engine = engine;
    this.populateAvatars();
    this.bindAntiZoomGuards();
    this.bindUiButtons();
    this.bindTouchZones();
    this.bindKeyboardAndMouse();
  }

  private populateAvatars(): void {
    document.querySelectorAll<HTMLElement>('.crew-avatar').forEach((el) => {
      const idx = Number(el.dataset.avatar ?? '0');
      el.innerHTML = makePortraitSvg(idx);
    });
  }

  private bindAntiZoomGuards(): void {
    document.addEventListener('contextmenu', (e) => e.preventDefault());
    document.addEventListener(
      'touchmove',
      (e) => {
        if (e.touches.length > 1) e.preventDefault();
      },
      { passive: false }
    );
    document.addEventListener('gesturestart', (e) => e.preventDefault());
    document.addEventListener('dblclick', (e) => e.preventDefault());
  }

  private bindUiButtons(): void {
    const deployBtn = document.getElementById('btn-deploy')!;
    deployBtn.addEventListener('click', () => {
      this.engine.audio.unlock();
      // Request fullscreen cleanly on mobile Chrome/WebView if supported
      try {
        if (!document.fullscreenElement && document.documentElement.requestFullscreen) {
          void document.documentElement.requestFullscreen().catch(() => {});
        }
      } catch {
        // ignore
      }
      this.elTitle.classList.add('hidden');
      this.elHud.classList.remove('hidden');
      this.engine.startMission();
    });

    // Title preset selector
    document.querySelectorAll<HTMLButtonElement>('[data-title-preset]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const p = btn.dataset.titlePreset as GraphicsPreset;
        this.syncPresetButtons(p);
        this.engine.updateSettings({ preset: p });
      });
    });

    // Crew switcher cards
    this.crewBtns.forEach((btn, idx) => {
      btn.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        e.stopPropagation();
        this.engine.switchCrew(idx);
      });
    });

    // Top bar icons
    const muteBtn = document.getElementById('btn-mute')!;
    muteBtn.addEventListener('click', () => {
      const next = !this.engine.getSettings().sfxEnabled;
      this.engine.updateSettings({ sfxEnabled: next });
      muteBtn.textContent = next ? 'SFX' : 'OFF';
      this.syncToggle(document.getElementById('opt-sfx')!, next);
    });

    document.getElementById('btn-pause')!.addEventListener('click', () => {
      this.engine.pause();
      this.elPause.classList.remove('hidden');
    });

    // Pause Menu controls
    document.getElementById('btn-resume')!.addEventListener('click', () => {
      this.elPause.classList.add('hidden');
      this.engine.resume();
    });
    document.getElementById('btn-restart-pause')!.addEventListener('click', () => {
      this.elPause.classList.add('hidden');
      this.elEnd.classList.add('hidden');
      this.engine.restartMission();
    });
    document.getElementById('btn-play-again')!.addEventListener('click', () => {
      this.elEnd.classList.add('hidden');
      this.engine.restartMission();
    });

    const sensInput = document.getElementById('opt-sens') as HTMLInputElement;
    const sensVal = document.getElementById('opt-sens-val')!;
    sensInput.addEventListener('input', () => {
      const v = parseFloat(sensInput.value);
      sensVal.textContent = v.toFixed(2);
      this.engine.updateSettings({ sensitivity: v });
    });

    document.querySelectorAll<HTMLButtonElement>('[data-preset]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const p = btn.dataset.preset as GraphicsPreset;
        this.syncPresetButtons(p);
        this.engine.updateSettings({ preset: p });
      });
    });

    const aimBtn = document.getElementById('opt-aim-assist')!;
    aimBtn.addEventListener('click', () => {
      const next = !this.engine.getSettings().aimAssist;
      this.engine.updateSettings({ aimAssist: next });
      this.syncToggle(aimBtn, next);
    });

    const sfxBtn = document.getElementById('opt-sfx')!;
    sfxBtn.addEventListener('click', () => {
      const next = !this.engine.getSettings().sfxEnabled;
      this.engine.updateSettings({ sfxEnabled: next });
      this.syncToggle(sfxBtn, next);
      muteBtn.textContent = next ? 'SFX' : 'OFF';
    });

    const dbgBtn = document.getElementById('opt-debug')!;
    dbgBtn.addEventListener('click', () => {
      const next = !this.engine.getSettings().debugOverlay;
      this.engine.updateSettings({ debugOverlay: next });
      this.syncToggle(dbgBtn, next);
      this.elDebug.classList.toggle('hidden', !next);
    });

    // Combat touch buttons
    const bindHold = (id: string, onDown: () => void, onUp: () => void) => {
      const el = document.getElementById(id)!;
      el.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        e.stopPropagation();
        this.engine.audio.unlock();
        el.classList.add('active');
        onDown();
      });
      const release = (e: Event) => {
        e.preventDefault();
        el.classList.remove('active');
        onUp();
      };
      el.addEventListener('pointerup', release);
      el.addEventListener('pointercancel', release);
      el.addEventListener('pointerleave', release);
    };

    bindHold(
      'btn-fire',
      () => {
        this.input.firing = true;
      },
      () => {
        this.input.firing = false;
      }
    );

    const adsBtn = document.getElementById('btn-ads')!;
    adsBtn.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      e.stopPropagation();
      this.input.ads = !this.input.ads;
      adsBtn.classList.toggle('active', this.input.ads);
    });

    const crouchBtn = document.getElementById('btn-crouch')!;
    crouchBtn.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      e.stopPropagation();
      this.input.crouch = !this.input.crouch;
      crouchBtn.classList.toggle('active', this.input.crouch);
    });

    document.getElementById('btn-reload')!.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      e.stopPropagation();
      this.engine.triggerReload();
    });

    this.elSkillBtn.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      e.stopPropagation();
      this.engine.triggerSkill();
    });

    this.elContextBtn.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      e.stopPropagation();
      this.engine.triggerContextAction();
    });

    // Driving buttons
    bindHold(
      'btn-steer-left',
      () => (this.input.steerLeft = true),
      () => (this.input.steerLeft = false)
    );
    bindHold(
      'btn-steer-right',
      () => (this.input.steerRight = true),
      () => (this.input.steerRight = false)
    );
    bindHold(
      'btn-gas',
      () => (this.input.gas = true),
      () => (this.input.gas = false)
    );
    bindHold(
      'btn-brake',
      () => (this.input.brake = true),
      () => (this.input.brake = false)
    );
    document.getElementById('btn-exit-van')!.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      e.stopPropagation();
      this.engine.exitVan();
    });
  }

  private bindTouchZones(): void {
    const leftZone = document.getElementById('left-touch-zone')!;
    const rightZone = document.getElementById('right-touch-zone')!;
    const maxRadius = 52;

    leftZone.addEventListener('pointerdown', (e) => {
      if (this.joyPtrId !== null) return;
      e.preventDefault();
      this.engine.audio.unlock();
      this.joyPtrId = e.pointerId;
      this.joyOriginX = e.clientX;
      this.joyOriginY = e.clientY;
      leftZone.setPointerCapture(e.pointerId);
      this.elJoyBase.style.left = `${e.clientX}px`;
      this.elJoyBase.style.top = `${e.clientY}px`;
      this.elJoyBase.classList.remove('hidden');
      this.elJoyKnob.style.transform = 'translate(-50%, -50%)';
    });

    leftZone.addEventListener('pointermove', (e) => {
      if (e.pointerId !== this.joyPtrId) return;
      e.preventDefault();
      const dx = e.clientX - this.joyOriginX;
      const dy = e.clientY - this.joyOriginY;
      const dist = Math.hypot(dx, dy);
      const clamped = Math.min(maxRadius, dist);
      const nx = dist > 0.001 ? dx / dist : 0;
      const ny = dist > 0.001 ? dy / dist : 0;
      this.elJoyKnob.style.transform = `translate(calc(-50% + ${nx * clamped}px), calc(-50% + ${ny * clamped}px))`;

      const mag = clamped / maxRadius;
      if (mag < 0.14) {
        this.input.moveX = 0;
        this.input.moveY = 0;
        this.input.sprint = false;
      } else {
        this.input.moveX = nx * mag;
        this.input.moveY = -ny * mag;
        this.input.sprint = mag > 0.82;
      }
      this.elJoySprint.classList.toggle('active', this.input.sprint);
    });

    const resetJoy = (e: PointerEvent) => {
      if (e.pointerId !== this.joyPtrId) return;
      this.joyPtrId = null;
      this.input.moveX = 0;
      this.input.moveY = 0;
      this.input.sprint = false;
      this.elJoyBase.classList.add('hidden');
      this.elJoySprint.classList.remove('active');
    };
    leftZone.addEventListener('pointerup', resetJoy);
    leftZone.addEventListener('pointercancel', resetJoy);

    // Smooth camera look on right side
    rightZone.addEventListener('pointerdown', (e) => {
      if (this.lookPtrId !== null) return;
      e.preventDefault();
      this.engine.audio.unlock();
      this.lookPtrId = e.pointerId;
      this.lookLastX = e.clientX;
      this.lookLastY = e.clientY;
      rightZone.setPointerCapture(e.pointerId);
    });

    rightZone.addEventListener('pointermove', (e) => {
      if (e.pointerId !== this.lookPtrId) return;
      e.preventDefault();
      const dx = e.clientX - this.lookLastX;
      const dy = e.clientY - this.lookLastY;
      this.lookLastX = e.clientX;
      this.lookLastY = e.clientY;
      this.input.lookDeltaX += dx;
      this.input.lookDeltaY += dy;
    });

    const resetLook = (e: PointerEvent) => {
      if (e.pointerId !== this.lookPtrId) return;
      this.lookPtrId = null;
    };
    rightZone.addEventListener('pointerup', resetLook);
    rightZone.addEventListener('pointercancel', resetLook);
  }

  private bindKeyboardAndMouse(): void {
    const syncKeys = () => {
      const mx = (this.keys.has('KeyD') || this.keys.has('ArrowRight') ? 1 : 0) -
        (this.keys.has('KeyA') || this.keys.has('ArrowLeft') ? 1 : 0);
      const my = (this.keys.has('KeyW') || this.keys.has('ArrowUp') ? 1 : 0) -
        (this.keys.has('KeyS') || this.keys.has('ArrowDown') ? 1 : 0);
      if (this.joyPtrId === null) {
        this.input.moveX = mx;
        this.input.moveY = my;
        this.input.sprint = this.keys.has('ShiftLeft') || this.keys.has('ShiftRight');
      }
      this.input.steerLeft = this.keys.has('KeyA') || this.keys.has('ArrowLeft');
      this.input.steerRight = this.keys.has('KeyD') || this.keys.has('ArrowRight');
      this.input.gas = this.keys.has('KeyW') || this.keys.has('ArrowUp');
      this.input.brake = this.keys.has('KeyS') || this.keys.has('ArrowDown');
    };

    window.addEventListener('keydown', (e) => {
      if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)) {
        e.preventDefault();
      }
      this.keys.add(e.code);
      this.keyMapDirty = true;

      if (e.code === 'Digit1') this.engine.switchCrew(0);
      else if (e.code === 'Digit2') this.engine.switchCrew(1);
      else if (e.code === 'Digit3') this.engine.switchCrew(2);
      else if (e.code === 'KeyR') this.engine.triggerReload();
      else if (e.code === 'KeyQ') this.engine.triggerSkill();
      else if (e.code === 'KeyE') {
        this.input.actionHeld = true;
        this.engine.triggerContextAction();
      } else if (e.code === 'KeyC') {
        this.input.crouch = !this.input.crouch;
      } else if (e.code === 'Space') {
        this.input.firing = true;
      } else if (e.code === 'KeyF') {
        this.input.ads = !this.input.ads;
      } else if (e.code === 'Escape') {
        if (!this.elPause.classList.contains('hidden')) {
          this.elPause.classList.add('hidden');
          this.engine.resume();
        } else {
          this.engine.pause();
          this.elPause.classList.remove('hidden');
        }
      }
      syncKeys();
    });

    window.addEventListener('keyup', (e) => {
      this.keys.delete(e.code);
      if (e.code === 'Space') this.input.firing = false;
      if (e.code === 'KeyE') this.input.actionHeld = false;
      if (this.keyMapDirty) syncKeys();
    });
  }

  public syncPresetButtons(preset: GraphicsPreset): void {
    document.querySelectorAll<HTMLButtonElement>('[data-preset]').forEach((b) => {
      b.classList.toggle('active', b.dataset.preset === preset);
    });
    document.querySelectorAll<HTMLButtonElement>('[data-title-preset]').forEach((b) => {
      b.classList.toggle('active', b.dataset.titlePreset === preset);
    });
  }

  private syncToggle(btn: HTMLElement, on: boolean): void {
    btn.classList.toggle('on', on);
    btn.textContent = on ? 'ON' : 'OFF';
  }

  public showRadio(msg: RadioMessage): void {
    this.elRadioSpeaker.textContent = msg.speaker;
    this.elRadioText.textContent = msg.text;
    this.elRadio.classList.remove('hidden');
    if (this.radioHideHandle !== null) clearTimeout(this.radioHideHandle);
    this.radioTimer = msg.duration;
    this.radioHideHandle = window.setTimeout(() => {
      this.elRadio.classList.add('hidden');
    }, Math.max(1500, this.radioTimer * 1000));
  }

  public showTitle(): void {
    this.elTitle.classList.remove('hidden');
    this.elHud.classList.add('hidden');
  }

  public render(snap: HudSnapshot): void {
    if (snap.mode === 'title' || snap.mode === 'boot') return;

    if (snap.mode === 'victory' || snap.mode === 'busted') {
      this.elEnd.classList.remove('hidden');
      document.getElementById('end-eyebrow')!.textContent =
        snap.mode === 'victory' ? 'OPERATION COMPLETE' : 'HEIST COMPROMISED';
      const titleEl = document.getElementById('end-title')!;
      titleEl.textContent = snap.mode === 'victory' ? 'MISSION PASSED' : 'BUSTED';
      titleEl.classList.toggle('busted', snap.mode === 'busted');
      document.getElementById('stat-loot')!.textContent = formatMoney(snap.lootTotal);
      document.getElementById('stat-time')!.textContent = formatTime(snap.elapsedSec);
      document.getElementById('stat-kills')!.textContent = String(snap.kills);
      document.getElementById('stat-stage')!.textContent = `${snap.stage}/4`;
    }

    this.elStage.textContent = `STAGE ${snap.stage}/4`;
    this.elLoot.textContent = formatMoney(snap.lootTotal);
    this.elObjText.textContent = snap.objectiveText;
    this.elWave.classList.toggle('hidden', !snap.waveText);
    if (snap.waveText) this.elWave.textContent = snap.waveText;

    this.elDrillWrap.classList.toggle('hidden', !snap.drillActive);
    if (snap.drillActive) {
      this.elDrillFill.style.width = `${Math.round(snap.drillProgress * 100)}%`;
      this.elDrillLabel.textContent = snap.drillJammed
        ? 'DRILL JAMMED! RESTART!'
        : `THERMAL DRILL ${Math.round(snap.drillProgress * 100)}%`;
    }

    this.crewBtns.forEach((btn, idx) => {
      btn.classList.toggle('active', idx === snap.activeCrewIdx);
      const hp = snap.crewHpPct[idx];
      this.crewHpFills[idx].style.width = `${hp}%`;
      this.crewHpFills[idx].style.background =
        hp > 50 ? 'linear-gradient(90deg,#22c55e,#86efac)' : hp > 25 ? '#f59e0b' : '#ef4444';
    });

    this.elFps.textContent = `${snap.fps} FPS · ${Math.round(snap.resScale * 100)}%`;
    this.elWeapon.textContent = snap.weaponName;
    this.elAmmo.innerHTML = snap.reloading
      ? 'RELOAD <small>...</small>'
      : `${snap.ammoMag} <small>/ ${snap.ammoReserve}</small>`;
    this.elStance.classList.toggle('hidden', !snap.crouching);
    this.elCrosshair.classList.toggle('ads', snap.ads && !snap.inVan);
    this.elCrosshair.classList.toggle('hidden', snap.inVan);
    this.elHitmarker.style.opacity = String(snap.hitMarkerAlpha);

    this.elSkillLabel.textContent = snap.skillLabel;
    this.elSkillBtn.classList.toggle('cooldown', snap.skillCooldownSec > 0);
    this.elSkillCd.classList.toggle('hidden', snap.skillCooldownSec <= 0);
    if (snap.skillCooldownSec > 0) this.elSkillCd.textContent = `${snap.skillCooldownSec}s`;

    // Context action button
    const showCtx = Boolean(snap.contextLabel) && !snap.inVan;
    this.elContextBtn.classList.toggle('hidden', !showCtx);
    if (showCtx) {
      this.elContextLabel.textContent = snap.contextLabel;
      this.elContextProg.style.width = `${Math.round(snap.contextProgress * 100)}%`;
    }

    // Combat vs Driving layout
    this.elCombat.classList.toggle('hidden', snap.inVan);
    this.elDrive.classList.toggle('hidden', !snap.inVan);
    if (snap.inVan) {
      this.elVanSpeed.textContent = String(snap.vanSpeedKmh);
      this.elVanHp.textContent = `${snap.vanHpPct}%`;
    }

    // Screen FX vignettes
    this.elVigDmg.style.opacity = String(snap.damageFlash);
    this.elVigPulse.style.opacity = snap.pulseActive ? '0.65' : '0';
    this.elVigArmor.style.opacity = snap.armorAuraActive ? '0.6' : '0';

    // Projected waypoint
    this.elWp.classList.toggle('hidden', !snap.waypoint.visible);
    if (snap.waypoint.visible) {
      this.elWp.style.left = `${snap.waypoint.screenX}px`;
      this.elWp.style.top = `${snap.waypoint.screenY}px`;
      this.elWpLabel.textContent = snap.waypoint.label;
      this.elWpDist.textContent = `${snap.waypoint.distanceM}m`;
    }

    if (!this.elDebug.classList.contains('hidden')) {
      this.elDebugPerf.textContent = `FPS ${snap.fps} | Scale ${snap.resScale} | Preset ${snap.preset} | DrawCalls ${snap.drawCalls} | Tris ${snap.triangles}`;
    }

    this.drawMinimap(snap);
  }

  private drawMinimap(snap: HudSnapshot): void {
    const ctx = this.minimapCtx;
    const w = this.elMinimap.width;
    const h = this.elMinimap.height;
    ctx.clearRect(0, 0, w, h);

    ctx.fillStyle = 'rgba(8, 12, 20, 0.92)';
    ctx.fillRect(0, 0, w, h);

    const scale = 1.95; // px per meter
    const cx = w / 2;
    const cy = h / 2;

    const toMap = (wx: number, wz: number): [number, number] => [
      cx + (wx - snap.playerX) * scale,
      cy + (wz - snap.playerZ) * scale,
    ];

    // Draw Royal Mint zone floor outlines
    const drawZone = (x1: number, z1: number, x2: number, z2: number, fill: string) => {
      const [mx1, mz1] = toMap(x1, z1);
      const [mx2, mz2] = toMap(x2, z2);
      ctx.fillStyle = fill;
      ctx.fillRect(mx1, mz1, mx2 - mx1, mz2 - mz1);
      ctx.strokeStyle = 'rgba(255,255,255,0.22)';
      ctx.lineWidth = 1;
      ctx.strokeRect(mx1, mz1, mx2 - mx1, mz2 - mz1);
    };

    drawZone(-16, -4, 16, 20, 'rgba(65,68,80,0.42)'); // Lobby
    drawZone(-16, -18, 16, -4, 'rgba(42,58,78,0.48)'); // Security
    drawZone(-14, -36, 14, -18, 'rgba(84,74,40,0.48)'); // Vault
    drawZone(-40, -36, -16, 14, 'rgba(48,54,58,0.48)'); // Garage
    drawZone(-33, 14, -21, 50, 'rgba(72,72,56,0.5)'); // Tunnel

    // Entities
    for (const e of snap.minimapEntities) {
      const [mx, my] = toMap(e.x, e.z);
      if (mx < -6 || mx > w + 6 || my < -6 || my > h + 6) continue;
      if (e.kind === 'objective') {
        ctx.fillStyle = '#facc15';
        ctx.beginPath();
        ctx.arc(mx, my, 4.2, 0, Math.PI * 2);
        ctx.fill();
      } else if (e.kind === 'loot') {
        ctx.fillStyle = '#fde047';
        ctx.fillRect(mx - 2.5, my - 2.5, 5, 5);
      } else if (e.kind === 'van') {
        ctx.fillStyle = '#e5e7eb';
        ctx.fillRect(mx - 3, my - 4.5, 6, 9);
      } else if (e.kind === 'police') {
        ctx.fillStyle = e.highlighted ? '#38bdf8' : '#ef4444';
        ctx.beginPath();
        ctx.arc(mx, my, 3.0, 0, Math.PI * 2);
        ctx.fill();
      } else if (e.kind === 'crew') {
        ctx.fillStyle = '#4ade80';
        ctx.beginPath();
        ctx.arc(mx, my, 2.8, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // Active player arrow centered
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(-snap.playerYaw);
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.moveTo(0, -6);
    ctx.lineTo(4.2, 4.5);
    ctx.lineTo(0, 2);
    ctx.lineTo(-4.2, 4.5);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }
}
