<script setup lang="ts">

import { computed } from 'vue';
import { useDiskManager } from '@/composables/diskManagerContext';
import { openNasHttps } from '@/services/nasShell';
import type { CloudClient } from '@/types';

defineProps<{ working: boolean }>();
const emit = defineEmits<{
  save: [client: CloudClient];
  cancel: [];
}>();

const CONSOLE = 'https://console.cloud.google.com/';
const { t, secure } = useDiskManager();
/** Kept by the dialog, so a step back finds the fields as they were. */
const form = defineModel<CloudClient>({ required: true });
const complete = computed(() => Object.values(form.value).every((value) => value.trim()));

function save() {
  emit('save', {
    clientId: form.value.clientId.trim(),
    clientSecret: form.value.clientSecret.trim(),
  });
}

</script>

<template>
  <div v-if="!secure" class="https_notice" data-testid="cloud_needs_https">
    <p>{{ t.cloudSecretsNeedHttps }}</p>
    <button type="button" class="secondary_button" @click="openNasHttps">{{ t.openHttps }}</button>
  </div>
  <form class="action_section" data-testid="cloud_form" @submit.prevent="save">
    <h3>{{ t.cloudGuideTitle }}</h3>
    <ol class="guide" data-testid="cloud_guide">
      <li v-for="step in t.cloudGuide" :key="step">{{ step }}</li>
    </ol>
    <a class="secondary_button" :href="CONSOLE" target="_blank" rel="noopener noreferrer">{{
      t.cloudConsole
    }}</a>
    <label class="field_label"
      ><span>{{ t.cloudClientId }}</span
      ><input
        v-model="form.clientId"
        name="cloud_client_id"
        maxlength="200"
        autocomplete="off"
        spellcheck="false"
        :disabled="!secure"
        data-testid="cloud_client_id"
    /></label>
    <label class="field_label"
      ><span>{{ t.cloudClientSecret }}</span
      ><input
        v-model="form.clientSecret"
        name="cloud_client_secret"
        type="password"
        maxlength="200"
        autocomplete="off"
        :disabled="!secure"
        data-testid="cloud_client_secret"
    /></label>
    <div class="share_actions form_actions">
      <button type="button" class="secondary_button" @click="$emit('cancel')">
        {{ t.cancel }}
      </button>
      <button
        type="submit"
        class="primary_button"
        :disabled="working || !secure || !complete"
        data-testid="cloud_save"
      >
        {{ t.cloudContinue }}
      </button>
    </div>
  </form>
</template>

<style scoped lang="scss">

.guide {
  display: grid;
  gap: 6px;
  margin: 12px 0 16px;
  padding-left: 20px;
  color: $text_soft;
  font-size: 13px;
  line-height: 1.5;
}

a {
  text-decoration: none;
}

</style>
