-- Allow 'logged' status in notification_logs when RESEND_API_KEY is unset (offline/benchmark mode)
ALTER TABLE notification_logs DROP CONSTRAINT IF EXISTS notification_logs_status_check;
ALTER TABLE notification_logs
    ADD CONSTRAINT notification_logs_status_check
    CHECK (status IN ('queued', 'sent', 'failed', 'logged'));
