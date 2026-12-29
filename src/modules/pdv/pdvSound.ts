export type PdvBeepKind = 'item' | 'success' | 'error';

export const PDV_SOUND_STORAGE_KEY = 'locadecora_pdv_sound_v1';

let sharedAudioContext: AudioContext | null = null;

function getAudioContext(): AudioContext | null {
  try {
    if (typeof window === 'undefined') return null;
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return null;
    if (!sharedAudioContext || sharedAudioContext.state === 'closed') {
      sharedAudioContext = new AudioCtx();
    }
    if (sharedAudioContext.state === 'suspended') {
      void sharedAudioContext.resume().catch(() => {});
    }
    return sharedAudioContext;
  } catch {
    return null;
  }
}

export function isPdvSoundEnabled(): boolean {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return true;
    const raw = window.localStorage.getItem(PDV_SOUND_STORAGE_KEY);
    if (raw === null) return true;
    return raw !== 'false';
  } catch {
    return true;
  }
}

export function setPdvSoundEnabled(enabled: boolean): void {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return;
    window.localStorage.setItem(PDV_SOUND_STORAGE_KEY, enabled ? 'true' : 'false');
  } catch {
    // Ignore storage quota/privacy mode errors
  }
}

function scheduleTone(
  ctx: AudioContext,
  options: {
    type: OscillatorType;
    frequency: number;
    startOffset: number;
    duration: number;
    volume: number;
  }
): void {
  const start = ctx.currentTime + options.startOffset;
  const end = start + options.duration;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();

  osc.type = options.type;
  osc.frequency.setValueAtTime(options.frequency, start);

  // Soft attack/release avoids audible speaker clicks
  gain.gain.setValueAtTime(0.0001, start);
  gain.gain.exponentialRampToValueAtTime(options.volume, start + 0.008);
  gain.gain.exponentialRampToValueAtTime(0.0001, end);

  osc.connect(gain);
  gain.connect(ctx.destination);

  osc.start(start);
  osc.stop(end + 0.01);
}

/**
 * Reproduz um som curto via Web Audio API (100% offline, sem arquivos externos):
 * - item: bip clássico de leitor de código de barras
 * - success: acorde duplo ao concluir venda ou recebimento
 * - error: alerta curto para erro de estoque ou produto não encontrado
 */
export function playPdvBeep(kind: PdvBeepKind, force = false): void {
  if (!force && !isPdvSoundEnabled()) return;
  const ctx = getAudioContext();
  if (!ctx) return;

  try {
    if (kind === 'item') {
      scheduleTone(ctx, {
        type: 'sine',
        frequency: 1850,
        startOffset: 0,
        duration: 0.07,
        volume: 0.16,
      });
    } else if (kind === 'success') {
      scheduleTone(ctx, {
        type: 'sine',
        frequency: 987.77, // B5
        startOffset: 0,
        duration: 0.09,
        volume: 0.14,
      });
      scheduleTone(ctx, {
        type: 'sine',
        frequency: 1318.51, // E6
        startOffset: 0.095,
        duration: 0.16,
        volume: 0.16,
      });
    } else {
      scheduleTone(ctx, {
        type: 'sawtooth',
        frequency: 240,
        startOffset: 0,
        duration: 0.11,
        volume: 0.09,
      });
      scheduleTone(ctx, {
        type: 'sawtooth',
        frequency: 195,
        startOffset: 0.12,
        duration: 0.13,
        volume: 0.09,
      });
    }
  } catch {
    // Audio playback may be blocked in restricted/headless environments
  }
}
