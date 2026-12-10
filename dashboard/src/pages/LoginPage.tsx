import { useEffect } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { AlertCircle } from 'lucide-react';
import { LoginForm } from '@/components/auth/LoginForm';
import { useAuthStore } from '@/store/authStore';

export function LoginPage() {
  const token = useAuthStore((s) => s.token);
  const sessionNotice = useAuthStore((s) => s.sessionNotice);
  const clearSessionNotice = useAuthStore((s) => s.clearSessionNotice);
  const navigate = useNavigate();
  const location = useLocation();

  const fromState = (location.state as { from?: string } | null)?.from;
  const redirectTo = fromState && !fromState.startsWith('/login') ? fromState : '/';

  useEffect(() => {
    if (token) {
      navigate(redirectTo, { replace: true });
    }
  }, [token, redirectTo, navigate]);

  return (
    <div className="min-h-screen bg-[#0B0F17] tactical-grid text-[#F1F5F9] flex flex-col items-center justify-center p-4 font-mono">
      <div className="w-full max-w-md rounded-xl bg-[#131B2A] border border-[#1E293B] shadow-2xl p-6 sm:p-8 space-y-5">
        {sessionNotice && (
          <div className="flex items-start justify-between gap-2 p-3 rounded-lg bg-[#F59E0B]/10 border border-[#F59E0B]/40 text-xs text-[#F59E0B]">
            <div className="flex items-start gap-2">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{sessionNotice}</span>
            </div>
            <button
              type="button"
              onClick={clearSessionNotice}
              className="text-[11px] underline hover:opacity-80 shrink-0"
            >
              Dismiss
            </button>
          </div>
        )}

        <LoginForm
          onSuccess={() => {
            navigate(redirectTo, { replace: true });
          }}
        />
      </div>

      <div className="mt-4 text-[11px] text-[#64748B]">
        Protected Operator Control Plane • Session Token Stored in Ephemeral Memory
      </div>
    </div>
  );
}
