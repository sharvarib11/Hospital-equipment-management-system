(async () => {
    const { me } = await App.init('dashboard');
    const { esc, fmtMoney, fmtDate, deptLabel, statusBadge, dueBadge } = App;

    const hour = new Date().getHours();
    const part = hour < 12 ? 'morning' : hour < 17 ? 'afternoon' : 'evening';
    document.getElementById('greeting').textContent = `Good ${part}, ${me.username}.`;

    if (App.can('staff')) {
        document.getElementById('headerActions').innerHTML =
            '<a class="btn" href="/form.html">+ Add Equipment</a>';
    }

    const data = await App.api('/api/dashboard');
    const t = data.totals;

    document.getElementById('stats').innerHTML = `
        <a class="stat" href="/equipment.html">
            <div class="stat-label">Total equipment</div>
            <div class="stat-value">${t.total}</div>
            <div class="stat-note">${t.condemned} condemned</div>
        </a>
        <div class="stat">
            <div class="stat-label">Total purchase value</div>
            <div class="stat-value">${fmtMoney(t.totalValue)}</div>
            <div class="stat-note">${t.underAmc} under AMC</div>
        </div>
        <a class="stat ${t.needsAttention ? 'danger' : ''}" href="/equipment.html?status=attention">
            <div class="stat-label">Out of order / in repair</div>
            <div class="stat-value">${t.needsAttention}</div>
            <div class="stat-note">Not available for use</div>
        </a>
        <a class="stat ${t.warrantyExpiring ? 'warn' : ''}" href="/equipment.html?alert=warranty">
            <div class="stat-label">Warranty expiring</div>
            <div class="stat-value">${t.warrantyExpiring}</div>
            <div class="stat-note">Next 30 days</div>
        </a>
        <a class="stat ${t.amcRenewals ? 'warn' : ''}" href="/equipment.html?alert=amc">
            <div class="stat-label">AMC renewals</div>
            <div class="stat-value">${t.amcRenewals}</div>
            <div class="stat-note">Expired or ending in 30 days</div>
        </a>
        <a class="stat ${t.serviceDue ? 'warn' : ''}" href="/equipment.html?alert=service">
            <div class="stat-label">Service due</div>
            <div class="stat-value">${t.serviceDue}</div>
            <div class="stat-note">Overdue or next 14 days</div>
        </a>`;

    const alertsBody = document.getElementById('alertsBody');
    alertsBody.innerHTML = data.alerts.length
        ? data.alerts.map(a => `
            <tr>
                <td>${dueBadge(a.due_date, 30, 'Overdue')}</td>
                <td><span class="badge badge-info">${esc(a.type)}</span></td>
                <td>${esc(a.asset_id || '—')}</td>
                <td><a href="/view.html?id=${a.id}">${esc(a.equipment_name)}</a></td>
                <td>${esc(deptLabel(a.department))}</td>
            </tr>`).join('')
        : '<tr><td colspan="5" class="empty">Nothing needs attention right now 🎉</td></tr>';

    const bars = (rows, labelFn, hrefFn) => {
        if (!rows.length) return '<p class="muted">No equipment yet.</p>';
        const max = Math.max(...rows.map(r => r.count));
        return rows.map(r => `
            <div class="bar-row">
                <a href="${hrefFn(r)}" title="${esc(labelFn(r))}">${esc(labelFn(r))}</a>
                <div class="bar-track"><div class="bar-fill" style="width:${(r.count / max) * 100}%"></div></div>
                <span class="bar-count">${r.count}</span>
            </div>`).join('');
    };

    document.getElementById('deptBars').innerHTML = bars(
        data.byDepartment,
        r => (r.department ? deptLabel(r.department) : 'Not set'),
        r => `/equipment.html?dept=${encodeURIComponent(r.department || '')}`
    );

    document.getElementById('statusBars').innerHTML = data.byStatus.length
        ? data.byStatus.map(r => `
            <div class="bar-row">
                <a href="/equipment.html?status=${encodeURIComponent(r.status)}">${statusBadge(r.status)}</a>
                <div class="bar-track"><div class="bar-fill" style="width:${(r.count / Math.max(...data.byStatus.map(s => s.count))) * 100}%"></div></div>
                <span class="bar-count">${r.count}</span>
            </div>`).join('')
        : '<p class="muted">No equipment yet.</p>';

    document.getElementById('activity').innerHTML = data.activity.length
        ? data.activity.map(a => `
            <li>
                <strong>${esc(a.username || 'System')}</strong> ${esc(a.action.toLowerCase())}
                ${a.equipment_id ? `<a href="/view.html?id=${a.equipment_id}">#${a.equipment_id}</a>` : ''}
                ${a.details ? `<div class="muted">${esc(a.details)}</div>` : ''}
                <div class="when">${fmtDate(a.created_at)}</div>
            </li>`).join('')
        : '<li class="muted">No activity yet.</li>';
})().catch(App.fatal);
