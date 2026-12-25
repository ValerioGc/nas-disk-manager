import { onBeforeUnmount, onMounted, ref, type ComputedRef } from 'vue';
import type { Translations } from '@/i18n';
import type { CloudDisks, CloudRequest, CloudUsage } from '@/types';
import { askNasCloudDisk, readNasCloudDisks, readNasCloudUsage } from '@/services/nasShell';

/** How often the page looks whether the code was typed. */
const POLL_MS = 3000;

function isCloudDisks(value: unknown): value is CloudDisks {
  return (
    !!value &&
    typeof value === 'object' &&
    typeof (value as CloudDisks).available === 'boolean' &&
    Array.isArray((value as CloudDisks).disks)
  );
}

function isUsage(value: unknown): value is CloudUsage {
  return !!value && typeof value === 'object' && typeof (value as CloudUsage).used === 'number';
}

export function useCloudDisks(t: ComputedRef<Translations>) {
  const state = ref<CloudDisks>({ available: false, disks: [], pending: null });
  const usage = ref<Record<string, CloudUsage>>({});
  const working = ref(false);
  const cloudError = ref('');
  let timer: ReturnType<typeof setTimeout> | undefined;
  let left = false;

  /** The message of a code of the launcher. */
  function reason(code?: string | null): string {
    const errors: Record<string, string> = t.value.cloudErrors;
    return (code && errors[code]) || t.value.cloudFailed;
  }

  async function readUsage(known: CloudDisks) {
    await Promise.all(
      known.disks
        .filter((disk) => disk.connected)
        .map(async ({ id }) => {
          const result = await readNasCloudUsage(id);
          if (result.success && isUsage(result.data)) {
            usage.value[id] = result.data;
          }
        }),
    );
  }

  function show(data: unknown) {
    if (!isCloudDisks(data) || left) {
      return;
    }
    const known = state.value.disks.filter((disk) => disk.connected).length;
    state.value = data;
    clearTimeout(timer);
    if (data.pending && !data.pending.error) {
      timer = setTimeout(loadCloud, POLL_MS);
    }
    if (data.disks.filter((disk) => disk.connected).length !== known) {
      void readUsage(data);
    }
  }

  async function loadCloud() {
    const result = await readNasCloudDisks();
    if (result.success) {
      show(result.data);
    } else if (state.value.pending) {
      timer = setTimeout(loadCloud, POLL_MS);
    }
  }

  async function cloud(request: CloudRequest): Promise<boolean> {
    working.value = true;
    cloudError.value = '';
    const result = await askNasCloudDisk(request);
    working.value = false;
    if (!result.success) {
      cloudError.value = reason(result.error);
      return false;
    }
    show(result.data);
    return true;
  }

  onMounted(loadCloud);
  onBeforeUnmount(() => {
    left = true;
    clearTimeout(timer);
  });
  return { state, usage, working, cloudError, cloud, reason };
}
