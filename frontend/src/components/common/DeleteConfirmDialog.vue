<!-- frontend/src/components/common/DeleteConfirmDialog.vue -->
<template>
  <v-dialog v-model="model" :max-width="maxWidth" persistent>
    <v-card class="dialog-card">
      <v-card-text class="pa-6">
        <div class="text-center mb-4">
          <v-avatar size="56" :color="color" variant="tonal" class="mb-3">
            <v-icon size="28">{{ icon }}</v-icon>
          </v-avatar>
          <h3 class="text-h6 font-weight-bold mb-1">{{ title }}</h3>
          <p class="text-body-2 text-medium-emphasis mb-0">{{ message }}</p>
        </div>

        <v-textarea
          v-if="showReason"
          v-model="reasonText"
          label="Reason (optional, logged to audit trail)"
          placeholder="e.g., Duplicate entry created by mistake"
          variant="outlined"
          density="compact"
          rows="2"
          auto-grow
          counter="500"
          maxlength="500"
          :disabled="loading"
        />

        <v-alert
          v-if="error"
          type="error"
          variant="tonal"
          density="compact"
          class="mt-3"
        >
          {{ error }}
        </v-alert>
      </v-card-text>

      <v-card-actions class="pa-4 pt-0">
        <v-btn
          variant="text"
          class="text-none flex-grow-1"
          :disabled="loading"
          @click="onCancel"
        >
          {{ cancelText }}
        </v-btn>
        <v-btn
          :color="color"
          variant="flat"
          class="text-none flex-grow-1"
          :loading="loading"
          @click="onConfirm"
        >
          {{ confirmText }}
        </v-btn>
      </v-card-actions>
    </v-card>
  </v-dialog>
</template>

<script setup>
import { computed, ref, watch, onBeforeUnmount } from 'vue'

const props = defineProps({
  modelValue: { type: Boolean, default: false },
  title: { type: String, default: 'Are you sure?' },
  message: { type: String, default: '' },
  confirmText: { type: String, default: 'Confirm' },
  cancelText: { type: String, default: 'Cancel' },
  color: { type: String, default: 'primary' },
  icon: { type: String, default: 'mdi-alert-outline' },
  maxWidth: { type: [Number, String], default: 480 },
  loading: { type: Boolean, default: false },
  showReason: { type: Boolean, default: true },
  error: { type: String, default: '' }
})

const emit = defineEmits(['update:modelValue', 'confirm', 'cancel'])

const model = computed({
  get: () => props.modelValue,
  set: (val) => emit('update:modelValue', val)
})

const reasonText = ref('')

watch(model, (open) => {
  if (open) {
    reasonText.value = ''
    window.addEventListener('keydown', handleKeydown)
  } else {
    window.removeEventListener('keydown', handleKeydown)
  }
}, { immediate: true })

function onConfirm() {
  if (props.loading) return
  emit('confirm', reasonText.value.trim() || null)
}

function onCancel() {
  if (props.loading) return
  emit('update:modelValue', false)
  emit('cancel')
}

function handleKeydown(e) {
  if (!model.value) return
  if (e.key === 'Escape') {
    e.preventDefault()
    onCancel()
    return
  }
  // Enter confirms, except inside the textarea (allow newlines there)
  if (e.key === 'Enter' && !e.shiftKey) {
    const tag = e.target?.tagName
    if (tag === 'TEXTAREA' || e.target?.isContentEditable) return
    e.preventDefault()
    onConfirm()
  }
}

onBeforeUnmount(() => {
  window.removeEventListener('keydown', handleKeydown)
})
</script>

<style scoped>
.dialog-card {
  border-radius: 16px;
  overflow: hidden;
}
</style>