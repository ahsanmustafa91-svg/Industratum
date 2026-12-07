import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { z } from "zod";

const uuid = z.string().uuid();

export const listAssistantConversations = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { data, error } = await context.supabase
      .from("assistant_conversations")
      .select("id, title, field_id, created_at, updated_at")
      .order("updated_at", { ascending: false })
      .limit(100);
    if (error) throw new Error(error.message);
    return data ?? [];
  });

export const createAssistantConversation = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) =>
    z.object({ fieldId: uuid.nullable().optional() }).parse(input),
  )
  .handler(async ({ context, data }) => {
    if (data.fieldId) {
      const { data: field, error: fieldError } = await context.supabase
        .from("fields")
        .select("id")
        .eq("id", data.fieldId)
        .maybeSingle();
      if (fieldError) throw new Error(fieldError.message);
      if (!field) throw new Error("That field is not available in your account.");
    }
    const { data: conversation, error } = await context.supabase
      .from("assistant_conversations")
      .insert({ user_id: context.userId, field_id: data.fieldId ?? null })
      .select("id, title, field_id, created_at, updated_at")
      .single();
    if (error) throw new Error(error.message);
    return conversation;
  });

export const getAssistantConversation = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => z.object({ conversationId: uuid }).parse(input))
  .handler(async ({ context, data }) => {
    const { data: conversation, error } = await context.supabase
      .from("assistant_conversations")
      .select("id, title, field_id, created_at, updated_at")
      .eq("id", data.conversationId)
      .maybeSingle();
    if (error) throw new Error(error.message);
    if (!conversation) throw new Error("This conversation could not be found.");
    const { data: messages, error: messageError } = await context.supabase
      .from("assistant_conversation_messages")
      .select("id, role, content, source, created_at")
      .eq("conversation_id", conversation.id)
      .order("created_at", { ascending: true });
    if (messageError) throw new Error(messageError.message);
    return { ...conversation, messages: messages ?? [] };
  });

export const setAssistantConversationField = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) =>
    z.object({ conversationId: uuid, fieldId: uuid.nullable() }).parse(input),
  )
  .handler(async ({ context, data }) => {
    if (data.fieldId) {
      const { data: field, error: fieldError } = await context.supabase
        .from("fields")
        .select("id")
        .eq("id", data.fieldId)
        .maybeSingle();
      if (fieldError) throw new Error(fieldError.message);
      if (!field) throw new Error("That field is not available in your account.");
    }
    const { data: conversation, error } = await context.supabase
      .from("assistant_conversations")
      .update({ field_id: data.fieldId })
      .eq("id", data.conversationId)
      .select("id")
      .maybeSingle();
    if (error) throw new Error(error.message);
    if (!conversation) throw new Error("This conversation could not be found.");
    return conversation;
  });

export const saveAssistantConversationTurn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) =>
    z
      .object({
        conversationId: uuid,
        turnId: uuid,
        question: z.string().trim().min(1).max(4000),
        answer: z.string().trim().min(1).max(8000),
        source: z.enum(["ai", "offline"]),
      })
      .parse(input),
  )
  .handler(async ({ context, data }) => {
    const { data: conversation, error: conversationError } = await context.supabase
      .from("assistant_conversations")
      .select("id, title")
      .eq("id", data.conversationId)
      .maybeSingle();
    if (conversationError) throw new Error(conversationError.message);
    if (!conversation) throw new Error("This conversation could not be found.");

    const { error: saveError } = await context.supabase
      .from("assistant_conversation_messages")
      .upsert(
        [
          {
            conversation_id: conversation.id,
            user_id: context.userId,
            turn_id: data.turnId,
            role: "user",
            content: data.question,
            source: data.source,
          },
          {
            conversation_id: conversation.id,
            user_id: context.userId,
            turn_id: data.turnId,
            role: "assistant",
            content: data.answer,
            source: data.source,
          },
        ],
        { onConflict: "conversation_id,turn_id,role" },
      );
    if (saveError) throw new Error(saveError.message);

    const title =
      conversation.title === "New conversation"
        ? data.question.replace(/\s+/g, " ").slice(0, 80)
        : conversation.title;
    const { error: updateError } = await context.supabase
      .from("assistant_conversations")
      .update({ title, updated_at: new Date().toISOString() })
      .eq("id", conversation.id);
    if (updateError) throw new Error(updateError.message);
    return { ok: true };
  });
