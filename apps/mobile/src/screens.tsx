import { useEffect, useRef, useState } from "react";
import { Linking, Switch, Text, View } from "react-native";
import { CameraView, useCameraPermissions } from "expo-camera";
import type { Cloud, Computer, Overview, Signed, Task } from "./cloud.ts";
import {
  Button,
  Card,
  Choice,
  Field,
  Heading,
  Link,
  Loading,
  Logo,
  Problem,
  Row,
  Screen,
  Status,
  Words,
  useColors,
} from "./ui.tsx";
import { storage } from "./storage.ts";

const SITE = "https://thehive-app.vercel.app";
const words = (error: unknown) =>
  error instanceof Error ? error.message : "Something went wrong.";
/** Asks again every few seconds, never twice at once, and only in front. */
export function usePoll(run: () => Promise<unknown>, ms: number, on: boolean) {
  const latest = useRef(run);
  latest.current = run;
  useEffect(() => {
    if (!on) return;
    let live = true;
    let timer: ReturnType<typeof setTimeout>;
    const next = async () => {
      await latest.current().catch(() => {});
      if (live) timer = setTimeout(next, ms);
    };
    void next();
    return () => {
      live = false;
      clearTimeout(timer);
    };
  }, [ms, on]);
}

export function SignIn({
  cloud,
  notice,
  done,
  demo,
}: {
  cloud: Cloud;
  notice: string;
  done: () => void;
  demo: () => void;
}) {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [shown, setShown] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(notice);
  async function go() {
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      await cloud.signIn(email, password);
      done();
    } catch (e) {
      setError(words(e));
      setBusy(false);
    }
  }
  return (
    <Screen>
      <View style={{ gap: 16, paddingTop: 40, paddingBottom: 8 }}>
        <Logo size={56} />
        <Words big>Sign in to The Hive</Words>
        <Words muted>
          Use the same account as on your computer. Then ask your agents for
          work from here.
        </Words>
      </View>
      <Card>
        <Field
          label="Email"
          value={email}
          onChangeText={setEmail}
          autoCapitalize="none"
          autoCorrect={false}
          autoComplete="email"
          textContentType="username"
          keyboardType="email-address"
        />
        <Field
          label="Password"
          value={password}
          onChangeText={setPassword}
          secureTextEntry={!shown}
          autoCapitalize="none"
          autoCorrect={false}
          autoComplete="current-password"
          textContentType="password"
          onSubmitEditing={() => email && password && void go()}
        />
        <Link
          title={shown ? "Hide password" : "Show password"}
          onPress={() => setShown(!shown)}
        />
        <Problem>{error}</Problem>
        <Button
          title="Sign in"
          busy={busy}
          disabled={!email.trim() || !password}
          onPress={() => void go()}
        />
      </Card>
      <Link
        title="Create an account"
        onPress={() => void Linking.openURL(`${SITE}/signup`)}
      />
      <Link
        title="Forgot password"
        onPress={() => void Linking.openURL(`${SITE}/reset`)}
      />
      <Link title="Try the demo without an account" onPress={demo} />
      <Link
        title="Privacy policy"
        onPress={() => void Linking.openURL(`${SITE}/privacy`)}
      />
    </Screen>
  );
}

export function Pair({
  cloud,
  front,
  done,
  back,
  signOut,
}: {
  cloud: Cloud;
  front: boolean;
  done: () => void;
  back?: () => void;
  signOut: () => void;
}) {
  const [code, setCode] = useState("");
  const [state, setState] = useState<"start" | "camera" | "sending" | "asked">(
    "start",
  );
  const [error, setError] = useState("");
  const [permission, ask] = useCameraPermissions();
  const scanned = useRef(false);
  usePoll(
    async () => {
      try {
        const answer = await cloud.pairing();
        if (answer === "confirmed") done();
        else if (answer === "waiting") setState("asked");
        else if (state === "asked") setState("start");
      } catch (e) {
        setError(words(e));
        setState("start");
      }
    },
    2000,
    front && (state === "start" || state === "asked"),
  );
  async function claim(text: string) {
    setState("sending");
    setError("");
    try {
      await cloud.claim(text);
      setCode("");
      setState("asked");
    } catch (e) {
      setError(words(e));
      setState("start");
    }
  }
  async function scan() {
    setError("");
    const allowed = permission?.granted || (await ask()).granted;
    if (!allowed) {
      setError(
        "The camera is not allowed. Turn it on in the settings of your phone, or paste the code.",
      );
      return;
    }
    scanned.current = false;
    setState("camera");
  }
  if (state === "asked")
    return (
      <Screen title="Say yes on your computer">
        <Words>
          Your computer now shows the name of this phone. Allow it there to
          finish.
        </Words>
        <Loading />
        <Problem>{error}</Problem>
      </Screen>
    );
  return (
    <Screen title="Pair your computer" back={back}>
      <Words>
        On your computer, open The Hive, go to Devices and press Pair a phone.
      </Words>
      {state === "camera" ? (
        <>
          <CameraView
            style={{ height: 320, borderRadius: 14, overflow: "hidden" }}
            barcodeScannerSettings={{ barcodeTypes: ["qr"] }}
            onBarcodeScanned={({ data }) => {
              // The camera reports the same code many times.
              if (scanned.current) return;
              scanned.current = true;
              void claim(data);
            }}
          />
          <Button quiet title="Cancel" onPress={() => setState("start")} />
        </>
      ) : (
        <Button
          title="Scan the code"
          busy={state === "sending"}
          onPress={() => void scan()}
        />
      )}
      <Problem>{error}</Problem>
      <Card>
        <Field
          label="Or paste the code"
          value={code}
          onChangeText={setCode}
          multiline
          autoCapitalize="none"
          autoCorrect={false}
        />
        <Button
          quiet
          title="Pair"
          disabled={!code.trim() || state === "sending"}
          onPress={() => void claim(code)}
        />
      </Card>
      {!back && <Link title="Sign out" onPress={signOut} />}
    </Screen>
  );
}

function seen(computer: Computer) {
  if (computer.online) return "Online";
  if (!computer.last_seen_at) return "Offline";
  return `Offline, last seen ${when(computer.last_seen_at)}`;
}
const when = (at: string) =>
  new Date(at).toLocaleString(undefined, {
    dateStyle: "medium",
    timeStyle: "short",
  });

export function Home({
  view,
  computer,
  choose,
  problem,
  reload,
  open,
}: {
  view: Overview | null;
  computer: Computer | undefined;
  choose: (id: string) => void;
  problem: string;
  reload: () => Promise<unknown>;
  open: (page: "new" | "settings" | "pair" | Task) => void;
}) {
  const c = useColors();
  const [busy, setBusy] = useState(false);
  const tasks = view?.tasks.filter((x) => x.computer_id === computer?.id) ?? [];
  return (
    <Screen
      title={computer?.name ?? "The Hive"}
      action={<Link title="Settings" onPress={() => open("settings")} />}
      refresh={{
        busy,
        run: () => {
          setBusy(true);
          void reload().finally(() => setBusy(false));
        },
      }}
      footer={
        computer && <Button title="New task" onPress={() => open("new")} />
      }
    >
      <Problem>{problem}</Problem>
      {!view ? (
        !problem && <Loading />
      ) : !computer ? (
        <>
          <Words>No computer is paired with this phone.</Words>
          <Button title="Pair a computer" onPress={() => open("pair")} />
        </>
      ) : (
        <>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
            <View
              style={{
                width: 8,
                height: 8,
                borderRadius: 4,
                backgroundColor: computer.online ? c.done : c.muted,
              }}
            />
            <Text style={{ color: c.muted, fontSize: 16, flexShrink: 1 }}>
              {seen(computer)}
            </Text>
          </View>
          {view.computers.length > 1 && (
            <Choice
              label="Computer"
              value={computer.id}
              options={view.computers}
              onChange={choose}
            />
          )}
          {view.waiting.map((x) => (
            <Row
              key={x.id}
              title={x.title}
              status="WAITING"
              detail={`Not started. Waits until ${when(x.expires_at)}`}
            />
          ))}
          {tasks.map((x) => (
            <Row
              key={x.id}
              title={x.title}
              status={x.status}
              detail={`${x.project}, ${when(x.created_at)}`}
              onPress={() => open(x)}
            />
          ))}
          {!tasks.length && !view.waiting.length && (
            <Words muted>
              {computer.projects.length
                ? "No tasks yet. Tasks of the projects you share with your phone show up here."
                : "No project is open to phones yet. On your computer, open Devices and turn one on."}
            </Words>
          )}
        </>
      )}
    </Screen>
  );
}

const agents = [
  { id: "", name: "Automatic" },
  { id: "claude", name: "Claude Code" },
  { id: "codex", name: "Codex" },
  { id: "muse", name: "Muse Code" },
  { id: "agy", name: "Antigravity" },
];
/** Sends one request and follows it until the computer has answered. */
function useRequest(
  cloud: Cloud,
  front: boolean,
  accepted: (taskId: string | null) => void,
) {
  const [signed, setSigned] = useState<Signed | null>(null);
  const [state, setState] = useState<"idle" | "sending" | "waiting">("idle");
  const [error, setError] = useState("");
  const changed = useRef(false);
  usePoll(
    async () => {
      const answer = await cloud.answer(signed!.request_id);
      if (answer.state === "waiting") return;
      setSigned(null);
      setState("idle");
      if (answer.state === "refused") setError(answer.message);
      else accepted(answer.task_id);
    },
    1500,
    front && state === "waiting",
  );
  return {
    state,
    error,
    /** After a lost connection the same signed request goes out again. */
    async send(make: () => Signed) {
      setState("sending");
      setError("");
      try {
        let next = signed;
        if (next && changed.current) {
          if (await cloud.arrived(next)) {
            setSigned(null);
            setState("idle");
            setError(
              "Your first request did reach your computer. Send again to ask for this one too.",
            );
            return;
          }
          next = null;
        }
        next ??= make();
        changed.current = false;
        setSigned(next);
        await cloud.send(next);
        setState("waiting");
      } catch (e) {
        setError(words(e));
        setState("idle");
      }
    },
    /** The person changed the request, so it is a new one. */
    reset() {
      changed.current = true;
      setError("");
    },
  };
}

export function NewTask({
  cloud,
  computer,
  front,
  back,
  started,
}: {
  cloud: Cloud;
  computer: Computer;
  front: boolean;
  back: () => void;
  started: (taskId: string | null) => void;
}) {
  const c = useColors();
  const [picked, setProject] = useState("");
  // A project can be shared or closed while this page is open.
  const project = (
    computer.projects.find((x) => x.id === picked) ?? computer.projects[0]
  )?.id;
  const [agent, setAgent] = useState("");
  const [text, setText] = useState("");
  const [edit, setEdit] = useState(false);
  const [asking, setAsking] = useState(false);
  const request = useRequest(cloud, front, started);
  const send = () =>
    void request.send(() =>
      cloud.sign(computer.id, {
        type: "agent_task_request",
        project_id: project!,
        agent_id: agent || null,
        task: {
          title: text.trim().split("\n")[0]!.slice(0, 200),
          description: text.trim(),
          acceptance_criteria: ["The task above is done."],
        },
        requested_policy: edit ? "standard" : "read_only",
      }),
    );
  if (request.state === "waiting")
    return (
      <Screen title="Waiting for your computer" back={back}>
        <Words>{text}</Words>
        <Words muted>
          {computer.online
            ? "Not started yet. Your computer answers in a moment."
            : `${computer.name} is offline. The task has not started. It waits up to 24 hours for your computer.`}
        </Words>
        <Loading />
      </Screen>
    );
  if (!computer.projects.length)
    return (
      <Screen title="New task" back={back}>
        <Words>
          No project is open to phones yet. On your computer, open Devices and
          turn one on.
        </Words>
      </Screen>
    );
  if (asking)
    return (
      <Screen title="Before your first task" back={() => setAsking(false)}>
        <Words>
          Your task goes through The Hive to your computer. There, the agent you
          connected sends it, with the project files it needs, to its own
          company: Anthropic for Claude Code, OpenAI for Codex, Meta for Muse
          Code or Google for Antigravity.
        </Words>
        <Words>
          This happens under your own account with that company. Do not send
          anything it should not see.
        </Words>
        <Link
          title="Privacy policy"
          onPress={() => void Linking.openURL(`${SITE}/privacy`)}
        />
        <Button
          title="Agree and send"
          onPress={() => {
            void storage.set("hive.ai_agreed", "yes").catch(() => {});
            setAsking(false);
            send();
          }}
        />
        <Button quiet title="Do not send" onPress={() => setAsking(false)} />
      </Screen>
    );
  const change =
    <T,>(set: (value: T) => void) =>
    (value: T) => {
      set(value);
      request.reset();
    };
  return (
    <Screen
      title="New task"
      back={back}
      footer={
        <Button
          title="Send task"
          busy={request.state === "sending"}
          disabled={!text.trim()}
          onPress={() =>
            void storage.get("hive.ai_agreed").then(
              (agreed) => (agreed ? send() : setAsking(true)),
              () => setAsking(true),
            )
          }
        />
      }
    >
      <Field
        label="Task"
        value={text}
        onChangeText={change(setText)}
        multiline
        maxLength={20_000}
        placeholder="Explain how sign-in works in this project"
      />
      <Problem>{request.error}</Problem>
      <Choice
        label="Project"
        value={project!}
        options={computer.projects}
        onChange={change(setProject)}
      />
      <Choice
        label="Agent"
        value={agent}
        options={agents}
        onChange={change(setAgent)}
      />
      <View style={{ flexDirection: "row", alignItems: "center", gap: 14 }}>
        <View style={{ flex: 1, gap: 2 }}>
          <Words>May change files</Words>
          <Words muted>
            Always in a separate copy. Your computer has to allow it too.
          </Words>
        </View>
        <Switch
          accessibilityLabel="May change files, in a separate copy"
          value={edit}
          onValueChange={change(setEdit)}
          trackColor={{ true: c.solid }}
        />
      </View>
    </Screen>
  );
}

const ended = [
  "COMPLETED",
  "FAILED",
  "CANCELLED",
  "BLOCKED",
  "REVIEW_REQUIRED",
];
export function TaskPage({
  cloud,
  task,
  front,
  back,
  reload,
  started,
}: {
  cloud: Cloud;
  task: Task;
  front: boolean;
  back: () => void;
  reload: () => Promise<unknown>;
  started: (taskId: string | null) => void;
}) {
  const [result, setResult] = useState<string | null>(null);
  const [loaded, setLoaded] = useState(false);
  const over = ended.includes(task.status);
  const request = useRequest(cloud, front, (id) => {
    void reload();
    if (id && id !== task.id) started(id);
  });
  usePoll(
    async () => {
      setResult(await cloud.result(task.id));
      // An empty answer only counts once the task has ended.
      setLoaded(over);
    },
    4000,
    // The last words arrive just after the last status.
    front && (!over || !result),
  );
  const control = (action: "cancel" | "retry") =>
    void request.send(() =>
      cloud.sign(task.computer_id, {
        type: "task_control",
        task_id: task.id,
        action,
      }),
    );
  return (
    <Screen
      back={back}
      footer={
        <Button
          quiet={!over}
          title={
            request.state === "waiting"
              ? "Waiting for your computer"
              : over
                ? "Run again"
                : "Stop"
          }
          busy={request.state !== "idle"}
          onPress={() => control(over ? "retry" : "cancel")}
        />
      }
    >
      <Words big>{task.title}</Words>
      <Status status={task.status} />
      <Words muted>{`${task.project}, ${when(task.created_at)}`}</Words>
      <Problem>{request.error}</Problem>
      {result ? (
        <Card>
          <Text selectable>
            <Words>{result}</Words>
          </Text>
        </Card>
      ) : over && loaded ? (
        <Words muted>
          The agent left no words. See the task on your computer.
        </Words>
      ) : (
        <Loading />
      )}
    </Screen>
  );
}

export function Settings({
  cloud,
  computers,
  lock,
  setLock,
  pair,
  signOut,
  deleted,
  back,
}: {
  cloud: Cloud;
  computers: Computer[];
  lock: boolean;
  setLock: (on: boolean) => Promise<string>;
  pair: () => void;
  signOut: () => void;
  deleted: () => void;
  back: () => void;
}) {
  const c = useColors();
  const [error, setError] = useState("");
  const [asking, setAsking] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const demo = cloud.email() === null;
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState("");
  async function remove() {
    if (busy) return;
    setBusy(true);
    setFailed("");
    try {
      await cloud.deleteAccount(password);
      deleted();
    } catch (e) {
      setFailed(words(e));
      setBusy(false);
    }
  }
  return (
    <Screen title="Settings" back={back}>
      <Card>
        <Words>{demo ? "Demo, no account" : cloud.email()!}</Words>
        <Words muted>{`This phone is called ${cloud.deviceName}.`}</Words>
      </Card>
      <Heading>Computers</Heading>
      {computers.map((x) => (
        <Card key={x.id}>
          <Words>{x.name}</Words>
          <Words muted>{seen(x)}</Words>
        </Card>
      ))}
      {!demo && (
        <>
          <Button quiet title="Pair another computer" onPress={pair} />
          <Words muted>
            To unpair, remove this phone under Devices on that computer.
          </Words>
        </>
      )}
      <Heading>Lock</Heading>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 14 }}>
        <View style={{ flex: 1 }}>
          <Words>
            Ask for Face ID, fingerprint or passcode to open the app
          </Words>
        </View>
        <Switch
          accessibilityLabel="Lock the app"
          value={lock}
          onValueChange={(on) => void setLock(on).then(setError)}
          trackColor={{ true: c.solid }}
        />
      </View>
      <Problem>{error}</Problem>
      <Heading>About</Heading>
      <Words muted>
        The Hive is free and open source. There is nothing to buy.
      </Words>
      <Link
        title="Privacy policy"
        onPress={() => void Linking.openURL(`${SITE}/privacy`)}
      />
      <Link
        title="Terms"
        onPress={() => void Linking.openURL(`${SITE}/terms`)}
      />
      <Heading>Account</Heading>
      {demo ? (
        <Button quiet title="Leave the demo" onPress={signOut} />
      ) : asking ? (
        <>
          <Words>
            This phone forgets your account and every pairing. You pair again
            after the next sign-in.
          </Words>
          <Button title="Sign out" onPress={signOut} />
          <Button quiet title="Stay" onPress={() => setAsking(false)} />
        </>
      ) : (
        <Button quiet title="Sign out" onPress={() => setAsking(true)} />
      )}
      {demo ? null : deleting ? (
        <>
          <Words>
            This deletes your account, its devices and everything The Hive
            stores online. It cannot be undone. Files and projects on your
            computer stay.
          </Words>
          <Field
            label="Password"
            value={password}
            onChangeText={setPassword}
            secureTextEntry
            autoCapitalize="none"
            autoCorrect={false}
            autoComplete="current-password"
            textContentType="password"
          />
          <Problem>{failed}</Problem>
          <Button
            title="Delete my account"
            busy={busy}
            disabled={!password}
            onPress={() => void remove()}
          />
          <Button
            quiet
            title="Keep my account"
            disabled={busy}
            onPress={() => {
              setDeleting(false);
              setPassword("");
              setFailed("");
            }}
          />
        </>
      ) : (
        <Button
          quiet
          title="Delete account"
          onPress={() => setDeleting(true)}
        />
      )}
    </Screen>
  );
}
