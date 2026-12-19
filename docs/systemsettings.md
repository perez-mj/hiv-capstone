# System Configuration Documentation

## Overview
This document outlines all configurable system settings for the OMPH HIV Care Management System. Settings are organized by functional category for ease of administration.

---

## Table of Contents
1. [Clinic Operations & Queue Management](#clinic-operations--queue-management)
2. [Appointment & Scheduling Rules](#appointment--scheduling-rules)
3. [Clinical Workflow (HIV-Specific Rules)](#clinical-workflow-hiv-specific-rules)
4. [Kiosk & Hardware Configuration](#kiosk--hardware-configuration)
5. [Security, Audit & Data Retention](#security-audit--data-retention)
6. [Appearance & Localization](#appearance--localization)
7. [Database Implementation](#database-implementation)

---

## Clinic Operations & Queue Management
*Controls daily flow, regardless of which office*

| Setting Key | Type | Example Value | Purpose |
|-------------|------|---------------|---------|
| `clinic_start_time` | String | `"08:00"` | Daily clinic opening time |
| `clinic_end_time` | String | `"17:00"` | Daily clinic closing time |
| `slot_duration_minutes` | Integer | `30` | Duration of each appointment slot in minutes |
| `max_capacity_per_slot` | Integer | `5` | Maximum patients per time slot |
| `lunch_break_start` | String | `"12:00"` | Lunch break start time |
| `lunch_break_end` | String | `"13:00"` | Lunch break end time |
| `daily_capacity_testing` | Integer | `16` | Maximum patients per day in Testing |
| `daily_capacity_treatment` | Integer | `16` | Maximum patients per day in Treatment |
| `max_walk_in_per_day` | Integer | `10` | Hard limit on unscheduled walk-ins to prevent overwhelming staff |
| `queue_prefix_testing` | String | `"T"` | Prefix for queue numbers (e.g., T-001) |
| `queue_prefix_treatment` | String | `"R"` | Prefix for treatment queue numbers (R-001) |
| `no_show_grace_minutes` | Integer | `15` | Minutes after "called" before patient is marked as no-show |

---

## Appointment & Scheduling Rules
*Beyond just the start/end time*

| Setting Key | Type | Example Value | Purpose |
|-------------|------|---------------|---------|
| `booking_lead_time_minutes` | Integer | `60` | Minimum minutes before a slot a patient can book |
| `advance_booking_days` | Integer | `30` | How far into the future patients can book |
| `max_appointments_per_patient_per_day` | Integer | `1` | Prevents patients from booking multiple service slots on same day |
| `working_days` | Array | `["mon","tue","wed","thu","fri"]` | Days of week when clinic operates |
| `holidays` | Array | `["2026-12-25","2026-12-30"]` | Specific closed dates |

---

## Clinical Workflow (HIV-Specific Rules)
*Crucial for automating the testing-to-treatment pipeline*

| Setting Key | Type | Example Value | Purpose |
|-------------|------|---------------|---------|
| `auto_refer_on_positive` | Boolean | `true` | Automatically change patient status to "treatment" on positive result |
| `default_art_refill_days` | Integer | `30` | Default days until next ART refill |
| `default_next_appointment_days` | Integer | `90` | Default follow-up interval for stable ART patients |
| `cd4_threshold_critical` | Integer | `200` | Low CD4 threshold triggering alerts |
| `viral_load_suppression_threshold` | Integer | `200` | Copies/mL threshold used in suppression rate reports |
| `require_pretest_counseling` | Boolean | `true` | Blocks saving test result without completed pre-test checklist |
| `require_posttest_counseling` | Boolean | `true` | Blocks saving test result without completed post-test counseling |

---

## Kiosk & Hardware Configuration
*Controls the self-check-in behavior for Orange Pi Zero3*

| Setting Key | Type | Example Value | Purpose |
|-------------|------|---------------|---------|
| `kiosk_print_header` | String | `"CLINIC NAME HERE"` | Header text printed on thermal receipts |
| `kiosk_print_footer` | String | `"Please proceed to waiting area"` | Footer text printed on the slip |
| `kiosk_refresh_interval_seconds` | Integer | `5` | How often the Kiosk display polls Socket.IO for updates |

---

## Security, Audit & Data Retention
*Controls backend behavior*

| Setting Key | Type | Example Value | Purpose |
|-------------|------|---------------|---------|
| `blockchain_enabled` | Boolean | `true` | Master toggle for MultiChain logging |
| `max_login_attempts` | Integer | `5` | Lock account temporarily after X failed logins |
| `audit_log_retention_years` | Integer | `7` | Overrides the standard retention period |

---

## Appearance & Localization
*Branding for the patient portal and printed slips*

| Setting Key | Type | Example Value | Purpose |
|-------------|------|---------------|---------|
| `clinic_name` | String | `"Hope HIV Care Center"` | Displayed on web portal headers and printed slips |
| `clinic_address` | String | `"123 Main St, City"` | Printed on slips and email footers |
| `clinic_contact` | String | `"+63-2-888-1234"` | Emergency contact number |
| `primary_color` | String | `"#1A73E8"` | Vue.js/Vuetify primary theme color |
| `timezone` | String | `"Asia/Manila"` | Ensures correct date/time logic offset |

---

## Database Implementation

### Recommended Schema Structure

Instead of creating individual rows for each setting, use a JSON column approach:

**Table Structure:**

| Column | Type | Description |
|--------|------|-------------|
| `category` | VARCHAR(50) | Functional category (e.g., `queue`, `clinical`, `kiosk`, `auth`) |
| `settings` | JSON | JSON object containing all key-value pairs for that category |

**Example Data:**

```json
// category: "appointment"
{
  "start_time": "08:00",
  "end_time": "17:00",
  "slot_duration": 30,
  "max_per_slot": 5,
  "advance_booking_days": 30
}
```

```json
// category: "clinical"
{
  "auto_refer_on_positive": true,
  "default_art_refill_days": 30,
  "default_next_appointment_days": 90,
  "cd4_threshold_critical": 200,
  "viral_load_suppression_threshold": 200,
  "require_pretest_counseling": true,
  "require_posttest_counseling": true
}
```

### Benefits of This Approach
- **Flexibility**: Easy to add or remove settings without schema changes
- **Performance**: Fewer rows to query for settings retrieval
- **Organization**: Clean separation by functional category
- **Maintainability**: Simpler to update and version control

---

## Notes
- All time-related values should follow the configured timezone
- Boolean values are stored as JSON `true`/`false`
- Arrays should be stored as valid JSON arrays
- Empty or missing settings should fall back to sensible defaults in the application code