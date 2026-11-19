import Link from 'next/link';
import { getSession } from '@/lib/auth';
import { redirect } from 'next/navigation';

export default async function Dashboard() {
  const s = await getSession();
  if (!s) redirect('/login');
  if (s.mustChangePassword) redirect('/account/change-password');

  const menus: Array<[string, string, string]> = [];

  if (s.roles.includes('HOD')) {
    menus.push(
      ['HoD Administration', '/hod/users', 'Users and password recovery'],
      ['PBL Coordinators', '/hod/pbl-coordinators', 'Assign one coordinator per semester'],
      ['Review Submissions', '/coordinator/submissions', 'Track team review file submissions and pending teams'],
      ['Master CSV Imports', '/hod/imports', 'Update faculty and student masters'],
      ['Review Verification', '/hod/review-verification', 'Verify submitted PBL reviews']
    );
  }

  if (s.roles.includes('PBL_COORDINATOR')) {
    menus.push(
      ['Review Submissions & Marks', '/coordinator/submissions', 'Track team submissions, view student marks assigned by guides, and monitor grading'],
      ['Rubric Designer', '/coordinator/rubrics', 'Reviews, criteria and performance levels'],
      ['Guide Limits', '/coordinator/guide-limits', 'Semester and overall faculty capacity'],
      ['Team Management', '/coordinator/teams', 'View, create, and edit teams for the semester']
    );
  }

  if (s.roles.includes('FACULTY')) {
    menus.push(
      ['Publish Faculty Project', '/faculty/projects/new', 'You are owner and guide'],
      ['Applications Received', '/faculty/applications', 'Accept/reject team applications'],
      ['Guide Requests', '/faculty/guide-requests', 'Student-owned project guide requests'],
      ['Rubric Evaluation', '/faculty/reviews', 'Grade guided teams and submit']
    );
  }

  if (s.roles.includes('STUDENT')) {
    menus.push(
      ['Explore Projects', '/projects', 'Browse open faculty projects'],
      ['My Team', '/student/my-team', 'My team, members, project and reviews'],
      ['Review Submissions', '/student/review-submissions', 'Upload team review files and download verified rubric sheets'],
      ['Create Own Project', '/student/own-project', 'Team-owned project and guide request']
    );
  }

  menus.push(['Public Allocations', '/allocations', 'View assigned projects']);

  return (
    <section className="section">
      <div className="container">
        <h1>Welcome, {s.displayName}</h1>
        <p className="lead">Roles: {s.roles.join(' · ')}</p>
        <div className="grid">
          {menus.map(([n, h, d]) => (
            <Link className="card" href={h} key={h}>
              <h2>{n}</h2>
              <p>{d}</p>
            </Link>
          ))}
        </div>
        <form action="/api/auth/logout" method="post" style={{ marginTop: '24px' }}>
          <button className="btn secondary">Logout</button>
        </form>
      </div>
    </section>
  );
}
