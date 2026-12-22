import type { Cloud, Overview, Signed, Task } from "./cloud.ts";

const COMPUTER = "demo-computer";
const answers: Record<string, string> = {
  "demo-1":
    "Sign-in starts in src/auth/login.ts. It checks the password, creates a session and stores its id in a cookie. The cookie ends after 30 days.",
  "demo-2":
    "Two tests failed because they used today's date. They now use a fixed date. All 48 tests pass.",
};
const sample = "This is a sample answer. In the real app, your agent answers.";

/** The app without an account or a computer. Sends nothing anywhere. */
export function createDemo(now: () => number = Date.now): Cloud {
  const ago = (minutes: number) =>
    new Date(now() - minutes * 60_000).toISOString();
  const row = (
    id: string,
    title: string,
    project: string,
    minutes: number,
    status = "COMPLETED",
  ): Task => ({
    id,
    title,
    project,
    status,
    created_at: ago(minutes),
    computer_id: COMPUTER,
  });
  const tasks = [
    row("demo-1", "Explain how sign-in works", "Bakery website", 12),
    row("demo-2", "Fix the failing date tests", "Booking app", 95),
  ];
  const projects = [
    { id: "demo-website", name: "Bakery website" },
    { id: "demo-booking", name: "Booking app" },
  ];
  const ends = new Map<string, number>();
  let count = 2;
  return {
    email: () => "Demo, no account",
    deviceName: "Demo phone",
    open: async () => true,
    signIn: async () => {},
    signOut: async () => {},
    deleteAccount: async () => {},
    claim: async () => {
      throw new Error("The demo already has a computer.");
    },
    pairing: async () => null,
    async overview(): Promise<Overview> {
      for (const x of tasks)
        if (x.status === "RUNNING" && now() >= ends.get(x.id)!)
          x.status = "COMPLETED";
      return {
        computers: [
          {
            id: COMPUTER,
            name: "Demo computer",
            online: true,
            last_seen_at: ago(0),
            projects,
          },
        ],
        tasks: tasks.map((x) => ({ ...x })),
        waiting: [],
      };
    },
    async result(id) {
      return tasks.find((x) => x.id === id)?.status === "COMPLETED"
        ? (answers[id] ?? sample)
        : null;
    },
    sign: (target, command): Signed => ({
      request_id: `demo-${++count}`,
      target,
      payload: JSON.stringify(command),
      signature: "",
      tried: false,
    }),
    async send(signed) {
      const command = JSON.parse(signed.payload);
      const old = tasks.find((x) => x.id === command.task_id);
      if (command.action === "cancel") {
        if (old) old.status = "CANCELLED";
        return;
      }
      tasks.unshift(
        row(
          signed.request_id,
          old?.title ?? command.task.title,
          old?.project ??
            projects.find((x) => x.id === command.project_id)!.name,
          0,
          "RUNNING",
        ),
      );
      ends.set(signed.request_id, now() + 6000);
    },
    arrived: async () => false,
    async answer(id) {
      return {
        state: "accepted",
        task_id: tasks.some((x) => x.id === id) ? id : null,
      };
    },
  };
}
