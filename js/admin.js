// ==========================================================================
// Northgate Realty — Smart Admin Panel Script
// Supabase Auth + CRUD for Projects, Units, and Enquiries viewer.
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

function createEl(tag, className, text) {
  const el = document.createElement(tag);
  if (className) el.className = className;
  if (text !== undefined) el.textContent = text;
  return el;
}

function showNotice(el, message) {
  if (!el) return;
  el.textContent = message;
  el.hidden = !message;
}

function isValidImageUrl(rawUrl) {
  if (!rawUrl) return true;
  if (rawUrl.startsWith('/')) return true;
  try {
    const parsed = new URL(rawUrl);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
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

function formatDate(iso) {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
}

function statusClass(status) {
  const s = String(status || '').toLowerCase();
  if (s === 'available') return 'status-available';
  if (s === 'booked') return 'status-booked';
  return 'status-sold';
}

function formatStatus(status) {
  const s = String(status || '').toLowerCase();
  return s ? s.charAt(0).toUpperCase() + s.slice(1) : '';
}

function setupThemeToggle() {
  const buttons = document.querySelectorAll('[data-theme-toggle]');
  if (!buttons.length) return;

  const sync = (theme) => {
    const label = theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode';
    buttons.forEach((btn) => {
      btn.setAttribute('aria-label', label);
      btn.setAttribute('title', label);
      btn.setAttribute('aria-pressed', String(theme === 'dark'));
    });
  };

  sync(document.documentElement.getAttribute('data-theme') === 'dark' ? 'dark' : 'light');

  buttons.forEach((btn) => {
    btn.addEventListener('click', () => {
      const next = document.documentElement.getAttribute('data-theme') === 'dark' ? 'light' : 'dark';
      document.documentElement.setAttribute('data-theme', next);
      try {
        localStorage.setItem(THEME_KEY, next);
      } catch {
        // Ignore storage errors
      }
      sync(next);
    });
  });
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

function buildDeleteButton(onConfirm) {
  const btn = createEl('button', 'btn btn-danger btn-sm', 'Delete');
  btn.type = 'button';
  let armed = false;
  let timer = null;

  btn.addEventListener('click', async () => {
    if (!armed) {
      armed = true;
      btn.textContent = 'Confirm?';
      btn.className = 'btn btn-danger-solid btn-sm';
      timer = window.setTimeout(() => {
        armed = false;
        btn.textContent = 'Delete';
        btn.className = 'btn btn-danger btn-sm';
      }, 4000);
      return;
    }

    if (timer) window.clearTimeout(timer);
    btn.disabled = true;
    await onConfirm();
  });

  return btn;
}

async function requireSession(noticeEl) {
  if (!supabaseClient) {
    showNotice(noticeEl, 'Add your Supabase URL and key in js/config.js to use the admin panel.');
    return null;
  }

  const { data, error } = await supabaseClient.auth.getSession();
  if (error || !data?.session) {
    window.location.replace('login.html');
    return null;
  }

  return data.session;
}

function setupLogoutButtons() {
  const buttons = document.querySelectorAll('[data-logout-btn]');
  if (!buttons.length || !supabaseClient) return;

  buttons.forEach((btn) => {
    btn.addEventListener('click', async () => {
      btn.disabled = true;
      await supabaseClient.auth.signOut();
      window.location.replace('login.html');
    });
  });
}

/* --------------------------------------------------------------------------
   1. Login Page (admin/login.html)
   -------------------------------------------------------------------------- */
async function initLoginPage() {
  const form = document.querySelector('[data-login-form]');
  const notice = document.querySelector('[data-login-notice]');
  if (!form) return;

  const togglePw = form.querySelector('[data-toggle-password]');
  const pwInput = form.querySelector('#password');
  togglePw?.addEventListener('click', () => {
    const showing = pwInput.type === 'text';
    pwInput.type = showing ? 'password' : 'text';
    togglePw.textContent = showing ? 'Show' : 'Hide';
  });

  if (!supabaseClient) {
    showNotice(notice, 'Add your Supabase URL and key in js/config.js before signing in.');
    return;
  }

  const { data } = await supabaseClient.auth.getSession();
  if (data?.session) {
    window.location.replace('projects.html');
    return;
  }

  const submitBtn = form.querySelector('button[type="submit"]');

  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    const email = form.querySelector('#email').value.trim();
    const password = pwInput.value;

    if (!email || !password) {
      showNotice(notice, 'Please enter your email and password.');
      return;
    }

    if (submitBtn) submitBtn.disabled = true;
    showNotice(notice, '');

    try {
      const { error } = await supabaseClient.auth.signInWithPassword({ email, password });
      if (error) {
        showNotice(notice, 'Invalid email or password.');
        return;
      }
      window.location.replace('projects.html');
    } catch {
      showNotice(notice, 'Unable to sign in right now. Please try again.');
    } finally {
      if (submitBtn) submitBtn.disabled = false;
    }
  });
}

/* --------------------------------------------------------------------------
   2. Projects & Enquiries Page (admin/projects.html)
   -------------------------------------------------------------------------- */
async function initProjectsPage() {
  const form = document.querySelector('[data-project-form]');
  const tableBody = document.querySelector('[data-admin-projects-rows]');
  const notice = document.querySelector('[data-admin-notice]');
  if (!form || !tableBody) return;

  const session = await requireSession(notice);
  if (!session) {
    form.querySelectorAll('input, textarea, button').forEach((el) => {
      el.disabled = true;
    });
    return;
  }

  const formTitle = document.querySelector('[data-project-form-title]');
  const submitBtn = form.querySelector('button[type="submit"]');
  const cancelBtn = document.querySelector('[data-cancel-edit]');
  const idInput = form.querySelector('#project-id');
  const imageInput = form.querySelector('#image_url');
  const previewBox = document.querySelector('[data-image-preview]');
  const searchInput = document.querySelector('[data-admin-project-search]');
  const statsGrid = document.querySelector('[data-admin-stats]');
  const enquiriesList = document.querySelector('[data-enquiries-list]');

  const updatePreview = (rawUrl) => {
    if (!previewBox) return;
    const url = rawUrl.trim();
    previewBox.textContent = '';
    if (!url || !isValidImageUrl(url)) {
      previewBox.textContent = 'Image preview appears here';
      return;
    }
    const img = createEl('img');
    img.src = url;
    img.alt = 'Project preview';
    img.referrerPolicy = 'no-referrer';
    img.addEventListener('error', () => {
      previewBox.textContent = 'Unable to load preview';
    });
    previewBox.appendChild(img);
  };

  imageInput?.addEventListener('input', () => updatePreview(imageInput.value));

  const resetForm = () => {
    form.reset();
    idInput.value = '';
    updatePreview('');
    if (formTitle) formTitle.textContent = 'Add Project';
    if (submitBtn) submitBtn.textContent = 'Save Project';
    if (cancelBtn) cancelBtn.hidden = true;
  };

  cancelBtn?.addEventListener('click', () => {
    resetForm();
    showNotice(notice, '');
  });

  let cachedProjects = [];
  let cachedUnits = [];
  let cachedEnquiries = [];

  const renderStats = () => {
    if (!statsGrid) return;
    const available = cachedUnits.filter((u) => String(u.status).toLowerCase() === 'available').length;
    statsGrid.textContent = '';
    [
      { label: 'Projects', value: cachedProjects.length },
      { label: 'Total Units', value: cachedUnits.length },
      { label: 'Available Units', value: available },
      { label: 'Enquiries', value: cachedEnquiries.length }
    ].forEach((s) => {
      const item = createEl('div', 'stat-item');
      item.appendChild(createEl('div', 'stat-value tabular', String(s.value)));
      item.appendChild(createEl('div', 'stat-label', s.label));
      statsGrid.appendChild(item);
    });
  };

  const renderProjectsTable = () => {
    const term = (searchInput?.value || '').trim().toLowerCase();
    const list = cachedProjects.filter((p) => {
      if (!term) return true;
      return `${p.name} ${p.location} ${p.status}`.toLowerCase().includes(term);
    });

    tableBody.textContent = '';
    if (!list.length) {
      const tr = createEl('tr');
      const td = createEl('td', '', cachedProjects.length ? 'No matching projects.' : 'No projects added yet.');
      td.colSpan = 5;
      tr.appendChild(td);
      tableBody.appendChild(tr);
      return;
    }

    list.forEach((project) => {
      const tr = createEl('tr');
      const count = cachedUnits.filter((u) => u.project_id === project.id).length;

      const mediaTd = createEl('td');
      if (project.image_url && isValidImageUrl(project.image_url)) {
        const img = createEl('img', 'table-thumb');
        img.src = project.image_url;
        img.alt = project.name;
        img.referrerPolicy = 'no-referrer';
        mediaTd.appendChild(img);
      } else {
        mediaTd.appendChild(createEl('span', 'table-thumb-empty', 'None'));
      }
      tr.appendChild(mediaTd);

      tr.appendChild(createEl('td', '', project.name));
      tr.appendChild(createEl('td', '', `${project.location} · ${project.status}`));
      tr.appendChild(createEl('td', 'tabular', `${count} ${count === 1 ? 'unit' : 'units'}`));

      const actionsTd = createEl('td');
      const actions = createEl('div', 'table-actions');

      const unitsLink = createEl('a', 'btn btn-secondary btn-sm', 'Units');
      unitsLink.href = `units.html?project=${encodeURIComponent(project.id)}`;

      const editBtn = createEl('button', 'btn btn-secondary btn-sm', 'Edit');
      editBtn.type = 'button';
      editBtn.addEventListener('click', () => {
        idInput.value = project.id;
        form.querySelector('#name').value = project.name || '';
        form.querySelector('#location').value = project.location || '';
        form.querySelector('#status').value = project.status || '';
        form.querySelector('#description').value = project.description || '';
        imageInput.value = project.image_url || '';
        updatePreview(imageInput.value);
        if (formTitle) formTitle.textContent = 'Edit Project';
        if (submitBtn) submitBtn.textContent = 'Update Project';
        if (cancelBtn) cancelBtn.hidden = false;
        window.scrollTo({ top: 0, behavior: 'smooth' });
      });

      const deleteBtn = buildDeleteButton(async () => {
        const { error: deleteError } = await supabaseClient
          .from('projects')
          .delete()
          .eq('id', project.id);

        if (deleteError) {
          showNotice(notice, 'Could not delete project.');
          return;
        }

        if (idInput.value === project.id) resetForm();
        showNotice(notice, 'Project deleted.');
        await loadAll();
      });

      actions.appendChild(unitsLink);
      actions.appendChild(editBtn);
      actions.appendChild(deleteBtn);
      actionsTd.appendChild(actions);
      tr.appendChild(actionsTd);

      tableBody.appendChild(tr);
    });
  };

  const renderEnquiries = () => {
    if (!enquiriesList) return;
    enquiriesList.textContent = '';

    if (!cachedEnquiries.length) {
      enquiriesList.appendChild(createEl('p', 'empty-state', 'No enquiries submitted yet.'));
      return;
    }

    cachedEnquiries.forEach((enq) => {
      const card = createEl('div', 'enquiry-item');
      const body = createEl('div', 'enquiry-body');

      const meta = createEl('div', 'enquiry-meta');
      meta.appendChild(createEl('span', 'enquiry-name', enq.name));
      meta.appendChild(createEl('span', 'meta-sep', '·'));
      meta.appendChild(createEl('span', 'tabular', enq.phone));
      if (enq.created_at) {
        meta.appendChild(createEl('span', 'meta-sep', '·'));
        meta.appendChild(createEl('span', '', formatDate(enq.created_at)));
      }
      body.appendChild(meta);
      body.appendChild(createEl('p', '', enq.message));

      const delBtn = buildDeleteButton(async () => {
        const { error: deleteError } = await supabaseClient
          .from('enquiries')
          .delete()
          .eq('id', enq.id);

        if (deleteError) {
          showNotice(notice, 'Could not delete enquiry.');
          return;
        }

        showNotice(notice, 'Enquiry removed.');
        await loadAll();
      });

      card.appendChild(body);
      card.appendChild(delBtn);
      enquiriesList.appendChild(card);
    });
  };

  const loadAll = async () => {
    const [pRes, uRes, eRes] = await Promise.all([
      supabaseClient.from('projects').select('id, name, location, status, description, image_url').order('created_at', { ascending: false }),
      supabaseClient.from('units').select('id, project_id, status'),
      supabaseClient.from('enquiries').select('id, name, phone, message, created_at').order('created_at', { ascending: false })
    ]);

    if (pRes.error) {
      showNotice(notice, 'Could not load projects.');
      return;
    }

    cachedProjects = pRes.data || [];
    cachedUnits = uRes.error ? [] : uRes.data || [];
    cachedEnquiries = eRes.error ? [] : eRes.data || [];

    renderStats();
    renderProjectsTable();
    renderEnquiries();
  };

  searchInput?.addEventListener('input', renderProjectsTable);

  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    const editingId = idInput.value.trim();
    const payload = {
      name: form.querySelector('#name').value.trim(),
      location: form.querySelector('#location').value.trim(),
      status: form.querySelector('#status').value.trim(),
      description: form.querySelector('#description').value.trim(),
      image_url: imageInput.value.trim()
    };

    if (!payload.name || !payload.location || !payload.status) {
      showNotice(notice, 'Name, location, and status are required.');
      return;
    }

    if (!isValidImageUrl(payload.image_url)) {
      showNotice(notice, 'Image URL must start with https://, http://, or /.');
      return;
    }

    if (submitBtn) submitBtn.disabled = true;

    try {
      const result = editingId
        ? await supabaseClient.from('projects').update(payload).eq('id', editingId)
        : await supabaseClient.from('projects').insert([payload]);

      if (result.error) {
        showNotice(notice, 'Could not save project.');
        return;
      }

      showNotice(notice, editingId ? 'Project updated.' : 'Project added.');
      resetForm();
      await loadAll();
    } catch {
      showNotice(notice, 'Could not save project.');
    } finally {
      if (submitBtn) submitBtn.disabled = false;
    }
  });

  await loadAll();
}

/* --------------------------------------------------------------------------
   3. Units Page (admin/units.html)
   -------------------------------------------------------------------------- */
async function initUnitsPage() {
  const projectSelect = document.querySelector('[data-project-select]');
  const form = document.querySelector('[data-unit-form]');
  const tableBody = document.querySelector('[data-admin-units-rows]');
  const notice = document.querySelector('[data-admin-notice]');
  if (!projectSelect || !form || !tableBody) return;

  const session = await requireSession(notice);
  if (!session) {
    projectSelect.disabled = true;
    form.querySelectorAll('input, select, button').forEach((el) => {
      el.disabled = true;
    });
    return;
  }

  const formTitle = document.querySelector('[data-unit-form-title]');
  const submitBtn = form.querySelector('button[type="submit"]');
  const cancelBtn = document.querySelector('[data-cancel-edit]');
  const idInput = form.querySelector('#unit-id');
  const statusFilter = document.querySelector('[data-admin-unit-filter]');
  const chipsWrap = document.querySelector('[data-unit-chips]');

  let currentUnits = [];

  const resetForm = () => {
    form.reset();
    idInput.value = '';
    if (formTitle) formTitle.textContent = 'Add Unit';
    if (submitBtn) submitBtn.textContent = 'Save Unit';
    if (cancelBtn) cancelBtn.hidden = true;
  };

  cancelBtn?.addEventListener('click', () => {
    resetForm();
    showNotice(notice, '');
  });

  const renderChips = () => {
    if (!chipsWrap) return;
    const avail = currentUnits.filter((u) => u.status === 'available').length;
    const booked = currentUnits.filter((u) => u.status === 'booked').length;
    const sold = currentUnits.filter((u) => u.status === 'sold').length;
    chipsWrap.textContent = '';

    [
      ['Total', currentUnits.length],
      ['Available', avail],
      ['Booked', booked],
      ['Sold', sold]
    ].forEach(([label, count]) => {
      const span = createEl('span', 'tabular');
      span.appendChild(createEl('strong', '', String(count)));
      span.appendChild(document.createTextNode(` ${label}`));
      chipsWrap.appendChild(span);
    });
  };

  const renderUnits = () => {
    const filterVal = (statusFilter?.value || '').toLowerCase();
    const list = currentUnits.filter((u) => !filterVal || String(u.status).toLowerCase() === filterVal);

    tableBody.textContent = '';
    if (!projectSelect.value) {
      const tr = createEl('tr');
      const td = createEl('td', '', 'Select a project to manage its units.');
      td.colSpan = 6;
      tr.appendChild(td);
      tableBody.appendChild(tr);
      return;
    }

    if (!list.length) {
      const tr = createEl('tr');
      const td = createEl('td', '', currentUnits.length ? 'No units match this status.' : 'No units added for this project yet.');
      td.colSpan = 6;
      tr.appendChild(td);
      tableBody.appendChild(tr);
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

      const editBtn = createEl('button', 'btn btn-secondary btn-sm', 'Edit');
      editBtn.type = 'button';
      editBtn.addEventListener('click', () => {
        idInput.value = unit.id;
        form.querySelector('#unit_number').value = unit.unit_number || '';
        form.querySelector('#configuration').value = unit.configuration || '';
        form.querySelector('#size').value = unit.size || '';
        form.querySelector('#price').value = String(unit.price ?? '');
        form.querySelector('#unit_status').value = unit.status || 'available';
        if (formTitle) formTitle.textContent = 'Edit Unit';
        if (submitBtn) submitBtn.textContent = 'Update Unit';
        if (cancelBtn) cancelBtn.hidden = false;
        window.scrollTo({ top: 0, behavior: 'smooth' });
      });

      const deleteBtn = buildDeleteButton(async () => {
        const { error: deleteError } = await supabaseClient
          .from('units')
          .delete()
          .eq('id', unit.id);

        if (deleteError) {
          showNotice(notice, 'Could not delete unit.');
          return;
        }

        if (idInput.value === unit.id) resetForm();
        showNotice(notice, 'Unit deleted.');
        await loadUnits(projectSelect.value);
      });

      actions.appendChild(editBtn);
      actions.appendChild(deleteBtn);
      actionsTd.appendChild(actions);
      tr.appendChild(actionsTd);

      tableBody.appendChild(tr);
    });
  };

  const loadUnits = async (projectId) => {
    if (!projectId) {
      currentUnits = [];
      renderChips();
      renderUnits();
      return;
    }

    const { data, error } = await supabaseClient
      .from('units')
      .select('id, project_id, unit_number, configuration, size, price, status')
      .eq('project_id', projectId)
      .order('unit_number', { ascending: true });

    if (error) {
      showNotice(notice, 'Could not load units.');
      return;
    }

    currentUnits = data || [];
    renderChips();
    renderUnits();
  };

  const { data: projects, error: projectsError } = await supabaseClient
    .from('projects')
    .select('id, name')
    .order('created_at', { ascending: false });

  if (projectsError || !projects) {
    showNotice(notice, 'Could not load projects list.');
    return;
  }

  projectSelect.textContent = '';
  if (!projects.length) {
    const opt = createEl('option', '', 'No projects found — add one first');
    opt.value = '';
    projectSelect.appendChild(opt);
    form.querySelectorAll('input, select, button').forEach((el) => {
      el.disabled = true;
    });
    await loadUnits('');
    return;
  }

  projects.forEach((p) => {
    const opt = createEl('option', '', p.name);
    opt.value = p.id;
    projectSelect.appendChild(opt);
  });

  const params = new URLSearchParams(window.location.search);
  const requestedId = params.get('project');
  if (requestedId && projects.some((p) => p.id === requestedId)) {
    projectSelect.value = requestedId;
  }

  projectSelect.addEventListener('change', async () => {
    resetForm();
    showNotice(notice, '');
    await loadUnits(projectSelect.value);
  });

  statusFilter?.addEventListener('change', renderUnits);

  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    const projectId = projectSelect.value;
    if (!projectId) {
      showNotice(notice, 'Please select a project first.');
      return;
    }

    const editingId = idInput.value.trim();
    const priceRaw = form.querySelector('#price').value.trim();
    const priceNum = Number(priceRaw);

    const payload = {
      project_id: projectId,
      unit_number: form.querySelector('#unit_number').value.trim(),
      configuration: form.querySelector('#configuration').value.trim(),
      size: form.querySelector('#size').value.trim(),
      price: priceNum,
      status: form.querySelector('#unit_status').value
    };

    if (!payload.unit_number || !payload.configuration || !payload.size || priceRaw === '' || Number.isNaN(priceNum) || priceNum < 0) {
      showNotice(notice, 'Please enter valid values for all unit fields.');
      return;
    }

    if (!['available', 'booked', 'sold'].includes(payload.status)) {
      showNotice(notice, 'Invalid unit status.');
      return;
    }

    if (submitBtn) submitBtn.disabled = true;

    try {
      const result = editingId
        ? await supabaseClient.from('units').update(payload).eq('id', editingId)
        : await supabaseClient.from('units').insert([payload]);

      if (result.error) {
        showNotice(notice, 'Could not save unit.');
        return;
      }

      showNotice(notice, editingId ? 'Unit updated.' : 'Unit added.');
      resetForm();
      await loadUnits(projectId);
    } catch {
      showNotice(notice, 'Could not save unit.');
    } finally {
      if (submitBtn) submitBtn.disabled = false;
    }
  });

  await loadUnits(projectSelect.value);
}

setupThemeToggle();
setupMobileMenu();
setupLogoutButtons();
initLoginPage();
initProjectsPage();
initUnitsPage();
