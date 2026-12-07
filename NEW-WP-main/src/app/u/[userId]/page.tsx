'use client';

export const dynamic = 'force-dynamic';

import { useEffect, useState } from 'react';
import { useParams, useRouter } from 'next/navigation';
import { motion } from 'framer-motion';
import { ArrowLeft, Loader2, MessageCircle, Video, UserX } from 'lucide-react';
import { doc, getDoc } from 'firebase/firestore';
import { db } from '@/lib/firebase';
import { useAuth } from '@/hooks/useAuth';
import type { UserProfile } from '@/lib/firebase';

const avatarColors = [
  '#FF6B6B', '#4ECDC4', '#45B7D1', '#96CEB4', '#FFEAA7',
  '#DDA0DD', '#82E0AA', '#F1948A', '#AED6F1', '#F9E79F',
];

function getAvatarColor(uid: string): string {
  let hash = 0;
  for (let i = 0; i < uid.length; i++) hash = uid.charCodeAt(i) + ((hash << 5) - hash);
  return avatarColors[Math.abs(hash) % avatarColors.length];
}

function getInitials(name: string): string {
  if (!name) return '??';
  const parts = name.trim().split(/\s+/);
  if (parts.length >= 2) return (parts[0][0] + parts[1][0]).toUpperCase();
  return name.slice(0, 2).toUpperCase();
}

export default function UserProfilePage() {
  const params = useParams();
  const router = useRouter();
  const targetUid = params.userId as string;
  const { user } = useAuth();

  const [profile, setProfile] = useState<Partial<UserProfile> | null | undefined>(undefined);

  useEffect(() => {
    let cancelled = false;
    getDoc(doc(db, 'users', targetUid))
      .then((snap) => {
        if (cancelled) return;
        setProfile(snap.exists() ? (snap.data() as UserProfile) : null);
      })
      .catch(() => {
        if (!cancelled) setProfile(null);
      });
    return () => {
      cancelled = true;
    };
  }, [targetUid]);

  const isSelf = user?.uid === targetUid;

  if (profile === undefined) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#0B141A]">
        <Loader2 className="w-7 h-7 text-[#25D366] animate-spin" />
      </div>
    );
  }

  if (profile === null) {
    return (
      <div className="min-h-screen flex flex-col bg-[#0B141A]">
        <div className="flex items-center gap-3 px-3 py-3 bg-[#075E54] shrink-0">
          <button onClick={() => router.back()} className="p-2 hover:bg-white/10 rounded-full">
            <ArrowLeft className="w-5 h-5 text-white" />
          </button>
          <p className="text-white font-semibold">Profile</p>
        </div>
        <div className="flex-1 flex flex-col items-center justify-center gap-3 px-6">
          <UserX className="w-10 h-10 text-white/20" />
          <p className="text-white/50 text-sm">This user couldn&apos;t be found.</p>
        </div>
      </div>
    );
  }

  const displayName = profile.displayName || 'User';
  const avatarColor = getAvatarColor(targetUid);
  const joined =
    (profile.createdAt as unknown as { toDate?: () => Date })?.toDate?.() ??
    (profile.createdAt instanceof Date ? profile.createdAt : null);

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      className="min-h-screen flex flex-col bg-[#0B141A]"
    >
      <div className="flex items-center gap-3 px-3 py-3 bg-[#075E54] shrink-0">
        <button onClick={() => router.back()} className="p-2 hover:bg-white/10 rounded-full">
          <ArrowLeft className="w-5 h-5 text-white" />
        </button>
        <p className="text-white font-semibold">Profile</p>
      </div>

      <div className="flex flex-col items-center px-6 pt-10 pb-6">
        <div
          className="w-28 h-28 rounded-full flex items-center justify-center text-white font-bold text-3xl overflow-hidden shrink-0"
          style={{ background: avatarColor, border: '3px solid rgba(255,255,255,0.08)' }}
        >
          {profile.photoURL ? (
            <img src={profile.photoURL} alt={displayName} className="w-full h-full object-cover" referrerPolicy="no-referrer" />
          ) : (
            <span>{getInitials(displayName)}</span>
          )}
        </div>
        <p className="text-white text-xl font-bold mt-4">{displayName}</p>
        {joined && (
          <p className="text-white/40 text-xs mt-1">
            Joined {joined.toLocaleDateString(undefined, { month: 'long', year: 'numeric' })}
          </p>
        )}

        {!isSelf && (
          <div className="flex gap-3 w-full mt-7">
            <button
              onClick={() => router.push(`/chat/${targetUid}`)}
              className="flex-1 flex items-center justify-center gap-2 py-3 rounded-xl font-semibold text-sm text-white"
              style={{ background: 'linear-gradient(135deg, #25D366, #128C7E)' }}
            >
              <MessageCircle className="w-4 h-4" />
              Message
            </button>
            <button
              onClick={() => router.push(`/video-call?name=${encodeURIComponent(displayName)}`)}
              className="flex-1 flex items-center justify-center gap-2 py-3 rounded-xl font-semibold text-sm text-white bg-white/10"
            >
              <Video className="w-4 h-4" />
              Video Call
            </button>
          </div>
        )}
      </div>
    </motion.div>
  );
}
