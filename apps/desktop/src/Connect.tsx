import { invoke } from "@tauri-apps/api/core";
import { useEffect, useRef, useState } from "react";
import { call, errorMessage, type Agent, type TerminalInfo } from "./api";
import { Stage } from "./Stage";
import { XtermView } from "./Terminal";
import { failures } from "./Tasks";

const access =
  "It can read the project you give it. It changes files only in a separate Git copy, and only when you allow it.";
/** What a person must know before connecting, and where the provider says it. */
const about: Record<
  string,
  { disclosures: string[]; page: string; url: string }
> = {
  claude: {
    disclosures: [
      "Tasks count against your own Claude plan or API key.",
      `${access} It cannot run commands here.`,
      "Anthropic's page does not say directly whether an app may start Claude Code with a subscription, so check that this fits your plan.",
    ],
    page: "Claude Code: legal and compliance",
    url: "https://code.claude.com/docs/en/legal-and-compliance",
  },
  codex: {
    disclosures: [
      "Tasks count against your own ChatGPT plan or API key.",
      access,
      "OpenAI recommends API keys for automation. Its page does not mention apps like this one, so check that your plan allows it.",
    ],
    page: "OpenAI: non-interactive mode",
    url: "https://learn.chatgpt.com/docs/non-interactive-mode",
  },
  muse: {
    disclosures: [
      "Tasks count against your own Muse Code plan or API key.",
      `${access} It cannot run commands here. Muse Code can also write to this computer's temporary folder.`,
      "Muse Code plans start in Contributor mode: Meta may train its models on your code and tasks. You can turn that off in Muse Code's own settings.",
      "Meta recommends API keys for scripts. Its page does not mention apps like this one, so check that your plan allows it.",
    ],
    page: "Muse Code: subscriptions",
    url: "https://dev.meta.ai/docs/muse-code/subscriptions",
  },
  agy: {
    disclosures: [
      "Tasks count against the Antigravity limits of your own Google account.",
      `${access} It cannot run commands here.`,
      "The Hive starts Google's own program and never touches your sign-in. Google does not allow other apps to use that sign-in directly.",
    ],
    page: "Antigravity: additional terms",
    url: "https://antigravity.google/terms",
  },
};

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
    [currentAgent, setCurrentAgent] = useState(agent),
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
    [error, setError] = useState(""),
    [message, setMessage] = useState(""),
    [busy, setBusy] = useState(false),
    heading = useRef<HTMLHeadingElement>(null),
    stepHeading = useRef<HTMLElement>(null);
  useEffect(() => {
    stepHeading.current?.focus();
  }, [step]);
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
              setMessage("Signed in.");
              setStep(3);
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
  const name = agent.name,
    { disclosures, page, url } = about[agent.id];
  async function signIn() {
    if (busy) return;
    setBusy(true);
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
    } finally {
      setBusy(false);
    }
  }
  async function testAgent() {
    if (busy) return;
    setBusy(true);
    try {
      const v = await call<{ testId: string }>("agents.test", {
        agentId: agent.id,
      });
      setTestId(v.testId);
      setTest(null);
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }
  async function connect() {
    if (busy) return;
    setBusy(true);
    try {
      await call("agents.connect", { agentId: agent.id, acknowledged: true });
      setConnected(true);
      setError("");
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }
  return (
    <Stage scene="Agent Manager">
      <button className="btn" onClick={back}>
        Back
      </button>
      <h2 ref={heading} tabIndex={-1}>
        Connect {name}
      </h2>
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
                  <span className="step-mark" aria-hidden="true">
                    {n < step ? (
                      <svg width="14" height="14" viewBox="0 0 16 16">
                        <path
                          d="m3 8 3 3 7-7"
                          fill="none"
                          stroke="currentColor"
                          strokeWidth="2"
                        />
                      </svg>
                    ) : (
                      n
                    )}
                  </span>
                  {n < step ? (
                    <button className="step-heading" onClick={() => setStep(n)}>
                      {title}
                      <span className="sr-only">, done</span>
                    </button>
                  ) : (
                    <span
                      ref={
                        open
                          ? (el) => {
                              stepHeading.current = el;
                            }
                          : undefined
                      }
                      tabIndex={open ? -1 : undefined}
                      className="step-heading"
                    >
                      {title}
                    </span>
                  )}
                  {open && (
                    <div className="step-content">
                      {message && <p role="status">{message}</p>}
                      {n === 1 && (
                        <>
                          {currentAgent.installed ? (
                            <p>
                              Found{" "}
                              {currentAgent.version || "the installed program"}
                              {currentAgent.path
                                ? ` at ${currentAgent.path}`
                                : ""}
                              .
                            </p>
                          ) : (
                            <>
                              <p>
                                {name} is a program of its own. Open its
                                official page and follow the steps there, or
                                paste this command into the Terminal of your
                                computer. Then come back and press Look again.
                              </p>
                              <p>
                                <code>
                                  {currentAgent.install_command ||
                                    "Use the provider's official installation instructions."}
                                </code>
                              </p>
                              <button
                                className="btn primary"
                                onClick={() =>
                                  void invoke("open_install", {
                                    agent: agent.id,
                                  }).catch((e) => setError(String(e)))
                                }
                              >
                                Open download page
                              </button>{" "}
                              {currentAgent.install_command && (
                                <button
                                  className="btn"
                                  onClick={() =>
                                    void navigator.clipboard.writeText(
                                      currentAgent.install_command || "",
                                    )
                                  }
                                >
                                  Copy command
                                </button>
                              )}{" "}
                              <button
                                className="btn"
                                disabled={busy}
                                onClick={async () => {
                                  if (busy) return;
                                  setBusy(true);
                                  try {
                                    const rows = await call<Agent[]>(
                                      "agents.list",
                                      { rescan: true },
                                    );
                                    const found = rows.find(
                                      (a) => a.id === agent.id,
                                    );
                                    if (found) setCurrentAgent(found);
                                    if (found?.installed) setStep(2);
                                    else setMessage("Not found yet.");
                                  } catch (e) {
                                    setError(errorMessage(e));
                                  } finally {
                                    setBusy(false);
                                  }
                                }}
                              >
                                Look again
                              </button>
                            </>
                          )}
                          {currentAgent.installed && (
                            <button
                              className="btn primary"
                              onClick={() => {
                                setMessage("");
                                setStep(2);
                              }}
                            >
                              Continue
                            </button>
                          )}
                        </>
                      )}
                      {n === 2 && (
                        <>
                          {check?.signed_in ? (
                            <p role="status">
                              {name} is already signed in on this computer.
                            </p>
                          ) : (
                            <>
                              <p>
                                {check
                                  ? "Not signed in on this computer yet."
                                  : "Checking sign-in status…"}
                              </p>
                              {!terminal && (
                                <button
                                  className="btn primary"
                                  disabled={!check || busy}
                                  onClick={() => void signIn()}
                                >
                                  Open sign-in
                                </button>
                              )}
                              {terminal && (
                                <div className="connect-terminal">
                                  <XtermView
                                    terminalId={terminal.id}
                                    theme={theme}
                                  />
                                </div>
                              )}
                              {terminal && (
                                <p>
                                  The sign-in runs in the provider's own
                                  program. The Hive does not read what you type
                                  here.
                                </p>
                              )}
                            </>
                          )}
                          {check?.signed_in && (
                            <button
                              className="btn primary"
                              onClick={() => setStep(3)}
                            >
                              Continue
                            </button>
                          )}
                        </>
                      )}
                      {n === 3 && (
                        <>
                          {disclosures.map((x) => (
                            <p key={x}>{x}</p>
                          ))}
                          <p>
                            {page}
                            <br />
                            <code className="selectable">{url}</code>
                          </p>
                          <button
                            className="btn"
                            onClick={() =>
                              void navigator.clipboard.writeText(url)
                            }
                          >
                            Copy the address
                          </button>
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
                            disabled={!ack || !check?.signed_in}
                            onClick={() => {
                              setMessage("");
                              setStep(4);
                            }}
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
                            disabled={busy || (!!testId && !test?.done)}
                            onClick={() => void testAgent()}
                          >
                            Test
                          </button>
                          {test && (
                            <p role="status">
                              {test.done
                                ? test.ok
                                  ? test.text
                                  : `${failures[test.failure || "other"] || failures.other}${test.text ? ` ${test.text}` : ""}`
                                : "Testing…"}
                            </p>
                          )}
                          <button
                            className="btn primary"
                            disabled={!ack || !check?.signed_in || busy}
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
    </Stage>
  );
}
