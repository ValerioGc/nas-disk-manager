import { afterEach, beforeEach, describe, expect, it, vi, type MockInstance } from 'vitest';
import { flushPromises, mount, type VueWrapper } from '@vue/test-utils';
import App from '@/App.vue';
import { messages } from '@/i18n';
import * as shell from '@/services/nasShell';
import type { CloudDisks } from '@/types';
import cloudIcon from '@/assets/icons/cloud.svg?url';

const t = messages.en;
const drive = {
  id: 'c-0123456789ab',
  name: 'Drive',
  provider: 'google-drive',
  connected: true,
  uploadLimit: 1536,
} as const;
const pending = {
  id: null,
  name: '',
  code: 'ABCD-EFGH',
  address: 'https://www.google.com/device',
  expiresAt: 0,
  authorized: false,
  error: null,
};

let wrapper: VueWrapper;
let list: MockInstance<typeof shell.readNasCloudDisks>;
let usage: MockInstance<typeof shell.readNasCloudUsage>;
let ask: MockInstance<typeof shell.askNasCloudDisk>;

const answer = (data: CloudDisks) => ({ success: true, data });
const field = (id: string) => wrapper.get(`[data-testid="${id}"]`);
const shown = (id: string) => wrapper.find(`[data-testid="${id}"]`).exists();

async function open(listing: CloudDisks, locale = 'en') {
  list.mockResolvedValue(answer(listing));
  window.history.replaceState({}, '', `/?lang=${locale}&kind=cloud`);
  wrapper = mount(App);
  await flushPromises();
}

async function fillCredentials() {
  await field('cloud_client_id').setValue(' id.apps.googleusercontent.com ');
  await field('cloud_client_secret').setValue('client-secret');
  await field('cloud_form').trigger('submit');
  await flushPromises();
}

beforeEach(() => {
  vi.spyOn(shell, 'readNasDiskEncryption').mockResolvedValue({ success: true, data: false });
  vi.spyOn(shell, 'notifyNasShell').mockImplementation(() => {});
  list = vi.spyOn(shell, 'readNasCloudDisks');
  usage = vi.spyOn(shell, 'readNasCloudUsage').mockResolvedValue({
    success: true,
    data: { account: 'nas@example.com', used: 1024 ** 3, total: 15 * 1024 ** 3 },
  });
  ask = vi
    .spyOn(shell, 'askNasCloudDisk')
    .mockResolvedValue(answer({ available: true, disks: [drive], pending: null }));
});

afterEach(() => {
  wrapper?.unmount();
  window.history.replaceState({}, '', '/');
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('the cloud disks', () => {
  it.each(['en', 'it'] as const)('introduce themselves in %s', async (locale) => {
    await open({ available: true, disks: [] }, locale);

    const intro = field('cloud_intro');
    expect(wrapper.get('h1').text()).toBe(messages[locale].kinds.cloud);
    expect(intro.attributes('aria-label')).toBe(messages[locale].kinds.cloud);
    expect(intro.text()).toContain(messages[locale].cloudIntro);
    expect(field('cloud_empty').text()).toBe(messages[locale].cloudEmpty);
    expect(field('cloud_add').text()).toBe(messages[locale].cloudAdd);
    expect(intro.get('.section_icon').attributes('style')).toContain(cloudIcon);
  });

  it('offer nothing while the NAS does not connect them', async () => {
    await open({ available: false, disks: [] });

    expect(field('cloud_unavailable').text()).toBe(t.cloudUnavailable);
    expect(shown('cloud_add')).toBe(false);
  });

  it('connect in steps, from the credentials to the folder', async () => {
    vi.useFakeTimers();
    await open({ available: true, disks: [] });
    await field('cloud_add').trigger('click');
    expect(field('cloud_guide').findAll('li')).toHaveLength(t.cloudGuide.length);
    expect(field('cloud_save').attributes('disabled')).toBeDefined();

    ask.mockResolvedValueOnce(answer({ available: true, disks: [], pending }));
    expect(field('cloud_step_credentials').attributes('aria-current')).toBe('step');
    expect(shown('cloud_name')).toBe(false);
    await fillCredentials();
    expect(ask).toHaveBeenCalledWith({
      op: 'cloudConnect',
      provider: 'google-drive',
      clientId: 'id.apps.googleusercontent.com',
      clientSecret: 'client-secret',
    });
    expect(shown('cloud_form')).toBe(false);
    expect(field('cloud_code').text()).toBe('ABCD-EFGH');
    expect(field('cloud_page').attributes('href')).toBe(pending.address);

    list.mockResolvedValueOnce({ success: false, error: 'Launcher unavailable' });
    await vi.advanceTimersByTimeAsync(3000);
    expect(shown('cloud_pending')).toBe(true);
    const authorized = { ...pending, authorized: true };
    list.mockResolvedValue(answer({ available: true, disks: [], pending: authorized }));
    await vi.advanceTimersByTimeAsync(3000);
    expect(shown('cloud_pending')).toBe(false);
    expect(field('cloud_step_folder').attributes('aria-current')).toBe('step');
    expect(field('cloud_create').attributes('disabled')).toBeDefined();

    await field('cloud_name').setValue(' Drive ');
    ask.mockResolvedValueOnce({ success: false, error: 'cloud_name_taken' });
    await field('cloud_folder').trigger('submit');
    await flushPromises();
    expect(ask).toHaveBeenLastCalledWith({ op: 'cloudFolder', name: 'Drive' });
    expect(field('cloud_dialog').get('[role="alert"]').text()).toBe(t.cloudErrors.cloud_name_taken);
    expect((field('cloud_name').element as HTMLInputElement).value).toBe(' Drive ');
    await field('cloud_folder').trigger('submit');
    await flushPromises();
    expect(shown('cloud_dialog')).toBe(false);
    expect(field(`cloud_${drive.id}`).text()).toContain('nas@example.com · 1.0 GB used of 15.0 GB');

    const reads = list.mock.calls.length;
    await vi.advanceTimersByTimeAsync(30_000);
    expect(list).toHaveBeenCalledTimes(reads);
  });

  it('say why an authorization stopped and never link an unsafe address', async () => {
    await open({
      available: true,
      disks: [],
      pending: { ...pending, address: 'javascript:alert(1)', error: 'cloud_denied' },
    });
    expect(field('cloud_pending').get('[role="alert"]').text()).toBe(t.cloudErrors.cloud_denied);
    expect(shown('cloud_page')).toBe(false);

    ask.mockResolvedValueOnce(answer({ available: true, disks: [], pending: null }));
    await field('cloud_cancel').trigger('click');
    await flushPromises();
    expect(ask).toHaveBeenCalledWith({ op: 'cloudCancel' });
    expect(shown('cloud_empty')).toBe(true);
  });

  it('go back to the credentials as they were after a refusal', async () => {
    await open({ available: true, disks: [] });
    await field('cloud_add').trigger('click');
    const refused = { ...pending, error: 'cloud_expired' };
    ask.mockResolvedValueOnce(answer({ available: true, disks: [], pending: refused }));
    await fillCredentials();
    expect(field('cloud_pending').text()).toContain(t.cloudErrors.cloud_expired);

    ask.mockResolvedValueOnce(answer({ available: true, disks: [], pending: null }));
    await field('cloud_back').trigger('click');
    await flushPromises();
    expect(ask).toHaveBeenLastCalledWith({ op: 'cloudCancel' });
    expect((field('cloud_client_secret').element as HTMLInputElement).value).toBe('client-secret');

    const asked = ask.mock.calls.length;
    await field('cloud_dialog').trigger('cancel');
    expect(shown('cloud_dialog')).toBe(false);
    expect(ask).toHaveBeenCalledTimes(asked);
  });

  it('take the credentials only over HTTPS', async () => {
    vi.stubGlobal('location', {
      protocol: 'http:',
      hostname: 'nas.local',
      origin: 'http://nas.local',
      href: 'http://nas.local/?lang=en&kind=cloud',
      search: '?lang=en&kind=cloud',
    });
    const https = vi.spyOn(shell, 'openNasHttps').mockImplementation(() => {});
    await open({ available: true, disks: [] });
    await field('cloud_add').trigger('click');

    expect(field('cloud_client_secret').attributes('disabled')).toBeDefined();
    await field('cloud_needs_https').get('button').trigger('click');
    expect(https).toHaveBeenCalled();
  });

  it('change the name and the speed limit', async () => {
    await open({ available: true, disks: [drive] });
    await field('cloud_edit').trigger('click');
    expect((field('cloud_limit').element as HTMLInputElement).value).toBe('1.5');
    await field('cloud_disk_name').setValue('Backup');
    await field('cloud_limit').setValue('2');
    await field('cloud_change').trigger('submit');
    await flushPromises();
    expect(ask).toHaveBeenLastCalledWith({
      op: 'cloudChange',
      id: drive.id,
      name: 'Backup',
      uploadLimit: 2048,
    });
    expect(shell.notifyNasShell).toHaveBeenCalledWith(t.cloudSaved, '', 'success');

    await field('cloud_edit').trigger('click');
    await field('cloud_limit').setValue('');
    await field('cloud_change').trigger('submit');
    await flushPromises();
    expect(ask).toHaveBeenLastCalledWith({
      op: 'cloudChange',
      id: drive.id,
      name: 'Drive',
      uploadLimit: undefined,
    });
  });

  it('connect again a disk the service refuses, with the same or other credentials', async () => {
    await open({ available: true, disks: [{ ...drive, connected: false }] });
    const row = field(`cloud_${drive.id}`);
    expect(row.text()).toContain(t.cloudLostStatus);
    expect(row.text()).toContain('Google Drive');
    expect(usage).not.toHaveBeenCalled();

    ask.mockResolvedValueOnce({ success: false, error: 'cloud_client' });
    await field('cloud_reconnect').trigger('click');
    await flushPromises();
    expect(ask).toHaveBeenLastCalledWith({ op: 'cloudReconnect', id: drive.id });
    expect(wrapper.get('[role="alert"]').text()).toBe(t.cloudErrors.cloud_client);

    await field('cloud_new_client').trigger('click');
    expect(shown('cloud_name')).toBe(false);
    await fillCredentials();
    expect(ask).toHaveBeenLastCalledWith({
      op: 'cloudReconnect',
      id: drive.id,
      clientId: 'id.apps.googleusercontent.com',
      clientSecret: 'client-secret',
    });
    expect(shown('cloud_form')).toBe(false);
  });

  it('are removed with or without their files', async () => {
    usage.mockResolvedValue({ success: true, data: { account: 'a@example.com', used: 0 } });
    await open({ available: true, disks: [drive] });
    expect(field(`cloud_${drive.id}`).text()).toContain('a@example.com · 0 B used');
    await field('cloud_forget').trigger('click');
    expect(field('cloud_forget_confirm').text()).toContain('Remove Drive?');

    ask.mockResolvedValueOnce({ success: false, error: 'unexpected' });
    await field('cloud_forget_trash').trigger('click');
    await flushPromises();
    expect(ask).toHaveBeenLastCalledWith({ op: 'cloudForget', id: drive.id, trashFiles: true });
    expect(wrapper.get('[role="alert"]').text()).toBe(t.cloudFailed);

    ask.mockResolvedValueOnce(answer({ available: true, disks: [], pending: null }));
    await field('cloud_forget_keep').trigger('click');
    await flushPromises();
    expect(ask).toHaveBeenLastCalledWith({ op: 'cloudForget', id: drive.id, trashFiles: false });
    expect(shown('cloud_forget_confirm')).toBe(false);
  });
});
