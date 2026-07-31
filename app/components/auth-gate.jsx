"use client";

import { useEffect, useState } from "react";
import { Button, Field, Input, Text } from "@fluentui/react-components";
import { Building24Regular, CheckmarkCircle20Filled } from "@fluentui/react-icons";
import { isSupabaseConfigured, supabase } from "@/lib/supabase-client";

export default function AuthGate({ children }) {
  // Render the sign-in route immediately. Supabase's browser-storage probe can
  // be delayed by extensions or privacy settings; it must not blank the app.
  const [ready, setReady] = useState(true);
  const [session, setSession] = useState(null);

  useEffect(() => {
    if (!supabase) return undefined;
    let mounted = true;
    supabase.auth.getSession().then(({ data }) => {
      if (!mounted) return;
      setSession(data.session);
      setReady(true);
    }).catch(() => {
      if (mounted) setReady(true);
    });
    const { data: listener } = supabase.auth.onAuthStateChange((_, nextSession) => setSession(nextSession));
    return () => {
      mounted = false;
      listener.subscription.unsubscribe();
    };
  }, []);

  if (!ready) return <div className="auth-loading"><span></span><span></span><span></span></div>;
  if (!isSupabaseConfigured || session) return children;
  return <AuthScreen />;
}

function AuthScreen() {
  const [mode, setMode] = useState("sign-in");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [name, setName] = useState("");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);

  const submit = async (event) => {
    event.preventDefault();
    setBusy(true);
    setMessage("");
    const result = mode === "sign-in"
      ? await supabase.auth.signInWithPassword({ email, password })
      : await supabase.auth.signUp({ email, password, options: { data: { full_name: name } } });
    setBusy(false);
    setMessage(result.error ? result.error.message : mode === "sign-in" ? "Signed in successfully." : "Check your email to confirm your account.");
  };

  const signInWithGoogle = async () => {
    setBusy(true);
    setMessage("");
    const { error } = await supabase.auth.signInWithOAuth({ provider: "google", options: { redirectTo: window.location.origin } });
    if (error) setMessage(error.message);
    setBusy(false);
  };

  return <main className="auth-page"><section className="auth-aside"><div className="auth-brand"><span className="brand-mark"><Building24Regular /></span><strong>Bismillah G.</strong></div><div><Text className="auth-eyebrow">Store accounting</Text><h1>Every transaction has its place.</h1><Text>Track products, customers, suppliers, money, and records from one workspace.</Text></div><div className="auth-points"><p><CheckmarkCircle20Filled />PKR-first accounting</p><p><CheckmarkCircle20Filled />Data protected per business</p><p><CheckmarkCircle20Filled />Works on desktop and mobile</p></div></section><section className="auth-form-area"><form className="auth-form" onSubmit={submit}><Text className="auth-eyebrow">{mode === "sign-in" ? "Welcome back" : "Create your account"}</Text><h2>{mode === "sign-in" ? "Sign in to your account" : "Start with secure cloud data"}</h2><Text className="auth-copy">{mode === "sign-in" ? "Use the email and password connected to your business." : "You can create your first business after signing in."}</Text><Button className="google-button" appearance="secondary" type="button" onClick={signInWithGoogle} disabled={busy}>Continue with Google</Button><div className="auth-divider"><span>or use email</span></div>{mode === "sign-up" ? <Field label="Your name"><Input value={name} onChange={(_, data) => setName(data.value)} required /></Field> : null}<Field label="Email address"><Input type="email" value={email} onChange={(_, data) => setEmail(data.value)} required /></Field><Field label="Password" hint="At least 6 characters"><Input type="password" value={password} onChange={(_, data) => setPassword(data.value)} minLength={6} required /></Field>{message ? <Text className="auth-message">{message}</Text> : null}<Button appearance="primary" type="submit" disabled={busy}>{busy ? "Please wait" : mode === "sign-in" ? "Sign in" : "Create account"}</Button><Button appearance="subtle" type="button" onClick={() => { setMode(mode === "sign-in" ? "sign-up" : "sign-in"); setMessage(""); }}>{mode === "sign-in" ? "Need an account? Create one" : "Already have an account? Sign in"}</Button></form></section></main>;
}
