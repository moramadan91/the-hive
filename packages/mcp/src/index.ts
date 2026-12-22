import { connect, type Socket } from "node:net";
import { randomUUID } from "node:crypto";

export const tools = [
  {
    name: "list_agents",
    description: "List agents available to this run",
    inputSchema: {
      type: "object",
      properties: {},
      additionalProperties: false,
    },
  },
  {
    name: "delegate_task",
    description: "Delegate work to an agent",
    inputSchema: {
      type: "object",
      properties: {
        agent: { type: "string" },
        task: { type: "string", minLength: 1, maxLength: 20000 },
        access: { type: "string", enum: ["read", "edit"] },
      },
      required: ["agent", "task", "access"],
      additionalProperties: false,
    },
  },
  {
    name: "task_result",
    description: "Wait for delegated work",
    inputSchema: {
      type: "object",
      properties: {
        task_id: { type: "string" },
        wait_seconds: { type: "integer", minimum: 0, maximum: 50 },
      },
      required: ["task_id", "wait_seconds"],
      additionalProperties: false,
    },
  },
] as const;

export class RunnerClient {
  private socket: Socket | undefined;
  private buffer = "";
  private readonly pending = new Map<string, (value: unknown) => void>();
  private readonly path: string;
  private readonly token: string;
  constructor(path: string, token: string) {
    this.path = path;
    this.token = token;
  }
  async open() {
    this.socket = connect(this.path);
    await new Promise<void>((resolve, reject) => {
      this.socket!.setEncoding("utf8");
      this.socket!.once("connect", resolve);
      this.socket!.once("error", reject);
      this.socket!.on("error", (error) => this.rejectPending(error));
      this.socket!.on("close", () =>
        this.rejectPending(new Error("Runner connection closed")),
      );
    });
    this.socket.on("data", (chunk: string) => {
      this.buffer += chunk;
      let i: number;
      while ((i = this.buffer.indexOf("\n")) >= 0) {
        const frame = JSON.parse(this.buffer.slice(0, i));
        this.buffer = this.buffer.slice(i + 1);
        const done = this.pending.get(frame.id);
        if (done) {
          this.pending.delete(frame.id);
          done(
            frame.error
              ? Object.assign(new Error(frame.error.message), frame.error)
              : frame.result,
          );
        }
      }
    });
    await this.call("hello", {
      token: this.token,
      hello: {
        surface: "desktop",
        app_version: "mcp",
        min_protocol: 1,
        max_protocol: 1,
      },
    });
  }
  private rejectPending(error: Error) {
    for (const done of this.pending.values()) done(error);
    this.pending.clear();
  }
  call(method: string, fields: Record<string, unknown> = {}): Promise<unknown> {
    const id = randomUUID();
    return new Promise((resolve, reject) => {
      this.pending.set(id, (value) =>
        value instanceof Error ? reject(value) : resolve(value),
      );
      this.socket!.write(`${JSON.stringify({ method, id, ...fields })}\n`);
    });
  }
  close() {
    this.socket?.destroy();
  }
}
