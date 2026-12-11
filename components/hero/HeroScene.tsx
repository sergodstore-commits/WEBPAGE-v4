'use client';
import { useEffect, useRef } from 'react';
import { homeHeroCards } from '@/lib/hero/presets';
import { TradingCard3D } from './TradingCard3D';
import styles from './hero.module.css';
export default function HeroScene({ running }: { running: boolean }) {
  const scene = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const root = scene.current,
      hero = root?.closest<HTMLElement>('[data-home-hero]');
    if (!root || !hero || !running || !matchMedia('(hover: hover) and (pointer: fine)').matches)
      return;
    let frame = 0,
      x = 0,
      y = 0;
    const move = (event: PointerEvent) => {
      x = event.clientX;
      y = event.clientY;
      if (frame) return;
      frame = requestAnimationFrame(() => {
        frame = 0;
        const rect = hero.getBoundingClientRect();
        root.style.setProperty(
          '--pointer-x',
          String(Math.max(-1, Math.min(1, ((x - rect.left) / rect.width) * 2 - 1))),
        );
        root.style.setProperty(
          '--pointer-y',
          String(Math.max(-1, Math.min(1, ((y - rect.top) / rect.height) * 2 - 1))),
        );
      });
    };
    const reset = () => {
      root.style.setProperty('--pointer-x', '0');
      root.style.setProperty('--pointer-y', '0');
    };
    hero.addEventListener('pointermove', move, { passive: true });
    hero.addEventListener('pointerleave', reset);
    return () => {
      cancelAnimationFrame(frame);
      hero.removeEventListener('pointermove', move);
      hero.removeEventListener('pointerleave', reset);
      reset();
    };
  }, [running]);
  return (
    <div ref={scene} className={styles.scene} aria-hidden="true">
      {homeHeroCards.map((card) => (
        <TradingCard3D key={card.id} card={card} />
      ))}
    </div>
  );
}
