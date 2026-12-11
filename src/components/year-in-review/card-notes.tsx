import { ACTS, MAX_MEMORY_CARDS } from "@/lib/year-in-review/cards";
import type { CardStatus, YirModel } from "@/lib/year-in-review/model";

/** The panel under the stage: rules, status and raw numbers for a card. */
export function CardNotes({
  card,
  model,
  current,
}: {
  card: CardStatus;
  model: YirModel;
  current: CardStatus | undefined;
}) {
  const memoryCards = model.cards.filter((c) => c.priority !== undefined);
  return (
    <div className="det">
      <h3>
        {card.title}
        {current && card.id !== current.id ? " (not shown)" : ""}
      </h3>
      <dl>
        <dt>Act</dt>
        <dd>{ACTS[card.act]}</dd>
        <dt>Status</dt>
        <dd>{card.shown ? "Shown" : `Skipped: ${card.reason ?? ""}`}</dd>
        <dt>Shows when</dt>
        <dd>{card.rule}</dd>
        <dt>Data</dt>
        <dd>{card.data}</dd>
        <dt>Shareable</dt>
        <dd>{card.share ? "Yes, as an image (stubbed)" : "No"}</dd>
        {card.numbers.length > 0 ? (
          <>
            <dt>Numbers</dt>
            <dd>
              <table>
                <tbody>
                  {card.numbers.map(([k, v]) => (
                    <tr key={k}>
                      <td>{k}</td>
                      <td>
                        {typeof v === "number" ? v.toLocaleString("en-US") : v}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </dd>
          </>
        ) : null}
        {card.priority !== undefined ? (
          <>
            <dt>Memory pick</dt>
            <dd>
              First {MAX_MEMORY_CARDS} eligible, in priority order:{" "}
              {memoryCards
                .map(
                  (c) =>
                    `${c.priority}. ${c.title}${c.shown ? " ✓" : c.reason?.includes("higher on the list") ? " (eligible)" : " ✗"}`,
                )
                .join(" · ")}
            </dd>
          </>
        ) : null}
      </dl>
    </div>
  );
}
