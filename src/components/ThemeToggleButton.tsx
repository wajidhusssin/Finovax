import { Moon, Sun } from 'lucide-react';
import { ThemeMode } from '../utils/theme';

interface ThemeToggleButtonProps {
  theme: ThemeMode;
  onToggle: () => void;
  className?: string;
}

export function ThemeToggleButton({
  theme,
  onToggle,
  className = '',
}: ThemeToggleButtonProps) {
  const isLight = theme === 'light';
  const label = isLight ? 'Switch to Dark Theme' : 'Switch to Light Theme';

  return (
    <button
      type="button"
      onClick={onToggle}
      aria-label={label}
      aria-pressed={isLight}
      title={label}
      className={`inline-flex items-center justify-center w-10 h-10 rounded-xl border border-[#263449] bg-[#151F30] hover:bg-[#1C293B] hover:border-[#10B981] text-slate-200 hover:text-white transition-colors cursor-pointer shrink-0 shadow-xs focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#10B981] ${className}`}
    >
      {isLight ? (
        <Sun className="w-[18px] h-[18px] text-amber-500" aria-hidden="true" />
      ) : (
        <Moon className="w-[18px] h-[18px] text-[#94A3B8]" aria-hidden="true" />
      )}
    </button>
  );
}
