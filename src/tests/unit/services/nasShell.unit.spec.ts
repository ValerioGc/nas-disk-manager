import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import {
  ejectNasDisk,
  initializeNasDisk,
  lockNasDisk,
  mountNasDisk,
  notifyNasShell,
  openNasHttps,
  readNasDiskLocks,
  askNasCloudDisk,
  askNasDiskCrypt,
  readNasCloudDisks,
  readNasCloudUsage,
  readNasDiskEncryption,
  readNasDisks,
  readNasDiskSmart,
  renameNasDisk,
} from '@/services/nasShell';

let originalParent: PropertyDescriptor | undefined;
let parent: { postMessage: ReturnType<typeof vi.fn> };

function arrive(data: unknown, origin = window.location.origin, source: unknown = parent) {
  const event = new MessageEvent('message', { data, origin });
  Object.defineProperty(event, 'source', { value: source });
  window.dispatchEvent(event);
}

beforeEach(() => {
  originalParent = Object.getOwnPropertyDescriptor(window, 'parent');
  parent = { postMessage: vi.fn() };
  Object.defineProperty(window, 'parent', { configurable: true, value: parent });
});

afterEach(() => {
  if (originalParent) {
    Object.defineProperty(window, 'parent', originalParent);
  }
  vi.restoreAllMocks();
});

it('notifies the launcher in its own words', () => {
  notifyNasShell('Disk ejected', 'Data can be removed', 'success');
  expect(parent.postMessage).toHaveBeenCalledWith(
    {
      nas: 1,
      type: 'notify',
      title: 'Disk ejected',
      message: 'Data can be removed',
      tone: 'success',
    },
    window.location.origin,
  );
});

it('resolves disk initialization only after the matching trusted reply', async () => {
  const result = initializeNasDisk('sdb', 'Data-1', 'wwn/S1/1024');
  const request = parent.postMessage.mock.calls[0][0];
  expect(request).toEqual({
    nas: 1,
    type: 'initialize-disk',
    requestId: expect.any(String),
    device: 'sdb',
    label: 'Data-1',
    identity: 'wwn/S1/1024',
  });
  arrive(
    {
      nas: 1,
      type: 'initialize-disk-result',
      requestId: request.requestId,
      success: true,
      taskId: 'initialize-storage',
    },
    'https://other.example',
  );
  arrive({
    nas: 1,
    type: 'initialize-disk-result',
    requestId: request.requestId,
    success: true,
    taskId: 'initialize-storage',
  });
  await expect(result).resolves.toEqual({
    success: true,
    taskId: 'initialize-storage',
    error: undefined,
  });
});

it('resolves a disk rename only after the matching trusted reply', async () => {
  const result = renameNasDisk('sdb1', 'Archive');
  const request = parent.postMessage.mock.calls[0][0];
  expect(request).toEqual({
    nas: 1,
    type: 'rename-disk',
    requestId: expect.any(String),
    device: 'sdb1',
    label: 'Archive',
  });
  arrive({
    nas: 1,
    type: 'rename-disk-result',
    requestId: request.requestId,
    success: true,
  });
  await expect(result).resolves.toEqual({ success: true, error: undefined });
});

it('returns S.M.A.R.T. data from the matching trusted reply', async () => {
  const result = readNasDiskSmart('sdb');
  const request = parent.postMessage.mock.calls[0][0];
  expect(request).toEqual({
    nas: 1,
    type: 'smart-disk',
    requestId: expect.any(String),
    device: 'sdb',
  });
  arrive({
    nas: 1,
    type: 'smart-disk-result',
    requestId: request.requestId,
    success: true,
    data: { smart_status: { passed: true } },
  });
  await expect(result).resolves.toEqual({
    success: true,
    data: { smart_status: { passed: true } },
    error: undefined,
  });
});

it('asks the shell for the disks of one kind', async () => {
  const result = readNasDisks('external');
  const request = parent.postMessage.mock.calls[0][0];
  expect(request).toEqual({
    nas: 1,
    type: 'disk-inventory',
    requestId: expect.any(String),
    kind: 'external',
  });
  arrive({
    nas: 1,
    type: 'disk-inventory-result',
    requestId: request.requestId,
    success: true,
    data: [],
  });
  await expect(result).resolves.toMatchObject({ success: true, data: [] });
});

it('asks the shell whether encryption is on and for a request of encryption', () => {
  void readNasDiskEncryption();
  void askNasDiskCrypt({ op: 'lock', uuid: 'luks-1' });
  void askNasDiskCrypt({
    op: 'format',
    device: 'sdb',
    identity: 'x/y/1',
    label: 'Data',
    encrypt: false,
    automatic: false,
  });
  const [state, lock, format] = parent.postMessage.mock.calls.map(([message]) => message);

  expect(state).toEqual({ nas: 1, type: 'disk-encryption', requestId: expect.any(String) });
  expect(lock).toEqual({
    nas: 1,
    type: 'disk-crypt',
    requestId: expect.any(String),
    request: { op: 'lock', uuid: 'luks-1' },
  });
  expect(format.request.op).toBe('format');
});

it('asks the shell to eject a disk and to read and change the marks', async () => {
  const ejected = ejectNasDisk('sdb1');
  const locks = readNasDiskLocks();
  const locked = lockNasDisk('ab12-cd34', true);
  const [eject, read, lock] = parent.postMessage.mock.calls.map(([message]) => message);
  expect(eject).toEqual({
    nas: 1,
    type: 'eject-disk',
    requestId: expect.any(String),
    device: 'sdb1',
  });
  expect(read).toEqual({ nas: 1, type: 'disk-locks', requestId: expect.any(String) });
  expect(lock).toEqual({
    nas: 1,
    type: 'lock-disk',
    requestId: expect.any(String),
    uuid: 'ab12-cd34',
    locked: true,
  });

  arrive({
    nas: 1,
    type: 'eject-disk-result',
    requestId: eject.requestId,
    success: false,
    error: 'busy',
  });
  arrive({ nas: 1, type: 'disk-locks-result', requestId: read.requestId, success: true, data: [] });
  arrive({
    nas: 1,
    type: 'lock-disk-result',
    requestId: lock.requestId,
    success: true,
    data: ['ab12-cd34'],
  });

  await expect(ejected).resolves.toEqual({ success: false, error: 'busy', data: undefined });
  await expect(locks).resolves.toEqual({ success: true, data: [], error: undefined });
  await expect(locked).resolves.toEqual({ success: true, data: ['ab12-cd34'], error: undefined });
});

it('asks the shell to mount a volume and to open the NAS over HTTPS', async () => {
  const mounted = mountNasDisk('sdc1');
  openNasHttps();
  const [mount, https] = parent.postMessage.mock.calls.map(([message]) => message);
  expect(mount).toEqual({
    nas: 1,
    type: 'mount-disk',
    requestId: expect.any(String),
    device: 'sdc1',
  });
  expect(https).toEqual({ nas: 1, type: 'open-https' });

  arrive({ nas: 1, type: 'mount-disk-result', requestId: mount.requestId, success: true });
  await expect(mounted).resolves.toEqual({ success: true, data: undefined, error: undefined });
});

it('answers the disk requests by itself outside the launcher, or when it does not answer', async () => {
  vi.useFakeTimers();
  const late = readNasDiskLocks();
  await vi.advanceTimersByTimeAsync(10_000);
  await expect(late).resolves.toEqual({ success: false, error: 'Launcher unavailable' });
  vi.useRealTimers();

  Object.defineProperty(window, 'parent', { configurable: true, value: window });
  await expect(ejectNasDisk('sdb')).resolves.toEqual({
    success: false,
    error: 'Launcher unavailable',
  });
});

it('asks about the cloud disks in their own messages', () => {
  void readNasCloudDisks();
  void readNasCloudUsage('c-0123456789ab');
  void askNasCloudDisk({ op: 'cloudCancel' });
  expect(parent.postMessage.mock.calls.map(([message]) => message)).toEqual([
    expect.objectContaining({ type: 'cloud-disks' }),
    expect.objectContaining({ type: 'cloud-usage', id: 'c-0123456789ab' }),
    expect.objectContaining({ type: 'cloud-disk', request: { op: 'cloudCancel' } }),
  ]);
});
