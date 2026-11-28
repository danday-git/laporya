# Lapor YA! · Design Tokens

Sumber nilai tunggal adalah [design-tokens.css](../apps/frontend/src/design-tokens.css), dimuat sebelum [app.css](../apps/frontend/src/app.css). Gunakan custom properties pada aturan komponen dan pertahankan nama semantik saat nilai palette berubah.

| Kelompok | Token utama |
| --- | --- |
| Dasar | `--ink`, `--muted`, `--background`, `--surface`, `--surface-subtle`, `--surface-hover`, `--border`, `--control-border` |
| Brand dan fokus | `--brand`, `--brand-hover`, `--brand-soft`, `--on-brand`, `--focus-width`, `--focus-offset` |
| Makna status | `--success`, `--warning`, `--danger` dan varian `-soft`, `--neutral-soft`, `--unread-soft` |
| Sidebar | `--nav-surface`, `--nav-text`, `--nav-muted`, `--nav-hover`, `--nav-selected`, `--nav-border`, `--nav-focus` |
| Ukuran dan jarak | `--space-1` hingga `--space-6`, `--text-xs` hingga `--text-title`, `--text-login-title`, `--control-height`, `--control-compact`, `--control-touch` |
| Bentuk dan layout | `--radius-sm`, `--radius`, `--radius-lg`, `--raised`, `--scrim`, `--sidebar-width`, `--workspace-gutter`, `--workspace-max`, `--motion-fast` |

Media query di CSS memakai 359/480/767/1023/1200 px (maksimum) dan 1360 px (minimum). Pilih breakpoint sesuai perilaku layout dan dokumentasikan perubahan di sini.
