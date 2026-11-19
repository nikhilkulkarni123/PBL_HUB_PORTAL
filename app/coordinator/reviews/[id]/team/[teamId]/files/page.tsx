import { requireAnyRole } from '@/lib/auth';
import { redirect, notFound } from 'next/navigation';
import { query } from '@/lib/db';
import { humanBytes } from '@/lib/review-submissions';
import Link from 'next/link';

export default async function CoordinatorTeamFilesPage({
  params,
}: {
  params: Promise<{ id: string; teamId: string }>;
}) {
  const u = await requireAnyRole(['PBL_COORDINATOR', 'HOD']);
  if (!u) redirect('/login');

  const { id, teamId } = await params;
  const rid = Number(id);
  const tid = Number(teamId);

  // Fetch team & review context
  const ctx = (
    await query<any>(
      `SELECT rv.id as review_id, rv.name as review_name, rv.pbl_cycle_id,
              t.id as team_id, t.team_code, t.team_name,
              p.title as project_title,
              f.name as guide_name,
              ls.name as leader_name, ls.usn as leader_usn,
              s.id as submission_id, s.status as submission_status, s.submitted_at,
              sub_user.display_name as submitted_by_name
       FROM teams_v2 t
       JOIN pbl_reviews_v2 rv ON rv.id = $1
       LEFT JOIN project_allocations_v2 pa ON pa.team_id = t.id AND pa.status = 'ACTIVE'
       LEFT JOIN projects_v2 p ON p.id = pa.project_id
       LEFT JOIN faculty_v2 f ON f.id = pa.guide_faculty_id
       LEFT JOIN student_enrollments_v2 le ON le.id = t.leader_enrollment_id
       LEFT JOIN students_v2 ls ON ls.id = le.student_id
       LEFT JOIN team_review_submissions_v4 s ON s.review_id = rv.id AND s.team_id = t.id
       LEFT JOIN users_v2 sub_user ON sub_user.id = s.submitted_by_user_id
       WHERE t.id = $2`,
      [rid, tid]
    )
  )[0];

  if (!ctx) notFound();

  // Fetch requirements and submitted items
  const reqs = await query<any>(
    `SELECT r.*, COUNT(i.id)::int submitted_count 
     FROM review_file_requirements_v4 r 
     LEFT JOIN team_review_submission_items_v4 i ON i.requirement_id = r.id AND i.submission_id = $2 
     WHERE r.review_id = $1 
     GROUP BY r.id 
     ORDER BY r.display_order`,
    [rid, ctx.submission_id || 0]
  );

  const items = ctx.submission_id
    ? await query<any>(
        `SELECT i.* 
         FROM team_review_submission_items_v4 i 
         WHERE i.submission_id = $1 
         ORDER BY i.requirement_id, i.created_at`,
        [ctx.submission_id]
      )
    : [];

  const grouped: Record<string, any[]> = {};
  items.forEach((x: any) => (grouped[String(x.requirement_id)] ??= []).push(x));

  // Team members
  const members = await query<any>(
    `SELECT s.name, s.usn, se.code as section, (tm.member_role = 'LEADER') as is_leader
     FROM team_members_v2 tm
     JOIN student_enrollments_v2 e ON e.id = tm.enrollment_id
     JOIN students_v2 s ON s.id = e.student_id
     LEFT JOIN sections_v2 se ON se.id = e.section_id
     WHERE tm.team_id = $1 AND tm.status = 'ACTIVE'
     ORDER BY (tm.member_role = 'LEADER') DESC, s.name ASC`,
    [tid]
  );

  return (
    <section className="section">
      <div className="container">
        <div style={{ marginBottom: '16px', display: 'flex', gap: '10px', alignItems: 'center', flexWrap: 'wrap' }}>
          <Link
            href={`/coordinator/submissions?cycle=${ctx.pbl_cycle_id}&review=${ctx.review_id}`}
            className="btn secondary"
            style={{ fontSize: '13px', padding: '6px 12px' }}
          >
            ← Back to Submissions Tracker
          </Link>
          <Link
            href={`/coordinator/reviews/${ctx.review_id}/team/${ctx.team_id}`}
            className="btn secondary"
            style={{ fontSize: '13px', padding: '6px 12px' }}
          >
            📊 View Rubric Marks
          </Link>
        </div>

        <h1>Review Submissions · {ctx.team_code}</h1>

        <div className="card" style={{ marginBottom: '24px' }}>
          <h2>{ctx.review_name} — {ctx.team_code} ({ctx.team_name})</h2>
          <p><b>Leader:</b> {ctx.leader_name} ({ctx.leader_usn})</p>
          <p><b>Project Title:</b> {ctx.project_title || 'Unallocated'}</p>
          <p><b>Guide Faculty:</b> {ctx.guide_name || 'Unassigned'}</p>
          <p>
            <b>Submission Status:</b>{' '}
            <span
              className="status"
              style={{
                backgroundColor: ctx.submission_status === 'SUBMITTED' ? '#dcfce7' : '#fee2e2',
                color: ctx.submission_status === 'SUBMITTED' ? '#15803d' : '#991b1b',
              }}
            >
              {ctx.submission_status || 'NOT SUBMITTED'}
            </span>
          </p>
          {ctx.submitted_at && (
            <p>
              <b>Submitted At:</b> {new Date(ctx.submitted_at).toLocaleString()}{' '}
              {ctx.submitted_by_name && `by ${ctx.submitted_by_name}`}
            </p>
          )}

          <div style={{ marginTop: '16px', paddingTop: '12px', borderTop: '1px solid var(--border)' }}>
            <b>Team Members ({members.length}):</b>
            <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', marginTop: '6px' }}>
              {members.map((m: any, idx: number) => (
                <span
                  key={idx}
                  style={{
                    backgroundColor: '#f1f5f9',
                    padding: '4px 8px',
                    borderRadius: '6px',
                    fontSize: '12px',
                  }}
                >
                  {m.is_leader && '★ '}{m.name} ({m.usn}{m.section ? ` · Sec ${m.section}` : ''})
                </span>
              ))}
            </div>
          </div>
        </div>

        {!reqs.length && (
          <div className="notice">No review deliverables were configured for this review.</div>
        )}

        <div style={{ display: 'grid', gap: '16px' }}>
          {reqs.map((r: any) => (
            <div className="card" key={r.id}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <h3 style={{ margin: 0 }}>
                  {r.title} {r.is_required && <span className="tag">Required</span>}
                </h3>
                <span style={{ fontSize: '12px', color: 'var(--muted)' }}>Type: {r.requirement_type}</span>
              </div>
              {r.description && <p style={{ color: 'var(--muted)', margin: '8px 0' }}>{r.description}</p>}
              {(grouped[String(r.id)] || []).length ? (
                (grouped[String(r.id)] || []).map((i: any) => (
                  <div key={i.id} style={{ marginTop: '8px' }}>
                    {i.url_value ? (
                      <a className="btn secondary" href={i.url_value} target="_blank" rel="noopener noreferrer">
                        🔗 Open Link: {i.url_value}
                      </a>
                    ) : (
                      <a className="btn secondary" href={`/api/review-submission-files/${i.id}`}>
                        ⬇️ Download {i.original_filename} ({humanBytes(Number(i.size_bytes || 0))})
                      </a>
                    )}
                  </div>
                ))
              ) : (
                <p className="muted" style={{ margin: '8px 0 0' }}>Not provided by team.</p>
              )}
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}

