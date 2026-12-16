import { Fragment } from "react";

import { useRecordContext } from "../../context/RecordContext";
import { PORTAL_MODULES, type PortalModuleId } from "../../portal";
import { cn } from "../ui";

export type PortalCrumb = {
  label: string;
  onClick?: () => void;
};

type Resume = {
  title: string;
  onOpen: () => void;
};

type Props = {
  crumbs: PortalCrumb[];
  current: PortalModuleId | null;
  onHome: () => void;
  onModule: (module: PortalModuleId) => void;
  recordResume: Resume | null;
};

export function PortalNav({ crumbs, current, onHome, onModule, recordResume }: Props) {
  const record = useRecordContext();
  const showResume = Boolean(recordResume && record.stage !== "idle");

  return (
    <nav className="portal-nav" aria-label="门户导航">
      <div className="portal-nav-trail">
        <button type="button" className="portal-nav-home" onClick={onHome}>
          门户
        </button>
        {crumbs.map((crumb, index) => (
          <Fragment key={`${crumb.label}-${index}`}>
            <span className="portal-nav-sep" aria-hidden>
              /
            </span>
            {crumb.onClick ? (
              <button type="button" className="portal-nav-link" onClick={crumb.onClick}>
                {crumb.label}
              </button>
            ) : (
              <span className="portal-nav-current">{crumb.label}</span>
            )}
          </Fragment>
        ))}
      </div>
      <div className="portal-nav-modules" role="tablist" aria-label="模块">
        {PORTAL_MODULES.map((item) => (
          <button
            key={item.id}
            type="button"
            role="tab"
            aria-selected={current === item.id}
            className={cn("portal-nav-module", current === item.id && "active")}
            onClick={() => onModule(item.id)}
          >
            {item.label}
          </button>
        ))}
      </div>
      {showResume && recordResume ? (
        <div className="portal-nav-aside">
          <button type="button" className="start-cta ghost" onClick={recordResume.onOpen}>
            {recordResume.title}
          </button>
        </div>
      ) : null}
    </nav>
  );
}
