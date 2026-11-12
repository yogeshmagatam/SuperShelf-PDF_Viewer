import React from 'react';
import {
  Layers,
  Upload,
  BarChart3,
  Users,
  Code2,
  ExternalLink,
  FileText,
  LogOut,
  Settings,
  CreditCard
} from 'lucide-react';

export default function Navbar({
  activeTab,
  setActiveTab,
  onOpenUpload,
  onOpenViewerDemo,
  user = null,
  onLogout = null
}) {
  const tabs = [
    { id: 'documents', label: 'Documents', icon: FileText },
    { id: 'analytics', label: 'Analytics', icon: BarChart3 },
    { id: 'leads', label: 'Leads Capture', icon: Users },
    { id: 'developer', label: 'Developer & SDK', icon: Code2 },
    ...(user?.role === 'admin'
      ? [
          { id: 'team', label: 'Team', icon: Settings },
          { id: 'account', label: 'Billing & Data', icon: CreditCard }
        ]
      : [])
  ];

  return (
    <header className="sticky top-0 z-40 w-full bg-[#0e121b] border-b border-[#1e2433]">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-15 flex items-center justify-between gap-4">
        {/* Brand */}
        <div className="flex items-center gap-3">
          <div className="w-8 h-8 rounded-lg bg-indigo-600 flex items-center justify-center text-white shadow-sm">
            <Layers className="w-4 h-4" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <span className="font-bold text-base text-white tracking-tight">SuperShelf</span>
              <span className="text-[10px] font-mono px-1.5 py-0.2 rounded bg-slate-800 text-slate-300 border border-slate-700 font-medium">
                Cloud
              </span>
            </div>
            <p className="text-[11px] text-slate-400 hidden sm:block">Hosted PDF Engine & Viewer</p>
          </div>
        </div>

        {/* Navigation Tabs */}
        <nav className="hidden md:flex items-center gap-1 bg-[#131722] p-1 rounded-lg border border-[#1e2433]">
          {tabs.map(tab => {
            const Icon = tab.icon;
            const isActive = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                onClick={() => setActiveTab(tab.id)}
                className={`flex items-center gap-2 px-3 py-1.5 rounded-md text-xs font-medium transition ${
                  isActive
                    ? 'bg-indigo-600 text-white shadow-sm'
                    : 'text-slate-400 hover:text-slate-200 hover:bg-slate-800/50'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                <span>{tab.label}</span>
              </button>
            );
          })}
        </nav>

        {/* Action Buttons */}
        <div className="flex items-center gap-2.5">
          <button
            onClick={onOpenViewerDemo}
            className="hidden sm:flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium text-slate-300 hover:text-white bg-slate-800/80 hover:bg-slate-800 border border-slate-700 transition"
          >
            <ExternalLink className="w-3.5 h-3.5 text-slate-400" />
            <span>Viewer Demo</span>
          </button>

          {/* Only Admins can upload documents */}
          {user?.role === 'admin' && (
            <button
              onClick={onOpenUpload}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium text-white bg-indigo-600 hover:bg-indigo-500 shadow-sm transition"
            >
              <Upload className="w-3.5 h-3.5" />
              <span>Upload PDF</span>
            </button>
          )}

          {/* User Profile & Logout */}
          {user && (
            <div className="flex items-center gap-2 pl-2 border-l border-slate-800">
              <div className="hidden lg:flex flex-col text-right">
                <span
                  className="text-xs font-semibold text-white leading-tight truncate max-w-[140px]"
                  title={user.email}
                >
                  {user.name || user.email}
                </span>
                <span className="text-[10px] font-mono text-slate-400">
                  {user.role === 'admin' ? 'Admin' : 'Member'}
                </span>
              </div>

              <button
                onClick={onLogout}
                title="Sign out of SuperShelf"
                className="p-2 rounded-xl text-slate-400 hover:text-red-400 hover:bg-red-500/10 border border-slate-800 hover:border-red-500/30 transition flex items-center gap-1.5 text-xs font-medium"
              >
                <LogOut className="w-4 h-4" />
                <span className="hidden xl:inline">Sign Out</span>
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Mobile nav bar */}
      <div className="md:hidden flex items-center justify-around border-t border-slate-800 py-2 bg-slate-950/90 px-2">
        {tabs.map(tab => {
          const Icon = tab.icon;
          const isActive = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              onClick={() => setActiveTab(tab.id)}
              className={`flex flex-col items-center gap-1 py-1 px-3 rounded-lg text-[11px] font-medium transition ${
                isActive ? 'text-indigo-400' : 'text-slate-400'
              }`}
            >
              <Icon className="w-4 h-4" />
              <span>{tab.label}</span>
            </button>
          );
        })}
      </div>
    </header>
  );
}
