import { BoardPage } from "./board/BoardPage";
import { KpisPage } from "./kpis/KpisPage";
import { StaffAuthGate } from "./auth/StaffAuthGate";

export default function App() {
  const path = window.location.pathname.toLowerCase();
  const view = new URLSearchParams(window.location.search).get("view");

  if (path.startsWith("/app") || view === "app") {
    return <StaffAuthGate />;
  }

  if (path.startsWith("/kpis") || path.startsWith("/huddle") || view === "kpis" || view === "huddle") {
    return <KpisPage />;
  }

  return <BoardPage />;
}
