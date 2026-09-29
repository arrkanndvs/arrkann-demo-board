# ArrKann Demo Board

Internal demo and delivery readiness board for ArrKann RV.

## Current state
This repository contains the initial React + TypeScript scaffold for:
- a 40-inch TV-friendly `/board` view
- a staff-oriented `/app` view
- ArrKann brand styling
- mock demo data for UI development

No production database credentials or customer data are included.

## Local development
```bash
npm install
npm run dev
```

Open:
- `http://localhost:5173/board` for the TV dashboard
- `http://localhost:5173/app` for the staff view

## Planned stack
- React + TypeScript + Vite
- Neon Postgres
- Render
- GitHub pull-request workflow

See `docs/product-spec.md` and `docs/architecture.md`.
