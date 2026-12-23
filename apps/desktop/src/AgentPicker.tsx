import type { Agent } from "./api";
export const efforts: Record<string, string> = {
  none: "None",
  minimal: "Minimal",
  low: "Low",
  medium: "Medium",
  high: "High",
  xhigh: "Extra high",
  max: "Max",
  ultra: "Ultra",
};
/** Empty model and effort mean the agent's own default. */
export type Pick = { agentId: string; model: string; effort: string };
/** Drops a model or effort the agent does not offer (any more). */
export function offered(agents: Agent[], pick: Pick): Pick {
  const agent = agents.find((a) => a.id === pick.agentId);
  const model = agent?.models.some((m) => m.id === pick.model)
    ? pick.model
    : "";
  const list = effortsOf(agent, model);
  return {
    agentId: pick.agentId,
    model,
    effort: list.includes(pick.effort) ? pick.effort : "",
  };
}
const effortsOf = (agent: Agent | undefined, model: string) =>
  agent?.models.find((m) => m.id === model)?.efforts ?? agent?.efforts ?? [];
export function AgentPicker({
  agents,
  value,
  onChange,
  label = "Agent",
  disabled,
}: {
  agents: Agent[];
  value: Pick;
  onChange: (next: Pick) => void;
  label?: string;
  disabled?: boolean;
}) {
  const agent = agents.find((a) => a.id === value.agentId);
  const { model, effort } = offered(agents, value);
  const list = effortsOf(agent, model);
  return (
    <>
      <label>
        {label}
        <select
          value={value.agentId}
          disabled={disabled}
          onChange={(e) =>
            onChange({ agentId: e.target.value, model: "", effort: "" })
          }
        >
          {!agent && <option value={value.agentId}>Pick an agent</option>}
          {agents.map((a) => (
            <option key={a.id} value={a.id}>
              {a.name}
            </option>
          ))}
        </select>
      </label>
      {!!agent?.models.length && (
        <label>
          Model
          <select
            value={model}
            disabled={disabled}
            onChange={(e) =>
              onChange(offered(agents, { ...value, model: e.target.value }))
            }
          >
            <option value="">Default</option>
            {agent.models.map((m) => (
              <option key={m.id} value={m.id}>
                {m.name}
              </option>
            ))}
          </select>
        </label>
      )}
      {!!list.length && (
        <label>
          Effort
          <select
            value={effort}
            disabled={disabled}
            onChange={(e) =>
              onChange({ ...value, model, effort: e.target.value })
            }
          >
            <option value="">Default</option>
            {list.map((x) => (
              <option key={x} value={x}>
                {efforts[x] ?? x}
              </option>
            ))}
          </select>
        </label>
      )}
    </>
  );
}
