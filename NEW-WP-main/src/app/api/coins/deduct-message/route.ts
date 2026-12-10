import { NextRequest, NextResponse } from 'next/server';
import { FieldValue } from 'firebase-admin/firestore';
import { getAdminDb } from '@/lib/firebase-admin';
import { verifyUser } from '@/lib/serverAuth';

const COST_PER_MESSAGE = 10;
const RECEIVER_SHARE = 0.5; // 50% of each paid message is credited to the recipient

// ---------------------------------------------------------------------------
// POST /api/coins/deduct-message   { chatId }
// Charges the signed-in user COST_PER_MESSAGE coins for sending a chat message
// and credits half of it to the other participant. The client calls this BEFORE
// writing the message, so a user with too few coins can never send for free
// (HTTP 402 = not enough coins).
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

    // chatId is "<uid1>_<uid2>" (lexicographically sorted). Work out the other
    // participant so we can credit them their share of the message fee.
    const parts = chatId.split('_');
    const otherUserId =
      parts.length === 2 ? (parts[0] === userId ? parts[1] : parts[0]) : '';
    const receiverShare = Math.floor(COST_PER_MESSAGE * RECEIVER_SHARE);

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

      // Credit the recipient (if it's a real 1:1 chat and the account exists).
      if (otherUserId && receiverShare > 0) {
        const receiverRef = db.collection('users').doc(otherUserId);
        const receiverSnap = await transaction.get(receiverRef);
        if (receiverSnap.exists) {
          const receiverBalance: number = receiverSnap.data()?.coinBalance ?? 0;
          const receiverBalanceAfter = receiverBalance + receiverShare;
          transaction.update(receiverRef, {
            coinBalance: receiverBalanceAfter,
            totalEarned: FieldValue.increment(receiverShare),
          });
          transaction.set(db.collection('coinTransactions').doc(), {
            userId: otherUserId,
            type: 'message_earned',
            amount: receiverShare,
            balanceAfter: receiverBalanceAfter,
            referenceType: 'message',
            chatId,
            fromUserId: userId,
            description: 'Earned from an incoming chat message',
            createdAt: FieldValue.serverTimestamp(),
          });
        }
      }

      return { newBalance, receiverShare };
    });

    return NextResponse.json({
      success: true,
      cost: COST_PER_MESSAGE,
      balanceAfter: result.newBalance,
      receiverShare: result.receiverShare,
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