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
  /** The account let the NAS in, and the new disk waits for the name of its folder. */
  authorized?: boolean;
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

/** The client the owner registered on the service. */
export interface CloudClient {
  clientId: string;
  clientSecret: string;
}

export type CloudRequest =
  | {
      op: 'cloudConnect';
      provider: CloudProvider;
      clientId: string;
      clientSecret: string;
    }
  | { op: 'cloudFolder'; name: string }
  | { op: 'cloudReconnect'; id: string; clientId?: string; clientSecret?: string }
  | { op: 'cloudCancel' }
  | { op: 'cloudChange'; id: string; name: string; uploadLimit?: number }
  | { op: 'cloudForget'; id: string; trashFiles: boolean };
