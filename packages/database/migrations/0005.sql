CREATE TABLE paired_devices (
  id TEXT PRIMARY KEY,
  desktop_device_id TEXT NOT NULL,
  name TEXT NOT NULL,
  platform TEXT NOT NULL,
  public_key TEXT NOT NULL,
  paired_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  revoked_at TEXT
);
CREATE TABLE seen_requests (
  request_id TEXT PRIMARY KEY,
  expires_at TEXT NOT NULL,
  status TEXT,
  reason TEXT,
  task_id TEXT
);
ALTER TABLE runs ADD COLUMN remote_device_id TEXT;
ALTER TABLE runs ADD COLUMN cloud_status TEXT;
ALTER TABLE runs ADD COLUMN cloud_seq INTEGER NOT NULL DEFAULT 0;
-- What was sent to the cloud is deleted there too, also after a time offline.
CREATE TRIGGER runs_cloud_delete AFTER DELETE ON runs
WHEN OLD.cloud_seq > 0 AND OLD.cloud_status IS NOT 'skip' BEGIN
  INSERT INTO outbox(id,event_type,payload_json)
  VALUES (lower(hex(randomblob(16))),'cloud_delete',json_object('table','tasks','id',OLD.id));
END;
CREATE TRIGGER projects_cloud_delete AFTER DELETE ON projects
WHEN OLD.remote_enabled = 1 BEGIN
  INSERT INTO outbox(id,event_type,payload_json)
  VALUES (lower(hex(randomblob(16))),'cloud_delete',json_object('table','projects','id',OLD.id));
END;
CREATE TRIGGER projects_remote_off AFTER UPDATE OF remote_enabled ON projects
WHEN OLD.remote_enabled = 1 AND NEW.remote_enabled = 0 BEGIN
  INSERT INTO outbox(id,event_type,payload_json)
  VALUES (lower(hex(randomblob(16))),'cloud_delete',json_object('table','projects','id',OLD.id));
END;
