import { createServer, type Server } from "node:http";
import {
  createHash,
  createPrivateKey,
  createPublicKey,
  generateKeyPairSync,
  randomBytes,
  timingSafeEqual,
} from "node:crypto";
import { CLOUD_KEY, CLOUD_URL, SITE_URL } from "./cloud.ts";

export type AccountStatus = {
  state: "signed_out" | "working" | "waiting" | "signed_in";
  email: string | null;
  name: string | null;
  device: string | null;
  error: string | null;
};
export type Session = {
  refresh_token: string;
  email: string;
  name: string;
  fallback_name?: string;
  device_id: string;
  private_key: string;
};
export interface SecretStore<T> {
  load(): Promise<T | null>;
  save(value: T): Promise<boolean>;
  clear(): Promise<void>;
}
export type AccountStore = SecretStore<Session>;
type Options = {
  store: AccountStore;
  fetch?: typeof fetch;
  siteUrl?: string;
  cloudUrl?: string;
  cloudKey?: string;
  deviceName?: string;
  platform?: string;
};
export type LiveAccount = {
  deviceId: string;
  publicKey: string;
};
const out = (error: string | null = null): AccountStatus => ({
  state: "signed_out",
  email: null,
  name: null,
  device: null,
  error,
});

export function keychainStore<T = Session>(
  dataDir: string,
  kind = "session",
): SecretStore<T> {
  const account =
    `${kind}-` +
    createHash("sha256").update(dataDir).digest("hex").slice(0, 16);
  const entry = async () => {
    const { AsyncEntry } = await import("@napi-rs/keyring");
    return new AsyncEntry("The Hive", account);
  };
  return {
    async load() {
      try {
        const raw = await (await entry()).getPassword();
        return raw ? (JSON.parse(raw) as T) : null;
      } catch {
        return null;
      }
    },
    async save(value) {
      try {
        await (await entry()).setPassword(JSON.stringify(value));
        return true;
      } catch {
        return false;
      }
    },
    async clear() {
      try {
        await (await entry()).deleteCredential();
      } catch {}
    },
  };
}

export function createAccount(options: Options) {
  const fetcher = options.fetch ?? fetch,
    site = options.siteUrl ?? process.env.THE_HIVE_SITE_URL ?? SITE_URL,
    cloud = options.cloudUrl ?? CLOUD_URL,
    key = options.cloudKey ?? CLOUD_KEY;
  const platform =
      options.platform ?? (process.platform === "win32" ? "windows" : "macos"),
    deviceName = options.deviceName ?? "This computer";
  let status: AccountStatus = out(),
    session: Session | null = null,
    accessToken = "",
    expiresAt = 0,
    attempt = 0,
    listener: Server | null = null,
    refreshTask: Promise<boolean> | null = null,
    timer: NodeJS.Timeout | null = null;
  let liveChanged: (() => void) | undefined;
  const publicKeyOf = (privateKey: string) => {
    const der = createPrivateKey({
      key: Buffer.from(privateKey, "base64"),
      format: "der",
      type: "pkcs8",
    });
    const pub = createPublicKey(der).export({ format: "der", type: "spki" });
    const raw = pub.subarray(pub.length - 32);
    return raw.toString("base64");
  };
  const headers = (token?: string) => ({
    apikey: key,
    "content-type": "application/json",
    ...(token ? { authorization: `Bearer ${token}` } : {}),
  });
  async function request(
    path: string,
    body?: unknown,
    token?: string,
    method = "POST",
    prefer?: string,
  ): Promise<{ response: Response; data: any }> {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 15000);
    timeout.unref?.();
    try {
      const response = await fetcher(`${cloud}${path}`, {
        method,
        headers: { ...headers(token), ...(prefer ? { prefer } : {}) },
        ...(body === undefined ? {} : { body: JSON.stringify(body) }),
        signal: controller.signal,
      });
      let data: any = null;
      try {
        data = await response.json();
      } catch {}
      return { response, data };
    } finally {
      clearTimeout(timeout);
    }
  }
  function clearListener() {
    if (listener) {
      const s = listener;
      listener = null;
      s.close();
    }
  }
  function setSignedOut(error: string | null = null) {
    const had = session;
    session = null;
    accessToken = "";
    expiresAt = 0;
    status = out(error);
    if (had) liveChanged?.();
  }
  let storing: Promise<unknown> = Promise.resolve();
  /**
   * Makes the credential store match the session of this moment. One at a time,
   * so a slow write of an old session never replaces a newer one.
   */
  function store(): Promise<boolean> {
    const next = storing.then(async () => {
      try {
        if (session) return await options.store.save(session);
        await options.store.clear();
        return true;
      } catch {
        return false;
      }
    });
    storing = next;
    return next;
  }
  async function register(
    user: any,
    token: string,
    refreshToken: string,
    lifetime: number,
    id: number,
  ) {
    const name = String(
        user?.user_metadata?.full_name ??
          user?.user_metadata?.name ??
          user?.email ??
          "",
      ).slice(0, 200),
      kp = generateKeyPairSync("ed25519");
    const privateKey = kp.privateKey
        .export({ format: "der", type: "pkcs8" })
        .toString("base64"),
      publicDer = kp.publicKey.export({ format: "der", type: "spki" }),
      publicKey = publicDer.subarray(publicDer.length - 32).toString("base64");
    let response: Response, data: any;
    try {
      ({ response, data } = await request(
        "/rest/v1/rpc/register_device",
        { name: deviceName, platform, public_key: publicKey, capabilities: {} },
        token,
      ));
    } catch {
      if (id === attempt)
        setSignedOut("Could not add this computer to your account. Try again.");
      return;
    }
    if (id !== attempt) return;
    if (!response.ok) {
      setSignedOut("Could not add this computer to your account. Try again.");
      return;
    }
    const deviceId =
      typeof data === "string" ? data : (data?.device_id ?? data?.id);
    if (!deviceId) {
      setSignedOut("Could not add this computer to your account. Try again.");
      return;
    }
    session = {
      refresh_token: refreshToken,
      email: String(user.email ?? ""),
      name,
      fallback_name: name,
      device_id: String(deviceId),
      private_key: privateKey,
    };
    accessToken = token;
    expiresAt = Date.now() + lifetime * 1000;
    status = {
      state: "signed_in",
      email: session.email,
      name,
      device: deviceName,
      error: null,
    };
    liveChanged?.();
    const saved = await store();
    // Signed out while saving: leave nothing behind.
    if (id !== attempt) await store();
    else if (!saved)
      status.error =
        "Signed in, but the session could not be saved on this computer.";
    if (id === attempt) await readProfile(id, token, session);
  }
  async function acceptAuth(data: any, id: number) {
    if (id !== attempt) return;
    if (!data?.access_token || !data?.refresh_token || !data?.user) {
      setSignedOut("Could not reach The Hive. Check your internet connection.");
      return;
    }
    const user = data.user;
    const name =
      user.user_metadata?.full_name ??
      user.user_metadata?.name ??
      user.email ??
      "";
    await register(
      { ...user, user_metadata: { ...user.user_metadata, full_name: name } },
      data.access_token,
      data.refresh_token,
      Number(data.expires_in ?? 3600),
      id,
    );
  }
  async function refresh(): Promise<boolean> {
    if (refreshTask) return refreshTask;
    if (!session) return false;
    const id = attempt,
      old = session;
    refreshTask = (async () => {
      try {
        const { response, data } = await request(
          "/auth/v1/token?grant_type=refresh_token",
          { refresh_token: old.refresh_token },
        );
        if (id !== attempt || session !== old) return false;
        if (!response.ok) {
          if ([400, 401, 403].includes(response.status)) {
            setSignedOut("Your session ended. Sign in again.");
            await store();
          }
          return false;
        }
        if (!data?.access_token || !data?.refresh_token) return false;
        const next = { ...old, refresh_token: data.refresh_token };
        session = next;
        const saved = await store();
        if (id !== attempt) {
          // Signed out while saving: leave nothing behind.
          if (!session) await store();
          return false;
        }
        if (!saved)
          status.error =
            "Signed in, but the session could not be saved on this computer.";
        accessToken = data.access_token;
        expiresAt = Date.now() + Number(data.expires_in ?? 3600) * 1000;
        return true;
      } catch {
        return false;
      } finally {
        refreshTask = null;
      }
    })();
    return refreshTask;
  }
  async function readProfile(id: number, token: string, original: Session) {
    try {
      const { response, data } = await request(
        "/rest/v1/profiles?select=display_name",
        undefined,
        token,
        "GET",
      );
      if (!response.ok || id !== attempt || !session) return;
      if (
        session.device_id !== original.device_id ||
        session.private_key !== original.private_key
      )
        return;
      const profileName = Array.isArray(data)
        ? data[0]?.display_name
        : data?.display_name;
      const fallback = session.fallback_name ?? session.name;
      const name =
        typeof profileName === "string" && profileName.trim()
          ? profileName.trim().slice(0, 200)
          : fallback;
      if (session.name === name) return;
      const next = { ...session, fallback_name: fallback, name };
      session = next;
      status = { ...status, name };
      const saved = await store();
      // Signed out while saving: leave nothing behind.
      if (!session) await store();
      else if (!saved && session === next)
        status.error =
          "Signed in, but the session could not be saved on this computer.";
    } catch {}
  }
  async function heartbeat() {
    if (!session) return;
    if (expiresAt < Date.now() + 360000) await refresh();
    if (!session || !accessToken) return;
    const id = attempt;
    const activeSession = session;
    const token = accessToken;
    try {
      const { response, data } = await request(
        "/rest/v1/rpc/record_heartbeat",
        {},
        token,
      );
      if (id !== attempt || session !== activeSession) return;
      if (
        !response.ok &&
        String(data?.message ?? data?.hint ?? "").includes("no live device")
      ) {
        await store();
        setSignedOut("This computer was removed from your account.");
        return;
      }
    } catch {}
    if (id === attempt && session === activeSession)
      await readProfile(id, token, activeSession);
  }
  timer = setInterval(() => {
    void heartbeat();
  }, 300000);
  timer.unref?.();
  const loaded = (async () => {
    try {
      const s = await options.store.load();
      if (s && attempt === 0) {
        session = s;
        status = {
          state: "signed_in",
          email: s.email,
          name: s.name,
          device: deviceName,
          error: null,
        };
        void refresh().then(() => heartbeat());
      }
    } catch {}
  })();
  function close() {
    clearListener();
    if (timer) clearInterval(timer);
    timer = null;
    attempt++;
  }
  async function signIn(email: string, password: string) {
    clearListener();
    const id = ++attempt;
    status = { ...out(), state: "working" };
    void (async () => {
      try {
        const { response, data } = await request(
          "/auth/v1/token?grant_type=password",
          { email, password },
        );
        if (id !== attempt) return;
        if (!response.ok) {
          const message = String(
            data?.msg ?? data?.message ?? data?.error_description ?? "",
          ).toLowerCase();
          setSignedOut(
            message.includes("confirm")
              ? "Confirm your email first. The link is in your inbox."
              : response.status === 400 || response.status === 401
                ? "Email or password is not right."
                : "Could not reach The Hive. Check your internet connection.",
          );
          return;
        }
        await acceptAuth(data, id);
      } catch {
        if (id === attempt)
          setSignedOut(
            "Could not reach The Hive. Check your internet connection.",
          );
      }
    })();
    return status;
  }
  async function google() {
    clearListener();
    const id = ++attempt,
      state = randomBytes(32).toString("hex"),
      verifier = randomBytes(32).toString("base64url"),
      challenge = createHash("sha256").update(verifier).digest("base64url");
    status = { ...out(), state: "waiting" };
    const server = createServer((req, res) => {
      const u = new URL(req.url ?? "/", "http://127.0.0.1");
      const host = req.headers.host;
      const goodState = u.searchParams.get("state") ?? "";
      const a = Buffer.from(goodState),
        b = Buffer.from(state);
      if (
        req.method !== "GET" ||
        host !== `127.0.0.1:${(server.address() as any)?.port}` ||
        u.pathname !== "/callback" ||
        a.length !== b.length ||
        !timingSafeEqual(a, b)
      ) {
        res.writeHead(404).end();
        return;
      }
      const code = u.searchParams.get("code"),
        err = u.searchParams.get("error");
      res
        .writeHead(302, {
          location: `${site}/auth/app?done=${code ? "1" : "0"}`,
        })
        .end();
      clearListener();
      if (id !== attempt) return;
      if (!code) {
        setSignedOut("Google sign-in did not finish. Try again.");
        return;
      }
      status = { ...out(), state: "working" };
      void (async () => {
        try {
          const { response, data } = await request(
            "/auth/v1/token?grant_type=pkce",
            { auth_code: code, code_verifier: verifier },
          );
          if (id !== attempt) return;
          if (!response.ok) {
            setSignedOut("Google sign-in did not finish. Try again.");
            return;
          }
          await acceptAuth(data, id);
        } catch {
          if (id === attempt)
            setSignedOut(
              "Could not reach The Hive. Check your internet connection.",
            );
        }
      })();
    });
    listener = server;
    await new Promise<void>((resolve, reject) => {
      server.once("error", reject);
      server.listen(0, "127.0.0.1", resolve);
    });
    if (id !== attempt) {
      clearListener();
      return { ...status, url: "" };
    }
    const port = (server.address() as any).port;
    const redirect = `${site}/auth/app?port=${port}&state=${state}`;
    const url = `${cloud}/auth/v1/authorize?provider=google&code_challenge=${challenge}&code_challenge_method=s256&redirect_to=${encodeURIComponent(redirect)}`;
    const timeout = setTimeout(() => {
      if (id === attempt && status.state === "waiting") {
        clearListener();
        setSignedOut("Sign-in timed out. Try again.");
      }
    }, 300000);
    timeout.unref?.();
    return { ...status, url };
  }
  async function cancel() {
    attempt++;
    clearListener();
    setSignedOut();
    return status;
  }
  async function signOut() {
    attempt++;
    clearListener();
    const old = session,
      tok = accessToken;
    setSignedOut();
    void (async () => {
      if (!old || !tok) return;
      try {
        await request(
          "/rest/v1/rpc/revoke_device",
          { device_id: old.device_id },
          tok,
        );
      } catch {}
      try {
        await request("/auth/v1/logout?scope=local", undefined, tok);
      } catch {}
    })();
    try {
      await store();
    } catch {}
    return status;
  }
  return {
    status: () => status,
    live: (): LiveAccount | null =>
      session && {
        deviceId: session.device_id,
        publicKey: publicKeyOf(session.private_key),
      },
    token: () => accessToken,
    onSessionChange: (callback: () => void) => {
      liveChanged = callback;
    },
    async call(method: string, path: string, body?: unknown, prefer?: string) {
      if (!session)
        throw Object.assign(new Error("Sign in to continue"), {
          code: "SIGNED_OUT",
        });
      if (expiresAt < Date.now() + 60000 && !(await refresh()))
        throw new Error("Could not refresh the cloud session");
      const result = await request(path, body, accessToken, method, prefer);
      if (!result.response.ok)
        throw Object.assign(
          new Error(String(result.data?.message ?? "Cloud request failed")),
          { status: result.response.status },
        );
      return result.data;
    },
    signIn,
    google,
    cancel,
    signOut,
    heartbeat,
    close,
  };
}
