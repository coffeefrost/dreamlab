import React from 'react';

interface TitleScreenProps {
  onStart: () => void;
  onOpenMarketplace: () => void;
  roomId: string;
}

export const TitleScreen: React.FC<TitleScreenProps> = ({
  onStart,
  onOpenMarketplace,
  roomId,
}) => {
  return (
    <div className="fixed inset-0 z-20 flex flex-col justify-between p-6 md:p-10 pointer-events-none">
      {/* Measured calm gradient scrim for crisp legibility over the bright 3D world */}
      <div
        className="pointer-events-none fixed inset-0"
        style={{
          background:
            'linear-gradient(105deg, rgba(14,16,20,0.84) 0%, rgba(14,16,20,0.42) 40%, rgba(14,16,20,0.06) 70%, rgba(14,16,20,0.28) 100%)',
        }}
      />
      <div
        className="pointer-events-none fixed inset-x-0 top-0 h-20"
        style={{ background: 'linear-gradient(to bottom, rgba(14,16,20,0.62), transparent)' }}
      />
      <div
        className="pointer-events-none fixed inset-x-0 bottom-0 h-20"
        style={{ background: 'linear-gradient(to top, rgba(14,16,20,0.68), transparent)' }}
      />

      {/* Top clean spacer */}
      <div className="relative z-10 flex items-center justify-between text-xs text-[#E5E9F0] tracking-wide">
        <span>Room {roomId}</span>
        <span>Real-Time 3D Creation Engine</span>
      </div>

      {/* Asymmetric Left-Anchored Title Lockup */}
      <div className="relative z-10 max-w-xl my-auto">
        {/* Bespoke inline SVG Brand Emblem & Display Wordmark */}
        <div className="flex items-center gap-3.5 mb-5">
          <svg
            width="52"
            height="52"
            viewBox="0 0 52 52"
            fill="none"
            aria-hidden="true"
            className="shrink-0"
          >
            <polygon
              points="26,3 47,15 47,37 26,49 5,37 5,15"
              fill="#181B22"
              stroke="#F59E0B"
              strokeWidth="2.5"
            />
            <polygon points="26,11 39,18.5 26,26 13,18.5" fill="#F59E0B" />
            <polygon points="13,18.5 26,26 26,40 13,32.5" fill="#D97706" />
            <polygon points="39,18.5 26,26 26,40 39,32.5" fill="#ECEEF2" />
          </svg>
          <div>
            <h1 className="font-display text-4xl md:text-6xl font-bold tracking-tight text-white leading-none">
              AetherForge
            </h1>
            <p className="text-sm md:text-base text-[#E2E7F0] mt-2 leading-relaxed max-w-md">
              Describe any machine, vehicle, creature, or world and watch it render in real-time 3D with physics, scripting, multiplayer, and VR.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-3 mt-7 pointer-events-auto">
          <button
            type="button"
            data-start="true"
            onClick={onStart}
            className="px-7 py-3 bg-[#F59E0B] hover:bg-[#FBBF24] text-[#111317] font-semibold text-sm rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#F59E0B]"
          >
            Enter Studio
          </button>
          <button
            type="button"
            onClick={onOpenMarketplace}
            className="px-5 py-3 bg-[#1A1D24]/90 hover:bg-[#252A34] text-[#ECEEF2] border border-white/15 font-medium text-sm rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
          >
            Browse Worlds
          </button>
        </div>
      </div>

      {/* Flat single-line control hint in bottom safe margin */}
      <div className="relative z-10 flex items-center justify-between text-xs text-[#E5E9F0]">
        <span>WASD Move or Drive · E Drive · F Fire · Esc Pause</span>
        <span className="hidden sm:inline">Empty arena ready · Type anything to build live in 3D</span>
      </div>
    </div>
  );
};
