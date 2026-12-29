<script setup lang="ts">

import { computed, nextTick, ref, watch } from 'vue';
import { formatBytes } from '@valeriogc/nas-base-app';
import SectionCard from '@/components/commons/SectionCard.vue';
import CloudDialog from '@/components/sections/cloud/CloudDialog.vue';
import { useDiskManager } from '@/composables/diskManagerContext';
import { useCloudDisks } from '@/composables/useCloudDisks';
import { locale } from '@/i18n';
import { notifyNasShell } from '@/services/nasShell';
import type { CloudClient, CloudDisk } from '@/types';
import { KIND_ICONS } from '@/utils/disks';

/** The launcher keeps the limit in KiB a second. */
const KIB_IN_MB = 1024;

const { t } = useDiskManager();
const { state, usage, working, cloudError, cloud: ask, reason } = useCloudDisks(t);

/** Null while adding, the disk while it connects again, undefined when the dialog is closed. */
const connecting = ref<CloudDisk | null | undefined>(undefined);
const changing = ref<{ id: string; name: string; limit: number | '' } | null>(null);
const forgetting = ref<CloudDisk | null>(null);

const pending = computed(() => state.value.pending ?? null);
const connectingOpen = computed(() => connecting.value !== undefined || pending.value !== null);
const idle = computed(() => !connectingOpen.value && !changing.value);
const reconnecting = computed(
  () => connecting.value?.name ?? (pending.value?.id ? pending.value.name : ''),
);

/** Set while the dialog goes back to the credentials, which also ends the authorization. */
let goingBack = false;
watch(pending, (now, before) => {
  if (before && !now && !goingBack) {
    connecting.value = undefined;
  }
});

function occupied(disk: CloudDisk): string {
  const known = usage.value[disk.id];
  if (!known) {
    return t.value.cloudProviders[disk.provider];
  }
  const used = formatBytes(known.used, locale.value);
  const room = known.total
    ? t.value.cloudUsed
        .replace('{used}', used)
        .replace('{total}', formatBytes(known.total, locale.value))
    : t.value.cloudUsedOnly.replace('{used}', used);
  return `${known.account} · ${room}`;
}

async function connect(client: CloudClient) {
  const disk = connecting.value;
  const started = await ask(
    disk
      ? { op: 'cloudReconnect', id: disk.id, ...client }
      : { op: 'cloudConnect', provider: 'google-drive', ...client },
  );
  if (started && !pending.value) {
    connecting.value = undefined;
  }
}

async function goBack() {
  const stopped = pending.value;
  goingBack = true;
  connecting.value ??= state.value.disks.find((disk) => disk.id === stopped?.id) ?? null;
  await ask({ op: 'cloudCancel' });
  await nextTick();
  goingBack = false;
}

async function closeConnecting() {
  if (!pending.value || (await ask({ op: 'cloudCancel' }))) {
    connecting.value = undefined;
    cloudError.value = '';
  }
}

function change(disk: CloudDisk) {
  changing.value = {
    id: disk.id,
    name: disk.name,
    limit: disk.uploadLimit ? disk.uploadLimit / KIB_IN_MB : '',
  };
}

async function saveChange() {
  if (!changing.value) {
    return;
  }
  const { id, name, limit } = changing.value;
  const uploadLimit = limit ? Math.max(1, Math.round(limit * KIB_IN_MB)) : undefined;
  if (await ask({ op: 'cloudChange', id, name: name.trim(), uploadLimit })) {
    changing.value = null;
    notifyNasShell(t.value.cloudSaved, '', 'success');
  }
}

async function forget(trashFiles: boolean) {
  const disk = forgetting.value;
  if (disk && (await ask({ op: 'cloudForget', id: disk.id, trashFiles }))) {
    forgetting.value = null;
  }
}

</script>

<template>
  <SectionCard :icon="KIND_ICONS.cloud" :title="t.kinds.cloud" data-testid="cloud_intro">
    <template #action>
      <button
        v-if="state.available && idle"
        type="button"
        class="add_button"
        data-testid="cloud_add"
        @click="connecting = null"
      >
        {{ t.cloudAdd }}
      </button>
    </template>
    <p>{{ t.cloudIntro }}</p>
    <p>{{ t.cloudBackup }}</p>
    <p v-if="!state.available" data-testid="cloud_unavailable">{{ t.cloudUnavailable }}</p>
    <template v-else>
      <p v-if="!state.disks.length && idle" data-testid="cloud_empty">{{ t.cloudEmpty }}</p>
      <ul v-if="state.disks.length" class="share_list">
        <li v-for="disk in state.disks" :key="disk.id" :data-testid="`cloud_${disk.id}`">
          <div>
            <strong class="nas_selectable">{{ disk.name }}</strong>
            <small class="nas_selectable">{{ occupied(disk) }}</small>
            <span :class="['status', { off: !disk.connected }]">
              {{ disk.connected ? t.cloudConnectedStatus : t.cloudLostStatus }}
            </span>
          </div>
          <div class="share_actions">
            <template v-if="!disk.connected">
              <button
                type="button"
                class="secondary_button"
                :disabled="working || !idle"
                data-testid="cloud_reconnect"
                @click="ask({ op: 'cloudReconnect', id: disk.id })"
              >
                {{ t.cloudReconnect }}
              </button>
              <button
                type="button"
                class="secondary_button"
                :disabled="working || !idle"
                data-testid="cloud_new_client"
                @click="connecting = disk"
              >
                {{ t.cloudNewClient }}
              </button>
            </template>
            <button
              type="button"
              class="secondary_button"
              :disabled="working || !idle"
              data-testid="cloud_edit"
              @click="change(disk)"
            >
              {{ t.cloudEdit }}
            </button>
            <button
              type="button"
              class="danger_button"
              :disabled="working || !idle"
              data-testid="cloud_forget"
              @click="forgetting = disk"
            >
              {{ t.cloudForget }}
            </button>
          </div>
        </li>
      </ul>

      <div v-if="forgetting" class="action_section" data-testid="cloud_forget_confirm">
        <p class="warning">{{ t.cloudForgetConfirm.replace('{name}', forgetting.name) }}</p>
        <div class="share_actions form_actions">
          <button type="button" class="secondary_button" @click="forgetting = null">
            {{ t.cancel }}
          </button>
          <button
            type="button"
            class="danger_button"
            :disabled="working"
            data-testid="cloud_forget_trash"
            @click="forget(true)"
          >
            {{ t.cloudTrashFiles }}
          </button>
          <button
            type="button"
            class="danger_button"
            :disabled="working"
            data-testid="cloud_forget_keep"
            @click="forget(false)"
          >
            {{ t.cloudKeepFiles }}
          </button>
        </div>
      </div>

      <form
        v-if="changing"
        class="action_section"
        data-testid="cloud_change"
        @submit.prevent="saveChange"
      >
        <label class="field_label"
          ><span>{{ t.cloudDiskName }}</span
          ><input
            v-model="changing.name"
            name="cloud_disk_name"
            maxlength="40"
            autocomplete="off"
            data-testid="cloud_disk_name"
        /></label>
        <label class="field_label"
          ><span>{{ t.cloudLimit }}</span
          ><input
            v-model.number="changing.limit"
            name="cloud_limit"
            type="number"
            min="0.1"
            max="1000"
            step="0.1"
            data-testid="cloud_limit"
        /></label>
        <div class="share_actions form_actions">
          <button type="button" class="secondary_button" @click="changing = null">
            {{ t.cancel }}
          </button>
          <button
            type="submit"
            class="primary_button"
            :disabled="working || !changing.name.trim()"
            data-testid="cloud_change_save"
          >
            {{ t.save }}
          </button>
        </div>
      </form>

      <CloudDialog
        v-if="connectingOpen"
        :reconnecting="reconnecting"
        :pending="pending"
        :problem="pending?.error ? reason(pending.error) : ''"
        :error="cloudError"
        :working="working"
        @connect="connect"
        @create="ask({ op: 'cloudFolder', name: $event })"
        @back="goBack"
        @close="closeConnecting"
      />
      <p v-if="cloudError && !connectingOpen" class="operation_error" role="alert">
        {{ cloudError }}
      </p>
    </template>
  </SectionCard>
</template>
