import React, { useRef } from 'react';

export interface MfaInputProps {
  value: string;
  onChange: (code: string) => void;
  disabled?: boolean;
}

const DIGITS = 6;

export function MfaInput({ value, onChange, disabled = false }: MfaInputProps) {
  const inputsRef = useRef<Array<HTMLInputElement | null>>([]);
  const chars = Array.from({ length: DIGITS }, (_, i) => value[i] ?? '');

  const focusAt = (index: number) => {
    const clamped = Math.max(0, Math.min(DIGITS - 1, index));
    inputsRef.current[clamped]?.focus();
  };

  const handleDigitChange = (index: number, raw: string) => {
    const cleaned = raw.replace(/\D/g, '');
    if (!cleaned) {
      const next = [...chars];
      next[index] = '';
      onChange(next.join('').trim());
      return;
    }

    if (cleaned.length > 1) {
      const sliced = cleaned.slice(0, DIGITS);
      onChange(sliced);
      focusAt(sliced.length - 1);
      return;
    }

    const next = [...chars];
    next[index] = cleaned[0];
    const joined = next.join('');
    onChange(joined);
    if (index < DIGITS - 1) {
      focusAt(index + 1);
    }
  };

  const handleKeyDown = (index: number, e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Backspace' && !chars[index] && index > 0) {
      focusAt(index - 1);
    } else if (e.key === 'ArrowLeft' && index > 0) {
      focusAt(index - 1);
    } else if (e.key === 'ArrowRight' && index < DIGITS - 1) {
      focusAt(index + 1);
    }
  };

  const handlePaste = (e: React.ClipboardEvent<HTMLInputElement>) => {
    const pasted = e.clipboardData.getData('text').replace(/\D/g, '').slice(0, DIGITS);
    if (pasted) {
      e.preventDefault();
      onChange(pasted);
      focusAt(pasted.length - 1);
    }
  };

  return (
    <div className="flex items-center justify-between gap-2 font-mono" role="group" aria-label="6-digit MFA code">
      {chars.map((digit, idx) => (
        <input
          key={idx}
          ref={(el) => {
            inputsRef.current[idx] = el;
          }}
          type="text"
          inputMode="numeric"
          autoComplete="one-time-code"
          maxLength={6}
          disabled={disabled}
          value={digit}
          onChange={(e) => handleDigitChange(idx, e.target.value)}
          onKeyDown={(e) => handleKeyDown(idx, e)}
          onPaste={handlePaste}
          aria-label={`MFA digit ${idx + 1}`}
          className="w-11 h-12 sm:w-12 sm:h-13 text-center text-base font-bold rounded-lg bg-[#0B0F17] border border-[#1E293B] focus:border-[#38BDF8] focus:outline-none text-[#F1F5F9]"
        />
      ))}
    </div>
  );
}
