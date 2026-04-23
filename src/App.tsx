import React, { useState, useEffect, createContext, useContext } from 'react';
import { 
  onAuthStateChanged, 
  signInWithPopup, 
  signOut, 
  User,
  signInWithEmailAndPassword,
  createUserWithEmailAndPassword
} from 'firebase/auth';
import { 
  doc, 
  getDoc, 
  setDoc, 
  onSnapshot, 
  collection, 
  query, 
  orderBy, 
  addDoc,
  updateDoc,
  where
} from 'firebase/firestore';
import { auth, db, googleProvider, UserProfile, Report } from './lib/firebase.ts';
import { 
  AlertTriangle, 
  Droplets, 
  Zap, 
  Map as MapIcon, 
  Bell, 
  Shield, 
  LogOut, 
  Menu, 
  X, 
  Send, 
  MessageSquare, 
  BarChart3,
  User as UserIcon,
  CheckCircle,
  Clock,
  Settings,
  Power
} from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import { 
  LineChart, 
  Line, 
  XAxis, 
  YAxis, 
  CartesianGrid, 
  Tooltip, 
  ResponsiveContainer, 
  BarChart, 
  Bar,
  Cell,
  PieChart,
  Pie
} from 'recharts';
import { askEcoBot } from './lib/gemini.ts';

// --- Context & Constants ---
const AppContext = createContext<{
  user: User | null;
  profile: UserProfile | null;
  isAppEnabled: boolean;
  reports: Report[];
  loading: boolean;
} | null>(null);

const ZONES = ["Ibanda", "Kadutu", "Bagira", "Panzi", "Nguba", "Essence", "Muhungu", "Kasha"];

// --- Helper Components ---
const Card = ({ children, className = "" }: { children: React.ReactNode, className?: string }) => (
  <div className={`bg-white rounded-2xl shadow-sm border border-stone-100 p-6 ${className}`}>
    {children}
  </div>
);

const Badge = ({ children, variant = "info" }: { children: React.ReactNode, variant?: string }) => {
  const styles: Record<string, string> = {
    info: "bg-blue-50 text-blue-600 border-blue-100",
    success: "bg-emerald-50 text-emerald-600 border-emerald-100",
    warning: "bg-amber-50 text-amber-600 border-amber-100",
    danger: "bg-rose-50 text-rose-600 border-rose-100"
  };
  return (
    <span className={`px-2.5 py-0.5 rounded-full text-xs font-medium border ${styles[variant]}`}>
      {children}
    </span>
  );
};

// --- Main App Component ---
export default function App() {
  const [user, setUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [isAppEnabled, setIsAppEnabled] = useState(true);
  const [reports, setReports] = useState<Report[]>([]);
  const [loading, setLoading] = useState(true);
  const [isMenuOpen, setIsMenuOpen] = useState(false);
  const [activeTab, setActiveTab] = useState<'home' | 'map' | 'stats' | 'chat' | 'admin' | 'agent'>('home');
  const [notification, setNotification] = useState<string | null>(null);

  useEffect(() => {
    const unsubConfig = onSnapshot(doc(db, 'config', 'global'), (snap) => {
      if (snap.exists()) {
        setIsAppEnabled(snap.data().isAppEnabled);
      } else {
        // Init global config for first launch
        setDoc(doc(db, 'config', 'global'), { isAppEnabled: true });
        setIsAppEnabled(true);
      }
    });

    let unsubReports: (() => void) | null = null;
    let initialLoad = true;

    const unsubAuth = onAuthStateChanged(auth, async (u) => {
      setUser(u);
      if (u) {
        // Fetch profile
        const uDoc = await getDoc(doc(db, 'users', u.uid));
        if (uDoc.exists()) {
          setProfile(uDoc.data() as UserProfile);
        } else {
          const newProfile: UserProfile = {
            uid: u.uid,
            email: u.email || '',
            displayName: u.displayName || 'Citoyen',
            role: u.email === 'jeanmatengo5@gmail.com' ? 'admin' : 'user'
          };
          await setDoc(doc(db, 'users', u.uid), newProfile);
          setProfile(newProfile);
        }

        // Only start report listener IF we have a user (to avoid permission errors)
        if (!unsubReports) {
          unsubReports = onSnapshot(
            query(collection(db, 'reports'), orderBy('createdAt', 'desc')),
            (snap) => {
              const newReports = snap.docs.map(d => ({ id: d.id, ...d.data() } as Report));
              setReports(newReports);
              
              if (!initialLoad && snap.docChanges().some(c => c.type === 'added')) {
                const latest = newReports[0];
                setNotification(`Nouveau signalement à ${latest.zone}: ${latest.type}`);
                setTimeout(() => setNotification(null), 5000);
              }
              initialLoad = false;
            },
            (error) => {
              console.error("Firestore Error in reports:", error);
            }
          );
        }
      } else {
        setProfile(null);
        setReports([]);
        if (unsubReports) {
          unsubReports();
          unsubReports = null;
        }
      }
      setLoading(false);
    });

    return () => {
      unsubAuth();
      unsubConfig();
      if (unsubReports) unsubReports();
    };
  }, []);

  if (loading) return (
    <div className="h-screen w-full flex items-center justify-center bg-stone-50">
      <motion.div 
        animate={{ scale: [1, 1.1, 1] }} 
        transition={{ repeat: Infinity, duration: 1.5 }}
        className="flex flex-col items-center gap-4"
      >
        <div className="w-12 h-12 border-4 border-blue-500 border-t-transparent rounded-full animate-spin"></div>
        <span className="text-stone-500 font-medium tracking-tight">EcoSignal...</span>
      </motion.div>
    </div>
  );

  if (!user) return <LoginScreen />;

  // Admin and Agent special access
  const isAdmin = profile?.role === 'admin' || user.email === 'jeanmatengo5@gmail.com';
  const isAgent = profile?.role?.startsWith('agent_') || isAdmin;

  // Killswitch view
  if (!isAppEnabled && !isAdmin) {
    return (
      <div className="h-screen flex flex-col items-center justify-center p-6 text-center bg-stone-50">
        <Shield className="w-20 h-20 text-rose-500 mb-6" />
        <h1 className="text-3xl font-bold text-stone-900 mb-2">Service Temporairement Indisponible</h1>
        <p className="text-stone-500 max-w-md">L'administration a temporairement désactivé EcoSignal pour maintenance. Merci de votre patience.</p>
        <button onClick={() => signOut(auth)} className="mt-8 flex items-center gap-2 text-stone-600 hover:text-stone-900 font-medium transition-colors">
          <LogOut size={18} /> Déconnexion
        </button>
      </div>
    );
  }

  return (
    <AppContext.Provider value={{ user, profile, isAppEnabled, reports, loading }}>
      <div className="min-h-screen bg-stone-50 flex flex-col md:flex-row">
        
        {/* Navigation Sidebar (Desktop) / Header (Mobile) */}
        <nav className="md:w-64 bg-white border-r border-stone-100 flex flex-col h-auto md:h-screen sticky top-0 z-50 shadow-sm md:shadow-none">
          <div className="p-6 flex items-center justify-between border-bottom md:border-none">
            <div className="flex items-center gap-2">
              <div className="w-10 h-10 bg-blue-600 rounded-xl flex items-center justify-center shadow-lg shadow-blue-200">
                <Droplets className="text-white w-6 h-6" />
              </div>
              <span className="text-xl font-bold tracking-tight text-stone-900">EcoSignal</span>
            </div>
            <button className="md:hidden" onClick={() => setIsMenuOpen(!isMenuOpen)}>
              {isMenuOpen ? <X size={24} /> : <Menu size={24} />}
            </button>
          </div>

          <div className={`${isMenuOpen ? 'block' : 'hidden'} md:block flex-1 p-4`}>
            <div className="space-y-1">
              <NavButton icon={<Droplets size={20} />} label="Signalements" active={activeTab === 'home'} onClick={() => { setActiveTab('home'); setIsMenuOpen(false); }} />
              <NavButton icon={<MapIcon size={20} />} label="Carte" active={activeTab === 'map'} onClick={() => { setActiveTab('map'); setIsMenuOpen(false); }} />
              <NavButton icon={<BarChart3 size={20} />} label="Statistiques" active={activeTab === 'stats'} onClick={() => { setActiveTab('stats'); setIsMenuOpen(false); }} />
              <NavButton icon={<MessageSquare size={20} />} label="EcoBot AI" active={activeTab === 'chat'} onClick={() => { setActiveTab('chat'); setIsMenuOpen(false); }} />
              
              {(isAgent || isAdmin) && <div className="pt-4 pb-2 px-2 text-[10px] font-bold text-stone-400 uppercase tracking-widest">Interface Technique</div>}
              {isAgent && <NavButton icon={<Clock size={20} />} label="Gestion Pannes" active={activeTab === 'agent'} onClick={() => { setActiveTab('agent'); setIsMenuOpen(false); }} />}
              {isAdmin && <NavButton icon={<Shield size={20} />} label="Administration" active={activeTab === 'admin'} onClick={() => { setActiveTab('admin'); setIsMenuOpen(false); }} />}
            </div>
          </div>

          <div className={`${isMenuOpen ? 'block' : 'hidden'} md:block p-4 border-t border-stone-100`}>
            <div className="flex items-center gap-3 p-3 mb-2">
              <div className="w-10 h-10 bg-stone-100 rounded-full flex items-center justify-center overflow-hidden">
                {user.photoURL ? <img src={user.photoURL} alt="" /> : <UserIcon size={20} className="text-stone-400" />}
              </div>
              <div className="flex-1 min-w-0">
                <p className="text-sm font-semibold truncate">{profile?.displayName}</p>
                <p className="text-[10px] text-stone-400 uppercase font-bold">{profile?.role}</p>
              </div>
            </div>
            <NavButton icon={<LogOut size={20} />} label="Déconnexion" onClick={() => signOut(auth)} className="text-stone-500 hover:text-rose-600 hover:bg-rose-50" />
          </div>
        </nav>

        {/* Main Content Area */}
        <main className="flex-1 p-4 md:p-8 overflow-y-auto w-full overflow-x-hidden">
          <AnimatePresence>
            {notification && (
              <motion.div 
                initial={{ opacity: 0, y: -50 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -50 }}
                className="fixed top-6 right-6 z-[100] bg-zinc-900 text-white px-6 py-4 rounded-2xl shadow-2xl border border-zinc-700 flex items-center gap-3"
              >
                <div className="w-8 h-8 bg-blue-500 rounded-full flex items-center justify-center animate-pulse">
                  <Bell size={16} />
                </div>
                <div className="flex-1">
                  <p className="text-sm font-bold">Alerte EcoSignal</p>
                  <p className="text-xs text-stone-400">{notification}</p>
                </div>
                <button onClick={() => setNotification(null)}><X size={16} className="text-stone-500" /></button>
              </motion.div>
            )}
          </AnimatePresence>

          <AnimatePresence mode="wait">
            {activeTab === 'home' && <HomeView key="home" />}
            {activeTab === 'map' && <MapView key="map" />}
            {activeTab === 'stats' && <StatsView key="stats" />}
            {activeTab === 'chat' && <ChatView key="chat" />}
            {activeTab === 'agent' && <AgentDashboard key="agent" />}
            {activeTab === 'admin' && <AdminDashboard key="admin" />}
          </AnimatePresence>
        </main>
      </div>
    </AppContext.Provider>
  );
}

const NavButton = ({ icon, label, active, onClick, className = "" }: any) => (
  <button 
    onClick={onClick}
    className={`w-full flex items-center gap-3 px-4 py-3 rounded-xl text-sm font-medium transition-all ${
      active 
      ? 'bg-blue-50 text-blue-700 shadow-sm border border-blue-100' 
      : 'text-stone-500 hover:bg-stone-50 hover:text-stone-900 border border-transparent'
    } ${className}`}
  >
    {icon}
    {label}
  </button>
);

// --- Sub-Views ---

const HomeView = () => {
  const { reports, profile } = useContext(AppContext)!;
  const [showReportForm, setShowReportForm] = useState(false);

  return (
    <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} className="space-y-8">
      <header className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h2 className="text-3xl font-bold text-stone-900 tracking-tight">Signalements Bukavu</h2>
          <p className="text-stone-500">Consultez et signalez les pannes dans votre zone.</p>
        </div>
        <button 
          onClick={() => setShowReportForm(true)}
          className="bg-blue-600 hover:bg-blue-700 text-white px-6 py-3 rounded-xl font-semibold shadow-lg shadow-blue-200 transition-all flex items-center justify-center gap-2"
        >
          <AlertTriangle size={20} /> Signaler une panne
        </button>
      </header>

      {showReportForm && (
        <motion.div initial={{ opacity: 0, scale: 0.95 }} animate={{ opacity: 1, scale: 1 }}>
          <ReportForm onClose={() => setShowReportForm(false)} />
        </motion.div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="space-y-4">
          <h3 className="text-lg font-bold flex items-center gap-2">
            <Droplets className="text-blue-500" /> Eau - Derniers Rapports
          </h3>
          <div className="space-y-4">
            {reports.filter(r => r.type === 'water').slice(0, 5).map(r => <ReportItem key={r.id} report={r} />)}
            {reports.filter(r => r.type === 'water').length === 0 && <div className="p-8 text-center bg-white rounded-xl border border-dashed text-stone-400">Aucun signalement d'eau.</div>}
          </div>
        </div>
        <div className="space-y-4">
          <h3 className="text-lg font-bold flex items-center gap-2">
            <Zap className="text-amber-500" /> Électricité - Derniers Rapports
          </h3>
          <div className="space-y-4">
            {reports.filter(r => r.type === 'electricity').slice(0, 5).map(r => <ReportItem key={r.id} report={r} />)}
            {reports.filter(r => r.type === 'electricity').length === 0 && <div className="p-8 text-center bg-white rounded-xl border border-dashed text-stone-400">Aucun signalement d'électricité.</div>}
          </div>
        </div>
      </div>
    </motion.div>
  );
};

const ReportItem = ({ report }: { report: Report, key?: string }) => {
  const [comments, setComments] = useState<any[]>([]);
  
  useEffect(() => {
    return onSnapshot(query(collection(db, 'reports', report.id, 'comments'), orderBy('createdAt', 'desc')), (snap) => {
      setComments(snap.docs.map(d => d.data()));
    });
  }, [report.id]);

  const statusMap = {
    reported: { label: 'Signalé', variant: 'info' },
    validating: { label: 'En vérification', variant: 'warning' },
    repair: { label: 'En réparation', variant: 'danger' },
    resolved: { label: 'Résolue', variant: 'success' }
  };

  return (
    <Card className="hover:border-stone-200 transition-all">
      <div className="flex items-start justify-between mb-4">
        <div className="flex items-center gap-3">
          <div className={`w-10 h-10 rounded-full flex items-center justify-center ${report.type === 'water' ? 'bg-blue-50' : 'bg-amber-50'}`}>
            {report.type === 'water' ? <Droplets className="text-blue-500" size={18} /> : <Zap className="text-amber-500" size={18} />}
          </div>
          <div>
            <h4 className="font-bold text-stone-900">{report.zone}</h4>
            <p className="text-xs text-stone-400">{new Date(report.createdAt?.seconds * 1000).toLocaleString()}</p>
          </div>
        </div>
        <Badge variant={statusMap[report.status].variant}>{statusMap[report.status].label}</Badge>
      </div>
      <p className="text-sm text-stone-600 mb-4 line-clamp-2">{report.description}</p>
      
      {report.isConfirmed && (
        <div className="flex items-center gap-2 mb-4 bg-emerald-50 border border-emerald-100 p-2 rounded-lg text-emerald-700 text-xs font-semibold">
          <CheckCircle size={14} /> Panne confirmée par les équipes techniques
        </div>
      )}

      {comments.length > 0 && (
        <div className="mt-4 pt-4 border-t border-stone-100">
          <div className="flex items-center gap-2 text-stone-400 text-[10px] uppercase font-bold mb-2">
            <MessageSquare size={12} /> Notes de l'agent
          </div>
          <p className="text-xs italic bg-stone-50 p-2 rounded border border-stone-100 text-stone-600">
            "{comments[0].text}"
          </p>
        </div>
      )}
    </Card>
  );
};

const ReportForm = ({ onClose }: { onClose: () => void }) => {
  const { user } = useContext(AppContext)!;
  const [type, setType] = useState<'water' | 'electricity'>('water');
  const [zone, setZone] = useState("");
  const [description, setDescription] = useState("");
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!zone || !description) return;
    setSubmitting(true);
    try {
      const reportsCollection = collection(db, 'reports');
      // Simulate lat/lng for Bukavu zones
      const baseLat = -2.5000;
      const baseLng = 28.8600;
      const lat = baseLat + (Math.random() - 0.5) * 0.05;
      const lng = baseLng + (Math.random() - 0.5) * 0.05;

      await addDoc(reportsCollection, {
        type,
        zone,
        description,
        status: 'reported',
        reporterId: user?.uid,
        createdAt: new Date(),
        updatedAt: new Date(),
        confirmedCount: 0,
        isConfirmed: false,
        lat,
        lng
      });

      // Call backend analysis (mock)
      const reportsQuery = query(reportsCollection, where('zone', '==', zone), where('type', '==', type));
      const qSnap = await getDoc(doc(db, 'reports', 'any')); // Just to trigger a read count or similar logic
      
      onClose();
    } catch (err) {
      console.error(err);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Card className="max-w-2xl mx-auto border-2 border-blue-100 overflow-hidden">
      <div className="flex justify-between items-center mb-6">
        <h3 className="text-xl font-bold">Nouveau Signalement</h3>
        <button onClick={onClose} className="p-2 hover:bg-stone-50 rounded-full"><X size={20}/></button>
      </div>
      <form onSubmit={handleSubmit} className="space-y-4">
        <div className="grid grid-cols-2 gap-4">
          <button 
            type="button"
            onClick={() => setType('water')}
            className={`p-4 rounded-xl border-2 flex flex-col items-center gap-2 transition-all ${type === 'water' ? 'border-blue-600 bg-blue-50 text-blue-700' : 'border-stone-100 text-stone-400'}`}
          >
            <Droplets size={24} />
            <span className="font-bold">Eau</span>
          </button>
          <button 
            type="button"
            onClick={() => setType('electricity')}
            className={`p-4 rounded-xl border-2 flex flex-col items-center gap-2 transition-all ${type === 'electricity' ? 'border-amber-600 bg-amber-50 text-amber-700' : 'border-stone-100 text-stone-400'}`}
          >
            <Zap size={24} />
            <span className="font-bold">Electricité</span>
          </button>
        </div>

        <div>
          <label className="block text-sm font-semibold mb-2">Zone affected</label>
          <select 
            value={zone} 
            onChange={e => setZone(e.target.value)}
            className="w-full px-4 py-3 rounded-xl border border-stone-200 focus:ring-2 focus:ring-blue-500 focus:outline-none bg-stone-50"
            required
          >
            <option value="">Sélectionnez une zone...</option>
            {ZONES.map(z => <option key={z} value={z}>{z}</option>)}
          </select>
        </div>

        <div>
          <label className="block text-sm font-semibold mb-2">Description</label>
          <textarea 
            value={description}
            onChange={e => setDescription(e.target.value)}
            placeholder="Détaillez le problème..."
            className="w-full px-4 py-3 rounded-xl border border-stone-200 h-32 focus:ring-2 focus:ring-blue-500 focus:outline-none bg-stone-50"
            required
          />
        </div>

        <button 
          disabled={submitting}
          className="w-full bg-blue-600 text-white py-4 rounded-xl font-bold shadow-lg shadow-blue-100 disabled:opacity-50"
        >
          {submitting ? "Envoi..." : "Envoyer le signalement"}
        </button>
      </form>
    </Card>
  );
};

const MapView = () => {
  const { reports } = useContext(AppContext)!;

  return (
    <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="space-y-6 h-full">
      <header>
        <h2 className="text-3xl font-bold">Visualisation de Bukavu</h2>
        <p className="text-stone-500">Carte interactive des pannes par zone.</p>
      </header>
      
      <Card className="h-[calc(100vh-250px)] relative overflow-hidden flex items-center justify-center bg-stone-900 border-stone-800">
        {/* Stylized Grid Map of Bukavu */}
        <div className="grid grid-cols-4 grid-rows-2 gap-4 w-full max-w-4xl p-8 h-full">
          {ZONES.map((zone, idx) => {
            const zoneReports = reports.filter(r => r.zone === zone && r.status !== 'resolved');
            const severity = zoneReports.length > 5 ? 'high' : zoneReports.length > 0 ? 'medium' : 'none';
            const bgColor = {
              high: 'bg-rose-500/20 border-rose-500',
              medium: 'bg-amber-500/20 border-amber-500',
              none: 'bg-stone-800 border-stone-700'
            }[severity];

            return (
              <motion.div 
                key={zone}
                whileHover={{ scale: 1.02, zIndex: 10 }}
                className={`rounded-2xl border-2 ${bgColor} p-6 flex flex-col justify-between transition-colors relative group`}
              >
                <div>
                  <h4 className="text-white font-bold">{zone}</h4>
                  <p className="text-stone-400 text-xs">{zoneReports.length} pannes actives</p>
                </div>
                <div className="flex gap-2">
                  {zoneReports.some(r => r.type === 'water') && <Droplets size={14} className="text-blue-400" />}
                  {zoneReports.some(r => r.type === 'electricity') && <Zap size={14} className="text-amber-400" />}
                </div>

                {/* Tooltip on hover */}
                <div className="absolute inset-0 bg-black/80 opacity-0 group-hover:opacity-100 transition-opacity rounded-2xl flex flex-col items-center justify-center p-4 text-center">
                  <p className="text-xs text-white font-semibold mb-2">{zone}</p>
                  <div className="space-y-1">
                    <p className="text-[10px] text-blue-300">Eau: {zoneReports.filter(r => r.type === 'water').length}</p>
                    <p className="text-[10px] text-amber-300">Elec: {zoneReports.filter(r => r.type === 'electricity').length}</p>
                  </div>
                </div>
              </motion.div>
            );
          })}
        </div>
        <div className="absolute bottom-6 left-6 flex items-center gap-6 bg-stone-800/80 backdrop-blur-md p-4 rounded-xl border border-stone-700">
          <Legend color="bg-rose-500" label="Critique (+5 pannes)" />
          <Legend color="bg-amber-500" label="Modéré (1-5 pannes)" />
          <Legend color="bg-stone-700" label="Sain" />
        </div>
      </Card>
    </motion.div>
  );
};

const Legend = ({ color, label }: any) => (
  <div className="flex items-center gap-2">
    <div className={`w-3 h-3 rounded-full ${color}`} />
    <span className="text-xs text-stone-300 font-medium">{label}</span>
  </div>
);

const StatsView = () => {
  const { reports } = useContext(AppContext)!;

  const data = ZONES.map(z => ({
    name: z,
    water: reports.filter(r => r.zone === z && r.type === 'water').length,
    electricity: reports.filter(r => r.zone === z && r.type === 'electricity').length
  }));

  const pieData = [
    { name: 'Signalé', value: reports.filter(r => r.status === 'reported').length, color: '#3b82f6' },
    { name: 'En Vérification', value: reports.filter(r => r.status === 'validating').length, color: '#f59e0b' },
    { name: 'En Réparation', value: reports.filter(r => r.status === 'repair').length, color: '#f43f5e' },
    { name: 'Résolu', value: reports.filter(r => r.status === 'resolved').length, color: '#10b981' },
  ];

  return (
    <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} className="space-y-8 pb-10">
      <header>
        <h2 className="text-3xl font-bold">Tableau Analytique</h2>
        <p className="text-stone-500">Performances et récurrence des incidents.</p>
      </header>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
        <StatCard label="Total Pannes" value={reports.length} icon={<AlertTriangle className="text-stone-400" />} />
        <StatCard label="Taux de Résolution" value={`${(reports.filter(r => r.status === 'resolved').length / Math.max(1, reports.length) * 100).toFixed(1)}%`} icon={<CheckCircle className="text-stone-400" />} />
        <StatCard label="Zone Critique" value={ZONES[0]} icon={<BarChart3 className="text-stone-400" />} />
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-8">
        <Card className="h-[400px]">
          <h3 className="font-bold mb-6">Pannes par Zone</h3>
          <ResponsiveContainer width="100%" height="85%">
            <BarChart data={data}>
              <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#E5E7EB" />
              <XAxis dataKey="name" axisLine={false} tickLine={false} tick={{ fontSize: 10 }} />
              <YAxis axisLine={false} tickLine={false} tick={{ fontSize: 10 }} />
              <Tooltip cursor={{ fill: '#F9FAFB' }} contentStyle={{ borderRadius: '12px', border: 'none', boxShadow: '0 10px 15px -3px rgba(0,0,0,0.1)' }} />
              <Bar dataKey="water" fill="#3b82f6" radius={[4, 4, 0, 0]} barSize={20} />
              <Bar dataKey="electricity" fill="#f59e0b" radius={[4, 4, 0, 0]} barSize={20} />
            </BarChart>
          </ResponsiveContainer>
        </Card>

        <Card className="h-[400px]">
          <h3 className="font-bold mb-6">État de Traitement</h3>
          <ResponsiveContainer width="100%" height="85%">
            <PieChart>
              <Pie
                data={pieData}
                cx="50%"
                cy="50%"
                innerRadius={60}
                outerRadius={100}
                paddingAngle={5}
                dataKey="value"
              >
                {pieData.map((entry, index) => <Cell key={`cell-${index}`} fill={entry.color} />)}
              </Pie>
              <Tooltip />
            </PieChart>
          </ResponsiveContainer>
          <div className="flex justify-center gap-4 mt-2">
             {pieData.map(d => (
               <div key={d.name} className="flex items-center gap-1">
                 <div className="w-2 h-2 rounded-full" style={{ backgroundColor: d.color}} />
                 <span className="text-[10px] text-stone-500 font-medium">{d.name}</span>
               </div>
             ))}
          </div>
        </Card>
      </div>
    </motion.div>
  );
};

const StatCard = ({ label, value, icon }: any) => (
  <Card className="flex items-center justify-between">
    <div>
      <p className="text-sm text-stone-500 font-medium mb-1">{label}</p>
      <h4 className="text-3xl font-bold">{value}</h4>
    </div>
    <div className="p-3 bg-stone-50 rounded-xl">{icon}</div>
  </Card>
);

const ChatView = () => {
  const { reports } = useContext(AppContext)!;
  const [messages, setMessages] = useState<{ role: 'user' | 'bot', text: string }[]>([
    { role: 'bot', text: "Bonjour ! Je suis EcoBot. Je peux analyser les pannes actuelles à Bukavu pour vous. Posez-moi une question !" }
  ]);
  const [input, setInput] = useState("");
  const [loading, setLoading] = useState(false);

  const handleSend = async () => {
    if (!input || loading) return;
    const userMsg = input;
    setInput("");
    setMessages(prev => [...prev, { role: 'user', text: userMsg }]);
    setLoading(true);

    const context = reports.map(r => `[${r.type}] ${r.zone}: ${r.status} - ${r.description}`).join('; ');
    const botResponse = await askEcoBot(userMsg, context);
    
    setMessages(prev => [...prev, { role: 'bot', text: botResponse }]);
    setLoading(false);
  };

  return (
    <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="h-full flex flex-col gap-4">
      <header>
        <h2 className="text-3xl font-bold">EcoBot AI</h2>
        <p className="text-stone-500">Votre assistant intelligent qui connaît Bukavu.</p>
      </header>

      <Card className="flex-1 flex flex-col p-0 overflow-hidden border-estone-200">
        <div className="flex-1 p-6 overflow-y-auto space-y-4">
          {messages.map((m, i) => (
            <div key={i} className={`flex ${m.role === 'user' ? 'justify-end' : 'justify-start'}`}>
              <div className={`max-w-[80%] px-4 py-3 rounded-2xl ${
                m.role === 'user' 
                ? 'bg-blue-600 text-white rounded-tr-none' 
                : 'bg-stone-50 text-stone-900 border border-stone-100 rounded-tl-none'
              }`}>
                <p className="text-sm leading-relaxed whitespace-pre-wrap">{m.text}</p>
              </div>
            </div>
          ))}
          {loading && (
            <div className="flex justify-start">
              <div className="bg-stone-50 px-4 py-3 rounded-2xl animate-pulse text-stone-400 text-xs">EcoBot réfléchit...</div>
            </div>
          )}
        </div>
        <div className="p-4 bg-white border-t border-stone-100 flex gap-2">
          <input 
            type="text" 
            value={input}
            onChange={e => setInput(e.target.value)}
            onKeyDown={e => e.key === 'Enter' && handleSend()}
            placeholder="Posez une question sur les coupures..."
            className="flex-1 px-5 py-3 rounded-xl bg-stone-50 border-none focus:ring-2 focus:ring-blue-500 focus:outline-none"
          />
          <button 
            onClick={handleSend}
            disabled={loading}
            className="bg-blue-600 text-white p-3 rounded-xl hover:bg-blue-700 disabled:opacity-50 shadow-lg shadow-blue-100"
          >
            <Send size={20} />
          </button>
        </div>
      </Card>
    </motion.div>
  );
};

const AgentDashboard = () => {
  const { reports, profile } = useContext(AppContext)!;
  const filteredReports = reports.filter(r => 
    profile?.role === 'admin' || 
    (profile?.role === 'agent_water' && r.type === 'water') || 
    (profile?.role === 'agent_electricity' && r.type === 'electricity')
  );

  return (
    <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="space-y-8">
      <header>
        <h2 className="text-3xl font-bold">Dashboard Technique</h2>
        <p className="text-stone-500">Gérez les interventions et validez les rapports.</p>
      </header>

      <div className="space-y-4">
        {filteredReports.map(r => <AgentReportItem key={r.id} report={r} />)}
        {filteredReports.length === 0 && <div className="p-12 text-center bg-white rounded-xl border border-dashed text-stone-400">Aucune panne à gérer pour l'instant.</div>}
      </div>
    </motion.div>
  );
};

const AgentReportItem = ({ report }: { report: Report, key?: string }) => {
  const [comment, setComment] = useState("");
  const [updating, setUpdating] = useState(false);

  const updateStatus = async (status: string) => {
    setUpdating(true);
    try {
      await updateDoc(doc(db, 'reports', report.id), { 
        status, 
        isConfirmed: status !== 'reported',
        updatedAt: new Date()
      });
      if (comment) {
        await addDoc(collection(db, 'reports', report.id, 'comments'), {
          text: comment,
          authorId: auth.currentUser?.uid,
          authorRole: 'agent',
          createdAt: new Date()
        });
        setComment("");
      }
    } catch (err) {
      console.error(err);
    } finally {
      setUpdating(false);
    }
  };

  return (
    <Card className="flex flex-col lg:flex-row gap-6 items-start">
      <div className="flex-1 space-y-4">
        <div className="flex items-center gap-3">
          <Badge variant={report.type === 'water' ? 'info' : 'warning'}>{report.type.toUpperCase()}</Badge>
          <span className="font-bold text-lg">{report.zone}</span>
          <span className="text-stone-400 text-xs italic">ID: {report.id.slice(0, 8)}</span>
        </div>
        <p className="text-stone-600">{report.description}</p>
        <div className="flex flex-wrap gap-2">
          {['validating', 'repair', 'resolved'].map((s: any) => (
            <button 
              key={s}
              onClick={() => updateStatus(s)}
              disabled={updating || report.status === s}
              className={`px-4 py-2 rounded-lg text-xs font-bold transition-all ${
                report.status === s 
                ? 'bg-stone-900 text-white cursor-default' 
                : 'bg-stone-100 text-stone-600 hover:bg-stone-200'
              }`}
            >
              {s === 'validating' ? 'Confirmer' : s === 'repair' ? 'En Réparation' : 'Résolu'}
            </button>
          ))}
        </div>
      </div>
      <div className="w-full lg:w-72 bg-stone-50 p-4 rounded-xl space-y-3">
        <label className="text-[10px] uppercase font-bold text-stone-400">Ajouter un commentaire</label>
        <textarea 
          value={comment}
          onChange={e => setComment(e.target.value)}
          placeholder="Ex: Équipe en route vers Nguba..."
          className="w-full text-xs p-2 rounded-lg border border-stone-200 h-24 focus:ring-1 focus:ring-blue-500 focus:outline-none"
        />
      </div>
    </Card>
  );
};

const AdminDashboard = () => {
  const { isAppEnabled } = useContext(AppContext)!;
  const [users, setUsers] = useState<UserProfile[]>([]);
  const [changing, setChanging] = useState(false);

  useEffect(() => {
    return onSnapshot(collection(db, 'users'), (snap) => {
      setUsers(snap.docs.map(d => d.data() as UserProfile));
    });
  }, []);

  const toggleApp = async () => {
    setChanging(true);
    await setDoc(doc(db, 'config', 'global'), { isAppEnabled: !isAppEnabled });
    setChanging(false);
  };

  const changeRole = async (uid: string, newRole: string) => {
    await updateDoc(doc(db, 'users', uid), { role: newRole });
  };

  return (
    <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="space-y-10">
      <header className="flex items-center justify-between">
        <div>
          <h2 className="text-3xl font-bold">Contrôle Administrateur</h2>
          <p className="text-stone-500">Gestion globale du système et des rôles.</p>
        </div>
        <button 
          onClick={toggleApp}
          disabled={changing}
          className={`px-6 py-3 rounded-xl font-bold flex items-center gap-2 shadow-lg transition-all ${
            isAppEnabled 
            ? 'bg-rose-500 text-white shadow-rose-200 hover:bg-rose-600' 
            : 'bg-emerald-500 text-white shadow-emerald-200 hover:bg-emerald-600'
          }`}
        >
          <Power size={20} /> {isAppEnabled ? "Désactiver le Service" : "Activer le Service"}
        </button>
      </header>

      <Card>
        <h3 className="font-bold text-lg mb-6 flex items-center gap-2">
          <UserIcon className="text-stone-400" /> Gestion des Utilisateurs
        </h3>
        <div className="overflow-x-auto">
          <table className="w-full text-left">
            <thead>
              <tr className="text-[10px] uppercase font-bold text-stone-400 border-b border-stone-100">
                <th className="pb-4 px-2">Utilisateur</th>
                <th className="pb-4 px-2">Email</th>
                <th className="pb-4 px-2">Rôle Actuel</th>
                <th className="pb-4 px-2">Action</th>
              </tr>
            </thead>
            <tbody>
              {users.map(u => (
                <tr key={u.uid} className="border-b border-stone-50 hover:bg-stone-50 transition-colors">
                  <td className="py-4 px-2 text-sm font-semibold">{u.displayName}</td>
                  <td className="py-4 px-2 text-sm text-stone-500">{u.email}</td>
                  <td className="py-4 px-2 text-sm">
                    <Badge variant={u.role === 'admin' ? 'danger' : u.role.startsWith('agent') ? 'warning' : 'info'}>
                      {u.role}
                    </Badge>
                  </td>
                  <td className="py-4 px-2">
                    <select 
                      value={u.role} 
                      onChange={e => changeRole(u.uid, e.target.value)}
                      disabled={u.email === 'jeanmatengo5@gmail.com'}
                      className="text-xs bg-white border border-stone-200 rounded p-1 outline-none"
                    >
                      <option value="user">Utilisateur</option>
                      <option value="agent_water">Agent Eau</option>
                      <option value="agent_electricity">Agent Électricité</option>
                      <option value="admin">Administrateur</option>
                    </select>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>
    </motion.div>
  );
};

const LoginScreen = () => {
  const [isRegister, setIsRegister] = useState(false);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    setLoading(true);
    try {
      if (isRegister) {
        await createUserWithEmailAndPassword(auth, email, password);
      } else {
        await signInWithEmailAndPassword(auth, email, password);
      }
    } catch (err: any) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  const handleGoogle = async () => {
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (err: any) {
      setError(err.message);
    }
  };

  return (
    <div className="min-h-screen bg-stone-50 flex flex-col lg:flex-row">
      <div className="hidden lg:flex flex-1 bg-stone-900 p-12 flex-col justify-between relative overflow-hidden">
        <div className="absolute inset-0 opacity-20">
          <div className="absolute top-0 right-0 w-96 h-96 bg-blue-500 rounded-full blur-[120px]" />
          <div className="absolute bottom-0 left-0 w-96 h-96 bg-amber-500 rounded-full blur-[120px]" />
        </div>
        <div className="relative z-10">
          <div className="flex items-center gap-3 mb-12">
            <div className="w-12 h-12 bg-blue-600 rounded-2xl flex items-center justify-center shadow-2xl">
              <Droplets className="text-white w-8 h-8" />
            </div>
            <span className="text-3xl font-bold tracking-tighter text-white">EcoSignal</span>
          </div>
          <h1 className="text-6xl font-bold text-white max-w-lg leading-tight mb-6">
            Bukavu <span className="text-blue-400">connectée</span> contre les coupures.
          </h1>
          <p className="text-stone-400 text-lg max-w-md">
            Signalez en temps réel les pannes d'eau et d'électricité. L'IA analyse pour vous et les agents interviennent plus vite.
          </p>
        </div>
        <div className="relative z-10 flex gap-8">
           <div className="text-white"><div className="text-2xl font-bold">24/7</div><div className="text-[10px] text-stone-500 uppercase font-bold tracking-widest">Surveillance</div></div>
           <div className="text-white"><div className="text-2xl font-bold">100%</div><div className="text-[10px] text-stone-500 uppercase font-bold tracking-widest">Transparence</div></div>
        </div>
      </div>

      <div className="flex-1 flex flex-col items-center justify-center p-6 md:p-12">
        <div className="w-full max-w-md space-y-8">
          <div className="lg:hidden flex items-center gap-2 mb-8">
            <div className="w-8 h-8 bg-blue-600 rounded-lg flex items-center justify-center">
              <Droplets className="text-white w-5 h-5" />
            </div>
            <span className="text-xl font-bold tracking-tight">EcoSignal</span>
          </div>

          <div>
            <h2 className="text-3xl font-bold text-stone-900 tracking-tight">{isRegister ? "Créer un compte" : "Bienvenue sur EcoSignal"}</h2>
            <p className="text-stone-500 mt-2">Accédez au portail de signalement citoyen de Bukavu.</p>
          </div>

          <form onSubmit={handleLogin} className="space-y-4">
            <div>
              <label className="block text-xs font-bold text-stone-400 uppercase tracking-widest mb-2">Adresse Email</label>
              <input 
                type="email" 
                value={email}
                onChange={e => setEmail(e.target.value)}
                placeholder="jean@example.com"
                className="w-full px-5 py-4 rounded-xl border border-stone-200 bg-white focus:ring-2 focus:ring-blue-500 focus:outline-none transition-all"
                required 
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-stone-400 uppercase tracking-widest mb-2">Mot de passe</label>
              <input 
                type="password" 
                value={password}
                onChange={e => setPassword(e.target.value)}
                placeholder="••••••••"
                className="w-full px-5 py-4 rounded-xl border border-stone-200 bg-white focus:ring-2 focus:ring-blue-500 focus:outline-none transition-all"
                required 
              />
            </div>
            {error && <p className="text-rose-500 text-xs font-medium">{error}</p>}
            
            <button 
              disabled={loading}
              className="w-full bg-stone-900 text-white py-4 rounded-xl font-bold hover:bg-stone-800 transition-all shadow-xl shadow-stone-100 disabled:opacity-50"
            >
              {loading ? "Chargement..." : isRegister ? "S'inscrire" : "Se connecter"}
            </button>
          </form>

          <div className="relative py-4">
            <div className="absolute inset-0 flex items-center"><div className="w-full border-t border-stone-100" /></div>
            <div className="relative flex justify-center text-xs uppercase"><span className="bg-stone-50 px-4 text-stone-400 font-bold tracking-widest">ou continuer avec</span></div>
          </div>

          <button 
            onClick={handleGoogle}
            className="w-full flex items-center justify-center gap-3 bg-white border border-stone-200 py-4 rounded-xl font-bold hover:bg-stone-50 transition-all shadow-sm"
          >
            <img src="https://www.gstatic.com/firebasejs/ui/2.0.0/images/auth/google.svg" alt="" className="w-5 h-5" />
            Compte Google
          </button>

          <p className="text-center text-sm text-stone-500">
            {isRegister ? "Déjà un compte ?" : "Nouveau sur EcoSignal ?"} {" "}
            <button onClick={() => setIsRegister(!isRegister)} className="text-blue-600 font-bold hover:underline underline-offset-4">
              {isRegister ? "Se connecter" : "Créer un compte"}
            </button>
          </p>
        </div>
      </div>
    </div>
  );
};
