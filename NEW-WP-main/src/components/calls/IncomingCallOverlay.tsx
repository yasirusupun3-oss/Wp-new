'use client';

import { motion } from 'framer-motion';
import { Phone, PhoneOff, Video, User } from 'lucide-react';
import type { CallInvite } from '@/lib/calls';

interface IncomingCallOverlayProps {
  invite: CallInvite;
  onAccept: () => void;
  onDecline: () => void;
}

export default function IncomingCallOverlay({ invite, onAccept, onDecline }: IncomingCallOverlayProps) {
  const isVideo = invite.callType === 'video';

  return (
    <motion.div
      className="fixed inset-0 z-[70] flex flex-col items-center justify-between overflow-hidden"
      style={{ background: 'linear-gradient(160deg, #0B141A 0%, #10241C 55%, #0B141A 100%)' }}
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
    >
      {/* Ambient glow */}
      <div className="pointer-events-none absolute -top-32 left-1/2 h-80 w-80 -translate-x-1/2 rounded-full opacity-40 blur-3xl"
        style={{ background: isVideo ? 'radial-gradient(circle,#7C3AED,transparent 70%)' : 'radial-gradient(circle,#00A884,transparent 70%)' }} />

      <div className="relative z-10 flex w-full flex-1 flex-col items-center justify-center gap-6 px-8 pt-16">
        <motion.div
          className="relative flex h-32 w-32 items-center justify-center rounded-full text-5xl font-bold text-white shadow-2xl"
          style={{ background: 'linear-gradient(135deg,#25D366,#128C7E)' }}
          animate={{ scale: [1, 1.06, 1], boxShadow: [
            '0 0 0 0 rgba(37,211,102,0.5)',
            '0 0 0 24px rgba(37,211,102,0)',
            '0 0 0 0 rgba(37,211,102,0)',
          ] }}
          transition={{ duration: 1.8, repeat: Infinity, ease: 'easeOut' }}
        >
          {invite.callerPhoto ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={invite.callerPhoto} alt={invite.callerName} className="h-full w-full rounded-full object-cover" />
          ) : (
            <User size={56} />
          )}
        </motion.div>

        <div className="text-center">
          <h2 className="text-2xl font-semibold text-white">{invite.callerName}</h2>
          <p className="mt-1 flex items-center justify-center gap-2 text-sm text-white/60">
            {isVideo ? <Video size={16} className="text-purple-400" /> : <Phone size={16} className="text-emerald-400" />}
            Incoming {isVideo ? 'video' : 'voice'} call…
          </p>
        </div>
      </div>

      <div className="relative z-10 mb-16 flex w-full items-center justify-center gap-20">
        <div className="flex flex-col items-center gap-2">
          <motion.button
            onClick={onDecline}
            whileTap={{ scale: 0.9 }}
            className="flex h-[68px] w-[68px] items-center justify-center rounded-full bg-gradient-to-br from-red-500 to-red-600 shadow-lg shadow-red-600/40"
            aria-label="Decline call"
          >
            <PhoneOff size={30} className="text-white" />
          </motion.button>
          <span className="text-xs text-white/60">Decline</span>
        </div>

        <div className="flex flex-col items-center gap-2">
          <motion.button
            onClick={onAccept}
            whileTap={{ scale: 0.9 }}
            className="flex h-[68px] w-[68px] items-center justify-center rounded-full bg-gradient-to-br from-emerald-400 to-green-600 shadow-lg shadow-emerald-600/40"
            animate={{ scale: [1, 1.08, 1] }}
            transition={{ duration: 1.4, repeat: Infinity, ease: 'easeInOut' }}
            aria-label="Accept call"
          >
            {isVideo ? <Video size={30} className="text-white" /> : <Phone size={30} className="text-white" />}
          </motion.button>
          <span className="text-xs text-white/60">Accept</span>
        </div>
      </div>
    </motion.div>
  );
}