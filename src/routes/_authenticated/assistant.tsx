import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useState } from "react";
import { Loader2, MessageSquare, Plus } from "lucide-react";
import { toast } from "sonner";
import { DashboardShell } from "@/components/layout/DashboardShell";
import { Button } from "@/components/ui/button";
import {
  createAssistantConversation,
  listAssistantConversations,
} from "@/lib/assistant-conversations.functions";
import { getFields } from "@/lib/farm.functions";

export const Route = createFileRoute("/_authenticated/assistant")({
  head: () => ({
    meta: [
      { title: "Kisan Dost — conversation history" },
      { name: "description", content: "Open your saved Kisan Dost conversations or start a new farming advice chat." },
      { property: "og:title", content: "Kisan Dost — conversation history" },
      { property: "og:description", content: "Your saved farming advice conversations." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: ConversationHistoryPage,
});

function ConversationHistoryPage() {
  const navigate = useNavigate();
  const [creating, setCreating] = useState(false);
  const fetchConversations = useServerFn(listAssistantConversations);
  const createConversation = useServerFn(createAssistantConversation);
  const fetchFields = useServerFn(getFields);
  const conversationsQuery = useQuery({
    queryKey: ["assistant-conversations"],
    queryFn: () => fetchConversations(),
  });
  const fieldsQuery = useQuery({ queryKey: ["fields"], queryFn: () => fetchFields() });
  const fieldNames = new Map((fieldsQuery.data ?? []).map((field) => [field.id, field.name]));

  const startConversation = async () => {
    setCreating(true);
    try {
      const conversation = await createConversation({ data: { fieldId: null } });
      await conversationsQuery.refetch();
      await navigate({ to: "/assistant/$conversationId", params: { conversationId: conversation.id } });
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not start a conversation.");
    } finally {
      setCreating(false);
    }
  };

  return (
    <DashboardShell
      title="Kisan Dost"
      description="Your saved conversations"
      actions={
        <Button onClick={() => void startConversation()} disabled={creating}>
          {creating ? <Loader2 className="mr-2 size-4 animate-spin" /> : <Plus className="mr-2 size-4" />}
          New conversation
        </Button>
      }
    >
      <section className="mx-auto max-w-3xl">
        <h2 className="mb-4 text-base font-semibold">Conversation history</h2>
        {conversationsQuery.isLoading ? (
          <div className="grid min-h-48 place-items-center"><Loader2 className="size-6 animate-spin text-muted-foreground" /></div>
        ) : conversationsQuery.isError ? (
          <p className="py-8 text-sm text-destructive">Your conversations couldn’t be loaded. Please try again.</p>
        ) : conversationsQuery.data?.length ? (
          <div className="divide-y divide-border border-y border-border">
            {conversationsQuery.data.map((conversation) => (
              <Link
                key={conversation.id}
                to="/assistant/$conversationId"
                params={{ conversationId: conversation.id }}
                className="flex min-h-20 items-center gap-3 py-4 transition-colors hover:bg-accent/50"
              >
                <span className="grid size-10 shrink-0 place-items-center rounded-md bg-secondary text-secondary-foreground"><MessageSquare className="size-5" /></span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-medium">{conversation.title}</span>
                  <span className="mt-1 block text-xs text-muted-foreground">
                    {conversation.field_id ? fieldNames.get(conversation.field_id) ?? "Field" : "General question"}
                    {" · "}{new Date(conversation.updated_at).toLocaleDateString()}
                  </span>
                </span>
              </Link>
            ))}
          </div>
        ) : (
          <div className="border-y border-border py-12 text-center">
            <MessageSquare className="mx-auto size-9 text-muted-foreground" />
            <p className="mt-3 text-sm text-muted-foreground">Your conversations will appear here.</p>
            <Button className="mt-5" variant="secondary" onClick={() => void startConversation()} disabled={creating}>Start your first conversation</Button>
          </div>
        )}
      </section>
    </DashboardShell>
  );
}