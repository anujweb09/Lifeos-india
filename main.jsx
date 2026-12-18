import React, { useEffect, useMemo, useState } from 'react';
import { createRoot } from 'react-dom/client';
import {
  onAuthStateChanged, createUserWithEmailAndPassword, signInWithEmailAndPassword,
  signInWithPopup, sendPasswordResetEmail, updateProfile, signOut
} from 'firebase/auth';
import {
  doc, setDoc, getDoc, collection, addDoc, onSnapshot, query, orderBy,
  updateDoc, deleteDoc, serverTimestamp
} from 'firebase/firestore';
import {
  Activity, ArrowDownRight, ArrowUpRight, Bell, CalendarDays, Check, CheckCircle2,
  ChevronDown, CircleHelp, Clock3, FileText, Home, IndianRupee, LayoutDashboard,
  ListTodo, LockKeyhole, LogOut, Mail, Menu, Moon, Plus, Search, Settings,
  ShieldCheck, Sparkles, StickyNote, Target, Wallet, X, Eye, EyeOff, Trash2,
  Chrome, Heart, CircleUserRound
} from 'lucide-react';
import { auth, db, firebaseConfigured, googleProvider } from './firebase';
import './style.css';

const money = n => new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 0 }).format(Number(n || 0));
const dateLabel = value => value?.toDate ? value.toDate().toLocaleDateString('en-IN', { day: 'numeric', month: 'short' }) : value ? new Date(value).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' }) : 'Today';

function App() {
  const [user, setUser] = useState(null);
  const [authLoading, setAuthLoading] = useState(true);
  const [page, setPage] = useState('Overview');
  const [mobileNav, setMobileNav] = useState(false);
  const [authMode, setAuthMode] = useState('login');
  const [authError, setAuthError] = useState('');
  const [authBusy, setAuthBusy] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [profile, setProfile] = useState({});
  const [tasks, setTasks] = useState([]);
  const [expenses, setExpenses] = useState([]);
  const [notes, setNotes] = useState([]);
  const [reminders, setReminders] = useState([]);
  const [modal, setModal] = useState('');
  const [toast, setToast] = useState('');
  const [searchText, setSearchText] = useState('');
  const [form, setForm] = useState({ title: '', amount: '', category: 'Other', date: '', details: '' });

  useEffect(() => {
    if (!auth) { setAuthLoading(false); return; }
    return onAuthStateChanged(auth, async current => {
      setUser(current);
      setAuthLoading(false);
      if (current && db) {
        const ref = doc(db, 'users', current.uid);
        const snap = await getDoc(ref);
        if (!snap.exists()) await setDoc(ref, { name: current.displayName || '', email: current.email || '', createdAt: serverTimestamp() }, { merge: true });
        else setProfile(snap.data());
      }
    });
  }, []);

  useEffect(() => {
    if (!user || !db) return;
    const base = `users/${user.uid}`;
    const unsubs = [
      onSnapshot(query(collection(db, `${base}/tasks`), orderBy('createdAt', 'desc')), s => setTasks(s.docs.map(d => ({ id: d.id, ...d.data() })))),
      onSnapshot(query(collection(db, `${base}/expenses`), orderBy('createdAt', 'desc')), s => setExpenses(s.docs.map(d => ({ id: d.id, ...d.data() })))),
      onSnapshot(query(collection(db, `${base}/notes`), orderBy('createdAt', 'desc')), s => setNotes(s.docs.map(d => ({ id: d.id, ...d.data() })))),
      onSnapshot(query(collection(db, `${base}/reminders`), orderBy('createdAt', 'desc')), s => setReminders(s.docs.map(d => ({ id: d.id, ...d.data() }))))
    ];
    return () => unsubs.forEach(fn => fn());
  }, [user]);

  useEffect(() => {
    if (!toast) return;
    const id = setTimeout(() => setToast(''), 2600);
    return () => clearTimeout(id);
  }, [toast]);

  const totals = useMemo(() => ({
    spent: expenses.reduce((sum, e) => sum + Number(e.amount || 0), 0),
    completed: tasks.filter(t => t.done).length,
    pending: tasks.filter(t => !t.done).length,
  }), [expenses, tasks]);

  const handleAuth = async e => {
    e.preventDefault(); setAuthError(''); setAuthBusy(true);
    const data = new FormData(e.currentTarget);
    const email = String(data.get('email') || '').trim();
    const password = String(data.get('password') || '');
    try {
      if (authMode === 'signup') {
        const name = String(data.get('name') || '').trim();
        if (password.length < 8) throw new Error('Password must be at least 8 characters.');
        const result = await createUserWithEmailAndPassword(auth, email, password);
        if (name) await updateProfile(result.user, { displayName: name });
        await setDoc(doc(db, 'users', result.user.uid), { name, email, createdAt: serverTimestamp() }, { merge: true });
      } else if (authMode === 'reset') {
        await sendPasswordResetEmail(auth, email);
        setToast('Password reset link sent to your email.'); setAuthMode('login');
      } else await signInWithEmailAndPassword(auth, email, password);
    } catch (err) { setAuthError(authMessage(err)); }
    finally { setAuthBusy(false); }
  };
  const googleLogin = async () => { setAuthError(''); setAuthBusy(true); try { const r = await signInWithPopup(auth, googleProvider); await setDoc(doc(db, 'users', r.user.uid), { name: r.user.displayName || '', email: r.user.email || '', createdAt: serverTimestamp() }, { merge: true }); } catch (e) { setAuthError(authMessage(e)); } finally { setAuthBusy(false); } };
  const authMessage = e => ({ 'auth/invalid-credential': 'Email or password is incorrect.', 'auth/email-already-in-use': 'This email is already registered. Try logging in.', 'auth/weak-password': 'Choose a stronger password (at least 8 characters).', 'auth/invalid-email': 'Please enter a valid email address.', 'auth/popup-closed-by-user': 'Google sign-in was closed. Try again.', 'auth/too-many-requests': 'Too many attempts. Please wait and try again.' }[e.code] || e.message || 'Something went wrong. Please try again.');

  const addItem = async e => {
    e.preventDefault();
    const collectionName = modal;
    const payload = { title: form.title.trim(), createdAt: serverTimestamp() };
    if (!payload.title) return;
    if (collectionName === 'expenses') Object.assign(payload, { amount: Number(form.amount), category: form.category, date: form.date || new Date().toISOString().slice(0, 10) });
    if (collectionName === 'tasks') Object.assign(payload, { done: false, priority: form.category || 'Normal', dueDate: form.date || '' });
    if (collectionName === 'notes') Object.assign(payload, { details: form.details || '' });
    if (collectionName === 'reminders') Object.assign(payload, { details: form.details || '', date: form.date || '' });
    try { await addDoc(collection(db, `users/${user.uid}/${collectionName}`), payload); setModal(''); setForm({ title: '', amount: '', category: 'Other', date: '', details: '' }); setToast('Saved successfully.'); }
    catch { setToast('Could not save. Check your connection and Firestore rules.'); }
  };
  const toggleTask = async task => { try { await updateDoc(doc(db, `users/${user.uid}/tasks/${task.id}`), { done: !task.done }); } catch { setToast('Could not update task.'); } };
  const removeItem = async (kind, id) => { try { await deleteDoc(doc(db, `users/${user.uid}/${kind}/${id}`)); setToast('Item deleted.'); } catch { setToast('Could not delete item.'); } };

  if (authLoading) return <div className="loading-screen"><div className="brand-mark"><Sparkles size={22}/></div><span>Preparing your space…</span></div>;
  if (!firebaseConfigured) return <SetupScreen/>;
  if (!user) return <AuthScreen mode={authMode} setMode={setAuthMode} onSubmit={handleAuth} onGoogle={googleLogin} error={authError} busy={authBusy} showPassword={showPassword} setShowPassword={setShowPassword}/>;

  const nav = [
    { label: 'Overview', icon: LayoutDashboard }, { label: 'My tasks', icon: ListTodo },
    { label: 'Expenses', icon: Wallet }, { label: 'Notes', icon: StickyNote }, { label: 'Reminders', icon: Bell }, { label: 'Documents', icon: FileText }
  ];
  const firstName = (user.displayName || user.email?.split('@')[0] || 'there').split(' ')[0];
  const visibleTasks = tasks.filter(t => t.title?.toLowerCase().includes(searchText.toLowerCase()));

  return <div className="app-shell">
    <aside className={`sidebar ${mobileNav ? 'open' : ''}`}>
      <div className="brand"><div className="brand-mark"><Sparkles size={19}/></div><div><b>LifeOS <span>India</span></b><small>YOUR PERSONAL SPACE</small></div><button className="icon-btn mobile-close" onClick={() => setMobileNav(false)}><X size={18}/></button></div>
      <div className="workspace-label">WORKSPACE</div>
      <nav>{nav.map(item => <button key={item.label} className={`nav-link ${page === item.label ? 'active' : ''}`} onClick={() => { setPage(item.label); setMobileNav(false); }}><item.icon size={18}/><span>{item.label}</span>{item.label === 'My tasks' && tasks.filter(t => !t.done).length > 0 && <em>{tasks.filter(t => !t.done).length}</em>}</button>)}</nav>
      <div className="sidebar-bottom"><div className="tip-card"><div className="tip-icon"><Heart size={16}/></div><b>A little progress<br/>adds up.</b><p>Make today count, one step at a time.</p></div><button className="nav-link" onClick={() => setPage('Settings')}><Settings size={18}/>Settings</button><div className="user-mini"><div className="avatar">{firstName.slice(0,1).toUpperCase()}</div><div className="user-mini-text"><b>{user.displayName || 'My account'}</b><small>{user.email}</small></div><button className="icon-btn" title="Log out" onClick={() => signOut(auth)}><LogOut size={17}/></button></div></div>
    </aside>
    {mobileNav && <div className="scrim" onClick={() => setMobileNav(false)}/>}
    <main className="main-area">
      <header className="topbar"><button className="icon-btn menu-toggle" onClick={() => setMobileNav(true)}><Menu size={20}/></button><div className="breadcrumb">Workspace <span>/</span> <b>{page}</b></div><div className="top-actions"><div className="searchbox"><Search size={16}/><input placeholder="Search tasks…" value={searchText} onChange={e => setSearchText(e.target.value)}/><kbd>⌘ K</kbd></div><button className="icon-btn notification" onClick={() => setPage('Reminders')}><Bell size={18}/>{reminders.length > 0 && <i/>}</button><div className="top-avatar">{firstName.slice(0,1).toUpperCase()}</div></div></header>
      <div className="content-wrap">
        {page === 'Overview' && <>
          <div className="welcome-row"><div><div className="eyebrow"><span className="live-dot"/> YOUR DAY, YOUR WAY</div><h1>Good day, {firstName}<span className="pink">.</span></h1><p className="muted">A calmer way to keep everything in your life in sync.</p></div><div className="date-chip"><CalendarDays size={16}/>{new Date().toLocaleDateString('en-IN',{weekday:'short',day:'numeric',month:'short',year:'numeric'})}</div></div>
          <section className="hero-card"><div className="hero-orb orb-one"/><div className="hero-orb orb-two"/><div className="hero-copy"><span className="hero-tag"><Sparkles size={13}/> YOUR PERSONAL COMMAND CENTRE</span><h2>Make room for<br/><span>what matters.</span></h2><p>Plan with intention. Stay on top of the little things. Find your flow.</p><button className="primary-btn" onClick={() => setPage('My tasks')}>View my tasks <ArrowUpRight size={16}/></button></div><div className="hero-art"><div className="art-ring ring-a"/><div className="art-ring ring-b"/><div className="art-core"><Sparkles size={34}/></div><div className="float-card float-top"><CheckCircle2 size={15}/> One step at a time</div><div className="float-card float-bottom"><Target size={15}/> Focus on today</div></div></section>
          <div className="section-heading"><div><h3>Your overview</h3><p>A quick look at how things are going.</p></div><span className="subtle-label">LIVE SUMMARY</span></div>
          <div className="stats-grid"><Stat icon={ListTodo} label="Pending tasks" value={totals.pending} hint={`${totals.completed} completed`} tone="pink"/><Stat icon={Wallet} label="Total expenses" value={money(totals.spent)} hint="Across your entries" tone="purple"/><Stat icon={Bell} label="Reminders" value={reminders.length} hint="Things to remember" tone="gold"/><Stat icon={StickyNote} label="Your notes" value={notes.length} hint="Ideas in one place" tone="green"/></div>
          <div className="dashboard-grid"><section className="panel task-panel"><div className="panel-head"><div><h3>Tasks to focus on</h3><p>Small steps make big days.</p></div><button className="text-btn" onClick={() => setPage('My tasks')}>See all <ArrowUpRight size={14}/></button></div>{tasks.length === 0 ? <Empty icon={ListTodo} title="Nothing on your list yet" text="Add your first task and make a start." action="Add a task" onClick={() => openModal(setModal,setForm,'tasks')}/> : tasks.slice(0,5).map(t => <TaskRow key={t.id} task={t} onToggle={toggleTask} onDelete={() => removeItem('tasks',t.id)}/>)}</section><section className="panel side-panel"><div className="panel-head"><div><h3>Quick actions</h3><p>Capture it before you forget.</p></div><div className="sparkle-small"><Sparkles size={15}/></div></div><QuickAction icon={ListTodo} title="Add a task" desc="Plan your next step" onClick={() => openModal(setModal,setForm,'tasks')}/><QuickAction icon={Wallet} title="Log an expense" desc="Keep track of spending" onClick={() => openModal(setModal,setForm,'expenses')}/><QuickAction icon={StickyNote} title="Write a note" desc="Save a thought or idea" onClick={() => openModal(setModal,setForm,'notes')}/><QuickAction icon={Bell} title="Set a reminder" desc="Remember what matters" onClick={() => openModal(setModal,setForm,'reminders')}/></section></div>
        </>}
        {page === 'My tasks' && <PageHeader title="My tasks" subtitle="Turn your plans into progress." action="Add a task" onAction={() => openModal(setModal,setForm,'tasks')}/>} 
        {page === 'My tasks' && <section className="panel list-panel">{visibleTasks.length ? visibleTasks.map(t => <TaskRow key={t.id} task={t} onToggle={toggleTask} onDelete={() => removeItem('tasks',t.id)}/>) : <Empty icon={ListTodo} title="Your task list is clear" text="Add a task to give your day a little direction." action="Create a task" onClick={() => openModal(setModal,setForm,'tasks')}/>}</section>}
        {page === 'Expenses' && <><PageHeader title="Expenses" subtitle="A simple view of where your money goes." action="Add expense" onAction={() => openModal(setModal,setForm,'expenses')}/><div className="expense-total"><span>TOTAL TRACKED</span><b>{money(totals.spent)}</b><small>All recorded expenses</small></div><section className="panel list-panel">{expenses.length ? expenses.map(x => <div className="expense-row" key={x.id}><div className="row-icon"><IndianRupee size={17}/></div><div className="row-main"><b>{x.title}</b><small>{x.category} · {dateLabel(x.date)}</small></div><strong>{money(x.amount)}</strong><button className="icon-btn danger" onClick={() => removeItem('expenses',x.id)}><Trash2 size={16}/></button></div>) : <Empty icon={Wallet} title="No expenses added" text="Start logging expenses to understand your spending." action="Add expense" onClick={() => openModal(setModal,setForm,'expenses')}/>}</section></>}
        {page === 'Notes' && <><PageHeader title="Notes" subtitle="Keep your ideas, thoughts and little details close." action="New note" onAction={() => openModal(setModal,setForm,'notes')}/><div className="notes-grid">{notes.length ? notes.map(n => <article className="note-card" key={n.id}><div className="note-top"><StickyNote size={17}/><button className="icon-btn danger" onClick={() => removeItem('notes',n.id)}><Trash2 size={15}/></button></div><h3>{n.title}</h3><p>{n.details}</p><small>{dateLabel(n.createdAt)}</small></article>) : <div className="panel full-empty"><Empty icon={StickyNote} title="A space for your thoughts" text="Create your first note and keep an idea safe." action="Write a note" onClick={() => openModal(setModal,setForm,'notes')}/></div>}</div></>}
        {page === 'Reminders' && <><PageHeader title="Reminders" subtitle="A gentle nudge for the things that matter." action="Add reminder" onAction={() => openModal(setModal,setForm,'reminders')}/><section className="panel list-panel">{reminders.length ? reminders.map(r => <div className="expense-row" key={r.id}><div className="row-icon pink-icon"><Bell size={17}/></div><div className="row-main"><b>{r.title}</b><small>{r.details || 'Personal reminder'} · {dateLabel(r.date)}</small></div><button className="icon-btn danger" onClick={() => removeItem('reminders',r.id)}><Trash2 size={16}/></button></div>) : <Empty icon={Bell} title="No reminders yet" text="Set a reminder so important things don't slip by." action="Set a reminder" onClick={() => openModal(setModal,setForm,'reminders')}/>}</section></>}
        {page === 'Documents' && <><PageHeader title="Documents" subtitle="Keep a tidy index of important document details."/><div className="panel document-info"><div className="doc-icon"><ShieldCheck size={25}/></div><div><h3>Your private document space</h3><p>For this first version, keep document names, renewal dates and reference notes here. File uploads will be added after Firebase Storage is configured.</p><span className="safe-label"><LockKeyhole size={13}/> Private to your account</span></div></div><button className="primary-btn" onClick={() => {setForm({title:'',amount:'',category:'Document',date:'',details:''});setModal('notes');}}>Add a document note <Plus size={16}/></button></>}
        {page === 'Settings' && <><PageHeader title="Settings" subtitle="Your account and personal space."/><section className="panel settings-panel"><div className="settings-user"><div className="avatar large">{firstName.slice(0,1).toUpperCase()}</div><div><h3>{user.displayName || 'LifeOS member'}</h3><p>{user.email}</p></div></div><div className="setting-line"><div><b>Sign-in provider</b><small>{user.providerData.map(p => p.providerId === 'google.com' ? 'Google' : 'Email and password').join(', ')}</small></div><ShieldCheck size={19}/></div><div className="setting-line"><div><b>Account security</b><small>Your data is scoped to your signed-in account.</small></div><LockKeyhole size={19}/></div><button className="secondary-btn logout-btn" onClick={() => signOut(auth)}><LogOut size={16}/> Sign out</button></section></>}
      </div>
      <footer className="footer"><span>© {new Date().getFullYear()} LifeOS India</span><span>Made for a little more clarity <Heart size={12}/></span></footer>
    </main>
    {modal && <Modal kind={modal} form={form} setForm={setForm} onClose={() => setModal('')} onSubmit={addItem}/>}
    {toast && <div className="toast"><CheckCircle2 size={17}/>{toast}</div>}
  </div>;
}

function openModal(setModal,setForm,kind) { setForm({ title: '', amount: '', category: kind === 'tasks' ? 'Normal' : 'Other', date: '', details: '' }); setModal(kind); }
function Stat({icon:Icon,label,value,hint,tone}) { return <div className="stat-card"><div className={`stat-icon ${tone}`}><Icon size={18}/></div><span>{label}</span><b>{value}</b><small>{hint}</small></div>; }
function PageHeader({title,subtitle,action,onAction}) { return <div className="page-header"><div><div className="eyebrow">LIFEOS WORKSPACE</div><h1>{title}</h1><p>{subtitle}</p></div>{action && <button className="primary-btn" onClick={onAction}><Plus size={16}/>{action}</button>}</div>; }
function Empty({icon:Icon,title,text,action,onClick}) { return <div className="empty-state"><div className="empty-icon"><Icon size={22}/></div><b>{title}</b><p>{text}</p>{action && <button className="text-btn" onClick={onClick}>{action} <ArrowUpRight size={14}/></button>}</div>; }
function TaskRow({task,onToggle,onDelete}) { return <div className={`task-row ${task.done ? 'is-done' : ''}`}><button className={`task-check ${task.done ? 'checked' : ''}`} onClick={() => onToggle(task)}>{task.done && <Check size={13}/>}</button><div className="row-main"><b>{task.title}</b><small>{task.dueDate ? `Due ${dateLabel(task.dueDate)}` : 'Personal task'} · {task.priority || 'Normal'} priority</small></div><button className="icon-btn danger" onClick={onDelete}><Trash2 size={15}/></button></div>; }
function QuickAction({icon:Icon,title,desc,onClick}) { return <button className="quick-action" onClick={onClick}><div className="quick-icon"><Icon size={17}/></div><div><b>{title}</b><small>{desc}</small></div><Plus size={16} className="quick-plus"/></button>; }
function Modal({kind,form,setForm,onClose,onSubmit}) { const title = {tasks:'Add a task',expenses:'Log an expense',notes:'Write a note',reminders:'Set a reminder'}[kind]; return <div className="modal-backdrop" onMouseDown={e => e.target === e.currentTarget && onClose()}><form className="modal" onSubmit={onSubmit}><div className="modal-head"><div><span className="eyebrow">LIFEOS INDIA</span><h2>{title}</h2></div><button type="button" className="icon-btn" onClick={onClose}><X size={19}/></button></div><label>Title<input autoFocus required value={form.title} onChange={e => setForm({...form,title:e.target.value})} placeholder={kind === 'expenses' ? 'e.g. Groceries' : 'Give it a name'}/></label>{kind === 'expenses' && <><label>Amount (₹)<input type="number" min="0" step="1" required value={form.amount} onChange={e => setForm({...form,amount:e.target.value})} placeholder="0"/></label><label>Category<select value={form.category} onChange={e => setForm({...form,category:e.target.value})}><option>Other</option><option>Food</option><option>Travel</option><option>Shopping</option><option>Education</option><option>Bills</option><option>Health</option></select></label></>}{kind === 'tasks' && <label>Priority<select value={form.category} onChange={e => setForm({...form,category:e.target.value})}><option>Normal</option><option>High</option><option>Low</option></select></label>}{(kind === 'tasks' || kind === 'reminders' || kind === 'expenses') && <label>{kind === 'expenses' ? 'Date' : 'Due date'}<input type="date" value={form.date} onChange={e => setForm({...form,date:e.target.value})}/></label>}{(kind === 'notes' || kind === 'reminders') && <label>{kind === 'notes' ? 'Your note' : 'Details (optional)'}<textarea rows="4" value={form.details} onChange={e => setForm({...form,details:e.target.value})} placeholder="Write something…"/></label>}<div className="modal-actions"><button type="button" className="secondary-btn" onClick={onClose}>Cancel</button><button className="primary-btn" type="submit"><Check size={16}/> Save</button></div></form></div>; }

function AuthScreen({mode,setMode,onSubmit,onGoogle,error,busy,showPassword,setShowPassword}) { return <div className="auth-shell"><div className="auth-visual"><div className="auth-brand"><div className="brand-mark"><Sparkles size={19}/></div><b>LifeOS <span>India</span></b></div><div className="auth-message"><span className="hero-tag"><Sparkles size={13}/> A CALMER WAY TO LIVE</span><h1>Your life,<br/>in <span>one place.</span></h1><p>Bring your plans, priorities and everyday details together. Make space for what matters.</p><div className="auth-points"><div><CheckCircle2 size={17}/> Your personal dashboard</div><div><CheckCircle2 size={17}/> Simple, thoughtful planning</div><div><CheckCircle2 size={17}/> Private to your account</div></div></div><div className="auth-visual-foot">DESIGNED FOR EVERYDAY CLARITY <span>✳</span></div><div className="auth-decoration deco-one"/><div className="auth-decoration deco-two"/></div><div className="auth-form-side"><div className="auth-form-wrap"><div className="mobile-auth-brand"><div className="brand-mark"><Sparkles size={18}/></div><b>LifeOS <span>India</span></b></div><div className="form-kicker">WELCOME {mode === 'signup' ? 'ABOARD' : 'BACK'}</div><h2>{mode === 'signup' ? 'Create your space.' : mode === 'reset' ? 'Reset your password.' : 'Good to see you.'}</h2><p className="muted">{mode === 'signup' ? 'A fresh start for a more organised you.' : mode === 'reset' ? 'We’ll email you a link to reset your password.' : 'Sign in to pick up where you left off.'}</p><form onSubmit={onSubmit} className="auth-form">{mode === 'signup' && <label>Your name<div className="input-wrap"><CircleUserRound size={17}/><input name="name" placeholder="Your name" required autoComplete="name"/></div></label>}<label>Email address<div className="input-wrap"><Mail size={17}/><input name="email" type="email" placeholder="you@example.com" required autoComplete="email"/></div></label>{mode !== 'reset' && <label>Password<div className="input-wrap"><LockKeyhole size={17}/><input name="password" type={showPassword?'text':'password'} placeholder={mode === 'signup' ? 'At least 8 characters' : 'Enter your password'} required minLength={mode === 'signup'?8:1} autoComplete={mode === 'signup'?'new-password':'current-password'}/><button type="button" className="show-pass" onClick={() => setShowPassword(!showPassword)}>{showPassword?<EyeOff size={16}/>:<Eye size={16}/>}</button></div></label>}{mode === 'login' && <button type="button" className="forgot-link" onClick={() => setMode('reset')}>Forgot password?</button>}{error && <div className="error-box">{error}</div>}<button className="primary-btn auth-submit" disabled={busy}>{busy ? 'Please wait…' : mode === 'signup' ? 'Create account' : mode === 'reset' ? 'Send reset link' : 'Sign in'} <ArrowUpRight size={16}/></button></form>{mode !== 'reset' && <><div className="auth-divider"><span/>or continue with<span/></div><button className="google-btn" onClick={onGoogle} disabled={busy}><Chrome size={17}/> Continue with Google</button></>}<div className="auth-switch">{mode === 'signup' ? 'Already have an account?' : mode === 'reset' ? 'Remember your password?' : 'New to LifeOS?'} <button onClick={() => setMode(mode === 'signup' || mode === 'reset' ? 'login' : 'signup')}>{mode === 'signup' || mode === 'reset' ? 'Sign in' : 'Create account'}</button></div><div className="auth-legal"><ShieldCheck size={13}/> Your information stays private to your account.</div></div></div></div>; }
function SetupScreen() { return <div className="setup-screen"><div className="brand-mark"><Sparkles size={22}/></div><span className="eyebrow">ONE LAST CONNECTION</span><h1>Connect your Firebase project.</h1><p>Add your Firebase web app settings to the <code>.env</code> file, then restart the development server.</p><div className="setup-steps"><b>Required values</b><code>VITE_FIREBASE_API_KEY</code><code>VITE_FIREBASE_AUTH_DOMAIN</code><code>VITE_FIREBASE_PROJECT_ID</code><code>VITE_FIREBASE_STORAGE_BUCKET</code><code>VITE_FIREBASE_MESSAGING_SENDER_ID</code><code>VITE_FIREBASE_APP_ID</code></div><small>Find these in Firebase Project settings → Your apps → SDK setup and configuration.</small></div>; }

createRoot(document.getElementById('root')).render(<App/>);
