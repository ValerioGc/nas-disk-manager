<script setup lang="ts">

import { computed, ref } from 'vue';
import { vNasModal as vModal } from '@valeriogc/nas-base-app';
import CloudAuthorization from '@/components/sections/cloud/CloudAuthorization.vue';
import CloudCredentials from '@/components/sections/cloud/CloudCredentials.vue';
import { useDiskManager } from '@/composables/diskManagerContext';
import type { CloudClient, CloudPending } from '@/types';

type Step = 'credentials' | 'authorization' | 'folder';

/** `reconnecting` is the name of a disk the NAS already has, empty for a new one. */
const props = defineProps<{
  reconnecting: string;
  pending: CloudPending | null;
  problem: string;
  error: string;
  working: boolean;
}>();
const emit = defineEmits<{
  connect: [client: CloudClient];
  create: [name: string];
  back: [];
  close: [];
}>();

const { t } = useDiskManager();
const client = ref<CloudClient>({ clientId: '', clientSecret: '' });
const name = ref('');

const title = computed(() =>
  props.reconnecting
    ? t.value.cloudReconnectTitle.replace('{name}', props.reconnecting)
    : t.value.cloudAdd,
);
const steps = computed<Step[]>(() =>
  props.reconnecting
    ? ['credentials', 'authorization']
    : ['credentials', 'authorization', 'folder'],
);
const step = computed<Step>(() => {
  if (!props.pending) {
    return 'credentials';
  }
  return props.pending.authorized ? 'folder' : 'authorization';
});
const position = computed(() => steps.value.indexOf(step.value));

function close() {
  if (!props.working) {
    emit('close');
  }
}

function create() {
  if (name.value.trim() && !props.working) {
    emit('create', name.value.trim());
  }
}

</script>

<template>
  <dialog
    v-modal
    class="modal_backdrop"
    :aria-label="title"
    data-testid="cloud_dialog"
    @cancel.prevent="close"
  >
    <section class="modal cloud_modal surface_card">
      <h2>{{ title }}</h2>
      <ol class="cloud_steps">
        <li
          v-for="(item, index) in steps"
          :key="item"
          :class="{ reached: index <= position }"
          :aria-current="item === step ? 'step' : undefined"
          :data-testid="`cloud_step_${item}`"
        >
          {{ t.cloudSteps[item] }}
        </li>
      </ol>

      <CloudCredentials
        v-if="step === 'credentials'"
        v-model="client"
        :working="working"
        @save="emit('connect', $event)"
        @cancel="close"
      />
      <CloudAuthorization
        v-else-if="pending && step === 'authorization'"
        :pending="pending"
        :problem="problem"
        :working="working"
        @back="emit('back')"
        @cancel="close"
      />
      <form v-else class="action_section" data-testid="cloud_folder" @submit.prevent="create">
        <p>{{ t.cloudFolderText }}</p>
        <label class="field_label"
          ><span>{{ t.cloudName }}</span
          ><input
            v-model="name"
            name="cloud_name"
            maxlength="40"
            autocomplete="off"
            :disabled="working"
            data-testid="cloud_name"
        /></label>
        <div class="share_actions form_actions">
          <button type="button" class="secondary_button" :disabled="working" @click="close">
            {{ t.cancel }}
          </button>
          <button
            type="submit"
            class="primary_button"
            :disabled="working || !name.trim()"
            data-testid="cloud_create"
          >
            {{ t.cloudCreateFolder }}
          </button>
        </div>
      </form>
      <p v-if="error" class="operation_error" role="alert">{{ error }}</p>
    </section>
  </dialog>
</template>

<style scoped lang="scss">

.cloud_modal {
  width: min(600px, 100%);
  padding: 24px;

  h2 {
    margin: 0 0 16px;
  }
}

.cloud_steps {
  display: flex;
  gap: 8px;
  margin: 0 0 20px;
  padding: 0;
  counter-reset: cloud_step;
  list-style: none;

  li {
    flex: 1;
    min-width: 0;
    padding-top: 8px;
    border-top: 3px solid var(--nas-border);
    color: $text_soft;
    font-size: 12px;
    overflow-wrap: anywhere;
    counter-increment: cloud_step;

    &::before {
      content: counter(cloud_step) '. ';
    }

    &.reached {
      border-color: var(--accent);
    }

    &[aria-current] {
      color: var(--heading-color);
      font-weight: 650;
    }
  }
}

</style>
