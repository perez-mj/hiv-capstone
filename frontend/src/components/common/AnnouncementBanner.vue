<template>
  <div v-if="visibleAnnouncements.length > 0" class="announcement-banner mb-4">
    <v-alert
      v-for="a in visibleAnnouncements"
      :key="a.id"
      :type="alertType(a.priority)"
      :icon="alertIcon(a.priority)"
      variant="tonal"
      closable
      class="mb-2"
      @click:close="dismiss(a)"
    >
      <div class="flex-grow-1">
        <div class="font-weight-bold text-body-1">{{ a.title }}</div>
        <div class="text-body-2 mt-1">{{ truncate(a.body) }}</div>
        <v-btn
          v-if="isLong(a.body)"
          size="x-small"
          variant="text"
          color="primary"
          class="mt-1 px-0"
          @click="openDialog(a)"
        >
          Read more
        </v-btn>
      </div>
    </v-alert>

    <v-dialog v-model="dialog" max-width="620" scrollable>
      <v-card v-if="selected">
        <v-card-title class="d-flex align-center">
          <v-icon :color="priorityColor(selected.priority)" class="mr-2">
            {{ alertIcon(selected.priority) }}
          </v-icon>
          {{ selected.title }}
          <v-spacer />
          <v-btn icon="mdi-close" variant="text" size="small" @click="dialog = false" />
        </v-card-title>
        <v-divider />
        <v-card-text class="pa-4">
          <div class="text-body-1" style="white-space: pre-wrap">{{ selected.body }}</div>
        </v-card-text>
        <v-divider />
        <v-card-actions>
          <v-spacer />
          <v-btn variant="text" @click="dialog = false">Close</v-btn>
        </v-card-actions>
      </v-card>
    </v-dialog>
  </div>
</template>

<script setup>
import { ref, computed } from 'vue';
import { useNotificationStore } from '@/stores/notificationStore';

const notificationStore = useNotificationStore();
const dialog = ref(false);
const selected = ref(null);
const localDismissedIds = ref(new Set());

const visibleAnnouncements = computed(() =>
  notificationStore.activeAnnouncements.filter((a) => !localDismissedIds.value.has(a.id))
);

const alertType = (p) => ({ info: 'info', warning: 'warning', urgent: 'error' }[p] || 'info');
const alertIcon = (p) => ({
  info: 'mdi-information-outline',
  warning: 'mdi-alert-outline',
  urgent: 'mdi-alert-circle-outline',
}[p] || 'mdi-information-outline');
const priorityColor = (p) => ({ info: 'info', warning: 'warning', urgent: 'error' }[p] || 'info');

const TRUNCATE_LEN = 140;
const truncate = (body) => {
  if (!body) return '';
  return body.length > TRUNCATE_LEN ? body.slice(0, TRUNCATE_LEN) + '…' : body;
};
const isLong = (body) => body && body.length > TRUNCATE_LEN;

const openDialog = (a) => {
  selected.value = a;
  dialog.value = true;
  notificationStore.markAnnouncementSeen(a.id);
};

const dismiss = (a) => {
  localDismissedIds.value = new Set([...localDismissedIds.value, a.id]);
  notificationStore.markAnnouncementSeen(a.id);
};
</script>

<style scoped>
.announcement-banner :deep(.v-alert) { border-radius: 12px; }
</style>