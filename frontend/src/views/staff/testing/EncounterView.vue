<!-- frontend/src/views/staff/testing/EncounterView.vue -->
<template>
  <v-container fluid class="pa-4">
    <!-- Header -->
    <v-row align="center" class="mb-4">
      <v-col cols="12" md="8">
        <div class="d-flex align-center">
          <v-btn icon variant="text" @click="goBack" class="mr-2">
            <v-icon>mdi-arrow-left</v-icon>
          </v-btn>
          <div>
            <h1 class="text-h5 font-weight-bold mb-0">Testing Encounter</h1>
            <div class="text-caption text-medium-emphasis">
              Record a new testing transaction for the selected patient
            </div>
          </div>
        </div>
      </v-col>
      <v-col cols="12" md="4" class="text-md-right">
        <v-chip color="blue-darken-2" variant="flat" prepend-icon="mdi-flask" class="mr-2">
          Testing Office
        </v-chip>
        <v-chip
          v-if="fromQueue"
          color="info"
          variant="tonal"
          prepend-icon="mdi-account-check"
        >
          Serving from queue
        </v-chip>
      </v-col>
    </v-row>

    <!-- Patient Selector (when no patientId in route) -->
    <v-card v-if="!patientId" class="mb-4" elevation="2">
      <v-card-title class="text-subtitle-1 font-weight-bold">Select Patient</v-card-title>
      <v-card-text>
        <v-autocomplete
          v-model="selectedPatientId"
          :items="patientOptions"
          :loading="loadingPatients"
          item-title="label"
          item-value="id"
          label="Search patient by name or facility code"
          prepend-inner-icon="mdi-account-search"
          variant="outlined"
          hide-details
          clearable
          @update:search="searchPatients"
          @update:model-value="onPatientSelected"
        />
      </v-card-text>
    </v-card>

    <!-- Patient summary -->
    <v-card v-if="patient" class="mb-4" elevation="2">
      <v-card-text>
        <v-row dense>
          <v-col cols="12" sm="4">
            <div class="text-caption text-medium-emphasis">Patient</div>
            <div class="text-body-1 font-weight-medium">{{ patientFullName }}</div>
          </v-col>
          <v-col cols="12" sm="4">
            <div class="text-caption text-medium-emphasis">Facility Code</div>
            <div class="text-body-1">{{ patient.patient_facility_code }}</div>
          </v-col>
          <v-col cols="12" sm="4">
            <div class="text-caption text-medium-emphasis">Contact</div>
            <div class="text-body-1">{{ patient.contact_number || '—' }}</div>
          </v-col>
        </v-row>
      </v-card-text>
    </v-card>

    <!-- Encounter Form -->
    <v-card v-if="patient" elevation="2">
      <v-card-title class="text-subtitle-1 font-weight-bold">Encounter Details</v-card-title>
      <v-divider />
      <v-card-text>
        <v-form ref="formRef" v-model="formValid" lazy-validation>
          <v-row>
            <v-col cols="12" md="6">
              <v-select
                v-model="form.transaction_type_id"
                :items="transactionTypes"
                item-title="name"
                item-value="id"
                label="Transaction Type *"
                :rules="[v => !!v || 'Transaction type is required']"
                variant="outlined"
                :loading="loadingTypes"
                prepend-inner-icon="mdi-tag"
              >
                <template #item="{ props, item }">
                  <v-list-item v-bind="props">
                    <template #prepend>
                      <v-avatar
                        size="12"
                        :color="item.raw.color_code || 'grey'"
                        class="mr-2"
                      />
                    </template>
                    <v-list-item-subtitle v-if="item.raw.estimated_duration_minutes">
                      {{ item.raw.estimated_duration_minutes }} min
                    </v-list-item-subtitle>
                  </v-list-item>
                </template>
              </v-select>
            </v-col>

            <v-col cols="12" md="6">
              <v-text-field
                v-model="form.occurred_at"
                label="Occurred At"
                type="datetime-local"
                variant="outlined"
                prepend-inner-icon="mdi-clock-outline"
              />
            </v-col>

            <!-- Dynamic fields from checklist_schema -->
            <v-col cols="12">
              <v-divider class="my-2" />
              <div class="d-flex align-center justify-space-between mb-2">
                <div class="text-subtitle-2 font-weight-bold">Clinical Data</div>
                <v-chip
                  v-if="currentSchemaVersion"
                  size="x-small"
                  variant="tonal"
                  color="medium-emphasis"
                >
                  schema v{{ currentSchemaVersion }}
                </v-chip>
              </div>

              <div
                v-if="currentChecklistFields.length === 0"
                class="text-caption text-medium-emphasis"
              >
                No additional fields configured for this transaction type.
              </div>

              <v-row v-else>
                <v-col
                  v-for="field in currentChecklistFields"
                  :key="field.key"
                  cols="12"
                  :md="field.type === 'textarea' ? 12 : 6"
                >
                  <DynamicField
                    :field="field"
                    v-model="form.data[field.key]"
                  />
                </v-col>
              </v-row>
            </v-col>

            <!-- ────── Follow-up scheduling checkbox ────── -->
            <v-col v-if="fromQueue" cols="12">
              <v-divider class="my-2" />
              <v-checkbox
                v-model="form.scheduleFollowUp"
                label="Schedule a follow-up appointment for this patient"
                hint="If checked, a scheduling dialog will open after saving."
                persistent-hint
                color="primary"
                density="comfortable"
              />
            </v-col>
          </v-row>
        </v-form>
      </v-card-text>

      <v-divider />
      <v-card-actions class="pa-4">
        <v-spacer />
        <v-btn variant="text" @click="resetForm">Reset</v-btn>
        <v-btn
          color="primary"
          variant="flat"
          :loading="submitting"
          :disabled="!formValid || !form.transaction_type_id"
          prepend-icon="mdi-content-save"
          @click="submit"
        >
          Save Encounter
        </v-btn>
      </v-card-actions>
    </v-card>

    <!-- Empty state -->
    <v-card v-if="!patient && !patientId" class="pa-8 text-center" elevation="2">
      <v-icon size="64" color="grey-lighten-1">mdi-account-search-outline</v-icon>
      <div class="text-h6 mt-3">No patient selected</div>
      <div class="text-body-2 text-medium-emphasis">
        Search and select a patient above to begin a testing encounter.
      </div>
    </v-card>

    <!-- Follow-up scheduler (opens only if checkbox was ticked) -->
    <QuickScheduleDialog
      v-model="scheduleDialog"
      :patient="patient"
      office="testing"
      @scheduled="onScheduled"
    />

    <!-- Snackbar -->
    <v-snackbar v-model="snackbar.show" :color="snackbar.color" timeout="4000" location="top right">
      {{ snackbar.message }}
      <template #actions>
        <v-btn variant="text" @click="snackbar.show = false">Close</v-btn>
      </template>
    </v-snackbar>
  </v-container>
</template>

<script setup>
import { ref, reactive, computed, onMounted, watch, nextTick } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import testingService from '@/services/testingService';
import patientService from '@/services/patientService';
import transactionTypeService from '@/services/transactionTypeService';
import { useQueueStore } from '@/stores/queueStore';
import DynamicField from '@/components/encounters/DynamicField.vue';
import QuickScheduleDialog from '@/components/appointments/QuickScheduleDialog.vue';

const route = useRoute();
const router = useRouter();
const queueStore = useQueueStore();

const patientId = ref(route.params.patientId ? Number(route.params.patientId) : null);

// Queue context — set when arriving from the queue's "Start Encounter" button
const queueEntryId = ref(route.query.queue_entry_id ? Number(route.query.queue_entry_id) : null);
const prefillTransactionTypeId = ref(
  route.query.transaction_type_id ? Number(route.query.transaction_type_id) : null
);
const fromQueue = computed(() => !!queueEntryId.value);

// ----- Patient -----
const patient = ref(null);
const selectedPatientId = ref(patientId.value);
const patientOptions = ref([]);
const loadingPatients = ref(false);

// ----- Transaction types -----
const transactionTypes = ref([]);
const loadingTypes = ref(false);

// ----- Form -----
const formRef = ref(null);
const formValid = ref(false);
const submitting = ref(false);
const scheduleDialog = ref(false);

const form = reactive({
  transaction_type_id: null,
  occurred_at: defaultDateTimeLocal(),
  data: {},
  scheduleFollowUp: false,
});

const currentTransactionType = computed(() =>
  transactionTypes.value.find(t => t.id === form.transaction_type_id) || null
);

const currentChecklistFields = computed(() => {
  const tt = currentTransactionType.value;
  const fields = tt?.checklist_schema?.fields;
  return Array.isArray(fields) ? fields : [];
});

const currentSchemaVersion = computed(
  () => currentTransactionType.value?.schema_version || null
);

const patientFullName = computed(() => {
  if (!patient.value) return '';
  const p = patient.value;
  return [p.first_name, p.middle_name, p.last_name, p.suffix].filter(Boolean).join(' ');
});

const snackbar = reactive({ show: false, message: '', color: 'success' });
function notify(message, color = 'success') {
  snackbar.message = message;
  snackbar.color = color;
  snackbar.show = true;
}

function defaultDateTimeLocal() {
  const d = new Date();
  const pad = n => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

/* ─────────────────────────────────────────────
 * Schema-driven form.data initialization.
 * Every schema field gets a typed empty value before DynamicField
 * mounts, so v-number-input starts from `null` (controlled) rather
 * than `undefined` (uncontrolled). Combined with `precision: null`
 * in DynamicField, this stops the value reverting on blur.
 * Keys are cleared in place to keep `form.data` identity stable.
 * ───────────────────────────────────────────── */
function initializeFormData(fields) {
  Object.keys(form.data).forEach(k => delete form.data[k]);
  for (const f of fields) {
    if (!f?.key) continue;
    switch (f.type) {
      case 'number':
        form.data[f.key] = null;
        break;
      case 'multiselect':
        form.data[f.key] = [];
        break;
      case 'boolean':
        form.data[f.key] = false;
        break;
      default:
        form.data[f.key] = '';
    }
  }
}

// Reinitialize whenever the selected transaction type changes.
// `immediate: true` matters for the queue-prefill path.
watch(
  () => form.transaction_type_id,
  () => {
    initializeFormData(currentChecklistFields.value);
    formRef.value?.resetValidation();
  },
  { immediate: true }
);

function onScheduled(appointment) {
  notify(
    `Follow-up scheduled for ${appointment.appointment_date} at ${appointment.time_slot}.`,
    'success'
  );
  // After scheduling, return to queue
  router.push({ name: 'TestingQueue' });
}

function goBack() {
  router.back();
}

async function loadPatient() {
  if (!patientId.value) return;
  try {
    patient.value = await patientService.getPatient(patientId.value);
    selectedPatientId.value = patient.value.id;
  } catch (e) {
    notify('Failed to load patient: ' + (e.response?.data?.error || e.message), 'error');
  }
}

async function loadTransactionTypes() {
  loadingTypes.value = true;
  try {
    const list = await transactionTypeService.getTransactionTypes('testing', { is_active: true });
    transactionTypes.value = list;

    // Prefer transaction_type_id from queue context, then single-item default
    if (prefillTransactionTypeId.value && list.some(t => t.id === prefillTransactionTypeId.value)) {
      form.transaction_type_id = prefillTransactionTypeId.value;
    } else if (!form.transaction_type_id && list.length === 1) {
      form.transaction_type_id = list[0].id;
    }
  } catch (e) {
    notify('Failed to load transaction types: ' + (e.response?.data?.error || e.message), 'error');
  } finally {
    loadingTypes.value = false;
  }
}

async function searchPatients(query) {
  if (!query || query.length < 2) {
    patientOptions.value = [];
    return;
  }
  loadingPatients.value = true;
  try {
    const result = await patientService.getPatients(1, 20, query, 'testing');
    const rows = result?.items || result?.data || result?.patients || (Array.isArray(result) ? result : []);
    patientOptions.value = rows.map(p => ({
      id: p.id,
      label: `${p.first_name} ${p.last_name} — ${p.patient_facility_code}`,
    }));
  } catch (e) {
    console.error('Patient search failed:', e);
    patientOptions.value = [];
  } finally {
    loadingPatients.value = false;
  }
}

async function onPatientSelected(id) {
  if (!id) return;
  await nextTick();
  await router.replace({ name: 'TestingEncounter', params: { patientId: id } });
  patientId.value = id;
  await loadPatient();
  resetForm();
}

function resetForm() {
  if (prefillTransactionTypeId.value && transactionTypes.value.some(t => t.id === prefillTransactionTypeId.value)) {
    form.transaction_type_id = prefillTransactionTypeId.value;
  } else {
    form.transaction_type_id = transactionTypes.value.length === 1 ? transactionTypes.value[0].id : null;
  }
  form.occurred_at = defaultDateTimeLocal();
  form.scheduleFollowUp = false;

  // Clear keys in place (stable identity) and reinitialize typed defaults.
  initializeFormData(currentChecklistFields.value);

  formRef.value?.resetValidation();
}

async function submit() {
  if (!formRef.value) return;
  const valid = await formRef.value.validate();
  if (!valid.valid) return;

  submitting.value = true;
  try {
    await testingService.createEncounter({
      patient_id: patientId.value,
      transaction_type_id: form.transaction_type_id,
      data: form.data,
      occurred_at: form.occurred_at ? new Date(form.occurred_at).toISOString() : undefined,
    });

    // ── Queue completion (only if we came from the queue) ──
    if (fromQueue.value) {
      try {
        await queueStore.completeCurrent('testing');
        notify('Encounter saved and patient marked as completed.', 'success');
      } catch (queueErr) {
        // Don't block navigation — show warning and continue
        console.warn('Queue completion failed:', queueErr);
        notify(
          'Encounter saved, but queue could not be completed automatically.',
          'warning'
        );
      }
    } else {
      notify('Testing encounter saved successfully.', 'success');
    }

    // ── Follow-up flow ──
    if (form.scheduleFollowUp) {
      resetForm();
      scheduleDialog.value = true; // navigate happens in onScheduled()
    } else {
      // No follow-up — go straight back to the queue
      if (fromQueue.value) {
        router.push({ name: 'TestingQueue' });
      } else {
        resetForm();
      }
    }
  } catch (e) {
    const details = e.response?.data?.details;
    const message =
      e.response?.data?.error ||
      (Array.isArray(details) ? details.map(d => `${d.instancePath || ''} ${d.message}`).join('; ') : null) ||
      e.message;
    notify('Failed to save encounter: ' + message, 'error');
  } finally {
    submitting.value = false;
  }
}

onMounted(async () => {
  await loadTransactionTypes();
  if (patientId.value) {
    await loadPatient();
  }
});

watch(patientId, (v) => {
  if (v) loadPatient();
});
</script>

<style scoped>
</style>