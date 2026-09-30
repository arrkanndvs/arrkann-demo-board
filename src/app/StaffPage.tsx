import { mockDemos } from "../data/mockDemos";

export function StaffPage() {
  return (
    <main className="staff-shell">
      <header className="staff-header">
        <div>
          <span className="eyebrow">ArrKann RV · Calgary East</span>
          <h1>Demo Management</h1>
          <p>Initial staff workspace scaffold. Editing will be connected to Neon in a later PR.</p>
        </div>
        <div className="board-links">
          <a className="board-link" href="/?view=board&layout=landscape">Demo Board</a>
          <a className="board-link board-link--secondary" href="/?view=huddle&layout=landscape">Morning Huddle</a>
        </div>
      </header>

      <section className="staff-card">
        <div className="staff-card__header">
          <div>
            <h2>Upcoming Demonstrations</h2>
            <p>Mock data only</p>
          </div>
          <button type="button" disabled>+ Add Demo</button>
        </div>

        <div className="staff-table">
          <div className="staff-row staff-row--header">
            <span>Date / Time</span><span>Customer</span><span>Unit</span><span>Stock #</span><span>Demo Tech</span><span>PDI Tech</span>
          </div>
          {mockDemos.map((demo) => (
            <div className="staff-row" key={demo.id}>
              <span>{demo.scheduledAt.toLocaleString([], { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" })}</span>
              <strong>{demo.customer}</strong>
              <span>{demo.unit}</span>
              <span>#{demo.stockNumber}</span>
              <span>{demo.demoTech}</span>
              <span>{demo.pdiTech}</span>
            </div>
          ))}
        </div>
      </section>
    </main>
  );
}
