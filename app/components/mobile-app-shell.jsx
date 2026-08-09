"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowSync20Regular,
  CheckmarkCircle20Regular,
  Dismiss20Regular,
  ErrorCircle20Regular,
  MoreHorizontal20Regular,
  Settings20Regular,
  Warning20Regular,
} from "@fluentui/react-icons";

function ShellIcon({ icon: Icon, className = "" }) {
  if (!Icon) return null;
  return <Icon aria-hidden="true" className={className} />;
}

function renderAction(action) {
  if (!action) return null;
  return typeof action === "function" ? action() : action;
}

export function ActionTile({
  label,
  description,
  icon: Icon,
  tone = "primary",
  onClick,
  disabled = false,
}) {
  return (
    <button
      type="button"
      className={`mobile-app-action-tile mobile-app-action-tile-${tone}`}
      onClick={onClick}
      disabled={disabled}
      aria-label={description ? `${label}: ${description}` : label}
    >
      <span className="mobile-app-action-tile-icon">
        <ShellIcon icon={Icon} />
      </span>
      <span className="mobile-app-action-tile-copy">
        <strong>{label}</strong>
        {description ? <span>{description}</span> : null}
      </span>
    </button>
  );
}

export function StatusCard({
  label,
  value,
  detail,
  icon: Icon,
  tone = "neutral",
}) {
  return (
    <section className={`mobile-app-status-card mobile-app-status-card-${tone}`} aria-label={label}>
      <div className="mobile-app-status-card-topline">
        <span className="mobile-app-status-card-icon">
          <ShellIcon icon={Icon} />
        </span>
        <span className="mobile-app-status-card-label">{label}</span>
      </div>
      <strong className="mobile-app-status-card-value">{value}</strong>
      {detail ? <span className="mobile-app-status-card-detail">{detail}</span> : null}
    </section>
  );
}

export function VisualListCard({
  title,
  meta,
  value,
  status,
  icon: Icon,
  children,
  onClick,
}) {
  const content = (
    <>
      <span className="mobile-app-visual-list-card-icon">
        <ShellIcon icon={Icon} />
      </span>
      <span className="mobile-app-visual-list-card-content">
        <strong>{title}</strong>
        {meta ? <span className="mobile-app-visual-list-card-meta">{meta}</span> : null}
        {children}
      </span>
      <span className="mobile-app-visual-list-card-summary">
        {value ? <strong>{value}</strong> : null}
        {status ? <span className="mobile-app-visual-list-card-status">{status}</span> : null}
      </span>
    </>
  );

  if (onClick) {
    const accessibleLabel = [title, meta, value, status].filter(Boolean).join(", ");
    return (
      <button type="button" className="mobile-app-visual-list-card" onClick={onClick} aria-label={accessibleLabel}>
        {content}
      </button>
    );
  }

  return <article className="mobile-app-visual-list-card">{content}</article>;
}

export function EmptyState({ icon: Icon, title, description, action }) {
  const renderedAction = renderAction(action);
  return (
    <section className="mobile-app-empty-state" aria-live="polite">
      <span className="mobile-app-empty-state-icon">
        <ShellIcon icon={Icon} />
      </span>
      <strong>{title}</strong>
      {description ? <p>{description}</p> : null}
      {renderedAction ? <div className="mobile-app-empty-state-action">{renderedAction}</div> : null}
    </section>
  );
}

export function LoadingState({ label = "Loading your workspace" }) {
  return (
    <div className="mobile-app-loading-state" role="status" aria-live="polite">
      <ArrowSync20Regular aria-hidden="true" className="mobile-app-loading-state-icon" />
      <span>{label}</span>
    </div>
  );
}

export function ErrorMessage({ message, action }) {
  const renderedAction = renderAction(action);
  return (
    <section className="mobile-app-error-message" role="alert">
      <ErrorCircle20Regular aria-hidden="true" className="mobile-app-error-message-icon" />
      <div className="mobile-app-error-message-copy">
        <strong>Something went wrong</strong>
        {message ? <span>{message}</span> : null}
      </div>
      {renderedAction ? <div className="mobile-app-error-message-action">{renderedAction}</div> : null}
    </section>
  );
}

export function StepFlow({ steps, current = 0 }) {
  return <ol className="mobile-app-step-flow" aria-label="Progress">
    {steps.map((step, index) => <li key={step} className={index <= current ? "mobile-app-step-flow-current" : ""} aria-current={index === current ? "step" : undefined}>
      <span aria-hidden="true">{index + 1}</span>
      <strong>{step}</strong>
    </li>)}
  </ol>;
}

export function StickyFlowActions({ backLabel = "Back", nextLabel = "Continue", onBack, onNext, nextDisabled = false, busy = false }) {
  return <div className="mobile-app-sticky-flow-actions">
    <button type="button" className="mobile-app-flow-back" onClick={onBack} disabled={!onBack || busy}>{backLabel}</button>
    <button type="button" className="mobile-app-flow-next" onClick={onNext} disabled={!onNext || nextDisabled || busy}>{busy ? "Saving" : nextLabel}</button>
  </div>;
}

function navigationItem(item) {
  return {
    page: item.page ?? item.id ?? item.value ?? item.label,
    label: item.label ?? item.name,
    icon: item.icon ?? item.Icon,
    onClick: item.onClick,
    disabled: item.disabled,
  };
}

export function BottomNavigation({
  items = [],
  moreItems = [],
  activePage,
  onNavigate,
  onSell,
  onMore,
  moreActive,
  salesperson = false,
}) {
  const [moreOpen, setMoreOpen] = useState(false);
  const primaryItems = useMemo(() => items.map(navigationItem), [items]);
  const secondaryItems = useMemo(() => moreItems.map(navigationItem), [moreItems]);
  const moreButtonRef = useRef(null);
  const moreMenuRef = useRef(null);
  const focusBeforeMoreRef = useRef(null);
  const closeMore = () => setMoreOpen(false);
  const toggleMore = () => {
    if (!moreOpen) focusBeforeMoreRef.current = document.activeElement;
    setMoreOpen((open) => !open);
    onMore?.();
  };

  useEffect(() => {
    if (!moreOpen) {
      const previousFocus = focusBeforeMoreRef.current;
      if (previousFocus && previousFocus.isConnected) previousFocus.focus();
      return undefined;
    }
    const firstFocusable = moreMenuRef.current?.querySelector("button:not([disabled])");
    firstFocusable?.focus();
    const handleKeyDown = (event) => {
      if (event.key === "Escape") {
        event.preventDefault();
        closeMore();
        return;
      }
      if (event.key !== "Tab") return;
      const focusable = [...(moreMenuRef.current?.querySelectorAll("button:not([disabled])") || [])];
      if (!focusable.length) return;
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    };
    document.addEventListener("keydown", handleKeyDown);
    return () => document.removeEventListener("keydown", handleKeyDown);
  }, [moreOpen]);

  const selectItem = (item) => {
    closeMore();
    item.onClick?.();
    if (!item.disabled) onNavigate?.(item.page);
  };

  return (
    <>
      {moreOpen ? (
        <div ref={moreMenuRef} className="mobile-app-more-menu" role="dialog" aria-modal="true" aria-label="More options">
          <div className="mobile-app-more-menu-header">
            <strong>More</strong>
            <button type="button" className="mobile-app-icon-button" onClick={closeMore} aria-label="Close more options">
              <Dismiss20Regular aria-hidden="true" />
            </button>
          </div>
          <div className="mobile-app-more-menu-items" role="menu">
            {secondaryItems.length ? secondaryItems.map((item) => {
              return (
                <button
                  type="button"
                  role="menuitem"
                  className="mobile-app-more-menu-item"
                  key={item.page}
                  onClick={() => selectItem(item)}
                  disabled={item.disabled}
                  aria-current={activePage === item.page ? "page" : undefined}
                >
                  <ShellIcon icon={item.icon} />
                  <span>{item.label}</span>
                </button>
              );
            }) : <span className="mobile-app-more-menu-empty">No more pages</span>}
          </div>
        </div>
      ) : null}
      <nav className={`mobile-app-bottom-navigation${salesperson ? " mobile-app-bottom-navigation-salesperson" : ""}`} aria-label="Main navigation">
        <div className="mobile-app-bottom-navigation-items">
          {primaryItems.map((item) => (
            <button
              type="button"
              className={`mobile-app-bottom-navigation-item${activePage === item.page ? " mobile-app-bottom-navigation-item-active" : ""}`}
              key={item.page}
              onClick={() => selectItem(item)}
              disabled={item.disabled}
              aria-label={item.label}
              aria-current={activePage === item.page ? "page" : undefined}
            >
              <ShellIcon icon={item.icon} />
              <span>{item.label}</span>
            </button>
          ))}
          {onMore ? (
            <button
              type="button"
              className={`mobile-app-bottom-navigation-item${moreActive || moreOpen ? " mobile-app-bottom-navigation-item-active" : ""}`}
              ref={moreButtonRef}
              onClick={toggleMore}
              aria-label="More"
              aria-expanded={moreOpen}
              aria-haspopup="dialog"
              aria-current={moreActive ? "page" : undefined}
            >
              <MoreHorizontal20Regular aria-hidden="true" />
              <span>More</span>
            </button>
          ) : null}
        </div>
        {onSell ? (
          <button type="button" className="mobile-app-floating-sell" onClick={onSell} aria-label="Sell">
            <span aria-hidden="true">+</span>
            <span>Sell</span>
          </button>
        ) : null}
      </nav>
    </>
  );
}

export function MobileAppShell({
  business,
  sellerName,
  role,
  pageLabel,
  syncLabel,
  syncReady,
  activePage,
  primaryItems = [],
  moreItems = [],
  onNavigate,
  onSell,
  onOpenSettings,
  children,
}) {
  const businessName = business || "Your business";
  const initial = businessName.trim().slice(0, 1).toUpperCase() || "B";
  const syncText = syncLabel || (syncReady ? "Synced" : "On this device");
  const navMoreActive = moreItems.some((item) => (item.page ?? item.id ?? item.value) === activePage);

  return (
    <div className="mobile-app-frame">
      <div className="mobile-app-viewport">
        <header className="mobile-app-header">
          <div className="mobile-app-brand">
            <span className="mobile-app-brand-mark" aria-hidden="true">{initial}</span>
            <div className="mobile-app-brand-copy">
              <strong>{businessName}</strong>
              <span>{sellerName ? `${sellerName} | ` : ""}{role || "Workspace"}</span>
            </div>
          </div>
          <div className="mobile-app-header-actions">
            <span className={`mobile-app-sync-state${syncReady ? " mobile-app-sync-state-ready" : ""}`}>
              {syncReady ? <CheckmarkCircle20Regular aria-hidden="true" /> : <Warning20Regular aria-hidden="true" />}
              <span>{syncText}</span>
            </span>
            {onOpenSettings ? (
              <button type="button" className="mobile-app-icon-button" onClick={onOpenSettings} aria-label="Open settings">
                <Settings20Regular aria-hidden="true" />
              </button>
            ) : null}
          </div>
        </header>
        <div className="mobile-app-page-heading">
          <span className="mobile-app-page-kicker">Workspace</span>
          <h1>{pageLabel || "Home"}</h1>
        </div>
        <main className="mobile-app-main">{children}</main>
        <BottomNavigation
          items={primaryItems}
          activePage={activePage}
          onNavigate={onNavigate}
          onSell={onSell}
          onMore={() => undefined}
          moreActive={navMoreActive}
          moreItems={moreItems}
          salesperson={String(role || "").toLowerCase() === "salesperson"}
        />
      </div>
    </div>
  );
}
