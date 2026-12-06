import { useEffect, useState, type FormEvent } from "react";

type User = { id: string; email: string; role: string; name: string };
const DISTRICTS = ["Hyderabad", "Rangareddy", "Medchal", "Warangal", "Vijayawada", "Visakhapatnam"];
const ACCOUNTS = [
  ["candidate@parikshahub.local", "candidate"],
  ["admin@parikshahub.local", "board admin"],
  ["finance@parikshahub.local", "finance"],
  ["scanner@parikshahub.local", "scanner"],
  ["expert@parikshahub.local", "subject expert"],
  ["reviewer@parikshahub.local", "reviewer"],
  ["department@parikshahub.local", "department"],
];

async function api(path: string, token: string, init?: RequestInit) {
  const response = await fetch(path, {
    ...init,
    headers: {
      ...(init?.body instanceof FormData || init?.body instanceof Uint8Array ? {} : { "content-type": "application/json" }),
      ...(token ? { authorization: `Bearer ${token}` } : {}),
      ...(init?.headers || {}),
    },
  });
  const text = await response.text();
  const body = text ? JSON.parse(text) : {};
  if (!response.ok) throw new Error(body.error || response.statusText);
  return body;
}

export function App() {
  const [token, setToken] = useState(sessionStorage.getItem("token") || "");
  const [user, setUser] = useState<User | null>(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [email, setEmail] = useState("candidate@parikshahub.local");
  const [password, setPassword] = useState("demo123");

  useEffect(() => {
    if (!token) return;
    api("/api/auth/me", token).then((body) => setUser(body.user)).catch(() => {
      setToken("");
      sessionStorage.removeItem("token");
    });
  }, [token]);

  async function login(event: FormEvent) {
    event.preventDefault();
    setError("");
    try {
      const body = await api("/api/auth/login", "", { method: "POST", body: JSON.stringify({ email, password }) });
      sessionStorage.setItem("token", body.token);
      setToken(body.token);
      setUser(body.user);
    } catch (err) {
      setError(err instanceof Error ? err.message : "login failed");
    }
  }

  function logout() {
    sessionStorage.removeItem("token");
    setToken("");
    setUser(null);
  }

  return (
    <>
      <header>
        <div>
          <strong>ParikshaHub</strong>
          <p>Saptagiri State Recruitment Board</p>
        </div>
        {user && <button className="secondary" onClick={logout}>Logout {user.name}</button>}
      </header>
      <main>
        {error && <p className="error">{error}</p>}
        {notice && <p className="ok">{notice}</p>}
        {!user && (
          <form onSubmit={login}>
            <h2>Sign in</h2>
            <label>Email</label>
            <input value={email} onChange={(event) => setEmail(event.target.value)} />
            <label>Password</label>
            <input type="password" value={password} onChange={(event) => setPassword(event.target.value)} />
            <div className="row" style={{ marginTop: 12 }}>
              <button type="submit">Login</button>
            </div>
            <p className="accounts">Demo password for every account is demo123.</p>
            <ul className="accounts">
              {ACCOUNTS.map(([account, role]) => <li key={account}>{account} — {role}</li>)}
            </ul>
          </form>
        )}
        {user?.role === "candidate" && <Candidate token={token} onError={setError} onNotice={setNotice} />}
        {user?.role === "board_admin" && <Admin token={token} onError={setError} onNotice={setNotice} />}
        {user?.role === "expert" && <Expert token={token} onError={setError} onNotice={setNotice} />}
        {user?.role === "scanner" && <Scanner token={token} onError={setError} onNotice={setNotice} />}
        {user && !["candidate", "board_admin", "expert", "scanner"].includes(user.role) && (
          <section>
            <h2>{user.name}</h2>
            <p>This role can sign in. Payment reconciliation, sheet review and department merit lists are visible to their APIs. The screens for those roles are limited to the flows implemented for the mandatory scenarios.</p>
          </section>
        )}
      </main>
    </>
  );
}

function Candidate({ token, onError, onNotice }: { token: string; onError: (value: string) => void; onNotice: (value: string) => void }) {
  const [prefs, setPrefs] = useState(["Hyderabad", "Rangareddy", "Medchal"]);
  const [ground, setGround] = useState(false);
  const [scribe, setScribe] = useState(false);
  const [application, setApplication] = useState<any>(null);
  const [allocation, setAllocation] = useState<any>(null);
  const [cards, setCards] = useState<any[]>([]);
  const [results, setResults] = useState<any[]>([]);

  async function refresh() {
    const mine = await api("/api/applications/mine", token);
    const current = mine.applications[0];
    setApplication(current || null);
    setAllocation((await api("/api/exam/allocations/mine", token)).allocation);
    setCards((await api("/api/exam/admit-cards/mine", token)).cards);
    setResults((await api("/api/results/mine", token)).results);
  }

  useEffect(() => { refresh().catch((error) => onError(error.message)); }, [token]);

  async function submit(event: FormEvent) {
    event.preventDefault();
    onError("");
    try {
      await api("/api/applications", token, { method: "POST", body: JSON.stringify({ preferences: prefs, needsGroundFloor: ground, needsScribe: scribe }) });
      onNotice("Application submitted. The fee is ₹500.");
      await refresh();
    } catch (error) {
      onError(error instanceof Error ? error.message : "submit failed");
    }
  }

  async function pay() {
    onError("");
    try {
      const body = await api(`/api/applications/${application.id}/pay`, token, { method: "POST", body: JSON.stringify({ fault: "none" }) });
      onNotice(body.duplicate ? "Payment was already confirmed." : "Payment confirmed.");
      await refresh();
    } catch (error) {
      onError(error instanceof Error ? error.message : "payment failed");
    }
  }

  return (
    <>
      <section>
        <h2>Application</h2>
        {!application && (
          <form onSubmit={submit}>
            {prefs.map((value, index) => (
              <div key={index}>
                <label>Preference {index + 1}</label>
                <select value={value} onChange={(event) => setPrefs(prefs.map((item, itemIndex) => itemIndex === index ? event.target.value : item))}>
                  {DISTRICTS.map((district) => <option key={district}>{district}</option>)}
                </select>
              </div>
            ))}
            <label><input type="checkbox" checked={ground} onChange={(event) => setGround(event.target.checked)} /> Ground-floor seat</label>
            <label><input type="checkbox" checked={scribe} onChange={(event) => setScribe(event.target.checked)} /> Scribe</label>
            <button type="submit">Submit application</button>
          </form>
        )}
        {application && (
          <>
            <p>Status: <strong>{application.status}</strong>. Fee: ₹{(application.feePaise / 100).toFixed(2)}.</p>
            <p>Preferences: {application.preferences.join(", ")}</p>
            {application.status === "submitted" && <button onClick={pay}>Pay ₹500</button>}
          </>
        )}
      </section>
      <section>
        <h2>Seat and admit card</h2>
        {allocation ? <p>{allocation.centre_name}, shift {allocation.shift}, seat {allocation.seat_number} ({allocation.district})</p> : <p>No seat allocated yet.</p>}
        {cards.map((card) => (
          <p key={card.id}>
            Card v{card.version}: {card.status}.{" "}
            <a href={`/api/exam/admit-cards/${card.id}/download`} onClick={async (event) => {
              event.preventDefault();
              const response = await fetch(`/api/exam/admit-cards/${card.id}/download`, { headers: { authorization: `Bearer ${token}` } });
              const blob = await response.blob();
              const url = URL.createObjectURL(blob);
              const anchor = document.createElement("a");
              anchor.href = url;
              anchor.download = "admit-card.pdf";
              anchor.click();
            }}>Download PDF</a>
            {" "}· <a href={`/api/exam/verify/${card.token}`} target="_blank">Verify QR target</a>
          </p>
        ))}
      </section>
      <section>
        <h2>Result</h2>
        <button className="secondary" onClick={() => refresh().catch((error) => onError(error.message))}>Refresh</button>
        {results.length === 0 && <p>No published result is available for this candidate yet.</p>}
        {results.map((result) => (
          <p key={result.revisionId}>Rank {result.rank}. Normalised {result.normalized}. Raw {result.rawMarks}. Wrong answers {result.wrongCount}.</p>
        ))}
      </section>
    </>
  );
}

function Admin({ token, onError, onNotice }: { token: string; onError: (value: string) => void; onNotice: (value: string) => void }) {
  const [progress, setProgress] = useState<any>(null);
  const [run, setRun] = useState<any>(null);

  async function allocate() {
    onError("");
    try {
      const created = await api("/api/exam/allocation/runs", token, { method: "POST", body: JSON.stringify({ mode: "eligible", snapshotKey: `ui-${Date.now()}` }) });
      onNotice(`Allocation ${created.runId} queued.`);
      for (let i = 0; i < 20; i++) {
        await new Promise((resolve) => setTimeout(resolve, 500));
        const body = await api(`/api/exam/allocation/runs/${created.runId}`, token);
        setRun(body.run);
        if (body.run.status === "completed") break;
      }
      setProgress((await api("/api/exam/admit-cards/progress", token)));
    } catch (error) {
      onError(error instanceof Error ? error.message : "allocation failed");
    }
  }

  async function crashNext() {
    await fetch("http://localhost:3102/faults/crash-next", { method: "POST", headers: { "x-internal-token": "demo-internal-token" } });
    onNotice("The next admit-card job will kill the worker after upload and before the database commit.");
  }

  return (
    <section>
      <h2>Board admin</h2>
      <div className="row">
        <button onClick={allocate}>Allocate eligible candidates</button>
        <button className="secondary" onClick={crashNext}>Arm admit-card crash</button>
        <button className="secondary" onClick={async () => setProgress(await api("/api/exam/admit-cards/progress", token))}>Refresh progress</button>
      </div>
      {run && <p>Run {run.id}: {run.status}. Checksum {run.checksum || "pending"}.</p>}
      {progress && <p>Allocated {progress.allocated}. Crashes recorded {progress.crashes}. Cards {JSON.stringify(progress.cards)}.</p>}
      <p>Answer keys and publication are done by the subject expert and the publish action below.</p>
      <Publish token={token} onError={onError} onNotice={onNotice} />
    </section>
  );
}

function Publish({ token, onError, onNotice }: { token: string; onError: (value: string) => void; onNotice: (value: string) => void }) {
  const [when, setWhen] = useState(new Date(Date.now() + 60_000).toISOString().slice(0, 16));
  async function publish() {
    try {
      const body = await api("/api/evaluation/publish", token, { method: "POST", body: JSON.stringify({ publishAt: new Date(when).toISOString() }) });
      onNotice(`Revision ${body.revisionId} publishes at ${body.publishAt}.`);
    } catch (error) {
      onError(error instanceof Error ? error.message : "publish failed");
    }
  }
  return (
    <div>
      <label>Publish at</label>
      <input value={when} onChange={(event) => setWhen(event.target.value)} />
      <div className="row" style={{ marginTop: 8 }}><button onClick={publish}>Publish results</button></div>
    </div>
  );
}

function Expert({ token, onError, onNotice }: { token: string; onError: (value: string) => void; onNotice: (value: string) => void }) {
  const [shiftId, setShiftId] = useState("shift-1");
  const [keys, setKeys] = useState<any[]>([]);
  async function load() { setKeys((await api("/api/evaluation/answer-keys", token)).keys); }
  useEffect(() => { load().catch((error) => onError(error.message)); }, [token]);
  return (
    <section>
      <h2>Answer keys</h2>
      <label>Shift</label>
      <input value={shiftId} onChange={(event) => setShiftId(event.target.value)} />
      <div className="row" style={{ marginTop: 8 }}>
        <button onClick={async () => { await api("/api/evaluation/answer-keys/generate", token, { method: "POST", body: JSON.stringify({ shiftId, correct: "A" }) }); onNotice("Provisional key created."); await load(); }}>Generate 150-question key</button>
      </div>
      <table>
        <tbody>
          {keys.map((key) => (
            <tr key={key.id}>
              <td>{key.shift_id} v{key.version}</td>
              <td>{key.status}</td>
              <td>{key.status !== "final" && <button onClick={async () => { await api(`/api/evaluation/answer-keys/${key.id}/finalize`, token, { method: "POST" }); await load(); }}>Finalise</button>}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  );
}

function Scanner({ token, onError, onNotice }: { token: string; onError: (value: string) => void; onNotice: (value: string) => void }) {
  const [candidateId, setCandidateId] = useState("user-candidate");
  const [shiftId, setShiftId] = useState("shift-1");
  async function upload() {
    onError("");
    const answers = Array.from({ length: 150 }, () => "A");
    const bytes = new TextEncoder().encode(JSON.stringify({ candidateId, shiftId, answers }));
    const checksum = await crypto.subtle.digest("SHA-256", bytes);
    const hex = [...new Uint8Array(checksum)].map((value) => value.toString(16).padStart(2, "0")).join("");
    const logicalKey = `${candidateId}:${shiftId}`;
    const created = await api("/api/evaluation/uploads", token, {
      method: "POST",
      body: JSON.stringify({ batchId: `ui-${logicalKey}-${Date.now()}`, logicalKey, candidateId, shiftId, dateOfBirth: "1998-04-12", totalParts: 1, checksum: hex }),
    });
    const sessionId = created.sessionId || created.session.id;
    const response = await fetch(`/api/evaluation/uploads/${sessionId}/parts/1`, {
      method: "PUT",
      headers: { authorization: `Bearer ${token}`, "content-type": "application/octet-stream", "x-part-checksum": hex },
      body: bytes,
    });
    if (!response.ok) throw new Error(await response.text());
    const completed = await api(`/api/evaluation/uploads/${sessionId}/complete`, token, { method: "POST" });
    onNotice(`Upload ${completed.status}.`);
  }
  return (
    <section>
      <h2>Scanning upload</h2>
      <label>Candidate id</label>
      <input value={candidateId} onChange={(event) => setCandidateId(event.target.value)} />
      <label>Shift id</label>
      <input value={shiftId} onChange={(event) => setShiftId(event.target.value)} />
      <div className="row" style={{ marginTop: 8 }}>
        <button onClick={() => upload().catch((error) => onError(error instanceof Error ? error.message : "upload failed"))}>Upload synthetic sheet</button>
      </div>
      <p>The file is a documented simulator payload, not an OMR scan. It contains 150 answers encoded as JSON.</p>
    </section>
  );
}
