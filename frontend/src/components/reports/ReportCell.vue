<template>
  <span v-if="value === null || value === undefined || value === ''" class="text-medium-emphasis">—</span>
  <v-chip
    v-else-if="type === 'boolean' || typeof value === 'boolean'"
    size="x-small"
    variant="tonal"
    :color="value ? 'success' : 'grey'"
  >
    {{ value ? 'Yes' : 'No' }}
  </v-chip>
  <span v-else-if="Array.isArray(value)" class="text-caption">
    {{ value.join(', ') }}
  </span>
  <v-chip
    v-else-if="type === 'enum'"
    size="x-small"
    variant="tonal"
  >
    {{ value }}
  </v-chip>
  <span
    v-else-if="type === 'number'"
    class="text-caption"
    style="display:inline-block;min-width:60px;text-align:right"
  >
    {{ value }}
  </span>
  <span v-else class="text-caption" :title="String(value)">
    {{ String(value).length > 40 ? String(value).slice(0, 40) + '…' : value }}
  </span>
</template>

<script setup>
defineProps({
  value: { default: null },
  type: { type: String, default: 'text' },
  options: { type: Array, default: () => [] },
})
</script>