import React, { Suspense, lazy, useState, useEffect } from 'react';
import Navbar from './components/Navbar';
import DocumentList from './components/Dashboard/DocumentList';
import LeadsView from './components/Dashboard/LeadsView';
import DeveloperHub from './components/Dashboard/DeveloperHub';
import TeamView from './components/Dashboard/TeamView';
import DocumentUploadModal from './components/Dashboard/DocumentUploadModal';
import DocumentSettingsModal from './components/Dashboard/DocumentSettingsModal';
import SuperShelfViewer from './components/Viewer/SuperShelfViewer';
import StandaloneViewerPage from './components/Embed/StandaloneViewerPage';
import LoginView from './components/Auth/LoginView';
import LandingPage from './components/Landing/LandingPage';
import { fetchDocuments, generateToken, logoutUser, fetchCurrentUser } from './lib/api';
import { X, ExternalLink } from 'lucide-react';

// Charts and the map are only for administrators, so readers' viewers do not download them.
const AnalyticsView = lazy(() => import('./components/Dashboard/AnalyticsView'));

// Signed-out visitors see the landing page at "/", and the sign-in or sign-up screen at these paths.
const AUTH_PATHS = { '/login': 'login', '/signup': 'signup' };
const authViewFromPath = () => AUTH_PATHS[window.location.pathname.replace(/\/+$/, '')] || null;
const LEGAL_PATHS = { '/legal/privacy': 'privacy', '/legal/terms': 'terms' };
const legalDocFromPath = () => LEGAL_PATHS[window.location.pathname.replace(/\/+$/, '')] || null;
const isContactFromPath = () => window.location.pathname.replace(/\/+$/, '') === '/contact';

export default function App() {
  const [activeTab, setActiveTab] = useState('documents'); // documents, analytics, leads, developer
  const [authView, setAuthView] = useState(authViewFromPath); // null (landing page), 'login' or 'signup'
  const [documents, setDocuments] = useState([]);
  const [loadingDocs, setLoadingDocs] = useState(true);

  // Authentication state. The session lives in an httpOnly cookie that scripts cannot read;
  // the signed-in user is fetched from the server on load.
  const [user, setUser] = useState(null);
  const [authChecked, setAuthChecked] = useState(false);

  // Modals state
  const [isUploadOpen, setIsUploadOpen] = useState(false);
  const [editingDoc, setEditingDoc] = useState(null);

  // Modal Viewer Preview state
  const [viewerDoc, setViewerDoc] = useState(null);
  const [viewerToken, setViewerToken] = useState(null);

  // Preselected doc for analytics/developer navigation
  const [preselectedDocId, setPreselectedDocId] = useState(null);

  // Check if current URL is an embed route: e.g. /embed/:id
  const pathname = window.location.pathname;
  const embedMatch = pathname.match(/\/embed\/([a-zA-Z0-9_-]+)/);

  useEffect(() => {
    if (embedMatch) return;
    // Clear tokens stored by older versions of the dashboard.
    try {
      for (const store of [localStorage, sessionStorage]) {
        store.removeItem('supershelf_auth_token');
        store.removeItem('supershelf_auth_user');
      }
    } catch (_) {}
    fetchCurrentUser().then(u => {
      setUser(u);
      setAuthChecked(true);
    });
  }, []);

  // The back and forward buttons move between the landing page and the sign-in screen.
  useEffect(() => {
    const onPop = () => setAuthView(authViewFromPath());
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, []);

  const openAuth = view => {
    window.history.pushState({}, '', view === 'signup' ? '/signup' : '/login');
    setAuthView(view);
  };

  const goHome = () => {
    window.history.pushState({}, '', '/');
    setAuthView(null);
  };

  const handleLoginSuccess = loggedInUser => {
    if (AUTH_PATHS[window.location.pathname.replace(/\/+$/, '')]) window.history.replaceState({}, '', '/');
    setUser(loggedInUser);
  };

  const handleLogout = async () => {
    await logoutUser();
    setUser(null);
    setDocuments([]);
  };

  // Load documents only when user is authenticated
  useEffect(() => {
    if (!user) return;
    async function load() {
      try {
        setLoadingDocs(true);
        const docs = await fetchDocuments();
        setDocuments(docs);
      } catch (err) {
        console.error('Failed to load documents:', err);
      } finally {
        setLoadingDocs(false);
      }
    }
    load();
  }, [user]);

  // Handle standalone embed route (for external embeds like opencs.in)
  if (embedMatch) {
    const docId = embedMatch[1];
    return <StandaloneViewerPage documentId={docId} />;
  }

  if (!authChecked) {
    return <div className="min-h-screen bg-canvas" />;
  }

  // Signed out: the landing page, or the sign-in / sign-up screen the visitor chose
  if (!user) {
    if (!authView) {
      return (
        <LandingPage
          onSignIn={() => openAuth('login')}
          initialLegalDoc={legalDocFromPath()}
          initialContactOpen={isContactFromPath()}
        />
      );
    }
    return <LoginView initialMode={authView} onBack={goHome} onLoginSuccess={handleLoginSuccess} />;
  }

  // Open viewer modal with auto-token for private docs
  const handleOpenViewer = async doc => {
    setViewerDoc(doc);

    if (!doc.isPublic) {
      try {
        // Auto-generate test viewing token for dashboard user
        const tokenRes = await generateToken({
          documentId: doc.id,
          expiresInSeconds: 3600,
          allowDownload: Boolean(doc.settings?.allowDownload),
          allowPrint: Boolean(doc.settings?.allowPrint),
          userEmail: user?.email || 'name@example.com',
          watermarkText: doc.settings?.watermark?.enabled ? doc.settings?.watermark?.text || 'CONFIDENTIAL' : ''
        });
        setViewerToken(tokenRes.token);
      } catch (e) {
        console.warn('Auto-token generation error:', e);
        setViewerToken(null);
      }
    } else {
      setViewerToken(null);
    }
  };

  const handleDocumentUploaded = newDoc => {
    setDocuments(prev => [newDoc, ...prev]);
    handleOpenViewer(newDoc);
  };

  const handleDocumentUpdated = updatedDoc => {
    setDocuments(prev => prev.map(d => (d.id === updatedDoc.id ? updatedDoc : d)));
    if (viewerDoc && viewerDoc.id === updatedDoc.id) {
      setViewerDoc(updatedDoc);
    }
  };

  const handleDocumentDeleted = id => {
    setDocuments(prev => prev.filter(d => d.id !== id));
  };

  // Members only ever see Documents, even if an admin-only tab was open when their role changed.
  const isAdmin = user?.role === 'admin';
  const shownTab = isAdmin ? activeTab : 'documents';

  const navigateToAnalytics = docId => {
    setPreselectedDocId(docId);
    setActiveTab('analytics');
  };

  return (
    <div className="min-h-screen bg-canvas text-ink flex flex-col font-sans selection:bg-primary selection:text-on-primary">
      {/* Top Navbar */}
      <Navbar
        activeTab={shownTab}
        setActiveTab={setActiveTab}
        user={user}
        onLogout={handleLogout}
        onOpenUpload={() => setIsUploadOpen(true)}
        onOpenViewerDemo={() => {
          if (documents.length > 0) {
            handleOpenViewer(documents[0]);
          }
        }}
      />

      {/* Main Content Viewport */}
      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-8">
        {loadingDocs ? (
          <div className="h-96 flex flex-col items-center justify-center gap-3">
            <div className="w-8 h-8 border-2 border-cerulean border-t-transparent rounded-full animate-spin" />
            <div className="text-xs font-mono text-body">Loading documents...</div>
          </div>
        ) : (
          <>
            {shownTab === 'documents' && (
              <DocumentList
                documents={documents}
                user={user}
                onOpenViewer={doc => handleOpenViewer(doc)}
                onOpenSettings={doc => setEditingDoc(doc)}
                onOpenAnalytics={navigateToAnalytics}
                onOpenUpload={() => setIsUploadOpen(true)}
                onDocumentDeleted={handleDocumentDeleted}
              />
            )}

            {shownTab === 'analytics' && isAdmin && (
              <Suspense fallback={<div className="py-24 text-center text-xs text-muted">Loading analytics…</div>}>
                <AnalyticsView documents={documents} preselectedDocId={preselectedDocId} />
              </Suspense>
            )}

            {shownTab === 'leads' && isAdmin && <LeadsView documents={documents} />}

            {shownTab === 'team' && isAdmin && <TeamView user={user} />}

            {shownTab === 'developer' && isAdmin && <DeveloperHub user={user} />}
          </>
        )}
      </main>

      {/* Upload Modal */}
      <DocumentUploadModal
        isOpen={isUploadOpen}
        onClose={() => setIsUploadOpen(false)}
        onUploaded={handleDocumentUploaded}
      />

      {/* Settings Modal */}
      <DocumentSettingsModal
        document={editingDoc}
        isOpen={Boolean(editingDoc)}
        onClose={() => setEditingDoc(null)}
        onUpdated={handleDocumentUpdated}
      />

      {/* Modal Viewer Preview */}
      {viewerDoc && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-2 sm:p-6 bg-black/80 animate-fade-in">
          <div className="relative w-full max-w-6xl h-[92vh] bg-panel border border-line rounded-xl shadow-2xl flex flex-col overflow-hidden">
            {/* Modal Header */}
            <div className="px-4 py-2.5 bg-sunken border-b border-line flex items-center justify-between z-30">
              <div className="flex items-center gap-3">
                <div className="w-9 h-9 flex items-center justify-center">
                  <img src="/logo.png" alt="SuperShelf" className="w-9 h-9 object-contain" />
                </div>
                <div>
                  <h3 className="text-xs sm:text-sm font-semibold text-ink truncate max-w-sm sm:max-w-md">
                    {viewerDoc.title}
                  </h3>
                  <div className="flex items-center gap-2 text-[10px] text-body font-mono">
                    <span>ID: {viewerDoc.id}</span>
                    <span>•</span>
                    <span className={viewerDoc.isPublic ? 'text-link' : 'text-link'}>
                      {viewerDoc.isPublic ? 'Public Stream' : 'Token Gated'}
                    </span>
                  </div>
                </div>
              </div>

              <div className="flex items-center gap-2">
                <a
                  href={`/embed/${viewerDoc.id}?token=${viewerToken || ''}`}
                  target="_blank"
                  rel="noreferrer"
                  className="hidden sm:flex items-center gap-1.5 px-2.5 py-1 text-[11px] rounded-lg border border-line text-body hover:text-ink hover:bg-raised transition"
                >
                  <ExternalLink className="w-3 h-3 text-link" />
                  <span>Open Standalone Tab</span>
                </a>

                <button
                  onClick={() => {
                    setViewerDoc(null);
                    setViewerToken(null);
                  }}
                  className="p-1.5 rounded-lg text-body hover:text-ink hover:bg-raised transition"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
            </div>

            {/* Viewer Component */}
            <div className="flex-1 relative overflow-hidden">
              <SuperShelfViewer documentId={viewerDoc.id} token={viewerToken} darkModeDefault={false} />
            </div>
          </div>
        </div>
      )}

      {/* Footer */}
      <footer className="border-t border-line py-6 px-4 bg-canvas/60 mt-auto">
        <div className="max-w-7xl mx-auto flex flex-col sm:flex-row items-center justify-between gap-3 text-xs text-muted">
          <div className="flex items-center gap-2">
            <span className="font-semibold text-body">SuperShelf</span>
            <span>—</span>
            <span>Cloud PDF Architecture & Embeddable Secure Viewer</span>
          </div>
          <div className="flex items-center gap-4 text-[11px]">
            <span>Zero-Trust Token Security</span>
            <span>•</span>
            <span>Anti-Scraping Canvas Virtualization</span>
            <span>•</span>
            <span>Dwell Time Telemetry</span>
          </div>
        </div>
      </footer>
    </div>
  );
}
