import { useEffect, useState } from "react";

import { api } from "../../api/client";
import type { Credential } from "../../types";
import { Alert, Button, Field, Input, Modal, Select } from "../ui";

type Props = {
  open: boolean;
  onClose: () => void;
  siteId: string | null;
  credentials: Credential[];
  onLog: (message: string, level?: "info" | "warn" | "error") => void;
  onStarted: (runId: string) => void;
};

/** 发起一次对象捕获（Spy）会话：选凭证 + 起始路径。 */
export function SpyStartModal({ open, onClose, siteId, credentials, onLog, onStarted }: Props) {
  const [credentialId, setCredentialId] = useState("");
  const [startPath, setStartPath] = useState("/");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!open) return;
    setCredentialId(credentials[0]?.id ?? "");
    setStartPath("/");
    setError("");
    setBusy(false);
  }, [open, credentials]);

  const start = async () => {
    if (!siteId) {
      setError("请先选择站点");
      return;
    }
    setBusy(true);
    setError("");
    try {
      const started = await api<{ run_id: string }>(`/api/v1/sites/${siteId}/spy/start`, {
        method: "POST",
        body: JSON.stringify({
          credential_id: credentialId || null,
          start_path: startPath.trim() || "/",
        }),
      });
      onLog("开始对象捕获");
      onStarted(started.run_id);
      onClose();
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      setError(message);
      onLog(message, "error");
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="对象捕获（Spy）"
      actions={
        <>
          <Button variant="ghost" onClick={onClose} disabled={busy}>
            取消
          </Button>
          <Button variant="go" disabled={busy || !siteId} onClick={() => void start()}>
            {busy ? "正在派任务…" : "开始捕获"}
          </Button>
        </>
      }
    >
      <p className="muted" style={{ marginTop: 0 }}>
        浏览器打开后，悬停查看高亮，<b>右键</b>命中元素即捕获一条候选定位；
        结束后在控制台补 key 入库。
      </p>
      {error ? <Alert variant="error">{error}</Alert> : null}
      <Field label="登录凭证">
        <Select value={credentialId} onChange={(event) => setCredentialId(event.target.value)}>
          <option value="">不登录（站点无需登录）</option>
          {credentials.map((credential) => (
            <option key={credential.id} value={credential.id}>
              {credential.name}
            </option>
          ))}
        </Select>
      </Field>
      <Field label="起始路径">
        <Input
          value={startPath}
          placeholder="/ 或完整地址"
          onChange={(event) => setStartPath(event.target.value)}
        />
      </Field>
    </Modal>
  );
}
