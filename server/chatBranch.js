// Copy the saved prefix on the server. A client cannot add or replace earlier turns.
export function buildChatBranch(source, messageId, now = new Date()) {
  if (!Array.isArray(source?.messages) || typeof messageId !== "string" || !messageId) return null;
  const index = source.messages.findIndex(message => message?.id === messageId);
  if (index < 0 || !["user", "assistant"].includes(source.messages[index].role)) return null;
  const topic = String(source.title || "Chat").replace(/^Branch · /u, "");
  return {
    userId: source.userId,
    academicProfileId: source.academicProfileId,
    title: ("Branch · " + topic).slice(0, 100),
    messages: source.messages.slice(0, index + 1),
    branchOf: { sessionId: source._id.toString(), messageId, position: index + 1 },
    ...(source.assistantContext ? { assistantContext: source.assistantContext } : {}),
    createdAt: now,
    updatedAt: now,
  };
}
