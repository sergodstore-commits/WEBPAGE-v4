'use client';
import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { ArrowRight, ArrowUpRight, Pause, Play } from 'lucide-react';
import HeroScene from '@/components/hero/HeroScene';
import { useMotionPreferences } from '@/lib/motion/useMotionPreferences';
import HeroAtmosphere from './HeroAtmosphere';
import styles from './HomeHero.module.css';
export default function HomeHero() {
  const hero = useRef<HTMLElement>(null),
    { ready, paused, reduced, togglePaused } = useMotionPreferences(),
    [visible, setVisible] = useState(true),
    [foreground, setForeground] = useState(true);
  useEffect(() => {
    const sync = () => setForeground(!document.hidden);
    sync();
    document.addEventListener('visibilitychange', sync);
    const observer = new IntersectionObserver(([entry]) => setVisible(entry.isIntersecting), {
      threshold: 0.05,
    });
    if (hero.current) observer.observe(hero.current);
    return () => {
      observer.disconnect();
      document.removeEventListener('visibilitychange', sync);
    };
  }, []);
  const running = ready && !paused && !reduced && visible && foreground;
  return (
    <section
      ref={hero}
      className={styles.hero}
      aria-labelledby="home-hero-heading"
      data-testid="home-hero"
      data-home-hero
      data-motion={running ? 'running' : reduced ? 'reduced' : 'paused'}
    >
      <HeroAtmosphere cycle={0} />
      <HeroScene running={running} />
      <div className={styles.content}>
        <p className={styles.eyebrow}>
          <span />
          TU TIENDA TCG EN COPIAPÓ
        </p>
        <h1 id="home-hero-heading" className={styles.heading}>
          <span>Tu próxima partida</span>
          <span>
            empieza <em>aquí.</em>
          </span>
        </h1>
        <p className={styles.description}>
          Cartas, nuevas ediciones y accesorios para vivir tu próxima partida con SERGOD STORE.
        </p>
        <div className={styles.actions}>
          <Link href="/tienda" className={styles.primary}>
            Explorar la tienda <ArrowRight size={18} />
          </Link>
          <Link href="/tienda?tipo=preventa" className={styles.secondary}>
            Ver preventas <ArrowUpRight size={18} />
          </Link>
        </div>
        <nav className={styles.categories} aria-label="Explorar por juego">
          <Link href="/tienda?grupo=yugioh">
            Yu-Gi-Oh! <ArrowUpRight size={14} />
          </Link>
          <span aria-hidden="true" />
          <Link href="/tienda?categoria=Mitos%20y%20Leyendas">
            Mitos y Leyendas <ArrowUpRight size={14} />
          </Link>
        </nav>
      </div>
      <div className={styles.bottom}>
        <span className={styles.caption}>SERGOD STORE · COPIAPÓ</span>
        <button
          type="button"
          className={styles.pause}
          onClick={togglePaused}
          disabled={reduced || !ready}
          aria-pressed={paused}
          aria-label={
            reduced ? 'Movimiento reducido' : paused ? 'Activar movimiento' : 'Pausar movimiento'
          }
        >
          {paused || reduced ? <Play size={13} /> : <Pause size={13} />}
          <span>
            {reduced ? 'Movimiento reducido' : paused ? 'Activar movimiento' : 'Pausar movimiento'}
          </span>
        </button>
      </div>
    </section>
  );
}
