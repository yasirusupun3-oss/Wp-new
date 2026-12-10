import { NextRequest, NextResponse } from 'next/server';
import { FieldValue } from 'firebase-admin/firestore';
import { getAdminDb } from '@/lib/firebase-admin';
import { verifyUser } from '@/lib/serverAuth';

const COST_PER_MINUTE = 1500; // coins charged to the caller per minute
const RECEIVER_SHARE = 0.7; // 70% of the charge goes to the callee
const GRACE_PERIOD_SECONDS = 30;
const SUPPORTED_CALL_TYPES = ['voice', 'video'] as const;

interface CallBillingBody {
  callType: 'voice' | 'video';
  partnerId: string;
  durationSeconds: number;
}

interface BillingConfigResponse {
  costPerMinute: number;
  gracePeriodSeconds: number;
  supportedTypes: string[];
}

// GET /api/coins/call-billing — billing config for the client to display rates.
export async function GET() {
  const config: BillingConfigResponse = {
    costPerMinute: COST_PER_MINUTE,
    gracePeriodSeconds: GRACE_PERIOD_SECONDS,
    supportedTypes: [...SUPPORTED_CALL_TYPES],
  };
  return NextResponse.json(config);
}

// POST /api/coins/call-billing — bills the CALLER for a completed call and
// credits the callee their share. The caller id comes from the verified auth
// token, never from the request body, so a user can't bill someone else.
export async function POST(request: NextRequest) {
  const auth = await verifyUser(request);
  if (!auth.ok) {
    return NextResponse.json({ success: false, error: auth.error }, { status: auth.status });
  }
  const userId = auth.uid;

  try {
    const body: Partial<CallBillingBody> = await request.json();

    if (!body.callType || !SUPPORTED_CALL_TYPES.includes(body.callType as (typeof SUPPORTED_CALL_TYPES)[number])) {
      return NextResponse.json(
        { success: false, error: `callType must be one of: ${SUPPORTED_CALL_TYPES.join(', ')}` },
        { status: 400 },
      );
    }
    if (!body.partnerId || typeof body.partnerId !== 'string' || body.partnerId.trim() === '') {
      return NextResponse.json({ success: false, error: 'Missing or invalid partnerId' }, { status: 400 });
    }
    if (body.partnerId === userId) {
      return NextResponse.json({ success: false, error: 'Cannot bill a call to yourself' }, { status: 400 });
    }
    if (typeof body.durationSeconds !== 'number' || !Number.isFinite(body.durationSeconds) || body.durationSeconds <= 0) {
      return NextResponse.json({ success: false, error: 'durationSeconds must be a positive number' }, { status: 400 });
    }

    const { callType, partnerId, durationSeconds } = body;

    const billableSeconds = Math.max(0, durationSeconds - GRACE_PERIOD_SECONDS);
    const minutes = Math.ceil(billableSeconds / 60);
    const totalCost = minutes * COST_PER_MINUTE;

    const db = getAdminDb();

    const result = await db.runTransaction(async (transaction) => {
      const userRef = db.collection('users').doc(userId);
      const partnerRef = db.collection('users').doc(partnerId);

      const [userSnap, partnerSnap] = await Promise.all([
        transaction.get(userRef),
        transaction.get(partnerRef),
      ]);

      if (!userSnap.exists) throw new Error('USER_NOT_FOUND');

      const currentBalance = userSnap.data()?.coinBalance ?? 0;
      const hasSufficientFunds = currentBalance >= totalCost;
      const partnerName = partnerSnap.exists ? (partnerSnap.data()?.displayName ?? 'User') : 'User';

      let actualCost = totalCost;
      let balanceAfter = currentBalance;
      let callStatus: string;
      let receiverCredit = 0;
      let partnerBalanceAfter: number | null = null;

      if (hasSufficientFunds && totalCost > 0) {
        balanceAfter = currentBalance - totalCost;
        callStatus = 'completed';
        receiverCredit = Math.floor(totalCost * RECEIVER_SHARE);
        transaction.update(userRef, { coinBalance: balanceAfter });
      } else if (currentBalance > 0) {
        // Partial: charge what's left, then stop the call.
        callStatus = 'insufficient_funds';
        actualCost = currentBalance;
        balanceAfter = 0;
        receiverCredit = Math.floor(actualCost * RECEIVER_SHARE);
        transaction.update(userRef, { coinBalance: 0 });
      } else {
        callStatus = 'insufficient_funds';
        actualCost = 0;
        receiverCredit = 0;
      }

      // Credit the callee with their share (if the partner account exists).
      if (receiverCredit > 0 && partnerSnap.exists) {
        const partnerBalance = partnerSnap.data()?.coinBalance ?? 0;
        partnerBalanceAfter = partnerBalance + receiverCredit;
        transaction.update(partnerRef, {
          coinBalance: partnerBalanceAfter,
          totalEarned: FieldValue.increment(receiverCredit),
        });

        const partnerTxRef = db.collection('coinTransactions').doc();
        transaction.set(partnerTxRef, {
          userId: partnerId,
          type: 'call_earned',
          amount: receiverCredit,
          balanceAfter: partnerBalanceAfter,
          referenceType: 'call',
          fromUserId: userId,
          callType,
          durationSeconds,
          description: `${callType} call earnings (${minutes} min)`,
          createdAt: FieldValue.serverTimestamp(),
        });
      }

      if (actualCost > 0) {
        const txRef = db.collection('coinTransactions').doc();
        transaction.set(txRef, {
          userId,
          type: callStatus === 'completed' ? 'call_charged' : 'call_partial',
          amount: -actualCost,
          balanceAfter,
          callType,
          partnerId,
          durationSeconds,
          minutes,
          costPerMinute: COST_PER_MINUTE,
          description: `${callType} call with ${partnerId} (${minutes} min)`,
          createdAt: FieldValue.serverTimestamp(),
        });
      }

      const callRecordRef = db.collection('callRecords').doc();
      transaction.set(callRecordRef, {
        userId,
        partnerId,
        partnerName,
        callType,
        durationSeconds,
        minutes,
        costPerMinute: COST_PER_MINUTE,
        totalCost: actualCost,
        balanceAfter,
        status: callStatus,
        createdAt: FieldValue.serverTimestamp(),
      });

      return { balanceAfter, callStatus, actualCost, receiverCredit, partnerBalanceAfter };
    });

    return NextResponse.json({
      success: true,
      costPerMinute: COST_PER_MINUTE,
      minutes,
      totalCost: result.actualCost,
      balanceAfter: result.balanceAfter,
      receiverCredit: result.receiverCredit,
      callType,
      durationSeconds,
      callStatus: result.callStatus,
    });
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : 'Internal server error';

    if (message === 'USER_NOT_FOUND') {
      return NextResponse.json({ success: false, error: 'User not found' }, { status: 404 });
    }

    console.error('[call-billing] Unexpected error:', error);
    return NextResponse.json({ success: false, error: 'Internal server error' }, { status: 500 });
  }
}