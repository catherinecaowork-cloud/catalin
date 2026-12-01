import { useCallback, useEffect, useState } from "react";

import { api } from "../api/client";
import type { UiObject } from "../types";

type LogFn = (message: string, level?: "info" | "warn" | "error") => void;

/** 站点对象库：列表 + CRUD，包装现有 /sites/{siteId}/objects API。 */
export function useObjects(siteId: string | null, onLog?: LogFn) {
  const [objects, setObjects] = useState<UiObject[]>([]);
  const [loading, setLoading] = useState(false);

  const refresh = useCallback(async () => {
    if (!siteId) {
      setObjects([]);
      return;
    }
    setLoading(true);
    try {
      const rows = await api<UiObject[]>(`/api/v1/sites/${siteId}/objects`);
      setObjects(rows);
    } catch (err) {
      onLog?.(`加载对象失败：${err instanceof Error ? err.message : String(err)}`, "error");
    } finally {
      setLoading(false);
    }
  }, [siteId, onLog]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const createObject = useCallback(
    async (payload: { key: string; name: string; target: Record<string, unknown> }) => {
      return await api<UiObject>(`/api/v1/sites/${siteId}/objects`, {
        method: "POST",
        body: JSON.stringify(payload),
      });
    },
    [siteId],
  );

  const updateObject = useCallback(
    async (objectId: string, patch: { key?: string; name?: string; target?: Record<string, unknown> }) => {
      return await api<UiObject>(`/api/v1/sites/${siteId}/objects/${objectId}`, {
        method: "PATCH",
        body: JSON.stringify(patch),
      });
    },
    [siteId],
  );

  const deleteObject = useCallback(
    async (objectId: string) => {
      await api(`/api/v1/sites/${siteId}/objects/${objectId}`, { method: "DELETE" });
    },
    [siteId],
  );

  return { objects, loading, refresh, createObject, updateObject, deleteObject };
}
