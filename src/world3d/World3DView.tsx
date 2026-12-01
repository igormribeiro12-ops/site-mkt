// Monta o mundo 3D (o escritório ou a cidade, carregados só quando precisa) e
// mostra o aviso de interação, o menu do objeto e a ajuda dos controles.

import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { Keyboard, Loader2, MousePointerClick, X } from 'lucide-react';
import { cityLabel } from '../game/geo';
import { useActiveGame } from '../state/GameContext';
import { patch3d, world3dStore } from './store';

export function World3DView({ place, onFail }: { place: 'office' | 'city'; onFail: () => void }) {
  const host = useRef<HTMLDivElement>(null);
  const ui = useSyncExternalStore(world3dStore.subscribe, world3dStore.get);
  const { game } = useActiveGame();
  const [help, setHelp] = useState(true);

  useEffect(() => {
    let world: { dispose: () => void } | null = null;
    let cancelled = false;
    patch3d({ loading: true, failed: false, menu: null, prompt: null });
    const load = place === 'city' ? import('./CityWorld3D').then((m) => m.CityWorld3D) : import('./OfficeWorld3D').then((m) => m.OfficeWorld3D);
    load
      .then((World) => {
        if (cancelled || !host.current) return;
        const w = new World(host.current);
        try {
          w.start();
          world = w;
        } catch (err) {
          console.error('Mundo 3D não iniciou; usando o modo 2D.', err);
          w.dispose();
          patch3d({ failed: true, loading: false });
          onFail();
        }
      })
      .catch((err) => {
        console.error('Mundo 3D não carregou; usando o modo 2D.', err);
        patch3d({ failed: true, loading: false });
        onFail();
      });
    const t = window.setTimeout(() => setHelp(false), 9000);
    return () => {
      cancelled = true;
      window.clearTimeout(t);
      world?.dispose();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <div className="absolute inset-0" data-testid={place === 'city' ? 'city-3d' : 'office-3d'}>
      <div ref={host} className="absolute inset-0" />
      {ui.loading && (
        <div className="absolute inset-0 flex items-center justify-center bg-ink-950/70 text-slate-200">
          <Loader2 className="mr-2 size-5 animate-spin" aria-hidden /> {place === 'city' ? 'Carregando a cidade…' : 'Carregando o escritório…'}
        </div>
      )}
      {ui.prompt && !ui.menu && (
        <div className="pointer-events-none absolute inset-x-0 bottom-28 z-20 flex justify-center px-3">
          <p className="rounded-full border border-white/15 bg-ink-950/85 px-4 py-2 text-sm font-semibold text-white shadow-xl backdrop-blur">
            <kbd className="mr-2 rounded bg-white/15 px-1.5 py-0.5 text-xs">E</kbd>
            {ui.prompt}
          </p>
        </div>
      )}
      {ui.menu && (
        <div className="absolute inset-x-0 bottom-28 z-30 flex justify-center px-3">
          <div role="dialog" aria-label={ui.menu.title} className="w-full max-w-sm animate-scale-in rounded-2xl border border-white/10 bg-ink-900/95 p-3 shadow-2xl backdrop-blur">
            <div className="mb-2 flex items-center justify-between">
              <p className="font-display font-bold text-white">{ui.menu.title}</p>
              <button type="button" onClick={() => patch3d({ menu: null })} className="rounded-lg p-1 text-slate-400 hover:bg-white/10 hover:text-white" aria-label="Fechar">
                <X className="size-4" />
              </button>
            </div>
            <div className="space-y-1.5">
              {ui.menu.options.map((o, i) => (
                <button
                  key={o.label}
                  type="button"
                  autoFocus={i === 0}
                  onClick={() => {
                    patch3d({ menu: null });
                    o.run();
                  }}
                  className="w-full rounded-xl bg-white/[0.05] px-3 py-2 text-left text-sm font-semibold text-slate-100 transition hover:bg-violet-500/30"
                >
                  {o.label}
                </button>
              ))}
            </div>
          </div>
        </div>
      )}
      <div className="pointer-events-none absolute bottom-24 left-2 z-20 max-w-xs sm:left-3">
        {help ? (
          <div className="pointer-events-auto rounded-2xl border border-white/10 bg-ink-950/80 p-3 text-xs text-slate-300 shadow-xl backdrop-blur">
            <p className="mb-1 flex items-center gap-1.5 font-bold text-white">
              <Keyboard className="size-4" aria-hidden /> {place === 'city' ? 'Controles da cidade 3D' : 'Controles do escritório 3D'}
            </p>
            <p>WASD ou setas: andar · Shift: correr · E: entrar ou falar</p>
            <p className="flex items-center gap-1">
              <MousePointerClick className="size-3.5" aria-hidden /> Clique para ir até um lugar · arraste para girar · roda do mouse: zoom
            </p>
            <button type="button" className="mt-1 text-violet-300 underline" onClick={() => setHelp(false)}>
              entendi
            </button>
          </div>
        ) : (
          <button type="button" onClick={() => setHelp(true)} className="pointer-events-auto rounded-full bg-ink-950/70 px-2.5 py-1 text-[11px] text-slate-400 hover:text-white">
            Controles
          </button>
        )}
        {place === 'city' && (
          <p className="mt-1 rounded-full bg-ink-950/60 px-2.5 py-1 text-[10px] text-slate-400">
            Cidade inspirada em {cityLabel(game.homeCity)} · representação aproximada, lugares fictícios
          </p>
        )}
      </div>
    </div>
  );
}
