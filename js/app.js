/* ================================================
   ANIMU — Application Core
   Personal anime collection with search & add
   ================================================ */

(function () {
  'use strict';

  /* ---- Default collection (first-time use) ---- */
  const DEFAULT_IDS = [
    265,     // 新世纪福音战士
    253,     // 星际牛仔
    1428,    // 钢之炼金术师 FULLMETAL ALCHEMIST
    400602,  // 葬送的芙莉莲
    245665,  // 鬼灭之刃
    55770,   // 进击的巨人
    21032,   // 全职猎人 (2011)
    340,     // 虫师
    770,     // 天元突破 红莲螺岩
    294993,  // 咒术回战
    9717,    // 魔法少女小圆
    183878,  // 紫罗兰永恒花园
  ];

  const STORAGE_KEY = 'anime_collection';
  const PLAYLIST_KEY = 'anime_playlists';
  const WATCHED_KEY = 'anime_watched';

  /* ---- Playlist management ---- */

  function loadPlaylists() {
    try {
      const raw = localStorage.getItem(PLAYLIST_KEY);
      if (raw) return JSON.parse(raw);
    } catch (_) {}
    // Migrate from old flat collection
    const oldIds = loadCollection();
    const data = { active: 'default', lists: { default: { title: '我的收藏', ids: oldIds } } };
    savePlaylists(data);
    localStorage.removeItem(STORAGE_KEY);
    return data;
  }

  function savePlaylists(data) {
    localStorage.setItem(PLAYLIST_KEY, JSON.stringify(data));
  }

  function getActivePlaylist() {
    const p = loadPlaylists();
    const list = p.lists[p.active] || p.lists['default'];
    // Repair if active or default missing
    if (!list) {
      p.lists['default'] = { title: '我的收藏', ids: DEFAULT_IDS.slice() };
      p.active = 'default';
      savePlaylists(p);
      return p.lists['default'];
    }
    return list;
  }

  function getActivePlaylistId() {
    return loadPlaylists().active;
  }

  function setActivePlaylistId(id) {
    const p = loadPlaylists();
    if (p.lists[id]) {
      p.active = id;
      savePlaylists(p);
    }
  }

  function getCollectionIds() {
    return getActivePlaylist().ids;
  }

  /* ---- Watched state ---- */

  function loadWatched() {
    try {
      const raw = localStorage.getItem(WATCHED_KEY);
      return raw ? JSON.parse(raw) : {};
    } catch (_) { return {}; }
  }

  function saveWatched(data) {
    localStorage.setItem(WATCHED_KEY, JSON.stringify(data));
  }

  function isWatched(subjectId, epId) {
    const w = loadWatched();
    return (w[subjectId] || []).includes(epId);
  }

  function toggleWatched(subjectId, epId) {
    const w = loadWatched();
    const list = w[subjectId] || [];
    if (list.includes(epId)) {
      w[subjectId] = list.filter(id => id !== epId);
    } else {
      w[subjectId] = [...list, epId];
    }
    saveWatched(w);
  }

  /* ---- DOM refs ---- */
  const $ = (s) => document.querySelector(s);
  const $$ = (s) => document.querySelectorAll(s);

  const preloader = $('#preloader');
  const preloaderBar = $('.preloader-bar');
  const preloaderPercent = $('.preloader-percent');
  const viewHome = $('#view-home');
  const viewDetail = $('#view-detail');
  const carousel = $('#carousel');
  const commentsOverlay = $('#comments-overlay');
  const commentsPanel = $('#comments-panel');
  const searchOverlay = $('#search-overlay');
  const searchInput = $('#search-input');
  const searchResults = $('#search-results');
  const btnSearch = $('#btn-search');
  const btnSearchClose = $('#search-close');

  /* ---- State ---- */
  let currentView = 'home';
  let currentSubject = null;
  let isDragging = false;
  let dragStartX = 0;
  let dragScrollStart = 0;
  let searchTimer = null;

  /* ---- Collection (localStorage) ---- */

  function loadCollection() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const ids = JSON.parse(raw);
        if (Array.isArray(ids) && ids.length > 0) return ids;
      }
    } catch (_) { /* corrupted, use defaults */ }
    // First visit: save defaults and return
    saveCollection(DEFAULT_IDS);
    return [...DEFAULT_IDS];
  }

  function saveCollection(ids) {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(ids));
  }

  function addToCollection(id) {
    const p = loadPlaylists();
    const list = p.lists[p.active] || p.lists['default'];
    if (list.ids.includes(id)) return;
    list.ids.unshift(id);
    savePlaylists(p);
    refreshCarousel(list.ids);
    markSearchItemAdded(id);
  }

  function removeFromCollection(id) {
    const p = loadPlaylists();
    const list = p.lists[p.active] || p.lists['default'];
    list.ids = list.ids.filter(i => i !== id);
    savePlaylists(p);
    refreshCarousel(list.ids);
  }

  function renamePlaylist(id, title) {
    const p = loadPlaylists();
    if (p.lists[id]) { p.lists[id].title = title; savePlaylists(p); }
  }

  function createPlaylist() {
    const p = loadPlaylists();
    const id = 'pl_' + Date.now();
    p.lists[id] = { title: '新建列表', ids: [] };
    p.active = id;
    savePlaylists(p);
    renderPlaylistTabs();
    refreshCarousel([]);
  }

  function deletePlaylist(id) {
    const p = loadPlaylists();
    if (id === 'default') return;
    delete p.lists[id];
    if (p.active === id) p.active = 'default';
    savePlaylists(p);
    renderPlaylistTabs();
    refreshCarousel(getActivePlaylist().ids);
  }

  function renderPlaylistTabs() {
    const container = document.getElementById('playlist-tabs');
    if (!container) return;
    const p = loadPlaylists();
    const activeId = p.active;
    container.innerHTML = Object.entries(p.lists).map(([id, list]) => `
      <div class="playlist-tab${id === activeId ? ' playlist-tab--active' : ''}" data-pl="${id}">
        <span class="playlist-tab-title">${escapeHtml(list.title)}</span>
        <span class="playlist-tab-edit" onclick="event.stopPropagation();APP.renamePlaylistPrompt('${id}')" title="重命名">✎</span>
        ${id !== 'default' ? `<span class="playlist-tab-del" onclick="event.stopPropagation();APP.deletePlaylist('${id}')">&times;</span>` : ''}
      </div>
    `).join('');

    // Click handlers
    container.querySelectorAll('.playlist-tab-title').forEach(el => {
      const tab = el.parentElement;
      tab.addEventListener('click', () => {
        const id = tab.getAttribute('data-pl');
        setActivePlaylistId(id);
        renderPlaylistTabs();
        refreshCarousel(getActivePlaylist().ids);
      });
    });
  }

  function renamePlaylistPrompt(id) {
    const p = loadPlaylists();
    const list = p.lists[id];
    if (!list) return;
    const name = prompt('重命名列表', list.title);
    if (name && name.trim()) {
      renamePlaylist(id, name.trim());
      renderPlaylistTabs();
    }
  }

  /* ===========================================================
     PRELOADER
     =========================================================== */

  function updatePreloader(percent) {
    const p = Math.min(percent, 100);
    preloaderBar.style.transform = `scaleX(${p / 100})`;
    preloaderPercent.textContent = Math.round(p) + '%';
  }

  function hidePreloader() {
    updatePreloader(100);
    setTimeout(() => {
      preloader.classList.add('preloader--hidden');
      setTimeout(revealCardImages, 200);
    }, 500);
  }

  /* ===========================================================
     ROUTER
     =========================================================== */

  function initRouter() {
    window.addEventListener('hashchange', handleRoute);
    handleRoute();
  }

  function handleRoute() {
    const hash = location.hash.slice(1) || 'home';
    if (hash === 'home') {
      showView('home');
    } else if (hash.startsWith('anime/')) {
      const id = parseInt(hash.split('/')[1]);
      if (id) showDetail(id);
    } else {
      location.hash = 'home';
    }
  }

  function navigate(hash) {
    if (location.hash.slice(1) === hash) {
      handleRoute();
    } else {
      location.hash = hash;
    }
  }

  /* ===========================================================
     VIEW TRANSITIONS
     =========================================================== */

  function showView(view) {
    if (currentView === view && view === 'home') return;
    if (currentView === view && view === 'detail') return;

    if (view === 'home') {
      viewDetail.classList.add('view--hidden', 'view--hidden-right');
      viewDetail.classList.remove('view--hidden-left');
      viewHome.classList.remove('view--hidden', 'view--hidden-left', 'view--hidden-right', 'view--hidden-fade');
      currentView = 'home';
      setTimeout(revealCardImages, 300);
    } else if (view === 'detail') {
      viewHome.classList.add('view--hidden', 'view--hidden-fade');
      viewDetail.classList.remove('view--hidden', 'view--hidden-right');
      viewDetail.classList.add('view--hidden-left');
      currentView = 'detail';
      requestAnimationFrame(() => {
        requestAnimationFrame(() => {
          viewDetail.classList.remove('view--hidden-left');
        });
      });
    }
  }

  /* ===========================================================
     CAROUSEL (Collection View)
     =========================================================== */

  async function refreshCarousel(ids) {
    if (ids.length === 0) {
      carousel.innerHTML = `
        <div style="display:flex;align-items:center;justify-content:center;width:100vw;height:60vh;">
          <div style="text-align:center;">
            <p style="font-size:2rem;color:var(--text-dim);margin-bottom:1.6rem;">收藏为空</p>
            <button onclick="document.getElementById('btn-search').click()"
              style="padding:1.2rem 2.8rem;border:1px solid rgba(0,0,0,0.2);border-radius:4rem;
                     font-size:1.4rem;color:#1a1a1a;letter-spacing:0.04em;cursor:pointer;
                     transition:background 0.3s,border-color 0.3s;"
              onmouseenter="this.style.background='rgba(0,0,0,0.04)';this.style.borderColor='rgba(0,0,0,0.35)';"
              onmouseleave="this.style.background='none';this.style.borderColor='rgba(0,0,0,0.2)';">
              + 搜索添加动画
            </button>
          </div>
        </div>`;
      return;
    }

    updatePreloader(10);
    let progress = 10;
    const progressTimer = setInterval(() => {
      progress += Math.random() * 12;
      if (progress > 85) progress = 85;
      updatePreloader(progress);
    }, 150);

    const animeList = await API.getSubjects(ids);
    clearInterval(progressTimer);
    updatePreloader(100);
    setTimeout(() => updatePreloader(0), 200);

    carousel.innerHTML = '';
    // Render in saved order
    ids.forEach((id, i) => {
      const subject = animeList.find(s => s.id === id);
      if (subject) carousel.appendChild(createCard(subject, i));
    });

    revealCardImages();

    if (animeList.length > 0) {
      requestAnimationFrame(() => {
        const firstCard = carousel.firstElementChild;
        if (firstCard) {
          carousel.scrollLeft = firstCard.offsetLeft - (carousel.clientWidth - firstCard.clientWidth) / 2;
        }
        // Update center scale for new cards
        setTimeout(updateCardScales, 100);
      });

      refreshAnimeDateMap().then(() => { if (calYear != null) renderCalendar(calYear, calMonth); });
    }
  }

  function formatCardTitle(title) {
    if (!title) return '';

    // Short titles: force single line via nowrap
    if (title.length <= 10) {
      return `<span class="card-title-main card-title-main--short">${escapeHtml(title)}</span>`;
    }

    // Rule 1: "第x季/期/部" suffix → new line
    const seasonRe = /^(.+?)\s*(第[一二三四五六七八九十\d]+[季期部])$/;
    const sm = title.match(seasonRe);
    if (sm) {
      return `<span class="card-title-main">${escapeHtml(sm[1])}</span>
              <span class="card-title-season">${escapeHtml(sm[2])}</span>`;
    }

    // Rule 2: punctuation/space/special char → break after it
    const breakRe = /[，。！？；：、""''（）【】《》,.!?;:'"()\[\]{}·～…—\s\-+@#$%^&*|\\/~`]/;
    const bm = title.match(breakRe);
    if (bm) {
      const idx = bm.index;
      return `<span class="card-title-main">${escapeHtml(title.substring(0, idx + 1))}</span><br><span class="card-title-main">${escapeHtml(title.substring(idx + 1))}</span>`;
    }

    return `<span class="card-title-main">${escapeHtml(title)}</span>`;
  }

  function createCard(subject, index) {
    const card = document.createElement('div');
    card.className = 'card';
    card.setAttribute('data-id', subject.id);

    const nameCn = subject.name_cn || subject.name;
    const nameOrig = subject.name_cn ? subject.name : '';
    const airDate = API.formatDateShort(API.getAirDate(subject));
    const imageUrl = API.getImageUrl(subject, 'common');
    const epCount = subject.eps || subject.total_episodes || '?';

    const titleHtml = formatCardTitle(nameCn);

    card.innerHTML = `
      <div class="card-inner">
        <div class="card-head">
          <div class="card-title">${titleHtml}</div>
          ${nameOrig ? `<div class="card-title-cn">${escapeHtml(nameOrig)}</div>` : ''}
        </div>
        <div class="card-image-wrap">
          <img class="card-image" src="${imageUrl}" alt="${escapeHtml(nameCn)}" loading="lazy"
               onerror="this.style.opacity='0';this.parentElement.style.background='rgba(0,0,0,0.04)';">
        </div>
        <div class="card-date">${airDate}</div>
        <div class="card-episodes">${epCount} 话</div>
      </div>
      <button class="card-drag" title="拖动排序" onmousedown="event.stopPropagation();APP.startReorder(event,${subject.id})">⠿</button>
      <button class="card-remove" title="从收藏中移除" onclick="event.stopPropagation();APP.removeAnime(${subject.id})">&times;</button>
    `;

    card.addEventListener('click', () => {
      if (!isDragging && carousel.getAttribute('data-dragged') !== 'true') {
        navigate('anime/' + subject.id);
      }
    });

    return card;
  }

  function revealCardImages() {
    const wraps = carousel.querySelectorAll('.card-image-wrap');
    wraps.forEach((wrap, i) => {
      setTimeout(() => {
        wrap.classList.add('card-image-wrap--revealed');
      }, i * 100);
    });
  }

  /* ---- Center-card scale effect ---- */

  function initCenterScale() {
    let rafId;
    carousel.addEventListener('scroll', () => {
      if (rafId) return;
      rafId = requestAnimationFrame(() => {
        rafId = null;
        updateCardScales();
      });
    }, { passive: true });

    // Initial call after render
    setTimeout(updateCardScales, 200);
  }

  function updateCardScales() {
    const cards = carousel.querySelectorAll('.card');
    if (!cards.length) return;

    const viewportCenter = carousel.scrollLeft + carousel.clientWidth / 2;

    cards.forEach(card => {
      const cardCenter = card.offsetLeft + card.offsetWidth / 2;
      const distance = Math.abs(cardCenter - viewportCenter);
      const maxDist = card.offsetWidth + parseFloat(getComputedStyle(carousel).gap || 0);

      // Normalized: 0 = centered, 1 = one card away
      const t = Math.min(distance / maxDist, 1.2);
      const scale = 1 - t * 0.1;   // center 1.0, edge 0.88
      const opacity = 1 - t * 0.25; // center 1.0, edge 0.75

      card.style.transform = `scale(${Math.max(0.85, scale)})`;
      card.style.opacity = Math.max(0.6, opacity);
    });
  }

  /* ---- Carousel drag-to-scroll ---- */

  function initCarouselDrag() {
    carousel.addEventListener('mousedown', onDragStart);
    carousel.addEventListener('mousemove', onDragMove);
    window.addEventListener('mouseup', onDragEnd);
    carousel.addEventListener('mouseleave', onDragEnd);
    carousel.addEventListener('touchstart', onDragStart, { passive: true });
    carousel.addEventListener('touchmove', onDragMove, { passive: true });
    carousel.addEventListener('touchend', onDragEnd);
  }

  function onDragStart(e) {
    isDragging = true;
    dragStartX = e.type === 'touchstart' ? e.touches[0].clientX : e.clientX;
    dragScrollStart = carousel.scrollLeft;
    carousel.classList.add('carousel--dragging');
  }

  function onDragMove(e) {
    if (!isDragging) return;
    const clientX = e.type === 'touchmove' ? e.touches[0].clientX : e.clientX;
    const dx = dragStartX - clientX;
    carousel.scrollLeft = dragScrollStart + dx;
    if (Math.abs(dx) > 5) carousel.setAttribute('data-dragged', 'true');
  }

  function onDragEnd() {
    if (isDragging) {
      setTimeout(() => carousel.removeAttribute('data-dragged'), 50);
      carousel.classList.remove('carousel--dragging');
    }
    isDragging = false;
  }

  /* ---- Carousel input ---- */

  function initKeyboardNav() {
    document.addEventListener('keydown', (e) => {
      if (currentView !== 'home') return;
      const cardEl = carousel.querySelector('.card');
      if (!cardEl) return;
      const gap = parseFloat(getComputedStyle(carousel).gap || 0);
      const scrollAmount = cardEl.clientWidth + gap;

      if (e.key === 'ArrowRight' || e.key === 'ArrowDown') {
        e.preventDefault();
        carousel.scrollBy({ left: scrollAmount, behavior: 'smooth' });
      } else if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') {
        e.preventDefault();
        carousel.scrollBy({ left: -scrollAmount, behavior: 'smooth' });
      }
    });
  }

  function initCarouselArrows() {
    const prevBtn = $('#carousel-prev');
    const nextBtn = $('#carousel-next');
    if (!prevBtn || !nextBtn) return;

    const scrollAmount = () => {
      const card = carousel.querySelector('.card');
      if (!card) return 400;
      return card.clientWidth + parseFloat(getComputedStyle(carousel).gap || 0);
    };

    prevBtn.addEventListener('click', () => carousel.scrollBy({ left: -scrollAmount(), behavior: 'smooth' }));
    nextBtn.addEventListener('click', () => carousel.scrollBy({ left: scrollAmount(), behavior: 'smooth' }));
  }

  function initWheelScroll() {
    const carouselArea = document.querySelector('.home-carousel-area');
    carousel.addEventListener('wheel', (e) => {
      if (currentView !== 'home') return;
      if (carouselArea && !carouselArea.contains(e.target)) return;
      e.preventDefault();
      carousel.scrollBy({ left: e.deltaY * 0.1, behavior: 'auto' });
    }, { passive: false });
  }

  /* ===========================================================
     DRAG-TO-REORDER
     =========================================================== */

  let reorderCard = null;
  let reorderStartX = 0;
  let reorderStartY = 0;
  let reorderClone = null;
  let reorderSiblings = [];

  function startReorder(e, id) {
    const card = e.target.closest('.card');
    if (!card) return;
    reorderCard = card;
    reorderStartX = e.clientX;
    reorderStartY = e.clientY;

    // Capture siblings for insertion calculation
    reorderSiblings = [...carousel.querySelectorAll('.card')].filter(c => c !== card);

    // Create a clone that follows the cursor
    reorderClone = card.cloneNode(true);
    reorderClone.style.position = 'fixed';
    reorderClone.style.pointerEvents = 'none';
    reorderClone.style.zIndex = '500';
    reorderClone.style.opacity = '0.9';
    reorderClone.style.transform = 'scale(1.04)';
    reorderClone.style.boxShadow = '0 16px 48px rgba(240,145,153,0.25)';
    reorderClone.style.transition = 'none';
    reorderClone.style.width = card.offsetWidth + 'px';
    reorderClone.style.height = card.offsetHeight + 'px';
    const rect = card.getBoundingClientRect();
    reorderClone.style.left = rect.left + 'px';
    reorderClone.style.top = rect.top + 'px';
    document.body.appendChild(reorderClone);

    card.style.opacity = '0.3';

    document.addEventListener('mousemove', onReorderMove);
    document.addEventListener('mouseup', onReorderEnd);
  }

  function onReorderMove(e) {
    if (!reorderClone) return;
    const dx = e.clientX - reorderStartX;
    const dy = e.clientY - reorderStartY;
    const rect = reorderCard.getBoundingClientRect();
    reorderClone.style.left = (rect.left + dx) + 'px';
    reorderClone.style.top = (rect.top + dy) + 'px';

    // Find insertion position
    const cloneCenter = rect.left + dx + rect.width / 2;
    let insertBefore = null;
    for (const sib of reorderSiblings) {
      const sibRect = sib.getBoundingClientRect();
      const sibCenter = sibRect.left + sibRect.width / 2;
      if (cloneCenter < sibCenter) {
        insertBefore = sib;
        break;
      }
    }

    if (insertBefore) {
      carousel.insertBefore(reorderCard, insertBefore);
      reorderSiblings = [...carousel.querySelectorAll('.card')].filter(c => c !== reorderCard);
    } else if (reorderCard !== carousel.lastElementChild) {
      carousel.appendChild(reorderCard);
    }
  }

  function onReorderEnd() {
    document.removeEventListener('mousemove', onReorderMove);
    document.removeEventListener('mouseup', onReorderEnd);

    if (reorderClone) {
      reorderClone.remove();
      reorderClone = null;
    }
    if (reorderCard) {
      reorderCard.style.opacity = '';
      reorderCard = null;
    }

    // Save new order
    const ids = [...carousel.querySelectorAll('.card')].map(c => parseInt(c.getAttribute('data-id')));
    const p = loadPlaylists();
    const list = p.lists[p.active] || p.lists['default'];
    list.ids = ids;
    savePlaylists(p);

    reorderSiblings = [];
    updateCardScales();
  }

  /* ===========================================================
     HOME TABS
     =========================================================== */

  function initHomeTabs() {
    const tabs = document.querySelectorAll('.home-tab');
    tabs.forEach(tab => {
      tab.addEventListener('click', () => {
        const target = tab.getAttribute('data-tab');
        tabs.forEach(t => t.classList.remove('home-tab--active'));
        tab.classList.add('home-tab--active');
        document.querySelectorAll('.home-section').forEach(s => s.classList.remove('home-section--active'));
        document.getElementById('section-' + target).classList.add('home-section--active');
        if (target === 'shelf') updateCardScales();
      });
    });
  }

  /* ===========================================================
     CALENDAR
     =========================================================== */

  let calYear, calMonth;
  let animeDateMap = {};

  async function refreshAnimeDateMap() {
    const ids = getCollectionIds();
    const map = {};
    const results = await Promise.allSettled(ids.map(id => API.getSubjectWithEpisodes(id)));
    results.forEach(r => {
      if (r.status !== 'fulfilled') return;
      const s = r.value;
      (s._episodes || []).forEach(ep => {
        if (ep.airdate && ep.airdate !== '0000-00-00') {
          const d = ep.airdate;
          if (!map[d]) map[d] = [];
          const label = (s.name_cn || s.name) + ' · EP' + (ep.sort || ep.ep);
          if (!map[d].find(x => x.label === label)) {
            map[d].push({ label, name: s.name_cn || s.name, ep: ep.sort || ep.ep, subjectId: s.id });
          }
        }
      });
    });
    animeDateMap = map;
  }

  function renderCalendar(year, month) {
    calYear = year;
    calMonth = month;
    const container = document.getElementById('home-calendar');
    if (!container) return;

    const today = new Date();
    const todayStr = `${today.getFullYear()}-${String(today.getMonth()+1).padStart(2,'0')}-${String(today.getDate()).padStart(2,'0')}`;
    const firstDay = new Date(year, month, 1);
    const lastDay = new Date(year, month + 1, 0);
    const startDow = firstDay.getDay();
    const daysInMonth = lastDay.getDate();
    const prevLastDay = new Date(year, month, 0).getDate();

    const weekdays = ['日','一','二','三','四','五','六'];
    const monthNames = ['1月','2月','3月','4月','5月','6月','7月','8月','9月','10月','11月','12月'];

    let cells = '';
    for (let i = startDow - 1; i >= 0; i--) {
      const d = prevLastDay - i;
      cells += `<div class="calendar-day calendar-day--other-month"><span>${d}</span></div>`;
    }

    for (let d = 1; d <= daysInMonth; d++) {
      const ds = `${year}-${String(month+1).padStart(2,'0')}-${String(d).padStart(2,'0')}`;
      const isToday = ds === todayStr;
      const animes = animeDateMap[ds] || [];
      const note = (loadNotes())[ds] || '';

      let labels = animes.map(a => {
        const n = a.name || '';
        return n.length > 5 ? n.slice(0, 5) + '...' : n;
      });
      if (!labels.length && note) labels = ['📝'];

      cells += `<div class="calendar-day${isToday ? ' calendar-day--today' : ''}"
        data-date="${ds}"
        onmouseenter="APP.showCalTip(event,'${ds}')"
        onmouseleave="APP.hideCalTip()"
        onclick="APP.openNote('${ds}')"><span>${d}</span>
        ${labels.map(l => `<span class="calendar-day-label">${escapeHtml(l)}</span>`).join('')}</div>`;
    }

    const total = startDow + daysInMonth;
    const rem = total % 7 === 0 ? 0 : 7 - (total % 7);
    for (let d = 1; d <= rem; d++) {
      cells += `<div class="calendar-day calendar-day--other-month"><span>${d}</span></div>`;
    }

    container.innerHTML = `<div class="calendar-inner">
      <div class="calendar-header">
        <span class="calendar-month">${year}年 ${monthNames[month]}</span>
        <div class="calendar-nav">
          <button class="calendar-nav-btn" onclick="APP.goCal(-1)">←</button>
          <button class="calendar-nav-btn" onclick="APP.goCalToday()">●</button>
          <button class="calendar-nav-btn" onclick="APP.goCal(1)">→</button>
        </div>
      </div>
      <div class="calendar-weekdays">${weekdays.map(w => `<span class="calendar-weekday">${w}</span>`).join('')}</div>
      <div class="calendar-grid">${cells}</div>
    </div>`;
  }

  function goCal(delta) {
    let m = calMonth + delta, y = calYear;
    if (m < 0) { m = 11; y--; }
    if (m > 11) { m = 0; y++; }
    renderCalendar(y, m);
  }
  function goCalToday() { const n = new Date(); renderCalendar(n.getFullYear(), n.getMonth()); }

  function loadNotes() {
    try { return JSON.parse(localStorage.getItem('cal_notes') || '{}'); } catch (_) { return {}; }
  }
  function saveNotes(d) { localStorage.setItem('cal_notes', JSON.stringify(d)); }

  function openNote(dateStr) {
    const notes = loadNotes();
    const cur = notes[dateStr] || '';
    const animes = animeDateMap[dateStr] || [];
    const overlay = document.createElement('div');
    overlay.className = 'note-modal-overlay note-modal-overlay--visible';
    overlay.innerHTML = `<div class="note-modal">
      <div class="note-modal-title">${dateStr} 备注</div>
      ${animes.length ? `<div style="font-size:1.1rem;color:var(--accent);margin-bottom:0.8rem;">📺 ${animes.map(a=>a.label).join(' / ')}</div>` : ''}
      <textarea class="note-modal-input" id="ni">${escapeHtml(cur)}</textarea>
      <div class="note-modal-actions">
        ${cur ? '<button class="note-modal-btn note-modal-btn--delete" id="nd">删除</button>' : ''}
        <button class="note-modal-btn note-modal-btn--cancel" id="nc">取消</button>
        <button class="note-modal-btn note-modal-btn--save" id="ns">保存</button>
      </div></div>`;
    document.body.appendChild(overlay);
    overlay.addEventListener('click', e => { if (e.target === overlay) { overlay.classList.remove('note-modal-overlay--visible'); setTimeout(() => overlay.remove(), 300); } });
    overlay.querySelector('#nc').onclick = () => { overlay.classList.remove('note-modal-overlay--visible'); setTimeout(() => overlay.remove(), 300); };
    overlay.querySelector('#ns').onclick = () => {
      const v = overlay.querySelector('#ni').value.trim();
      const n = loadNotes();
      v ? n[dateStr] = v : delete n[dateStr];
      saveNotes(n);
      overlay.classList.remove('note-modal-overlay--visible');
      setTimeout(() => overlay.remove(), 300);
      renderCalendar(calYear, calMonth);
    };
    const db = overlay.querySelector('#nd');
    if (db) db.onclick = () => { const n = loadNotes(); delete n[dateStr]; saveNotes(n); overlay.classList.remove('note-modal-overlay--visible'); setTimeout(() => overlay.remove(), 300); renderCalendar(calYear, calMonth); };
    setTimeout(() => overlay.querySelector('#ni').focus(), 100);
  }

  function showCalTip(e, dateStr) {
    const tip = document.getElementById('calendar-tooltip');
    if (!tip) return;
    const note = (loadNotes())[dateStr] || '';
    const animes = animeDateMap[dateStr] || [];
    let h = `<div class="calendar-tooltip-date">${dateStr}</div>`;
    if (note) h += `<div class="calendar-tooltip-note">📝 ${escapeHtml(note)}</div>`;
    if (animes.length) h += `<div class="calendar-tooltip-anime">📺 ${animes.map(a=>a.label).join('<br>')}</div>`;
    if (!note && !animes.length) h += `<div style="color:var(--text-dim)">点击添加备注</div>`;
    tip.innerHTML = h;
    tip.classList.add('calendar-tooltip--visible');

    const cell = e.currentTarget;
    const r = cell.getBoundingClientRect();

    // Reset to measure natural size
    tip.style.transform = 'none';
    tip.style.left = '0px';
    tip.style.top = '0px';
    const tr = tip.getBoundingClientRect();

    // Center below cell
    let left = r.left + r.width / 2 - tr.width / 2;
    let top = r.bottom + 10;

    // Keep inside viewport
    if (left < 4) left = 4;
    if (left + tr.width > window.innerWidth - 4) left = window.innerWidth - tr.width - 4;
    //if (top + tr.height > window.innerHeight - 4) top = r.top - tr.height - 3;

    tip.style.left = left + 'px';
    tip.style.top = top + 'px';
  }

  function hideCalTip() {
    const tip = document.getElementById('calendar-tooltip');
    if (tip) tip.classList.remove('calendar-tooltip--visible');
  }

  /* ===========================================================
     SEARCH
     =========================================================== */

  function initSearch() {
    btnSearch.addEventListener('click', openSearch);
    btnSearchClose.addEventListener('click', closeSearch);
    searchOverlay.addEventListener('click', (e) => {
      if (e.target === searchOverlay) closeSearch();
    });

    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && searchOverlay.classList.contains('search-overlay--visible')) {
        closeSearch();
      }
      // Ctrl+K or / to open search
      if ((e.ctrlKey && e.key === 'k') || (e.key === '/' && document.activeElement === document.body)) {
        e.preventDefault();
        openSearch();
      }
    });

    searchInput.addEventListener('input', () => {
      clearTimeout(searchTimer);
      const q = searchInput.value.trim();
      if (!q) {
        searchResults.innerHTML = '<div class="search-empty">输入动画名称开始搜索</div>';
        return;
      }
      searchResults.innerHTML = '<div class="search-empty">搜索中...</div>';
      searchTimer = setTimeout(() => doSearch(q), 400);
    });
  }

  function openSearch() {
    searchOverlay.classList.add('search-overlay--visible');
    document.body.style.overflow = 'hidden';
    setTimeout(() => searchInput.focus(), 200);
  }

  function closeSearch() {
    searchOverlay.classList.remove('search-overlay--visible');
    document.body.style.overflow = '';
    searchInput.value = '';
    searchResults.innerHTML = '<div class="search-empty">输入动画名称开始搜索</div>';
  }

  async function doSearch(query) {
    try {
      const results = await API.searchSubjects(query, 12);
      const collection = getActivePlaylist().ids;

      if (results.length === 0) {
        searchResults.innerHTML = '<div class="search-empty">未找到相关动画，请尝试其他关键词</div>';
        return;
      }

      searchResults.innerHTML = results.map(item => {
        const nameCn = item.name_cn || item.name;
        const nameOrig = item.name_cn ? item.name : '';
        const date = API.formatDateShort(item.air_date || '');
        const imgUrl = item.images?.common || item.images?.grid || '';
        const imgSrc = imgUrl ? (imgUrl.startsWith('//') ? 'https:' + imgUrl : imgUrl.replace('http://', 'https://')) : '';
        const isAdded = collection.includes(item.id);

        return `
          <div class="search-result-item${isAdded ? ' search-result-item--added' : ''}" data-search-id="${item.id}">
            ${imgSrc ? `<img class="search-result-img" src="${imgSrc}" alt="" loading="lazy"
                  onerror="this.style.background='rgba(0,0,0,0.04)';">`
              : `<div class="search-result-img" style="background:rgba(0,0,0,0.04);"></div>`}
            <div class="search-result-info">
              <div class="search-result-name">${escapeHtml(nameCn)}</div>
              ${nameOrig ? `<div class="search-result-name" style="font-weight:400;color:var(--text-dim);">${escapeHtml(nameOrig)}</div>` : ''}
              <div class="search-result-meta">
                ${date !== '未定档' ? date + ' · ' : ''}${item.eps_count || item.eps || '?'} 话
                ${item.rating ? ' · 评分 ' + item.rating.score.toFixed(1) : ''}
              </div>
            </div>
            <button class="search-result-add${isAdded ? ' search-result-add--added' : ''}"
                    onclick="event.stopPropagation();${isAdded ? '' : `APP.addAnime(${item.id})`}"
                    ${isAdded ? 'disabled' : ''}>
              ${isAdded ? '已添加' : '＋ 添加'}
            </button>
          </div>
        `;
      }).join('');
    } catch (err) {
      searchResults.innerHTML = '<div class="search-empty">搜索失败，请重试</div>';
      console.error('Search error:', err);
    }
  }

  function markSearchItemAdded(id) {
    const item = searchResults.querySelector(`[data-search-id="${id}"]`);
    if (!item) return;
    item.classList.add('search-result-item--added');
    const btn = item.querySelector('.search-result-add');
    if (btn) {
      btn.classList.add('search-result-add--added');
      btn.textContent = '已添加';
      btn.disabled = true;
      btn.onclick = null;
    }
  }

  /* ===========================================================
     DETAIL VIEW
     =========================================================== */

  async function showDetail(id) {
    viewDetail.innerHTML = `
      <div class="detail">
        <div class="skeleton" style="width:10rem;height:2rem;margin-bottom:4.8rem;"></div>
        <div class="detail-hero">
          <div class="skeleton" style="width:36rem;aspect-ratio:3/4;"></div>
          <div>
            <div class="skeleton" style="width:80%;height:5rem;margin-bottom:2rem;"></div>
            <div class="skeleton" style="width:50%;height:2rem;margin-bottom:2rem;"></div>
            <div class="skeleton" style="width:100%;height:8rem;"></div>
          </div>
        </div>
      </div>
    `;
    showView('detail');
    viewDetail.scrollTop = 0;

    try {
      const subject = await API.getSubjectWithEpisodes(id);
      currentSubject = subject;
      renderDetail(subject);
    } catch (err) {
      console.error('Failed to load subject', id, err);
      viewDetail.innerHTML = renderError('加载失败',
        '无法获取该作品的详细信息，请检查网络后重试。',
        () => showDetail(id));
    }
  }

  function renderDetail(subject) {
    const nameCn = subject.name_cn || subject.name;
    const nameOrig = subject.name_cn ? subject.name : '';
    const imageUrl = API.getImageUrl(subject, 'large') || API.getImageUrl(subject, 'common');
    const airDate = API.formatDateShort(API.getAirDate(subject));
    const rating = subject.rating ? subject.rating.score.toFixed(1) : '-';
    const ratingCount = (subject.rating && subject.rating.total) ? subject.rating.total : 0;
    const rank = subject.rank || '-';
    const episodes = subject._episodes || [];
    const epCount = episodes.length || subject.eps || subject.total_episodes || '-';
    const summary = (subject.summary || '').replace(/\n/g, '<br>');
    const platform = subject.platform || '';

    viewDetail.innerHTML = `
      <div class="detail">
        <a class="detail-back" href="#home">
          <span class="detail-back-arrow">←</span> 返回作品列表
        </a>

        <div class="detail-hero">
          <img class="detail-cover" src="${imageUrl}" alt="${escapeHtml(nameCn)}"
               onerror="this.style.background='rgba(0,0,0,0.04)';this.style.minHeight='20rem';">

          <div class="detail-header-info">
            <div>
              <h1 class="detail-title">${escapeHtml(nameCn)}</h1>
              ${nameOrig ? `<div class="detail-title-cn">${escapeHtml(nameOrig)}</div>` : ''}
            </div>

            <div class="detail-meta">
              ${rating !== '-' ? `
              <div class="detail-meta-item">
                评分 <span class="detail-meta-value">${rating}</span>
              </div>` : ''}
              <div class="detail-meta-item">
                评分人数 <span class="detail-meta-value">${ratingCount.toLocaleString()}</span>
              </div>
              ${rank !== '-' ? `
              <div class="detail-meta-item">
                排名 <span class="detail-meta-value">#${rank}</span>
              </div>` : ''}
              <div class="detail-meta-item">
                话数 <span class="detail-meta-value">${epCount}</span>
              </div>
              <div class="detail-meta-item">
                ${platform ? `<span class="detail-meta-value">${escapeHtml(platform)}</span> · ` : ''}
                开播 <span class="detail-meta-value">${airDate}</span>
              </div>
            </div>

            ${summary ? `
            <div class="detail-summary" onclick="this.classList.toggle('detail-summary--expanded')">
              ${summary}
            </div>` : ''}

            <a href="${API.getSubjectUrl(subject.id)}" target="_blank" rel="noopener"
               style="font-size:1.3rem;color:var(--text-dim);text-decoration:underline;
                      text-underline-offset:0.4rem;margin-top:1rem;display:inline-block;">
              在 bangumi.tv 查看 →
            </a>
          </div>
        </div>

        ${episodes.length > 0 ? renderEpisodes(episodes, subject.id) : `
          <div class="episodes-section">
            <h2 class="episodes-section-title">剧集列表</h2>
            <p style="color:var(--text-dim);font-size:1.4rem;padding:2rem 0;">
              暂无剧集数据 ·
              <a href="${API.getSubjectUrl(subject.id)}" target="_blank" rel="noopener"
                 style="text-decoration:underline;text-underline-offset:0.3rem;">在 bangumi.tv 查看</a>
            </p>
          </div>
        `}
      </div>
    `;
  }

  function renderEpisodes(episodes, subjectId) {
    const sorted = [...episodes].sort((a, b) => a.sort - b.sort);

    const epCards = sorted.map(ep => {
      const epNum = ep.sort || ep.ep || 0;
      const epName = ep.name || `第${epNum}话`;
      const nameCn = ep.name_cn && ep.name_cn !== ep.name ? ep.name_cn : '';
      const airDate = API.formatDateShort(ep.airdate);
      const commentCount = ep.comment || 0;
      const duration = ep.duration || '';

      // 标题行：把编号、日文名、中文名拼成一行
      const titleParts = [escapeHtml(epName)];
      if (nameCn) titleParts.push(escapeHtml(nameCn));
      const fullTitle = titleParts.join(' / ');

      return `
        <div class="episode-card${isWatched(subjectId, ep.id) ? ' episode-card--watched' : ''}"
             id="ep-card-${ep.id}"
             onclick="APP.openEpisodePanel(${ep.id},${epNum},'${escapeAttr(ep.name_cn || ep.name)}',${commentCount},${subjectId},'${escapeAttr(airDate)}')">
          <span class="episode-num">${String(epNum).padStart(2, '0')}</span>
          <span class="episode-title" title="${escapeAttr(fullTitle)}">${fullTitle}</span>
          <div class="episode-meta">
            ${airDate !== '未定档' ? `<span>${airDate}</span>` : ''}
            ${duration ? `<span>${duration}</span>` : ''}
            <span class="episode-comment-badge" title="${commentCount} 条评论">
              <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/>
              </svg>
              ${commentCount}
            </span>
          </div>
        </div>
      `;
    }).join('');

    return `
      <div class="episodes-section">
        <h2 class="episodes-section-title">
          剧集列表
          <span class="episodes-section-count">共 ${episodes.length} 话</span>
        </h2>
        <div class="episodes-grid">
          ${epCards}
        </div>
      </div>
    `;
  }

  /* ===========================================================
     COMMENTS / EPISODE PANEL
     =========================================================== */

  async function openEpisodePanel(epId, epNum, epName, commentCount, subjectId, airDate) {
    commentsPanel.innerHTML = buildCommentsHeader(epNum, epName, airDate, subjectId, epId) + `
      <div class="comments-loading">正在抓取评论...</div>
    `;
    commentsOverlay.classList.add('comments-overlay--visible');
    document.body.style.overflow = 'hidden';

    try {
      const data = await API.getEpisodeComments(epId);
      if (data.error) throw new Error(data.error);
      const comments = data.comments || [];

      if (comments.length === 0) {
        commentsPanel.innerHTML = buildCommentsHeader(epNum, epName, airDate, subjectId, epId) + `
          <div class="comments-empty">
            <p>暂无评论</p>
            <a href="${API.getEpisodeUrl(epId)}" target="_blank" rel="noopener"
               style="display:inline-block;margin-top:2rem;font-size:1.3rem;color:var(--text-dim);
                      text-decoration:underline;text-underline-offset:0.4rem;">
              在 bangumi.tv 查看 →
            </a>
          </div>`;
        return;
      }

      const commentItems = comments.map(c => `
        <div class="comment-item">
          <div class="comment-user">
            <span class="comment-username">${escapeHtml(c.username)}</span>
            ${c.signature ? `<span class="comment-sign">${escapeHtml(c.signature)}</span>` : ''}
            <span class="comment-date">${c.date}</span>
          </div>
          <div class="comment-body">${escapeHtml(c.content)}</div>
          <a href="${c.url}" target="_blank" rel="noopener" class="comment-link">#${c.id}</a>
        </div>
      `).join('');

      commentsPanel.innerHTML = buildCommentsHeader(epNum, epName, airDate, subjectId, epId) + `
        <div class="comments-count">共 ${comments.length} 条评论</div>
        ${commentItems}
        <div style="text-align:center;padding:2rem;">
          <a href="${API.getEpisodeUrl(epId)}" target="_blank" rel="noopener"
             style="font-size:1.2rem;color:var(--text-dim);text-decoration:underline;text-underline-offset:0.4rem;">
            在 bangumi.tv 查看更多 →
          </a>
        </div>`;
    } catch (err) {
      commentsPanel.innerHTML = buildCommentsHeader(epNum, epName, airDate, subjectId, epId) + `
        <div class="comments-empty">
          <p>无法获取评论</p>
          <p style="font-size:1.2rem;margin-top:0.5rem;">${escapeHtml(err.message)}</p>
          <a href="${API.getEpisodeUrl(epId)}" target="_blank" rel="noopener"
             style="display:inline-block;margin-top:2rem;padding:1rem 2.4rem;border:1px solid rgba(0,0,0,0.2);
                    border-radius:4rem;font-size:1.3rem;color:#1a1a1a;
                    transition:background 0.3s,border-color 0.3s;"
             onmouseenter="this.style.background='rgba(0,0,0,0.04)';this.style.borderColor='rgba(0,0,0,0.4)';"
             onmouseleave="this.style.background='none';this.style.borderColor='rgba(0,0,0,0.2)';">
            在 bangumi.tv 查看 →
          </a>
        </div>`;
    }
  }

  function buildCommentsHeader(epNum, epName, airDate, subjectId, epId) {
    const watched = isWatched(subjectId, epId);
    return `
      <div class="comments-panel-header">
        <h3 class="comments-panel-title">评论</h3>
        <div style="display:flex;align-items:center;gap:1rem;">
          <button class="comments-watch-btn${watched ? ' comments-watch-btn--watched' : ''}"
                  id="watch-toggle-btn" onclick="APP.toggleWatch(${subjectId},${epId})">
            ${watched ? '🌸 已观看' : '标记已观看'}
          </button>
          <button class="comments-panel-close" onclick="APP.closePanel()">&times;</button>
        </div>
      </div>
      <div class="comments-panel-ep-title">
        第${epNum}话 · ${escapeHtml(epName)}
        ${airDate !== '未定档' ? ` · ${airDate}` : ''}
      </div>`;
  }

  function closePanel() {
    commentsOverlay.classList.remove('comments-overlay--visible');
    document.body.style.overflow = '';
  }

  function toggleWatch(subjectId, epId) {
    toggleWatched(subjectId, epId);
    const watched = isWatched(subjectId, epId);

    // Update the button in the panel
    const btn = document.getElementById('watch-toggle-btn');
    if (btn) {
      btn.textContent = watched ? '已观看' : '标记已观看';
      btn.classList.toggle('comments-watch-btn--watched', watched);
    }

    // Update the episode card in the grid
    const card = document.getElementById('ep-card-' + epId);
    if (card) {
      card.classList.toggle('episode-card--watched', watched);
    }
  }

  function initPanelOverlay() {
    commentsOverlay.addEventListener('click', (e) => {
      if (e.target === commentsOverlay) closePanel();
    });
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && commentsOverlay.classList.contains('comments-overlay--visible')) {
        closePanel();
      }
    });
  }

  /* ===========================================================
     ERROR RENDERING
     =========================================================== */

  function renderError(title, desc, onRetry) {
    window.__animeRetry = onRetry;
    return `
      <div class="detail" style="padding-top:calc(var(--header-h) + 6rem);">
        <a class="detail-back" href="#home">
          <span class="detail-back-arrow">←</span> 返回作品列表
        </a>
        <div class="error-state">
          <h2 class="error-state-title">${escapeHtml(title)}</h2>
          <p class="error-state-desc">${escapeHtml(desc)}</p>
          <button class="error-state-retry" onclick="window.__animeRetry&&window.__animeRetry()">重试</button>
        </div>
      </div>
    `;
  }

  /* ===========================================================
     UTILS
     =========================================================== */

  function escapeHtml(str) {
    const div = document.createElement('div');
    div.textContent = str;
    return div.innerHTML;
  }

  function escapeAttr(str) {
    return (str || '').replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }

  /* ===========================================================
     INIT
     =========================================================== */

  async function init() {
    // Init playlists
    const p = loadPlaylists();
    const collection = getActivePlaylist().ids;
    renderPlaylistTabs();

    updatePreloader(5);
    let progress = 5;
    const progressTimer = setInterval(() => {
      progress += Math.random() * 8;
      if (progress > 85) progress = 85;
      updatePreloader(progress);
    }, 150);

    // Fetch collection data
    const animeList = await API.getSubjects(collection);
    clearInterval(progressTimer);
    hidePreloader();

    // Render in saved order
    if (animeList.length > 0) {
      carousel.innerHTML = '';
      collection.forEach((id, i) => {
        const subject = animeList.find(s => s.id === id);
        if (subject) carousel.appendChild(createCard(subject, i));
      });
      revealCardImages();
      requestAnimationFrame(() => {
        const firstCard = carousel.firstElementChild;
        if (firstCard) {
          carousel.scrollLeft = firstCard.offsetLeft - (carousel.clientWidth - firstCard.clientWidth) / 2;
        }
      });
    } else {
      // Show empty state with search CTA
      carousel.innerHTML = `
        <div style="display:flex;align-items:center;justify-content:center;width:100%;height:60vh;min-width:100vw;">
          <div style="text-align:center;">
            <p style="font-size:2rem;color:var(--text-dim);margin-bottom:1.6rem;">收藏为空</p>
            <button id="empty-search-btn"
              style="padding:1.2rem 2.8rem;border:1px solid rgba(0,0,0,0.2);border-radius:4rem;
                     font-size:1.4rem;color:#1a1a1a;letter-spacing:0.04em;cursor:pointer;
                     transition:background 0.3s,border-color 0.3s;"
              onmouseenter="this.style.background='rgba(0,0,0,0.04)';this.style.borderColor='rgba(0,0,0,0.35)';"
              onmouseleave="this.style.background='none';this.style.borderColor='rgba(0,0,0,0.2)';">
              + 搜索添加动画
            </button>
          </div>
        </div>`;
      setTimeout(() => {
        const emptyBtn = document.getElementById('empty-search-btn');
        if (emptyBtn) emptyBtn.addEventListener('click', openSearch);
      }, 100);
    }

    // Calendar init
    const now = new Date();
    renderCalendar(now.getFullYear(), now.getMonth());
    refreshAnimeDateMap().then(() => { if (calYear != null) renderCalendar(calYear, calMonth); });

    // Tabs
    initHomeTabs();

    initRouter();
    initCarouselDrag();
    initKeyboardNav();
    initCarouselArrows();
    initWheelScroll();
    initCenterScale();
    initPanelOverlay();
    initSearch();
  }

  /* ---- Public API ---- */
  window.APP = {
    openEpisodePanel,
    closePanel,
    toggleWatch,
    addAnime: addToCollection,
    removeAnime: removeFromCollection,
    openSearch,
    startReorder,
    createPlaylist,
    deletePlaylist,
    renamePlaylistPrompt,
    openNote,
    showCalTip,
    hideCalTip,
    goCal,
    goCalToday,
  };

  /* ---- Start ---- */
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
