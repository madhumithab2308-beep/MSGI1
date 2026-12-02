import React from 'react';
import { CheckCircle2 } from 'lucide-react';
import { validatePasswordStrength } from '../../services/authService';

interface PasswordStrengthChecklistProps {
  password: string;
}

export const PasswordStrengthChecklist: React.FC<PasswordStrengthChecklistProps> = ({
  password,
}) => {
  const strength = validatePasswordStrength(password);
  const rules = [
    { ok: strength.minLength, label: '8+ characters' },
    { ok: strength.hasUpper, label: 'Uppercase letter' },
    { ok: strength.hasLower, label: 'Lowercase letter' },
    { ok: strength.hasNumber, label: 'Number (0-9)' },
    { ok: strength.hasSpecial, label: 'Special character' },
  ];

  return (
    <div className="mt-2 grid grid-cols-2 gap-1 text-[11px]">
      {rules.map((rule) => (
        <div
          key={rule.label}
          className={`flex items-center gap-1 ${
            rule.ok ? 'text-emerald-700 font-semibold' : 'text-slate-400'
          }`}
        >
          <CheckCircle2 className="w-3 h-3 shrink-0" />
          <span>{rule.label}</span>
        </div>
      ))}
    </div>
  );
};
