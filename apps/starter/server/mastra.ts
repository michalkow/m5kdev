import { initializeMemoryPersistence } from "@m5kdev/backend/modules/ai/ai.persistence";
import { conversationPersistence } from "./src/modules/conversation/conversation.persistence";

void initializeMemoryPersistence(conversationPersistence).catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
