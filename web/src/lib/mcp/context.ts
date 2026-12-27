import { AsyncLocalStorage } from 'node:async_hooks';

// Dec 27 (his words): "She should be able to quickly operate everything. You should be able to operate the APIs of this
// app, all the APIs". An assistant's call runs the app's own route handlers inside this context: the session is that one
// profile, and nothing in the call starts the stylist's own AI ("i do not want to burn my API tokens").

export interface McpCall { householdId: string; userId: string; email: string }
export const mcpCall = new AsyncLocalStorage<McpCall>();
/** True while an assistant's call is running: skip anything that would start the stylist's own AI. */
export const inAssistantCall = () => mcpCall.getStore() !== undefined;
