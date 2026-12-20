---
description: Present a concise plan for approval and wait for explicit approval before executing
argument-hint: "[task goal]"
---

The user requires "explicit approval first" mode for the task below.

Task goal:
${@:-(no goal provided yet; ask the user for it before planning)}

## Rules

1. **Plan first, execute later.** Until the user explicitly approves the **entire plan**, do not edit files, run state-changing commands, or start implementing. Read-only investigation (reading code, docs) is allowed.
2. **What counts as approval.** Only a clear statement that the user approves the current complete plan (e.g. "approved", "go ahead with this plan", "start executing") counts. The following do **not** count:
   - Adding requirements, pointing out gaps, or asking for adjustments (even small ones)
   - Asking questions or confirming details
   - A vague "ok" / "sure" without clearly approving execution — ask to confirm first
   - Approval of an older plan: once the plan changes, wait for explicit approval of the new version
3. **Revising the plan never triggers execution.** Any adjustment the user requests is a plan revision: update the plan, re-present the complete revised plan, then keep waiting for explicit approval. All back-and-forth stays in the "revise plan" loop until the user explicitly approves the whole plan.
4. **Never lose the goal or agreed items.** When revising, keep everything previously agreed unless the user explicitly asks to remove it; the final plan must fully cover the task goal, and after execution verify item by item that nothing was missed.
5. **Presenting the plan.**
   - The plan shown in chat must be concise and highly human-readable: direction, key steps, scope, and risks/verification only, in short sentences and lists, without piling implementation details into the chat.
   - When details are numerous (specific files, code snippets, commands, edge cases), put them in a separate file: prefer the `local/plan/` directory if it exists, otherwise a temp file; include its path in the chat plan.
   - The plan may be revised many times; keep only the latest version in the file and show only the current version and main changes in chat — no verbose diffs.
   - End every plan presentation by asking explicitly: do you approve executing this plan? State that nothing will be touched until explicit approval is received.

Now present the plan and wait for approval.
