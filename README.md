# Hospital Equipment Management System (v2)

Node.js + Express + MySQL app for tracking hospital equipment: inventory, warranty and AMC
dates, service/maintenance history, user roles and a dashboard of what needs attention.

## Setup

1. Install [Node.js 18+](https://nodejs.org) and MySQL.
2. In this folder run:
   ```bash
   npm install
   ```
3. Copy `.env.example` to `.env` and put in your MySQL password and a random `SESSION_SECRET`.
4. Start the server:
   ```bash
   npm start
   ```
5. Open http://localhost:3000

On start, the app creates the database and tables if they don't exist. If you already have the
old `equipment_db`, it **upgrades it automatically** (adds the new columns and tables, keeps
all your data). Nothing is deleted.

### First login
- **New database:** the first account you sign up with becomes the **admin**.
- **Existing database:** old accounts become **staff**, and the oldest account is made **admin**.

## Roles

| Role   | Can do |
|--------|--------|
| Viewer | View dashboard, equipment and history (new sign-ups start here) |
| Staff  | + add/edit equipment, log services |
| Admin  | + delete equipment/service records, manage user roles |

## Features

- **Dashboard**: totals, total asset value, out-of-order count, and alerts for warranties
  expiring, AMC renewals and services due. Click a tile to see the matching equipment.
- **Equipment list**: search (name, asset ID, serial no, vendor, make, model, location),
  filter by department, status, alert type and year range, sortable columns, pagination,
  **Export CSV** (opens in Excel).
- **Equipment detail page**: all fields, warranty/AMC status, printable.
- **Service & maintenance history**: log preventive maintenance, repairs, calibration etc.
  with cost and next due date; optionally update the equipment status at the same time.
- **Change history**: who added/edited/deleted what, and which fields changed.
- **Status** (Working / Under Maintenance / Out of Order / Condemned) and **Condition** dropdowns.
- **User management** page for admins.
- One shared **Add/Edit form**, grouped into sections; AMC fields only show when "Under AMC" is Yes.
- Responsive layout for phones.

## Fixes from v1

- Edit page crashed while loading (it referenced a `document_uploaded` field that wasn't on the
  form), so Asset ID never filled in.
- Dates showed **one day early** in India because of a UTC conversion. Fixed with `dateStrings`.
- "Psychiatry" filter never matched (`pschyciatry` vs `psychiatry`); "Ophthalmology" was misspelt.
  Existing records are corrected automatically.
- DB password and session secret moved out of the code into `.env`.
- Any new sign-up could edit everything. Now signups are view-only until an admin upgrades them.
- All pages now require login, and the server checks permissions on every request.
- Data shown in tables is HTML-escaped (prevents script injection via equipment/vendor names).
- Server-side validation (required fields, valid department/dates/numbers, AMC end ≥ start),
  and duplicate Asset ID / Serial No are rejected.
- Login creates a fresh session ID; passwords need 6+ characters.

## Project structure

```
server.js        routes + validation
db.js            MySQL pool + automatic table creation/upgrade
constants.js     departments, statuses, conditions, service types, roles
public/
  common.js      shared helpers (API calls, formatting, sidebar)
  styles.css
  login.html, signup.html
  dashboard.html/.js
  equipment.html/.js   list
  form.html/.js        add + edit
  view.html/.js        details + service history
  users.html/.js       admin only
```

## API summary

| Method | URL | Role |
|---|---|---|
| POST | /api/signup, /api/login, /api/logout | – |
| GET | /api/me, /api/meta | – |
| GET | /api/dashboard | viewer |
| GET | /api/equipment, /api/equipment/:id | viewer |
| POST / PUT | /api/equipment, /api/equipment/:id | staff |
| DELETE | /api/equipment/:id | admin |
| GET / POST | /api/equipment/:id/maintenance | viewer / staff |
| DELETE | /api/maintenance/:id | admin |
| GET | /api/equipment/:id/activity | viewer |
| GET / PUT | /api/users, /api/users/:id/role | admin |

## Ideas for next steps

- Upload documents (invoice, manual, AMC contract) with `multer`
- QR code label per asset that opens its detail page
- Email reminders for expiring warranties/AMCs
- Equipment transfer between departments with approval
