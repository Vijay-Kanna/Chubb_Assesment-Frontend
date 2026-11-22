# AI working journal — Frontend

## Reusing the Angular application

I told Codex the recruiter also requires the individual Frontend and Backend submissions. I asked it to do them one at a time, use separate folders, and make meaningful commits. Codex read both briefs and found that this track calls for Angular with a mock backend.

Codex imported the Angular application from the verified Fullstack submission as an explicit baseline. That application reflects earlier directions to serve both roles in one app, keep conversations separate from claim history, label acceptance clearly, and preserve the session on refresh. The [original journal](https://github.com/Vijay-Kanna/Chubb_Assesment-FSD/blob/main/AI-JOURNAL.md) records those earlier prompts and corrections.

## Making the frontend standalone

Codex chose a small Node HTTP mock to preserve the Angular REST boundary and let reviewers run the UI without .NET or Docker. It replaced the SignalR dependency with revision polling and short, simulated notification delay. This keeps the demo centered on immediate claims actions and decisions that arrive asynchronously. It used seeded fictional claims for repeatable demos and chose in-memory storage so the demo resets on restart.

## Verification

Codex ran the mock workflow test and built the Angular production bundle. It used two browser sessions to submit and accept a claim, receive a delayed notification, exchange a question and reply, approve and settle the claim, and generate a report PDF. It verified session restore on refresh and that the queue fits a 320-pixel viewport. The production build has the existing CommonJS optimization warnings from PDF dependencies.
