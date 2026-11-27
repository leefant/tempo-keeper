# Tempo Keeper — project rules

Chrome extension (Manifest V3, WXT, TypeScript) that switches YouTube playback speed by sound type (speech / music / silence). See README.md for architecture and commands.

## Git
- After creating, renaming or deleting project files, stage them with `git add` (for renames and deletions, `git add -A <paths>`), so that every file the project needs is tracked.
- Never commit or push: the user commits themselves.
- Do not stage generated or local files: `node_modules/`, `.output/`, `.wxt/`, `.idea/`. They are, or should be, in `.gitignore`.

## Environment
- Node 22 (`.nvmrc`). Run `source ~/.nvm/nvm.sh && nvm use` before npm commands in a non-interactive shell; the system default is Node 20, which WXT 0.21 does not support.
- Checks before finishing a change: `npm run compile`, `npm test`, `npm run build`.

## Conventions
- UI strings go through `lib/i18n` (English is the reference locale, Russian must have the same keys). No hard-coded UI text.
- New sound types go in `lib/sound-types.ts`; new detection methods implement `Classifier` (`lib/classifiers/types.ts`) and are registered in `lib/classifiers/registry.ts`.
