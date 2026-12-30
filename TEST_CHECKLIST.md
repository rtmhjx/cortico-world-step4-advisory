# Step 4 advisory verification · 4.1.0

Use an empty test deployment and synthetic examples. No credentials or network calls are needed for the offline tests.

## Source and package

```sh
npm test
npm run describe:check
npm run check:licensing
npm pack --offline
```

- Confirm World API 6, version `4.1.0`, the `step4` ID, a single `step4_advise` declaration and the `worlds.step4.envPrompt` prompt.
- Inspect the archive for the source, description, README, changelog, license texts, prior MIT notices and CLA. Exclude local records, secrets and machine settings.
- In a new empty extension directory with a package manifest install the archive using `npm install --offline --ignore-scripts --save-exact /path/to/cortico-world-step4-advisory-4.1.0.tgz`. Verify that `import('cortico-world-step4-advisory')` resolves without a network connection.
- Import `reviewStep4` from `cortico-world-step4-advisory/review` and compare all three operations with the JSON-decoded World results. The release check in the matching `cortico-self-evo` source directory runs `node scripts/sync-step4.mjs --check /path/to/cortico-world-step4-advisory` to compare code, declarations and notices.
- From the API 6 host root run `corepack pnpm check:extension ./extensions/node_modules/cortico-world-step4-advisory`. The entry, construction and description must agree.

## Host checks

- On default configuration the World stays disabled. Enabling it records one internal startup event without waking the model.
- Exercise the three JSON examples from [README](README.md). Expect `repair`, `pending` and `observe`, respectively.
- A reviewable trace fixture should produce `request-review` only when both the reference and local conditions are satisfied. Changing a measured stream, build, source, model or unit prevents promotion.
- 999 calls over 23.96 hours remain below the reference threshold. One thousand calls meet it, as does a full day with nonempty samples. A local floor of 30 still prevents a review at 29 calls. Test `policy: "both"` separately.
- A malformed counter or invalid operation fails without returning input text. Check error redaction, signal exits, failed substeps, queued messages, rejected device operations and unconfirmed desktop actions.
- Disable, restart and remove the test package. The process must leave existing deployment data untouched.
