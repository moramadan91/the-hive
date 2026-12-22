import { useEffect, useRef, useState } from "react";
import { Stage } from "./Stage";
import { call, errorMessage, type Agent } from "./api";
import { Connect } from "./Connect";
export function Agents({
  theme = "dark",
  navigate,
}: {
  theme?: "dark" | "light";
  navigate?: (area: string) => void;
}) {
  const [agents, setAgents] = useState<Agent[]>([]),
    [error, setError] = useState(""),
    [looking, setLooking] = useState(true),
    [connect, setConnect] = useState<Agent | null>(null),
    [confirm, setConfirm] = useState("");
  const keepRef = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (confirm) keepRef.current?.focus();
  }, [confirm]);
  async function load(rescan: boolean) {
    setLooking(true);
    try {
      setAgents(await call<Agent[]>("agents.list", { rescan }));
      setError("");
    } catch (e) {
      setError(errorMessage(e));
    }
    setLooking(false);
  }
  useEffect(() => {
    void load(true);
  }, []);
  if (connect)
    return (
      <Connect
        agent={connect}
        theme={theme}
        back={() => {
          setConnect(null);
          // The old rows still say "Not connected".
          setAgents([]);
          void load(false);
        }}
        tasks={() => navigate?.("Task Queue")}
      />
    );
  const state = (s: Agent["state"]) =>
    ({
      not_installed: "Not installed",
      not_supported: "Not supported yet",
      not_connected: "Not connected",
      connected: "Connected",
      signed_out: "Signed out",
    })[s];
  return (
    <Stage scene="Agent Manager">
      <h2>Agent Manager</h2>
      <p>
        Connect the agents you already pay for. Each one uses your own account
        on this computer.
      </p>
      {error && (
        <p role="alert" className="error">
          {error}
        </p>
      )}
      <div className="agent-list">
        {agents.map((a) => (
          <div className="agent-row" key={a.id}>
            <i
              className={`dot${a.state === "connected" ? " good" : a.state === "signed_out" ? " bad" : ""}`}
            />
            <b>{a.name}</b>
            <span>{state(a.state)}</span>
            <span>{a.version?.match(/\d+(\.\d+)+/)?.[0] ?? a.version}</span>
            {a.state === "connected" ? (
              <>
                {confirm === a.id ? (
                  <span className="confirm-inline" role="status">
                    Disconnect {a.name}? You stay signed in to it on this
                    computer.
                    <button
                      className="btn danger"
                      onClick={() =>
                        void call("agents.disconnect", { agentId: a.id })
                          .then(() => {
                            setConfirm("");
                            void load(false);
                          })
                          .catch((e) => setError(errorMessage(e)))
                      }
                    >
                      Disconnect
                    </button>
                    <button
                      className="btn"
                      ref={keepRef}
                      onClick={() => setConfirm("")}
                    >
                      Keep
                    </button>
                  </span>
                ) : (
                  <button className="btn" onClick={() => setConfirm(a.id)}>
                    Disconnect
                  </button>
                )}
              </>
            ) : a.state === "signed_out" ? (
              <button className="btn" onClick={() => setConnect(a)}>
                Sign in again
              </button>
            ) : (
              a.supported && (
                <button className="btn primary" onClick={() => setConnect(a)}>
                  Connect
                </button>
              )
            )}
          </div>
        ))}
      </div>
      <button
        className="btn"
        disabled={looking}
        onClick={() => void load(true)}
      >
        {looking ? "Looking…" : "Look again"}
      </button>
    </Stage>
  );
}
