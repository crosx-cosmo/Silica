'use client';

import * as React from 'react';
import {
  collection,
  deleteDoc,
  doc,
  getDocs,
} from 'firebase/firestore';
import {
  Laptop,
  ShieldCheck,
  Trash2,
  Loader2,
  RefreshCw,
} from 'lucide-react';
import { db } from '@/lib/firebase/client';
import { getLocalDeviceId } from '@/lib/crypto/e2ee-service';
import { toast } from 'sonner';

interface LinkedDeviceRow {
  deviceId: string;
  algorithm: string;
  thumbprint: string;
  updatedAtLabel: string;
  isCurrentDevice: boolean;
}

interface LinkedDevicesCardProps {
  userId?: string | null;
}

export function LinkedDevicesCard({ userId }: LinkedDevicesCardProps) {
  const [devices, setDevices] = React.useState<LinkedDeviceRow[]>([]);
  const [isLoading, setIsLoading] = React.useState(false);
  const [revokingId, setRevokingId] = React.useState<string | null>(null);

  const loadDevices = React.useCallback(async () => {
    if (!userId) return;
    setIsLoading(true);
    try {
      const localId = getLocalDeviceId();
      const snap = await getDocs(collection(db, 'publicProfiles', userId, 'devices'));
      const list: LinkedDeviceRow[] = [];
      snap.forEach((d) => {
        const data = d.data() as Record<string, unknown>;
        const rawUpdated = data.updatedAt as { toDate?: () => Date } | undefined;
        let updatedLabel = 'Active key';
        if (rawUpdated && typeof rawUpdated.toDate === 'function') {
          updatedLabel = rawUpdated.toDate().toLocaleDateString([], {
            month: 'short',
            day: 'numeric',
            hour: '2-digit',
            minute: '2-digit',
          });
        }
        list.push({
          deviceId: String(data.deviceId || d.id),
          algorithm: String(data.algorithm || 'ECDH-P256'),
          thumbprint:
            typeof data.thumbprint === 'string' && data.thumbprint
              ? data.thumbprint
              : 'verified-key',
          updatedAtLabel: updatedLabel,
          isCurrentDevice: String(data.deviceId || d.id) === localId,
        });
      });
      list.sort((a, b) => Number(b.isCurrentDevice) - Number(a.isCurrentDevice));
      setDevices(list);
    } catch {
      toast.error('Could not load linked devices.');
    } finally {
      setIsLoading(false);
    }
  }, [userId]);

  React.useEffect(() => {
    if (!userId) return;
    let cancelled = false;
    const localId = getLocalDeviceId();
    getDocs(collection(db, 'publicProfiles', userId, 'devices'))
      .then((snap) => {
        if (cancelled) return;
        const list: LinkedDeviceRow[] = [];
        snap.forEach((d) => {
          const data = d.data() as Record<string, unknown>;
          const rawUpdated = data.updatedAt as { toDate?: () => Date } | undefined;
          let updatedLabel = 'Active key';
          if (rawUpdated && typeof rawUpdated.toDate === 'function') {
            updatedLabel = rawUpdated.toDate().toLocaleDateString([], {
              month: 'short',
              day: 'numeric',
              hour: '2-digit',
              minute: '2-digit',
            });
          }
          list.push({
            deviceId: String(data.deviceId || d.id),
            algorithm: String(data.algorithm || 'ECDH-P256'),
            thumbprint:
              typeof data.thumbprint === 'string' && data.thumbprint
                ? data.thumbprint
                : 'verified-key',
            updatedAtLabel: updatedLabel,
            isCurrentDevice: String(data.deviceId || d.id) === localId,
          });
        });
        list.sort((a, b) => Number(b.isCurrentDevice) - Number(a.isCurrentDevice));
        setDevices(list);
      })
      .catch(() => {
        if (!cancelled) toast.error('Could not load linked devices.');
      });
    return () => {
      cancelled = true;
    };
  }, [userId]);

  const handleRevokeDevice = async (device: LinkedDeviceRow) => {
    if (!userId || revokingId) return;
    setRevokingId(device.deviceId);
    try {
      await deleteDoc(doc(db, 'publicProfiles', userId, 'devices', device.deviceId));
      setDevices((prev) => prev.filter((item) => item.deviceId !== device.deviceId));
      toast.success(
        device.isCurrentDevice
          ? 'This device encryption key was revoked. Re-verify to register a fresh key.'
          : 'Linked device remotely removed & revoked.'
      );
    } catch {
      toast.error('Failed to revoke device key.');
    } finally {
      setRevokingId(null);
    }
  };

  if (!userId) return null;

  return (
    <div className="rounded-xl border border-zinc-200/80 bg-zinc-50/60 p-3 dark:border-zinc-800/80 dark:bg-zinc-900/40 space-y-2.5 text-left">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 min-w-0">
          <Laptop className="h-3.5 w-3.5 text-violet-600 dark:text-[#D9F99D] shrink-0" />
          <span className="text-xs font-semibold text-zinc-900 dark:text-zinc-100 truncate">
            Linked Devices ({devices.length})
          </span>
        </div>
        <button
          type="button"
          onClick={() => void loadDevices()}
          disabled={isLoading}
          className="inline-flex h-6 w-6 items-center justify-center rounded-lg text-zinc-500 hover:bg-zinc-200/70 dark:text-zinc-400 dark:hover:bg-zinc-800 cursor-pointer"
          title="Refresh linked devices"
          aria-label="Refresh linked devices"
        >
          <RefreshCw className={`h-3 w-3 ${isLoading ? 'animate-spin' : ''}`} />
        </button>
      </div>

      <p className="text-[0.65rem] text-zinc-500 dark:text-zinc-400 leading-snug">
        Manage browsers holding your E2EE key. Revoking a device stops it from receiving future wrapped chat keys.
      </p>

      {isLoading && devices.length === 0 ? (
        <div className="flex items-center justify-center gap-2 py-3 text-[0.7rem] text-zinc-500">
          <Loader2 className="h-3.5 w-3.5 animate-spin" />
          <span>Loading devices…</span>
        </div>
      ) : devices.length === 0 ? (
        <p className="py-2 text-center text-[0.6875rem] text-zinc-500">
          No active linked device keys found.
        </p>
      ) : (
        <div className="space-y-1.5 max-h-40 overflow-y-auto pr-0.5">
          {devices.map((dev) => (
            <div
              key={dev.deviceId}
              className="flex items-center justify-between gap-2 rounded-lg border border-zinc-200/80 bg-white px-2.5 py-2 dark:border-zinc-800 dark:bg-zinc-950/70"
            >
              <div className="min-w-0">
                <div className="flex items-center gap-1.5">
                  <ShieldCheck className="h-3 w-3 text-emerald-500 shrink-0" />
                  <span className="truncate font-mono text-[0.68rem] font-semibold text-zinc-900 dark:text-zinc-100">
                    {dev.deviceId.slice(0, 14)}…
                  </span>
                  {dev.isCurrentDevice && (
                    <span className="shrink-0 rounded bg-emerald-500/15 px-1.5 py-0.5 text-[0.55rem] font-bold text-emerald-700 dark:text-emerald-300">
                      This Device
                    </span>
                  )}
                </div>
                <p className="mt-0.5 truncate font-mono text-[0.6rem] text-zinc-500 dark:text-zinc-400">
                  Key: {dev.thumbprint.slice(0, 16)}… • {dev.updatedAtLabel}
                </p>
              </div>
              <button
                type="button"
                disabled={revokingId === dev.deviceId}
                onClick={() => void handleRevokeDevice(dev)}
                className="inline-flex h-7 shrink-0 items-center gap-1 rounded-lg border border-rose-500/25 bg-rose-500/10 px-2 text-[0.625rem] font-semibold text-rose-600 hover:bg-rose-500/20 disabled:opacity-50 dark:text-rose-300 cursor-pointer"
                title="Revoke & remotely remove this device"
              >
                {revokingId === dev.deviceId ? (
                  <Loader2 className="h-3 w-3 animate-spin" />
                ) : (
                  <Trash2 className="h-3 w-3" />
                )}
                <span>Revoke</span>
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
