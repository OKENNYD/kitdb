(function () {
  const DATA = window.KITDB_DOCS;
  if (!DATA) return;

  const flatPages = DATA.groups.flatMap((g) => g.pages);
  const sidebarNav = document.getElementById('sidebarNav');
  const docContent = document.getElementById('docContent');
  const tocList = document.getElementById('tocList');
  const pagePager = document.getElementById('pagePager');
  const sidebar = document.getElementById('sidebar');
  const backdrop = document.getElementById('sidebarBackdrop');
  const menuToggle = document.getElementById('menuToggle');
  const themeToggle = document.getElementById('themeToggle');
  const iconSun = document.getElementById('iconSun');
  const iconMoon = document.getElementById('iconMoon');
  const searchTrigger = document.getElementById('searchTrigger');
  const searchModal = document.getElementById('searchModal');
  const searchInput = document.getElementById('searchInput');
  const searchResults = document.getElementById('searchResults');
  const searchClose = document.getElementById('searchClose');

  let currentPageId = 'overview';

  function escapeHtml(str) {
    return String(str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;');
  }

  // Lightweight zero-dependency syntax highlighter for TS/JS/Bash
  function highlightCode(code, lang) {
    const escaped = escapeHtml(code);
    if (lang === 'bash') {
      return escaped
        .replace(/(#[^\n]*)/g, '<span class="tok-com">$1</span>')
        .replace(/\b(npm|node|run|install|test|build)\b/g, '<span class="tok-kw">$1</span>');
    }
    const tokens = [];
    const stash = (cls, match) => {
      const idx = tokens.length;
      tokens.push(`<span class="${cls}">${match}</span>`);
      return `\u0000${idx}\u0000`;
    };
    let out = escaped
      .replace(/(\/\/[^\n]*|\/\*[\s\S]*?\*\/)/g, (m) => stash('tok-com', m))
      .replace(/('(?:\\.|[^'\\])*'|"(?:\\.|[^"\\])*"|`(?:\\.|[^`\\])*`)/g, (m) =>
        stash('tok-str', m)
      )
      .replace(
        /\b(import|export|from|const|let|var|async|await|return|new|try|catch|finally|throw|if|else|for|of|type|interface|as|function|delete|true|false|null|undefined)\b/g,
        '<span class="tok-kw">$1</span>'
      )
      .replace(
        /\b(KitDB|Schema|Decimal128|ObjectId|Buffer|Date|String|Number|Boolean|Promise|MongoSyncAdapter|PostgresSyncAdapter|FilesystemSyncAdapter|LocalAuthVault|KitJwt|KitValidationError|KitDuplicateKeyError|InferSchemaType)\b/g,
        '<span class="tok-type">$1</span>'
      )
      .replace(/\b(\d[\d_]*(?:\.\d+)?)\b/g, '<span class="tok-num">$1</span>');

    return out.replace(/\u0000(\d+)\u0000/g, (_, idx) => tokens[Number(idx)]);
  }

  function renderCodeBlock(spec) {
    const isTabbed = Array.isArray(spec.tabs);
    const tabs = isTabbed ? spec.tabs : [{ label: spec.lang || 'ts', lang: spec.lang || 'ts', code: spec.code }];
    const blockId = 'cb_' + Math.random().toString(36).slice(2, 9);

    const tabsHtml = tabs
      .map(
        (t, i) =>
          `<button class="code-tab${i === 0 ? ' active' : ''}" data-block="${blockId}" data-idx="${i}">${escapeHtml(t.label)}</button>`
      )
      .join('');

    const preHtml = tabs
      .map(
        (t, i) =>
          `<pre data-block="${blockId}" data-idx="${i}"${i === 0 ? '' : ' style="display:none"'}><code data-raw="${encodeURIComponent(t.code)}">${highlightCode(t.code, t.lang)}</code></pre>`
      )
      .join('');

    return `
      <div class="code-block" id="${blockId}">
        <div class="code-header">
          <div class="code-tabs">${tabsHtml}</div>
          <button class="copy-btn" data-copy-block="${blockId}">Copy</button>
        </div>
        ${preHtml}
      </div>
    `;
  }

  function renderSidebar() {
    sidebarNav.innerHTML = DATA.groups
      .map(
        (g) => `
        <div class="nav-group">
          <div class="nav-group-title">${escapeHtml(g.title)}</div>
          ${g.pages
            .map(
              (p) =>
                `<a href="#${p.id}" class="nav-link${p.id === currentPageId ? ' active' : ''}" data-page="${p.id}">${escapeHtml(p.title)}</a>`
            )
            .join('')}
        </div>
      `
      )
      .join('');
  }

  function renderPage(pageId, sectionAnchor) {
    const page = DATA.pages[pageId] || DATA.pages.overview;
    currentPageId = DATA.pages[pageId] ? pageId : 'overview';

    document.title = `${page.title} — KitDB Docs`;

    const sectionsHtml = page.sections
      .map((s) => {
        let block = `<section><h2 id="${s.id}">${escapeHtml(s.heading)}</h2>`;
        if (s.html) block += s.html;
        if (s.tabs) block += renderCodeBlock({ tabs: s.tabs });
        else if (s.code) block += renderCodeBlock(s.code);
        block += '</section>';
        return block;
      })
      .join('');

    docContent.innerHTML = `
      <div class="page-eyebrow">${escapeHtml(page.eyebrow)}</div>
      <h1>${escapeHtml(page.title)}</h1>
      <p class="page-lead">${escapeHtml(page.lead)}</p>
      ${sectionsHtml}
    `;

    // Render Right TOC
    tocList.innerHTML = page.sections
      .map((s) => `<li><a href="#${currentPageId}/${s.id}" data-anchor="${s.id}">${escapeHtml(s.heading)}</a></li>`)
      .join('');

    // Render Prev / Next Pager
    const idx = flatPages.findIndex((p) => p.id === currentPageId);
    const prev = idx > 0 ? flatPages[idx - 1] : null;
    const next = idx < flatPages.length - 1 ? flatPages[idx + 1] : null;
    pagePager.innerHTML = `
      ${
        prev
          ? `<a href="#${prev.id}" class="pager-btn prev" data-page="${prev.id}"><span class="pager-label">&larr; Previous</span><span class="pager-title">${escapeHtml(prev.title)}</span></a>`
          : '<span></span>'
      }
      ${
        next
          ? `<a href="#${next.id}" class="pager-btn next" data-page="${next.id}"><span class="pager-label">Next &rarr;</span><span class="pager-title">${escapeHtml(next.title)}</span></a>`
          : ''
      }
    `;

    renderSidebar();
    closeMobileSidebar();

    if (sectionAnchor) {
      const target = document.getElementById(sectionAnchor);
      if (target) target.scrollIntoView({ behavior: 'smooth' });
    } else {
      window.scrollTo({ top: 0 });
    }
  }

  function navigateToHash() {
    const raw = (window.location.hash || '#overview').replace(/^#/, '');
    const [pageId, anchor] = raw.split('/');
    renderPage(pageId || 'overview', anchor);
  }

  // Event delegation for page links, TOC anchors, code tabs, and copy buttons
  document.addEventListener('click', (e) => {
    const pageLink = e.target.closest('[data-page]');
    if (pageLink) {
      e.preventDefault();
      const targetPage = pageLink.getAttribute('data-page');
      window.location.hash = targetPage;
      return;
    }

    const anchorLink = e.target.closest('[data-anchor]');
    if (anchorLink) {
      e.preventDefault();
      const anchor = anchorLink.getAttribute('data-anchor');
      const el = document.getElementById(anchor);
      if (el) el.scrollIntoView({ behavior: 'smooth' });
      return;
    }

    const tabBtn = e.target.closest('.code-tab');
    if (tabBtn) {
      const blockId = tabBtn.getAttribute('data-block');
      const idx = tabBtn.getAttribute('data-idx');
      const block = document.getElementById(blockId);
      if (!block) return;
      block.querySelectorAll('.code-tab').forEach((b) => b.classList.toggle('active', b === tabBtn));
      block.querySelectorAll('pre').forEach((p) => {
        p.style.display = p.getAttribute('data-idx') === idx ? 'block' : 'none';
      });
      return;
    }

    const copyBtn = e.target.closest('[data-copy-block]');
    if (copyBtn) {
      const block = document.getElementById(copyBtn.getAttribute('data-copy-block'));
      if (!block) return;
      const visibleCode = Array.from(block.querySelectorAll('pre')).find((p) => p.style.display !== 'none')?.querySelector('code');
      if (!visibleCode) return;
      const text = decodeURIComponent(visibleCode.getAttribute('data-raw') || '');
      navigator.clipboard?.writeText(text).then(() => {
        copyBtn.textContent = 'Copied!';
        setTimeout(() => (copyBtn.textContent = 'Copy'), 1400);
      });
    }
  });

  // Theme Toggle
  function applyTheme(theme) {
    document.documentElement.setAttribute('data-theme', theme);
    localStorage.setItem('kitdb-docs-theme', theme);
    iconSun.style.display = theme === 'dark' ? 'block' : 'none';
    iconMoon.style.display = theme === 'light' ? 'block' : 'none';
  }
  applyTheme(localStorage.getItem('kitdb-docs-theme') || 'dark');
  themeToggle.addEventListener('click', () => {
    const next = document.documentElement.getAttribute('data-theme') === 'dark' ? 'light' : 'dark';
    applyTheme(next);
  });

  // Mobile Sidebar
  function closeMobileSidebar() {
    sidebar.classList.remove('open');
    backdrop.classList.remove('open');
  }
  menuToggle.addEventListener('click', () => {
    sidebar.classList.toggle('open');
    backdrop.classList.toggle('open');
  });
  backdrop.addEventListener('click', closeMobileSidebar);

  // Instant Search Index across all pages, sections, method signatures, and code
  const searchIndex = [];
  for (const p of flatPages) {
    const page = DATA.pages[p.id];
    if (!page) continue;
    for (const s of page.sections) {
      const temp = document.createElement('div');
      temp.innerHTML = s.html || '';
      const plainText = (temp.textContent || '').replace(/\s+/g, ' ').trim();
      const codeText = s.tabs
        ? s.tabs.map((t) => t.code).join(' ')
        : s.code
          ? s.code.code
          : '';
      searchIndex.push({
        pageId: p.id,
        pageTitle: page.title,
        sectionId: s.id,
        heading: s.heading,
        haystack: `${page.title} ${s.heading} ${plainText} ${codeText}`.toLowerCase(),
        snippet: plainText.slice(0, 140) || codeText.slice(0, 140),
      });
    }
  }

  function openSearch() {
    searchModal.hidden = false;
    searchInput.value = '';
    renderSearchResults('');
    setTimeout(() => searchInput.focus(), 10);
  }

  function closeSearch() {
    searchModal.hidden = true;
  }

  function renderSearchResults(query) {
    const q = query.trim().toLowerCase();
    const hits = q
      ? searchIndex.filter((item) =>
          q.split(/\s+/).every((term) => item.haystack.includes(term))
        )
      : searchIndex.slice(0, 8);

    if (hits.length === 0) {
      searchResults.innerHTML = `<div class="search-empty">No matches found for "${escapeHtml(query)}"</div>`;
      return;
    }

    searchResults.innerHTML = hits
      .slice(0, 14)
      .map(
        (h) => `
        <a href="#${h.pageId}/${h.sectionId}" class="search-hit" data-search-page="${h.pageId}" data-search-sec="${h.sectionId}">
          <div>
            <span class="search-hit-title">${escapeHtml(h.heading)}</span>
            <span class="search-hit-page">${escapeHtml(h.pageTitle)}</span>
          </div>
          <div class="search-hit-snippet">${escapeHtml(h.snippet)}</div>
        </a>
      `
      )
      .join('');
  }

  searchTrigger.addEventListener('click', openSearch);
  searchClose.addEventListener('click', closeSearch);
  searchModal.addEventListener('click', (e) => {
    if (e.target === searchModal) closeSearch();
  });
  searchInput.addEventListener('input', () => renderSearchResults(searchInput.value));
  searchResults.addEventListener('click', (e) => {
    const hit = e.target.closest('[data-search-page]');
    if (!hit) return;
    e.preventDefault();
    closeSearch();
    window.location.hash = `${hit.getAttribute('data-search-page')}/${hit.getAttribute('data-search-sec')}`;
  });

  document.addEventListener('keydown', (e) => {
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
      e.preventDefault();
      if (searchModal.hidden) openSearch();
      else closeSearch();
    } else if (e.key === 'Escape' && !searchModal.hidden) {
      closeSearch();
    }
  });

  window.addEventListener('hashchange', navigateToHash);
  navigateToHash();
})();
