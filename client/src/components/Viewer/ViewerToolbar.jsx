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
  onToggleFullscreen,
  isFullscreen,
  onToggleDarkMode,
  onDownload,
  onPrint
}) {
  return (
    <div className="w-full bg-sunken border-b border-line text-white px-3 py-2 flex flex-wrap items-center justify-between gap-2 z-20 select-none">
      {/* Left: Document Info & Thumbnails */}
      <div className="flex items-center gap-2 min-w-0">
        <button
          onClick={onToggleThumbnails}
          title={showThumbnails ? 'Hide Thumbnails' : 'Show Thumbnails'}
          className={`p-1.5 rounded-lg border transition ${
            showThumbnails
              ? 'bg-raised border-line-strong text-cerulean'
              : 'border-line hover:bg-raised text-chalice hover:text-white'
          }`}
        >
          <LayoutGrid className="w-4 h-4" />
        </button>

        <div className="flex items-center gap-1.5 truncate">
          <div className="w-2 h-2 rounded-full bg-regal shrink-0" />
          <span className="text-xs sm:text-sm font-medium text-white truncate max-w-[140px] sm:max-w-xs" title={title}>
            {title || 'SuperShelf Viewer'}
          </span>
        </div>
      </div>

      {/* Center: Page Navigation & Zoom */}
      <div className="flex items-center gap-1 sm:gap-2">
        <button
          onClick={onPrevPage}
          disabled={currentPage <= 1}
          className="p-1.5 rounded-lg border border-line hover:bg-raised text-chalice disabled:opacity-30 disabled:pointer-events-none transition"
          title="Previous Page"
        >
          <ChevronLeft className="w-4 h-4" />
        </button>

        <div className="flex items-center gap-1 text-xs font-mono px-2 py-1 bg-raised rounded-lg border border-line-strong">
          <input
            type="number"
            min={1}
            max={numPages || 1}
            value={currentPage}
            onChange={e => {
              const val = parseInt(e.target.value, 10);
              if (val >= 1 && val <= numPages) onSetPage(val);
            }}
            className="w-8 text-center bg-transparent text-white font-bold focus:outline-none"
          />
          <span className="text-muted">/</span>
          <span className="text-chalice">{numPages || 1}</span>
        </div>

        <button
          onClick={onNextPage}
          disabled={currentPage >= numPages}
          className="p-1.5 rounded-lg border border-line hover:bg-raised text-chalice disabled:opacity-30 disabled:pointer-events-none transition"
          title="Next Page"
        >
          <ChevronRight className="w-4 h-4" />
        </button>

        <div className="h-4 w-px bg-line mx-1 hidden sm:block" />

        {/* Zoom Controls */}
        <div className="hidden sm:flex items-center gap-1">
          <button
            onClick={onZoomOut}
            disabled={zoom <= 0.6}
            className="p-1.5 rounded-lg border border-line hover:bg-raised text-chalice disabled:opacity-30 transition"
            title="Zoom Out"
          >
            <ZoomOut className="w-3.5 h-3.5" />
          </button>
          <button
            onClick={onResetZoom}
            className="text-[11px] font-mono px-2 py-1 rounded-lg border border-line hover:bg-raised text-chalice transition"
            title="Reset Zoom to 100%"
          >
            {Math.round(zoom * 100)}%
          </button>
          <button
            onClick={onZoomIn}
            disabled={zoom >= 2.5}
            className="p-1.5 rounded-lg border border-line hover:bg-raised text-chalice disabled:opacity-30 transition"
            title="Zoom In"
          >
            <ZoomIn className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* Right: Actions, Search, Download */}
      <div className="flex items-center gap-1.5">
        {/* In-viewer Search */}
        <button
          onClick={onToggleSearch}
          className={`p-1.5 rounded-lg border transition ${
            showSearch
              ? 'bg-raised border-line-strong text-cerulean'
              : 'border-line hover:bg-raised text-chalice hover:text-white'
          }`}
          title="Search in Document"
        >
          <Search className="w-4 h-4" />
        </button>

        {/* Print button (Protected by SuperShelf DRM) */}
        {allowPrint ? (
          <button
            onClick={onPrint}
            className="p-1.5 rounded-lg border border-line hover:bg-raised text-cerulean hover:text-malibu transition"
            title="Print PDF (Allocated Permission: Allowed)"
          >
            <Printer className="w-4 h-4" />
          </button>
        ) : (
          <div
            className="p-1.5 rounded-lg border border-line text-muted cursor-not-allowed hidden sm:flex items-center gap-1"
            title="Printing disabled by SuperShelf DRM Policy"
          >
            <Printer className="w-3.5 h-3.5 opacity-40" />
            <span className="text-[9px] uppercase font-mono text-dove">No-Print</span>
          </div>
        )}

        {/* Download PDF button (Protected by SuperShelf DRM) */}
        {allowDownload ? (
          <button
            onClick={onDownload}
            className="p-1.5 rounded-lg border border-line hover:bg-raised text-cerulean hover:text-malibu transition"
            title="Download PDF"
          >
            <Download className="w-4 h-4" />
          </button>
        ) : (
          <div
            className="p-1.5 rounded-lg border border-line text-muted cursor-not-allowed hidden sm:flex items-center gap-1"
            title="Download disabled by SuperShelf DRM Policy"
          >
            <Lock className="w-3.5 h-3.5" />
            <span className="text-[10px] uppercase font-mono">DRM</span>
          </div>
        )}

        {/* Dark Mode */}
        <button
          onClick={onToggleDarkMode}
          className="p-1.5 rounded-lg border border-line hover:bg-raised text-chalice hover:text-white transition"
          title={darkMode ? 'Switch to Light Background' : 'Switch to Dark Background'}
        >
          {darkMode ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
        </button>

        {/* Fullscreen */}
        <button
          onClick={onToggleFullscreen}
          className="p-1.5 rounded-lg border border-line hover:bg-raised text-chalice hover:text-white transition"
          title={isFullscreen ? 'Exit Fullscreen' : 'Fullscreen'}
        >
          {isFullscreen ? <Minimize2 className="w-4 h-4" /> : <Maximize2 className="w-4 h-4" />}
        </button>
      </div>

      {/* Floating Search Bar */}
      {showSearch && (
        <div className="w-full pt-1.5 flex items-center gap-2 border-t border-line animate-fade-in">
          <div className="relative flex-1 max-w-sm">
            <input
              type="text"
              placeholder="Find in document..."
              value={searchQuery}
              onChange={e => onSearchChange(e.target.value)}
              autoFocus
              className="w-full px-3 py-1.5 text-xs bg-raised border border-line-strong rounded-lg text-white placeholder-muted focus:outline-none focus:border-cerulean"
            />
            {searchQuery && (
              <span className="absolute right-2.5 top-2 text-[10px] font-mono text-chalice">
                {searchMatchesCount > 0 ? `${currentMatchIndex + 1} of ${searchMatchesCount}` : 'No matches'}
              </span>
            )}
          </div>
          <button
            onClick={onSearchPrev}
            disabled={searchMatchesCount === 0}
            className="px-2 py-1 text-xs rounded border border-line hover:bg-raised text-chalice disabled:opacity-30"
          >
            Prev
          </button>
          <button
            onClick={onSearchNext}
            disabled={searchMatchesCount === 0}
            className="px-2 py-1 text-xs rounded border border-line hover:bg-raised text-chalice disabled:opacity-30"
          >
            Next
          </button>
          <button onClick={onToggleSearch} className="p-1 rounded text-muted hover:text-chalice">
            <X className="w-4 h-4" />
          </button>
        </div>
      )}
    </div>
  );
}
