import AccountantApp from "./components/accountant-app";
import AuthGate from "./components/auth-gate";

export default function Home() {
  return <AuthGate><AccountantApp /></AuthGate>;
}
