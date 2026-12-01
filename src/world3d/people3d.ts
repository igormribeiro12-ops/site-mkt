// Pessoas do escritório 3D: andam por um caminho, sentam, trabalham, falam
// (balão) e mostram emoções. Equivale ao Actor da cena 2D.

import * as THREE from 'three';
import type { Look } from '../world/art/characters';
import { type CharPose, type Character, disposeObject, labelSprite, makeCharacter } from './models';
import type { Vec2 } from './officeLayout';

export type Face = 'up' | 'down' | 'left' | 'right';

const EMOTES: Record<string, string> = {
  heart: '❤',
  star: '★',
  bag: '🛍',
  idea: '💡',
  question: '?',
  angry: '💢',
  alert: '!',
};

export function faceToAngle(face: Face): number {
  return face === 'up' ? Math.PI : face === 'down' ? 0 : face === 'left' ? -Math.PI / 2 : Math.PI / 2;
}

export class Person {
  readonly ch: Character;
  readonly look: Look;
  /** Velocidade em metros por segundo (multiplicada pela velocidade do jogo). */
  speed = 2.6;
  /** Altura do corpo (assento) quando sentado. */
  baseY = 0;
  /** Andando sem sair do lugar (esteira). */
  inPlaceWalk = false;
  /** Animação de passos sem caminho (jogador andando pelo teclado): 1 anda, 2 corre. */
  stepping = 0;
  private path: Vec2[] = [];
  private onArrive: (() => void) | null = null;
  private bubble: THREE.Sprite | null = null;
  private bubbleTimer = 0;
  private emoteSprite: THREE.Sprite | null = null;
  private emoteTimer = 0;
  private label: THREE.Sprite | null = null;
  private removed = false;
  private heading = 0;
  private targetHeading = 0;

  constructor(
    private parent: THREE.Object3D,
    look: Look,
    x: number,
    z: number,
    name = '',
    labelBg = 'rgba(15,11,36,0.78)',
  ) {
    this.look = look;
    this.ch = makeCharacter(look);
    this.ch.root.position.set(x, 0, z);
    this.ch.root.traverse((o) => (o.userData.person = this));
    parent.add(this.ch.root);
    if (name) {
      this.label = labelSprite(name, 0.26, { bg: labelBg });
      this.label.position.set(0, 2.08, 0);
      this.ch.root.add(this.label);
    }
  }

  get root(): THREE.Group {
    return this.ch.root;
  }
  get x() {
    return this.ch.root.position.x;
  }
  get z() {
    return this.ch.root.position.z;
  }
  get moving() {
    return this.path.length > 0;
  }
  get destroyed() {
    return this.removed;
  }
  get visible() {
    return this.ch.root.visible;
  }
  set visible(v: boolean) {
    this.ch.root.visible = v;
  }
  get pose(): CharPose {
    return this.ch.pose;
  }

  setPosition(x: number, z: number) {
    this.ch.root.position.x = x;
    this.ch.root.position.z = z;
  }

  /** Olha para uma direção da grade (ou um ângulo). */
  face(face: Face | number) {
    this.targetHeading = typeof face === 'number' ? face : faceToAngle(face);
  }

  lookAt(x: number, z: number) {
    this.targetHeading = Math.atan2(x - this.x, z - this.z);
  }

  walk(points: Vec2[], onArrive?: () => void) {
    this.stand();
    this.path = points.map((p) => ({ ...p }));
    this.onArrive = onArrive ?? null;
    if (!this.path.length) {
      const cb = this.onArrive;
      this.onArrive = null;
      cb?.();
    }
  }

  stop() {
    this.path = [];
    this.onArrive = null;
  }

  /** Volta a ficar em pé (sai do assento). */
  stand(face?: Face) {
    this.ch.setPose('stand');
    this.baseY = 0;
    this.inPlaceWalk = false;
    if (face) this.face(face);
  }

  setPose(pose: CharPose, face?: Face) {
    this.ch.setPose(pose);
    if (face) this.face(face);
  }

  say(text: string, ms = 2600) {
    this.clearBubble();
    this.bubble = labelSprite(text, 0.36, { bg: 'rgba(255,255,255,0.95)', color: '#111827' });
    this.bubble.position.set(0, 2.55, 0);
    this.ch.root.add(this.bubble);
    this.bubbleTimer = ms;
  }

  emote(icon: string, ms = 1800) {
    if (this.emoteSprite) {
      this.ch.root.remove(this.emoteSprite);
      disposeObject(this.emoteSprite);
    }
    this.emoteSprite = labelSprite(EMOTES[icon] ?? icon, 0.42, { bg: 'rgba(255,255,255,0.92)', color: icon === 'angry' ? '#dc2626' : icon === 'heart' ? '#e11d48' : '#7c3aed' });
    this.emoteSprite.position.set(0.35, 2.35, 0);
    this.ch.root.add(this.emoteSprite);
    this.emoteTimer = ms;
  }

  private clearBubble() {
    if (!this.bubble) return;
    this.ch.root.remove(this.bubble);
    disposeObject(this.bubble);
    this.bubble = null;
  }

  /** dt em segundos; time = velocidade do jogo (0 = pausado). */
  update(dt: number, time = 1) {
    if (this.removed) return;
    let walking = false;
    if (this.path.length && time > 0) {
      const target = this.path[0];
      const dx = target.x - this.x;
      const dz = target.z - this.z;
      const dist = Math.hypot(dx, dz);
      const step = this.speed * time * dt;
      if (dist <= step) {
        this.setPosition(target.x, target.z);
        this.path.shift();
        if (!this.path.length) {
          const cb = this.onArrive;
          this.onArrive = null;
          cb?.();
          if (this.removed) return;
        }
      } else {
        this.setPosition(this.x + (dx / dist) * step, this.z + (dz / dist) * step);
        this.targetHeading = Math.atan2(dx, dz);
        walking = true;
      }
    }
    let diff = this.targetHeading - this.heading;
    diff = Math.atan2(Math.sin(diff), Math.cos(diff));
    this.heading += diff * Math.min(1, dt * 12);
    this.ch.root.rotation.y = this.heading;
    const root = this.ch.root.position;
    root.y += (this.baseY - root.y) * Math.min(1, dt * 14);
    const animTime = time > 0 ? Math.min(2, Math.max(1, time)) : 0;
    const gait = this.stepping || (walking || (this.inPlaceWalk && time > 0) ? (time > 2 ? 2 : 1) : 0);
    this.ch.animate(dt * (this.stepping ? 1 : animTime || 1), gait);
    if (this.bubble) {
      this.bubbleTimer -= dt * 1000;
      if (this.bubbleTimer <= 0) this.clearBubble();
    }
    if (this.emoteSprite) {
      this.emoteTimer -= dt * 1000;
      this.emoteSprite.position.y = 2.35 + Math.min(0.15, (1800 - this.emoteTimer) / 4000);
      if (this.emoteTimer <= 0) {
        this.ch.root.remove(this.emoteSprite);
        disposeObject(this.emoteSprite);
        this.emoteSprite = null;
      }
    }
  }

  destroy() {
    if (this.removed) return;
    this.removed = true;
    this.parent.remove(this.ch.root);
    disposeObject(this.ch.root);
  }
}
