-- Enable Vodafone Cash and set the store wallet number.
INSERT INTO settings (key, value, updated_at)
VALUES ('cash_transfer_enabled', '1', CURRENT_TIMESTAMP)
ON CONFLICT(key) DO UPDATE SET value = '1', updated_at = CURRENT_TIMESTAMP;

INSERT INTO settings (key, value, updated_at)
VALUES ('cash_transfer_details', '01096823214', CURRENT_TIMESTAMP)
ON CONFLICT(key) DO UPDATE SET value = '01096823214', updated_at = CURRENT_TIMESTAMP;
