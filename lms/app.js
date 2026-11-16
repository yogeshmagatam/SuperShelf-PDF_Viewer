/**
 * EduSphere LMS — Academic Single Page Application Engine
 * Completely decoupled from SuperShelf.
 * SuperShelf API Key is strictly stored and handled on the server.
 * Permissions are configured solely in SuperShelf and enforced by the SuperShelf viewer.
 */

(function () {
  'use strict';

  const COURSE_METADATA = {
    doc_sec_arch_2026: {
      courseCode: 'CS-702',
      courseName: 'Zero-Trust Architecture & Enterprise Security',
      category: 'cybersecurity',
      instructor: 'Dr. Sarah Chen, CISSP',
      syllabus: [
        '1. Executive Summary & Zero-Trust Threat Model',
        '2. Cryptographic Token Signature Specifications',
        '3. Canvas Virtualization & Anti-Scraping Defenses',
        '4. Lead Capture Gates & Demand Generation',
        '5. Telemetry & Page-Level Engagement Heatmaps'
      ]
    },
    doc_pitch_deck: {
      courseCode: 'MBA-510',
      courseName: 'Venture Capital & High-Growth FinTech Operations',
      category: 'business',
      instructor: 'Prof. Marcus Vance',
      syllabus: [
        '1. The Problem: The Static PDF is Broken',
        '2. The Solution: SuperShelf Document Cloud',
        '3. Traction, Retention & Unit Economics',
        '4. Series A Valuation & Growth Roadmap'
      ]
    },
    doc_sdk_quickstart: {
      courseCode: 'SE-404',
      courseName: 'Cloud Document Infrastructure & SDK Architecture',
      category: 'cloud',
      instructor: 'Software Engineering Faculty',
      syllabus: [
        '1. Universal Client Embed Quickstart',
        '2. Backend Token Signing Architecture',
        '3. Leads & Analytics in the Dashboard'
      ]
    }
  };

  const state = {
    student: {
      id: 'LMS-9402',
      name: 'Alex Rivera',
      email: 'alex.rivera@edusphere.edu',
      role: 'Undergraduate Student'
    },
    ebooks: [],
    filteredEbooks: [],
    activeTab: 'library',
    viewMode: 'grid', // 'grid' or 'list'
    categoryFilter: 'all',
    searchQuery: '',
    activeViewerInstance: null,
    currentReadingDoc: null,
    sessionStartTime: null,
    dwellInterval: null,
    readingProgress: loadReadingProgress(),
    studentNotes: loadStudentNotes()
  };

  function loadReadingProgress() {
    try {
      const saved = localStorage.getItem('edusphere_reading_progress');
      if (saved) return JSON.parse(saved);
    } catch (_) {}
    return {};
  }

  function saveReadingProgress(docId, page, totalPages) {
    state.readingProgress[docId] = {
      currentPage: page,
      totalPages: totalPages,
      percent: Math.min(100, Math.round((page / totalPages) * 100)),
      lastReadAt: new Date().toISOString()
    };
    try {
      localStorage.setItem('edusphere_reading_progress', JSON.stringify(state.readingProgress));
    } catch (_) {}
  }

  function loadStudentNotes() {
    try {
      const saved = localStorage.getItem('edusphere_student_notes');
      if (saved) return JSON.parse(saved);
    } catch (_) {}
    return {};
  }

  // 1. LMS BACKEND CLIENT (No API keys exposed to browser)
  const LmsClient = {
    async fetchEbooks() {
      // 1. Fetch from LMS server proxy
      try {
        const res = await fetch('/api/ebooks');
        if (res.ok) {
          const data = await res.json();
          return data.ebooks || [];
        }
      } catch (_) {}

      // 2. Direct fetch fallback if running on standard ports
      try {
        const res = await fetch('http://localhost:5000/api/ebooks');
        if (res.ok) {
          const data = await res.json();
          return data.ebooks || [];
        }
      } catch (_) {}

      throw new Error('Unable to connect to LMS backend server.');
    },

    async requestReadingToken(documentId) {
      // Request viewing token from LMS backend (the backend uses the SuperShelf API key)
      const res = await fetch(`/api/ebooks/${documentId}/token`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          documentId
        })
      });

      if (!res.ok) {
        const errJson = await res.json().catch(() => ({}));
        throw new Error(errJson.error || 'Failed to authorize document reading session');
      }

      return await res.json();
    }
  };

  // 2. INITIALIZATION
  document.addEventListener('DOMContentLoaded', () => {
    initApp();
  });

  async function initApp() {
    await loadEbooks();
    renderCoursesTab();
    if (window.lucide) window.lucide.createIcons();
  }

  async function loadEbooks() {
    const loadingEl = document.getElementById('ebooks-loading');
    const gridEl = document.getElementById('ebooks-grid');
    const listEl = document.getElementById('ebooks-list');

    if (loadingEl) loadingEl.classList.remove('hidden');
    if (gridEl) gridEl.classList.add('hidden');
    if (listEl) listEl.classList.add('hidden');

    try {
      const docs = await LmsClient.fetchEbooks();
      state.ebooks = docs;

      const totalCount = document.getElementById('stat-total-ebooks');
      const navCount = document.getElementById('nav-ebooks-count');
      if (totalCount) totalCount.textContent = docs.length;
      if (navCount) navCount.textContent = docs.length;

      applyFilters();
    } catch (err) {
      console.warn('LMS backend fetch failed, using seed course catalog:', err);
      state.ebooks = [
        {
          id: 'doc_sec_arch_2026',
          title: 'Enterprise Security & Zero-Trust Whitepaper',
          numPages: 5,
          fileSize: 342000
        },
        {
          id: 'doc_pitch_deck',
          title: 'SuperShelf Series A Investor Presentation',
          numPages: 4,
          fileSize: 520000
        },
        {
          id: 'doc_sdk_quickstart',
          title: 'SuperShelf SDK & Developer Guide',
          numPages: 3,
          fileSize: 210000
        }
      ];
      applyFilters();
    } finally {
      if (loadingEl) loadingEl.classList.add('hidden');
    }
  }

  function applyFilters() {
    let results = [...state.ebooks];

    // Search query filter
    if (state.searchQuery.trim()) {
      const q = state.searchQuery.toLowerCase();
      results = results.filter(d => {
        const title = (d.title || '').toLowerCase();
        const id = (d.id || '').toLowerCase();
        const meta = COURSE_METADATA[d.id] || {};
        const course = (meta.courseName || '').toLowerCase();
        const code = (meta.courseCode || '').toLowerCase();
        return title.includes(q) || id.includes(q) || course.includes(q) || code.includes(q);
      });
    }

    // Category filter
    if (state.categoryFilter !== 'all') {
      results = results.filter(d => {
        const meta = COURSE_METADATA[d.id];
        return meta && meta.category === state.categoryFilter;
      });
    }

    state.filteredEbooks = results;
    renderEbooks();
  }

  function renderEbooks() {
    const gridEl = document.getElementById('ebooks-grid');
    const listEl = document.getElementById('ebooks-list');
    const listBody = document.getElementById('ebooks-list-body');

    if (state.viewMode === 'grid') {
      if (gridEl) gridEl.classList.remove('hidden');
      if (listEl) listEl.classList.add('hidden');
      renderGridView(gridEl);
    } else {
      if (gridEl) gridEl.classList.add('hidden');
      if (listEl) listEl.classList.remove('hidden');
      renderListView(listBody);
    }

    if (window.lucide) window.lucide.createIcons();
  }

  function formatBytes(bytes) {
    if (!bytes || bytes === 0) return '340 KB';
    const k = 1024;
    const sizes = ['Bytes', 'KB', 'MB', 'GB'];
    const i = Math.floor(Math.log(bytes) / Math.log(k));
    return parseFloat((bytes / Math.pow(k, i)).toFixed(1)) + ' ' + sizes[i];
  }

  // Render Grid View: Clean textbook cards without permissions UI
  function renderGridView(container) {
    if (!container) return;
    if (state.filteredEbooks.length === 0) {
      container.innerHTML = `
        <div class="col-span-full py-12 text-center text-slate-500">
          <i data-lucide="book-x" class="w-12 h-12 mx-auto mb-2 opacity-40"></i>
          <p class="text-sm font-semibold">No course e-books match your active search.</p>
          <button onclick="resetFilters()" class="mt-2 text-xs text-indigo-400 hover:underline">Reset Filters</button>
        </div>
      `;
      return;
    }

    const html = state.filteredEbooks
      .map(doc => {
        const meta = COURSE_METADATA[doc.id] || {
          courseCode: 'CS-GEN',
          courseName: 'Academic Curricula',
          instructor: 'Course Faculty',
          category: 'cloud'
        };

        const progress = state.readingProgress[doc.id] || { percent: 0, currentPage: 1 };

        const colorThemes = {
          cybersecurity: 'from-indigo-600 via-indigo-700 to-slate-900',
          business: 'from-emerald-600 via-teal-800 to-slate-900',
          cloud: 'from-blue-600 via-indigo-800 to-slate-900'
        };
        const gradient = colorThemes[meta.category] || colorThemes.cybersecurity;

        return `
        <div class="ebook-card rounded-2xl bg-slate-900 border border-slate-800 overflow-hidden flex flex-col justify-between shadow-lg">
          <!-- E-Book Cover Header -->
          <div class="relative h-44 bg-gradient-to-br ${gradient} p-5 flex flex-col justify-between overflow-hidden">
            <div class="absolute -right-6 -bottom-6 w-32 h-32 rounded-full bg-white/5 blur-xl pointer-events-none"></div>
            
            <div class="flex items-center justify-between z-10">
              <span class="px-2.5 py-1 rounded-lg bg-slate-950/70 backdrop-blur-md text-white font-mono font-bold text-[11px] border border-white/10 shadow-sm">
                ${meta.courseCode}
              </span>
              <span class="px-2 py-0.5 rounded-full bg-slate-950/60 text-slate-300 text-[10px] font-mono flex items-center gap-1 border border-white/10">
                <i data-lucide="file-text" class="w-3 h-3 text-indigo-400"></i> ${doc.numPages || 1} Pages
              </span>
            </div>

            <div class="z-10">
              <div class="text-[11px] font-semibold text-white/80 uppercase tracking-wider">${meta.courseName}</div>
              <h3 class="text-base font-extrabold text-white leading-snug drop-shadow-sm mt-0.5">${doc.title}</h3>
            </div>
          </div>

          <!-- E-Book Body -->
          <div class="p-5 flex-1 flex flex-col justify-between space-y-4">
            <div class="space-y-3">
              <div class="flex items-center justify-between text-xs text-slate-400">
                <span class="flex items-center gap-1"><i data-lucide="user" class="w-3.5 h-3.5"></i> ${meta.instructor}</span>
                <span class="font-mono text-[11px]">${formatBytes(doc.fileSize)}</span>
              </div>

              <!-- Student Reading Progress Bar -->
              <div class="space-y-1 pt-2 border-t border-slate-800">
                <div class="flex items-center justify-between text-[11px]">
                  <span class="text-slate-400">Reading Progress:</span>
                  <span class="font-mono font-semibold text-white">${progress.percent}%</span>
                </div>
                <div class="w-full bg-slate-950 h-1.5 rounded-full overflow-hidden border border-slate-800">
                  <div class="bg-indigo-500 h-full rounded-full transition-all" style="width: ${progress.percent}%;"></div>
                </div>
              </div>
            </div>

            <!-- Action Button -->
            <div class="pt-3 border-t border-slate-800">
              <button 
                onclick="openEbookInViewer('${doc.id}')"
                class="w-full py-2.5 px-4 rounded-xl bg-indigo-600 hover:bg-indigo-500 active:bg-indigo-700 text-white font-bold text-xs transition flex items-center justify-center gap-2 shadow-md shadow-indigo-600/30"
              >
                <i data-lucide="book-open" class="w-4 h-4"></i>
                <span>Study E-Book</span>
              </button>
            </div>
          </div>
        </div>
      `;
      })
      .join('');

    container.innerHTML = html;
  }

  // Render List View: Clean table without permissions column
  function renderListView(tbody) {
    if (!tbody) return;
    if (state.filteredEbooks.length === 0) {
      tbody.innerHTML = `<tr><td colspan="4" class="py-8 text-center text-slate-500">No course e-books match active search.</td></tr>`;
      return;
    }

    const html = state.filteredEbooks
      .map(doc => {
        const meta = COURSE_METADATA[doc.id] || { courseCode: 'CS-GEN', courseName: 'Academic Curricula' };
        const progress = state.readingProgress[doc.id] || { percent: 0, currentPage: 1 };

        return `
        <tr class="hover:bg-slate-800/40 transition">
          <td class="px-5 py-4">
            <div class="flex items-center gap-3">
              <span class="px-2 py-0.5 rounded font-mono font-bold text-[10px] bg-indigo-500/10 text-indigo-400 border border-indigo-500/20">
                ${meta.courseCode}
              </span>
              <div>
                <div class="font-bold text-white text-xs">${doc.title}</div>
                <div class="text-[11px] text-slate-400">${meta.courseName}</div>
              </div>
            </div>
          </td>
          <td class="px-5 py-4 font-mono text-slate-300">
            <div>${doc.numPages || 1} pages</div>
            <div class="text-[10px] text-slate-500">${formatBytes(doc.fileSize)}</div>
          </td>
          <td class="px-5 py-4">
            <div class="w-32 space-y-1">
              <div class="flex justify-between text-[10px] font-mono">
                <span class="text-slate-400">Progress:</span>
                <span class="text-white">${progress.percent}%</span>
              </div>
              <div class="w-full bg-slate-950 h-1.5 rounded-full overflow-hidden border border-slate-800">
                <div class="bg-indigo-500 h-full rounded-full" style="width: ${progress.percent}%;"></div>
              </div>
            </div>
          </td>
          <td class="px-5 py-4 text-right">
            <button 
              onclick="openEbookInViewer('${doc.id}')"
              class="px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white font-semibold text-xs transition inline-flex items-center gap-1.5"
            >
              <i data-lucide="book-open" class="w-3.5 h-3.5"></i>
              <span>Study</span>
            </button>
          </td>
        </tr>
      `;
      })
      .join('');

    tbody.innerHTML = html;
  }

  // 3. ACCESSING E-BOOKS IN SUPERSHELF VIEWER
  // The SuperShelf viewer renders the document and enforces the permissions allocated to it in SuperShelf
  window.openEbookInViewer = async function (documentId) {
    const doc = state.ebooks.find(d => d.id === documentId);
    if (!doc) {
      alert('Selected e-book could not be found.');
      return;
    }

    state.currentReadingDoc = doc;
    const meta = COURSE_METADATA[doc.id] || { courseCode: 'CS-GEN', syllabus: [] };

    // Update Reader Header
    const titleEl = document.getElementById('reader-doc-title');
    const courseTagEl = document.getElementById('reader-course-tag');
    if (titleEl) titleEl.textContent = doc.title;
    if (courseTagEl) courseTagEl.textContent = meta.courseCode;

    // Update Chapter Syllabus
    const tocList = document.getElementById('reader-toc-list');
    if (tocList) {
      if (meta.syllabus && meta.syllabus.length > 0) {
        tocList.innerHTML = meta.syllabus
          .map(
            (item, idx) => `
          <button onclick="jumpViewerToPage(${idx + 1})" class="w-full text-left p-2 rounded-lg hover:bg-slate-800 text-slate-300 hover:text-white transition flex items-center justify-between text-xs">
            <span class="truncate">${item}</span>
            <span class="font-mono text-[10px] text-slate-500">p.${idx + 1}</span>
          </button>
        `
          )
          .join('');
      } else {
        tocList.innerHTML = `<div class="text-slate-500 text-xs italic">Course document</div>`;
      }
    }

    // Load saved student notes
    const notesArea = document.getElementById('student-notes-area');
    if (notesArea) {
      notesArea.value = state.studentNotes[doc.id] || '';
    }

    // Switch view to reader
    document.getElementById('view-library').classList.add('hidden');
    document.getElementById('view-courses').classList.add('hidden');
    document.getElementById('view-reader').classList.remove('hidden');

    window.scrollTo({ top: 0, behavior: 'smooth' });
    startDwellTimer();

    // Request session token from LMS backend
    try {
      const mount = document.getElementById('supershelf-lms-viewer-mount');
      mount.innerHTML = `
        <div class="w-full h-[700px] flex flex-col items-center justify-center p-8 text-center space-y-3">
          <div class="w-10 h-10 border-3 border-indigo-500 border-t-transparent rounded-full animate-spin"></div>
          <div class="text-xs font-mono text-indigo-400 uppercase tracking-widest">
            Opening Document in SuperShelf Viewer...
          </div>
        </div>
      `;

      const session = await LmsClient.requestReadingToken(doc.id);
      const hostUrl = session.viewerHost || 'http://localhost:4000';

      // Mount SuperShelf PDF Viewer
      // Permissions are enforced automatically by the SuperShelf viewer based on the token.
      // In the LMS only, student watermarks ("student@edusphere.edu * Licensed Student copy") are disabled.
      if (typeof window.SuperShelf === 'function') {
        const viewer = await window.SuperShelf(
          {
            documentId: doc.id,
            token: session.token,
            hostUrl: hostUrl,
            watermark: '', // Explicitly ensure no watermark in LMS only
            darkMode: true,
            primaryColor: '#01b3ef',
            height: '740px',
            onEvent: evt => handleViewerEvent(evt)
          },
          '#supershelf-lms-viewer-mount'
        );

        state.activeViewerInstance = viewer;
      } else {
        mount.innerHTML = `
          <iframe 
            src="${hostUrl}/embed/${doc.id}?embedded=true&token=${session.token}&darkMode=true&watermark=" 
            style="width: 100%; height: 740px; border: none; border-radius: 12px;"
            title="SuperShelf PDF Viewer"
            allow="fullscreen"
          ></iframe>
        `;
      }
    } catch (err) {
      console.error('SuperShelf viewer error:', err);
      const mount = document.getElementById('supershelf-lms-viewer-mount');
      mount.innerHTML = `
        <div class="p-8 text-center space-y-3 bg-slate-900 border border-red-500/30 rounded-2xl m-4">
          <i data-lucide="alert-triangle" class="w-10 h-10 text-red-400 mx-auto"></i>
          <h3 class="text-base font-bold text-white">Error Loading Document</h3>
          <p class="text-xs text-slate-400 max-w-md mx-auto">${err.message}</p>
          <button onclick="closeReader()" class="px-4 py-2 bg-slate-800 rounded-xl text-xs text-white font-bold">
            Back to Library
          </button>
        </div>
      `;
    }

    if (window.lucide) window.lucide.createIcons();
  };

  function handleViewerEvent(event) {
    if (!event) return;
    const { type, payload } = event;

    if (type === 'page_change' && payload) {
      const { page, totalPages } = payload;
      const indicator = document.getElementById('reader-page-indicator');
      const bar = document.getElementById('reader-progress-bar');
      if (indicator) indicator.textContent = `Page ${page} of ${totalPages}`;
      if (bar) {
        const pct = Math.min(100, Math.round((page / totalPages) * 100));
        bar.style.width = `${pct}%`;
      }
      if (state.currentReadingDoc) {
        saveReadingProgress(state.currentReadingDoc.id, page, totalPages);
      }
    }
  }

  window.jumpViewerToPage = function (pageNum) {
    if (state.activeViewerInstance && typeof state.activeViewerInstance.setPage === 'function') {
      state.activeViewerInstance.setPage(pageNum);
    }
  };

  window.closeReader = function () {
    if (state.dwellInterval) clearInterval(state.dwellInterval);
    if (state.activeViewerInstance && typeof state.activeViewerInstance.destroy === 'function') {
      state.activeViewerInstance.destroy();
    }
    state.activeViewerInstance = null;
    state.currentReadingDoc = null;

    document.getElementById('view-reader').classList.add('hidden');
    document.getElementById('view-library').classList.remove('hidden');
    renderEbooks();
  };

  function startDwellTimer() {
    if (state.dwellInterval) clearInterval(state.dwellInterval);
    state.sessionStartTime = Date.now();
    const timerEl = document.getElementById('session-dwell-timer');

    state.dwellInterval = setInterval(() => {
      const elapsedSec = Math.floor((Date.now() - state.sessionStartTime) / 1000);
      const mins = String(Math.floor(elapsedSec / 60)).padStart(2, '0');
      const secs = String(elapsedSec % 60).padStart(2, '0');
      if (timerEl) timerEl.textContent = `${mins}:${secs}`;
    }, 1000);
  }

  window.saveStudentNotes = function () {
    if (!state.currentReadingDoc) return;
    const notesArea = document.getElementById('student-notes-area');
    if (!notesArea) return;
    state.studentNotes[state.currentReadingDoc.id] = notesArea.value;
    localStorage.setItem('edusphere_student_notes', JSON.stringify(state.studentNotes));
    alert('Study notes saved for this chapter.');
  };

  // 4. ENROLLED COURSES TAB
  function renderCoursesTab() {
    const container = document.getElementById('courses-grid');
    if (!container) return;

    const courses = [
      {
        id: 'CS-702',
        title: 'Zero-Trust Architecture & Enterprise Security',
        department: 'Computer Science & Cybersecurity',
        instructor: 'Dr. Sarah Chen',
        ebookId: 'doc_sec_arch_2026',
        ebookTitle: 'Enterprise Security & Zero-Trust Whitepaper',
        gradient: 'from-indigo-600 to-indigo-950'
      },
      {
        id: 'MBA-510',
        title: 'Venture Capital & High-Growth FinTech Operations',
        department: 'School of Management',
        instructor: 'Prof. Marcus Vance',
        ebookId: 'doc_pitch_deck',
        ebookTitle: 'SuperShelf Series A Investor Presentation',
        gradient: 'from-emerald-600 to-slate-900'
      },
      {
        id: 'SE-404',
        title: 'Cloud Document Infrastructure & SDK Architecture',
        department: 'Software Engineering',
        instructor: 'Software Engineering Faculty',
        ebookId: 'doc_sdk_quickstart',
        ebookTitle: 'SuperShelf SDK & Developer Guide',
        gradient: 'from-blue-600 to-slate-900'
      }
    ];

    container.innerHTML = courses
      .map(
        c => `
      <div class="rounded-2xl bg-slate-900 border border-slate-800 overflow-hidden shadow-xl flex flex-col justify-between">
        <div class="h-28 bg-gradient-to-r ${c.gradient} p-5 flex flex-col justify-between">
          <span class="px-2 py-0.5 rounded font-mono font-bold text-xs bg-black/40 text-white w-max border border-white/10">
            ${c.id}
          </span>
          <h3 class="text-base font-bold text-white drop-shadow">${c.title}</h3>
        </div>
        <div class="p-5 space-y-4 flex-1 flex flex-col justify-between">
          <div class="space-y-2 text-xs">
            <div class="flex items-center justify-between text-slate-400">
              <span>Department:</span>
              <span class="text-white">${c.department}</span>
            </div>
            <div class="flex items-center justify-between text-slate-400">
              <span>Instructor:</span>
              <span class="text-white">${c.instructor}</span>
            </div>
            <div class="flex items-center justify-between text-slate-400">
              <span>Assigned E-Book:</span>
              <span class="text-indigo-400 font-semibold truncate max-w-[150px]">${c.ebookTitle}</span>
            </div>
          </div>

          <div class="pt-3 border-t border-slate-800">
            <button onclick="openEbookInViewer('${c.ebookId}')" class="w-full py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 font-bold text-white text-xs transition flex items-center justify-center gap-2">
              <i data-lucide="book-open" class="w-4 h-4"></i>
              <span>Open Course E-Book</span>
            </button>
          </div>
        </div>
      </div>
    `
      )
      .join('');
  }

  // 5. NAVIGATION & EVENT HANDLERS
  window.navigateTo = function (tab) {
    state.activeTab = tab;

    document.querySelectorAll('.nav-tab').forEach(b => {
      b.classList.remove('active', 'bg-indigo-600/20', 'text-indigo-300', 'border-indigo-500/30');
      b.classList.add('text-slate-400');
    });

    const activeBtn = document.getElementById(`nav-btn-${tab}`);
    if (activeBtn) {
      activeBtn.classList.add('active', 'bg-indigo-600/20', 'text-indigo-300', 'border-indigo-500/30');
      activeBtn.classList.remove('text-slate-400');
    }

    document.getElementById('view-library').classList.toggle('hidden', tab !== 'library');
    document.getElementById('view-courses').classList.toggle('hidden', tab !== 'courses');
    document.getElementById('view-reader').classList.add('hidden');

    if (window.lucide) window.lucide.createIcons();
  };

  window.handleEbookSearch = function (val) {
    state.searchQuery = val;
    applyFilters();
  };

  window.setCategory = function (cat) {
    state.categoryFilter = cat;
    document.querySelectorAll('.category-pill').forEach(p => p.classList.remove('active'));
    event.target.classList.add('active');
    applyFilters();
  };

  window.resetFilters = function () {
    state.searchQuery = '';
    state.categoryFilter = 'all';
    const sInput = document.getElementById('ebook-search-input');
    if (sInput) sInput.value = '';
    applyFilters();
  };

  window.setViewMode = function (mode) {
    state.viewMode = mode;
    const gridBtn = document.getElementById('view-mode-grid');
    const listBtn = document.getElementById('view-mode-list');
    if (mode === 'grid') {
      gridBtn.classList.add('bg-indigo-600', 'text-white');
      listBtn.classList.remove('bg-indigo-600', 'text-white');
    } else {
      listBtn.classList.add('bg-indigo-600', 'text-white');
      gridBtn.classList.remove('bg-indigo-600', 'text-white');
    }
    renderEbooks();
  };

  window.refreshEbooks = async function () {
    await loadEbooks();
    alert('E-Books catalog refreshed.');
  };

  window.toggleReaderSidebar = function () {
    const sb = document.getElementById('reader-sidebar');
    const vc = document.getElementById('viewer-column');
    if (sb && vc) {
      const isHidden = sb.classList.contains('hidden');
      sb.classList.toggle('hidden');
      if (isHidden) {
        vc.className =
          'lg:col-span-3 rounded-2xl overflow-hidden border border-slate-800 shadow-2xl bg-slate-900 relative flex flex-col';
      } else {
        vc.className =
          'col-span-full rounded-2xl overflow-hidden border border-slate-800 shadow-2xl bg-slate-900 relative flex flex-col';
      }
    }
  };
})();
