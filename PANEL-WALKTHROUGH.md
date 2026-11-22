# Frontend panel walkthrough

Plan for 45 minutes. Use 18 minutes to present, 12 for technical questions, 10 for deferred work, and 5 for questions of your own.

## Present and demo · 18 minutes

- **4 minutes — Architecture.** Explain the single Angular codebase, role guards, shared components, lazy routes, Signal Forms, and where local state and server state live. Identify the imported Fullstack baseline and the track-specific mock.
- **8 minutes — Workflow.** Use two browser profiles. Submit a claim, accept it in the staff queue, ask a question, receive the delayed notification, reply, approve with an amount, and settle. Show chat and history separately. Refresh a detail page to show session restoration.
- **4 minutes — Operations.** Show the seeded rejection and its reason, workload cards, currency-separated exposure, and the date-filtered PDF. Use a narrow viewport to demonstrate responsive layout.
- **2 minutes — Verification and AI.** Show the commit history and journal. Explain why you reused the Angular application and replaced the service runtime with a mock for this brief.

## Technical questions · 12 minutes

Explain how route guards and mock role checks relate, how the app recovers from asynchronous updates, how a competing acceptance produces a conflict, and why message text and audit events have separate views. Point to an HTTP resource and show how the revision signal invalidates it. Discuss trade-offs of polling versus a push connection.

## Deferred work · 10 minutes

Discuss durable data, production identity, real event delivery and browser automation in CI. Explain that settlement is a workflow state. Payment execution and policy integrations are outside this frontend exercise.

## Your questions · 5 minutes

Ask which workflow causes the most friction today and how the team validates AI-generated Angular changes.
