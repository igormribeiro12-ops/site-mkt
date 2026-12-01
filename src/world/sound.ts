// Efeitos sonoros do dinheiro, sintetizados no navegador (sem arquivos de áudio):
// moedas na venda, caixa registradora no fechamento, gasto e alerta de caixa baixo.

const MUTE_KEY = 'startup-tycoon:sound-muted';

type Ctx = AudioContext;
let ctx: Ctx | null = null;
let master: GainNode | null = null;
let muted = readMuted();
const listeners = new Set<() => void>();
const lastPlayed: Record<string, number> = {};

function readMuted(): boolean {
  try {
    return window.localStorage.getItem(MUTE_KEY) === '1';
  } catch {
    return false;
  }
}

function audio(): Ctx | null {
  if (muted || typeof window === 'undefined') return null;
  const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!AC) return null;
  if (!ctx) {
    try {
      ctx = new AC();
      master = ctx.createGain();
      master.gain.value = 0.22;
      master.connect(ctx.destination);
    } catch {
      return null;
    }
  }
  if (ctx.state === 'suspended') void ctx.resume().catch(() => undefined);
  return ctx.state === 'running' ? ctx : null;
}

/** Evita que muitos sons iguais se sobreponham. */
function throttle(id: string, ms: number): boolean {
  const now = performance.now();
  if (now - (lastPlayed[id] ?? -Infinity) < ms) return false;
  lastPlayed[id] = now;
  return true;
}

function tone(c: Ctx, freq: number, at: number, dur: number, type: OscillatorType = 'sine', vol = 1, slideTo?: number) {
  const osc = c.createOscillator();
  const g = c.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, at);
  if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, at + dur);
  g.gain.setValueAtTime(0.0001, at);
  g.gain.exponentialRampToValueAtTime(vol, at + 0.01);
  g.gain.exponentialRampToValueAtTime(0.0001, at + dur);
  osc.connect(g).connect(master!);
  osc.start(at);
  osc.stop(at + dur + 0.02);
}

function noise(c: Ctx, at: number, dur: number, vol = 0.3, freq = 3000) {
  const len = Math.max(1, Math.floor(c.sampleRate * dur));
  const buf = c.createBuffer(1, len, c.sampleRate);
  const data = buf.getChannelData(0);
  for (let i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / len);
  const src = c.createBufferSource();
  src.buffer = buf;
  const filter = c.createBiquadFilter();
  filter.type = 'bandpass';
  filter.frequency.value = freq;
  const g = c.createGain();
  g.gain.value = vol;
  src.connect(filter).connect(g).connect(master!);
  src.start(at);
}

export const sfx = {
  /** Moedinhas: um cliente pagou. Mais moedas para vendas maiores. */
  sale(value = 0) {
    const c = audio();
    if (!c || !throttle('sale', 90)) return;
    const t = c.currentTime;
    const coins = value >= 500 ? 3 : value >= 100 ? 2 : 1;
    for (let i = 0; i < coins; i++) {
      tone(c, 1568 + i * 220, t + i * 0.07, 0.09, 'square', 0.18);
      tone(c, 2093 + i * 220, t + i * 0.07 + 0.05, 0.22, 'square', 0.14);
    }
  },
  /** Caixa registradora: fechamento do dia. */
  register(positive: boolean) {
    const c = audio();
    if (!c || !throttle('register', 400)) return;
    const t = c.currentTime;
    for (let i = 0; i < 5; i++) noise(c, t + i * 0.06, 0.04, 0.35, 2400); // teclas
    noise(c, t + 0.34, 0.12, 0.4, 900); // gaveta abrindo
    if (positive) {
      tone(c, 2637, t + 0.42, 0.5, 'triangle', 0.5);
      tone(c, 3136, t + 0.42, 0.6, 'triangle', 0.35);
    } else {
      tone(c, 392, t + 0.42, 0.25, 'triangle', 0.4);
      tone(c, 311, t + 0.62, 0.4, 'triangle', 0.4);
    }
  },
  /** Dinheiro saindo do caixa (compra, contratação, campanha). */
  spend() {
    const c = audio();
    if (!c || !throttle('spend', 150)) return;
    const t = c.currentTime;
    noise(c, t, 0.08, 0.25, 1800);
    tone(c, 880, t + 0.02, 0.16, 'triangle', 0.3, 520);
  },
  /** Dinheiro extra entrando (prêmio, empréstimo, resgate). */
  income() {
    const c = audio();
    if (!c || !throttle('income', 200)) return;
    const t = c.currentTime;
    [1319, 1568, 2093].forEach((f, i) => tone(c, f, t + i * 0.08, 0.25, 'triangle', 0.35));
  },
  /** Alerta de caixa baixo. */
  alert() {
    const c = audio();
    if (!c || !throttle('alert', 4000)) return;
    const t = c.currentTime;
    tone(c, 660, t, 0.18, 'sawtooth', 0.18);
    tone(c, 494, t + 0.2, 0.28, 'sawtooth', 0.18);
  },
};

export function isMuted() {
  return muted;
}

export function setMuted(value: boolean) {
  muted = value;
  try {
    window.localStorage.setItem(MUTE_KEY, value ? '1' : '0');
  } catch {
    /* sem armazenamento */
  }
  if (!value) audio();
  listeners.forEach((l) => l());
}

export function onMuteChange(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** Os navegadores só liberam o áudio depois de um clique ou tecla. */
export function unlockAudioOnGesture() {
  if (typeof window === 'undefined') return;
  const unlock = () => {
    audio();
    window.removeEventListener('pointerdown', unlock);
    window.removeEventListener('keydown', unlock);
  };
  window.addEventListener('pointerdown', unlock);
  window.addEventListener('keydown', unlock);
}
