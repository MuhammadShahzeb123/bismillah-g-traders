import AccountantApp from "./components/accountant-app";
import AppPasscodeLock from "./components/app-passcode-lock";
import AuthGate from "./components/auth-gate";

export default function Home() {
  return <AuthGate><AppPasscodeLock><AccountantApp /></AppPasscodeLock></AuthGate>;
}
