import { NextResponse } from 'next/server';
import { requireAnyRole } from '@/lib/auth';
import { pool, query } from '@/lib/db';
import { PDFDocument, StandardFonts, rgb } from 'pdf-lib';

export const runtime = 'nodejs';

const A4: [number, number] = [595.28, 841.89];

function clean(s: any) {
  return String(s ?? '')
    .replace(/[\u2013\u2014]/g, '-')
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201c\u201d]/g, '"')
    .replace(/[^\x20-\x7E]/g, ' ');
}

function wrap(text: string, max: number, font: any, size: number) {
  const words = clean(text).split(/\s+/);
  const out: string[] = [];
  let line = '';
  for (const w of words) {
    const test = line ? line + ' ' + w : w;
    if (font.widthOfTextAtSize(test, size) <= max) line = test;
    else {
      if (line) out.push(line);
      line = w;
    }
  }
  if (line) out.push(line);
  return out.length ? out : [''];
}

function drawText(page: any, text: any, x: number, y: number, font: any, size = 8, maxWidth?: number, lineHeight = 10) {
  const lines = maxWidth ? wrap(clean(text), maxWidth, font, size) : [clean(text)];
  lines.forEach((l, i) => page.drawText(l, { x, y: y - i * lineHeight, size, font, color: rgb(0.08, 0.12, 0.17) }));
  return y - lines.length * lineHeight;
}

function center(page: any, text: any, y: number, font: any, size = 10) {
  const t = clean(text);
  const w = font.widthOfTextAtSize(t, size);
  page.drawText(t, { x: (A4[0] - w) / 2, y, size, font, color: rgb(0.05, 0.12, 0.22) });
}

function line(page: any, x1: number, y1: number, x2: number, y2: number, width = 0.5) {
  page.drawLine({ start: { x: x1, y: y1 }, end: { x: x2, y: y2 }, thickness: width, color: rgb(0.2, 0.25, 0.3) });
}

function cell(
  page: any,
  text: any,
  x: number,
  yTop: number,
  w: number,
  h: number,
  font: any,
  size = 7,
  bold = false,
  align: 'left' | 'center' = 'left',
  lineHeight = 8.5
) {
  const f = font;
  const maxLines = Math.max(1, Math.floor((h - 6) / lineHeight));
  const lines = wrap(clean(text), w - 6, f, size).slice(0, maxLines);
  const totalTextHeight = lines.length * lineHeight;
  const startY = yTop - Math.max(7, (h - totalTextHeight) / 2 + size * 0.75);
  lines.forEach((t, i) => {
    let xx = x + 3;
    if (align === 'center') xx = x + (w - f.widthOfTextAtSize(t, size)) / 2;
    page.drawText(t, { x: xx, y: startY - i * lineHeight, size, font: f, color: rgb(0.05, 0.08, 0.12) });
  });
  line(page, x, yTop, x + w, yTop);
  line(page, x, yTop - h, x + w, yTop - h);
  line(page, x, yTop, x, yTop - h);
  line(page, x + w, yTop, x + w, yTop - h);
}

async function contextFor(reviewId: number, studentId: number) {
  return (
    await query<any>(
<<<<<<< HEAD
      `SELECT ev.id evaluation_id,ev.status,ev.verified_at,ev.hod_user_id,rv.id review_id,rv.name review_name,rv.subject_code,rv.maximum_marks,pc.semester,t.id team_id,t.team_code,t.team_name,p.title project_title,pr.name program_name,COALESCE(pr.department,'CSE') department,se.code section,f.name guide_name,f.designation guide_designation,f.department guide_department,hu.display_name hod_name FROM review_evaluations_v3 ev JOIN pbl_reviews_v2 rv ON rv.id=ev.review_id JOIN teams_v2 t ON t.id=ev.team_id JOIN pbl_cycles_v2 pc ON pc.id=t.pbl_cycle_id JOIN programs_v2 pr ON pr.id=pc.program_id JOIN team_members_v2 tm ON tm.team_id=t.id AND tm.status='ACTIVE' JOIN student_enrollments_v2 own_e ON own_e.id=tm.enrollment_id AND own_e.student_id=$2 JOIN sections_v2 se ON se.id=own_e.section_id LEFT JOIN project_allocations_v2 pa ON pa.team_id=t.id AND pa.status='ACTIVE' LEFT JOIN projects_v2 p ON p.id=pa.project_id LEFT JOIN faculty_v2 f ON f.id=ev.guide_faculty_id LEFT JOIN users_v2 hu ON hu.id=ev.hod_user_id WHERE ev.review_id=$1 AND ev.status='VERIFIED' LIMIT 1`,
=======
      `SELECT ev.id evaluation_id,ev.status,ev.verified_at,ev.hod_user_id,rv.id review_id,rv.name review_name,rv.subject_code,rv.maximum_marks,pc.semester,t.id team_id,t.team_code,t.team_name,p.title project_title,pr.code program_code,pr.name program_name,COALESCE(pr.department,'CSE') department,se.code section,f.name guide_name,f.designation guide_designation,f.department guide_department,hu.display_name hod_name FROM review_evaluations_v3 ev JOIN pbl_reviews_v2 rv ON rv.id=ev.review_id JOIN teams_v2 t ON t.id=ev.team_id JOIN pbl_cycles_v2 pc ON pc.id=t.pbl_cycle_id JOIN programs_v2 pr ON pr.id=pc.program_id JOIN team_members_v2 tm ON tm.team_id=t.id AND tm.status='ACTIVE' JOIN student_enrollments_v2 own_e ON own_e.id=tm.enrollment_id AND own_e.student_id=$2 JOIN sections_v2 se ON se.id=own_e.section_id LEFT JOIN project_allocations_v2 pa ON pa.team_id=t.id AND pa.status='ACTIVE' LEFT JOIN projects_v2 p ON p.id=pa.project_id LEFT JOIN faculty_v2 f ON f.id=ev.guide_faculty_id LEFT JOIN users_v2 hu ON hu.id=ev.hod_user_id WHERE ev.review_id=$1 AND ev.status='VERIFIED' LIMIT 1`,
>>>>>>> 0f48c1d (Increase font size in rubrics)
      [reviewId, studentId]
    )
  )[0];
}

export async function GET(req: Request, { params }: { params: Promise<{ reviewId: string }> }) {
  const u = await requireAnyRole(['STUDENT']);
  if (!u?.studentId) return new NextResponse('Unauthorised', { status: 401 });
  const { reviewId } = await params;
  const rid = Number(reviewId);
  const ctx = await contextFor(rid, u.studentId);
  if (!ctx) return new NextResponse('Rubric sheet is available only after HoD verification.', { status: 403 });

  const scores = await query<any>(
    `SELECT ri.id,ri.co_code,ri.criterion_name,ri.max_marks,ri.display_order,trs.marks_awarded,trs.selected_level_id,COALESCE(jsonb_agg(jsonb_build_object('id',rl.id,'label',rl.level_label,'marks',rl.marks,'descriptor',rl.descriptor,'order',rl.display_order) ORDER BY rl.display_order) FILTER(WHERE rl.id IS NOT NULL),'[]'::jsonb) levels FROM team_rubric_scores_v3 trs JOIN rubric_items_v2 ri ON ri.id=trs.rubric_item_id LEFT JOIN rubric_levels_v2 rl ON rl.rubric_item_id=ri.id WHERE trs.evaluation_id=$1 GROUP BY ri.id,trs.marks_awarded,trs.selected_level_id ORDER BY ri.display_order`,
    [ctx.evaluation_id]
  );
  const students = await query<any>(
    `SELECT s.name,s.usn,sc.contribution_percent FROM student_contributions_v3 sc JOIN student_enrollments_v2 e ON e.id=sc.enrollment_id JOIN students_v2 s ON s.id=e.student_id WHERE sc.evaluation_id=$1 ORDER BY s.usn`,
    [ctx.evaluation_id]
  );

  const coMarks: Record<string, number> = {},
    coMax: Record<string, number> = {};
  scores.forEach((x: any) => {
    const co = x.co_code || 'CO';
    coMarks[co] = (coMarks[co] || 0) + Number(x.marks_awarded);
    coMax[co] = (coMax[co] || 0) + Number(x.max_marks);
  });
  const coCodes = Object.keys(coMarks);
  const teamTotal = Object.values(coMarks).reduce((a, b) => a + b, 0);
  const totalMax = Object.values(coMax).reduce((a, b) => a + b, 0);

  const pdf = await PDFDocument.create();
  const regular = await pdf.embedFont(StandardFonts.Helvetica);
  const bold = await pdf.embedFont(StandardFonts.HelveticaBold);

<<<<<<< HEAD
=======
  const isGmit =
    String(ctx.program_code || '').toUpperCase().startsWith('GMIT') ||
    String(ctx.team_code || '').toUpperCase().includes('GMIT') ||
    String(ctx.program_name || '').toUpperCase().includes('GMIT');
  const collegeName = isGmit ? 'G M INSTITUTE OF TECHNOLOGY' : 'GM UNIVERSITY';

>>>>>>> 0f48c1d (Increase font size in rubrics)
  // ==============================================================
  // PAGE 1: RUBRIC ASSESSMENT SHEET (SCALED TO FILL FULL PAGE)
  // ==============================================================
  const page1 = pdf.addPage(A4);

<<<<<<< HEAD
  // University Header
  center(page1, 'GM UNIVERSITY', 814, bold, 14.5);
=======
  // Institution Header
  center(page1, collegeName, 814, bold, 14.5);
>>>>>>> 0f48c1d (Increase font size in rubrics)
  center(page1, 'Faculty of Engineering and Technology', 797, bold, 10);
  center(page1, `Department / Program: ${ctx.department} / ${ctx.program_name}`, 782, regular, 8.5);
  center(page1, `PROJECT-BASED LEARNING (PBL) ASSESSMENT - ${ctx.review_name}`, 764, bold, 10.5);
  line(page1, 24, 754, 571, 754, 0.8);

  // Metadata block
  let y1 = 740;
  drawText(page1, `Semester: ${ctx.semester}     Section: ${ctx.section}     Subject Code: ${ctx.subject_code || '-'}`, 30, y1, bold, 8.5);
  y1 -= 16;
  drawText(page1, `Team: ${ctx.team_code} - ${ctx.team_name}     Guide: ${ctx.guide_name || '-'}`, 30, y1, regular, 8.5);
  y1 -= 16;
  y1 = drawText(page1, `Project Name: ${ctx.project_title || '-'}`, 30, y1, regular, 8.5, 535, 11);
  y1 -= 12;
  line(page1, 24, y1, 571, y1, 0.5);
  y1 -= 12;

  // Helper to extract canonical level key (e.g. "Level 5", "Level 4")
  function levelKey(label: any) {
    const raw = String(label || '').trim();
    const match = raw.match(/^(Level\s*\d+)/i);
    if (match) return match[1].replace(/\s+/g, ' ');
    const beforeParen = raw.split('(')[0].trim();
    return beforeParen || raw;
  }

  // Collect all unique levels across all criteria
  const allLevelsMap = new Map<string, { key: string; order: number; label: string }>();
  for (const s of scores) {
    for (const l of s.levels || []) {
      const k = levelKey(l.label);
      if (!allLevelsMap.has(k)) {
        allLevelsMap.set(k, {
          key: k,
          order: Number(l.order || 0),
          label: k
        });
      }
    }
  }

  // Sort unique level headers descending by level number (e.g. Level 5, Level 4...) or order
  const levelHeaders = Array.from(allLevelsMap.values())
    .sort((a, b) => {
      const numA = a.key.match(/\d+/)?.[0];
      const numB = b.key.match(/\d+/)?.[0];
      if (numA && numB) return Number(numB) - Number(numA);
      return a.order - b.order;
    })
    .map(x => x.label);

  const totalTableWidth = 544;
  const fixedWidths = { co: 30, criteria: 102, max: 30, obtained: 50 };
  const fixedTotal = fixedWidths.co + fixedWidths.criteria + fixedWidths.max + fixedWidths.obtained;
  const availForLevels = totalTableWidth - fixedTotal;
  const numLevelCols = Math.max(1, levelHeaders.length);
  const levelW = Math.floor(availForLevels / numLevelCols);
  const criteriaW = fixedWidths.criteria + (availForLevels - levelW * numLevelCols);

  const x0 = 24;
  const headers = ['CO', 'Criteria', 'Max', ...levelHeaders, 'Obtained'];
  const widths = [fixedWidths.co, criteriaW, fixedWidths.max, ...levelHeaders.map(() => levelW), fixedWidths.obtained];
  const obtainedIdx = headers.length - 1;

  // Table header
  const tableHeaderH = 26;
  let xx = x0;
  headers.forEach((h, i) => {
<<<<<<< HEAD
    cell(page1, h, xx, y1, widths[i], tableHeaderH, bold, 6.4, false, 'center', 8);
=======
    cell(page1, h, xx, y1, widths[i], tableHeaderH, bold, 7.5, false, 'center', 9);
>>>>>>> 0f48c1d (Increase font size in rubrics)
    xx += widths[i];
  });
  y1 -= tableHeaderH;

  // Dynamically calculate row height so the table spans the available height of Page 1
  const targetBottom = 95;
  const availableTableH = y1 - targetBottom;
  const numScores = Math.max(1, scores.length);
<<<<<<< HEAD
  const rubricRowH = Math.min(125, Math.max(65, Math.floor(availableTableH / numScores)));

  for (const s of scores) {
    xx = x0;
    const levels = s.levels || [];
    const vals = [
=======
  const rubricRowH = Math.min(155, Math.max(65, Math.floor(availableTableH / numScores)));

  const page1Rows = scores.map((s: any) => {
    const levels = s.levels || [];
    return [
>>>>>>> 0f48c1d (Increase font size in rubrics)
      s.co_code || '',
      s.criterion_name,
      Number(s.max_marks).toFixed(2),
      ...levelHeaders.map((hdr, i) => {
        // Find level matching this column's header, or fallback to index
        const l = levels.find((x: any) => levelKey(x.label).toLowerCase() === hdr.toLowerCase()) || levels[i];
        if (!l) return '';
        const isSelected = Number(l.id) === Number(s.selected_level_id);
        return `${isSelected ? '[X] ' : ''}${l.label}: ${l.descriptor}`;
      }),
      Number(s.marks_awarded).toFixed(2)
    ];
<<<<<<< HEAD
=======
  });

  // Pick largest readable cell font size (up to 7.5pt) that fits all rows without clipping
  let bodyFontSize = 7.5;
  let bodyLineHeight = 9.2;
  for (const candidate of [7.5, 7.2, 6.9, 6.5, 6.1]) {
    const lh = Number((candidate * 1.23).toFixed(1));
    const maxL = Math.max(1, Math.floor((rubricRowH - 6) / lh));
    const fitsAll = page1Rows.every(vals =>
      vals.every((v, i) => wrap(clean(v), widths[i] - 6, i === obtainedIdx ? bold : regular, candidate).length <= maxL)
    );
    if (fitsAll) {
      bodyFontSize = candidate;
      bodyLineHeight = lh;
      break;
    }
    bodyFontSize = candidate;
    bodyLineHeight = lh;
  }

  for (const vals of page1Rows) {
    xx = x0;
>>>>>>> 0f48c1d (Increase font size in rubrics)
    vals.forEach((v: any, i) => {
      cell(
        page1,
        v,
        xx,
        y1,
        widths[i],
        rubricRowH,
        i === obtainedIdx ? bold : regular,
<<<<<<< HEAD
        6.1,
        false,
        i === 0 || i === 2 || i === obtainedIdx ? 'center' : 'left',
        7.8
=======
        bodyFontSize,
        false,
        i === 0 || i === 2 || i === obtainedIdx ? 'center' : 'left',
        bodyLineHeight
>>>>>>> 0f48c1d (Increase font size in rubrics)
      );
      xx += widths[i];
    });
    y1 -= rubricRowH;
  }

  // Summary and Verification Box below Rubric Table
  y1 -= 14;
  drawText(page1, `Team Rubric Total: ${teamTotal.toFixed(2)} / ${totalMax.toFixed(2)} Marks`, 30, y1, bold, 9.5);
  drawText(page1, `Verification Status: VERIFIED`, 340, y1, bold, 9.5);
  y1 -= 16;
  drawText(page1, `Verified on: ${ctx.verified_at ? new Date(ctx.verified_at).toLocaleDateString('en-IN') : '-'}`, 30, y1, regular, 8.5);
  drawText(page1, `Head of Department: ${ctx.hod_name || '-'}`, 340, y1, regular, 8.5);
  y1 -= 16;
  const code = `PBL-${ctx.review_id}-${ctx.team_id}-${ctx.evaluation_id}`;
  drawText(page1, `System Generated Verified PBL Review | Verification ID: ${code} | Page 1 of 2`, 30, y1, regular, 7.5);

  // ==============================================================
  // PAGE 2: STUDENT MARKS & OFFLINE SIGNATURE SHEET
  // ==============================================================
  const page2 = pdf.addPage(A4);

<<<<<<< HEAD
  center(page2, 'GM UNIVERSITY', 814, bold, 14.5);
=======
  center(page2, collegeName, 814, bold, 14.5);
>>>>>>> 0f48c1d (Increase font size in rubrics)
  center(page2, 'Faculty of Engineering and Technology', 797, bold, 10);
  center(page2, `PBL ${ctx.review_name} - STUDENT MARKS & OFFLINE SIGNATURE SHEET`, 777, bold, 10.5);
  line(page2, 24, 767, 571, 767, 0.8);

  let y2 = 750;
  drawText(page2, `Project Name: ${ctx.project_title || '-'}`, 30, y2, bold, 8.5, 535, 11);
  y2 -= 16;
  drawText(page2, `Team: ${ctx.team_code} - ${ctx.team_name}     Semester: ${ctx.semester}     Section: ${ctx.section}`, 30, y2, regular, 8.5);
  y2 -= 16;
  drawText(page2, 'Individual marks are system-derived from the verified team rubric marks x the Contribution Indicator.', 30, y2, regular, 8);
  y2 -= 18;

<<<<<<< HEAD
  // Student Marks Table
  const fixed = [115, 82, 60];
  const coW = Math.max(38, Math.min(55, (543 - fixed.reduce((a, b) => a + b, 0) - 55 - 75) / Math.max(1, coCodes.length)));
  const widths2 = [115, 82, 60, ...coCodes.map(() => coW), 55, 75];
  const head2 = ['Student Name', 'USN', 'Contribution', ...coCodes.map(c => `${c} (${coMax[c].toFixed(0)})`), `Total (${totalMax.toFixed(0)})`, 'Student Signature'];
  xx = 26;
  head2.forEach((h, i) => {
    cell(page2, h, xx, y2, widths2[i], 28, bold, 6.5, false, 'center', 8);
=======
  // Student Marks Table (fit cleanly within 547pt printable width: x = 24..571)
  const x0Page2 = 24;
  const totalTableW2 = 547;
  const numCos = coCodes.length;
  const usnW = numCos <= 4 ? 76 : 64;
  const contribW = numCos <= 4 ? 56 : 50;
  const totW = numCos <= 4 ? 52 : 46;
  const sigW = numCos <= 4 ? 88 : 78;
  const minNameW = numCos <= 4 ? 115 : 93;
  const availForCos = totalTableW2 - minNameW - usnW - contribW - totW - sigW;
  const coW = numCos > 0 ? Math.max(18, Math.min(54, Math.floor(availForCos / numCos))) : 0;
  const nameW = totalTableW2 - usnW - contribW - coW * numCos - totW - sigW;

  const widths2 = [nameW, usnW, contribW, ...coCodes.map(() => coW), totW, sigW];
  const head2 = ['Student Name', 'USN', 'Contribution', ...coCodes.map(c => `${c} (${coMax[c].toFixed(0)})`), `Total (${totalMax.toFixed(0)})`, 'Student Signature'];
  xx = x0Page2;
  head2.forEach((h, i) => {
    cell(page2, h, xx, y2, widths2[i], 28, bold, 7.2, false, 'center', 9);
>>>>>>> 0f48c1d (Increase font size in rubrics)
    xx += widths2[i];
  });
  y2 -= 28;

  const stRowH = 34;
  for (const st of students) {
    const pct = Number(st.contribution_percent);
    const vals = [st.name, st.usn, `${pct.toFixed(2).replace(/\.00$/, '')}%`, ...coCodes.map(c => (coMarks[c] * pct / 100).toFixed(2)), (teamTotal * pct / 100).toFixed(2), ''];
<<<<<<< HEAD
    xx = 26;
    vals.forEach((v: any, i) => {
      cell(page2, v, xx, y2, widths2[i], stRowH, i === vals.length - 2 ? bold : regular, 6.8, false, i >= 2 && i < vals.length - 1 ? 'center' : 'left', 8);
=======
    xx = x0Page2;
    vals.forEach((v: any, i) => {
      cell(page2, v, xx, y2, widths2[i], stRowH, i === vals.length - 2 ? bold : regular, 8.0, false, i >= 2 && i < vals.length - 1 ? 'center' : 'left', 9.8);
>>>>>>> 0f48c1d (Increase font size in rubrics)
      xx += widths2[i];
    });
    y2 -= stRowH;
  }

  // Signatures Section
  y2 -= 45;
  drawText(page2, 'Project Guide', 40, y2, bold, 9.5);
  drawText(page2, 'Head of Department', 330, y2, bold, 9.5);
  y2 -= 22;
  drawText(page2, `Name: ${ctx.guide_name || '________________________'}`, 40, y2, regular, 8.5);
  drawText(page2, `Name: ${ctx.hod_name || '________________________'}`, 330, y2, regular, 8.5);
  y2 -= 26;
  drawText(page2, 'Signature: ______________________________', 40, y2, regular, 8.5);
  drawText(page2, 'Signature: ______________________________', 330, y2, regular, 8.5);
  y2 -= 24;
  drawText(page2, 'Date: __________________', 40, y2, regular, 8.5);
  drawText(page2, 'Date: __________________', 330, y2, regular, 8.5);

  drawText(page2, `System Generated Verified PBL Review | Verification ID: ${code} | Page 2 of 2`, 110, 42, regular, 7.5);

  const bytes = await pdf.save();
  const c = await pool.connect();
  try {
    await c.query(
      `INSERT INTO rubric_pdf_access_log_v4(evaluation_id,downloaded_by_user_id,verification_code) VALUES($1,$2,$3)`,
      [ctx.evaluation_id, u.id, code]
    );
  } finally {
    c.release();
  }

  return new NextResponse(Buffer.from(bytes), {
    headers: {
      'Content-Type': 'application/pdf',
      'Content-Disposition': `attachment; filename="${clean(ctx.team_code)}_${clean(ctx.review_name).replace(/\s+/g, '_')}_Verified_Rubric.pdf"`
    }
  });
}
