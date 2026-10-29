---
paths:
  - "**/docs/kit/**"
  - "**/docs/.vitepress/theme/components/**"
  - "**/docs/.vitepress/theme/shared/**"
---

# Reusing the Kit

A file under the design kit or under a widget's folder builds on the pieces `@tidemark/kit` exports, so read `.claude/docs/docs-site.md` → The Design Kit before writing a control, a card, a key, a fold, a motion gate, or a drawing helper, and take the piece the kit already exports in place of writing one.

- Reach the kit through its entries alone, never a path inside `docs/kit/`, and a Zag.js machine through the kit's controls alone
- Reuse a piece across widgets freely, and never take a whole widget and refill it with other information, since a widget for a different idea takes a form of its own
- Move a piece two widgets share into `theme/shared/` or into the kit, since one widget's folder imports nothing from another's
