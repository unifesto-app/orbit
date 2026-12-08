ALTER TABLE "staff_roles" DROP CONSTRAINT "staff_roles_permissions";--> statement-breakpoint
-- Roles move from six features to HQ pages, each its own permission: a role's features become every page they opened
-- in full (contract FEATURE_PAGES), in STAFF_PAGES order, so nobody's access changes.
UPDATE "staff_roles" r SET "permissions" = (
	SELECT array_agg(m."page" ORDER BY m."n") FROM (VALUES
	(1, 'people', 'analytics'),
	(2, 'people', 'website'),
	(3, 'people', 'users'),
	(4, 'queues', 'support'),
	(5, 'queues', 'reports'),
	(6, 'queues', 'rooms'),
	(7, 'hosts', 'requests'),
	(8, 'hosts', 'hosts'),
	(9, 'hosts', 'teams'),
	(10, 'hosts', 'events'),
	(11, 'hosts', 'check-in'),
	(12, 'hosts', 'venues'),
	(13, 'hosts', 'slot-holds'),
	(14, 'money', 'payments'),
	(15, 'money', 'bookings'),
	(16, 'money', 'refunds'),
	(17, 'money', 'payouts'),
	(18, 'money', 'payout-accounts'),
	(19, 'money', 'fees'),
	(20, 'money', 'failed-webhooks'),
	(21, 'platform', 'app-content'),
	(22, 'platform', 'notifications'),
	(23, 'staff', 'staff'),
	(24, 'people', 'careers')
	) AS m("n", "feature", "page") WHERE m."feature" = any(r."permissions")
);--> statement-breakpoint
ALTER TABLE "staff_roles" ADD CONSTRAINT "staff_roles_permissions" CHECK (cardinality("staff_roles"."permissions") > 0 and "staff_roles"."permissions" <@ array['analytics', 'website', 'users', 'support', 'reports', 'rooms', 'requests', 'hosts', 'teams', 'events', 'check-in', 'venues', 'slot-holds', 'payments', 'bookings', 'refunds', 'payouts', 'payout-accounts', 'fees', 'failed-webhooks', 'app-content', 'notifications', 'staff', 'careers']::text[]);