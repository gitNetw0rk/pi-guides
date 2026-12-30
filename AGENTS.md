# Agent instructions

<!-- scaffold:begin -->
## Shared engineering conventions

- Use the repository's mise tasks. Inspect the available tasks before assuming an operation exists. Prefer `mise //:setup` and other root-qualified lifecycle commands.
- Keep operational configuration and service tasks in `project_stack/`. Keep development, stage and production resources independent. Fail clearly when prerequisites are missing.
- Keep actual secrets in KeePass. Track fnox mappings, not values or workstation-specific provider settings.
- Do not commit, deploy, publish artifacts or perform destructive operations without explicit authorization.
- Read relevant `project_know/docs/docs.*.md` for project constraints and `project_know/plans/plan.*.md` for change history. Do not copy global engineering guides into the project.
- Plan small deliverable phases (`# Phase1`, `## Step1.1`). Mark completed steps ✅ and skipped steps ⏭️ with a reason. Keep durable facts in project docs, not only in plans.
<!-- scaffold:end -->

## Repository-specific guidance

This is a single-package extension. Keep all tasks in the root `mise.toml` instead of a separate service directory. Use `mise run setup`, `mise run check`, `mise run test` and `mise run dev`.
