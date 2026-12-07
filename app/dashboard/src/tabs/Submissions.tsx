import { useState } from "react";

import { STEPS, type Submission, api, money, time } from "../api";
import { ErrorBox, RouteInfo } from "../components";
import { useDb } from "../useDb";

const statusOf = ({ step, error }: Submission) =>
  error ? "error" : step === "done" ? "done" : "running";

const STATUS_LABEL = { error: "erro", done: "concluído", running: "processando" };

const isRunning = (submissions: Submission[]) =>
  submissions.some((submission) => statusOf(submission) === "running");

export const SubmissionsTab = () => {
  const [limit, setLimit] = useState(20);
  const [selectedId, setSelectedId] = useState<string | null>(null);

  // Re-reads every 3 s only while some submission is still going through the queue.
  const { data, error, reload } = useDb(() => api.submissions(limit), [limit], {
    refreshMs: 3000,
    shouldPoll: ({ items }) => isRunning(items),
  });

  const submissions = data?.items ?? [];

  return (
    <div className="split">
      <section className="panel list">
        <div className="toolbar">
          <label>
            limite
            <select value={limit} onChange={(event) => setLimit(Number(event.target.value))}>
              {[10, 20, 50, 100].map((value) => (
                <option key={value}>{value}</option>
              ))}
            </select>
          </label>
          <button onClick={reload}>atualizar</button>
          {isRunning(submissions) && <span className="muted">atualizando a cada 3 s</span>}
        </div>

        <RouteInfo result={data} />
        <ErrorBox error={error} />

        {submissions.map((submission) => (
          <button
            key={submission.id}
            className={`row ${submission.id === selectedId ? "selected" : ""}`}
            onClick={() => setSelectedId(submission.id)}
          >
            <span className={`badge ${statusOf(submission)}`}>
              {STATUS_LABEL[statusOf(submission)]}
            </span>
            <span className="row-main">
              <strong>{submission.storeName ?? "loja desconhecida"}</strong>
              <span className="muted">
                painelista {submission.panelistId} · {time(submission.createdAt)}
              </span>
            </span>
            <span className="row-side">
              {money(submission.total)}
              <span className="muted">{submission.error ?? submission.step}</span>
            </span>
          </button>
        ))}

        {data && !submissions.length && <p className="muted">Nenhum envio ainda.</p>}
      </section>

      <section className="panel">
        {selectedId ? (
          <SubmissionDetail id={selectedId} />
        ) : (
          <p className="muted">Selecione um envio.</p>
        )}
      </section>
    </div>
  );
};

const SubmissionDetail = ({ id }: { id: string }) => {
  const { data: submission, error } = useDb(() => api.submission(id), [id], {
    refreshMs: 3000,
    shouldPoll: (value) => isRunning([value]),
  });

  if (error) return <ErrorBox error={error} />;
  if (!submission) return <p className="muted">Carregando…</p>;

  const reached = STEPS.indexOf(submission.step);
  const seconds = Math.round(
    (Date.parse(submission.updatedAt) - Date.parse(submission.createdAt)) / 1000,
  );

  return (
    <div>
      <div className="query-info">
        <code>GET /submissions/{submission.id}</code>
      </div>
      <h2>{submission.storeName ?? "loja desconhecida"}</h2>

      <dl className="facts">
        <dt>id</dt>
        <dd><code>{submission.id}</code></dd>
        <dt>painelista</dt>
        <dd>{submission.panelistId}</dd>
        <dt>chave</dt>
        <dd><code>{submission.accessKey ?? "—"}</code></dd>
        <dt>total</dt>
        <dd>{money(submission.total)}</dd>
        <dt>criado</dt>
        <dd>{time(submission.createdAt)}</dd>
        <dt>atualizado</dt>
        <dd>
          {time(submission.updatedAt)} <span className="muted">({seconds} s)</span>
        </dd>
      </dl>

      <ol className="steps">
        {STEPS.map((step, index) => {
          const state =
            index < reached || submission.step === "done"
              ? "done"
              : index === reached
                ? submission.error
                  ? "error"
                  : "running"
                : "pending";

          return (
            <li key={step} className={state}>
              <span className="dot" />
              {step}
              {state === "error" && <code className="error-code">{submission.error}</code>}
            </li>
          );
        })}
      </ol>

      <h3>Itens ({submission.items.length})</h3>
      {submission.items.length ? (
        <table>
          <thead>
            <tr>
              <th>descrição</th>
              <th>marca</th>
              <th>categoria</th>
              <th>segmento</th>
              <th className="num">total</th>
            </tr>
          </thead>
          <tbody>
            {submission.items.map((item, index) => (
              <tr key={index} className={item.needsReview ? "review" : ""}>
                <td>
                  {item.description}
                  {item.needsReview && <span className="tag">revisar</span>}
                </td>
                <td>{item.brand ?? "—"}</td>
                <td>{item.category ?? <span className="muted">sem categoria</span>}</td>
                <td>{item.segment ?? "—"}</td>
                <td className="num">{money(item.total)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      ) : (
        <p className="muted">Os itens aparecem quando o passo classify_items termina.</p>
      )}
    </div>
  );
};
