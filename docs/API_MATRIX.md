# API Matrix

Every backend endpoint and what it is for. While the backend is running, the
same list with full request and response shapes is at `/docs`. Access is
checked by the API itself, not only hidden in the interface.

## Reports

| Method | Endpoint | Purpose |
|--------|----------|---------|
| POST | `/api/upload` | Upload a photo or voice note for a report |
| POST | `/api/tickets` | File a report and start triage |
| GET | `/api/tickets` | List reports; the caller's role decides which ones and which fields |
| GET | `/api/tickets/near` | Reports near a point |
| GET | `/api/tickets/{ticket_id}` | One report |
| GET | `/api/tickets/{ticket_id}/process` | Follow triage live (server-sent events) |
| GET | `/api/tickets/{ticket_id}/trace` | The recorded decision of each agent |
| PATCH | `/api/tickets/{ticket_id}/status` | Move a report to its next status |
| POST | `/api/tickets/{ticket_id}/closure-media` | Upload the repair photo |
| POST | `/api/tickets/{ticket_id}/resolve` | Mark as fixed and run the repair check |
| POST | `/api/tickets/{ticket_id}/review` | Approve or return a repair |
| PATCH | `/api/tickets/{ticket_id}/assign` | Give a report to another officer |
| POST | `/api/tickets/{ticket_id}/spam` | Mark as spam, or clear the mark |
| POST | `/api/tickets/{ticket_id}/retry-triage` | Run triage again after a failure |
| DELETE | `/api/tickets/{ticket_id}` | Delete a report (development only) |

## Accounts and staff

| Method | Endpoint | Purpose |
|--------|----------|---------|
| GET | `/api/me` | The signed-in user and their role |
| PUT | `/api/me/name` | Change the display name |
| GET, PUT | `/api/me/preferences` | Saved settings |
| POST | `/api/citizen/link-phone` | Link a WhatsApp number with a code |
| POST | `/api/staff-requests` | Ask for staff access |
| GET | `/api/staff-requests/mine` | The caller's own request |
| GET | `/api/staff-requests` | Requests waiting for a decision |
| PATCH | `/api/staff-requests/{request_id}` | Approve or reject a request |
| GET, POST | `/api/officers` | List or add staff |
| PATCH | `/api/officers/{officer_id}` | Change or deactivate a staff account |
| GET | `/api/officers/queue` | The officer's work queue |

## Notifications

| Method | Endpoint | Purpose |
|--------|----------|---------|
| GET | `/api/notifications` | The resident's updates |
| PATCH | `/api/notifications/{notification_id}/read` | Mark one as read |
| POST | `/api/notifications/mark-all-read` | Mark all as read |

## Rules, analytics and records

| Method | Endpoint | Purpose |
|--------|----------|---------|
| GET, PUT | `/api/sla` | Deadline for each category |
| GET, PUT | `/api/routing` | Department for each category |
| GET | `/api/analytics/wards` | Health score of each area |
| GET | `/api/analytics/city-pulse` | City score, trends and alerts |
| GET | `/api/analytics/summary` | City-wide totals |
| GET | `/api/agents/metrics` | What each agent did, how fast, and how often it fell back |
| GET | `/api/audit` | Audit log of staff actions |

## Location, WhatsApp and service health

| Method | Endpoint | Purpose |
|--------|----------|---------|
| GET | `/api/geocode/search` | Find a place by name |
| GET | `/api/geocode/reverse` | Name the place at a pin |
| POST | `/api/whatsapp/webhook` | Incoming Twilio messages |
| GET | `/api/whatsapp/health` | Whether WhatsApp is set up |
| GET | `/api/health` | Is the service up, and what is configured |
| GET | `/api/health/ready` | Readiness probe |
| GET | `/api/health/external` | State of outside services |
| POST | `/api/demo/seed` | Load sample data (development only) |
