(async () => {
    const id = new URLSearchParams(location.search).get('id');
    const { meta } = await App.init('equipment');
    const { esc, fmtDate, fmtMoney, deptLabel, statusBadge, dueBadge } = App;
    const el = x => document.getElementById(x);

    if (!id) throw new Error('No equipment selected.');

    let eq;
    try {
        eq = await App.api(`/api/equipment/${encodeURIComponent(id)}`);
    } catch (err) {
        el('eqName').textContent = 'Equipment not found';
        throw err;
    }

    document.title = `${eq.equipment_name} · Equipment Management`;
    el('eqName').textContent = eq.equipment_name;
    el('eqSub').innerHTML = `${statusBadge(eq.status)} &nbsp; ${esc(eq.asset_id ? `Asset ID ${eq.asset_id}` : 'No asset ID')} · ${esc(deptLabel(eq.department))}`;

    if (App.can('staff')) {
        el('actions').insertAdjacentHTML('beforeend', `<a class="btn" href="/form.html?id=${eq.id}">Edit</a>`);
    }
    if (App.can('admin')) {
        el('actions').insertAdjacentHTML('beforeend', '<button type="button" class="btn btn-danger" id="deleteBtn">Delete</button>');
        el('deleteBtn').addEventListener('click', async () => {
            if (!confirm(`Delete "${eq.equipment_name}" and its service history?\nThis cannot be undone.`)) return;
            try {
                await App.api(`/api/equipment/${eq.id}`, { method: 'DELETE' });
                App.flash('Equipment deleted.');
                window.location.href = '/equipment.html';
            } catch (err) { App.toast(err.message, 'error'); }
        });
    }

    const dl = (target, items) => {
        el(target).innerHTML = items.map(([label, value]) =>
            `<div><dt>${esc(label)}</dt><dd>${value === null || value === undefined || value === '' ? '<span class="muted">—</span>' : value}</dd></div>`
        ).join('');
    };

    dl('basicDetails', [
        ['Department', esc(deptLabel(eq.department))],
        ['Location', esc(eq.location)],
        ['Asset type', esc(eq.asset_type)],
        ['Make', esc(eq.asset_make)],
        ['Model', esc(eq.asset_model)],
        ['Serial no', esc(eq.asset_serial_no)],
        ['Condition', esc(eq.asset_condition)],
        ['Status', statusBadge(eq.status)],
        ['Added by', eq.created_by_name ? `${esc(eq.created_by_name)}${eq.created_at ? ` on ${fmtDate(String(eq.created_at).slice(0, 10))}` : ''}` : ''],
        ['Notes', eq.notes ? esc(eq.notes).replace(/\n/g, '<br>') : ''],
    ]);

    const age = eq.purchase_year ? new Date().getFullYear() - Number(eq.purchase_year) : null;
    dl('purchaseDetails', [
        ['Vendor', esc(eq.vendor)],
        ['Purchase cost', eq.purchase_cost !== null ? fmtMoney(eq.purchase_cost) : ''],
        ['Purchase year', eq.purchase_year ? `${esc(eq.purchase_year)} <span class="muted">(${age} yr${age === 1 ? '' : 's'} old)</span>` : ''],
        ['Warranty expiry', eq.warranty_expiry_date ? `${fmtDate(eq.warranty_expiry_date)} ${App.daysUntil(eq.warranty_expiry_date) <= 30 ? dueBadge(eq.warranty_expiry_date) : ''}` : ''],
    ]);

    dl('amcDetails', eq.under_amc === 'Yes' ? [
        ['Under AMC', '<span class="badge status-working">Yes</span>'],
        ['OEM authorised', esc(eq.oem_authorized_amc)],
        ['AMC vendor', esc(eq.amc_vendor)],
        ['Period', eq.amc_start_date || eq.amc_end_date ? `${fmtDate(eq.amc_start_date)} → ${fmtDate(eq.amc_end_date)}` : ''],
        ['AMC end', eq.amc_end_date && App.daysUntil(eq.amc_end_date) <= 30 ? dueBadge(eq.amc_end_date) : ''],
        ['AMC cost', eq.amc_cost !== null ? fmtMoney(eq.amc_cost) : ''],
        ['AMC due date', eq.amc_due_date ? fmtDate(eq.amc_due_date) : ''],
        ['Estimated value', eq.amc_estimated_value !== null ? fmtMoney(eq.amc_estimated_value) : ''],
    ].filter(([label, v]) => label !== 'AMC end' || v) : [
        ['Under AMC', 'No'],
    ]);

    el('content').hidden = false;

    // ---------- Service history ----------
    const serviceForm = el('serviceForm');
    serviceForm.service_type.innerHTML = App.options(meta.serviceTypes, '', 'Select type');
    serviceForm.new_status.innerHTML = `<option value="">Keep as ${esc(eq.status || 'Working')}</option>` + App.options(meta.statuses);

    if (App.can('staff')) el('showServiceForm').hidden = false;

    el('showServiceForm').addEventListener('click', () => {
        serviceForm.reset();
        serviceForm.service_date.value = App.todayStr();
        el('serviceError').hidden = true;
        serviceForm.hidden = false;
        el('showServiceForm').hidden = true;
        serviceForm.service_type.focus();
    });
    el('cancelService').addEventListener('click', () => {
        serviceForm.hidden = true;
        el('showServiceForm').hidden = false;
    });

    async function loadServices() {
        const logs = await App.api(`/api/equipment/${eq.id}/maintenance`);
        const canDelete = App.can('admin');
        el('serviceBody').innerHTML = logs.length ? logs.map(m => `
            <tr>
                <td>${fmtDate(m.service_date)}</td>
                <td>${esc(m.service_type)}</td>
                <td>${esc(m.performed_by || '—')}</td>
                <td>${fmtMoney(m.cost)}</td>
                <td>${m.next_due_date ? fmtDate(m.next_due_date) : '—'}</td>
                <td>${m.description ? esc(m.description).replace(/\n/g, '<br>') : '—'}
                    ${m.created_by_name ? `<div class="muted" style="font-size:12px">logged by ${esc(m.created_by_name)}</div>` : ''}</td>
                <td class="no-print">${canDelete ? `<button type="button" class="btn-link danger" data-delete="${m.id}">Delete</button>` : ''}</td>
            </tr>`).join('')
            : '<tr><td colspan="7" class="empty">No service records yet.</td></tr>';

        const total = logs.reduce((sum, m) => sum + (Number(m.cost) || 0), 0);
        el('serviceTotal').textContent = logs.length
            ? `${logs.length} record${logs.length === 1 ? '' : 's'} · total maintenance spend ${fmtMoney(total)}`
            : '';
    }

    async function loadHistory() {
        const items = await App.api(`/api/equipment/${eq.id}/activity`);
        el('history').innerHTML = items.length ? items.map(a => `
            <li>
                <strong>${esc(a.username || 'System')}</strong> ${esc(a.action.toLowerCase())}
                ${a.details ? `<div class="muted">${esc(a.details)}</div>` : ''}
                <div class="when">${fmtDate(a.created_at)}</div>
            </li>`).join('')
            : '<li class="muted">No changes recorded yet.</li>';
    }

    serviceForm.addEventListener('submit', async e => {
        e.preventDefault();
        const errBox = el('serviceError');
        errBox.hidden = true;
        const data = {};
        for (const f of serviceForm.elements) if (f.name) data[f.name] = f.value.trim();

        if (!data.service_date || !data.service_type) {
            errBox.textContent = 'Service date and type are required.';
            errBox.hidden = false;
            return;
        }
        if (data.next_due_date && data.next_due_date < data.service_date) {
            errBox.textContent = 'Next due date cannot be before the service date.';
            errBox.hidden = false;
            return;
        }
        try {
            const res = await App.api(`/api/equipment/${eq.id}/maintenance`, { method: 'POST', body: data });
            if (data.new_status && data.new_status !== eq.status) {
                // Reload so the status badges at the top are correct
                App.flash(res.message);
                window.location.reload();
                return;
            }
            serviceForm.hidden = true;
            el('showServiceForm').hidden = false;
            App.toast(res.message);
            await Promise.all([loadServices(), loadHistory()]);
        } catch (err) {
            errBox.textContent = err.message;
            errBox.hidden = false;
        }
    });

    el('serviceBody').addEventListener('click', async e => {
        const btn = e.target.closest('button[data-delete]');
        if (!btn) return;
        if (!confirm('Delete this service record? This cannot be undone.')) return;
        try {
            await App.api(`/api/maintenance/${btn.dataset.delete}`, { method: 'DELETE' });
            App.toast('Service record deleted.');
            await Promise.all([loadServices(), loadHistory()]);
        } catch (err) { App.toast(err.message, 'error'); }
    });

    await Promise.all([loadServices(), loadHistory()]);
})().catch(App.fatal);
