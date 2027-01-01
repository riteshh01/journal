'use client';

import React, { useEffect, useRef, useState } from 'react';
import { useTheme } from '../../hooks/useTheme';

const SNOW_CONFIG = {
  areaPerFlake: 11000,
  minCount: 50,
  maxCount: 160,
  mobileBreakpoint: 640,
  mobileMinCount: 30,
  mobileMaxCount: 70,
  mobileAreaScale: 0.75,
  minRadius: 0.6,
  maxRadius: 2.0,
  minSpeed: 18,
  maxSpeed: 58,
  wind: 9,
  swayAmpMin: 8,
  swayAmpMax: 20,
  swayFreqMin: 0.4,
  swayFreqMax: 0.95,
  minOpacity: 0.18,
  maxOpacity: 0.88,
  maxDpr: 2,
  resizeDebounceMs: 150,
  zIndex: 40,
} as const;

interface Snowflake {
  x: number;
  y: number;
  radius: number;
  speedY: number;
  windFactor: number;
  driftAmp: number;
  driftFreq: number;
  phase: number;
  opacity: number;
  iceTint: boolean;
  softGlow: boolean;
}

function lerp(min: number, max: number, t: number): number {
  return min + (max - min) * t;
}

function computeFlakeCount(width: number, height: number): number {
  const areaCount = Math.round((width * height) / SNOW_CONFIG.areaPerFlake);
  if (width < SNOW_CONFIG.mobileBreakpoint) {
    const mobileCount = Math.round(areaCount * SNOW_CONFIG.mobileAreaScale);
    return Math.min(
      SNOW_CONFIG.mobileMaxCount,
      Math.max(SNOW_CONFIG.mobileMinCount, mobileCount)
    );
  }
  return Math.min(SNOW_CONFIG.maxCount, Math.max(SNOW_CONFIG.minCount, areaCount));
}

function createFlake(width: number, height: number, randomY: boolean): Snowflake {
  // Depth in [0, 1]: smaller/slower/dimmer (farther) to slightly larger/faster/brighter (nearer)
  const depth = Math.pow(Math.random(), 1.2);
  const radius = lerp(SNOW_CONFIG.minRadius, SNOW_CONFIG.maxRadius, depth);
  const speedY =
    lerp(SNOW_CONFIG.minSpeed, SNOW_CONFIG.maxSpeed, depth) *
    (0.85 + Math.random() * 0.3);
  // Wide natural opacity variation across flakes
  const opacityFactor = Math.min(1, Math.max(0, depth * 0.6 + Math.random() * 0.4));
  const opacity = lerp(SNOW_CONFIG.minOpacity, SNOW_CONFIG.maxOpacity, opacityFactor);

  return {
    x: Math.random() * width,
    y: randomY ? Math.random() * height : -radius * 2 - Math.random() * 24,
    radius,
    speedY,
    windFactor: 0.6 + depth * 0.6,
    driftAmp: lerp(SNOW_CONFIG.swayAmpMin, SNOW_CONFIG.swayAmpMax, 0.3 + depth * 0.7),
    driftFreq:
      SNOW_CONFIG.swayFreqMin +
      Math.random() * (SNOW_CONFIG.swayFreqMax - SNOW_CONFIG.swayFreqMin),
    phase: Math.random() * Math.PI * 2,
    opacity,
    iceTint: Math.random() > 0.45,
    softGlow: radius >= 1.55,
  };
}

export function Snowfall() {
  const { theme } = useTheme();
  const [htmlIsDark, setHtmlIsDark] = useState(false);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  // Also observe <html> classList so dark mode stays synced with ThemeProvider and any external class toggle
  useEffect(() => {
    const root = document.documentElement;
    const sync = () => setHtmlIsDark(root.classList.contains('dark'));
    sync();

    const observer = new MutationObserver(sync);
    observer.observe(root, { attributes: true, attributeFilter: ['class'] });
    return () => observer.disconnect();
  }, [theme]);

  const isDark = theme === 'dark' || htmlIsDark;

  useEffect(() => {
    if (!isDark) return;

    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let animationFrameId = 0;
    let resizeTimerId: ReturnType<typeof setTimeout> | null = null;
    let width = window.innerWidth;
    let height = window.innerHeight;
    let flakes: Snowflake[] = [];

    const applyCanvasSize = () => {
      width = window.innerWidth;
      height = window.innerHeight;
      const dpr = Math.min(window.devicePixelRatio || 1, SNOW_CONFIG.maxDpr);

      canvas.width = Math.floor(width * dpr);
      canvas.height = Math.floor(height * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

      const targetCount = computeFlakeCount(width, height);
      if (flakes.length === 0) {
        flakes = Array.from({ length: targetCount }, () =>
          createFlake(width, height, true)
        );
      } else if (flakes.length < targetCount) {
        while (flakes.length < targetCount) {
          flakes.push(createFlake(width, height, true));
        }
      } else if (flakes.length > targetCount) {
        flakes = flakes.slice(0, targetCount);
      }
    };

    const handleResize = () => {
      if (resizeTimerId) clearTimeout(resizeTimerId);
      resizeTimerId = setTimeout(applyCanvasSize, SNOW_CONFIG.resizeDebounceMs);
    };

    applyCanvasSize();
    window.addEventListener('resize', handleResize);
    window.addEventListener('orientationchange', handleResize);

    let lastTime = performance.now();
    let elapsed = 0;

    const render = (now: number) => {
      const rawDt = (now - lastTime) / 1000;
      lastTime = now;

      // Clamp delta time so tab switching never causes sudden jumps
      const dt = Math.min(rawDt, 0.05);
      elapsed += dt;

      if (!document.hidden) {
        ctx.clearRect(0, 0, width, height);

        for (let i = 0; i < flakes.length; i++) {
          const f = flakes[i];
          f.y += f.speedY * dt;
          const swayVx = Math.sin(elapsed * f.driftFreq + f.phase) * f.driftAmp;
          const windVx = SNOW_CONFIG.wind * f.windFactor;
          f.x += (swayVx + windVx) * dt;

          // Wrap horizontally
          if (f.x > width + f.radius * 2) {
            f.x = -f.radius * 2;
          } else if (f.x < -f.radius * 2) {
            f.x = width + f.radius * 2;
          }

          // Re-enter from top when exiting bottom
          if (f.y > height + f.radius * 2) {
            flakes[i] = createFlake(width, height, false);
            continue;
          }

          const rgb = f.iceTint ? '224, 242, 254' : '255, 255, 255';
          ctx.beginPath();
          if (f.softGlow) {
            const outerR = f.radius * 1.25;
            const grad = ctx.createRadialGradient(f.x, f.y, 0, f.x, f.y, outerR);
            grad.addColorStop(0, `rgba(${rgb}, ${f.opacity})`);
            grad.addColorStop(0.55, `rgba(${rgb}, ${f.opacity * 0.6})`);
            grad.addColorStop(1, `rgba(${rgb}, 0)`);
            ctx.fillStyle = grad;
            ctx.arc(f.x, f.y, outerR, 0, Math.PI * 2);
          } else {
            ctx.fillStyle = `rgba(${rgb}, ${f.opacity})`;
            ctx.arc(f.x, f.y, f.radius, 0, Math.PI * 2);
          }
          ctx.fill();
        }
      }

      animationFrameId = window.requestAnimationFrame(render);
    };

    animationFrameId = window.requestAnimationFrame(render);

    return () => {
      window.removeEventListener('resize', handleResize);
      window.removeEventListener('orientationchange', handleResize);
      if (resizeTimerId) clearTimeout(resizeTimerId);
      window.cancelAnimationFrame(animationFrameId);
      ctx.clearRect(0, 0, width, height);
      flakes = [];
    };
  }, [isDark]);

  if (!isDark) return null;

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      data-snowfall="active"
      style={{
        position: 'fixed',
        top: 0,
        left: 0,
        width: '100vw',
        height: '100vh',
        pointerEvents: 'none',
        zIndex: SNOW_CONFIG.zIndex,
      }}
    />
  );
}
