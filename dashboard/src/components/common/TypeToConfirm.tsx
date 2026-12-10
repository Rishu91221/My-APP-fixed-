import { useState } from 'react';

export interface TypeToConfirmProps {
  phrase: string;
  label?: string;
  onValidChange?: (valid: boolean) => void;
}

/** F-10: require typing a confirmation phrase before destructive actions. */
export function TypeToConfirm({ phrase, label, onValidChange }: TypeToConfirmProps) {
  const [value, setValue] = useState('');
  const valid = value === phrase;

  return (
    <div className="space-y-1 font-mono text-xs">
      <label className="block text-[11px] text-[#F59E0B]">
        {label ?? `Type ${phrase} to confirm`}
      </label>
      <input
        type="text"
        autoComplete="off"
        spellCheck={false}
        value={value}
        onChange={(e) => {
          const next = e.target.value;
          setValue(next);
          onValidChange?.(next === phrase);
        }}
        placeholder={phrase}
        className="w-full px-3 py-2 rounded bg-[#0B0F17] border border-[#F59E0B]/50 focus:border-[#F59E0B] focus:outline-none text-[#F1F5F9]"
      />
      {!valid && value.length > 0 && (
        <p className="text-[#F43F5E] text-[10px]">Must match exactly: {phrase}</p>
      )}
    </div>
  );
}
