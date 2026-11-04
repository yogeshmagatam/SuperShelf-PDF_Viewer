import React from 'react';
import {
  ChevronLeft,
  ChevronRight,
  ZoomIn,
  ZoomOut,
  Maximize2,
  Minimize2,
  Download,
  Search,
  LayoutGrid,
  Sun,
  Moon,
  Lock,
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
  onDownload
}) {
  return (
    <div className="w-full bg-slate-900/95 border-b border-slate-800 text-slate-200 px-3 py-2 flex flex-wrap items-center justify-between gap-2 z-20 backdrop-blur-md select-none">
      {/* Left: Document Info & Thumbnails */}
      <div className="flex items-center gap-2 min-w-0">
        <button
          onClick={onToggleThumbnails}
          title={showThumbnails ? 'Hide Thumbnails' : 'Show Thumbnails'}
          className={`p-1.5 rounded-lg border transition ${
            showThumbnails
              ? 'bg-indigo-600/20 border-indigo-500/40 text-indigo-400'
              : 'border-slate-800 hover:bg-slate-800 text-slate-400 hover:text-white'
          }`}
        >
          <LayoutGrid className="w-4 h-4" />
        </button>

        <div className="flex items-center gap-1.5 truncate">
          <div className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse shrink-0" />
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
          className="p-1.5 rounded-lg border border-slate-800 hover:bg-slate-800 text-slate-300 disabled:opacity-30 disabled:pointer-events-none transition"
          title="Previous Page"
        >
          <ChevronLeft className="w-4 h-4" />
        </button>

        <div className="flex items-center gap-1 text-xs font-mono px-2 py-1 bg-slate-800/80 rounded-lg border border-slate-700/60">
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
          className="p-1.5 rounded-lg border border-slate-800 hover:bg-slate-800 text-slate-300 disabled:opacity-30 disabled:pointer-events-none transition"
          title="Next Page"
        >
          <ChevronRight className="w-4 h-4" />
        </button>

        <div className="h-4 w-px bg-slate-800 mx-1 hidden sm:block" />

        {/* Zoom Controls */}
        <div className="hidden sm:flex items-center gap-1">
          <button
            onClick={onZoomOut}
            disabled={zoom <= 0.6}
            className="p-1.5 rounded-lg border border-slate-800 hover:bg-slate-800 text-slate-300 disabled:opacity-30 transition"
            title="Zoom Out"
          >
            <ZoomOut className="w-3.5 h-3.5" />
          </button>
          <button
            onClick={onResetZoom}
            className="text-[11px] font-mono px-2 py-1 rounded-lg border border-slate-800 hover:bg-slate-800 text-slate-300 transition"
            title="Reset Zoom to 100%"
          >
            {Math.round(zoom * 100)}%
          </button>
          <button
            onClick={onZoomIn}
            disabled={zoom >= 2.5}
            className="p-1.5 rounded-lg border border-slate-800 hover:bg-slate-800 text-slate-300 disabled:opacity-30 transition"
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
              ? 'bg-indigo-600/20 border-indigo-500/40 text-indigo-400'
              : 'border-slate-800 hover:bg-slate-800 text-slate-400 hover:text-white'
          }`}
          title="Search in Document"
        >
          <Search className="w-4 h-4" />
        </button>

        {/* Download PDF button (Protected by SuperShelf DRM) */}
        {allowDownload ? (
          <button
            onClick={onDownload}
            className="p-1.5 rounded-lg border border-slate-800 hover:bg-slate-800 text-emerald-400 hover:text-emerald-300 transition"
            title="Download PDF"
          >
            <Download className="w-4 h-4" />
          </button>
        ) : (
          <div
            className="p-1.5 rounded-lg border border-slate-800/60 text-slate-600 cursor-not-allowed hidden sm:flex items-center gap-1"
            title="Download disabled by SuperShelf DRM Policy"
          >
            <Lock className="w-3.5 h-3.5" />
            <span className="text-[10px] uppercase font-mono">DRM</span>
          </div>
        )}

        {/* Dark Mode */}
        <button
          onClick={onToggleDarkMode}
          className="p-1.5 rounded-lg border border-slate-800 hover:bg-slate-800 text-slate-400 hover:text-white transition"
          title={darkMode ? 'Switch to Light Background' : 'Switch to Dark Background'}
        >
          {darkMode ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
        </button>

        {/* Fullscreen */}
        <button
          onClick={onToggleFullscreen}
          className="p-1.5 rounded-lg border border-slate-800 hover:bg-slate-800 text-slate-400 hover:text-white transition"
          title={isFullscreen ? 'Exit Fullscreen' : 'Fullscreen'}
        >
          {isFullscreen ? <Minimize2 className="w-4 h-4" /> : <Maximize2 className="w-4 h-4" />}
        </button>
      </div>

      {/* Floating Search Bar */}
      {showSearch && (
        <div className="w-full pt-1.5 flex items-center gap-2 border-t border-slate-800/80 animate-fade-in">
          <div className="relative flex-1 max-w-sm">
            <input
              type="text"
              placeholder="Find in document..."
              value={searchQuery}
              onChange={(e) => onSearchChange(e.target.value)}
              autoFocus
              className="w-full px-3 py-1.5 text-xs bg-slate-800 border border-slate-700 rounded-lg text-white placeholder-slate-500 focus:outline-none focus:border-indigo-500"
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
            className="px-2 py-1 text-xs rounded border border-slate-800 hover:bg-slate-800 text-slate-300 disabled:opacity-30"
          >
            Prev
          </button>
          <button
            onClick={onSearchNext}
            disabled={searchMatchesCount === 0}
            className="px-2 py-1 text-xs rounded border border-slate-800 hover:bg-slate-800 text-slate-300 disabled:opacity-30"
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

