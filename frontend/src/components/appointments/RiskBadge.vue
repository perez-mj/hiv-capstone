<!-- frontend/src/components/appointments/RiskBadge.vue -->
<template>
  <v-chip
    :color="color"
    size="small"
    variant="tonal"
    class="font-weight-medium"
  >
    {{ display }}
  </v-chip>
</template>

<script setup>
import { computed } from 'vue';

const props = defineProps({
  level: {
    type: String,
    default: 'low',
  },
  score: {
    type: [Number, String],
    default: null,
  },
});

const color = computed(() => {
  if (props.level === 'high') return 'error';
  if (props.level === 'medium') return 'warning';
  return 'success';
});

const display = computed(() => {
  if (props.score !== null && props.score !== undefined) {
    return `${Math.round(Number(props.score))}%`;
  }
  return props.level;
});
</script>