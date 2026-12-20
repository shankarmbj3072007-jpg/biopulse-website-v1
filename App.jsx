import React, { useEffect, useRef, useState } from 'react';
import {
  Activity, ArrowRight, BarChart3, Bell, Building2, Check, CircleUserRound,
  Download, FileText, FolderKanban, LogOut, Menu, MessageCircle, Plus,
  Search, Settings, ShieldCheck, Upload, Users, X
} from 'lucide-react';
import { Bar, Doughnut } from 'react-chartjs-2';
import {
  Chart as ChartJS, CategoryScale, LinearScale, BarElement, ArcElement, Tooltip, Legend
} from 'chart.js';
import html2canvas from 'html2canvas';
import jsPDF from 'jspdf';
import QRCode from 'qrcode';
import { isConfigured, requireSupabase, supabase } from './lib/supabase';

ChartJS.register(CategoryScale, LinearScale, BarElement, ArcElement, Tooltip, Legend);

const emptyProfile = null;
const REQUEST_TIMEOUT_MS = 10000;

function withTimeout(promise, message = 'Request timed out. Please retry.') {
  let timer;
  const timeout = new Promise((_, reject) => {
    timer = setTimeout(() => reject(new Error(message)), REQUEST_TIMEOUT_MS);
  });
  return Promise.race([promise, timeout]).finally(() => clearTimeout(timer));
}

function getProfileLoadErrorMessage(error) {
  if (error?.code === 'PGRST205' || error?.code === '42P01') {
    return "Supabase cannot find public.profiles in the API schema cache. In Supabase SQL Editor, run supabase/reload_schema.sql. If its check reports the table is missing, run supabase/schema.sql first. Do not create a second profiles table.";
  }
  return error?.message || 'Unable to load your BioPulse profile.';
}

export default function App() {
  const [session, setSession] = useState(null);
  const [profile, setProfile] = useState(emptyProfile);
  const [authLoading, setAuthLoading] = useState(true);
  const [profileLoading, setProfileLoading] = useState(false);
  const [profileError, setProfileError] = useState('');
  const [authRetryCount, setAuthRetryCount] = useState(0);
  const [retryCount, setRetryCount] = useState(0);
  const [showAuth, setShowAuth] = useState(false);
  const [notice, setNotice] = useState('');

  useEffect(() => {
    setAuthLoading(true);
    setProfileError('');
    if (!supabase) {
      setProfileError('Supabase is not configured. Add the project URL and publishable key to .env.');
      setAuthLoading(false);
      return;
    }
    let active = true;
    withTimeout(supabase.auth.getSession(), 'Authentication timed out. Please retry.')
      .then(({ data, error }) => {
        if (!active) return;
        if (error) throw error;
        setSession(data.session || null);
      })
      .catch((error) => {
        if (!active) return;
        setSession(null);
        setProfileError(error.message || 'Unable to connect to Supabase authentication.');
      })
      .finally(() => {
        if (active) setAuthLoading(false);
      });
    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, nextSession) => {
      if (!active) return;
      setSession(nextSession);
      setAuthLoading(false);
      setProfileError('');
    });
    return () => {
      active = false;
      subscription.unsubscribe();
    };
  }, [authRetryCount]);

  useEffect(() => {
    if (!session) {
      setProfile(null);
      setProfileLoading(false);
      setProfileError('');
      return;
    }
    if (!supabase) {
      setProfileLoading(false);
      return;
    }
    let active = true;
    setProfileLoading(true);
    setProfileError('');
    withTimeout(
      supabase.from('profiles').select('*').eq('id', session.user.id).maybeSingle(),
      'Profile loading timed out. Please retry.'
    )
      .then(({ data, error }) => {
        if (!active) return;
        if (error) throw error;
        if (!data) throw new Error('Your profile was not found. It may still be created after registration.');
        setProfile(data);
      })
      .catch((error) => {
        if (!active) return;
        setProfile(null);
        setProfileError(getProfileLoadErrorMessage(error));
      })
      .finally(() => {
        if (active) setProfileLoading(false);
      });
    return () => { active = false; };
  }, [session?.user?.id, retryCount]);

  async function signOut() {
    if (supabase) {
      const { error } = await supabase.auth.signOut();
      if (error) setNotice(error.message);
    }
    setSession(null);
    setProfile(null);
    setProfileError('');
    setNotice('Signed out successfully.');
  }

  if (authLoading) return <Loading text="Loading your secure session..." />;
  if (!isConfigured) {
    return <ConfigurationError message="Supabase is not configured. Add VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY to .env, then restart Vite." />;
  }
  if (!session && profileError) {
    return (
      <div className="center-page">
        <div className="pending-card profile-error-card">
          <ShieldCheck size={38} />
          <h2>Unable to connect</h2>
          <p>{profileError}</p>
          <div className="profile-error-actions">
            <button className="btn secondary" onClick={() => setAuthRetryCount((count) => count + 1)}>Retry</button>
            <button className="btn primary" onClick={() => { setProfileError(''); setShowAuth(false); }}>Back to website</button>
          </div>
        </div>
      </div>
    );
  }
  if (!session) {
    return showAuth
      ? <AuthPage onBack={() => setShowAuth(false)} notice={notice} setNotice={setNotice} />
      : <PublicWebsite onLogin={() => setShowAuth(true)} />;
  }

  if (profileLoading) return <Loading text="Loading your BioPulse profile..." />;
  if (profileError) {
    return (
      <div className="center-page">
        <div className="pending-card profile-error-card">
          <ShieldCheck size={38} />
          <h2>Unable to load your workspace</h2>
          <p>{profileError}</p>
          <div className="profile-error-actions">
            <button className="btn secondary" onClick={() => setRetryCount((count) => count + 1)}>Retry</button>
            <button className="btn primary" onClick={signOut}>Sign out</button>
          </div>
        </div>
      </div>
    );
  }
  if (!profile) return <Loading text="Preparing your workspace..." />;
  const approved = profile.approval_status === 'approved' || profile.role === 'admin';
  if (profile.approval_status === 'rejected') {
    return (
      <div className="center-page">
        <div className="pending-card rejected-card">
          <X size={38} />
          <h2>Application not approved</h2>
          <p>Your application was rejected. Contact a BioPulse administrator if you believe this needs review.</p>
          <button className="btn secondary" onClick={signOut}><LogOut size={16} /> Sign out</button>
        </div>
      </div>
    );
  }
  if (!approved) {
    return (
      <div className="center-page">
        <div className="pending-card">
          <ShieldCheck size={38} />
          <h2>Membership pending approval</h2>
          <p>Your account is registered, but a BioPulse administrator must approve it before private workspace access is enabled.</p>
          <button className="btn secondary" onClick={signOut}><LogOut size={16} /> Sign out</button>
        </div>
        {notice && <div className="toast">{notice}</div>}
      </div>
    );
  }

  function Portal({ session, profile, onSignOut, notice, setNotice }) {
    const [page, setPage] = useState('overview');
    const [mobileOpen, setMobileOpen] = useState(false);
    const isAdmin = profile.role === 'admin';
    const items = [
      ['overview', 'Overview', BarChart3],
      ['projects', 'Projects', FolderKanban],
      ['documents', 'Documents', FileText],
      ['team', 'Team members', Users],
      ['chat', 'Team conversation', MessageCircle],
      ['notifications', 'Notifications', Bell],
      ['analytics', 'Analytics', BarChart3],
      ['idcard', 'My ID card', CircleUserRound],
      ...(isAdmin ? [['applications', 'Applications', ShieldCheck]] : []),
      ['settings', 'Settings', Settings]
    ];
    const subtitles = {
      overview: 'Your BioPulse workspace at a glance.',
      projects: 'Explore and manage innovation projects.',
      documents: 'A secure library for project files.',
      team: 'Find approved BioPulse members.',
      chat: 'Communicate with your team.',
      notifications: 'Activity and membership updates.',
      analytics: 'Live workspace reporting.',
      idcard: 'View and download your digital identity.',
      applications: 'Review pending membership applications.',
      settings: 'Profile and workspace preferences.'
    };
    const pageTitle = items.find(([id]) => id === page)?.[1] || 'Overview';

    return (
      <div className="app-shell">
        <aside className={`sidebar ${mobileOpen ? 'open' : ''}`}>
          <div className="side-brand">
            <span className="brand-mark"><Activity /></span>
            <span><b>BioPulse</b><small>Company workspace</small></span>
            <button className="mobile-close" onClick={() => setMobileOpen(false)}><X /></button>
          </div>
          <div className="workspace-label">WORKSPACE</div>
          <nav>
            {items.map(([id, label, Icon]) => (
              <button key={id} className={`nav-item ${page === id ? 'active' : ''}`} onClick={() => { setPage(id); setMobileOpen(false); }}>
                <Icon size={18} />{label}
              </button>
            ))}
          </nav>
          <div className="side-bottom">
            <div className="secure-note"><ShieldCheck size={17} /><span>Protected workspace<small>Supabase authentication</small></span></div>
            <button className="nav-item" onClick={onSignOut}><LogOut size={18} />Sign out</button>
          </div>
        </aside>
        <main className="main-area">
          <header className="topbar">
            <button className="mobile-menu" onClick={() => setMobileOpen(true)}><Menu /></button>
            <div className="breadcrumb">BioPulse / <b>{pageTitle}</b></div>
            <div className="top-actions">
              <span className="role-chip">{isAdmin ? 'Administrator' : 'Member'}</span>
              <div className="avatar">{(profile.full_name || session.user.email).charAt(0).toUpperCase()}</div>
              <div className="user-mini"><b>{profile.full_name || 'Member'}</b><small>{profile.designation || 'Team Member'}</small></div>
            </div>
          </header>
          <div className="content">
            <div className="page-heading"><div><div className="eyebrow">BIOPULSE WORKSPACE</div><h1>{pageTitle}</h1><p>{subtitles[page]}</p></div></div>
            {page === 'overview' && <Overview profile={profile} setPage={setPage} />}
            {page === 'projects' && <Projects isAdmin={isAdmin} setNotice={setNotice} />}
            {page === 'documents' && <Documents isAdmin={isAdmin} setNotice={setNotice} />}
            {page === 'team' && <Team />}
            {page === 'chat' && <Chat profile={profile} setNotice={setNotice} />}
            {page === 'notifications' && <Notifications session={session} />}
            {page === 'analytics' && <Analytics />}
            {page === 'idcard' && <IDCard profile={profile} session={session} />}
            {page === 'applications' && isAdmin && <Applications setNotice={setNotice} />}
            {page === 'settings' && <SettingsPage profile={profile} setNotice={setNotice} />}
          </div>
        </main>
        {notice && <div className="toast" onClick={() => setNotice('')}>{notice}<button><X size={15} /></button></div>}
      </div>
    );
  }

  function Overview({ profile, setPage }) {
    const [counts, setCounts] = useState({ members: 0, projects: 0, documents: 0 });
    useEffect(() => {
      if (!supabase) return;
      Promise.all([
        supabase.from('profiles').select('*', { count: 'exact', head: true }).eq('approval_status', 'approved'),
        supabase.from('projects').select('*', { count: 'exact', head: true }),
        supabase.from('documents').select('*', { count: 'exact', head: true })
      ]).then(([members, projects, documents]) => setCounts({
        members: members.count || 0, projects: projects.count || 0, documents: documents.count || 0
      }));
    }, []);
    const cards = [
      ['Team members', counts.members, Users, 'Approved profiles'],
      ['Active projects', counts.projects, FolderKanban, 'From the project database'],
      ['Documents', counts.documents, FileText, 'Secure shared library'],
      ['Team chat', 'Live', MessageCircle, 'Realtime conversations']
    ];
    return (
      <>
        <div className="welcome-banner">
          <div><span className="welcome-label">WELCOME TO BIOPULSE</span><h2>Hello, {profile.full_name?.split(' ')[0] || 'Member'} <Activity size={24} /></h2><p>Good things happen when innovative minds work together.</p></div>
        </div>
        <div className="stats-grid">
          {cards.map(([label, value, Icon, note]) => <div className="stat-card" key={label}><div className="stat-top"><span>{label}</span><Icon size={19} /></div><strong>{value}</strong><small>{note}</small></div>)}
        </div>
        <div className="section-row"><h2>Quick access</h2></div>
        <div className="quick-grid">
          {[['projects', 'Projects', 'Manage innovation work'], ['documents', 'Documents', 'Shared project files'], ['team', 'Team directory', 'Approved members'], ['chat', 'Team conversation', 'Realtime collaboration']].map(([id, title, text]) => (
            <button className="quick-card" key={id} onClick={() => setPage(id)}><div className="quick-icon"><ArrowRight /></div><b>{title}</b><span>{text}</span></button>
          ))}
        </div>
      </>
    );
  }

  function Documents({ isAdmin, setNotice }) {
    const [docs, setDocs] = useState([]);
    const [search, setSearch] = useState('');
    const [busy, setBusy] = useState(false);
    async function load() {
      if (!supabase) return;
      const { data } = await supabase.from('documents').select('*').order('created_at', { ascending: false });
      setDocs(data || []);
    }
    useEffect(() => { load(); }, []);
    async function upload(event) {
      const file = event.target.files?.[0];
      if (!file) return;
      setBusy(true);
      try {
        const db = requireSupabase();
        const { data: { user } } = await db.auth.getUser();
        const path = `${Date.now()}-${file.name.replace(/[^a-zA-Z0-9._-]/g, '_')}`;
        const { error: uploadError } = await db.storage.from('project-documents').upload(path, file, { contentType: file.type });
        if (uploadError) throw uploadError;
        const { error } = await db.from('documents').insert({ name: file.name, storage_path: path, mime_type: file.type, size_bytes: file.size, uploaded_by: user.id });
        if (error) throw error;
        await load();
        setNotice('Document uploaded securely.');
      } catch (error) { setNotice(error.message); }
      finally { setBusy(false); event.target.value = ''; }
    }
    async function download(doc) {
      try {
        const { data, error } = await requireSupabase().storage.from('project-documents').createSignedUrl(doc.storage_path, 60);
        if (error) throw error;
        window.open(data.signedUrl, '_blank', 'noopener');
      } catch (error) { setNotice(error.message); }
    }
    const filtered = docs.filter((doc) => doc.name.toLowerCase().includes(search.toLowerCase()));
    return (
      <>
        <div className="section-row">
          <h2>Shared document library</h2>
          {isAdmin && <label className="btn primary upload-btn"><Upload size={16} />{busy ? 'Uploading...' : 'Upload file'}<input type="file" hidden onChange={upload} accept=".ppt,.pptx,.pdf,.doc,.docx,.xls,.xlsx,.jpg,.jpeg,.png,.zip" /></label>}
        </div>
        <div className="table-tools"><Search size={16} /><input placeholder="Search documents" value={search} onChange={(e) => setSearch(e.target.value)} /></div>
        <div className="table-card"><table><thead><tr><th>Document</th><th>Type</th><th>Size</th><th>Uploaded</th><th>Action</th></tr></thead><tbody>
          {filtered.map((doc) => <tr key={doc.id}><td><div className="file-name"><FileText size={18} /><b>{doc.name}</b></div></td><td>{doc.mime_type || 'File'}</td><td>{doc.size_bytes ? `${Math.ceil(doc.size_bytes / 1024)} KB` : '-'}</td><td>{new Date(doc.created_at).toLocaleDateString()}</td><td><button className="icon-btn" onClick={() => download(doc)} title="Download"><Download size={17} /></button></td></tr>)}
          {!filtered.length && <tr><td colSpan="5" className="empty-cell">No documents match this view.</td></tr>}
        </tbody></table></div>
      </>
    );
  }

  function Team() {
    const [members, setMembers] = useState([]);
    const [search, setSearch] = useState('');
    useEffect(() => {
      if (!supabase) return;
      supabase.from('profiles').select('id,full_name,email,designation,department,approval_status').eq('approval_status', 'approved').order('full_name')
        .then(({ data }) => setMembers(data || []));
    }, []);
    const filtered = members.filter((member) => `${member.full_name} ${member.department} ${member.designation}`.toLowerCase().includes(search.toLowerCase()));
    return (
      <>
        <div className="table-tools team-search"><Search size={16} /><input placeholder="Search team" value={search} onChange={(e) => setSearch(e.target.value)} /></div>
        <div className="member-grid">{filtered.map((member) => <article className="member-card" key={member.id}>
          <div className="member-avatar">{(member.full_name || '?').charAt(0).toUpperCase()}</div><h3>{member.full_name}</h3><span className="member-role">{member.designation || 'Team Member'}</span><p>{member.department || 'BioPulse'}</p><a href={`mailto:${member.email}`}>{member.email}</a>
        </article>)}</div>
      </>
    );
  }

  function Chat({ profile, setNotice }) {
    const [members, setMembers] = useState([]);
    const [recipient, setRecipient] = useState('');
    const [messages, setMessages] = useState([]);
    const [body, setBody] = useState('');
    async function loadMessages(nextRecipient) {
      if (!supabase || !nextRecipient) return;
      const { data } = await supabase.from('messages')
        .select('*').or(`and(sender_id.eq.${profile.id},recipient_id.eq.${nextRecipient}),and(sender_id.eq.${nextRecipient},recipient_id.eq.${profile.id})`)
        .order('created_at', { ascending: true });
      setMessages(data || []);
    }
    useEffect(() => {
      if (!supabase) return;
      supabase.from('profiles').select('id,full_name').eq('approval_status', 'approved').neq('id', profile.id)
        .then(({ data }) => {
          setMembers(data || []);
          if (data?.length) {
            setRecipient(data[0].id);
            loadMessages(data[0].id);
          }
        });
    }, []);
    useEffect(() => {
      if (!supabase || !recipient) return;
      loadMessages(recipient);
      const channel = supabase.channel(`messages-${profile.id}-${recipient}`)
        .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'messages' }, (payload) => {
          const message = payload.new;
          if ((message.sender_id === profile.id && message.recipient_id === recipient) ||
              (message.sender_id === recipient && message.recipient_id === profile.id)) {
            setMessages((current) => [...current, message]);
          }
        }).subscribe();
      return () => supabase.removeChannel(channel);
    }, [recipient]);
    async function send(event) {
      event.preventDefault();
      if (!recipient || !body.trim()) return;
      const { error } = await requireSupabase().from('messages').insert({ sender_id: profile.id, recipient_id: recipient, body: body.trim() });
      if (error) setNotice(error.message);
      else setBody('');
    }
    return (
      <div className="chat-card">
        <div className="chat-head"><div><h3>Direct conversation</h3><p>Messages are restricted to the sender and recipient.</p></div>
          <select value={recipient} onChange={(e) => setRecipient(e.target.value)}><option value="">Select teammate</option>{members.map((member) => <option key={member.id} value={member.id}>{member.full_name}</option>)}</select>
        </div>
        <div className="chat-messages">
          {messages.map((message) => <div key={message.id} className={`message ${message.sender_id === profile.id ? 'own' : ''}`}><p>{message.body}</p><small>{new Date(message.created_at).toLocaleTimeString()}</small></div>)}
          {!messages.length && <div className="empty-state"><MessageCircle /><p>No messages yet. Start the conversation.</p></div>}
        </div>
        <form className="chat-compose" onSubmit={send}><input value={body} onChange={(e) => setBody(e.target.value)} placeholder="Write a message..." /><button className="btn primary"><ArrowRight size={16} /> Send</button></form>
      </div>
    );
  }

  function Notifications({ session }) {
    const [items, setItems] = useState([]);
    useEffect(() => {
      if (!supabase) return;
      supabase.from('notifications').select('*').or(`user_id.eq.${session.user.id}`).order('created_at', { ascending: false })
        .then(({ data }) => setItems(data || []));
      const channel = supabase.channel(`notifications-${session.user.id}`)
        .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'notifications', filter: `user_id=eq.${session.user.id}` }, (payload) => setItems((current) => [payload.new, ...current]))
        .subscribe();
      return () => supabase.removeChannel(channel);
    }, [session.user.id]);
    return (
      <div className="notification-list">
        {items.map((item) => <article key={item.id} className="notification-card"><Bell size={18} /><div><b>{item.title}</b><p>{item.body}</p><small>{new Date(item.created_at).toLocaleString()}</small></div></article>)}
        {!items.length && <div className="empty-state"><Bell /><h3>You're all caught up</h3><p>No notifications are waiting.</p></div>}
      </div>
    );
  }

  function Applications({ setNotice }) {
    const [items, setItems] = useState([]);
    async function load() {
      const { data, error } = await supabase.from('profiles').select('*').eq('approval_status', 'pending').order('created_at');
      if (!error) setItems(data || []);
    }
    useEffect(() => { load(); }, []);
    async function decide(profile, status) {
      const designation = status === 'approved' ? 'Team Member' : null;
      const updates = status === 'approved'
        ? { approval_status: 'approved', designation }
        : { approval_status: 'rejected' };
      const { error } = await requireSupabase().from('profiles').update(updates).eq('id', profile.id);
      if (error) return setNotice(error.message);
      await requireSupabase().from('notifications').insert({ user_id: profile.id, title: status === 'approved' ? 'Application approved' : 'Application rejected', body: status === 'approved' ? 'Welcome to BioPulse. Your member dashboard is now available.' : 'Your BioPulse application was not approved.', kind: 'application' });
      setNotice(status === 'approved' ? 'Member approved.' : 'Member rejected.');
      await load();
    }
    return (
      <div className="application-grid">
        {items.map((profile) => <article className="application-card" key={profile.id}>
          <div className="application-head"><div className="member-avatar">{(profile.full_name || '?').charAt(0).toUpperCase()}</div><div><h3>{profile.full_name}</h3><p>{profile.email}</p></div></div>
          <dl><dt>Department</dt><dd>{profile.department || '-'}</dd><dt>Phone</dt><dd>{profile.phone || '-'}</dd><dt>Introduction</dt><dd>{profile.introduction || '-'}</dd></dl>
          <div className="application-actions"><button className="btn secondary" onClick={() => decide(profile, 'rejected')}><X size={16} /> Reject</button><button className="btn primary" onClick={() => decide(profile, 'approved')}><Check size={16} /> Approve</button></div>
        </article>)}
        {!items.length && <div className="empty-state"><Check /><h3>No pending applications</h3><p>New Join With Us submissions appear here.</p></div>}
      </div>
    );
  }

  function Analytics() {
    const [data, setData] = useState({ projects: [], members: [] });
    useEffect(() => {
      if (!supabase) return;
      Promise.all([
        supabase.from('projects').select('status,progress'),
        supabase.from('profiles').select('department,approval_status')
      ]).then(([projectsResult, membersResult]) => setData({
        projects: projectsResult.data || [], members: membersResult.data || []
      }));
    }, []);
    const statuses = ['Planning', 'In Progress', 'Completed', 'On Hold'];
    const statusCounts = statuses.map((status) => data.projects.filter((project) => project.status === status).length);
    const departments = [...new Set(data.members.filter((member) => member.approved_status !== 'pending').map((member) => member.department || 'Other'))];
    const departmentCounts = departments.map((department) => data.members.filter((member) => (member.department || 'Other') === department).length);
    return (
      <div className="analytics-grid">
        <div className="chart-card"><h3>Project status distribution</h3><Doughnut data={{ labels: statuses, datasets: [{ data: statusCounts, backgroundColor: ['#9abcf5', '#155eef', '#67b7a0', '#f0b66a'] }] }} /></div>
        <div className="chart-card"><h3>Department-wise members</h3><Bar data={{ labels: departments.length ? departments : ['No data'], datasets: [{ label: 'Members', data: departmentCounts.length ? departmentCounts : [0], backgroundColor: '#155eef', borderRadius: 8 }] }} options={{ responsive: true, plugins: { legend: { display: false } } }} /></div>
      </div>
    );
  }

  function IDCard({ profile, session }) {
    const cardRef = useRef(null);
    const [qr, setQr] = useState('');
    useEffect(() => {
      const memberCode = `BP-${session.user.id.slice(0, 8).toUpperCase()}`;
      const verificationUrl = `${window.location.origin}/verify/${encodeURIComponent(memberCode)}`;
      QRCode.toDataURL(verificationUrl).then(setQr).catch(() => setQr(''));
    }, [session.user.id]);
    async function downloadPdf() {
      if (!cardRef.current) return;
      const canvas = await html2canvas(cardRef.current, { scale: 2, backgroundColor: '#ffffff' });
      const pdf = new jsPDF({ orientation: 'landscape', unit: 'px', format: [canvas.width, canvas.height] });
      pdf.addImage(canvas.toDataURL('image/png'), 'PNG', 0, 0, canvas.width, canvas.height);
      pdf.save(`BioPulse-ID-${profile.full_name || 'member'}.pdf`);
    }
    async function downloadPng() {
      if (!cardRef.current) return;
      const canvas = await html2canvas(cardRef.current, { scale: 2, backgroundColor: '#ffffff' });
      const link = document.createElement('a');
      link.href = canvas.toDataURL('image/png');
      link.download = `BioPulse-ID-${profile.full_name || 'member'}.png`;
      link.click();
    }
    const memberCode = `BP-${session.user.id.slice(0, 8).toUpperCase()}`;
    return (
      <div className="idcard-wrap">
        <div className="id-card" ref={cardRef}>
          <div className="id-top"><div className="id-logo"><Activity /></div><div><b>BIOPULSE</b><small>TEAM IDENTITY CARD</small></div><span>MEMBER</span></div>
          <div className="id-body"><div className="id-photo">{(profile.full_name || 'M').charAt(0).toUpperCase()}</div><div><h2>{profile.full_name || 'BioPulse Member'}</h2><b>{profile.designation || 'Team Member'}</b><p>{profile.department || 'BioPulse'}</p><small>MEMBER ID</small><strong>{memberCode}</strong></div>{qr && <img className="id-qr" src={qr} alt="Identity verification QR code" />}</div>
          <div className="id-footer">Innovation in Healthcare. Powered by Technology.</div>
        </div>
        <div className="id-actions"><button className="btn primary" onClick={downloadPng}><Download size={16} /> Download PNG</button><button className="btn secondary" onClick={downloadPdf}><Download size={16} /> Download PDF</button><button className="btn secondary" onClick={() => window.print()}>Print</button></div>
      </div>
    );
  }

  function SettingsPage({ profile, setNotice }) {
    const [form, setForm] = useState({ phone: profile.phone || '', department: profile.department || '', introduction: profile.introduction || '' });
    async function save(event) {
      event.preventDefault();
      const { error } = await requireSupabase().from('profiles').update(form).eq('id', profile.id);
      if (error) setNotice(error.message);
      else setNotice('Profile preferences saved.');
    }
    return (
      <div className="settings-card">
        <h3>Personal profile</h3><p className="settings-copy">Update permitted personal details. Administrative designation and role changes remain restricted to administrators.</p>
        <form className="form-stack" onSubmit={save}>
          <label>Mobile number<input name="phone" value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} /></label>
          <label>Department<input name="department" value={form.department} onChange={(e) => setForm({ ...form, department: e.target.value })} /></label>
          <label>Short introduction<textarea rows="4" value={form.introduction} onChange={(e) => setForm({ ...form, introduction: e.target.value })} /></label>
          <button className="btn primary">Save changes</button>
        </form>
      </div>
    );
  }

  return <Portal session={session} profile={profile} onSignOut={signOut} notice={notice} setNotice={setNotice} />;
}

function Loading({ text = 'Loading BioPulse...' }) {
  return <div className="center-page"><div className="loading-state"><div className="loader" /><span>{text}</span></div></div>;
}

function ConfigurationError({ message }) {
  return (
    <div className="center-page">
      <div className="pending-card profile-error-card">
        <ShieldCheck size={38} />
        <h2>Configuration required</h2>
        <p>{message}</p>
      </div>
    </div>
  );
}

function PublicWebsite({ onLogin }) {
  const [menuOpen, setMenuOpen] = useState(false);
  const [projects, setProjects] = useState([]);
  useEffect(() => {
    if (!supabase) return;
    supabase.from('projects').select('name,category,description,status,progress').in('status', ['Planning', 'In Progress']).limit(6)
      .then(({ data }) => setProjects(data || []));
  }, []);
  const scrollTo = (id) => {
    setMenuOpen(false);
    document.getElementById(id)?.scrollIntoView({ behavior: 'smooth' });
  };
  return (
    <div className="public-site">
      <header className="public-nav">
        <button className="public-brand" onClick={() => scrollTo('home')}>
          <span className="brand-mark"><Activity size={24} /></span>
          <span><b>BioPulse</b><small>Healthcare Technology</small></span>
        </button>
        <nav className={menuOpen ? 'open' : ''}>
          {['About', 'Mission', 'Work', 'Projects', 'Team', 'Contact'].map((item) => (
            <button key={item} onClick={() => scrollTo(item.toLower())}>{item}</button>
          ))}
          <button className="nav-login" onClick={onLogin}>Login</button>
        </nav>
        <button className="public-menu" onClick={() => setMenuOpen(!menuOpen)}>{menuOpen ? <X /> : <Menu />}</button>
      </header>

      <main>
        <section className="hero" id="home">
          <div className="hero-copy">
            <div className="eyebrow">BIOMEDICAL · ARTIFICIAL INTELLIGENCE · RESEARCH</div>
            <h1>Innovation in healthcare,<br /><em>powered by technology.</em></h1>
            <p>BioPulse develops intelligent biomedical systems and collaborative research solutions for a healthier future.</p>
            <div className="hero-actions">
              <button className="btn primary" onClick={() => scrollTo('work')}>Explore our work <ArrowRight size={17} /></button>
              <button className="btn secondary" onClick={onLogin}>Join with us</button>
            </div>
          </div>
          <div className="hero-visual" aria-label="BioPulse innovation">
            <div className="pulse-ring"><Activity size={68} /></div>
            <span className="orbit orbit-one" /><span className="orbit orbit-two" />
          </div>
        </section>

        <section className="public-section" id="about">
          <div className="section-heading"><span>01</span><div><div className="eyebrow">ABOUT BIOPULSE</div><h2>Technology with a human purpose</h2></div></div>
          <div className="about-grid">
            <p>BioPulse is a healthcare technology company bringing together biomedical engineering, artificial intelligence and research-led innovation.</p>
            <div className="value-grid">
              <article><Building2 /><h3>Built for impact</h3><p>Practical solutions for clinicians, researchers and patients.</p></article>
              <article><ShieldCheck /><h3>Responsible innovation</h3><p>Secure, ethical and evidence-led engineering.</p></article>
              <article><Users /><h3>Collaborative by design</h3><p>One team working across disciplines and ideas.</p></article>
            </div>
          </div>
        </section>

        <section className="public-section mission-section" id="mission">
          <div className="mission-grid">
            <article><span>OUR MISSION</span><h2>Improve lives through intelligent healthcare technology.</h2></article>
            <article><span>OUR VISION</span><h2>Build a future where advanced care is accessible, connected and proactive.</h2></article>
          </div>
        </section>

        <section className="public-section" id="work">
          <div className="section-heading"><span>02</span><div><div className="eyebrow">WHAT WE DO</div><h2>From research to real-world systems</h2></div></div>
          <div className="service-grid">
            {[
              ['Biomedical Engineering', 'Medical devices and practical rehabilitation systems.'],
              ['Artificial Intelligence', 'Responsible diagnostic and decision-support technology.'],
              ['Healthcare R&D', 'Applied research connecting science with clinical needs.'],
              ['Smart Healthcare', 'Connected solutions for more accessible healthcare.']
            ].map(([title, text]) => <article key={title}><Activity /><h3>{title}</h3><p>{text}</p></article>)}
          </div>
        </section>

        <section className="public-section" id="projects">
          <div className="section-heading"><span>03</span><div><div className="eyebrow">PROJECTS & INNOVATION</div><h2>Our active research portfolio</h2></div></div>
          <div className="public-project-grid">
            {(projects.length ? projects : [
              { name: 'RED LENS AI', category: 'AI Healthcare', status: 'In Progress', progress: 65, description: 'Non-invasive optical screening research.' },
              { name: 'NEUROVOICE AI', category: 'Assistive Technology', status: 'Planning', progress: 20, description: 'Assistive communication using brain signals.' },
              { name: 'REHAVIOX', category: 'Rehabilitation', status: 'On Hold', progress: 35, description: 'Smart rehabilitation glove development.' }
            ]).map((project) => (
              <article key={project.name}>
                <div className="project-cover"><Activity /></div>
                <span>{project.category}</span><h3>{project.name}</h3><p>{project.description}</p>
                <div className="public-progress"><i style={{ width: `${project.progress || 0}%` }} /></div>
              </article>
            ))}
          </div>
        </section>

        <section className="public-section" id="team">
          <div className="section-heading"><span>04</span><div><div className="eyebrow">OUR TEAM</div><h2>One team. One purpose.</h2></div></div>
          <div className="team-callout"><Users /><p>BioPulse brings biomedical engineers, AI developers, researchers and product builders together under one secure collaboration portal.</p><button className="btn primary" onClick={onLogin}>Member login <ArrowRight size={16} /></button></div>
        </section>

        <section className="public-section contact-section" id="contact">
          <div><div className="eyebrow">CONTACT US</div><h2>Let’s build healthcare’s next breakthrough.</h2></div>
          <button className="btn secondary" onClick={onLogin}>Apply to join BioPulse</button>
        </section>
      </main>
      <footer className="public-footer"><b>BioPulse</b><span>© {new Date().getFullYear()} BioPulse. Innovation in Healthcare.</span></footer>
    </div>
  );
}

function AuthPage({ onBack, notice, setNotice }) {
  const [mode, setMode] = useState('login');
  const [busy, setBusy] = useState(false);
  const [form, setForm] = useState({
    full_name: '', email: '', password: '', confirm_password: '', phone: '', dob: '',
    gender: '', address: '', qualification: '', department: '', skills: '', interests: '',
    introduction: ''
  });
  const update = (event) => setForm({ ...form, [event.target.name]: event.target.value });

  async function submit(event) {
    event.preventDefault();
    setBusy(true);
    try {
      const db = requireSupabase();
      if (mode === 'login') {
        const { error } = await db.auth.signInWithPassword({ email: form.email, password: form.password });
        if (error) throw error;
      } else {
        if (form.password !== form.confirm_password) throw new Error('Passwords do not match.');
        const { data, error } = await db.auth.signUp({
          email: form.email,
          password: form.password,
          options: { data: { full_name: form.full_name } }
        });
        if (error) throw error;
        if (data.user) {
          const profile = {
            id: data.user.id, full_name: form.full_name, email: form.email, phone: form.phone,
            department: form.department, introduction: form.introduction, dob: form.dob || null,
            gender: form.gender || null, address: form.address || null,
            qualification: form.qualification || null, skills: form.skills || null, interests: form.interests || null,
            approval_status: 'pending', role: 'member'
          };
          const { error: profileError } = await db.from('profiles').upsert(profile);
          if (profileError) throw profileError;
          await db.from('notifications').insert({
            user_id: data.user.id, title: 'Application submitted',
            body: 'Your member application is awaiting administrator approval.', kind: 'application'
          }).maybeSingle();
        }
        setMode('pending');
      }
    } catch (error) {
      setNotice(error.message || 'Unable to complete the request.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="auth-shell">
      <button className="auth-back" onClick={onBack}><ArrowRight size={16} /> Back to website</button>
      <div className="auth-grid">
        <section className="auth-copy">
          <div className="brand-mark auth-logo"><Activity /></div>
          <div className="eyebrow">MEMBER ACCESS</div>
          <h1>Work together.<br /><em>Advance healthcare.</em></h1>
          <p>Use your approved BioPulse account to access projects, documents, team conversations and your digital identity.</p>
        </section>
        <section className="auth-card">
          <div className="auth-card-head">
            <CircleUserRound />
            <div><h2>{mode === 'login' ? 'Welcome back' : mode === 'join' ? 'Join BioPulse' : 'Application submitted'}</h2>
              <p>{mode === 'login' ? 'Sign in to your workspace.' : mode === 'join' ? 'Complete the member application.' : 'Your profile is awaiting approval.'}</p></div>
          </div>
          {mode === 'pending' ? (
            <div className="pending-box"><ShieldCheck /><h3>Pending approval</h3><p>An administrator will review your application.</p><button className="btn secondary full" onClick={() => setMode('login')}>Back to login</button></div>
          ) : (
            <form className="form-stack" onSubmit={submit}>
              {mode === 'join' && <>
                <label>Full name<input name="full_name" value={form.full_name} onChange={update} required /></label>
                <div className="form-two">
                  <label>Mobile number<input name="phone" value={form.phone} onChange={update} required /></label>
                  <label>Date of birth<input type="date" name="dob" value={form.dob} onChange={update} /></label>
                </div>
                <div className="form-two">
                  <label>Gender<select name="gender" value={form.gender} onChange={update}><option value="">Select</option><option>Female</option><option>Male</option><option>Non-binary</option><option>Prefer not to say</option></select></label>
                  <label>Department<input name="department" value={form.department} onChange={update} required /></label>
                </div>
                <label>Educational qualification<input name="qualification" value={form.qualification} onChange={update} /></label>
                <label>Address<textarea name="address" value={form.address} onChange={update} rows="2" /></label>
                <label>Skills<input name="skills" value={form.skills} onChange={update} placeholder="Biomedical, Python, Research..." /></label>
                <label>Areas of interest<input name="interests" value={form.interests} onChange={update} /></label>
                <label>Short introduction<textarea name="introduction" value={form.introduction} onChange={update} rows="2" /></label>
              </>}
              <label>Email address<input type="email" name="email" value={form.email} onChange={update} required /></label>
              <div className="form-two">
                <label>Password<input type="password" name="password" value={form.password} onChange={update} minLength="8" required /></label>
                {mode === 'join' && <label>Confirm password<input type="password" name="confirm_password" value={form.confirm_password} onChange={update} minLength="8" required /></label>}
              </div>
              <button className="btn primary full" disabled={busy || !isConfigured}>{busy ? 'Please wait...' : mode === 'login' ? 'Sign in' : 'Submit application'} <ArrowRight size={16} /></button>
              {!isConfigured && <p className="setup-warning">Add Supabase credentials to the .env file.</p>}
              {notice && <p className="setup-warning">{notice}</p>}
              <div className="auth-switch">{mode === 'login' ? 'New to BioPulse?' : 'Already have an account?'} <button type="button" onClick={() => setMode(mode === 'login' ? 'join' : 'login')}>{mode === 'login' ? 'Join with us' : 'Sign in'}</button></div>
            </form>
          )}
        </section>
      </div>
    </div>
  );
}

function Projects({ isAdmin, setNotice }) {
  const [items, setItems] = useState([]);
  const [show, setShow] = useState(false);
  const [form, setForm] = useState({ name: '', category: 'Research', description: '', status: 'Planning', progress: 0, deadline: '' });
  async function load() {
    if (!supabase) return;
    const { data } = await supabase.from('projects').select('*').order('created_at', { ascending: false });
    setItems(data || []);
  }
  useEffect(() => { load(); }, []);
  async function save(event) {
    event.preventEvent?.();
    event.preventDefault();
    try {
      const { error } = await requireSupabase().from('projects').insert({
        name: form.name, category: form.category, description: form.description,
        status: form.status, progress: Number(form.progress), deadline: form.deadline || null
      });
      if (error) throw error;
      setShow(false);
      setForm({ name: '', category: 'Research', description: '', status: 'Planning', progress: 0, deadline: '' });
      await load();
      setNotice('Project created.');
    } catch (error) { setNotice(error.message); }
  }
  return (
    <>
      <div className="section-row"><h2>Innovation projects</h2>{isAdmin && <button className="btn primary" onClick={() => setShow(!show)}><Plus size={16} /> New project</button>}</div>
      {show && <form className="inline-form project-form" onSubmit={save}>
        <input required placeholder="Project name" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
        <input placeholder="Category" value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value })} />
        <select value={form.status} onChange={(e) => setForm({ ...form, status: e.target.value })}><option>Planning</option><option>In Progress</option><option>Completed</option><option>On Hold</option></select>
        <input type="number" min="0" max="100" value={form.progress} onChange={(e) => setForm({ ...form, progress: e.target.value })} />
        <input type="date" value={form.deadline} onChange={(e) => setForm({ ...form, deadline: e.target.value })} />
        <textarea placeholder="Description" value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} />
        <button className="btn primary">Save project</button>
      </form>}
      <div className="project-grid">
        {items.map((project) => <article className="project-card" key={project.id}>
          <div className="project-icon"><Activity /></div><div className="project-meta"><span>{project.category}</span><span className={`status ${project.status.toLowerCase().replaceAll(' ', '-')}`}>{project.status}</span></div>
          <h3>{project.name}</h3><p>{project.description || 'No description added.'}</p>
          <div className="progress-label"><span>Progress</span><b>{project.progress}%</b></div><div className="progress"><i style={{ width: `${project.progress}%` }} /></div>
        </article>)}
        {!items.length && <div className="empty-state"><FolderKanban /><h3>No projects found</h3><p>Create the first project or run supabase/seed.sql.</p></div>}
      </div>
    </>
  );
}
