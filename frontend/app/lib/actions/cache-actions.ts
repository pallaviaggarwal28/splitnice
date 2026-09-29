'use server';

import { revalidateTag } from 'next/cache';

/**
 * Invalidate everything the dashboard renders.
 *
 * The three tags always move together: a single expense change alters who is involved,
 * what was spent, and who now owes whom, so they are never invalidated separately.
 */
export async function revalidateDashboardData() {
  revalidateTag('participants', 'max')
  revalidateTag('expenses', 'max')
  revalidateTag('balance', 'max')
}
