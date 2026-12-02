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

export const saveAssistantConversationMessage = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) =>
    z.object({
      conversationId: uuid,
      role: z.enum(["user", "assistant"]),
      content: z.string().trim().min(1).max(12000),
      source: z.enum(["ai", "offline"]).default("ai"),
    }).parse(input),
  )
  .handler(async ({ context, data }) => {
    const { error: insertError } = await context.supabase
      .from("assistant_conversation_messages")
      .insert({
        conversation_id: data.conversationId,
        user_id: context.userId,
        role: data.role,
        content: data.content,
        source: data.source,
      });
    if (insertError) throw new Error(insertError.message);

    if (data.role === "user") {
      const { data: userMessages, error: countError } = await context.supabase
        .from("assistant_conversation_messages")
        .select("id")
        .eq("conversation_id", data.conversationId)
        .eq("role", "user")
        .order("created_at", { ascending: true })
        .limit(2);
      if (countError) throw new Error(countError.message);
      if (userMessages?.length === 1) {
        const title = data.content.replace(/\s+/g, " ").trim().slice(0, 72);
        const { error: titleError } = await context.supabase
          .from("assistant_conversations")
          .update({ title })
          .eq("id", data.conversationId);
        if (titleError) throw new Error(titleError.message);
      }
    } else {
      const { error: updateError } = await context.supabase
        .from("assistant_conversations")
        .update({ updated_at: new Date().toISOString() })
        .eq("id", data.conversationId);
      if (updateError) throw new Error(updateError.message);
    }
    return { ok: true };
  });