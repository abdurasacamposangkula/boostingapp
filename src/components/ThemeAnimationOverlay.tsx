import { useEffect, useState } from 'react';
import { normalizeThemePreset, type ThemePresetId } from '../lib/app-themes.ts';

interface ThemeAnimationOverlayProps {
  theme?: string | null;
}

const SNOWFLAKES = [
  { left: '4%', size: 6, dur: '9s', delay: '-1s', opacity: 0.72 },
  { left: '11%', size: 4, dur: '12s', delay: '-4s', opacity: 0.55 },
  { left: '18%', size: 7, dur: '10.5s', delay: '-2s', opacity: 0.68 },
  { left: '25%', size: 5, dur: '13s', delay: '-6s', opacity: 0.5 },
  { left: '32%', size: 8, dur: '11s', delay: '-3s', opacity: 0.78 },
  { left: '39%', size: 4, dur: '14s', delay: '-8s', opacity: 0.45 },
  { left: '46%', size: 6, dur: '9.5s', delay: '-5s', opacity: 0.7 },
  { left: '53%', size: 5, dur: '12.5s', delay: '-1.5s', opacity: 0.6 },
  { left: '60%', size: 7, dur: '10s', delay: '-7s', opacity: 0.72 },
  { left: '67%', size: 4, dur: '13.5s', delay: '-3.5s', opacity: 0.52 },
  { left: '74%', size: 6, dur: '11.5s', delay: '-9s', opacity: 0.66 },
  { left: '81%', size: 5, dur: '9.8s', delay: '-2.5s', opacity: 0.6 },
  { left: '88%', size: 7, dur: '12.2s', delay: '-5.5s', opacity: 0.74 },
  { left: '94%', size: 4, dur: '10.8s', delay: '-4.2s', opacity: 0.58 },
  { left: '15%', size: 5, dur: '15s', delay: '-10s', opacity: 0.42 },
  { left: '50%', size: 6, dur: '13.2s', delay: '-11s', opacity: 0.56 },
  { left: '70%', size: 5, dur: '14.5s', delay: '-6.5s', opacity: 0.48 },
  { left: '85%', size: 6, dur: '11.2s', delay: '-8.2s', opacity: 0.62 },
] as const;

const LIGHT_COLORS = ['#ef4444', '#22c55e', '#facc15', '#f97316', '#38bdf8'] as const;

export function ThemeAnimationOverlay({ theme }: ThemeAnimationOverlayProps) {
  const [active, setActive] = useState<ThemePresetId>(() => normalizeThemePreset(theme));

  useEffect(() => {
    setActive(normalizeThemePreset(theme));
  }, [theme]);

  useEffect(() => {
    const onPreview = (ev: Event) => {
      const detail = (ev as CustomEvent<string>).detail;
      setActive(normalizeThemePreset(detail));
    };
    window.addEventListener('chocoph:theme-preview', onPreview);
    return () => window.removeEventListener('chocoph:theme-preview', onPreview);
  }, []);

  if (active === 'christmas') {
    return (
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 z-[5] overflow-hidden select-none"
      >
        {/* Twinkling top holiday lights garland */}
        <div className="flex items-start justify-around w-full px-1 -mt-0.5">
          {Array.from({ length: 18 }).map((_, idx) => {
            const color = LIGHT_COLORS[idx % LIGHT_COLORS.length]!;
            return (
              <span
                key={idx}
                className="theme-light-bulb rounded-full"
                style={{
                  backgroundColor: color,
                  color,
                  animationDelay: `${(idx % 5) * 0.35}s`,
                }}
              />
            );
          })}
        </div>

        {/* Soft drifting GPU-accelerated snowfall */}
        {SNOWFLAKES.map((flake, idx) => (
          <span
            key={idx}
            className="theme-snowflake rounded-full bg-white dark:bg-sky-100 shadow-[0_0_8px_rgba(255,255,255,0.9)]"
            style={{
              left: flake.left,
              width: `${flake.size}px`,
              height: `${flake.size}px`,
              opacity: flake.opacity,
              animationDuration: flake.dur,
              animationDelay: flake.delay,
            }}
          />
        ))}
      </div>
    );
  }

  if (active === 'spiderman') {
    return (
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 z-[5] overflow-hidden select-none"
      >
        {/* Top-left pulsing comic web SVG */}
        <svg
          viewBox="0 0 220 220"
          className="theme-web-pulse absolute -top-2 -left-2 h-40 w-40 sm:h-52 sm:w-52 text-red-600/30 dark:text-red-500/35"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.6"
        >
          <path d="M0 0 L220 40 M0 0 L205 110 M0 0 L165 170 M0 0 L105 210 M0 0 L40 220" />
          <path d="M46 8 Q34 30 10 48" />
          <path d="M90 16 Q72 60 20 92" />
          <path d="M135 24 Q108 88 28 138" />
          <path d="M180 32 Q144 118 36 184" />
        </svg>

        {/* Top-right pulsing comic web SVG */}
        <svg
          viewBox="0 0 220 220"
          className="theme-web-pulse absolute -top-2 -right-2 h-40 w-40 sm:h-52 sm:w-52 -scale-x-100 text-blue-700/28 dark:text-blue-400/30"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.6"
          style={{ animationDelay: '1.2s' }}
        >
          <path d="M0 0 L220 40 M0 0 L205 110 M0 0 L165 170 M0 0 L105 210 M0 0 L40 220" />
          <path d="M46 8 Q34 30 10 48" />
          <path d="M90 16 Q72 60 20 92" />
          <path d="M135 24 Q108 88 28 138" />
          <path d="M180 32 Q144 118 36 184" />
        </svg>

        {/* Gently swaying spider silhouette on a silk thread */}
        <div className="theme-spider-drop absolute top-0 right-10 sm:right-20 flex flex-col items-center">
          <span className="block w-[1.5px] h-16 sm:h-24 bg-gradient-to-b from-slate-400/70 to-red-500/80" />
          <svg
            viewBox="0 0 48 48"
            className="h-7 w-7 sm:h-8 sm:w-8 -mt-0.5 text-red-600 dark:text-red-500 drop-shadow-[0_4px_10px_rgba(220,38,38,0.45)]"
            fill="currentColor"
          >
            <ellipse cx="24" cy="24" rx="5.5" ry="7.5" />
            <circle cx="24" cy="14" r="3.6" />
            <path
              d="M19 20 C11 16, 8 11, 6 7 M19 23 C10 21, 6 20, 4 19 M19 26 C11 28, 8 31, 6 35 M19 29 C13 34, 11 39, 10 43 M29 20 C37 16, 40 11, 42 7 M29 23 C38 21, 42 20, 44 19 M29 26 C37 28, 40 31, 42 35 M29 29 C35 34, 37 39, 38 43"
              fill="none"
              stroke="currentColor"
              strokeWidth="2.4"
              strokeLinecap="round"
            />
          </svg>
        </div>

        {/* Subtle red/blue ambient pulse streaks */}
        <div className="theme-spider-glow absolute inset-x-0 bottom-0 h-28 bg-gradient-to-t from-red-600/8 via-blue-600/5 to-transparent" />
      </div>
    );
  }

  return null;
}
