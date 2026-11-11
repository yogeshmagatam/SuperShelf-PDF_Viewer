/**
 * SuperShelf Embeddable Client SDK
 * Version 1.0.0 (Production)
 *
 * Usage:
 * <script src="http://localhost:4000/sdk/supershelf.js"></script>
 * <script>
 *   SuperShelf({
 *     documentId: 'doc_sec_arch_2026',
 *     token: 'eyJhbG...', // Optional for public docs, required for private
 *     darkMode: true,
 *     primaryColor: '#6366f1'
 *   }, '#viewer-mount').then(viewer => {
 *     console.log('SuperShelf viewer initialized!', viewer);
 *   });
 * </script>
 */

(function (window, document) {
  'use strict';

  function getBaseUrl() {
    const scripts = document.getElementsByTagName('script');
    for (let i = 0; i < scripts.length; i++) {
      const src = scripts[i].src || '';
      if (src.includes('/sdk/supershelf.js') || src.includes('/sdk/viewer.min.js')) {
        const url = new URL(src);
        return `${url.protocol}//${url.host}`;
      }
    }
    return window.location.origin;
  }

  class SuperShelfViewerInstance {
    constructor(config, containerEl, iframe, targetOrigin = '*') {
      this.config = config;
      this.container = containerEl;
      this.iframe = iframe;
      this.targetOrigin = targetOrigin;
      this.eventListeners = {};

      this._setupPostMessageListener();
      this._setupHostSecurityListeners();
    }

    _setupHostSecurityListeners() {
      let isMetaDown = false;
      let _isShiftDown = false;

      const onKeyDown = e => {
        const key = e.key;
        const code = e.code || '';
        const keyCode = e.keyCode || e.which;

        // Meta / Windows key DOWN: Immediately lock-blur to defeat Win + PrintScreen and Win + Shift + S
        if (key === 'Meta' || code === 'MetaLeft' || code === 'MetaRight' || keyCode === 91 || keyCode === 92) {
          isMetaDown = true;
          this.sendAction('restrict_screen_capture');
          return;
        }

        // Shift key tracking
        if (key === 'Shift' || code === 'ShiftLeft' || code === 'ShiftRight' || keyCode === 16) {
          _isShiftDown = true;
          if (e.metaKey || isMetaDown) {
            this.sendAction('restrict_screen_capture');
          }
          return;
        }

        // PrintScreen / Win + PrintScreen
        if (key === 'PrintScreen' || code === 'PrintScreen' || keyCode === 44 || e.which === 44) {
          this.sendAction('restrict_screen_capture');
        }
        // Win + Shift + S
        else if (
          (key === 's' || key === 'S' || code === 'KeyS' || keyCode === 83) &&
          (e.metaKey || isMetaDown || (e.shiftKey && (e.metaKey || isMetaDown)))
        ) {
          this.sendAction('restrict_screen_capture');
        }
        // macOS screenshot shortcuts
        else if ((e.metaKey || isMetaDown) && e.shiftKey && ['3', '4', '5'].includes(key)) {
          this.sendAction('restrict_screen_capture');
        }
      };

      const onKeyUp = e => {
        const key = e.key;
        const code = e.code || '';
        const keyCode = e.keyCode || e.which;

        // Catch PrintScreen on keyup (Chromium dispatches keyup for PrintScreen)
        if (key === 'PrintScreen' || code === 'PrintScreen' || keyCode === 44 || e.which === 44) {
          this.sendAction('restrict_screen_capture');
          try {
            if (navigator.clipboard && navigator.clipboard.writeText) {
              navigator.clipboard.writeText('SuperShelf DRM Security: Screen capture is prohibited.').catch(() => {});
            }
          } catch (_) {}
          return;
        }

        if (key === 'Meta' || code === 'MetaLeft' || code === 'MetaRight' || keyCode === 91 || keyCode === 92)
          isMetaDown = false;
        if (key === 'Shift' || code === 'ShiftLeft' || code === 'ShiftRight' || keyCode === 16) _isShiftDown = false;
      };

      const onTouchStart = e => {
        // Mobile 3-finger screenshot gesture on host page
        if (e.touches && e.touches.length >= 3) {
          this.sendAction('restrict_screen_capture');
        }
      };

      const onBlur = () => {
        // Any window defocus lock-blurs the viewer
        this.sendAction('restrict_screen_capture');
      };

      window.addEventListener('keydown', onKeyDown, true);
      window.addEventListener('keyup', onKeyUp, true);
      window.addEventListener('touchstart', onTouchStart, { passive: true, capture: true });
      window.addEventListener('blur', onBlur);

      this.cleanupSecurityListeners = () => {
        window.removeEventListener('keydown', onKeyDown, true);
        window.removeEventListener('keyup', onKeyUp, true);
        window.removeEventListener('touchstart', onTouchStart, true);
        window.removeEventListener('blur', onBlur);
      };
    }

    _setupPostMessageListener() {
      this.messageHandler = event => {
        if (this.targetOrigin !== '*' && event.origin !== this.targetOrigin) return;
        if (!event.data || typeof event.data !== 'object') return;
        if (event.data.source !== 'supershelf-viewer') return;

        const { type, payload } = event.data;
        if (this.config.onEvent) {
          this.config.onEvent({ type, payload });
        }

        if (this.eventListeners[type]) {
          this.eventListeners[type].forEach(fn => fn(payload));
        }
      };

      window.addEventListener('message', this.messageHandler);
    }

    on(eventName, callback) {
      if (!this.eventListeners[eventName]) {
        this.eventListeners[eventName] = [];
      }
      this.eventListeners[eventName].push(callback);
      return this;
    }

    sendAction(action, data = {}) {
      if (this.iframe && this.iframe.contentWindow) {
        this.iframe.contentWindow.postMessage(
          {
            source: 'supershelf-host',
            action,
            data
          },
          this.targetOrigin
        );
      }
    }

    setPage(pageNumber) {
      this.sendAction('set_page', { page: pageNumber });
    }

    nextPage() {
      this.sendAction('next_page');
    }

    prevPage() {
      this.sendAction('prev_page');
    }

    zoomIn() {
      this.sendAction('zoom_in');
    }

    zoomOut() {
      this.sendAction('zoom_out');
    }

    search(query) {
      this.sendAction('search', { query });
    }

    toggleAiChat() {
      this.sendAction('toggle_ai_chat');
    }

    destroy() {
      window.removeEventListener('message', this.messageHandler);
      if (this.cleanupSecurityListeners) {
        this.cleanupSecurityListeners();
      }
      if (this.iframe && this.iframe.parentNode) {
        this.iframe.parentNode.removeChild(this.iframe);
      }
    }
  }

  function SuperShelf(config, targetElement) {
    return new Promise((resolve, reject) => {
      if (!config || !config.documentId) {
        return reject(new Error('[SuperShelf] config.documentId is required.'));
      }

      let container;
      if (typeof targetElement === 'string') {
        container = document.querySelector(targetElement);
      } else if (targetElement instanceof HTMLElement) {
        container = targetElement;
      } else {
        return reject(new Error('[SuperShelf] targetElement must be a CSS selector or HTMLElement.'));
      }

      if (!container) {
        return reject(new Error(`[SuperShelf] Container element not found: ${targetElement}`));
      }

      const baseUrl = config.hostUrl || getBaseUrl();
      const params = new URLSearchParams();
      params.set('embedded', 'true');
      if (config.token) params.set('token', config.token);
      if (config.darkMode !== undefined) params.set('darkMode', String(config.darkMode));
      if (config.primaryColor) params.set('primaryColor', encodeURIComponent(config.primaryColor));
      if (config.allowDownload !== undefined) params.set('allowDownload', String(config.allowDownload));
      if (config.allowPrint !== undefined) params.set('allowPrint', String(config.allowPrint));
      if (config.watermark) params.set('watermark', encodeURIComponent(config.watermark));
      if (config.showToolbar !== undefined) params.set('showToolbar', String(config.showToolbar));

      const embedUrl = `${baseUrl}/embed/${config.documentId}?${params.toString()}`;

      // Create responsive iframe container
      const iframe = document.createElement('iframe');
      iframe.src = embedUrl;
      iframe.title = `SuperShelf PDF Viewer - ${config.documentId}`;
      iframe.style.width = '100%';
      iframe.style.height = config.height || '100%';
      iframe.style.minHeight = config.minHeight || '600px';
      iframe.style.border = 'none';
      iframe.style.borderRadius = config.borderRadius || '8px';
      iframe.style.overflow = 'hidden';
      iframe.allow = 'fullscreen';

      container.innerHTML = '';
      container.appendChild(iframe);

      let targetOrigin = '*';
      try {
        targetOrigin = new URL(baseUrl).origin;
      } catch (_) {}

      const viewerInstance = new SuperShelfViewerInstance(config, container, iframe, targetOrigin);

      iframe.onload = () => {
        resolve(viewerInstance);
      };

      iframe.onerror = err => {
        reject(new Error(`[SuperShelf] Failed to load viewer: ${err}`));
      };
    });
  }

  // Expose global APIs
  window.SuperShelf = SuperShelf;
  window.CloudPDF = SuperShelf; // Compatibility alias
})(typeof window !== 'undefined' ? window : this, typeof document !== 'undefined' ? document : {});
