'use client';

import { useAppStore, useAuthStore, useWalletStore } from '@/lib/store';
import { requestAppFullscreen } from '@/lib/utils';
import { Search, MoreVertical, Camera, QrCode, Coins } from 'lucide-react';

const tabConfig: Record<string, { title: string; icons: Array<{ Icon: typeof Search; isLive?: boolean }> }> = {
  chats: {
    title: 'Wp-earn-money',
    icons: [
      { Icon: Search },
      { Icon: Camera, isLive: true },
      { Icon: MoreVertical },
    ],
  },
  'video-calls': {
    title: 'Video Calls',
    icons: [
      { Icon: Search },
      { Icon: MoreVertical },
    ],
  },
  calls: {
    title: 'Calls',
    icons: [
      { Icon: Search },
      { Icon: MoreVertical },
    ],
  },
  wallet: {
    title: 'Wallet',
    icons: [
      { Icon: QrCode },
      { Icon: MoreVertical },
    ],
  },
  settings: {
    title: 'Settings',
    icons: [
      { Icon: QrCode },
      { Icon: MoreVertical },
    ],
  },
};

export default function AppHeader() {
  const { activeTab, setShowLivePage, setActiveTab } = useAppStore();
  const user = useAuthStore((s) => s.user);
  const coinBalance = useWalletStore((s) => s.coinBalance);
  const config = tabConfig[activeTab] || tabConfig.chats;

  const initial = (user?.displayName || 'U').trim().charAt(0).toUpperCase();

  return (
    <header className="sticky top-0 z-40 safe-top">
      <div
        className="relative overflow-hidden"
        style={{
          background: 'linear-gradient(180deg, rgba(7,94,84,0.98) 0%, rgba(7,70,64,0.96) 100%)',
          backdropFilter: 'blur(20px)',
          WebkitBackdropFilter: 'blur(20px)',
        }}
      >
        {/* soft ambient highlight */}
        <div
          className="pointer-events-none absolute -top-16 -right-10 h-40 w-40 rounded-full opacity-30 blur-2xl"
          style={{ background: 'radial-gradient(circle, #25D366, transparent 70%)' }}
        />
        <div className="relative flex items-center justify-between px-3 py-2.5">
          {/* Left side: avatar + title */}
          <div className="flex items-center gap-3 min-w-0">
            <button
              onClick={() => setActiveTab('settings')}
              className="relative shrink-0"
              aria-label="Open profile"
            >
              <div
                className="h-10 w-10 rounded-full flex items-center justify-center text-white text-sm font-bold ring-2 ring-white/20"
                style={{ background: 'linear-gradient(135deg, #25D366, #128C7E)' }}
              >
                {user?.photoURL ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={user.photoURL} alt={user.displayName} className="h-full w-full rounded-full object-cover" />
                ) : (
                  initial
                )}
              </div>
              <span className="absolute bottom-0 right-0 h-3 w-3 rounded-full bg-[#25D366] border-2 border-[#075E54]" />
            </button>
            <div className="min-w-0">
              <h1 className="text-white text-[17px] font-semibold tracking-tight truncate leading-tight">
                {config.title}
              </h1>
              {user && (
                <p className="text-white/50 text-[11px] truncate leading-tight">{user.displayName}</p>
              )}
            </div>
          </div>

          {/* Right side: coin pill + action icons */}
          <div className="flex items-center gap-1">
            <button
              onClick={() => setActiveTab('wallet')}
              className="mr-1 flex items-center gap-1 rounded-full bg-black/25 px-2.5 py-1.5 border border-white/10"
              aria-label="Coin balance"
            >
              <Coins size={14} className="text-[#FFD700]" />
              <span className="text-[#FFD700] text-xs font-semibold tabular-nums">
                {coinBalance.toLocaleString()}
              </span>
            </button>
            {config.icons.map(({ Icon, isLive }, i) => (
              <button
                key={i}
                onClick={isLive ? () => { requestAppFullscreen(); setShowLivePage(true); } : undefined}
                className="touch-target relative flex items-center justify-center rounded-full p-2 text-white/90 hover:text-white hover:bg-white/10 transition-colors"
                aria-label={isLive ? 'Go Live' : 'action'}
              >
                <Icon size={20} />
                {isLive && (
                  <span className="absolute top-1 right-1 h-2.5 w-2.5 rounded-full bg-[#EA4335] border-2 border-[#075E54] live-pulse-dot" />
                )}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Haptic-like bottom shadow */}
      <div
        className="h-px"
        style={{
          background: 'linear-gradient(90deg, transparent, rgba(0, 168, 132, 0.35), transparent)',
          boxShadow: '0 2px 8px rgba(0, 0, 0, 0.35)',
        }}
      />
    </header>
  );
}