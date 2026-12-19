// Particle bursts and confetti, drawn as plain dots and strips: the slice of Phaser's emitters v1's games used. The
// randomness comes from a seeded generator (contract §11). Nothing is emitted for players who prefer reduced motion.
import { prefersReducedMotion } from '../motion.ts';

export interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  /** Seconds left, and the total, for the fade. */
  life: number;
  readonly lifespan: number;
  readonly size: number;
  readonly color: string;
  readonly strip: boolean;
  rotation: number;
}

export interface Particles {
  /** A one-off burst of `count` dots from (x, y), outward at up to `speed` CSS px/s. */
  burst(x: number, y: number, color: string, options?: { count?: number; speed?: number }): void;
  /** Coloured strips falling over the width `width`, from above the top. */
  confetti(width: number, colors: readonly string[], count?: number): void;
  update(dt: number): void;
  draw(ctx: CanvasRenderingContext2D): void;
  clear(): void;
  readonly size: number;
}

/** The most particles alive at once `[A]`: a weak phone draws this many dots well inside a frame. */
export const MAX_PARTICLES = 400;
const GRAVITY = 120;

export function createParticles(options: { random: () => number; reducedMotion?: boolean }): Particles {
  const { random } = options;
  const still = options.reducedMotion ?? prefersReducedMotion();
  let alive: Particle[] = [];
  const add = (particle: Particle) => {
    if (still || alive.length >= MAX_PARTICLES) return;
    alive.push(particle);
  };
  const between = (min: number, max: number) => min + (max - min) * random();
  return {
    burst(x, y, color, { count = 14, speed = 180 } = {}) {
      for (let i = 0; i < count; i++) {
        const angle = random() * Math.PI * 2;
        const v = between(speed * 0.4, speed);
        const lifespan = between(0.28, 0.52);
        add({
          x,
          y,
          vx: Math.cos(angle) * v,
          vy: Math.sin(angle) * v,
          life: lifespan,
          lifespan,
          size: 4.4,
          color,
          strip: false,
          rotation: 0,
        });
      }
    },
    confetti(width, colors, count = 60) {
      for (let i = 0; i < count; i++)
        add({
          x: between(0, width),
          y: -10,
          vx: between(-60, 60),
          vy: between(160, 320),
          life: 2.2,
          lifespan: 2.2,
          size: between(5, 10),
          color: colors[Math.floor(random() * colors.length)] ?? '#000000',
          strip: true,
          rotation: random() * Math.PI * 2,
        });
    },
    update(dt) {
      for (const p of alive) {
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        if (p.strip) {
          p.vy += GRAVITY * dt;
          p.rotation += dt * 6;
        }
        p.life -= dt;
      }
      alive = alive.filter((p) => p.life > 0);
    },
    draw(ctx) {
      ctx.save();
      for (const p of alive) {
        const t = p.life / p.lifespan;
        ctx.fillStyle = p.color;
        if (p.strip) {
          ctx.globalAlpha = Math.min(1, t * 3);
          ctx.translate(p.x, p.y);
          ctx.rotate(p.rotation);
          ctx.fillRect(-p.size / 2, -p.size / 4, p.size, p.size / 2);
          ctx.rotate(-p.rotation);
          ctx.translate(-p.x, -p.y);
        } else {
          ctx.globalAlpha = t;
          ctx.beginPath();
          ctx.arc(p.x, p.y, p.size * t, 0, Math.PI * 2);
          ctx.fill();
        }
      }
      ctx.restore();
    },
    clear() {
      alive = [];
    },
    get size() {
      return alive.length;
    },
  };
}
