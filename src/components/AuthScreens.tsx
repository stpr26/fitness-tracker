import { useState, type FormEvent, type ReactNode } from 'react';
import { LogIn, UserPlus, KeyRound, Mail, Eye, EyeOff, Loader2 } from 'lucide-react';
import { sendPasswordReset, signIn, signUp, updatePassword } from '../lib/sync';
import { Note } from './ui';

function Shell({ children }: { children: ReactNode }) {
  return (
    <div className="flex min-h-screen items-center justify-center bg-slate-50 px-4 py-10 dark:bg-slate-950">
      <div className="w-full max-w-md">
        <div className="mb-6 flex flex-col items-center text-center">
          <img src={import.meta.env.BASE_URL + 'favicon.svg'} alt="" className="mb-3 h-14 w-14" />
          <h1 className="text-2xl font-extrabold text-slate-900 dark:text-white">متتبع اللياقة والتغذية</h1>
          <p className="mt-1 text-sm muted">إدارة تكوين الجسم والتغذية والتمارين</p>
        </div>
        <div className="card">{children}</div>
      </div>
    </div>
  );
}

function PasswordInput({ value, onChange, autoComplete, placeholder }: { value: string; onChange: (v: string) => void; autoComplete: string; placeholder?: string }) {
  const [show, setShow] = useState(false);
  return (
    <div className="relative">
      <input className="input pr-10 text-left" dir="ltr" type={show ? 'text' : 'password'} value={value} onChange={(e) => onChange(e.target.value)} autoComplete={autoComplete} placeholder={placeholder} required />
      <button type="button" className="absolute inset-y-0 right-2 flex items-center px-1 text-slate-400 hover:text-slate-600" onClick={() => setShow(!show)} aria-label={show ? 'إخفاء كلمة المرور' : 'إظهار كلمة المرور'}>
        {show ? <EyeOff size={16} /> : <Eye size={16} />}
      </button>
    </div>
  );
}

type Mode = 'signin' | 'signup' | 'reset';

export function LoginScreen() {
  const [mode, setMode] = useState<Mode>('signin');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [password2, setPassword2] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);

  const go = (m: Mode) => { setMode(m); setError(null); setInfo(null); setPassword(''); setPassword2(''); };

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null); setInfo(null);
    if (!/^\S+@\S+\.\S+$/.test(email.trim())) return setError('أدخل بريدًا إلكترونيًا صحيحًا.');
    if (mode === 'signup') {
      if (password.length < 8) return setError('كلمة المرور يجب أن تكون 8 أحرف على الأقل.');
      if (password !== password2) return setError('كلمتا المرور غير متطابقتين.');
    }
    setBusy(true);
    try {
      if (mode === 'signin') await signIn(email, password);
      else if (mode === 'signup') {
        const needsConfirm = await signUp(email, password);
        if (needsConfirm) { setInfo(`أُرسل رابط تأكيد إلى ${email.trim()}. افتح الرابط من هذا الجهاز والمتصفح نفسه، ثم سجّل الدخول. إن لم تجد الرسالة فافحص مجلد الرسائل غير المرغوب فيها.`); go2signin(); }
      } else {
        await sendPasswordReset(email);
        setInfo('إن كان هذا البريد مسجلًا، فقد أُرسل إليه رابط لتعيين كلمة مرور جديدة. افتح الرابط من هذا الجهاز والمتصفح نفسه.');
      }
    } catch (err: any) {
      setError(err?.message || String(err));
    } finally { setBusy(false); }
  };
  const go2signin = () => { setMode('signin'); setPassword(''); setPassword2(''); };

  return (
    <Shell>
      {mode !== 'reset' && (
        <div className="mb-5 grid grid-cols-2 gap-1 rounded-xl bg-slate-100 p-1 dark:bg-slate-800">
          <button type="button" onClick={() => go('signin')} className={`rounded-lg py-2 text-sm font-bold transition ${mode === 'signin' ? 'bg-white text-brand-700 shadow-sm dark:bg-slate-900 dark:text-brand-300' : 'text-slate-600 dark:text-slate-300'}`}>تسجيل الدخول</button>
          <button type="button" onClick={() => go('signup')} className={`rounded-lg py-2 text-sm font-bold transition ${mode === 'signup' ? 'bg-white text-brand-700 shadow-sm dark:bg-slate-900 dark:text-brand-300' : 'text-slate-600 dark:text-slate-300'}`}>حساب جديد</button>
        </div>
      )}
      {mode === 'reset' && <h2 className="mb-1 text-lg font-bold">استعادة كلمة المرور</h2>}
      {mode === 'reset' && <p className="mb-4 text-sm muted">أدخل بريدك الإلكتروني وسنرسل إليك رابطًا لتعيين كلمة مرور جديدة.</p>}

      <form onSubmit={submit} className="space-y-3" noValidate>
        <label className="block">
          <span className="label">البريد الإلكتروني</span>
          <div className="relative">
            <Mail size={16} className="pointer-events-none absolute inset-y-0 right-3 my-auto text-slate-400" />
            <input className="input pr-9 text-left" dir="ltr" type="email" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" placeholder="name@example.com" required autoFocus />
          </div>
        </label>
        {mode !== 'reset' && (
          <label className="block">
            <span className="label">كلمة المرور</span>
            <PasswordInput value={password} onChange={setPassword} autoComplete={mode === 'signup' ? 'new-password' : 'current-password'} />
            {mode === 'signup' && <span className="mt-1 block text-xs muted">8 أحرف على الأقل.</span>}
          </label>
        )}
        {mode === 'signup' && (
          <label className="block">
            <span className="label">تأكيد كلمة المرور</span>
            <PasswordInput value={password2} onChange={setPassword2} autoComplete="new-password" />
          </label>
        )}

        {error && <div role="alert" className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-sm text-rose-800 dark:border-rose-900 dark:bg-rose-950/40 dark:text-rose-200">{error}</div>}
        {info && <Note>{info}</Note>}

        <button className="btn-primary w-full !py-2.5" disabled={busy}>
          {busy ? <Loader2 size={16} className="animate-spin" /> : mode === 'signin' ? <LogIn size={16} /> : mode === 'signup' ? <UserPlus size={16} /> : <KeyRound size={16} />}
          {mode === 'signin' ? 'دخول' : mode === 'signup' ? 'إنشاء الحساب' : 'إرسال رابط الاستعادة'}
        </button>
      </form>

      <div className="mt-4 text-center text-sm">
        {mode === 'signin' && <button type="button" className="font-semibold text-brand-700 hover:underline dark:text-brand-300" onClick={() => go('reset')}>نسيت كلمة المرور؟</button>}
        {mode === 'reset' && <button type="button" className="font-semibold text-brand-700 hover:underline dark:text-brand-300" onClick={() => go('signin')}>العودة إلى تسجيل الدخول</button>}
      </div>
      <p className="mt-5 border-t border-slate-100 pt-4 text-center text-xs leading-relaxed muted dark:border-slate-800">
        لكل مستخدم حسابه وبياناته الخاصة، ولا يستطيع أحد غيره رؤيتها. سجّل الدخول بالحساب نفسه على أي جهاز لتظهر بياناتك عليه.
      </p>
    </Shell>
  );
}

export function NewPasswordScreen() {
  const [password, setPassword] = useState('');
  const [password2, setPassword2] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    if (password.length < 8) return setError('كلمة المرور يجب أن تكون 8 أحرف على الأقل.');
    if (password !== password2) return setError('كلمتا المرور غير متطابقتين.');
    setBusy(true);
    try { await updatePassword(password); } catch (err: any) { setError(err?.message || String(err)); } finally { setBusy(false); }
  };
  return (
    <Shell>
      <h2 className="mb-1 text-lg font-bold">تعيين كلمة مرور جديدة</h2>
      <p className="mb-4 text-sm muted">اختر كلمة مرور جديدة لحسابك.</p>
      <form onSubmit={submit} className="space-y-3" noValidate>
        <label className="block"><span className="label">كلمة المرور الجديدة</span><PasswordInput value={password} onChange={setPassword} autoComplete="new-password" /></label>
        <label className="block"><span className="label">تأكيد كلمة المرور</span><PasswordInput value={password2} onChange={setPassword2} autoComplete="new-password" /></label>
        {error && <div role="alert" className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-sm text-rose-800 dark:border-rose-900 dark:bg-rose-950/40 dark:text-rose-200">{error}</div>}
        <button className="btn-primary w-full !py-2.5" disabled={busy}>{busy ? <Loader2 size={16} className="animate-spin" /> : <KeyRound size={16} />}حفظ كلمة المرور</button>
      </form>
    </Shell>
  );
}

export function LoadingScreen() {
  return (
    <div className="flex min-h-screen items-center justify-center bg-slate-50 dark:bg-slate-950">
      <Loader2 className="animate-spin text-brand-600" size={28} aria-label="جارٍ التحميل" />
    </div>
  );
}
