import { ProtectedRoute } from "../../components/UI";
export default function Layout({ children }) {
  return <ProtectedRoute>{children}</ProtectedRoute>;
}
