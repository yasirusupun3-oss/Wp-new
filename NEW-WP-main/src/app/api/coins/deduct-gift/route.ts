import { NextRequest, NextResponse } from 'next/server';
import { FieldValue } from 'firebase-admin/firestore';
import { getAdminDb } from '@/lib/firebase-admin';
import { verifyUser } from '@/lib/serverAuth';

// ---------------------------------------------------------------------------
// POST /api/coins/deduct-gift   { chatId, giftId, giftName, cost }
// Charges the signed-in user `cost` coins for sending a virtual gift.
// The client MUST call this and get success:true BEFORE writing the gift
// message, otherwise gifts would be completely free (no server-side check
// existed before this route).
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
    const giftId: string = typeof body.giftId === 'string' ? body.giftId.trim() : 'gift';
    const giftName: string = typeof body.giftName === 'string' ? body.giftName.trim() : 'Gift';
    const cost = Number(body.cost);

    if (!chatId || !chatId.includes(userId)) {
      return NextResponse.json({ success: false, error: 'Invalid chatId' }, { status: 400 });
    }
    if (!Number.isFinite(cost) || cost <= 0 || cost > 100000) {
      return NextResponse.json({ success: false, error: 'Invalid gift cost' }, { status: 400 });
    }

    const db = getAdminDb();
    const result = await db.runTransaction(async (transaction) => {
      const userRef = db.collection('users').doc(userId);
      const userSnap = await transaction.get(userRef);
      if (!userSnap.exists) throw new Error('USER_NOT_FOUND');

      const currentBalance: number = userSnap.data()?.coinBalance ?? 0;
      if (currentBalance < cost) throw new Error('INSUFFICIENT_BALANCE');

      const newBalance = currentBalance - cost;
      transaction.update(userRef, {
        coinBalance: newBalance,
        totalSpent: FieldValue.increment(cost),
      });

      transaction.set(db.collection('coinTransactions').doc(), {
        userId,
        type: 'gift_sent',
        amount: -cost,
        balanceAfter: newBalance,
        referenceType: 'gift',
        chatId,
        giftId,
        giftName,
        description: `Sent gift: ${giftName}`,
        createdAt: FieldValue.serverTimestamp(),
      });

      return { newBalance };
    });

    return NextResponse.json({ success: true, cost, balanceAfter: result.newBalance, chatId });
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : '';
    if (message === 'INSUFFICIENT_BALANCE') {
      return NextResponse.json({ success: false, error: 'INSUFFICIENT_BALANCE' }, { status: 402 });
    }
    if (message === 'USER_NOT_FOUND') {
      return NextResponse.json({ success: false, error: 'User not found' }, { status: 404 });
    }
    console.error('[deduct-gift] Unexpected error:', error);
    return NextResponse.json({ success: false, error: 'Server error' }, { status: 500 });
  }
}
