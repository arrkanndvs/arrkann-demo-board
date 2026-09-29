# V1 Product Spec

## Goal
Replace the physical demo whiteboard with a live, readable TV dashboard and a simple staff web interface.

## TV board
Designed for a 40-inch, 16:9, 1080p display viewed from across the shop.

Visible fields:
- Demo time
- Customer
- Year / make / model
- Stock #
- VIN last 6
- Demo Tech
- PDI Tech
- Service status
- Detail status
- Protection status
- Overall readiness

Sidebar:
- demos today
- ready / in progress / at risk counts
- next demo
- announcements

## Staff workflow
V1 staff functions:
- add demo
- reschedule demo
- assign PDI Tech
- assign Demo Tech
- update service readiness
- update detail completion
- update protection completion
- add short blocker note
- manage announcements

## Status logic
Initial display states:
- Scheduled
- In Progress
- Ready
- At Risk

The final thresholds will be configurable. Initial concept:
- Ready: all required work complete
- At Risk: demo is close and required work remains incomplete
- In Progress: work has started but is not complete
- Scheduled: future work not started

## Privacy
The TV should display only operationally necessary data. Use VIN last 6 rather than full VIN.
