// Shared helpers used by every page
const App = (() => {
    const ROLE_RANK = { viewer: 1, staff: 2, admin: 3 };
    const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
    let meta = null;
    let me = null;

    async function api(url, options = {}) {
        const opts = { method: options.method || 'GET', headers: {}, credentials: 'same-origin' };
        if (options.body !== undefined) {
            opts.headers['Content-Type'] = 'application/json';
            opts.body = JSON.stringify(options.body);
        }
        const res = await fetch(url, opts);
        const text = await res.text();
        let data = null;
        try { data = text ? JSON.parse(text) : null; } catch { data = { error: text }; }

        if (res.status === 401 && !options.allow401) {
            window.location.href = '/login.html';
            throw new Error('Please log in.');
        }
        if (!res.ok) throw new Error((data && data.error) || `Request failed (${res.status})`);
        return data;
    }

    // Escape text before putting it into innerHTML (prevents XSS)
    function esc(value) {
        return String(value ?? '').replace(/[&<>"']/g, c => (
            { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]
        ));
    }

    const pad = n => String(n).padStart(2, '0');

    function todayStr() {
        const d = new Date();
        return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
    }

    // Days from today until a 'YYYY-MM-DD' date (negative = in the past)
    function daysUntil(dateStr) {
        if (!dateStr) return null;
        const [y, m, d] = String(dateStr).slice(0, 10).split('-').map(Number);
        const [ty, tm, td] = todayStr().split('-').map(Number);
        return Math.round((Date.UTC(y, m - 1, d) - Date.UTC(ty, tm - 1, td)) / 86400000);
    }

    function fmtDate(value) {
        if (!value) return '—';
        const s = String(value);
        const [y, m, d] = s.slice(0, 10).split('-');
        if (!y || !m || !d) return esc(s);
        const time = s.length > 10 ? ` ${s.slice(11, 16)}` : '';
        return `${Number(d)} ${MONTHS[Number(m) - 1]} ${y}${time}`;
    }

    const moneyFmt = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 0 });
    function fmtMoney(value) {
        if (value === null || value === undefined || value === '') return '—';
        const n = Number(value);
        return Number.isFinite(n) ? moneyFmt.format(n) : '—';
    }

    function deptLabel(value) {
        if (!value) return '—';
        const d = meta && meta.departments.find(x => x.value === String(value).toLowerCase());
        return d ? d.label : value;
    }

    function statusBadge(status) {
        const s = status || 'Working';
        const cls = s.toLowerCase().replace(/[^a-z]+/g, '-');
        return `<span class="badge status-${cls}">${esc(s)}</span>`;
    }

    // Date with a coloured "expired / due soon" hint
    function dueBadge(dateStr, warnDays = 30, expiredLabel = 'Expired') {
        if (!dateStr) return '<span class="muted">—</span>';
        const days = daysUntil(dateStr);
        if (days < 0) return `<span class="badge badge-danger" title="${fmtDate(dateStr)}">${expiredLabel}</span>`;
        if (days === 0) return `<span class="badge badge-warning" title="${fmtDate(dateStr)}">Today</span>`;
        if (days <= warnDays) return `<span class="badge badge-warning" title="${fmtDate(dateStr)}">In ${days} day${days === 1 ? '' : 's'}</span>`;
        return fmtDate(dateStr);
    }

    function can(minRole) {
        return !!me && (ROLE_RANK[me.role] || 0) >= ROLE_RANK[minRole];
    }

    function options(list, selected, placeholder) {
        const items = list.map(item => {
            const value = typeof item === 'string' ? item : item.value;
            const label = typeof item === 'string' ? item : item.label;
            return `<option value="${esc(value)}"${value === selected ? ' selected' : ''}>${esc(label)}</option>`;
        }).join('');
        return (placeholder !== undefined ? `<option value="">${esc(placeholder)}</option>` : '') + items;
    }

    let toastTimer = null;
    function toast(message, type = 'success') {
        let el = document.getElementById('toast');
        if (!el) {
            el = document.createElement('div');
            el.id = 'toast';
            document.body.appendChild(el);
        }
        el.className = `toast toast-${type} show`;
        el.textContent = message;
        clearTimeout(toastTimer);
        toastTimer = setTimeout(() => el.classList.remove('show'), 3500);
    }

    // Show a message after the next page load (e.g. after a redirect)
    function flash(message, type = 'success') {
        sessionStorage.setItem('flash', JSON.stringify({ message, type }));
    }
    function showFlash() {
        const raw = sessionStorage.getItem('flash');
        if (!raw) return;
        sessionStorage.removeItem('flash');
        try { const f = JSON.parse(raw); toast(f.message, f.type); } catch { /* ignore */ }
    }

    function renderSidebar(active) {
        const el = document.getElementById('sidebar');
        if (!el) return;
        const links = [
            ['dashboard', '/dashboard.html', 'Dashboard', 'viewer'],
            ['equipment', '/equipment.html', 'Equipment', 'viewer'],
            ['breakdowns', '/breakdowns.html', 'Breakdowns', 'viewer'],
            ['add', '/form.html', 'Add Equipment', 'staff'],
            ['users', '/users.html', 'Users', 'admin'],
        ].filter(l => can(l[3]));

        el.innerHTML = `
            <div class="brand">
                <span class="brand-mark">+</span>
                <span class="brand-text">Equipment<small>Hospital asset manager</small></span>
            </div>
            <nav class="nav">
                ${links.map(([key, href, label]) =>
                    `<a href="${href}" class="${key === active ? 'active' : ''}">${label}</a>`).join('')}
            </nav>
            <div class="user-box">
                <div class="user-name">${esc(me.username)}</div>
                <div class="user-role role-${esc(me.role)}">${esc(me.role)}</div>
                <button type="button" id="logoutBtn" class="btn btn-ghost">Log out</button>
            </div>`;

        document.getElementById('logoutBtn').addEventListener('click', async () => {
            await api('/api/logout', { method: 'POST' }).catch(() => {});
            window.location.href = '/login.html';
        });
    }

    async function init(activePage) {
        [meta, me] = await Promise.all([api('/api/meta'), api('/api/me')]);
        renderSidebar(activePage);
        showFlash();
        return { meta, me };
    }

    function fatal(err) {
        console.error(err);
        const main = document.querySelector('main');
        if (main) main.insertAdjacentHTML('afterbegin', `<div class="alert alert-danger">${esc(err.message)}</div>`);
    }

    return {
        api, esc, init, can, toast, flash, fatal, options,
        fmtDate, fmtMoney, deptLabel, statusBadge, dueBadge, daysUntil, todayStr,
        get meta() { return meta; },
        get me() { return me; },
    };
})();
