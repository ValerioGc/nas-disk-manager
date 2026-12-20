<script setup lang="ts">

import { computed, ref, watch } from 'vue';
import { useDiskManager } from '@/composables/diskManagerContext';
import { MIN_PASSWORD } from '@/composables/useDiskEncryption';
import { notifyNasShell, openNasHttps } from '@/services/nasShell';
import type { Disk, DiskKeys } from '@/types';
import { saveFile } from '@/utils/saveFile';

const props = defineProps<{ disk: Disk }>();
const { t, working, cryptError, secure, crypt, systemExposed } = useDiskManager();
const unlockPassword = ref('');
const passwordCurrent = ref('');
const newPassword = ref('');
const repeated = ref('');
const automaticCurrent = ref('');
const recoveryCurrent = ref('');
const recoveryKey = ref('');
const uuid = computed(() => props.disk.uuid ?? '');
const locked = computed(() => props.disk.encryption === 'locked');
const keys = computed<DiskKeys>(
  () => props.disk.keys ?? { password: true, automatic: false, recovery: false, held: false },
);

/**
 * A key the person knows is asked before any key changes. Only a volume that opens with the
 * automatic key alone changes its keys with that one, since there is nothing else to ask.
 */
const needsCurrent = computed(
  () => keys.value.password || keys.value.recovery || !keys.value.automatic,
);
const known = (value: string) => value.length >= MIN_PASSWORD;
const keyOf = (value: string) => (needsCurrent.value ? value : undefined);

const passwordReady = computed(
  () =>
    secure &&
    (!needsCurrent.value || known(passwordCurrent.value)) &&
    known(newPassword.value) &&
    newPassword.value === repeated.value,
);
const automaticReady = computed(() => secure && known(automaticCurrent.value));
/** The automatic key goes only while another key still opens the volume. */
const automaticRemovable = computed(() => keys.value.password || keys.value.recovery);
const recoveryReady = computed(
  () => secure && (!needsCurrent.value || known(recoveryCurrent.value)),
);

const fields = [
  unlockPassword,
  passwordCurrent,
  newPassword,
  repeated,
  automaticCurrent,
  recoveryCurrent,
  recoveryKey,
];

watch(uuid, () => {
  for (const field of fields) {
    field.value = '';
  }
});

async function unlock() {
  if (!known(unlockPassword.value)) {
    return;
  }
  if (await crypt({ op: 'unlock', uuid: uuid.value, password: unlockPassword.value })) {
    unlockPassword.value = '';
    notifyNasShell(t.value.unlocked, t.value.unlockedMessage, 'success');
  }
}

async function unlockAutomatic() {
  if (await crypt({ op: 'unlock', uuid: uuid.value })) {
    notifyNasShell(t.value.unlocked, t.value.unlockedMessage, 'success');
  }
}

async function lock() {
  if (await crypt({ op: 'lock', uuid: uuid.value })) {
    notifyNasShell(t.value.locked, t.value.lockedMessage, 'success');
  }
}

async function enableAutomatic() {
  if (!automaticReady.value) {
    return;
  }
  const done = await crypt({
    op: 'automatic',
    uuid: uuid.value,
    enabled: true,
    password: automaticCurrent.value,
  });
  if (done) {
    automaticCurrent.value = '';
    notifyNasShell(t.value.automaticOnSaved, t.value.automaticOnMessage, 'success');
  }
}

async function disableAutomatic() {
  if (!automaticRemovable.value) {
    return;
  }
  if (await crypt({ op: 'automatic', uuid: uuid.value, enabled: false })) {
    notifyNasShell(t.value.automaticOffSaved, t.value.automaticOffMessage, 'success');
  }
}

async function savePassword() {
  if (!passwordReady.value) {
    return;
  }
  const done = await crypt({
    op: 'password',
    uuid: uuid.value,
    current: keyOf(passwordCurrent.value),
    password: newPassword.value,
  });
  if (done) {
    passwordCurrent.value = '';
    newPassword.value = '';
    repeated.value = '';
    notifyNasShell(t.value.passwordSaved, '', 'success');
  }
}

async function makeRecovery() {
  if (!recoveryReady.value) {
    return;
  }
  const result = await crypt({
    op: 'recovery',
    uuid: uuid.value,
    current: keyOf(recoveryCurrent.value),
  });
  const data = result?.data as { recovery?: unknown } | undefined;
  if (typeof data?.recovery === 'string') {
    recoveryCurrent.value = '';
    recoveryKey.value = data.recovery;
  }
}

function saveRecovery() {
  const text = `${t.value.recoveryFileIntro.replace('{name}', props.disk.name)}\n\n${recoveryKey.value}\n`;
  saveFile(`recovery-${uuid.value}.txt`, text, 'text/plain');
}

async function saveHeader() {
  const result = await crypt({ op: 'header', uuid: uuid.value });
  const data = result?.data as { header?: unknown } | undefined;
  if (typeof data?.header === 'string') {
    const bytes = Uint8Array.from(atob(data.header), (character) => character.codePointAt(0)!);
    saveFile(`header-${uuid.value}.img`, bytes, 'application/octet-stream');
  }
}

</script>

<template>
  <div class="action_section" data-testid="encryption_section">
    <div class="action_text">
      <h3>{{ t.encryption }}</h3>
      <p>{{ locked ? t.encryptionLocked : t.encryptionOpen }}</p>
    </div>
    <dl class="key_list" :aria-label="t.encryptionKeys">
      <div class="key_item" :class="{ key_item_on: keys.password }">
        <dt>{{ t.keyPassword }}</dt>
        <dd data-testid="key_password">{{ keys.password ? t.keySet : t.keyNotSet }}</dd>
      </div>
      <div class="key_item" :class="{ key_item_on: keys.recovery }">
        <dt>{{ t.keyRecovery }}</dt>
        <dd data-testid="key_recovery">{{ keys.recovery ? t.keySet : t.keyNotSet }}</dd>
      </div>
      <div class="key_item" :class="{ key_item_on: keys.automatic }">
        <dt>{{ t.keyAutomatic }}</dt>
        <dd data-testid="key_automatic">{{ keys.automatic ? t.keyOn : t.keyOff }}</dd>
      </div>
    </dl>
    <p v-if="!keys.password && !keys.recovery" class="warning" data-testid="no_spare_key">
      {{ t.noSpareKey }}
    </p>
    <div v-if="!secure" class="https_notice" data-testid="needs_https">
      <p>{{ t.encryptionNeedsHttps }}</p>
      <button type="button" class="secondary_button" data-testid="open_https" @click="openNasHttps">
        {{ t.openHttps }}
      </button>
    </div>

    <template v-if="locked">
      <form v-if="secure" class="key_block" @submit.prevent="unlock">
        <label class="field_label" for="unlock_password">{{ t.unlockPassword }}</label>
        <div class="inline_field">
          <input
            id="unlock_password"
            v-model="unlockPassword"
            name="unlock_password"
            type="password"
            autocomplete="off"
            :disabled="working"
            data-testid="unlock_password"
          />
          <button
            type="submit"
            class="primary_button"
            :disabled="working || !known(unlockPassword)"
          >
            {{ t.unlock }}
          </button>
        </div>
      </form>
      <div v-if="keys.automatic" class="key_block action_row">
        <p class="hint">{{ t.unlockAutomaticDescription }}</p>
        <button
          type="button"
          class="secondary_button"
          :disabled="working"
          data-testid="unlock_automatic"
          @click="unlockAutomatic"
        >
          {{ t.unlockAutomatic }}
        </button>
      </div>
    </template>

    <template v-else>
      <div class="key_block action_row">
        <div class="action_text">
          <h4>{{ t.lockTitle }}</h4>
          <p class="hint">{{ t.lockDescription }}</p>
        </div>
        <button
          type="button"
          class="secondary_button"
          :disabled="working"
          data-testid="lock_volume"
          @click="lock"
        >
          {{ t.lock }}
        </button>
      </div>

      <form
        v-if="secure"
        class="key_block"
        data-testid="password_form"
        @submit.prevent="savePassword"
      >
        <div class="action_text">
          <h4>{{ keys.password ? t.changePassword : t.definePassword }}</h4>
          <p class="hint">
            {{ keys.password ? t.changePasswordDescription : t.definePasswordDescription }}
          </p>
        </div>
        <div class="key_fields">
          <label v-if="needsCurrent" class="field_label"
            >{{ keys.password ? t.currentPassword : t.currentKey
            }}<input
              v-model="passwordCurrent"
              name="password_current"
              type="password"
              autocomplete="current-password"
              :disabled="working"
              data-testid="password_current"
          /></label>
          <label class="field_label"
            >{{ t.newPassword
            }}<input
              v-model="newPassword"
              name="new_password"
              type="password"
              autocomplete="new-password"
              :disabled="working"
              data-testid="new_password"
          /></label>
          <label class="field_label"
            >{{ t.repeatPassword
            }}<input
              v-model="repeated"
              name="repeated"
              type="password"
              autocomplete="new-password"
              :disabled="working"
              data-testid="repeat_password"
          /></label>
        </div>
        <div class="key_submit">
          <p
            v-if="repeated && newPassword !== repeated"
            class="hint warning"
            data-testid="passwords_differ"
          >
            {{ t.passwordsDiffer }}
          </p>
          <button
            type="submit"
            class="secondary_button"
            :disabled="!passwordReady || working"
            data-testid="save_password"
          >
            {{ keys.password ? t.changePassword : t.definePassword }}
          </button>
        </div>
      </form>

      <div class="key_block">
        <div v-if="keys.automatic" class="action_row">
          <div class="action_text">
            <h4>{{ t.automaticUnlock }}</h4>
            <p class="hint">{{ t.automaticUnlockOn }}</p>
          </div>
          <button
            type="button"
            class="secondary_button"
            :disabled="working || !automaticRemovable"
            data-testid="automatic_off"
            @click="disableAutomatic"
          >
            {{ t.automaticOff }}
          </button>
        </div>
        <template v-else>
          <div class="action_text">
            <h4>{{ t.automaticUnlock }}</h4>
            <p class="hint">{{ t.automaticUnlockOff }}</p>
          </div>
          <form v-if="secure" @submit.prevent="enableAutomatic">
            <label class="field_label" for="automatic_current">{{ t.currentKey }}</label>
            <div class="inline_field">
              <input
                id="automatic_current"
                v-model="automaticCurrent"
                name="automatic_current"
                type="password"
                autocomplete="off"
                :disabled="working"
                data-testid="automatic_current"
              />
              <button
                type="submit"
                class="secondary_button"
                :disabled="!automaticReady || working"
                data-testid="automatic_on"
              >
                {{ t.automaticOn }}
              </button>
            </div>
          </form>
        </template>
        <p v-if="keys.automatic && systemExposed" class="hint" data-testid="automatic_exposed">
          {{ t.automaticExposed }}
        </p>
        <p
          v-if="keys.automatic && !automaticRemovable"
          class="hint"
          data-testid="automatic_needs_key"
        >
          {{ t.automaticNeedsKey }}
        </p>
      </div>

      <div v-if="secure" class="key_block">
        <form :class="{ action_row: !needsCurrent }" @submit.prevent="makeRecovery">
          <div class="action_text">
            <h4>{{ t.recoveryKey }}</h4>
            <p class="hint">{{ t.recoveryDescription }}</p>
          </div>
          <template v-if="needsCurrent">
            <label class="field_label" for="recovery_current">{{ t.currentKey }}</label>
            <div class="inline_field">
              <input
                id="recovery_current"
                v-model="recoveryCurrent"
                name="recovery_current"
                type="password"
                autocomplete="off"
                :disabled="working"
                data-testid="recovery_current"
              />
              <button
                type="submit"
                class="secondary_button"
                :disabled="!recoveryReady || working"
                data-testid="make_recovery"
              >
                {{ keys.recovery ? t.replaceRecovery : t.makeRecovery }}
              </button>
            </div>
          </template>
          <button
            v-else
            type="submit"
            class="secondary_button"
            :disabled="!recoveryReady || working"
            data-testid="make_recovery"
          >
            {{ keys.recovery ? t.replaceRecovery : t.makeRecovery }}
          </button>
        </form>
        <div v-if="recoveryKey" class="recovery_key" data-testid="recovery_key">
          <p class="warning">{{ t.recoveryShownOnce }}</p>
          <output>{{ recoveryKey }}</output>
          <button type="button" class="secondary_button" @click="saveRecovery">
            {{ t.saveRecovery }}
          </button>
        </div>
      </div>

      <div v-if="secure" class="key_block action_row">
        <div class="action_text">
          <h4>{{ t.headerBackup }}</h4>
          <p class="hint">{{ t.headerDescription }}</p>
        </div>
        <button
          type="button"
          class="secondary_button"
          :disabled="working"
          data-testid="save_header"
          @click="saveHeader"
        >
          {{ t.saveHeader }}
        </button>
      </div>
    </template>

    <p v-if="cryptError" class="operation_error" role="alert">{{ cryptError }}</p>
  </div>
</template>

<style scoped lang="scss">

.key_list {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(min(150px, 100%), 1fr));
  gap: 8px;
  margin: 14px 0 0;
}

.key_item {
  display: grid;
  gap: 2px;
  padding: 10px 12px;
  border: 1px solid var(--table-border);
  border-radius: 8px;

  dt {
    color: $text_soft;
    font-size: 12px;
    font-weight: 650;
  }

  dd {
    margin: 0;
    font-weight: 650;
  }
}

.key_item_on dd {
  color: var(--accent);
}

.key_block {
  margin-top: 16px;
  padding: 14px 16px;
  border: 1px solid var(--table-border);
  border-radius: 10px;
  background: var(--nas-sunken);

  .hint {
    margin: 0;
  }
}

.key_fields {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(min(200px, 100%), 1fr));
  gap: 0 12px;
}

.key_submit {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: flex-end;
  gap: 8px 16px;
  margin-top: 14px;

  .hint {
    flex: 1;
  }
}

.recovery_key {
  margin-top: 14px;

  output {
    display: block;
    margin: 8px 0 12px;
    font-family: monospace;
    font-size: 14px;
    overflow-wrap: anywhere;
  }
}

</style>
