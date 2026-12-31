# Package departures and booking workflow proposal

Status: design only. This document does not change the database and is not an executable migration.

## Current production baseline

The production application currently stores one departure date, one return date, one selling price and one capacity value on each `packages` row. A booking stores a package reference, a price snapshot, a party size and departure/return dates. The booking form is a single create/edit modal. Package editing is launched from the package list and also uses the shared modal.

The existing tables are agency-scoped and use composite tenant foreign keys. Existing booking price snapshots and payment-ledger behaviour must remain intact.

## Proposed domain model

### Package catalogue

Keep `packages` as the parent catalogue record. Its name, code, category, destination, description, notes and status remain the canonical package identity. Existing legacy fields remain readable during migration and backfill.

Add `package_departures`:
- `id`, `agency_id`, `package_id`
- `departure_date`, `return_date`
- `capacity` (nullable for unlimited capacity)
- `status` (draft, open, full, closed, cancelled)
- optional departure-specific supplier/operational notes
- timestamps and creator

Add `package_options`:
- `id`, `agency_id`, `package_id`
- stable option code, name, description and active status
- base selling price and estimated cost in minor currency units
- timestamps and creator

An option represents a per-traveller selectable variant, for example room class or transport tier. Do not encode options as unvalidated JSON on the package row.

If a price varies by departure, add a departure-option pricing relation with an explicit price override. Otherwise use the option's base price. This avoids silently copying a package-wide price into every departure and makes the source of each quoted price explicit.

### Booking snapshots and traveller selections

A booking must reference one selected package departure when it is package-based. Preserve the existing immutable booking-level agreed total and currency snapshot.

Add a booking option allocation table linking:
- agency
- booking
- traveller
- selected package option
- quantity (normally one per traveller)
- immutable unit-price and currency snapshots at the time of booking

The database must verify that the booking, traveller, departure and option all belong to the same agency and that the option belongs to the booking's package. A traveller cannot be assigned an option from another package or agency.

The booking's total is calculated from its traveller allocations and any separately represented fees/discounts. Existing manually agreed/custom bookings remain supported and do not require a package departure or option allocation.

### Persistent booking drafts

Add `booking_drafts` with agency ownership, creator, last-updated timestamp, current step and a versioned JSON payload. Draft payloads must contain only the data needed to resume the workflow. Drafts are not bookings, do not reserve capacity and do not affect financial totals.

RLS must scope drafts to the agency and restrict editing/deletion to the creator or authorised agency roles. Drafts must be safely resumable after refresh and across sessions. Expired or abandoned drafts can be cleaned up by a controlled maintenance process, not a browser timer.

## Booking workflow

1. Customer: select an existing customer or create one without losing draft progress.
2. Package and departure: select an active package and an open departure with available capacity, or choose a custom arrangement.
3. Travellers and options: add/select each traveller and assign a valid option per traveller. Show per-person prices and the calculated total.
4. Review: show customer, departure, travelling party, option allocations, price breakdown, payment expectations and operational notes.
5. Confirm: re-check capacity and option validity on the server before creating the booking and allocations atomically. The final confirmation must not rely on client-side availability alone.

Users can save and resume drafts at every step. Leaving the flow must not create a booking or reserve seats. A failed final confirmation must preserve the draft and show a recoverable error.

## Capacity and concurrency invariants

- Capacity is tracked per departure, not on the parent package.
- A booking reserves seats only in the same lifecycle states that currently reserve package places. Enquiries and cancelled bookings do not reserve capacity.
- Completed bookings remain consumed capacity unless an explicit operational policy says otherwise.
- Capacity checks and booking confirmation must run in one database transaction with row-level locking or an equivalent concurrency-safe mechanism.
- Concurrent confirmations must never oversell a departure.
- Editing party size, changing departure, cancellation and status transitions must atomically release/reserve the correct number of places.
- Existing bookings must retain their historical price, departure and traveller count after catalogue edits.
- Legacy package date/price/capacity fields need a deterministic backfill into a default departure and default option. Do not silently discard legacy data.

## Tenant security

All new tables require `agency_id`, indexes for tenant and foreign-key access, composite foreign keys where applicable, RLS enabled and forced where consistent with the existing security model, and policies that use the established RouteHQ agency-membership/permission checks. Do not introduce a new weaker tenant helper or rely on frontend filtering.

The migration must include constraints for valid date ranges, non-negative capacity and prices, valid statuses, unique option codes per package, and tenant-consistent references. It must not expose passport or other sensitive traveller fields in draft payloads.

## Full-page package editor

Replace modal-based package editing with dedicated routes:
- `/packages/new`
- `/packages/:packageId/edit`

The editor should use a persistent page layout with sections for package identity, departures, options/pricing, inclusions/notes and publishing status. Departure and option rows should be editable inline within the page. Provide explicit Save draft, Publish/Update and Cancel actions, unsaved-change protection, validation summaries and clear save/error states. Keep the existing package details panel and catalogue list.

## CSS cleanup

Do not replace the 300 KB legacy stylesheet wholesale. First inventory selectors used by the package editor and booking flow, consolidate duplicate declarations, replace hard-coded semantic colours with existing theme tokens, remove only proven-unused overrides, and fix sub-12px text where it harms readability. Keep the light/dark themes and responsive layouts intact. Run typecheck/build and review both themes at desktop and mobile widths after each scoped change.

## Delivery sequence

1. Approve the data model and migration/RLS proposal.
2. Add and review a non-applied SQL migration with legacy-data backfill, constraints, indexes, RLS and transactional capacity functions.
3. Implement typed Supabase reads/writes and generated database types against that migration.
4. Implement package departure/options UI and the full-page package editor.
5. Implement persistent multi-step booking drafts and atomic confirmation.
6. Add tests for tenant isolation, draft resume, price snapshots, capacity transitions and concurrent reservations.
7. Run `pnpm typecheck`, `pnpm build`, deployment preview and authenticated agency smoke tests.
8. Only after explicit approval, apply the migration to the dedicated RouteHQ Supabase project and verify remote migration history. No database action is authorised by this proposal.
