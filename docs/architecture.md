# Architecture

## V1 target

Browser / TV
    |
    v
React + TypeScript application
    |
    v
secure application API
    |
    v
Neon PostgreSQL

Deployment:
GitHub -> Render

## Environments
Neon project: arrkann-demo-board
- production branch
- development branch

Development and test data must remain isolated from production.

## Routes
- /board: read-only TV dashboard
- /app: staff interface
- /: redirects conceptually to /board for now

## Planned database domains
- demos
- employees
- demo task/status fields
- status history
- announcements
- app settings

The schema will be added in a separate migration PR after the UI scaffold.
