import { NextRequest, NextResponse } from 'next/server';
import { FieldValue } from 'firebase-admin/firestore';
import { getAdminDb } from '@/lib/firebase-admin';
import { verifyUser } from '@/lib/serverAuth';

const COST_PER_MESSAGE = 10;

// ---------------------------------------------------------------------------
// POST /api/coins/deduct-message   { chatId }
// Charges the signed-in user COST_PER_MESSAGE coins for sending a chat message.
// The client calls this BEFORE writing the message, so a user with too few
// coins can never get a free message out (HTTP 402 = not enough coins).
// ---------------------------------------------------------------------------
export async function POST(request: NextRequest) {
  const auth = await verifyUser(request);
  if (!auth.ok) {
    return NextResponse.json({ success: false, error: auth.error }, { status: auth.status });
  }
  const userId = auth.uid;

  try {
    const body = await request.json().catch(() => ({}));
    const chatId: string = typeof body.chatId === 'string' ? body.chatId.trim() : '';
    if (!chatId || !chatId.includes(userId)) {
      return NextResponse.json({ success: false, error: 'Invalid chatId' }, { status: 400 });
    }

    const db = getAdminDb();
    const result = await db.runTransaction(async (transaction) => {
      const userRef = db.collection('users').doc(userId);
      const userSnap = await transaction.get(userRef);
      if (!userSnap.exists) throw new Error('USER_NOT_FOUND');

      const currentBalance: number = userSnap.data()?.coinBalance ?? 0;
      if (currentBalance < COST_PER_MESSAGE) throw new Error('INSUFFICIENT_BALANCE');

      const newBalance = currentBalance - COST_PER_MESSAGE;
      transaction.update(userRef, {
        coinBalance: newBalance,
        totalSpent: FieldValue.increment(COST_PER_MESSAGE),
      });

      transaction.set(db.collection('coinTransactions').doc(), {
        userId,
        type: 'message_sent',
        amount: -COST_PER_MESSAGE,
        balanceAfter: newBalance,
        referenceType: 'message',
        chatId,
        description: 'Sent a chat message',
        createdAt: FieldValue.serverTimestamp(),
      });

      return { newBalance };
    });

    return NextResponse.json({
      success: true,
      cost: COST_PER_MESSAGE,
      balanceAfter: result.newBalance,
      chatId,
    });
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : '';
    if (message === 'INSUFFICIENT_BALANCE') {
      return NextResponse.json(
        { success: false, error: 'INSUFFICIENT_BALANCE', required: COST_PER_MESSAGE },
        { status: 402 },
      );
    }
    if (message === 'USER_NOT_FOUND') {
      return NextResponse.json({ success: false, error: 'User not found' }, { status: 404 });
    }
    console.error('[deduct-message] Unexpected error:', error);
    return NextResponse.json({ success: false, error: 'Server error' }, { status: 500 });
  }
}
