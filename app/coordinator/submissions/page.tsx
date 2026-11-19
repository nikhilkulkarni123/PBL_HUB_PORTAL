import { requireAnyRole } from '@/lib/auth';
import { redirect } from 'next/navigation';
import { query } from '@/lib/db';
import Link from 'next/link';
import CoordinatorReviewSubmissions, {
  CoordinatorSubmissionRow,
} from '@/components/CoordinatorReviewSubmissions';

export default async function CoordinatorSubmissionsPage({
  searchParams,
}: {
  searchParams: Promise<{ cycle?: string; review?: string }>;
}) {
  const u = await requireAnyRole(['PBL_COORDINATOR', 'HOD']);
  if (!u) redirect('/login');

  const q = await searchParams;

  // 1. Fetch available cycles for this coordinator (or all for HOD)
  const cycles = await query<any>(
    `SELECT pc.id, pc.semester, ac.name, pr.code as program_code, pr.name as program_name
     FROM pbl_cycles_v2 pc
     JOIN academic_cycles_v2 ac ON ac.id=pc.academic_cycle_id
     JOIN programs_v2 pr ON pr.id=pc.program_id
     LEFT JOIN pbl_coordinator_assignments_v2 ca ON ca.id=pc.coordinator_assignment_id
     WHERE $1::boolean OR ca.faculty_id=$2
     ORDER BY pr.code, pc.semester`,
    [u.roles.includes('HOD'), u.facultyId || null]
  );

  if (!cycles.length) {
    return (
      <section className="section">
        <div className="container">
          <h1>Review Submissions</h1>
          <div className="notice error">
            You do not currently have any active semester or PBL cycle coordinator assignments.
          </div>
          <Link href="/dashboard" className="btn secondary">
            Return to Dashboard
          </Link>
        </div>
      </section>
    );
  }

  // 2. Determine selected cycle
  const selectedCycleId = Number(q.cycle || cycles[0]?.id || 0);
  const selectedCycle = cycles.find((c) => c.id === selectedCycleId) || cycles[0];

  // 3. Fetch reviews for selected cycle
  const reviews = await query<any>(
    `SELECT rv.id, rv.name, rv.status, rv.maximum_marks, rv.submission_open_at, rv.submission_deadline,
            (SELECT COUNT(*) FROM review_file_requirements_v4 rfr WHERE rfr.review_id=rv.id)::int as requirement_count
     FROM pbl_reviews_v2 rv
     WHERE rv.pbl_cycle_id = $1
     ORDER BY rv.sequence_no, rv.id`,
    [selectedCycle.id]
  );

  if (!reviews.length) {
    return (
      <section className="section">
        <div className="container">
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '20px' }}>
            <div>
              <h1 style={{ margin: 0 }}>Review Submissions Tracker</h1>
              <p className="lead" style={{ margin: '4px 0 0' }}>
                Semester {selectedCycle.semester} ({selectedCycle.name})
              </p>
            </div>
            <Link href="/coordinator/rubrics" className="btn">
              Configure Reviews in Rubric Designer
            </Link>
          </div>

          <div className="notice">
            No reviews have been created for {selectedCycle.name} — Semester {selectedCycle.semester} yet.
          </div>
          <Link href="/coordinator/rubrics" className="btn secondary">
            Go to Rubric Designer
          </Link>
        </div>
      </section>
    );
  }

  // 4. Determine selected review (defaults to first published review or first review)
  const reqReviewId = Number(q.review || 0);
  const selectedReview =
    reviews.find((r) => r.id === reqReviewId) ||
    reviews.find((r) => r.status === 'PUBLISHED') ||
    reviews[0];

  // 5. Fetch teams, members, and submission data for this cycle and review
  const teams = await query<CoordinatorSubmissionRow>(
    `SELECT 
       t.id AS team_id,
       t.team_code,
       t.team_name,
       t.status AS team_status,
       ls.name AS leader_name,
       ls.usn AS leader_usn,
       lsec.code AS leader_section,
       COUNT(tm.id)::int AS member_count,
       COALESCE(STRING_AGG(DISTINCT se.code, ', ' ORDER BY se.code), '') AS sections,
       COALESCE(
         json_agg(
           json_build_object(
             'name', s.name,
             'usn', s.usn,
             'section', se.code,
             'is_leader', (tm.member_role = 'LEADER')
           ) ORDER BY (tm.member_role = 'LEADER') DESC, s.name ASC
         ) FILTER (WHERE s.id IS NOT NULL),
         '[]'::json
       ) AS members,
       MAX(p.title) AS project_title,
       MAX(f.name) AS guide_name,
       sub.id AS submission_id,
       COALESCE(sub.status, 'NOT_SUBMITTED') AS submission_status,
       sub.submitted_at,
       sub_user.display_name AS submitted_by_name,
       sub_user.username AS submitted_by_username,
       ev.id AS evaluation_id,
       COALESCE(ev.status, 'NOT_EVALUATED') AS evaluation_status,
       ev.faculty_remarks,
       ev.submitted_at AS evaluation_submitted_at,
       ev.verified_at AS evaluation_verified_at,
       ev.hod_comments,
       (
         SELECT COALESCE(SUM(trs.marks_awarded), 0)::numeric
         FROM team_rubric_scores_v3 trs
         WHERE trs.evaluation_id = ev.id
       ) AS team_rubric_score,
       (
         SELECT COALESCE(
           json_agg(
             json_build_object(
               'enrollment_id', sc.enrollment_id,
               'name', s.name,
               'usn', s.usn,
               'contribution_percent', sc.contribution_percent,
               'correction_status', sc.correction_status,
               'student_marks', ROUND(
                 (SELECT COALESCE(SUM(trs2.marks_awarded), 0) FROM team_rubric_scores_v3 trs2 WHERE trs2.evaluation_id = ev.id)
                 * (sc.contribution_percent / 100.0), 2
               )
             ) ORDER BY s.usn ASC
           ),
           '[]'::json
         )
         FROM student_contributions_v3 sc
         JOIN student_enrollments_v2 en ON en.id = sc.enrollment_id
         JOIN students_v2 s ON s.id = en.student_id
         WHERE sc.evaluation_id = ev.id
       ) AS student_marks,
       (
         SELECT COALESCE(
           json_agg(
             json_build_object(
               'co_code', ri.co_code,
               'criterion_name', ri.criterion_name,
               'max_marks', ri.max_marks,
               'marks_awarded', trs.marks_awarded,
               'level_label', rl.level_label,
               'descriptor', rl.descriptor
             ) ORDER BY ri.display_order
           ),
           '[]'::json
         )
         FROM team_rubric_scores_v3 trs
         JOIN rubric_items_v2 ri ON ri.id = trs.rubric_item_id
         JOIN rubric_levels_v2 rl ON rl.id = trs.selected_level_id
         WHERE trs.evaluation_id = ev.id
       ) AS rubric_scores,
       (
         SELECT COALESCE(
           json_agg(
             json_build_object(
               'id', i.id,
               'requirement_id', i.requirement_id,
               'title', rfr.title,
               'type', rfr.requirement_type,
               'filename', i.original_filename,
               'size_bytes', i.size_bytes,
               'url_value', i.url_value
             ) ORDER BY rfr.display_order
           ),
           '[]'::json
         )
         FROM team_review_submission_items_v4 i
         JOIN review_file_requirements_v4 rfr ON rfr.id = i.requirement_id
         WHERE i.submission_id = sub.id
       ) AS submitted_items
     FROM teams_v2 t
     LEFT JOIN team_members_v2 tm ON tm.team_id = t.id AND tm.status = 'ACTIVE'
     LEFT JOIN student_enrollments_v2 e ON e.id = tm.enrollment_id
     LEFT JOIN students_v2 s ON s.id = e.student_id
     LEFT JOIN sections_v2 se ON se.id = e.section_id
     LEFT JOIN student_enrollments_v2 le ON le.id = t.leader_enrollment_id
     LEFT JOIN students_v2 ls ON ls.id = le.student_id
     LEFT JOIN sections_v2 lsec ON lsec.id = le.section_id
     LEFT JOIN project_allocations_v2 pa ON pa.team_id = t.id AND pa.status = 'ACTIVE'
     LEFT JOIN projects_v2 p ON p.id = pa.project_id
     LEFT JOIN faculty_v2 f ON f.id = pa.guide_faculty_id
     LEFT JOIN team_review_submissions_v4 sub ON sub.review_id = $1 AND sub.team_id = t.id
     LEFT JOIN users_v2 sub_user ON sub_user.id = sub.submitted_by_user_id
     LEFT JOIN review_evaluations_v3 ev ON ev.review_id = $1 AND ev.team_id = t.id
     WHERE t.pbl_cycle_id = $2
     GROUP BY t.id, t.team_code, t.team_name, t.status, ls.name, ls.usn, lsec.code, sub.id, sub.status, sub.submitted_at, sub_user.display_name, sub_user.username, ev.id, ev.status, ev.faculty_remarks, ev.submitted_at, ev.verified_at, ev.hod_comments
     ORDER BY 
       CASE WHEN sub.status = 'SUBMITTED' THEN 0 ELSE 1 END,
       t.team_code ASC`,
    [selectedReview.id, selectedCycle.id]
  );

  // 6. Fetch available sections for this cycle
  const sectionsRes = await query<{ code: string }>(
    `SELECT DISTINCT se.code
     FROM sections_v2 se
     JOIN pbl_cycles_v2 pc ON pc.academic_cycle_id = se.academic_cycle_id AND pc.program_id = se.program_id AND pc.semester = se.semester
     WHERE pc.id = $1
     ORDER BY se.code`,
    [selectedCycle.id]
  );
  let availableSections = sectionsRes.map((r) => r.code);

  // Also include any sections present in teams
  const teamSections = Array.from(
    new Set(
      teams
        .map((t) => t.sections)
        .filter(Boolean)
        .flatMap((s) => s.split(',').map((x) => x.trim()))
    )
  ).sort();
  for (const sec of teamSections) {
    if (!availableSections.includes(sec)) {
      availableSections.push(sec);
    }
  }
  availableSections.sort();

  return (
    <section className="section">
      <div className="container">
        <CoordinatorReviewSubmissions
          cycle={selectedCycle}
          review={selectedReview}
          availableReviews={reviews}
          availableCycles={cycles}
          teams={teams}
          availableSections={availableSections}
        />
      </div>
    </section>
  );
}

