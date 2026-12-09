import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../hooks/useAuth';
import { useAutoMissSweep } from '../hooks/useAutoMissSweep';
import { NavbarClock } from './clock/NavbarClock';

export function Layout() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  useAutoMissSweep(Boolean(user)); // work not completed 10 minutes after it ended is missed and moved automatically
  const { pathname } = useLocation();
  const examsActive = pathname.startsWith('/exams');
  const tabClass = (active: boolean) =>
    `whitespace-nowrap border-b-2 px-4 py-2 text-sm font-medium ${
      active ? 'border-blue-600 text-blue-700' : 'border-transparent text-slate-500 hover:text-slate-800'
    }`;

  async function handleLogout() {
    await logout();
    navigate('/login', { replace: true });
  }

  return (
    <div className="min-h-screen">
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-4 py-3">
          <Link to="/dashboard" className="text-xl font-bold text-blue-700">
            ExamTrack
          </Link>
          <div className="flex items-center gap-4 text-sm">
            {!pathname.startsWith('/dashboard') && <NavbarClock user={user} />}
            <span className="hidden text-slate-600 sm:inline">{user?.name}</span>
            <button onClick={handleLogout} className="rounded-lg border border-slate-300 px-3 py-1.5 font-medium text-slate-700 hover:bg-slate-50">
              Log out
            </button>
          </div>
        </div>
        <nav className="mx-auto flex max-w-6xl gap-1 overflow-x-auto px-4" aria-label="Main sections">
          <NavLink to="/dashboard" className={({ isActive }) => tabClass(isActive)}>
            Dashboard
          </NavLink>
          <NavLink to="/exams" className={() => tabClass(examsActive)}>
            Exams
          </NavLink>
          <NavLink to="/projects" className={({ isActive }) => tabClass(isActive)}>
            Projects
          </NavLink>
          <NavLink to="/self-study" className={({ isActive }) => tabClass(isActive)}>
            Self Study
          </NavLink>
          <NavLink to="/timetable" className={({ isActive }) => tabClass(isActive)}>
            Timetable
          </NavLink>
          <NavLink to="/calendar" className={({ isActive }) => tabClass(isActive)}>
            Calendar
          </NavLink>
          <NavLink to="/all-tasks" className={({ isActive }) => tabClass(isActive)}>
            All Tasks
          </NavLink>
          <NavLink to="/settings" className={({ isActive }) => tabClass(isActive)}>
            Settings
          </NavLink>
        </nav>
      </header>
      <main className="mx-auto max-w-6xl px-4 py-6">
        <Outlet />
      </main>
    </div>
  );
}
