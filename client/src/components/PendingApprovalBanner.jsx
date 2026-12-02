import { LockKeyhole, MessageSquare } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { isApprovalPending } from '../utils/roleUtils';

export default function PendingApprovalBanner({ user, showContactButton = true }) {
  const navigate = useNavigate();

  if (!isApprovalPending(user)) return null;

  return (
    <div className="mb-6 flex flex-col gap-3 rounded-xl bg-yellow-500/10 border border-yellow-500/30 p-3 sm:p-4 sm:flex-row sm:items-center">
      <div className="flex min-w-0 flex-1 items-start gap-3">
        <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-yellow-500/20">
          <LockKeyhole className="h-4 w-4 text-yellow-400" aria-hidden="true" />
        </div>

        <div className="min-w-0 flex-1">
          <h2 className="mb-1 text-base font-semibold text-yellow-400">
            Pending Approval
          </h2>
          <p className="max-w-2xl text-xs leading-relaxed text-slate-300 sm:text-sm">
            Your account is awaiting admin approval. Full access to task management and team chat will be unlocked after approval. If you need faster verification, you can contact the administrator.
          </p>
        </div>
      </div>

      <div className="flex flex-col items-start gap-3 sm:flex-row sm:items-center sm:shrink-0">
        {showContactButton && (
          <button
            type="button"
            onClick={() => navigate('/contact')}
            className="inline-flex h-8 items-center justify-center gap-2 rounded-lg bg-yellow-500 px-3 text-xs font-medium text-black transition-colors hover:bg-yellow-400 sm:text-sm"
          >
            <MessageSquare className="h-3.5 w-3.5" aria-hidden="true" />
            Contact Admin
          </button>
        )}
        <span className="inline-flex h-8 items-center whitespace-nowrap rounded-lg bg-slate-800/80 px-3 text-xs text-slate-200">
          Status: Pending Approval
        </span>
      </div>
    </div>
  );
}
