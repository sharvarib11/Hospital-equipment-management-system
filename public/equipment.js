(async () => {
    const { meta } = await App.init('equipment');
    const { esc, deptLabel, statusBadge, dueBadge, daysUntil } = App;

    const PAGE_SIZE = 15;
    const NUMERIC = ['purchase_year', 'purchase_cost'];
    const el = id => document.getElementById(id);

    const body = el('equipmentBody');
    const search = el('searchInput');
    const dept = el('departmentFilter');
    const status = el('statusFilter');
    const alertSel = el('alertFilter');
    const fromYear = el('fromYear');
    const toYear = el('toYear');

    dept.innerHTML = App.options(meta.departments, '', 'All departments');
    status.innerHTML = '<option value="">All statuses</option>'
        + '<option value="attention">Out of order / in repair</option>'
        + App.options(meta.statuses);

    if (App.can('staff')) el('addLink').hidden = false;

    // Allow links from the dashboard to pre-set filters
    const params = new URLSearchParams(location.search);
    if (params.has('dept')) dept.value = params.get('dept');
    if (params.has('status')) status.value = params.get('status');
    if (params.has('alert')) alertSel.value = params.get('alert');
    if (params.has('q')) search.value = params.get('q');

    let all = [];
    let filtered = [];
    let sortKey = 'id';
    let sortDir = 'desc';
    let page = 1;

    function matchesAlert(eq, type) {
        const w = daysUntil(eq.warranty_expiry_date);
        const a = daysUntil(eq.amc_end_date);
        const s = daysUntil(eq.next_service_due);
        switch (type) {
            case 'warranty': return w !== null && w >= 0 && w <= 30;
            case 'warranty-expired': return w !== null && w < 0;
            case 'amc': return eq.under_amc === 'Yes' && a !== null && a <= 30;
            case 'service': return s !== null && s <= 14;
            case 'no-amc': return eq.under_amc !== 'Yes';
            default: return true;
        }
    }

    function applyFilters() {
        const q = search.value.trim().toLowerCase();
        const d = dept.value;
        const st = status.value;
        const al = alertSel.value;
        const from = fromYear.value ? Number(fromYear.value) : null;
        const to = toYear.value ? Number(toYear.value) : null;

        filtered = all.filter(eq => {
            if (d && eq.department !== d) return false;
            if (st === 'attention' && !['Under Maintenance', 'Out of Order'].includes(eq.status)) return false;
            if (st && st !== 'attention' && eq.status !== st) return false;
            if (al && !matchesAlert(eq, al)) return false;
            if (from !== null && !(eq.purchase_year >= from)) return false;
            if (to !== null && !(eq.purchase_year <= to)) return false;
            if (q) {
                const hay = [eq.equipment_name, eq.asset_id, eq.asset_serial_no, eq.vendor,
                    eq.asset_make, eq.asset_model, eq.location, eq.asset_type].join(' ').toLowerCase();
                if (!hay.includes(q)) return false;
            }
            return true;
        });
        sortRows();
        page = 1;
        render();
    }

    function sortRows() {
        const dir = sortDir === 'asc' ? 1 : -1;
        filtered.sort((a, b) => {
            let x = a[sortKey];
            let y = b[sortKey];
            if (sortKey === 'department') { x = deptLabel(x); y = deptLabel(y); }
            const xEmpty = x === null || x === undefined || x === '';
            const yEmpty = y === null || y === undefined || y === '';
            if (xEmpty && yEmpty) return 0;
            if (xEmpty) return 1;          // blanks always last
            if (yEmpty) return -1;
            if (sortKey === 'id' || NUMERIC.includes(sortKey)) return (Number(x) - Number(y)) * dir;
            return String(x).localeCompare(String(y), undefined, { numeric: true, sensitivity: 'base' }) * dir;
        });
    }

    function render() {
        const total = filtered.length;
        const pages = Math.max(1, Math.ceil(total / PAGE_SIZE));
        if (page > pages) page = pages;
        const start = (page - 1) * PAGE_SIZE;
        const rows = filtered.slice(start, start + PAGE_SIZE);

        el('countText').textContent = total === all.length
            ? `${all.length} item${all.length === 1 ? '' : 's'} registered`
            : `${total} of ${all.length} items match your filters`;

        body.innerHTML = rows.length ? rows.map((eq, i) => `
            <tr>
                <td>${start + i + 1}</td>
                <td>${esc(eq.asset_id || '—')}</td>
                <td><a href="/view.html?id=${eq.id}"><strong>${esc(eq.equipment_name)}</strong></a>
                    ${eq.asset_make || eq.asset_model ? `<div class="muted" style="font-size:13px">${esc([eq.asset_make, eq.asset_model].filter(Boolean).join(' · '))}</div>` : ''}</td>
                <td>${esc(deptLabel(eq.department))}</td>
                <td>${statusBadge(eq.status)}</td>
                <td>${esc(eq.purchase_year || '—')}</td>
                <td>${esc(eq.vendor || '—')}</td>
                <td class="nowrap">${dueBadge(eq.warranty_expiry_date, 30)}</td>
                <td class="nowrap">${dueBadge(eq.next_service_due, 14, 'Overdue')}</td>
                <td class="actions">
                    <a href="/view.html?id=${eq.id}">View</a>
                    ${App.can('staff') ? `<a href="/form.html?id=${eq.id}">Edit</a>` : ''}
                    ${App.can('admin') ? `<button type="button" class="btn-link danger" data-delete="${eq.id}">Delete</button>` : ''}
                </td>
            </tr>`).join('')
            : `<tr><td colspan="10" class="empty">${all.length ? 'No equipment matches these filters.' : 'No equipment added yet.'}</td></tr>`;

        el('pageInfo').textContent = total ? `Showing ${start + 1}–${Math.min(start + PAGE_SIZE, total)} of ${total}` : '';

        // Pagination buttons (first, last, and pages around the current one)
        const pag = el('pagination');
        if (pages <= 1) { pag.innerHTML = ''; } else {
            const nums = [...new Set([1, page - 1, page, page + 1, pages])].filter(n => n >= 1 && n <= pages).sort((a, b) => a - b);
            let html = `<button type="button" data-page="${page - 1}" ${page === 1 ? 'disabled' : ''}>‹</button>`;
            nums.forEach((n, idx) => {
                if (idx && n - nums[idx - 1] > 1) html += '<button type="button" disabled>…</button>';
                html += `<button type="button" data-page="${n}" class="${n === page ? 'active' : ''}">${n}</button>`;
            });
            html += `<button type="button" data-page="${page + 1}" ${page === pages ? 'disabled' : ''}>›</button>`;
            pag.innerHTML = html;
        }

        document.querySelectorAll('th[data-sort]').forEach(th => {
            const arrow = th.dataset.sort === sortKey ? (sortDir === 'asc' ? '▲' : '▼') : '';
            th.innerHTML = `${th.textContent.replace(/[▲▼]/g, '').trim()}<span class="arrow">${arrow}</span>`;
        });
    }

    // ---- events ----
    [search, fromYear, toYear].forEach(i => i.addEventListener('input', applyFilters));
    [dept, status, alertSel].forEach(s => s.addEventListener('change', applyFilters));

    el('resetFilterBtn').addEventListener('click', () => {
        search.value = ''; dept.value = ''; status.value = ''; alertSel.value = '';
        fromYear.value = ''; toYear.value = '';
        history.replaceState(null, '', location.pathname);
        applyFilters();
    });

    document.querySelectorAll('th[data-sort]').forEach(th => th.addEventListener('click', () => {
        const key = th.dataset.sort;
        if (sortKey === key) sortDir = sortDir === 'asc' ? 'desc' : 'asc';
        else { sortKey = key; sortDir = 'asc'; }
        sortRows();
        render();
    }));

    el('pagination').addEventListener('click', e => {
        const btn = e.target.closest('button[data-page]');
        if (!btn || btn.disabled) return;
        page = Number(btn.dataset.page);
        render();
        window.scrollTo({ top: 0, behavior: 'smooth' });
    });

    body.addEventListener('click', async e => {
        const btn = e.target.closest('button[data-delete]');
        if (!btn) return;
        const id = Number(btn.dataset.delete);
        const eq = all.find(x => x.id === id);
        if (!confirm(`Delete "${eq ? eq.equipment_name : 'this item'}" and its service history?\nThis cannot be undone.`)) return;
        try {
            await App.api(`/api/equipment/${id}`, { method: 'DELETE' });
            all = all.filter(x => x.id !== id);
            applyFilters();
            App.toast('Equipment deleted.');
        } catch (err) {
            App.toast(err.message, 'error');
        }
    });

    el('exportBtn').addEventListener('click', () => {
        const cols = [
            ['asset_id', 'Asset ID'], ['equipment_name', 'Equipment Name'], ['department', 'Department'],
            ['location', 'Location'], ['status', 'Status'], ['asset_condition', 'Condition'],
            ['asset_type', 'Asset Type'], ['asset_make', 'Make'], ['asset_model', 'Model'],
            ['asset_serial_no', 'Serial No'], ['purchase_cost', 'Purchase Cost'], ['purchase_year', 'Purchase Year'],
            ['vendor', 'Vendor'], ['warranty_expiry_date', 'Warranty Expiry'], ['under_amc', 'Under AMC'],
            ['oem_authorized_amc', 'OEM Authorized AMC'], ['amc_vendor', 'AMC Vendor'],
            ['amc_start_date', 'AMC Start'], ['amc_end_date', 'AMC End'], ['amc_cost', 'AMC Cost'],
            ['amc_due_date', 'AMC Due'], ['amc_estimated_value', 'AMC Estimated Value'],
            ['next_service_due', 'Next Service Due'], ['notes', 'Notes'],
        ];
        const cell = v => {
            let s = v === null || v === undefined ? '' : String(v);
            if (/^[=+\-@]/.test(s)) s = "'" + s; // stop Excel treating text as a formula
            return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
        };
        const lines = [cols.map(c => c[1]).join(',')];
        filtered.forEach(eq => lines.push(cols.map(([k]) => cell(k === 'department' ? deptLabel(eq[k]) : eq[k])).join(',')));

        const blob = new Blob(['﻿' + lines.join('\r\n')], { type: 'text/csv;charset=utf-8' });
        const a = document.createElement('a');
        a.href = URL.createObjectURL(blob);
        a.download = `equipment-${App.todayStr()}.csv`;
        document.body.appendChild(a);
        a.click();
        a.remove();
        URL.revokeObjectURL(a.href);
        App.toast(`Exported ${filtered.length} item${filtered.length === 1 ? '' : 's'}.`);
    });

    // ---- load ----
    all = await App.api('/api/equipment');
    applyFilters();
})().catch(App.fatal);
