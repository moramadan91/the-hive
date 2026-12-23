import { createHash, randomBytes, randomUUID } from "node:crypto";
import type { DatabaseSync } from "node:sqlite";
import {
  PROTOCOL_VERSION,
  parseCommandPayload,
  type Command,
  type CommandAck,
  type CommandPayload,
  type PairingOffer,
} from "@the-hive/api-contracts";
import { transaction } from "@the-hive/database";
import {
  pairingProof,
  redact,
  sameProof,
  verifyCommand,
} from "@the-hive/security";
import type { createAccount } from "./account.ts";
import type { Connections } from "./connections.ts";
import type { Runs } from "./runs.ts";
import { LIBRARY } from "./renders.ts";
import { CLOUD_KEY, CLOUD_URL } from "./cloud.ts";
import { fail } from "./common.ts";
import { getSettings, setSettings } from "./settings.ts";

type Platform = "ios" | "android";
type Policy = "read_only" | "standard";
type Pairing = {
  id: string;
  secret: Buffer;
  expires: number;
  state: "waiting" | "confirm" | "failed";
  phone: { id: string; key: string; name: string; platform: Platform } | null;
  error: "expired" | "wrong_proof" | "offline" | null;
};
type Phone = {
  id: string;
  name: string;
  platform: Platform;
  public_key: string;
  paired_at: string;
  revoked_at: string | null;
};
type Answer = Pick<CommandAck, "status" | "reason" | "task_id">;
type CommandRow = {
  request_id: string;
  sender_device_id: string;
  payload: string;
  signature: string;
};
type SentProject = { id: string; name: string; root_path: string };
type SentRun = {
  id: string;
  command: string;
  status: string;
  access: string;
  summary: string | null;
  created_at: string;
  cloud_seq: number;
};
type Options = {
  db: DatabaseSync;
  account: Pick<
    ReturnType<typeof createAccount>,
    "live" | "token" | "call" | "heartbeat" | "onSessionChange"
  >;
  runs: Pick<Runs, "startAgent" | "cancel" | "get">;
  /** A saved render can be made again, never changed. */
  renders: {
    has(id: string): boolean;
    again(
      id: string,
      remote: { id: string; remoteDevice: string },
    ): Promise<unknown>;
  };
  connections: Pick<Connections, "isConnected" | "adapters">;
  /** null: no Realtime, only polling. */
  socket?: ((url: string) => WebSocket) | null;
  now?: () => number;
  /** false: only `poll()` moves things, for tests. */
  timers?: boolean;
};

const PAGE = 50;
const PAIRING_MS = 5 * 60_000;
const CLOCK_AHEAD_MS = 2 * 60_000;
const rejected = (reason: NonNullable<Answer["reason"]>): Answer => ({
  status: "rejected",
  reason,
  task_id: null,
});
const accepted = (task_id: string): Answer => ({
  status: "accepted",
  reason: null,
  task_id,
});
const HOMES =
  /(?:[A-Za-z]:\\|\\\\|\/(?:Users|home|root|private|tmp|var|opt|mnt|Volumes)\/)[^\s"'`)\]>,;]*/g;
/** What may leave this computer: no secrets, and no folder paths. */
const forCloud = (text: string, root: string) =>
  redact(text).replaceAll(root, "(folder)").replace(HOMES, "(folder)");
const taskText = (task: {
  title: string;
  description: string;
  acceptance_criteria: string[];
}) =>
  [
    task.title,
    task.description,
    `Done when:\n${task.acceptance_criteria.map((x) => `- ${x}`).join("\n")}`,
  ]
    .filter(Boolean)
    .join("\n\n");

/**
 * Pairs phones with this computer and runs their signed commands. The rules are
 * in docs/security/security-architecture.md. The cloud only carries messages:
 * nothing it says can start work without a signature from a paired phone.
 */
export function createRemote(options: Options) {
  const { db, account, runs, renders, connections } = options;
  const now = options.now ?? Date.now;
  const openSocket =
    options.socket === undefined
      ? (url: string) => new WebSocket(url)
      : options.socket;
  let pairing: Pairing | null = null,
    connected = false,
    closed = false,
    polling: Promise<void> | null = null,
    again = false,
    nudged = false,
    quietUntil = 0,
    lastPoll = 0,
    lastBeat = 0;

  const audit = (event: string, details: Record<string, unknown>) =>
    db
      .prepare(
        "INSERT INTO audit_events(id,event_type,details_json) VALUES(?,?,?)",
      )
      .run(randomUUID(), event, JSON.stringify(details));
  const device = () => {
    const live = account.live();
    if (!live) throw fail("SIGNED_OUT", "Sign in first");
    return live;
  };
  /** Only phones paired with this sign-in: a new sign-in is a new device. */
  const phones = (): Phone[] => {
    const live = account.live();
    return live
      ? (db
          .prepare(
            "SELECT id,name,platform,public_key,paired_at,revoked_at FROM paired_devices WHERE desktop_device_id=? ORDER BY paired_at",
          )
          .all(live.deviceId) as Phone[])
      : [];
  };
  const livePhones = () => phones().filter((p) => !p.revoked_at);
  const deletions = () =>
    db
      .prepare(
        "SELECT id,payload_json FROM outbox WHERE event_type='cloud_delete' AND sent_at IS NULL ORDER BY created_at LIMIT 100",
      )
      .all() as { id: string; payload_json: string }[];
  const projectOn = (id: string) =>
    !!db
      .prepare("SELECT 1 FROM projects WHERE id=? AND remote_enabled=1")
      .get(id);
  async function cloud(
    method: string,
    path: string,
    body?: unknown,
    prefer?: string,
  ) {
    try {
      const data = await account.call(method, `/rest/v1/${path}`, body, prefer);
      connected = true;
      return data;
    } catch (error) {
      // An answer with a status means that the cloud was reached.
      connected = (error as { status?: number }).status !== undefined;
      throw error;
    }
  }
  /** For the background work: it stops when another account signs in. */
  async function own(
    deviceId: string,
    ...request: Parameters<typeof cloud>
  ): ReturnType<typeof cloud> {
    const check = () => {
      if (closed || account.live()?.deviceId !== deviceId)
        throw new Error("The account changed");
    };
    check();
    const data = await cloud(...request);
    check();
    return data;
  }
  const rpc = (name: string, body: unknown) =>
    cloud("POST", `rpc/${name}`, body);

  function status() {
    const live = account.live();
    if (pairing && pairing.state !== "failed" && pairing.expires <= now())
      Object.assign(pairing, {
        state: "failed",
        phone: null,
        error: "expired",
      });
    return {
      signed_in: !!live,
      device: live?.deviceId ?? null,
      connected: !!live && connected,
      policy: getSettings(db).remote_policy,
      phones: livePhones().map(({ id, name, platform, paired_at }) => ({
        id,
        name,
        platform,
        paired_at,
      })),
      projects: (
        db
          .prepare(
            "SELECT id,name,remote_enabled FROM projects WHERE id<>? ORDER BY name",
          )
          .all(LIBRARY) as {
          id: string;
          name: string;
          remote_enabled: number;
        }[]
      ).map((p) => ({ id: p.id, name: p.name, enabled: !!p.remote_enabled })),
      pairing: pairing && {
        state: pairing.state,
        offer:
          live && pairing.state === "waiting"
            ? JSON.stringify({
                version: 1,
                pairing_id: pairing.id,
                secret: pairing.secret.toString("base64url"),
                desktop_device_id: live.deviceId,
                desktop_public_key: live.publicKey,
                expires_at: new Date(pairing.expires).toISOString(),
              } satisfies PairingOffer)
            : null,
        expires_at: new Date(pairing.expires).toISOString(),
        phone: pairing.phone && {
          name: pairing.phone.name,
          platform: pairing.phone.platform,
        },
        error: pairing.error,
      },
    };
  }

  async function pairStart() {
    const { deviceId } = device();
    const secret = randomBytes(32);
    const expires = now() + PAIRING_MS;
    let id: string;
    try {
      id = String(
        await rpc("create_pairing", {
          secret_hash: createHash("sha256").update(secret).digest("hex"),
        }),
      );
    } catch {
      throw fail("OFFLINE", "Could not reach The Hive. Try again.");
    }
    if (account.live()?.deviceId !== deviceId)
      throw fail("SIGNED_OUT", "Sign in first");
    pairing = {
      id,
      secret,
      expires,
      state: "waiting",
      phone: null,
      error: null,
    };
    return status();
  }
  async function readPairing() {
    const current = pairing;
    if (!current || current.state !== "waiting") return;
    if (status().pairing?.state === "failed") return;
    const [row] = (await cloud(
      "GET",
      `device_pairings?select=status,mobile_device_id,mobile_public_key,proof&id=eq.${current.id}`,
    )) as {
      status: string;
      mobile_device_id: string | null;
      mobile_public_key: string | null;
      proof: string | null;
    }[];
    if (pairing !== current || current.state !== "waiting" || !row) return;
    if (row.status === "closed" || row.status === "expired") {
      current.state = "failed";
      current.error = row.status === "closed" ? "wrong_proof" : "expired";
      return;
    }
    if (row.status !== "claimed") return;
    const key = row.mobile_public_key ?? "";
    const good =
      !!row.mobile_device_id &&
      sameProof(
        row.proof ?? "",
        pairingProof(
          current.secret,
          current.id,
          device().publicKey,
          row.mobile_device_id,
          key,
        ),
      );
    if (!good) {
      current.state = "failed";
      current.error = "wrong_proof";
      audit("pairing_refused", { reason: "wrong_proof" });
      await rpc("confirm_pairing", {
        pairing_id: current.id,
        accept: false,
      }).catch(() => {});
      return;
    }
    const [phone] = (await cloud(
      "GET",
      `devices?select=name,platform&id=eq.${row.mobile_device_id}`,
    )) as { name: string; platform: string }[];
    if (pairing !== current || current.state !== "waiting" || !phone) return;
    current.phone = {
      id: row.mobile_device_id!,
      key,
      // The name comes from the cloud: only text, and not too long.
      name:
        phone.name
          .replace(/[\p{C}]/gu, "")
          .trim()
          .slice(0, 80) || "Phone",
      platform: phone.platform === "ios" ? "ios" : "android",
    };
    current.state = "confirm";
  }
  async function pairAnswer(accept: boolean) {
    const current = pairing;
    const live = device();
    status();
    if (!current || current.state !== "confirm" || !current.phone)
      throw fail("INVALID_REQUEST", "No phone is waiting for an answer");
    const phone = current.phone;
    if (!accept) {
      pairing = null;
      await rpc("confirm_pairing", {
        pairing_id: current.id,
        accept: false,
      }).catch(() => {});
      return status();
    }
    let result: unknown;
    try {
      result = await rpc("confirm_pairing", {
        pairing_id: current.id,
        accept: true,
      });
    } catch {
      Object.assign(current, {
        state: "failed",
        phone: null,
        error: "offline",
      });
      return status();
    }
    // Cancelled or signed out while the cloud answered.
    if (pairing !== current || account.live()?.deviceId !== live.deviceId)
      return status();
    if (result !== "confirmed") {
      Object.assign(current, {
        state: "failed",
        phone: null,
        error: "expired",
      });
      return status();
    }
    transaction(db, () => {
      db.prepare(
        "INSERT OR REPLACE INTO paired_devices(id,desktop_device_id,name,platform,public_key) VALUES(?,?,?,?,?)",
      ).run(phone.id, live.deviceId, phone.name, phone.platform, phone.key);
      audit("phone_paired", { phone_id: phone.id });
    });
    pairing = null;
    void poll();
    return status();
  }
  function pairCancel() {
    pairing = null;
    return status();
  }
  function revoke(id: string) {
    const changed = db
      .prepare(
        "UPDATE paired_devices SET revoked_at=? WHERE id=? AND revoked_at IS NULL",
      )
      .run(new Date(now()).toISOString(), id).changes;
    if (changed) audit("phone_removed", { phone_id: id });
  }
  async function removePhone(id: string) {
    if (!livePhones().some((p) => p.id === id))
      throw fail("NOT_FOUND", "Phone not found");
    // This computer decides, so the phone is out also without internet.
    revoke(id);
    await rpc("revoke_device", { device_id: id }).catch(() => {});
    return status();
  }
  function setPolicy(policy: Policy) {
    setSettings(db, { remote_policy: policy });
    audit("remote_policy", { policy });
    return status();
  }
  function setProject(id: string, enabled: boolean) {
    transaction(db, () => {
      const changed = db
        .prepare(
          "UPDATE projects SET remote_enabled=? WHERE id=? AND remote_enabled<>?",
        )
        .run(enabled ? 1 : 0, id, enabled ? 1 : 0).changes;
      if (!changed) return;
      // Work from before stays on this computer: the cloud never hears of it.
      if (enabled)
        db.prepare(
          "UPDATE runs SET cloud_status='skip',cloud_seq=0 WHERE project_id=?",
        ).run(id);
      audit("remote_project", { project_id: id, enabled });
    });
    void poll();
    return status();
  }

  /** The checks, in the order of the security document. */
  async function decide(row: CommandRow): Promise<Answer> {
    const phone = phones().find((p) => p.id === row.sender_device_id);
    if (!phone) return rejected("unknown_device");
    if (phone.revoked_at) return rejected("revoked_device");
    if (!verifyCommand(row.payload, row.signature, phone.public_key))
      return rejected("bad_signature");
    let payload: CommandPayload;
    try {
      if (JSON.parse(row.payload)?.protocol_version !== PROTOCOL_VERSION)
        return rejected("unsupported_version");
      payload = parseCommandPayload(row.payload);
    } catch {
      return rejected("invalid_payload");
    }
    if (payload.request_id !== row.request_id)
      return rejected("invalid_payload");
    if (
      payload.sender_device_id !== phone.id ||
      payload.target_device_id !== device().deviceId
    )
      return rejected("wrong_target");
    const seen = db
      .prepare(
        "SELECT status,reason,task_id FROM seen_requests WHERE request_id=?",
      )
      .get(payload.request_id) as
      | { status: string | null; reason: string | null; task_id: string | null }
      | undefined;
    if (seen) {
      if (seen.status) return seen as Answer;
      // The Hive stopped in the middle. Say what happened, never start again.
      return seen.task_id && runs.get(seen.task_id)
        ? accepted(seen.task_id)
        : rejected("stale");
    }
    const early = Date.parse(payload.issued_at) > now() + CLOCK_AHEAD_MS;
    const late = Date.parse(payload.expires_at) <= now();
    if (early || late) {
      const answer: Answer = early
        ? rejected("stale")
        : { status: "expired", reason: null, task_id: null };
      // Saved, so that a refused command stays refused when its time comes.
      db.prepare(
        "INSERT INTO seen_requests(request_id,expires_at,status,reason) VALUES(?,?,?,?)",
      ).run(
        payload.request_id,
        payload.expires_at,
        answer.status,
        answer.reason,
      );
      return answer;
    }
    const taskId = randomUUID();
    db.prepare(
      "INSERT INTO seen_requests(request_id,expires_at,task_id) VALUES(?,?,?)",
    ).run(payload.request_id, payload.expires_at, taskId);
    let answer: Answer;
    try {
      answer = await run(payload.command, phone.id, taskId);
    } catch (error) {
      answer = rejected(
        (error as { code?: string }).code === "INVALID_PATH"
          ? "project_not_allowed"
          : "policy_denied",
      );
    }
    db.prepare(
      "UPDATE seen_requests SET status=?,reason=?,task_id=? WHERE request_id=?",
    ).run(answer.status, answer.reason, answer.task_id, payload.request_id);
    return answer;
  }
  async function run(
    command: Command,
    phoneId: string,
    id: string,
  ): Promise<Answer> {
    const mayEdit = getSettings(db).remote_policy === "standard";
    if (command.type === "agent_task_request") {
      if (!projectOn(command.project_id))
        return rejected("project_not_allowed");
      if (
        command.requested_policy === "elevated" ||
        (command.requested_policy === "standard" && !mayEdit)
      )
        return rejected("policy_denied");
      const agentId =
        command.agent_id ??
        ["claude", ...connections.adapters.keys()].find((x) =>
          connections.isConnected(x),
        );
      if (!agentId || !connections.isConnected(agentId))
        return rejected("policy_denied");
      await runs.startAgent({
        projectId: command.project_id,
        agentId,
        prompt: taskText(command.task),
        access: command.requested_policy === "standard" ? "edit" : "read",
        mayDelegate: false,
        id,
        remoteDevice: phoneId,
      });
      return accepted(id);
    }
    if (command.type === "task_control") {
      const old = runs.get(command.task_id);
      const render = !!old && renders.has(old.id);
      if (!old || !(old.agent_id || render) || !projectOn(old.project_id))
        return rejected("project_not_allowed");
      if (command.action === "cancel") {
        if (!old.ended_at) await runs.cancel(old.id);
        return accepted(old.id);
      }
      if (
        command.action === "retry" &&
        old.ended_at &&
        !old.parent_run_id &&
        !old.command_redacted &&
        (old.access === "read" || mayEdit)
      ) {
        if (render) {
          await renders.again(old.id, { id, remoteDevice: phoneId });
          return accepted(id);
        }
        await runs.startAgent({
          projectId: old.project_id,
          agentId: old.agent_id!,
          prompt: old.command,
          access: old.access ?? "read",
          mayDelegate: false,
          model: old.model,
          effort: old.effort,
          id,
          remoteDevice: phoneId,
        });
        return accepted(id);
      }
    }
    return rejected("policy_denied");
  }
  async function readCommands(deviceId: string) {
    // The limit is for a cloud that keeps sending the same rows.
    for (let page = 0; page < 20; page++) {
      const rows = (await cloud(
        "GET",
        `remote_commands?select=request_id,sender_device_id,payload,signature&target_device_id=eq.${deviceId}&status=eq.pending&order=created_at.asc&limit=${PAGE}`,
      )) as CommandRow[];
      let answered = 0;
      for (const row of rows) {
        if (closed || account.live()?.deviceId !== deviceId) return;
        const answer = await decide(row);
        try {
          await rpc("ack_command", { request_id: row.request_id, ...answer });
          answered++;
        } catch {
          continue;
        }
        audit("remote_command", {
          request_id: row.request_id,
          phone_id: row.sender_device_id,
          status: answer.status,
          reason: answer.reason,
        });
      }
      // Answers that did not arrive are sent again at the next poll.
      if (rows.length < PAGE || answered < rows.length) return;
    }
  }

  /** The user id is in the token that the cloud itself signed. */
  function userId(): string {
    const part = account.token().split(".")[1] ?? "";
    return String(JSON.parse(Buffer.from(part, "base64url").toString()).sub);
  }
  const link = (projectId: string, deviceId: string) =>
    own(
      deviceId,
      "POST",
      "project_devices?on_conflict=project_id,device_id",
      { project_id: projectId, device_id: deviceId, user_id: userId() },
      "resolution=ignore-duplicates,return=minimal",
    );
  async function sendDeletions(deviceId: string) {
    for (const item of deletions()) {
      const { table, id } = JSON.parse(item.payload_json) as {
        table: "projects" | "tasks";
        id: string;
      };
      try {
        // After a new sign-in this device must be linked before it may delete.
        if (table === "projects") await link(id, deviceId);
        await own(deviceId, "DELETE", `${table}?id=eq.${id}`);
        sentNames.delete(id);
      } catch (error) {
        const code = (error as { status?: number }).status;
        if (code === undefined) throw error;
        if (code >= 500 || code === 401) continue;
        // Refused for good: the row is gone or belongs to another account.
      }
      db.prepare("DELETE FROM outbox WHERE id=?").run(item.id);
    }
  }
  async function sendStatus(deviceId: string) {
    const projects = db
      .prepare("SELECT id,name,root_path FROM projects WHERE remote_enabled=1")
      .all() as SentProject[];
    for (const project of projects) {
      try {
        await sendProject(project, deviceId);
      } catch (error) {
        if ((error as { status?: number }).status === undefined) throw error;
        // One project that the cloud refuses must not hold back the others.
        quietUntil = now() + 30_000;
      }
    }
  }
  const sentNames = new Map<string, string>();
  async function sendProject(project: SentProject, deviceId: string) {
    const user_id = userId();
    const key = `${deviceId} ${project.name}`;
    if (sentNames.get(project.id) !== key) {
      const display_name = project.name.slice(0, 200);
      await own(
        deviceId,
        "POST",
        "projects?on_conflict=id",
        { id: project.id, user_id, display_name },
        "resolution=ignore-duplicates,return=minimal",
      );
      await link(project.id, deviceId);
      await own(deviceId, "PATCH", `projects?id=eq.${project.id}`, {
        display_name,
      });
      sentNames.set(project.id, key);
    }
    const changed = db
      .prepare(
        "SELECT id,command,status,access,summary,created_at,cloud_seq FROM runs WHERE project_id=? AND access IS NOT NULL AND cloud_status IS NOT 'skip' AND cloud_status IS NOT status ORDER BY created_at LIMIT 200",
      )
      .all(project.id) as SentRun[];
    for (const run of changed) {
      try {
        await sendRun(run, project, user_id, deviceId);
      } catch (error) {
        if ((error as { status?: number }).status === undefined) throw error;
        quietUntil = now() + 30_000;
      }
    }
  }
  async function sendRun(
    run: SentRun,
    project: SentProject,
    user_id: string,
    deviceId: string,
  ) {
    // Counted first: a crash in the middle must not reuse a number that the
    // cloud already has, or hide the row from a later delete.
    db.prepare("UPDATE runs SET cloud_seq=cloud_seq+1 WHERE id=?").run(run.id);
    await own(
      deviceId,
      "POST",
      "tasks?on_conflict=id",
      {
        id: run.id,
        user_id,
        project_id: project.id,
        title:
          forCloud(run.command, project.root_path)
            .trim()
            .split("\n")[0]!
            .slice(0, 200) || "Task",
        acceptance_criteria: ["Finish the task"],
        status: run.status,
        blocked_reason: run.status === "BLOCKED" ? "device_restarted" : null,
        policy_level: run.access === "edit" ? "standard" : "read_only",
        created_by_device_id: deviceId,
        created_at: run.created_at,
        updated_at: new Date(now()).toISOString(),
      },
      "resolution=merge-duplicates,return=minimal",
    );
    await own(
      deviceId,
      "POST",
      "task_events?on_conflict=task_id,seq",
      {
        user_id,
        project_id: project.id,
        task_id: run.id,
        device_id: deviceId,
        seq: run.cloud_seq,
        event_type: "task_status",
        summary:
          run.summary &&
          forCloud(run.summary, project.root_path).slice(0, 4000),
        payload: { type: "task_status", status: run.status },
      },
      "resolution=ignore-duplicates,return=minimal",
    );
    // Progress that came in the meantime still has to go out.
    db.prepare(
      "UPDATE runs SET cloud_status=? WHERE id=? AND summary IS ?",
    ).run(run.status, run.id, run.summary);
  }
  async function readRevoked(deviceId: string) {
    const rows = (await cloud(
      "GET",
      `device_links?select=mobile_device_id&desktop_device_id=eq.${deviceId}&revoked_at=not.is.null`,
    )) as { mobile_device_id: string }[];
    for (const row of rows) revoke(row.mobile_device_id);
  }

  async function step() {
    lastPoll = now();
    const live = account.live();
    if (!live) return;
    if (pairing) await readPairing();
    // A deletion that fails must not hold back a phone's Stop.
    if (deletions().length) await sendDeletions(live.deviceId).catch(() => {});
    if (!livePhones().length) return;
    await readRevoked(live.deviceId);
    if (now() - lastBeat >= 60_000) {
      lastBeat = now();
      await account.heartbeat();
    }
    await readCommands(live.deviceId);
    if (livePhones().length && !deletions().length)
      await sendStatus(live.deviceId);
    db.prepare("DELETE FROM seen_requests WHERE expires_at<?").run(
      new Date(now() - 86_400_000).toISOString(),
    );
  }
  /** One at a time. A call during a poll asks for one more afterwards. */
  function poll(): Promise<void> {
    if (closed) return Promise.resolve();
    if (polling) {
      again = true;
      return polling;
    }
    polling = (async () => {
      do {
        again = false;
        // Offline, or a cloud error: the next poll tries again.
        await step().catch(() => {});
      } while (again && !closed);
    })().finally(() => {
      polling = null;
    });
    return polling;
  }

  let ws: WebSocket | null = null,
    wsDevice = "",
    wsToken = "",
    wsBeat = 0,
    wsWait = 1000,
    wsNext = 0;
  function dropSocket() {
    const old = ws;
    ws = null;
    old?.close();
  }
  /** Realtime only says "look again". Without it, polling still works. */
  function keepSocket() {
    const live = account.live();
    const token = account.token();
    const wanted = !!live && !!token && livePhones().length > 0;
    if (ws && (!wanted || wsDevice !== live.deviceId)) dropSocket();
    if (!wanted || !openSocket) return;
    const topic = `realtime:device:${live.deviceId}`;
    const send = (socket: WebSocket, to: string, event: string, body: object) =>
      socket.send(
        JSON.stringify({ topic: to, event, payload: body, ref: String(now()) }),
      );
    if (ws) {
      if (ws.readyState !== 1) return;
      if (token !== wsToken) {
        wsToken = token;
        send(ws, topic, "access_token", { access_token: token });
      }
      if (now() - wsBeat >= 25_000) {
        wsBeat = now();
        send(ws, "phoenix", "heartbeat", {});
      }
      return;
    }
    if (now() < wsNext) return;
    wsNext = now() + wsWait;
    wsWait = Math.min(wsWait * 2, 60_000);
    let socket: WebSocket;
    try {
      socket = openSocket(
        `${CLOUD_URL.replace(/^http/, "ws")}/realtime/v1/websocket?apikey=${CLOUD_KEY}&vsn=1.0.0`,
      );
    } catch {
      return;
    }
    ws = socket;
    wsDevice = live.deviceId;
    wsToken = token;
    wsBeat = now();
    socket.onopen = () => {
      if (ws === socket)
        send(socket, topic, "phx_join", {
          config: { private: true, broadcast: { self: false, ack: false } },
          access_token: token,
        });
    };
    socket.onmessage = (event) => {
      if (ws !== socket) return;
      let message: { topic?: string; event?: string; payload?: any };
      try {
        message = JSON.parse(String(event.data));
      } catch {
        return;
      }
      if (message.topic !== topic) return;
      if (message.event === "phx_reply" && message.payload?.status === "ok") {
        wsWait = 1000;
        nudged = true;
        // At the next tick: many nudges still make one look a second at most.
      } else if (message.event === "broadcast") nudged = true;
      else if (
        message.event === "phx_error" ||
        message.event === "phx_close" ||
        message.payload?.status === "error"
      )
        dropSocket();
    };
    socket.onclose = socket.onerror = () => {
      if (ws === socket) ws = null;
    };
  }

  function tick() {
    keepSocket();
    const every = pairing?.state === "waiting" ? 2000 : 30_000;
    const running = db
      .prepare(
        "SELECT 1 FROM runs r JOIN projects p ON p.id=r.project_id WHERE p.remote_enabled=1 AND r.access IS NOT NULL AND r.cloud_status IS NOT 'skip' AND r.cloud_status IS NOT r.status LIMIT 1",
      )
      .get();
    // A changed status goes out soon, but a cloud that refuses is not hammered.
    const soon = running && now() >= quietUntil ? Math.min(every, 3000) : every;
    if (nudged || now() - lastPoll >= soon) {
      nudged = false;
      void poll();
    }
  }
  const timer =
    options.timers === false
      ? null
      : setInterval(() => {
          if (!closed) tick();
        }, 1000);
  timer?.unref?.();
  account.onSessionChange(() => {
    pairing = null;
    connected = false;
    lastPoll = 0;
    sentNames.clear();
    dropSocket();
  });
  return {
    status,
    pairStart,
    pairAnswer,
    pairCancel,
    removePhone,
    setPolicy,
    setProject,
    poll,
    tick,
    close() {
      closed = true;
      if (timer) clearInterval(timer);
      dropSocket();
    },
  };
}
