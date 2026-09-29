import { BoardPage } from "./board/BoardPage";
import { StaffPage } from "./app/StaffPage";

export default function App() {
  const path = window.location.pathname.toLowerCase();

  if (path.startsWith("/app")) {
    return <StaffPage />;
  }

  return <BoardPage />;
}
