(async () => {
    const { meta, me } = await App.init('users');
    const { esc, fmtDate } = App;
    const body = document.getElementById('usersBody');

    async function load() {
        const users = await App.api('/api/users');
        body.innerHTML = users.map((u, i) => `
            <tr>
                <td>${i + 1}</td>
                <td><strong>${esc(u.username)}</strong>${u.id === me.id ? ' <span class="muted">(you)</span>' : ''}</td>
                <td>${u.id === me.id
                    ? `<span class="badge badge-info">${esc(u.role)}</span>`
                    : `<select data-user="${u.id}" data-current="${esc(u.role)}" style="max-width:160px">${App.options(meta.roles, u.role)}</select>`}</td>
                <td>${u.created_at ? fmtDate(String(u.created_at).slice(0, 10)) : '—'}</td>
            </tr>`).join('');
    }

    body.addEventListener('change', async e => {
        const sel = e.target.closest('select[data-user]');
        if (!sel) return;
        try {
            const res = await App.api(`/api/users/${sel.dataset.user}/role`, { method: 'PUT', body: { role: sel.value } });
            sel.dataset.current = sel.value;
            App.toast(res.message);
        } catch (err) {
            sel.value = sel.dataset.current;
            App.toast(err.message, 'error');
        }
    });

    await load();
})().catch(App.fatal);
