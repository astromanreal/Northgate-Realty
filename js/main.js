// ==========================================================================
// Northgate Realty — Smart Public Website Script
// Live Supabase data with safe DOM rendering, filters, lightbox & estimator.
// ==========================================================================

import { SUPABASE_URL, SUPABASE_ANON_KEY } from './config.js';

const IS_CONFIGURED =
  Boolean(SUPABASE_URL && SUPABASE_ANON_KEY) &&
  !SUPABASE_URL.includes('YOUR_SUPABASE_URL') &&
  !SUPABASE_ANON_KEY.includes('YOUR_SUPABASE_ANON_KEY');

const supabaseClient =
  IS_CONFIGURED && window.supabase
    ? window.supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY)
    : null;

const THEME_KEY = 'ng-theme';

// Local architectural fallback imagery mapped when a Supabase project has empty image_url
const FALLBACK_IMAGES = {
  oakridge: '/src/assets/images/project_oakridge_residences_1798357910634.jpg',
  harborview: '/src/assets/images/project_harborview_towers_1798357911195.jpg',
  meadow: '/src/assets/images/project_meadow_park_villas_1798357909877.jpg'
};
const FALLBACK_IMAGE_LIST = Object.values(FALLBACK_IMAGES);

function createEl(tag, className, text) {
  const el = document.createElement(tag);
  if (className) el.className = className;
  if (text !== undefined) el.textContent = text;
  return el;
}

function safeImageUrl(rawUrl, projectName = '', index = 0) {
  if (rawUrl && typeof rawUrl === 'string') {
    const trimmed = rawUrl.trim();
    if (trimmed.startsWith('/')) return trimmed;
    try {
      const parsed = new URL(trimmed);
      if (parsed.protocol === 'https:' || parsed.protocol === 'http:') return parsed.href;
    } catch {
      // Fall through to local fallback image
    }
  }

  const lower = String(projectName).toLowerCase();
  if (lower.includes('oakridge')) return FALLBACK_IMAGES.oakridge;
  if (lower.includes('harborview')) return FALLBACK_IMAGES.harborview;
  if (lower.includes('meadow')) return FALLBACK_IMAGES.meadow;
  return FALLBACK_IMAGE_LIST[index % FALLBACK_IMAGE_LIST.length];
}

function formatPrice(value) {
  const num = Number(value);
  if (Number.isNaN(num)) return String(value ?? '');
  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: 'USD',
    maximumFractionDigits: 0
  }).format(num);
}

function formatCompactPrice(value) {
  const num = Number(value);
  if (!num || Number.isNaN(num)) return '—';
  if (num >= 1000000) return `$${(num / 1000000).toFixed(2).replace(/\.00$/, '')}M`;
  return `$${Math.round(num / 1000)}K`;
}

function statusClass(status) {
  const s = String(status || '').toLowerCase();
  if (s === 'available') return 'status-available';
  if (s === 'booked' || s === 'reserved') return 'status-booked';
  return 'status-sold';
}

function formatStatus(status) {
  const s = String(status || '').toLowerCase();
  return s ? s.charAt(0).toUpperCase() + s.slice(1) : '';
}

/* --------------------------------------------------------------------------
   Shared UI: Theme Toggle, Sticky Header, Mobile Drawer, Scroll Reveals
   -------------------------------------------------------------------------- */
function setupThemeToggle() {
  const buttons = document.querySelectorAll('[data-theme-toggle]');
  if (!buttons.length) return;

  const syncLabels = (theme) => {
    const label = theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode';
    buttons.forEach((btn) => {
      btn.setAttribute('aria-label', label);
      btn.setAttribute('title', label);
      btn.setAttribute('aria-pressed', String(theme === 'dark'));
    });
  };

  syncLabels(document.documentElement.getAttribute('data-theme') === 'dark' ? 'dark' : 'light');

  buttons.forEach((btn) => {
    btn.addEventListener('click', () => {
      const next = document.documentElement.getAttribute('data-theme') === 'dark' ? 'light' : 'dark';
      document.documentElement.setAttribute('data-theme', next);
      try {
        localStorage.setItem(THEME_KEY, next);
      } catch {
        // Ignore storage errors
      }
      syncLabels(next);
    });
  });
}

function setupStickyHeader() {
  const header = document.querySelector('[data-site-header]');
  if (!header || header.classList.contains('is-solid')) return;

  const update = () => header.classList.toggle('is-scrolled', window.scrollY > 44);
  update();
  window.addEventListener('scroll', update, { passive: true });
}

function setupMobileMenu() {
  const toggle = document.querySelector('[data-nav-toggle]');
  const drawer = document.querySelector('[data-mobile-nav]');
  if (!toggle || !drawer) return;

  const close = () => {
    drawer.classList.remove('is-open');
    toggle.setAttribute('aria-expanded', 'false');
    toggle.setAttribute('aria-label', 'Open menu');
  };

  toggle.addEventListener('click', () => {
    const isOpen = drawer.classList.toggle('is-open');
    toggle.setAttribute('aria-expanded', String(isOpen));
    toggle.setAttribute('aria-label', isOpen ? 'Close menu' : 'Open menu');
  });

  drawer.querySelectorAll('a').forEach((link) => link.addEventListener('click', close));
  window.addEventListener('resize', () => {
    if (window.innerWidth > 768) close();
  });
}

function setupScrollReveals() {
  const nodes = document.querySelectorAll('.reveal');
  if (!nodes.length) return;

  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (reduced || !('IntersectionObserver' in window)) {
    nodes.forEach((n) => n.classList.add('is-visible'));
    return;
  }

  const observer = new IntersectionObserver(
    (entries) => {
      entries.forEach((entry) => {
        if (entry.isIntersecting) {
          entry.target.classList.add('is-visible');
          observer.unobserve(entry.target);
        }
      });
    },
    { threshold: 0.1 }
  );

  nodes.forEach((n) => observer.observe(n));
}

/* --------------------------------------------------------------------------
   Live Data Queries (Supabase)
   -------------------------------------------------------------------------- */
async function fetchProjectsWithSummary() {
  if (!supabaseClient) return [];

  const [{ data: projects, error: pErr }, { data: units, error: uErr }] = await Promise.all([
    supabaseClient
      .from('projects')
      .select('id, name, location, status, description, image_url')
      .order('created_at', { ascending: false }),
    supabaseClient.from('units').select('id, project_id, price, status')
  ]);

  if (pErr) throw new Error('Unable to load projects.');
  const safeUnits = uErr ? [] : units || [];

  return (projects || []).map((project) => {
    const projectUnits = safeUnits.filter((u) => u.project_id === project.id);
    const availableCount = projectUnits.filter((u) => String(u.status).toLowerCase() === 'available').length;
    const prices = projectUnits.map((u) => Number(u.price)).filter((n) => !Number.isNaN(n) && n > 0);
    return {
      ...project,
      totalUnits: projectUnits.length,
      availableUnits: availableCount,
      minPrice: prices.length ? Math.min(...prices) : 0
    };
  });
}

async function fetchProjectDetail(projectId) {
  if (!supabaseClient || !projectId) throw new Error('Missing project.');

  const [{ data: project, error: pErr }, { data: units, error: uErr }] = await Promise.all([
    supabaseClient
      .from('projects')
      .select('id, name, location, status, description, image_url')
      .eq('id', projectId)
      .single(),
    supabaseClient
      .from('units')
      .select('id, unit_number, configuration, size, price, status')
      .eq('project_id', projectId)
      .order('unit_number', { ascending: true })
  ]);

  if (pErr || !project) throw new Error('Project not found.');
  if (uErr) throw new Error('Unable to load units.');
  return { project, units: units || [] };
}

/* --------------------------------------------------------------------------
   Card Builder
   -------------------------------------------------------------------------- */
function buildProjectCard(project, index) {
  const card = createEl('a', 'project-card');
  card.href = `project-detail.html?id=${encodeURIComponent(project.id)}`;

  const media = createEl('div', 'project-card-media');
  const img = createEl('img');
  img.src = safeImageUrl(project.image_url, project.name, index);
  img.alt = project.name;
  img.loading = 'lazy';
  img.referrerPolicy = 'no-referrer';
  media.appendChild(img);

  const body = createEl('div', 'project-card-body');

  const meta = createEl('div', 'project-card-meta');
  meta.appendChild(createEl('span', '', project.location));
  const sep = createEl('span', 'meta-sep', '·');
  sep.setAttribute('aria-hidden', 'true');
  meta.appendChild(sep);
  meta.appendChild(createEl('span', '', project.status));
  body.appendChild(meta);

  body.appendChild(createEl('h3', 'project-card-title', project.name));
  if (project.description) {
    body.appendChild(createEl('p', 'project-card-desc', project.description));
  }

  const footer = createEl('div', 'project-card-footer');
  const summaryText = project.minPrice
    ? `From ${formatCompactPrice(project.minPrice)} · ${project.availableUnits} available`
    : `${project.totalUnits} listed ${project.totalUnits === 1 ? 'unit' : 'units'}`;
  footer.appendChild(createEl('span', 'project-card-price tabular', summaryText));
  footer.appendChild(createEl('span', 'project-card-link', 'View project'));
  body.appendChild(footer);

  card.appendChild(media);
  card.appendChild(body);
  return card;
}

/* --------------------------------------------------------------------------
   Home Page (Hero Search, Live Metrics Strip, Featured Projects)
   -------------------------------------------------------------------------- */
function animateCounter(el, target, prefix = '', suffix = '') {
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (reduced || target === 0) {
    el.textContent = `${prefix}${target}${suffix}`;
    return;
  }

  const duration = 900;
  const start = performance.now();
  const tick = (now) => {
    const p = Math.min((now - start) / duration, 1);
    const eased = 1 - Math.pow(1 - p, 3);
    el.textContent = `${prefix}${Math.round(target * eased)}${suffix}`;
    if (p < 1) requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
}

async function initHomePage() {
  const grid = document.querySelector('[data-home-projects]');
  const statsGrid = document.querySelector('[data-live-stats]');
  const searchForm = document.querySelector('[data-hero-search]');
  if (!grid && !statsGrid && !searchForm) return;

  try {
    const projects = await fetchProjectsWithSummary();

    // Populate Hero Search options from live data
    if (searchForm) {
      const locSelect = searchForm.querySelector('#search-location');
      const statusSelect = searchForm.querySelector('#search-status');
      if (locSelect) {
        [...new Set(projects.map((p) => p.location))].sort().forEach((loc) => {
          const opt = createEl('option', '', loc);
          opt.value = loc;
          locSelect.appendChild(opt);
        });
      }
      if (statusSelect) {
        [...new Set(projects.map((p) => p.status))].sort().forEach((st) => {
          const opt = createEl('option', '', st);
          opt.value = st;
          statusSelect.appendChild(opt);
        });
      }
      searchForm.addEventListener('submit', (e) => {
        e.preventDefault();
        const params = new URLSearchParams();
        if (locSelect?.value) params.set('location', locSelect.value);
        if (statusSelect?.value) params.set('status', statusSelect.value);
        const q = params.toString();
        window.location.href = q ? `projects.html?${q}` : 'projects.html';
      });
    }

    // Live Metrics Strip
    if (statsGrid) {
      const totalUnits = projects.reduce((sum, p) => sum + p.totalUnits, 0);
      const availableUnits = projects.reduce((sum, p) => sum + p.availableUnits, 0);
      const minPrices = projects.map((p) => p.minPrice).filter((n) => n > 0);
      const lowest = minPrices.length ? formatCompactPrice(Math.min(...minPrices)) : '—';

      statsGrid.textContent = '';
      [
        { label: 'Active Projects', value: projects.length, numeric: true },
        { label: 'Total Listed Units', value: totalUnits, numeric: true },
        { label: 'Available Now', value: availableUnits, numeric: true },
        { label: 'Starting Price', value: lowest, numeric: false }
      ].forEach((stat) => {
        const item = createEl('div', 'stat-item');
        const val = createEl('div', 'stat-value tabular', stat.numeric ? '0' : stat.value);
        item.appendChild(val);
        item.appendChild(createEl('div', 'stat-label', stat.label));
        statsGrid.appendChild(item);
        if (stat.numeric) animateCounter(val, stat.value);
      });
    }

    // Featured 3 Projects
    if (grid) {
      grid.textContent = '';
      if (!projects.length) {
        grid.appendChild(createEl('p', 'empty-state', 'No projects published yet. Add projects from /admin.'));
        return;
      }
      projects.slice(0, 3).forEach((p, idx) => grid.appendChild(buildProjectCard(p, idx)));
    }
  } catch {
    if (grid) {
      grid.textContent = '';
      grid.appendChild(createEl('p', 'empty-state', 'Could not load live projects right now. Check Supabase setup.'));
    }
  }
}

/* --------------------------------------------------------------------------
   Projects Page (Search, Location & Status Filters, Grid/List Toggle)
   -------------------------------------------------------------------------- */
async function initProjectsPage() {
  const grid = document.querySelector('[data-projects-list]');
  if (!grid) return;

  const searchInput = document.querySelector('[data-filter-search]');
  const locSelect = document.querySelector('[data-filter-location]');
  const statusSelect = document.querySelector('[data-filter-status]');
  const resetBtn = document.querySelector('[data-filter-reset]');
  const countEl = document.querySelector('[data-projects-count]');
  const viewButtons = document.querySelectorAll('[data-view-mode]');

  let allProjects = [];

  try {
    allProjects = await fetchProjectsWithSummary();
  } catch {
    grid.textContent = '';
    grid.appendChild(createEl('p', 'empty-state', 'Could not load projects right now. Check Supabase setup.'));
    return;
  }

  // Populate filter dropdowns
  [...new Set(allProjects.map((p) => p.location))].sort().forEach((loc) => {
    const opt = createEl('option', '', loc);
    opt.value = loc;
    locSelect?.appendChild(opt);
  });

  [...new Set(allProjects.map((p) => p.status))].sort().forEach((st) => {
    const opt = createEl('option', '', st);
    opt.value = st;
    statusSelect?.appendChild(opt);
  });

  // Read initial query params from hero search
  const params = new URLSearchParams(window.location.search);
  if (locSelect && params.get('location')) locSelect.value = params.get('location');
  if (statusSelect && params.get('status')) statusSelect.value = params.get('status');

  const render = () => {
    const term = (searchInput?.value || '').trim().toLowerCase();
    const loc = locSelect?.value || '';
    const st = statusSelect?.value || '';

    const filtered = allProjects.filter((p) => {
      if (loc && p.location !== loc) return false;
      if (st && p.status !== st) return false;
      if (term) {
        const hay = `${p.name} ${p.location} ${p.description || ''}`.toLowerCase();
        if (!hay.includes(term)) return false;
      }
      return true;
    });

    if (countEl) {
      countEl.textContent = `${filtered.length} ${filtered.length === 1 ? 'project' : 'projects'}`;
    }

    grid.textContent = '';
    if (!filtered.length) {
      grid.appendChild(createEl('p', 'empty-state', 'No projects match your current filters.'));
      return;
    }

    filtered.forEach((p, idx) => grid.appendChild(buildProjectCard(p, idx)));
  };

  searchInput?.addEventListener('input', render);
  locSelect?.addEventListener('change', render);
  statusSelect?.addEventListener('change', render);

  resetBtn?.addEventListener('click', () => {
    if (searchInput) searchInput.value = '';
    if (locSelect) locSelect.value = '';
    if (statusSelect) statusSelect.value = '';
    render();
  });

  viewButtons.forEach((btn) => {
    btn.addEventListener('click', () => {
      const mode = btn.getAttribute('data-view-mode');
      grid.classList.toggle('is-list', mode === 'list');
      viewButtons.forEach((b) => b.classList.toggle('is-active', b === btn));
    });
  });

  render();
}

/* --------------------------------------------------------------------------
   Project Detail Page (Hero + Lightbox + Filterable Units + EMI Estimator)
   -------------------------------------------------------------------------- */
function setupLightbox(imageSrc, altText) {
  const lightbox = document.querySelector('[data-lightbox]');
  const img = lightbox?.querySelector('img');
  const closeBtn = lightbox?.querySelector('[data-lightbox-close]');
  if (!lightbox || !img) return { open: () => {} };

  const close = () => {
    lightbox.hidden = true;
    img.src = '';
  };

  closeBtn?.addEventListener('click', close);
  lightbox.addEventListener('click', (e) => {
    if (e.target === lightbox) close();
  });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && !lightbox.hidden) close();
  });

  return {
    open: () => {
      img.src = imageSrc;
      img.alt = altText;
      lightbox.hidden = false;
    }
  };
}

function setupEmiEstimator(defaultPrice) {
  const priceInput = document.querySelector('#emi-price');
  const downInput = document.querySelector('#emi-down');
  const rateInput = document.querySelector('#emi-rate');
  const yearsInput = document.querySelector('#emi-years');
  const monthlyEl = document.querySelector('[data-emi-monthly]');
  const loanEl = document.querySelector('[data-emi-loan]');
  const interestEl = document.querySelector('[data-emi-interest]');
  if (!priceInput || !monthlyEl) return;

  if (defaultPrice > 0) priceInput.value = String(defaultPrice);

  const calculate = () => {
    const price = Math.max(0, Number(priceInput.value) || 0);
    const downPct = Math.min(90, Math.max(0, Number(downInput.value) || 0));
    const annualRate = Math.max(0, Number(rateInput.value) || 0);
    const years = Math.max(1, Number(yearsInput.value) || 1);

    const principal = price * (1 - downPct / 100);
    const months = years * 12;
    const r = annualRate / 12 / 100;

    let monthly = 0;
    if (r === 0) {
      monthly = principal / months;
    } else {
      monthly = (principal * r * Math.pow(1 + r, months)) / (Math.pow(1 + r, months) - 1);
    }

    const totalInterest = Math.max(0, monthly * months - principal);
    monthlyEl.textContent = formatPrice(monthly);
    if (loanEl) loanEl.textContent = formatPrice(principal);
    if (interestEl) interestEl.textContent = formatPrice(totalInterest);
  };

  [priceInput, downInput, rateInput, yearsInput].forEach((el) => el?.addEventListener('input', calculate));
  calculate();

  return (newPrice) => {
    priceInput.value = String(newPrice);
    calculate();
    priceInput.scrollIntoView({ behavior: 'smooth', block: 'center' });
  };
}

async function initProjectDetailPage() {
  const detailWrap = document.querySelector('[data-project-detail]');
  const unitsBody = document.querySelector('[data-units-rows]');
  if (!detailWrap || !unitsBody) return;

  const params = new URLSearchParams(window.location.search);
  const projectId = params.get('id');

  try {
    const { project, units } = await fetchProjectDetail(projectId);
    document.title = `${project.name} - Northgate Realty`;

    const crumb = document.querySelector('[data-breadcrumb-project]');
    if (crumb) crumb.textContent = project.name;

    const imgUrl = safeImageUrl(project.image_url, project.name, 0);
    const lightbox = setupLightbox(imgUrl, project.name);

    const availableCount = units.filter((u) => String(u.status).toLowerCase() === 'available').length;
    const bookedCount = units.filter((u) => String(u.status).toLowerCase() === 'booked').length;
    const prices = units.map((u) => Number(u.price)).filter((n) => !Number.isNaN(n) && n > 0);
    const minPrice = prices.length ? Math.min(...prices) : 0;

    // Build Project Hero
    const layout = createEl('div', 'detail-layout');
    const media = createEl('div', 'detail-media');
    const img = createEl('img');
    img.src = imgUrl;
    img.alt = project.name;
    img.referrerPolicy = 'no-referrer';
    media.appendChild(img);
    media.title = 'Click to view larger image';
    media.addEventListener('click', () => lightbox.open());

    const info = createEl('div', 'detail-info');
    info.appendChild(createEl('div', 'detail-kicker', `${project.location} · ${project.status}`));
    info.appendChild(createEl('h1', '', project.name));
    info.appendChild(createEl('p', '', project.description || 'No description provided yet.'));

    const metrics = createEl('div', 'detail-metrics');
    [
      { label: 'Total Units', value: String(units.length) },
      { label: 'Available', value: String(availableCount) },
      { label: 'Booked', value: String(bookedCount) },
      { label: 'Starting From', value: minPrice ? formatPrice(minPrice) : '—' }
    ].forEach((m) => {
      const pair = createEl('div', 'metric-pair');
      pair.appendChild(createEl('span', 'metric-label', m.label));
      pair.appendChild(createEl('span', 'metric-value tabular', m.value));
      metrics.appendChild(pair);
    });
    info.appendChild(metrics);

    const ctaRow = createEl('div', 'button-row');
    const enquireBtn = createEl('a', 'btn btn-primary', 'Enquire About Project');
    enquireBtn.href = `contact.html?project=${encodeURIComponent(project.name)}`;
    const backBtn = createEl('a', 'btn btn-secondary', 'All Projects');
    backBtn.href = 'projects.html';
    ctaRow.appendChild(enquireBtn);
    ctaRow.appendChild(backBtn);
    info.appendChild(ctaRow);

    layout.appendChild(media);
    layout.appendChild(info);
    detailWrap.textContent = '';
    detailWrap.appendChild(layout);

    // Quick EMI Estimator
    const setEmiPrice = setupEmiEstimator(minPrice || 400000);

    // Units filter & sort controls
    const configSelect = document.querySelector('[data-unit-filter-config]');
    const statusSelect = document.querySelector('[data-unit-filter-status]');
    const sortSelect = document.querySelector('[data-unit-sort]');
    const searchInput = document.querySelector('[data-unit-search]');

    [...new Set(units.map((u) => u.configuration))].sort().forEach((cfg) => {
      const opt = createEl('option', '', cfg);
      opt.value = cfg;
      configSelect?.appendChild(opt);
    });

    const renderUnits = () => {
      const term = (searchInput?.value || '').trim().toLowerCase();
      const cfg = configSelect?.value || '';
      const st = (statusSelect?.value || '').toLowerCase();
      const sort = sortSelect?.value || 'unit-asc';

      let list = units.filter((u) => {
        if (cfg && u.configuration !== cfg) return false;
        if (st && String(u.status).toLowerCase() !== st) return false;
        if (term && !`${u.unit_number} ${u.configuration}`.toLowerCase().includes(term)) return false;
        return true;
      });

      if (sort === 'price-asc') list = [...list].sort((a, b) => Number(a.price) - Number(b.price));
      if (sort === 'price-desc') list = [...list].sort((a, b) => Number(b.price) - Number(a.price));
      if (sort === 'unit-asc') list = [...list].sort((a, b) => String(a.unit_number).localeCompare(String(b.unit_number)));

      unitsBody.textContent = '';
      if (!list.length) {
        const tr = createEl('tr');
        const td = createEl('td', '', 'No units match the selected filters.');
        td.colSpan = 6;
        tr.appendChild(td);
        unitsBody.appendChild(tr);
        return;
      }

      list.forEach((unit) => {
        const tr = createEl('tr');
        tr.appendChild(createEl('td', 'tabular', unit.unit_number));
        tr.appendChild(createEl('td', '', unit.configuration));
        tr.appendChild(createEl('td', 'tabular', unit.size));
        tr.appendChild(createEl('td', 'tabular', formatPrice(unit.price)));

        const statusTd = createEl('td');
        statusTd.appendChild(createEl('span', statusClass(unit.status), formatStatus(unit.status)));
        tr.appendChild(statusTd);

        const actionsTd = createEl('td');
        const actions = createEl('div', 'table-actions');
        const calcBtn = createEl('button', 'btn btn-secondary btn-sm', 'Estimate');
        calcBtn.type = 'button';
        calcBtn.addEventListener('click', () => setEmiPrice?.(Number(unit.price) || 0));

        const enqLink = createEl('a', 'table-link', 'Enquire');
        enqLink.href = `contact.html?project=${encodeURIComponent(project.name)}&unit=${encodeURIComponent(unit.unit_number)}`;

        actions.appendChild(calcBtn);
        actions.appendChild(enqLink);
        actionsTd.appendChild(actions);
        tr.appendChild(actionsTd);

        unitsBody.appendChild(tr);
      });
    };

    [configSelect, statusSelect, sortSelect].forEach((el) => el?.addEventListener('change', renderUnits));
    searchInput?.addEventListener('input', renderUnits);
    renderUnits();
  } catch {
    detailWrap.textContent = '';
    detailWrap.appendChild(createEl('p', 'empty-state', 'Project could not be loaded. Check the link or return to Projects.'));
    unitsBody.textContent = '';
  }
}

/* --------------------------------------------------------------------------
   Contact Page (Live Supabase Enquiries Insert)
   -------------------------------------------------------------------------- */
function setupContactForm() {
  const form = document.querySelector('[data-contact-form]');
  const notice = document.querySelector('[data-form-notice]');
  if (!form || !notice) return;

  const params = new URLSearchParams(window.location.search);
  const project = params.get('project');
  const unit = params.get('unit');
  const msgEl = form.querySelector('#message');

  if (msgEl && project && !msgEl.value) {
    msgEl.value = unit
      ? `I would like more details about Unit ${unit} at ${project}.`
      : `I would like more details about ${project}.`;
  }

  const submitBtn = form.querySelector('button[type="submit"]');

  form.addEventListener('submit', async (event) => {
    event.preventDefault();

    const name = form.querySelector('#name').value.trim();
    const phone = form.querySelector('#phone').value.trim();
    const message = form.querySelector('#message').value.trim();

    if (!name || !phone || !message) {
      notice.textContent = 'Please complete your name, phone number, and message.';
      notice.hidden = false;
      return;
    }

    if (!supabaseClient) {
      notice.textContent = 'Add your Supabase URL and key in js/config.js to submit enquiries.';
      notice.hidden = false;
      return;
    }

    if (submitBtn) submitBtn.disabled = true;

    try {
      const { error } = await supabaseClient.from('enquiries').insert([{ name, phone, message }]);
      if (error) throw error;

      notice.textContent = `Thank you, ${name}. Your enquiry has been received and our team will contact you shortly.`;
      notice.hidden = false;
      form.reset();
    } catch {
      notice.textContent = 'Could not submit your enquiry right now. Please try again.';
      notice.hidden = false;
    } finally {
      if (submitBtn) submitBtn.disabled = false;
    }
  });
}

setupThemeToggle();
setupStickyHeader();
setupMobileMenu();
setupScrollReveals();
initHomePage();
initProjectsPage();
initProjectDetailPage();
setupContactForm();
