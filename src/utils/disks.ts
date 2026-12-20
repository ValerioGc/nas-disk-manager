import type { Translations } from '@/i18n';
import type { Disk, DiskKind } from '@/types';
import cloud from '@/assets/icons/cloud.svg?url';
import external from '@/assets/icons/external.svg?url';
import local from '@/assets/icons/local.svg?url';
import network from '@/assets/icons/network.svg?url';

export const DISK_KINDS: readonly DiskKind[] = ['local', 'external', 'network', 'cloud'];

export const KIND_ICONS: Record<DiskKind, string> = { local, external, network, cloud };

export function physicalDisk(disk: Disk): string {
  return disk.parent ?? disk.id;
}

/** The top of the chain of parents of an entry. */
export function wholeDiskOf(disk: Disk, disks: readonly Disk[]): string {
  let current = disk;
  for (let depth = 0; current.parent && depth < 8; depth += 1) {
    const parent = disks.find((entry) => entry.id === current.parent);
    if (!parent) {
      return current.parent;
    }
    current = parent;
  }
  return current.id;
}

/** A partition counts as the disk it is on. */
export function countDisks(disks: readonly Disk[]): number {
  return new Set(disks.map(physicalDisk)).size;
}

export function mountStatus(disk: Disk, t: Translations): string {
  if (disk.encryption === 'locked') {
    return t.lockedStatus;
  }
  return disk.mount ? t.active : t.unmounted;
}

/** The filesystems the discovery of the NAS mounts on its own. */
const MOUNTABLE = new Set([
  'ext2',
  'ext3',
  'ext4',
  'xfs',
  'btrfs',
  'vfat',
  'exfat',
  'ntfs',
  'ntfs3',
]);

/** A data volume the NAS can mount but that is not mounted now. */
export function mountable(disk: Disk): boolean {
  return (
    (disk.kind === 'local' || disk.kind === 'external') &&
    !disk.mount &&
    !disk.system_disk &&
    !disk.read_only &&
    Boolean(disk.uuid) &&
    MOUNTABLE.has(disk.filesystem ?? '')
  );
}

/** An encrypted container, or the volume opened from one. */
export function encrypted(disk: Disk, disks: readonly Disk[]): boolean {
  return (
    Boolean(disk.encryption) ||
    disks.some((entry) => entry.id === disk.parent && Boolean(entry.encryption))
  );
}

const VIRTUAL_MODELS = /vbox|qemu|vmware|virtual|virtio|hyper-v|xen|parallels/i;

/** Whether a model name belongs to a disk a virtual machine emulates. */
export function virtualModel(model: string | null | undefined): boolean {
  return VIRTUAL_MODELS.test(model ?? '');
}
