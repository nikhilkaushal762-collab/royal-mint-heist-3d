import './style.css';
import { HeistGameEngine } from './game/engine';
import type { GraphicsPreset, HudSnapshot } from './game/types';
import { HudController } from './ui/hud';

// ============ GLOBAL ANTI-FREEZE ERROR & WATCHDOG OVERLAY ============
const elBoot = document.getElementById('boot-screen')!;
const elBootFill = document.getElementById('boot-progress-fill')!;
const elBootLabel = document.getElementById('boot-step-label')!;
const elBootPct = document.getElementById('boot-percent')!;
const elBootLog = document.getElementById('boot-log')!;
const elBootRecovery = document.getElementById('boot-recovery-actions')!;
const elDebugOverlay = document.getElementById('debug-overlay')!;
const elDebugErrors = document.getElementById('debug-errors')!;

const errorLines: string[] = [];
let activeEngine: HeistGameEngine | null = null;
let lastStepText = '0/6 Initializing...';
let stepStartedAt = Date.now();
let bootDone = false;
let autoFallbackUsed = false;

function appendLog(line: string): void {
  const ts = new Date().toISOString().slice(11, 19);
  elBootLog.textContent += `\n[${ts}] ${line}`;
  elBootLog.scrollTop = elBootLog.scrollHeight;
}

function recordError(errText: string): void {
  const msg = `[${new Date().toISOString().slice(11, 19)}] ${errText}`;
  errorLines.push(msg);
  if (errorLines.length > 20) errorLines.shift();
  elDebugErrors.textContent = errorLines.join('\n');
  elDebugOverlay.classList.remove('hidden');
  appendLog(`ERROR: ${errText}`);
}

window.addEventListener('error', (ev) => {
  recordError(`${ev.message} (${ev.filename}:${ev.lineno})`);
});
window.addEventListener('unhandledrejection', (ev) => {
  recordError(`Unhandled rejection: ${String(ev.reason)}`);
});

document.getElementById('btn-debug-hide')?.addEventListener('click', () => {
  elDebugOverlay.classList.add('hidden');
});
document.getElementById('btn-debug-low')?.addEventListener('click', () => {
  activeEngine?.applyPreset('low');
});
document.getElementById('btn-force-low')?.addEventListener('click', () => {
  elBootRecovery.classList.add('hidden');
  void bootGame('low');
});

function updateBootUI(stepIdx: number, total: number, label: string, detail?: string): void {
  lastStepText = label;
  stepStartedAt = Date.now();
  const pct = Math.round((stepIdx / total) * 100);
  elBootFill.style.width = `${pct}%`;
  elBootLabel.textContent = label;
  elBootPct.textContent = `${pct}%`;
  appendLog(detail ? `${label} — ${detail}` : label);
}

// 12-second anti-freeze boot watchdog
const watchdogId = window.setInterval(() => {
  if (bootDone) {
    window.clearInterval(watchdogId);
    return;
  }
  const elapsedMs = Date.now() - stepStartedAt;
  if (elapsedMs > 12000) {
    recordError(`Boot watchdog triggered (>12s) at step: ${lastStepText}`);
    if (!autoFallbackUsed) {
      autoFallbackUsed = true;
      appendLog('Auto-fallback: retrying in LOW graphics mode...');
      void bootGame('low');
    } else {
      elBootRecovery.classList.remove('hidden');
    }
  }
}, 1000);

async function bootGame(preset: GraphicsPreset): Promise<void> {
  try {
    activeEngine?.dispose();
    const canvas = document.getElementById('game-canvas') as HTMLCanvasElement;
    if (!canvas) throw new Error('Missing #game-canvas element.');

    let hudRef: HudController | null = null;
    const engine = new HeistGameEngine(
      canvas,
      () =>
        hudRef?.input ?? {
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
        },
      (snap: HudSnapshot) => hudRef?.render(snap),
      (msg) => hudRef?.showRadio(msg),
      (err) => recordError(err)
    );
    activeEngine = engine;
    hudRef = new HudController(engine);
    hudRef.syncPresetButtons(preset);

    const checkWatchdog = () => {
      if (Date.now() - stepStartedAt > 12000) {
        throw new Error(`Stalled past 12s watchdog at ${lastStepText}`);
      }
    };

    await engine.init(preset, updateBootUI, checkWatchdog);

    window.addEventListener('resize', () => engine.resize());
    window.addEventListener('orientationchange', () => setTimeout(() => engine.resize(), 180));
    window.addEventListener('visibilitychange', () => {
      if (document.hidden) engine.pause();
    });

    // Global first-gesture audio unlock safety net
    const unlockOnce = () => {
      engine.audio.unlock();
      window.removeEventListener('pointerdown', unlockOnce);
      window.removeEventListener('keydown', unlockOnce);
    };
    window.addEventListener('pointerdown', unlockOnce, { passive: true });
    window.addEventListener('keydown', unlockOnce, { passive: true });

    bootDone = true;
    window.clearInterval(watchdogId);

    // Smooth fade out from boot screen into live 3D Royal Mint title view
    elBoot.style.transition = 'opacity 280ms ease-out';
    elBoot.style.opacity = '0';
    window.setTimeout(() => {
      elBoot.classList.add('hidden');
      hudRef?.showTitle();
    }, 300);
  } catch (err) {
    const message = err instanceof Error ? `${err.message}` : String(err);
    recordError(`Boot failed (${preset}): ${message}`);
    if (!autoFallbackUsed && preset !== 'low') {
      autoFallbackUsed = true;
      appendLog('Retrying automatically with LOW preset...');
      window.setTimeout(() => void bootGame('low'), 250);
    } else {
      elBootRecovery.classList.remove('hidden');
    }
  }
}

void bootGame('balanced');
