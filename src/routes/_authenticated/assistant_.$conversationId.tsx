import { createFileRoute } from "@tanstack/react-router";
import { AssistantConversation } from "@/components/assistant/AssistantConversation";

export const Route = createFileRoute("/_authenticated/assistant_/$conversationId")({
  head: () => ({
    meta: [
      { title: "Kisan Dost — saved conversation" },
      { name: "description", content: "Continue a saved conversation with Kisan Dost, your field-aware farming adviser." },
      { property: "og:title", content: "Kisan Dost — saved conversation" },
      { property: "og:description", content: "Continue your saved farming advice conversation." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: ConversationPage,
});

function ConversationPage() {
  const { conversationId } = Route.useParams();
  return <AssistantConversation key={conversationId} conversationId={conversationId} />;
}