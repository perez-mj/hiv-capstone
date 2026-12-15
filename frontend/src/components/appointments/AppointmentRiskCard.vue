<template>
  <v-card
    rounded="lg"
    class="risk-card h-100 d-flex flex-column"
    :style="{ borderLeft: `4px solid ${borderColor}` }"
    hover
  >
    <v-card-text class="pb-2 flex-grow-1">
      <!-- Patient + risk badge -->
      <div class="d-flex justify-space-between align-start mb-2 ga-2">
        <div class="text-truncate">
          <router-link
            v-if="item.Patient"
            :to="`/patients/${item.Patient.id}`"
            class="text-decoration-none font-weight-medium"
          >
            {{ item.Patient.first_name }} {{ item.Patient.last_name }}
          </router-link>
          <span v-else class="font-weight-medium text-medium-emphasis">
            Patient #{{ item.patientId }}
          </span>
          <div v-if="item.Patient" class="text-caption text-medium-emphasis">
            {{ item.Patient.contact_number }}
          </div>
        </div>

        <RiskBadge :level="item.riskLevel" :score="item.riskScore" />
      </div>

      <!-- Meta: office, type, when -->
      <div class="d-flex align-center flex-wrap ga-2 mb-2">
        <v-chip
          size="x-small"
          variant="tonal"
          :color="item.office === 'testing' ? 'info' : 'success'"
        >
          {{ item.office }}
        </v-chip>

        <v-chip
          v-if="item.TransactionType"
          size="x-small"
          variant="tonal"
          :color="item.TransactionType.color_code || 'primary'"
        >
          {{ item.TransactionType.name }}
        </v-chip>

        <span class="text-body-2">
          {{ formatDate(item.appointmentDate) }} · {{ formatTime(item.timeSlot) }}
        </span>

        <span v-if="hoursUntilText" class="text-caption text-medium-emphasis">
          {{ hoursUntilText }}
        </span>
      </div>

      <!-- Why: factor chips -->
      <div v-if="reasons.length" class="d-flex flex-wrap ga-2 mb-2">
        <v-chip
          v-for="r in reasons"
          :key="r.text"
          size="x-small"
          variant="tonal"
          :color="r.color"
        >
          {{ r.text }}
        </v-chip>
      </div>

      <!-- Recommended action (only when there is one) -->
      <v-alert
        v-if="item.recommendedAction && item.riskLevel !== 'low'"
        density="compact"
        variant="tonal"
        :color="levelColor"
        class="text-body-2"
      >
        {{ item.recommendedAction }}
      </v-alert>
    </v-card-text>

    <v-divider />

    <v-card-actions class="px-4">
      <v-btn
        v-if="item.riskLevel !== 'low'"
        size="small"
        color="primary"
        variant="tonal"
        prepend-icon="mdi-bell-ring"
        @click="$emit('action', 'remind', item)"
      >
        Remind
      </v-btn>
      <v-spacer />
      <v-btn
        size="small"
        variant="text"
        color="primary"
        :to="`/appointments/${item.appointmentId}`"
      >
        View
      </v-btn>
    </v-card-actions>
  </v-card>
</template>

<script setup>
import { computed } from 'vue';
import RiskBadge from '@/components/appointments/RiskBadge.vue';
import { getRiskReasons } from '@/utils/riskReasons';

const props = defineProps({
  item: { type: Object, required: true },
});

defineEmits(['action']);

const levelColor = computed(() => {
  return (
    { high: 'error', medium: 'warning', low: 'success' }[props.item.riskLevel] ??
    'grey'
  );
});

// Hex colors so the left border works without relying on theme CSS vars.
const borderColor = computed(() => {
  const map = { high: '#d32f2f', medium: '#f57c00', low: '#2e7d32' };
  return map[props.item.riskLevel] ?? '#9e9e9e';
});

const reasons = computed(() => getRiskReasons(props.item));

const hoursUntilText = computed(() => {
  const h = props.item.factors?.hoursUntil;
  if (h == null) return '';
  if (h <= 24) return `in ${Math.round(h)}h`;
  return `in ${Math.round(h / 24)}d`;
});

function formatDate(value) {
  if (!value) return 'N/A';
  try {
    return new Date(`${value}T00:00:00`).toLocaleDateString('en-US', {
      weekday: 'short',
      month: 'short',
      day: 'numeric',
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
</script>

<style scoped>
.risk-card {
  transition: box-shadow 0.2s ease, transform 0.2s ease;
}

.risk-card:hover {
  transform: translateY(-1px);
}
</style>