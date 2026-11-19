import { requireAnyRole } from '@/lib/auth';
import { redirect, notFound } from 'next/navigation';
import { query } from '@/lib/db';
import Link from 'next/link';

export default async function CoordinatorTeamEvaluationPage({
  params,
}: {
  params: Promise<{ id: string; teamId: string }>;
}) {
  const u = await requireAnyRole(['PBL_COORDINATOR', 'HOD']);
  if (!u) redirect('/login');

  const { id, teamId } = await params;
  const rid = Number(id);
  const tid = Number(teamId);

  // 1. Fetch team, review, guide and evaluation context
  const ctx = (
    await query<any>(
      `SELECT rv.id as review_id, rv.name as review_name, rv.pbl_cycle_id, rv.maximum_marks,
              pc.semester, pr.name as program_name, pr.code as program_code,
              t.id as team_id, t.team_code, t.team_name,
              p.title as project_title, p.problem_statement, p.domain,
              f.name as guide_name, f.designation as guide_designation, f.department as guide_department,
              ev.id as evaluation_id,
              COALESCE(ev.status, 'NOT_EVALUATED') as evaluation_status,
              ev.faculty_remarks,
              ev.faculty_declaration_accepted,
              ev.submitted_at as evaluation_submitted_at,
              ev.verified_at,
              ev.hod_comments,
              hu.display_name as hod_name,
              (SELECT COUNT(*) FROM review_file_requirements_v4 rfr WHERE rfr.review_id = rv.id)::int as requirement_count,
              COALESCE(sub.status, 'NOT_SUBMITTED') as submission_status,
              sub.submitted_at as team_submitted_at
       FROM teams_v2 t
       JOIN pbl_reviews_v2 rv ON rv.id = $1
       JOIN pbl_cycles_v2 pc ON pc.id = rv.pbl_cycle_id
       JOIN programs_v2 pr ON pr.id = pc.program_id
       LEFT JOIN project_allocations_v2 pa ON pa.team_id = t.id AND pa.status = 'ACTIVE'
       LEFT JOIN projects_v2 p ON p.id = pa.project_id
       LEFT JOIN faculty_v2 f ON f.id = pa.guide_faculty_id
       LEFT JOIN review_evaluations_v3 ev ON ev.review_id = rv.id AND ev.team_id = t.id
       LEFT JOIN users_v2 hu ON hu.id = ev.hod_user_id
       LEFT JOIN team_review_submissions_v4 sub ON sub.review_id = rv.id AND sub.team_id = t.id
       WHERE t.id = $2`,
      [rid, tid]
    )
  )[0];

  if (!ctx) notFound();

  const isEvaluated =
    ctx.evaluation_id &&
    ['PENDING_HOD_VERIFICATION', 'VERIFIED', 'DRAFT', 'RETURNED_FOR_CORRECTION'].includes(
      ctx.evaluation_status
    );

  // 2. Fetch rubric items and scored levels
  const items = await query<any>(
    `SELECT ri.id, ri.co_code, ri.criterion_name, ri.max_marks, ri.display_order,
            trs.marks_awarded,
            rl.id as selected_level_id,
            rl.level_label,
            rl.descriptor
     FROM rubrics_v2 r
     JOIN rubric_items_v2 ri ON ri.rubric_id = r.id
     LEFT JOIN team_rubric_scores_v3 trs ON trs.evaluation_id = $2 AND trs.rubric_item_id = ri.id
     LEFT JOIN rubric_levels_v2 rl ON rl.id = trs.selected_level_id
     WHERE r.review_id = $1
     ORDER BY ri.display_order`,
    [rid, ctx.evaluation_id || 0]
  );

  // 3. Fetch students and contributions
  const students = await query<any>(
    `SELECT e.id as enrollment_id, s.usn, s.name, se.code as section,
            (tm.member_role = 'LEADER') as is_leader,
            COALESCE(sc.contribution_percent, 100) as contribution_percent,
            COALESCE(sc.correction_status, 'OK') as correction_status,
            sc.hod_comment
     FROM team_members_v2 tm
     JOIN student_enrollments_v2 e ON e.id = tm.enrollment_id
     JOIN students_v2 s ON s.id = e.student_id
     LEFT JOIN sections_v2 se ON se.id = e.section_id
     LEFT JOIN student_contributions_v3 sc ON sc.evaluation_id = $2 AND sc.enrollment_id = e.id
     WHERE tm.team_id = $1 AND tm.status = 'ACTIVE'
     ORDER BY (tm.member_role = 'LEADER') DESC, s.usn`,
    [tid, ctx.evaluation_id || 0]
  );

  // 4. Calculate CO totals and team marks
  const coMarks: Record<string, number> = {};
  const coMax: Record<string, number> = {};

  items.forEach((it: any) => {
    const co = it.co_code || 'CO';
    coMax[co] = (coMax[co] || 0) + Number(it.max_marks || 0);
    if (it.marks_awarded != null) {
      coMarks[co] = (coMarks[co] || 0) + Number(it.marks_awarded);
    }
  });

  const teamTotal = Object.values(coMarks).reduce((a, b) => a + b, 0);
  const totalMax = Object.values(coMax).reduce((a, b) => a + b, 0) || Number(ctx.maximum_marks || 0);
  const coCodes = Object.keys(coMax);

  return (
    <section className="section">
      <div className="container">
        {/* Navigation & Header */}
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '16px', flexWrap: 'wrap', gap: '10px' }}>
          <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
            <Link
              href={`/coordinator/submissions?cycle=${ctx.pbl_cycle_id}&review=${ctx.review_id}`}
              className="btn secondary"
              style={{ fontSize: '13px', padding: '6px 12px' }}
            >
              ← Back to Submissions Tracker
            </Link>
            {Number(ctx.requirement_count) > 0 && (
              <Link
                href={`/coordinator/reviews/${ctx.review_id}/team/${ctx.team_id}/files`}
                className="btn secondary"
                style={{ fontSize: '13px', padding: '6px 12px' }}
              >
                📂 Review Files
              </Link>
            )}
          </div>

          <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
            <span
              style={{
                fontSize: '12px',
                fontWeight: 800,
                padding: '3px 9px',
                borderRadius: '6px',
                backgroundColor: ctx.program_code === 'GMIT-CSE' ? '#fef3c7' : '#e0f2fe',
                color: ctx.program_code === 'GMIT-CSE' ? '#92400e' : '#0369a1',
              }}
            >
              {ctx.program_code === 'GMIT-CSE' ? 'GMIT' : 'GMU'} · Sem {ctx.semester}
            </span>
          </div>
        </div>

        <h1>
          {ctx.review_name}: {ctx.team_code}
        </h1>
        <p className="lead" style={{ marginTop: '-8px', marginBottom: '20px' }}>
          Official Rubric Evaluation &amp; Student Marks Sheet
        </p>

        {/* Team and Guide Summary Card */}
        <div className="card" style={{ marginBottom: '24px' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: '12px' }}>
            <div>
              <h2 style={{ margin: '0 0 6px', color: 'var(--navy)' }}>
                {ctx.team_code} — {ctx.team_name}
              </h2>
              <p style={{ margin: '0 0 4px', fontSize: '14px' }}>
                <b>Project:</b> {ctx.project_title || 'Unallocated'}
                {ctx.domain && <span style={{ color: 'var(--muted)', marginLeft: '8px' }}>({ctx.domain})</span>}
              </p>
              <p style={{ margin: '0 0 4px', fontSize: '14px' }}>
                <b>Faculty Guide:</b> {ctx.guide_name || 'Unassigned'}{' '}
                {ctx.guide_designation ? `· ${ctx.guide_designation}` : ''}{' '}
                {ctx.guide_department ? `· ${ctx.guide_department}` : ''}
              </p>
              <p style={{ margin: 0, fontSize: '13px', color: 'var(--muted)' }}>
                <b>Team Submission:</b>{' '}
                {Number(ctx.requirement_count) > 0
                  ? ctx.submission_status === 'SUBMITTED'
                    ? `Submitted on ${new Date(ctx.team_submitted_at).toLocaleDateString()}`
                    : 'Not Submitted'
                  : 'No files required'}
              </p>
            </div>

            <div style={{ textAlign: 'right' }}>
              <span
                style={{
                  fontSize: '12px',
                  fontWeight: 800,
                  padding: '4px 10px',
                  borderRadius: '6px',
                  display: 'inline-block',
                  backgroundColor:
                    ctx.evaluation_status === 'VERIFIED'
                      ? '#dcfce7'
                      : ctx.evaluation_status === 'PENDING_HOD_VERIFICATION'
                      ? '#eff6ff'
                      : ctx.evaluation_status === 'DRAFT'
                      ? '#fef3c7'
                      : '#fee2e2',
                  color:
                    ctx.evaluation_status === 'VERIFIED'
                      ? '#15803d'
                      : ctx.evaluation_status === 'PENDING_HOD_VERIFICATION'
                      ? '#1d4ed8'
                      : ctx.evaluation_status === 'DRAFT'
                      ? '#92400e'
                      : '#b91c1c',
                }}
              >
                {ctx.evaluation_status === 'VERIFIED'
                  ? 'VERIFIED BY HOD'
                  : ctx.evaluation_status === 'PENDING_HOD_VERIFICATION'
                  ? 'SUBMITTED TO HOD (PENDING VERIFICATION)'
                  : ctx.evaluation_status === 'DRAFT'
                  ? 'GUIDE DRAFT SAVED'
                  : ctx.evaluation_status === 'RETURNED_FOR_CORRECTION'
                  ? 'RETURNED FOR CORRECTION'
                  : 'PENDING FACULTY EVALUATION'}
              </span>

              {isEvaluated && (
                <div style={{ marginTop: '8px' }}>
                  <small style={{ color: 'var(--muted)', display: 'block', fontSize: '11px' }}>
                    Team Rubric Total
                  </small>
                  <strong style={{ fontSize: '20px', color: '#0369a1' }}>
                    {teamTotal.toFixed(2)}{' '}
                    <span style={{ fontSize: '13px', color: 'var(--muted)', fontWeight: 500 }}>
                      / {totalMax.toFixed(2)}
                    </span>
                  </strong>
                </div>
              )}
            </div>
          </div>
        </div>

        {!isEvaluated ? (
          <div className="notice" style={{ padding: '24px', textAlign: 'center' }}>
            <h3 style={{ margin: '0 0 8px', color: 'var(--navy)' }}>Marks Not Assigned Yet</h3>
            <p style={{ margin: '0 0 16px', color: '#475569', fontSize: '14px' }}>
              The faculty guide (<b>{ctx.guide_name || 'Unassigned'}</b>) has not yet submitted or saved
              rubric marks for this team. Once the guide evaluates the team in the portal, student marks and
              rubric breakdowns will appear here automatically.
            </p>
            <div style={{ display: 'flex', gap: '10px', justifyContent: 'center' }}>
              <Link
                href={`/coordinator/submissions?cycle=${ctx.pbl_cycle_id}&review=${ctx.review_id}`}
                className="btn secondary"
              >
                Return to Review Submissions Tracker
              </Link>
            </div>
          </div>
        ) : (
          <>
            {/* Step 1: Team Rubric Evaluation Criteria */}
            <div style={{ marginBottom: '32px' }}>
              <h2>Step 1 — Team Rubric Evaluation (Guide Assessment)</h2>
              <p style={{ color: 'var(--muted)', fontSize: '14px', marginTop: '-6px', marginBottom: '16px' }}>
                Criteria evaluated by guide once for the entire project team.
              </p>

              <div className="tablewrap" style={{ marginBottom: '16px' }}>
                <table>
                  <thead>
                    <tr>
                      <th style={{ width: '70px' }}>CO</th>
                      <th>Criterion</th>
                      <th style={{ width: '130px' }}>Performance Level</th>
                      <th>Descriptor</th>
                      <th style={{ width: '100px', textAlign: 'right' }}>Marks Awarded</th>
                    </tr>
                  </thead>
                  <tbody>
                    {items.map((it: any) => (
                      <tr key={it.id}>
                        <td style={{ fontWeight: 800, color: '#1d4ed8' }}>{it.co_code}</td>
                        <td>
                          <b>{it.criterion_name}</b>
                          <div style={{ fontSize: '11px', color: 'var(--muted)' }}>
                            Max: {it.max_marks} marks
                          </div>
                        </td>
                        <td>
                          <span
                            style={{
                              fontSize: '11px',
                              fontWeight: 700,
                              background: '#eff6ff',
                              color: '#1d4ed8',
                              padding: '2px 8px',
                              borderRadius: '4px',
                              display: 'inline-block',
                            }}
                          >
                            {it.level_label || 'Selected'}
                          </span>
                        </td>
                        <td style={{ fontSize: '13px', color: '#334155' }}>
                          {it.descriptor || '—'}
                        </td>
                        <td style={{ textAlign: 'right', fontWeight: 800, fontSize: '15px', color: 'var(--navy)' }}>
                          {it.marks_awarded != null ? Number(it.marks_awarded).toFixed(2) : '—'}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              {/* CO-wise & Overall Score Summary */}
              <div
                className="card"
                style={{
                  background: '#f8fafc',
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  flexWrap: 'wrap',
                  gap: '16px',
                }}
              >
                <div>
                  <h3 style={{ margin: '0 0 6px', fontSize: '15px', color: 'var(--navy)' }}>
                    CO-Wise Score Breakdown
                  </h3>
                  <div style={{ display: 'flex', gap: '16px', flexWrap: 'wrap' }}>
                    {Object.entries(coMarks).map(([co, m]) => (
                      <div key={co} style={{ fontSize: '13px' }}>
                        <b>{co}:</b> {m.toFixed(2)} / {(coMax[co] || 0).toFixed(2)}
                      </div>
                    ))}
                  </div>
                </div>

                <div style={{ textAlign: 'right' }}>
                  <small style={{ color: 'var(--muted)', fontWeight: 600 }}>Total Team Marks</small>
                  <div style={{ fontSize: '22px', fontWeight: 800, color: '#0369a1' }}>
                    {teamTotal.toFixed(2)} / {totalMax.toFixed(2)}
                  </div>
                </div>
              </div>
            </div>

            {/* Step 2: Student Contribution & Final Marks */}
            <div style={{ marginBottom: '32px' }}>
              <h2>Step 2 — Student Contribution Indicators &amp; Individual Marks</h2>
              <p style={{ color: 'var(--muted)', fontSize: '14px', marginTop: '-6px', marginBottom: '16px' }}>
                Individual marks are derived automatically: <code>Student Marks = Team Rubric Marks × Contribution %</code>.
              </p>

              <div className="tablewrap">
                <table>
                  <thead>
                    <tr>
                      <th style={{ width: '40px' }}>#</th>
                      <th>Student</th>
                      <th>USN</th>
                      <th>Section</th>
                      <th>Contribution %</th>
                      {coCodes.map((co) => (
                        <th key={co} style={{ textAlign: 'right' }}>
                          {co} ({coMax[co]}m)
                        </th>
                      ))}
                      <th style={{ textAlign: 'right', minWidth: '130px' }}>Total Marks</th>
                      <th>HoD Comment</th>
                    </tr>
                  </thead>
                  <tbody>
                    {students.map((s: any, idx: number) => {
                      const pct = Number(s.contribution_percent || 0);
                      const studentTotal = (teamTotal * pct) / 100;

                      return (
                        <tr key={s.enrollment_id}>
                          <td>{idx + 1}</td>
                          <td>
                            <div style={{ fontWeight: 600 }}>{s.name}</div>
                            {s.is_leader && (
                              <span
                                style={{
                                  fontSize: '9px',
                                  fontWeight: 800,
                                  backgroundColor: '#dbeafe',
                                  color: '#1e40af',
                                  padding: '1px 5px',
                                  borderRadius: '3px',
                                }}
                              >
                                LEADER
                              </span>
                            )}
                          </td>
                          <td style={{ color: '#64748b', fontSize: '12px' }}>{s.usn}</td>
                          <td>{s.section || '—'}</td>
                          <td>
                            <span
                              style={{
                                fontWeight: 700,
                                color: '#1d4ed8',
                                background: '#eff6ff',
                                padding: '2px 8px',
                                borderRadius: '4px',
                                display: 'inline-block',
                              }}
                            >
                              {pct.toFixed(0)}%
                            </span>
                          </td>
                          {coCodes.map((co) => {
                            const coScore = coMarks[co] || 0;
                            const studentCoScore = (coScore * pct) / 100;
                            return (
                              <td key={co} style={{ textAlign: 'right', fontSize: '13px' }}>
                                {studentCoScore.toFixed(2)}
                              </td>
                            );
                          })}
                          <td style={{ textAlign: 'right' }}>
                            <strong style={{ fontSize: '16px', color: '#0f766e' }}>
                              {studentTotal.toFixed(2)}
                            </strong>{' '}
                            <small style={{ color: 'var(--muted)' }}>/ {totalMax.toFixed(2)}</small>
                          </td>
                          <td style={{ fontSize: '12px', color: s.hod_comment ? '#92400e' : 'var(--muted)' }}>
                            {s.hod_comment || '—'}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>

            {/* Step 3: Faculty Declaration & Remarks */}
            <div className="card" style={{ marginBottom: '24px' }}>
              <h3 style={{ margin: '0 0 10px', fontSize: '16px', color: 'var(--navy)' }}>
                Step 3 — Faculty Guide Declaration &amp; Remarks
              </h3>
              <p style={{ margin: '0 0 8px', fontSize: '14px' }}>
                <b>Faculty Remarks:</b>{' '}
                <span style={{ color: '#334155' }}>
                  {ctx.faculty_remarks || 'None provided'}
                </span>
              </p>
              <p style={{ margin: '0 0 8px', fontSize: '13px', color: 'var(--muted)' }}>
                <b>Declaration:</b>{' '}
                {ctx.faculty_declaration_accepted
                  ? '✓ Verified and declared by faculty guide'
                  : 'Pending declaration'}
              </p>
              {ctx.evaluation_submitted_at && (
                <p style={{ margin: '0 0 8px', fontSize: '13px', color: 'var(--muted)' }}>
                  <b>Submitted to HoD on:</b>{' '}
                  {new Date(ctx.evaluation_submitted_at).toLocaleString()}
                </p>
              )}
              {ctx.hod_comments && (
                <div
                  style={{
                    marginTop: '12px',
                    padding: '10px 14px',
                    backgroundColor: '#fef3c7',
                    borderRadius: '6px',
                    border: '1px solid #fde68a',
                    fontSize: '13px',
                    color: '#92400e',
                  }}
                >
                  <b>HoD Verification Note ({ctx.hod_name || 'HoD'}):</b> {ctx.hod_comments}
                </div>
              )}
            </div>

            {/* Bottom Actions */}
            <div style={{ display: 'flex', gap: '12px', flexWrap: 'wrap' }}>
              <Link
                href={`/coordinator/submissions?cycle=${ctx.pbl_cycle_id}&review=${ctx.review_id}`}
                className="btn secondary"
              >
                ← Back to Submissions Tracker
              </Link>
              {Number(ctx.requirement_count) > 0 && (
                <Link
                  href={`/coordinator/reviews/${ctx.review_id}/team/${ctx.team_id}/files`}
                  className="btn secondary"
                >
                  📂 Review Files
                </Link>
              )}
            </div>
          </>
        )}
      </div>
    </section>
  );
}
