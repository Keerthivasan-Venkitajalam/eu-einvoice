# Contributing to eu-einvoice

Thanks for helping. This file covers how to set up, what a good change looks like, and how it gets merged.

## Set up

```bash
npm ci
npm run rules        # official validation artefacts into vendor/ (needs Java 17+ for the Romanian rules and Mustang)
```

## Before you open a pull request

```bash
npm test             # including the official CEN, Peppol, KoSIT, ANAF and KSeF artefacts and Mustang
npm run typecheck
npm run lint
npm run build
```

`npm run check` runs the same checks as CI. Formatting is automatic (`npm run format` / `ruff format .`); please don't hand-format.

Business rules come from official specifications. A pull request that changes generated documents must keep them valid against the official artefacts the tests run (CEN, Peppol, KoSIT, ANAF, KSeF, Mustang); add a fixture for the case you fix. Never commit real company data, credentials or KSeF/ANAF tokens.

## Pull requests

- One topic per pull request, with a test that fails before your change and passes after it.
- Describe what changed and why in plain words; link the issue it fixes.
- Update `CHANGELOG.md` under **Unreleased** for anything a user would notice.
- Commit messages follow [Conventional Commits](https://www.conventionalcommits.org/) (`feat:`, `fix:`, `docs:`, `test:`, `chore:` …).
- Sign off every commit (`git commit -s`). By signing off you certify the [Developer Certificate of Origin](https://developercertificate.org/): you wrote the change or have the right to submit it under this project's licence.

## Reporting bugs and asking for features

Use the issue forms. For security problems, do **not** open an issue: see [SECURITY.md](SECURITY.md).

## Code of conduct

This project follows the [Contributor Covenant](CODE_OF_CONDUCT.md). By taking part you agree to it.
