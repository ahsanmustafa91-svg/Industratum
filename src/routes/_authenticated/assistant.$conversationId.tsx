import { createFileRoute } from "@tanstack/react-router";
import { getAssistantConversation } from "@/lib/assistant-conversations.functions";
import { AssistantConversation } from "@/components/assistant/AssistantConversation";

export const Route = createFileRoute("/_authenticated/assistant/$conversationId")({
  loader: ({ params }) =>
    getAssistantConversation({ data: { conversationId: params.conversationId } }),
  head: () => ({
    meta: [
      { title: "Kisan Dost Conversation — Industratum Global" },
      {
        name: "description",
        content: "Continue a saved field-aware farming conversation with Kisan Dost.",
      },
      { property: "og:title", content: "Kisan Dost Conversation — Industratum Global" },
      { property: "og:description", content: "Continue a saved conversation with Kisan Dost." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: AssistantConversationRoute,
});

function AssistantConversationRoute() {
  const conversation = Route.useLoaderData();
  return <AssistantConversation key={conversation.id} conversation={conversation} />;
}
