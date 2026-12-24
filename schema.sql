-- Hospital Equipment Management System: database setup
-- Safe to run again: existing tables and data are left as they are.

CREATE DATABASE IF NOT EXISTS equipment_db;
USE equipment_db;

-- 1. People who can log in
CREATE TABLE IF NOT EXISTS users (
    id          INT AUTO_INCREMENT PRIMARY KEY,
    username    VARCHAR(50)  NOT NULL UNIQUE,
    password    VARCHAR(255) NOT NULL,                 -- stored hashed by the app
    role        VARCHAR(20)  NOT NULL DEFAULT 'viewer', -- viewer, staff, admin
    created_at  TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- 2. One row per machine
CREATE TABLE IF NOT EXISTS equipment (
    id                    INT AUTO_INCREMENT PRIMARY KEY,
    asset_id              VARCHAR(50),
    equipment_name        VARCHAR(150) NOT NULL,
    location              VARCHAR(150),
    department            VARCHAR(50),
    asset_type            VARCHAR(100),
    asset_make            VARCHAR(100),
    asset_model           VARCHAR(100),
    asset_serial_no       VARCHAR(100),
    purchase_cost         DECIMAL(14,2),
    purchase_year         INT,
    vendor                VARCHAR(150),
    warranty_expiry_date  DATE,
    asset_condition       VARCHAR(50),
    status                VARCHAR(30) NOT NULL DEFAULT 'Working',
    -- AMC = Annual Maintenance Contract
    under_amc             VARCHAR(3) DEFAULT 'No',
    oem_authorized_amc    VARCHAR(3) DEFAULT 'No',
    amc_vendor            VARCHAR(150),
    amc_start_date        DATE,
    amc_end_date          DATE,
    amc_cost              DECIMAL(14,2),
    amc_due_date          DATE,
    amc_estimated_value   DECIMAL(14,2),
    document_uploaded     VARCHAR(255),
    notes                 TEXT,
    created_by            INT NULL,
    created_at            TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at            TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
);

-- 3. Service and repair history
CREATE TABLE IF NOT EXISTS maintenance_logs (
    id             INT AUTO_INCREMENT PRIMARY KEY,
    equipment_id   INT NOT NULL,          -- matches equipment.id
    service_date   DATE NOT NULL,
    service_type   VARCHAR(50) NOT NULL,
    description    TEXT,
    performed_by   VARCHAR(100),
    cost           DECIMAL(14,2),
    next_due_date  DATE,
    created_by     INT NULL,
    created_at     TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    INDEX idx_maint_equipment (equipment_id)
);

-- 4. Who changed what
CREATE TABLE IF NOT EXISTS activity_log (
    id            INT AUTO_INCREMENT PRIMARY KEY,
    user_id       INT NULL,
    username      VARCHAR(50),
    action        VARCHAR(50) NOT NULL,
    equipment_id  INT NULL,
    details       VARCHAR(500),
    created_at    TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    INDEX idx_activity_equipment (equipment_id)
);

SHOW TABLES;