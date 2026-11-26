import React, { useState, useEffect, useRef, useCallback } from 'react';
import { pdfjsLib } from '../../lib/pdfWorker';
import ViewerToolbar from './ViewerToolbar';
import WatermarkOverlay from './WatermarkOverlay';
import LeadCaptureGate from './LeadCaptureGate';
import { fetchDocument, getViewUrl, getDownloadUrl, reportAnalyticsEvent, flushAnalyticsNow } from '../../lib/api';
import { Lock, FileText, Shield } from 'lucide-react';

/** How often an open viewer says it is still open (the server forgets it after 75 seconds of silence). */
const HEARTBEAT_MS = 30_000;

function SuperShelfViewerInner({
  documentId,
  token = null,
  initialPage = 1,
  darkMode,
  setDarkMode,
  allowDownloadOverride = null,
  allowPrintOverride = null,
  watermarkOverride = null,
  isEmbedded = false,
  onEvent = null
}) {
  const [docMeta, setDocMeta] = useState(null);
  const [pdfDoc, setPdfDoc] = useState(null);
  const [currentPage, setCurrentPage] = useState(initialPage);
  const [numPages, setNumPages] = useState(0);
  const [zoom, setZoom] = useState(1.1);
  const [loading, setLoading] = useState(true);
  const [authError, setAuthError] = useState(null);

  // Lead Gate & Security state
  const [isLeadUnlocked, setIsLeadUnlocked] = useState(false);
  const [unlockedEmail, setUnlockedEmail] = useState('');

  // UI Drawers & Panels
  const [showThumbnails, setShowThumbnails] = useState(false);
  const [showSearch, setShowSearch] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [searchMatches, setSearchMatches] = useState([]);
  const [currentMatchIndex, setCurrentMatchIndex] = useState(0);
  const [isFullscreen, setIsFullscreen] = useState(false);

  // Anti-Screen Capture DRM Shield State: cleanly blurs document canvas on Win+Shift+S / PrintScreen
  const [isDocumentBlurred, setIsDocumentBlurred] = useState(false);
  const [mobileHoldGuard, setMobileHoldGuard] = useState(false);
  const mobileHoldGuardRef = useRef(false);
  mobileHoldGuardRef.current = mobileHoldGuard;
  const isTouchingRef = useRef(false);

  const containerRef = useRef(null);
  const canvasRef = useRef(null);
  const shieldRef = useRef(null);
  const pageContainerRef = useRef(null);
  const renderTaskRef = useRef(null);
  const sessionIdRef = useRef('sess_' + Math.random().toString(36).substring(2, 9));
  // True between reporting session_start and session_end.
  const sessionOpenRef = useRef(false);
  const currentPageRef = useRef(currentPage);
  currentPageRef.current = currentPage;
  const isCaptureLockedRef = useRef(false);
  const lockTimestampRef = useRef(0);
  const focusReturnTimeRef = useRef(0);
  const isMetaDownRef = useRef(false);
  const isShiftDownRef = useRef(false);

  // Parse token payload for allocated permissions (HMAC token)
  const tokenPayload = React.useMemo(() => {
    if (!token || typeof token !== 'string') return null;
    try {
      const parts = token.split('.');
      if (parts.length === 2) {
        const jsonStr = atob(parts[0].replace(/-/g, '+').replace(/_/g, '/'));
        return JSON.parse(jsonStr);
      }
    } catch (_) {}
    return null;
  }, [token]);

  // Compute allocated watermark: token payload > explicit override > doc settings
  const isWatermarkConfigured = Boolean(docMeta?.settings?.watermark?.enabled);
  const isExplicitlyDisabled =
    watermarkOverride === '' || watermarkOverride === 'false' || watermarkOverride === 'none';
  const hasExplicitOverride = Boolean(watermarkOverride && watermarkOverride.trim() && !isExplicitlyDisabled);
  const hasToken = Boolean(tokenPayload);
  const hasTokenWatermark = Boolean(tokenPayload?.wm && tokenPayload.wm.trim());

  // When a signed token is present, its allocated watermark setting takes priority.
  // A token with an empty wm turns the watermark off for that viewer.
  const isWatermarkEnabled = isExplicitlyDisabled
    ? false
    : hasToken
      ? hasTokenWatermark
      : isWatermarkConfigured || hasExplicitOverride;

  const watermarkText = isWatermarkEnabled
    ? tokenPayload?.wm ||
      (hasExplicitOverride ? watermarkOverride : docMeta?.settings?.watermark?.text || 'CONFIDENTIAL')
    : '';

  const effectiveUserEmail = isWatermarkEnabled ? tokenPayload?.email || unlockedEmail || '' : '';

  // Compute allocated download permission:
  let allowDownload = false;
  if (tokenPayload && typeof tokenPayload.dl === 'boolean') {
    allowDownload = tokenPayload.dl;
  } else if (allowDownloadOverride !== null) {
    allowDownload = Boolean(allowDownloadOverride) && Boolean(docMeta?.settings?.allowDownload);
  } else {
    allowDownload = Boolean(docMeta?.settings?.allowDownload);
  }

  // Compute allocated print permission:
  let allowPrint = false;
  if (tokenPayload && typeof tokenPayload.pr === 'boolean') {
    allowPrint = tokenPayload.pr;
  } else if (allowPrintOverride !== null) {
    allowPrint = Boolean(allowPrintOverride);
  } else {
    allowPrint = Boolean(docMeta?.settings?.allowPrint);
  }

  // 1. Fetch document metadata & load PDF binary
  useEffect(() => {
    let isMounted = true;
    setLoading(true);
    setAuthError(null);

    async function load() {
      try {
        const meta = await fetchDocument(documentId, token);
        if (!isMounted) return;
        setDocMeta(meta);

        // Compute access check
        if (!meta.isPublic && !token) {
          setAuthError({
            code: 'AUTH_REQUIRED',
            message: 'This document is private. An HMAC signed viewing token is required to view.'
          });
          setLoading(false);
          return;
        }

        const streamUrl = getViewUrl(documentId, token);
        const loadingTask = pdfjsLib.getDocument({
          url: streamUrl,
          withCredentials: false
        });

        const loadedPdf = await loadingTask.promise;
        if (!isMounted) return;

        setPdfDoc(loadedPdf);
        setNumPages(loadedPdf.numPages);
        setLoading(false);

        // Report session start event
        sessionOpenRef.current = true;
        reportAnalyticsEvent({
          documentId,
          sessionId: sessionIdRef.current,
          type: 'session_start',
          page: currentPageRef.current,
          device: navigator.userAgent.includes('Mobile') ? 'Mobile' : 'Desktop'
        });
      } catch (err) {
        if (!isMounted) return;
        console.error('SuperShelf viewer error:', err);
        setAuthError({
          code: 'ACCESS_DENIED',
          message: err.message || 'Unable to authenticate and load document.'
        });
        setLoading(false);
      }
    }

    load();

    return () => {
      isMounted = false;
    };
  }, [documentId, token]);

  // 2. Render Page to Canvas
  const renderPage = useCallback(
    async pageNum => {
      if (!pdfDoc || !canvasRef.current) return;

      try {
        if (renderTaskRef.current) {
          renderTaskRef.current.cancel();
        }

        const page = await pdfDoc.getPage(pageNum);
        const canvas = canvasRef.current;
        const context = canvas.getContext('2d');

        const dpr = window.devicePixelRatio || 1;
        const viewport = page.getViewport({ scale: zoom });

        canvas.width = Math.floor(viewport.width * dpr);
        canvas.height = Math.floor(viewport.height * dpr);
        canvas.style.width = `${Math.floor(viewport.width)}px`;
        canvas.style.height = `${Math.floor(viewport.height)}px`;

        context.setTransform(dpr, 0, 0, dpr, 0, 0);

        const renderContext = {
          canvasContext: context,
          viewport: viewport
        };

        const renderTask = page.render(renderContext);
        renderTaskRef.current = renderTask;
        await renderTask.promise;

        // Anti-Scraping: Protect canvas from programmatic extraction (browser extensions, DevTools, toDataURL)
        const shouldRestrict = docMeta?.settings ? Boolean(docMeta.settings.restrictScreenCapture) : true;
        if (shouldRestrict && canvas) {
          try {
            canvas.toDataURL = () =>
              'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAA';
            canvas.toBlob = cb => {
              if (cb) cb(new Blob([], { type: 'image/png' }));
            };
          } catch (_) {}
        }
      } catch (err) {
        if (err.name !== 'RenderingCancelledException') {
          console.error('Page render error:', err);
        }
      }
    },
    [pdfDoc, zoom, docMeta]
  );

  // 3. Page change effect: draw the page and tell the host page
  useEffect(() => {
    renderPage(currentPage);

    // Notify parent or SDK listeners
    if (onEvent) {
      onEvent({ type: 'page_change', payload: { page: currentPage, totalPages: numPages } });
    }
    if (window.parent && isEmbedded) {
      window.parent.postMessage(
        {
          source: 'supershelf-viewer',
          type: 'page_change',
          payload: { page: currentPage, totalPages: numPages }
        },
        '*'
      );
    }
  }, [currentPage, renderPage, docMeta, documentId, numPages, onEvent, isEmbedded]);

  // 4. In-document search
  const handleSearch = useCallback(
    async query => {
      setSearchQuery(query);
      if (!pdfDoc || !query.trim()) {
        setSearchMatches([]);
        return;
      }

      const matches = [];
      const qLower = query.toLowerCase();

      for (let p = 1; p <= pdfDoc.numPages; p++) {
        const page = await pdfDoc.getPage(p);
        const textContent = await page.getTextContent();
        const pageText = textContent.items
          .map(i => i.str)
          .join(' ')
          .toLowerCase();

        if (pageText.includes(qLower)) {
          matches.push(p);
        }
      }

      setSearchMatches(matches);
      setCurrentMatchIndex(0);
      if (matches.length > 0) {
        setCurrentPage(matches[0]);
      }

      // Report search telemetry
      reportAnalyticsEvent({
        documentId,
        sessionId: sessionIdRef.current,
        type: 'search',
        query
      });
    },
    [pdfDoc, documentId]
  );

  const searchNext = () => {
    if (searchMatches.length === 0) return;
    const nextIdx = (currentMatchIndex + 1) % searchMatches.length;
    setCurrentMatchIndex(nextIdx);
    setCurrentPage(searchMatches[nextIdx]);
  };

  const searchPrev = () => {
    if (searchMatches.length === 0) return;
    const prevIdx = (currentMatchIndex - 1 + searchMatches.length) % searchMatches.length;
    setCurrentMatchIndex(prevIdx);
    setCurrentPage(searchMatches[prevIdx]);
  };

  const sanitizeClipboard = useCallback(() => {
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard
          .writeText('SuperShelf DRM Security: Screen capture is prohibited for this document.')
          .catch(() => {});
      }
    } catch (_) {}
  }, []);

  const blurDocument = useCallback(
    (lock = false) => {
      if (lock) {
        isCaptureLockedRef.current = true;
        lockTimestampRef.current = Date.now();
      }

      // ZERO-LATENCY SYNCHRONOUS DOM UPDATES:
      // Directly mutate style attributes on raw canvas element with 0ms transition.
      // Blurs only the rendered document canvas, keeping UI and resume button sharp and interactive.
      if (canvasRef.current) {
        canvasRef.current.style.setProperty('transition', 'none', 'important');
        canvasRef.current.style.setProperty('filter', 'blur(60px)', 'important');
      }
      if (shieldRef.current) {
        shieldRef.current.style.setProperty('display', 'flex', 'important');
        shieldRef.current.style.setProperty('opacity', '1', 'important');
        shieldRef.current.style.setProperty('transition', 'none', 'important');
      }

      // Overwrite and sanitize clipboard across multiple micro-intervals
      // This wipes OS asynchronous clipboard buffers created by Windows PrintScreen
      sanitizeClipboard();
      setTimeout(sanitizeClipboard, 30);
      setTimeout(sanitizeClipboard, 80);
      setTimeout(sanitizeClipboard, 150);
      setTimeout(sanitizeClipboard, 300);

      setIsDocumentBlurred(true);
    },
    [sanitizeClipboard]
  );

  const unblurDocument = useCallback((force = false) => {
    // Never unblur while the window is not focused or while capture keys are held down
    if (typeof document !== 'undefined' && !document.hasFocus()) {
      return;
    }
    if (isMetaDownRef.current || isShiftDownRef.current) {
      return;
    }
    // If locked by active screenshot tool or cropping, require force or capture completion
    if (isCaptureLockedRef.current && !force) {
      return;
    }

    isCaptureLockedRef.current = false;

    // Restore DOM elements to unblurred state
    if (canvasRef.current) {
      canvasRef.current.style.removeProperty('filter');
      canvasRef.current.style.removeProperty('transition');
    }
    if (pageContainerRef.current) {
      pageContainerRef.current.style.removeProperty('filter');
      pageContainerRef.current.style.removeProperty('transition');
    }
    if (shieldRef.current) {
      shieldRef.current.style.setProperty('display', 'none', 'important');
    }

    setIsDocumentBlurred(false);
  }, []);

  // 5. Anti-Screen Capture, Anti-Scraping & DRM event traps
  useEffect(() => {
    const shouldRestrict = docMeta?.settings ? Boolean(docMeta.settings.restrictScreenCapture) : true;
    if (!shouldRestrict) return;

    // A. Window Visibility protection (triggers on tab switch, minimize, or mobile app switcher)
    const handleVisibilityChange = () => {
      if (document.hidden || document.visibilityState === 'hidden') {
        // App backgrounded or multitasking overview opened: soft blur immediately
        blurDocument(false);
        sanitizeClipboard();
      } else if (
        !isCaptureLockedRef.current &&
        document.hasFocus() &&
        !isMetaDownRef.current &&
        !isShiftDownRef.current
      ) {
        unblurDocument(false);
      }
    };

    // B. Defocus handler
    // When the browser window loses focus (e.g. Snipping Tool overlay, PrintScreen grabber, external screenshot tool, or app switch)
    const handleBlur = () => {
      // If window lost focus while Meta or Shift was held, or if already locked:
      // It is a screenshot shortcut (Win+Shift+S, Win+PrintScreen, etc.) -> HARD CAPTURE LOCK!
      const isScreenshotShortcut = isMetaDownRef.current || isShiftDownRef.current || isCaptureLockedRef.current;
      if (isScreenshotShortcut) {
        blurDocument(true); // HARD LOCK: Remains blurred throughout Snipping Tool cropping!
      } else {
        blurDocument(false); // Soft blur: routine window defocus
      }
      sanitizeClipboard();
      setTimeout(sanitizeClipboard, 30);
      setTimeout(sanitizeClipboard, 80);
      setTimeout(sanitizeClipboard, 150);
      setTimeout(sanitizeClipboard, 300);
    };

    const handleFocus = () => {
      focusReturnTimeRef.current = Date.now();
      // If hard-locked by a screenshot capture shortcut (Win+Shift+S, PrintScreen):
      // The document MUST REMAIN BLURRED until user explicitly clicks "Resume Reading" or presses Escape!
      if (isCaptureLockedRef.current) {
        return;
      }
      // Routine window refocus (from tab switch, address bar click, etc.): auto-restore
      if (document.hasFocus() && !isMetaDownRef.current && !isShiftDownRef.current) {
        unblurDocument(false);
      }
    };

    // Click / Pointer handler: Clicking anywhere on the screen
    const handlePointerDown = () => {
      // If capture is locked by a screenshot tool, NEVER unblur on arbitrary window clicks!
      // This prevents the user's initial crop click in Windows Snipping Tool from unblurring the document.
      if (isCaptureLockedRef.current) {
        return;
      }
      if (document.hasFocus() && !isMetaDownRef.current && !isShiftDownRef.current) {
        unblurDocument(false);
      }
    };

    // C. Keyboard shortcut interception (Windows, PrintScreen, Win+PrintScreen, Win+Shift+S, macOS Cmd+Shift+3/4/5)
    const handleKeyDown = e => {
      // Escape key clears blur immediately
      if (e.key === 'Escape') {
        unblurDocument(true);
        return;
      }

      const key = e.key;
      const code = e.code || '';
      const keyCode = e.keyCode || e.which;

      // 1. Meta (Windows / Cmd) key DOWN:
      // ZERO-LATENCY PRE-EMPTIVE DEFENSE:
      if (key === 'Meta' || code === 'MetaLeft' || code === 'MetaRight' || keyCode === 91 || keyCode === 92) {
        isMetaDownRef.current = true;
        if (e.shiftKey || isShiftDownRef.current) {
          blurDocument(true); // Win + Shift is HARD LOCK
        } else {
          blurDocument(false); // Single Windows key tap is soft blur
        }
        return;
      }

      // 2. Shift key DOWN while Meta is held:
      if (key === 'Shift' || code === 'ShiftLeft' || code === 'ShiftRight' || keyCode === 16) {
        isShiftDownRef.current = true;
        if (e.metaKey || isMetaDownRef.current) {
          blurDocument(true); // HARD LOCK: Win + Shift combination!
        }
        return;
      }

      // 3. PrintScreen key on keydown (for browsers/OS that deliver it)
      if (key === 'PrintScreen' || code === 'PrintScreen' || keyCode === 44 || e.which === 44) {
        e.preventDefault();
        blurDocument(true);
        sanitizeClipboard();
        return false;
      }

      // 4. Windows + Shift + S (Snipping Tool cropping overlay)
      if (
        (key === 's' || key === 'S' || code === 'KeyS' || keyCode === 83) &&
        (e.metaKey || isMetaDownRef.current || (e.shiftKey && (e.metaKey || isMetaDownRef.current)))
      ) {
        e.preventDefault();
        blurDocument(true);
        return false;
      }

      // 5. macOS Screenshot Shortcuts (Cmd + Shift + 3, 4, 5)
      if ((e.metaKey || isMetaDownRef.current) && e.shiftKey && ['3', '4', '5'].includes(key)) {
        e.preventDefault();
        blurDocument(true);
        return false;
      }

      // 6. Alt + PrintScreen or Ctrl + PrintScreen
      if (keyCode === 44 && (e.altKey || e.ctrlKey)) {
        e.preventDefault();
        blurDocument(true);
        sanitizeClipboard();
        return false;
      }

      // 7. Check print permission (Ctrl+P, Cmd+P)
      if ((e.ctrlKey || e.metaKey) && (key === 'p' || key === 'P' || keyCode === 80)) {
        if (!allowPrint) {
          e.preventDefault();
          alert('SuperShelf Security: Printing is disabled for this document by allocated permissions.');
          return false;
        }
      }
      // 8. Prevent Ctrl+S, Cmd+S (Save)
      if ((e.ctrlKey || e.metaKey) && (key === 's' || key === 'S' || keyCode === 83)) {
        e.preventDefault();
        alert('SuperShelf Security: Direct file saving is blocked.');
        return false;
      }
      // 9. Prevent Ctrl+U, Cmd+U (View Source)
      if ((e.ctrlKey || e.metaKey) && (key === 'u' || key === 'U' || keyCode === 85)) {
        e.preventDefault();
        return false;
      }
      // 10. Prevent DevTools Shortcuts (F12, Ctrl+Shift+I, Ctrl+Shift+J, Ctrl+Shift+C)
      if (
        key === 'F12' ||
        keyCode === 123 ||
        ((e.ctrlKey || e.metaKey) && e.shiftKey && ['i', 'I', 'j', 'J', 'c', 'C'].includes(key))
      ) {
        e.preventDefault();
        return false;
      }

      // 11. Normal reader keys resume reading only if NOT capture-locked
      if (isDocumentBlurred && !isCaptureLockedRef.current && !e.metaKey && !isMetaDownRef.current) {
        if (
          [
            ' ',
            'Enter',
            'ArrowDown',
            'ArrowUp',
            'ArrowLeft',
            'ArrowRight',
            'PageDown',
            'PageUp',
            'Home',
            'End'
          ].includes(key)
        ) {
          unblurDocument(false);
        }
      }
    };

    const handleKeyUp = e => {
      const key = e.key;
      const code = e.code || '';
      const keyCode = e.keyCode || e.which;

      // 1. CATCH PRINTSCREEN ON KEYUP (Crucial: Chromium on Windows delivers keyup for PrintScreen, NOT keydown!)
      if (key === 'PrintScreen' || code === 'PrintScreen' || keyCode === 44 || e.which === 44) {
        blurDocument(true);
        sanitizeClipboard();
        setTimeout(sanitizeClipboard, 30);
        setTimeout(sanitizeClipboard, 80);
        setTimeout(sanitizeClipboard, 150);
        setTimeout(sanitizeClipboard, 300);
        return false;
      }

      if (key === 'Meta' || code === 'MetaLeft' || code === 'MetaRight' || keyCode === 91 || keyCode === 92) {
        isMetaDownRef.current = false;
        // If it was just a single Windows key tap without Shift (and NOT capture-locked):
        if (!isCaptureLockedRef.current && document.hasFocus() && !isShiftDownRef.current) {
          unblurDocument(false);
        }
      }
      if (key === 'Shift' || code === 'ShiftLeft' || code === 'ShiftRight' || keyCode === 16) {
        isShiftDownRef.current = false;
      }
    };

    // D. Mobile Multi-Touch Screenshot Gesture Trap & Hold-To-Read Guard
    const handleTouchStart = e => {
      if (e.touches && e.touches.length >= 2) {
        // Multi-touch (2+ fingers) instantly blurs to defeat palm swipes and button grabs
        blurDocument(true);
        return;
      }
      if (mobileHoldGuardRef.current && e.touches && e.touches.length === 1) {
        // Single finger holding screen: reveal document
        isTouchingRef.current = true;
        if (canvasRef.current) {
          canvasRef.current.style.removeProperty('filter');
        }
        if (shieldRef.current) {
          shieldRef.current.style.setProperty('display', 'none', 'important');
        }
        setIsDocumentBlurred(false);
      }
    };

    // E. Mobile Touch End / Release
    const handleTouchEnd = () => {
      if (mobileHoldGuardRef.current) {
        // Finger released: immediately snap to 100% blur with 0ms transition!
        // This physically prevents Power + Volume Down capture since hands must leave the reading surface to press physical side buttons!
        isTouchingRef.current = false;
        blurDocument(true);
        return;
      }
      if (isCaptureLockedRef.current) {
        if (Date.now() - lockTimestampRef.current > 150) {
          unblurDocument(true);
        }
      }
    };

    // F. Prevent Mobile Long-Press Image Theft / Context Menu
    const handleContextMenu = e => {
      e.preventDefault();
      return false;
    };

    // G. Clipboard Copy event interceptor
    const handleCopy = e => {
      e.preventDefault();
      if (e.clipboardData) {
        e.clipboardData.setData('text/plain', 'SuperShelf DRM Security: Screen capture and copying are prohibited.');
      }
      blurDocument(true);
    };

    // H. Hook WebRTC screen recording & display capture
    let origGetDisplayMedia = null;
    if (navigator.mediaDevices && navigator.mediaDevices.getDisplayMedia) {
      try {
        origGetDisplayMedia = navigator.mediaDevices.getDisplayMedia.bind(navigator.mediaDevices);
        navigator.mediaDevices.getDisplayMedia = async function () {
          blurDocument(true);
          throw new Error('Screen capture is restricted by SuperShelf DRM policy');
        };
      } catch (_) {}
    }

    // I. Print interceptor
    const handleBeforePrint = () => {
      blurDocument(true);
    };

    window.addEventListener('blur', handleBlur);
    window.addEventListener('focus', handleFocus);
    document.addEventListener('visibilitychange', handleVisibilityChange);
    window.addEventListener('pagehide', handleBlur);
    window.addEventListener('keydown', handleKeyDown, true);
    window.addEventListener('keyup', handleKeyUp, true);
    window.addEventListener('pointerdown', handlePointerDown, true);
    window.addEventListener('touchstart', handleTouchStart, { passive: true, capture: true });
    window.addEventListener('touchend', handleTouchEnd, { passive: true, capture: true });
    window.addEventListener('contextmenu', handleContextMenu, false);
    window.addEventListener('copy', handleCopy, true);
    window.addEventListener('beforeprint', handleBeforePrint);

    return () => {
      window.removeEventListener('blur', handleBlur);
      window.removeEventListener('focus', handleFocus);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      window.removeEventListener('pagehide', handleBlur);
      window.removeEventListener('keydown', handleKeyDown, true);
      window.removeEventListener('keyup', handleKeyUp, true);
      window.removeEventListener('pointerdown', handlePointerDown, true);
      window.removeEventListener('touchstart', handleTouchStart, true);
      window.removeEventListener('touchend', handleTouchEnd, true);
      window.removeEventListener('contextmenu', handleContextMenu, false);
      window.removeEventListener('copy', handleCopy, true);
      window.removeEventListener('beforeprint', handleBeforePrint);
      if (origGetDisplayMedia && navigator.mediaDevices) {
        try {
          navigator.mediaDevices.getDisplayMedia = origGetDisplayMedia;
        } catch (_) {}
      }
    };
  }, [docMeta, blurDocument, unblurDocument, sanitizeClipboard]);

  // Origin validation helper for secure cross-frame messaging
  const isAllowedOrigin = useCallback(
    origin => {
      if (!origin || origin === 'null') return false;
      if (origin === window.location.origin) return true;
      const allowed = docMeta?.settings?.allowedDomains || 'opencs.in';
      const list = allowed
        .split(',')
        .map(d => d.trim().replace(/^https?:\/\//, ''))
        .filter(Boolean);
      try {
        const url = new URL(origin);
        const host = url.hostname;
        if (host === 'localhost' || host === '127.0.0.1') return true;
        return list.some(d => host === d || host.endsWith('.' + d));
      } catch {
        return false;
      }
    },
    [docMeta]
  );

  // 6. Handle postMessage incoming commands (from supershelf.js host SDK)
  useEffect(() => {
    const handleHostMessage = e => {
      if (!isAllowedOrigin(e.origin)) return;
      if (!e.data || e.data.source !== 'supershelf-host') return;
      const { action, data } = e.data;

      if (action === 'set_page' && data.page) {
        if (data.page >= 1 && data.page <= numPages) setCurrentPage(data.page);
      } else if (action === 'next_page') {
        setCurrentPage(p => Math.min(numPages, p + 1));
      } else if (action === 'prev_page') {
        setCurrentPage(p => Math.max(1, p - 1));
      } else if (action === 'zoom_in') {
        setZoom(z => Math.min(2.5, z + 0.2));
      } else if (action === 'zoom_out') {
        setZoom(z => Math.max(0.6, z - 0.2));
      } else if (action === 'search' && data.query) {
        setShowSearch(true);
        handleSearch(data.query);
      } else if (action === 'restrict_screen_capture') {
        blurDocument(true);
      } else if (action === 'unblur_screen_capture') {
        unblurDocument(true);
      }
    };

    window.addEventListener('message', handleHostMessage);
    return () => window.removeEventListener('message', handleHostMessage);
  }, [numPages, handleSearch, blurDocument, unblurDocument, isAllowedOrigin]);

  // Lead Gate Check
  const isGated = () => {
    if (isLeadUnlocked) return false;
    const gateConfig = docMeta?.settings?.leadGate;
    if (!gateConfig || !gateConfig.enabled) return false;

    if (gateConfig.gateType === 'upfront') return true;
    if (gateConfig.gateType === 'after_pages' && currentPage > (gateConfig.pagesBeforeGate || 1)) {
      return true;
    }
    return false;
  };

  const handleLeadUnlocked = lead => {
    setIsLeadUnlocked(true);
    setUnlockedEmail(lead.email || '');
    if (onEvent) onEvent({ type: 'lead_captured', payload: lead });
    if (window.parent && isEmbedded && document.referrer) {
      try {
        const refOrigin = new URL(document.referrer).origin;
        if (isAllowedOrigin(refOrigin)) {
          window.parent.postMessage(
            {
              source: 'supershelf-viewer',
              type: 'lead_captured',
              payload: lead
            },
            refOrigin
          );
        }
      } catch (_) {}
    }
  };

  const toggleFullscreen = () => {
    if (!containerRef.current) return;
    if (!document.fullscreenElement) {
      containerRef.current.requestFullscreen().catch(err => console.warn(err));
      setIsFullscreen(true);
    } else {
      document.exitFullscreen().catch(err => console.warn(err));
      setIsFullscreen(false);
    }
  };

  // Access Denied / Auth Error UI
  // Telemetry: how long the reader stays on each page. The seconds are reported for the page the reader
  // is LEAVING (turning the page, hiding the tab, closing the viewer), so every page, the last one
  // included, gets its own time. Time while the tab is hidden is not counted.
  const dwellRef = useRef({ page: null, since: null });
  const reportDwell = useCallback(() => {
    const { page, since } = dwellRef.current;
    if (!page || !since) return;
    const seconds = Math.round((Date.now() - since) / 1000);
    if (seconds > 0) {
      reportAnalyticsEvent({
        documentId,
        sessionId: sessionIdRef.current,
        type: 'page_view',
        page,
        duration: seconds
      });
    }
  }, [documentId]);

  // Telemetry: "still here, on this page", for the dashboard's Live visitors. Silent while the tab is hidden.
  const reportHeartbeat = useCallback(() => {
    if (!sessionOpenRef.current || document.visibilityState === 'hidden') return;
    reportAnalyticsEvent({
      documentId,
      sessionId: sessionIdRef.current,
      type: 'heartbeat',
      page: currentPageRef.current
    });
  }, [documentId]);

  const docReady = Boolean(docMeta);
  useEffect(() => {
    if (!docReady) return;
    reportDwell(); // the page being left (nothing yet on the first call)
    dwellRef.current = { page: currentPage, since: Date.now() };
    reportHeartbeat(); // after the dwell, which names the page that was left
  }, [currentPage, docReady, reportDwell, reportHeartbeat]);

  useEffect(() => {
    const timer = setInterval(reportHeartbeat, HEARTBEAT_MS);
    return () => clearInterval(timer);
  }, [reportHeartbeat]);

  useEffect(() => {
    const pause = () => {
      reportDwell();
      dwellRef.current.since = null;
      flushAnalyticsNow();
    };
    const endSession = () => {
      reportDwell();
      dwellRef.current.since = null;
      if (!sessionOpenRef.current) return;
      reportAnalyticsEvent({ documentId, sessionId: sessionIdRef.current, type: 'session_end' });
    };
    const onPageHide = () => {
      endSession();
      flushAnalyticsNow();
    };
    const onVisibility = () => {
      if (document.visibilityState === 'hidden') return pause();
      if (dwellRef.current.page) dwellRef.current.since = Date.now();
      reportHeartbeat();
    };
    window.addEventListener('pagehide', onPageHide);
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      window.removeEventListener('pagehide', onPageHide);
      document.removeEventListener('visibilitychange', onVisibility);
      endSession(); // the viewer was closed inside the dashboard
      sessionOpenRef.current = false;
    };
  }, [documentId, reportDwell, reportHeartbeat]);

  // Telemetry: the lead form appeared for this reader (once per session), so the funnel can be measured.
  const gateActive = isGated();
  const gateReportedRef = useRef(false);
  useEffect(() => {
    if (gateActive && !gateReportedRef.current) {
      gateReportedRef.current = true;
      reportAnalyticsEvent({
        documentId,
        sessionId: sessionIdRef.current,
        type: 'lead_gate_shown',
        page: currentPage
      });
    }
  }, [gateActive, documentId, currentPage]);

  if (authError) {
    return (
      <div className="w-full h-full min-h-[500px] flex items-center justify-center bg-canvas p-6 text-ink font-sans">
        <div className="max-w-md w-full bg-panel border border-cerise/30 rounded-2xl p-8 text-center shadow-2xl relative overflow-hidden">
          <div className="w-16 h-16 mx-auto mb-4 rounded-2xl bg-cerise/10 border border-cerise/20 text-danger flex items-center justify-center">
            <Lock className="w-8 h-8" />
          </div>
          <span className="inline-block px-3 py-1 rounded-full bg-cerise/10 text-danger font-mono text-xs font-semibold mb-2">
            ACCESS_DENIED // 403
          </span>
          <h2 className="text-xl font-bold text-ink mb-2">Protected Document</h2>
          <p className="text-sm text-body mb-6 leading-relaxed">{authError.message}</p>
          <div className="p-3 bg-canvas/70 rounded-xl border border-line text-left text-xs font-mono text-body space-y-1">
            <div className="text-muted">{'// SuperShelf Zero-Trust Enforcement'}</div>
            <div>
              documentId: <span className="text-link">{documentId}</span>
            </div>
            <div>
              status: <span className="text-danger">Token signature invalid or expired</span>
            </div>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div
      ref={containerRef}
      onContextMenu={e => e.preventDefault()}
      className={`relative w-full h-full min-h-[600px] flex flex-col overflow-hidden select-none font-sans ${'bg-canvas text-ink'} ${docMeta?.settings?.preventTextSelection ? 'no-select' : ''}`}
    >
      {/* Top Toolbar */}
      <ViewerToolbar
        title={docMeta?.title}
        currentPage={currentPage}
        numPages={numPages}
        zoom={zoom}
        darkMode={darkMode}
        searchQuery={searchQuery}
        searchMatchesCount={searchMatches.length}
        currentMatchIndex={currentMatchIndex}
        allowDownload={allowDownload}
        allowPrint={allowPrint}
        onPrevPage={() => setCurrentPage(p => Math.max(1, p - 1))}
        onNextPage={() => setCurrentPage(p => Math.min(numPages, p + 1))}
        onSetPage={page => setCurrentPage(page)}
        onZoomIn={() => setZoom(z => Math.min(2.5, z + 0.15))}
        onZoomOut={() => setZoom(z => Math.max(0.6, z - 0.15))}
        onResetZoom={() => setZoom(1.1)}
        onToggleThumbnails={() => setShowThumbnails(!showThumbnails)}
        showThumbnails={showThumbnails}
        onToggleSearch={() => setShowSearch(!showSearch)}
        showSearch={showSearch}
        onSearchChange={handleSearch}
        onSearchNext={searchNext}
        onSearchPrev={searchPrev}
        onToggleFullscreen={toggleFullscreen}
        isFullscreen={isFullscreen}
        onToggleDarkMode={() => setDarkMode(!darkMode)}
        onDownload={() => {
          window.open(getDownloadUrl(documentId, token), '_blank');
        }}
        onPrint={() => {
          window.print();
        }}
      />

      {/* Main Canvas & Content Area */}
      <div className="relative flex-1 flex overflow-hidden">
        {/* Thumbnails Sidebar */}
        {showThumbnails && (
          <div className="w-48 bg-panel/90 border-r border-line p-3 overflow-y-auto space-y-3 z-10 shrink-0">
            <div className="text-[11px] font-semibold text-body uppercase tracking-wider mb-2">Pages ({numPages})</div>
            {Array.from({ length: numPages }).map((_, idx) => {
              const p = idx + 1;
              const isSelected = p === currentPage;
              return (
                <button
                  key={p}
                  onClick={() => setCurrentPage(p)}
                  className={`w-full p-2 rounded-xl text-left transition border flex flex-col items-center gap-1.5 ${
                    isSelected
                      ? 'bg-cerulean/20 border-cerulean text-link font-semibold shadow-lg'
                      : 'border-line hover:border-line-strong hover:bg-raised/60 text-body'
                  }`}
                >
                  <div className="w-full aspect-[1/1.3] bg-raised rounded-md border border-line-strong flex items-center justify-center text-xs">
                    <FileText className="w-6 h-6 opacity-40" />
                  </div>
                  <span className="text-xs">Page {p}</span>
                </button>
              );
            })}
          </div>
        )}

        {/* Scrollable Document Container */}
        <div className="flex-1 overflow-auto flex flex-col items-center justify-center p-4 sm:p-8 no-screen-capture">
          {/* Mobile Anti-Screenshot Guard Banner */}
          <div className="sm:hidden w-full max-w-sm mb-3 px-3 py-2 rounded-xl bg-panel/90 border border-line flex items-center justify-between shadow-lg">
            <div className="flex items-center gap-2">
              <Shield className={`w-4 h-4 ${mobileHoldGuard ? 'text-link' : 'text-link'}`} />
              <div className="text-left">
                <div className="text-xs font-semibold text-ink">Mobile Anti-Screenshot Guard</div>
                <div className="text-[10px] text-body">Defeats Power + Vol Down capture</div>
              </div>
            </div>
            <button
              onClick={e => {
                e.stopPropagation();
                const next = !mobileHoldGuard;
                setMobileHoldGuard(next);
                if (next) {
                  blurDocument(true);
                } else {
                  unblurDocument(true);
                }
              }}
              className={`px-2.5 py-1 rounded-lg text-[11px] font-bold border transition ${
                mobileHoldGuard
                  ? 'bg-regal/20 text-link border-cerulean/40 shadow-sm'
                  : 'bg-raised text-body border-line-strong hover:text-ink'
              }`}
            >
              {mobileHoldGuard ? 'ACTIVE (Hold to Read)' : 'ENABLE'}
            </button>
          </div>

          {loading ? (
            <div className="flex flex-col items-center gap-3 text-body">
              <div className="w-10 h-10 border-3 border-cerulean border-t-transparent rounded-full animate-spin" />
              <span className="text-xs font-mono uppercase tracking-widest">Streaming Encrypted Vectors...</span>
            </div>
          ) : (
            <div
              ref={pageContainerRef}
              onContextMenu={e => e.preventDefault()}
              onDragStart={e => e.preventDefault()}
              className={`relative pdf-page-container bg-white rounded-lg overflow-hidden ${
                isGated() ? 'filter blur-sm select-none' : ''
              }`}
            >
              <canvas ref={canvasRef} className={`block select-none ${isDocumentBlurred ? 'drm-instant-blur' : ''}`} />

              {/* Watermark Overlay */}
              {isWatermarkEnabled && (
                <WatermarkOverlay
                  text={watermarkText}
                  userEmail={effectiveUserEmail}
                  opacity={docMeta?.settings?.watermark?.opacity || 0.16}
                  angle={docMeta?.settings?.watermark?.angle || -30}
                />
              )}

              {/* Zero-Latency DRM Shield Overlay */}
              <div
                ref={shieldRef}
                onClick={e => {
                  e.stopPropagation();
                  // Shield click only clears if not capture-locked, or if focus has returned for > 500ms
                  if (!isCaptureLockedRef.current) {
                    unblurDocument(false);
                  } else if (document.hasFocus() && Date.now() - focusReturnTimeRef.current > 500) {
                    unblurDocument(true);
                  }
                }}
                style={{ display: isDocumentBlurred ? 'flex' : 'none' }}
                className="absolute inset-0 z-40 flex flex-col items-center justify-center bg-canvas/80 backdrop-blur-md select-none p-4 text-center transition-none"
              >
                <div
                  onClick={e => e.stopPropagation()}
                  className="px-6 py-5 rounded-xl bg-panel border border-malibu/40 shadow-2xl text-ink text-xs sm:text-sm font-medium flex flex-col items-center gap-3 max-w-sm"
                >
                  <div className="flex items-center gap-2.5">
                    <span className="w-2.5 h-2.5 rounded-full bg-malibu shrink-0" />
                    <span className="font-semibold text-ink">
                      {mobileHoldGuard
                        ? '📱 Hold Screen to Read (Anti-Screenshot Active)'
                        : 'Screen Capture Restricted by SuperShelf DRM'}
                    </span>
                  </div>
                  <p className="text-[11px] text-body leading-relaxed">
                    {mobileHoldGuard
                      ? 'Release finger or multi-touch instantly blurs to defeat Power+Vol capture'
                      : 'Screen capture shortcut detected. Protected canvas secured against capture.'}
                  </p>
                  {!mobileHoldGuard && (
                    <button
                      type="button"
                      id="drm-resume-reading-btn"
                      onClick={e => {
                        e.stopPropagation();
                        unblurDocument(true);
                      }}
                      className="mt-1 px-5 py-2 bg-primary hover:bg-primary-hover active:bg-cerulean/80 text-on-primary rounded-lg text-xs font-medium transition flex items-center gap-2 cursor-pointer"
                    >
                      <span>Resume Reading</span>
                      <span className="text-[10px] opacity-75 font-mono">(or press Esc)</span>
                    </button>
                  )}
                </div>
                <p className="text-[11px] text-muted mt-3 font-mono">
                  {mobileHoldGuard
                    ? 'Release finger or multi-touch instantly blurs'
                    : 'Click Resume Reading or press Escape to continue'}
                </p>
              </div>
            </div>
          )}

          {/* Lead Capture Gate Overlay (if active) */}
          {isGated() && (
            <LeadCaptureGate
              documentId={documentId}
              documentTitle={docMeta?.title}
              leadGateConfig={docMeta?.settings?.leadGate}
              currentPage={currentPage}
              onUnlocked={handleLeadUnlocked}
            />
          )}
        </div>
      </div>
    </div>
  );
}

/**
 * The reader is light by default and follows the page. The toolbar's sun/moon button switches it to
 * dark: `theme-dark` swaps the theme variables for everything inside, and `contents` keeps this
 * wrapper out of the layout.
 */
export default function SuperShelfViewer({ darkModeDefault = false, ...props }) {
  const [darkMode, setDarkMode] = useState(darkModeDefault);
  return (
    <div className={darkMode ? 'theme-dark contents' : 'contents'}>
      <SuperShelfViewerInner {...props} darkMode={darkMode} setDarkMode={setDarkMode} />
    </div>
  );
}
