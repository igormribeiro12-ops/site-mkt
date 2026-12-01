// Monta o mundo do jogo dentro de um elemento React (ocupa toda a área do mundo):
// 3D (Three.js) quando há aceleração de vídeo, senão o jogo 2D (Phaser).

import { useEffect, useRef, useState } from 'react';
import Phaser from 'phaser';
import { useUi } from '../state/GameContext';
import { uiStore } from '../state/store';
import { World3DView } from '../world3d/World3DView';
import { supportsWebGL3D } from '../world3d/support';
import { CityScene } from './scenes/CityScene';
import { OfficeScene } from './scenes/OfficeScene';

/**
 * Usa WebGL quando há aceleração de vídeo. Se o navegador só oferece WebGL
 * por software (muito lento), desenha com Canvas 2D.
 */
function pickRenderer(): number {
  const forced = new URLSearchParams(window.location.search).get('renderer');
  if (forced === 'canvas') return Phaser.CANVAS;
  if (forced === 'webgl') return Phaser.WEBGL;
  try {
    const probe = document.createElement('canvas');
    const gl = probe.getContext('webgl', { failIfMajorPerformanceCaveat: true }) as WebGLRenderingContext | null;
    if (!gl) return Phaser.CANVAS;
    const info = gl.getExtension('WEBGL_debug_renderer_info');
    const name = info ? String(gl.getParameter(info.UNMASKED_RENDERER_WEBGL)) : '';
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    if (/swiftshader|llvmpipe|software|basic render/i.test(name)) return Phaser.CANVAS;
    return Phaser.WEBGL;
  } catch {
    return Phaser.CANVAS;
  }
}

/**
 * Mundo do jogo: o escritório e a cidade em 3D (Three.js).
 * Sem aceleração de vídeo (ou se o 3D falhar), tudo volta para o 2D (Phaser).
 */
export function GameCanvas({ className }: { className?: string }) {
  const scene = useUi((u) => u.scene);
  const [use3D, setUse3D] = useState(() => supportsWebGL3D());
  return (
    <div className={className} data-testid="game-canvas">
      {use3D ? <World3DView key={scene} place={scene} onFail={() => setUse3D(false)} /> : <PhaserHost />}
    </div>
  );
}

function PhaserHost() {
  const host = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const parent = host.current;
    if (!parent) return;
    const first = uiStore.get().scene === 'city' ? CityScene : OfficeScene;
    const other = first === OfficeScene ? CityScene : OfficeScene;
    let game: Phaser.Game | null = null;
    // Espera as fontes carregarem para os textos do cenário saírem certos.
    const start = () => {
      if (!host.current) return;
      game = new Phaser.Game({
        type: pickRenderer(),
        parent,
        backgroundColor: '#05070f',
        scale: { mode: Phaser.Scale.RESIZE, width: parent.clientWidth || 800, height: parent.clientHeight || 600 },
        render: { antialias: true, antialiasGL: false, roundPixels: false, powerPreference: 'high-performance' },
        scene: [first, other],
        banner: false,
        input: { keyboard: { target: window } },
        audio: { noAudio: true },
      });
      if (import.meta.env.DEV) (window as unknown as Record<string, unknown>).__phaser = game;
    };
    let cancelled = false;
    const fonts = document.fonts?.ready ?? Promise.resolve();
    Promise.race([fonts, new Promise((r) => setTimeout(r, 800))]).then(() => {
      if (!cancelled) start();
    });
    return () => {
      cancelled = true;
      game?.destroy(true);
    };
  }, []);

  return <div ref={host} className="absolute inset-0" />;
}
