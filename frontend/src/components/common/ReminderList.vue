<template>
  <v-card v-if="visibleReminders.length > 0" class="reminder-list">
    <v-card-title class="d-flex align-center">
      <v-icon color="primary" class="mr-2">mdi-bell-ring</v-icon>
      Reminders
      <v-spacer />
      <v-chip size="small" variant="tonal" color="primary">
        {{ visibleReminders.length }}
      </v-chip>
    </v-card-title>
    <v-divider />
    <v-card-text class="pa-0">
      <v-list lines="two">
        <v-list-item
          v-for="r in visibleReminders"
          :key="r.id"
          :title="r.title"
          :subtitle="formatWhen(r.scheduled_for)"
        >
          <template #prepend>
            <v-icon :color="typeColor(r.type)">{{ typeIcon(r.type) }}</v-icon>
          </template>
          <template #append>
            <v-btn
              icon="mdi-close"
              size="small"
              variant="text"
              color="grey"
              @click="dismiss(r)"
            >
              <v-icon>mdi-close</v-icon>
              <v-tooltip activator="parent" location="top">Dismiss</v-tooltip>
            </v-btn>
          </template>
        </v-list-item>
      </v-list>
    </v-card-text>
  </v-card>
</template>

<script setup>
import { computed } from 'vue';
import { useNotificationStore } from '@/stores/notificationStore';

const notificationStore = useNotificationStore();

const visibleReminders = computed(() => notificationStore.activeReminders);

const typeIcon = (t) => ({
  appointment: 'mdi-calendar-clock',
  medication: 'mdi-pill',
  followup: 'mdi-clipboard-check',
  custom: 'mdi-bell',
}[t] || 'mdi-bell');

const typeColor = (t) => ({
  appointment: 'primary',
  medication: 'success',
  followup: 'info',
  custom: 'grey',
}[t] || 'grey');

const formatWhen = (iso) => {
  if (!iso) return '';
  const d = new Date(iso);
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const day = new Date(d);
  day.setHours(0, 0, 0, 0);
  const diffDays = Math.round((day - today) / 86400000);

  const timeStr = d.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });
  if (diffDays === 0) return `Today at ${timeStr}`;
  if (diffDays === 1) return `Tomorrow at ${timeStr}`;
  if (diffDays === -1) return `Yesterday at ${timeStr}`;
  return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' }) + ` at ${timeStr}`;
};

const dismiss = async (r) => {
  await notificationStore.dismissReminder(r.id);
};
</script>