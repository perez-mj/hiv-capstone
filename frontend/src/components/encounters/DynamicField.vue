<!-- frontend/src/components/encounters/DynamicField.vue -->
<template>
  <!-- text -->
  <v-text-field
    v-if="field.type === 'text'"
    v-model="model"
    :label="label"
    :rules="rules"
    :maxlength="field.maxLength || undefined"
    variant="outlined"
    density="comfortable"
    hide-details="auto"
  />

  <!-- number -->
  <v-number-input
    v-else-if="field.type === 'number'"
    v-model="model"
    :label="label"
    :rules="rules"
    :min="field.min"
    :max="field.max"
    :precision="field.precision ?? null"
    :step="field.step ?? 1"
    variant="outlined"
    density="comfortable"
    control-variant="stacked"
    reverse
    hide-details="auto"
  />

  <!-- textarea -->
  <v-textarea
    v-else-if="field.type === 'textarea'"
    v-model="model"
    :label="label"
    :rules="rules"
    :maxlength="field.maxLength || undefined"
    variant="outlined"
    density="comfortable"
    rows="3"
    auto-grow
    hide-details="auto"
  />

  <!-- enum (single select) -->
  <v-select
    v-else-if="field.type === 'enum'"
    v-model="model"
    :items="field.options || []"
    :label="label"
    :rules="rules"
    variant="outlined"
    density="comfortable"
    clearable
    hide-details="auto"
  />

  <!-- multiselect -->
  <v-select
    v-else-if="field.type === 'multiselect'"
    v-model="model"
    :items="field.options || []"
    :label="label"
    :rules="rules"
    variant="outlined"
    density="comfortable"
    multiple
    chips
    closable-chips
    hide-details="auto"
  />

  <!-- boolean -->
  <v-switch
    v-else-if="field.type === 'boolean'"
    v-model="model"
    :label="label"
    :rules="rules"
    color="primary"
    inset
    hide-details="auto"
  />

  <!-- date -->
  <v-text-field
    v-else-if="field.type === 'date'"
    v-model="model"
    :label="label"
    :rules="rules"
    type="datetime-local"
    variant="outlined"
    density="comfortable"
    hide-details="auto"
  />

  <!-- unknown type: show a muted fallback -->
  <v-text-field
    v-else
    :label="`${label} (unsupported type: ${field.type})`"
    variant="outlined"
    density="comfortable"
    disabled
    hide-details
  />
</template>

<script setup>
import { computed } from 'vue';

const props = defineProps({
  field: { type: Object, required: true },
});

/*
 * `defineModel` normalizes `undefined` to `null` and keeps the child
 * in sync with the parent's v-model. This is what makes v-number-input
 * keep the typed value instead of reverting on blur.
 */
const model = defineModel({ default: null });

const label = computed(() =>
  props.field.required ? `${props.field.label} *` : props.field.label
);

const rules = computed(() => {
  const f = props.field;

  // ── number ──
  if (f.type === 'number') {
    const list = [];
    if (f.required) {
      list.push(
        (v) =>
          (v !== '' && v !== null && v !== undefined) ||
          `${f.label} is required`
      );
    }
    list.push((v) => {
      if (v === '' || v === null || v === undefined) return true;
      const n = Number(v);
      if (Number.isNaN(n)) return 'Must be a number';
      if (f.min !== undefined && n < f.min) return `Minimum is ${f.min}`;
      if (f.max !== undefined && n > f.max) return `Maximum is ${f.max}`;
      return true;
    });
    return list;
  }

  if (!f.required) return [];

  switch (f.type) {
    case 'multiselect':
      return [(v) => (Array.isArray(v) && v.length > 0) || `${f.label} is required`];
    case 'boolean':
      return [(v) => v === true || `${f.label} must be checked`];
    default:
      return [(v) => (v !== '' && v !== null && v !== undefined) || `${f.label} is required`];
  }
});
</script>