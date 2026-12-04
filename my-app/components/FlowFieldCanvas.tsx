"use client";

import { useEffect, useRef } from "react";

interface FlowParticle {
  x: number;
  y: number;
  px: number;
  py: number;
  vx: number;
  vy: number;
  life: number;
  maxLife: number;
  alpha: number;
}

export default function FlowFieldCanvas({
  rgb,
  speedMultiplier
}: {
  rgb: string;
  speedMultiplier: number;
}) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const themeRef = useRef({ rgb, speedMultiplier });
  const pointerRef = useRef({ x: -9999, y: -9999, active: false });

  useEffect(() => {
    themeRef.current = { rgb, speedMultiplier };
  }, [rgb, speedMultiplier]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d", { alpha: true });
    if (!ctx) return;

    const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    let width = window.innerWidth;
    let height = window.innerHeight;
    let dpr = Math.min(window.devicePixelRatio || 1, 2);
    let rafId = 0;
    let tick = 0;
    let isVisible = document.visibilityState === "visible";
    const particles: FlowParticle[] = [];

    const spawnParticle = (initial = false): FlowParticle => {
      const x = Math.random() * width;
      const y = Math.random() * height;
      const maxLife = 90 + Math.random() * 140;
      return {
        x,
        y,
        px: x,
        py: y,
        vx: 0,
        vy: 0,
        life: initial ? Math.random() * maxLife : 0,
        maxLife,
        alpha: 0.08 + Math.random() * 0.16
      };
    };

    const resize = () => {
      width = window.innerWidth;
      height = window.innerHeight;
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.floor(width * dpr);
      canvas.height = Math.floor(height * dpr);
      canvas.style.width = `${width}px`;
      canvas.style.height = `${height}px`;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };

    resize();
    const particleCount = width < 640 ? 48 : 96;
    for (let i = 0; i < particleCount; i++) particles.push(spawnParticle(true));

    const onPointerMove = (event: PointerEvent) => {
      pointerRef.current = { x: event.clientX, y: event.clientY, active: true };
    };
    const onPointerLeave = () => {
      pointerRef.current.active = false;
    };

    const renderFrame = (stepOnce: boolean) => {
      tick += 0.0045 * themeRef.current.speedMultiplier;
      ctx.clearRect(0, 0, width, height);
      const { rgb: activeRgb, speedMultiplier } = themeRef.current;
      const pointer = pointerRef.current;

      for (let i = 0; i < particles.length; i++) {
        const particle = particles[i];
        particle.px = particle.x;
        particle.py = particle.y;
        const nx = particle.x * 0.0024;
        const ny = particle.y * 0.0024;
        const angle =
          Math.sin(nx * 2.1 + tick) * Math.cos(ny * 2.1 - tick * 0.8) * Math.PI * 1.45 +
          Math.sin((nx + ny) * 1.3 + tick * 0.5) * 0.65;

        let forceX = Math.cos(angle) * 0.85 * speedMultiplier;
        let forceY = Math.sin(angle) * 0.85 * speedMultiplier;
        if (pointer.active) {
          const dx = pointer.x - particle.x;
          const dy = pointer.y - particle.y;
          const distSq = dx * dx + dy * dy;
          const radius = 190;
          if (distSq > 1 && distSq < radius * radius) {
            const distance = Math.sqrt(distSq);
            const pull = (1 - distance / radius) * 0.55;
            forceX += (dx / distance) * pull * 0.45 + (-dy / distance) * pull * 0.85;
            forceY += (dy / distance) * pull * 0.45 + (dx / distance) * pull * 0.85;
          }
        }

        particle.vx = particle.vx * 0.86 + forceX * 0.14;
        particle.vy = particle.vy * 0.86 + forceY * 0.14;
        particle.x += particle.vx;
        particle.y += particle.vy;
        particle.life += stepOnce ? 1 : 0.6;
        const fade = Math.sin(Math.min(particle.life / particle.maxLife, 1) * Math.PI);
        const strokeAlpha = Math.max(0, particle.alpha * fade);

        ctx.beginPath();
        ctx.moveTo(particle.px, particle.py);
        ctx.lineTo(particle.x, particle.y);
        ctx.strokeStyle = `rgba(${activeRgb}, ${strokeAlpha.toFixed(3)})`;
        ctx.lineWidth = 1.25;
        ctx.stroke();

        if (
          particle.life >= particle.maxLife ||
          particle.x < -30 ||
          particle.x > width + 30 ||
          particle.y < -30 ||
          particle.y > height + 30
        ) {
          particles[i] = spawnParticle();
        }
      }
    };

    const render = () => {
      rafId = 0;
      if (!isVisible) return;
      renderFrame(true);
      rafId = window.requestAnimationFrame(render);
    };
    const onVisibilityChange = () => {
      isVisible = document.visibilityState === "visible";
      if (isVisible && !reducedMotion && !rafId) {
        rafId = window.requestAnimationFrame(render);
      }
    };

    renderFrame(false);
    if (!reducedMotion && isVisible) rafId = window.requestAnimationFrame(render);
    window.addEventListener("resize", resize);
    window.addEventListener("pointermove", onPointerMove, { passive: true });
    window.addEventListener("pointerleave", onPointerLeave);
    document.addEventListener("visibilitychange", onVisibilityChange);

    return () => {
      if (rafId) window.cancelAnimationFrame(rafId);
      window.removeEventListener("resize", resize);
      window.removeEventListener("pointermove", onPointerMove);
      window.removeEventListener("pointerleave", onPointerLeave);
      document.removeEventListener("visibilitychange", onVisibilityChange);
    };
  }, []);

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      className="pointer-events-none fixed inset-0 z-0"
    />
  );
}
