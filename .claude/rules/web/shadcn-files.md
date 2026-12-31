---
description: local changes in components/ui, to keep when a file is generated again
paths:
  - "apps/web/components/ui/**"
  - "apps/web/hooks/use-mobile.ts"
  - "apps/web/components.json"
---

# Generated shadcn files we changed

- **Generated shadcn files we changed** (check these before running `shadcn add --overwrite`):
  - `components/ui/select.tsx`: `SelectContent` is as wide as its longest option (at least the trigger, at most the space available) instead of the trigger's width, and option text wraps instead of `whitespace-nowrap`. Before, a long option ran under the tick.
  - `components/ui/combobox.tsx` imports Animate UI's `base-ui/combobox` primitive (the popup's `animate-in`/`slide-in` classes are dropped) and `ComboboxChip` gained `removeLabel`, the remove button's `aria-label`.
  - `components/ui/dropdown-menu.tsx` gained `DropdownMenuLinkItem`, which wraps Base UI's `Menu.LinkItem`.
  - `components/ui/button.tsx`: the `secondary` variant is a solid brand-accent fill (`bg-brand-accent text-brand-accent-foreground`, `hover:/80` like `default`) instead of shadcn's grey `bg-secondary`. The `--secondary` token is unchanged, so badges and other `bg-secondary` surfaces keep the grey.
  - `components/ui/card.tsx`: `Card` gained a `ghost` prop (no background, shadow or ring; used by the auth and settings cards). It removes the ring with `ring-0`, because `cn` keeps the base's `dark:ring-foreground/10` beside a `ring-transparent`.
  - `components/ui/badge.tsx` gained `success` and `warning` variants and exports the `BadgeVariant` type. `success` is tinted like shadcn's `destructive` (a 10% fill, 20% in dark, with coloured text): `--success-foreground` is that text colour, a darker green in light and `--success` itself in `.dark`. `warning` is a solid fill with the dark `-foreground` text, and in dark a 20% fill with amber text: `.dark` makes `--warning-foreground` amber, which can't be read on the solid fill. Its one use is "Full" (`JobStatusBadge`).
  - `components/ui/toast.tsx` colors the success and warning icons (`text-success`, `text-warning`), like the error icon's `text-destructive`. `ToastViewport` moves to the bottom left, from `sm` up, while an element with `data-toasts-left` is on the page: the review sheet sets it, because its Finish button is at the bottom right. The default stays bottom right, where the job Settings buttons are out of the way.
  - `components/ui/questionnaire.tsx`: `QuestionnaireActions` is a flex row that fills from the right and wraps upwards, instead of a grid with three columns. In the grid, "Skip" lay over "Previous" on a phone when the last question was optional, and Skip sends the application there.
  - `hooks/use-mobile.ts` uses `useSyncExternalStore` instead of calling `setState` in an effect.
  - **Animate UI.** `alert-dialog`, `checkbox`, `collapsible`, `dialog`, `dropdown-menu`, `progress`, `questionnaire`, `radio-group`, `select`, `sheet`, `popover`, `switch`, `tabs`, `toast`, `toggle`, `toggle-group` and `tooltip` in `components/ui/` import `@animate-ui/react/primitives/...` instead of `@base-ui/react` (the Animate UI README: each primitive keeps the API of the library it wraps, so only the import and some classes changed). `shadcn add --overwrite` brings the Base UI import back; convert again with `pnpm dlx @animate-ui/cli@latest animate all` (its README) and re-check this list.
  - `components/ui/alert.tsx` gained a `warning` variant (`bg-warning/10 border-warning text-warning-foreground`).
  - `components/ui/button.tsx`: the default size is `h-8` (shadcn: `h-9`) and `sm` is `h-7` (shadcn: `h-8`).
  - `components/ui/popover.tsx`: `PopoverContent` also forwards `collisionPadding` to Base UI's Positioner (default 5; `docs/react/components/popover.md`), which the Highlighted questions picker sets to 16. The popup's `animate-in`/`slide-in` classes were dropped in the Animate UI conversion; the primitive animates it (`base-ui/popover`'s `Popup` takes `transition`/`exitTransition`).
