import React from 'react';
import {
  ChevronLeft,
  ChevronRight,
  ZoomIn,
  ZoomOut,
  Maximize2,
  Minimize2,
  Download,
  Printer,
  Search,
  LayoutGrid,
  Sun,
  Moon,
  Lock,
  Sparkles,
  X
} from 'lucide-react';

export default function ViewerToolbar({
  title,
  currentPage,
  numPages,
  zoom,
  darkMode,
  searchQuery,
  searchMatchesCount,
  currentMatchIndex,
  allowDownload,
  allowPrint = false,
  onPrevPage,
  onNextPage,
  onSetPage,
  onZoomIn,
  onZoomOut,
  onResetZoom,
  onToggleThumbnails,
  showThumbnails,
  onToggleSearch,
  showSearch,
  onSearchChange,
  onSearchNext,
  onSearchPrev,
  onToggleAiChat,
  isAiChatOpen,
  onToggleFullscreen,
  isFullscreen,
  onToggleDarkMode,
  onDownload,
  onPrint
}) {
  return (
    <div className="w-full bg-[#0e121a] border-b border-[#1e2433] text-slate-200 px-3 py-2 flex flex-wrap items-center justify-between gap-2 z-20 select-none">
      {/* Left: Document Info & Thumbnails */}
      <div className="flex items-center gap-2 min-w-0">
        <button
          onClick={onToggleThumbnails}
          title={showThumbnails ? 'Hide Thumbnails' : 'Show Thumbnails'}
          className={`p-1.5 rounded-lg border transition ${
            showThumbnails
              ? 'bg-[#161a25] border-[#232b3d] text-indigo-400'
              : 'border-[#1e2433] hover:bg-[#161a25] text-slate-400 hover:text-white'
          }`}
        >
          <LayoutGrid className="w-4 h-4" />
        </button>

        <div className="flex items-center gap-1.5 truncate">
          <div className="w-2 h-2 rounded-full bg-emerald-500 shrink-0" />
          <span className="text-xs sm:text-sm font-medium text-slate-200 truncate max-w-[140px] sm:max-w-xs" title={title}>
            {title || 'SuperShelf Viewer'}
          </span>
        </div>
      </div>

      {/* Center: Page Navigation & Zoom */}
      <div className="flex items-center gap-1 sm:gap-2">
        <button
          onClick={onPrevPage}
          disabled={currentPage <= 1}
          className="p-1.5 rounded-lg border border-[#1e2433] hover:bg-[#161a25] text-slate-300 disabled:opacity-30 disabled:pointer-events-none transition"
          title="Previous Page"
        >
          <ChevronLeft className="w-4 h-4" />
        </button>

        <div className="flex items-center gap-1 text-xs font-mono px-2 py-1 bg-[#161a25] rounded-lg border border-[#232b3d]">
          <input
            type="number"
            min={1}
            max={numPages || 1}
            value={currentPage}
            onChange={(e) => {
              const val = parseInt(e.target.value, 10);
              if (val >= 1 && val <= numPages) onSetPage(val);
            }}
            className="w-8 text-center bg-transparent text-white font-bold focus:outline-none"
          />
          <span className="text-slate-500">/</span>
          <span className="text-slate-400">{numPages || 1}</span>
        </div>

        <button
          onClick={onNextPage}
          disabled={currentPage >= numPages}
          className="p-1.5 rounded-lg border border-[#1e2433] hover:bg-[#161a25] text-slate-300 disabled:opacity-30 disabled:pointer-events-none transition"
          title="Next Page"
        >
          <ChevronRight className="w-4 h-4" />
        </button>

        <div className="h-4 w-px bg-[#1e2433] mx-1 hidden sm:block" />

        {/* Zoom Controls */}
        <div className="hidden sm:flex items-center gap-1">
          <button
            onClick={onZoomOut}
            disabled={zoom <= 0.6}
            className="p-1.5 rounded-lg border border-[#1e2433] hover:bg-[#161a25] text-slate-300 disabled:opacity-30 transition"
            title="Zoom Out"
          >
            <ZoomOut className="w-3.5 h-3.5" />
          </button>
          <button
            onClick={onResetZoom}
            className="text-[11px] font-mono px-2 py-1 rounded-lg border border-[#1e2433] hover:bg-[#161a25] text-slate-300 transition"
            title="Reset Zoom to 100%"
          >
            {Math.round(zoom * 100)}%
          </button>
          <button
            onClick={onZoomIn}
            disabled={zoom >= 2.5}
            className="p-1.5 rounded-lg border border-[#1e2433] hover:bg-[#161a25] text-slate-300 disabled:opacity-30 transition"
            title="Zoom In"
          >
            <ZoomIn className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* Right: Actions, Search, AI Assistant, Download */}
      <div className="flex items-center gap-1.5">
        {/* In-viewer Search */}
        <button
          onClick={onToggleSearch}
          className={`p-1.5 rounded-lg border transition ${
            showSearch
              ? 'bg-[#161a25] border-[#232b3d] text-indigo-400'
              : 'border-[#1e2433] hover:bg-[#161a25] text-slate-400 hover:text-white'
          }`}
          title="Search in Document"
        >
          <Search className="w-4 h-4" />
        </button>

        {/* Print button (Protected by SuperShelf DRM) */}
        {allowPrint ? (
          <button
            onClick={onPrint}
            className="p-1.5 rounded-lg border border-[#1e2433] hover:bg-[#161a25] text-indigo-400 hover:text-indigo-300 transition"
            title="Print PDF (Allocated Permission: Allowed)"
          >
            <Printer className="w-4 h-4" />
          </button>
        ) : (
          <div
            className="p-1.5 rounded-lg border border-[#1e2433] text-slate-500 cursor-not-allowed hidden sm:flex items-center gap-1"
            title="Printing disabled by SuperShelf DRM Policy"
          >
            <Printer className="w-3.5 h-3.5 opacity-40" />
            <span className="text-[9px] uppercase font-mono text-slate-600">No-Print</span>
          </div>
        )}

        {/* Download PDF button (Protected by SuperShelf DRM) */}
        {allowDownload ? (
          <button
            onClick={onDownload}
            className="p-1.5 rounded-lg border border-[#1e2433] hover:bg-[#161a25] text-emerald-400 hover:text-emerald-300 transition"
            title="Download PDF"
          >
            <Download className="w-4 h-4" />
          </button>
        ) : (
          <div
            className="p-1.5 rounded-lg border border-[#1e2433] text-slate-500 cursor-not-allowed hidden sm:flex items-center gap-1"
            title="Download disabled by SuperShelf DRM Policy"
          >
            <Lock className="w-3.5 h-3.5" />
            <span className="text-[10px] uppercase font-mono">DRM</span>
          </div>
        )}

        {/* Ask questions about the document */}
        {onToggleAiChat && (
          <button
            onClick={onToggleAiChat}
            className={`flex items-center gap-1 px-2 py-1.5 rounded-lg border text-xs font-medium transition ${
              isAiChatOpen
                ? 'bg-indigo-600 border-indigo-500 text-white'
                : 'border-[#1e2433] hover:bg-[#161a25] text-slate-300 hover:text-white'
            }`}
            title="Ask questions about this document"
          >
            <Sparkles className="w-4 h-4" />
            <span className="hidden sm:inline">Ask AI</span>
          </button>
        )}

        {/* Dark Mode */}
        <button
          onClick={onToggleDarkMode}
          className="p-1.5 rounded-lg border border-[#1e2433] hover:bg-[#161a25] text-slate-400 hover:text-white transition"
          title={darkMode ? 'Switch to Light Background' : 'Switch to Dark Background'}
        >
          {darkMode ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
        </button>

        {/* Fullscreen */}
        <button
          onClick={onToggleFullscreen}
          className="p-1.5 rounded-lg border border-[#1e2433] hover:bg-[#161a25] text-slate-400 hover:text-white transition"
          title={isFullscreen ? 'Exit Fullscreen' : 'Fullscreen'}
        >
          {isFullscreen ? <Minimize2 className="w-4 h-4" /> : <Maximize2 className="w-4 h-4" />}
        </button>
      </div>

      {/* Floating Search Bar */}
      {showSearch && (
        <div className="w-full pt-1.5 flex items-center gap-2 border-t border-[#1e2433] animate-fade-in">
          <div className="relative flex-1 max-w-sm">
            <input
              type="text"
              placeholder="Find in document..."
              value={searchQuery}
              onChange={(e) => onSearchChange(e.target.value)}
              autoFocus
              className="w-full px-3 py-1.5 text-xs bg-[#161a25] border border-[#232b3d] rounded-lg text-white placeholder-slate-500 focus:outline-none focus:border-indigo-500"
            />
            {searchQuery && (
              <span className="absolute right-2.5 top-2 text-[10px] font-mono text-slate-400">
                {searchMatchesCount > 0 ? `${currentMatchIndex + 1} of ${searchMatchesCount}` : 'No matches'}
              </span>
            )}
          </div>
          <button
            onClick={onSearchPrev}
            disabled={searchMatchesCount === 0}
            className="px-2 py-1 text-xs rounded border border-[#1e2433] hover:bg-[#161a25] text-slate-300 disabled:opacity-30"
          >
            Prev
          </button>
          <button
            onClick={onSearchNext}
            disabled={searchMatchesCount === 0}
            className="px-2 py-1 text-xs rounded border border-[#1e2433] hover:bg-[#161a25] text-slate-300 disabled:opacity-30"
          >
            Next
          </button>
          <button
            onClick={onToggleSearch}
            className="p-1 rounded text-slate-500 hover:text-slate-300"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}
    </div>
  );
}

