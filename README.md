# Chubb Frontend Assessment

A single Angular 22 application for claimants and claims staff. This submission uses a standalone HTTP mock containing fictional data. The [Fullstack assessment](https://github.com/Vijay-Kanna/Chubb_Assesment-FSD) is the source of the verified Angular application and API shape.

## Run locally

Use Node.js 24.15 or later in the Node 24 series and npm. From the repository root:

```sh
npm ci
npm start
```

Open [Claims Workspace](http://127.0.0.1:4310/). The command starts Angular and the Node mock together. Both listen on loopback. Restarting clears demo changes and restores the seed data. Use fictional data only.

| Role | Demo email | Demo password |
| --- | --- | --- |
| Claimant | `claimant@example.test` | `claims-demo` |
| Staff | `staff@example.test` | `claims-demo` |
| Second staff | `other-staff@example.test` | `claims-demo` |

Use separate browser profiles for each role because tabs in one profile share a session. The mock uses a local HttpOnly cookie, so refresh preserves the session.

## Architecture and demo

Lazy Angular feature routes share a shell and use role-aware navigation. Signal Forms handle draft values and validation. HTTP resources own server state, while local signals hold transient filters, pagination, and pending actions. Mutations return their result immediately. A lightweight revision polling endpoint tells the active view when to reload. The mock delays claimant notifications independently of state changes to model eventual delivery.

1. Submit a motor or property claim as a claimant. Refresh to demonstrate session restore and status persistence.
2. Open the staff queue, accept the submitted claim, and use the chat shortcut to ask a question.
3. Open claimant Notifications. Wait briefly for the question, follow the link, and reply. Return to staff to record approval and settlement.
4. Open the seeded rejection as the claimant. In staff Dashboard, show workload and outstanding exposure by currency. Apply a date range in Reports and export the PDF.

`npm test` checks the mock contract, role isolation, competing acceptance, conversation, delayed delivery and reporting. `npm run build` checks Angular template types and the production bundle.

The mock is in-memory and scoped to the frontend exercise. Production identity, real Kafka delivery, durable persistence, and payment integrations are deferred in this track. See the [AI journal](AI-JOURNAL.md) and [panel walkthrough](PANEL-WALKTHROUGH.md).
