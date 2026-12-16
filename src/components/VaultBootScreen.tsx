import React, { useEffect, useState } from 'react';

interface VaultBootScreenProps {
  visible: boolean;
  phaseLabel?: string;
}

export const VaultBootScreen: React.FC<VaultBootScreenProps> = ({
  visible,
  phaseLabel = 'Menyiapkan brankas terenkripsi...',
}) => {
  const [shouldRender, setShouldRender] = useState(visible);

  useEffect(() => {
    if (visible) {
      setShouldRender(true);
      return;
    }
    const timer = window.setTimeout(() => {
      setShouldRender(false);
    }, 320);
    return () => window.clearTimeout(timer);
  }, [visible]);

  if (!shouldRender) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      aria-busy={visible}
      className={`fixed inset-0 z-[100] flex flex-col items-center justify-center px-6 bg-slate-50 dark:bg-[#090D16] transition-opacity duration-300 ease-out select-none ${
        visible ? 'opacity-100' : 'opacity-0 pointer-events-none'
      }`}
    >
      {/* Subtle top atmospheric light wash (non-intrusive, crisp light/dark pair) */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 overflow-hidden"
      >
        <div className="absolute -top-32 left-1/2 -translate-x-1/2 w-[360px] h-[240px] rounded-full bg-emerald-500/10 dark:bg-emerald-500/12 blur-3xl" />
        <div className="absolute -bottom-32 left-1/2 -translate-x-1/2 w-[320px] h-[220px] rounded-full bg-blue-600/8 dark:bg-blue-500/10 blur-3xl" />
      </div>

      {/* Main Focal Anchor */}
      <div className="relative flex flex-col items-center text-center">
        {/* Precision Vault Dial + Emblem */}
        <div className="relative w-24 h-24 flex items-center justify-center mb-6">
          {/* Outer calibrated ring + rotating emerald-cyan scanner arc */}
          <svg
            viewBox="0 0 96 96"
            className="absolute inset-0 w-full h-full"
            aria-hidden="true"
          >
            <defs>
              <linearGradient id="vaultBootArcGrad" x1="0%" y1="0%" x2="100%" y2="100%">
                <stop offset="0%" stopColor="#10B981" />
                <stop offset="55%" stopColor="#06B6D4" />
                <stop offset="100%" stopColor="#2563EB" stopOpacity="0.15" />
              </linearGradient>
            </defs>
            <circle
              cx="48"
              cy="48"
              r="43"
              fill="none"
              className="stroke-slate-200 dark:stroke-slate-800/90"
              strokeWidth="1.5"
              strokeDasharray="3 5"
            />
            <g className="vault-boot-orbit origin-center">
              <circle
                cx="48"
                cy="48"
                r="43"
                fill="none"
                stroke="url(#vaultBootArcGrad)"
                strokeWidth="2.75"
                strokeLinecap="round"
                strokeDasharray="95 176"
              />
            </g>
          </svg>

          {/* Elevated 3D-inspired Vault Shield Core */}
          <div className="relative w-16 h-16 rounded-2xl bg-gradient-to-br from-emerald-500 via-teal-600 to-blue-700 shadow-[0_12px_28px_-8px_rgba(16,185,129,0.45)] flex items-center justify-center ring-1 ring-white/25 vault-3d-preserve">
            <div className="pointer-events-none absolute inset-x-2.5 top-1 h-[1.5px] rounded-full bg-white/40" />
            <svg
              viewBox="0 0 32 32"
              className="w-8 h-8 text-white drop-shadow-sm"
              fill="none"
              aria-hidden="true"
            >
              <path
                d="M16 3.5L6.5 7.3V15.1C6.5 21.3 10.55 26.85 16 28.5C21.45 26.85 25.5 21.3 25.5 15.1V7.3L16 3.5Z"
                stroke="currentColor"
                strokeWidth="2.1"
                strokeLinejoin="round"
                fill="rgba(255,255,255,0.12)"
              />
              <rect
                x="11.75"
                y="14.25"
                width="8.5"
                height="6.75"
                rx="1.75"
                fill="currentColor"
              />
              <path
                d="M13.5 14.25V12.25C13.5 10.87 14.62 9.75 16 9.75C17.38 9.75 18.5 10.87 18.5 12.25V14.25"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
              />
              <circle cx="16" cy="17.6" r="1.05" fill="#047857" />
            </svg>
          </div>
        </div>

        {/* Brand Wordmark */}
        <h1 className="font-display text-xl sm:text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
          BrankasDrive
        </h1>

        {/* Honest, quiet loading stage descriptor */}
        <p className="mt-1.5 text-xs sm:text-sm font-medium text-slate-500 dark:text-slate-400 min-h-[1.25rem]">
          {phaseLabel}
        </p>

        {/* Sleek compositor-only progress bar */}
        <div className="mt-5 w-44 h-1 rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden">
          <div className="h-full w-1/2 rounded-full bg-gradient-to-r from-emerald-500 via-cyan-500 to-blue-600 vault-boot-bar" />
        </div>
      </div>
    </div>
  );
};
