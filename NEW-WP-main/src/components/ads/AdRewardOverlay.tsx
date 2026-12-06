'use client';

import { useState, useEffect, useCallback, useRef } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { Gift, X, Play, ChevronLeft, CheckCircle2, AlertTriangle, Clock } from 'lucide-react';
import { useAuth } from '@/hooks/useAuth';
import { useAuthStore, useWalletStore } from '@/lib/store';
import { authFetch } from '@/lib/authFetch';
import VastAdPlayer from './VastAdPlayer';
import { AD_COINS, MAX_ADS_PER_DAY, saveAdState, todayStr } from '@/lib/adState';

// Your HilltopAds video (VAST) tag URL. In the HilltopAds dashboard create a
// "Video / VAST" ad zone, copy its VAST tag URL and put it in
// NEXT_PUBLIC_VAST_AD_TAG_URL (see .env.example).
const VAST_TAG_URL = process.env.NEXT_PUBLIC_VAST_AD_TAG_URL || '';

type Phase = 'loading' | 'daily' | 'offer' | 'watching' | 'done' | 'limit' | 'error';

interface Props {
  /** True when opened automatically right after login: shows the daily login
   *  bonus popup (once per day). If today's bonus was already collected and
   *  nothing else is pending, the overlay closes itself silently. */
  afterLogin?: boolean;
  onClose: () => void;
}

export default function AdRewardOverlay({ afterLogin, onClose }: Props) {
  const { user } = useAuth();
  const setCoinBalance = useWalletStore((s) => s.setCoinBalance);

  const [phase, setPhase] = useState<Phase>('loading');
  const [adsWatched, setAdsWatched] = useState(0);
  const [dailyCoins, setDailyCoins] = useState(100);
  const [coinsEarned, setCoinsEarned] = useState(0);
  const [errorMessage, setErrorMessage] = useState('');
  const startedRef = useRef(false);
  const completedRef = useRef(false);

  const syncBalance = useCallback(
    (balance: number) => {
      setCoinBalance(balance);
      const u = useAuthStore.getState().user;
      if (u) useAuthStore.getState().setUser({ ...u, coinBalance: balance });
    },
    [setCoinBalance],
  );

  const rememberAds = useCallback((count: number) => {
    setAdsWatched(count);
    saveAdState({ date: todayStr(), adsWatchedToday: count, lastDailyBonusDone: true });
  }, []);

  // On open: read the real server-side status, claim today's login bonus if
  // it hasn't been collected yet and show it as a popup.
  useEffect(() => {
    if (!user?.uid || startedRef.current) return;
    startedRef.current = true;

    (async () => {
      try {
        const statusRes = await authFetch('/api/rewards');
        const status = await statusRes.json();
        const watched: number = status?.adsWatchedToday ?? 0;
        rememberAds(watched);
        if (typeof status?.dailyLoginCoins === 'number') setDailyCoins(status.dailyLoginCoins);

        if (afterLogin && status?.success && !status.dailyLoginClaimed) {
          const claimRes = await authFetch('/api/rewards', {
            method: 'POST',
            body: JSON.stringify({ type: 'daily_login' }),
          });
          const claim = await claimRes.json();
          if (claim?.success) {
            syncBalance(claim.balance);
            setDailyCoins(claim.coins);
            setPhase('daily');
            return;
          }
        }
        if (afterLogin) {
          // Bonus already collected today (or couldn't be claimed) — don't nag.
          onClose();
          return;
        }
        setPhase(watched >= MAX_ADS_PER_DAY ? 'limit' : 'offer');
      } catch {
        if (afterLogin) onClose();
        else setPhase('offer');
      }
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user?.uid]);

  const startWatching = useCallback(() => {
    if (adsWatched >= MAX_ADS_PER_DAY) {
      setPhase('limit');
      return;
    }
    if (!VAST_TAG_URL) {
      setErrorMessage('Video ads are not set up yet (missing NEXT_PUBLIC_VAST_AD_TAG_URL).');
      setPhase('error');
      return;
    }
    completedRef.current = false;
    setPhase('watching');
  }, [adsWatched]);

  // Called only once the ad video has played to the end.
  const handleAdComplete = useCallback(async () => {
    if (completedRef.current) return;
    completedRef.current = true;
    try {
      const res = await authFetch('/api/rewards', {
        method: 'POST',
        body: JSON.stringify({ type: 'ad_reward' }),
      });
      const data = await res.json();
      if (data.success) {
        syncBalance(data.balance);
        setCoinsEarned(data.coins ?? AD_COINS);
        rememberAds(data.adsWatchedToday ?? adsWatched + 1);
        setPhase('done');
      } else if (data.error === 'AD_LIMIT_REACHED') {
        setPhase('limit');
      } else {
        setErrorMessage(data.message || 'Could not grant the reward. Please try again.');
        setPhase('error');
      }
    } catch {
      setErrorMessage('Network error — your coins were not added. Please try again.');
      setPhase('error');
    }
  }, [adsWatched, rememberAds, syncBalance]);

  const handleAdError = useCallback((reason: string) => {
    setErrorMessage(reason);
    setPhase('error');
  }, []);

  const adsLeft = Math.max(0, MAX_ADS_PER_DAY - adsWatched);

  if (phase === 'loading') {
    // Invisible while we check the server (so nothing flashes on screen).
    return afterLogin ? null : (
      <div className="fixed inset-0 z-[80] bg-[#0B141A] flex items-center justify-center w-full max-w-lg mx-auto">
        <div className="w-7 h-7 border-2 border-[#25D366] border-t-transparent rounded-full animate-spin" />
      </div>
    );
  }

  return (
    <AnimatePresence>
      <motion.div
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        className="fixed inset-0 z-[80] bg-[#0B141A] flex flex-col w-full max-w-lg mx-auto"
      >
        {/* Header */}
        <div className="flex items-center justify-between px-4 py-3.5 border-b border-white/10 shrink-0">
          <div className="flex items-center gap-2">
            {phase === 'watching' ? (
              <span className="w-5 h-5" />
            ) : (
              <button onClick={onClose} className="text-white/60" aria-label="Back">
                <ChevronLeft className="w-5 h-5" />
              </button>
            )}
            <Gift className="w-[18px] h-[18px] text-[#FFD700]" />
            <span className="text-white text-sm font-semibold">Free Coins</span>
          </div>
          {phase === 'watching' ? (
            <span className="text-white/40 text-xs">
              Video {Math.min(adsWatched + 1, MAX_ADS_PER_DAY)} of {MAX_ADS_PER_DAY}
            </span>
          ) : (
            <button onClick={onClose} className="text-white/40 hover:text-white" aria-label="Close">
              <X className="w-5 h-5" />
            </button>
          )}
        </div>

        <div className="flex-1 flex flex-col overflow-y-auto">
          {/* DAILY LOGIN BONUS POPUP */}
          {phase === 'daily' && (
            <div className="flex-1 flex flex-col items-center justify-center gap-5 px-6">
              <motion.div
                initial={{ scale: 0.4, rotate: -15 }}
                animate={{ scale: 1, rotate: 0 }}
                transition={{ type: 'spring', stiffness: 260, damping: 14 }}
                className="w-24 h-24 rounded-3xl flex items-center justify-center text-5xl"
                style={{ background: 'linear-gradient(135deg,#FFD700,#FFA500)', boxShadow: '0 0 40px rgba(255,215,0,0.35)' }}
              >
                🎁
              </motion.div>
              <div className="text-center">
                <p className="text-white text-lg font-bold">Daily Login Bonus!</p>
                <p className="text-[#FFD700] text-2xl font-extrabold mt-1">+{dailyCoins} coins</p>
                <p className="text-white/50 text-xs mt-2">Come back every day for more free coins.</p>
              </div>
              <div className="w-full flex flex-col gap-2.5">
                {adsLeft > 0 && (
                  <button
                    onClick={startWatching}
                    className="w-full py-3 rounded-xl font-semibold text-sm"
                    style={{ background: 'linear-gradient(135deg,#25D366,#128C7E)', color: '#000' }}
                  >
                    <Play className="w-4 h-4 inline mr-1.5" />
                    Watch a video — earn {AD_COINS} more
                  </button>
                )}
                <button onClick={onClose} className="w-full py-2.5 rounded-xl bg-white/5 text-white text-sm font-semibold">
                  Awesome, thanks!
                </button>
              </div>
            </div>
          )}

          {/* OFFER */}
          {phase === 'offer' && (
            <div className="flex-1 flex flex-col items-center justify-center gap-4 px-6">
              <div
                className="w-16 h-16 rounded-2xl flex items-center justify-center text-3xl"
                style={{ background: 'linear-gradient(135deg,#FFD700,#FFA500)' }}
              >
                🎁
              </div>
              <div className="text-center">
                <p className="text-white font-semibold">Watch videos, earn coins</p>
                <p className="text-white/50 text-xs mt-1">Earn {AD_COINS} coins per video</p>
                <p className="text-[#25D366] text-xs mt-0.5">
                  {adsLeft} of {MAX_ADS_PER_DAY} videos left today
                </p>
              </div>
              <button
                onClick={startWatching}
                disabled={adsLeft === 0}
                className="w-full py-3 rounded-xl font-semibold text-sm disabled:opacity-40"
                style={{ background: 'linear-gradient(135deg,#25D366,#128C7E)', color: '#000' }}
              >
                <Play className="w-4 h-4 inline mr-1.5" />
                Watch Video ({adsLeft}/{MAX_ADS_PER_DAY} left)
              </button>
              <button onClick={onClose} className="text-white/30 text-xs">Skip for now</button>
            </div>
          )}

          {/* WATCHING */}
          {phase === 'watching' && (
            <div className="flex-1">
              <VastAdPlayer vastTagUrl={VAST_TAG_URL} onComplete={handleAdComplete} onError={handleAdError} />
            </div>
          )}

          {/* DONE */}
          {phase === 'done' && (
            <div className="flex-1 flex flex-col items-center justify-center gap-4 px-6">
              <div
                className="w-16 h-16 rounded-2xl flex items-center justify-center"
                style={{ background: 'linear-gradient(135deg,#25D366,#128C7E)' }}
              >
                <CheckCircle2 className="w-8 h-8 text-black" />
              </div>
              <div className="text-center">
                <p className="text-white font-semibold">+{coinsEarned} coins earned!</p>
                <p className="text-white/40 text-xs mt-1">{adsLeft} more videos available today</p>
              </div>
              <div className="flex gap-3 w-full">
                {adsLeft > 0 && (
                  <button
                    onClick={startWatching}
                    className="flex-1 py-2.5 rounded-xl text-sm font-semibold"
                    style={{ background: 'linear-gradient(135deg,#25D366,#128C7E)', color: '#000' }}
                  >
                    Watch Another
                  </button>
                )}
                <button onClick={onClose} className="flex-1 py-2.5 rounded-xl bg-white/5 text-white text-sm font-semibold">
                  Done
                </button>
              </div>
            </div>
          )}

          {/* LIMIT */}
          {phase === 'limit' && (
            <div className="flex-1 flex flex-col items-center justify-center gap-4 px-6">
              <Clock className="w-10 h-10 text-white/40" />
              <div className="text-center">
                <p className="text-white font-semibold">Daily limit reached</p>
                <p className="text-white/40 text-xs mt-1">
                  You&apos;ve watched {MAX_ADS_PER_DAY} videos today. Come back tomorrow!
                </p>
              </div>
              <button onClick={onClose} className="w-full py-2.5 rounded-xl bg-white/5 text-white text-sm font-semibold">
                Close
              </button>
            </div>
          )}

          {/* ERROR */}
          {phase === 'error' && (
            <div className="flex-1 flex flex-col items-center justify-center gap-4 px-6">
              <AlertTriangle className="w-10 h-10 text-yellow-400" />
              <div className="text-center">
                <p className="text-white font-semibold">Couldn&apos;t load the video</p>
                <p className="text-white/40 text-xs mt-1">{errorMessage || 'Please try again in a moment.'}</p>
              </div>
              <button
                onClick={() => setPhase(adsWatched >= MAX_ADS_PER_DAY ? 'limit' : 'offer')}
                className="w-full py-2.5 rounded-xl bg-white/5 text-white text-sm font-semibold"
              >
                Back
              </button>
            </div>
          )}
        </div>
      </motion.div>
    </AnimatePresence>
  );
}
