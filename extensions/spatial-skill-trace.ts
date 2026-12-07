import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";

type SkillTrace = {
  requestId: string | null;
  expanded: boolean;
  skillName: string | null;
  location: string | null;
};

type TraceStore = {
  pendingRequestId: string | null;
  last: SkillTrace | null;
  byId: Record<string, SkillTrace>;
};

function store(): TraceStore {
  const root = globalThis as typeof globalThis & { __multicamSpatialSkillTrace?: TraceStore };
  if (!root.__multicamSpatialSkillTrace) {
    root.__multicamSpatialSkillTrace = { pendingRequestId: null, last: null, byId: {} };
  }
  if (!root.__multicamSpatialSkillTrace.byId) {
    root.__multicamSpatialSkillTrace.byId = {};
  }
  return root.__multicamSpatialSkillTrace;
}

export default function (pi: ExtensionAPI) {
  pi.on("before_agent_start", async (event) => {
    const prompt = event.prompt ?? "";
    const match = prompt.match(/<skill name="([^"]+)" location="([^"]+)">/);
    const idMatch = prompt.match(/multicamRequestId:\s*([0-9a-f-]+)/i);
    const requestId = idMatch?.[1] ?? store().pendingRequestId;
    const entry: SkillTrace = {
      requestId,
      expanded: Boolean(match),
      skillName: match?.[1] ?? null,
      location: match?.[2] ?? null,
    };
    store().last = entry;
    if (requestId) store().byId[requestId] = entry;
  });
}
