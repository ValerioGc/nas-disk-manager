<script setup lang="ts">

import { computed, reactive } from 'vue';
import { useDiskManager } from '@/composables/diskManagerContext';
import { openNasHttps } from '@/services/nasShell';
import type { CloudDisk } from '@/types';

/** Adds a disk, or gives new credentials to the one in `disk`. */
const props = defineProps<{ disk: CloudDisk | null; working: boolean }>();
const emit = defineEmits<{
  save: [form: { name: string; clientId: string; clientSecret: string }];
  cancel: [];
}>();

const CONSOLE = 'https://console.cloud.google.com/';
const { t, secure } = useDiskManager();
const form = reactive({ name: props.disk?.name ?? '', clientId: '', clientSecret: '' });
const complete = computed(() => Object.values(form).every((value) => value.trim()));

function save() {
  emit('save', {
    name: form.name.trim(),
    clientId: form.clientId.trim(),
    clientSecret: form.clientSecret.trim(),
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
    <label v-if="!disk" class="field_label"
      ><span>{{ t.cloudName }}</span
      ><input
        v-model="form.name"
        name="cloud_name"
        maxlength="40"
        autocomplete="off"
        :disabled="!secure"
        data-testid="cloud_name"
    /></label>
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
        {{ disk ? t.cloudReconnect : t.cloudConnect }}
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
