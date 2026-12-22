import { useEffect, useState } from "react";
import { call, errorMessage, type Agent, type TerminalInfo } from "./api";
import { XtermView } from "./Terminal";

export function Connect({
  agent,
  theme,
  back,
  tasks,
}: {
  agent: Agent;
  theme: "dark" | "light";
  back: () => void;
  tasks: () => void;
}) {
  const [step, setStep] = useState(1),
    [check, setCheck] = useState<{
      installed: boolean;
      signed_in: boolean;
    } | null>(null),
    [terminal, setTerminal] = useState<TerminalInfo | null>(null),
    [testId, setTestId] = useState(""),
    [test, setTest] = useState<{
      done: boolean;
      ok: boolean;
      text: string;
      failure: string | null;
    } | null>(null),
    [ack, setAck] = useState(false),
    [connected, setConnected] = useState(false),
    [error, setError] = useState("");
  useEffect(() => {
    if (step !== 2) return;
    let live = true;
    void call<typeof check>("agents.check", { agentId: agent.id })
      .then((v) => {
        if (live) setCheck(v);
      })
      .catch((e) => live && setError(errorMessage(e)));
    return () => {
      live = false;
    };
  }, [step, agent.id]);
  useEffect(() => {
    if (!terminal) return;
    let live = true;
    const timer = window.setInterval(
      () =>
        void call<typeof check>("agents.check", { agentId: agent.id })
          .then(async (v) => {
            if (!live) return;
            setCheck(v);
            if (v?.signed_in) {
              live = false;
              clearInterval(timer);
              await call("terminal.close", { terminalId: terminal.id }).catch(
                () => {},
              );
              setTerminal(null);
            }
          })
          .catch((e) => live && setError(errorMessage(e))),
      2000,
    );
    return () => {
      live = false;
      clearInterval(timer);
      void call("terminal.close", { terminalId: terminal.id }).catch(() => {});
    };
  }, [terminal, agent.id]);
  useEffect(() => {
    if (!testId) return;
    let live = true;
    const poll = async () => {
      try {
        const v = await call<{
          done: boolean;
          ok: boolean;
          text: string;
          failure: string | null;
        }>("agents.test_result", { testId });
        if (!live) return;
        setTest(v);
        if (v.done) clearInterval(timer);
      } catch (e) {
        if (live) setError(errorMessage(e));
      }
    };
    const timer = window.setInterval(() => void poll(), 1000);
    void poll();
    return () => {
      live = false;
      clearInterval(timer);
    };
  }, [testId]);
  const claude = agent.id.toLowerCase().includes("claude"),
    name = claude ? "Claude Code" : "Codex CLI";
  const disclosures = claude
    ? [
        "Tasks count against your own Claude plan or API key.",
        "It can read the project you give it. It changes files only in a separate Git copy, and only when you allow it. It cannot run commands here.",
        "Anthropic's page does not say directly whether an app may start Claude Code with a subscription, so check that this fits your plan.",
      ]
    : [
        "Tasks count against your own ChatGPT plan or API key.",
        "It can read the project you give it. It changes files only in a separate Git copy, and only when you allow it.",
        "OpenAI recommends API keys for automation. Its page does not mention apps like this one, so check that your plan allows it.",
      ];
  const url = claude
    ? "https://code.claude.com/docs/en/legal-and-compliance"
    : "https://learn.chatgpt.com/docs/non-interactive-mode";
  async function signIn() {
    try {
      const t = await call<TerminalInfo>("agents.sign_in", {
        agentId: agent.id,
        cols: 80,
        rows: 24,
      });
      setTerminal(t);
      setError("");
    } catch (e) {
      setError(errorMessage(e));
    }
  }
  async function testAgent() {
    try {
      const v = await call<{ testId: string }>("agents.test", {
        agentId: agent.id,
      });
      setTestId(v.testId);
      setTest(null);
    } catch (e) {
      setError(errorMessage(e));
    }
  }
  async function connect() {
    try {
      await call("agents.connect", { agentId: agent.id, acknowledged: true });
      setConnected(true);
      setError("");
    } catch (e) {
      setError(errorMessage(e));
    }
  }
  return (
    <main className="connect-page">
      <button className="btn" onClick={back}>
        Back
      </button>
      <h2>Connect {name}</h2>
      {connected ? (
        <>
          <p role="status">{name} is connected.</p>
          <div className="actions">
            <button className="btn primary" onClick={tasks}>
              Give it a task
            </button>
            <button className="btn" onClick={back}>
              Back to agents
            </button>
          </div>
        </>
      ) : (
        <ol className="connect-steps">
          {["Install", "Sign in", "Before you connect", "Test"].map(
            (title, i) => {
              const n = i + 1,
                open = step === n;
              return (
                <li
                  key={title}
                  aria-current={open ? "step" : undefined}
                  className={open ? "open" : ""}
                >
                  <button className="step-heading" onClick={() => setStep(n)}>
                    {n < step ? "✓ " : `${n}. `}
                    {title}
                  </button>
                  {open && (
                    <div className="step-content">
                      {n === 1 && (
                        <>
                          {agent.installed ? (
                            <p>
                              Found {agent.version || "the installed program"}
                              {agent.path ? ` at ${agent.path}` : ""}.
                            </p>
                          ) : (
                            <>
                              <p>Install {name} on this computer.</p>
                              <p>
                                <code>
                                  {agent.install_command ||
                                    "Use the provider's official installation instructions."}
                                </code>
                              </p>
                              {agent.install_command && (
                                <button
                                  className="btn"
                                  onClick={() =>
                                    void navigator.clipboard.writeText(
                                      agent.install_command || "",
                                    )
                                  }
                                >
                                  Copy
                                </button>
                              )}{" "}
                              <button
                                className="btn"
                                onClick={() =>
                                  void call<Agent[]>("agents.list", {
                                    rescan: true,
                                  })
                                    .then(() => setStep(2))
                                    .catch((e) => setError(errorMessage(e)))
                                }
                              >
                                Look again
                              </button>
                            </>
                          )}
                          <button
                            className="btn primary"
                            onClick={() => setStep(2)}
                          >
                            Continue
                          </button>
                        </>
                      )}
                      {n === 2 && (
                        <>
                          {check?.signed_in ? (
                            <p role="status">
                              {claude ? "Claude Code" : "Codex"} is already
                              signed in on this computer.
                            </p>
                          ) : (
                            <>
                              <p>
                                {check
                                  ? "Not signed in on this computer yet."
                                  : "Checking sign-in status…"}
                              </p>
                              <button
                                className="btn primary"
                                disabled={!check || !!terminal}
                                onClick={() => void signIn()}
                              >
                                Open sign-in
                              </button>
                              {terminal && (
                                <XtermView
                                  terminalId={terminal.id}
                                  theme={theme}
                                />
                              )}
                            </>
                          )}
                          <button
                            className="btn"
                            disabled={!check?.signed_in && !terminal}
                            onClick={() => setStep(3)}
                          >
                            Continue
                          </button>
                        </>
                      )}
                      {n === 3 && (
                        <>
                          {disclosures.map((x) => (
                            <p key={x}>{x}</p>
                          ))}
                          <p>
                            {claude
                              ? "Claude Code: legal and compliance"
                              : "OpenAI: non-interactive mode"}
                            <br />
                            <code className="selectable">{url}</code>{" "}
                            <button
                              className="btn"
                              onClick={() =>
                                void navigator.clipboard.writeText(url)
                              }
                            >
                              Copy
                            </button>
                          </p>
                          <label className="check-line">
                            <input
                              type="checkbox"
                              checked={ack}
                              onChange={(e) => setAck(e.target.checked)}
                            />
                            I understand
                          </label>
                          <button
                            className="btn primary"
                            disabled={!ack}
                            onClick={() => setStep(4)}
                          >
                            Continue
                          </button>
                        </>
                      )}
                      {n === 4 && (
                        <>
                          <p>
                            This optional test uses a little of your plan in an
                            empty temporary folder.
                          </p>
                          <button
                            className="btn"
                            disabled={!!testId && !test?.done}
                            onClick={() => void testAgent()}
                          >
                            Test
                          </button>
                          {test && (
                            <p role="status">
                              {test.done
                                ? test.ok
                                  ? test.text
                                  : test.failure || test.text
                                : "Testing…"}
                            </p>
                          )}
                          <button
                            className="btn primary"
                            disabled={!ack}
                            onClick={() => void connect()}
                          >
                            Connect
                          </button>
                        </>
                      )}
                    </div>
                  )}
                </li>
              );
            },
          )}
        </ol>
      )}
      {error && (
        <p role="alert" className="error">
          {error}
        </p>
      )}
    </main>
  );
}
