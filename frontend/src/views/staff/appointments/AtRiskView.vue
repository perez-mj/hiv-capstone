<template>
  <v-container fluid class="pa-4">
    <v-card rounded="lg">
      <v-card-title class="d-flex justify-space-between align-center flex-wrap ga-2">
        <div>
          <div class="text-h6 font-weight-bold">At-Risk Appointments</div>
          <div class="text-caption text-medium-emphasis">
            Predicted missed appointments
          </div>
        </div>

        <div class="d-flex align-center ga-2">
          <!-- View toggle -->
          <v-btn-toggle
            v-model="viewMode"
            mandatory
            divided
            density="compact"
            variant="tonal"
            color="primary"
          >
            <v-btn value="board" size="small">
              <v-icon start size="18">mdi-view-grid-outline</v-icon>
              Board
            </v-btn>
            <v-btn value="table" size="small">
              <v-icon start size="18">mdi-table</v-icon>
              Table
            </v-btn>
          </v-btn-toggle>

          <v-btn
            color="primary"
            variant="tonal"
            :loading="recomputing"
            @click="recompute"
          >
            <v-icon left size="18">mdi-refresh</v-icon>
            Recompute
          </v-btn>
        </div>
      </v-card-title>

      <v-divider />

      <v-card-text>
        <!-- Filters (unchanged) -->
        <v-row class="mb-3">
          <v-col cols="12" md="2">
            <v-text-field
              v-model="from"
              type="date"
              label="From"
              density="compact"
              variant="outlined"
              hide-details
              @change="load"
            />
          </v-col>

          <v-col cols="12" md="2">
            <v-text-field
              v-model="to"
              type="date"
              label="To"
              density="compact"
              variant="outlined"
              hide-details
              @change="load"
            />
          </v-col>

          <v-col cols="12" md="2">
            <v-select
              v-model="level"
              :items="levelOptions"
              label="Risk level"
              clearable
              density="compact"
              variant="outlined"
              hide-details
              @update:model-value="load"
            />
          </v-col>

          <v-col cols="12" md="2">
            <v-select
              v-model="office"
              :items="officeOptions"
              label="Office"
              clearable
              density="compact"
              variant="outlined"
              hide-details
              @update:model-value="load"
            />
          </v-col>

          <v-col cols="12" md="2" class="d-flex align-center">
            <v-checkbox
              v-model="consultationOnly"
              label="Consultations only"
              density="compact"
              hide-details
              @update:model-value="load"
            />
          </v-col>

          <v-col cols="12" md="2" class="d-flex align-center">
            <v-btn
              color="primary"
              variant="tonal"
              :loading="loading"
              @click="load"
            >
              Refresh
            </v-btn>
          </v-col>
        </v-row>

        <!-- ========================= BOARD MODE ========================= -->
        <template v-if="viewMode === 'board'">
          <!-- Stat strip -->
          <v-row class="mb-4" dense>
            <v-col
              v-for="stat in stats"
              :key="stat.label"
              cols="6"
              md="3"
            >
              <v-card variant="tonal" :color="stat.color" rounded="lg" class="pa-3">
                <div class="text-h5 font-weight-bold">{{ stat.value }}</div>
                <div class="text-caption">{{ stat.label }}</div>
              </v-card>
            </v-col>
          </v-row>

          <!-- Loading -->
          <div v-if="loading" class="text-center pa-12">
            <v-progress-circular indeterminate color="primary" />
          </div>

          <!-- Groups -->
          <template v-else>
            <template v-for="group in grouped" :key="group.key">
              <div v-if="group.items.length" class="mb-6">
                <div class="d-flex align-center mb-2">
                  <v-icon :color="group.color" size="18" class="mr-2">
                    {{ group.icon }}
                  </v-icon>
                  <span class="text-subtitle-1 font-weight-medium">
                    {{ group.label }}
                  </span>
                  <v-chip
                    size="x-small"
                    class="ml-2"
                    variant="tonal"
                    :color="group.color"
                  >
                    {{ group.items.length }}
                  </v-chip>
                </div>

                <v-row dense align="stretch">
                  <v-col
                    v-for="item in group.items"
                    :key="item.appointmentId"
                    cols="12"
                    md="6"
                    lg="4"
                  >
                    <AppointmentRiskCard :item="item" @action="handleAction" />
                  </v-col>
                </v-row>
              </div>
            </template>

            <!-- Empty state -->
            <div v-if="!items.length" class="text-center pa-12">
              <v-icon size="56" color="grey-lighten-1">
                mdi-calendar-check
              </v-icon>
              <div class="text-h6 mt-4 text-medium-emphasis">
                No at-risk appointments found
              </div>
              <div class="text-body-2 text-medium-emphasis">
                Try changing the date range or risk level.
              </div>
            </div>
          </template>
        </template>

        <!-- ========================= TABLE MODE ========================= -->
        <v-data-table
          v-else
          :headers="headers"
          :items="items"
          :loading="loading"
          items-per-page="20"
          class="rounded-lg"
          hover
          show-expand
          :sort-by="[{ key: 'riskScore', order: 'desc' }]"
          :row-props="rowProps"
        >
          <template v-slot:item.patient="{ item }">
            <div v-if="item.Patient">
              <router-link
                :to="`/patients/${item.Patient.id}`"
                class="text-decoration-none font-weight-medium"
              >
                {{ item.Patient.first_name }} {{ item.Patient.last_name }}
              </router-link>
              <div class="text-caption text-medium-emphasis">
                {{ item.Patient.contact_number }}
              </div>
            </div>
            <span v-else class="text-medium-emphasis">
              Patient #{{ item.patientId }}
            </span>
          </template>

          <template v-slot:item.appointmentDate="{ item }">
            {{ formatDate(item.appointmentDate) }}
          </template>

          <template v-slot:item.timeSlot="{ item }">
            {{ formatTime(item.timeSlot) }}
          </template>

          <template v-slot:item.transactionType="{ item }">
            <v-chip
              v-if="item.TransactionType"
              :color="item.TransactionType.color_code || 'primary'"
              size="small"
              variant="tonal"
            >
              {{ item.TransactionType.name }}
            </v-chip>
            <span v-else class="text-medium-emphasis">N/A</span>
          </template>

          <template v-slot:item.office="{ item }">
            <v-chip
              :color="item.office === 'testing' ? 'info' : 'success'"
              size="small"
              variant="tonal"
            >
              {{ item.office }}
            </v-chip>
          </template>

          <template v-slot:item.riskScore="{ item }">
            <RiskBadge :level="item.riskLevel" :score="item.riskScore" />
          </template>

          <template v-slot:item.recommendedAction="{ item }">
            <span class="text-body-2">{{ item.recommendedAction }}</span>
          </template>

          <template v-slot:item.actions="{ item }">
            <div class="d-flex justify-end ga-1">
              <v-btn
                v-if="item.riskLevel !== 'low'"
                icon="mdi-bell-ring"
                size="small"
                color="warning"
                variant="text"
                @click="handleAction('remind', item)"
              />
              <v-btn
                icon="mdi-eye"
                size="small"
                color="primary"
                variant="text"
                :to="`/appointments/${item.appointmentId}`"
              />
            </div>
          </template>

          <!-- Expand row: the hidden `factors` + recommended action -->
          <template v-slot:expanded-row="{ item }">
            <tr>
              <td :colspan="tableColspan" class="pa-4">
                <v-row dense>
                  <v-col cols="12" md="6">
                    <div class="text-caption text-medium-emphasis mb-1">
                      Why this score
                    </div>
                    <div class="d-flex flex-wrap ga-2">
                      <v-chip
                        v-for="r in getRiskReasons(item)"
                        :key="r.text"
                        size="x-small"
                        variant="tonal"
                        :color="r.color"
                      >
                        {{ r.text }}
                      </v-chip>
                      <span
                        v-if="!getRiskReasons(item).length"
                        class="text-body-2 text-medium-emphasis"
                      >
                        No risk factors
                      </span>
                    </div>
                  </v-col>

                  <v-col cols="12" md="6">
                    <div class="text-caption text-medium-emphasis mb-1">
                      Recommended action
                    </div>
                    <div class="text-body-2">
                      {{ item.recommendedAction || '—' }}
                    </div>
                  </v-col>
                </v-row>
              </td>
            </tr>
          </template>

          <template v-slot:no-data>
            <div class="text-center pa-8">
              <v-icon size="48" color="grey-lighten-1">
                mdi-calendar-alert
              </v-icon>
              <div class="text-h6 mt-4 text-medium-emphasis">
                No at-risk appointments found
              </div>
              <div class="text-body-2 text-medium-emphasis">
                Try changing the date range or risk level.
              </div>
            </div>
          </template>
        </v-data-table>
      </v-card-text>
    </v-card>

    <v-snackbar v-model="snackbar.show" :color="snackbar.color" rounded>
      {{ snackbar.message }}
    </v-snackbar>
  </v-container>
</template>

<script setup>
import { ref, computed, watch, onMounted } from 'vue';
import appointmentPredictionService from '@/services/appointmentPredictionService';
import RiskBadge from '@/components/appointments/RiskBadge.vue';
import AppointmentRiskCard from '@/components/appointments/AppointmentRiskCard.vue';
import { getRiskReasons } from '@/utils/riskReasons';

// ---------------------------------------------------------------- state
const items = ref([]);
const loading = ref(false);
const recomputing = ref(false);

const today = new Date().toISOString().slice(0, 10);
const from = ref(today);
const to = ref(addDays(today, 30));
const level = ref(null);
const office = ref(null);
const consultationOnly = ref(false);

// View mode: default to Board, persisted per-browser.
const VIEW_KEY = 'atRiskViewMode';
const viewMode = ref(localStorage.getItem(VIEW_KEY) || 'board');
watch(viewMode, (v) => localStorage.setItem(VIEW_KEY, v));

// ---------------------------------------------------------------- options
const levelOptions = [
  { title: 'Low', value: 'low' },
  { title: 'Medium', value: 'medium' },
  { title: 'High', value: 'high' },
];

const officeOptions = [
  { title: 'Testing', value: 'testing' },
  { title: 'Treatment', value: 'treatment' },
];

const headers = [
  { title: 'Patient', key: 'patient', sortable: false },
  { title: 'Date', key: 'appointmentDate' },
  { title: 'Time', key: 'timeSlot', align: 'center' },
  { title: 'Type', key: 'transactionType', sortable: false },
  { title: 'Office', key: 'office', align: 'center' },
  { title: 'Risk', key: 'riskScore', align: 'center' },
  { title: 'Recommended action', key: 'recommendedAction', sortable: false },
  { title: '', key: 'actions', sortable: false, align: 'end' },
];

// headers.length + 1 for the expand column added by `show-expand`
const tableColspan = computed(() => headers.length + 1);

// ---------------------------------------------------------------- derived
const stats = computed(() => {
  const total = items.value.length;
  const actionable = items.value.filter((i) => i.riskLevel !== 'low').length;
  const soon = items.value.filter(
    (i) => (i.factors?.hoursUntil ?? Infinity) <= 24
  ).length;
  const noReminder = items.value.filter(
    (i) => (i.factors?.remindersSent ?? 0) === 0
  ).length;

  return [
    { label: 'Total at-risk', value: total, color: 'primary' },
    { label: 'Need attention', value: actionable, color: 'warning' },
    { label: 'Within 24h', value: soon, color: 'error' },
    { label: 'No reminder sent', value: noReminder, color: 'info' },
  ];
});

const grouped = computed(() => {
  const buckets = [
    {
      key: 'high',
      label: 'Needs attention',
      icon: 'mdi-alert',
      color: 'error',
      test: (i) => i.riskLevel === 'high',
    },
    {
      key: 'medium',
      label: 'Monitor',
      icon: 'mdi-eye-outline',
      color: 'warning',
      test: (i) => i.riskLevel === 'medium',
    },
    {
      key: 'low',
      label: 'Low risk',
      icon: 'mdi-check-circle',
      color: 'success',
      test: (i) => i.riskLevel === 'low',
    },
  ];

  const sorted = [...items.value].sort((a, b) => b.riskScore - a.riskScore);
  return buckets.map((b) => ({ ...b, items: sorted.filter(b.test) }));
});

// ---------------------------------------------------------------- helpers
const snackbar = ref({ show: false, message: '', color: 'success' });

function addDays(dateStr, days) {
  const d = new Date(`${dateStr}T00:00:00`);
  d.setDate(d.getDate() + days);
  return d.toISOString().slice(0, 10);
}

function formatDate(value) {
  if (!value) return 'N/A';
  try {
    return new Date(`${value}T00:00:00`).toLocaleDateString('en-US', {
      weekday: 'short',
      month: 'short',
      day: 'numeric',
      year: 'numeric',
    });
  } catch {
    return value;
  }
}

function formatTime(value) {
  if (!value) return 'N/A';
  try {
    const [hourStr, minute] = value.split(':');
    const hour = parseInt(hourStr, 10);
    const ampm = hour >= 12 ? 'PM' : 'AM';
    const hour12 = hour % 12 || 12;
    return `${hour12}:${minute} ${ampm}`;
  } catch {
    return value;
  }
}

function rowProps({ item }) {
  return {
    class:
      item.riskLevel === 'high'
        ? 'row-risk-high'
        : item.riskLevel === 'medium'
        ? 'row-risk-medium'
        : '',
  };
}

function showSnackbar(message, color = 'success') {
  snackbar.value = { show: true, message, color };
}

// ---------------------------------------------------------------- actions
async function load() {
  loading.value = true;
  try {
    items.value = await appointmentPredictionService.getAtRisk({
      from: from.value,
      to: to.value,
      level: level.value || undefined,
      office: office.value || undefined,
      consultationOnly: consultationOnly.value || undefined,
    });
  } catch (err) {
    console.error('Failed to load at-risk appointments:', err);
    showSnackbar(
      'Failed to load at-risk appointments: ' +
        (err.response?.data?.error || err.message),
      'error'
    );
    items.value = [];
  } finally {
    loading.value = false;
  }
}

async function recompute() {
  recomputing.value = true;
  try {
    const result = await appointmentPredictionService.recompute({
      from: from.value,
      to: to.value,
      office: office.value || undefined,
      consultationOnly: consultationOnly.value || undefined,
    });
    showSnackbar(
      `Recomputed ${result.recomputed ?? 0} appointment prediction(s).`,
      'success'
    );
    await load();
  } catch (err) {
    console.error('Recompute failed:', err);
    showSnackbar(
      'Recompute failed: ' + (err.response?.data?.error || err.message),
      'error'
    );
  } finally {
    recomputing.value = false;
  }
}

// `action` is currently only 'remind'. Wire this to your real endpoint —
// e.g. reminderService.send({ appointmentId: item.appointmentId }).
async function handleAction(action, item) {
  if (action === 'remind') {
    try {
      // TODO: replace with your reminder API call
      // await reminderService.send({ appointmentId: item.appointmentId });
      showSnackbar(
        `Reminder queued for ${
          item.Patient?.first_name ?? `patient #${item.patientId}`
        }.`,
        'success'
      );
    } catch (err) {
      console.error('Reminder failed:', err);
      showSnackbar(
        'Reminder failed: ' + (err.response?.data?.error || err.message),
        'error'
      );
    }
  }
}

onMounted(load);
</script>

<style scoped>
.v-card {
  transition: none !important;
}

:deep(.v-data-table) {
  border-radius: 12px;
  background: transparent;
}

:deep(.v-data-table .v-table) {
  border-radius: 12px;
}

:deep(.v-data-table .v-data-table__tr) {
  transition: background 0.2s ease;
}

:deep(.v-data-table .v-data-table__tr:hover) {
  background: rgba(0, 0, 0, 0.02);
}

/* Risk-level row tints (table mode) */
:deep(.row-risk-high) {
  background: rgba(211, 47, 47, 0.06);
}
:deep(.row-risk-medium) {
  background: rgba(245, 124, 0, 0.06);
}
:deep(.row-risk-high:hover),
:deep(.row-risk-medium:hover) {
  background: rgba(0, 0, 0, 0.04);
}

:deep(.v-field) {
  border-radius: 12px !important;
}

:deep(.v-select .v-field) {
  border-radius: 12px !important;
}

:deep(.v-chip) {
  font-weight: 500;
}
</style>