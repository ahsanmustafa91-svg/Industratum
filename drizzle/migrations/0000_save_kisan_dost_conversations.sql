CREATE TABLE public.assistant_conversations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL DEFAULT auth.uid(),
  title text NOT NULL DEFAULT 'New conversation',
  field_id uuid REFERENCES public.fields(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.assistant_conversations TO authenticated;
GRANT ALL ON public.assistant_conversations TO service_role;
ALTER TABLE public.assistant_conversations ENABLE ROW LEVEL SECURITY;
CREATE POLICY "own assistant conversations" ON public.assistant_conversations FOR ALL TO authenticated USING (user_id = auth.uid()) WITH CHECK (user_id = auth.uid());
CREATE INDEX assistant_conversations_user_updated_idx ON public.assistant_conversations (user_id, updated_at DESC);
CREATE TRIGGER assistant_conversations_updated_at BEFORE UPDATE ON public.assistant_conversations FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE TABLE public.assistant_conversation_messages (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  conversation_id uuid NOT NULL REFERENCES public.assistant_conversations(id) ON DELETE CASCADE,
  user_id uuid NOT NULL DEFAULT auth.uid(),
  role text NOT NULL CHECK (role IN ('user', 'assistant')),
  content text NOT NULL,
  source text NOT NULL DEFAULT 'ai' CHECK (source IN ('ai', 'offline')),
  created_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.assistant_conversation_messages TO authenticated;
GRANT ALL ON public.assistant_conversation_messages TO service_role;
ALTER TABLE public.assistant_conversation_messages ENABLE ROW LEVEL SECURITY;
CREATE POLICY "own assistant conversation messages" ON public.assistant_conversation_messages FOR ALL TO authenticated USING (
  user_id = auth.uid() AND EXISTS (
    SELECT 1 FROM public.assistant_conversations c
    WHERE c.id = conversation_id AND c.user_id = auth.uid()
  )
) WITH CHECK (
  user_id = auth.uid() AND EXISTS (
    SELECT 1 FROM public.assistant_conversations c
    WHERE c.id = conversation_id AND c.user_id = auth.uid()
  )
);
CREATE INDEX assistant_messages_conversation_created_idx ON public.assistant_conversation_messages (conversation_id, created_at ASC);