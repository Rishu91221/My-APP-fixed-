# G-5 — Change management

1. All production changes via PR + review (CODEOWNERS)
2. CI green (Category B gates)
3. Migrations are expand/contract compatible when possible
4. Rollback plan required in PR description (see G-6)
5. Freeze windows: avoid Friday late deploys for schema changes
6. Security-sensitive changes (crypto, auth, audit) need security review
