import { agentEventSchema, type AgentEvent } from '@/schemas/events';
import { parseJsonStrict } from './json';

/** Serializes an `AgentEvent` into a single Server-Sent Events frame. */
export function formatSse(event: AgentEvent): string {
  return `data: ${JSON.stringify(event)}\n\n`;
}

/** Parses complete SSE frames from a buffer and returns the unconsumed remainder. */
export function parseSseBuffer(buffer: string): { events: AgentEvent[]; rest: string } {
  const frames = buffer.split('\n\n');
  const rest = frames.pop() ?? '';
  const events: AgentEvent[] = [];
  for (const frame of frames) {
    if (!frame.startsWith('data: ')) continue;
    const json = parseJsonStrict(frame.slice('data: '.length));
    if (!json.ok) continue;
    const parsed = agentEventSchema.safeParse(json.value);
    if (parsed.success) events.push(parsed.data);
  }
  return { events, rest };
}
