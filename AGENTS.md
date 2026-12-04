<!-- LOVABLE:BEGIN -->
> [!IMPORTANT]
> This project is connected to [Lovable](https://lovable.dev). Avoid rewriting
> published git history — force pushing, or rebasing/amending/squashing commits
> that are already pushed — as it rewrites history on Lovable's side and the
> user will likely lose their project history.
>
> Commits you push to the connected branch sync back to Lovable and show up in
> the editor, so keep the branch in a working state.
<!-- LOVABLE:END -->

- The voice adviser must verify its caller and load field readings server-side for field-specific guidance, so clients cannot supply another user's farm data.
- Store Kisan Dost conversations and messages in owner-scoped Lovable Cloud tables; make each conversation reopenable by its route ID, and derive its AI history and field association server-side to prevent cross-account or client-supplied context.
