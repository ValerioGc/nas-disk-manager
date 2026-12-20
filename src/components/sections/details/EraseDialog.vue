<script setup lang="ts">

import { computed, ref } from 'vue';
import { NasSwitch, vNasModal as vModal } from '@valeriogc/nas-base-app';
import { MIN_PASSWORD } from '@/composables/useDiskEncryption';
import { useDiskManager } from '@/composables/diskManagerContext';
import { initializeNasDisk, notifyNasShell, openNasHttps } from '@/services/nasShell';
import type { Disk, EraseMode } from '@/types';
import { wholeDiskOf } from '@/utils/disks';

const props = defineProps<{ disk: Disk; mode: EraseMode; encrypted?: boolean }>();
const emit = defineEmits<{ close: [] }>();
const submitting = defineModel<boolean>('submitting', { default: false });
const { t, disks, refresh, available, secure, crypt, cryptError, systemExposed } = useDiskManager();

const target = computed(() =>
  props.mode === 'format' ? wholeDiskOf(props.disk, disks.value) : props.disk.id,
);
const label = ref(`Data-${target.value.replace(/[^a-z0-9]+/gi, '-')}`.slice(0, 16));
const confirmation = ref('');

const internal = computed(() => props.disk.kind === 'local' && !props.disk.removable);
const encrypt = ref(Boolean(props.encrypted) && internal.value && secure);
const automatic = ref(true);
const password = ref('');
const repeat = ref('');
const lockedKey = ref('');
const operationError = ref('');
const formatting = computed(() => props.mode === 'format');

/**
 * A locked volume on the disk is erased only with its password or recovery key. The launcher
 * erases one that opens with the automatic key alone without asking.
 */
const lockedNeedsKey = computed(() =>
  disks.value.some(
    (entry) =>
      entry.encryption === 'locked' &&
      wholeDiskOf(entry, disks.value) === target.value &&
      (!entry.keys || entry.keys.password || entry.keys.recovery || !entry.keys.automatic),
  ),
);
const lockedReady = computed(() => !lockedNeedsKey.value || lockedKey.value.length >= MIN_PASSWORD);

/** A password would be asked here, which only HTTPS allows. */
const needsHttps = computed(
  () => !secure && (lockedNeedsKey.value || (available.value && internal.value)),
);

/**
 * An encrypted volume always gets a password, so it never depends on the automatic key alone.
 * The automatic key is added on top when the person wants the volume open after each start.
 */
const keysReady = computed(
  () =>
    !encrypt.value ||
    (secure && password.value.length >= MIN_PASSWORD && password.value === repeat.value),
);
const ready = computed(
  () =>
    !submitting.value &&
    (secure || !props.encrypted) &&
    confirmation.value === target.value &&
    Boolean(label.value.trim()) &&
    keysReady.value &&
    lockedReady.value,
);

function close() {
  if (!submitting.value) {
    emit('close');
  }
}

/** A format or an encrypted volume goes through the encryption of the launcher. */
async function erase() {
  const identity = props.disk.identity;
  if (!identity || !ready.value) {
    return;
  }
  submitting.value = true;
  operationError.value = '';
  const plain = !formatting.value && !encrypt.value && !lockedNeedsKey.value;
  const result = plain
    ? await initializeNasDisk(target.value, label.value.trim(), identity)
    : await crypt({
        op: 'format',
        device: target.value,
        identity,
        label: label.value.trim(),
        encrypt: encrypt.value,
        automatic: encrypt.value && automatic.value,
        password: encrypt.value ? password.value : undefined,
        current: lockedNeedsKey.value ? lockedKey.value : undefined,
      });
  submitting.value = false;
  if (!result?.success) {
    operationError.value = result?.error || cryptError.value || t.value.initializeFailed;
    return;
  }
  if (plain) {
    await refresh();
  }
  emit('close');
  notifyNasShell(t.value.initializeStarted, t.value.initializeStartedMessage, 'success');
}

</script>

<template>
  <dialog
    v-modal
    class="modal_backdrop confirmation_backdrop"
    :aria-label="formatting ? t.formatTitle : t.initializeTitle"
    @click.self="close"
    @cancel.prevent="close"
  >
    <section class="modal confirmation_modal surface_card">
      <h2>{{ formatting ? t.formatTitle : t.initializeTitle }}</h2>
      <p class="warning">{{ formatting ? t.formatWarning : t.initializeWarning }}</p>
      <p>
        <strong>{{ t.initializeDevice }}:</strong> /dev/{{ target }}
      </p>
      <div v-if="needsHttps" class="https_notice" data-testid="needs_https">
        <p>{{ t.encryptionNeedsHttps }}</p>
        <button
          type="button"
          class="secondary_button"
          data-testid="open_https"
          @click="openNasHttps"
        >
          {{ t.openHttps }}
        </button>
      </div>
      <template v-if="lockedNeedsKey">
        <p class="hint" data-testid="locked_volume_note">{{ t.lockedVolumeNote }}</p>
        <label v-if="secure"
          ><span>{{ t.unlockPassword }}</span
          ><input
            v-model="lockedKey"
            name="locked_key"
            type="password"
            autocomplete="off"
            :disabled="submitting"
            data-testid="locked_key"
        /></label>
      </template>
      <label
        ><span>{{ t.volumeLabel }}</span
        ><input
          v-model="label"
          name="label"
          maxlength="16"
          autocomplete="off"
          :disabled="submitting"
      /></label>
      <div v-if="available && internal && secure" class="erase_options">
        <NasSwitch
          v-model="encrypt"
          :label="t.encryptVolume"
          :disabled="submitting"
          testid="encrypt"
        />
        <template v-if="encrypt">
          <p class="hint" data-testid="encrypt_description">{{ t.encryptDescription }}</p>
          <label
            ><span>{{ t.setPassword }}</span
            ><input
              v-model="password"
              name="erase_password"
              type="password"
              autocomplete="new-password"
              :disabled="submitting"
              data-testid="erase_password"
          /></label>
          <label
            ><span>{{ t.repeatPassword }}</span
            ><input
              v-model="repeat"
              name="erase_repeat"
              type="password"
              autocomplete="new-password"
              :disabled="submitting"
              data-testid="erase_repeat"
          /></label>
          <NasSwitch
            v-model="automatic"
            :label="t.automaticUnlock"
            :disabled="submitting"
            testid="erase_automatic"
          />
          <p class="hint">{{ automatic ? t.automaticUnlockOn : t.automaticUnlockOff }}</p>
          <p v-if="automatic && systemExposed" class="hint" data-testid="automatic_exposed">
            {{ t.automaticExposed }}
          </p>
          <p class="hint">{{ t.encryptRecoveryHint }}</p>
        </template>
      </div>
      <label
        ><span
          >{{ t.confirmDevice }}: <strong>{{ target }}</strong></span
        ><input
          v-model="confirmation"
          name="confirmation"
          autocomplete="off"
          :disabled="submitting"
      /></label>
      <p v-if="operationError" class="operation_error" role="alert">{{ operationError }}</p>
      <div class="modal_actions">
        <button type="button" class="secondary_button" :disabled="submitting" @click="close">
          {{ t.cancel }}
        </button>
        <button type="button" class="danger_button" :disabled="!ready" @click="erase">
          {{ submitting ? t.initializing : t.initializeConfirm }}
        </button>
      </div>
    </section>
  </dialog>
</template>

<style scoped lang="scss">

.confirmation_modal {
  width: min(520px, 100%);
  padding: 24px;

  h2 {
    margin: 0 0 16px;
  }
}

.erase_options {
  display: grid;
  gap: 4px;
  margin: 8px 0;
  padding: 14px 16px;
  border: 1px solid var(--table-border);
  border-radius: 10px;
  background: var(--nas-sunken);

  .app_switch {
    margin: 4px 0;
  }

  .hint {
    margin: 0 0 6px;
    color: $text_soft;
    font-size: 12px;
  }

  label:not(.app_switch) {
    margin: 8px 0;
  }
}

.modal_actions {
  display: flex;
  justify-content: flex-end;
  gap: 10px;
  margin-top: 24px;
}

</style>
