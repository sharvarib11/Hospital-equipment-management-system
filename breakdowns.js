// Breakdown reporting routes
const PRIORITIES = ['Low', 'Medium', 'Urgent'];
const STATUSES = ['Reported', 'In Progress', 'Fixed'];

module.exports = (app, { pool, wrap, requireRole, parseId, logActivity }) => {
    // Keep the machine's status in step with its open breakdown reports
    async function syncStatus(equipmentId, justFixed) {
        const [[open]] = await pool.query(`
            SELECT SUM(status = 'In Progress') AS repairing, SUM(priority = 'Urgent') AS urgent
            FROM breakdowns WHERE equipment_id = ? AND status <> 'Fixed'`, [equipmentId]);
        let status = null;
        if (Number(open.repairing)) status = 'Under Maintenance';
        else if (Number(open.urgent)) status = 'Out of Order';
        else if (justFixed) status = 'Working';
        if (status) {
            await pool.query("UPDATE equipment SET status = ? WHERE id = ? AND status <> 'Condemned'", [status, equipmentId]);
        }
    }

    app.get('/api/breakdowns', requireRole('viewer'), wrap(async (req, res) => {
        // Open reports first, urgent at the top
        const [reports] = await pool.query(`
            SELECT b.*, e.equipment_name, e.location
            FROM breakdowns b JOIN equipment e ON e.id = b.equipment_id
            ORDER BY b.status = 'Fixed', FIELD(b.priority, 'Urgent', 'Medium', 'Low'), b.reported_at DESC`);
        const [equipment] = await pool.query('SELECT id, equipment_name, location FROM equipment ORDER BY equipment_name');
        res.json({ reports, equipment });
    }));

    app.post('/api/breakdowns', requireRole('viewer'), wrap(async (req, res) => {
        const { equipment_id, problem, priority } = req.body || {};
        const id = parseId(equipment_id);
        const text = String(problem || '').trim();
        if (!id || !text || text.length > 500 || !PRIORITIES.includes(priority)) {
            return res.status(400).json({ error: 'Choose a machine and priority, and describe the problem (up to 500 characters).' });
        }
        const [found] = await pool.query('SELECT id FROM equipment WHERE id = ?', [id]);
        if (!found.length) return res.status(404).json({ error: 'Equipment not found.' });

        await pool.query('INSERT INTO breakdowns (equipment_id, problem, priority, reported_by) VALUES (?, ?, ?, ?)',
            [id, text, priority, req.user.username]);
        await syncStatus(id, false);
        await logActivity(req.user, 'Reported breakdown', id, text);
        res.json({ message: 'Breakdown reported.' });
    }));

    app.put('/api/breakdowns/:id', requireRole('staff'), wrap(async (req, res) => {
        const id = parseId(req.params.id);
        const status = (req.body || {}).status;
        if (!id || !STATUSES.includes(status)) return res.status(400).json({ error: 'Invalid status.' });

        const [rows] = await pool.query('SELECT equipment_id FROM breakdowns WHERE id = ?', [id]);
        if (!rows.length) return res.status(404).json({ error: 'Report not found.' });

        await pool.query("UPDATE breakdowns SET status = ?, fixed_at = IF(? = 'Fixed', NOW(), NULL) WHERE id = ?", [status, status, id]);
        await syncStatus(rows[0].equipment_id, status === 'Fixed');
        await logActivity(req.user, 'Updated breakdown', rows[0].equipment_id, status);
        res.json({ message: `Marked as ${status}.` });
    }));
};
