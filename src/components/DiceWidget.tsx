import React from 'react';

interface DiceWidgetProps {
  value: number | null;
  rolling: boolean;
  onClick?: () => void;
  disabled?: boolean;
  size?: 'sm' | 'md' | 'lg' | 'xl';
}

const PIP_POSITIONS: Record<number, [number, number][]> = {
  1: [[50, 50]],
  2: [
    [28, 28],
    [72, 72],
  ],
  3: [
    [28, 28],
    [50, 50],
    [72, 72],
  ],
  4: [
    [28, 28],
    [72, 28],
    [28, 72],
    [72, 72],
  ],
  5: [
    [28, 28],
    [72, 28],
    [50, 50],
    [28, 72],
    [72, 72],
  ],
  6: [
    [28, 24],
    [72, 24],
    [28, 50],
    [72, 50],
    [28, 76],
    [72, 76],
  ],
};

export const DiceWidget: React.FC<DiceWidgetProps> = ({
  value,
  rolling,
  onClick,
  disabled = false,
  size = 'md',
}) => {
  const dim =
    size === 'sm'
      ? 'h-11 w-11'
      : size === 'lg'
      ? 'h-20 w-20'
      : size === 'xl'
      ? 'h-28 w-28'
      : 'h-14 w-14';
  const pips = value ? PIP_POSITIONS[value] : [];

  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled || !onClick}
      aria-label={value ? `Würfel zeigt ${value}` : 'Würfeln'}
      className={`relative shrink-0 ${dim} rounded-xl border border-[#e3d9c5] bg-gradient-to-br from-[#fffdf7] to-[#e9e0cc] shadow-md transition-transform duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#e0a82e] ${
        rolling ? 'animate-dice-tumble' : ''
      } ${
        !disabled && onClick
          ? 'cursor-pointer hover:-translate-y-0.5 hover:shadow-lg active:translate-y-0'
          : 'cursor-default opacity-90'
      }`}
    >
      <svg viewBox="0 0 100 100" className="h-full w-full">
        {value ? (
          pips.map(([cx, cy], idx) => (
            <circle
              key={idx}
              cx={cx}
              cy={cy}
              r={9.5}
              fill={value === 6 ? '#c83e37' : '#1b242c'}
            />
          ))
        ) : (
          <text
            x="50"
            y="60"
            textAnchor="middle"
            fill="#6e6556"
            fontSize="44"
            fontWeight="700"
            fontFamily="var(--font-display)"
          >
            ?
          </text>
        )}
      </svg>
    </button>
  );
};
