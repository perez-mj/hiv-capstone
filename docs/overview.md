# OMPH HIV-CARE - Technical Documentation

## System Overview

This is a **clinic management system** for HIV patient care with two main offices: **Testing** (for HIV testing and counseling) and **Treatment** (for ART prescription and follow-up care). The system includes a patient portal, staff workflows, queue management, and a kiosk for self check-in.

---

## Technology Stack

| Layer | Technology |
|-------|-----------|
| Backend | Node.js with Express.js |
| Database | MariaDB (relational database) |
| ORM | Sequelize |
| Authentication | JWT (JSON Web Tokens) + bcrypt password hashing |
| Real-time Updates | Socket.IO |
| Blockchain Audit | MultiChain (single node for tamper-proof logging) |
| Frontend | Vue.js with Vuetify |
| Kiosk Hardware | Orange Pi Zero3 with thermal printer |

---

## Database Structure (Tables and Relationships)

### Core Entities

**Users**
- Stores login credentials and role information
- Fields: id, username, email, password_hash, role, office, is_active, last_login
- Roles: patient, staff, admin
- Office assignment only for staff (testing or treatment)

**Patients**
- Stores demographic and medical status information
- Links to User (optional, for patient portal access)
- Fields: patient_facility_code, first_name, middle_name, last_name, birth_date, sex, contact_number, address, status (testing/treatment)
- One patient can have many appointments, many testing encounters, many treatment encounters

**Appointments**
- Stores scheduled visits to either office
- Fields: patient_id, office (testing/treatment), appointment_date, time_slot, type (scheduled/walk-in), status, queue_number
- Status values: pending, checked-in, completed, cancelled, no-show

**Testing Encounters**
- Records each HIV testing session
- Contains pre-test counseling data, HIV test result, post-test counseling data, and referral flag
- Required fields: pretest_conducted must be true before recording hiv_result
- Blockchain hash stored for audit

**Treatment Encounters**
- Records each ART treatment session
- Contains consultation notes, prescription details, lab results (as JSON), adherence monitoring
- Tracks next appointment date

**Queues**
- Daily queue for each office
- Tracks current_number, completed_count, skipped_count, noshow_count
- One queue per office per day

**Queue Entries**
- Individual patients in the queue
- Fields: queue_number, position, status (waiting/in-progress/completed/skipped/no-show)
- Links to patient and optional appointment

**Audit Logs**
- Records all user actions for security compliance
- Stores old_data and new_data as JSON for change tracking
- Retention period: 7 years

**System Settings**
- Key-value store for configuration
- Examples: daily_capacity_testing=16, queue_prefix_testing=T

**Notifications**
- Messages sent to users (appointment reminders, alerts)

---

## Business Rules (Critical)

### Patient Registration
- Contact number must be unique across all patients
- Minor patients (under 18) require guardian name and contact
- Registration automatically creates a User account with role="patient"

### Appointment Booking
- Cannot book two appointments for same patient on same day and time slot
- Daily capacity limits enforced per office (read from system_settings)
- Walk-in appointments are created on-the-fly when patient arrives

### Queue Management
- Queue numbers format: T-001 (Testing) or R-001 (Treatment)
- Walk-in patients are placed after all scheduled appointments for the same time slot
- When "Call Next" is clicked, current patient status changes to completed, next waiting becomes in-progress
- Real-time queue updates broadcast via Socket.IO to all connected clients (staff screens and kiosk display)

### Testing Workflow (Sequential Steps)
1. Staff selects patient from queue or search
2. Pre-test counseling must be completed first (checklist + notes)
3. HIV test result recorded (positive, negative, or indeterminate)
4. Post-test counseling conducted
5. If result = positive:
   - System automatically creates referral to treatment office
   - Patient status changes from "testing" to "treatment"
   - Optional: create placeholder appointment in treatment office

### Treatment Workflow
- Patient must have status="treatment" to be seen (either from positive test or existing treatment patient)
- Consultation notes recorded (SOAP format: subjective, objective, assessment, plan)
- ART prescription includes medication name, dosage, frequency, quantity, refill date
- Lab results (CD4 count, viral load) stored as structured data
- Adherence monitoring tracks missed doses in last 30 days

### Blockchain Audit (MultiChain)
- Every TestingEncounter and TreatmentEncounter generates a SHA-256 hash
- Hash formula: SHA256(previous_hash + record_data + timestamp)
- Hash stored in both MariaDB record and MultiChain transaction
- Verification process: recompute hash from MariaDB data and compare with stored blockchain hash
- Any mismatch indicates tampering

### Access Control (Role-Based)

**Patient** (logged in via portal)
- View own profile (edit some fields)
- Book, view, cancel own appointments
- View own test results
- Cannot see other patients' data

**Staff - Testing Office**
- View all patients (read-only for treatment patients)
- Manage testing office queue (call next, skip, view)
- Create testing encounters
- View testing history of patients
- Cannot access treatment office workflows

**Staff - Treatment Office**
- View all patients (read-only for testing-only patients)
- Manage treatment office queue
- Create treatment encounters
- View treatment history
- Cannot access testing office workflows

**Admin**
- Full access to all data
- User management (create, deactivate staff accounts)
- System settings
- View audit logs and blockchain verification

---

## API Structure (No Code - Just Contracts)

### Authentication Endpoints

| Method | Path | Description | Who Can Call |
|--------|------|-------------|--------------|
| POST | /api/auth/register | Create new patient account | Public |
| POST | /api/auth/login | Login with username/password | Public |
| GET | /api/auth/me | Get current logged-in user info | Authenticated users |
| POST | /api/auth/logout | Invalidate session | Authenticated users |

**Login Request Body:** { username, password }
**Login Response:** { token, user: { id, username, role, office } }

### Patient Endpoints

| Method | Path | Description | Who Can Call |
|--------|------|-------------|--------------|
| GET | /api/patients | List all patients (paginated) | Staff, Admin |
| GET | /api/patients/:id | Get single patient details | Patient (self), Staff, Admin |
| POST | /api/patients | Create new patient | Staff, Admin |
| PUT | /api/patients/:id | Update patient | Patient (self limited), Staff, Admin |
| GET | /api/patients/:id/history | Get all encounters for patient | Patient (self), Staff, Admin |

### Appointment Endpoints

| Method | Path | Description |
|--------|------|-------------|
| POST | /api/appointments | Book new appointment |
| GET | /api/appointments/my | Get current user's appointments |
| GET | /api/appointments/date/:date | Get appointments for specific date (staff only) |
| PUT | /api/appointments/:id/cancel | Cancel appointment (with reason) |
| PUT | /api/appointments/:id/reschedule | Change appointment date/time |

**Appointment Status Flow:** pending → checked-in → completed OR cancelled OR no-show

### Queue Endpoints

| Method | Path | Description |
|--------|------|-------------|
| GET | /api/queue/:office/state | Get current queue (waiting list + now serving) |
| POST | /api/queue/:office/add | Add patient to queue (by appointment ID or walk-in) |
| POST | /api/queue/:office/next | Call next patient to be served |
| POST | /api/queue/:office/skip | Skip current patient (requires reason) |
| DELETE | /api/queue/:office/reset | End-of-day queue reset (admin only) |

**Queue State Response contains:**
- current_serving (queue_number, patient_name)
- waiting_count
- waiting_list (array with positions)
- stats (completed, skipped, noshow counts)

### Testing Office Endpoints

| Method | Path | Description |
|--------|------|-------------|
| POST | /api/testing/encounter | Save complete testing encounter |
| GET | /api/testing/encounters/:patientId | Get all testing encounters for patient |
| GET | /api/testing/encounter/:id | Get single testing encounter |
| PUT | /api/testing/encounter/:id | Update encounter (admin only) |

**Testing Encounter Data Structure:**
- pretest_counseling: { conducted (boolean), notes, checklist (array of strings) }
- hiv_test: { result (positive/negative/indeterminate), kit_lot_number, tested_by, test_date }
- posttest_counseling: { conducted, notes, checklist }
- referral: { referred_to_treatment (boolean), reason, referred_at }

**Business Rule:** Cannot submit encounter without pretest_conducted = true

### Treatment Office Endpoints

| Method | Path | Description |
|--------|------|-------------|
| POST | /api/treatment/encounter | Save treatment encounter |
| GET | /api/treatment/encounters/:patientId | Get treatment history |
| PUT | /api/treatment/encounter/:id | Update encounter (admin only) |

**Treatment Encounter Data Structure:**
- consultation_notes (text)
- art_prescription: { medication_name, dosage, frequency, quantity, refill_date, prescribed_by }
- lab_results: array of { type (CD4/viral_load), value, date, notes }
- adherence: { missed_doses_last_30_days (boolean), missed_dose_count, notes }
- next_appointment_date

### Reporting Endpoints

| Method | Path | Description |
|--------|------|-------------|
| GET | /api/reports/daily | Daily report (volume by office, test results, queue stats) |
| GET | /api/reports/monthly | Monthly aggregations |
| GET | /api/reports/positivity-rate | HIV positivity trend |
| GET | /api/reports/queue-performance | Average wait times, throughput |

### Audit & Admin Endpoints

| Method | Path | Description |
|--------|------|-------------|
| GET | /api/audit/logs | View audit trail (admin only) |
| GET | /api/audit/verify/:recordId | Verify blockchain hash for a record |
| GET | /api/audit/tamper-report | Scan for any tampered records |
| GET | /api/admin/users | List all users (admin only) |
| POST | /api/admin/users | Create staff account (admin only) |
| PUT | /api/admin/users/:id/deactivate | Disable user account (admin only) |
| GET | /api/admin/settings | Get system settings |
| PUT | /api/admin/settings | Update system settings |

---

## Real-Time Events (Socket.IO)

### Connection
- Client connects to WebSocket server
- Client joins room: `queue-{office}` (e.g., queue-testing, queue-treatment)

### Emitted Events (Server → Client)

| Event Name | Payload | When Triggered |
|------------|---------|----------------|
| queue-updated | { office, queue_number, waiting_count } | Patient added to queue or removed |
| next-called | { office, queue_number, patient_id } | Staff clicks "Call Next" |
| queue-reset | { office, date } | End-of-day reset (admin) |
| appointment-reminder | { appointment_id, date, time, office } | Scheduled (cron job daily) |

### Received Events (Client → Server)

| Event Name | Payload | Purpose |
|------------|---------|---------|
| join-queue | office | Client wants to receive updates for this office |
| leave-queue | office | Client stops receiving updates |

---

## Kiosk (Orange Pi Zero3) Behavior

### Hardware Setup
- Device: Orange Pi Zero3 (1.5GB RAM, 8GB SD card)
- OS: Dietpi
- Display: HDMI screen (touchscreen optional)
- Printer: Thermal receipt printer (ESC/POS protocol)
- Browser: Chromium in kiosk mode (full screen, no address bar)

### Kiosk Functions

**Startup Behavior:**
1. Boot to desktop
2. Start the printing and system service
3. Auto-launch Chromium in kiosk mode
4. Navigate to kiosk URL: `https://clinic-system/kiosk`
5. Display check-in screen


**Check-in Screen Options:**
- "I have an appointment" → asks for appointment number or phone number → verifies → prints queue slip
- "Walk-in (no appointment)" → creates walk-in appointment → adds to queue → prints slip

**Queue Status Display:**
- Shows current serving number for both offices
- Shows waiting count
- Auto-refreshes every 5 seconds via Socket.IO

**Printed Slip Format (Thermal Printer):**
```
PURPLE RAIN CLINIC
=================
Office: TESTING
Queue #: T-042
Patient: P26-JGD
Date: March 15, 2025
Time: 10:00 AM
Wait time: ~15 minutes
```

---

## Workflows (Step-by-Step)

### Patient Portal - Book Appointment
1. Patient logs in
2. Selects office (testing or treatment)
3. Selects date from available dates (capacity not exceeded)
4. Selects time slot
5. Confirms booking
6. Receives confirmation with queue instructions

### Patient Arrival (with appointment)
1. Patient uses kiosk
2. Selects "I have an appointment"
3. Enters phone number or appointment ID
4. System verifies appointment exists for today
5. Prints queue number slip
6. Patient added to queue
7. Queue status display updates
8. (Alternative: staff can check-in patient from their computer)

### Patient Arrival (walk-in)
1. Patient uses kiosk
2. Selects "Walk-in"
3. Enters personal information (first visit) or phone number (returning)
4. Creates new appointment of type "walk-in"
5. Prints queue number slip
6. Patient added to queue (placed after scheduled appointments for same time slot)

### Testing Office - Complete Session
1. Staff selects next patient from queue (or searches for patient)
2. Performs pre-test counseling
3. Records counseling notes and checklist in system
4. Administers HIV test
5. Records test result (positive/negative/indeterminate)
6. Performs post-test counseling
7. Records counseling notes
8. If result positive:
   - System creates referral to treatment office
   - Patient status changes to "treatment"
   - Staff sees option to schedule treatment appointment
9. Encounter saved → triggers blockchain hash generation
10. Patient marked as completed in queue

### Treatment Office - Follow-up Visit
1. Staff selects patient from queue
2. Reviews patient history (testing encounter if newly referred)
3. Conducts consultation
4. Records clinical notes
5. Prescribes or refills ART medication
6. Records any lab results (CD4, viral load)
7. Assesses adherence (missed doses)
8. Schedules next appointment
9. Encounter saved → triggers blockchain hash generation

### End of Day - Queue Reset
1. Admin or staff clicks "End Day" for their office
2. System checks for any in-progress or waiting patients
3. Prompts to handle remaining patients (complete, no-show, or carry over)
4. Creates summary report for the day
5. Resets queue counters for next day
6. Archives queue data

---

## Security Rules

### Password Requirements
- Minimum 8 characters
- Stored using bcrypt with 10 salt rounds
- Never stored as plain text

### JWT Token
- Expires after 30 minutes
- Contains: user_id, role, office
- Stored in HTTP-only cookie or Authorization header
- Verified on every protected endpoint

### Data Encryption
- TLS 1.3 for all HTTP traffic
- Database encryption at rest (MariaDB file encryption)
- Backups encrypted with AES-256

### Session Management
- Single session per user (new login invalidates old token if configured)
- Logout destroys client token
- Inactivity timeout: 30 minutes

### Audit Requirements
- Every create, update, delete operation logged
- Log includes: user_id, action, entity_type, entity_id, old_data (JSON), new_data (JSON), IP address, timestamp
- Audit logs cannot be deleted (only archived after 7 years)

---

## Environment Variables (Configuration)

| Variable | Purpose | Example |
|----------|---------|---------|
| NODE_ENV | Environment mode | production / development |
| PORT | Server port | 3000 |
| DB_HOST | MariaDB server address | localhost |
| DB_PORT | MariaDB port | 3306 |
| DB_NAME | Database name | hiv_patient_system |
| DB_USER | Database user | root |
| DB_PASSWORD | Database password | secret |
| JWT_SECRET | Secret for signing tokens | long-random-string |
| JWT_EXPIRY | Token expiration | 30m |
| BLOCKCHAIN_HOST | MultiChain node address | localhost |
| BLOCKCHAIN_PORT | MultiChain RPC port | 8332 |
| BLOCKCHAIN_CHAIN | Chain name | chain1 |
| CORS_ORIGIN | Allowed frontend URL | http://localhost:8080 |

---

## File Structure (For AI Reference)

When asking for help, refer to files by these paths:

```
omph-hiv/
├─ documentation.md
├─ package-lock.json
├─ package.json
├─ backend/
│  ├─ .env
│  ├─ app.js
│  ├─ package-lock.json
│  ├─ package.json
│  ├─ server.js
│  ├─ config/
│  │  ├─ blockchain.js
│  │  └─ database.js
│  ├─ controllers/
│  │  ├─ kioskController.js
│  │  └─ patientController.js
│  ├─ middleware/
│  │  ├─ auth.js
│  │  └─ roleCheck.js
│  ├─ models/
│  │  ├─ Appointment.js
│  │  ├─ AuditLog.js
│  │  ├─ index.js
│  │  ├─ Patient.js
│  │  ├─ Queue.js
│  │  ├─ QueueEntry.js
│  │  ├─ SystemSetting.js
│  │  ├─ TestingEncounter.js
│  │  ├─ TreatmentEncounter.js
│  │  └─ User.js
│  ├─ public/
│  │  └─ kiosk/
│  ├─ routes/
│  │  ├─ admin.js
│  │  ├─ appointments.js
│  │  ├─ auth.js
│  │  ├─ backup.js
│  │  ├─ blockchain.js
│  │  ├─ kiosk.js
│  │  ├─ patients.js
│  │  ├─ queue.js
│  │  ├─ testing.js
│  │  └─ treatment.js
│  ├─ scripts/
│  │  ├─ initDb.js
│  │  └─ seedData.js
│  ├─ seeders/
│  │  └─ initialData.js
│  ├─ services/
│  │  ├─ backupService.js
│  │  ├─ blockchainService.js
│  │  ├─ kioskService.js
│  │  ├─ notificationService.js
│  │  ├─ patientCodeService.js
│  │  ├─ patientService.js
│  │  ├─ printerService.js
│  │  ├─ queueService.js
│  │  ├─ reportService.js
│  │  └─ socketService.js
│  └─ utils/
│     ├─ crypto.js
│     ├─ dateHelper.js
│     ├─ logger.js
│     └─ queueHelper.js
├─ backups/
├─ frontend/
│  ├─ .env
│  ├─ index.html
│  ├─ jsconfig.json
│  ├─ package-lock.json
│  ├─ package.json
│  ├─ vite.config.js
│  ├─ public/
│  │  └─ favicon.ico
│  └─ src/
│     ├─ App.vue
│     ├─ main.js
│     ├─ assets/
│     │  ├─ base.css
│     │  ├─ logo.svg
│     │  └─ main.css
│     ├─ components/
│     │  ├─ common/
│     │  │  ├─ Breadcrumbs.vue
│     │  │  ├─ GlobalSnackbar.vue
│     │  │  └─ VirtualKeyboard.vue
│     │  └─ staff/
│     │     └─ AppointmentForm.vue
│     ├─ layouts/
│     │  ├─ AuthLayout.vue
│     │  ├─ DefaultLayout.vue
│     │  ├─ KioskLayout.vue
│     │  └─ PatientLayout.vue
│     ├─ plugins/
│     │  ├─ axios.js
│     │  ├─ snackbar.js
│     │  ├─ socket.io.js
│     │  └─ vuetify.js
│     ├─ router/
│     │  └─ index.js
│     ├─ services/
│     │  ├─ appointmentService.js
│     │  ├─ authService.js
│     │  ├─ kioskService.js
│     │  ├─ patientService.js
│     │  ├─ printerService.js
│     │  ├─ queueService.js
│     │  ├─ reportService.js
│     │  ├─ socketService.js
│     │  ├─ testingService.js
│     │  └─ treatmentService.js
│     ├─ stores/
│     │  ├─ appointmentStore.js
│     │  ├─ authStore.js
│     │  ├─ index.js
│     │  ├─ kioskStore.js
│     │  ├─ notificationStore.js
│     │  ├─ patientStore.js
│     │  └─ queueStore.js
│     ├─ utils/
│     │  ├─ constants.js
│     │  ├─ formatters.js
│     │  ├─ helpers.js
│     │  └─ validators.js
│     └─ views/
│        ├─ NotFoundView.vue
│        ├─ admin/
│        │  ├─ AuditLogsView.vue
│        │  ├─ BackupView.vue
│        │  ├─ BlockchainView.vue
│        │  ├─ DashboardView.vue
│        │  ├─ SettingsView.vue
│        │  └─ UserManagementView.vue
│        ├─ auth/
│        │  ├─ ForgotPasswordView.vue
│        │  ├─ LoginView.vue
│        │  └─ RegisterView.vue
│        ├─ kiosk/
│        │  ├─ KioskCheckinView.vue
│        │  └─ KioskDisplayView.vue
│        ├─ patient/
│        │  ├─ AppointmentsView.vue
│        │  ├─ DashboardView.vue
│        │  ├─ ProfileView.vue
│        │  └─ ResultsView.vue
│        └─ staff/
│           ├─ DashboardView.vue
│           ├─ appointments/
│           │  ├─ CalendarView.vue
│           │  ├─ CreateView.vue
│           │  ├─ DetailView.vue
│           │  ├─ EditView.vue
│           │  └─ ListView.vue
│           ├─ patients/
│           │  ├─ CreateView.vue
│           │  ├─ DetailView.vue
│           │  ├─ EditView.vue
│           │  └─ ListView.vue
│           ├─ testing/
│           │  ├─ EncounterView.vue
│           │  ├─ HistoryView.vue
│           │  └─ QueueView.vue
│           └─ treatment/
│              ├─ EncounterView.vue
│              ├─ HistoryView.vue
│              └─ QueueView.vue
└─ micro-services/
   └─ printer/
      ├─ .env
      ├─ package-lock.json
      ├─ package.json
      ├─ printerService.js
      └─ server.js
```

## Quick Reference: Key Concepts

| Concept | Explanation |
|---------|-------------|
| Sequelize | ORM that converts JavaScript code to SQL queries |
| JWT | Token-based authentication, no session stored on server |
| bcrypt | Password hashing algorithm (one-way, salted) |
| Socket.IO | WebSocket library for real-time bidirectional communication |
| MultiChain | Blockchain platform for audit trail (single node = no mining) |
| ESC/POS | Printer command language for thermal receipt printers |
| Kiosk Mode | Browser full-screen with no navigation controls |
| SOAP Notes | Subjective, Objective, Assessment, Plan - clinical note format |
| ART | Antiretroviral Therapy (HIV treatment medication) |
| CD4 | Lab test measuring immune system health |
| Viral Load | Lab test measuring amount of HIV in blood |

---