import {
  FINOVAX_LOGO_LIGHT_PNG_DATA_URI,
  FINOVAX_LOGO_PNG_DATA_URI,
} from '../assets/finovaxLogoPng';

interface FinovaXLogoProps {
  size?: 'sm' | 'md' | 'lg';
  showWordmark?: boolean;
  className?: string;
}

export function FinovaXLogo({
  size = 'md',
  showWordmark = true,
  className = '',
}: FinovaXLogoProps) {
  const heightClass = size === 'sm' ? 'h-7' : size === 'lg' ? 'h-11' : 'h-8 sm:h-9';
  const iconSize = size === 'sm' ? 'w-7 h-7' : size === 'lg' ? 'w-10 h-10' : 'w-8 h-8';

  if (!showWordmark) {
    return (
      <div
        className={`relative inline-flex items-center justify-center rounded-xl bg-[#151F30] border border-[#10B981]/40 overflow-hidden shrink-0 shadow-xs ${iconSize} ${className}`}
      >
        <svg
          viewBox="0 0 28 28"
          fill="none"
          xmlns="http://www.w3.org/2000/svg"
          className="w-5 h-5"
          aria-hidden="true"
        >
          <path
            d="M5 21L12 13.5L16 16.5L23 8.5"
            stroke="#10B981"
            strokeWidth="2.8"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <path
            d="M18 8.5H23V13.5"
            stroke="#10B981"
            strokeWidth="2.8"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      </div>
    );
  }

  return (
    <div className={`inline-flex items-center gap-2.5 select-none ${className}`}>
      <img
        src={FINOVAX_LOGO_PNG_DATA_URI}
        alt="FinovaX — The Future of Financial Growth"
        width={180}
        height={60}
        className={`finovax-logo-dark ${heightClass} w-auto object-contain`}
      />
      <img
        src={FINOVAX_LOGO_LIGHT_PNG_DATA_URI}
        alt="FinovaX — The Future of Financial Growth"
        width={180}
        height={60}
        className={`finovax-logo-light ${heightClass} w-auto object-contain`}
      />
    </div>
  );
}
