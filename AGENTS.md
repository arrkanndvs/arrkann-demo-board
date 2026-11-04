# ArrKann Demo Board - Agent Instructions

## Project intent
Build a fast, readable internal demo/delivery readiness board for ArrKann RV.

## V1 principles
- TV readability comes first for the /board route.
- Design around a 40-inch 16:9 1080p display.
- Keep customer information minimal; never expose phone, address, payment, or other unnecessary personal data.
- Prefer VIN last 8 over full VIN on display surfaces.
- Keep PDI Tech and Demo Tech separate.
- Preserve ArrKann brand colors: Night Sky #004851 and Wheat Field #FDD26E.
- Use the approved ArrKann logo asset in public/arrkann-logo.jpg.
- Avoid adding paid services or premium dependencies without explicit approval.
- Production data must not be used for development/testing.

## Engineering
- React + TypeScript + Vite.
- Neon Postgres will be the database.
- Render will host the application.
- Develop against the Neon development branch first.
- Keep business rules out of UI components where practical.
- Prefer small, reviewable PRs.
