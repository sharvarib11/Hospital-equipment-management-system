# Hospital Equipment Management System

A web-based equipment management application built with **Node.js, Express, MySQL, and vanilla JavaScript**. It helps hospital teams maintain an equipment register, monitor warranty and Annual Maintenance Contract (AMC) dates, record service activity, and identify equipment that needs attention.

> **Project status:** Version 2.0 — local/demo application. The project includes authentication, role-based access, equipment and maintenance workflows, dashboard summaries, and database setup/migration logic.

## Overview

The application brings equipment information and maintenance records into one place. Users can browse equipment, check its current status, review warranty and AMC information, and see service history. Dashboard alerts highlight upcoming or overdue actions.

## Features

### Dashboard

- Equipment count and total recorded purchase value.
- Counts for equipment under AMC, condemned equipment, and equipment that is out of order or under maintenance.
- Alerts for warranties expiring within 30 days, AMC end dates that have passed or are within 30 days, and services due or overdue within the next 14 days.
- Equipment breakdowns by department and status.
- Recent activity feed.
- Links from dashboard counts and breakdowns to the corresponding equipment list filters.

### Equipment register

- Add, view, and edit equipment records.
- Store asset ID, equipment name, department, location, type, make, model, serial number, condition, status, notes, vendor, purchase cost, purchase year, and warranty expiry.
- Record AMC details, including provider, authorised-OEM status, dates, cost, due date, and estimated value.
- Search across equipment name, asset ID, serial number, vendor, make, model, location, and asset type.
- Filter by department, status, alert type, and purchase-year range.
- Sort supported columns and navigate results with pagination.
- Export the currently filtered equipment list to CSV for spreadsheet use.
- Prevent duplicate asset IDs and serial numbers.

### Equipment details and maintenance

- View equipment, purchase, warranty, and AMC information on a single detail page.
- Print an equipment detail page.
- Record preventive maintenance, breakdown repairs, calibration, inspections, installation, or other service work.
- Capture service date, work description, service provider/person, cost, and next due date.
- Optionally update equipment status while recording a service entry.
- View maintenance history and the total recorded maintenance spend for an item.

### Accounts and permissions

| Role | Permissions |
| --- | --- |
| **Viewer** | View the dashboard, equipment records, maintenance history, and activity history. |
| **Staff** | Viewer permissions, plus add/edit equipment and record service activity. |
| **Admin** | Staff permissions, plus delete equipment and service records and manage user roles. |

- Usernames and passwords are checked during login; passwords are hashed with `bcryptjs` before storage.
- The first account registered in a new database is assigned the Admin role.
- Later registrations receive Viewer access until an Admin changes their role.
- The server checks permissions for protected pages and API operations.
- A fresh session ID is created after a successful login.

### Activity history

The application records actions such as adding, editing, and deleting equipment, logging or deleting service records, and changing user roles. Equipment edit entries record the names of fields that changed.

## Technology stack

| Area | Technology |
| --- | --- |
| Runtime | Node.js 18 or later |
| Server | Express 4 |
| Database | MySQL |
| Database driver | `mysql2` |
| Authentication | `express-session` and `bcryptjs` |
| Configuration | `dotenv` |
| Front end | HTML, CSS, and vanilla JavaScript |

## Getting started

### Prerequisites

- [Node.js 18 or later](https://nodejs.org/)
- MySQL Server
- npm (included with Node.js)

### 1. Get the project

Clone the repository or download the project files, then open a terminal in the project directory.

```bash
git clone https://github.com/sharvarib11/Hospital-equipment-management-system.git
cd Hospital-equipment-management-system
```

If you downloaded the ZIP instead, extract it and open a terminal in the extracted project folder.

### 2. Install dependencies

```bash
npm install
```

### 3. Configure environment variables

Create a `.env` file by copying `.env.example`.

**Windows PowerShell:**

```powershell
Copy-Item .env.example .env
```

**macOS / Linux:**

```bash
cp .env.example .env
```

Edit `.env` and enter the connection details for your local MySQL installation. Generate a strong, random session secret; for example:

```bash
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
```

Use the generated value for `SESSION_SECRET` in `.env`.

| Variable | Purpose | Default used by the app |
| --- | --- | --- |
| `PORT` | Port used by the Express server | `3000` |
| `DB_HOST` | MySQL host | `localhost` |
| `DB_PORT` | MySQL port | `3306` |
| `DB_USER` | MySQL username | `root` |
| `DB_PASSWORD` | MySQL password | Empty string |
| `DB_NAME` | Database name | `equipment_db` |
| `SESSION_SECRET` | Secret used to sign session cookies | Development fallback only; set your own value |

**Important:** `.env` contains private configuration and must not be committed or included in shared ZIP files. Keep `.env.example` in the repository with placeholder values only.

### 4. Start the application

```bash
npm start
```

For development with Node's watch mode:

```bash
npm run dev
```

Open [http://localhost:3000](http://localhost:3000) in your browser. If you changed `PORT`, use that port instead.

### 5. Create the administrator account

Open the sign-up page and create the first account. In a new database, the first registered account becomes the Admin. Sign in with that account, then use **User Management** to promote other users to Staff or Admin as appropriate.

## Database setup and upgrade behaviour

On startup, the application:

1. Connects to the MySQL server using the `.env` settings.
2. Creates the configured database if it does not already exist.
3. Creates the required tables if they are missing.
4. Adds selected columns and tables needed by the current version when upgrading an older database.
5. Normalises two legacy department spelling variants so they match the current department filters.
6. Ensures that an Admin account exists by promoting the oldest existing account if no Admin is present.

The startup routine is designed to retain existing equipment and account records; it does not drop the application tables. **Back up an existing database before running a version upgrade.** The MySQL account configured in `.env` needs permission to create the database and alter/create tables.

## Project structure

```text
hospital-equipment-system/
├── server.js              # Express server, authentication, API routes and validation
├── db.js                  # MySQL connection pool, table creation and upgrade logic
├── constants.js           # Departments, statuses, conditions, service types and roles
├── .env.example           # Example environment configuration (no real secrets)
├── package.json           # Dependencies and npm scripts
└── public/
    ├── common.js           # Shared front-end helpers and API utilities
    ├── styles.css          # Application styles and responsive layout
    ├── login.html          # Login page
    ├── signup.html         # Registration page
    ├── dashboard.html      # Dashboard layout
    ├── dashboard.js        # Dashboard data and rendering
    ├── equipment.html      # Equipment list layout
    ├── equipment.js        # Search, filters, sorting, pagination and CSV export
    ├── form.html           # Add/edit equipment form
    ├── form.js             # Equipment form behaviour
    ├── view.html           # Equipment details and maintenance layout
    ├── view.js             # Equipment details, service history and activity
    ├── users.html          # Admin user-management page
    └── users.js            # User-role management behaviour
```

## API overview

All API routes are served by the Express application. Protected routes require a logged-in user with the appropriate role.

| Method | Endpoint | Access | Purpose |
| --- | --- | --- | --- |
| `POST` | `/api/signup` | Public | Register an account |
| `POST` | `/api/login` | Public | Sign in |
| `POST` | `/api/logout` | Session | Sign out |
| `GET` | `/api/me` | Session | Get the current user |
| `GET` | `/api/meta` | Public | Get dropdown metadata |
| `GET` | `/api/dashboard` | Viewer+ | Dashboard summaries and alerts |
| `GET` | `/api/equipment` | Viewer+ | List equipment |
| `GET` | `/api/equipment/:id` | Viewer+ | Get one equipment record |
| `POST` | `/api/equipment` | Staff+ | Add equipment |
| `PUT` | `/api/equipment/:id` | Staff+ | Edit equipment |
| `DELETE` | `/api/equipment/:id` | Admin | Delete equipment and its service history |
| `GET` | `/api/equipment/:id/maintenance` | Viewer+ | View service history |
| `POST` | `/api/equipment/:id/maintenance` | Staff+ | Add a service record |
| `DELETE` | `/api/maintenance/:id` | Admin | Delete a service record |
| `GET` | `/api/equipment/:id/activity` | Viewer+ | View equipment activity history |
| `GET` | `/api/users` | Admin | List users |
| `PUT` | `/api/users/:id/role` | Admin | Change a user's role |

## Validation and safeguards

- Server-side validation for required fields, supported departments/statuses/service types, dates, and numeric values.
- AMC end date cannot be earlier than its start date.
- A service's next due date cannot be earlier than its service date.
- Duplicate asset IDs and serial numbers are rejected.
- Passwords are stored as bcrypt hashes, not plain text.
- Session cookies are configured as `HttpOnly` and `SameSite=Lax`.
- User-supplied values rendered in the interface are escaped, and CSV text values beginning with formula characters are prefixed to reduce spreadsheet formula-injection risk.

## Current limitations and possible enhancements

The following are **not currently implemented**; they are possible future improvements:

- Upload and manage invoices, manuals, and AMC contract documents.
- Generate QR labels that link to equipment detail pages.
- Send email reminders for warranty, AMC, and service due dates.
- Add an equipment-transfer workflow with department-level approval.

## Security and deployment note

This project is configured for local development and demonstration. Before exposing it to the public internet or using it with real hospital data, review the deployment security setup. In particular, configure HTTPS and secure cookies, use a persistent production session store instead of Express's default in-memory store, set a strong `SESSION_SECRET`, use a dedicated least-privilege MySQL account, and add appropriate protections such as login rate limiting and CSRF controls. Do not use real patient information or sensitive operational data in a public demo.

## Acknowledgement

This project was developed with guidance based on provided requirements.
