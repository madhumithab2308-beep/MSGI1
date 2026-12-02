import React from 'react';
import { LogOut } from 'lucide-react';

interface LogoutModalProps {
  isOpen: boolean;
  onClose: () => void;
  onConfirm: () => void;
  userName?: string;
  userDepartment?: string;
  userBatch?: number;
}

export const LogoutModal: React.FC<LogoutModalProps> = ({
  isOpen,
  onClose,
  onConfirm,
  userName = 'Alumni Member',
  userDepartment = 'MSGI',
  userBatch = 2024,
}) => {
  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs animate-in fade-in duration-200">
      <div className="bg-white rounded-3xl max-w-sm w-full p-6 shadow-2xl border border-slate-200 text-center">
        <div className="w-14 h-14 rounded-2xl bg-rose-50 text-rose-600 flex items-center justify-center mx-auto mb-4 border border-rose-100">
          <LogOut className="w-7 h-7" />
        </div>

        <h3 className="text-lg font-bold text-slate-900">Sign Out of MSGI One?</h3>
        <p className="text-xs text-slate-500 mt-1 leading-relaxed">
          You are currently signed in as <strong>{userName}</strong> ({userDepartment} '
          {String(userBatch).slice(-2)}). Signing out ends your active session and protects private alumni records.
        </p>

        <div className="mt-6 flex items-center justify-center gap-3">
          <button
            onClick={onClose}
            className="flex-1 py-2.5 rounded-xl border border-slate-200 text-xs font-bold text-slate-700 hover:bg-slate-50 transition-colors"
          >
            Cancel
          </button>
          <button
            onClick={onConfirm}
            className="flex-1 py-2.5 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold transition-colors shadow-md shadow-rose-600/20"
          >
            Sign Out
          </button>
        </div>
      </div>
    </div>
  );
};
