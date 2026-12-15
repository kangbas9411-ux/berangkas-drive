import React from 'react';
import { RefreshCw, WifiOff } from 'lucide-react';
import { useOnlineStatus } from '../hooks/useOnlineStatus';

interface OfflineIndicatorProps {
  queuedCount?: number;
  isSyncing?: boolean;
  onSyncNow?: () => void;
}

export const OfflineIndicator: React.FC<OfflineIndicatorProps> = ({
  queuedCount = 0,
  isSyncing = false,
  onSyncNow,
}) => {
  const isOnline = useOnlineStatus();

  if (isOnline && queuedCount === 0) {
    return null;
  }

  if (!isOnline) {
    return (
      <div className="fixed bottom-[max(0.75rem,env(safe-area-inset-bottom))] left-3 right-3 sm:left-4 sm:right-auto z-40 sm:max-w-[90vw] flex items-center gap-2 rounded-xl bg-amber-500 text-slate-950 px-3.5 py-2 text-xs font-bold shadow-lg border border-amber-700/40">
        <WifiOff className="w-4 h-4 shrink-0" />
        <span className="min-w-0 break-words">
          Mode Offline · Data tersimpan di perangkat
          {queuedCount > 0 ? ` (${queuedCount} antre sinkron)` : ''}
        </span>
      </div>
    );
  }

  return (
    <div className="fixed bottom-[max(0.75rem,env(safe-area-inset-bottom))] left-3 right-3 sm:left-4 sm:right-auto z-40 sm:max-w-[90vw] flex flex-wrap items-center gap-2 rounded-xl bg-emerald-700 text-white px-3.5 py-2 text-xs font-semibold shadow-lg border border-emerald-400/50">
      <RefreshCw className={`w-3.5 h-3.5 shrink-0 ${isSyncing ? 'animate-spin' : ''}`} />
      <span className="min-w-0 flex-1 sm:flex-initial">
        {isSyncing
          ? `Menyinkronkan ${queuedCount} file offline ke Drive...`
          : `${queuedCount} file offline siap disinkronkan`}
      </span>
      {!isSyncing && onSyncNow && (
        <button
          type="button"
          onClick={onSyncNow}
          className="px-2 py-0.5 rounded-lg bg-white text-emerald-950 font-bold hover:bg-emerald-50 cursor-pointer shrink-0"
        >
          Sinkronkan
        </button>
      )}
    </div>
  );
};
