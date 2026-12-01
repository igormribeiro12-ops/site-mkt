// Texturas geradas no código (sem imagens de terceiros): tijolo, reboco,
// asfalto, calçada, grama, telhado, toldos listrados e letreiros.

import * as THREE from 'three';

const cache = new Map<string, THREE.CanvasTexture>();

function canvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D | null] {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return [c, c.getContext('2d')];
}

function finish(c: HTMLCanvasElement, repeat = true): THREE.CanvasTexture {
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}

/** Pseudo-aleatório simples e estável (a mesma textura sempre sai igual). */
function rng(seed: number) {
  let s = seed >>> 0 || 1;
  return () => {
    s ^= s << 13;
    s ^= s >>> 17;
    s ^= s << 5;
    return ((s >>> 0) % 10000) / 10000;
  };
}

function shade(hex: string, k: number): string {
  const c = new THREE.Color(hex);
  c.multiplyScalar(k);
  return `#${c.getHexString()}`;
}

function cached(key: string, make: () => THREE.CanvasTexture): THREE.CanvasTexture {
  let t = cache.get(key);
  if (!t) {
    t = make();
    cache.set(key, t);
  }
  return t;
}

/** Tijolo aparente. 1 repetição = 2 m x 2 m. */
export function brickTexture(color: string): THREE.CanvasTexture {
  return cached(`brick-${color}`, () => {
    const [c, ctx] = canvas(256, 256);
    if (ctx) {
      const r = rng(color.length * 977 + parseInt(color.slice(1), 16));
      ctx.fillStyle = shade(color, 0.72);
      ctx.fillRect(0, 0, 256, 256);
      const rows = 16;
      const bh = 256 / rows;
      for (let y = 0; y < rows; y++) {
        const off = y % 2 ? 16 : 0;
        for (let x = -16; x < 256; x += 32) {
          ctx.fillStyle = shade(color, 0.85 + r() * 0.3);
          ctx.fillRect(x + off + 1.5, y * bh + 1.5, 29, bh - 3);
        }
      }
    }
    return finish(c);
  });
}

/** Reboco pintado com leve textura. 1 repetição = 2 m. */
export function plasterTexture(color: string): THREE.CanvasTexture {
  return cached(`plaster-${color}`, () => {
    const [c, ctx] = canvas(128, 128);
    if (ctx) {
      const r = rng(parseInt(color.slice(1), 16) + 3);
      ctx.fillStyle = color;
      ctx.fillRect(0, 0, 128, 128);
      for (let i = 0; i < 900; i++) {
        ctx.fillStyle = shade(color, 0.92 + r() * 0.14);
        ctx.fillRect(r() * 128, r() * 128, 2, 2);
      }
    }
    return finish(c);
  });
}

export function asphaltTexture(): THREE.CanvasTexture {
  return cached('asphalt', () => {
    const [c, ctx] = canvas(256, 256);
    if (ctx) {
      const r = rng(11);
      ctx.fillStyle = '#5b5f66';
      ctx.fillRect(0, 0, 256, 256);
      for (let i = 0; i < 5000; i++) {
        const v = 70 + Math.floor(r() * 50);
        ctx.fillStyle = `rgb(${v},${v + 2},${v + 6})`;
        ctx.fillRect(r() * 256, r() * 256, 1.5, 1.5);
      }
      ctx.strokeStyle = 'rgba(40,42,46,0.35)';
      for (let i = 0; i < 6; i++) {
        ctx.beginPath();
        ctx.moveTo(r() * 256, r() * 256);
        ctx.lineTo(r() * 256, r() * 256);
        ctx.stroke();
      }
    }
    return finish(c);
  });
}

/** Placas de concreto da calçada. 1 repetição = 3 m. */
export function sidewalkTexture(): THREE.CanvasTexture {
  return cached('sidewalk', () => {
    const [c, ctx] = canvas(256, 256);
    if (ctx) {
      const r = rng(21);
      ctx.fillStyle = '#c9c6c0';
      ctx.fillRect(0, 0, 256, 256);
      for (let i = 0; i < 2500; i++) {
        const v = 185 + Math.floor(r() * 30);
        ctx.fillStyle = `rgb(${v},${v - 2},${v - 6})`;
        ctx.fillRect(r() * 256, r() * 256, 2, 2);
      }
      ctx.strokeStyle = 'rgba(120,116,108,0.55)';
      ctx.lineWidth = 2;
      for (const p of [0, 128]) {
        ctx.beginPath();
        ctx.moveTo(p, 0);
        ctx.lineTo(p, 256);
        ctx.moveTo(0, p);
        ctx.lineTo(256, p);
        ctx.stroke();
      }
    }
    return finish(c);
  });
}

export function grassTexture(): THREE.CanvasTexture {
  return cached('grass', () => {
    const [c, ctx] = canvas(256, 256);
    if (ctx) {
      const r = rng(31);
      ctx.fillStyle = '#5f9a4a';
      ctx.fillRect(0, 0, 256, 256);
      for (let i = 0; i < 7000; i++) {
        const g = 120 + Math.floor(r() * 60);
        ctx.fillStyle = `rgb(${70 + Math.floor(r() * 30)},${g},${50 + Math.floor(r() * 25)})`;
        ctx.fillRect(r() * 256, r() * 256, 1.5, 3);
      }
    }
    return finish(c);
  });
}

/** Terra vermelha (solo típico do sudeste do Pará) para terrenos vazios. */
export function dirtTexture(): THREE.CanvasTexture {
  return cached('dirt', () => {
    const [c, ctx] = canvas(128, 128);
    if (ctx) {
      const r = rng(41);
      ctx.fillStyle = '#a65a35';
      ctx.fillRect(0, 0, 128, 128);
      for (let i = 0; i < 1600; i++) {
        ctx.fillStyle = shade('#a65a35', 0.8 + r() * 0.4);
        ctx.fillRect(r() * 128, r() * 128, 2, 2);
      }
    }
    return finish(c);
  });
}

export function roofTileTexture(color: string): THREE.CanvasTexture {
  return cached(`roof-${color}`, () => {
    const [c, ctx] = canvas(128, 128);
    if (ctx) {
      const r = rng(parseInt(color.slice(1), 16) + 7);
      ctx.fillStyle = shade(color, 0.7);
      ctx.fillRect(0, 0, 128, 128);
      for (let y = 0; y < 8; y++)
        for (let x = 0; x < 8; x++) {
          ctx.fillStyle = shade(color, 0.85 + r() * 0.3);
          ctx.beginPath();
          ctx.ellipse(x * 16 + (y % 2 ? 8 : 0), y * 16 + 10, 8, 9, 0, 0, Math.PI);
          ctx.fill();
        }
    }
    return finish(c);
  });
}

/** Toldo listrado. */
export function stripeTexture(a: string, b: string): THREE.CanvasTexture {
  return cached(`stripe-${a}-${b}`, () => {
    const [c, ctx] = canvas(128, 32);
    if (ctx) {
      for (let i = 0; i < 8; i++) {
        ctx.fillStyle = i % 2 ? b : a;
        ctx.fillRect(i * 16, 0, 16, 32);
      }
    }
    return finish(c);
  });
}

/** Letreiro de loja: placa escura com letras claras (ou a cor da marca). */
export function signTexture(text: string, bg: string, fg: string, serif = false): { texture: THREE.CanvasTexture; aspect: number } {
  const key = `sign-${text}-${bg}-${fg}-${serif}`;
  const hit = cache.get(key);
  if (hit) return { texture: hit, aspect: hit.image.width / hit.image.height };
  const font = serif ? `700 64px Georgia, "Times New Roman", serif` : `800 64px "Plus Jakarta Sans Variable", system-ui, sans-serif`;
  const [m, mctx] = canvas(8, 8);
  void m;
  let w = 512;
  if (mctx) {
    mctx.font = font;
    w = Math.ceil(mctx.measureText(text).width) + 80;
  }
  const [c, ctx] = canvas(Math.max(256, w), 112);
  if (ctx) {
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, c.width, c.height);
    ctx.strokeStyle = 'rgba(255,255,255,0.25)';
    ctx.lineWidth = 4;
    ctx.strokeRect(8, 8, c.width - 16, c.height - 16);
    ctx.font = font;
    ctx.fillStyle = fg;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(text, c.width / 2, c.height / 2 + 3);
  }
  const t = finish(c, false);
  cache.set(key, t);
  return { texture: t, aspect: c.width / c.height };
}

/** Faixa grande de "Aluga-se" em terreno ou galpão vazio. */
export function bannerTexture(title: string, subtitle: string): THREE.CanvasTexture {
  return cached(`banner-${title}-${subtitle}`, () => {
    const [c, ctx] = canvas(512, 256);
    if (ctx) {
      ctx.fillStyle = '#1f2937';
      ctx.fillRect(0, 0, 512, 256);
      ctx.fillStyle = '#facc15';
      ctx.fillRect(0, 0, 512, 18);
      ctx.fillStyle = '#ffffff';
      ctx.textAlign = 'center';
      ctx.font = `800 64px "Plus Jakarta Sans Variable", system-ui, sans-serif`;
      ctx.fillText(title, 256, 120);
      ctx.font = `600 30px "Plus Jakarta Sans Variable", system-ui, sans-serif`;
      ctx.fillStyle = '#cbd5e1';
      ctx.fillText(subtitle, 256, 190);
    }
    return finish(c, false);
  });
}

// --- Escritório: pisos, quadro branco e livros ---------------------------------------

/** Piso do escritório conforme a decoração escolhida. 1 repetição = 2 tiles. */
export function floorTexture(style: string): THREE.CanvasTexture {
  return cached(`floor-${style}`, () => {
    const [c, ctx] = canvas(256, 256);
    if (ctx) {
      const r = rng(style.length * 131 + 5);
      if (style === 'madeira') {
        // tábuas corridas
        const tones = ['#b07a46', '#a26d3c', '#bc8752', '#99643a'];
        for (let y = 0; y < 8; y++) {
          const off = (y * 97) % 256;
          for (let x = -256; x < 256; x += 128) {
            ctx.fillStyle = tones[Math.floor(r() * tones.length)];
            ctx.fillRect(x + off, y * 32, 128, 32);
            ctx.fillStyle = 'rgba(60,35,15,0.35)';
            ctx.fillRect(x + off, y * 32, 2, 32);
          }
          ctx.fillStyle = 'rgba(60,35,15,0.4)';
          ctx.fillRect(0, y * 32, 256, 2);
          for (let i = 0; i < 40; i++) {
            ctx.fillStyle = 'rgba(70,40,20,0.12)';
            ctx.fillRect(r() * 256, y * 32 + 4 + r() * 24, 20 + r() * 40, 1);
          }
        }
      } else if (style === 'piso') {
        // porcelanato claro em placas grandes
        for (let y = 0; y < 2; y++)
          for (let x = 0; x < 2; x++) {
            ctx.fillStyle = shade('#e7e2da', 0.95 + r() * 0.08);
            ctx.fillRect(x * 128, y * 128, 128, 128);
          }
        ctx.strokeStyle = 'rgba(120,110,100,0.5)';
        ctx.lineWidth = 3;
        for (const p of [0, 128, 256]) {
          ctx.beginPath();
          ctx.moveTo(p, 0);
          ctx.lineTo(p, 256);
          ctx.moveTo(0, p);
          ctx.lineTo(256, p);
          ctx.stroke();
        }
      } else if (style === 'concreto') {
        ctx.fillStyle = '#9ca3a8';
        ctx.fillRect(0, 0, 256, 256);
        for (let i = 0; i < 4000; i++) {
          ctx.fillStyle = shade('#9ca3a8', 0.85 + r() * 0.3);
          ctx.fillRect(r() * 256, r() * 256, 2, 2);
        }
        ctx.fillStyle = 'rgba(60,64,70,0.35)';
        ctx.fillRect(0, 0, 256, 2);
        ctx.fillRect(0, 0, 2, 256);
      } else {
        // carpete
        ctx.fillStyle = '#4b5a78';
        ctx.fillRect(0, 0, 256, 256);
        for (let i = 0; i < 9000; i++) {
          ctx.fillStyle = shade('#4b5a78', 0.8 + r() * 0.4);
          ctx.fillRect(r() * 256, r() * 256, 1.5, 1.5);
        }
      }
    }
    return finish(c);
  });
}

/** Quadro branco com rabiscos de planejamento. */
export function whiteboardTexture(): THREE.CanvasTexture {
  return cached('whiteboard', () => {
    const [c, ctx] = canvas(256, 128);
    if (ctx) {
      ctx.fillStyle = '#f8fafc';
      ctx.fillRect(0, 0, 256, 128);
      const pens = ['#2563eb', '#dc2626', '#16a34a', '#111827'];
      ctx.lineWidth = 3;
      for (let i = 0; i < 6; i++) {
        ctx.strokeStyle = pens[i % pens.length];
        ctx.beginPath();
        ctx.moveTo(20, 20 + i * 16);
        ctx.lineTo(60 + ((i * 53) % 120), 20 + i * 16);
        ctx.stroke();
      }
      ctx.strokeStyle = '#16a34a';
      ctx.beginPath();
      ctx.moveTo(170, 110);
      ctx.lineTo(195, 80);
      ctx.lineTo(215, 92);
      ctx.lineTo(240, 40);
      ctx.stroke();
    }
    return finish(c, false);
  });
}

/** Tela acesa (monitor, fliperama, projetor). */
export function screenTexture(kind: 'desk' | 'arcade' | 'slide', accent: string): THREE.CanvasTexture {
  return cached(`screen-${kind}-${accent}`, () => {
    const [c, ctx] = canvas(128, 96);
    if (ctx) {
      if (kind === 'arcade') {
        ctx.fillStyle = '#0b1026';
        ctx.fillRect(0, 0, 128, 96);
        const cols = ['#f43f5e', '#facc15', '#22d3ee', '#a3e635'];
        for (let i = 0; i < 12; i++) {
          ctx.fillStyle = cols[i % 4];
          ctx.fillRect(10 + (i % 6) * 19, 14 + Math.floor(i / 6) * 14, 12, 8);
        }
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(58, 78, 14, 6);
      } else {
        ctx.fillStyle = kind === 'slide' ? '#ffffff' : '#0f172a';
        ctx.fillRect(0, 0, 128, 96);
        ctx.fillStyle = accent;
        ctx.fillRect(0, 0, 128, 14);
        const bars = [40, 58, 30, 70, 50];
        bars.forEach((h, i) => {
          ctx.fillStyle = i % 2 ? '#22c55e' : accent;
          ctx.fillRect(14 + i * 20, 86 - h, 12, h);
        });
      }
    }
    return finish(c, false);
  });
}
