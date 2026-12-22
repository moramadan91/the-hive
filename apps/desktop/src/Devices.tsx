import { useEffect, useRef, useState } from "react";
import qrcode from "qrcode-generator";
import { Stage } from "./Stage";
import { call, errorMessage, type RemoteStatus } from "./api";

export const PHONE_APP_READY = false;
const preview =
  (window as Window & { __HIVE_PREVIEW__?: boolean }).__HIVE_PREVIEW__ === true;
const platform = (value: "ios" | "android") =>
  value === "ios" ? "iPhone" : "Android";
function QR({ offer }: { offer: string }) {
  const code = qrcode(0, "M");
  code.addData(offer);
  code.make();
  const count = code.getModuleCount(),
    quiet = 4,
    size = count + quiet * 2;
  let d = "";
  for (let y = 0; y < count; y++)
    for (let x = 0; x < count; x++)
      if (code.isDark(y, x)) d += `M${x + quiet} ${y + quiet}h1v1h-1z`;
  return (
    <svg
      role="img"
      aria-label="Pairing QR code"
      viewBox={`0 0 ${size} ${size}`}
    >
      <path d={d} fill="#111" />
    </svg>
  );
}
export function Devices({ navigate }: { navigate: (area: string) => void }) {
  const [status, setStatus] = useState<RemoteStatus | null>(null),
    [error, setError] = useState(""),
    [loadError, setLoadError] = useState(""),
    [now, setNow] = useState(Date.now()),
    [remove, setRemove] = useState(""),
    [busy, setBusy] = useState(false);
  const denyRef = useRef<HTMLButtonElement>(null),
    mounted = useRef(true);
  async function load() {
    try {
      const next = await call<RemoteStatus>("remote.status");
      if (mounted.current) {
        setStatus(next);
        setLoadError("");
      }
    } catch (e) {
      if (mounted.current) setLoadError(errorMessage(e));
    }
  }
  useEffect(() => {
    mounted.current = true;
    void load();
    const tick = setInterval(() => setNow(Date.now()), 1000);
    return () => {
      mounted.current = false;
      clearInterval(tick);
    };
  }, []);
  const pairing = status?.pairing;
  useEffect(() => {
    const timer = window.setInterval(() => void load(), pairing ? 1000 : 5000);
    return () => clearInterval(timer);
  }, [!!pairing]);
  // The safe answer gets the focus, once, when the question appears.
  useEffect(() => {
    if (pairing?.state === "confirm") denyRef.current?.focus();
  }, [pairing?.state]);
  async function action(method: string, fields: Record<string, unknown> = {}) {
    if (busy) return;
    setBusy(true);
    try {
      setStatus(await call<RemoteStatus>(method, fields));
      setError("");
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }
  const left = pairing
    ? Math.max(0, Math.ceil((Date.parse(pairing.expires_at) - now) / 1000))
    : 0;
  const why =
    pairing?.error === "expired"
      ? "The code expired."
      : pairing?.error === "wrong_proof"
        ? "The phone did not prove that it scanned this code."
        : "The Hive could not reach the internet.";
  const time = `${Math.floor(left / 60)}:${String(left % 60).padStart(2, "0")}`;
  return (
    <Stage scene="Devices and Remote Access">
      <h2>Devices</h2>
      <p>
        Give your agents work from your phone. The work runs here, and only
        phones that you allow can ask for it.
      </p>
      <div className="sr-only" aria-live="polite">
        {pairing?.state === "waiting"
          ? "Waiting for the phone to scan the code"
          : pairing?.state === "confirm"
            ? `Allow ${pairing.phone?.name}?`
            : ""}
      </div>
      {(error || loadError) && (
        <p className="error" role="alert">
          {error || loadError}
        </p>
      )}
      {status && !status.signed_in && (
        <>
          <p>Sign in first. Your phone uses the same account.</p>
          <button className="btn primary" onClick={() => navigate("Account")}>
            Sign in
          </button>
        </>
      )}
      {status?.signed_in && (
        <div className="device-settings">
          <section>
            <h3>Phones</h3>
            {status.phones.map((phone) => (
              <div className="device-row" key={phone.id}>
                {remove === phone.id ? (
                  <>
                    <span role="status">
                      Remove {phone.name}? To use it again, pair it again.
                    </span>
                    <button
                      className="btn danger"
                      onClick={() => {
                        setRemove("");
                        void action("remote.remove_phone", {
                          phoneId: phone.id,
                        });
                      }}
                    >
                      Remove
                    </button>
                    <button
                      className="btn"
                      autoFocus
                      onClick={() => setRemove("")}
                    >
                      Keep
                    </button>
                  </>
                ) : (
                  <>
                    <span>
                      <b>{phone.name}</b>
                      <small>
                        {platform(phone.platform)}, paired{" "}
                        {new Date(phone.paired_at).toLocaleDateString()}
                      </small>
                    </span>
                    <button className="btn" onClick={() => setRemove(phone.id)}>
                      Remove
                    </button>
                  </>
                )}
              </div>
            ))}
            {!pairing && (
              <div className="device-row">
                <span className="muted">
                  {PHONE_APP_READY || preview
                    ? status.phones.length
                      ? "Add another phone with the same account."
                      : "No phone is paired yet."
                    : "The phone app is not out yet. You will pair it here."}
                </span>
                {(PHONE_APP_READY || preview) && (
                  <button
                    className="btn primary"
                    disabled={busy}
                    onClick={() => void action("remote.pair_start")}
                  >
                    Pair a phone
                  </button>
                )}
              </div>
            )}
            {pairing?.state === "waiting" && pairing.offer && (
              <div className="pairing">
                <QR offer={pairing.offer} />
                <div>
                  <b>Scan this with The Hive on your phone</b>
                  <span className="muted">The code ends in {time}</span>
                  <button
                    className="btn"
                    onClick={() => void action("remote.pair_cancel")}
                  >
                    Cancel
                  </button>
                </div>
              </div>
            )}
            {pairing?.state === "confirm" && pairing.phone && (
              <div
                className="device-row"
                role="group"
                aria-label="Allow this phone?"
              >
                <span>
                  <b>Allow {pairing.phone.name}?</b>
                  <small>
                    {platform(pairing.phone.platform)}. Allow it only if you
                    scanned the code yourself.
                  </small>
                </span>
                <button
                  className="btn"
                  ref={denyRef}
                  onClick={() =>
                    void action("remote.pair_answer", { accept: false })
                  }
                >
                  Don't allow
                </button>
                <button
                  className="btn primary"
                  onClick={() =>
                    void action("remote.pair_answer", { accept: true })
                  }
                >
                  Allow
                </button>
              </div>
            )}
            {pairing?.state === "failed" && (
              <div className="device-row">
                <span role="status">{why}</span>
                <button
                  className="btn"
                  onClick={() => void action("remote.pair_cancel")}
                >
                  Close
                </button>
                <button
                  className="btn primary"
                  disabled={busy}
                  onClick={() => void action("remote.pair_start")}
                >
                  New code
                </button>
              </div>
            )}
          </section>
          <section>
            <h3 id="phone-policy">What phones may start</h3>
            <div
              className="segmented"
              role="radiogroup"
              aria-labelledby="phone-policy"
            >
              {(
                [
                  ["read_only", "Read only"],
                  ["standard", "Read and change files"],
                ] as const
              ).map(([policy, label]) => (
                <label key={policy}>
                  <input
                    type="radio"
                    name="phone-policy"
                    checked={status.policy === policy}
                    onChange={() =>
                      void action("remote.set_policy", { policy })
                    }
                  />
                  {label}
                </label>
              ))}
            </div>
            <small>
              {status.policy === "standard"
                ? "Changes happen in a separate copy. Your files stay as they are until you bring the changes over."
                : "Agents can look and answer. They cannot change your files."}
            </small>
          </section>
          <section>
            <h3>Projects phones can use</h3>
            {!status.projects.length && (
              <span className="muted">Add a project first.</span>
            )}
            {status.projects.map((project) => (
              <label className="check-line" key={project.id}>
                <input
                  type="checkbox"
                  checked={project.enabled}
                  onChange={(e) =>
                    void action("remote.set_project", {
                      projectId: project.id,
                      enabled: e.target.checked,
                    })
                  }
                />
                {project.name}
              </label>
            ))}
            <small>
              For these projects, the cloud gets the project name, a short task
              title, the status and the agent's answer. A title or an answer can
              name a file or quote code. Your files, full folder paths and logs
              stay here.
            </small>
          </section>
        </div>
      )}
    </Stage>
  );
}
