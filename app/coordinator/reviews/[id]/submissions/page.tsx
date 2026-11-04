import { requireAnyRole } from '@/lib/auth';
import { redirect, notFound } from 'next/navigation';
import { query } from '@/lib/db';

export default async function CoordinatorReviewSubmissionsRedirect({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const u = await requireAnyRole(['PBL_COORDINATOR', 'HOD']);
  if (!u) redirect('/login');

  const { id } = await params;
  const rid = Number(id);

  const rv = (
    await query<any>(
      `SELECT rv.id, rv.pbl_cycle_id
       FROM pbl_reviews_v2 rv
       WHERE rv.id = $1`,
      [rid]
    )
  )[0];

  if (!rv) notFound();

  redirect(`/coordinator/submissions?cycle=${rv.pbl_cycle_id}&review=${rv.id}`);
}

