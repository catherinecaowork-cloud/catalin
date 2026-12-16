export type PortalModuleId = "flows" | "suites" | "objects" | "runs";

export const PORTAL_MODULES: {
  id: PortalModuleId;
  label: string;
  folderId: string;
}[] = [
  { id: "flows", label: "测试用例", folderId: "folder-flows" },
  { id: "suites", label: "套件", folderId: "folder-suites" },
  { id: "objects", label: "对象库", folderId: "folder-objects" },
  { id: "runs", label: "运行记录", folderId: "folder-runs" },
];

export type AppView =
  | { kind: "portal" }
  | { kind: "module"; module: PortalModuleId }
  | { kind: "run"; runId: string; title: string }
  | { kind: "record"; runId: string; title: string }
  | { kind: "spy"; runId: string | null; title: string }
  | { kind: "report" };

export function portalModuleLabel(module: PortalModuleId): string {
  return PORTAL_MODULES.find((item) => item.id === module)?.label ?? module;
}
