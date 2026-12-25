export type CloudProvider = 'google-drive';

export interface CloudDisk {
  id: string;
  name: string;
  provider: CloudProvider;
  /** False once the account no longer lets the NAS in. */
  connected: boolean;
  /** Longest upload speed in KiB a second. */
  uploadLimit?: number | null;
}

/** An authorization under way, with the code to type on the page of the service. */
export interface CloudPending {
  id?: string | null;
  name: string;
  code: string;
  address: string;
  expiresAt: number;
  error?: string | null;
}

export interface CloudDisks {
  /** Whether this NAS connects cloud disks at all. */
  available: boolean;
  disks: CloudDisk[];
  pending?: CloudPending | null;
}

export interface CloudUsage {
  account: string;
  used: number;
  /** Missing for an account without a limit. */
  total?: number | null;
}

export type CloudRequest =
  | {
      op: 'cloudConnect';
      name: string;
      provider: CloudProvider;
      clientId: string;
      clientSecret: string;
    }
  | { op: 'cloudReconnect'; id: string; clientId?: string; clientSecret?: string }
  | { op: 'cloudCancel' }
  | { op: 'cloudChange'; id: string; name: string; uploadLimit?: number }
  | { op: 'cloudForget'; id: string; trashFiles: boolean };
