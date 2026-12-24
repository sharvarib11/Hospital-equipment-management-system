(async () => {
    await App.init('breakdowns');
    const { esc, fmtDate } = App;
    const form = document.getElementById('reportForm');
    const body = document.getElementById('reportsBody');
    const statuses = ['Reported', 'In Progress', 'Fixed'];
    const badge = { Urgent: 'badge-danger', Medium: 'badge-warning', Low: 'badge-info' };

    async function load() {
        const { reports, equipment } = await App.api('/api/breakdowns');
        form.equipment_id.innerHTML = App.options(equipment.map(e => ({
            value: String(e.id),
            label: e.location ? `${e.equipment_name} (${e.location})` : e.equipment_name,
        })), '', 'Choose a machine');

        body.innerHTML = reports.map(r => `
            <tr>
                <td><a href="/view.html?id=${r.equipment_id}">${esc(r.equipment_name)}</a></td>
                <td>${esc(r.problem)}</td>
                <td><span class="badge ${badge[r.priority]}">${esc(r.priority)}</span></td>
                <td>${fmtDate(r.reported_at)}<br><span class="muted">${esc(r.reported_by)}</span></td>
                <td>${App.can('staff')
                    ? `<select data-id="${r.id}">${App.options(statuses, r.status)}</select>`
                    : esc(r.status)}</td>
            </tr>`).join('') || '<tr><td colspan="5" class="empty">No breakdowns reported.</td></tr>';
    }

    form.addEventListener('submit', async e => {
        e.preventDefault();
        try {
            const res = await App.api('/api/breakdowns', { method: 'POST', body: Object.fromEntries(new FormData(form)) });
            form.reset();
            App.toast(res.message);
            await load();
        } catch (err) { App.toast(err.message, 'error'); }
    });

    body.addEventListener('change', async e => {
        const sel = e.target.closest('select[data-id]');
        if (!sel) return;
        try {
            const res = await App.api(`/api/breakdowns/${sel.dataset.id}`, { method: 'PUT', body: { status: sel.value } });
            App.toast(res.message);
        } catch (err) { App.toast(err.message, 'error'); }
        await load();
    });

    await load();
})().catch(App.fatal);
