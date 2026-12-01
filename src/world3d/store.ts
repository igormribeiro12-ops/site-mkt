// Estado da interface da cidade 3D (aviso de interação e menu do prédio).

import { createStore } from '../state/store';
import type { PlaceOption } from '../world/cityPlaces';

export interface World3DUi {
  /** Prédio perto da porta: mostra "E · Entrar na empresa". */
  prompt: string | null;
  menu: { title: string; options: PlaceOption[] } | null;
  /** O 3D não pôde iniciar (sem WebGL). */
  failed: boolean;
  loading: boolean;
}

export const world3dStore = createStore<World3DUi>({ prompt: null, menu: null, failed: false, loading: true });

export function patch3d(p: Partial<World3DUi>) {
  world3dStore.set((s) => ({ ...s, ...p }));
}
