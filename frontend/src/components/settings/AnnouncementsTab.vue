<template>
  <div class="announcements-tab">
    <!-- Header -->
    <div class="header">
      <div>
        <h2 class="text-h6 font-weight-bold mb-0">Announcements</h2>
        <p class="text-caption text-medium-emphasis mb-0">
          Broadcast messages to patients and staff
        </p>
      </div>
      <v-btn
        color="primary"
        prepend-icon="mdi-plus"
        variant="flat"
        class="text-none"
        @click="openCreateDialog"
      >
        New
      </v-btn>
    </div>

    <!-- Filters -->
    <v-card variant="flat" class="filters-card mb-4">
      <v-card-text class="pa-4">
        <v-row dense>
          <v-col cols="12" sm="6" md="2">
            <v-select v-model="filters.audience" label="Audience" :items="audienceOptions"
              item-title="text" item-value="value" variant="outlined" density="comfortable"
              hide-details clearable />
          </v-col>
          <v-col cols="12" sm="6" md="2">
            <v-select v-model="filters.priority" label="Priority" :items="priorityOptions"
              item-title="text" item-value="value" variant="outlined" density="comfortable"
              hide-details clearable />
          </v-col>
          <v-col cols="12" sm="6" md="2">
            <v-select v-model="filters.is_active" label="Status" :items="statusOptions"
              item-title="text" item-value="value" variant="outlined" density="comfortable"
              hide-details clearable />
          </v-col>
          <v-col cols="12" md="6">
            <v-text-field v-model="filters.search" label="Search"
              placeholder="Search title or body…" prepend-inner-icon="mdi-magnify"
              variant="outlined" density="comfortable" hide-details clearable />
          </v-col>
        </v-row>
      </v-card-text>
    </v-card>

    <!-- Table -->
    <v-card variant="flat" class="table-card">
      <v-data-table
        :headers="headers"
        :items="filteredAnnouncements"
        :loading="loading"
        :sort-by="[{ key: 'created_at', order: 'desc' }]"
        hide-default-footer
        hover
        class="modern-table"
      >
        <template #item.title="{ item }">
          <div class="d-flex align-center">
            <span class="priority-dot mr-3" :style="{ backgroundColor: priorityHex(item.priority) }" />
            <div>
              <div class="font-weight-medium">{{ item.title }}</div>
              <div class="text-caption text-medium-emphasis text-truncate" style="max-width: 380px">
                {{ item.body }}
              </div>
            </div>
          </div>
        </template>

        <template #item.audience="{ item }">
          <v-chip size="small" variant="tonal" :color="audienceColor(item.audience)">
            {{ audienceLabel(item) }}
          </v-chip>
        </template>

        <template #item.priority="{ item }">
          <v-chip size="small" variant="flat" :color="priorityColor(item.priority)">
            {{ item.priority }}
          </v-chip>
        </template>

        <template #item.publish_at="{ item }">
          <span class="text-body-2">{{ formatDate(item.publish_at) }}</span>
        </template>

        <template #item.expires_at="{ item }">
          <span class="text-body-2" :class="{ 'text-medium-emphasis': !item.expires_at }">
            {{ item.expires_at ? formatDate(item.expires_at) : 'Never' }}
          </span>
        </template>

        <template #item.is_active="{ item }">
          <v-chip size="small" variant="flat"
            :color="item.is_active ? 'success' : 'grey'"
            :prepend-icon="item.is_active ? 'mdi-check-circle' : 'mdi-close-circle'">
            {{ item.is_active ? 'Active' : 'Inactive' }}
          </v-chip>
        </template>

        <template #item.actions="{ item }">
          <div class="d-flex justify-center ga-1">
            <v-tooltip text="Edit" location="top">
              <template #activator="{ props }">
                <v-btn v-bind="props" icon="mdi-pencil-outline" size="small"
                  variant="text" color="primary" @click="openEditDialog(item)" />
              </template>
            </v-tooltip>
            <v-tooltip :text="item.is_active ? 'Deactivate' : 'Activate'" location="top">
              <template #activator="{ props }">
                <v-btn v-bind="props"
                  :icon="item.is_active ? 'mdi-pause-circle-outline' : 'mdi-play-circle-outline'"
                  size="small" variant="text"
                  :color="item.is_active ? 'warning' : 'success'"
                  @click="confirmToggle(item)" />
              </template>
            </v-tooltip>
            <v-tooltip text="Delete" location="top">
              <template #activator="{ props }">
                <v-btn v-bind="props" icon="mdi-delete-outline" size="small"
                  variant="text" color="error" @click="confirmDelete(item)" />
              </template>
            </v-tooltip>
          </div>
        </template>

        <template #no-data>
          <div class="empty-state">
            <v-icon size="48" color="grey-lighten-1">mdi-bullhorn-outline</v-icon>
            <p class="text-body-2 text-medium-emphasis mt-3 mb-0">No announcements found</p>
            <v-btn color="primary" variant="tonal" size="small" prepend-icon="mdi-plus"
              class="mt-3 text-none" @click="openCreateDialog">
              Create your first one
            </v-btn>
          </div>
        </template>
      </v-data-table>

      <div class="table-footer">
        <span class="text-caption text-medium-emphasis">
          Showing <strong>{{ filteredAnnouncements.length }}</strong> announcement(s)
        </span>
      </div>
    </v-card>

    <!-- Create / Edit dialog -->
    <v-dialog v-model="dialog" max-width="720" persistent>
      <v-card class="dialog-card">
        <div class="dialog-header">
          <div class="d-flex align-center">
            <v-avatar size="40" color="primary" variant="tonal" class="mr-3">
              <v-icon>{{ isEditing ? 'mdi-pencil-outline' : 'mdi-plus' }}</v-icon>
            </v-avatar>
            <div>
              <h3 class="text-h6 font-weight-bold mb-0">{{ dialogTitle }}</h3>
              <p class="text-caption text-medium-emphasis mb-0">
                {{ isEditing ? 'Update the announcement details' : 'Draft a new announcement' }}
              </p>
            </div>
          </div>
          <v-btn icon="mdi-close" variant="text" size="small" :disabled="saving" @click="closeDialog" />
        </div>

        <v-divider />

        <v-card-text class="pa-6">
          <v-form ref="formRef" v-model="formValid" @submit.prevent>
            <v-text-field v-model="formData.title" label="Title"
              placeholder="e.g. Testing office closed Friday"
              variant="outlined" density="comfortable"
              :rules="[v => !!v || 'Title is required']" class="mb-2" />

            <v-textarea v-model="formData.body" label="Body"
              placeholder="Write the announcement message…"
              variant="outlined" density="comfortable" rows="5" auto-grow
              :rules="[v => !!v || 'Body is required']" class="mb-2" />

            <v-row>
              <v-col cols="12" sm="6">
                <v-select v-model="formData.audience" label="Audience" :items="audienceOptions"
                  item-title="text" item-value="value" variant="outlined" density="comfortable"
                  :rules="[v => !!v || 'Audience is required']" />
              </v-col>
              <v-col cols="12" sm="6">
                <v-select v-model="formData.priority" label="Priority" :items="priorityOptions"
                  item-title="text" item-value="value" variant="outlined" density="comfortable" />
              </v-col>
            </v-row>

            <v-select v-if="formData.audience === 'office'" v-model="formData.office"
              label="Office" :items="officeOptions" item-title="text" item-value="value"
              variant="outlined" density="comfortable"
              :rules="[v => !!v || 'Office is required']" class="mb-2" />

            <v-row>
              <v-col cols="12" sm="6">
                <v-text-field v-model="formData.publish_at" label="Publish at"
                  type="datetime-local" variant="outlined" density="comfortable" />
              </v-col>
              <v-col cols="12" sm="6">
                <v-text-field v-model="formData.expires_at" label="Expires at (optional)"
                  type="datetime-local" variant="outlined" density="comfortable" clearable />
              </v-col>
            </v-row>

            <v-switch v-model="formData.is_active" color="success" hide-details
              class="mt-2" inset density="comfortable">
              <template #label>
                <div>
                  <div class="font-weight-medium">Active</div>
                  <div class="text-caption text-medium-emphasis">
                    Inactive announcements are hidden from users
                  </div>
                </div>
              </template>
            </v-switch>
          </v-form>
        </v-card-text>

        <v-divider />

        <v-card-actions class="pa-4 pt-0">
          <v-btn variant="text" class="text-none flex-grow-1" :disabled="saving" @click="closeDialog">
            Cancel
          </v-btn>
          <v-btn color="primary" variant="flat" class="text-none flex-grow-1"
            :loading="saving" :disabled="!formValid" @click="saveAnnouncement">
            {{ isEditing ? 'Save Changes' : 'Create' }}
          </v-btn>
        </v-card-actions>
      </v-card>
    </v-dialog>

    <!-- Confirmations -->
    <ConfirmDialog
      v-model="deleteDialog" title="Delete announcement?" confirm-text="Delete"
      color="error" icon="mdi-alert-outline" :loading="deleting"
      @confirm="deleteAnnouncement" @cancel="deleteItem = null"
    >
      You're about to permanently delete
      <strong class="text-high-emphasis">"{{ deleteItem?.title }}"</strong>.
      This action cannot be undone.
    </ConfirmDialog>

    <ConfirmDialog
      v-model="toggleDialog"
      :title="`${toggleItem?.is_active ? 'Deactivate' : 'Activate'} announcement?`"
      :confirm-text="toggleItem?.is_active ? 'Deactivate' : 'Activate'"
      :color="toggleItem?.is_active ? 'warning' : 'success'"
      :icon="toggleItem?.is_active ? 'mdi-pause-circle-outline' : 'mdi-play-circle-outline'"
      :loading="toggling" @confirm="toggleAnnouncement" @cancel="toggleItem = null"
    >
      <strong class="text-high-emphasis">"{{ toggleItem?.title }}"</strong>
      will be marked as
      <strong>{{ toggleItem?.is_active ? 'inactive' : 'active' }}</strong>.
    </ConfirmDialog>

    <v-snackbar v-model="snackbar.show" :color="snackbar.color" :timeout="3000"
      location="top" rounded="lg">
      <div class="d-flex align-center">
        <v-icon class="mr-2">
          {{ snackbar.color === 'success' ? 'mdi-check-circle' : 'mdi-alert-circle' }}
        </v-icon>
        {{ snackbar.message }}
      </div>
      <template #actions>
        <v-btn icon="mdi-close" variant="text" size="small" @click="snackbar.show = false" />
      </template>
    </v-snackbar>
  </div>
</template>

<script setup>
import { ref, onMounted, computed } from 'vue';
import announcementService from '@/services/announcementService';
import ConfirmDialog from '@/components/common/ConfirmDialog.vue';

const announcements = ref([]);
const loading = ref(false);

const filters = ref({ audience: null, priority: null, is_active: null, search: '' });

const dialog = ref(false);
const dialogTitle = ref('New Announcement');
const isEditing = ref(false);
const formValid = ref(false);
const saving = ref(false);
const formRef = ref(null);
const formData = ref(emptyForm());

const deleteDialog = ref(false);
const deleteItem = ref(null);
const deleting = ref(false);

const toggleDialog = ref(false);
const toggleItem = ref(null);
const toggling = ref(false);

const snackbar = ref({ show: false, message: '', color: 'success' });

const audienceOptions = [
  { text: 'Everyone', value: 'all' },
  { text: 'Patients', value: 'patients' },
  { text: 'Staff', value: 'staff' },
  { text: 'Office (staff)', value: 'office' },
];
const priorityOptions = [
  { text: 'Info', value: 'info' },
  { text: 'Warning', value: 'warning' },
  { text: 'Urgent', value: 'urgent' },
];
const statusOptions = [
  { text: 'Active', value: '1' },
  { text: 'Inactive', value: '0' },
];
const officeOptions = [
  { text: 'Testing', value: 'testing' },
  { text: 'Treatment', value: 'treatment' },
];

const headers = [
  { title: 'Announcement', key: 'title', sortable: true },
  { title: 'Audience', key: 'audience', sortable: true, width: '150px' },
  { title: 'Priority', key: 'priority', sortable: true, width: '110px' },
  { title: 'Published', key: 'publish_at', sortable: true, width: '160px' },
  { title: 'Expires', key: 'expires_at', sortable: true, width: '160px' },
  { title: 'Status', key: 'is_active', sortable: true, width: '120px' },
  { title: 'Actions', key: 'actions', sortable: false, width: '180px', align: 'center' },
];

const filteredAnnouncements = computed(() => {
  let items = announcements.value;
  if (filters.value.audience) items = items.filter((i) => i.audience === filters.value.audience);
  if (filters.value.priority) items = items.filter((i) => i.priority === filters.value.priority);
  if (filters.value.is_active !== null && filters.value.is_active !== '') {
    const isActive = filters.value.is_active === '1';
    items = items.filter((i) => i.is_active === isActive);
  }
  if (filters.value.search) {
    const s = filters.value.search.toLowerCase();
    items = items.filter(
      (i) => (i.title || '').toLowerCase().includes(s) ||
             (i.body || '').toLowerCase().includes(s)
    );
  }
  return items;
});

function emptyForm() {
  const now = new Date();
  const localIso = new Date(now.getTime() - now.getTimezoneOffset() * 60000)
    .toISOString().slice(0, 16);
  return {
    title: '', body: '', audience: 'all', office: null,
    priority: 'info', publish_at: localIso, expires_at: '', is_active: true,
  };
}
function toLocalInput(iso) {
  if (!iso) return '';
  const d = new Date(iso);
  const local = new Date(d.getTime() - d.getTimezoneOffset() * 60000);
  return local.toISOString().slice(0, 16);
}
function formatDate(iso) {
  if (!iso) return '—';
  return new Date(iso).toLocaleString('en-US', {
    month: 'short', day: 'numeric', year: 'numeric',
    hour: 'numeric', minute: '2-digit',
  });
}
function showSnackbar(message, color = 'success') {
  snackbar.value = { show: true, message, color };
}
function audienceColor(a) {
  return { all: 'primary', patients: 'success', staff: 'info', office: 'deep-purple' }[a] || 'grey';
}
function audienceLabel(item) {
  if (item.audience === 'office') return `Office: ${item.office || '—'}`;
  return { all: 'Everyone', patients: 'Patients', staff: 'Staff' }[item.audience] || item.audience;
}
function priorityColor(p) {
  return { info: 'info', warning: 'warning', urgent: 'error' }[p] || 'grey';
}
function priorityHex(p) {
  return { info: '#2196F3', warning: '#FF9800', urgent: '#F44336' }[p] || '#9E9E9E';
}

async function loadAnnouncements() {
  loading.value = true;
  try {
    const result = await announcementService.list({ limit: 200 });
    announcements.value = result.items || [];
  } catch (err) {
    console.error('Failed to load announcements:', err);
    showSnackbar('Failed to load announcements', 'error');
  } finally {
    loading.value = false;
  }
}

function openCreateDialog() {
  formData.value = emptyForm();
  isEditing.value = false;
  dialogTitle.value = 'New Announcement';
  formValid.value = false;
  formRef.value?.resetValidation();
  dialog.value = true;
}
function openEditDialog(item) {
  formData.value = {
    id: item.id,
    title: item.title,
    body: item.body,
    audience: item.audience,
    office: item.office,
    priority: item.priority,
    publish_at: toLocalInput(item.publish_at),
    expires_at: item.expires_at ? toLocalInput(item.expires_at) : '',
    is_active: item.is_active,
  };
  isEditing.value = true;
  dialogTitle.value = 'Edit Announcement';
  dialog.value = true;
}
function closeDialog() {
  if (saving.value) return;
  dialog.value = false;
}

async function saveAnnouncement() {
  if (!formValid.value || saving.value) return;
  saving.value = true;
  try {
    const payload = {
      title: formData.value.title.trim(),
      body: formData.value.body.trim(),
      audience: formData.value.audience,
      office: formData.value.audience === 'office' ? formData.value.office : null,
      priority: formData.value.priority,
      publish_at: formData.value.publish_at
        ? new Date(formData.value.publish_at).toISOString() : null,
      expires_at: formData.value.expires_at
        ? new Date(formData.value.expires_at).toISOString() : null,
      is_active: formData.value.is_active,
    };
    if (isEditing.value) {
      await announcementService.update(formData.value.id, payload);
      showSnackbar('Announcement updated');
    } else {
      await announcementService.create(payload);
      showSnackbar('Announcement created');
    }
    await loadAnnouncements();
    closeDialog();
  } catch (err) {
    console.error('Save failed:', err);
    showSnackbar(err?.response?.data?.error || 'Failed to save announcement', 'error');
  } finally {
    saving.value = false;
  }
}

function confirmDelete(item) { deleteItem.value = item; deleteDialog.value = true; }
async function deleteAnnouncement() {
  if (!deleteItem.value) return;
  deleting.value = true;
  try {
    await announcementService.delete(deleteItem.value.id);
    showSnackbar('Announcement deleted');
    await loadAnnouncements();
  } catch (err) {
    showSnackbar(err?.response?.data?.error || 'Failed to delete', 'error');
  } finally {
    deleting.value = false;
    deleteDialog.value = false;
    deleteItem.value = null;
  }
}

function confirmToggle(item) { toggleItem.value = item; toggleDialog.value = true; }
async function toggleAnnouncement() {
  if (!toggleItem.value) return;
  toggling.value = true;
  try {
    await announcementService.toggle(toggleItem.value.id);
    showSnackbar(`Announcement ${toggleItem.value.is_active ? 'deactivated' : 'activated'}`);
    await loadAnnouncements();
  } catch (err) {
    showSnackbar(err?.response?.data?.error || 'Failed to toggle', 'error');
  } finally {
    toggling.value = false;
    toggleDialog.value = false;
    toggleItem.value = null;
  }
}

onMounted(loadAnnouncements);
</script>

<style scoped>
.announcements-tab { padding: 24px; max-width: 1400px; margin: 0 auto; }
.header {
  display: flex; align-items: center; justify-content: space-between;
  flex-wrap: wrap; gap: 16px; margin-bottom: 24px;
}
.filters-card, .table-card { border: 1px solid rgba(0,0,0,0.06); border-radius: 12px; }
.dialog-card { border-radius: 16px; overflow: hidden; }
.dialog-header {
  display: flex; align-items: center; justify-content: space-between;
  padding: 20px 24px;
}
.modern-table :deep(thead th) {
  font-weight: 600 !important; text-transform: uppercase;
  font-size: 0.72rem !important; letter-spacing: 0.5px;
  border-bottom: 1px solid rgba(0,0,0,0.06) !important;
}
.priority-dot { width: 10px; height: 10px; border-radius: 50%; flex-shrink: 0; }
.table-footer { padding: 12px 20px; border-top: 1px solid rgba(0,0,0,0.06); }
.empty-state { display: flex; flex-direction: column; align-items: center; padding: 48px 16px; }
@media (max-width: 600px) {
  .announcements-tab { padding: 16px; }
  .header { flex-direction: column; align-items: stretch; }
}
</style>