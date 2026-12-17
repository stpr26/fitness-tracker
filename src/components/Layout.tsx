import { useEffect, useState, type ReactNode } from 'react';
import { NavLink, useLocation } from 'react-router-dom';
import { LayoutDashboard, User, Target, UtensilsCrossed, Database, ScanLine, Calculator, Dumbbell, Flame, LineChart, Settings, Moon, Sun, Menu, X, Cloud, CloudOff, RefreshCw, LogOut, UserCircle2 } from 'lucide-react';
import { signOut, subscribeAuth, subscribeSync, syncNow, type AuthState, type SyncState } from '../lib/sync';

export const NAV = [
  { to: '/', label: 'لوحة التحكم', icon: LayoutDashboard },
  { to: '/food', label: 'سجل الوجبات', icon: UtensilsCrossed },
  { to: '/scanner', label: 'ماسح الملصق الغذائي', icon: ScanLine },
  { to: '/products', label: 'قاعدة بيانات المنتجات الغذائية', icon: Database },
  { to: '/calculator', label: 'حاسبة القيم الغذائية للكمية المستهلكة', icon: Calculator },
  { to: '/workouts', label: 'التمارين', icon: Dumbbell },
  { to: '/energy', label: 'الطاقة والتوازن الحراري', icon: Flame },
  { to: '/progress', label: 'التقدم والتقارير', icon: LineChart },
  { to: '/profile', label: 'الملف الشخصي والقياسات', icon: User },
  { to: '/targets', label: 'الاحتياجات اليومية', icon: Target },
  { to: '/settings', label: 'الإعدادات والنسخ الاحتياطي', icon: Settings },
];

const MOBILE = ['/', '/food', '/scanner', '/progress'];

export function useTheme() {
  const [dark, setDark] = useState(() => document.documentElement.classList.contains('dark'));
  useEffect(() => {
    document.documentElement.classList.toggle('dark', dark);
    try { localStorage.setItem('theme', dark ? 'dark' : 'light'); } catch { /* ignore */ }
  }, [dark]);
  return [dark, setDark] as const;
}

function SyncBadge() {
  const [s, setS] = useState<SyncState>({ status: 'off' });
  useEffect(() => subscribeSync(setS), []);
  const map: Record<SyncState['status'], { text: string; cls: string }> = {
    off: { text: 'تخزين محلي', cls: 'text-slate-500' },
    signedOut: { text: 'المزامنة: غير مسجَّل', cls: 'text-amber-600' },
    idle: { text: 'متزامن', cls: 'text-emerald-600' },
    syncing: { text: 'جارٍ المزامنة…', cls: 'text-sky-600' },
    error: { text: 'خطأ في المزامنة', cls: 'text-rose-600' },
  };
  const m = map[s.status];
  return (
    <button onClick={() => syncNow()} title={s.message || ''} className={`flex items-center gap-1.5 rounded-lg px-2 py-1 text-xs font-semibold hover:bg-slate-100 dark:hover:bg-slate-800 ${m.cls}`}>
      {s.status === 'syncing' ? <RefreshCw size={14} className="animate-spin" /> : s.status === 'off' ? <CloudOff size={14} /> : <Cloud size={14} />}
      {m.text}
    </button>
  );
}

function AccountBox() {
  const [a, setA] = useState<AuthState | null>(null);
  useEffect(() => subscribeAuth(setA), []);
  if (!a?.user) return null;
  return (
    <div className="flex items-center gap-2 border-t border-slate-200 px-3 py-2.5 dark:border-slate-800">
      <UserCircle2 size={20} className="shrink-0 text-slate-400" />
      <span className="min-w-0 flex-1 truncate text-xs font-semibold" dir="ltr" style={{ textAlign: 'right' }} title={a.user.email}>{a.user.email}</span>
      <button className="btn-ghost btn-sm shrink-0" onClick={() => confirm('تسجيل الخروج من هذا الحساب؟') && signOut()}><LogOut size={14} />خروج</button>
    </div>
  );
}

export function Layout({ children }: { children: ReactNode }) {
  const [dark, setDark] = useTheme();
  const [open, setOpen] = useState(false);
  const loc = useLocation();
  useEffect(() => { setOpen(false); window.scrollTo(0, 0); }, [loc.pathname]);

  const nav = (
    <nav className="flex flex-col gap-0.5 p-3">
      {NAV.map(({ to, label, icon: Icon }) => (
        <NavLink key={to} to={to} end={to === '/'} className={({ isActive }) => `flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-semibold transition ${isActive ? 'bg-brand-50 text-brand-700 dark:bg-brand-900/30 dark:text-brand-300' : 'text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800'}`}>
          <Icon size={18} className="shrink-0" />
          <span className="leading-snug">{label}</span>
        </NavLink>
      ))}
    </nav>
  );

  return (
    <div className="min-h-screen">
      {/* Desktop sidebar (on the right in RTL) */}
      <aside className="fixed inset-y-0 start-0 z-30 hidden w-72 flex-col border-e border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900 lg:flex">
        <div className="flex items-center gap-2.5 px-5 py-5">
          <img src={import.meta.env.BASE_URL + 'favicon.svg'} className="h-9 w-9" alt="" />
          <div>
            <div className="text-base font-extrabold">متتبع اللياقة والتغذية</div>
            <div className="text-xs muted">إدارة تكوين الجسم والتغذية</div>
          </div>
        </div>
        <div className="flex-1 overflow-y-auto">{nav}</div>
        <AccountBox />
        <div className="flex items-center justify-between border-t border-slate-200 p-3 dark:border-slate-800">
          <SyncBadge />
          <button className="btn-ghost !p-2" onClick={() => setDark(!dark)} aria-label="تبديل المظهر">{dark ? <Sun size={18} /> : <Moon size={18} />}</button>
        </div>
      </aside>

      {/* Mobile top bar */}
      <header className="sticky top-0 z-30 flex items-center justify-between border-b border-slate-200 bg-white/90 px-3 py-2.5 backdrop-blur dark:border-slate-800 dark:bg-slate-900/90 lg:hidden">
        <button className="btn-ghost !p-2" onClick={() => setOpen(true)} aria-label="القائمة"><Menu size={20} /></button>
        <div className="text-sm font-extrabold">متتبع اللياقة والتغذية</div>
        <div className="flex items-center">
          <SyncBadge />
          <button className="btn-ghost !p-2" onClick={() => setDark(!dark)} aria-label="تبديل المظهر">{dark ? <Sun size={18} /> : <Moon size={18} />}</button>
        </div>
      </header>

      {open && (
        <div className="fixed inset-0 z-40 bg-slate-900/50 lg:hidden" onClick={() => setOpen(false)}>
          <div className="absolute inset-y-0 start-0 w-72 overflow-y-auto bg-white shadow-xl dark:bg-slate-900" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between px-4 py-3">
              <span className="font-extrabold">القائمة</span>
              <button className="btn-ghost !p-2" onClick={() => setOpen(false)} aria-label="إغلاق"><X size={18} /></button>
            </div>
            {nav}
            <AccountBox />
          </div>
        </div>
      )}

      <main className="px-3 pb-24 pt-4 sm:px-6 lg:ms-72 lg:px-8 lg:pb-10 lg:pt-8">
        <div className="mx-auto max-w-6xl">{children}</div>
      </main>

      {/* Mobile bottom navigation */}
      <nav className="fixed inset-x-0 bottom-0 z-30 grid grid-cols-4 border-t border-slate-200 bg-white/95 backdrop-blur dark:border-slate-800 dark:bg-slate-900/95 lg:hidden">
        {NAV.filter((n) => MOBILE.includes(n.to)).map(({ to, icon: Icon }) => (
          <NavLink key={to} to={to} end={to === '/'} className={({ isActive }) => `flex flex-col items-center gap-0.5 py-2 text-[11px] font-semibold ${isActive ? 'text-brand-600 dark:text-brand-300' : 'text-slate-500'}`}>
            <Icon size={20} />
            {{ '/': 'الرئيسية', '/food': 'الوجبات', '/scanner': 'الماسح', '/progress': 'التقدم' }[to]}
          </NavLink>
        ))}
      </nav>
    </div>
  );
}
