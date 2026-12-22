import test from "node:test";
import assert from "node:assert/strict";
import {
  Id,
  Slug,
  Timestamp,
  Money,
  RelativePath,
  Base64Key32,
  Base64Signature64,
  Base64Mac32,
  Sha256Hex,
} from "../src/common.ts";
import {
  Connection,
  CloudConnection,
  UsageSnapshot,
  connectionDisplayState,
  isPaidPerUse,
  termsAllowAutomation,
  Terms,
} from "../src/connection.ts";
import {
  ProviderError,
  errorDisposition,
  ERROR_DISPOSITIONS,
} from "../src/errors.ts";
import {
  Task,
  TaskRun,
  TaskStatus,
  TASK_TRANSITIONS,
  canTransitionTask,
  Checkpoint,
} from "../src/task.ts";
import {
  ApprovalRequest,
  ApprovalDecision,
  ACTION_LEVELS,
  requiresApproval,
} from "../src/policy.ts";
import {
  RoutingDecision,
  RoutingPolicy,
  TaskClassification,
  LeadConfig,
  FALLBACK_TRANSITIONS,
  FallbackState,
  canTransitionFallback,
} from "../src/routing.ts";
import {
  CommandPayload,
  parseCommandPayload,
  SignedCommand,
  CommandAck,
  RemoteEvent,
  parseRemoteEvent,
  VersionHello,
  negotiateProtocol,
  PairingClaim,
  PairingOffer,
} from "../src/remote.ts";
import {
  ImageRequest,
  MediaJob,
  Asset,
  ImageModelCapabilities,
} from "../src/creative.ts";
import { AgentEvent } from "../src/adapters.ts";
import { CliInvocation, AgentRunRequest } from "../src/adapters.ts";
import { ProviderDefinition } from "../src/connection.ts";
const u = "00000000-0000-4000-8000-000000000001";
const v = "00000000-0000-4000-8000-000000000002";
const at = "2026-12-22T12:00:00Z";
const baseConnection = {
  id: u,
  provider_id: "claude-code",
  device_id: u,
  account_label: "Me",
  method: "cli_login",
  runtime_kind: "first_party_cli",
  runtime_version: null,
  enabled: true,
  enabled_roles: ["lead"],
  billing: { source: "subscription" },
  terms: {
    verdict: "allowed",
    evidence_url: null,
    verified_at: null,
    acknowledged_at: null,
  },
  credential: { kind: "provider_cli_session" },
  last_checked_at: null,
  auth_state: "connected",
  entitlement: "verified",
  availability: { state: "available" },
  usage_visibility: "unavailable",
};
const baseTask = {
  id: u,
  project_id: v,
  title: "Task",
  description: "",
  acceptance_criteria: ["done"],
  status: "DRAFT",
  blocked_reason: null,
  pending_approval_id: null,
  depends_on: [],
  policy_level: "standard",
  created_by_device_id: u,
  created_at: at,
  updated_at: at,
};
const baseCmd = {
  protocol_version: 1,
  request_id: u,
  sender_device_id: u,
  target_device_id: v,
  issued_at: at,
  expires_at: "2026-12-23T12:00:00Z",
  command: {
    type: "agent_task_request",
    project_id: u,
    agent_id: "claude-code",
    task: { title: "Fix", description: "", acceptance_criteria: ["Pass"] },
    requested_policy: "standard",
  },
};
test("primitive schemas accept and reject", () => {
  assert.equal(Id.safeParse(u).success, true);
  assert.equal(Id.safeParse("x").success, false);
  assert.equal(Slug.safeParse("a-b").success, true);
  assert.equal(Slug.safeParse("A").success, false);
  assert.equal(Timestamp.safeParse(at).success, true);
  assert.equal(Timestamp.safeParse("no").success, false);
  assert.equal(Money.safeParse({ micros: 0, currency: "USD" }).success, true);
  assert.equal(Money.safeParse({ micros: -1, currency: "USD" }).success, false);
  assert.equal(RelativePath.safeParse("src/a.ts").success, true);
  for (const path of [
    "",
    "/x",
    "C:/x",
    "a\\b",
    "a\0b",
    "a/./b",
    "a/../b",
    "a//b",
  ])
    assert.equal(RelativePath.safeParse(path).success, false);
  assert.equal(Base64Key32.safeParse("A".repeat(43) + "=").success, true);
  assert.equal(Base64Key32.safeParse("A".repeat(44)).success, false);
  assert.equal(
    Base64Signature64.safeParse("A".repeat(86) + "==").success,
    true,
  );
  assert.equal(Base64Mac32.safeParse("A".repeat(43) + "=").success, true);
  assert.equal(Sha256Hex.safeParse("a".repeat(64)).success, true);
});
test("every contract object schema accepts a valid object and rejects an extra key", () => {
  const samples: Array<
    [{ safeParse(value: unknown): { success: boolean } }, unknown]
  > = [
    [Connection, baseConnection],
    [
      ProviderDefinition,
      {
        id: "test-provider",
        display_name: "Test",
        runtime_kind: "direct_api",
        docs_url: "https://example.com/docs",
        usage_url: null,
        methods: [
          {
            method: "api_key",
            billing_sources: ["api_usage"],
            terms: {
              verdict: "allowed",
              evidence_url: null,
              verified_at: null,
              acknowledged_at: null,
            },
            login_check: "none",
            quota_readable: "unknown",
            platforms: ["macos"],
          },
        ],
      },
    ],
    [
      CliInvocation,
      {
        executable: "/usr/bin/agent",
        args: [],
        cwd: "/tmp",
        env_allowlist: [],
        stdin: null,
        timeout_ms: 1,
      },
    ],
    [
      AgentRunRequest,
      {
        run_id: u,
        task: baseTask,
        model_id: "m",
        role: "worker",
        worktree_path: "/tmp/work",
        policy_level: "standard",
        instructions: "go",
        checkpoint: null,
      },
    ],
    [
      CloudConnection,
      (({ credential: _credential, ...cloud }) => cloud)(baseConnection),
    ],
    [
      UsageSnapshot,
      {
        connection_id: u,
        kind: "hive_observed",
        source: "hive_observed",
        confidence: "estimated",
        used_percent: null,
        resets_at: null,
        amount: null,
        captured_at: at,
      },
    ],
    [
      ProviderError,
      {
        category: "unknown",
        message: "x",
        retry_after_ms: null,
        resets_at: null,
        provider_code: null,
        occurred_at: at,
      },
    ],
    [Task, baseTask],
    [
      Checkpoint,
      {
        id: u,
        task_id: v,
        from_run_id: u,
        base_commit: "a",
        head_commit: "b",
        branch: "the-hive/x",
        files_changed: [],
        criteria: [],
        tests: [],
        work_done: "",
        remaining_work: "",
        reason: null,
        created_at: at,
      },
    ],
    [
      TaskRun,
      {
        id: u,
        task_id: u,
        attempt: 1,
        model_entry_id: u,
        role: "worker",
        started_at: at,
        ended_at: null,
        exit_code: null,
        outcome: null,
        error: null,
      },
    ],
    [
      ApprovalDecision,
      {
        approval_id: u,
        action_digest: "a".repeat(64),
        decision: "approve",
        decided_at: at,
      },
    ],
    [
      ApprovalRequest,
      {
        id: u,
        task_id: u,
        run_id: null,
        action: "deploy",
        level: "critical",
        summary: "Deploy",
        project_id: u,
        device_id: v,
        action_digest: "a".repeat(64),
        created_at: at,
        expires_at: "2026-12-22T12:01:00Z",
      },
    ],
    [
      TaskClassification,
      {
        task_type: "feature",
        complexity: "medium",
        uncertainty: "low",
        context_tokens: 10,
        required_capabilities: ["coding"],
        action_kinds: ["run_agent"],
        risk: "low",
        reversible: true,
        latency: "background",
        verification: { run_tests: true, independent_review: false },
        minimum_tier: "standard",
      },
    ],
    [
      RoutingPolicy,
      {
        mode: "automatic",
        strategy: "cost_first",
        rules: [],
        fallback_entry_ids: [],
        allow_provider_switch: true,
        paid_connection_ids: [],
        max_task_cost: null,
        max_session_cost: null,
      },
    ],
    [
      LeadConfig,
      {
        primary_entry_id: u,
        backup_entry_ids: [],
        automatic_failover: true,
        delegable_task_types: ["bug_fix"],
        may_use_paid: false,
        may_run_parallel: false,
        max_task_cost: null,
        max_session_cost: null,
      },
    ],
    [
      RoutingDecision,
      {
        id: u,
        task_id: v,
        dry_run: true,
        selected_entry_id: u,
        candidates: [{ entry_id: u, eligible: true, rejections: [] }],
        fallback_entry_ids: [],
        reason: "ok",
        billing_source: null,
        estimated_cost: null,
        override: null,
        created_at: at,
      },
    ],
    [CommandPayload, baseCmd],
    [
      SignedCommand,
      { payload: "{}", signature: "A".repeat(86) + "==", key_id: u },
    ],
    [
      CommandAck,
      { request_id: u, status: "accepted", reason: null, task_id: null, at },
    ],
    [
      RemoteEvent,
      {
        event_id: u,
        device_id: u,
        project_id: u,
        task_id: u,
        seq: 1,
        at,
        protocol_version: 1,
        event: { type: "progress", summary: "working" },
      },
    ],
    [
      VersionHello,
      {
        surface: "desktop",
        app_version: "1",
        min_protocol: 1,
        max_protocol: 2,
      },
    ],
    [
      PairingOffer,
      {
        version: 1,
        pairing_id: u,
        secret: "A".repeat(43),
        desktop_device_id: u,
        desktop_public_key: "A".repeat(43) + "=",
        expires_at: at,
      },
    ],
    [
      PairingClaim,
      {
        pairing_id: u,
        mobile_device_id: v,
        mobile_public_key: "A".repeat(43) + "=",
        device_name: "Phone",
        platform: "ios",
        proof: "A".repeat(43) + "=",
      },
    ],
    [
      ImageModelCapabilities,
      {
        model_id: "m",
        text_to_image: null,
        edit: null,
        max_reference_images: null,
        aspect_ratios: null,
        sizes: null,
        formats: null,
        transparency: null,
        async_jobs: null,
        verified_at: at,
        source_url: null,
      },
    ],
    [
      ImageRequest,
      {
        id: u,
        connection_id: u,
        model_id: "m",
        operation: "generate",
        prompt: "draw",
        reference_asset_ids: [],
        output: { aspect_ratio: "1:1", size: "small", format: "png", count: 1 },
        project_id: null,
        consent: {
          provider_id: "openai",
          sends_prompt: true,
          asset_ids: [],
          billing_source: "local",
          estimated_cost: null,
          confirmed_at: at,
        },
        provider_options: { provider: "openai", options: {} },
      },
    ],
    [
      MediaJob,
      {
        id: u,
        request_id: v,
        status: "succeeded",
        progress_percent: 100,
        asset_ids: [u],
        error: null,
        created_at: at,
        updated_at: at,
      },
    ],
    [
      Asset,
      {
        id: u,
        project_id: null,
        relative_path: "img/a.png",
        mime_type: "image/png",
        bytes: 1,
        sha256: "a".repeat(64),
        width: 1,
        height: 1,
        origin: "generated",
        request_id: null,
        created_at: at,
      },
    ],
  ];
  for (const [schema, value] of samples) {
    assert.equal(schema.safeParse(value).success, true);
    assert.equal(
      schema.safeParse({ ...(value as object), extra: true }).success,
      false,
    );
  }
});
test("AgentEvent accepts and rejects all ten event variants", () => {
  const approval = {
    id: u,
    task_id: u,
    run_id: u,
    action: "write_workspace",
    level: "standard",
    summary: "Write file",
    project_id: u,
    device_id: u,
    action_digest: "a".repeat(64),
    created_at: at,
    expires_at: "2026-12-22T12:01:00Z",
  };
  const error = {
    category: "runtime_failure",
    message: "Failed",
    retry_after_ms: null,
    resets_at: null,
    provider_code: null,
    occurred_at: at,
  };
  const base = { run_id: u, seq: 0, at };
  const cases = [
    { type: "started", data: { model_id: "m" } },
    { type: "message", data: { text: "hello" } },
    { type: "tool_call", data: { tool_name: "read", input: "{}" } },
    { type: "output", data: { text: "done" } },
    { type: "file_changed", data: { path: "src/a.ts", change: "modified" } },
    {
      type: "usage",
      data: { input_tokens: 1, output_tokens: 2, amount_micros: null },
    },
    { type: "approval_requested", data: { approval } },
    {
      type: "needs_input",
      data: { prompt: "Continue?", pending_approval_id: null },
    },
    { type: "error", data: { error } },
    { type: "finished", data: { outcome: "succeeded", exit_code: 0 } },
  ];
  for (const event of cases) {
    assert.equal(
      AgentEvent.safeParse({ ...base, ...event }).success,
      true,
      event.type,
    );
    assert.equal(
      AgentEvent.safeParse({
        ...base,
        ...event,
        data: { ...event.data, invalid: true },
      }).success,
      false,
      event.type,
    );
  }
});
test("all twelve connection display states and terms table", () => {
  const c = { ...baseConnection, availability: { state: "available" } };
  const variants = [
    { auth_state: "not_connected" },
    { auth_state: "disconnected" },
    { auth_state: "expired" },
    { availability: { state: "restricted" } },
    { entitlement: "action_required" },
    { availability: { state: "provider_unavailable" } },
    { availability: { state: "quota_exhausted" } },
    { availability: { state: "rate_limited" } },
    { entitlement: "unverified" },
    { usage_visibility: "official_api" },
    { billing: { source: "subscription" } },
    { billing: { source: "local" } },
  ];
  const expected = [
    "not_connected",
    "disconnected",
    "auth_expired",
    "restricted",
    "action_required",
    "provider_unavailable",
    "quota_exhausted",
    "rate_limited",
    "entitlement_unknown",
    "usage_available",
    "connected_quota_not_exposed",
    "connected",
  ];
  variants.forEach((variant, index) =>
    assert.equal(
      connectionDisplayState({
        ...c,
        ...variant,
        availability: { ...c.availability, ...(variant.availability ?? {}) },
      } as never),
      expected[index],
    ),
  );
  for (const verdict of [
    "allowed",
    "conditional",
    "prohibited",
    "unclear",
  ] as const)
    for (const acknowledged of [null, at]) {
      const terms = {
        verdict,
        evidence_url: null,
        verified_at: null,
        acknowledged_at: acknowledged,
      };
      assert.equal(Terms.safeParse(terms).success, true);
      assert.equal(
        termsAllowAutomation(terms),
        verdict === "allowed" ||
          ((verdict === "conditional" || verdict === "unclear") &&
            acknowledged !== null),
      );
    }
  assert.equal(isPaidPerUse("unknown"), true);
  const approval = {
    id: u,
    task_id: u,
    run_id: null,
    action: "deploy",
    level: "critical",
    summary: "Deploy",
    project_id: u,
    device_id: v,
    action_digest: "a".repeat(64),
    created_at: at,
    expires_at: "2026-12-22T12:01:00Z",
  };
  assert.equal(
    ApprovalRequest.safeParse({ ...approval, expires_at: at }).success,
    false,
  );
  assert.equal(
    Task.safeParse({ ...baseTask, status: "BLOCKED" }).success,
    false,
  );
  assert.equal(
    Task.safeParse({ ...baseTask, status: "DRAFT", blocked_reason: "quota" })
      .success,
    false,
  );
  assert.equal(
    ProviderDefinition.safeParse({
      id: "test-provider",
      display_name: "Test",
      runtime_kind: "direct_api",
      docs_url: "https://example.com/docs",
      usage_url: null,
      methods: [
        {
          method: "api_key",
          billing_sources: ["api_usage"],
          terms: {
            verdict: "allowed",
            evidence_url: null,
            verified_at: null,
            acknowledged_at: null,
          },
          login_check: "none",
          quota_readable: "unknown",
          platforms: ["macos"],
        },
        {
          method: "api_key",
          billing_sources: ["local"],
          terms: {
            verdict: "allowed",
            evidence_url: null,
            verified_at: null,
            acknowledged_at: null,
          },
          login_check: "none",
          quota_readable: "no",
          platforms: ["windows"],
        },
      ],
    }).success,
    false,
  );
  assert.equal(
    TaskClassification.safeParse({
      task_type: "feature",
      complexity: "low",
      uncertainty: "low",
      context_tokens: 1,
      required_capabilities: [],
      action_kinds: [],
      risk: "high",
      reversible: true,
      latency: "background",
      verification: { run_tests: false, independent_review: false },
      minimum_tier: "standard",
    }).success,
    false,
  );
  assert.equal(
    Connection.safeParse({
      ...baseConnection,
      availability: { state: "available", until: at },
    }).success,
    false,
  );
  assert.equal(
    UsageSnapshot.safeParse({
      connection_id: u,
      kind: "hive_observed",
      source: "unavailable",
      confidence: "unavailable",
      used_percent: 1,
      resets_at: null,
      amount: null,
      captured_at: at,
    }).success,
    false,
  );
  assert.equal(
    RoutingDecision.safeParse({
      id: u,
      task_id: v,
      dry_run: true,
      selected_entry_id: null,
      candidates: [{ entry_id: u, eligible: true, rejections: ["auth"] }],
      fallback_entry_ids: [],
      reason: "x",
      billing_source: null,
      estimated_cost: null,
      override: null,
      created_at: at,
    }).success,
    false,
  );
  assert.equal(
    RoutingDecision.safeParse({
      id: u,
      task_id: v,
      dry_run: true,
      selected_entry_id: v,
      candidates: [{ entry_id: u, eligible: true, rejections: [] }],
      fallback_entry_ids: [],
      reason: "x",
      billing_source: null,
      estimated_cost: null,
      override: null,
      created_at: at,
    }).success,
    false,
  );
  assert.equal(
    ImageRequest.safeParse({
      id: u,
      connection_id: u,
      model_id: "m",
      operation: "generate",
      prompt: "x",
      reference_asset_ids: [],
      output: { aspect_ratio: "1:1", size: "small", format: "png", count: 1 },
      project_id: null,
      consent: {
        provider_id: "google",
        sends_prompt: true,
        asset_ids: [],
        billing_source: "local",
        estimated_cost: null,
        confirmed_at: at,
      },
      provider_options: { provider: "openai", options: {} },
    }).success,
    false,
  );
  assert.equal(
    MediaJob.safeParse({
      id: u,
      request_id: v,
      status: "succeeded",
      progress_percent: 100,
      asset_ids: [],
      error: null,
      created_at: at,
      updated_at: at,
    }).success,
    false,
  );
  assert.equal(
    CommandAck.safeParse({
      request_id: u,
      status: "accepted",
      reason: "stale",
      task_id: null,
      at,
    }).success,
    false,
  );
  assert.equal(
    VersionHello.safeParse({
      surface: "desktop",
      app_version: "1",
      min_protocol: 2,
      max_protocol: 1,
    }).success,
    false,
  );
  assert.equal(
    SignedCommand.safeParse({
      payload: "é".repeat(32769),
      signature: "A".repeat(86) + "==",
      key_id: u,
    }).success,
    false,
  );
});
test("state machines, approvals, routing and usage rules", () => {
  const taskTable = {
    DRAFT: ["PLANNED", "CANCELLED"],
    PLANNED: ["WAITING_APPROVAL", "QUEUED", "CANCELLED"],
    WAITING_APPROVAL: ["QUEUED", "PLANNED", "CANCELLED"],
    QUEUED: ["PREPARING_WORKSPACE", "BLOCKED", "CANCELLED"],
    PREPARING_WORKSPACE: ["RUNNING", "FAILED", "CANCELLED"],
    RUNNING: [
      "VERIFYING",
      "NEEDS_INPUT",
      "BLOCKED",
      "QUEUED",
      "FAILED",
      "CANCELLED",
    ],
    NEEDS_INPUT: ["RUNNING", "QUEUED", "FAILED", "CANCELLED"],
    BLOCKED: ["QUEUED", "FAILED", "CANCELLED"],
    VERIFYING: ["REVIEW_REQUIRED", "QUEUED", "FAILED", "CANCELLED"],
    REVIEW_REQUIRED: ["COMPLETED", "QUEUED", "FAILED", "CANCELLED"],
    FAILED: ["QUEUED"],
    COMPLETED: [],
    CANCELLED: [],
  } as const;
  assert.deepEqual(TASK_TRANSITIONS, taskTable);
  for (const [from, targets] of Object.entries(taskTable))
    for (const to of TaskStatus.options)
      assert.equal(
        canTransitionTask(from as never, to),
        (targets as readonly string[]).includes(to),
      );
  const reached = new Set(["DRAFT"]);
  for (let changed = true; changed;) {
    changed = false;
    for (const source of [...reached])
      for (const target of TASK_TRANSITIONS[
        source as keyof typeof TASK_TRANSITIONS
      ])
        if (!reached.has(target)) {
          reached.add(target);
          changed = true;
        }
  }
  assert.equal(reached.size, TaskStatus.options.length);
  for (const [from, targets] of Object.entries(TASK_TRANSITIONS))
    assert.equal(
      (targets as readonly string[]).includes("COMPLETED"),
      from === "REVIEW_REQUIRED",
    );
  const fallbackTable = {
    RUNNING: ["RETRY_WAIT", "CHECKPOINTING", "STOPPED"],
    RETRY_WAIT: ["RUNNING", "CHECKPOINTING", "STOPPED"],
    CHECKPOINTING: ["REROUTING", "STOPPED"],
    REROUTING: ["AWAITING_CONSENT", "HANDED_OFF", "STOPPED"],
    AWAITING_CONSENT: ["HANDED_OFF", "STOPPED"],
    HANDED_OFF: [],
    STOPPED: [],
  } as const;
  assert.deepEqual(FALLBACK_TRANSITIONS, fallbackTable);
  for (const [from, targets] of Object.entries(fallbackTable))
    for (const to of FallbackState.options)
      assert.equal(
        canTransitionFallback(from as never, to),
        (targets as readonly string[]).includes(to),
      );
  const errorTable = {
    rate_limit: "retry_same",
    service_overloaded: "retry_same",
    network: "retry_same",
    quota_window_exhausted: "fallback",
    quota_hard_exhausted: "fallback",
    invalid_model: "fallback",
    unsupported_capability: "fallback",
    auth_failed: "user_action",
    permission_denied: "user_action",
    billing_required: "user_action",
    runtime_failure: "return_to_lead",
    code_failure: "return_to_lead",
    provider_refusal: "return_to_lead",
    cancelled: "stop",
    unknown: "return_to_lead",
  } as const;
  assert.deepEqual(ERROR_DISPOSITIONS, errorTable);
  for (const [category, disposition] of Object.entries(errorTable))
    assert.equal(errorDisposition(category as never, 1), disposition);
  assert.equal(errorDisposition("network", 2), "retry_same");
  assert.equal(errorDisposition("network", 3), "fallback");
  assert.equal(errorDisposition("unknown", 999), "return_to_lead");
  const actionTable = {
    read_project: "read_only",
    read_status: "read_only",
    run_agent: "standard",
    write_workspace: "standard",
    run_tests: "standard",
    install_dependency: "elevated",
    modify_environment: "elevated",
    network_command: "elevated",
    write_outside_worktree: "elevated",
    enable_paid_billing: "elevated",
    merge_protected_branch: "critical",
    push: "critical",
    deploy: "critical",
    delete_data: "critical",
    access_production: "critical",
  } as const;
  assert.deepEqual(ACTION_LEVELS, actionTable);
  for (const action of Object.keys(
    actionTable,
  ) as (keyof typeof actionTable)[]) {
    assert.equal(
      requiresApproval(action, "critical"),
      ACTION_LEVELS[action] === "critical",
    );
  }
  assert.equal(requiresApproval("deploy", "critical"), true);
  assert.equal(
    ApprovalRequest.safeParse({
      id: u,
      task_id: u,
      run_id: null,
      action: "deploy",
      level: "standard",
      summary: "x",
      project_id: u,
      device_id: u,
      action_digest: "a".repeat(64),
      created_at: at,
      expires_at: at,
    }).success,
    false,
  );
  assert.equal(
    UsageSnapshot.safeParse({
      connection_id: u,
      kind: "hive_observed",
      source: "hive_observed",
      confidence: "verified",
      used_percent: null,
      resets_at: null,
      amount: null,
      captured_at: at,
    }).success,
    false,
  );
});
test("command byte limit, expiry, critical policy, ack, unknown events and negotiation", () => {
  assert.equal(
    parseCommandPayload(JSON.stringify(baseCmd)).command.type,
    "agent_task_request",
  );
  assert.throws(() => CommandPayload.parse({ ...baseCmd, expires_at: at }));
  assert.throws(() =>
    CommandPayload.parse({ ...baseCmd, expires_at: "2026-12-24T12:00:01Z" }),
  );
  assert.throws(() =>
    CommandPayload.parse({
      ...baseCmd,
      command: { ...baseCmd.command, requested_policy: "critical" },
    }),
  );
  const oversized = JSON.stringify({ text: "é".repeat(32_769) });
  assert.ok(oversized.length < 64 * 1024);
  assert.throws(() => parseCommandPayload(oversized), /Payload exceeds 64 KB/);
  assert.equal(
    SignedCommand.safeParse({
      payload: oversized,
      signature: "A".repeat(86) + "==",
      key_id: u,
    }).success,
    false,
  );
  assert.throws(() =>
    SignedCommand.parse({ payload: "{}", signature: "x", key_id: u }),
  );
  assert.equal(
    CommandAck.safeParse({
      request_id: u,
      status: "rejected",
      reason: "stale",
      task_id: null,
      at,
    }).success,
    true,
  );
  assert.equal(
    CommandAck.safeParse({
      request_id: u,
      status: "accepted",
      reason: "stale",
      task_id: null,
      at,
    }).success,
    false,
  );
  const envelope = {
    event_id: u,
    device_id: u,
    project_id: u,
    task_id: u,
    seq: 1,
    at,
    protocol_version: 1,
    event: { type: "future", new_data: true },
  };
  assert.equal(parseRemoteEvent(envelope).known, false);
  assert.equal(
    parseRemoteEvent({ ...envelope, protocol_version: 2 }).known,
    false,
  );
  assert.equal(
    parseRemoteEvent({ ...envelope, protocol_version: 3 }).known,
    false,
  );
  assert.throws(() =>
    parseRemoteEvent({ ...envelope, event: { type: "progress", summary: 2 } }),
  );
  const hello = (min_protocol: number, max_protocol: number) =>
    VersionHello.parse({
      surface: "desktop",
      app_version: "1",
      min_protocol,
      max_protocol,
    });
  assert.equal(negotiateProtocol(hello(1, 3), hello(2, 4)), 3);
  assert.equal(negotiateProtocol(hello(1, 1), hello(2, 3)), null);
});
