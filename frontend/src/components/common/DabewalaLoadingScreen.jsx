import React from 'react';
import { UtensilsCrossed } from 'lucide-react';
import { useLanguage } from '../../context/LanguageContext';

/**
 * DabewalaLoadingScreen
 * Traditional Indian Mess Branding Loading Screen
 *
 * Brand: डबेवाला – बारामतीचा डबेवाला
 * Colors: Dark brown (#2B1208), Coffee brown (#6A3216), Golden yellow (#FFC533), Red accent (#D70D2E)
 * Features: Circular logo badge, branch badge, circular loading spinner, yellow progress bar, Marathi loading message.
 */
export const DabewalaLoadingScreen = ({ message }) => {
  const { isMarathi } = useLanguage();
  const resolvedMessage =
    message ||
    (isMarathi
      ? 'मेस सर्व्हर सुरू होत आहे, कृपया काही सेकंद थांबा...'
      : 'Connecting to MessMate server, please wait...');
  return (
    <div
      className="min-h-screen w-full flex flex-col items-center justify-center p-4 relative overflow-hidden font-marathi select-none"
      style={{
        background: 'radial-gradient(ellipse at 50% 30%, #6A3216 0%, #2B1208 60%, #150602 100%)',
      }}
    >
      {/* Background warm lighting / radial glow */}
      <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-80 h-80 rounded-full bg-[#FFC533]/15 blur-3xl pointer-events-none" />

      {/* Brand Header & Logo Emblem */}
      <div className="relative z-10 flex flex-col items-center text-center max-w-sm px-4">
        {/* Yellow Circular Logo Badge with Red Border */}
        <div className="relative mb-3">
          <div className="w-20 h-20 sm:w-24 sm:h-24 rounded-full bg-[#FFC533] border-[3.5px] border-[#D70D2E] shadow-2xl shadow-black/60 flex items-center justify-center transition-transform transform">
            <UtensilsCrossed className="w-10 h-10 sm:w-12 sm:h-12 text-[#D70D2E]" strokeWidth={2.5} />
          </div>
          {/* Subtle warm halo */}
          <div className="absolute -inset-1 rounded-full border border-[#FFC533]/40 pointer-events-none" />
        </div>

        {/* Business Name */}
        <h1 className="text-4xl sm:text-5xl font-black text-white tracking-wide drop-shadow-md leading-none mt-1">
          डबेवाला
        </h1>

        {/* Subtitle */}
        <p className="text-base sm:text-lg font-bold text-amber-200 mt-1">
          बारामतीचा डबेवाला
        </p>

        {/* Tagline */}
        <p className="text-xs sm:text-sm font-semibold text-[#FFC533] italic mt-0.5">
          "मोजकेच पण, चांगले जेवण..."
        </p>

        {/* Small Branch Badge */}
        <div className="mt-2 inline-flex items-center px-3 py-0.5 rounded-full text-[11px] font-extrabold bg-[#D70D2E] text-white border border-[#FFC533]/50 shadow-md">
          शाखा नं. ११
        </div>

        {/* Circular Loading Indicator */}
        <div className="mt-8 relative flex items-center justify-center">
          <div className="w-10 h-10 rounded-full border-3 border-[#FFC533]/25 border-t-[#FFC533] animate-spin" />
        </div>

        {/* Progress Bar with Yellow Highlight */}
        <div className="w-56 sm:w-64 h-1.5 bg-black/40 rounded-full overflow-hidden mt-4 border border-[#FFC533]/30 shadow-inner">
          <div className="h-full bg-gradient-to-r from-[#D70D2E] via-[#FFC533] to-[#FFC533] animate-pulse w-3/4 rounded-full" />
        </div>

        {/* Loading Message */}
        <div className="mt-4 text-center">
          <p className="text-xs sm:text-sm font-medium text-amber-100/90 leading-relaxed whitespace-pre-line">
            {resolvedMessage.split(',').map((part, idx) => (
              <span key={idx} className="block">
                {part.trim()}{idx === 0 && resolvedMessage.includes(',') ? ',' : ''}
              </span>
            ))}
          </p>
        </div>
      </div>

      {/* Subtle Footer Studio Credit */}
      <div className="absolute bottom-4 text-center text-[10px] text-amber-200/40 font-normal">
        शाखा नं. ११ | बारामती • Poster: Gaurav GFX Studio
      </div>
    </div>
  );
};

export default DabewalaLoadingScreen;
