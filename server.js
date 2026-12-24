require('dotenv').config();

const path = require('path');
const express = require('express');
const session = require('express-session');
const bcrypt = require('bcryptjs');
const { pool, initDatabase } = require('./db');
const C = require('./constants');

const app = express();
const PORT = Number(process.env.PORT) || 3000;
const ROLE_RANK = { viewer: 1, staff: 2, admin: 3 };
const DEPT_VALUES = C.DEPARTMENTS.map(d => d.value);

if (!process.env.SESSION_SECRET) {
    console.warn('WARNING: SESSION_SECRET is not set in .env - using an insecure default.');
}

app.use(express.json({ limit: '100kb' }));
app.use(session({
    secret: process.env.SESSION_SECRET || 'dev-only-change-me',
    resave: false,
    saveUninitialized: false,
    cookie: { httpOnly: true, sameSite: 'lax', maxAge: 8 * 60 * 60 * 1000 }, // 8-hour shift
}));

// Wrap async route handlers so errors reach the error handler
const wrap = fn => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);

// ---------------------------------------------------------------------------
// Current user: re-read from the DB on each API/page request so that a role
// change by an admin applies immediately.
// ---------------------------------------------------------------------------
app.use(wrap(async (req, res, next) => {
    req.user = null;
    const needsUser = req.path === '/' || req.path.startsWith('/api') || req.path.endsWith('.html');
    if (needsUser && req.session.userId) {
        const [rows] = await pool.query('SELECT id, username, role FROM users WHERE id = ?', [req.session.userId]);
        if (rows.length) req.user = rows[0];
        else req.session.userId = null;
    }
    next();
}));

const hasRole = (user, min) => !!user && (ROLE_RANK[user.role] || 0) >= ROLE_RANK[min];

const requireRole = min => (req, res, next) => {
    if (!req.user) return res.status(401).json({ error: 'Please log in.' });
    if (!hasRole(req.user, min)) return res.status(403).json({ error: 'You do not have permission to do this.' });
    next();
};

// ---------------------------------------------------------------------------
// Page access rules (HTML pages)
// ---------------------------------------------------------------------------
// Old URLs from the previous version
app.get('/home.html', (req, res) => res.redirect('/equipment.html'));
app.get('/add.html', (req, res) => res.redirect('/form.html'));
app.get('/edit.html', (req, res) => res.redirect('/form.html' + (req.query.id ? `?id=${encodeURIComponent(req.query.id)}` : '')));

app.use((req, res, next) => {
    if (req.path === '/') return res.redirect(req.user ? '/dashboard.html' : '/login.html');
    if (!req.path.endsWith('.html')) return next();
    if (req.path === '/login.html' || req.path === '/signup.html') {
        return req.user ? res.redirect('/dashboard.html') : next();
    }
    if (!req.user) return res.redirect('/login.html');
    if (req.path === '/users.html' && !hasRole(req.user, 'admin')) return res.redirect('/dashboard.html');
    if (req.path === '/form.html' && !hasRole(req.user, 'staff')) return res.redirect('/equipment.html');
    next();
});

app.use(express.static(path.join(__dirname, 'public')));

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------
function parseId(value) {
    const id = Number(value);
    return Number.isInteger(id) && id > 0 ? id : null;
}

const isDate = v => /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(v));

async function logActivity(user, action, equipmentId, details) {
    try {
        await pool.query(
            'INSERT INTO activity_log (user_id, username, action, equipment_id, details) VALUES (?, ?, ?, ?, ?)',
            [user ? user.id : null, user ? user.username : null, action, equipmentId || null, details ? String(details).slice(0, 500) : null]
        );
    } catch (err) {
        console.error('Could not write activity log:', err.message);
    }
}

// Fields a user may set on an equipment record, with their type.
const EQUIPMENT_FIELDS = {
    equipment_name: 'text', location: 'text', department: 'text', asset_type: 'text',
    asset_make: 'text', asset_model: 'text', asset_serial_no: 'text', purchase_cost: 'money',
    purchase_year: 'year', vendor: 'text', warranty_expiry_date: 'date', asset_condition: 'text',
    under_amc: 'yesno', oem_authorized_amc: 'yesno', amc_vendor: 'text', amc_start_date: 'date',
    amc_end_date: 'date', amc_cost: 'money', amc_due_date: 'date', amc_estimated_value: 'money',
    asset_id: 'text', status: 'text', notes: 'longtext',
};

const FIELD_LABELS = {
    equipment_name: 'name', asset_serial_no: 'serial no', purchase_cost: 'purchase cost',
    purchase_year: 'purchase year', warranty_expiry_date: 'warranty expiry', asset_condition: 'condition',
    under_amc: 'under AMC', oem_authorized_amc: 'OEM AMC', amc_vendor: 'AMC vendor',
    amc_start_date: 'AMC start', amc_end_date: 'AMC end', amc_cost: 'AMC cost', amc_due_date: 'AMC due',
    amc_estimated_value: 'AMC estimated value', asset_id: 'asset ID', asset_type: 'asset type',
    asset_make: 'make', asset_model: 'model',
};

function cleanEquipment(body) {
    const data = {};
    const errors = [];
    const thisYear = new Date().getFullYear();

    for (const [field, type] of Object.entries(EQUIPMENT_FIELDS)) {
        let v = body[field];
        v = v === undefined || v === null ? '' : String(v).trim();
        const label = FIELD_LABELS[field] || field.replace(/_/g, ' ');

        if (v === '') {
            data[field] = type === 'yesno' ? 'No' : null;
            continue;
        }
        switch (type) {
            case 'text':
                if (v.length > 150) errors.push(`${label} is too long (max 150 characters).`);
                data[field] = v;
                break;
            case 'longtext':
                if (v.length > 2000) errors.push(`${label} is too long (max 2000 characters).`);
                data[field] = v;
                break;
            case 'money': {
                const n = Number(v);
                if (!Number.isFinite(n) || n < 0) errors.push(`${label} must be a positive number.`);
                data[field] = n;
                break;
            }
            case 'year': {
                const n = Number(v);
                if (!Number.isInteger(n) || n < 1950 || n > thisYear + 1) errors.push(`${label} must be between 1950 and ${thisYear + 1}.`);
                data[field] = n;
                break;
            }
            case 'date':
                if (!isDate(v)) errors.push(`${label} is not a valid date.`);
                data[field] = v;
                break;
            case 'yesno':
                data[field] = v === 'Yes' ? 'Yes' : 'No';
                break;
        }
    }

    if (!data.equipment_name) errors.push('Equipment name is required.');
    if (!data.department || !DEPT_VALUES.includes(data.department)) errors.push('Please select a valid department.');
    if (!data.status) data.status = 'Working';
    if (!C.STATUSES.includes(data.status)) errors.push('Please select a valid status.');
    if (data.amc_start_date && data.amc_end_date && data.amc_end_date < data.amc_start_date) {
        errors.push('AMC end date cannot be before the AMC start date.');
    }
    return { data, errors };
}

async function findDuplicate(data, excludeId = 0) {
    if (data.asset_id) {
        const [rows] = await pool.query('SELECT id FROM equipment WHERE asset_id = ? AND id <> ? LIMIT 1', [data.asset_id, excludeId]);
        if (rows.length) return `Asset ID "${data.asset_id}" is already used by another item.`;
    }
    if (data.asset_serial_no) {
        const [rows] = await pool.query('SELECT id FROM equipment WHERE asset_serial_no = ? AND id <> ? LIMIT 1', [data.asset_serial_no, excludeId]);
        if (rows.length) return `Serial no "${data.asset_serial_no}" is already registered to another item.`;
    }
    return null;
}

// Equipment rows plus the next service due date from the latest service record
const EQUIPMENT_SELECT = `
    SELECT e.*, u.username AS created_by_name,
        (SELECT m.next_due_date FROM maintenance_logs m
          WHERE m.equipment_id = e.id
          ORDER BY m.service_date DESC, m.id DESC LIMIT 1) AS next_service_due
    FROM equipment e
    LEFT JOIN users u ON u.id = e.created_by`;

// ---------------------------------------------------------------------------
// Auth
// ---------------------------------------------------------------------------
app.get('/api/meta', (req, res) => {
    res.json({
        departments: C.DEPARTMENTS, statuses: C.STATUSES, conditions: C.CONDITIONS,
        serviceTypes: C.SERVICE_TYPES, roles: C.ROLES,
    });
});

app.get('/api/me', (req, res) => {
    if (!req.user) return res.status(401).json({ error: 'Not logged in.' });
    res.json(req.user);
});

app.post('/api/signup', wrap(async (req, res) => {
    const username = String(req.body.username || '').trim();
    const password = String(req.body.password || '');

    if (!/^[A-Za-z0-9_.]{3,30}$/.test(username)) {
        return res.status(400).json({ error: 'Username must be 3-30 characters (letters, numbers, _ or .).' });
    }
    if (password.length < 6) {
        return res.status(400).json({ error: 'Password must be at least 6 characters.' });
    }

    const [existing] = await pool.query('SELECT id FROM users WHERE username = ?', [username]);
    if (existing.length) return res.status(409).json({ error: 'That username is already taken.' });

    const [[{ total }]] = await pool.query('SELECT COUNT(*) AS total FROM users');
    const role = Number(total) === 0 ? 'admin' : 'viewer';
    const hashed = await bcrypt.hash(password, 10);

    try {
        await pool.query('INSERT INTO users (username, password, role) VALUES (?, ?, ?)', [username, hashed, role]);
    } catch (err) {
        if (err.code === 'ER_DUP_ENTRY') return res.status(409).json({ error: 'That username is already taken.' });
        throw err;
    }

    res.status(201).json({
        role,
        message: role === 'admin'
            ? 'Account created as administrator (first user). You can log in now.'
            : 'Account created. You have view-only access until an administrator upgrades your role.',
    });
}));

app.post('/api/login', wrap(async (req, res) => {
    const username = String(req.body.username || '').trim();
    const password = String(req.body.password || '');

    const [rows] = await pool.query('SELECT id, username, password, role FROM users WHERE username = ?', [username]);
    const user = rows[0];
    const ok = user && await bcrypt.compare(password, user.password);
    if (!ok) return res.status(401).json({ error: 'Invalid username or password.' });

    // New session ID on login (prevents session fixation)
    await new Promise((resolve, reject) => req.session.regenerate(err => (err ? reject(err) : resolve())));
    req.session.userId = user.id;
    res.json({ id: user.id, username: user.username, role: user.role });
}));

app.post('/api/logout', (req, res) => {
    req.session.destroy(() => {
        res.clearCookie('connect.sid');
        res.json({ ok: true });
    });
});

// ---------------------------------------------------------------------------
// Equipment
// ---------------------------------------------------------------------------
app.get('/api/equipment', requireRole('viewer'), wrap(async (req, res) => {
    const [rows] = await pool.query(`${EQUIPMENT_SELECT} ORDER BY e.id DESC`);
    res.json(rows);
}));

app.get('/api/equipment/:id', requireRole('viewer'), wrap(async (req, res) => {
    const id = parseId(req.params.id);
    if (!id) return res.status(400).json({ error: 'Invalid equipment id.' });
    const [rows] = await pool.query(`${EQUIPMENT_SELECT} WHERE e.id = ?`, [id]);
    if (!rows.length) return res.status(404).json({ error: 'Equipment not found.' });
    res.json(rows[0]);
}));

app.post('/api/equipment', requireRole('staff'), wrap(async (req, res) => {
    const { data, errors } = cleanEquipment(req.body);
    if (errors.length) return res.status(400).json({ error: errors.join(' ') });

    const duplicate = await findDuplicate(data);
    if (duplicate) return res.status(409).json({ error: duplicate });

    const cols = Object.keys(data);
    const [result] = await pool.query(
        `INSERT INTO equipment (${cols.map(c => `\`${c}\``).join(', ')}, created_by)
         VALUES (${cols.map(() => '?').join(', ')}, ?)`,
        [...cols.map(c => data[c]), req.user.id]
    );
    await logActivity(req.user, 'Added equipment', result.insertId, data.equipment_name);
    res.status(201).json({ id: result.insertId, message: 'Equipment added successfully.' });
}));

app.put('/api/equipment/:id', requireRole('staff'), wrap(async (req, res) => {
    const id = parseId(req.params.id);
    if (!id) return res.status(400).json({ error: 'Invalid equipment id.' });

    const [existing] = await pool.query('SELECT * FROM equipment WHERE id = ?', [id]);
    if (!existing.length) return res.status(404).json({ error: 'Equipment not found.' });

    const { data, errors } = cleanEquipment(req.body);
    if (errors.length) return res.status(400).json({ error: errors.join(' ') });

    const duplicate = await findDuplicate(data, id);
    if (duplicate) return res.status(409).json({ error: duplicate });

    // Work out which fields actually changed, for the history log
    const old = existing[0];
    const norm = v => (v === null || v === undefined ? '' : String(v));
    const changed = Object.keys(data).filter(c => {
        const a = norm(old[c]);
        const b = norm(data[c]);
        if (a === b) return false;
        if (EQUIPMENT_FIELDS[c] === 'money' && a !== '' && b !== '') return Number(a) !== Number(b);
        return true;
    });

    const cols = Object.keys(data);
    await pool.query(
        `UPDATE equipment SET ${cols.map(c => `\`${c}\` = ?`).join(', ')} WHERE id = ?`,
        [...cols.map(c => data[c]), id]
    );

    if (changed.length) {
        let details = 'Changed: ' + changed.map(c => FIELD_LABELS[c] || c.replace(/_/g, ' ')).join(', ');
        if (changed.includes('status')) details += ` (status ${norm(old.status) || '-'} -> ${data.status})`;
        await logActivity(req.user, 'Edited equipment', id, details);
    }
    res.json({ id, message: 'Equipment updated successfully.' });
}));

app.delete('/api/equipment/:id', requireRole('admin'), wrap(async (req, res) => {
    const id = parseId(req.params.id);
    if (!id) return res.status(400).json({ error: 'Invalid equipment id.' });

    const conn = await pool.getConnection();
    try {
        await conn.beginTransaction();
        const [rows] = await conn.query('SELECT equipment_name, asset_id FROM equipment WHERE id = ?', [id]);
        if (!rows.length) {
            await conn.rollback();
            return res.status(404).json({ error: 'Equipment not found.' });
        }
        await conn.query('DELETE FROM maintenance_logs WHERE equipment_id = ?', [id]);
        await conn.query('DELETE FROM equipment WHERE id = ?', [id]);
        await conn.commit();
        await logActivity(req.user, 'Deleted equipment', id,
            `${rows[0].equipment_name}${rows[0].asset_id ? ` (${rows[0].asset_id})` : ''}`);
        res.json({ message: 'Equipment deleted.' });
    } catch (err) {
        await conn.rollback();
        throw err;
    } finally {
        conn.release();
    }
}));

// ---------------------------------------------------------------------------
// Maintenance / service history
// ---------------------------------------------------------------------------
app.get('/api/equipment/:id/maintenance', requireRole('viewer'), wrap(async (req, res) => {
    const id = parseId(req.params.id);
    if (!id) return res.status(400).json({ error: 'Invalid equipment id.' });
    const [rows] = await pool.query(
        `SELECT m.*, u.username AS created_by_name FROM maintenance_logs m
         LEFT JOIN users u ON u.id = m.created_by
         WHERE m.equipment_id = ? ORDER BY m.service_date DESC, m.id DESC`, [id]);
    res.json(rows);
}));

app.post('/api/equipment/:id/maintenance', requireRole('staff'), wrap(async (req, res) => {
    const id = parseId(req.params.id);
    if (!id) return res.status(400).json({ error: 'Invalid equipment id.' });

    const [eq] = await pool.query('SELECT id, status FROM equipment WHERE id = ?', [id]);
    if (!eq.length) return res.status(404).json({ error: 'Equipment not found.' });

    const b = req.body;
    const str = v => (v === undefined || v === null ? '' : String(v).trim());
    const serviceDate = str(b.service_date);
    const serviceType = str(b.service_type);
    const description = str(b.description);
    const performedBy = str(b.performed_by);
    const costText = str(b.cost);
    const nextDue = str(b.next_due_date);
    const newStatus = str(b.new_status);

    const errors = [];
    if (!isDate(serviceDate)) errors.push('Service date is required.');
    if (!C.SERVICE_TYPES.includes(serviceType)) errors.push('Please choose a service type.');
    if (description.length > 1000) errors.push('Description is too long (max 1000 characters).');
    if (performedBy.length > 100) errors.push('"Performed by" is too long.');
    const cost = costText === '' ? null : Number(costText);
    if (cost !== null && (!Number.isFinite(cost) || cost < 0)) errors.push('Cost must be a positive number.');
    if (nextDue && !isDate(nextDue)) errors.push('Next due date is not valid.');
    if (nextDue && isDate(serviceDate) && nextDue < serviceDate) errors.push('Next due date cannot be before the service date.');
    if (newStatus && !C.STATUSES.includes(newStatus)) errors.push('Invalid status.');
    if (errors.length) return res.status(400).json({ error: errors.join(' ') });

    const [result] = await pool.query(
        `INSERT INTO maintenance_logs (equipment_id, service_date, service_type, description, performed_by, cost, next_due_date, created_by)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
        [id, serviceDate, serviceType, description || null, performedBy || null, cost, nextDue || null, req.user.id]
    );

    let details = `${serviceType} on ${serviceDate}`;
    if (newStatus && newStatus !== eq[0].status) {
        await pool.query('UPDATE equipment SET status = ? WHERE id = ?', [newStatus, id]);
        details += ` (status ${eq[0].status} -> ${newStatus})`;
    }
    await logActivity(req.user, 'Logged service', id, details);
    res.status(201).json({ id: result.insertId, message: 'Service record added.' });
}));

app.delete('/api/maintenance/:id', requireRole('admin'), wrap(async (req, res) => {
    const id = parseId(req.params.id);
    if (!id) return res.status(400).json({ error: 'Invalid record id.' });
    const [rows] = await pool.query('SELECT equipment_id, service_type, service_date FROM maintenance_logs WHERE id = ?', [id]);
    if (!rows.length) return res.status(404).json({ error: 'Service record not found.' });
    await pool.query('DELETE FROM maintenance_logs WHERE id = ?', [id]);
    await logActivity(req.user, 'Deleted service record', rows[0].equipment_id, `${rows[0].service_type} on ${rows[0].service_date}`);
    res.json({ message: 'Service record deleted.' });
}));

app.get('/api/equipment/:id/activity', requireRole('viewer'), wrap(async (req, res) => {
    const id = parseId(req.params.id);
    if (!id) return res.status(400).json({ error: 'Invalid equipment id.' });
    const [rows] = await pool.query('SELECT * FROM activity_log WHERE equipment_id = ? ORDER BY id DESC LIMIT 50', [id]);
    res.json(rows);
}));

// ---------------------------------------------------------------------------
// Dashboard
// ---------------------------------------------------------------------------
app.get('/api/dashboard', requireRole('viewer'), wrap(async (req, res) => {
    const [[totals]] = await pool.query(`
        SELECT COUNT(*) AS total,
               COALESCE(SUM(purchase_cost), 0) AS total_value,
               COALESCE(SUM(under_amc = 'Yes'), 0) AS under_amc,
               COALESCE(SUM(status IN ('Under Maintenance', 'Out of Order')), 0) AS needs_attention,
               COALESCE(SUM(status = 'Condemned'), 0) AS condemned
        FROM equipment`);

    const [byDepartment] = await pool.query(`
        SELECT department, COUNT(*) AS count, COALESCE(SUM(purchase_cost), 0) AS value
        FROM equipment GROUP BY department ORDER BY count DESC`);

    const [byStatus] = await pool.query('SELECT status, COUNT(*) AS count FROM equipment GROUP BY status ORDER BY count DESC');

    const [warranty] = await pool.query(`
        SELECT id, asset_id, equipment_name, department, warranty_expiry_date AS due_date
        FROM equipment
        WHERE warranty_expiry_date BETWEEN CURDATE() AND CURDATE() + INTERVAL 30 DAY
          AND status <> 'Condemned'`);

    const [amcEnding] = await pool.query(`
        SELECT id, asset_id, equipment_name, department, amc_end_date AS due_date
        FROM equipment
        WHERE under_amc = 'Yes' AND amc_end_date IS NOT NULL
          AND amc_end_date <= CURDATE() + INTERVAL 30 DAY
          AND status <> 'Condemned'`);

    const [service] = await pool.query(`
        SELECT id, asset_id, equipment_name, department, next_service_due AS due_date
        FROM (${EQUIPMENT_SELECT}) t
        WHERE next_service_due IS NOT NULL
          AND next_service_due <= CURDATE() + INTERVAL 14 DAY
          AND status <> 'Condemned'`);

    const alerts = [
        ...warranty.map(r => ({ ...r, type: 'Warranty expiring' })),
        ...amcEnding.map(r => ({ ...r, type: 'AMC renewal' })),
        ...service.map(r => ({ ...r, type: 'Service due' })),
    ].sort((a, b) => String(a.due_date).localeCompare(String(b.due_date)));

    const [activity] = await pool.query('SELECT * FROM activity_log ORDER BY id DESC LIMIT 10');

    res.json({
        totals: {
            total: Number(totals.total),
            totalValue: Number(totals.total_value),
            underAmc: Number(totals.under_amc),
            needsAttention: Number(totals.needs_attention),
            condemned: Number(totals.condemned),
            warrantyExpiring: warranty.length,
            amcRenewals: amcEnding.length,
            serviceDue: service.length,
        },
        byDepartment: byDepartment.map(r => ({ ...r, count: Number(r.count), value: Number(r.value) })),
        byStatus: byStatus.map(r => ({ ...r, count: Number(r.count) })),
        alerts: alerts.slice(0, 25),
        activity,
    });
}));

// ---------------------------------------------------------------------------
// User management (admin)
// ---------------------------------------------------------------------------
app.get('/api/users', requireRole('admin'), wrap(async (req, res) => {
    const [rows] = await pool.query('SELECT id, username, role, created_at FROM users ORDER BY id');
    res.json(rows);
}));

app.put('/api/users/:id/role', requireRole('admin'), wrap(async (req, res) => {
    const id = parseId(req.params.id);
    const role = String(req.body.role || '');
    if (!id) return res.status(400).json({ error: 'Invalid user id.' });
    if (!C.ROLES.includes(role)) return res.status(400).json({ error: 'Invalid role.' });
    if (id === req.user.id) return res.status(400).json({ error: "You can't change your own role." });

    const [rows] = await pool.query('SELECT username FROM users WHERE id = ?', [id]);
    if (!rows.length) return res.status(404).json({ error: 'User not found.' });

    await pool.query('UPDATE users SET role = ? WHERE id = ?', [role, id]);
    await logActivity(req.user, 'Changed user role', null, `${rows[0].username} -> ${role}`);
    res.json({ message: `${rows[0].username} is now ${role}.` });
}));

// ---------------------------------------------------------------------------
// Breakdown reports
// ---------------------------------------------------------------------------
require('./breakdowns')(app, { pool, wrap, requireRole, parseId, logActivity });

// ---------------------------------------------------------------------------
// Errors
// ---------------------------------------------------------------------------
app.use('/api', (req, res) => res.status(404).json({ error: 'Not found.' }));

// eslint-disable-next-line no-unused-vars
app.use((err, req, res, next) => {
    if (err.type === 'entity.parse.failed') return res.status(400).json({ error: 'Invalid request data.' });
    console.error(err);
    res.status(500).json({ error: 'Something went wrong on the server.' });
});

initDatabase()
    .then(() => app.listen(PORT, () => console.log(`Server running at http://localhost:${PORT}`)))
    .catch(err => {
        console.error('Could not start the server:', err.message);
        console.error('Check your MySQL settings in the .env file.');
        process.exit(1);
    });
