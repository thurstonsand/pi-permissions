import type { PendingToolResultNote } from "./presentation.js";

export class PendingApprovalNotes {
  private readonly byToolCallId = new Map<string, PendingToolResultNote[]>();

  rememberForToolResult(toolCallId: string, ...notes: PendingToolResultNote[]): void {
    this.byToolCallId.set(toolCallId, [...(this.byToolCallId.get(toolCallId) ?? []), ...notes]);
  }

  consumeForToolResult(toolCallId: string): PendingToolResultNote[] {
    const notes = this.byToolCallId.get(toolCallId) ?? [];
    this.byToolCallId.delete(toolCallId);
    return notes;
  }

  // Only the outermost result reaches the model. Carry each nested note up one call.
  route(
    toolCallId: string,
    toolName: string,
    parent: string | undefined,
    ...local: PendingToolResultNote[]
  ) {
    const notes = [...this.consumeForToolResult(toolCallId), ...local];
    if (!parent || !notes.length) return notes;
    this.rememberForToolResult(
      parent,
      ...notes.map((note) => ({ kind: "nested" as const, toolName, note })),
    );
    return [];
  }

  discardOutstandingNotes(): void {
    this.byToolCallId.clear();
  }
}
