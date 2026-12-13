# Project memory

## Product intent & audience

- Project includes a Vite + React web app with a separate Node server component (files under a `server` folder) providing server-side features.

## Brand personality & voice

- Not yet established.

## Visual design & UX direction

- Not yet established.

## Decisions, constraints & rationale

- Deployment: user wants the app published; Bolt hosting publishes the web app via the Publish button (user must trigger it themselves). Server-side features may not run on Bolt static hosting — may need migration to Bolt server functions if issues arise post-publish.

## Open questions & assumptions

- Does the live site need the Node server's functionality? If yes, plan to move that logic onto Bolt server functions.
- Watch for "Page not found" on non-home routes after publishing (may need a redirect rule).