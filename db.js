const mysql = require('mysql2/promise');

const host = process.env.DB_HOST || 'localhost';

const config = {
    host,
    port: Number(process.env.DB_PORT) || 3306,
    user: process.env.DB_USER || 'root',
    password: process.env.DB_PASSWORD || '',
    database: process.env.DB_NAME || 'equipment_db',
    // MySQL 8 uses "caching_sha2_password" login, which needs the server's key.
    // Fetching it is safe when MySQL runs on this same computer, so allow it
    // only for localhost. For a remote database, connect over SSL instead.
    allowPublicKeyRetrieval: ['localhost', '127.0.0.1', '::1'].includes(host),
};

// dateStrings: true returns DATE columns as 'YYYY-MM-DD' text.
// Without it, dates are converted to JS Date objects in UTC and show up
// one day early in India (UTC+5:30) - a bug in the original version.
const pool = mysql.createPool({
    ...config,
    waitForConnections: true,
    connectionLimit: 10,
    dateStrings: true,
});

async function columnExists(table, column) {
    const [rows] = await pool.query(
        'SELECT 1 FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = ? AND TABLE_NAME = ? AND COLUMN_NAME = ?',
        [config.database, table, column]
    );
    return rows.length > 0;
}

async function addColumnIfMissing(table, column, definition) {
    if (await columnExists(table, column)) return false;
    await pool.query(`ALTER TABLE \`${table}\` ADD COLUMN \`${column}\` ${definition}`);
    console.log(`  + added column ${table}.${column}`);
    return true;
}

/**
 * Creates the database and tables if they don't exist, and upgrades an
 * existing database from the old version (adds new columns/tables).
 * Safe to run on every start.
 */
async function initDatabase() {
    const bootstrap = await mysql.createConnection({
        host: config.host, port: config.port, user: config.user, password: config.password,
        allowPublicKeyRetrieval: config.allowPublicKeyRetrieval,
    });
    await bootstrap.query(`CREATE DATABASE IF NOT EXISTS \`${config.database}\``);
    await bootstrap.end();

    console.log('Checking database tables...');

    // ---- users ----
    await pool.query(`CREATE TABLE IF NOT EXISTS users (
        id INT AUTO_INCREMENT PRIMARY KEY,
        username VARCHAR(50) NOT NULL UNIQUE,
        password VARCHAR(255) NOT NULL
    )`);
    const roleAdded = await addColumnIfMissing('users', 'role', "VARCHAR(20) NOT NULL DEFAULT 'viewer'");
    if (roleAdded) {
        // Accounts from the old version could already add/edit, so keep that.
        await pool.query("UPDATE users SET role = 'staff'");
    }
    await addColumnIfMissing('users', 'created_at', 'TIMESTAMP DEFAULT CURRENT_TIMESTAMP');

    // ---- equipment ----
    await pool.query(`CREATE TABLE IF NOT EXISTS equipment (
        id INT AUTO_INCREMENT PRIMARY KEY,
        equipment_name VARCHAR(150) NOT NULL,
        location VARCHAR(150),
        department VARCHAR(50),
        asset_type VARCHAR(100),
        asset_make VARCHAR(100),
        asset_model VARCHAR(100),
        asset_serial_no VARCHAR(100),
        purchase_cost DECIMAL(14,2),
        purchase_year INT,
        vendor VARCHAR(150),
        warranty_expiry_date DATE,
        asset_condition VARCHAR(50),
        under_amc VARCHAR(3) DEFAULT 'No',
        oem_authorized_amc VARCHAR(3) DEFAULT 'No',
        amc_vendor VARCHAR(150),
        amc_start_date DATE,
        amc_end_date DATE,
        amc_cost DECIMAL(14,2),
        amc_due_date DATE,
        amc_estimated_value DECIMAL(14,2),
        document_uploaded VARCHAR(255),
        asset_id VARCHAR(50)
    )`);
    // Older databases may have an equipment table without an "id" column.
    // Every page needs one to identify each item, so create it.
    if (!(await columnExists('equipment', 'id'))) {
        const [autoCols] = await pool.query(
            `SELECT COLUMN_NAME FROM information_schema.COLUMNS
             WHERE TABLE_SCHEMA = ? AND TABLE_NAME = 'equipment' AND EXTRA LIKE '%auto_increment%'`,
            [config.database]
        );
        if (autoCols.length) {
            // An auto-number column exists under another name: rename it to id
            await pool.query(`ALTER TABLE equipment RENAME COLUMN \`${autoCols[0].COLUMN_NAME}\` TO id`);
            console.log(`  + renamed equipment.${autoCols[0].COLUMN_NAME} to equipment.id`);
        } else {
            // No auto-number column: add one (existing rows get numbered 1, 2, 3...)
            await pool.query('ALTER TABLE equipment ADD COLUMN id INT NOT NULL AUTO_INCREMENT UNIQUE FIRST');
            console.log('  + added column equipment.id (numbered existing rows)');
        }
    }

    await addColumnIfMissing('equipment', 'status',"VARCHAR(30) NOT NULL DEFAULT 'Working'");
    await addColumnIfMissing('equipment', 'notes', 'TEXT');
    await addColumnIfMissing('equipment', 'created_by', 'INT NULL');
    await addColumnIfMissing('equipment', 'created_at', 'TIMESTAMP DEFAULT CURRENT_TIMESTAMP');
    await addColumnIfMissing('equipment', 'updated_at', 'TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP');

    // Fix department spellings/case used by the old forms so filters match.
    await pool.query(`UPDATE equipment SET department = CASE LOWER(department)
            WHEN 'pschyciatry' THEN 'psychiatry'
            WHEN 'opthalmology' THEN 'ophthalmology'
            ELSE LOWER(department) END
        WHERE department IS NOT NULL AND department <> ''`);

    // ---- maintenance / service history ----
    await pool.query(`CREATE TABLE IF NOT EXISTS maintenance_logs (
        id INT AUTO_INCREMENT PRIMARY KEY,
        equipment_id INT NOT NULL,
        service_date DATE NOT NULL,
        service_type VARCHAR(50) NOT NULL,
        description TEXT,
        performed_by VARCHAR(100),
        cost DECIMAL(14,2),
        next_due_date DATE,
        created_by INT NULL,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        INDEX idx_maint_equipment (equipment_id)
    )`);

    // ---- activity / audit log ----
    await pool.query(`CREATE TABLE IF NOT EXISTS activity_log (
        id INT AUTO_INCREMENT PRIMARY KEY,
        user_id INT NULL,
        username VARCHAR(50),
        action VARCHAR(50) NOT NULL,
        equipment_id INT NULL,
        details VARCHAR(500),
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        INDEX idx_activity_equipment (equipment_id)
    )`);

    // ---- breakdown reports ----
    await pool.query(`CREATE TABLE IF NOT EXISTS breakdowns (
        id INT AUTO_INCREMENT PRIMARY KEY,
        equipment_id INT NOT NULL,
        problem VARCHAR(500) NOT NULL,
        priority VARCHAR(10) NOT NULL DEFAULT 'Medium',
        status VARCHAR(20) NOT NULL DEFAULT 'Reported',
        reported_by VARCHAR(50),
        reported_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        fixed_at DATETIME NULL
    )`);

    // Make sure there is at least one admin: promote the oldest account.
    const [[{ admins }]] = await pool.query("SELECT COUNT(*) AS admins FROM users WHERE role = 'admin'");
    if (Number(admins) === 0) {
        const [result] = await pool.query("UPDATE users SET role = 'admin' ORDER BY id LIMIT 1");
        if (result.affectedRows) console.log('  * no admin found: promoted the oldest user account to admin');
    }

    console.log('Database ready.');
}

module.exports = { pool, initDatabase };
