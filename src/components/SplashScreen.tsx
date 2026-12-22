import React, { useEffect, useState } from 'react';
import majindaLogoDefault from '../assets/images/majinda_tech_logo_1797573516291.jpg';
import {
  DEFAULT_SPLASH_DURATION_SECONDS,
  readCustomTechLogo,
  SplashDurationSeconds,
} from '../utils/systemSettings';

interface SplashScreenProps {
  durationSeconds?: SplashDurationSeconds;
  onFinish: () => void;
  contextLabel?: string;
}

const NETWORK_NODES: Array<{ x: number; y: number }> = [
  { x: 10, y: 18 },
  { x: 24, y: 10 },
  { x: 80, y: 15 },
  { x: 92, y: 38 },
  { x: 14, y: 74 },
  { x: 28, y: 88 },
  { x: 74, y: 84 },
  { x: 90, y: 70 },
  { x: 50, y: 8 },
  { x: 50, y: 92 },
  { x: 8, y: 46 },
  { x: 92, y: 54 },
];

const NETWORK_LINKS: Array<[number, number]> = [
  [0, 1],
  [1, 8],
  [8, 2],
  [2, 3],
  [3, 11],
  [11, 7],
  [7, 6],
  [6, 9],
  [9, 5],
  [5, 4],
  [4, 10],
  [10, 0],
];

export const SplashScreen: React.FC<SplashScreenProps> = ({
  durationSeconds = DEFAULT_SPLASH_DURATION_SECONDS,
  onFinish,
  contextLabel,
}) => {
  const safeDuration: SplashDurationSeconds = durationSeconds === 15 ? 15 : 10;
  const totalMs = safeDuration * 1000;
  const fadeOutStartMs = Math.max(0, totalMs - 600);

  const [exiting, setExiting] = useState(false);
  const [progress, setProgress] = useState(0);
  const logoSrc = readCustomTechLogo() || majindaLogoDefault;

  useEffect(() => {
    const startTs = Date.now();
    const fadeTimer = window.setTimeout(() => {
      setExiting(true);
    }, fadeOutStartMs);
    const doneTimer = window.setTimeout(() => {
      onFinish();
    }, totalMs);
    const tickTimer = window.setInterval(() => {
      const elapsed = Date.now() - startTs;
      const pct = Math.min(100, Math.round((elapsed / totalMs) * 100));
      setProgress(pct);
    }, 250);

    return () => {
      window.clearTimeout(fadeTimer);
      window.clearTimeout(doneTimer);
      window.clearInterval(tickTimer);
    };
  }, [fadeOutStartMs, totalMs, onFinish]);

  const stageClass = safeDuration === 15 ? 'mt-splash-15' : 'mt-splash-10';
  const stageLabel =
    progress < 22
      ? 'Starting system...'
      : progress < 45
        ? 'Loading MAJINDA TECH core...'
        : progress < 75
          ? 'Preparing secure workspace...'
          : progress < 96
            ? 'Finalizing interface...'
            : 'Ready';

  return (
    <div
      role="status"
      aria-live="polite"
      aria-label="MAJINDA TECH loading screen"
      className={`${stageClass} fixed inset-0 z-[100] bg-black text-white flex flex-col items-center justify-center overflow-hidden select-none pointer-events-auto transition-opacity duration-500 ${
        exiting ? 'opacity-0' : 'opacity-100'
      }`}
    >
      {/* Animated Blue Network Lines & Glowing Nodes */}
      <svg
        viewBox="0 0 100 100"
        preserveAspectRatio="none"
        className="absolute inset-0 w-full h-full pointer-events-none opacity-45"
      >
        {NETWORK_LINKS.map(([a, b], idx) => (
          <line
            key={idx}
            x1={NETWORK_NODES[a].x}
            y1={NETWORK_NODES[a].y}
            x2={NETWORK_NODES[b].x}
            y2={NETWORK_NODES[b].y}
            stroke="#3B82F6"
            strokeWidth="0.16"
            strokeOpacity="0.65"
          />
        ))}
        {NETWORK_NODES.map((node, idx) => (
          <g key={idx} className="mt-node-pulse">
            <circle cx={node.x} cy={node.y} r="1.5" fill="#3B82F6" fillOpacity="0.22" />
            <circle cx={node.x} cy={node.y} r="0.45" fill="#60A5FA" />
          </g>
        ))}
      </svg>

      {/* Center Blue Radial Glow Halo */}
      <div className="mt-splash-halo absolute w-96 h-96 sm:w-[560px] sm:h-[560px] rounded-full bg-[radial-gradient(circle,rgba(59,130,246,0.48)_0%,rgba(29,78,216,0.18)_44%,rgba(0,0,0,0)_74%)] pointer-events-none" />

      {/* Center Staged Graphic: Logo -> MAJINDA TECH -> Tagline -> Loading Bar */}
      <div className="relative z-10 flex flex-col items-center px-6 text-center max-w-xl w-full">
        {/* Stage 1: Logo Fade / Glow In */}
        <div className="mt-stage-logo w-52 h-52 sm:w-64 sm:h-64 md:w-72 md:h-72 rounded-3xl overflow-hidden border-2 border-blue-400/70 shadow-[0_0_70px_rgba(59,130,246,0.6)] bg-[#072A1F]">
          <img
            src={logoSrc}
            alt="MAJINDA TECH"
            referrerPolicy="no-referrer"
            className="w-full h-full object-cover"
          />
        </div>

        {/* Stage 2: MAJINDA TECH */}
        <h1 className="mt-stage-title mt-7 text-2xl sm:text-4xl font-extrabold uppercase tracking-[0.18em] text-white drop-shadow-[0_0_22px_rgba(59,130,246,0.8)]">
          MAJINDA TECH
        </h1>

        {/* Stage 3: Tagline */}
        <p className="mt-stage-tagline mt-3 text-sm sm:text-lg font-medium tracking-wide text-blue-100 drop-shadow-[0_0_14px_rgba(59,130,246,0.65)]">
          Intelligent Systems. Seamless Integration.
        </p>

        {/* Stage 4: Loading Bar */}
        <div className="mt-stage-bar-wrap mt-8 w-72 sm:w-96 flex flex-col items-center gap-2.5">
          <div className="w-full h-2 rounded-full bg-white/15 overflow-hidden border border-blue-500/35">
            <div className="mt-splash-bar h-full rounded-full bg-gradient-to-r from-blue-600 via-sky-400 to-blue-300 shadow-[0_0_14px_rgba(96,165,250,0.95)]" />
          </div>
          <div className="w-full flex items-center justify-between text-[11px] font-medium tracking-wider text-blue-200/80">
            <span>{contextLabel || stageLabel}</span>
            <span className="font-mono">{progress}%</span>
          </div>
        </div>
      </div>
    </div>
  );
};
