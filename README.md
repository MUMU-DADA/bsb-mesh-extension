# bsb-mesh-extension

Clean-room, multi-site browser extension for **[bsb-mesh](https://github.com/MUMU-DADA/bsb-mesh)** — supporting **Bilibili**, **YouTube**, and future video sites via a pluggable `SiteAdapter` architecture.

- **Decentralized Mesh Routing**: Built-in `bsb-mesh-mainnet` profile with strict `network_id` pinning, automatic peer discovery (`/fed/v1/network` + `/api/capabilities`), site-aware read/write routing, and failover.
- **Privacy & Edge-Cache Friendly**: Uses canonicalized 4-hex SHA-256 hash-prefix lookups (`/api/skipSegments/{prefix}`) with deterministic query ordering.
- **Extensible Multi-Site Design**: Core playback, routing, and Shadow DOM UI layers have zero site-specific logic.
- **Cross-Browser MV3**: Single TypeScript + WXT + Preact codebase targeting Chrome, Edge, and Firefox.

## Development

```bash
# Install dependencies
npm install

# Run unit tests & typecheck
npm test
npm run typecheck

# Dev mode (Chrome / Firefox)
npm run dev
npm run dev:firefox

# Production build (Chrome + Firefox MV3)
npm run build:all
```

## Architecture

See [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) for the layered directory layout, mesh routing rules, and how to add a new video site adapter.

## License

Released under the [BSD 3-Clause License](LICENSE).
