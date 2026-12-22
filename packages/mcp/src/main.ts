import { Server } from "@modelcontextprotocol/sdk/server/index.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import {
  CallToolRequestSchema,
  ListToolsRequestSchema,
} from "@modelcontextprotocol/sdk/types.js";
import { RunnerClient, tools } from "./index.ts";

const path = process.env.HIVE_SOCKET;
const token = process.env.HIVE_RUN_TOKEN;
if (!path || !token)
  throw new Error("Hive MCP socket configuration is missing");
const runner = new RunnerClient(path, token);
await runner.open();
const server = new Server(
  { name: "the-hive", version: "0.0.0" },
  { capabilities: { tools: {} } },
);
server.setRequestHandler(ListToolsRequestSchema, async () => ({
  tools: [...tools],
}));
server.setRequestHandler(CallToolRequestSchema, async (request) => {
  const name = request.params.name;
  const method =
    name === "list_agents"
      ? "mcp.agents"
      : name === "delegate_task"
        ? "mcp.delegate"
        : name === "task_result"
          ? "mcp.result"
          : null;
  if (!method) throw new Error("Unknown Hive tool");
  try {
    const result = await runner.call(method, request.params.arguments ?? {});
    return { content: [{ type: "text", text: JSON.stringify(result) }] };
  } catch (error) {
    return {
      isError: true,
      content: [
        {
          type: "text",
          text:
            error instanceof Error ? error.message : "Runner request failed",
        },
      ],
    };
  }
});
await server.connect(new StdioServerTransport());
