(async () => {
    const id = new URLSearchParams(location.search).get('id');
    const { meta } = await App.init(id ? 'equipment' : 'add');

    const form = document.getElementById('equipmentForm');
    const errorBox = document.getElementById('formError');
    const submitBtn = document.getElementById('submitBtn');
    const underAmc = document.getElementById('under_amc');
    const amcFields = document.getElementById('amcFields');

    form.department.innerHTML = App.options(meta.departments, '', 'Select department');
    form.status.innerHTML = App.options(meta.statuses, 'Working');
    form.asset_condition.innerHTML = App.options(meta.conditions, '', 'Not specified');
    form.purchase_year.max = new Date().getFullYear() + 1;

    const toggleAmc = () => { amcFields.hidden = underAmc.value !== 'Yes'; };
    underAmc.addEventListener('change', toggleAmc);

    if (id) {
        document.title = 'Edit Equipment · Equipment Management';
        document.getElementById('pageTitle').textContent = 'Edit Equipment';
        submitBtn.textContent = 'Save Changes';
        document.getElementById('cancelLink').href = `/view.html?id=${encodeURIComponent(id)}`;

        const eq = await App.api(`/api/equipment/${encodeURIComponent(id)}`);

        // Keep old free-text conditions from the previous version selectable
        if (eq.asset_condition && !meta.conditions.includes(eq.asset_condition)) {
            form.asset_condition.insertAdjacentHTML('beforeend',
                `<option value="${App.esc(eq.asset_condition)}">${App.esc(eq.asset_condition)}</option>`);
        }
        // Same for a department value that is no longer in the list
        if (eq.department && !meta.departments.some(d => d.value === eq.department)) {
            form.department.insertAdjacentHTML('beforeend',
                `<option value="${App.esc(eq.department)}">${App.esc(eq.department)}</option>`);
        }

        for (const el of form.elements) {
            if (!el.name || !(el.name in eq)) continue;
            const v = eq[el.name];
            el.value = v === null || v === undefined ? '' : String(v).slice(0, el.type === 'date' ? 10 : undefined);
        }
        if (!form.under_amc.value) form.under_amc.value = 'No';
        if (!form.oem_authorized_amc.value) form.oem_authorized_amc.value = 'No';
        if (!form.status.value) form.status.value = 'Working';
    }
    toggleAmc();

    function showError(msg) {
        errorBox.textContent = msg;
        errorBox.hidden = false;
        errorBox.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }

    form.addEventListener('submit', async e => {
        e.preventDefault();
        errorBox.hidden = true;

        const data = {};
        for (const el of form.elements) {
            if (el.name) data[el.name] = el.value.trim();
        }

        // Quick checks in the browser; the server validates everything again
        if (!data.equipment_name) return showError('Equipment name is required.');
        if (!data.department) return showError('Please select a department.');
        if (data.amc_start_date && data.amc_end_date && data.amc_end_date < data.amc_start_date) {
            return showError('AMC end date cannot be before the AMC start date.');
        }

        submitBtn.disabled = true;
        try {
            const result = id
                ? await App.api(`/api/equipment/${encodeURIComponent(id)}`, { method: 'PUT', body: data })
                : await App.api('/api/equipment', { method: 'POST', body: data });
            App.flash(result.message);
            window.location.href = `/view.html?id=${result.id}`;
        } catch (err) {
            showError(err.message);
            submitBtn.disabled = false;
        }
    });
})().catch(App.fatal);
