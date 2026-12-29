<script setup lang="ts">

import { computed } from 'vue';
import { useDiskManager } from '@/composables/diskManagerContext';
import type { CloudPending } from '@/types';

const props = defineProps<{ pending: CloudPending; problem: string; working: boolean }>();
defineEmits<{ back: []; cancel: [] }>();

const { t } = useDiskManager();
const page = computed(() =>
  props.pending.address.startsWith('https://') ? props.pending.address : undefined,
);

</script>

<template>
  <section class="action_section" data-testid="cloud_pending">
    <p v-if="problem" class="operation_error" role="alert">{{ problem }}</p>
    <template v-else>
      <p>{{ t.cloudCodeText }}</p>
      <strong class="code nas_selectable" data-testid="cloud_code">{{ pending.code }}</strong>
      <p role="status">{{ t.cloudWaiting }}</p>
    </template>
    <div class="share_actions form_actions">
      <button
        type="button"
        class="secondary_button"
        :disabled="working"
        data-testid="cloud_cancel"
        @click="$emit('cancel')"
      >
        {{ t.cancel }}
      </button>
      <button
        v-if="problem"
        type="button"
        class="primary_button"
        :disabled="working"
        data-testid="cloud_back"
        @click="$emit('back')"
      >
        {{ t.cloudBack }}
      </button>
      <a
        v-else-if="page"
        class="primary_button"
        :href="page"
        target="_blank"
        rel="noopener noreferrer"
        data-testid="cloud_page"
        >{{ t.cloudOpenPage }}</a
      >
    </div>
  </section>
</template>

<style scoped lang="scss">

.code {
  display: block;
  margin: 16px 0;
  color: var(--heading-color);
  font-family: ui-monospace, monospace;
  font-size: 26px;
  letter-spacing: 0.08em;
  overflow-wrap: anywhere;
}

</style>
