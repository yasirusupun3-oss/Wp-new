'use client';

import {
  addDoc,
  collection,
  doc,
  onSnapshot,
  query,
  serverTimestamp,
  updateDoc,
  where,
  type Unsubscribe,
} from 'firebase/firestore';
import { db } from '@/lib/firebase';

export type CallType = 'voice' | 'video';
export type CallStatus = 'ringing' | 'accepted' | 'declined' | 'ended' | 'missed';

export interface CallInvite {
  id: string;
  callerId: string;
  callerName: string;
  callerPhoto?: string | null;
  calleeId: string;
  calleeName: string;
  callType: CallType;
  channelName: string;
  status: CallStatus;
}

export interface StartCallArgs {
  callerId: string;
  callerName: string;
  callerPhoto?: string | null;
  calleeId: string;
  calleeName: string;
  callType: CallType;
}

const CALLS = 'calls';

/**
 * Both participants must join the SAME Agora channel, so the caller writes the
 * channel name into the invite document and the callee reads it back on accept.
 */
export function makeChannelName(uidA: string, uidB: string): string {
  const pair = [uidA, uidB].sort().join('_');
  return `call_${pair}_${Date.now()}`;
}

export async function createCallInvite(
  args: StartCallArgs,
): Promise<{ callId: string; channelName: string }> {
  const channelName = makeChannelName(args.callerId, args.calleeId);
  const ref = await addDoc(collection(db, CALLS), {
    callerId: args.callerId,
    callerName: args.callerName,
    callerPhoto: args.callerPhoto ?? null,
    calleeId: args.calleeId,
    calleeName: args.calleeName,
    callType: args.callType,
    channelName,
    status: 'ringing',
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });
  return { callId: ref.id, channelName };
}

export async function setCallStatus(callId: string, status: CallStatus): Promise<void> {
  await updateDoc(doc(db, CALLS, callId), {
    status,
    updatedAt: serverTimestamp(),
  });
}

/**
 * Listen to the invites addressed to `uid`. We only filter on `calleeId` so no
 * composite index is required; the status is filtered client-side.
 */
export function listenIncomingCalls(
  uid: string,
  handler: (invite: CallInvite | null) => void,
): Unsubscribe {
  const q = query(collection(db, CALLS), where('calleeId', '==', uid));
  return onSnapshot(
    q,
    (snap) => {
      const ringing = snap.docs
        .map((d) => {
          const data = d.data();
          return {
            id: d.id,
            callerId: data.callerId ?? '',
            callerName: data.callerName ?? 'Someone',
            callerPhoto: data.callerPhoto ?? null,
            calleeId: data.calleeId ?? '',
            calleeName: data.calleeName ?? '',
            callType: data.callType ?? 'voice',
            channelName: data.channelName ?? '',
            status: data.status ?? 'ended',
          } as CallInvite;
        })
        .filter((c) => c.status === 'ringing');
      handler(ringing.length > 0 ? ringing[0] : null);
    },
    (err) => {
      console.error('[calls] incoming listener error:', err);
    },
  );
}

/**
 * Listen to a single call document so the caller can react when the callee
 * accepts, declines, or ends the call.
 */
export function listenCall(
  callId: string,
  handler: (status: CallStatus) => void,
): Unsubscribe {
  return onSnapshot(
    doc(db, CALLS, callId),
    (snap) => {
      if (!snap.exists()) return;
      handler((snap.data().status as CallStatus) ?? 'ended');
    },
    (err) => console.error('[calls] call listener error:', err),
  );
}