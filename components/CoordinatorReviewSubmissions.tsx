'use client';

import React, { useState, useMemo } from 'react';
import Link from 'next/link';
import { humanBytes } from '@/lib/review-submissions';
import { dateOnlyLabel, isDatePassed } from '@/lib/review-dates';
import * as XLSX from 'xlsx';

export interface SubmissionMember {
  name: string;
  usn: string;
  section: string;
  is_leader: boolean;
}

export interface SubmittedItem {
  id: number;
  requirement_id: number;
  title: string;
  type: string;
  filename: string | null;
  size_bytes: number | null;
  url_value: string | null;
}

export interface StudentMarkInfo {
  enrollment_id: number;
  name: string;
  usn: string;
  contribution_percent: number;
  correction_status: string;
  student_marks: number;
}

export interface RubricCriterionScore {
  co_code: string;
  criterion_name: string;
  max_marks: number;
  marks_awarded: number;
  level_label: string;
  descriptor: string;
}

export interface CoordinatorSubmissionRow {
  team_id: number;
  team_code: string;
  team_name: string;
  team_status: string;
  leader_name: string | null;
  leader_usn: string | null;
  leader_section: string | null;
  member_count: number;
  sections: string;
  members: SubmissionMember[];
  project_title: string | null;
  guide_name: string | null;
  submission_id: number | null;
  submission_status: 'SUBMITTED' | 'DRAFT' | 'NOT_SUBMITTED';
  submitted_at: string | null;
  submitted_by_name: string | null;
  submitted_by_username: string | null;
  submitted_items: SubmittedItem[];
  evaluation_id: number | null;
  evaluation_status: string | null;
  faculty_remarks: string | null;
  evaluation_submitted_at: string | null;
  evaluation_verified_at: string | null;
  hod_comments: string | null;
  team_rubric_score: number | string | null;
  student_marks: StudentMarkInfo[];
  rubric_scores: RubricCriterionScore[];
}

interface ReviewInfo {
  id: number;
  name: string;
  status: string;
  maximum_marks: number;
  submission_open_at: string | null;
  submission_deadline: string | null;
  requirement_count: number;
}

interface CycleInfo {
  id: number;
  semester: number;
  name: string;
  program_code: string;
  program_name: string;
}

interface CoordinatorReviewSubmissionsProps {
  cycle: CycleInfo;
  review: ReviewInfo;
  availableReviews: ReviewInfo[];
  availableCycles: CycleInfo[];
  teams: CoordinatorSubmissionRow[];
  availableSections: string[];
}

export default function CoordinatorReviewSubmissions({
  cycle,
  review,
  availableReviews,
  availableCycles,
  teams,
  availableSections,
}: CoordinatorReviewSubmissionsProps) {
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'SUBMITTED' | 'NOT_SUBMITTED' | 'DRAFT'>('ALL');
  const [evaluationFilter, setEvaluationFilter] = useState<
    'ALL' | 'GRADED' | 'NOT_GRADED' | 'VERIFIED' | 'PENDING_HOD' | 'DRAFT'
  >('ALL');
  const [sectionFilter, setSectionFilter] = useState('');
  const [search, setSearch] = useState('');
  const [selectedTeamFiles, setSelectedTeamFiles] = useState<CoordinatorSubmissionRow | null>(null);
  const [selectedTeamMarks, setSelectedTeamMarks] = useState<CoordinatorSubmissionRow | null>(null);
  const [expandedMarksTeamIds, setExpandedMarksTeamIds] = useState<Record<number, boolean>>({});
  const [copyFeedback, setCopyFeedback] = useState<string | null>(null);

  function toggleInlineMarks(teamId: number) {
    setExpandedMarksTeamIds((prev) => ({
      ...prev,
      [teamId]: !prev[teamId],
    }));
  }

  // Stats calculation
  const totalTeams = teams.length;
  const submittedTeams = teams.filter((t) => t.submission_status === 'SUBMITTED');
  const draftTeams = teams.filter((t) => t.submission_status === 'DRAFT');
  const notSubmittedTeams = teams.filter((t) => t.submission_status === 'NOT_SUBMITTED');
  const submittedCount = submittedTeams.length;
  const notSubmittedCount = notSubmittedTeams.length;
  const draftCount = draftTeams.length;
  const submissionPercent = totalTeams > 0 ? Math.round((submittedCount / totalTeams) * 100) : 0;

  // Evaluation stats calculation
  const evaluatedTeams = teams.filter(
    (t) =>
      t.evaluation_id &&
      ['PENDING_HOD_VERIFICATION', 'VERIFIED', 'DRAFT', 'RETURNED_FOR_CORRECTION'].includes(
        t.evaluation_status || ''
      )
  );
  const evaluatedCount = evaluatedTeams.length;
  const verifiedCount = teams.filter((t) => t.evaluation_status === 'VERIFIED').length;
  const pendingHodCount = teams.filter(
    (t) => t.evaluation_status === 'PENDING_HOD_VERIFICATION'
  ).length;
  const draftEvaluationCount = teams.filter((t) => t.evaluation_status === 'DRAFT').length;
  const pendingEvaluationCount = totalTeams - evaluatedCount;
  const evaluationPercent =
    totalTeams > 0 ? Math.round((evaluatedCount / totalTeams) * 100) : 0;

  // Deadline calculation
  const isDeadlinePassed = isDatePassed(review.submission_deadline);

  // Filtered teams
  const filteredTeams = useMemo(() => {
    return teams.filter((t) => {
      // 1. Status Filter
      if (statusFilter === 'SUBMITTED' && t.submission_status !== 'SUBMITTED') return false;
      if (statusFilter === 'NOT_SUBMITTED' && t.submission_status !== 'NOT_SUBMITTED') return false;
      if (statusFilter === 'DRAFT' && t.submission_status !== 'DRAFT') return false;

      // 2. Evaluation / Marks Filter
      const isGraded =
        t.evaluation_id &&
        ['PENDING_HOD_VERIFICATION', 'VERIFIED', 'DRAFT', 'RETURNED_FOR_CORRECTION'].includes(
          t.evaluation_status || ''
        );
      if (evaluationFilter === 'GRADED' && !isGraded) return false;
      if (evaluationFilter === 'NOT_GRADED' && isGraded) return false;
      if (evaluationFilter === 'VERIFIED' && t.evaluation_status !== 'VERIFIED') return false;
      if (evaluationFilter === 'PENDING_HOD' && t.evaluation_status !== 'PENDING_HOD_VERIFICATION')
        return false;
      if (evaluationFilter === 'DRAFT' && t.evaluation_status !== 'DRAFT') return false;

      // 3. Section Filter
      if (sectionFilter) {
        const teamSections = t.sections
          ? t.sections.split(',').map((s) => s.trim().toLowerCase())
          : [];
        if (!teamSections.includes(sectionFilter.toLowerCase())) return false;
      }

      // 4. Search Filter
      if (search.trim()) {
        const q = search.trim().toLowerCase();
        const codeMatch = t.team_code?.toLowerCase().includes(q);
        const nameMatch = t.team_name?.toLowerCase().includes(q);
        const leaderMatch =
          t.leader_name?.toLowerCase().includes(q) || t.leader_usn?.toLowerCase().includes(q);
        const guideMatch = t.guide_name?.toLowerCase().includes(q);
        const projectMatch = t.project_title?.toLowerCase().includes(q);
        const memberMatch = t.members?.some(
          (m) => m.name.toLowerCase().includes(q) || m.usn.toLowerCase().includes(q)
        );

        if (!codeMatch && !nameMatch && !leaderMatch && !guideMatch && !projectMatch && !memberMatch) {
          return false;
        }
      }

      return true;
    });
  }, [teams, statusFilter, evaluationFilter, sectionFilter, search]);

  // Export to Excel (Includes team marks and individual student marks)
  function handleExportExcel() {
    const tableData: any[][] = [];
    const merges: XLSX.Range[] = [];
    let currentRow = 0;

    filteredTeams.forEach((t, tIndex) => {
      const teamDisplayName =
        t.team_name && t.team_name !== t.team_code
          ? `${t.team_name} (${t.team_code})`
          : t.team_name || t.team_code || `Team ${tIndex + 1}`;

      const guideName = t.guide_name || 'Unassigned';
      const evalStatus =
        t.evaluation_status === 'VERIFIED'
          ? 'Verified by HoD'
          : t.evaluation_status === 'PENDING_HOD_VERIFICATION'
          ? 'Graded (Awaiting HoD)'
          : t.evaluation_status === 'DRAFT'
          ? 'Guide Draft Saved'
          : t.evaluation_status === 'RETURNED_FOR_CORRECTION'
          ? 'Returned for Correction'
          : 'Pending Marks';
      const teamScoreText = t.team_rubric_score
        ? `${Number(t.team_rubric_score).toFixed(2)} / ${review.maximum_marks}`
        : 'Not Graded';

      // 1. Team Section Header: Team Name (Cols A-B), Guide (Col C), Evaluation Status & Team Score
      tableData.push([
        `Team: ${teamDisplayName}`,
        '',
        `Guide: ${guideName}`,
        `Evaluation: ${evalStatus}`,
        `Team Score: ${teamScoreText}`,
      ]);
      merges.push({ s: { r: currentRow, c: 0 }, e: { r: currentRow, c: 1 } });
      currentRow++;

      // 2. Members Table Header
      tableData.push([
        'Sl. No.',
        'Team Member USN',
        'Team Member Name',
        'Section',
        'Contribution %',
        'Student Marks Awarded',
        'Max Marks',
      ]);
      currentRow++;

      // 3. Member Rows
      if (t.members && t.members.length > 0) {
        t.members.forEach((m, mIndex) => {
          const memberName = m.is_leader ? `${m.name} (Leader)` : m.name;
          const markInfo = t.student_marks?.find(
            (sm) => sm.usn === m.usn || sm.name === m.name
          );
          const contrib = markInfo ? `${Number(markInfo.contribution_percent).toFixed(0)}%` : '—';
          const marks =
            markInfo && markInfo.student_marks != null
              ? Number(markInfo.student_marks).toFixed(2)
              : t.team_rubric_score
              ? '—'
              : 'Pending';

          tableData.push([
            mIndex + 1,
            m.usn || '—',
            memberName,
            m.section || t.leader_section || '—',
            contrib,
            marks,
            review.maximum_marks,
          ]);
          currentRow++;
        });
      } else {
        tableData.push(['—', '—', 'No Members Assigned', '—', '—', '—', '—']);
        currentRow++;
      }

      // 4. Blank separator row between team sections
      tableData.push([]);
      currentRow++;
    });

    const ws = XLSX.utils.aoa_to_sheet(tableData);

    // Apply merges and column widths
    ws['!merges'] = merges;
    ws['!cols'] = [
      { wch: 8 },  // Sl. No.
      { wch: 18 }, // Team Member USN
      { wch: 38 }, // Team Member Name
      { wch: 10 }, // Section
      { wch: 16 }, // Contribution %
      { wch: 22 }, // Student Marks Awarded
      { wch: 12 }, // Max Marks
    ];

    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Teams & Student Marks');

    const cleanReviewName = (review.name || 'Review').replace(/\s+/g, '_');
    const filename = `${cycle.program_code || 'PBL'}_Sem${cycle.semester}_${cleanReviewName}_Student_Marks_${new Date().toISOString().slice(0, 10)}.xlsx`;

    XLSX.writeFile(wb, filename);
  }

  // Copy pending USNs to clipboard
  function handleCopyPendingUSNs() {
    const pendingList = teams.filter((t) => t.submission_status !== 'SUBMITTED');
    const usns = pendingList.flatMap((t) => (t.members || []).map((m) => m.usn)).filter(Boolean);
    const uniqueUSNs = Array.from(new Set(usns)).sort();

    if (uniqueUSNs.length === 0) {
      setCopyFeedback('No pending students found.');
      setTimeout(() => setCopyFeedback(null), 3000);
      return;
    }

    navigator.clipboard.writeText(uniqueUSNs.join(', '));
    setCopyFeedback(`Copied ${uniqueUSNs.length} pending student USNs to clipboard!`);
    setTimeout(() => setCopyFeedback(null), 3000);
  }

  // Copy pending team codes to clipboard
  function handleCopyPendingTeamCodes() {
    const pendingList = teams.filter((t) => t.submission_status !== 'SUBMITTED');
    const codes = pendingList.map((t) => t.team_code).filter(Boolean);

    if (codes.length === 0) {
      setCopyFeedback('No pending teams found.');
      setTimeout(() => setCopyFeedback(null), 3000);
      return;
    }

    navigator.clipboard.writeText(codes.join(', '));
    setCopyFeedback(`Copied ${codes.length} pending team codes to clipboard!`);
    setTimeout(() => setCopyFeedback(null), 3000);
  }

  const isGMIT = cycle.program_code === 'GMIT-CSE';

  return (
    <>
      {/* Top Banner / Selection Bar */}
      <div
        className="card"
        style={{
          marginBottom: '24px',
          borderLeft: `6px solid ${isGMIT ? '#d97706' : '#1f6feb'}`,
          background: 'white',
        }}
      >
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: '16px' }}>
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '8px' }}>
              <span
                style={{
                  fontSize: '12px',
                  fontWeight: 800,
                  padding: '3px 9px',
                  borderRadius: '6px',
                  backgroundColor: isGMIT ? '#fef3c7' : '#e0f2fe',
                  color: isGMIT ? '#92400e' : '#0369a1',
                }}
              >
                {isGMIT ? 'GMIT' : 'GMU'}
              </span>
              <h1 style={{ fontSize: '24px', margin: 0, color: 'var(--navy)' }}>
                {cycle.name} — Semester {cycle.semester}
              </h1>
            </div>
            <p style={{ margin: 0, color: 'var(--muted)', fontSize: '14px' }}>
              PBL Review Submission Tracking · Active Rubric: <b>{review.name}</b> (Max {review.maximum_marks} marks)
            </p>
          </div>

          {/* Quick cycle/review switcher */}
          <div style={{ display: 'flex', gap: '10px', alignItems: 'center', flexWrap: 'wrap' }}>
            <form method="get" style={{ display: 'flex', gap: '8px', alignItems: 'center', flexWrap: 'wrap' }}>
              <select
                name="cycle"
                defaultValue={cycle.id}
                onChange={(e) => e.target.form?.submit()}
                style={{ padding: '7px 10px', borderRadius: '6px', border: '1px solid #bcccdc', fontSize: '13px' }}
              >
                {availableCycles.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.program_code === 'GMIT-CSE' ? '[GMIT] ' : '[GMU] '}
                    {c.name} — Sem {c.semester}
                  </option>
                ))}
              </select>

              <select
                name="review"
                defaultValue={review.id}
                onChange={(e) => e.target.form?.submit()}
                style={{ padding: '7px 10px', borderRadius: '6px', border: '1px solid #bcccdc', fontSize: '13px' }}
              >
                {availableReviews.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.name} ({r.status})
                  </option>
                ))}
              </select>
            </form>

            <Link href="/dashboard" className="btn secondary" style={{ fontSize: '12px', padding: '7px 12px' }}>
              Dashboard
            </Link>
          </div>
        </div>

        {/* Review Submission Window Info */}
        <div
          style={{
            marginTop: '16px',
            paddingTop: '14px',
            borderTop: '1px dashed var(--border)',
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            flexWrap: 'wrap',
            gap: '12px',
            fontSize: '13px',
          }}
        >
          <div style={{ display: 'flex', gap: '20px', flexWrap: 'wrap', alignItems: 'center' }}>
            <span>
              <b>Submission Start Date:</b>{' '}
              {review.submission_open_at ? dateOnlyLabel(review.submission_open_at) : 'Immediately'}
            </span>
            <span>
              <b>Submission Deadline:</b>{' '}
              <span style={{ color: isDeadlinePassed ? '#dc2626' : '#0369a1', fontWeight: 'bold' }}>
                {review.submission_deadline ? dateOnlyLabel(review.submission_deadline) : 'Not specified'}
              </span>
            </span>
            <span>
              <b>Required Deliverables:</b> {review.requirement_count} file(s)/link(s)
            </span>
          </div>

          <div>
            {isDeadlinePassed ? (
              <span
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '6px',
                  background: '#fee2e2',
                  color: '#991b1b',
                  padding: '4px 10px',
                  borderRadius: '6px',
                  fontWeight: 700,
                  fontSize: '12px',
                }}
              >
                <span style={{ width: '8px', height: '8px', borderRadius: '50%', background: '#dc2626' }}></span>
                Submission Deadline Ended
              </span>
            ) : (
              <span
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '6px',
                  background: '#dcfce7',
                  color: '#15803d',
                  padding: '4px 10px',
                  borderRadius: '6px',
                  fontWeight: 700,
                  fontSize: '12px',
                }}
              >
                <span style={{ width: '8px', height: '8px', borderRadius: '50%', background: '#22c55e' }}></span>
                Submission Window Open
              </span>
            )}
          </div>
        </div>
      </div>

      {/* Metrics Row */}
      <div className="metricgrid" style={{ marginBottom: '24px' }}>
        <div className="metric">
          <small style={{ color: 'var(--muted)', fontWeight: 600 }}>Total Teams in Semester</small>
          <strong>{totalTeams}</strong>
          <span style={{ fontSize: '12px', color: 'var(--muted)' }}>Semester {cycle.semester}</span>
        </div>

        <div className="metric" style={{ borderLeft: '4px solid #0f8a5f' }}>
          <small style={{ color: '#0f8a5f', fontWeight: 600 }}>Submitted Teams</small>
          <strong style={{ color: '#0f8a5f' }}>
            {submittedCount}{' '}
            <span style={{ fontSize: '16px', fontWeight: 600, color: 'var(--muted)' }}>
              ({submissionPercent}%)
            </span>
          </strong>
          <div
            style={{
              width: '100%',
              height: '6px',
              backgroundColor: '#e2e8f0',
              borderRadius: '999px',
              marginTop: '8px',
              overflow: 'hidden',
            }}
          >
            <div
              style={{
                width: `${submissionPercent}%`,
                height: '100%',
                backgroundColor: '#0f8a5f',
                borderRadius: '999px',
                transition: 'width 0.3s ease',
              }}
            />
          </div>
        </div>

        <div className="metric" style={{ borderLeft: '4px solid #dc2626' }}>
          <small style={{ color: '#dc2626', fontWeight: 600 }}>Not Submitted (Pending)</small>
          <strong style={{ color: '#dc2626' }}>
            {notSubmittedCount}{' '}
            <span style={{ fontSize: '16px', fontWeight: 600, color: 'var(--muted)' }}>
              ({totalTeams > 0 ? 100 - submissionPercent : 0}%)
            </span>
          </strong>
          <span style={{ fontSize: '12px', color: 'var(--muted)' }}>Requires coordinator attention</span>
        </div>

        {draftCount > 0 && (
          <div className="metric" style={{ borderLeft: '4px solid #b7791f' }}>
            <small style={{ color: '#b7791f', fontWeight: 600 }}>Draft In Progress</small>
            <strong style={{ color: '#b7791f' }}>{draftCount}</strong>
            <span style={{ fontSize: '12px', color: 'var(--muted)' }}>Uploaded but not submitted</span>
          </div>
        )}

        <div className="metric" style={{ borderLeft: '4px solid #0284c7' }}>
          <small style={{ color: '#0284c7', fontWeight: 600 }}>Faculty Graded / Evaluated</small>
          <strong style={{ color: '#0284c7' }}>
            {evaluatedCount}{' '}
            <span style={{ fontSize: '16px', fontWeight: 600, color: 'var(--muted)' }}>
              ({evaluationPercent}%)
            </span>
          </strong>
          <span style={{ fontSize: '12px', color: 'var(--muted)' }}>
            {verifiedCount} verified · {pendingHodCount} pending HoD
          </span>
        </div>
      </div>

      {/* Copy / Action feedback banner */}
      {copyFeedback && (
        <div
          className="notice"
          style={{
            marginBottom: '16px',
            backgroundColor: '#dcfce7',
            borderColor: '#86efac',
            color: '#166534',
            fontWeight: 600,
          }}
        >
          ✓ {copyFeedback}
        </div>
      )}

      {/* Filter and Action Bar */}
      <div className="filter-card">
        <div className="filter-card-header">
          <div className="filter-title">
            <span>Filter Teams &amp; Submissions</span>
            <span className="result-count-badge">
              Showing {filteredTeams.length} of {totalTeams} teams
            </span>
          </div>

          {/* Quick Utility Actions */}
          <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
            <button
              type="button"
              className="btn secondary"
              style={{ fontSize: '12px', padding: '6px 12px' }}
              onClick={handleExportExcel}
              title="Download Excel spreadsheet of team names, member USNs, names, and guide"
            >
              📊 Export Excel
            </button>
            <button
              type="button"
              className="btn secondary"
              style={{ fontSize: '12px', padding: '6px 12px' }}
              onClick={handleCopyPendingUSNs}
              title="Copy USNs of all students in pending teams to clipboard"
            >
              📋 Copy Pending USNs
            </button>
            <button
              type="button"
              className="btn secondary"
              style={{ fontSize: '12px', padding: '6px 12px' }}
              onClick={handleCopyPendingTeamCodes}
              title="Copy team codes of all pending teams to clipboard"
            >
              📋 Copy Pending Team Codes
            </button>
          </div>
        </div>

        {/* Filter Controls */}
        <div className="filter-grid" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))' }}>
          {/* Status Tabs / Dropdown */}
          <div className="filter-field">
            <label>Submission Status</label>
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value as any)}
            >
              <option value="ALL">All Teams ({totalTeams})</option>
              <option value="SUBMITTED">✅ Submitted ({submittedCount})</option>
              <option value="NOT_SUBMITTED">⏳ Not Submitted ({notSubmittedCount})</option>
              {draftCount > 0 && <option value="DRAFT">📝 Draft ({draftCount})</option>}
            </select>
          </div>

          {/* Evaluation / Marks Filter */}
          <div className="filter-field">
            <label>Marks / Evaluation</label>
            <select
              value={evaluationFilter}
              onChange={(e) => setEvaluationFilter(e.target.value as any)}
            >
              <option value="ALL">All Evaluation ({totalTeams})</option>
              <option value="GRADED">🎯 Marks Assigned ({evaluatedCount})</option>
              <option value="NOT_GRADED">⏳ Pending Marks ({pendingEvaluationCount})</option>
              <option value="VERIFIED">✅ Verified by HoD ({verifiedCount})</option>
              <option value="PENDING_HOD">📤 Awaiting HoD ({pendingHodCount})</option>
              {draftEvaluationCount > 0 && (
                <option value="DRAFT">📝 Guide Draft ({draftEvaluationCount})</option>
              )}
            </select>
          </div>

          {/* Section Filter */}
          <div className="filter-field">
            <label>Filter by Section</label>
            <select
              value={sectionFilter}
              onChange={(e) => setSectionFilter(e.target.value)}
            >
              <option value="">All Sections ({availableSections.length})</option>
              {availableSections.map((sec) => (
                <option key={sec} value={sec}>
                  Section {sec}
                </option>
              ))}
            </select>
          </div>

          {/* Search Box */}
          <div className="filter-field">
            <label>Search Teams or Members</label>
            <input
              type="text"
              placeholder="Search by Team Code, Team Name, Member Name, USN, or Guide..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>
        </div>

        {/* Active Filter Pills */}
        {(statusFilter !== 'ALL' || evaluationFilter !== 'ALL' || sectionFilter || search) && (
          <div className="filter-actions">
            <span style={{ fontSize: '12px', fontWeight: 700, color: 'var(--muted)' }}>
              Active Filters:
            </span>

            {statusFilter !== 'ALL' && (
              <button
                type="button"
                className="filter-pill"
                onClick={() => setStatusFilter('ALL')}
              >
                Submission: {statusFilter} <span className="pill-close">×</span>
              </button>
            )}

            {evaluationFilter !== 'ALL' && (
              <button
                type="button"
                className="filter-pill"
                onClick={() => setEvaluationFilter('ALL')}
              >
                Marks: {evaluationFilter} <span className="pill-close">×</span>
              </button>
            )}

            {sectionFilter && (
              <button
                type="button"
                className="filter-pill"
                onClick={() => setSectionFilter('')}
              >
                Section: {sectionFilter} <span className="pill-close">×</span>
              </button>
            )}

            {search && (
              <button
                type="button"
                className="filter-pill"
                onClick={() => setSearch('')}
              >
                Search: &quot;{search}&quot; <span className="pill-close">×</span>
              </button>
            )}

            <button
              type="button"
              className="btn secondary"
              style={{ padding: '3px 8px', fontSize: '12px', marginLeft: 'auto' }}
              onClick={() => {
                setStatusFilter('ALL');
                setEvaluationFilter('ALL');
                setSectionFilter('');
                setSearch('');
              }}
            >
              Reset Filters
            </button>
          </div>
        )}
      </div>

      {/* Teams Submissions Table */}
      <div className="tablewrap">
        <table>
          <thead>
            <tr>
              <th style={{ minWidth: '150px' }}>Team Code &amp; Name</th>
              <th style={{ minWidth: '80px' }}>Section</th>
              <th style={{ minWidth: '150px' }}>Team Leader</th>
              <th style={{ minWidth: '240px' }}>Team Members ({cycle.semester}th Sem)</th>
              <th style={{ minWidth: '150px' }}>Guide / Project</th>
              <th style={{ minWidth: '130px' }}>Submission Status</th>
              <th style={{ minWidth: '180px', textAlign: 'center' }}>Assigned Marks</th>
              <th style={{ minWidth: '130px', textAlign: 'center' }}>Deliverables</th>
            </tr>
          </thead>
          <tbody>
            {filteredTeams.length > 0 ? (
              filteredTeams.map((t) => {
                const isSubmitted = t.submission_status === 'SUBMITTED';
                const isDraft = t.submission_status === 'DRAFT';

                return (
                  <tr
                    key={t.team_id}
                    style={{
                      backgroundColor: !isSubmitted && !isDraft ? '#fffaf9' : undefined,
                    }}
                  >
                    {/* Team Code & Name */}
                    <td>
                      <div style={{ fontWeight: 800, color: 'var(--navy)' }}>{t.team_code}</div>
                      <div style={{ fontSize: '13px', color: '#475569', marginTop: '2px' }}>
                        {t.team_name}
                      </div>
                    </td>

                    {/* Section */}
                    <td>
                      {t.sections ? (
                        t.sections.split(',').map((sec) => (
                          <span
                            key={sec.trim()}
                            className="badge-sec"
                            style={{ marginRight: '4px', marginBottom: '2px', display: 'inline-block' }}
                          >
                            Sec {sec.trim()}
                          </span>
                        ))
                      ) : (
                        <span style={{ color: 'var(--muted)' }}>—</span>
                      )}
                    </td>

                    {/* Team Leader */}
                    <td>
                      {t.leader_name ? (
                        <div>
                          <div style={{ fontWeight: 600 }}>{t.leader_name}</div>
                          <small style={{ color: 'var(--muted)', display: 'block' }}>
                            {t.leader_usn} {t.leader_section ? `(${t.leader_section})` : ''}
                          </small>
                          <span
                            style={{
                              display: 'inline-block',
                              fontSize: '10px',
                              fontWeight: 800,
                              background: '#eff6ff',
                              color: '#1e40af',
                              padding: '1px 6px',
                              borderRadius: '4px',
                              marginTop: '2px',
                            }}
                          >
                            LEADER
                          </span>
                        </div>
                      ) : (
                        <span style={{ color: '#ef4444', fontSize: '12px' }}>No Leader Assigned</span>
                      )}
                    </td>

                    {/* Team Members List */}
                    <td style={{ fontSize: '13px', lineHeight: '1.5' }}>
                      <div style={{ fontWeight: 600, color: 'var(--muted)', marginBottom: '4px', fontSize: '11px' }}>
                        {t.members?.length || 0} Members:
                      </div>
                      {t.members && t.members.length > 0 ? (
                        <div style={{ display: 'flex', flexDirection: 'column', gap: '3px' }}>
                          {t.members.map((m, idx) => (
                            <div
                              key={idx}
                              style={{
                                display: 'flex',
                                alignItems: 'center',
                                gap: '6px',
                                flexWrap: 'wrap',
                              }}
                            >
                              <span style={{ color: m.is_leader ? 'var(--blue)' : 'inherit', fontWeight: m.is_leader ? 700 : 500 }}>
                                • {m.name}
                              </span>
                              <span
                                style={{
                                  fontSize: '11px',
                                  color: '#64748b',
                                  backgroundColor: '#f1f5f9',
                                  padding: '1px 5px',
                                  borderRadius: '3px',
                                }}
                              >
                                {m.usn}
                              </span>
                              {m.section && (
                                <span style={{ fontSize: '10px', color: '#94a3b8' }}>
                                  ({m.section})
                                </span>
                              )}
                              {m.is_leader && (
                                <span
                                  style={{
                                    fontSize: '9px',
                                    fontWeight: 700,
                                    backgroundColor: '#dbeafe',
                                    color: '#1e40af',
                                    padding: '0 4px',
                                    borderRadius: '2px',
                                  }}
                                >
                                  LEADER
                                </span>
                              )}
                            </div>
                          ))}
                        </div>
                      ) : (
                        <span style={{ color: 'var(--muted)' }}>No members found</span>
                      )}
                    </td>

                    {/* Project & Guide */}
                    <td>
                      {t.project_title ? (
                        <div>
                          <div style={{ fontWeight: 600, fontSize: '13px' }}>{t.project_title}</div>
                          {t.guide_name && (
                            <small style={{ color: 'var(--muted)', display: 'block', marginTop: '2px' }}>
                              Guide: {t.guide_name}
                            </small>
                          )}
                        </div>
                      ) : (
                        <span style={{ color: 'var(--muted)', fontSize: '12px' }}>Unallocated</span>
                      )}
                    </td>

                    {/* Submission Status */}
                    <td>
                      {isSubmitted ? (
                        <div>
                          <span
                            className="status"
                            style={{
                              background: '#dcfce7',
                              color: '#15803d',
                              display: 'inline-flex',
                              alignItems: 'center',
                              gap: '5px',
                              marginBottom: '4px',
                            }}
                          >
                            <span
                              style={{
                                width: '7px',
                                height: '7px',
                                borderRadius: '50%',
                                background: '#16a34a',
                              }}
                            />
                            SUBMITTED
                          </span>
                          {t.submitted_at && (
                            <div style={{ fontSize: '11px', color: 'var(--muted)' }}>
                              {new Date(t.submitted_at).toLocaleDateString()} at{' '}
                              {new Date(t.submitted_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                            </div>
                          )}
                          {t.submitted_by_name && (
                            <div style={{ fontSize: '11px', color: '#64748b' }}>
                              by: {t.submitted_by_name}
                            </div>
                          )}
                        </div>
                      ) : isDraft ? (
                        <div>
                          <span
                            className="status"
                            style={{
                              background: '#fef3c7',
                              color: '#92400e',
                              display: 'inline-flex',
                              alignItems: 'center',
                              gap: '5px',
                            }}
                          >
                            <span
                              style={{
                                width: '7px',
                                height: '7px',
                                borderRadius: '50%',
                                background: '#d97706',
                              }}
                            />
                            DRAFT SAVED
                          </span>
                          <div style={{ fontSize: '11px', color: '#b45309', marginTop: '2px' }}>
                            Submission not finalized
                          </div>
                        </div>
                      ) : (
                        <div>
                          <span
                            className="status"
                            style={{
                              background: '#fee2e2',
                              color: '#b91c1c',
                              display: 'inline-flex',
                              alignItems: 'center',
                              gap: '5px',
                            }}
                          >
                            <span
                              style={{
                                width: '7px',
                                height: '7px',
                                borderRadius: '50%',
                                background: '#dc2626',
                              }}
                            />
                            NOT SUBMITTED
                          </span>
                          <div style={{ fontSize: '11px', color: '#dc2626', marginTop: '2px', fontWeight: 600 }}>
                            Pending Submission
                          </div>
                        </div>
                      )}
                    </td>

                    {/* Assigned Marks */}
                    <td style={{ textAlign: 'center' }}>
                      {t.evaluation_id &&
                      ['PENDING_HOD_VERIFICATION', 'VERIFIED', 'DRAFT', 'RETURNED_FOR_CORRECTION'].includes(
                        t.evaluation_status || ''
                      ) ? (
                        <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '5px' }}>
                          <span
                            className="status"
                            style={{
                              background:
                                t.evaluation_status === 'VERIFIED'
                                  ? '#dcfce7'
                                  : t.evaluation_status === 'PENDING_HOD_VERIFICATION'
                                  ? '#eff6ff'
                                  : t.evaluation_status === 'DRAFT'
                                  ? '#fef3c7'
                                  : '#ffedd5',
                              color:
                                t.evaluation_status === 'VERIFIED'
                                  ? '#15803d'
                                  : t.evaluation_status === 'PENDING_HOD_VERIFICATION'
                                  ? '#1d4ed8'
                                  : t.evaluation_status === 'DRAFT'
                                  ? '#b45309'
                                  : '#c2410c',
                              fontSize: '11px',
                              padding: '2px 8px',
                              fontWeight: 700,
                            }}
                          >
                            {t.evaluation_status === 'VERIFIED'
                              ? '✓ Verified'
                              : t.evaluation_status === 'PENDING_HOD_VERIFICATION'
                              ? '✓ Graded'
                              : t.evaluation_status === 'DRAFT'
                              ? '📝 Draft'
                              : '⚠ Returned'}
                          </span>

                          <button
                            type="button"
                            className="btn"
                            style={{
                              fontSize: '12px',
                              padding: '6px 12px',
                              backgroundColor: '#0284c7',
                              color: 'white',
                              fontWeight: 700,
                              whiteSpace: 'nowrap',
                              display: 'inline-flex',
                              alignItems: 'center',
                              justifyContent: 'center',
                              gap: '6px',
                              borderRadius: '6px',
                              cursor: 'pointer',
                              width: '100%',
                              boxShadow: '0 1px 2px rgba(0,0,0,0.05)',
                            }}
                            onClick={() => setSelectedTeamMarks(t)}
                            title="Click to view assigned marks and rubric details"
                          >
                            🎯 Assigned Marks ({Number(t.team_rubric_score || 0).toFixed(1)} / {review.maximum_marks})
                          </button>

                          <div style={{ display: 'flex', gap: '6px', alignItems: 'center', fontSize: '11px' }}>
                            <button
                              type="button"
                              style={{
                                background: 'transparent',
                                border: 'none',
                                color: '#0284c7',
                                cursor: 'pointer',
                                padding: '1px 4px',
                                textDecoration: 'underline',
                                fontSize: '11px',
                              }}
                              onClick={() => toggleInlineMarks(t.team_id)}
                              title="Toggle quick inline peek"
                            >
                              {expandedMarksTeamIds[t.team_id] ? '▲ Hide inline' : '▼ Quick peek'}
                            </button>
                            <span style={{ color: '#cbd5e1' }}>•</span>
                            <Link
                              href={`/coordinator/reviews/${review.id}/team/${t.team_id}`}
                              style={{
                                color: '#64748b',
                                textDecoration: 'none',
                                fontSize: '11px',
                              }}
                              title="Open full printable sheet"
                            >
                              Sheet ↗
                            </Link>
                          </div>

                          {/* Quick Peek Inline View */}
                          {expandedMarksTeamIds[t.team_id] && (
                            <div
                              style={{
                                width: '100%',
                                marginTop: '4px',
                                background: '#f8fafc',
                                padding: '8px',
                                borderRadius: '6px',
                                border: '1px solid #e2e8f0',
                                textAlign: 'left',
                                display: 'flex',
                                flexDirection: 'column',
                                gap: '3px',
                              }}
                            >
                              <div
                                style={{
                                  fontWeight: 700,
                                  fontSize: '11px',
                                  color: 'var(--navy)',
                                  marginBottom: '3px',
                                  display: 'flex',
                                  justifyContent: 'space-between',
                                }}
                              >
                                <span>Student Marks:</span>
                                <span>Team: {Number(t.team_rubric_score || 0).toFixed(2)}</span>
                              </div>
                              {t.student_marks && t.student_marks.length > 0 ? (
                                t.student_marks.map((sm) => (
                                  <div
                                    key={sm.enrollment_id}
                                    style={{
                                      display: 'flex',
                                      justifyContent: 'space-between',
                                      alignItems: 'center',
                                      fontSize: '11px',
                                      padding: '2px 0',
                                      borderBottom: '1px dashed #f1f5f9',
                                    }}
                                  >
                                    <span style={{ color: '#334155' }}>
                                      {sm.name} <small style={{ color: '#64748b' }}>({sm.usn})</small>
                                    </span>
                                    <b style={{ color: '#0f766e', marginLeft: '6px' }}>
                                      {Number(sm.student_marks || 0).toFixed(2)}{' '}
                                      <small style={{ color: '#64748b', fontWeight: 400 }}>
                                        ({Number(sm.contribution_percent || 0).toFixed(0)}%)
                                      </small>
                                    </b>
                                  </div>
                                ))
                              ) : (
                                <div style={{ fontSize: '11px', color: 'var(--muted)' }}>
                                  No contribution data
                                </div>
                              )}
                            </div>
                          )}
                        </div>
                      ) : (
                        <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '4px' }}>
                          <span
                            className="status"
                            style={{
                              background: '#f1f5f9',
                              color: '#64748b',
                              fontSize: '11px',
                              padding: '2px 8px',
                            }}
                          >
                            ⏳ Not Graded
                          </span>
                          <small style={{ color: 'var(--muted)', fontSize: '11px' }}>
                            Awaiting Guide
                          </small>
                        </div>
                      )}
                    </td>

                    {/* Deliverables / Actions */}
                    <td style={{ textAlign: 'center' }}>
                      {isSubmitted || (t.submitted_items && t.submitted_items.length > 0) ? (
                        <button
                          type="button"
                          className="btn"
                          style={{
                            fontSize: '12px',
                            padding: '6px 12px',
                            backgroundColor: '#0f8a5f',
                          }}
                          onClick={() => setSelectedTeamFiles(t)}
                        >
                          📂 View Files ({t.submitted_items?.length || 0})
                        </button>
                      ) : (
                        <span style={{ fontSize: '12px', color: 'var(--muted)' }}>None</span>
                      )}
                    </td>
                  </tr>
                );
              })
            ) : (
              <tr>
                <td colSpan={8} style={{ textAlign: 'center', padding: '36px', color: 'var(--muted)' }}>
                  No teams found matching current filters.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      {/* Submitted Files Modal Dialog */}
      {selectedTeamFiles && (
        <div
          style={{
            position: 'fixed',
            top: 0,
            left: 0,
            right: 0,
            bottom: 0,
            backgroundColor: 'rgba(15, 23, 42, 0.65)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            zIndex: 9999,
            padding: '16px',
          }}
          onClick={(e) => {
            if (e.target === e.currentTarget) setSelectedTeamFiles(null);
          }}
        >
          <div
            style={{
              background: 'white',
              borderRadius: '12px',
              maxWidth: '650px',
              width: '100%',
              maxHeight: '90vh',
              overflowY: 'auto',
              padding: '24px',
              boxShadow: '0 20px 25px -5px rgba(0, 0, 0, 0.1), 0 8px 10px -6px rgba(0, 0, 0, 0.1)',
            }}
          >
            {/* Modal Header */}
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: '16px' }}>
              <div>
                <span
                  style={{
                    fontSize: '11px',
                    fontWeight: 800,
                    padding: '2px 8px',
                    borderRadius: '4px',
                    backgroundColor: '#dcfce7',
                    color: '#15803d',
                  }}
                >
                  {selectedTeamFiles.submission_status}
                </span>
                <h2 style={{ margin: '6px 0 2px', fontSize: '20px', color: 'var(--navy)' }}>
                  {selectedTeamFiles.team_code} — {selectedTeamFiles.team_name}
                </h2>
                <p style={{ margin: 0, fontSize: '13px', color: 'var(--muted)' }}>
                  Leader: {selectedTeamFiles.leader_name} ({selectedTeamFiles.leader_usn}) · {review.name}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSelectedTeamFiles(null)}
                style={{
                  background: 'transparent',
                  border: 0,
                  fontSize: '22px',
                  cursor: 'pointer',
                  color: 'var(--muted)',
                }}
              >
                ✕
              </button>
            </div>

            {/* Submission metadata */}
            <div
              style={{
                backgroundColor: '#f8fafc',
                padding: '12px 16px',
                borderRadius: '8px',
                marginBottom: '16px',
                border: '1px solid #e2e8f0',
                fontSize: '13px',
              }}
            >
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: '8px' }}>
                <div>
                  <b>Submitted Date:</b>{' '}
                  {selectedTeamFiles.submitted_at
                    ? new Date(selectedTeamFiles.submitted_at).toLocaleString()
                    : 'Not submitted'}
                </div>
                <div>
                  <b>Submitted By:</b>{' '}
                  {selectedTeamFiles.submitted_by_name
                    ? `${selectedTeamFiles.submitted_by_name} (${selectedTeamFiles.submitted_by_username})`
                    : '—'}
                </div>
                <div>
                  <b>Project Guide:</b> {selectedTeamFiles.guide_name || 'Unassigned'}
                </div>
                <div>
                  <b>Project Title:</b> {selectedTeamFiles.project_title || 'Unassigned'}
                </div>
              </div>
            </div>

            {/* Submitted items list */}
            <h3 style={{ fontSize: '16px', color: 'var(--navy)', marginBottom: '12px' }}>
              Submitted Deliverables ({selectedTeamFiles.submitted_items?.length || 0})
            </h3>

            {selectedTeamFiles.submitted_items && selectedTeamFiles.submitted_items.length > 0 ? (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
                {selectedTeamFiles.submitted_items.map((item) => (
                  <div
                    key={item.id}
                    style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      padding: '12px 14px',
                      background: '#f1f5f9',
                      borderRadius: '8px',
                      border: '1px solid #e2e8f0',
                      gap: '12px',
                      flexWrap: 'wrap',
                    }}
                  >
                    <div>
                      <div style={{ fontWeight: 600, fontSize: '14px' }}>{item.title}</div>
                      <div style={{ fontSize: '12px', color: 'var(--muted)', marginTop: '2px' }}>
                        Type: <span className="tag" style={{ margin: 0 }}>{item.type}</span>
                        {item.filename && ` · ${item.filename}`}
                        {item.size_bytes && ` (${humanBytes(item.size_bytes)})`}
                      </div>
                    </div>

                    <div>
                      {item.url_value ? (
                        <a
                          href={item.url_value}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="btn"
                          style={{ fontSize: '12px', padding: '6px 12px' }}
                        >
                          🔗 Open Link
                        </a>
                      ) : (
                        <a
                          href={`/api/review-submission-files/${item.id}`}
                          className="btn"
                          style={{ fontSize: '12px', padding: '6px 12px' }}
                        >
                          ⬇️ Download File
                        </a>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <div className="notice" style={{ fontSize: '13px' }}>
                No deliverables were uploaded for this submission.
              </div>
            )}

            {/* Team Members List inside modal */}
            <div style={{ marginTop: '20px', paddingTop: '16px', borderTop: '1px solid #e2e8f0' }}>
              <h4 style={{ margin: '0 0 8px', fontSize: '14px', color: 'var(--navy)' }}>
                Team Members ({selectedTeamFiles.members?.length || 0}):
              </h4>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '4px', fontSize: '13px' }}>
                {selectedTeamFiles.members?.map((m, idx) => (
                  <div key={idx} style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
                    <span style={{ fontWeight: m.is_leader ? 700 : 500, color: m.is_leader ? 'var(--blue)' : 'inherit' }}>
                      {m.name}
                    </span>
                    <span style={{ fontSize: '11px', color: 'var(--muted)' }}>({m.usn})</span>
                    {m.section && <span style={{ fontSize: '11px', color: '#94a3b8' }}>Sec {m.section}</span>}
                    {m.is_leader && (
                      <span
                        style={{
                          fontSize: '9px',
                          fontWeight: 700,
                          backgroundColor: '#dbeafe',
                          color: '#1e40af',
                          padding: '1px 5px',
                          borderRadius: '3px',
                        }}
                      >
                        LEADER
                      </span>
                    )}
                  </div>
                ))}
              </div>
            </div>

            {/* Modal Footer */}
            <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: '20px' }}>
              <button
                type="button"
                className="btn secondary"
                onClick={() => setSelectedTeamFiles(null)}
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Rubric Evaluation & Marks Modal Dialog */}
      {selectedTeamMarks && (
        <div
          style={{
            position: 'fixed',
            top: 0,
            left: 0,
            right: 0,
            bottom: 0,
            backgroundColor: 'rgba(15, 23, 42, 0.65)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            zIndex: 9999,
            padding: '16px',
          }}
          onClick={(e) => {
            if (e.target === e.currentTarget) setSelectedTeamMarks(null);
          }}
        >
          <div
            style={{
              background: 'white',
              borderRadius: '12px',
              maxWidth: '850px',
              width: '100%',
              maxHeight: '92vh',
              overflowY: 'auto',
              padding: '24px',
              boxShadow: '0 20px 25px -5px rgba(0, 0, 0, 0.1), 0 8px 10px -6px rgba(0, 0, 0, 0.1)',
            }}
          >
            {/* Modal Header */}
            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'flex-start',
                marginBottom: '16px',
              }}
            >
              <div>
                <span
                  style={{
                    fontSize: '11px',
                    fontWeight: 800,
                    padding: '3px 9px',
                    borderRadius: '4px',
                    backgroundColor:
                      selectedTeamMarks.evaluation_status === 'VERIFIED'
                        ? '#dcfce7'
                        : selectedTeamMarks.evaluation_status === 'PENDING_HOD_VERIFICATION'
                        ? '#eff6ff'
                        : selectedTeamMarks.evaluation_status === 'DRAFT'
                        ? '#fef3c7'
                        : '#fee2e2',
                    color:
                      selectedTeamMarks.evaluation_status === 'VERIFIED'
                        ? '#15803d'
                        : selectedTeamMarks.evaluation_status === 'PENDING_HOD_VERIFICATION'
                        ? '#1d4ed8'
                        : selectedTeamMarks.evaluation_status === 'DRAFT'
                        ? '#92400e'
                        : '#b91c1c',
                  }}
                >
                  {selectedTeamMarks.evaluation_status === 'VERIFIED'
                    ? 'VERIFIED BY HOD'
                    : selectedTeamMarks.evaluation_status === 'PENDING_HOD_VERIFICATION'
                    ? 'SUBMITTED TO HOD (PENDING VERIFICATION)'
                    : selectedTeamMarks.evaluation_status === 'DRAFT'
                    ? 'GUIDE DRAFT SAVED'
                    : selectedTeamMarks.evaluation_status || 'EVALUATED'}
                </span>
                <h2 style={{ margin: '8px 0 2px', fontSize: '22px', color: 'var(--navy)' }}>
                  {selectedTeamMarks.team_code} — {selectedTeamMarks.team_name}
                </h2>
                <p style={{ margin: 0, fontSize: '13px', color: 'var(--muted)' }}>
                  {review.name} (Max {review.maximum_marks} marks) · Guide:{' '}
                  <b>{selectedTeamMarks.guide_name || 'Unassigned'}</b>
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSelectedTeamMarks(null)}
                style={{
                  background: 'transparent',
                  border: 0,
                  fontSize: '22px',
                  cursor: 'pointer',
                  color: 'var(--muted)',
                }}
              >
                ✕
              </button>
            </div>

            {/* Evaluation Overview Cards */}
            <div
              style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))',
                gap: '12px',
                marginBottom: '20px',
              }}
            >
              <div
                style={{
                  background: '#f8fafc',
                  padding: '12px 14px',
                  borderRadius: '8px',
                  border: '1px solid #e2e8f0',
                }}
              >
                <small style={{ color: 'var(--muted)', fontWeight: 600, display: 'block' }}>
                  Team Rubric Score
                </small>
                <div style={{ fontSize: '20px', fontWeight: 800, color: 'var(--navy)', marginTop: '2px' }}>
                  {Number(selectedTeamMarks.team_rubric_score || 0).toFixed(2)}{' '}
                  <span style={{ fontSize: '13px', color: 'var(--muted)', fontWeight: 500 }}>
                    / {review.maximum_marks}
                  </span>
                </div>
              </div>

              <div
                style={{
                  background: '#f8fafc',
                  padding: '12px 14px',
                  borderRadius: '8px',
                  border: '1px solid #e2e8f0',
                }}
              >
                <small style={{ color: 'var(--muted)', fontWeight: 600, display: 'block' }}>
                  Project Title
                </small>
                <div style={{ fontSize: '13px', fontWeight: 700, marginTop: '2px', color: '#1e293b' }}>
                  {selectedTeamMarks.project_title || 'Unallocated'}
                </div>
              </div>

              <div
                style={{
                  background: '#f8fafc',
                  padding: '12px 14px',
                  borderRadius: '8px',
                  border: '1px solid #e2e8f0',
                }}
              >
                <small style={{ color: 'var(--muted)', fontWeight: 600, display: 'block' }}>
                  Faculty Remarks
                </small>
                <div style={{ fontSize: '12px', marginTop: '2px', color: '#334155' }}>
                  {selectedTeamMarks.faculty_remarks || 'No faculty remarks entered'}
                </div>
              </div>
            </div>

            {selectedTeamMarks.hod_comments && (
              <div
                className="notice"
                style={{
                  marginBottom: '18px',
                  backgroundColor: '#fef3c7',
                  borderColor: '#fde68a',
                  color: '#92400e',
                  fontSize: '13px',
                }}
              >
                <b>HoD Comments:</b> {selectedTeamMarks.hod_comments}
              </div>
            )}

            {/* Student Marks Section */}
            <h3
              style={{
                fontSize: '16px',
                color: 'var(--navy)',
                marginBottom: '10px',
                display: 'flex',
                alignItems: 'center',
                gap: '8px',
              }}
            >
              <span>🎓 Student Contribution &amp; Derived Marks</span>
              <span
                style={{
                  fontSize: '11px',
                  color: 'var(--muted)',
                  fontWeight: 'normal',
                }}
              >
                (Individual Marks = Team Rubric Score × Contribution %)
              </span>
            </h3>

            <div className="tablewrap" style={{ marginBottom: '24px' }}>
              <table style={{ width: '100%', fontSize: '13px' }}>
                <thead>
                  <tr style={{ background: '#f1f5f9' }}>
                    <th style={{ width: '40px' }}>#</th>
                    <th>Student Name</th>
                    <th>USN</th>
                    <th>Contribution %</th>
                    <th>Final Marks Awarded</th>
                    <th>Status</th>
                  </tr>
                </thead>
                <tbody>
                  {selectedTeamMarks.student_marks && selectedTeamMarks.student_marks.length > 0 ? (
                    selectedTeamMarks.student_marks.map((sm, idx) => (
                      <tr key={sm.enrollment_id}>
                        <td>{idx + 1}</td>
                        <td style={{ fontWeight: 600 }}>{sm.name}</td>
                        <td style={{ color: 'var(--muted)' }}>{sm.usn}</td>
                        <td>
                          <span
                            style={{
                              fontWeight: 700,
                              color: '#1d4ed8',
                              background: '#eff6ff',
                              padding: '2px 8px',
                              borderRadius: '4px',
                            }}
                          >
                            {Number(sm.contribution_percent || 0).toFixed(0)}%
                          </span>
                        </td>
                        <td>
                          <strong style={{ fontSize: '15px', color: '#0f766e' }}>
                            {Number(sm.student_marks || 0).toFixed(2)}
                          </strong>{' '}
                          <small style={{ color: 'var(--muted)' }}>/ {review.maximum_marks}</small>
                        </td>
                        <td>
                          <span
                            className="status"
                            style={{
                              background: sm.correction_status === 'RETURNED' ? '#fee2e2' : '#dcfce7',
                              color: sm.correction_status === 'RETURNED' ? '#b91c1c' : '#15803d',
                              fontSize: '11px',
                              padding: '2px 6px',
                            }}
                          >
                            {sm.correction_status || 'OK'}
                          </span>
                        </td>
                      </tr>
                    ))
                  ) : (
                    <tr>
                      <td colSpan={6} style={{ textAlign: 'center', color: 'var(--muted)', padding: '16px' }}>
                        No student contributions recorded.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>

            {/* Rubric Items Breakdown Section */}
            <h3 style={{ fontSize: '16px', color: 'var(--navy)', marginBottom: '10px' }}>
              📋 Team Rubric Criteria Scored by Guide
            </h3>

            {selectedTeamMarks.rubric_scores && selectedTeamMarks.rubric_scores.length > 0 ? (
              <div className="tablewrap" style={{ marginBottom: '20px' }}>
                <table style={{ width: '100%', fontSize: '13px' }}>
                  <thead>
                    <tr style={{ background: '#f1f5f9' }}>
                      <th style={{ width: '65px' }}>CO</th>
                      <th>Criterion</th>
                      <th style={{ width: '110px' }}>Performance Level</th>
                      <th>Descriptor</th>
                      <th style={{ width: '90px', textAlign: 'right' }}>Awarded</th>
                    </tr>
                  </thead>
                  <tbody>
                    {selectedTeamMarks.rubric_scores.map((rs, idx) => (
                      <tr key={idx}>
                        <td style={{ fontWeight: 700, color: '#1d4ed8' }}>{rs.co_code}</td>
                        <td style={{ fontWeight: 600 }}>
                          {rs.criterion_name}
                          <div style={{ fontSize: '11px', color: 'var(--muted)' }}>
                            Max: {rs.max_marks} marks
                          </div>
                        </td>
                        <td>
                          <span
                            style={{
                              fontSize: '11px',
                              fontWeight: 700,
                              background: '#f1f5f9',
                              padding: '2px 6px',
                              borderRadius: '4px',
                              display: 'inline-block',
                            }}
                          >
                            {rs.level_label || 'Selected'}
                          </span>
                        </td>
                        <td style={{ fontSize: '12px', color: '#475569' }}>{rs.descriptor}</td>
                        <td style={{ textAlign: 'right', fontWeight: 800, color: 'var(--navy)', fontSize: '14px' }}>
                          {Number(rs.marks_awarded).toFixed(2)}
                        </td>
                      </tr>
                    ))}
                    <tr style={{ background: '#f8fafc', fontWeight: 800 }}>
                      <td colSpan={4} style={{ textAlign: 'right' }}>
                        Total Team Marks:
                      </td>
                      <td style={{ textAlign: 'right', color: '#0369a1', fontSize: '15px' }}>
                        {Number(selectedTeamMarks.team_rubric_score || 0).toFixed(2)} / {review.maximum_marks}
                      </td>
                    </tr>
                  </tbody>
                </table>
              </div>
            ) : (
              <div className="notice" style={{ fontSize: '13px', marginBottom: '20px' }}>
                No individual rubric criteria scores available for this evaluation.
              </div>
            )}

            {/* Modal Actions */}
            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                flexWrap: 'wrap',
                gap: '12px',
                paddingTop: '16px',
                borderTop: '1px solid #e2e8f0',
              }}
            >
              <Link
                href={`/coordinator/reviews/${review.id}/team/${selectedTeamMarks.team_id}`}
                className="btn"
                style={{ fontSize: '13px', padding: '7px 14px' }}
              >
                🔗 Open Full Printable Sheet
              </Link>

              <button
                type="button"
                className="btn secondary"
                onClick={() => setSelectedTeamMarks(null)}
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}

