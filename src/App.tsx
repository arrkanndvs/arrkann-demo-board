import { BoardPage } from "./board/BoardPage";
import { HuddlePage } from "./huddle/HuddlePage";
import { StaffPage } from "./app/StaffPage";

export default function App() {
  const path = window.location.pathname.toLowerCase();
  const view = new URLSearchParams(window.location.search).get("view");

  if (path.startsWith("/app")) {
    return <StaffPage />;
  }

  if (path.startsWith("/huddle") || view === "huddle") {
    return <HuddlePage />;
  }

  return <BoardPage />;
}
