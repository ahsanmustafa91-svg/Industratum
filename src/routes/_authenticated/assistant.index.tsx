import { createFileRoute, Link, useRouter } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Clock3, Loader2, MessageSquare, Plus } from "lucide-react";
import { toast } from "sonner";
import { DashboardShell } from "@/components/layout/DashboardShell";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import {
  listAssistantConversations,
  createAssistantConversation,
} from "@/lib/assistant-conversations.functions";

export const Route = createFileRoute("/_authenticated/assistant/")({
  head: () => ({
    meta: [
      { title: "Kisan Dost Conversations — Industratum Global" },
      { name: "description", content: "Open or start a saved Kisan Dost farming conversation." },
      { property: "og:title", content: "Kisan Dost Conversations — Industratum Global" },
      { property: "og:description", content: "Your saved Kisan Dost farming conversations." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: ConversationHistoryPage,
});

function ConversationHistoryPage() {
  const router = useRouter();
  const listConversations = useServerFn(listAssistantConversations);
  const createConversation = useServerFn(createAssistantConversation);
  const conversationsQuery = useQuery({
    queryKey: ["assistant-conversations"],
    queryFn: () => listConversations(),
  });

  const startConversation = async () => {
    try {
      const conversation = await createConversation({ data: { fieldId: null } });
      await router.navigate({
        to: "/assistant/$conversationId",
        params: { conversationId: conversation.id },
      });
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not start a conversation.");
    }
  };

  const conversations = conversationsQuery.data ?? [];
  return (
    <DashboardShell
      title="Kisan Dost"
      description="Your saved conversations"
      actions={
        <Button onClick={() => void startConversation()} disabled={conversationsQuery.isPending}>
          <Plus className="mr-2 size-4" /> New conversation
        </Button>
      }
    >
      <div className="mx-auto max-w-3xl space-y-5">
        <div className="flex items-center gap-3">
          <MessageSquare className="size-5 text-primary" />
          <h2 className="text-base font-semibold">Conversation history</h2>
          <span className="text-sm text-muted-foreground">{conversations.length}</span>
        </div>
        {conversationsQuery.isPending ? (
          <div
            className="flex items-center justify-center py-16 text-muted-foreground"
            aria-label="Loading conversations"
          >
            <Loader2 className="size-5 animate-spin" />
          </div>
        ) : conversationsQuery.isError ? (
          <Card className="surface-card border-0">
            <CardContent className="flex flex-col items-center gap-3 py-12 text-center">
              <p className="text-sm text-muted-foreground">
                Your conversations could not be loaded.
              </p>
              <Button variant="secondary" onClick={() => void conversationsQuery.refetch()}>
                Try again
              </Button>
            </CardContent>
          </Card>
        ) : conversations.length === 0 ? (
          <Card className="surface-card border-0">
            <CardContent className="flex flex-col items-center gap-3 py-14 text-center">
              <MessageSquare className="size-9 text-muted-foreground" />
              <div>
                <h3 className="font-medium">No conversations yet</h3>
                <p className="mt-1 text-sm text-muted-foreground">
                  Start a conversation with Kisan Dost.
                </p>
              </div>
              <Button onClick={() => void startConversation()}>
                <Plus className="mr-2 size-4" /> New conversation
              </Button>
            </CardContent>
          </Card>
        ) : (
          <div className="divide-y divide-border">
            {conversations.map((conversation) => (
              <Link
                key={conversation.id}
                to="/assistant/$conversationId"
                params={{ conversationId: conversation.id }}
                className="flex items-center justify-between gap-4 py-4 transition-colors hover:bg-muted/40"
              >
                <div className="flex min-w-0 items-center gap-3">
                  <MessageSquare className="size-4 shrink-0 text-muted-foreground" />
                  <div className="min-w-0">
                    <p className="truncate text-sm font-medium">{conversation.title}</p>
                    <p className="mt-1 text-xs text-muted-foreground">
                      {conversation.field_id ? "Field-specific advice" : "General advice"}
                    </p>
                  </div>
                </div>
                <span className="flex shrink-0 items-center gap-1.5 text-xs text-muted-foreground">
                  <Clock3 className="size-3.5" />{" "}
                  {new Date(conversation.updated_at).toLocaleDateString()}
                </span>
              </Link>
            ))}
          </div>
        )}
      </div>
    </DashboardShell>
  );
}
