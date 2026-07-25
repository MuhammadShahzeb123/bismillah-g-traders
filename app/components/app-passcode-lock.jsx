"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Button, Input, Text } from "@fluentui/react-components";

const DEFAULT_PASSCODE = "7860";
const PASSCODE_KEY = "bgt-app-passcode-hash-v1";
const LAST_ACTIVE_KEY = "bgt-app-passcode-last-active-v1";
const INACTIVITY_MS = 5 * 60 * 1000;
const REFRESH_GRACE_MS = 90 * 1000;
const PasscodeLockContext = createContext(null);

function storageGet(key) {
  try {
    return window.localStorage.getItem(key);
  } catch {
    return null;
  }
}

function storageSet(key, value) {
  try {
    window.localStorage.setItem(key, String(value));
  } catch {
    // Private browsing can deny storage. The current tab still stays protected.
  }
}

async function hashPasscode(value) {
  if (window.crypto?.subtle) {
    const bytes = new TextEncoder().encode(value);
    const digest = await window.crypto.subtle.digest("SHA-256", bytes);
    return `sha256:${Array.from(new Uint8Array(digest)).map((byte) => byte.toString(16).padStart(2, "0")).join("")}`;
  }
  // A fallback keeps the feature functional in older embedded browsers.
  return `fallback:${value}`;
}

async function passcodeMatches(candidate) {
  const savedHash = storageGet(PASSCODE_KEY);
  if (!savedHash) return candidate === DEFAULT_PASSCODE;
  return savedHash === await hashPasscode(candidate);
}

export function useAppPasscode() {
  const context = useContext(PasscodeLockContext);
  if (!context) throw new Error("useAppPasscode must be used inside AppPasscodeLock.");
  return context;
}

function PasscodeScreen({ onUnlock }) {
  const [mounted, setMounted] = useState(false);
  const [code, setCode] = useState("");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const inputRef = useRef(null);

  useEffect(() => { setMounted(true); }, []);

  useEffect(() => {
    if (!mounted) return undefined;
    setCode("");
    setMessage("");
    const timer = window.setTimeout(() => inputRef.current?.focus(), 0);
    return () => window.clearTimeout(timer);
  }, [mounted]);

  const updateCode = (next) => {
    setMessage("");
    setCode(String(next).replace(/\D/g, "").slice(0, 8));
  };
  const submit = async (event) => {
    event?.preventDefault();
    if (!code || busy) return;
    setBusy(true);
    const unlocked = await onUnlock(code);
    setBusy(false);
    if (!unlocked) {
      setMessage("That passcode does not match. Try again.");
      setCode("");
      inputRef.current?.focus();
    }
  };

  const keypad = [1, 2, 3, 4, 5, 6, 7, 8, 9];
  const screen = <section className="passcode-lock" role="dialog" aria-modal="true" aria-labelledby="passcode-title">
    <form className="passcode-card" onSubmit={submit}>
      <div className="passcode-mark" aria-hidden="true">BG</div>
      <Text className="passcode-kicker">Bismillah G. Traders</Text>
      <h1 id="passcode-title">Enter passcode</h1>
      <Text className="passcode-copy">Your work is still open. Enter the store passcode to continue where you left off.</Text>
      <Input
        ref={inputRef}
        aria-label="Passcode"
        aria-describedby="passcode-help"
        className="passcode-input"
        type="password"
        inputMode="numeric"
        autoComplete="current-password"
        value={code}
        onChange={(_, data) => updateCode(data.value)}
      />
      <Text id="passcode-help" className="passcode-help">Use your 4 to 8 digit store passcode.</Text>
      {message ? <Text className="passcode-error" role="alert">{message}</Text> : null}
      <div className="passcode-keypad" aria-label="Numeric keypad">
        {keypad.map((digit) => <button type="button" key={digit} aria-label={`Enter ${digit}`} onClick={() => updateCode(`${code}${digit}`)}>{digit}</button>)}
        <button type="button" className="passcode-clear" onClick={() => updateCode("")}>Clear</button>
        <button type="button" aria-label="Enter 0" onClick={() => updateCode(`${code}0`)}>0</button>
        <button type="button" className="passcode-clear" aria-label="Delete last digit" onClick={() => updateCode(code.slice(0, -1))}>←</button>
      </div>
      <Button appearance="primary" type="submit" disabled={!code || busy} className="passcode-submit">{busy ? "Checking…" : "Unlock app"}</Button>
    </form>
  </section>;

  return !mounted || typeof document === "undefined" ? null : createPortal(screen, document.body);
}

export default function AppPasscodeLock({ children }) {
  const [locked, setLocked] = useState(true);
  const lockedRef = useRef(true);
  const timerRef = useRef(null);
  const recordActivityRef = useRef(() => {});

  const lockNow = useCallback(() => {
    if (timerRef.current) window.clearTimeout(timerRef.current);
    lockedRef.current = true;
    setLocked(true);
  }, []);

  useEffect(() => {
    let lastActivity = Number(storageGet(LAST_ACTIVE_KEY)) || 0;
    const clearTimer = () => {
      if (timerRef.current) window.clearTimeout(timerRef.current);
    };
    const armInactivityTimer = () => {
      clearTimer();
      if (lockedRef.current) return;
      const remaining = Math.max(0, INACTIVITY_MS - (Date.now() - lastActivity));
      timerRef.current = window.setTimeout(() => {
        lockedRef.current = true;
        setLocked(true);
      }, remaining);
    };

    // User input is the only activity that extends this five-minute window.
    const recordActivity = () => {
      if (lockedRef.current) return;
      lastActivity = Date.now();
      storageSet(LAST_ACTIVE_KEY, lastActivity);
      armInactivityTimer();
    };
    recordActivityRef.current = recordActivity;

    const activeWithinRefreshGrace = lastActivity > 0 && Date.now() - lastActivity < REFRESH_GRACE_MS;
    lockedRef.current = !activeWithinRefreshGrace;
    setLocked(!activeWithinRefreshGrace);
    if (activeWithinRefreshGrace) recordActivity();

    const activityEvents = ["pointerdown", "pointermove", "keydown", "touchstart"];
    activityEvents.forEach((eventName) => window.addEventListener(eventName, recordActivity, { passive: true }));
    return () => {
      clearTimer();
      activityEvents.forEach((eventName) => window.removeEventListener(eventName, recordActivity));
    };
  }, []);

  const unlock = useCallback(async (candidate) => {
    const matches = await passcodeMatches(candidate);
    if (!matches) return false;
    lockedRef.current = false;
    setLocked(false);
    recordActivityRef.current();
    return true;
  }, []);

  const changePasscode = useCallback(async (currentCode, nextCode) => {
    if (!/^\d{4,8}$/.test(nextCode)) return { ok: false, message: "Use 4 to 8 numbers for the new passcode." };
    if (!await passcodeMatches(currentCode)) return { ok: false, message: "Your current passcode is not correct." };
    storageSet(PASSCODE_KEY, await hashPasscode(nextCode));
    return { ok: true, message: "Passcode updated on this device." };
  }, []);

  const contextValue = useMemo(() => ({ lockNow, changePasscode }), [changePasscode, lockNow]);
  return <PasscodeLockContext.Provider value={contextValue}>
    <div className="app-lock-content" aria-hidden={locked ? "true" : undefined} inert={locked ? true : undefined}>{children}</div>
    {locked ? <PasscodeScreen onUnlock={unlock} /> : null}
  </PasscodeLockContext.Provider>;
}
