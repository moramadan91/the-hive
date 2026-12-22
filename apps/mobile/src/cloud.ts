import {
  commandPayload,
  fromBase64,
  fromBase64Url,
  keyPair,
  pairingProof,
  parseOffer,
  secretHash,
  signCommand,
  toBase64,
} from "./protocol.ts";

// Public by design: the access rules of the database protect the data.
const CLOUD_URL = "https://litzutrbeutsigsuqlww.supabase.co";
const CLOUD_KEY = "sb_publishable_uxd1rsYjvIDac2YlxRMcaA_JKAHwaGg";
const DAY = 86_400_000;
const ONLINE_FOR = 150_000;

export type Store = {
  get(key: string): Promise<string | null>;
  set(key: string, value: string): Promise<unknown>;
  remove(key: string): Promise<unknown>;
};
/** Everything secret on this phone, in one value of the secure store. */
type Account = {
  email: string;
  refresh_token: string;
  device_id: string;
  public_key: string;
  private_key: string;
};
export type Computer = {
  id: string;
  name: string;
  online: boolean;
  last_seen_at: string | null;
  projects: { id: string; name: string }[];
};
export type Task = {
  id: string;
  title: string;
  status: string;
  created_at: string;
  project: string;
  computer_id: string;
};
/** Asked for, but the computer has not answered yet. */
export type Waiting = { id: string; title: string; expires_at: string };
export type Overview = {
  computers: Computer[];
  tasks: Task[];
  waiting: Waiting[];
};
export type Answer =
  | { state: "waiting" }
  | { state: "accepted"; task_id: string | null }
  | { state: "refused"; message: string };
export type Command =
  | {
      type: "agent_task_request";
      project_id: string;
      agent_id: string | null;
      task: {
        title: string;
        description: string;
        acceptance_criteria: string[];
      };
      requested_policy: "read_only" | "standard";
    }
  | { type: "task_control"; task_id: string; action: "cancel" | "retry" };
export type Signed = {
  request_id: string;
  target: string;
  payload: string;
  signature: string;
  tried: boolean;
};

export type Problem = "offline" | "signed_out" | "refused";
export class CloudError extends Error {
  problem: Problem;
  constructor(problem: Problem, message: string) {
    super(message);
    this.problem = problem;
  }
}
const offline = () =>
  new CloudError("offline", "The Hive cannot be reached. Check your internet.");
const signedOut = (message = "Your session ended. Sign in again.") =>
  new CloudError("signed_out", message);
const refused = (message: string) => new CloudError("refused", message);

const reasons: Record<string, string> = {
  bad_signature: "Your computer could not verify this phone. Pair it again.",
  unknown_device: "Your computer does not know this phone. Pair it again.",
  revoked_device: "This phone was removed on your computer. Pair it again.",
  wrong_target: "This request was for another computer.",
  unsupported_version: "Update The Hive on this phone and on your computer.",
  invalid_payload: "Your computer could not read this request.",
  project_not_allowed:
    "This project is not open to phones. Turn it on under Devices on your computer.",
  policy_denied:
    "Your computer does not allow this. Check Devices and Agent Manager there.",
  stale: "This request was too old. Check the clock of your phone.",
};

export function createCloud(options: {
  store: Store;
  random: (length: number) => Uint8Array;
  uuid: () => string;
  deviceName: string;
  platform: "ios" | "android";
  fetch?: typeof fetch;
  now?: () => number;
}) {
  const { store, random, uuid } = options;
  const now = options.now ?? Date.now;
  const http = options.fetch ?? fetch;
  let account: Account | null = null;
  let access: { token: string; until: number } | null = null;
  let renewing: Promise<string> | null = null;

  /** A reply of any status. Throws only when there is no usable reply. */
  async function request(
    method: string,
    path: string,
    body?: unknown,
    token?: string,
  ): Promise<{ status: number; data: any }> {
    const abort = new AbortController();
    const timer = setTimeout(() => abort.abort(), 12_000);
    try {
      const reply = await http(CLOUD_URL + path, {
        method,
        headers: {
          apikey: CLOUD_KEY,
          "content-type": "application/json",
          ...(token ? { authorization: `Bearer ${token}` } : {}),
        },
        ...(body === undefined ? {} : { body: JSON.stringify(body) }),
        signal: abort.signal,
      });
      if (reply.status >= 500 || reply.status === 429) throw offline();
      const text = await reply.text();
      return { status: reply.status, data: text ? JSON.parse(text) : null };
    } catch {
      throw offline();
    } finally {
      clearTimeout(timer);
    }
  }
  async function forget() {
    account = null;
    access = null;
    await store.remove("hive.account");
    await store.remove("hive.pairing");
  }
  /** A refresh token works once, so all callers share one renewal. */
  function renew(): Promise<string> {
    return (renewing ??= (async () => {
      const old = account;
      if (!old) throw signedOut();
      const { status, data } = await request(
        "POST",
        "/auth/v1/token?grant_type=refresh_token",
        { refresh_token: old.refresh_token },
      );
      if (account !== old) throw signedOut();
      if (status !== 200 || !data?.access_token || !data?.refresh_token) {
        await forget();
        throw signedOut();
      }
      const next = { ...old, refresh_token: data.refresh_token as string };
      await store.set("hive.account", JSON.stringify(next));
      if (account !== old) {
        // Signed out while saving.
        await store.remove("hive.account");
        throw signedOut();
      }
      account = next;
      access = {
        token: data.access_token,
        until: now() + (Number(data.expires_in) || 3600) * 1000 - 60_000,
      };
      return access.token;
    })().finally(() => {
      renewing = null;
    }));
  }
  async function call(method: string, path: string, body?: unknown) {
    if (!account) throw signedOut();
    let token = access && now() < access.until ? access.token : await renew();
    let reply = await request(method, `/rest/v1/${path}`, body, token);
    if (reply.status === 401) {
      token = await renew();
      reply = await request(method, `/rest/v1/${path}`, body, token);
    }
    if (reply.status >= 400)
      throw refused("That did not work. Try again in a moment.");
    return reply.data;
  }
  const rows = (path: string): Promise<any[]> => call("GET", path);
  const rpc = (name: string, body: unknown) =>
    call("POST", `rpc/${name}`, body);

  return {
    email: () => account?.email ?? null,
    deviceName: options.deviceName,

    /** Reads the saved account. Works offline. */
    async open() {
      const saved = await store.get("hive.account");
      if (!saved) return false;
      try {
        account = JSON.parse(saved) as Account;
      } catch {
        await forget();
      }
      return account !== null;
    },

    async signIn(email: string, password: string) {
      const { status, data } = await request(
        "POST",
        "/auth/v1/token?grant_type=password",
        { email: email.trim(), password },
      );
      if (status !== 200 || !data?.access_token || !data?.refresh_token)
        throw refused(
          data?.error_code === "email_not_confirmed"
            ? "Confirm your email first. The message is in your inbox."
            : "The email or the password is not right.",
        );
      const keys = keyPair(random);
      const public_key = toBase64(keys.publicKey);
      const added = await request(
        "POST",
        "/rest/v1/rpc/register_device",
        {
          name: options.deviceName,
          platform: options.platform,
          public_key,
          capabilities: {},
        },
        data.access_token,
      );
      if (added.status !== 200 || typeof added.data !== "string")
        throw refused("This phone could not be added to your account.");
      const next: Account = {
        email: data.user?.email ?? email.trim(),
        refresh_token: data.refresh_token,
        device_id: added.data,
        public_key,
        private_key: toBase64(keys.privateKey),
      };
      await store.set("hive.account", JSON.stringify(next));
      account = next;
      access = {
        token: data.access_token,
        until: now() + (Number(data.expires_in) || 3600) * 1000 - 60_000,
      };
    },

    /** Removes this phone from the account if it can, and always from here. */
    async signOut() {
      try {
        if (account)
          await rpc("revoke_device", { device_id: account.device_id });
      } catch {
        // Offline: the phone stays listed until the person removes it elsewhere.
      } finally {
        await forget();
      }
    },

    /** Deletes the account and all its data. Needs the password again. */
    async deleteAccount(password: string) {
      if (!account) throw signedOut();
      const { status, data } = await request(
        "POST",
        "/auth/v1/token?grant_type=password",
        { email: account.email, password },
      );
      if (status !== 200 || !data?.access_token)
        throw refused("The password is not right. Nothing was deleted.");
      const reply = await request(
        "POST",
        "/rest/v1/rpc/delete_account",
        {},
        data.access_token,
      );
      if (reply.status >= 400)
        throw refused("Your account was not deleted. Try again in a moment.");
      await forget();
    },

    async claim(code: string) {
      if (!account) throw signedOut();
      const offer = parseOffer(code.trim(), now());
      // The code is what the person sees, so it decides. The cloud has to agree.
      const [desktop] = await rows(
        `devices?select=public_key,revoked_at&id=eq.${offer.desktop_device_id}`,
      );
      if (!desktop)
        throw refused(
          "This computer uses another account. Sign in to the same account on both.",
        );
      if (desktop.revoked_at || desktop.public_key !== offer.desktop_public_key)
        throw refused(
          "This code does not belong to that computer. Nothing was paired.",
        );
      const secret = fromBase64Url(offer.secret);
      const result = await rpc("claim_pairing", {
        pairing_id: offer.pairing_id,
        secret_hash: secretHash(secret),
        proof: pairingProof(
          secret,
          offer.pairing_id,
          offer.desktop_public_key,
          account.device_id,
          account.public_key,
        ),
      });
      if (result !== "claimed")
        throw refused(
          result === "expired"
            ? "This code has expired. Show a new one on your computer."
            : result === "already_used"
              ? "This code was already used. Show a new one on your computer."
              : "This code is not right. Show a new one on your computer.",
        );
      await store.set(
        "hive.pairing",
        JSON.stringify({
          id: offer.pairing_id,
          expires_at: offer.expires_at,
        }),
      );
    },

    /** Where the open pairing stands. Null when there is none. */
    async pairing(): Promise<null | "waiting" | "confirmed"> {
      const saved = await store.get("hive.pairing");
      if (!saved) return null;
      const { id, expires_at } = JSON.parse(saved);
      const [row] = await rows(`device_pairings?select=status&id=eq.${id}`);
      if (row?.status === "claimed" && Date.parse(expires_at) > now())
        return "waiting";
      await store.remove("hive.pairing");
      if (row?.status === "confirmed") return "confirmed";
      throw refused(
        row?.status === "rejected"
          ? "Your computer said no to this phone."
          : "Your computer did not answer in time. Show a new code there.",
      );
    },

    async overview(): Promise<Overview> {
      const [devices, links, shared, projects, tasks, commands] =
        await Promise.all([
          rows("devices?select=id,name,last_seen_at,revoked_at"),
          rows("device_links?select=desktop_device_id,revoked_at"),
          rows("project_devices?select=project_id,device_id"),
          rows("projects?select=id,display_name&order=display_name.asc"),
          rows(
            "tasks?select=id,project_id,title,status,created_at,created_by_device_id&order=created_at.desc&limit=50",
          ),
          rows(
            "remote_commands?select=request_id,payload,expires_at&status=eq.pending&order=created_at.desc&limit=20",
          ),
        ]);
      const me = devices.find((x) => x.id === account?.device_id);
      if (!me || me.revoked_at) {
        await forget();
        throw signedOut("This phone was removed from your account.");
      }
      const linked = new Set(
        links.filter((x) => !x.revoked_at).map((x) => x.desktop_device_id),
      );
      const names = new Map(projects.map((x) => [x.id, x.display_name]));
      return {
        computers: devices
          .filter((x) => linked.has(x.id) && !x.revoked_at)
          .map((x) => ({
            id: x.id,
            name: x.name,
            last_seen_at: x.last_seen_at,
            online:
              !!x.last_seen_at &&
              now() - Date.parse(x.last_seen_at) < ONLINE_FOR,
            projects: projects
              .filter((p) =>
                shared.some(
                  (s) => s.project_id === p.id && s.device_id === x.id,
                ),
              )
              .map((p) => ({ id: p.id, name: p.display_name })),
          })),
        tasks: tasks
          .filter((x) => linked.has(x.created_by_device_id))
          .map((x) => ({
            id: x.id,
            title: x.title,
            status: x.status,
            created_at: x.created_at,
            project: names.get(x.project_id) ?? "",
            computer_id: x.created_by_device_id,
          })),
        waiting: commands.flatMap((x) => {
          let command: any;
          try {
            command = JSON.parse(x.payload).command;
          } catch {
            return []; // One bad row must not hide the others.
          }
          return command?.type === "agent_task_request" &&
            Date.parse(x.expires_at) > now()
            ? [
                {
                  id: x.request_id,
                  title: command.task.title,
                  expires_at: x.expires_at,
                },
              ]
            : [];
        }),
      };
    },

    /** The last words of the agent, once there are any. */
    async result(taskId: string): Promise<string | null> {
      const events = await rows(
        `task_events?select=summary&task_id=eq.${taskId}&order=seq.desc&limit=20`,
      );
      return events.find((x) => x.summary)?.summary ?? null;
    },

    sign(target: string, command: Command): Signed {
      if (!account) throw signedOut();
      const request_id = uuid();
      const payload = commandPayload({
        requestId: request_id,
        senderDeviceId: account.device_id,
        targetDeviceId: target,
        command,
        now: now(),
        lifetime: command.type === "task_control" ? 600_000 : DAY,
      });
      return {
        request_id,
        target,
        payload,
        signature: signCommand(payload, fromBase64(account.private_key)),
        tried: false,
      };
    },
    /** Safe to call again after a lost connection: it is never sent twice. */
    async send(signed: Signed) {
      if (await this.arrived(signed)) return;
      signed.tried = true;
      await rpc("submit_command", {
        target_device_id: signed.target,
        payload: signed.payload,
        signature: signed.signature,
      });
    },
    /** Whether a request got through although its reply was lost. */
    async arrived(signed: Signed): Promise<boolean> {
      return (
        !!signed.tried &&
        (
          await rows(
            `remote_commands?select=request_id&request_id=eq.${signed.request_id}`,
          )
        ).length > 0
      );
    },
    async answer(requestId: string): Promise<Answer> {
      const [row] = await rows(
        `remote_commands?select=status,ack_reason,ack_task_id,expires_at&request_id=eq.${requestId}`,
      );
      if (row?.status === "pending" && Date.parse(row.expires_at) > now())
        return { state: "waiting" };
      if (row?.status === "accepted" || row?.status === "duplicate")
        return { state: "accepted", task_id: row.ack_task_id };
      return {
        state: "refused",
        message:
          reasons[row?.ack_reason] ??
          "Your computer did not answer in time. Nothing was started.",
      };
    },
  };
}
export type Cloud = ReturnType<typeof createCloud>;
