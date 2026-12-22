import { useEffect, useRef, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { Icon } from "./icons";

export type SpeechStatus = {
  ready: boolean;
  downloading: boolean;
  received: number;
  size: number;
  error: string | null;
};
export const speechStatus = () => invoke<SpeechStatus>("speech_status");
const RATE = 16000;
const MAX_SECONDS = 600;
const mb = (bytes: number) => Math.round(bytes / 1e6);

/** Any recording the web view can play, as 16 kHz mono samples. */
async function samples(recording: Blob) {
  const sound = await new OfflineAudioContext(1, 1, RATE).decodeAudioData(
    await recording.arrayBuffer(),
  );
  const mono = new Float32Array(sound.length);
  for (let c = 0; c < sound.numberOfChannels; c++) {
    const channel = sound.getChannelData(c);
    for (let i = 0; i < mono.length; i++)
      mono[i] += channel[i] / sound.numberOfChannels;
  }
  return new Uint8Array(mono.buffer);
}

/** Speak a task instead of typing it. `onText` gets each finished recording. */
export function Mic({ onText }: { onText: (text: string) => void }) {
  const [state, setState] = useState<"idle" | "recording" | "writing">("idle"),
    [seconds, setSeconds] = useState(0),
    [model, setModel] = useState<SpeechStatus | null>(null),
    [offer, setOffer] = useState(false),
    [error, setError] = useState(""),
    [blocked, setBlocked] = useState(false);
  const recorder = useRef<MediaRecorder | null>(null),
    starting = useRef(false),
    alive = useRef(true),
    deliver = useRef(onText);
  deliver.current = onText;
  useEffect(() => {
    alive.current = true;
    void speechStatus()
      .then((next) => {
        setModel(next);
        // A download goes on while the person looks at another page.
        if (next.downloading) setOffer(true);
      })
      .catch(() => {});
    return () => {
      alive.current = false;
      recorder.current?.stream.getTracks().forEach((track) => track.stop());
    };
  }, []);
  useEffect(() => {
    if (!model?.downloading) return;
    const timer = setInterval(
      () =>
        void speechStatus()
          .then(setModel)
          .catch(() => {}),
      500,
    );
    return () => clearInterval(timer);
  }, [model?.downloading]);
  useEffect(() => {
    if (state !== "recording") return;
    const began = Date.now();
    setSeconds(0);
    const timer = setInterval(() => {
      const now = Math.floor((Date.now() - began) / 1000);
      setSeconds(now);
      if (now >= MAX_SECONDS) recorder.current?.stop();
    }, 250);
    return () => clearInterval(timer);
  }, [state]);

  async function record() {
    if (starting.current) return;
    starting.current = true;
    setError("");
    setBlocked(false);
    try {
      const status = await speechStatus();
      setModel(status);
      if (!status.ready) {
        setOffer(true);
        return;
      }
      setOffer(false);
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: true, noiseSuppression: true },
      });
      if (!alive.current) {
        stream.getTracks().forEach((track) => track.stop());
        return;
      }
      const next = new MediaRecorder(stream);
      const parts: Blob[] = [];
      next.ondataavailable = (e) => parts.push(e.data);
      next.onstop = () => {
        stream.getTracks().forEach((track) => track.stop());
        if (alive.current) void write(new Blob(parts, { type: next.mimeType }));
      };
      next.start();
      recorder.current = next;
      setState("recording");
    } catch (e) {
      const name = e instanceof DOMException ? e.name : "";
      setBlocked(name === "NotAllowedError");
      setError(
        name === "NotAllowedError"
          ? "The Hive may not use the microphone yet."
          : name === "NotFoundError"
            ? "No microphone was found."
            : "The microphone could not start.",
      );
    } finally {
      starting.current = false;
    }
  }
  async function write(recording: Blob) {
    setState("writing");
    try {
      const text = await invoke<string>(
        "speech_text",
        await samples(recording),
      );
      if (!alive.current) return;
      if (text) deliver.current(text);
      else setError("Nothing was heard. Try again closer to the microphone.");
    } catch (e) {
      if (alive.current)
        setError(
          typeof e === "string"
            ? e
            : "The recording could not be turned into text.",
        );
    } finally {
      if (alive.current) setState("idle");
    }
  }
  async function download() {
    await invoke("speech_download").catch((e) => setError(String(e)));
    setModel(await speechStatus());
  }

  const label =
    state === "recording"
      ? "Stop and write it down"
      : state === "writing"
        ? "Writing it down"
        : "Speak the task";
  return (
    <>
      <div className="mic" data-state={state}>
        {state !== "idle" && (
          <span role="status">
            {state === "writing" ? (
              "Writing…"
            ) : (
              <>
                <span className="sr-only">Recording</span>
                <span aria-hidden="true">
                  {Math.floor(seconds / 60)}:
                  {String(seconds % 60).padStart(2, "0")}
                </span>
              </>
            )}
          </span>
        )}
        <button
          type="button"
          className="mic-button"
          aria-label={label}
          title={label}
          disabled={state === "writing"}
          onClick={() =>
            state === "recording" ? recorder.current?.stop() : void record()
          }
        >
          <Icon name={state === "recording" ? "Stop" : "Mic"} />
        </button>
      </div>
      {offer && model && (
        <div className="mic-note" role="group" aria-label="Speech model">
          {model.ready ? (
            <p role="status">
              The speech model is ready. Press the microphone and speak.
            </p>
          ) : model.downloading ? (
            <>
              <p>
                Downloading the speech model, {mb(model.received)} of{" "}
                {mb(model.size)} MB. You can keep working.
              </p>
              <progress
                aria-label="Speech model download"
                value={model.received}
                max={model.size}
              />
              <button
                type="button"
                className="btn"
                onClick={() => void invoke("speech_stop")}
              >
                Pause
              </button>
            </>
          ) : (
            <>
              <p>
                To write down what you say, The Hive needs a speech model. It is{" "}
                {mb(model.size)} MB and downloads once. It understands Arabic
                dialects, English and many other languages. What you say never
                leaves this computer.
              </p>
              {model.error && (
                <p role="alert" className="error">
                  {model.error}
                </p>
              )}
              <button
                type="button"
                className="btn primary"
                onClick={() => void download()}
              >
                {model.received
                  ? `Continue, ${mb(model.received)} MB done`
                  : "Download"}
              </button>
              <button
                type="button"
                className="btn"
                onClick={() => setOffer(false)}
              >
                Not now
              </button>
            </>
          )}
        </div>
      )}
      {error && (
        <div className="mic-note" role="alert">
          <p className="error">{error}</p>
          {blocked && (
            <button
              type="button"
              className="btn"
              onClick={() =>
                void invoke("open_privacy", { page: "microphone" })
              }
            >
              Open microphone settings
            </button>
          )}
        </div>
      )}
    </>
  );
}

/** Settings: shows the model and gives its space back. */
export function SpeechSettings() {
  const [model, setModel] = useState<SpeechStatus | null>(null),
    [error, setError] = useState("");
  const load = () =>
    speechStatus()
      .then(setModel)
      .catch(() => {});
  useEffect(() => {
    void load();
    const timer = setInterval(() => void load(), 2000);
    return () => clearInterval(timer);
  }, []);
  if (!model) return null;
  const act = (command: string) => () =>
    void invoke(command)
      .then(() => setError(""))
      .catch((e) => setError(String(e)))
      .then(load);
  const stored = model.ready ? model.size : model.received;
  return (
    <section className="settings">
      <h2>Speech to text</h2>
      <p>
        {model.ready
          ? `The speech model is on this computer, ${mb(model.size)} MB.`
          : model.downloading
            ? `Downloading, ${mb(model.received)} of ${mb(model.size)} MB.`
            : stored
              ? `The download is paused at ${mb(stored)} of ${mb(model.size)} MB.`
              : `No speech model yet. The microphone in Task Queue needs it, ${mb(model.size)} MB.`}
      </p>
      <div className="actions">
        {!model.ready && (
          <button
            className="btn"
            onClick={act(model.downloading ? "speech_stop" : "speech_download")}
          >
            {model.downloading ? "Pause" : stored ? "Continue" : "Download"}
          </button>
        )}
        {stored > 0 && !model.downloading && (
          <button className="btn" onClick={act("speech_remove")}>
            Remove the model
          </button>
        )}
      </div>
      {(error || model.error) && (
        <p role="alert" className="error">
          {error || model.error}
        </p>
      )}
    </section>
  );
}
