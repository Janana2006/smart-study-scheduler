import { Navigate, Route, Routes } from 'react-router-dom';
import { Layout } from './components/Layout';
import { GuestRoute, ProtectedRoute } from './components/ProtectedRoute';
import CalendarPage from './pages/CalendarPage';
import DashboardPage from './pages/DashboardPage';
import ExamsPage from './pages/ExamsPage';
import ExamNewPage from './pages/ExamNewPage';
import ExamOverviewPage from './pages/ExamOverviewPage';
import ExamSettingsPage from './pages/ExamSettingsPage';
import LessonsPage from './pages/LessonsPage';
import LoginPage from './pages/LoginPage';
import RegisterPage from './pages/RegisterPage';
import SettingsPage from './pages/SettingsPage';
import AllTasksPage from './pages/AllTasksPage';
import ProjectCalendarPage from './pages/ProjectCalendarPage';
import ProjectNewPage from './pages/ProjectNewPage';
import ProjectOverviewPage from './pages/ProjectOverviewPage';
import ProjectSettingsPage from './pages/ProjectSettingsPage';
import ProjectTasksPage from './pages/ProjectTasksPage';
import ProjectsPage from './pages/ProjectsPage';
import SelfStudyPage from './pages/SelfStudyPage';
import SelfStudyPlanPage from './pages/SelfStudyPlanPage';
import StudyPlanPage from './pages/StudyPlanPage';
import TimetablePage from './pages/TimetablePage';

export default function App() {
  return (
    <Routes>
      <Route element={<GuestRoute />}>
        <Route path="/login" element={<LoginPage />} />
        <Route path="/register" element={<RegisterPage />} />
      </Route>

      <Route element={<ProtectedRoute />}>
        <Route element={<Layout />}>
          <Route path="/dashboard" element={<DashboardPage />} />
          <Route path="/exams" element={<ExamsPage />} />
          <Route path="/exams/new" element={<ExamNewPage />} />
          <Route path="/exams/:examId" element={<ExamOverviewPage />} />
          <Route path="/exams/:examId/lessons" element={<LessonsPage />} />
          <Route path="/exams/:examId/study-plan" element={<StudyPlanPage />} />
          <Route path="/exams/:examId/settings" element={<ExamSettingsPage />} />

          <Route path="/projects" element={<ProjectsPage />} />
          <Route path="/projects/new" element={<ProjectNewPage />} />
          <Route path="/projects/:projectId" element={<ProjectOverviewPage />} />
          <Route path="/projects/:projectId/tasks" element={<ProjectTasksPage />} />
          <Route path="/projects/:projectId/calendar" element={<ProjectCalendarPage />} />
          <Route path="/projects/:projectId/settings" element={<ProjectSettingsPage />} />
          <Route path="/all-tasks" element={<AllTasksPage />} />
          <Route path="/self-study" element={<SelfStudyPage />} />
          <Route path="/self-study/plans/:planId" element={<SelfStudyPlanPage />} />
          <Route path="/timetable" element={<TimetablePage />} />
          <Route path="/calendar" element={<CalendarPage />} />
          <Route path="/settings" element={<SettingsPage />} />
        </Route>
      </Route>

      <Route path="*" element={<Navigate to="/dashboard" replace />} />
    </Routes>
  );
}
