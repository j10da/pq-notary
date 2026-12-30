# PQ Notary

**Proof a document existed, signed for the quantum era.**

PQ Notary stamps the SHA-256 hash of a document on the Asentum testnet. The
document itself never leaves your device — only its hash goes on-chain, in a
transaction signed with Dilithium3 (ML-DSA-65), the post-quantum signature
scheme Asentum uses. Anyone can later look up every stamp for a hash and see
who stamped it, in which block, and when.

- **Live app:** https://notary.nexus-command.app/
- **Contract:** `ase1t72kpa78tndg94dd7yl3wapyhhx6au4ejxxxs5` (Asentum testnet)
- **Operator tools:** https://asentum.nexus-command.app/

## How it works

1. **Hash your document** — pick a file or paste text. The SHA-256 hash is
   computed locally in your browser; the file is never uploaded.
2. **Stamp it on-chain** — connect a wallet (Telegram wallet with a six-digit
   code, or the Asentum Wallet extension) and approve the stamp transaction,
   with an optional title of up to 120 characters.
3. **Verify** — enter the same hash at any time to list all stamps for it.
   Duplicate hashes are allowed; the earliest stamp is highlighted.

## Features

- **Post-quantum signatures** — every stamp transaction carries a Dilithium3
  (ML-DSA-65) signature, so the proof does not rely on cryptography that a
  future quantum computer could forge.
- **Fast confirmations** — the app shows success as soon as the stamp
  transaction is included in a block, then locks it in once that block is
  finalized, instead of making you wait for finality before seeing a result.
- **Private by design** — only the hash is published. A hash reveals nothing
  about the document behind it.
- **Bilingual UI** — English by default, with an Indonesian option.
- **Shareable proof** — every stamp produces a downloadable certificate and
  a verification link (`#verify=<hash>`) anyone can open without a wallet.
- **Live stamp feed** — the latest stamps are read straight from the
  contract (`stampCount` + `getStamp`), never hard-coded.
- **Immutable records** — stamps cannot be altered or deleted. The deployer
  can pause new stamps only; there is no upgrade path.

## Repository layout

- `contract/pq-notary.js` — the on-chain contract source (Asentum JavaScript
  contract): `stamp(hash, title)`, `getStamps(hash)`, `getStamp(id)`,
  `stampCount()`, `firstStampAt(hash)`.
- `app/main.jsx` — wallet bridge (React + `@asentum/connect`): connect
  button, contract calls, fast confirmations.
- `app/design.js` — page behaviour: local hashing, bilingual UI,
  certificate rendering, live feed and verification reads.
- `app/template.html` — page markup and styles.
- `app/build.mjs` — bundles everything into a single-file `index.html`
  plus a Cloudflare Worker module that serves it.
- `app/package.json` — frontend dependencies and build script.

## Run the frontend locally

```bash
cd app
npm install
npm run build   # writes ../index.html and ../worker.js
```

Serve the built page with any static file server. The app talks to the public
Asentum testnet RPC at `https://testnet.asentum.com`.

## Status and disclaimer

PQ Notary runs on the **Asentum testnet**. Stamps are free and carry no
monetary value. A blockchain timestamp is evidence that a document existed at
a point in time; it is not a notarial act and carries no legal certification.
