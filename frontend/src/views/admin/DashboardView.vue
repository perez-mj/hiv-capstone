<!-- frontend/src/views/admin/Dashboard.vue -->
<template>
  <v-container fluid class="pa-4">
    <!-- TOP CARD — header + primary KPIs -->
    <v-card class="rounded-lg mb-4">
      <v-card-text class="pa-4">
        <div class="d-flex justify-space-between align-center mb-4">
          <div>
            <div class="text-h6 font-weight-bold">Admin Dashboard</div>
            <div class="text-body-2 text-medium-emphasis">
              Welcome back, {{ user?.username }}. HIV clinic overview.
            </div>
          </div>
          <div class="d-flex gap-2">
            <v-btn color="secondary" variant="tonal" rounded class="text-capitalize" @click="openReports">
              <v-icon left size="18">mdi-file-chart-outline</v-icon> Reports
            </v-btn>
            <v-btn color="primary" variant="tonal" rounded :loading="loading" class="text-capitalize"
              @click="refreshStats">
              <v-icon left size="18">mdi-refresh</v-icon> Refresh
            </v-btn>
          </div>
        </div>
        <v-divider class="mb-4"></v-divider>
        <v-row dense>
          <v-col v-for="kpi in primaryKpis" :key="kpi.key" cols="12" sm="6" md="4" lg="2">
            <div class="kpi-tile">
              <div class="d-flex align-center mb-1">
                <v-icon size="18" class="mr-2 text-medium-emphasis">{{ kpi.icon }}</v-icon>
                <span class="text-caption text-medium-emphasis">{{ kpi.label }}</span>
              </div>
              <div class="text-h5 font-weight-bold">{{ kpi.value }}</div>
              <div v-if="kpi.hint" class="text-caption text-medium-emphasis mt-1">{{ kpi.hint }}</div>
            </div>
          </v-col>
        </v-row>
      </v-card-text>
    </v-card>

    <!-- HIV TESTING CASCADE + TEST OUTCOMES -->
    <v-row class="mb-2">
      <v-col cols="12" md="7">
        <v-card class="rounded-lg h-100">
          <v-card-title class="d-flex justify-space-between align-center py-3">
            <span class="text-body-1 font-weight-medium">HIV Testing Cascade</span>
            <span class="text-caption text-medium-emphasis">all-time, patient-level</span>
          </v-card-title>
          <v-divider></v-divider>
          <v-card-text>
            <v-alert v-if="cascadeWarning" type="warning" variant="tonal" density="compact" class="mb-3">
              {{ cascadeWarning }}
            </v-alert>
            <div v-if="funnelRows.length" class="funnel-chart">
              <template v-for="(item, i) in funnelRows" :key="item.key">
                <div class="funnel-row">
                  <div class="hbar-label">{{ item.label }}</div>
                  <div class="hbar-track">
                    <div class="hbar-fill"
                      :style="{ width: hBarWidth(item.count, maxFunnel) + '%', background: item.color }"></div>
                  </div>
                  <div class="hbar-value">{{ item.count }}</div>
                </div>
                <div v-if="i < funnelRows.length - 1" class="funnel-conversion">
                  <v-icon size="12" color="medium-emphasis">mdi-arrow-down</v-icon>
                  <span class="text-caption text-medium-emphasis">
                    {{ conversionRates[i].rate }}% conversion
                  </span>
                </div>
              </template>
            </div>
            <div v-else class="text-center py-6 text-medium-emphasis">No testing encounters recorded yet</div>
            <v-divider class="my-3"></v-divider>
            <div class="d-flex flex-wrap" style="gap: 16px;">
              <div>
                <div class="text-caption text-medium-emphasis">Linkage rate</div>
                <div class="text-body-1 font-weight-bold">
                  {{ pct(stats.testing_funnel?.linked_to_care, stats.testing_funnel?.confirmed) }}%
                </div>
              </div>
              <div>
                <div class="text-caption text-medium-emphasis">ART initiation</div>
                <div class="text-body-1 font-weight-bold">
                  {{ pct(stats.testing_funnel?.on_art, stats.testing_funnel?.confirmed) }}%
                </div>
              </div>
              <div>
                <div class="text-caption text-medium-emphasis">Positivity</div>
                <div class="text-body-1 font-weight-bold">
                  {{ pct(stats.testing_funnel?.reactive, stats.testing_funnel?.screened) }}%
                </div>
              </div>
            </div>
          </v-card-text>
        </v-card>
      </v-col>

      <v-col cols="12" md="5">
        <v-card class="rounded-lg h-100">
          <v-card-title class="d-flex justify-space-between align-center py-3">
            <span class="text-body-1 font-weight-medium">Test Outcomes</span>
            <span class="text-caption text-medium-emphasis">{{ stats.total_tests_6m || 0 }} results</span>
          </v-card-title>
          <v-divider></v-divider>
          <v-card-text>
            <div v-if="outcomeDonutSegments.length" class="donut-wrap">
              <svg viewBox="0 0 100 100" class="donut-svg">
                <circle cx="50" cy="50" r="40" fill="none" stroke="rgba(var(--v-theme-on-surface), 0.08)"
                  stroke-width="15" />
                <circle v-for="seg in outcomeDonutSegments" :key="seg.key" cx="50" cy="50" r="40" fill="none"
                  :style="{ stroke: seg.colorCss }" stroke-width="15" :stroke-dasharray="seg.dashArray"
                  :stroke-dashoffset="seg.dashOffset" transform="rotate(-90 50 50)" />
              </svg>
              <div class="donut-center">
                <div class="donut-value">{{ outcomeDonutTotal }}</div>
                <div class="donut-label">results</div>
              </div>
            </div>
            <div v-if="outcomeDonutSegments.length" class="donut-legend">
              <div v-for="seg in outcomeDonutSegments" :key="seg.key" class="legend-item">
                <span class="legend-swatch" :style="{ background: seg.colorCss }"></span>
                <span class="legend-label">{{ seg.label }}</span>
                <span class="legend-count">{{ seg.count }} ({{ seg.percentage }}%)</span>
              </div>
            </div>
            <div v-else class="text-center py-6 text-medium-emphasis">No test outcomes recorded</div>
          </v-card-text>
        </v-card>
      </v-col>
    </v-row>

    <!-- TESTING TREND — stacked bars -->
    <v-row class="mb-2">
      <v-col cols="12">
        <v-card class="rounded-lg">
          <v-card-title class="d-flex justify-space-between align-center py-3">
            <span class="text-body-1 font-weight-medium">Testing Volume &amp; Positivity</span>
            <span class="text-caption text-medium-emphasis">last 6 months</span>
          </v-card-title>
          <v-divider></v-divider>
          <v-card-text>
            <div v-if="testingTrend.length" class="bar-chart-vertical">
              <div v-for="item in testingTrend" :key="item.month" class="vb-col">
                <div class="vb-value">
                  {{ item.tests }}
                  <span class="text-caption text-medium-emphasis">({{ item.positivity_rate }}%)</span>
                </div>
                <div class="vb-track stacked">
                  <div class="vb-fill error" :style="{ height: vBarHeight(item.reactive, maxTests) + '%' }"></div>
                  <div class="vb-fill success"
                    :style="{ height: vBarHeight(item.tests - item.reactive, maxTests) + '%' }">
                  </div>
                </div>
                <div class="vb-label">{{ shortMonth(item.month) }}</div>
              </div>
            </div>
            <div v-else class="text-center py-6 text-medium-emphasis">No testing data</div>
            <div class="d-flex align-center mt-3" style="gap: 16px;">
              <div class="d-flex align-center">
                <span class="legend-swatch error-swatch"></span>
                <span class="text-caption text-medium-emphasis ml-2">Reactive</span>
              </div>
              <div class="d-flex align-center">
                <span class="legend-swatch success-swatch"></span>
                <span class="text-caption text-medium-emphasis ml-2">Non-reactive</span>
              </div>
            </div>
          </v-card-text>
        </v-card>
      </v-col>
    </v-row>

    <!-- SECONDARY KPIs -->
    <v-row class="mb-2" dense>
      <v-col v-for="kpi in secondaryKpis" :key="kpi.key" cols="12" sm="6" md="3">
        <v-card class="rounded-lg h-100">
          <v-card-text class="pa-4">
            <div class="d-flex align-center mb-1">
              <v-icon size="18" class="mr-2 text-medium-emphasis">{{ kpi.icon }}</v-icon>
              <span class="text-caption text-medium-emphasis">{{ kpi.label }}</span>
            </div>
            <div class="text-h5 font-weight-bold">{{ kpi.value }}</div>
            <div v-if="kpi.hint" class="text-caption text-medium-emphasis mt-1">{{ kpi.hint }}</div>
          </v-card-text>
        </v-card>
      </v-col>
    </v-row>

    <!-- ENROLLMENTS & TREATMENT TRANSITIONS -->
    <v-row class="mb-2">
      <v-col cols="12">
        <v-card class="rounded-lg">
          <v-card-title class="d-flex justify-space-between align-center py-3">
            <span class="text-body-1 font-weight-medium">Enrollments &amp; Treatment Transitions</span>
            <span class="text-caption text-medium-emphasis">last 6 months</span>
          </v-card-title>
          <v-divider></v-divider>
          <v-card-text>
            <div v-if="combinedTrends.length" class="bar-chart-vertical grouped">
              <div v-for="row in combinedTrends" :key="row.month" class="vb-col">
                <div class="gb-values">
                  <span class="gb-val">{{ row.enroll }}</span>
                  <span class="gb-val">{{ row.transition }}</span>
                </div>
                <div class="gb-track">
                  <div class="gb-bar gb-enroll" :style="{ height: vBarHeight(row.enroll, maxEnroll) + '%' }"></div>
                  <div class="gb-bar gb-transition"
                    :style="{ height: vBarHeight(row.transition, maxTransition) + '%' }">
                  </div>
                </div>
                <div class="vb-label">{{ shortMonth(row.month) }}</div>
              </div>
            </div>
            <div v-else class="text-center py-6 text-medium-emphasis">No enrollment data</div>
            <div class="d-flex align-center mt-3" style="gap: 16px;">
              <div class="d-flex align-center">
                <span class="legend-swatch primary-swatch"></span>
                <span class="text-caption text-medium-emphasis ml-2">New enrollments</span>
              </div>
              <div class="d-flex align-center">
                <span class="legend-swatch secondary-swatch"></span>
                <span class="text-caption text-medium-emphasis ml-2">Treatment transitions</span>
              </div>
            </div>
          </v-card-text>
        </v-card>
      </v-col>
    </v-row>

    <!-- AGE DISTRIBUTION + GENDER (Population Mix removed) -->
    <v-row class="mb-2">
      <v-col cols="12" md="7">
        <v-card class="rounded-lg h-100">
          <v-card-title class="d-flex justify-space-between align-center py-3">
            <span class="text-body-1 font-weight-medium">Age Distribution</span>
            <span class="text-caption text-medium-emphasis">{{ stats.total_patients || 0 }} patients</span>
          </v-card-title>
          <v-divider></v-divider>
          <v-card-text>
            <div v-if="ageData.length" class="hbar-chart">
              <div v-for="item in ageData" :key="item.range" class="hbar-row">
                <div class="hbar-label">{{ item.range }}</div>
                <div class="hbar-track">
                  <div class="hbar-fill" :style="{ width: hBarWidth(item.count, maxAgeCount) + '%' }"></div>
                </div>
                <div class="hbar-value">{{ item.count }}</div>
              </div>
            </div>
            <div v-else class="text-center py-6 text-medium-emphasis">No patient data yet</div>
          </v-card-text>
        </v-card>
      </v-col>

      <v-col cols="12" md="5">
        <v-card class="rounded-lg h-100">
          <v-card-title class="py-3">
            <span class="text-body-1 font-weight-medium">Gender Distribution</span>
          </v-card-title>
          <v-divider></v-divider>
          <v-card-text>
            <div v-if="genderSegments.length" class="stacked-wrap">
              <div class="stacked-bar large">
                <div v-for="seg in genderSegments" :key="seg.key" class="stacked-segment"
                  :style="{ width: seg.width + '%', background: seg.colorCss }"
                  :title="`${seg.label}: ${seg.count} (${seg.percentage}%)`"></div>
              </div>
              <div class="stacked-legend">
                <div v-for="seg in genderSegments" :key="seg.key" class="legend-item">
                  <span class="legend-swatch" :style="{ background: seg.colorCss }"></span>
                  <span class="legend-label">{{ seg.label }}</span>
                  <span class="legend-count">{{ seg.count }} ({{ seg.percentage }}%)</span>
                </div>
              </div>
            </div>
            <div v-else class="text-center py-6 text-medium-emphasis">No gender data</div>
          </v-card-text>
        </v-card>
      </v-col>
    </v-row>

    <!-- CASES BY LOCATION — DONUT -->
    <v-row class="mb-2">
      <v-col cols="12">
        <v-card class="rounded-lg">
          <v-card-title class="d-flex justify-space-between align-center py-3 flex-wrap" style="gap: 12px;">
            <span class="text-body-1 font-weight-medium">Cases by Location</span>
            <div class="d-flex align-center flex-wrap" style="gap: 8px;">
              <v-select v-model="casesByLocation.status" :items="caseStatusOptions" item-title="label"
                item-value="value" density="compact" variant="outlined" hide-details style="min-width: 150px;" />

              <v-select v-model="casesByLocation.address" :items="caseAddressOptions" item-title="label"
                item-value="value" density="compact" variant="outlined" hide-details style="min-width: 140px;" />
              <v-btn-toggle v-model="casesByLocation.level" density="compact" variant="outlined" divided mandatory
                color="primary">
                <v-btn value="region" size="small">Region</v-btn>
                <v-btn value="province" size="small">Province</v-btn>
                <v-btn value="city" size="small">City</v-btn>
                <v-btn value="barangay" size="small">Barangay</v-btn>
              </v-btn-toggle>
            </div>
          </v-card-title>
          <v-divider></v-divider>
          <v-card-text>
            <div v-if="casesByLocation.loading" class="text-center py-6">
              <v-progress-circular indeterminate size="28" color="primary" />
            </div>
            <div v-else-if="caseLocationDonutSegments.length" class="location-donut-wrap">
              <div class="donut-wrap">
                <svg viewBox="0 0 100 100" class="donut-svg">
                  <circle cx="50" cy="50" r="40" fill="none" stroke="rgba(var(--v-theme-on-surface), 0.08)"
                    stroke-width="15" />
                  <circle v-for="seg in caseLocationDonutSegments" :key="seg.key" cx="50" cy="50" r="40" fill="none"
                    :style="{ stroke: seg.colorCss }" stroke-width="15" :stroke-dasharray="seg.dashArray"
                    :stroke-dashoffset="seg.dashOffset" transform="rotate(-90 50 50)" />
                </svg>
                <div class="donut-center">
                  <div class="donut-value">{{ casesByLocation.total_cases }}</div>
                  <div class="donut-label">case(s)</div>
                </div>
              </div>
              <div class="donut-legend location-legend">
                <div v-for="seg in caseLocationDonutSegments" :key="seg.key" class="legend-item">
                  <span class="legend-swatch" :style="{ background: seg.colorCss }"></span>
                  <span class="legend-label" :title="seg.label">{{ seg.label }}</span>
                  <span class="legend-count">{{ seg.count }} ({{ seg.percentage }}%)</span>
                </div>
              </div>
            </div>
            <div v-else class="text-center py-6 text-medium-emphasis">
              No patients with a recorded {{ casesByLocation.address }} address at this level
            </div>
            <div v-if="caseLocationDonutSegments.length" class="d-flex justify-space-between align-center mt-3">
              <span class="text-caption text-medium-emphasis">
                {{ casesByLocation.total_locations }} location(s)
                <template v-if="caseLocationDonutSegments.length > 6"> · top 6 shown, rest grouped as "Other"</template>
              </span>
              <span class="text-caption text-medium-emphasis">
                {{ casesByLocation.total_cases }} total case(s)
              </span>
            </div>
          </v-card-text>
        </v-card>
      </v-col>
    </v-row>

    <!-- APPOINTMENTS 14d + APPOINTMENTS BY STATUS -->
    <v-row class="mb-2">
      <v-col cols="12" md="7">
        <v-card class="rounded-lg h-100">
          <v-card-title class="d-flex justify-space-between align-center py-3">
            <span class="text-body-1 font-weight-medium">Appointments</span>
            <span class="text-caption text-medium-emphasis">last 14 days</span>
          </v-card-title>
          <v-divider></v-divider>
          <v-card-text>
            <div v-if="trendData.length" class="line-chart">
              <svg :viewBox="`0 0 ${trendWidth} ${trendHeight}`" class="trend-svg">
                <line v-for="g in 4" :key="'g' + g" :x1="0" :x2="trendWidth" :y1="(trendHeight - 20) * (g / 4) + 10"
                  :y2="(trendHeight - 20) * (g / 4) + 10" class="trend-grid" />
                <polygon :points="trendAreaPoints" class="trend-area" />
                <polyline :points="trendLinePoints" class="trend-line" />
                <circle v-for="(p, i) in trendPoints" :key="'d' + i" :cx="p.x" :cy="p.y" r="2.5" class="trend-dot" />
              </svg>
              <div class="trend-x-labels">
                <span v-for="(item, i) in trendData" :key="item.date" class="trend-x-label"
                  :class="{ muted: i % 2 !== 0 }">{{ shortDate(item.date) }}</span>
              </div>
            </div>
            <div v-else class="text-center py-6 text-medium-emphasis">No appointments in the last 14 days</div>
          </v-card-text>
        </v-card>
      </v-col>

      <v-col cols="12" md="5">
        <v-card class="rounded-lg h-100">
          <v-card-title class="py-3"><span class="text-body-1 font-weight-medium">Appointments by
              Status</span></v-card-title>
          <v-divider></v-divider>
          <v-card-text>
            <div v-if="statusDonutSegments.length" class="donut-wrap">
              <svg viewBox="0 0 100 100" class="donut-svg">
                <circle cx="50" cy="50" r="40" fill="none" stroke="rgba(var(--v-theme-on-surface), 0.08)"
                  stroke-width="15" />
                <circle v-for="seg in statusDonutSegments" :key="seg.key" cx="50" cy="50" r="40" fill="none"
                  :style="{ stroke: seg.colorCss }" stroke-width="15" :stroke-dasharray="seg.dashArray"
                  :stroke-dashoffset="seg.dashOffset" transform="rotate(-90 50 50)" />
              </svg>
              <div class="donut-center">
                <div class="donut-value">{{ statusDonutTotal }}</div>
                <div class="donut-label">appts</div>
              </div>
            </div>
            <div v-if="statusDonutSegments.length" class="donut-legend">
              <div v-for="seg in statusDonutSegments" :key="seg.key" class="legend-item">
                <span class="legend-swatch" :style="{ background: seg.colorCss }"></span>
                <span class="legend-label text-capitalize">{{ seg.label }}</span>
                <span class="legend-count">{{ seg.count }} ({{ seg.percentage }}%)</span>
              </div>
            </div>
            <div v-else class="text-center py-6 text-medium-emphasis">No appointments yet</div>
          </v-card-text>
        </v-card>
      </v-col>
    </v-row>

    <!-- QUICK ACTIONS (full width) -->
    <v-row>
      <v-col cols="12">
        <v-card class="rounded-lg">
          <v-card-title class="py-3"><span class="text-body-1 font-weight-medium">Quick Actions</span></v-card-title>
          <v-divider></v-divider>
          <v-list density="compact" class="py-2 quick-actions-grid">
            <v-list-item rounded="lg" @click="$router.push('/admin/users')">
              <template v-slot:prepend><v-icon color="primary" size="20">mdi-account-plus</v-icon></template>
              <v-list-item-title class="text-body-2">Add New User</v-list-item-title>
            </v-list-item>
            <v-list-item rounded="lg" @click="$router.push('/admin/settings')">
              <template v-slot:prepend><v-icon color="primary" size="20">mdi-cog</v-icon></template>
              <v-list-item-title class="text-body-2">System Settings</v-list-item-title>
            </v-list-item>
            <v-list-item rounded="lg" @click="$router.push('/admin/audit-logs')">
              <template v-slot:prepend><v-icon color="primary" size="20">mdi-history</v-icon></template>
              <v-list-item-title class="text-body-2">Audit Logs</v-list-item-title>
            </v-list-item>
            <v-list-item rounded="lg" @click="$router.push('/patients')">
              <template v-slot:prepend><v-icon color="primary" size="20">mdi-account-heart</v-icon></template>
              <v-list-item-title class="text-body-2">Patient Registry</v-list-item-title>
            </v-list-item>
            <v-list-item rounded="lg" @click="openReports">
              <template v-slot:prepend><v-icon color="secondary" size="20">mdi-file-chart-outline</v-icon></template>
              <v-list-item-title class="text-body-2">Testing Report</v-list-item-title>
            </v-list-item>
          </v-list>
        </v-card>
      </v-col>
    </v-row>

    <!-- REPORTS DIALOG (unchanged) -->
    <v-dialog v-model="reportsDialog.show" max-width="1000" scrollable>
      <v-card class="rounded-lg">
        <v-card-title class="d-flex justify-space-between align-center py-3">
          <span class="text-h6 font-weight-bold">HIV Testing Report</span>
          <v-btn icon variant="text" @click="reportsDialog.show = false"><v-icon>mdi-close</v-icon></v-btn>
        </v-card-title>
        <v-divider></v-divider>
        <v-card-text>
          <v-row dense class="mb-3">
            <v-col cols="12" sm="6" md="3">
              <v-text-field v-model="reportsDialog.from" label="From" type="date" density="compact" variant="outlined"
                hide-details @update:model-value="reportsDialog.preset = 'custom'" />
            </v-col>
            <v-col cols="12" sm="6" md="3">
              <v-text-field v-model="reportsDialog.to" label="To" type="date" density="compact" variant="outlined"
                hide-details @update:model-value="reportsDialog.preset = 'custom'" />
            </v-col>
            <v-col cols="12" sm="6" md="3">
              <v-select v-model="reportsDialog.transactionType" :items="reportsDialog.filterOptions.transaction_types"
                item-title="name" item-value="id" label="Type" density="compact" variant="outlined" hide-details
                clearable />
            </v-col>
            <v-col cols="12" sm="6" md="3">
              <v-select v-model="reportsDialog.staff" :items="reportsDialog.filterOptions.staff" item-title="name"
                item-value="id" label="Staff" density="compact" variant="outlined" hide-details clearable />
            </v-col>
          </v-row>
          <v-row dense class="mb-3">
            <v-col cols="12" class="d-flex flex-wrap align-center" style="gap: 8px;">
              <v-btn-group density="compact" variant="outlined" divided>
                <v-btn :variant="reportsDialog.preset === 'today' ? 'flat' : 'outlined'" color="primary"
                  @click="applyPreset('today')">Today</v-btn>
                <v-btn :variant="reportsDialog.preset === 'week' ? 'flat' : 'outlined'" color="primary"
                  @click="applyPreset('week')">This week</v-btn>
                <v-btn :variant="reportsDialog.preset === 'month' ? 'flat' : 'outlined'" color="primary"
                  @click="applyPreset('month')">This month</v-btn>
              </v-btn-group>
              <v-spacer />
              <v-btn color="primary" variant="tonal" :loading="reportsDialog.loading" @click="loadReport"
                class="text-capitalize">
                <v-icon left size="18">mdi-magnify</v-icon>Preview
              </v-btn>
              <v-btn color="secondary" variant="tonal" :disabled="!reportsDialog.rows.length" @click="downloadReport"
                class="text-capitalize">
                <v-icon left size="18">mdi-download</v-icon>CSV
              </v-btn>
            </v-col>
          </v-row>
          <v-alert v-if="reportsDialog.summary" type="info" variant="tonal" density="compact" class="mb-3">
            <strong>{{ reportsDialog.summary.total }}</strong> results ·
            Non-reactive: {{ reportsDialog.summary.non_reactive }} ·
            Reactive: {{ reportsDialog.summary.reactive }} ·
            Inconclusive: {{ reportsDialog.summary.inconclusive }} ·
            Confirmed: {{ reportsDialog.summary.confirmed }} ·
            Positivity: {{ reportsDialog.summary.positivity_rate }}%
          </v-alert>
          <v-data-table :headers="reportHeaders" :items="reportsDialog.rows" :loading="reportsDialog.loading"
            density="compact" items-per-page="10" class="elevation-0">
            <template #item.occurred_at="{ value }"><span class="text-caption">{{ value || '—' }}</span></template>
            <template #item.patient_code="{ value }"><span class="text-caption font-monospace">{{ value || '—'
            }}</span></template>
            <template #item.transaction_type="{ value }">
              <v-chip v-if="value" size="x-small" variant="tonal" color="primary">{{ value }}</v-chip>
              <span v-else class="text-medium-emphasis">—</span>
            </template>
            <template #item.staff="{ value }"><span class="text-caption">{{ value || '—' }}</span></template>
            <template v-for="col in reportsDialog.columns" :key="col.key" #[`item.data.${col.key}`]="{ value }">
              <ReportCell :value="value" :type="col.type" :options="col.options" />
            </template>
            <template #no-data>
              <div class="text-center py-6 text-medium-emphasis">Pick a date range and click Preview</div>
            </template>
          </v-data-table>
        </v-card-text>
      </v-card>
    </v-dialog>

    <v-snackbar v-model="snackbar.show" :color="snackbar.color" timeout="3000" rounded>
      <v-icon left size="20" class="mr-2">{{ snackbar.icon }}</v-icon>{{ snackbar.message }}
    </v-snackbar>
  </v-container>
</template>

<script setup>
import { ref, computed, onMounted, watch } from 'vue';
import { useAuthStore } from '@/stores/authStore';
import ReportCell from '@/components/reports/ReportCell.vue';
import api from '@/plugins/axios';

const authStore = useAuthStore();
const user = ref(authStore.user);
const loading = ref(false);

const stats = ref({
  total_users: 0, active_users: 0, total_patients: 0, total_appointments: 0,
  recent_audits: 0, users_by_role: [], appointments_by_status: [],
  age_distribution: [], gender_distribution: [], purpose_distribution: [],
  patients_by_status: [], appointment_trend: [], enrollment_trend: [],
  transition_trend: [], population_mix: { pediatric: 0, youth: 0, adult: 0 },
  queue_today: { waiting: 0, in_progress: 0, completed: 0, skipped: 0, no_show: 0 },
  newly_enrolled_30d: 0, no_show_rate_30d: 0, cancellation_rate_30d: 0,
  completion_rate_30d: 0, encounters_this_month: 0, recently_active_patients_90d: 0,
  retention_rate_180d: 0, testing_outcomes: [],
  testing_funnel: { screened: 0, reactive: 0, confirmed: 0, linked_to_care: 0, on_art: 0 },
  testing_trend_6m: [], total_tests_6m: 0, on_art_active: 0,
});

const snackbar = ref({ show: false, message: '', color: 'success', icon: 'mdi-check-circle' });

/* ---------- KPI cards ---------- */
const primaryKpis = computed(() => [
  {
    key: 'patients', label: 'Total Patients', value: stats.value.total_patients || 0,
    icon: 'mdi-account-heart-outline', hint: `${stats.value.newly_enrolled_30d || 0} new in 30d`
  },
  {
    key: 'reactive', label: 'Reactive (latest)', value: stats.value.testing_funnel?.reactive || 0,
    icon: 'mdi-virus-outline', hint: `${stats.value.testing_funnel?.confirmed || 0} confirmed`
  },
  {
    key: 'linked', label: 'Linked to Care', value: stats.value.testing_funnel?.linked_to_care || 0,
    icon: 'mdi-link-variant', hint: `${stats.value.testing_funnel?.on_art || 0} initiated ART`
  },
  {
    key: 'on_art_active', label: 'On ART (active)', value: stats.value.on_art_active || 0,
    icon: 'mdi-pill', hint: 'Clinic-wide, currently on treatment'
  },
  {
    key: 'retention', label: 'Retention (180d)', value: `${stats.value.retention_rate_180d || 0}%`,
    icon: 'mdi-heart-pulse', hint: 'Patients with recent visit'
  },
  {
    key: 'no_show', label: 'No-show (30d)', value: `${stats.value.no_show_rate_30d || 0}%`,
    icon: 'mdi-calendar-remove-outline', hint: 'Of scheduled appts'
  },
]);

const secondaryKpis = computed(() => [
  {
    key: 'users', label: 'Users', value: stats.value.total_users || 0,
    icon: 'mdi-account-group-outline', hint: `${stats.value.active_users || 0} active`
  },
  {
    key: 'cancel', label: 'Cancellation (30d)', value: `${stats.value.cancellation_rate_30d || 0}%`,
    icon: 'mdi-calendar-remove', hint: 'Of scheduled appts'
  },
  {
    key: 'audits', label: 'Audit Events (7d)', value: stats.value.recent_audits || 0,
    icon: 'mdi-clipboard-list-outline', hint: 'System activity'
  },
  {
    key: 'waiting', label: 'Queue Now',
    value: (stats.value.queue_today?.waiting || 0) + (stats.value.queue_today?.in_progress || 0),
    icon: 'mdi-human-queue',
    hint: `${stats.value.queue_today?.waiting || 0} waiting · ${stats.value.queue_today?.in_progress || 0} in progress`
  },
]);

/* ---------- Funnel ---------- */
const funnelRows = computed(() => {
  const f = stats.value.testing_funnel || {};
  return [
    { key: 'screened', label: 'Screened', count: f.screened || 0, color: 'rgb(var(--v-theme-primary))' },
    { key: 'reactive', label: 'Reactive', count: f.reactive || 0, color: 'rgb(var(--v-theme-warning))' },
    { key: 'confirmed', label: 'Confirmed', count: f.confirmed || 0, color: 'rgb(var(--v-theme-error))' },
    { key: 'linked_to_care', label: 'Linked to care', count: f.linked_to_care || 0, color: 'rgb(var(--v-theme-success))' },
    { key: 'on_art', label: 'Initiated ART', count: f.on_art || 0, color: 'rgb(var(--v-theme-info))' },
  ];
});
const maxFunnel = computed(() => Math.max(1, ...funnelRows.value.map((r) => r.count)));
const conversionRates = computed(() => {
  const rows = funnelRows.value;
  const rates = [];
  for (let i = 0; i < rows.length - 1; i++) {
    const cur = rows[i].count, next = rows[i + 1].count;
    rates.push({ rate: cur > 0 ? Math.round((next / cur) * 1000) / 10 : 0 });
  }
  return rates;
});

/* ---------- Generic builders ---------- */
const PALETTE = ['primary', 'secondary', 'success', 'warning', 'info', 'error'];

const buildDonutSegments = (data, labelKey, colorCssFn) => {
  const total = data.reduce((s, d) => s + d.count, 0);
  if (total === 0) return [];
  const C = 2 * Math.PI * 40;
  let cumulative = 0;
  return data.filter((d) => d.count > 0).map((d) => {
    const p = d.count / total;
    const label = d[labelKey] || 'Unknown';
    const seg = {
      key: label, label, count: d.count,
      colorCss: colorCssFn(label),
      percentage: Math.round(p * 1000) / 10,
      dashArray: `${p * C} ${C}`,
      dashOffset: -cumulative * C,
    };
    cumulative += p;
    return seg;
  });
};

const buildStackedSegments = (data, labelKey, colorCssFn) => {
  const total = data.reduce((s, d) => s + d.count, 0);
  if (total === 0) return [];
  return data.filter((d) => d.count > 0).map((d) => {
    const label = d[labelKey] || 'Unknown';
    return {
      key: label, label, count: d.count,
      colorCss: colorCssFn(label),
      width: (d.count / total) * 100,
      percentage: Math.round((d.count / total) * 1000) / 10,
    };
  });
};

/* ---------- Color mappers (return CSS strings, never invalid theme keys) ---------- */
const cssOf = (themeKey) => `rgb(var(--v-theme-${themeKey}))`;
const outcomeColorCss = (label) => {
  const l = String(label).toLowerCase();
  if (l === 'reactive') return cssOf('error');
  if (l === 'non-reactive' || l === 'nonreactive') return cssOf('success');
  if (l === 'inconclusive' || l === 'indeterminate') return cssOf('warning');
  return cssOf('primary');
};
const statusColorCss = (status) => {
  const map = {
    pending: 'warning', queued: 'warning', 'checked-in': 'warning',
    completed: 'success', cancelled: 'error', 'no-show': 'info'
  };
  return cssOf(map[status] || 'primary');
};
const genderColorCss = (g) => {
  const map = { Male: 'primary', Female: 'secondary', Other: 'warning', Unknown: 'info' };
  return cssOf(map[g] || 'primary');
};

/* ---------- Donut segments ---------- */
const outcomeDonutSegments = computed(() =>
  buildDonutSegments(stats.value.testing_outcomes || [], 'outcome', outcomeColorCss)
);
const outcomeDonutTotal = computed(() =>
  (stats.value.testing_outcomes || []).reduce((s, d) => s + d.count, 0)
);
const statusDonutSegments = computed(() =>
  buildDonutSegments(stats.value.appointments_by_status || [], 'status', statusColorCss)
);
const statusDonutTotal = computed(() =>
  (stats.value.appointments_by_status || []).reduce((s, d) => s + d.count, 0)
);

/* ---------- Stacked segments ---------- */
const genderSegments = computed(() =>
  buildStackedSegments(stats.value.gender_distribution || [], 'gender', genderColorCss)
);

/* ---------- Testing trend ---------- */
const testingTrend = computed(() => stats.value.testing_trend_6m || []);
const maxTests = computed(() => Math.max(1, ...testingTrend.value.map((d) => d.tests)));

/* ---------- Combined enrollments + transitions ---------- */
const combinedTrends = computed(() => {
  const enroll = stats.value.enrollment_trend || [];
  const transition = stats.value.transition_trend || [];
  const months = new Set([...enroll.map((e) => e.month), ...transition.map((t) => t.month)]);
  const sorted = [...months].sort();
  const eMap = new Map(enroll.map((e) => [e.month, e.count]));
  const tMap = new Map(transition.map((t) => [t.month, t.count]));
  return sorted.map((m) => ({
    month: m,
    enroll: eMap.get(m) || 0,
    transition: tMap.get(m) || 0,
  }));
});
const maxEnroll = computed(() => Math.max(1, ...combinedTrends.value.map((d) => d.enroll)));
const maxTransition = computed(() => Math.max(1, ...combinedTrends.value.map((d) => d.transition)));

/* ---------- Age ---------- */
const ageData = computed(() => (stats.value.age_distribution || []).filter((d) => d.count > 0));
const maxAgeCount = computed(() => Math.max(1, ...ageData.value.map((d) => d.count)));

/* ---------- 14-day appointment trend ---------- */
const trendData = computed(() => stats.value.appointment_trend || []);
const trendWidth = 600;
const trendHeight = 180;
const trendPadX = 24;
const trendPadY = 16;
const trendPoints = computed(() => {
  const data = trendData.value;
  if (!data.length) return [];
  const max = Math.max(1, ...data.map((d) => d.count));
  const innerW = trendWidth - trendPadX * 2;
  const innerH = trendHeight - trendPadY * 2;
  return data.map((d, i) => {
    const x = trendPadX + (innerW * i) / Math.max(1, data.length - 1);
    const y = trendHeight - trendPadY - (innerH * d.count) / max;
    return { x, y, count: d.count, date: d.date };
  });
});
const trendLinePoints = computed(() => trendPoints.value.map((p) => `${p.x},${p.y}`).join(' '));
const trendAreaPoints = computed(() => {
  const pts = trendPoints.value;
  if (!pts.length) return '';
  const first = pts[0], last = pts[pts.length - 1];
  const bottom = trendHeight - trendPadY;
  return `${first.x},${bottom} ${pts.map((p) => `${p.x},${p.y}`).join(' ')} ${last.x},${bottom}`;
});

/* ---------- Cases by location (donut) ---------- */
const casesByLocation = ref({
  loading: false, level: 'city', status: 'treatment', address: 'current',
  rows: [], total_cases: 0, total_locations: 0, rest_count: 0,
});
const caseStatusOptions = [
  { label: 'Confirmed (treatment)', value: 'treatment' },
  { label: 'In testing', value: 'testing' },
  { label: 'All patients', value: 'all' },
];
const caseAddressOptions = [
  { label: 'Current address', value: 'current' },
  { label: 'Permanent address', value: 'permanent' },
];

watch(
  () => [
    casesByLocation.value.level,
    casesByLocation.value.status,
    casesByLocation.value.address,
  ],
  () => {
    // Only reload when the panel has actually been opened/used
    if (casesByLocation.value.rows.length || casesByLocation.value.total_cases > 0) {
      loadCasesByLocation();
    }
  }
);

const caseLocationRows = computed(() => casesByLocation.value.rows || []);

const caseLocationDonutSegments = computed(() => {
  const rows = caseLocationRows.value;
  const restFromBackend = casesByLocation.value.rest_count || 0;
  const totalLocations = casesByLocation.value.total_locations || 0;

  if (!rows.length && restFromBackend === 0) return [];

  const TOP_N = 6;
  const top = rows.slice(0, TOP_N);
  const restInRows = rows.slice(TOP_N);
  const restInRowsCount = restInRows.reduce((s, r) => s + r.count, 0);
  const otherCount = restInRowsCount + restFromBackend;
  const otherLocations = restInRows.length + Math.max(0, totalLocations - rows.length);

  const items = top.map((r) => ({
    label: r.parent_name ? `${r.location_name} (${r.parent_name})` : r.location_name,
    count: r.count,
    isOther: false,
  }));
  if (otherCount > 0) {
    items.push({
      label: `Other (${otherLocations} location${otherLocations === 1 ? '' : 's'})`,
      count: otherCount,
      isOther: true,
    });
  }

  const total = items.reduce((s, d) => s + d.count, 0);
  if (total === 0) return [];

  const C = 2 * Math.PI * 40;
  let cumulative = 0;
  return items.map((d, i) => {
    const p = d.count / total;
    const colorCss = d.isOther
      ? 'rgb(158, 158, 158)'
      : cssOf(PALETTE[i % PALETTE.length]);
    const seg = {
      key: `seg-${i}-${d.count}`,
      label: d.label,
      count: d.count,
      colorCss,
      percentage: Math.round(p * 1000) / 10,
      dashArray: `${p * C} ${C}`,
      dashOffset: -cumulative * C,
    };
    cumulative += p;
    return seg;
  });
});

const loadCasesByLocation = async () => {
  casesByLocation.value.loading = true;
  try {
    const { level, status, address } = casesByLocation.value;
    const { data } = await api.get('/admin/dashboard/cases-by-location', {
      params: { level, status, address, limit: 50 },
    });
    casesByLocation.value.rows = data.rows || [];
    casesByLocation.value.total_cases = data.total_cases || 0;
    casesByLocation.value.total_locations = data.total_locations || 0;
    casesByLocation.value.rest_count = data.rest_count || 0;
  } catch (error) {
    console.error('Failed to load cases by location:', error);
    showSnackbar('Failed to load cases by location', 'error');
  } finally {
    casesByLocation.value.loading = false;
  }
};

/* ---------- Helpers ---------- */
const hBarWidth = (count, max) => (!count ? 0 : Math.max(4, Math.round((count / max) * 100)));
const vBarHeight = (count, max) => (!count ? 2 : Math.max(4, Math.round((count / max) * 100)));
const pct = (part, total) => {
  if (!total || total <= 0) return 0;
  return Math.round(Math.min(100, (part / total) * 100) * 10) / 10;
};
const shortDate = (iso) => {
  if (!iso) return '';
  return new Date(iso + 'T00:00:00').toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
};
const shortMonth = (ym) => {
  if (!ym) return '';
  const [y, m] = ym.split('-');
  return new Date(Number(y), Number(m) - 1, 1).toLocaleDateString('en-US', { month: 'short' });
};
const showSnackbar = (message, color = 'success') => {
  const icons = {
    success: 'mdi-check-circle', error: 'mdi-alert-circle',
    warning: 'mdi-alert', info: 'mdi-information'
  };
  snackbar.value = { show: true, message, color, icon: icons[color] || 'mdi-information' };
};

/* ---------- Cascade integrity warning ---------- */
const cascadeWarning = computed(() => {
  const f = stats.value.testing_funnel || {};
  if ((f.on_art || 0) > (f.confirmed || 0)) return 'Data integrity: "initiated ART" exceeds "confirmed".';
  if ((f.confirmed || 0) > (f.reactive || 0)) return 'Data integrity: "confirmed" exceeds "reactive".';
  if ((f.reactive || 0) > (f.screened || 0)) return 'Data integrity: "reactive" exceeds "screened".';
  return null;
});

/* ---------- Data loading ---------- */
const loadStats = async () => {
  loading.value = true;
  try {
    const response = await api.get('/admin/dashboard/stats');
    stats.value = { ...stats.value, ...response.data };
  } catch (error) {
    console.error('Failed to load dashboard stats:', error);
    showSnackbar('Failed to load dashboard statistics', 'error');
  } finally {
    loading.value = false;
  }
};
const refreshStats = async () => {
  await Promise.all([loadStats(), loadCasesByLocation()]);
  showSnackbar('Statistics refreshed');
};

/* ---------- Reports dialog ---------- */
const isoDate = (d) => {
  const y = d.getFullYear(), m = String(d.getMonth() + 1).padStart(2, '0'),
    day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
};
const startOfWeekMonday = (ref = new Date()) => {
  const d = new Date(ref), dow = d.getDay();
  d.setDate(d.getDate() + (dow === 0 ? -6 : 1 - dow));
  d.setHours(0, 0, 0, 0);
  return d;
};
const endOfWorkWeek = (ref = new Date()) => {
  const mon = startOfWeekMonday(ref), fri = new Date(mon);
  fri.setDate(mon.getDate() + 4);
  return fri;
};
const startOfMonth = (ref = new Date()) => new Date(ref.getFullYear(), ref.getMonth(), 1);
const todayDate = () => { const d = new Date(); d.setHours(0, 0, 0, 0); return d; };

const reportsDialog = ref({
  show: false, from: isoDate(startOfWeekMonday()), to: isoDate(endOfWorkWeek()),
  preset: 'week', transactionType: null, staff: null, loading: false,
  rows: [], columns: [], summary: null,
  filterOptions: { transaction_types: [], staff: [] },
});
const applyPreset = (preset) => {
  const d = reportsDialog.value; d.preset = preset;
  if (preset === 'today') d.from = d.to = isoDate(todayDate());
  else if (preset === 'week') { d.from = isoDate(startOfWeekMonday()); d.to = isoDate(endOfWorkWeek()); }
  else if (preset === 'month') { d.from = isoDate(startOfMonth()); d.to = isoDate(todayDate()); }
};
const reportHeaders = computed(() => {
  const fixed = [
    { title: 'Date', key: 'occurred_at' }, { title: 'Patient', key: 'patient_code' },
    { title: 'Type', key: 'transaction_type' }, { title: 'Staff', key: 'staff' },
  ];
  const dynamic = (reportsDialog.value.columns || []).map((c) => ({
    title: c.label, key: `data.${c.key}`, sortable: false,
  }));
  return [...fixed, ...dynamic];
});
const openReports = () => { reportsDialog.value.show = true; if (!reportsDialog.value.rows.length) loadReport(); };
const loadReport = async () => {
  reportsDialog.value.loading = true;
  try {
    const { from, to, transactionType, staff } = reportsDialog.value;
    const { data } = await api.get('/admin/reports/testing', {
      params: {
        from, to,
        ...(transactionType ? { transaction_type: transactionType } : {}),
        ...(staff ? { staff } : {}), format: 'json'
      },
    });
    reportsDialog.value.columns = data.columns || [];
    reportsDialog.value.rows = (data.rows || []).map((r) => ({
      ...r, data: r.data ?? r,
      occurred_at: r.occurred_at ? new Date(r.occurred_at).toLocaleDateString('en-US') : '',
    }));
    reportsDialog.value.summary = data.summary;
    if (data.filters) reportsDialog.value.filterOptions = data.filters;
  } catch (error) {
    console.error('Failed to load report:', error);
    showSnackbar('Failed to load testing report', 'error');
  } finally {
    reportsDialog.value.loading = false;
  }
};
const downloadReport = async () => {
  try {
    const { from, to, transactionType, staff } = reportsDialog.value;
    const response = await api.get('/admin/reports/testing', {
      params: {
        from, to,
        ...(transactionType ? { transaction_type: transactionType } : {}),
        ...(staff ? { staff } : {}), format: 'csv'
      },
      responseType: 'blob',
    });
    const url = window.URL.createObjectURL(new Blob([response.data]));
    const link = document.createElement('a');
    link.href = url; link.setAttribute('download', `testing-report-${from}-to-${to}.csv`);
    document.body.appendChild(link); link.click(); link.remove();
    window.URL.revokeObjectURL(url);
    showSnackbar('Report downloaded');
  } catch (error) {
    console.error('Failed to download report:', error);
    showSnackbar('Failed to download report', 'error');
  }
};

onMounted(() => { loadStats(); loadCasesByLocation(); });
</script>

<style scoped>
.h-100 {
  height: 100%;
}

.kpi-tile {
  padding: 8px 4px;
}

.text-capitalize {
  text-transform: capitalize;
}

/* Funnel */
.funnel-chart {
  display: flex;
  flex-direction: column;
  gap: 4px;
}

.funnel-row {
  display: grid;
  grid-template-columns: 110px 1fr 40px;
  align-items: center;
  gap: 10px;
}

.funnel-conversion {
  display: flex;
  align-items: center;
  gap: 4px;
  padding-left: 110px;
  margin: 2px 0 4px;
  font-size: 11px;
}

/* Horizontal bars */
.hbar-chart {
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.hbar-row {
  display: grid;
  grid-template-columns: 110px 1fr 40px;
  align-items: center;
  gap: 10px;
}

.hbar-label {
  font-size: 13px;
  color: rgba(var(--v-theme-on-surface), 0.7);
}

.hbar-track {
  height: 14px;
  background: rgba(var(--v-theme-on-surface), 0.06);
  border-radius: 7px;
  overflow: hidden;
}

.hbar-fill {
  height: 100%;
  background: rgb(var(--v-theme-primary));
  border-radius: 7px;
  transition: width 0.35s ease;
}

.hbar-value {
  font-size: 13px;
  font-weight: 600;
  text-align: right;
}

/* Vertical bars */
.bar-chart-vertical {
  display: flex;
  align-items: flex-end;
  justify-content: space-around;
  gap: 8px;
  height: 180px;
}

.vb-col {
  display: flex;
  flex-direction: column;
  align-items: center;
  flex: 1;
  height: 100%;
}

.vb-value {
  font-size: 12px;
  font-weight: 600;
  margin-bottom: 4px;
  text-align: center;
}

.vb-track {
  flex: 1;
  width: 100%;
  max-width: 40px;
  background: rgba(var(--v-theme-on-surface), 0.06);
  border-radius: 6px;
  display: flex;
  align-items: flex-end;
  overflow: hidden;
  position: relative;
}

.vb-track.stacked {
  flex-direction: column-reverse;
  align-items: stretch;
}

.vb-fill {
  width: 100%;
  background: rgb(var(--v-theme-primary));
  transition: height 0.35s ease;
}

.vb-fill.error {
  background: rgb(var(--v-theme-error));
}

.vb-fill.success {
  background: rgb(var(--v-theme-success));
}

.vb-label {
  font-size: 11px;
  color: rgba(var(--v-theme-on-surface), 0.6);
  margin-top: 6px;
}

/* Grouped bars */
.bar-chart-vertical.grouped {
  gap: 12px;
}

.gb-values {
  display: flex;
  gap: 6px;
  font-size: 11px;
  font-weight: 600;
  margin-bottom: 4px;
}

.gb-val {
  min-width: 16px;
  text-align: center;
}

.gb-track {
  flex: 1;
  width: 100%;
  max-width: 60px;
  background: rgba(var(--v-theme-on-surface), 0.06);
  border-radius: 6px;
  display: flex;
  align-items: flex-end;
  gap: 2px;
  padding: 0 4px;
  overflow: hidden;
}

.gb-bar {
  flex: 1;
  min-width: 6px;
  border-radius: 4px 4px 0 0;
  transition: height 0.35s ease;
}

.gb-enroll {
  background: rgb(var(--v-theme-primary));
}

.gb-transition {
  background: rgb(var(--v-theme-secondary));
}

/* Donut */
.donut-wrap {
  position: relative;
  width: 180px;
  height: 180px;
  margin: 0 auto 12px;
}

.donut-svg {
  width: 100%;
  height: 100%;
  display: block;
}

.donut-center {
  position: absolute;
  inset: 0;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  pointer-events: none;
}

.donut-value {
  font-size: 22px;
  font-weight: 700;
}

.donut-label {
  font-size: 11px;
  color: rgba(var(--v-theme-on-surface), 0.6);
}

.donut-legend {
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.legend-item {
  display: flex;
  align-items: center;
  gap: 8px;
  font-size: 12px;
}

.legend-label {
  flex: 1;
  min-width: 0;
  color: rgba(var(--v-theme-on-surface), 0.75);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.legend-count {
  font-weight: 600;
  color: rgba(var(--v-theme-on-surface), 0.9);
  white-space: nowrap;
}

.legend-swatch {
  display: inline-block;
  width: 12px;
  height: 12px;
  border-radius: 3px;
  flex-shrink: 0;
}

/* Location donut — donut left, legend right */
.location-donut-wrap {
  display: flex;
  align-items: flex-start;
  gap: 24px;
}

.location-donut-wrap .donut-wrap {
  margin: 0;
  flex-shrink: 0;
}

.location-legend {
  flex: 1;
  min-width: 0;
}

@media (max-width: 600px) {
  .location-donut-wrap {
    flex-direction: column;
    align-items: center;
  }
}

/* Stacked bar */
.stacked-wrap {
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.stacked-bar {
  display: flex;
  height: 20px;
  border-radius: 10px;
  overflow: hidden;
  background: rgba(var(--v-theme-on-surface), 0.06);
}

.stacked-bar.large {
  height: 28px;
  border-radius: 14px;
}

.stacked-segment {
  transition: width 0.35s ease;
}

.stacked-legend {
  display: flex;
  flex-direction: column;
  gap: 4px;
}

/* 14-day line chart */
.line-chart {
  width: 100%;
}

.trend-svg {
  width: 100%;
  height: auto;
  display: block;
}

.trend-grid {
  stroke: rgba(var(--v-theme-on-surface), 0.08);
  stroke-width: 1;
}

.trend-area {
  fill: rgba(var(--v-theme-primary), 0.08);
}

.trend-line {
  fill: none;
  stroke: rgb(var(--v-theme-primary));
  stroke-width: 2;
  stroke-linejoin: round;
  stroke-linecap: round;
}

.trend-dot {
  fill: rgb(var(--v-theme-primary));
}

.trend-x-labels {
  display: flex;
  justify-content: space-between;
  padding: 4px 12px 0;
}

.trend-x-label {
  font-size: 10px;
  color: rgba(var(--v-theme-on-surface), 0.6);
  text-align: center;
  flex: 1;
}

.trend-x-label.muted {
  opacity: 0.5;
}

/* Quick Actions — horizontal grid at md+ */
.quick-actions-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(180px, 1fr));
  gap: 4px;
}

/* List */
:deep(.v-list-item) {
  border-radius: 8px;
}

:deep(.v-list-item:hover) {
  background: rgba(var(--v-theme-primary), 0.06);
}
</style>