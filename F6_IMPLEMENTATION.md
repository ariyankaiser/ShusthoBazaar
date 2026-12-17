# F6 — Reviews, Ratings and Complaints

Implemented in the existing React + NestJS + SQLite project.

## Customer workflows

- Product details show product reviews and the associated seller/pharmacy reviews.
- Customers can submit one 1–5 star review per target, edit it, and delete it.
- Reviews show customer display name, date, comment and verified-purchase status.
- The `/feedback` page lets customers submit complaints, attach an optional order or target ID, and track admin responses.
- The feedback page also lists approved doctors and allows customers to rate them.

## Admin workflows

- `/admin/complaints` is restricted to admins.
- Complaint queue supports status changes (`open`, `in_review`, `resolved`, `rejected`) and an admin resolution/response.
- Review moderation can hide or restore a review without deleting its record.
- Admins can add approved doctor profiles for the doctor-review workflow.

## API

- `GET /api/reviews?targetType=product|seller|doctor&targetId=...`
- `GET /api/reviews/mine` (customer)
- `POST /api/reviews` (customer)
- `PATCH /api/reviews/:id` (review owner)
- `DELETE /api/reviews/:id` (review owner or admin)
- `GET /api/reviews/admin/all` (admin)
- `PATCH /api/reviews/:id/moderation` (admin)
- `GET /api/complaints` (customer's own complaints or all complaints for admin)
- `POST /api/complaints` (customer)
- `PATCH /api/complaints/:id` (admin)
- `GET /api/doctors` (public approved doctor profiles)
- `POST /api/doctors` (admin)

## Database

Migration `server/db/migrations/004_reviews_complaints.sql` creates `doctors`, `reviews` and `complaints`, including foreign keys, rating and status constraints, target constraints, uniqueness indexes and lookup indexes. The migration runner applies unapplied SQL migrations at startup. `npm run db:reset` recreates the database and inserts demonstration doctor/review/complaint records.

Product and seller reviews receive the verified-purchase flag only when the customer has a delivered order for that product or seller. Doctor reviews remain unverified because appointment records are not present in this project's current SQLite schema.

## Local setup

Run from the directory that contains the root `package.json`:

```powershell
npm.cmd install
npm.cmd --prefix server install
npm.cmd run db:reset
npm.cmd run dev:full
```

The app is served by Vite on port 5173 and the API on port 3001.
