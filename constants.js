// Single source of truth for dropdown values (served to the browser via /api/meta)

const DEPARTMENTS = [
    ['pathology', 'Pathology'],
    ['radiology', 'Radiology'],
    ['medicine', 'Medicine'],
    ['anesthesia', 'Anesthesia'],
    ['gynecology', 'Gynecology'],
    ['surgery', 'Surgery'],
    ['ophthalmology', 'Ophthalmology'],
    ['orthopedics', 'Orthopedics'],
    ['physiotherapy', 'Physiotherapy'],
    ['ent', 'ENT'],
    ['dental', 'Dental'],
    ['pediatrics', 'Pediatrics'],
    ['psychiatry', 'Psychiatry'],
    ['dispensaries', 'Dispensaries'],
].map(([value, label]) => ({ value, label }));

const STATUSES = ['Working', 'Under Maintenance', 'Out of Order', 'Condemned'];

const CONDITIONS = ['New', 'Good', 'Fair', 'Poor'];

const SERVICE_TYPES = [
    'Preventive Maintenance',
    'Breakdown Repair',
    'Calibration',
    'Inspection',
    'Installation',
    'Other',
];

// viewer = read only, staff = add/edit + log services, admin = everything incl. delete & users
const ROLES = ['viewer', 'staff', 'admin'];

module.exports = { DEPARTMENTS, STATUSES, CONDITIONS, SERVICE_TYPES, ROLES };
