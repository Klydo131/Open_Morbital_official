# Contributing to Open Morbital

Thanks for your interest. Open Morbital is a local-first music player.

**Code contributions are paused for now.** We are preparing a short contributor agreement, so that everybody's rights are clear before their code goes in. Until then we cannot merge pull requests from outside. This is not about your work.

**What helps most today:** bug reports with steps to repeat them, ideas, and telling us what is hard to use, above all with a keyboard, a screen reader or an old phone. Please open an issue. You are free to fork and change the project under its license at any time.

The rules below still describe how the project works, and will apply again when contributions reopen.

## Project posture

Open Morbital ships:

- No account, no login, no upload, no server-side anything.
- No analytics, no telemetry, no third-party tracking SDKs — ever.
- No crash reporting service.
- Audio and video files stay on the user's device.

A PR that adds any of those things will not be merged. There is no "opt-in telemetry" option. If you want analytics in your fork, that is what forks are for.

## Local dev setup

You need Node 22+ and npm.

```
git clone https://github.com/Klydo131/Open_Morbital_official.git
cd Open_Morbital_official
npm install
npm run dev
```

To verify a clean build before opening a PR:

```
npx playwright install chromium   # once
npm run verify
```

It runs the unit tests, the type check and build, and the browser tests. It must exit 0. A fix comes with a test that failed before it.

## What we accept (when contributions reopen)

- Bug fixes with a clear reproduction.
- Accessibility improvements (keyboard, screen reader, contrast).
- Performance fixes that don't bloat the bundle.
- Documentation improvements.
- New keyboard shortcuts (existing list is in the in-app `?` help overlay).
- Open-source-friendly enhancements that don't add a server dependency.

## What we will probably reject

- Anything that adds a network dependency that wasn't there before. The Content Security Policy in `index.html` is intentionally tight. If your feature needs a new origin, talk to us in an issue first.
- Account / login / cloud sync.
- Large new dependencies. A 200 KB package for something twenty lines of vanilla code can do is not a good trade.
- Visual changes that lose accessibility.

## Commit style

- One logical change per commit.
- Subject line ≤ 72 chars.
- Body explains *why*, not *what*.

## Code style

- TypeScript strict; `npx tsc --noEmit` must pass before commit.
- React function components only.
- Zustand for state.
- Plain CSS with `--sonata-*` tokens; no Tailwind, no styled-components.

## Code of Conduct

By participating you agree to follow our [Code of Conduct](CODE_OF_CONDUCT.md). The short version: treat people like people.

## License

Open Morbital is AGPL-3.0-or-later. Please do not send code until the contributor agreement is ready.

## Security

Found a vulnerability? Do **not** open a public issue. See [SECURITY.md](SECURITY.md).
