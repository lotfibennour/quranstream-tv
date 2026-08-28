import { useEffect, useRef, type CSSProperties } from 'react';
import type { BackgroundMotion as Motion } from '../design/design';
import './BackgroundMotion.css';

/**
 * A still wallpaper, given movement.
 *
 * A photograph held perfectly still for the length of a surah reads as a
 * stalled video rather than as a chosen image, so these add just enough life
 * to convince the eye something is running — and no more. The whole design
 * brief here is RESTRAINT: everything below is slow enough that you cannot
 * watch it move, only notice afterwards that it has.
 *
 * Three rules keep them from turning gaudy:
 *
 *   1. Nothing completes a cycle in less than ~20 seconds. Anything faster
 *      draws the eye away from the scripture, which is the one thing on screen
 *      that matters.
 *   2. Particles are small, few, and low-contrast. A hundred bright dots is a
 *      screensaver; forty dim ones at varied depths is atmosphere.
 *   3. Transforms and opacity only — both composite on the GPU. A TV box has
 *      little to spare, and the recitation must never stutter for a decoration.
 *
 * The transform effects are CSS animations, because the compositor runs them
 * off the main thread. The particle effects are one canvas, because forty
 * animated DOM nodes is forty layers to composite.
 */

interface Props {
  motion: Motion;
  /** 0..1, scaling amplitude and speed. */
  strength: number;
  /** The wallpaper itself. */
  src: string;
  /** Extra scale so the image covers a panel of a different aspect. */
  fill?: number;
}

/** Motions drawn by CSS on the image itself. */
const TRANSFORM_MOTIONS = new Set<Motion>(['zoom-in', 'zoom-out', 'breathe', 'pan']);

/** Motions drawn as particles over the image. */
const PARTICLE_MOTIONS = new Set<Motion>(['dust', 'snow', 'stars']);

/**
 * One particle's state. Positions are FRACTIONS of the canvas, not pixels, so
 * a resize does not scatter everything — the same reason the design's own
 * geometry is canvas-relative.
 */
interface Particle {
  x: number;
  y: number;
  /** Radius in pixels at 1080p, scaled with the canvas. */
  r: number;
  /** Fall speed, fractions of the canvas height per second. */
  vy: number;
  /** Lateral drift. */
  vx: number;
  /** 0..1 */
  alpha: number;
  /** Phase for per-particle twinkle and sway, so nothing moves in lockstep. */
  phase: number;
}

/**
 * The look of each particle field.
 *
 * `count` is deliberately low. The temptation is always more, and more is
 * always what makes it look cheap.
 */
const FIELDS: Record<
  string,
  {
    count: number;
    /** Radius range in px at 1080p. */
    size: [number, number];
    /** Fall speed range, canvas heights per second. */
    speed: [number, number];
    alpha: [number, number];
    colour: string;
    /** Lateral sway amplitude, canvas widths. */
    sway: number;
    /** Whether alpha oscillates rather than staying put. */
    twinkle: boolean;
  }
> = {
  /*
   * Dust in a light shaft: barely falling, mostly hanging. Warm, because cool
   * motes over a warm photograph read as dirt on the lens.
   */
  dust: {
    count: 42,
    size: [0.8, 2.4],
    speed: [0.004, 0.012],
    alpha: [0.12, 0.4],
    colour: '255, 246, 224',
    sway: 0.018,
    twinkle: true,
  },
  /*
   * Snow: larger, faster, and swaying wide enough to read as falling through
   * air rather than dropping down a wire.
   */
  snow: {
    count: 70,
    size: [1.2, 3.6],
    speed: [0.02, 0.055],
    alpha: [0.25, 0.7],
    colour: '255, 255, 255',
    sway: 0.05,
    twinkle: false,
  },
  /*
   * Stars: no fall at all, only a slow twinkle. Fewer and dimmer than instinct
   * says, because a night sky is mostly empty.
   */
  stars: {
    count: 55,
    size: [0.6, 1.8],
    speed: [0, 0.001],
    alpha: [0.15, 0.75],
    colour: '226, 238, 255',
    sway: 0,
    twinkle: true,
  },
};

const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

export function BackgroundMotion({ motion, strength, src, fill = 1 }: Props) {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  /*
   * The particle field.
   *
   * One canvas, one rAF loop, and positions integrated from elapsed time
   * rather than incremented per frame — so the field drifts at the same rate
   * whether the device manages 60fps or 24.
   */
  useEffect(() => {
    if (!PARTICLE_MOTIONS.has(motion)) return;
    const canvas = canvasRef.current;
    if (!canvas) return;

    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    // Honour the viewer's own setting: motion here is decoration, and it is
    // exactly what "reduce motion" is asking to be spared.
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;

    const field = FIELDS[motion]!;
    const count = Math.round(field.count * lerp(0.45, 1, strength));

    const particles: Particle[] = Array.from({ length: count }, () => ({
      x: Math.random(),
      y: Math.random(),
      r: lerp(field.size[0], field.size[1], Math.random()),
      vy: lerp(field.speed[0], field.speed[1], Math.random()) * lerp(0.4, 1.3, strength),
      vx: (Math.random() - 0.5) * field.sway * lerp(0.4, 1.3, strength),
      alpha: lerp(field.alpha[0], field.alpha[1], Math.random()),
      phase: Math.random() * Math.PI * 2,
    }));

    let frame = 0;
    let last = performance.now();
    let w = 0;
    let h = 0;

    const resize = () => {
      const rect = canvas.getBoundingClientRect();
      /*
       * Capped at 1x rather than devicePixelRatio. These are soft, blurred
       * dots — there is nothing for a retina buffer to resolve, and a 2x
       * canvas is four times the fill rate on a device that has none to spare.
       */
      w = canvas.width = Math.max(1, Math.round(rect.width));
      h = canvas.height = Math.max(1, Math.round(rect.height));
    };
    resize();

    const observer = new ResizeObserver(resize);
    observer.observe(canvas);

    const tick = (now: number) => {
      frame = requestAnimationFrame(tick);
      const dt = Math.min((now - last) / 1000, 0.1);
      last = now;

      ctx.clearRect(0, 0, w, h);
      // Scale radii with the panel, so a phone does not get 1080p-sized motes.
      const scale = h / 1080;

      for (const p of particles) {
        p.y += p.vy * dt;
        p.x += p.vx * dt;
        p.phase += dt;

        // Wrap rather than respawn: a field that recycles particles never
        // shows a gap where a batch died together.
        if (p.y > 1.02) {
          p.y = -0.02;
          p.x = Math.random();
        }
        if (p.x > 1.02) p.x = -0.02;
        if (p.x < -0.02) p.x = 1.02;

        /*
         * Sway is a sine of the particle's own phase, not of clock time — so
         * each drifts on its own rhythm instead of the whole field breathing
         * together, which is the tell that gives away a cheap effect.
         */
        const swayX = field.sway ? Math.sin(p.phase * 0.6) * field.sway : 0;

        const alpha = field.twinkle
          ? p.alpha * (0.55 + 0.45 * Math.sin(p.phase * 0.9))
          : p.alpha;

        const x = (p.x + swayX) * w;
        const y = p.y * h;
        const r = Math.max(0.4, p.r * scale);

        /*
         * A radial gradient rather than a hard circle. A crisp dot reads as a
         * dead pixel; a soft one reads as something out of focus, which is
         * what a mote in front of a photographed scene actually is.
         */
        const grad = ctx.createRadialGradient(x, y, 0, x, y, r * 2.5);
        grad.addColorStop(0, `rgba(${field.colour}, ${alpha})`);
        grad.addColorStop(1, `rgba(${field.colour}, 0)`);
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.arc(x, y, r * 2.5, 0, Math.PI * 2);
        ctx.fill();
      }
    };

    frame = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(frame);
      observer.disconnect();
    };
  }, [motion, strength]);

  /*
   * Transform motions ride on CSS custom properties, so the keyframes below
   * stay fixed and only their amplitude and duration change with `strength`.
   * A keyframe rebuilt per render would restart the animation on every edit.
   */
  const style: CSSProperties = {
    transform: `scale(${fill})`,
    ['--bgm-amount' as string]: String(lerp(0.03, 0.12, strength)),
    ['--bgm-seconds' as string]: `${Math.round(lerp(80, 34, strength))}s`,
    ['--bgm-fill' as string]: String(fill),
  };

  const animated = TRANSFORM_MOTIONS.has(motion);

  return (
    <>
      <img
        className={animated ? `bgm-img bgm-img--${motion}` : 'bgm-img'}
        style={style}
        src={src}
        alt=""
        aria-hidden="true"
      />
      {PARTICLE_MOTIONS.has(motion) && <canvas className="bgm-canvas" ref={canvasRef} />}
      {/*
        Beams and glow are pure CSS over the image: a moving gradient wash and
        a slow luminance breath. Both are overlays rather than filters on the
        image, so neither forces the picture to re-rasterise every frame.
      */}
      {motion === 'beams' && <div className="bgm-beams" style={style} />}
      {motion === 'glow' && <div className="bgm-glow" style={style} />}
    </>
  );
}
