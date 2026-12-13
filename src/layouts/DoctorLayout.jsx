import { Outlet, Link, NavLink, useNavigate } from 'react-router-dom';
import { CalendarClock, ClipboardList, ExternalLink, LogOut, Stethoscope } from 'lucide-react';
import { useAuth } from '../context/authState';

export default function DoctorLayout() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 flex antialiased">
      <aside className="fixed left-0 top-0 h-full w-64 bg-white border-r border-slate-200 z-50 flex flex-col justify-between">
        <div className="flex flex-col">
          <div className="h-16 px-6 flex items-center gap-3 border-b border-slate-100">
            <img src="/logo.png" alt="" className="h-10 w-8 object-contain" />
            <div>
              <span className="block font-extrabold text-slate-900 tracking-tight text-sm">shusthoBazaar</span>
              <span className="block text-[10px] text-teal-700 font-semibold">Doctor Telehealth Console</span>
            </div>
          </div>

          <div className="px-3 py-4">
            <p className="px-3 mb-2 text-[10px] font-bold text-slate-400 uppercase tracking-wider">Doctor Workspace</p>
            <nav className="flex flex-col gap-1 text-sm font-medium">
              <NavLink
                to="/doctor/dashboard"
                className={({ isActive }) =>
                  `flex items-center gap-3 px-3.5 py-2.5 rounded-lg transition-colors ${isActive ? 'bg-teal-50 text-teal-800 font-semibold' : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'}`
                }
              >
                <Stethoscope className="w-5 h-5" /> Profile & BMDC Status
              </NavLink>
              <NavLink
                to="/doctor/availability"
                className={({ isActive }) =>
                  `flex items-center gap-3 px-3.5 py-2.5 rounded-lg transition-colors ${isActive ? 'bg-teal-50 text-teal-800 font-semibold' : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'}`
                }
              >
                <CalendarClock className="w-5 h-5" /> Availability & After-Hours
              </NavLink>
              <NavLink
                to="/doctor/appointments"
                className={({ isActive }) =>
                  `flex items-center gap-3 px-3.5 py-2.5 rounded-lg transition-colors ${isActive ? 'bg-teal-50 text-teal-800 font-semibold' : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'}`
                }
              >
                <ClipboardList className="w-5 h-5" /> Appointments & Consults
              </NavLink>
            </nav>
          </div>
        </div>

        <div className="p-4 border-t border-slate-100 bg-slate-50/50">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-full bg-teal-100 text-teal-800 flex items-center justify-center font-bold text-xs">
              DR
            </div>
            <div className="flex-1 min-w-0">
              <p className="text-xs font-bold text-slate-900 truncate">{user?.name}</p>
              <p className="text-[10px] text-slate-500 truncate">{user?.email}</p>
            </div>
            <button
              type="button"
              onClick={() => {
                logout();
                navigate('/login', { replace: true });
              }}
              title="Sign out"
              className="text-slate-400 transition-colors hover:text-slate-700"
            >
              <LogOut className="w-4 h-4" />
            </button>
          </div>
        </div>
      </aside>

      <div className="pl-64 flex-1 flex flex-col min-h-screen">
        <header className="sticky top-0 left-64 right-0 h-16 bg-white/90 backdrop-blur-md border-b border-slate-200 z-40 px-8 flex items-center justify-between">
          <div className="flex items-center gap-2 text-xs text-slate-600 font-medium">
            <span className="h-2 w-2 rounded-full bg-teal-600"></span>
            <span>Telehealth Portal:</span>
            <strong className="text-slate-900">{user?.name}</strong>
          </div>
          <Link to="/doctors" className="text-xs font-semibold text-teal-700 hover:underline flex items-center gap-1">
            <ExternalLink className="w-3.5 h-3.5" /> Public Doctor Directory
          </Link>
        </header>

        <main className="flex-1 p-8">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
